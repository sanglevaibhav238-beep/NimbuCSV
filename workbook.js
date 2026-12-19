/* Write a small, deterministic, uncompressed Open XML workbook without dependencies. */
'use strict';
const NimbuWorkbook = (() => {
  const encoder = new TextEncoder();
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const sheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const relNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkgNS = 'http://schemas.openxmlformats.org/package/2006/relationships';

  // ZIP requires the CRC-32 of each member, including uncompressed members.
  const table = Uint32Array.from({ length: 256 }, (_, c) => {
    for (let n = 0; n < 8; n++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    return c >>> 0;
  });
  function checksum(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zip(members) {
    const files = Object.entries(members).map(([name, value]) => ({
      name: encoder.encode(name), data: encoder.encode(value)
    }));
    const total = files.reduce((n, f) => n + 76 + 2 * f.name.length + f.data.length, 22);
    const output = new Uint8Array(total);
    const view = new DataView(output.buffer);
    let pos = 0;
    function u16(n) { view.setUint16(pos, n, true); pos += 2; }
    function u32(n) { view.setUint32(pos, n, true); pos += 4; }
    function append(bytes) { output.set(bytes, pos); pos += bytes.length; }
    function header(file) {
      u16(20); u16(0); u16(0); u16(0); u16(33); // v2, stored, 1980-01-01
      u32(file.crc); u32(file.data.length); u32(file.data.length);
      u16(file.name.length); u16(0);
    }
    for (const file of files) {
      file.offset = pos;
      file.crc = checksum(file.data);
      u32(0x04034b50); header(file); append(file.name); append(file.data);
    }
    const start = pos;
    for (const file of files) {
      u32(0x02014b50); u16(20); header(file);
      u16(0); u16(0); u16(0); u32(0); u32(file.offset); append(file.name);
    }
    const size = pos - start;
    u32(0x06054b50); u16(0); u16(0); u16(files.length); u16(files.length);
    u32(size); u32(start); u16(0);
    return output;
  }

  function escape(value) {
    return value.replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('\r', '&#13;');
  }

  function colName(i) {
    let name = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
      name = String.fromCharCode(65 + (n - 1) % 26) + name;
    return name;
  }

  function sheet(header, rows) {
    const widths = header.map(s => Math.min(45, Math.max(14, s.length + 5)));
    const body = [];
    function add(cells, heading = false) {
      const rn = body.length + 1;
      const line = cells.map(({ value, numeric }, i) => {
        const ref = ' r="' + colName(i) + rn + '"';
        widths[i] = Math.min(45, Math.max(widths[i], value.length + 3));
        if (numeric && /^-?\d+\.\d{2}$/.test(value))
          return '<c' + ref + ' s="2" t="n"><v>' + value + '</v></c>';
        const style = heading ? 1 : 0;
        return '<c' + ref + ' s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' +
          escape(value) + '</t></is></c>';
      }).join('');
      body.push('<row r="' + rn + '"' + (heading ? ' ht="23" customHeight="1"' : '') + '>' + line + '</row>');
    }
    add(header.map(value => ({ value })), true);
    for (const row of rows) add(row);
    const range = 'A1:' + colName(header.length - 1) + body.length;
    return xml + '<worksheet xmlns="' + sheetNS + '"><dimension ref="' + range + '"/>' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + widths.map((width, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) +
        '" width="' + width + '" customWidth="1"/>').join('') + '</cols>' +
      '<sheetData>' + body.join('') + '</sheetData><autoFilter ref="' + range + '"/></worksheet>';
  }

  const styles = xml + '<styleSheet xmlns="' + sheetNS + '">' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF164C3A"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function relationships(items) {
    return xml + '<Relationships xmlns="' + pkgNS + '">' + items.map(([type, target], i) =>
      '<Relationship Id="rId' + (i + 1) + '" Type="' + relNS + '/' + type + '" Target="' +
      target + '"/>').join('') + '</Relationships>';
  }
  function workbook(report) {
    const notes = {
      duplicate: 'Exact repeat of input record ', omitted: 'Omitted repeat of input record ',
      badDate: 'Invalid date or wrong order. Kept as text.',
      ambiguous: 'Day and month unclear. Kept as text.',
      badMoney: 'Check grouping, sign or decimals. Kept as text.',
      formula: 'Formula-like text. Stored as a string.',
      precise: 'Long amount. Counted in app total, stored as text.',
      blank: 'Blank record retained.'
    };
    const review = [];
    function note(record, dest, column, reason) {
      review.push([record, dest, column === null ? 'All' : colName(column), reason].map(x => ({ value: String(x) })));
    }
    for (const issue of report.headerIssues) note(1, 1, issue.column, notes[issue.code]);
    const data = [];
    for (const row of report.records) {
      if (row.omit) { note(row.number, '—', null, notes.omitted + row.duplicateOf); continue; }
      data.push(row.cells);
      for (const issue of row.issues)
        note(row.number, data.length + 1, issue.column, notes[issue.code] + (issue.first || ''));
    }
    if (!review.length) note('—', '—', null, 'No outstanding flags from the selected checks.');
    const parts = [
      ['workbook', 'sheet.main'], ['styles', 'styles'], ['worksheets/sheet1', 'worksheet'], ['worksheets/sheet2', 'worksheet']
    ];
    return zip({
      '[Content_Types].xml': xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' + parts.map(([part, type]) =>
          '<Override PartName="/xl/' + part + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.' + type + '+xml"/>'
        ).join('') + '</Types>',
      '_rels/.rels': relationships([['officeDocument', 'xl/workbook.xml']]),
      'xl/workbook.xml': xml + '<workbook xmlns="' + sheetNS + '" xmlns:r="' + relNS +
        '"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/><sheet name="Review" sheetId="2" r:id="rId2"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': relationships([
        ['worksheet', 'worksheets/sheet1.xml'], ['worksheet', 'worksheets/sheet2.xml'], ['styles', 'styles.xml']
      ]),
      'xl/styles.xml': styles,
      'xl/worksheets/sheet1.xml': sheet(report.header, data),
      'xl/worksheets/sheet2.xml': sheet(['Input record', 'Data row', 'Column', 'Review note'], review)
    });
  }
  return workbook;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = NimbuWorkbook;
