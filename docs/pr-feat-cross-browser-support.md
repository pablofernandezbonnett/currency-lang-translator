## PR Title

`feat(extension): support Firefox and Safari on macOS`

## Summary

Use one Manifest V3 extension for Chrome, Firefox, and Safari on macOS. The existing popup, conversion logic, and exchange-rate cache are shared across all three browsers.

## Problem / Context

The extension started its background code exclusively as a Chrome service worker. Firefox uses a background event page and requires a stable add-on ID for `storage.sync`. The runtime also relied on the `chrome.*` namespace for promise-based API calls.

## Changes Made

- Declare both background entry points in `manifest.json`. Chrome uses `background-worker.js` to load the shared scripts. Firefox and Safari use the same scripts in a background page.
- Prefer the `browser.*` API with a `chrome.*` fallback. Keep the existing message actions, storage keys, and requested permissions.
- Set a stable Firefox add-on ID and compare old and new settings values before reprocessing the page. Firefox can report unchanged keys in storage notifications.
- Document local installation and manual QA for all three browsers in the [README](../README.md).

## Validation

- [x] Chrome smoke test in a temporary profile. Loaded the extension, saved the target currency in the popup, and verified that an open tab updated automatically.
- [x] Chrome converted prices on static and dynamic pages, preserved an ambiguous price format, and converted an inserted price once.
- [x] Chrome's **Process** action converted prices with automatic processing disabled.
- [x] JavaScript syntax checks passed for all five runtime scripts. The manifest parsed as JSON and `git diff --check` passed.
- [ ] Firefox manual QA.
- [ ] Safari on macOS manual QA.

## How to Test

1. Load the extension using the [installation instructions](../README.md#installation), then reload the test tabs. In Safari, grant the extension access to the test site.
2. Change the target currency in the popup. Close and reopen the popup to confirm the setting was saved, then check that an already-open page updates.
3. Check a static page with prices and a dynamic page that adds prices after load. Confirm each price converts once and ambiguous amounts such as `€1.234,56` stay unchanged.
4. Disable automatic processing, reload a page with prices, and click **Process**. Confirm conversion completes. Click **Clear Cache** and verify the original text is restored on the active page.
5. Check the page and background consoles. In the network inspector, verify that the exchange-rate request contains only currency codes and that page text stays local.

## Compatibility / Rollout

- The shared manifest targets Chrome and Firefox 121 or later. Chrome versions before 121 reject the additional MV3 background declaration.
- Safari keeps `storage.sync` data on the device.
- Reload the unpacked extension in Chrome after updating. Firefox and Safari support temporary local loading for development.
