'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const langIndex = () => ['en', 'hi', 'mr'].indexOf($('lang').value);
  const t = id => words[id]?.[langIndex()] || id;
  function icon(id) {
    const url = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(url, 'svg'), use = document.createElementNS(url, 'use');
    svg.setAttribute('class','icon');
    svg.setAttribute('aria-hidden','true');
    use.setAttribute('href', '#i-' + id);
    svg.append(use);
    return svg;
  }
  function button(text, run, cls, glyph) {
    const b = el('button', cls, text);
    if (glyph) b.prepend(icon(glyph));
    b.onclick = run;
    return b;
  }
  function select(label, options, value, id) {
    const s = el('select');
    s.id = id;
    s.setAttribute('aria-label',label);
    for (const [code, title] of options) s.add(new Option(t(title), code));
    s.value = value;
    return s;
  }
  function field(title, input, cls = 'field') {
    const label = el('label', cls);
    label.append(el('span','',title),input);
    return label;
  }
  function box(title, on) {
    const label = el('label');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = on;
    label.append(input, t(title));
    $('body').append(label);
    return input;
  }
  function showError(error) {
    const node = $($('dialog').open ? 'dialogError' : 'error');
    const where = error.record ? t('row') + ' ' + error.record +
      (error.column ? ' · ' + t('columns') + ' ' + error.column : '') + ' — ' : '';
    node.textContent = where + t(words[error.code] ? error.code : 'failed');
    node.hidden = false;
    node.scrollIntoView({block:'nearest'});
  }
  let timer;
  function notify(key) {
    const node = $('notice');
    node.textContent = t(key);
    node.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { node.hidden = true; }, 3500);
  }
  const close = () => $('dialog').close();
  function modal(heading) {
    $('heading').textContent = heading;
    $('dialogError').hidden = true;
    $('body').replaceChildren();
    $('foot').replaceChildren();
    if (!$('dialog').open) $('dialog').showModal();
    $('body').scrollTop = 0;
    return $('body');
  }

  let original, table, result, filename, sample, edited, customRules;
  let filter = 'all', mode = 'after', page = 0;
  const pageSize = 12;
  const changed = row => row.omit || edited.has(row.number) || row.cells.some(cell => cell.changed);
  function load(text, name, isSample, sep = 'auto') {
    const parsed = Nimbu.parse(text, sep);
    if ((edited?.size || customRules) && !confirm(t('replace'))) return;
    original = parsed;
    filename = name;
    sample = isSample;
    reset();
  }
  function reset() {
    table = { ...original, rows: original.rows.slice(), editBytes: 0 };
    edited = new Set();
    customRules = false;
    result = Nimbu.review(table);
    page = 0;
    filter = 'all';
    mode = 'after';
    $('error').hidden = true;
    if ($('dialog').open) close();
    render();
  }
  function rerun(options = result.options) {
    result = Nimbu.review(table, options);
    close();
    mode = 'after';
    render();
  }
  function setFilter(key) {
    filter = key;
    page = 0;
    render();
  }
  function metric(title, number, glyph, click) {
    const stat = button('', click, 'stat');
    const label = el('span', 'stathead');
    label.append(el('span', '', title), icon(glyph));
    const strong = el('strong');
    strong.append(el('span','',number));
    stat.append(label, strong);
    $('metrics').append(stat);
    return stat;
  }
  function message(issue) {
    const prefix = issue.column !== null ? result.header[issue.column] + ' — ' : '';
    return prefix + t(issue.code) + (issue.first ? ' #' + issue.first : '');
  }
  function labelFor(row) {
    return t('detail') + ' ' + row.number + (row.issues.length ? '. ' + row.issues.map(message).join(' ') : '');
  }

  function render() {
    const { stats, records, header, totals } = result;
    const data = { all: records, attention: records.filter(r => r.issues.length), changes: records.filter(changed) };
    const list = data[filter];
    const countPages = Math.max(1, Math.ceil(list.length / pageSize));
    page = Math.min(page, countPages - 1);
    $('filename').textContent = filename || t('clipboard');
    $('sample').hidden = !sample;
    $('clear').hidden = sample;
    $('reset').disabled = !edited.size && !customRules;
    $('metrics').replaceChildren();
    metric(t('rows'), stats.output, 'rows', () => setFilter('all'));
    metric(t('normalized'), stats.changes, 'spark', () => setFilter('changes'));
    metric(t('flagged'), stats.review, 'flag', () => setFilter('attention'));
    if (totals.length) {
      const amount = totals[0];
      const tile = metric(header[amount.column] + ' · ' + amount.count + '/' + stats.output,
        '₹' + amount.display, 'sum', showTotals);
      tile.title = t('totals') + ' • ' + t('sumHelp');
      tile.querySelector('strong').append(icon('next'));
    } else metric(t('columns'), header.length, 'rules', showRules);
    $('filters').replaceChildren();
    for (const key of Object.keys(data)) {
      const b = button(t(key), () => setFilter(key));
      b.append(el('small','',data[key].length));
      b.setAttribute('aria-pressed',filter === key);
      $('filters').append(b);
    }
    $('mode').replaceChildren();
    for (const key of ['before','after']) {
      const b = button(t(key), () => { mode = key; render(); });
      b.setAttribute('aria-pressed',mode === key);
      $('mode').append(b);
    }
    $('warn').hidden = result.headerIssues.length === 0;
    $('warn').textContent = t('headerFlag');
    $('data').replaceChildren();
    if (!list.length) $('data').append(el('div','empty', t(filter === 'attention' ? 'ready' : 'nothing')));
    else renderRows(list.slice(page * pageSize, (page + 1) * pageSize));
    $('tip').textContent = stats.review ? t('left') : t('note');
    const pageInfo = list.length ? (page * pageSize + 1) + '–' +
      Math.min((page + 1) * pageSize, list.length) + ' / ' + list.length : '0 / 0';
    $('summary').textContent = stats.review + ' ' + t('flagged') + '. ' + t(filter) + ' ' + pageInfo;
    const pages = $('pages');
    pages.replaceChildren(el('small','',pageInfo));
    if (countPages > 1) {
      for (const dir of [-1,1]) {
        const b = button('', () => {
          page += dir;
          render();
          $('filters').scrollIntoView({block:'start'});
        }, '', dir < 0 ? 'back' : 'next');
        b.setAttribute('aria-label', t(dir < 0 ? 'previous' : 'next'));
        b.disabled = page + dir < 0 || page + dir >= countPages;
        pages.append(b);
      }
    }
  }

  function renderRows(rows) {
    const grid = el('div','grid'), phone = el('div','phone');
    const tbl = el('table'), body = el('tbody'), head = tbl.createTHead().insertRow();
    const cols = result.header;
    const types = result.options.types;
    const alignment = i => types[i] === 'money' ? 'numeric' : '';
    const before = mode === 'before';
    head.append(el('th','','#'));
    cols.forEach((s, i) => head.append(el('th', alignment(i), s)));
    head.append(el('th'));
    tbl.append(body);
    grid.append(tbl);
    for (const row of rows) {
      const raw = original.rows[row.number - 2];
      const activate = () => editRow(row);
      const cls = row.issues.length ? 'flagged' : row.omit && !before ? 'strike' : '';
      const tr = el('tr', cls);
      tr.onclick = activate;
      tr.title = labelFor(row);
      tr.append(el('td','',row.number));
      const card = button('', activate, 'card ' + cls);
      const top = el('span','top');
      top.append(el('small','',t('row') + ' ' + row.number),icon('edit'));
      const pairs = el('span','pairs');
      card.append(top,pairs);
      const flagCols = new Set(row.issues.map(item => item.column));
      for (let i = 0; i < cols.length; i++) {
        const value = before ? raw[i] : row.cells[i].value;
        const flag = flagCols.has(i);
        const mark = !before && value !== raw[i];
        const v = el('span',flag ? 'warn' : mark ? 'changed' : '');
        if (flag) v.append(icon('flag'));
        const short = value.length > 100 ? value.slice(0,100) + '…' : value;
        v.append(el('span','',short || '—'));
        const td = el('td',alignment(i));
        td.append(v);
        tr.append(td);
        const pair = el('span','pair');
        pair.append(el('small','',cols[i]), v.cloneNode(true));
        pairs.append(pair);
      }
      const rowIssue = row.issues.find(issue => issue.column === null);
      if (rowIssue || row.omit) {
        const note = row.omit ? t('omitted') : message(rowIssue);
        tr.cells[1].append(' ', el('span','warn',note));
        card.append(el('span','warn',note));
      }
      const pencil = button('', null, 'plain', 'edit');
      pencil.setAttribute('aria-label', labelFor(row));
      const action = el('td');
      action.append(pencil);
      tr.append(action);
      body.append(tr);
      phone.append(card);
    }
    $('data').append(grid,phone);
  }

  function showTotals() {
    const body = modal(t('totals'));
    body.append(el('p','',t('sumHelp')));
    for (const sum of result.totals) {
      const div = el('div','block');
      div.append(el('h3','',result.header[sum.column]),el('h2','','₹' + sum.display),
        el('small','',t('counted') + ' · ' + sum.count + ' / ' + result.stats.output));
      body.append(div);
    }
    $('foot').append(button(t('close'),close,'solid'));
  }

  function showRules() {
    const body = modal(t('rules'));
    const opt = result.options;
    const order = select(t('order'),[['ask','ask'],['dmy','dmy'],['mdy','mdy']],opt.order,'order');
    body.append(field(t('order'),order));
    const trim = box('trim',opt.trim);
    const dedupe = box('dedupe',opt.dedupe);
    const block = el('div','block');
    block.append(el('h3','',t('kind')),el('p','',t('typeHelp')));
    const inputs = result.header.map((name,i) => {
      const s = select(name,[['text','text'],['money','money'],['date','date']],opt.types[i],'kind' + i);
      block.append(field(name,s,'split'));
      return s;
    });
    body.append(block);
    $('foot').append(button(t('cancel'),close), button(t('apply'),() => {
      customRules = true;
      page = 0;
      rerun({order:order.value, trim:trim.checked, dedupe:dedupe.checked, types:inputs.map(s => s.value)});
    },'solid'));
  }

  function editRow(row) {
    const body = modal(t('row') + ' #' + row.number);
    const idx = row.number - 2;
    for (const issue of row.issues) {
      const detail = message(issue) + (issue.code === 'duplicate' ? '. ' + t('keepAll') : '');
      body.append(el('div','callout',detail));
    }
    if (row.omit) body.append(el('div','callout',t('omitted') + ' · #' + row.duplicateOf));
    body.append(el('p','',t('editHelp')));
    const inputs = table.rows[idx].map((value,i) => {
      const input = el('textarea');
      input.rows = value.includes('\n') || value.length > 40 ? 3 : 1;
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.value = value;
      input.id = 'value' + i;
      const label = field(result.header[i],input);
      if (row.cells[i].changed) label.append(el('small','changed','→ ' + row.cells[i].value));
      body.append(label);
      if (row.issues.some(f => f.code === 'ambiguous' && f.column === i)) {
        const choices = el('div','cluster choices');
        body.append(el('small','',t('chooseOne')), choices);
        for (const format of ['dmy','mdy']) {
          const iso = Nimbu.parseDate(value,format).value;
          const pretty = new Date(iso + 'T00:00:00Z').toLocaleDateString(document.documentElement.lang + '-IN',
            {year:'numeric', month:'short', day:'numeric', timeZone:'UTC'});
          const choice = button(pretty, () => {
            input.value = iso;
            for (const b of choices.children) b.setAttribute('aria-pressed', b === choice);
          });
          choice.setAttribute('aria-pressed','false');
          choices.append(choice);
        }
        input.oninput = () => {
          for (const b of choices.children) b.setAttribute('aria-pressed','false');
        };
      }
      return input;
    });
    function replace(values) {
      try {
        values.forEach((v,i) => Nimbu.validateCell(v,row.number,i+1));
        // Bound the combined edits even if many rows are individually valid.
        const size = new TextEncoder().encode(values.join('')).length;
        const prior = new TextEncoder().encode(table.rows[idx].join('')).length;
        const delta = size - prior;
        if (table.editBytes + delta > Nimbu.limits.bytes) throw new Nimbu.InputError('size');
        table.editBytes += delta;
        table.rows[idx] = values;
        if (values.some((v,i) => v !== original.rows[idx][i])) edited.add(row.number);
        else edited.delete(row.number);
        rerun();
      } catch (e) { showError(e); }
    }
    if (edited.has(row.number)) $('foot').append(button(t('undoRow'), () => replace(original.rows[idx]),'link'));
    $('foot').append(button(t('cancel'),close), button(t('save'),() => replace(inputs.map((input,i) => {
      const old = table.rows[idx][i];
      return input.value === old.replace(/\r\n?/g,'\n') ? old : input.value;
    })),'solid'));
  }

  function showPaste() {
    const body = modal(t('paste'));
    const paste = el('textarea');
    paste.id = 'pasted';
    paste.rows = 6;
    paste.spellcheck = false;
    paste.autocomplete = 'off';
    paste.setAttribute('aria-label',t('paste'));
    paste.placeholder = 'Invoice,Date,Amount\n0001,31/12/2026,"₹1,250.00"';
    const sep = select(t('sep'),[['auto','auto'],[',','comma'],['\t','tab'],[';',';'],['|','|']],'auto','sep');
    body.append(el('p','',t('pasteHelp')),paste,field(t('sep'),sep,'split'));
    $('foot').append(button(t('cancel'),close), button(t('inspect'),() => {
      try { load(paste.value,'',false,sep.value); }
      catch (e) { showError(e); }
    },'solid'));
    paste.focus();
  }

  function download(ext, mime, make) {
    try {
      const blob = new Blob([make()],{type:mime});
      const link = el('a');
      const name = (filename || 'sheet').replace(/\.[^.]+$/,'').replace(/[^A-Za-z0-9_-]/g,'_').slice(0,64);
      link.download = (name || 'sheet') + '-nimbu.' + ext;
      link.href = URL.createObjectURL(blob);
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href),30000);
      close();
      notify('downloaded');
    } catch (error) { showError(error); }
  }

  function showExport() {
    const body = modal(t('download'));
    body.append(el('p','',t('rows') + ' • ' + result.stats.output + '. ' + t('allExport')));
    if (result.stats.review || result.headerIssues.length) body.append(el('div','callout',t('pending')));
    const tile = (label, help, ext, mime, make) => {
      const b = button('',() => download(ext,mime,make),'tile');
      const text = el('span','',label + '  ·  .' + ext);
      text.append(el('small','',t(help)));
      b.append(text,icon('export'));
      body.append(b);
    };
    tile(t('excel'),'excelHelp','xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      () => NimbuWorkbook(result));
    tile('CSV','csvHelp','csv','text/csv;charset=utf-8',() => Nimbu.csv(result));
    tile(t('report'),'reportHelp','report.json','application/json',() => JSON.stringify(Nimbu.diagnostics(result),null,2));
    tile(t('config'),'configHelp','rules.json','application/json',() =>
      JSON.stringify({version:1, header:result.header, delimiter:result.delimiter, options:result.options},null,2));
  }

  function guide() {
    const body = modal(t('guide'));
    const list = el('ol');
    for (let i = 1; i <= 4; i++) list.append(el('li','',t('how'+i)));
    body.append(list,el('small','',t('limit')));
    $('foot').append(button(t('again'),() => load(DEMO,'sample.csv',true)),button(t('close'),close,'solid'));
  }
  async function readFile(file) {
    if (!file) return;
    try {
      if (file.size > Nimbu.limits.bytes) throw new Nimbu.InputError('size');
      if (/\.xlsx?$/i.test(file.name)) throw new Nimbu.InputError('encoding');
      load(Nimbu.decode(await file.arrayBuffer()),file.name,false);
    } catch (error) { showError(error); }
  }

  function localize() {
    document.documentElement.lang = $('lang').value;
    for (const node of document.querySelectorAll('[data-label]')) {
      node.textContent = t(node.dataset.label);
      if (node.dataset.icon) node.prepend(icon(node.dataset.icon));
    }
    $('lang').setAttribute('aria-label',t('language'));
    $('dismiss').setAttribute('aria-label',t('close'));
    $('error').hidden = true;
  }
  $('lang').onchange = () => { localize(); render(); };
  $('open').onclick = () => $('file').click();
  $('file').onchange = event => { readFile(event.target.files[0]); event.target.value = ''; };
  $('paste').onclick = showPaste;
  $('guide').onclick = guide;
  $('rules').onclick = showRules;
  $('export').onclick = showExport;
  $('reset').onclick = () => { if (confirm(t('restore'))) reset(); };
  $('clear').onclick = () => {
    if (confirm(t('clear'))) {
      edited.clear();
      customRules = false;
      load(DEMO,'sample.csv',true);
    }
  };
  $('dismiss').onclick = close;
  $('dialog').onclose = () => {
    if ($('dialog').open) return;
    $('body').replaceChildren();
    $('foot').replaceChildren();
  };
  document.addEventListener('dragover',e => {
    e.preventDefault();
    if (!$('dialog').open) $('hero').classList.add('dropping');
  });
  document.addEventListener('dragleave',() => $('hero').classList.remove('dropping'));
  document.addEventListener('drop',e => {
    e.preventDefault();
    $('hero').classList.remove('dropping');
    if (!$('dialog').open) readFile(e.dataTransfer.files[0]);
  });
  localize();
  load(DEMO,'sample.csv',true);
})();
