'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const engine = require('./nimbu');
const workbook = require('./workbook');
const { parse, review, parseDate, parseMoney, decimal, diagnostics, csv } = engine;
const sample = fs.readFileSync(path.join(__dirname,'sample.csv'),'utf8');
const check = (input, cfg) => review(parse(input), cfg);
const fails = (action, code) => assert.throws(action, e => e instanceof engine.InputError && e.code === code);

test('BOM, quoted delimiters, embedded CRLF, quotes and terminal delimiter', () => {
  const data = parse('\ufeff"Name, alias",Memo,X\r\n"Jo ""J""","a\r\nb",\r\n');
  assert.deepEqual(data.header, ['Name, alias','Memo','X']);
  assert.deepEqual(data.rows, [['Jo "J"','a\r\nb','']]);
});
test('quoted header separators do not affect detection', () => {
  for (const sep of [';','\t','|',',']) {
    const a = parse('"A,,,B"' + sep + 'C\n1' + sep + '2');
    assert.equal(a.delimiter,sep);
    assert.deepEqual(a.rows,[['1','2']]);
  }
});
test('manual separator override works', () => {
  assert.equal(parse('one,two\n1,2','|').header.length,1);
  fails(() => parse('a\nb',':'),'separator');
});
test('last quoted empty cell is retained',() => assert.deepEqual(parse('A\n""').rows,[['']]));
test('logical record number survives embedded newlines',() => {
  assert.throws(() => parse('a,b\n"x\ny",z\n1,2,3'),{code:'width',record:3});
});
test('empty files and missing records fail explicitly',() => {
  fails(() => parse(' \n '),'empty');
  fails(() => parse('id,amount\r\n'),'noRows');
});
test('headers must be distinct and non-empty',() => {
  for (const s of ['A, a ','a,','é,e\u0301']) fails(() => parse(s+'\nb,c'),'header');
});
test('reject broken or partially quoted values',() => {
  for (const s of ['"open','"x"z','a"b']) fails(() => parse('Value\n' + s),'quote');
});
test('control bytes and invalid UTF-8 fail explicitly', () => {
  fails(() => parse('Name\nBad\0Text'),'character');
  fails(() => engine.decode(Uint8Array.of(0xff,0xff)),'encoding');
});
test('input, cell, column and record limits', () => {
  fails(() => parse('a\n' + '₹'.repeat(700000)), 'size');
  fails(() => parse('a\n' + 'x'.repeat(16001)), 'long');
  fails(() => parse('x,'.repeat(100) + 'y\nz'), 'limit');
  fails(() => parse('A\n' + '1\n'.repeat(10001)), 'limit');
  fails(() => parse('a,b,c,d,e,f,g,h,i,j\n' + '1,2,3,4,5,6,7,8,9,0\n'.repeat(10000)), 'limit');
});
test('Indian and Western comma grouping', () => {
  for (const s of ['₹1,23,456.78','123,456.78','Rs. 123456.78','inr 1,23,456.78'])
    assert.equal(parseMoney(s),12345678n);
  assert.equal(parseMoney('99,99,99,999.1'),99999999910n);
  assert.equal(parseMoney('123,456,789'),12345678900n);
});
test('Devanagari and accounting negatives preserve sign', () => {
  assert.equal(parseMoney('(₹३,२००.४)'),-320040n);
  assert.equal(parseMoney('₹ -12'),-1200n);
  assert.equal(parseMoney('−25.09'),-2509n);
  assert.equal(parseMoney('-0.00'),0n);
  assert.equal(parseMoney('०.०१'),1n);
});
test('invalid groups, arithmetic, extra decimals and repeated signs are rejected',() => {
  for (const s of ['1,,222','12,40','12,345,67','1.222','(.75)','--1','-₹-5','(₹-2)','2e4','5+1','1.','₹','', 'USD 1', '9'.repeat(91)])
    assert.equal(parseMoney(s),null,s);
});
test('integer paise round-trip over a deterministic range',() => {
  for (let i = -300; i <= 300; i++) {
    const p = BigInt(i) * 123456789123n;
    assert.equal(parseMoney(decimal(p,true)),p);
    assert.equal(parseMoney(decimal(p)),p);
  }
  assert.equal(decimal(-123456789n,true),'-12,34,567.89');
});
test('exact aggregate, valid zero included, invalid and blank excluded',() => {
  const r = check('Amount\n0.10\n0.20\n0\nwrong\n""');
  assert.deepEqual(r.totals,[{column:0,amount:'0.30',display:'0.30',count:3}]);
  assert.equal(r.stats.review,2);
});
test('long values retain exact decimals and stay text in Excel', () => {
  const r = check('Amount\n9999999999999999.99\n0.01');
  assert.equal(r.totals[0].amount,'10000000000000000.00');
  assert.equal(r.records[0].cells[0].numeric,false);
  assert.equal(r.records[0].issues[0].code,'precise');
});
test('ambiguous dates are retained until an order is selected',() => {
  assert.equal(parseDate('03/04/2026').issue,'ambiguous');
  assert.equal(parseDate('03/04/2026','mdy').value,'2026-03-04');
  assert.equal(parseDate('03/04/2026','dmy').value,'2026-04-03');
  assert.equal(parseDate('03/03/2026').value,'2026-03-03');
});
test('unambiguous local dates, strict orders and ISO',() => {
  assert.equal(parseDate('३१/१२/२०२६').value,'2026-12-31');
  assert.equal(parseDate('12.31.2026').value,'2026-12-31');
  assert.equal(parseDate('12.31.2026','dmy').issue,'badDate');
  assert.equal(parseDate('2026-2-4','mdy').value,'2026-02-04');
});
test('real calendar validation including leap-century rule',() => {
  assert.equal(parseDate('29/02/2000').value,'2000-02-29');
  for (const s of ['0000-01-01','29/02/1900','2023-02-29','31/04/2026','3-2/2026','00/01/2026','10/11/26','today'])
    assert.equal(parseDate(s).issue,'badDate',s);
});
test('header mapping in three languages with conservative text fallback',() => {
  assert.deepEqual(['Invoice','Order_Date','रक्कम','तारीख','राशि','Amount (INR)','account number'].map(engine.infer),
    ['text','date','money','date','money','money','text']);
});
test('invalid configuration fails before any changes',() => {
  for (const o of [{order:'guess'},{dedupe:'yes'},{types:['number']},{types:[]},{typess:[]}])
    fails(() => check('A\nb',o),'options');
});
test('column overrides preserve text including zeros and outer whitespace', () => {
  assert.equal(check('date,amount\n 0001 ,0005',{types:['text','text']}).records[0].cells[0].value,' 0001 ');
  assert.equal(check('ID\n 0001 ',{trim:true}).records[0].cells[0].value,'0001');
});
test('duplicate matching uses exact raw fields, even with trim enabled', () => {
  const r = check('ID,Amount\n01,10\n01,10\n01,10.0\n 01,10',{dedupe:true,trim:true});
  assert.equal(r.stats.output,3);
  assert.equal(r.totals[0].amount,'30.00');
  assert.deepEqual(diagnostics(r).omitted,[{record:3,first:2}]);
});
test('formula guards apply to headers, leading whitespace and full-width markers', () => {
  const r = check('=header,Amount\n"  =2",-40\n"＠text",₹10\n"+note",50\n"\tHi",20');
  const parsed = parse(csv(r));
  assert.equal(r.stats.guarded,5);
  assert.equal(parsed.header[0],"'=header");
  assert.equal(parsed.rows[0][1],'-40.00');
  for (const row of parsed.rows) assert.ok(row[0].startsWith("'"));
});
test('diagnostics are one-based and exclude personal data and totals', () => {
  const summary = diagnostics(check('Name,Amount\nAarav,₹wow'));
  assert.deepEqual(summary.issues,[{code:'badMoney',column:2,record:2}]);
  assert.doesNotMatch(JSON.stringify(summary),/Name|Aarav|₹wow|amount/i);
});
test('sample has exactly three review rows and includes the duplicate by default', () => {
  const r = check(sample);
  assert.equal(r.totals[0].display,'1,33,917.20');
  assert.deepEqual(diagnostics(r).issues.map(i => i.record),[3,6,8]);
  assert.equal(r.stats.changes,9);
});
test('guided sample exercise ends with 7 rows and no issues', () => {
  const r = check(sample.replace('₹12,40','1240'),{dedupe:true,order:'dmy'});
  assert.equal(r.totals[0].display,'1,34,267.20');
  assert.equal(r.stats.output,7);
  assert.deepEqual(diagnostics(r).issues,[]);
  assert.equal(parse(csv(r)).rows[0][0],'00041');
});
test('review does not mutate an input table', () => {
  const table = parse(sample);
  const old = JSON.stringify(table);
  review(table,{trim:true,dedupe:true});
  assert.equal(JSON.stringify(table),old);
});
test('quoted CSV text round trips under deterministic mixed inputs', () => {
  const tokens = ['x',',','\n','"','\r','₹','पुणे','🟩',' ','&','\t'];
  let seed = 73;
  const raw = Array.from({length:250}, (_,i) => [String(i),
    'v' + Array.from({length:18},() => tokens[(seed = seed * 16807 % 2147483647) % tokens.length]).join('')]);
  const rows = raw.map(([i,s]) => i + ',"' + s.replaceAll('"','""') + '"').join('\r\n');
  assert.deepEqual(parse(csv(check('ID,Value\r\n' + rows))).rows,raw);
});
test('workbook writes literal text, escapes markup and contains no formula nodes', () => {
  const bytes = workbook(check('Text,Amount\n"=2+2",123\n"<b>&",0.4'));
  const xml = Buffer.from(bytes).toString('utf8');
  assert.match(xml,/&lt;b&gt;&amp;/);
  assert.match(xml,/t="inlineStr"><is><t xml:space="preserve">=2\+2/);
  assert.doesNotMatch(xml,/<f[ >]/);
  assert.match(xml,/t="n"><v>123.00/);
  assert.equal(xml.slice(0,2),'PK');
});
test('workbook is deterministic and column references pass Z', () => {
  const a = Array.from({length:100},(_,n) => 'name' + n).join(',');
  const r = check(a + '\n' + a);
  assert.deepEqual(workbook(r),workbook(r));
  assert.match(Buffer.from(workbook(r)).toString(),/r="CV2"/);
});

