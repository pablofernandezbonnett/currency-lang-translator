# Currency Converter Pro

A Manifest V3 extension for Chrome, Firefox, and Safari on macOS. It detects prices in page text and shows inline conversions in the user's preferred currency.

The extension never sends page text to an external service.

The extension is available for local installation from this repository.

## Screenshots

<p>
  <img src="docs/images/popup-showcase-cropped.png" alt="Currency Converter popup" width="360" />
</p>

Popup settings and manual actions.

<p>
  <img src="docs/images/tokyodev-inline-conversion.png" alt="Inline conversion example on TokyoDev" width="960" />
</p>

Inline salary conversion on a real page.

## Project Status

This repository is public as a read-only reference implementation.

- Fork it if you want to adapt it for your own use.
- If you want to contribute directly to this repository, ask for access first.
- Commercial use is not allowed under the default license split.

## Public GitHub Setup

If you want to keep the repository public, forkable, and curated:

- Keep `LICENSE` and `CONTRIBUTING.md` in the repository.
- Treat forks as the supported path for independent development.
- Handle direct collaboration by granting contributor access selectively.

## Features

- Converts detected prices for `USD`, `EUR`, `GBP`, `JPY`, `CNY`, and `KRW`, including compact notation such as `¥7.2M`, full-width yen (`￥`), and Chinese yuan formats such as `CN¥100` and `99 元`
- Keeps exchange rates in a 10-minute background cache, with snapshots in `storage.local`
- Processes matching text nodes in batches, then watches added or edited page regions
- Leaves unsupported or ambiguous amounts unchanged instead of converting part of a number
- Preserves page edits when they replace text previously converted by the extension
- Tracks completed conversions in `storage.sync` and serializes updates from multiple tabs

## Privacy

- The content script does not call external APIs directly.
- Only exchange-rate requests are sent by `background.js`.
- No page text is sent to external services.
- User preferences and conversion stats are stored in `storage.sync`. Safari keeps these values on the device.
- Exchange-rate cache snapshots are stored in `storage.local`.
- The content script runs on top-level `http/https` documents, leaves embedded frames and editable fields alone, and does not use `innerHTML`.

## Project Structure

- `manifest.json`: shared extension configuration, including the background entry points
- `background-worker.js`: service worker entry point for Chrome
- `content.js`: DOM scanning, price detection, and inline conversion
- `background.js`: exchange-rate fetches, cache persistence, and cross-context messages
- `popup.html` / `popup.js`: settings UI and manual actions
- `utils.js`: shared extension API and error handling

## Settings

- Preferred currency
- Message timeout
- Auto-process on page load
- Compact display mode
- Show conversion stats

## Installation

Clone or download this repository. All three browsers use the files in the same project directory.

- **Chrome 121 or later.** Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select this project directory.
- **Firefox 121 or later.** Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `manifest.json`. Firefox removes it when you restart. [Firefox installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)
- **Safari on macOS.** In **Safari → Settings → Advanced**, enable **Show features for web developers**. In the **Developer** settings tab, click **Add Temporary Extension…** and select this directory. Follow any prompts for unsigned extensions and grant access to the websites you want to convert. Safari removes it when you quit or after 24 hours. [Safari installation guide](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)

## Usage

1. Open the popup and choose your preferred currency.
2. Visit a page with visible prices.
3. Let the extension process automatically, or click `Process`.
4. Use `Clear Cache` to drop cached rates and restore converted text in the active page when it still matches the extension's output.

Example:

```text
Original: ¥1,500 for a coffee
Processed: ¥1,500 (≈ €9.27) for a coffee
```

The converted amount above is illustrative; it changes with the fetched rate.

The parser accepts decimal points and comma or space thousands groups, for example `$1,234.56` and `¥7.2M`. It leaves formats such as `€1.234,56`, `$1,23`, and `1.234,56 元` unchanged because their separators are ambiguous. A bare `¥` is treated as JPY; use `CN¥`, `CNY`, or `RMB` to identify CNY. Prices split across separate DOM text nodes are outside the current detection scope.

## External APIs

The background script retrieves rates from `https://api.frankfurter.dev/v1`.

If no valid rate is available for a detected currency, that amount remains unchanged. A manual `Process` request reports a failure when no requested rates can be obtained.

## Development

- Plain JavaScript only
- No bundler
- No transpiler
- No build step required

### Minimum validation

Run syntax checks on the runtime files:

```sh
node --check content.js
node --check background.js
node --check background-worker.js
node --check popup.js
node --check utils.js
```

If you change `manifest.json`, also validate that it remains valid JSON.

### Manual QA

Reload the extension and refresh the test tabs in Chrome, Firefox, and Safari. Verify that:

1. The popup opens and saves settings.
2. `Process` works on the active tab.
3. Currency conversion still works on a static page with prices.
4. Currency conversion still works on a dynamic page.
5. Ambiguous formats remain unchanged, while `CN¥7.2M` converts only once.
6. No obvious duplicate rewrites or processing loops appear.
7. No errors appear in the page console or the extension's background console.

## Chrome Extension References

These official Chrome guides cover the extension concepts most relevant to this project:

- [Get started with Chrome Extensions](https://developer.chrome.com/docs/extensions/get-started): build, load, and distribute an extension.
- [Manifest file format](https://developer.chrome.com/docs/extensions/reference/manifest): Manifest V3 wiring and supported configuration.
- [Extension service worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle): design background work around worker suspension and persisted state.
- [Content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) and [message passing](https://developer.chrome.com/docs/extensions/develop/concepts/messaging): keep page DOM work and cross-context communication predictable.
- [Declare permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions): keep API and host access to the minimum required.
- [Debug extensions](https://developer.chrome.com/docs/extensions/get-started/tutorial/debug): inspect the manifest, service worker, popup, and content-script errors.

## License

See [LICENSE](LICENSE).
