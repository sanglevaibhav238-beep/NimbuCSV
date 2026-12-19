# NimbuCSV reference

## Input contract

Only UTF-8 text is accepted. An optional byte order mark is removed. The first record must contain non-empty, unique column names. Header matching for uniqueness ignores outer whitespace, case and equivalent Unicode composition. Original labels are retained. Use double quotes around fields containing the separator, a quote or a line break. Double a quote to include it inside a quoted field.

Auto detection counts unquoted delimiters in the header. Highest count wins. Ties use comma, tab, semicolon and pipe in that order. Override with the paste dialog or `--sep`. Input is strict. Extra columns, short rows, stray quotes, characters following a closed quote and unsupported controls fail with a location. Empty fields are retained. For example, in a three-column file an empty row is `,,`. A completely empty physical line has one field and fails the width check in a wider file.

Both browser and CLI parse the entire input in memory. Bounds are defined by `limits` in [nimbu.js](nimbu.js). A browser edit can add up to another 2 MiB of net cell content. Re-exported files can exceed the input bound.

## Checks and conversions

The browser and CLI run the same engine. Only exact known column names get a suggested type. The defaults are `order: "ask"`, `trim: false` and `dedupe: false`.

| Type | Behavior |
| --- | --- |
| Text | Preserves values including leading zeros. Outer whitespace is removed only when trim is on. |
| Rupees (`money`) | Accepts ungrouped, Indian or Western groups, optional ₹, INR, Rs or Rs., a sign or accounting parentheses and zero to two decimal places. Supports Latin and Devanagari digits. Maximum trimmed length is 90. Extra decimals, scientific notation and broken grouping stay text and are flagged. Exact totals use BigInt paise. |
| Date | Accepts year first or year last with a four-digit year and a consistent slash, dot or hyphen. Checks the calendar and exports ISO dates as text. There are no time zones or times of day. |

In `ask` mode the engine resolves year-last dates only if unambiguous. For example, `13/01/2026` and `01/13/2026` both become `2026-01-13`. If both numbers could be the month and differ, the value stays unresolved. Explicit `dmy` or `mdy` rejects dates that conflict with that order. Year-first dates are always read year-month-day.

A duplicate means the parsed fields match exactly, including case and spaces, after manual edits and before automatic formatting. The default keeps every occurrence. Deduplication keeps the first instance. Two legitimately distinct transactions can have identical fields. Check the source before enabling it. Empty strings in optional numeric and date columns are accepted and excluded from amount counts.

## CLI

```sh
node cli.js --help
node cli.js sample.csv --check --json
node cli.js sample.csv --order dmy --dedupe --csv checked.csv
node cli.js sample.csv --types text,date,text,money,text --xlsx checked.xlsx
```

| Flag | Purpose |
| --- | --- |
| `--sep auto` | Accepts `auto`, `comma`, `semi`, `tab` or `pipe`. |
| `--order ask` | Accepts `ask`, `dmy` or `mdy`. |
| `--types` | Comma-separated types, one per column. Use `text`, `date` or `money`. |
| `--trim`, `--dedupe` | Turn on the respective optional rules. |
| `--json` | Print diagnostics as JSON without source values, header labels or totals. |
| `--rules policy.json` | Use a saved rules file. Requires an exact header match. Can't be combined with manual settings. |
| `--check` | Stop before writing data if flags remain. A kept duplicate is a flag. An omitted repeat is recorded separately. |
| `--csv path`, `--xlsx path` | Select one output. Existing paths are never overwritten. |

Exit 0 indicates successful processing, possibly with flags if `--check` was omitted. Exit 1 means `--check` found flags. Exit 2 means parsing, options or I/O failed. Diagnostics go to stdout on a completed analysis. Errors go to stderr. The CLI accepts a regular input file.

### Saved rules

A browser rules download contains headers and settings. Check those headers before sharing. This example matches the sample.

```json
{
  "version": 1,
  "header": ["Invoice", "Date", "Item", "Amount", "City"],
  "delimiter": ",",
  "options": {
    "types": ["text", "date", "text", "money", "text"],
    "order": "dmy",
    "trim": false,
    "dedupe": true
  }
}
```

## JavaScript

```js
const fs = require('node:fs');
const n = require('./nimbu');
const writeWorkbook = require('./workbook');
const table = n.parse(n.decode(fs.readFileSync('sample.csv')));
const report = n.review(table, { order: 'dmy', dedupe: true });
console.log(n.diagnostics(report).issues);
fs.writeFileSync('example.xlsx', writeWorkbook(report), { flag: 'wx' });
```

- `decode(bytes)` validates UTF-8 and the size of a Uint8Array.
- `parse(text, delimiter = 'auto')` returns `{ header, rows, delimiter }`. Pass an actual delimiter character to override detection.
- `review(table, options = {})` accepts a table returned by `parse`. It produces `records` with cells and flags, `stats`, `totals` and `headerIssues`. The original input table remains unmodified. Use the parser for all external input.
- `parseMoney(text)` returns integer paise as a BigInt or `null`. `decimal(paise, true)` returns an Indian-grouped decimal string. `parseDate(text, order)` returns either `{ value }` or `{ issue }`.
- `diagnostics(report)` returns `{ stats, issues, omitted }`. Indexes in the exported diagnostics are one-based, including the header as record 1. A null column indicates a row-level issue. Columns inside the engine's raw report and totals are zero-based for array access.
- `csv(report)` returns a string. `require('./workbook')(report)` returns a Uint8Array. Pass only a report produced by the engine.
- `InputError` has a stable `code` and optional location as `record` and `column` (zero if not applicable). Input failures include `size`, `encoding`, `empty`, `quote`, `width`, `character`, `long`, `limit`, `separator`, `noRows`, `header` and `options`.

## Outputs

**Excel.** The Data sheet contains the included rows in input order. Review identifies input record, output row, column and unresolved flags or omissions. Both sheets have a frozen header and filters. Amounts are numeric if their normalized value fits 15 digits including the two paise positions. Longer amounts are exact in the browser total and stored as text with a flag in the workbook. Dates use ISO text. Original IDs and formula-like strings use literal text cells. The writer emits a ZIP package with no compression, macros, formulas or external links. Workbook notes are in English.

**CSV.** Comma-separated UTF-8 with a byte order mark, CRLF endings and all values quoted. Formula-like text including headers receives a leading apostrophe. The preview shows the logical value before that CSV-specific change. Valid numeric negatives remain numbers. Spreadsheet importers vary. Prefer the workbook for text-sensitive values and inspect untrusted input. CSV re-import is not a lossless type-preserving round trip.

**Report.** `badMoney`, `badDate`, `ambiguous`, `duplicate`, `blank`, `precise` and `formula` are inspection flags. Counts of formatted cells compare the currently edited values with the normalized values. The browser's Changes filter also includes manual edits and skipped rows. An export includes every retained row regardless of filter or pagination.
