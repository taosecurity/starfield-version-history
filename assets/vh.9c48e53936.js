/* Starfield Version History page script: reads versions.csv and builds the page. */
(function () {
  var KINDS = [["Launch", 45, 85], ["Major update", 140, 50], ["Patch", 205, 65], ["Hotfix", 340, 60], ["Beta", 275, 50], ["Creation Kit only", 25, 75], ["Pre-release", 220, 12]];
  var FIELDS = ['Date', 'Version', 'Kind', 'Highlights', 'SteamDB', 'Bethesda', 'Also'];
  var kindInfo = {}; KINDS.forEach(function (k) { kindInfo[k[0]] = k; });
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (a) { n.setAttribute(a, attrs[a]); });
    if (text != null) n.textContent = text;
    return n;
  }
  // style rules, not style attributes, carry the hues (the page's CSP has no inline styles): kd<n> is a kind, h<n> a hue
  function kindClass(kind) { var i = KINDS.indexOf(kindInfo[kind]); return 'kd' + (i < 0 ? 2 : i); }
  var YEAR_HUES = [205, 140, 275, 45, 340];

  // CSV reader: commas between fields, "double quotes" around text that has commas, "" for a quote inside
  function parseCSV(text) {
    var rows = [], row = [], f = '', q = false, line = 1, start = 1;
    text = text.replace(/^﻿/, '');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
        else if (c === '"') q = false;
        else { if (c === '\n') line++; f += c; }
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\r') {}
      else if (c === '\n') { row.push(f); rows.push({ line: start, cells: row }); row = []; f = ''; line++; start = line; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push({ line: start, cells: row }); }
    return { rows: rows, openQuote: q, line: start };
  }

  // a real calendar day in YYYY-MM-DD form (Date.parse accepts 2026-02-31 in some browsers)
  function validDate(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
    if (!m) return false;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.toISOString().slice(0, 10) === s;
  }

  function load(text) {
    var p = parseCSV(text), errs = [], out = [];
    if (p.openQuote) errs.push('line ' + p.line + ': a double quote (") is opened but never closed; everything after it was skipped.');
    while (p.rows.length && p.rows[0].cells.join('').trim() === '') p.rows.shift();
    var head = p.rows.shift();
    if (!head || head.cells.map(function (s) { return s.trim(); }).join(',') !== FIELDS.join(',')) {
      errs.push(head ? 'line ' + head.line + ' must be exactly: ' + FIELDS.join(',') + ' (got "' + head.cells.join(',') + '").'
                     : 'versions.csv is empty; its first line must be: ' + FIELDS.join(','));
      return { rows: out, errs: errs };
    }
    p.rows.forEach(function (r) {
      var c = r.cells.map(function (s) { return s.trim(); });
      if (c.join('') === '') return;
      var where = 'line ' + r.line + ' (' + (c[1] || 'no version') + '): ';
      if (c.length !== FIELDS.length) {
        errs.push(where + 'has ' + c.length + ' fields instead of ' + FIELDS.length +
          (c.length > FIELDS.length ? '. Put text that contains a comma in "double quotes".' : '. Each line needs 6 commas, even when fields are empty.'));
        return;
      }
      var o = {}; FIELDS.forEach(function (k, i) { o[k] = c[i]; });
      if (!validDate(o.Date)) { errs.push(where + 'the date must look like 2026-06-11 (got "' + o.Date + '").'); return; }
      if (!o.Version) { errs.push(where + 'the Version is empty.'); return; }
      if (!kindInfo[o.Kind]) { errs.push(where + 'Kind "' + o.Kind + '" is not one of: ' + KINDS.map(function (k) { return k[0]; }).join(', ') + '. Shown as Patch.'); o.Kind = 'Patch'; }
      ['SteamDB', 'Bethesda', 'Also'].forEach(function (k) {
        if (o[k] && !/^https:\/\/\S+$/.test(o[k])) { errs.push(where + 'the ' + k + ' link must start with https:// (got "' + o[k] + '"); left out.'); o[k] = ''; }
      });
      o.t = Date.parse(o.Date + 'T00:00:00Z');
      out.push(o);
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return { rows: out, errs: errs };
  }

  function linkName(u) {
    var h = u.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
    if (h === 'steamdb.info') return 'SteamDB';
    if (/bethesda\.net$/.test(h)) return 'Bethesda';
    if (/^(x|twitter|xcancel)\.com$/.test(h)) return 'X post';
    if (h === 'store.steampowered.com') return 'Steam news';
    if (h === 'steamcommunity.com') return 'Steam forum';
    return h;
  }
  var DAY = 86400000;
  function fmtDays(n) { return n.toLocaleString('en-US'); }

  function render(data) {
    var rows = data.rows;
    if (data.errs.length) {
      var box = $('errors'); box.hidden = false;
      var ul = box.querySelector('ul'); data.errs.forEach(function (e) { ul.appendChild(el('li', null, e)); });
    }
    if (!rows.length) { $('nomatch').hidden = false; noDates('0 versions shown'); return; }
    // days since the previous version (any kind)
    rows.forEach(function (r, i) { r.gap = i ? Math.round((r.t - rows[i - 1].t) / DAY) : null; });
    // game versions everyone got: not betas, pre-release builds or Creation Kit only updates
    var released = rows.filter(function (r) { return r.Kind !== 'Beta' && r.Kind !== 'Pre-release' && r.Kind !== 'Creation Kit only'; });
    var cur = released[released.length - 1] || rows[rows.length - 1];
    var launch = rows.filter(function (r) { return r.Kind === 'Launch'; })[0];
    var today = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
    var last = rows[rows.length - 1];
    var stats = [
      [cur.Version, 'current version (' + cur.Date + ')', 205],
      [String(released.length - (launch ? 1 : 0)), 'updates since launch, plus ' + rows.filter(function (r) { return r.Kind === 'Beta'; }).length + ' betas', 140],
      [fmtDays(Math.round((today - last.t) / DAY)), 'days since the last version (' + last.Version + ')', 340],
      [launch ? launch.Date : '-', 'launch date (' + (launch ? launch.Version : '?') + ')', 45]
    ];
    var sb = $('stats');
    stats.forEach(function (s) { var d = el('div', { 'class': 'stat h' + s[2] }); d.appendChild(el('b', null, s[0])); d.appendChild(el('span', null, s[1])); sb.appendChild(d); });
    // the top line: the count, then the date range in the text just after it
    var count = $('eyebrow-n'); count.textContent = rows.length + ' versions';
    count.nextSibling.textContent = count.nextSibling.textContent.replace(/\d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d/, rows[0].Date + ' to ' + last.Date);

    timeline(rows);
    table(rows);
    filters(rows);
    // a link such as #y2024 or #about: the tables above it were not there when the browser looked, so go there now
    // (after Back or a reload the browser puts the reader's own place back instead), below the bar as it is now
    var target = location.hash && document.getElementById(location.hash.slice(1));
    var nav = performance.getEntriesByType('navigation')[0];
    if (target && nav && nav.type === 'navigate') {
      document.documentElement.style.setProperty('--bar-h', document.querySelector('.bar').offsetHeight + 'px');
      target.scrollIntoView();
    }
  }

  function timeline(rows) {
    var NS = 'http://www.w3.org/2000/svg', W = 1000, L = 118, R = 14, LANE = 24, TOP = 10;
    var lanes = KINDS.map(function (k) { return k[0]; }), H = TOP + lanes.length * LANE + 30;
    var y0 = new Date(rows[0].t).getUTCFullYear(), y1 = new Date(rows[rows.length - 1].t).getUTCFullYear() + 1;
    var t0 = Math.min(Date.UTC(y0, 6, 1), rows[0].t - 30 * DAY), t1 = Math.max(Date.UTC(y1, 0, 1), rows[rows.length - 1].t + 30 * DAY);
    var x = function (t) { return L + (t - t0) / (t1 - t0) * (W - L - R); };
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'tl'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Timeline of ' + rows.length + ' Starfield versions by kind');
    function add(tag, a, text) { var n = document.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { n.setAttribute(k, a[k]); }); if (text != null) n.textContent = text; svg.appendChild(n); return n; }
    lanes.forEach(function (k, i) {
      var y = TOP + i * LANE + LANE / 2;
      add('line', { x1: L, x2: W - R, y1: y, y2: y, 'class': 'lane' });
      add('text', { x: L - 8, y: y + 4, 'text-anchor': 'end' }, k);
    });
    var base = TOP + lanes.length * LANE + 4;
    add('line', { x1: L, x2: W - R, y1: base, y2: base, 'class': 'axis' });
    for (var y = y0; y <= y1; y++) {
      var t = Date.UTC(y, 0, 1); if (t < t0 || t > t1) continue;
      add('line', { x1: x(t), x2: x(t), y1: TOP, y2: base + 5, 'class': 'axis' });
      if (x(t) < W - R - 40) add('text', { x: x(t) + 4, y: base + 18 }, String(y));
    }
    rows.forEach(function (r) {
      var i = lanes.indexOf(r.Kind);
      var c = add('circle', { cx: x(r.t).toFixed(1), cy: TOP + i * LANE + LANE / 2, r: 6.5, tabindex: 0,
        'class': kindClass(r.Kind) });
      var ti = document.createElementNS(NS, 'title'); ti.textContent = r.Date + '  ' + r.Version + '  ' + r.Kind + '\n' + r.Highlights; c.appendChild(ti);
      function go() { var row = document.getElementById('v-' + r.idx); if (row && !row.hidden) { row.scrollIntoView({ block: 'center' }); flash(row); } }
      c.addEventListener('click', go);
      c.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    });
    $('timeline').appendChild(svg);
    var lg = $('legend');
    KINDS.forEach(function (k) { var s = el('span'); s.appendChild(el('i', { 'class': 'dot ' + kindClass(k[0]) })); s.appendChild(document.createTextNode(k[0])); lg.appendChild(s); });
  }
  function flash(row) { row.classList.add('flash'); setTimeout(function () { row.classList.remove('flash'); }, 1600); }

  function table(rows) {
    var years = {}, host = $('years'), toc = document.querySelector('.toc a[href="#milestones"]').parentNode;
    rows.forEach(function (r, i) { r.idx = i; var y = r.Date.slice(0, 4); (years[y] = years[y] || []).push(r); });
    Object.keys(years).sort().reverse().forEach(function (y, yi) {
      // the page has an empty hidden section for each year the file had at build time (the menu links need their targets)
      var sec = document.getElementById('y' + y), fresh = !sec;
      if (fresh) sec = el('section', { id: 'y' + y });
      sec.className = 'year h' + YEAR_HUES[yi % 5]; sec.hidden = false;
      var h = el('h2', null, y + ' '); h.appendChild(el('small')); sec.appendChild(h);
      var fr = el('div', { 'class': 'frame' }), tb = el('table'), th = el('thead'), tr = el('tr');
      ['Date', 'Version', 'Kind', 'Highlights', 'Days since previous', 'Links'].forEach(function (c) { tr.appendChild(el('th', null, c)); });
      th.appendChild(tr); tb.appendChild(th);
      var body = el('tbody');
      years[y].slice().reverse().forEach(function (r) {
        var row = el('tr', { id: 'v-' + r.idx, 'data-kind': r.Kind });
        row._hay = [r.Date, r.Version, r.Kind, r.Highlights].join(' ').toLowerCase();
        row.appendChild(el('td', { 'class': 'd' }, r.Date));
        row.appendChild(el('td', { 'class': 'v' }, r.Version));
        var k = el('td', { 'class': 'k' }); k.appendChild(el('span', { 'class': 'pill ' + kindClass(r.Kind) }, r.Kind)); row.appendChild(k);
        var hl = el('td', { 'class': 'h' }, r.Highlights); hl._t = r.Highlights; row._hl = hl; row.appendChild(hl);
        row.appendChild(el('td', { 'class': 'n', title: 'days since the previous version' }, r.gap == null ? '' : fmtDays(r.gap)));
        var l = el('td', { 'class': 'l' });
        ['SteamDB', 'Bethesda', 'Also'].forEach(function (f) { if (r[f]) l.appendChild(el('a', { href: r[f], target: '_blank', rel: 'noopener' }, linkName(r[f]))); });
        row.appendChild(l);
        body.appendChild(row);
      });
      tb.appendChild(body); fr.appendChild(tb); sec.appendChild(fr);
      if (fresh) {   // a year that came after the build: before the first older year's section, or last
        var next = [].slice.call(host.children).filter(function (c) { return c.id < 'y' + y; })[0];
        host.insertBefore(sec, next || null);
      }
      // the menu links for the years in the file at build time are in the page already; add one for a year that came later
      if (!document.querySelector('.toc a[href="#y' + y + '"]')) {
        var li = el('li'), a = el('a', { 'class': 'sec edge h' + YEAR_HUES[yi % 5], href: '#y' + y }, y + ' ');
        a.appendChild(el('span')); li.appendChild(a); toc.parentNode.insertBefore(li, toc);
      }
    });
    // a year in the build-time file that the live file no longer has: drop its empty section and menu link
    [].slice.call(host.children).forEach(function (c) {
      if (c.children.length) return;
      var a = document.querySelector('.toc a[href="#' + c.id + '"]'); if (a) a.parentNode.remove();
      c.remove();
    });
  }

  function hl(cell, terms) {
    var text = cell._t; cell.textContent = '';
    if (!terms.length) { cell.textContent = text; return; }
    var low = text.toLowerCase(), i = 0;
    // lowercasing can change the length (e.g. 'İ'); then positions don't line up, so show the text unmarked
    if (low.length !== text.length) { cell.textContent = text; return; }
    while (i < text.length) {
      var best = -1, len = 0;
      terms.forEach(function (t) { var j = low.indexOf(t, i); if (j >= 0 && (best < 0 || j < best)) { best = j; len = t.length; } });
      if (best < 0) { cell.appendChild(document.createTextNode(text.slice(i))); break; }
      if (best > i) cell.appendChild(document.createTextNode(text.slice(i, best)));
      cell.appendChild(el('mark', null, text.slice(best, best + len))); i = best + len;
    }
  }

  function filters(rows) {
    var q = $('q'), chips = $('chips'), on = {};
    KINDS.forEach(function (k) {
      on[k[0]] = true;
      var lab = el('label', { 'class': 'chip ' + kindClass(k[0]) }), cb = el('input', { type: 'checkbox', autocomplete: 'off' });
      cb.checked = true; cb.addEventListener('change', function () { on[k[0]] = cb.checked; apply(); });
      lab.appendChild(cb); lab.appendChild(el('i', { 'class': 'dot' })); lab.appendChild(document.createTextNode(k[0]));
      chips.appendChild(lab);
    });
    var trs = [].slice.call(document.querySelectorAll('section.year tbody tr'));
    function apply() {
      var terms = q.value.toLowerCase().split(/\s+/).filter(Boolean), total = 0;
      trs.forEach(function (r) {
        var ok = on[r.dataset.kind] && terms.every(function (t) { return r._hay.indexOf(t) >= 0; });
        r.hidden = !ok; if (ok) { total++; hl(r._hl, terms); }
      });
      document.querySelectorAll('section.year').forEach(function (s) {
        var all = s.querySelectorAll('tbody tr').length, n = s.querySelectorAll('tbody tr:not([hidden])').length;
        s.hidden = n === 0;
        s.querySelector('h2 small').textContent = n === all ? n + ' versions' : n + ' of ' + all + ' versions';
        var a = document.querySelector('.toc a[href="#' + s.id + '"]'); if (a) { a.querySelector('span').textContent = n; a.classList.toggle('none', n === 0); }
      });
      $('count').textContent = total + (total === 1 ? ' version' : ' versions');
      $('nomatch').hidden = total > 0;
    }
    q.addEventListener('input', apply);
    $('qclear').addEventListener('click', function () { q.value = ''; Object.keys(on).forEach(function (k) { on[k] = true; }); chips.querySelectorAll('input').forEach(function (c) { c.checked = true; }); apply(); q.focus(); });
    document.addEventListener('keydown', function (e) { if (e.key === '/' && document.activeElement !== q) { e.preventDefault(); q.focus(); } });
    apply();
  }

  // the top line with nothing to date: the message instead of the count, and no date range after it
  function noDates(text) { var n = $('eyebrow-n'); n.textContent = text; n.nextSibling.textContent = n.nextSibling.textContent.replace(/ \u00b7 \d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d/, ''); }
  function fail(msg) { var box = $('errors'); box.hidden = false; box.querySelector('ul').appendChild(el('li', null, msg)); noDates('versions.csv could not be read'); }
  var inline = document.getElementById('csv');
  if (inline) render(load(JSON.parse(inline.textContent)));
  else fetch('versions.csv', { cache: 'no-cache' }).then(function (r) {
    if (!r.ok) throw new Error('versions.csv: the server answered ' + r.status + '.');
    return r.text();
  }).then(function (t) { render(load(t)); }).catch(function (e) {
    fail('Could not read versions.csv (' + e.message + '). It must sit next to index.html. Opening the page from your own disk does not work; use the web address.');
  });
})();
