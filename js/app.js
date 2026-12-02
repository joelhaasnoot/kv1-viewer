(function () {
  const KV1 = window.KV1;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];

  const SAMPLES = [
    'input/KV1_GVB_1025_1.zip',
    'input/KV1_GVB_1000_1.zip',
    'input/KV1_GVB_2164_1.zip',
    'input/KV1_GVB_2609_1.zip',
    'input/Kv1_AH_1152_2013-12-22_2014-12-31.zip',
    'input/Kv1_RV_2199_2015-07-26_2015-12-31_v811.zip',
    'input/KV1_AVV_20231029.zip',
    'input/KV1_DELIJN_20261116.zip',
    'input/KV1-CXX-2015-04-04.7z',
  ];

  const state = {
    m: null,
    date: '',
    maps: [],
  };

  // ---------- helpers ----------

  function esc(v) {
    return String(v === undefined || v === null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  const enc = encodeURIComponent;
  const fmtN = (n) => Number(n).toLocaleString('en-US');
  const T = KV1.fmtTime;

  function lineBadge(l, big, link) {
    if (!l) {
      return '';
    }
    const style = 'background:' + esc(l.color) + ';color:' + esc(l.textColor);
    const cls = 'line-badge' + (big ? ' lg' : '');
    const label = esc(l.pub || l.lpn);
    const title = esc((KV1.TRANSPORT[l.type] || {}).label || l.type) + ' ' + label + ': ' + esc(l.name);
    if (link === false) {
      return '<span class="' + cls + '" style="' + style + '" title="' + title + '">' + label + '</span>';
    }
    return '<a class="' + cls + '" style="' + style + '" title="' + title + '" href="#/line/' + enc(l.lpn) + '">' + label + '</a>';
  }

  function stopLink(m, code) {
    const s = m.stops.get(code);
    return '<a href="#/stop/' + enc(code) + '">' + esc(s ? s.name : code) + '</a>';
  }

  function destName(m, code) {
    const d = m.dests.get(code);
    return d ? d.full || d.main : code || '';
  }

  function dayType(code) {
    return KV1.DAYTYPES[code] ? code + ' · ' + KV1.DAYTYPES[code] : code;
  }
  const schedCode = (s) => s.codeLabel || s.code;
  const schedType = (s) => s.typeLabel || dayType(s.stype);

  function weekday(date) {
    const d = new Date(date + 'T12:00:00');
    return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short' });
  }

  function fmtDate(date) {
    const d = new Date(date + 'T12:00:00');
    return isNaN(d) ? date : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    const parts = path.split('/').map(decodeURIComponent);
    const q = new URLSearchParams(qs || '');
    return { parts, q };
  }

  function setQuery(updates) {
    const { parts, q } = parseHash();
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === undefined || v === '') {
        q.delete(k);
      } else {
        q.set(k, v);
      }
    }
    const qs = q.toString();
    const next = '#/' + parts.map(enc).join('/') + (qs ? '?' + qs : '');
    if (next !== location.hash) {
      location.hash = next;
    }
  }

  function destroyMaps() {
    for (const map of state.maps) {
      map.remove();
    }
    state.maps = [];
  }

  function isDark() {
    const forced = document.documentElement.getAttribute('data-theme');
    if (forced) {
      return forced === 'dark';
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function makeMap(el) {
    const map = L.map(el, { preferCanvas: true, zoomControl: true });
    // The MapLibre layer needs a view before it is added; callers fit bounds afterwards.
    map.setView([52.2, 5.3], 8);
    if (L.maplibreGL && window.maplibregl) {
      L.maplibreGL({
        style: 'https://tiles.openfreemap.org/styles/' + (isDark() ? 'dark' : 'positron'),
        attribution:
          '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      }).addTo(map);
    } else {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        className: 'base-tiles',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      if (isDark()) {
        el.classList.add('dark-tiles');
      }
    }
    state.maps.push(map);
    return map;
  }

  function stopPopup(m, s) {
    const lines = [...s.lines].map((l) => m.lines.get(l)).filter(Boolean).sort(lineSort);
    return '<div><a href="#/stop/' + enc(s.code) + '"><strong>' + esc(s.name) + '</strong></a> <span class="muted mono">' +
      esc(s.code) + '</span><div class="muted">' + esc(s.town) + '</div><div class="badges" style="margin-top:4px">' +
      lines.map((l) => lineBadge(l)).join('') + '</div></div>';
  }

  function lineSort(a, b) {
    const ta = Object.keys(KV1.TRANSPORT).indexOf(a.type);
    const tb = Object.keys(KV1.TRANSPORT).indexOf(b.type);
    if (ta !== tb) {
      return ta - tb;
    }
    const na = parseInt(a.pub, 10);
    const nb = parseInt(b.pub, 10);
    if (!isNaN(na) && !isNaN(nb) && na !== nb) {
      return na - nb;
    }
    return String(a.pub).localeCompare(String(b.pub));
  }

  // Map journey passes onto the stop rows of a pattern (journeys can cover part of a pattern).
  function alignToPattern(pattern, j) {
    const out = new Array(pattern.stops.length).fill(null);
    let k = 0;
    for (const p of j.passes) {
      let found = -1;
      for (let i = k; i < pattern.stops.length; i++) {
        if (pattern.stops[i] === p.stop) {
          found = i;
          break;
        }
      }
      if (found >= 0) {
        out[found] = p;
        k = found + 1;
      }
    }
    return out;
  }

  // ---------- tooltip for column descriptions ----------

  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('[data-tip]');
    const tip = $('#tooltip');
    if (!el) {
      tip.hidden = true;
      return;
    }
    tip.textContent = el.getAttribute('data-tip');
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const w = Math.min(320, tip.offsetWidth);
    tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
    tip.style.top = r.bottom + 6 + 'px';
  });

  // ---------- loading ----------

  function showProgress(text) {
    $('#progress').hidden = false;
    $('#progress-text').textContent = text;
  }

  async function loadInputs(inputs) {
    $('#error').hidden = true;
    showProgress('Reading ' + inputs.map((i) => i.name).join(', '));
    const t0 = performance.now();
    try {
      const data = await KV1.load(inputs, showProgress);
      const m = await KV1.buildModel(data, showProgress);
      m.loadMs = Math.round(performance.now() - t0);
      state.m = m;
      window.kv1 = m; // handy for poking around in the console
      const today = new Date().toISOString().slice(0, 10);
      state.date = m.dates.has(today) ? today : m.firstDate;
      $('#date').value = state.date;
      $('#date').min = m.firstDate;
      $('#date').max = m.lastDate;
      $('#dataset').textContent = m.source;
      $('#dataset').title = m.source;
      $('#landing').hidden = true;
      $('#view').hidden = false;
      $('#nav').hidden = false;
      $('#topbar-right').hidden = false;
      const errors = m.issues.filter((i) => i.severity === 'error').length;
      $('#issue-count').textContent = errors || '';
      if (!location.hash || location.hash === '#' || location.hash === '#/') {
        location.hash = '#/overview';
      } else {
        render();
      }
    } catch (err) {
      console.error(err);
      $('#error').hidden = false;
      $('#error').textContent = err.message || String(err);
    } finally {
      $('#progress').hidden = true;
    }
  }

  function initLanding() {
    // Dutch browsers get the NeTEx note in Dutch.
    const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    if (/^nl\b/i.test(langs[0] || '')) {
      const note = $('#netex-note');
      if (note) {
        note.lang = 'nl';
        note.innerHTML = 'KV1 is opgevolgd door NeTEx. Voor nieuwe bestanden is de <a href="https://joelhaasnoot.github.io/netex-viewer/">NeTEx Viewer</a> waarschijnlijk nuttiger.';
      }
    }
    const drop = $('#drop');
    const file = $('#file');
    file.addEventListener('change', () => {
      if (file.files.length) {
        loadInputs([...file.files].map((f) => ({ name: f.name, blob: f })));
      }
    });
    ['dragenter', 'dragover'].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.add('over');
      })
    );
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
    drop.addEventListener('drop', async (e) => {
      e.preventDefault();
      const inputs = await droppedFiles(e.dataTransfer);
      if (inputs.length) {
        loadInputs(inputs);
      }
    });
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => e.preventDefault());

    $('#unload').addEventListener('click', () => {
      destroyMaps();
      state.m = null;
      window.kv1 = null;
      $('#view').hidden = true;
      $('#view').innerHTML = '';
      $('#landing').hidden = false;
      $('#nav').hidden = true;
      $('#topbar-right').hidden = true;
      file.value = '';
      history.replaceState(null, '', location.pathname + location.search);
    });

    $('#date').addEventListener('change', (e) => {
      if (e.target.value) {
        state.date = e.target.value;
        render();
      }
    });

    // Samples are only reachable when served over http(s).
    if (location.protocol.startsWith('http')) {
      const local = /^(localhost|127\.0\.0\.1|\[::1\]|.*\.localhost)$/.test(location.hostname);
      Promise.all((local ? SAMPLES : []).map((s) => fetch(s, { method: 'HEAD' }).then((r) => (r.ok ? s : null)).catch(() => null))).then((found) => {
        const ok = found.filter(Boolean);
        if (!ok.length) {
          return;
        }
        $('#samples').hidden = false;
        $('#sample-list').innerHTML = ok
          .map((s) => '<button class="btn" data-sample="' + esc(s) + '">' + esc(s.split('/').pop()) + '</button>')
          .join('');
        $$('[data-sample]').forEach((b) =>
          b.addEventListener('click', () => loadUrl(b.getAttribute('data-sample')))
        );
      });
      const src = new URLSearchParams(location.search).get('src');
      if (src) {
        loadUrl(src);
      }
    }
  }

  // Files from a drop, descending into dropped folders.
  async function droppedFiles(dt) {
    const entries = [...(dt.items || [])].map((it) => (it.webkitGetAsEntry ? it.webkitGetAsEntry() : null)).filter(Boolean);
    if (!entries.length) {
      return [...dt.files].map((f) => ({ name: f.name, blob: f }));
    }
    const out = [];
    const walk = async (entry, prefix) => {
      if (entry.isFile) {
        const file = await new Promise((res, rej) => entry.file(res, rej));
        out.push({ name: file.name, path: prefix + file.name, blob: file });
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        let batch;
        do {
          batch = await new Promise((res, rej) => reader.readEntries(res, rej));
          for (const child of batch) {
            await walk(child, prefix + entry.name + '/');
          }
        } while (batch.length);
      }
    };
    for (const en of entries) {
      await walk(en, '');
    }
    return out;
  }

  async function loadUrl(url) {
    showProgress('Downloading ' + url);
    try {
      const r = await fetch(url);
      if (!r.ok) {
        throw new Error('HTTP ' + r.status + ' for ' + url);
      }
      const blob = await r.blob();
      await loadInputs([{ name: url.split('/').pop(), blob }]);
    } catch (err) {
      $('#progress').hidden = true;
      $('#error').hidden = false;
      $('#error').textContent = err.message || String(err);
    }
  }

  // ---------- router ----------

  const routes = {
    overview: viewOverview,
    lines: viewLines,
    line: viewLine,
    journey: viewJourney,
    stops: viewStops,
    stop: viewStop,
    calendar: viewCalendar,
    map: viewMap,
    tables: viewTables,
    issues: viewIssues,
  };

  let lastRouteKey = '';
  function render() {
    if (!state.m) {
      return;
    }
    const { parts, q } = parseHash();
    const name = parts[0] || 'overview';
    const fn = routes[name] || viewOverview;
    $$('[data-nav]').forEach((a) => {
      const n = a.getAttribute('data-nav');
      a.classList.toggle('active', n === name || (n === 'lines' && (name === 'line' || name === 'journey')) || (n === 'stops' && name === 'stop'));
    });
    destroyMaps();
    const view = $('#view');
    const routeKey = parts.join('/');
    const keepScroll = routeKey === lastRouteKey;
    const y = window.scrollY;
    view.innerHTML = '';
    fn(view, parts.slice(1), q);
    window.scrollTo(0, keepScroll ? y : 0);
    lastRouteKey = routeKey;
  }
  window.addEventListener('hashchange', render);

  // ---------- overview ----------

  function viewOverview(el) {
    const m = state.m;
    const byType = new Map();
    for (const l of m.lines.values()) {
      byType.set(l.type, (byType.get(l.type) || 0) + 1);
    }
    const counts = { error: 0, warn: 0, info: 0 };
    m.issues.forEach((i) => counts[i.severity]++);
    const tables = Object.values(m.tables).sort((a, b) => a.name.localeCompare(b.name));
    const schedTypes = new Set([...m.scheds.values()].map((s) => s.typeLabel || s.stype));
    const schedCodes = new Set([...m.scheds.values()].map((s) => s.code));
    const short = (set) => [...set].slice(0, 8).join(', ') + (set.size > 8 ? ' … (' + set.size + ')' : '');
    const passings = m.variant === 'tdg'
      ? fmtN(m.tables.PUJO ? m.tables.PUJO.length : 0) + ' PUJO · ' + fmtN(m.templates ? m.templates.size : 0) + ' run time templates'
      : fmtN(m.tables.PUJOPASS ? m.tables.PUJOPASS.length : 0) + ' passing times';

    el.innerHTML = `
      <div class="page-head"><h1>Overview</h1><span class="sub">${esc(m.style)} · ${esc([...m.dataOwners].join(', '))}</span></div>
      <div class="stats">
        ${stat('Period', m.firstDate ? fmtShort(m.firstDate) + ' – ' + fmtShort(m.lastDate) : '–', m.dates.size + ' operating days')}
        ${stat('Lines', fmtN(m.lines.size), [...byType].map(([t, n]) => n + ' ' + ((KV1.TRANSPORT[t] || {}).label || t).toLowerCase()).join(', '))}
        ${stat('Journey patterns', fmtN(m.patterns.size))}
        ${stat('Journeys', fmtN(m.journeys.size), passings)}
        ${stat('Stops', fmtN(m.stops.size), fmtN(m.areas.size) + ' stop areas')}
        ${m.variant === 'tdg'
          ? stat('Timetable versions', fmtN(m.tives ? m.tives.size : 0), fmtN(m.scheds.size) + ' with day types: ' + short(schedTypes))
          : stat('Schedule versions', fmtN(m.scheds.size), 'codes ' + short(schedCodes) + ' · day types ' + short(schedTypes))}
        ${stat('Checks', `<a href="#/issues">${counts.error} errors</a>`, counts.warn + ' warnings, ' + counts.info + ' notes')}
      </div>
      <div class="grid grid-2">
        <div class="card">
          <h2>Tables</h2>
          <div class="table-wrap">
            <table class="data">
              <thead><tr><th>Table</th><th>Description</th><th class="num">Records</th><th class="num">Columns</th><th>File</th><th></th></tr></thead>
              <tbody>
                ${tables.map((t) => `<tr>
                  <td><a href="#/tables/${enc(t.name)}">${esc(t.name)}</a></td>
                  <td class="muted">${esc((KV1.SCHEMA[t.name] || {}).title || '')}</td>
                  <td class="num">${fmtN(t.length)}</td>
                  <td class="num">${t.header.length}</td>
                  <td class="muted small">${esc(t.encoding)}${t.bom ? ' BOM' : ''} · <code>${esc(t.delim)}</code></td>
                  <td>${t.warnings.length ? '<span class="tag warn" title="' + esc(t.warnings.join('\n')) + '">header</span>' : ''}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="stack">
          <div class="card">
            <h2>Lines by mode</h2>
            ${[...byType.keys()].map((t) => `
              <div style="margin-bottom:10px">
                <div class="muted small" style="margin-bottom:4px">${esc((KV1.TRANSPORT[t] || {}).label || t)}</div>
                <div class="badges">${[...m.lines.values()].filter((l) => l.type === t).sort(lineSort).map((l) => lineBadge(l)).join('')}</div>
              </div>`).join('')}
          </div>
          <div class="card">
            <h2>Most important checks</h2>
            ${m.issues.slice(0, 6).map(issueRow).join('') || '<div class="empty-note">No problems found.</div>'}
            ${m.issues.length > 6 ? '<a href="#/issues">All ' + m.issues.length + ' checks →</a>' : ''}
          </div>
          <div class="card">
            <h2>Source</h2>
            <dl class="kv">
              <dt>Loaded</dt><dd>${esc(m.source)}</dd>
              <dt>Files</dt><dd>${esc(m.formatLabel)}</dd>
              <dt>Planning variant</dt><dd>${esc(m.variantLabel)}</dd>
              <dt>Load time</dt><dd>${fmtN(m.loadMs)} ms</dd>
            </dl>
          </div>
        </div>
      </div>`;
  }

  function fmtShort(d) {
    const x = new Date(d + 'T12:00:00');
    return isNaN(x) ? d : x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function stat(label, value, hint) {
    return `<div class="stat"><div class="label">${esc(label)}</div><div class="value">${value}</div>${hint ? `<div class="hint">${esc(hint)}</div>` : ''}</div>`;
  }

  function issueRow(i) {
    return `<details class="issue">
      <summary><span class="tag ${i.severity}">${i.severity}</span><span>${esc(i.title)}</span>${i.count > 1 || i.examples.length ? `<span class="count">${fmtN(i.count)}</span>` : ''}</summary>
      ${i.examples.length ? `<div class="examples">${i.examples.map((x) => `<div>${esc(x)}</div>`).join('')}${i.count > i.examples.length ? `<div>… and ${fmtN(i.count - i.examples.length)} more</div>` : ''}</div>` : ''}
    </details>`;
  }

  function viewIssues(el) {
    const m = state.m;
    el.innerHTML = `
      <div class="page-head"><h1>Checks</h1><span class="sub">Referential integrity and spec rules (KV1 v8.3.0.2)</span></div>
      ${m.issues.map(issueRow).join('') || '<div class="empty-note">No problems found.</div>'}`;
  }

  // ---------- lines ----------

  function viewLines(el, _, q) {
    const m = state.m;
    const mode = q.get('mode') || '';
    const filter = (q.get('q') || '').toLowerCase();
    const active = new Map();
    for (const j of KV1.journeysOn(m, state.date)) {
      active.set(j.lpn, (active.get(j.lpn) || 0) + 1);
    }
    const types = [...new Set([...m.lines.values()].map((l) => l.type))];
    const lines = [...m.lines.values()]
      .filter((l) => !mode || l.type === mode)
      .filter((l) => !filter || (l.pub + ' ' + l.lpn + ' ' + l.name).toLowerCase().includes(filter))
      .sort(lineSort);

    el.innerHTML = `
      <div class="page-head"><h1>Lines</h1><span class="sub">${lines.length} of ${m.lines.size}</span></div>
      <div class="controls">
        <input class="search" id="q" placeholder="Filter by number or name" value="${esc(q.get('q') || '')}">
        <div class="chips">
          <button class="chip ${!mode ? 'on' : ''}" data-mode="">All</button>
          ${types.map((t) => `<button class="chip ${mode === t ? 'on' : ''}" data-mode="${esc(t)}">${esc((KV1.TRANSPORT[t] || {}).label || t)}</button>`).join('')}
        </div>
      </div>
      <div class="table-wrap">
        <table class="data">
          <thead><tr><th>Line</th><th>Name</th><th>Mode</th><th class="num">Planning nr</th><th class="num">Patterns</th><th class="num">Journeys</th><th class="num">Schedules</th><th class="num">Journeys on ${esc(fmtShort(state.date))}</th></tr></thead>
          <tbody>
            ${lines.map((l) => {
              const today = active.get(l.lpn) || 0;
              return `<tr class="clickable" data-href="#/line/${enc(l.lpn)}">
                <td>${lineBadge(l)}</td>
                <td>${esc(l.name)}</td>
                <td class="muted">${esc((KV1.TRANSPORT[l.type] || {}).label || l.type)}</td>
                <td class="num mono">${esc(l.lpn)}</td>
                <td class="num">${l.patterns.length}</td>
                <td class="num">${fmtN(l.journeyCount)}</td>
                <td class="num">${l.scheds.length}</td>
                <td class="num ${today ? '' : 'muted'}">${today ? fmtN(today) : 'not running'}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;

    bindRowLinks(el);
    $$('[data-mode]', el).forEach((b) => b.addEventListener('click', () => setQuery({ mode: b.getAttribute('data-mode') })));
    bindSearch($('#q', el), (v) => setQuery({ q: v }));
  }

  function bindRowLinks(el) {
    $$('tr[data-href]', el).forEach((tr) =>
      tr.addEventListener('click', (e) => {
        if (e.target.closest('a')) {
          return;
        }
        location.hash = tr.getAttribute('data-href');
      })
    );
  }

  function bindSearch(input, fn) {
    if (!input) {
      return;
    }
    let to = null;
    input.addEventListener('input', () => {
      clearTimeout(to);
      to = setTimeout(() => fn(input.value), 250);
    });
    // Keep focus and caret after the re-render triggered by the hash change.
    if (input.value) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  // ---------- line detail ----------

  function viewLine(el, args, q) {
    const m = state.m;
    const l = m.lines.get(args[0]);
    if (!l) {
      el.innerHTML = '<div class="empty-note">Line ' + esc(args[0]) + ' not found.</div>';
      return;
    }
    const patterns = l.patterns.slice().sort((a, b) => (a.dir + '').localeCompare(b.dir + '') || b.journeys.length - a.journeys.length);
    // Timetable source: all journeys of the line on the selected date (default), or one schedule version.
    const scheds = l.scheds.slice().sort((a, b) => (a.validFrom || '').localeCompare(b.validFrom || '') || a.code.localeCompare(b.code) || a.stype.localeCompare(b.stype));
    const activeKeys = new Set((m.dates.get(state.date) || []));
    const sSel = q.get('s') ? m.scheds.get(q.get('s')) || null : null;
    const onDate = KV1.journeysOn(m, state.date, l.lpn);
    // Default pattern: the busiest one in the current selection.
    let pSel = m.patterns.get(l.lpn + '|' + q.get('p'));
    if (!pSel) {
      const pool = sSel ? sSel.journeys.filter((j) => j.lpn === l.lpn) : onDate;
      const cnt = new Map();
      pool.forEach((j) => cnt.set(j.jpc, (cnt.get(j.jpc) || 0) + 1));
      const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
      pSel = (best && m.patterns.get(l.lpn + '|' + best[0])) || patterns[0];
    }

    el.innerHTML = `
      <div class="crumbs"><a href="#/lines">Lines</a></div>
      <div class="page-head">
        ${lineBadge(l, true, false)}
        <div><h1>${esc(l.name)}</h1>
        <div class="sub">${esc((KV1.TRANSPORT[l.type] || {}).label || l.type)} · planning number <code>${esc(l.lpn)}</code>${l.vetag ? ' · VETAG ' + esc(l.vetag) : ''} · ${fmtN(l.journeyCount)} journeys</div></div>
      </div>
      <div class="grid grid-side">
        <div class="stack">
          <div class="card">
            <h2>Journey patterns</h2>
            <div class="table-wrap mid">
              <table class="data">
                <thead><tr><th>Dir</th><th>Code</th><th>From → to</th><th class="num">Stops</th><th class="num">km</th><th class="num">Journeys</th></tr></thead>
                <tbody>
                  ${patterns.map((p) => `<tr class="clickable ${p === pSel ? 'sel' : ''}" data-p="${esc(p.code)}">
                    <td>${esc(p.dir)}</td>
                    <td class="mono">${esc(p.code)}</td>
                    <td class="wrap">${p.stops.length ? esc(stopName(m, p.stops[0])) + ' <span class="dir-arrow">→</span> ' + esc(stopName(m, p.stops[p.stops.length - 1])) : '<span class="muted">no links</span>'}
                      <div class="muted small">${esc(destName(m, p.dest))}</div></td>
                    <td class="num">${p.stops.length}</td>
                    <td class="num">${p.distance ? (p.distance / 1000).toFixed(1) : ''}</td>
                    <td class="num">${fmtN(p.journeys.length)}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
          <div class="card">
            <h2>Schedule versions</h2>
            <div class="table-wrap mid">
              <table class="data">
                <thead><tr><th>ORUN</th><th>Code</th><th>Day type</th><th>Valid</th><th class="num">Days</th><th class="num">Journeys</th></tr></thead>
                <tbody>
                  <tr class="clickable ${!sSel ? 'sel' : ''}" data-s="">
                    <td colspan="4"><strong>All running on ${esc(fmtShort(state.date))}</strong> <span class="muted small">${[...new Set(scheds.filter((s) => activeKeys.has(s.key)).map(schedCode))].map(esc).join(', ')}</span></td>
                    <td class="num">1</td>
                    <td class="num">${fmtN(onDate.length)}</td>
                  </tr>
                  ${scheds.map((s) => `<tr class="clickable ${s === sSel ? 'sel' : ''}" data-s="${esc(s.key)}">
                    <td class="mono">${esc(s.orun)}</td>
                    <td class="mono">${esc(schedCode(s))}</td>
                    <td>${esc(schedType(s))}${activeKeys.has(s.key) ? ' <span class="tag ok" title="Runs on ' + esc(state.date) + '">on date</span>' : ''}</td>
                    <td class="small">${esc(s.validFrom)} – ${esc(s.validThru)}</td>
                    <td class="num">${s.dates.length}</td>
                    <td class="num">${fmtN(s.journeys.filter((j) => j.lpn === l.lpn).length)}</td>
                  </tr>`).join('') || '<tr><td colspan="6" class="muted">No schedule versions.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Map</h2><span class="muted small" id="shape-note"></span></div>
          <div class="map" id="line-map" style="height:560px"></div>
        </div>
      </div>
      <div class="card" style="margin-top:16px" id="tt-card"></div>
      ${pSel ? patternStopsCard(m, pSel) : ''}`;

    $$('tr[data-p]', el).forEach((tr) => tr.addEventListener('click', () => setQuery({ p: tr.getAttribute('data-p') })));
    $$('tr[data-s]', el).forEach((tr) => tr.addEventListener('click', () => setQuery({ s: tr.getAttribute('data-s') })));

    // Map with all patterns, selected one on top.
    const map = makeMap($('#line-map', el));
    const bounds = [];
    let note = '';
    for (const p of patterns) {
      if (p === pSel) {
        continue;
      }
      const sh = KV1.patternShape(m, p);
      if (sh.coords.length > 1) {
        L.polyline(sh.coords, { color: l.color, weight: 3, opacity: 0.25 })
          .on('click', () => setQuery({ p: p.code }))
          .addTo(map);
        bounds.push(...sh.coords);
      }
    }
    if (pSel) {
      const sh = KV1.patternShape(m, pSel);
      if (sh.coords.length > 1) {
        L.polyline(sh.coords, { color: l.color, weight: 5, opacity: 0.9 }).addTo(map);
        bounds.push(...sh.coords);
      }
      note = pSel.code + ': ' + sh.shapedLinks + '/' + sh.links + ' links with POOL geometry';
      pSel.stops.forEach((code, i) => {
        const s = m.stops.get(code);
        if (!s || s.lat === null) {
          return;
        }
        const timing = pSel.links[i] && pSel.links[i].timing;
        L.circleMarker([s.lat, s.lon], {
          radius: timing || i === 0 || i === pSel.stops.length - 1 ? 6 : 4,
          color: l.color, weight: 2, fillColor: '#fff', fillOpacity: 1,
        }).bindPopup(stopPopup(m, s)).bindTooltip(esc(s.name)).addTo(map);
        bounds.push([s.lat, s.lon]);
      });
    }
    $('#shape-note', el).textContent = note;
    if (bounds.length) {
      map.fitBounds(bounds, { padding: [20, 20] });
    } else {
      map.setView([52.37, 4.9], 11);
    }

    renderTimetable($('#tt-card', el), m, l, pSel, sSel, onDate);
  }

  function stopName(m, code) {
    const s = m.stops.get(code);
    return s ? s.name : code;
  }

  function patternStopsCard(m, p) {
    return `<div class="card" style="margin-top:16px">
      <div class="card-head"><h2>Stops of pattern <code>${esc(p.code)}</code></h2><span class="muted">direction ${esc(p.dir)} · ${esc(p.type)}${p.desc ? ' · ' + esc(p.desc) : ''}</span>
      <span class="spacer"></span><a href="#/tables/JOPATILI?q=${enc('|' + p.lpn + '|' + p.code + '|')}">JOPATILI rows</a></div>
      <div class="table-wrap tall">
        <table class="data">
          <thead><tr><th class="num">#</th><th>Stop</th><th>Code</th><th>Town</th><th>Timing stop</th><th>Destination from here</th><th>Display line</th><th class="num">Link m</th><th class="num">Min. drive s</th><th>Lot</th></tr></thead>
          <tbody>
            ${p.stops.map((code, i) => {
              const s = m.stops.get(code);
              const lk = p.links[i];
              const ls = lk ? m.links.get(lk.begin + '|' + lk.end) : null;
              const tl = lk ? m.tili.get(lk.begin + '|' + lk.end) : null;
              return `<tr>
                <td class="num muted">${i + 1}</td>
                <td>${s ? stopLink(m, code) : '<span class="tag error">missing</span> ' + esc(code)}</td>
                <td class="mono">${esc(code)}</td>
                <td class="muted">${esc(s ? s.town : '')}</td>
                <td>${lk && lk.timing ? 'yes' : ''}</td>
                <td>${lk ? esc(destName(m, lk.dest)) + ' <span class="muted mono small">' + esc(lk.dest) + '</span>' : ''}</td>
                <td class="mono">${esc(lk ? lk.displayLine : '')}</td>
                <td class="num">${ls ? fmtN(ls[ls.length - 1].distance) : lk ? '<span class="tag error">no LINK</span>' : ''}</td>
                <td class="num">${tl ? esc(tl.minDrive) : ''}</td>
                <td class="mono">${esc(lk ? lk.confinrel : '')}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
  }

  function renderTimetable(card, m, l, p, s, onDate) {
    if (!p) {
      card.innerHTML = '<h2>Timetable</h2><div class="empty-note">This line has no journey patterns.</div>';
      return;
    }
    const source = s ? s.journeys.filter((j) => j.lpn === l.lpn) : onDate.slice().sort((a, b) => a.start - b.start);
    const journeys = source.filter((j) => j.jpc === p.code);
    const otherInSched = source.filter((j) => j.jpc !== p.code);
    const runsOnDate = s ? (m.dates.get(state.date) || []).includes(s.key) : true;
    const rows = journeys.map((j) => alignToPattern(p, j));
    // Hide pattern stops no journey of this selection passes.
    const used = p.stops.map((_, i) => rows.some((r) => r[i]));
    const showAll = card.dataset.all === '1';

    let head = `<div class="card-head">
      <h2>Timetable</h2>
      <span class="muted">pattern <code>${esc(p.code)}</code> · ${s ? `schedule <code>${esc(schedCode(s))}</code> ${esc(schedType(s))}` : `all versions on ${esc(fmtDate(state.date))}`} · ${journeys.length} journeys</span>
      ${s ? (runsOnDate ? `<span class="tag ok">runs on ${esc(fmtShort(state.date))}</span>` : `<span class="tag">not on ${esc(fmtShort(state.date))}</span>`) : ''}
      <span class="spacer"></span>
      ${otherInSched.length ? `<span class="muted small">${otherInSched.length} more journeys ${s ? 'of this schedule' : 'on this date'} use other patterns</span>` : ''}
    </div>`;

    if (!journeys.length) {
      card.innerHTML = head + '<div class="empty-note">No journeys for this pattern ' + (s ? 'in this schedule version.' : 'on this date. Pick another date or a schedule version.') + '</div>';
      return;
    }

    const cols = journeys.map((j) => `<th class="jcol"><a href="#/journey/${enc(j.key)}" title="Journey ${esc(j.jn)}">${esc(j.jn)}</a></th>`).join('');
    const body = p.stops.map((code, i) => {
      if (!used[i] && !showAll) {
        return '';
      }
      const lk = p.links[i];
      const timing = lk && lk.timing;
      const cells = rows.map((r) => {
        const ps = r[i];
        if (!ps) {
          return '<td class="empty">·</td>';
        }
        const tm = ps.dep >= 0 ? ps.dep : ps.arr;
        const title = 'arr ' + (T(ps.arr, true) || '–') + ' · dep ' + (T(ps.dep, true) || '–');
        return `<td class="${timing ? 'timing' : ''}" title="${esc(title)}">${T(tm)}</td>`;
      }).join('');
      return `<tr class="${timing ? 'timingrow' : ''}"><td class="stopcol">${stopLink(m, code)}</td>${cells}</tr>`;
    }).join('');

    card.innerHTML = head + `
      <div class="controls"><label><input type="checkbox" id="tt-all" ${showAll ? 'checked' : ''}> show pattern stops without passes</label>
      <span class="muted small">Bold = timing stop. Hover a time for arrival and departure.</span></div>
      <div class="table-wrap tall">
        <table class="data tt">
          <thead><tr><th class="stopcol">Stop</th>${cols}</tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>`;
    $('#tt-all', card).addEventListener('change', (e) => {
      card.dataset.all = e.target.checked ? '1' : '';
      renderTimetable(card, m, l, p, s, onDate);
    });
  }

  // ---------- journey ----------

  function viewJourney(el, args) {
    const m = state.m;
    const j = m.journeys.get(args[0]);
    if (!j) {
      el.innerHTML = '<div class="empty-note">Journey not found.</div>';
      return;
    }
    const l = m.lines.get(j.lpn);
    const p = m.patterns.get(j.lpn + '|' + j.jpc);
    const s = m.scheds.get(j.schedKey);
    const first = j.passes[0];
    const last = j.passes[j.passes.length - 1];
    const dates = s ? s.dates : [];
    const destAt = new Map();
    if (p) {
      p.links.forEach((lk) => {
        if (!destAt.has(lk.begin)) {
          destAt.set(lk.begin, lk.dest);
        }
      });
    }

    el.innerHTML = `
      <div class="crumbs"><a href="#/lines">Lines</a> / ${l ? `<a href="#/line/${enc(l.lpn)}?p=${enc(j.jpc)}&s=${enc(j.schedKey)}">${esc(l.pub)} ${esc(l.name)}</a>` : esc(j.lpn)}</div>
      <div class="page-head">
        ${lineBadge(l, true)}
        <div><h1>Journey ${esc(j.jn)}</h1>
        <div class="sub">${esc(stopName(m, first.stop))} ${T(j.start)} → ${esc(stopName(m, last.stop))} ${T(j.end)} · ${j.passes.length} stops · ${Math.round((j.end - j.start) / 60)} min</div></div>
      </div>
      <div class="grid grid-side">
        <div class="stack">
          <div class="card">
            <dl class="kv">
              <dt>Line</dt><dd>${l ? lineBadge(l) + ' ' + esc(l.name) : esc(j.lpn)}</dd>
              <dt>Journey pattern</dt><dd><a href="#/line/${enc(j.lpn)}?p=${enc(j.jpc)}&s=${enc(j.schedKey)}"><code>${esc(j.jpc)}</code></a>${p ? ' · direction ' + esc(p.dir) + ' · ' + p.stops.length + ' stops in pattern' : ' <span class="tag error">not in JOPA</span>'}${j.multi ? ' <span class="tag error">passes use multiple patterns</span>' : ''}</dd>
              <dt>${m.variant === 'tdg' ? 'Timetable version' : 'Schedule'}</dt><dd>ORUN <code>${esc(j.orun)}</code> · ${m.variant === 'tdg' ? 'TIVE' : 'code'} <code>${esc(j.sched)}</code>${j.pegr !== undefined && j.pegr !== j.sched ? ' · period group <code>' + esc(j.pegr) + '</code>' : ''}${j.specday && j.specday !== 'NORMAL' ? ' · ' + esc(j.specday) : ''} · ${esc(s ? schedType(s) : dayType(j.stype))}${s ? (s.validFrom ? ' · ' + esc(s.validFrom) + ' – ' + esc(s.validThru) : '') : ' <span class="tag error">unknown schedule</span>'}</dd>
              ${j.tdg !== undefined ? `<dt>Time demand group</dt><dd><code>${esc(j.tdg)}</code> · ${j.tpl.links ? j.tpl.links + ' TIMDEMRNT links' : '<span class="tag error">no TIMDEMRNT</span>'}</dd>` : ''}
              <dt>Operating days</dt><dd>${dates.length} ${dates.length ? '(' + esc(dates[0]) + ' – ' + esc(dates[dates.length - 1]) + ')' : ''} ${dates.includes(state.date) ? '<span class="tag ok">runs on ' + esc(fmtShort(state.date)) + '</span>' : '<span class="tag">not on ' + esc(fmtShort(state.date)) + '</span>'}</dd>
              <dt>Wheelchair</dt><dd>${esc(j.wc)}</dd>
              <dt>Data owner is operator</dt><dd>${esc(j.dio)}</dd>
              ${j.pm ? `<dt>Planned monitored</dt><dd>${esc(j.pm)}</dd>` : ''}
              <dt>Raw rows</dt><dd>${m.variant === 'tdg'
                ? `<a href="#/tables/PUJO?q=${enc('|' + j.lpn + '|' + j.jn + '|' + j.tdg + '|' + j.jpc + '|')}">PUJO</a> · <a href="#/tables/TIMDEMRNT?q=${enc('|' + j.lpn + '|' + j.jpc + '|' + j.tdg + '|')}">TIMDEMRNT</a>`
                : `<a href="#/tables/PUJOPASS?q=${enc('|' + j.orun + '|' + j.sched + '|' + j.stype + '|' + j.lpn + '|' + j.jn + '|')}">PUJOPASS</a>`}</dd>
            </dl>
          </div>
          <div class="card">
            <h2>Passing times</h2>
            <div class="table-wrap tall">
              <table class="data">
                <thead><tr><th class="num">#</th><th>Stop</th><th>Code</th><th class="num">Arrival</th><th class="num">Departure</th><th class="num">Dwell</th><th>Destination</th></tr></thead>
                <tbody>
                  ${j.passes.map((ps) => {
                    const dwell = ps.arr >= 0 && ps.dep >= 0 ? ps.dep - ps.arr : -1;
                    return `<tr>
                      <td class="num muted">${ps.order}</td>
                      <td>${stopLink(m, ps.stop)}</td>
                      <td class="mono">${esc(ps.stop)}</td>
                      <td class="num mono">${T(ps.arr, true)}</td>
                      <td class="num mono">${T(ps.dep, true)}</td>
                      <td class="num muted">${dwell > 0 ? dwell + ' s' : ''}</td>
                      <td class="muted">${esc(destName(m, destAt.get(ps.stop)))}</td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div class="stack">
          <div class="card"><div class="map" id="j-map" style="height:520px"></div></div>
          <div class="card">
            <h2>Operating days</h2>
            ${miniCalendar(dates)}
          </div>
        </div>
      </div>`;

    const map = makeMap($('#j-map', el));
    const bounds = [];
    if (p) {
      // Draw only the part of the pattern this journey covers.
      const aligned = alignToPattern(p, j);
      const firstI = aligned.findIndex(Boolean);
      let lastI = -1;
      aligned.forEach((x, i) => {
        if (x) {
          lastI = i;
        }
      });
      const sub = { ...p, links: p.links.slice(firstI, Math.max(firstI, lastI)) };
      const sh = KV1.patternShape(m, sub);
      if (sh.coords.length > 1) {
        L.polyline(sh.coords, { color: l ? l.color : '#333', weight: 5, opacity: 0.85 }).addTo(map);
        bounds.push(...sh.coords);
      }
    }
    j.passes.forEach((ps, i) => {
      const st = m.stops.get(ps.stop);
      if (!st || st.lat === null) {
        return;
      }
      const tm = T(ps.dep >= 0 ? ps.dep : ps.arr);
      L.circleMarker([st.lat, st.lon], {
        radius: i === 0 || i === j.passes.length - 1 ? 6 : 4, color: l ? l.color : '#333', weight: 2, fillColor: '#fff', fillOpacity: 1,
      }).bindTooltip(esc(tm + ' ' + st.name)).bindPopup(stopPopup(m, st)).addTo(map);
      bounds.push([st.lat, st.lon]);
    });
    if (bounds.length) {
      map.fitBounds(bounds, { padding: [20, 20] });
    }
  }

  // Small year-at-a-glance calendar for a list of dates.
  function miniCalendar(dates) {
    if (!dates.length) {
      return '<div class="empty-note">No operating days.</div>';
    }
    const set = new Set(dates);
    return calendarMonths(dates[0], dates[dates.length - 1], (d) => (set.has(d) ? 4 : -1), null);
  }

  // Renders month grids from..to. level(d) returns -1 (no service) or 0..4.
  function calendarMonths(from, to, level, titleFn) {
    const start = new Date(from + 'T12:00:00');
    const end = new Date(to + 'T12:00:00');
    if (isNaN(start) || isNaN(end)) {
      return '';
    }
    const months = [];
    const cur = new Date(start.getFullYear(), start.getMonth(), 1, 12);
    while (cur <= end) {
      const y = cur.getFullYear();
      const mo = cur.getMonth();
      const first = new Date(y, mo, 1, 12);
      const days = new Date(y, mo + 1, 0, 12).getDate();
      const offset = (first.getDay() + 6) % 7; // Monday first
      let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<div class="dow">${d}</div>`).join('');
      for (let i = 0; i < offset; i++) {
        cells += '<div></div>';
      }
      for (let d = 1; d <= days; d++) {
        const iso = y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        const lv = level(iso);
        const cls = 'day ' + (lv < 0 ? 'none' : 'h' + lv) + (iso === state.date ? ' sel' : '');
        const title = titleFn ? titleFn(iso) : iso;
        cells += `<div class="${cls}" data-date="${iso}" title="${esc(title)}">${d}</div>`;
      }
      months.push(`<div class="month"><h3>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h3><div class="month-grid">${cells}</div></div>`);
      cur.setMonth(cur.getMonth() + 1);
    }
    return `<div class="months">${months.join('')}</div>`;
  }

  // ---------- calendar ----------

  function viewCalendar(el) {
    const m = state.m;
    const counts = new Map();
    let max = 0;
    let min = Infinity;
    for (const [d, keys] of m.dates) {
      let n = 0;
      for (const k of keys) {
        const s = m.scheds.get(k);
        if (s) {
          n += s.journeys.length;
        }
      }
      counts.set(d, n);
      max = Math.max(max, n);
      min = Math.min(min, n);
    }
    // Shade relative to the range in this dataset so weekday/weekend differences stand out.
    const level = (d) => {
      if (!counts.has(d)) {
        return -1;
      }
      const n = counts.get(d);
      if (n === 0) {
        return 0;
      }
      if (max === min) {
        return 4;
      }
      return Math.min(4, 1 + Math.floor(((n - min) / (max - min)) * 3.999));
    };
    const keys = (m.dates.get(state.date) || []).slice();
    const rows = keys.map((k) => m.scheds.get(k)).filter(Boolean);
    const byLine = new Map();
    for (const s of rows) {
      for (const j of s.journeys) {
        const e = byLine.get(j.lpn) || { n: 0, scheds: new Set() };
        e.n++;
        e.scheds.add(s);
        byLine.set(j.lpn, e);
      }
    }
    const notRunning = [...m.lines.values()].filter((l) => !byLine.has(l.lpn)).sort(lineSort);

    el.innerHTML = `
      <div class="page-head"><h1>Calendar</h1><span class="sub">Journeys per operating day (${m.variant === 'tdg' ? 'PEGRVAL + EXCOPDAY → TIVE → PUJO day type' : 'OPERDAY → SCHEDVERS → PUJOPASS'}). Click a day to select it.</span></div>
      <div class="grid grid-side">
        <div class="card">
          <div class="card-head"><h2>${esc(m.firstDate)} – ${esc(m.lastDate)}</h2><span class="spacer"></span>
            <span class="legend">fewer <span class="day h1"></span><span class="day h2"></span><span class="day h3"></span><span class="day h4"></span> more journeys</span></div>
          ${calendarMonths(m.firstDate, m.lastDate, level, (d) => d + ' (' + weekday(d) + '): ' + (counts.has(d) ? fmtN(counts.get(d)) + ' journeys' : 'no service'))}
        </div>
        <div class="card">
          <div class="card-head"><h2>${esc(fmtDate(state.date))}</h2><span class="muted">${fmtN(counts.get(state.date) || 0)} journeys, ${rows.length} schedule versions</span></div>
          <div class="table-wrap tall">
            <table class="data">
              <thead><tr><th>Line</th><th>Schedule</th><th>Day type</th><th class="num">Journeys</th></tr></thead>
              <tbody>
                ${[...byLine.entries()].map(([lpn, e]) => [m.lines.get(lpn) || { lpn, pub: lpn, name: '', color: '#777', textColor: '#fff', type: '' }, e])
                  .sort((a, b) => lineSort(a[0], b[0]))
                  .map(([ln, e]) => `<tr class="clickable" data-href="#/line/${enc(ln.lpn)}?s=${enc([...e.scheds][0].key)}">
                    <td>${lineBadge(ln)} <span class="muted small">${esc(ln.name)}</span></td>
                    <td class="mono">${[...new Set([...e.scheds].map((s) => s.orun + '/' + schedCode(s)))].map(esc).join(', ')}</td>
                    <td>${[...new Set([...e.scheds].map(schedType))].map(esc).join(', ')}</td>
                    <td class="num">${fmtN(e.n)}</td>
                  </tr>`).join('') || '<tr><td colspan="4" class="muted">No service on this date.</td></tr>'}
              </tbody>
            </table>
          </div>
          ${notRunning.length ? `<div style="margin-top:12px"><div class="muted small" style="margin-bottom:4px">Not running</div><div class="badges">${notRunning.map((l) => lineBadge(l)).join('')}</div></div>` : ''}
        </div>
      </div>`;

    bindRowLinks(el);
    $$('.day[data-date]', el).forEach((d) =>
      d.addEventListener('click', () => {
        if (d.classList.contains('none')) {
          return;
        }
        state.date = d.getAttribute('data-date');
        $('#date').value = state.date;
        render();
      })
    );
  }

  // ---------- stops ----------

  function viewStops(el, _, q) {
    const m = state.m;
    const filter = (q.get('q') || '').toLowerCase().trim();
    const limit = +(q.get('n') || 200);
    // Group by stop area; stops without area are their own group.
    const groups = new Map();
    for (const s of m.stops.values()) {
      const k = s.area && m.areas.has(s.area) ? s.area : '__' + s.code;
      if (!groups.has(k)) {
        const a = m.areas.get(s.area);
        groups.set(k, { code: a ? a.code : '', name: a ? a.name : s.name, town: a ? a.town : s.town, stops: [] });
      }
      groups.get(k).stops.push(s);
    }
    let list = [...groups.values()];
    if (filter) {
      list = list.filter((g) =>
        (g.name + ' ' + g.town + ' ' + g.code).toLowerCase().includes(filter) ||
        g.stops.some((s) => (s.code + ' ' + s.name + ' ' + s.tpc).toLowerCase().includes(filter))
      );
    }
    list.sort((a, b) => a.name.localeCompare(b.name) || a.town.localeCompare(b.town));
    const shown = list.slice(0, limit);

    el.innerHTML = `
      <div class="page-head"><h1>Stops</h1><span class="sub">${fmtN(list.length)} stop areas · ${fmtN(list.reduce((n, g) => n + g.stops.length, 0))} stops</span></div>
      <div class="controls"><input class="search" id="q" placeholder="Search name, town or code" value="${esc(q.get('q') || '')}"></div>
      <div class="table-wrap">
        <table class="data">
          <thead><tr><th>Stop area</th><th>Town</th><th>Area code</th><th>Stops</th><th>Lines</th></tr></thead>
          <tbody>
            ${shown.map((g) => {
              const lines = new Set();
              g.stops.forEach((s) => s.lines.forEach((l) => lines.add(l)));
              const ls = [...lines].map((x) => m.lines.get(x)).filter(Boolean).sort(lineSort);
              return `<tr>
                <td>${esc(g.name)}</td>
                <td class="muted">${esc(g.town)}</td>
                <td class="mono">${esc(g.code)}</td>
                <td class="wrap">${g.stops.map((s) => `<a href="#/stop/${enc(s.code)}" class="mono" title="${esc(s.name)}">${esc(s.code)}</a>`).join(' ')}</td>
                <td class="wrap"><div class="badges">${ls.map((l) => lineBadge(l)).join('')}</div></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${list.length > shown.length ? `<div class="pager">Showing ${shown.length} of ${fmtN(list.length)} <button class="btn" id="more">Show more</button></div>` : ''}`;

    bindSearch($('#q', el), (v) => setQuery({ q: v, n: null }));
    const more = $('#more', el);
    if (more) {
      more.addEventListener('click', () => setQuery({ n: limit + 300 }));
    }
  }

  function viewStop(el, args) {
    const m = state.m;
    const s = m.stops.get(args[0]);
    if (!s) {
      el.innerHTML = '<div class="empty-note">Stop ' + esc(args[0]) + ' not found.</div>';
      return;
    }
    const area = m.areas.get(s.area);
    const siblings = area ? area.stops.filter((c) => c !== s.code).map((c) => m.stops.get(c)).filter(Boolean) : [];
    const lines = [...s.lines].map((l) => m.lines.get(l)).filter(Boolean).sort(lineSort);
    const active = new Set(m.dates.get(state.date) || []);
    const passes = KV1.passesAt(m, s.code, active);
    passes.sort((a, b) => {
      const pa = a[0].passes[a[1]];
      const pb = b[0].passes[b[1]];
      return (pa.dep >= 0 ? pa.dep : pa.arr) - (pb.dep >= 0 ? pb.dep : pb.arr);
    });

    el.innerHTML = `
      <div class="crumbs"><a href="#/stops">Stops</a>${area ? ' / <a href="#/stops?q=' + enc(area.name) + '">' + esc(area.name) + '</a>' : ''}</div>
      <div class="page-head"><div><h1>${esc(s.name)}</h1><div class="sub">${esc(s.town)} · <code>${esc(s.code)}</code>${s.side && s.side !== '-' ? ' · platform ' + esc(s.side) : ''}</div></div></div>
      <div class="grid grid-side">
        <div class="stack">
          <div class="card">
            <dl class="kv">
              <dt>UserStopCode</dt><dd class="mono">${esc(s.code)}</dd>
              <dt>TimingPointCode</dt><dd class="mono">${esc(s.tpc) || '<span class="muted">empty</span>'}</dd>
              ${s.quay ? `<dt>QuayCode</dt><dd class="mono">${esc(s.quay)}</dd>` : ''}
              <dt>Stop area</dt><dd>${area ? esc(area.name) + ' <span class="mono muted">' + esc(area.code) + '</span>' : esc(s.area) || '<span class="muted">none</span>'}</dd>
              <dt>Boarding</dt><dd>${s.getIn ? 'get in' : '<span class="tag warn">no get in</span>'} · ${s.getOut ? 'get out' : '<span class="tag warn">no get out</span>'}</dd>
              <dt>Type</dt><dd>${esc(s.type)}${s.minStop && s.minStop !== '0' ? ' · min. stop ' + esc(s.minStop) + ' s' : ''}</dd>
              <dt>Location</dt><dd>${s.lat !== null ? `RD ${s.x}, ${s.y} · WGS84 ${s.lat.toFixed(6)}, ${s.lon.toFixed(6)}` : '<span class="tag warn">no SP point</span>'}</dd>
              ${s.desc ? `<dt>Description</dt><dd>${esc(s.desc)}</dd>` : ''}
              <dt>Lines</dt><dd><div class="badges">${lines.map((l) => lineBadge(l)).join('') || '<span class="muted">none</span>'}</div></dd>
              ${siblings.length ? `<dt>Same area</dt><dd>${siblings.map((x) => `<a href="#/stop/${enc(x.code)}" class="mono" title="${esc(x.name)}">${esc(x.code)}</a>`).join(' ')}</dd>` : ''}
            </dl>
          </div>
          <div class="card"><div class="map" id="s-map" style="height:340px"></div></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Passing times on ${esc(fmtDate(state.date))}</h2><span class="muted">${passes.length}</span></div>
          <div class="table-wrap tall">
            <table class="data">
              <thead><tr><th class="num">Arr</th><th class="num">Dep</th><th>Line</th><th>Destination</th><th>Journey</th><th></th></tr></thead>
              <tbody>
                ${passes.map(([j, pi]) => {
                  const ps = j.passes[pi];
                  const l = m.lines.get(j.lpn);
                  const p = m.patterns.get(j.lpn + '|' + j.jpc);
                  let dest = '';
                  if (p) {
                    const lk = p.links.find((x) => x.begin === s.code) || p.links[p.links.length - 1];
                    dest = lk ? destName(m, lk.dest) : '';
                  }
                  const lastStop = pi === j.passes.length - 1;
                  const firstStop = pi === 0;
                  return `<tr class="clickable" data-href="#/journey/${enc(j.key)}">
                    <td class="num mono muted">${T(ps.arr)}</td>
                    <td class="num mono">${T(ps.dep)}</td>
                    <td>${lineBadge(l)}</td>
                    <td>${esc(dest)}</td>
                    <td class="mono muted">${esc(j.jn)}</td>
                    <td>${lastStop ? '<span class="tag">arrives</span>' : firstStop ? '<span class="tag">starts</span>' : ''}</td>
                  </tr>`;
                }).join('') || '<tr><td colspan="6" class="muted">No journeys pass this stop on this date.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    bindRowLinks(el);
    const map = makeMap($('#s-map', el));
    const pts = [];
    for (const x of [s, ...siblings]) {
      if (x.lat === null) {
        continue;
      }
      L.circleMarker([x.lat, x.lon], {
        radius: x === s ? 8 : 5, color: x === s ? '#d1342b' : '#555', weight: 2, fillColor: '#fff', fillOpacity: 1,
      }).bindPopup(stopPopup(m, x)).bindTooltip(esc(x.code + ' ' + x.name)).addTo(map);
      pts.push([x.lat, x.lon]);
    }
    if (pts.length > 1) {
      map.fitBounds(pts, { padding: [30, 30], maxZoom: 18 });
    } else if (pts.length) {
      map.setView(pts[0], 17);
    } else {
      map.setView([52.37, 4.9], 11);
    }
  }

  // ---------- network map ----------

  function viewMap(el, _, q) {
    const m = state.m;
    const showLines = q.get('lines') !== '0';
    const mode = q.get('mode') || '';
    const types = [...new Set([...m.lines.values()].map((l) => l.type))];
    el.innerHTML = `
      <div class="controls">
        <label><input type="checkbox" id="show-lines" ${showLines ? 'checked' : ''}> draw line shapes</label>
        <div class="chips">
          <button class="chip ${!mode ? 'on' : ''}" data-mode="">All</button>
          ${types.map((t) => `<button class="chip ${mode === t ? 'on' : ''}" data-mode="${esc(t)}">${esc((KV1.TRANSPORT[t] || {}).label || t)}</button>`).join('')}
        </div>
        <span class="muted small">Stops are drawn from POINT type SP; shapes follow POOL.</span>
      </div>
      <div class="map tall" id="net-map"></div>`;
    $('#show-lines', el).addEventListener('change', (e) => setQuery({ lines: e.target.checked ? null : '0' }));
    $$('[data-mode]', el).forEach((b) => b.addEventListener('click', () => setQuery({ mode: b.getAttribute('data-mode') })));

    const map = makeMap($('#net-map', el));
    const bounds = [];
    if (showLines) {
      const lines = [...m.lines.values()].filter((l) => !mode || l.type === mode);
      for (const l of lines) {
        // Draw the busiest pattern per direction to keep the map readable.
        const best = new Map();
        for (const p of l.patterns) {
          const b = best.get(p.dir);
          if (!b || p.journeys.length > b.journeys.length) {
            best.set(p.dir, p);
          }
        }
        for (const p of best.values()) {
          const sh = KV1.patternShape(m, p);
          if (sh.coords.length > 1) {
            L.polyline(sh.coords, { color: l.color, weight: 3, opacity: 0.6 })
              .bindTooltip(esc(l.pub + ' ' + l.name), { sticky: true })
              .on('click', () => (location.hash = '#/line/' + enc(l.lpn) + '?p=' + enc(p.code)))
              .addTo(map);
          }
        }
      }
    }
    const renderer = L.canvas({ padding: 0.5 });
    for (const s of m.stops.values()) {
      if (s.lat === null) {
        continue;
      }
      if (mode && ![...s.lines].some((x) => (m.lines.get(x) || {}).type === mode)) {
        continue;
      }
      L.circleMarker([s.lat, s.lon], { renderer, radius: 2.5, color: '#333', weight: 1, fillColor: '#fff', fillOpacity: 1 })
        .bindPopup(() => stopPopup(m, s))
        .addTo(map);
      bounds.push([s.lat, s.lon]);
    }
    if (bounds.length) {
      map.fitBounds(bounds, { padding: [20, 20] });
    } else {
      map.setView([52.37, 4.9], 11);
    }
  }

  // ---------- raw tables ----------

  const sortCache = new Map();

  function viewTables(el, args, q) {
    const m = state.m;
    const names = Object.keys(m.tables).sort();
    const name = (args[0] || names[0] || '').toUpperCase();
    const t = m.tables[name];
    const filter = q.get('q') || '';
    const page = Math.max(0, +(q.get('page') || 0));
    const sortCol = q.has('sort') ? +q.get('sort') : -1;
    const desc = q.get('dir') === 'desc';
    const PAGE = 200;

    const side = `<div class="card"><div class="table-list">${names.map((n) => `<a href="#/tables/${enc(n)}" class="${n === name ? 'active' : ''}"><span>${esc(n)}</span><span class="n">${fmtN(m.tables[n].length)}</span></a>`).join('')}</div></div>`;
    if (!t) {
      el.innerHTML = `<div class="tables-layout">${side}<div class="empty-note">Table not found.</div></div>`;
      return;
    }

    // Filter on raw lines (fast), then optionally sort.
    let idx = [];
    const f = filter.toLowerCase();
    for (let i = 0; i < t.rows.length; i++) {
      if (!f || t.rows[i].toLowerCase().includes(f)) {
        idx.push(i);
      }
    }
    if (sortCol >= 0 && sortCol < t.header.length) {
      const ck = name + ':' + sortCol;
      let vals = sortCache.get(ck);
      if (!vals || vals.length !== t.rows.length) {
        vals = new Array(t.rows.length);
        for (let i = 0; i < t.rows.length; i++) {
          vals[i] = (KV1.splitLine(t.rows[i], t.delim)[sortCol] || '').trim();
        }
        sortCache.set(ck, vals);
      }
      const numeric = vals.slice(0, 200).every((v) => v === '' || /^-?\d+(\.\d+)?$/.test(v));
      const cmp = numeric
        ? (a, b) => (parseFloat(vals[a]) || 0) - (parseFloat(vals[b]) || 0)
        : (a, b) => (vals[a] < vals[b] ? -1 : vals[a] > vals[b] ? 1 : 0);
      idx.sort((a, b) => (desc ? -cmp(a, b) : cmp(a, b)) || a - b);
    }
    const pages = Math.max(1, Math.ceil(idx.length / PAGE));
    const pg = Math.min(page, pages - 1);
    const slice = idx.slice(pg * PAGE, pg * PAGE + PAGE);
    const spec = KV1.SCHEMA[name];

    el.innerHTML = `
      <div class="tables-layout">
        ${side}
        <div style="min-width:0">
          <div class="page-head"><h1>${esc(name)}</h1><span class="sub">${esc(spec ? spec.title : '')} · ${fmtN(t.length)} records · <code>${esc(t.file)}</code></span></div>
          ${spec ? `<p class="muted" style="margin:-8px 0 12px">${esc(spec.desc)}</p>` : ''}
          ${t.warnings.map((w) => `<div class="issue" style="padding:8px 12px"><span class="tag warn">header</span> ${esc(w)}</div>`).join('')}
          <div class="controls">
            <input class="search" id="q" placeholder="Filter rows (substring match on the raw record)" value="${esc(filter)}">
            <span class="muted small">${fmtN(idx.length)} matching</span>
          </div>
          <div class="table-wrap tall">
            <table class="data">
              <thead><tr><th class="num">#</th>${t.header.map((h, i) => {
                const d = KV1.fieldDesc(name, t.fields[i]);
                const arrow = sortCol === i ? (desc ? ' ▾' : ' ▴') : '';
                return `<th class="sortable" data-col="${i}">${esc(h)}${arrow}${d ? `<span class="desc-dot" data-tip="${esc(t.fields[i] + ': ' + d)}">ⓘ</span>` : ''}</th>`;
              }).join('')}</tr></thead>
              <tbody>
                ${slice.map((i) => {
                  const r = t.row(i);
                  return `<tr><td class="num muted">${i + 1}</td>${t.header.map((_, c) => `<td class="mono">${esc(r[c])}</td>`).join('')}${r.length > t.header.length ? `<td class="mono"><span class="tag error">+${r.length - t.header.length}</span> ${esc(r.slice(t.header.length).join(' | '))}</td>` : ''}</tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          <div class="pager">
            <button class="btn" id="prev" ${pg === 0 ? 'disabled' : ''}>← Prev</button>
            <span>Page ${pg + 1} of ${fmtN(pages)}</span>
            <button class="btn" id="next" ${pg >= pages - 1 ? 'disabled' : ''}>Next →</button>
          </div>
        </div>
      </div>`;

    bindSearch($('#q', el), (v) => setQuery({ q: v, page: null }));
    $('#prev', el).addEventListener('click', () => setQuery({ page: pg - 1 || null }));
    $('#next', el).addEventListener('click', () => setQuery({ page: pg + 1 }));
    $$('th[data-col]', el).forEach((th) =>
      th.addEventListener('click', (e) => {
        if (e.target.closest('.desc-dot')) {
          return;
        }
        const c = +th.getAttribute('data-col');
        if (sortCol === c && !desc) {
          setQuery({ sort: c, dir: 'desc', page: null });
        } else if (sortCol === c && desc) {
          setQuery({ sort: null, dir: null, page: null });
        } else {
          setQuery({ sort: c, dir: null, page: null });
        }
      })
    );
  }

  initLanding();
})();
