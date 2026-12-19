# Data handling and security reports

NimbuCSV is designed for local processing. Use a copy of your input. The page keeps data in memory and downloads files on request. It includes no analytics, server endpoint, external script, remote font or automatic upload. The CLI reads the chosen files and writes a new output path. Downloads, clipboard contents, synced folders, browser extensions and device backups are outside the tool's control.

Use the workbook for formula-like input. The writer stores text as literal strings. CSV exports prefix detected formula-like strings with an apostrophe. CSV readers have different rules and may reinterpret text after a save or import. Inspect files from unknown sources before opening them. Diagnostics omit values and headers but still reveal counts and positions. Saved rules contain the header names.

Use only invented data in public reports. If the repository has **Security → Report a vulnerability**, use the private report form. Otherwise, request a private contact channel from the maintainer without disclosing sensitive details. Include the affected version, reader and a minimal synthetic example in the private report. Never send customer data, real credentials or account recovery details.
