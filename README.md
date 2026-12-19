# NimbuCSV

**An offline CSV reviewer for Indian spreadsheets.** Check rupee amounts, resolve day/month ambiguity and preserve leading zeros when exporting to Excel.

[Try the sample](#try-the-sample) · [हिन्दी](GUIDE.md#हिन्दी) · [मराठी](GUIDE.md#मराठी) · [CLI and JavaScript](REFERENCE.md) · [Contribute](CONTRIBUTING.md)

A CSV can hold `00041`, `₹1,23,456.70` and `03/04/2026` in the same row. These represent three different decisions. NimbuCSV keeps the invoice number as text, reads the rupees in integer paise and asks you to decide what the date means.

| In the source file | Preview | What happens |
| --- | --- | --- |
| `00041` in Invoice | `00041` | The workbook stores the ID as text. |
| `₹1,23,456.70` | `123456.70` | Both Indian and Western grouping are supported. |
| `१,२८०.५०` | `1280.50` | Devanagari digits work in amount and date columns. |
| `(₹350.00)` | `-350.00` | Parentheses indicate a negative amount. |
| `03/04/2026` | Choose 3 April or 4 March | Resolve one row at a time, or set a date order for the file. |
| `₹12,40` | Flagged | Original text stays visible. No amount is guessed. |
| A second identical row | Flagged | Compare the record numbers before omitting a repeat. |

## Try the sample

1. Download [index.html](index.html) using **Download raw file** on GitHub, or unzip the project and open that file in a recent browser. It contains the entire app. No server, login or installation is needed. A static file preview may disable controls.
2. The built-in [fictional sample](sample.csv) opens automatically. Choose **Review**. Records 3, 6 and 8 need attention. The header counts as record 1.
3. Open **Rules**, pick **Day first** and enable **Skip exact repeats after the first**. Apply. Only the malformed amount should remain.
4. Tap record 6. For this exercise the intended value is `1240`. Enter it in Amount and save. For real files, confirm the intended value at its source.
5. Check for **7 output rows**, **0 rows to review** and a total of **₹1,34,267.20**. Choose **Export → Excel workbook**. Check that the **Data** sheet starts with `00041` and that **Review** records the skipped duplicate.

## Use your own data

- Open a UTF-8 CSV/TSV or paste a rectangular range with headers. If you have a workbook, first save a copy of one sheet as UTF-8 CSV. You can also paste cells directly.
- Check **Rules** before trusting totals. Types are suggested from column names. Keep IDs and phone numbers as Text. Switch between **Original** and **Preview** to inspect changes. A green value in Preview differs from the original.
- Click the rupee total to see all amount columns and their counts. A value such as `7/8` means seven of eight included rows held valid amounts in that column. Blank and invalid amounts are excluded. Repeats count until you choose to omit them.
- Choose Excel for typed IDs and amounts. A CSV contains no cell types. Spreadsheet programs can reinterpret a CSV, including stripping leading zeros. See [output conventions](REFERENCE.md#outputs).
- Export before closing. Work stays in browser memory. The application makes no network requests, uses no external fonts or trackers and saves no local history. Exported files belong to you. Protect them like the source file.

**Scope.** Up to 2 MiB of UTF-8 input, 10,000 data records, 100 columns, 100,000 cells including headers and 16,000 UTF-16 code units per field. A malformed row stops input with its record number. The tool checks formats. Confirm figures and transaction meaning separately.

## Automate a check

Use Node.js 20 or newer. There are no runtime packages to install.

```sh
node cli.js sample.csv --json
node cli.js sample.csv --order dmy --dedupe --xlsx reviewed.xlsx
npm run verify
```

Use `--check` in a data pipeline. It exits 1 on outstanding flags, 2 on invalid input or an I/O failure and 0 on success. The sample deliberately contains flags. Choose **Export → Save rules** in the app to use the same column settings with `--rules` on future files. Manual row edits stay with their original review.

```js
const { parse, review, diagnostics } = require('./nimbu');
const rows = parse('ID,Amount\n00041,"₹1,23,456.70"');
const result = review(rows);
console.log(result.totals[0].amount); // 123456.70
console.log(diagnostics(result).issues); // []
```

The [reference](REFERENCE.md) describes the API, flags and output formats. See [contributing](CONTRIBUTING.md) for the test matrix and build workflow. Report suspected security problems using [these guidelines](SECURITY.md).

## License

[MIT](LICENSE). Contributions and bug reports with invented examples are welcome.
