#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const { parseArgs } = require('node:util');
const engine = require('./nimbu');
const workbook = require('./workbook');

const usage = [
  'NimbuCSV 0.1.0   |   node cli.js file.csv [options]',
  '  --check                       Exit 1 if any flags remain',
  '  --json                        Print diagnostics without data values',
  '  --order ask|dmy|mdy           Date policy (default ask)',
  '  --sep auto|comma|tab|pipe|semi',
  '  --types text,date,money       One type per column, in order',
  '  --trim                        Trim outer whitespace',
  '  --dedupe                      Omit repeated exact records',
  '  --rules file.json             Use saved settings with matching headers',
  '  --xlsx output.xlsx            Write Data and Review sheets',
  '  --csv output.csv              Write guarded comma-separated UTF-8',
  '  --help                        Show this text',
  'Use one output format at a time. Existing files are never replaced.',
  'Input must be UTF-8. Invalid input, options or file errors exit 2.'
].join('\n');

function read(path) {
  const info = fs.statSync(path);
  if (!info.isFile() || info.size > engine.limits.bytes) throw new Error('Expected a regular file up to 2 MiB.');
  return engine.decode(fs.readFileSync(path));
}

function main() {
  const bool = { type: 'boolean' }, str = { type: 'string' };
  const { values: flags, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      json: bool, check: bool, trim: bool, dedupe: bool, help: bool,
      order: str, types: str, sep: str, rules: str, xlsx: str, csv: str
    }
  });
  if (flags.help) return console.log(usage);
  if (positionals.length !== 1 || ('xlsx' in flags && 'csv' in flags)) throw new Error(usage);
  const source = read(positionals[0]);
  let table, options;
  if ('rules' in flags) {
    if (['order','types','sep','trim','dedupe'].some(k => k in flags))
      throw new Error('Use saved rules or manual options separately.');
    let rules;
    try { rules = JSON.parse(read(flags.rules)); }
    catch { throw new Error('Cannot read rules JSON.'); }
    if (rules?.version !== 1 || ![',','\t',';','|'].includes(rules.delimiter) ||
        !Array.isArray(rules.options?.types)) throw new Error('Invalid rules file.');
    table = engine.parse(source, rules.delimiter);
    if (JSON.stringify(table.header) !== JSON.stringify(rules.header))
      throw new Error('Headers differ from the rules file. Check order and spelling.');
    options = rules.options;
  } else {
    const sep = new Map([['auto','auto'],['comma',','],['tab','\t'],['pipe','|'],['semi',';']]);
    const delimiter = sep.get(flags.sep ?? 'auto');
    if (!delimiter) throw new Error('Invalid --sep. See --help.');
    table = engine.parse(source, delimiter);
    options = { order: flags.order ?? 'ask', trim: !!flags.trim, dedupe: !!flags.dedupe };
    if ('types' in flags) options.types = flags.types.split(',');
  }
  const result = engine.review(table, options);
  const diagnostics = engine.diagnostics(result);
  const s = result.stats;
  if (flags.json) console.log(JSON.stringify(diagnostics));
  else {
    console.log('Records: %d in, %d out | Changed cells: %d | Flagged rows: %d | Repeat rows: %d',
      s.input, s.output, s.changes, s.review, s.duplicates);
    for (const flag of diagnostics.issues.slice(0, 30))
      console.log('Record %d, column %s: %s%s', flag.record, flag.column ?? 'all', flag.code,
        flag.first ? ' of record ' + flag.first : '');
    if (diagnostics.issues.length > 30) console.log('Use --json for all flags.');
  }
  if (flags.check && diagnostics.issues.length) { process.exitCode = 1; return; }
  if ('xlsx' in flags || 'csv' in flags) {
    const bytes = 'xlsx' in flags ? workbook(result) : engine.csv(result);
    fs.writeFileSync(flags.xlsx ?? flags.csv, bytes, { flag: 'wx', mode: 0o600 });
  }
}

try { main(); }
catch (error) {
  const msg = error instanceof engine.InputError ? error.message :
    error.code === 'EEXIST' ? 'Output already exists. Choose a new path.' :
    error.code ? 'File or option error (' + error.code + '). See --help.' : error.message;
  console.error('NimbuCSV: ' + msg);
  process.exitCode = 2;
}
