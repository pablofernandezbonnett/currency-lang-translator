# Currency Converter Pro

Currency Converter Pro shows prices in your chosen currency alongside the original. If you choose euros, a price like `¥1,500` might appear as `¥1,500 (≈ €9.27)`.

Works in Chrome and Firefox, and in Safari on macOS. Supports USD, EUR, GBP, JPY, CNY, and KRW.

<p>
  <img src="docs/images/tokyodev-inline-conversion.png" alt="Original salary and inline currency conversion on TokyoDev" width="960" />
</p>

[See the popup settings](docs/images/popup-showcase-cropped.png).

## Installation

Clone or download this repository, then load it directly in your browser.

- **Chrome 121 or later.** Open `chrome://extensions/`, enable **Developer mode**, and select the project directory with **Load unpacked**.
- **Firefox 121 or later.** Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `manifest.json`. Firefox removes the extension when it restarts.
- **Safari on macOS.** Under **Safari → Settings → Advanced**, enable **Show features for web developers**. In the **Developer** settings tab, choose **Add Temporary Extension…** and select the project directory. Follow the unsigned-extension prompt and grant access to the sites you want to convert. Safari removes the extension when you quit or after 24 hours.

## Usage

Pick a currency in the popup. By default, prices convert as pages load and as new prices appear. To convert the current page on demand, click **Process**. **Clear Cache** clears saved rates and undoes conversions on the current page wherever the site has left the converted text alone.

Formats like `$1,234.56` and `¥7.2M` work. A plain `¥` means Japanese yen. For Chinese yuan, use a marker like `CN¥`, `CNY`, or `RMB`. The extension skips prices with decimal commas or periods as thousands separators, such as `€1.234,56`. It also skips prices split across separate pieces of page text. If it can't get a rate, it leaves the price as it is.

The extension limits how much it scans at once. On busy pages, some prices may be missed during a burst of updates. Click **Process** to scan the current page again. Very long pieces of text and text that already looks converted are skipped.

## Privacy

Page text stays in your browser. The extension sends currency codes such as `JPY` and `EUR` to request a rate. It stores rates locally and saves your settings and conversion count in the browser. In Safari, those settings and counts stay on the device. [Frankfurter exchange rates](https://frankfurter.dev/)

## Development

The extension uses plain JavaScript and Manifest V3. Start with [AGENTS.md](AGENTS.md) to find your way around the code and run the checks. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to fork or contribute.

## Browser Extension References

### Chrome Extension References

- [Get started with Chrome Extensions](https://developer.chrome.com/docs/extensions/get-started)
- [Extension service worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)
- [Debug extensions](https://developer.chrome.com/docs/extensions/get-started/tutorial/debug)

### Firefox Extension References

- [Load and reload a temporary extension](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)
- [Manifest V3 background scripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)
- [Debug extensions in Firefox](https://extensionworkshop.com/documentation/develop/debugging/)

### Safari Extension References

- [Run a Safari web extension locally](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)
- [Check Safari web extension API and manifest compatibility](https://developer.apple.com/documentation/safariservices/assessing-your-safari-web-extension-s-browser-compatibility)
- [Troubleshoot Safari web extensions](https://developer.apple.com/documentation/safariservices/troubleshooting-your-safari-web-extension)

## License

Source code and runtime files use PolyForm Noncommercial 1.0.0. Documentation and visual assets use CC BY-NC-SA 4.0. See [LICENSE](LICENSE) for details.