function cli(...args) {
  return spawnSync(process.execPath,[path.join(__dirname,'cli.js'), ...args],
    {encoding:'utf8',cwd:__dirname});
}
function temp(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'nimbucsv-'));
  t.after(() => fs.rmSync(directory,{recursive:true,force:true}));
  return filename => path.join(directory,filename);
}
test('CLI JSON can fail a quality gate with no output file', t => {
  const p = temp(t)('out.csv');
  const r = cli('sample.csv','--json','--check','--csv',p);
  assert.equal(r.status,1);
  assert.equal(JSON.parse(r.stdout).issues.length,3);
  assert.equal(fs.existsSync(p),false);
});
test('CLI malformed headers, missing files and bad options exit 2', t => {
  const p = temp(t)('bad.csv');
  fs.writeFileSync(p,'a,a\n1,2');
  assert.equal(cli(p).status,2);
  assert.equal(cli('missing.csv').status,2);
  assert.equal(cli('sample.csv','--types','money').status,2);
  assert.equal(cli('sample.csv','--order','guess').status,2);
  assert.equal(cli('sample.csv','--xlsx','A','--csv','B').status,2);
});
test('CLI successful writes are exclusive', t => {
  const p = temp(t)('out.xlsx');
  assert.equal(cli('sample.csv','--xlsx',p).status,0);
  const bytes = fs.readFileSync(p);
  assert.equal(cli('sample.csv','--csv',p).status,2);
  assert.deepEqual(fs.readFileSync(p),bytes);
});
test('saved rules require exact headers and cannot mix with overrides', t => {
  const p = temp(t);
  const a = p('a.csv'), cfg = p('rules.json');
  fs.writeFileSync(a,'code|price\n0001|200\n0001|200');
  fs.writeFileSync(cfg,JSON.stringify({version:1,delimiter:'|',header:['code','price'],options:{types:['text','money'],dedupe:true}}));
  assert.equal(cli(a,'--rules',cfg,'--check','--csv',p('out.csv')).status,0);
  assert.deepEqual(parse(fs.readFileSync(p('out.csv'),'utf8')).rows,[['0001','200.00']]);
  assert.equal(cli(a,'--rules',cfg,'--trim').status,2);
  fs.writeFileSync(a,'price|code\n200|0001');
  assert.equal(cli(a,'--rules',cfg).status,2);
});
test('portable build matches the checked-in sources',() => {
  const r = spawnSync(process.execPath,[path.join(__dirname,'build.js'),'--check']);
  assert.equal(r.status,0);
});

