# AGENTS.md

## Project

`currency-lang-translator` is a Manifest V3 extension for Chrome, Firefox, and Safari on macOS. It converts detected prices in the DOM into the user's selected currency.

When working in this repo, robustness comes before feature creep. If something fails, the correct behavior is to degrade safely and leave the original page intact.

## Real stack

- Plain JavaScript, no TypeScript, no bundler, no transpiler
- Chrome uses `background-worker.js` to load the shared `utils.js` and `background.js`. Firefox and Safari use the shared scripts in a background page.
- `content.js` detects and updates prices on supported pages.
- `background.js` handles network calls, rate limiting, caching, and serialized statistics.
- `popup.html` + `popup.js` handle manual actions and settings.
- `utils.js` provides shared helpers and selects `browser` with a `chrome` fallback.
- Use `extensionApi.storage.sync` for settings and stats and `extensionApi.storage.local` for rate-cache snapshots.

Do not assume missing tooling. Before proposing Vite, E2E tests, or large refactors, verify that they are actually needed for the requested change.

## Language conventions

- Write `README.md`, `AGENTS.md`, and inline source-code comments in English.
- Keep comments short, technical, and useful; remove stale "refactor" or edit-instruction comments when touching nearby code.
- User-facing examples may include non-English text only when needed to demonstrate currency detection behavior, but the explanation around them should stay in English.

## Repo map

- [manifest.json](manifest.json): permissions, hosts, popup, content scripts, and background entry points
- [background-worker.js](background-worker.js): Chrome service-worker entry point
- [content.js](content.js): text/currency detection, observers, and DOM mutation
- [background.js](background.js): exchange-rate fetches, persisted cache, serialized statistics, and cross-context messaging
- [popup.html](popup.html): popup UI
- [popup.js](popup.js): settings read/write, manual actions, and feedback
- [utils.js](utils.js): small shared utilities
- [README.md](README.md): product documentation

## Architecture rules

### 1. Network and privacy

- All external API `fetch` calls must live in `background.js`.
- `content.js` must not talk to the internet directly.
- Never send page text outside the browser.
- If privacy is unclear, choose the more conservative behavior.

### 2. Cross-context contracts

- All popup, content script, and background communication must go through explicit messages.
- If an `extensionApi.runtime.onMessage.addListener(...)` handler uses `sendResponse` asynchronously, it must `return true`.
- When changing an `action` name or message payload, review every sender and receiver across all 3 contexts.

### 3. DOM robustness

- The DOM of third-party sites is hostile, unstable, and large.
- Every mutation must be idempotent or at least avoid visible duplication.
- Do not process `SCRIPT`, `STYLE`, `NOSCRIPT`, `IFRAME`, or irrelevant nodes.
- Put limits on observers, caches, retries, and batch work.
- On parse, API, or messaging failures, keep the original text.

### 4. Security and CSP

- Respect MV3 and CSP constraints strictly.
- Do not introduce `eval`, inline scripts, unsanitized HTML, or dynamic code execution.
- In popup and content code, prefer `textContent`/`nodeValue` over `innerHTML` unless there is a strong reason and the content is fully controlled.

### 5. State and persistence

- Keep defaults aligned across popup, background, and real runtime behavior.
- Use `storage.sync` only for small user preferences and state.
- Use memory or `storage.local` for technical caches in the worker.
- Do not depend on the service worker staying alive.

## Priorities when changing code

1. Fix correctness and current failures before adding new features.
2. Remove duplication and silent overrides.
3. Reduce coupling between `content.js`, `background.js`, and `popup.js`.
4. Make DOM mutation more predictable.
5. Keep permissions and external traffic to the minimum required.

## Current fragile areas

- Currency detection is intentionally conservative. Decimal commas, period thousands groups, and prices split across DOM text nodes remain unchanged.
- A bare `¥` is treated as JPY. Explicit `CN¥`, `CNY`, or `RMB` identifies CNY; review ambiguous symbols carefully when changing patterns.
- Dynamic pages can replace text nodes after detection. Apply conversions only when the node still contains the text that was examined, and restore original text only when it still matches the extension's output.
- Keep `README.md` aligned with observed behavior and limitations whenever conversion rules change.

## Recommended work flow

1. Read the files you will change. Check `manifest.json` when the change affects script loading, permissions, or page scope.
2. If the change crosses contexts, define the message contract first.
3. Make the smallest patch that fixes the real problem.
4. Review side effects on rate limiting and DOM duplication.
5. Follow the validation steps below for the files and behavior affected.

