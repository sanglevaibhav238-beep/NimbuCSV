'use strict';
// Build the portable application deterministically, offline and without a bundler.
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
const source = ['nimbu.js', 'workbook.js', 'languages.js', 'ui.js'].map(read).join('\n');
const demo = JSON.stringify(read('sample.csv')).replace(/</g, '\\u003c');
const html = read('shell.html').replace('/* STYLE */', () => read('style.css'))
  .replace('/* SCRIPT */', () => "'use strict';\nconst DEMO = " + demo + ';\n' + source);
if (process.argv.includes('--check')) {
  if (html !== read('index.html')) throw new Error('Rebuild index.html with node build.js');
} else fs.writeFileSync(path.join(__dirname,'index.html'), html);