test('10,000 valid records retain their totals through workbook creation', () => {
  const records = Array.from({length:10000}, (_,i) => [i,'21/07/2026','123.45','रंग'].join(','));
  const r = check('ID,Date,Amount,Item\n' + records.join('\n'));
  assert.equal(r.stats.output,10000);
  assert.equal(r.stats.review,0);
  assert.equal(r.totals[0].display,'12,34,500.00');
  assert.ok(Buffer.from(workbook(r)).includes(Buffer.from('ref="A1:D10001"')));
});

test('every translation has three values, including all static UI labels', () => {
  const dictionary = require('node:vm').runInNewContext(
    fs.readFileSync(path.join(__dirname,'languages.js'),'utf8') + '\nwords');
  const html = fs.readFileSync(path.join(__dirname,'shell.html'),'utf8');
  for (const [, key] of html.matchAll(/data-label="([^"]+)"/g)) assert.ok(dictionary[key], key);
  for (const [key, labels] of Object.entries(dictionary)) {
    assert.equal(labels.length,3,key);
    assert.ok(labels.every(s => typeof s === 'string' && s.trim()),key);
  }
});

test('unexpected formula-style header alone fails the check gate', t => {
  const a = temp(t)('demo.csv');
  fs.writeFileSync(a,'=header,ID\nnormal,00078');
  const run = cli(a,'--check','--json');
  assert.equal(run.status,1);
  const data = JSON.parse(run.stdout);
  assert.deepEqual(data.issues,[{record:1,column:1,code:'formula'}]);
  assert.equal(data.stats.review,0);
});

test('data remains local in the generated page and all sample flags are reproducible', () => {
  const html = fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/<script[^>]*\ssrc=|<link[^>]*\shref=|<iframe/i);
  const bundled = JSON.parse(html.match(/const DEMO = (.*);/)[1]);
  assert.deepEqual(diagnostics(check(bundled)),diagnostics(check(sample)));
});