## Syntax and manifest validation

For JavaScript changes, run the applicable checks:

```sh
node --check content.js
node --check background.js
node --check background-worker.js
node --check popup.js
node --check utils.js
```

If you touch `manifest.json`, check that it still parses as JSON:

```sh
node -e "JSON.parse(require('node:fs').readFileSync('manifest.json', 'utf8'))"
```

## Source of Truth

- `manifest.json` for permissions, script contexts, host access, and browser entry points.
- `background-worker.js`, `background.js`, `content.js`, `popup.js`, and `utils.js` for runtime behavior and cross-context contracts.
- `README.md` and this file for product scope, privacy rules, and manual QA expectations.

## Preferred Skills

- Use `frontend-visual-audit` for popup layout and interaction polish. For DOM conversion behavior, follow the functional QA below.

## Preferred MCPs

- Use Context7 for Chrome Extension, Web API, and browser runtime API verification.
- Use chrome-devtools for popup/layout/manual validation and page-DOM behavior checks.

## Engineering Heuristics

- DRY: prefer one source of truth for stable logic, contracts, and constants. Extract shared behavior when repetition is real and the same fix would otherwise need to be repeated.
- YAGNI: do not add speculative features, extension points, flags, or abstractions for hypothetical future needs.
- KISS: choose the simplest implementation that is easy to explain, test, and change.
- Simple is not easy: invest in small focused functions and clear structure instead of the fastest large-function shortcut.
- Accept small local duplication temporarily when the right abstraction is not yet clear. Extract only when it improves readability and maintainability.

## NEVER Rules

- NEVER send page text to an external API.
- NEVER call external APIs directly from `content.js`.
- NEVER assume third-party DOM structure is stable enough to justify broad or destructive rewrites.

## Manual QA required for functional changes

Load or reload the extension in Chrome using the [README installation steps](README.md#installation). For shared runtime, background entry-point, or manifest changes, also check affected flows in Firefox and Safari on macOS. Record any browser you could not check.

1. The popup opens without errors and saves settings.
2. **Process** works on the active tab and **Clear Cache** restores text that still matches the extension's output.
3. No page text is sent to external services.
4. Currency conversion still works on a page with real prices.
5. No errors appear in either the page console or the service-worker console.
6. On dynamic pages, there are no obvious duplicates or reprocessing loops.

Test at least:

- one static page
- one dynamic or infinite-scroll page

## File-specific guidance

### `manifest.json`

- Change permissions or host permissions only when truly required.
- If you add an external host, justify it in code and in the README.
- Keep `matches` and `exclude_matches` as narrow as possible.

### `content.js`

- Its job is to detect, decide, and apply visual changes in the page.
- Do not add direct external API calls here.
- Avoid new full-DOM passes if visibility or mutation signals can be reused.
- Do not introduce new sources of double conversion.

### `background.js`

- Centralize fetch, cache, retries, and backoff here.
- Any new timeout or retry must be bounded.
- If you change caches or statistics, think about worker suspension and safe recovery.

### `popup.js` and `popup.html`

- Keep changes small, clear, and reversible.
- Every UI option must have consistent persistence and clear feedback.
- Do not advertise a capability in the popup unless the code actually supports it.

### `utils.js`

- Keep it small. Only stable shared helpers belong here.
- If a helper starts knowing too much about domain logic, it probably belongs elsewhere.

## Definition of done

A change is ready when it:

- fixes the bug or requested improvement without breaking MV3 flow
- does not expand permissions or external surface area unnecessarily
- does not violate the no-page-text-exfiltration rule
- passes the syntax and functional checks applicable to the change

## Incorrect vs Correct

- Incorrect: call external rates APIs directly from `content.js`.
- Correct: keep network access in `background.js` and never send page text outside the browser.

- Incorrect: rename a message `action` or payload shape in one context only.
- Correct: treat popup, background, and content messaging as one explicit cross-context contract and update every sender and receiver together.

- Incorrect: use `innerHTML` or broad DOM rewrites for convenience.
- Correct: prefer narrow, idempotent text-node mutations that leave the original page stable when anything fails.

## What not to do

- Do not invent a build step for small changes.
- Do not add dependencies without a clear reason.
- Do not hide broken contracts behind `try/catch`.
- Do not increase observers, timers, or retries without explicit limits.
- Do not prioritize new features over fixing the current foundation.
