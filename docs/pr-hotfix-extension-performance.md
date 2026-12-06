## PR Title

`fix(extension): bound page processing and prevent duplicate conversions`

## Summary

Limit how much work the currency converter does at once on busy pages in Chrome, Firefox, and Safari. Leave the original text in place when a price cannot be processed safely.

## Incident

Two system freezes were reported while using Safari on a MacBook Pro M3 Max. One WebKit WebContent report showed memory rising from 3.84 GB to 17.66 GB in 88 seconds, with about 90% CPU usage and JavaScriptCore `JSON.stringify` frames. The audit found several ways the extension could add CPU and memory pressure. The cause of the freezes remains unconfirmed.

## Changes

- Bound DOM traversal and price detection by time, nodes, and text size. Process exact text mutations and keep the pending work queue capped.
- Register listeners once, ignore the extension's own writes, and skip copied text that already shows a conversion. Stop observing when automatic processing is disabled.
- Share in-flight requests for the same currency pair, batch statistics writes, and keep rate-cache clears ordered with pending writes.
- Document the trade-off in the [README](../README.md#usage). During a burst of updates some prices may be skipped. **Process** can rescan the page.

## Validation

- [x] Chrome automated smoke test covered static and dynamic prices, duplicate prevention, currency changes, pausing, **Process**, and **Clear Cache**.
- [x] Firefox automated test covered temporary installation, static and dynamic prices, and duplicate prevention. WebDriver blocked access to the popup.
- [x] Simulated both background entry points and verified request deduplication, cache clearing during concurrent work, and batched statistics with reset.
- [x] JavaScript syntax checks and `git diff --check` passed.
- [ ] Manual checks in Chrome, Firefox, and Safari on macOS.

## Manual Checks

1. Reload the extension and open a static page with prices. Change the currency in the popup and check that the open page updates.
2. On a dynamic page, add a price and replace a converted node with a copy of its rendered text. Each price should show at most one conversion.
3. Disable automatic processing, add a price, and run **Process**. Then use **Clear Cache** and check that conversions on the active page are restored where the original text is known.
4. In Safari, compare CPU and memory with the extension enabled and disabled on the same dynamic page in Web Inspector. Start with a small workload and stop if resource use climbs sharply.

## Rollout

Reload the extension and refresh the test tabs. The manifest, requested permissions, and message actions are unchanged.
