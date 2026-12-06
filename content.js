(async () => {
  const PROCESS_DELAY_MS = 1000;
  const MAX_DIRTY_ROOTS = 512;
  const MAX_MUTATION_ENTRIES = 2048;
  const MAX_SCAN_DEPTH = 256;
  const MAX_SCAN_STEPS = 100000;
  const MAX_NODES_PER_BATCH = 240;
  const MAX_BATCH_MS = 8;
  const MAX_TEXT_LENGTH = 4096;
  const MAX_BATCH_CHARACTERS = 16384;
  const RATE_REQUEST_TIMEOUT_MS = 60000;
  const CONVERTED_PRICE_PATTERN = /≈ [€$£¥₩][0-9]/;
  const DEFAULT_SETTINGS = { autoProcess: true, compactMode: false, currency: "EUR" };
  const NUMBER_PATTERN_FRAGMENT =
    "(?:[0-9]{1,3}(?:[,\\s][0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?";
  const AMOUNT_WITH_SUFFIX_PATTERN_FRAGMENT =
    `${NUMBER_PATTERN_FRAGMENT}(?:[KMB])?(?![\\w.,]|\\s+[0-9])`;
  const TRAILING_CURRENCY_AMOUNT_PATTERN_FRAGMENT =
    `(?<![\\w.,])${AMOUNT_WITH_SUFFIX_PATTERN_FRAGMENT}`;
  const DETECTED_AMOUNT_PATTERN = new RegExp(
    `(${NUMBER_PATTERN_FRAGMENT})([KMB])?(?![\\w.,]|\\s+[0-9])`,
    "i"
  );
  const COMPACT_NUMBER_MULTIPLIERS = {
    K: 1e3,
    M: 1e6,
    B: 1e9,
  };

  const CURRENCY_PATTERNS = {
    CNY: new RegExp(
      `(?:CNY\\s*¥?\\s*|RMB\\s*¥?\\s*|CN[¥￥]\\s*|人民币\\s*)${AMOUNT_WITH_SUFFIX_PATTERN_FRAGMENT}|${TRAILING_CURRENCY_AMOUNT_PATTERN_FRAGMENT}\\s*(?:人民币|元)`,
      "gi"
    ),
    JPY: new RegExp(
      `(?:(?<!CN)¥|￥|JPY\\s*)${AMOUNT_WITH_SUFFIX_PATTERN_FRAGMENT}|${TRAILING_CURRENCY_AMOUNT_PATTERN_FRAGMENT}\\s*円`,
      "gi"
    ),
    USD: new RegExp(
      `(?:\\$|USD\\s*)${AMOUNT_WITH_SUFFIX_PATTERN_FRAGMENT}`,
      "gi"
    ),
    EUR: new RegExp(
      `(?:€|EUR\\s*)${AMOUNT_WITH_SUFFIX_PATTERN_FRAGMENT}`,
      "gi"
    ),
    GBP: new RegExp(
      `(?:£|GBP\\s*)${AMOUNT_WITH_SUFFIX_PATTERN_FRAGMENT}`,
      "gi"
    ),
    KRW: new RegExp(
      `(?:₩|KRW\\s*)${AMOUNT_WITH_SUFFIX_PATTERN_FRAGMENT}`,
      "gi"
    ),
  };

  const SKIPPED_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "IFRAME",
    "SVG",
    "SELECT",
    "OPTION",
    "CODE",
    "PRE",
    "KBD",
    "SAMP",
    "TEXTAREA",
    "INPUT",
  ]);

  if (!initializeSecurity()) {
    return;
  }

  const nodeState = new WeakMap();
  const lastWrite = new WeakMap();
  const dirtyRoots = new Set();
  let settings = {};
  let settingsLoaded = false;
  let mutationObserver;
  let observedBody;
  let activeScan = null;
  let scanController;
  let activeScanRestores = false;
  let manualOperation = false;
  let fullScanPending = false;
  let restorePending = false;
  let extensionContextInvalidated = false;
  let processTimeout = null;
  let statsInFlight = false;
  let pendingConversions = 0;

  function markContextInvalidated(error) {
    if (!getErrorMessage(error).includes("Extension context invalidated")) {
      return false;
    }

    extensionContextInvalidated = true;
    scanController?.abort();
    stopObserving();
    return true;
  }

  async function sendRuntimeMessage(message) {
    try {
      return await extensionApi.runtime.sendMessage(message);
    } catch (error) {
      markContextInvalidated(error);
      throw error;
    }
  }

  function flushStats() {
    if (statsInFlight || pendingConversions === 0 || extensionContextInvalidated) {
      return;
    }

    const count = pendingConversions;
    pendingConversions = 0;
    statsInFlight = true;
    sendRuntimeMessage({ action: "incrementStats", count })
      .then((response) => {
        if (!response?.ok) {
          console.warn("Could not record conversions:", response?.error);
        }
      })
      .catch((error) => {
        if (!extensionContextInvalidated) {
          console.warn("Could not record conversions:", getErrorMessage(error));
        }
      })
      .finally(() => {
        statsInFlight = false;
        flushStats();
      });
  }

  function initializeSecurity() {
    if (window.currencyTranslatorInjected || window.currencyTranslatorProcessed) {
      return false;
    }

    if (!["http:", "https:"].includes(window.location.protocol)) {
      return false;
    }

    if (
      [
        "chrome-extension:",
        "moz-extension:",
        "about:",
        "javascript:",
      ].some((value) => window.location.href.includes(value))
    ) {
      return false;
    }

    window.currencyTranslatorInjected = true;
    window.currencyTranslatorProcessed = true;
    return true;
  }

  async function requestExchangeRates(fromCurrencies, toCurrency, signal) {
    let timeout;
    let cancel;
    try {
      const response = await Promise.race([
        sendRuntimeMessage({
          action: "getRates",
          payload: { fromCurrencies, toCurrency },
        }),
        new Promise((_, reject) => {
          cancel = () => reject(new Error("Processing was interrupted."));
          signal.addEventListener("abort", cancel, { once: true });
          timeout = setTimeout(
            () => reject(new Error("Exchange-rate request timed out.")),
            RATE_REQUEST_TIMEOUT_MS
          );
        }),
      ]);
      if (!response?.rates || response.error) {
        throw new Error(response?.error || "Unable to fetch exchange rates.");
      }
      return response;
    } finally {
      signal.removeEventListener("abort", cancel);
      clearTimeout(timeout);
    }
  }

  function getUserCurrencySymbol(currency) {
    const symbols = {
      USD: "$",
      EUR: "€",
      GBP: "£",
      JPY: "¥",
      CNY: "¥",
      KRW: "₩",
    };

    return symbols[currency] || `${currency} `;
  }

  function formatConversion(match, convertedValue, userCurrency, compactMode) {
    const convertedText = `${getUserCurrencySymbol(userCurrency)}${convertedValue}`;
    return compactMode
      ? `${match} ≈ ${convertedText}`
      : `${match} (≈ ${convertedText})`;
  }

  function parseDetectedAmount(match) {
    const amountMatch = String(match).match(DETECTED_AMOUNT_PATTERN);

    if (!amountMatch) {
      return null;
    }

    const numericValue = parseFloat(amountMatch[1].replace(/[,\s]/g, ""));

    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      return null;
    }

    const compactSuffix = amountMatch[2]
      ? amountMatch[2].toUpperCase()
      : "";

    const amount = numericValue * (COMPACT_NUMBER_MULTIPLIERS[compactSuffix] || 1);
    return Number.isFinite(amount) ? amount : null;
  }

  function followsNumber(text, index) {
    let previous = index - 1;
    while (previous >= 0 && /\s/.test(text[previous])) {
      previous -= 1;
    }
    return previous >= 0 && /[0-9]/.test(text[previous]);
  }

  function findCurrencyMatches(text) {
    const matches = [];
    for (const [currency, pattern] of Object.entries(CURRENCY_PATTERNS)) {
      for (const match of text.matchAll(pattern)) {
        if (
          /^[0-9]/.test(match[0]) &&
          followsNumber(text, match.index)
        ) {
          continue;
        }
        if (parseDetectedAmount(match[0]) !== null) {
          matches.push({ currency, text: match[0], index: match.index });
        }
      }
    }

    matches.sort((left, right) =>
      left.index - right.index || right.text.length - left.text.length
    );

    const distinct = [];
    let previousEnd = 0;
    for (const match of matches) {
      if (match.index < previousEnd) {
        continue;
      }
      distinct.push(match);
      previousEnd = match.index + match.text.length;
    }
    return distinct;
  }

  function convertCurrencies(text, matches, rates, userCurrency, compactMode) {
    let result = "";
    let cursor = 0;
    let count = 0;

    for (const match of matches) {
      result += text.slice(cursor, match.index);
      cursor = match.index + match.text.length;

      const rate = rates[match.currency];
      const amount = parseDetectedAmount(match.text);
      const converted = amount && rate ? amount * rate : null;
      if (match.currency === userCurrency || !Number.isFinite(converted)) {
        result += match.text;
        continue;
      }

      result += formatConversion(
        match.text,
        converted.toFixed(2),
        userCurrency,
        compactMode
      );
      count += 1;
    }

    return { text: result + text.slice(cursor), count };
  }

  function skipSubtree(node) {
    return node.nodeType === Node.ELEMENT_NODE &&
      (SKIPPED_TAGS.has(node.tagName) || node.isContentEditable);
  }

  function isInScope(node) {
    const body = document.body;
    if (!body?.contains(node)) {
      return false;
    }

    let depth = 0;
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      if (skipSubtree(parent)) {
        return false;
      }
      if (++depth > MAX_SCAN_DEPTH) {
        return false;
      }
    }
    return true;
  }

  function* walkNodes(root) {
    let node = root;
    let depth = 0;
    const siblings = [];
    while (root.isConnected && (node || siblings.length > 0)) {
      if (!node) {
        ({ node, depth } = siblings.pop());
        yield null;
        continue;
      }

      const current = node;
      const sibling = node === root ? null : node.nextSibling;
      if (root.contains(node) && depth < MAX_SCAN_DEPTH && !skipSubtree(node) && node.firstChild) {
        if (sibling) {
          siblings.push({ node: sibling, depth });
        }
        node = node.firstChild;
        depth += 1;
      } else {
        node = sibling;
      }
      yield current;
    }
  }

  function writeText(node, value) {
    lastWrite.set(node, value);
    node.nodeValue = value;
  }

  function recoverOriginalText(text, state) {
    const index = text.indexOf(state.processedText);
    if (index < 0 || index !== text.lastIndexOf(state.processedText)) {
      return null;
    }

    return text.slice(0, index) + state.originalText +
      text.slice(index + state.processedText.length);
  }

  function getSourceText(node, restore) {
    const current = node.nodeValue;
    if (current.length > MAX_BATCH_CHARACTERS) {
      return null;
    }

    const state = nodeState.get(node);
    if (state) {
      if (current === state.processedText && !restore) {
        return null;
      }
      const original = recoverOriginalText(current, state);
      if (original !== null) {
        if (restore) {
          writeText(node, original);
          nodeState.delete(node);
        }
        return CONVERTED_PRICE_PATTERN.test(original) ? null : original;
      }
      if (CONVERTED_PRICE_PATTERN.test(current)) {
        return null;
      }
      nodeState.delete(node);
    }

    return CONVERTED_PRICE_PATTERN.test(current) ? null : current;
  }

  function collectBatch(walker, restore, convert, currency, remaining) {
    const targets = [];
    let characters = 0;
    let done = false;
    let steps = 0;
    const deadline = performance.now() + MAX_BATCH_MS;

    while (steps < remaining && steps < MAX_NODES_PER_BATCH) {
      steps += 1;
      const next = walker.next();
      if (next.done) {
        done = true;
        break;
      }

      const node = next.value;
      if (node?.nodeType === Node.TEXT_NODE && isInScope(node)) {
        const source = getSourceText(node, restore);
        if (convert && source && source.length <= MAX_TEXT_LENGTH) {
          characters += source.length;
          const matches = findCurrencyMatches(source).filter((match) => match.currency !== currency);
          if (matches.length > 0) {
            targets.push({ node, current: node.nodeValue, source, matches });
          }
        }
      }

      if (characters >= MAX_BATCH_CHARACTERS || performance.now() >= deadline) {
        break;
      }
    }
    return { targets, done, steps };
  }

  function yieldToPage() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  async function scan(roots, { restore, convert }, signal) {
    const currency = settings.currency || DEFAULT_SETTINGS.currency;
    const compactMode = settings.compactMode === true;
    const rates = {};
    const requested = new Set();
    let conversions = 0;
    let remaining = MAX_SCAN_STEPS;
    let rateError;

    try {
      for (const root of roots) {
        if (!isInScope(root)) {
          continue;
        }

        const walker = walkNodes(root);
        let done = false;
        while (!done && remaining > 0 && !signal.aborted) {
          const batch = collectBatch(walker, restore, convert, currency, remaining);
          remaining -= batch.steps;
          done = batch.done;
          const missing = new Set();
          for (const { matches } of batch.targets) {
            for (const match of matches) {
              if (!requested.has(match.currency)) {
                missing.add(match.currency);
                requested.add(match.currency);
              }
            }
          }

          if (missing.size > 0) {
            try {
              const response = await requestExchangeRates([...missing], currency, signal);
              Object.assign(rates, response.rates);
              if (response.warning) {
                console.warn("Exchange-rate warning:", response.warning);
              }
            } catch (error) {
              rateError = error;
            }
          }

          if (signal.aborted) {
            break;
          }
          for (const { node, current, source, matches } of batch.targets) {
            if (node.nodeValue !== current || !isInScope(node)) {
              continue;
            }
            if (source !== current && matches.some(({ currency }) => !rates[currency])) {
              continue;
            }
            const result = convertCurrencies(source, matches, rates, currency, compactMode);
            if (result.count === 0 || result.text.length > MAX_BATCH_CHARACTERS) {
              continue;
            }
            if (result.text !== current) {
              writeText(node, result.text);
              conversions += result.count;
            }
            nodeState.set(node, { originalText: source, processedText: result.text });
          }
          if (!done || roots.length > 1) {
            await yieldToPage();
          }
        }

        if (signal.aborted) {
          return { ok: false, error: "Processing was interrupted." };
        }
        if (remaining === 0) {
          break;
        }
      }

      return rateError && conversions === 0
        ? { ok: false, error: getErrorMessage(rateError) }
        : { ok: true, conversions };
    } finally {
      pendingConversions = Math.min(Number.MAX_SAFE_INTEGER, pendingConversions + conversions);
      flushStats();
    }
  }

  function startScan(roots, options) {
    scanController = new AbortController();
    activeScanRestores = options.restore;
    activeScan = scan(roots, options, scanController.signal)
      .catch((error) => ({ ok: false, error: getErrorMessage(error) }))
      .finally(() => {
        activeScan = null;
        activeScanRestores = false;
        scanController = null;
        scheduleProcessing();
      });
    return activeScan;
  }

  function takeDirtyRoots() {
    const roots = [...dirtyRoots].filter((root) => {
      let depth = 0;
      for (let parent = root.parentNode; parent; parent = parent.parentNode) {
        if (dirtyRoots.has(parent) || ++depth > MAX_SCAN_DEPTH) {
          return false;
        }
      }
      return true;
    });
    dirtyRoots.clear();
    return roots;
  }

  function scheduleProcessing(delay = PROCESS_DELAY_MS) {
    if (processTimeout !== null || activeScan || manualOperation || !settingsLoaded ||
        extensionContextInvalidated || (!fullScanPending && dirtyRoots.size === 0)) {
      return;
    }

    processTimeout = setTimeout(() => {
      processTimeout = null;
      const roots = fullScanPending ? [document.body] : takeDirtyRoots();
      dirtyRoots.clear();
      const restore = restorePending;
      fullScanPending = false;
      restorePending = false;
      startScan(roots, { restore, convert: settings.autoProcess !== false });
    }, delay);
  }

  function stopObserving() {
    mutationObserver?.disconnect();
    observedBody = null;
    clearTimeout(processTimeout);
    processTimeout = null;
    dirtyRoots.clear();
  }

  function startObserving() {
    if (mutationObserver) {
      return;
    }

    mutationObserver = new MutationObserver((records) => {
      if (observedBody !== document.body) {
        observedBody = document.body;
        scanController?.abort();
        restorePending ||= activeScanRestores;
        fullScanPending = true;
        dirtyRoots.clear();
      }

      for (const root of dirtyRoots) {
        if (!root.isConnected) {
          dirtyRoots.delete(root);
        }
      }
      let remaining = MAX_MUTATION_ENTRIES;
      recordsLoop: for (const record of records) {
        if (dirtyRoots.size >= MAX_DIRTY_ROOTS || --remaining < 0) {
          break;
        }

        if (record.type === "characterData") {
          const node = record.target;
          if (lastWrite.get(node) !== node.nodeValue && observedBody?.contains(node)) {
            lastWrite.delete(node);
            dirtyRoots.add(node);
          }
        } else if (observedBody?.contains(record.target)) {
          for (const node of record.addedNodes) {
            if (--remaining < 0) {
              break recordsLoop;
            }
            if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) {
              dirtyRoots.add(node);
              if (dirtyRoots.size >= MAX_DIRTY_ROOTS) {
                break;
              }
            }
          }
        }
      }
      scheduleProcessing();
    });
    observePage();
  }

  function observePage() {
    observedBody = document.body;
    mutationObserver.observe(document.documentElement, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  function applySettings(changes) {
    const restart = Object.hasOwn(changes, "currency") || Object.hasOwn(changes, "compactMode");
    const toggled = Object.hasOwn(changes, "autoProcess");

    if (toggled && settings.autoProcess === false) {
      stopObserving();
      if (!manualOperation) {
        scanController?.abort();
        restorePending ||= activeScanRestores;
        fullScanPending = restorePending;
      }
    } else if (toggled) {
      if (mutationObserver) {
        observePage();
      } else {
        startObserving();
      }
      fullScanPending = true;
    }

    if (restart) {
      scanController?.abort();
      restorePending = true;
      fullScanPending = true;
    }

    scheduleProcessing(0);
  }

  async function loadSettings() {
    const stored = await extensionApi.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
    settings = { ...DEFAULT_SETTINGS, ...stored, ...settings };
    settingsLoaded = true;
    if (settings.autoProcess !== false) {
      startObserving();
      fullScanPending = true;
      scheduleProcessing(0);
    }
  }

  async function processManually(convert) {
    if (manualOperation) {
      return { ok: false, error: "A manual operation is already running." };
    }

    manualOperation = true;
    scanController?.abort();
    clearTimeout(processTimeout);
    processTimeout = null;
    try {
      await settingsReady;
      if (extensionContextInvalidated) {
        return { ok: false, error: "The extension context is no longer available." };
      }
      if (!settingsLoaded) {
        await loadSettings();
      }
      await activeScan;
      dirtyRoots.clear();
      fullScanPending = false;
      restorePending = false;
      return await startScan([document.body], { restore: true, convert });
    } finally {
      manualOperation = false;
      scheduleProcessing();
    }
  }

  extensionApi.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action !== "reprocess" && request.action !== "clearCache") {
      return false;
    }
    processManually(request.action === "reprocess")
      .then(sendResponse)
      .catch((error) => {
        markContextInvalidated(error);
        sendResponse({ ok: false, error: getErrorMessage(error) });
      });
    return true;
  });

  extensionApi.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "sync" || extensionContextInvalidated) {
      return;
    }

    const updates = {};
    for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
      const change = changes[key];
      if (change && change.oldValue !== change.newValue) {
        updates[key] = change.newValue ?? fallback;
      }
    }
    Object.assign(settings, updates);
    if (settingsLoaded && Object.keys(updates).length > 0) {
      applySettings(updates);
    }
  });

  const settingsReady = loadSettings().catch((error) => {
    if (!markContextInvalidated(error)) {
      console.warn("Error reading conversion settings:", getErrorMessage(error));
    }
  });
})();
