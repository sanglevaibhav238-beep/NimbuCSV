# Changes

## 0.1.0

Initial source package.

- Offline CSV and TSV review in English, Hindi and Marathi.
- Exact INR totals, Devanagari digit handling, date disambiguation, row editing and optional exact deduplication.
- Typed workbook with separate data and review sheets, guarded CSV, value-free diagnostics and reusable column rules.
- CommonJS API, Node CLI with an optional check gate, deterministic build and automated tests.

### Known boundaries

Input is delimited UTF-8 text. Existing workbooks, PDFs, legacy encodings, formulas, time-of-day fields and multi-currency conversion are outside this version's scope. The app keeps no edit history after closing. Test with a copy and check the export in your spreadsheet reader.
