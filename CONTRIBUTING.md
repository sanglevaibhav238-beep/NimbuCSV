# Contributing to NimbuCSV

A useful contribution can be a confusing example, a clearer translation or a regression test. Please open a small issue before a change that reinterprets existing files.

## Reproduce the problem

Use one or two **invented** rows with column names. Include the version, device, selected language, delimiter, date order, column types, expected result and observed result. Do not post a real invoice, customer file or private screenshot. For suspected security problems see [SECURITY.md](SECURITY.md).

## Build and test

Use Node.js 20 or later. There is no dependency installation step for the main checks.

```sh
node build.js
npm run verify
```

The checked-in `index.html` is generated from `shell.html`, `style.css`, `sample.csv`, `nimbu.js`, `workbook.js`, `languages.js` and `ui.js`. Edit the sources, rebuild and include the updated portable file. The CLI uses the engine and writer directly. The optional GitHub Actions workflow runs the same verification on Node 22 and 24.

For an independent workbook and browser check, use Python 3.10 or later in an isolated environment with Playwright, openpyxl and a compatible Chromium installed.

```sh
python -m pip install playwright openpyxl
python -m playwright install chromium
python browser_check.py
```

Alternatively, set `CHROMIUM_PATH` to an existing compatible Chromium binary. Tests open the local file, exercise all three languages at five viewport widths and read actual downloads. The test fails if the page makes an HTTP(S) request. Viewport tests approximate a phone's layout. Reports from real browsers and spreadsheet programs are particularly useful.

## Review checklist

- Include an input that failed before the change and a test for the corrected behavior.
- Check positive and negative amounts, missing fields, large IDs and date ambiguity. Preserve exact paise in the engine.
- Keep the app usable offline. Render untrusted strings with text nodes. Test a malicious-looking string as literal data.
- Add new messages to all three columns in `languages.js`. Test small screens and keyboard navigation.
- Update the reference if a flag, type, output contract or exit code changes.
- Keep pull requests focused. Explain tradeoffs and include only synthetic fixtures.

## Ideas for a first contribution

1. Add a fixture covering a real export format, with all fields replaced by fictional values.
2. Improve Marathi or Hindi text after trying the sample with a first-time user.
3. Test literal IDs and dates in a different spreadsheet reader. Record the reader version and the exact mismatch.
