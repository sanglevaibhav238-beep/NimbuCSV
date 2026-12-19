/* NimbuCSV • Offline CSV review engine • MIT */
'use strict';

const Nimbu = (() => {
  const limits = Object.freeze({ bytes: 2097152, rows: 10000, fields: 100000, columns: 100, length: 16000 });
  const separators = [',', '\t', ';', '|'];
  const kinds = ['text', 'money', 'date'];
  const orders = ['ask', 'dmy', 'mdy'];
  const unsupported = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\p{Cs}]/u;

  class InputError extends Error {
    constructor(code, record = 0, column = 0) {
      super(code + (record ? ' at record ' + record : '') + (column ? ', column ' + column : ''));
      this.name = 'InputError';
      Object.assign(this, { code, record, column });
    }
  }

  function validateCell(value, record, column) {
    if (typeof value !== 'string' || unsupported.test(value)) throw new InputError('character', record, column);
    if (value.length > limits.length) throw new InputError('long', record, column);
  }

  // Count only unquoted separators in the header. Ties favor comma, then tab.
  function detect(text) {
    const counts = [0, 0, 0, 0];
    let quoted = false;
    for (const c of text) {
      if (c === '"') quoted = !quoted;
      if (quoted) continue;
      if (c === '\n' || c === '\r') break;
      const pos = separators.indexOf(c);
      if (pos !== -1) counts[pos]++;
    }
    return separators[counts.indexOf(Math.max(...counts))];
  }

  // Strict rectangular input. Quoted line breaks belong to their field.
  function parse(source, delimiter = 'auto') {
    if (typeof source !== 'string') throw new InputError('encoding');
    if (source.length > limits.bytes || new TextEncoder().encode(source).length > limits.bytes)
      throw new InputError('size');
    const text = source.replace(/^\ufeff/, '');
    if (!text.trim()) throw new InputError('empty');
    if (delimiter === 'auto') delimiter = detect(text);
    if (!separators.includes(delimiter)) throw new InputError('separator');
    let row = [], value = '', quoted = false, closed = false, count = 0;
    const records = [];
    function fail(code) { throw new InputError(code, records.length + 1, row.length + 1); }
    function pushField() {
      if (++count > limits.fields || row.length >= limits.columns) fail('limit');
      validateCell(value, records.length + 1, row.length + 1);
      row.push(value);
      value = '';
      closed = false;
    }
    function pushRecord() {
      pushField();
      if (records.length > limits.rows) fail('limit');
      if (records.length && records[0].length !== row.length)
        throw new InputError('width', records.length + 1);
      records.push(row);
      row = [];
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') value += c;
        else if (text[i + 1] === '"') { value += '"'; i++; }
        else { closed = true; quoted = false; }
      } else if (c === delimiter) pushField();
      else if (c === '\n' || c === '\r') {
        pushRecord();
        if (c === '\r' && text[i + 1] === '\n') i++;
      } else if (closed) fail('quote');
      else if (c === '"') {
        if (value.length) fail('quote');
        quoted = true;
      } else value += c;
      if (value.length > limits.length) fail('long');
    }
    if (quoted) fail('quote');
    if (row.length || value.length || closed) pushRecord();
    const header = records.shift();
    const seen = new Set();
    header.forEach((label, i) => {
      const key = label.trim().normalize('NFC').toLowerCase();
      if (!key || seen.has(key)) throw new InputError('header', 1, i + 1);
      seen.add(key);
    });
    if (!records.length) throw new InputError('noRows');
    return { header, rows: records, delimiter };
  }

  const digits = str => str.replace(/[०-९]/g, c => String(c.charCodeAt(0) - 0x966));

  // Parse without converting through floating point or silently rounding.
  function parseMoney(input) {
    let s = digits(input.trim()).replace(/^−/, '-');
    if (!s || s.length > 90) return null;
    const inBrackets = s.startsWith('(') && s.endsWith(')');
    if (inBrackets) s = s.slice(1, -1).trim();
    const parts = /^([+-]?)\s*(₹|INR|Rs\.?)?\s*([+-]?)\s*([0-9,]+)(?:\.([0-9]{1,2}))?$/i.exec(s);
    if (!parts) return null;
    const [, before, , after, whole, fraction = ''] = parts;
    if ((before && after) || (inBrackets && (before || after))) return null;
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})$/.test(whole)) return null;
    const amount = BigInt(whole.replaceAll(',', '') + fraction.padEnd(2, '0'));
    return (inBrackets || before === '-' || after === '-') ? -amount : amount;
  }

  function decimal(paise, group = false) {
    const negative = paise < 0n;
    const abs = negative ? -paise : paise;
    const rupees = (abs / 100n).toString();
    const prefix = group && rupees.length > 3
      ? rupees.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + rupees.slice(-3)
      : rupees;
    return (negative ? '-' : '') + prefix + '.' + String(abs % 100n).padStart(2, '0');
  }

  function parseDate(text, order = 'ask') {
    if (!orders.includes(order)) throw new InputError('options');
    const s = digits(text.trim());
    const iso = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/.exec(s);
    const local = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/.exec(s);
    if (!iso && !local) return { issue: 'badDate' };
    let year, month, day;
    if (iso) [year, month, day] = [+iso[1], +iso[3], +iso[4]];
    else {
      const a = +local[1], b = +local[3];
      year = +local[4];
      if (!a || !b || !year) return { issue: 'badDate' };
      if (order === 'ask' && a <= 12 && b <= 12 && a !== b) return { issue: 'ambiguous' };
      const monthFirst = order === 'mdy' || (order === 'ask' && b > 12);
      [month, day] = monthFirst ? [a, b] : [b, a];
    }
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month]) return { issue: 'badDate' };
    return { value: [year.toString().padStart(4, '0'), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-') };
  }

  function infer(label) {
    const key = label.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s*\((?:₹|inr|rs\.?)\)$/i, '').trim();
    if (/^(amount|debit|credit|total|price|cost|balance|sales|unit price|राशि|रक्कम|किंमत|जमा|खर्च|मूल्य|रुपये)$/.test(key)) return 'money';
    if (/^(date|txn date|transaction date|invoice date|order date|payment date|दिनांक|तारीख|तिथि)$/.test(key)) return 'date';
    return 'text';
  }

  function formulaLike(value) {
    return /^[\s\p{Cf}]*[=+@\-＝＋＠－]/u.test(value) || /^[\t\r\n]/.test(value);
  }

  function settings(table, options = {}) {
    const allowed = ['types', 'order', 'trim', 'dedupe'];
    if (!options || typeof options !== 'object' || Array.isArray(options) ||
        Object.keys(options).some(key => !allowed.includes(key))) throw new InputError('options');
    const cfg = { order: 'ask', trim: false, dedupe: false, types: table.header.map(infer), ...options };
    if (!Array.isArray(cfg.types) || cfg.types.length !== table.header.length ||
        !Array.from(cfg.types).every(type => kinds.includes(type)) || !orders.includes(cfg.order) ||
        typeof cfg.trim !== 'boolean' || typeof cfg.dedupe !== 'boolean') throw new InputError('options');
    return cfg;
  }

  function review(table, options = {}) {
    const cfg = settings(table, options);
    const sums = cfg.types.map((kind, column) => kind === 'money' ? { column, paise: 0n, count: 0 } : null);
    const seen = new Map();
    const stats = { input: table.rows.length, output: 0, changes: 0, review: 0, duplicates: 0, guarded: 0 };
    const records = table.rows.map((raw, index) => {
      const number = index + 2;
      const key = JSON.stringify(raw);
      const duplicateOf = seen.get(key);
      if (duplicateOf) stats.duplicates++;
      else seen.set(key, number);
      const omit = Boolean(cfg.dedupe && duplicateOf);
      const issues = [];
      if (duplicateOf && !omit) issues.push({ code: 'duplicate', column: null, first: duplicateOf });
      if (!omit && raw.every(v => !v.trim())) issues.push({ code: 'blank', column: null });
      const cells = raw.map((original, column) => {
        const type = cfg.types[column];
        let value = cfg.trim ? original.trim() : original;
        let issue, numeric = false;
        if (original.trim() && type === 'money') {
          const paise = parseMoney(original);
          if (paise === null) issue = 'badMoney';
          else {
            value = decimal(paise);
            if (!omit) { sums[column].paise += paise; sums[column].count++; }
            numeric = value.replace(/[-.]/g, '').length <= 15;
            if (!numeric) issue = 'precise';
          }
        } else if (original.trim() && type === 'date') {
          const result = parseDate(original, cfg.order);
          if (result.issue) issue = result.issue;
          else value = result.value;
        }
        const guarded = !numeric && formulaLike(value);
        if (guarded && !omit) stats.guarded++;
        if (issue && !omit) issues.push({ code: issue, column });
        if (guarded && !omit) issues.push({ code: 'formula', column });
        if (value !== original && !omit) stats.changes++;
        return { value, numeric, guarded, changed: value !== original };
      });
      if (!omit) stats.output++;
      if (issues.length) stats.review++;
      return { number, duplicateOf, omit, issues, cells };
    });
    const headerIssues = [];
    table.header.forEach((key, column) => {
      if (formulaLike(key)) { headerIssues.push({ column, code: 'formula' }); stats.guarded++; }
    });
    const totals = sums.filter(Boolean).map(({ column, paise, count }) => ({
      column, amount: decimal(paise), display: decimal(paise, true), count
    }));
    return { header: table.header.slice(), delimiter: table.delimiter, options: cfg, stats, records, totals, headerIssues };
  }

  // A minimal diagnostic report. Deliberately omit raw values, header names and totals.
  function diagnostics(report) {
    const issues = report.headerIssues.map(issue => ({ record: 1, ...issue }));
    const omitted = [];
    for (const row of report.records) {
      if (row.omit) omitted.push({ record: row.number, first: row.duplicateOf });
      for (const issue of row.issues) issues.push({ record: row.number, ...issue });
    }
    return { stats: report.stats, issues: issues.map(issue => ({
      ...issue, column: issue.column === null ? null : issue.column + 1
    })), omitted };
  }

  function csv(report) {
    const quote = (value, guard) => '"' + (guard ? "'" : '') + value.replaceAll('"', '""') + '"';
    const lines = [report.header.map(s => quote(s, formulaLike(s))).join(',')];
    for (const row of report.records) {
      if (!row.omit) lines.push(row.cells.map(cell => quote(cell.value, cell.guarded)).join(','));
    }
    return '\ufeff' + lines.join('\r\n') + '\r\n';
  }

  function decode(bytes) {
    if (bytes.byteLength > limits.bytes) throw new InputError('size');
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { throw new InputError('encoding'); }
  }
  return Object.freeze({ parse, review, csv, decode, diagnostics, infer, parseMoney, decimal, parseDate,
    limits, InputError, validateCell, formulaLike });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Nimbu;
