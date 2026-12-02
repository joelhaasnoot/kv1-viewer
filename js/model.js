// Builds a navigable model on top of the parsed KV1 tables.
(function () {
  const KV1 = (window.KV1 = window.KV1 || {});

  // RD (EPSG:28992) to WGS84, Schreutelkamp & Strang van Hees approximation (< 1 m).
  KV1.rdToWgs = function (x, y) {
    const dX = (x - 155000) * 1e-5;
    const dY = (y - 463000) * 1e-5;
    const lat =
      52.1551744 +
      (3235.65389 * dY - 32.58297 * dX * dX - 0.2475 * dY * dY - 0.84978 * dX * dX * dY -
        0.0655 * dY ** 3 - 0.01709 * dX * dX * dY * dY - 0.00738 * dX + 0.0053 * dX ** 4 -
        0.00039 * dX * dX * dY ** 3 + 0.00033 * dX ** 4 * dY - 0.00012 * dX * dY) / 3600;
    const lon =
      5.38720621 +
      (5260.52916 * dX + 105.94684 * dX * dY + 2.45656 * dX * dY * dY - 0.81885 * dX ** 3 +
        0.05594 * dX * dY ** 3 - 0.05607 * dX ** 3 * dY + 0.01199 * dY - 0.00256 * dX ** 3 * dY * dY +
        0.00128 * dX * dY ** 4 + 0.00022 * dY * dY - 0.00022 * dX * dX + 0.00026 * dX ** 5) / 3600;
    return [lat, lon];
  };

  KV1.parseTime = function (s) {
    if (!s) {
      return -1;
    }
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
    if (!m) {
      return -1;
    }
    return +m[1] * 3600 + +m[2] * 60 + (m[3] ? +m[3] : 0);
  };

  KV1.fmtTime = function (sec, withSeconds) {
    if (sec < 0) {
      return '';
    }
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const p = (n) => String(n).padStart(2, '0');
    return p(h) + ':' + p(m) + (withSeconds ? ':' + p(s) : '');
  };

  const isTrue = (v) => /^(true|1|y|j)$/i.test(v || '');
  KV1.isTrue = isTrue;

  function group(map, key, val) {
    let a = map.get(key);
    if (!a) {
      a = [];
      map.set(key, a);
    }
    a.push(val);
    return a;
  }

  // Iterate a table with named column accessors.
  function each(t, names, fn) {
    if (!t) {
      return;
    }
    const idx = names.map((n) => (Array.isArray(n) ? t.col(...n) : t.col(n)));
    const n = t.rows.length;
    for (let i = 0; i < n; i++) {
      const r = t.row(i);
      const o = {};
      for (let k = 0; k < names.length; k++) {
        const key = Array.isArray(names[k]) ? names[k][0] : names[k];
        o[key] = idx[k] >= 0 ? r[idx[k]] || '' : '';
      }
      fn(o, i);
    }
  }

  KV1.buildModel = async function (data, log) {
    const T = data.tables;
    const variant = T.PUJO || T.TIVE || T.TIMDEMRNT ? 'tdg' : 'pass';
    const m = {
      format: data.format,
      formatLabel: data.formatLabel,
      variant,
      variantLabel: variant === 'tdg' ? 'time demand groups (TIVE, PUJO, TIMDEMRNT)' : 'passing times (SCHEDVERS, PUJOPASS, OPERDAY)',
      style: data.formatLabel + ' · ' + (variant === 'tdg' ? 'time demand groups' : 'passing times'),
      source: data.source,
      tables: T,
      lines: new Map(),
      dests: new Map(),
      stops: new Map(),
      areas: new Map(),
      points: new Map(),
      links: new Map(), // "b|e" -> [{validFrom, distance, type}]
      pool: new Map(), // "b|e" -> [{validFrom, type, pts: [{dist, code}]}]
      tili: new Map(),
      patterns: new Map(), // "lpn|jpc"
      journeys: new Map(), // "orun|sched|stype|lpn|jn"
      scheds: new Map(), // "orun|sched|stype"
      dates: new Map(), // date -> [schedKey]
      stopPasses: new Map(), // stop -> [[journey, passIndex]]
      issues: [],
      dataOwners: new Set(),
    };

    log('Building stops and points');
    await KV1.tick();

    each(T.POINT, ['POINTCODE', 'POINTTYPE', 'LOCATIONXEW', 'LOCATIONYNS', 'DATAOWNERCODE'], (o) => {
      const x = parseFloat(o.LOCATIONXEW);
      const y = parseFloat(o.LOCATIONYNS);
      if (!isFinite(x) || !isFinite(y)) {
        return;
      }
      const ll = KV1.rdToWgs(x, y);
      const p = { code: o.POINTCODE, type: o.POINTTYPE, x, y, lat: ll[0], lon: ll[1] };
      // Stops (SP) and shape points share a code space only by convention; keep the SP for stops.
      const prev = m.points.get(o.POINTCODE);
      if (!prev || o.POINTTYPE === 'SP') {
        m.points.set(o.POINTCODE, p);
      }
      if (o.POINTTYPE === 'SP') {
        m.points.set('SP:' + o.POINTCODE, p);
      }
    });

    each(T.USRSTAR, ['USERSTOPAREACODE', 'NAME', 'TOWN', 'DESCRIPTION'], (o) => {
      m.areas.set(o.USERSTOPAREACODE, { code: o.USERSTOPAREACODE, name: o.NAME, town: o.TOWN, desc: o.DESCRIPTION, stops: [] });
    });

    each(
      T.USRSTOP,
      ['USERSTOPCODE', 'TIMINGPOINTCODE', 'GETIN', 'GETOUT', 'NAME', 'TOWN', 'USERSTOPAREACODE', 'STOPSIDECODE',
        'MINIMALSTOPTIME', 'USERSTOPTYPE', 'QUAYCODE', 'DESCRIPTION', 'DATAOWNERCODE'],
      (o, i) => {
        const p = m.points.get('SP:' + o.USERSTOPCODE) || null;
        const s = {
          code: o.USERSTOPCODE,
          tpc: o.TIMINGPOINTCODE,
          name: o.NAME,
          town: o.TOWN,
          area: o.USERSTOPAREACODE,
          side: o.STOPSIDECODE,
          getIn: isTrue(o.GETIN),
          getOut: isTrue(o.GETOUT),
          minStop: o.MINIMALSTOPTIME,
          type: o.USERSTOPTYPE,
          quay: o.QUAYCODE,
          desc: o.DESCRIPTION,
          lat: p ? p.lat : null,
          lon: p ? p.lon : null,
          x: p ? p.x : null,
          y: p ? p.y : null,
          row: i,
          lines: new Set(),
        };
        m.stops.set(s.code, s);
        m.dataOwners.add(o.DATAOWNERCODE);
        const a = m.areas.get(s.area);
        if (a) {
          a.stops.push(s.code);
        }
      }
    );

    log('Building lines and patterns');
    await KV1.tick();

    each(
      T.LINE,
      ['LINEPLANNINGNUMBER', 'LINEPUBLICNUMBER', 'LINENAME', 'LINEVETAGNUMBER', 'DESCRIPTION', 'TRANSPORTTYPE',
        'LINECOLOR', 'LINETEXTCOLOR', 'DATAOWNERCODE'],
      (o, i) => {
        m.lines.set(o.LINEPLANNINGNUMBER, {
          lpn: o.LINEPLANNINGNUMBER,
          pub: o.LINEPUBLICNUMBER,
          name: o.LINENAME,
          vetag: o.LINEVETAGNUMBER,
          desc: o.DESCRIPTION,
          type: o.TRANSPORTTYPE,
          color: o.LINECOLOR ? '#' + o.LINECOLOR : (KV1.TRANSPORT[o.TRANSPORTTYPE] || { color: '#555' }).color,
          textColor: o.LINETEXTCOLOR ? '#' + o.LINETEXTCOLOR : '#fff',
          row: i,
          patterns: [],
          scheds: [],
          journeyCount: 0,
        });
        m.dataOwners.add(o.DATAOWNERCODE);
      }
    );

    each(T.DEST, ['DESTCODE', 'DESTNAMEFULL', 'DESTNAMEMAIN', 'DESTNAMEDETAIL', 'RELEVANTDESTNAMEDETAIL'], (o) => {
      m.dests.set(o.DESTCODE, {
        code: o.DESTCODE, full: o.DESTNAMEFULL, main: o.DESTNAMEMAIN, detail: o.DESTNAMEDETAIL,
        relevantDetail: isTrue(o.RELEVANTDESTNAMEDETAIL),
      });
    });

    each(T.TILI, ['USERSTOPCODEBEGIN', 'USERSTOPCODEEND', 'MINIMALDRIVETIME'], (o) => {
      m.tili.set(o.USERSTOPCODEBEGIN + '|' + o.USERSTOPCODEEND, { minDrive: o.MINIMALDRIVETIME });
    });

    each(T.LINK, ['USERSTOPCODEBEGIN', 'USERSTOPCODEEND', 'VALIDFROM', 'DISTANCE', 'TRANSPORTTYPE'], (o) => {
      group(m.links, o.USERSTOPCODEBEGIN + '|' + o.USERSTOPCODEEND, {
        validFrom: o.VALIDFROM, distance: +o.DISTANCE, type: o.TRANSPORTTYPE,
      });
    });

    each(
      T.POOL,
      ['USERSTOPCODEBEGIN', 'USERSTOPCODEEND', 'LINKVALIDFROM', 'POINTCODE', 'DISTANCESINCESTARTOFLINK', 'TRANSPORTTYPE'],
      (o) => {
        const pair = o.USERSTOPCODEBEGIN + '|' + o.USERSTOPCODEEND;
        let versions = m.pool.get(pair);
        if (!versions) {
          versions = [];
          m.pool.set(pair, versions);
        }
        let ver = versions.find((v) => v.validFrom === o.LINKVALIDFROM && v.type === o.TRANSPORTTYPE);
        if (!ver) {
          ver = { validFrom: o.LINKVALIDFROM, type: o.TRANSPORTTYPE, pts: [] };
          versions.push(ver);
        }
        ver.pts.push({ dist: +o.DISTANCESINCESTARTOFLINK, code: o.POINTCODE });
      }
    );
    for (const versions of m.pool.values()) {
      for (const v of versions) {
        v.pts.sort((a, b) => a.dist - b.dist);
      }
      versions.sort((a, b) => (a.validFrom < b.validFrom ? -1 : a.validFrom > b.validFrom ? 1 : 0));
    }

    each(T.JOPA, ['LINEPLANNINGNUMBER', 'JOURNEYPATTERNCODE', 'JOURNEYPATTERNTYPE', 'DIRECTION', 'DESCRIPTION'], (o, i) => {
      const key = o.LINEPLANNINGNUMBER + '|' + o.JOURNEYPATTERNCODE;
      const p = {
        key, lpn: o.LINEPLANNINGNUMBER, code: o.JOURNEYPATTERNCODE, type: o.JOURNEYPATTERNTYPE,
        dir: o.DIRECTION, desc: o.DESCRIPTION, row: i, links: [], stops: [], journeys: [],
      };
      m.patterns.set(key, p);
      const l = m.lines.get(p.lpn);
      if (l) {
        l.patterns.push(p);
      }
    });

    each(
      T.JOPATILI,
      ['LINEPLANNINGNUMBER', 'JOURNEYPATTERNCODE', 'TIMINGLINKORDER', 'USERSTOPCODEBEGIN', 'USERSTOPCODEEND',
        'CONFINRELCODE', 'DESTCODE', 'ISTIMINGSTOP', 'DISPLAYPUBLICLINE', 'PRODUCTFORMULATYPE', 'GETIN', 'GETOUT'],
      (o) => {
        const key = o.LINEPLANNINGNUMBER + '|' + o.JOURNEYPATTERNCODE;
        let p = m.patterns.get(key);
        if (!p) {
          p = { key, lpn: o.LINEPLANNINGNUMBER, code: o.JOURNEYPATTERNCODE, type: '', dir: '?', desc: '', links: [], stops: [], journeys: [], missing: true };
          m.patterns.set(key, p);
          const l = m.lines.get(p.lpn);
          if (l) {
            l.patterns.push(p);
          }
        }
        p.links.push({
          order: +o.TIMINGLINKORDER, begin: o.USERSTOPCODEBEGIN, end: o.USERSTOPCODEEND, confinrel: o.CONFINRELCODE,
          dest: o.DESTCODE, timing: isTrue(o.ISTIMINGSTOP), displayLine: o.DISPLAYPUBLICLINE,
          pft: o.PRODUCTFORMULATYPE, getIn: o.GETIN, getOut: o.GETOUT,
        });
      }
    );
    for (const p of m.patterns.values()) {
      p.links.sort((a, b) => a.order - b.order);
      p.stops = p.links.length ? [p.links[0].begin, ...p.links.map((l) => l.end)] : [];
      p.distance = 0;
      for (const l of p.links) {
        const ls = m.links.get(l.begin + '|' + l.end);
        if (ls && ls.length) {
          p.distance += ls[ls.length - 1].distance || 0;
        }
      }
      const last = p.links[p.links.length - 1];
      p.dest = last ? last.dest : '';
      const line = m.lines.get(p.lpn);
      for (const s of p.stops) {
        const st = m.stops.get(s);
        if (st && line) {
          st.lines.add(p.lpn);
        }
      }
    }

    log('Building schedules and calendar');
    await KV1.tick();

    const x = {
      multiPattern: [], unknownStops: new Map(), unknownPatterns: new Map(), unknownSchedJourneys: new Map(),
      orphanOperdays: [], nonMonotonic: [], unknownTive: new Map(), missingTdg: new Map(), brokenTemplates: [],
      templateMismatch: [], duplicateJourneys: [], badTimes: [], pegrOverlap: [], badExc: [],
    };
    if (m.variant === 'tdg') {
      await buildTdg(m, log, x);
    } else {
      await buildPass(m, log, x);
    }

    log('Indexing journeys');
    await KV1.tick();

    for (const j of m.journeys.values()) {
      const pk = j.lpn + '|' + j.jpc;
      const pat = m.patterns.get(pk);
      if (pat) {
        pat.journeys.push(j);
      } else {
        x.unknownPatterns.set(pk, (x.unknownPatterns.get(pk) || 0) + 1);
      }
      const s = m.scheds.get(j.schedKey);
      if (s) {
        s.journeys.push(j);
      } else {
        x.unknownSchedJourneys.set(j.schedKey, (x.unknownSchedJourneys.get(j.schedKey) || 0) + 1);
      }
      const line = m.lines.get(j.lpn);
      if (line) {
        line.journeyCount++;
      }
    }
    for (const s of m.scheds.values()) {
      s.journeys.sort((a, b) => a.start - b.start);
      const line = m.lines.get(s.orun);
      if (line) {
        line.scheds.push(s);
      } else {
        // ORUN is not a line: attach the schedule to every line it carries.
        const lpns = new Set(s.journeys.map((j) => j.lpn));
        for (const l of lpns) {
          const ln = m.lines.get(l);
          if (ln) {
            ln.scheds.push(s);
          }
        }
      }
    }
    for (const p of m.patterns.values()) {
      p.journeys.sort((a, b) => a.start - b.start);
    }

    const allDates = [...m.dates.keys()].sort();
    m.firstDate = allDates[0] || '';
    m.lastDate = allDates[allDates.length - 1] || '';

    log('Checking integrity');
    await KV1.tick();
    buildIssues(m, x);

    return m;
  };

  // ---------- variant "schedules and passing times" (SCHEDVERS, PUJOPASS, OPERDAY) ----------

  async function buildPass(m, log, x) {
    const T = m.tables;
    each(T.SCHEDVERS, ['ORGANIZATIONALUNITCODE', 'SCHEDULECODE', 'SCHEDULETYPECODE', 'VALIDFROM', 'VALIDTHRU', 'DESCRIPTION'], (o, i) => {
      const key = o.ORGANIZATIONALUNITCODE + '|' + o.SCHEDULECODE + '|' + o.SCHEDULETYPECODE;
      m.scheds.set(key, {
        key, orun: o.ORGANIZATIONALUNITCODE, code: o.SCHEDULECODE, stype: o.SCHEDULETYPECODE,
        codeLabel: o.SCHEDULECODE,
        typeLabel: KV1.DAYTYPES[o.SCHEDULETYPECODE] ? o.SCHEDULETYPECODE + ' · ' + KV1.DAYTYPES[o.SCHEDULETYPECODE] : o.SCHEDULETYPECODE,
        validFrom: o.VALIDFROM, validThru: o.VALIDTHRU, desc: o.DESCRIPTION, row: i, dates: [], journeys: [],
      });
    });

    each(T.OPERDAY, ['ORGANIZATIONALUNITCODE', 'SCHEDULECODE', 'SCHEDULETYPECODE', 'VALIDDATE'], (o) => {
      const key = o.ORGANIZATIONALUNITCODE + '|' + o.SCHEDULECODE + '|' + o.SCHEDULETYPECODE;
      const s = m.scheds.get(key);
      if (s) {
        s.dates.push(o.VALIDDATE);
      } else {
        x.orphanOperdays.push(key + ' @ ' + o.VALIDDATE);
      }
      group(m.dates, o.VALIDDATE, key);
    });
    for (const s of m.scheds.values()) {
      s.dates.sort();
    }

    log('Building journeys (PUJOPASS, ' + (T.PUJOPASS ? T.PUJOPASS.length.toLocaleString() : 0) + ' records)');
    await KV1.tick();

    const t = T.PUJOPASS;
    if (t) {
      const ci = {
        orun: t.col('ORGANIZATIONALUNITCODE'), sched: t.col('SCHEDULECODE'), stype: t.col('SCHEDULETYPECODE'),
        lpn: t.col('LINEPLANNINGNUMBER'), jn: t.col('JOURNEYNUMBER'), order: t.col('STOPORDER'),
        jpc: t.col('JOURNEYPATTERNCODE'), stop: t.col('USERSTOPCODE'), arr: t.col('TARGETARRIVALTIME'),
        dep: t.col('TARGETDEPARTURETIME'), wc: t.col('WHEELCHAIRACCESSIBLE'), dio: t.col('DATAOWNERISOPERATOR'),
        pm: t.col('PLANNEDMONITORED'),
      };
      const n = t.rows.length;
      const delim = t.delim;
      const v = (r, k) => (k >= 0 && r[k] !== undefined ? r[k].trim() : '');
      for (let i = 0; i < n; i++) {
        if (i % 50000 === 0 && i) {
          log('Building journeys ' + Math.round((i / n) * 100) + '%');
          await KV1.tick();
        }
        const r = KV1.splitLine(t.rows[i], delim);
        const schedKey = v(r, ci.orun) + '|' + v(r, ci.sched) + '|' + v(r, ci.stype);
        const key = schedKey + '|' + v(r, ci.lpn) + '|' + v(r, ci.jn);
        let j = m.journeys.get(key);
        if (!j) {
          j = {
            key, schedKey, orun: v(r, ci.orun), sched: v(r, ci.sched), stype: v(r, ci.stype), lpn: v(r, ci.lpn),
            jn: v(r, ci.jn), jpc: v(r, ci.jpc), wc: v(r, ci.wc), dio: v(r, ci.dio), pm: v(r, ci.pm),
            passes: [], rows: [],
          };
          m.journeys.set(key, j);
        } else if (v(r, ci.jpc) !== j.jpc && !j.multi) {
          j.multi = true;
          x.multiPattern.push(key);
        }
        const stopCode = v(r, ci.stop);
        const st = m.stops.get(stopCode);
        if (!st) {
          x.unknownStops.set(stopCode, (x.unknownStops.get(stopCode) || 0) + 1);
        }
        j.passes.push({
          order: +v(r, ci.order), stop: st ? st.code : stopCode,
          arr: KV1.parseTime(v(r, ci.arr)), dep: KV1.parseTime(v(r, ci.dep)),
        });
        j.rows.push(i);
      }
    }

    for (const j of m.journeys.values()) {
      j.passes.sort((a, b) => a.order - b.order);
      const first = j.passes[0];
      const last = j.passes[j.passes.length - 1];
      j.start = first.dep >= 0 ? first.dep : first.arr;
      j.end = last.arr >= 0 ? last.arr : last.dep;
      let prev = -1;
      for (const p of j.passes) {
        for (const tm of [p.arr, p.dep]) {
          if (tm >= 0) {
            if (tm < prev && !j.nonMono) {
              j.nonMono = true;
              x.nonMonotonic.push(j.key);
            }
            prev = tm;
          }
        }
      }
      const line = m.lines.get(j.lpn);
      j.passes.forEach((p, pi) => {
        group(m.stopPasses, p.stop, [j, pi]);
        const st = m.stops.get(p.stop);
        if (st && line) {
          st.lines.add(j.lpn);
        }
      });
    }
  }

  // ---------- variant "validities and time demand groups" (TIVE, PUJO, TIMDEMRNT, PEGRVAL, EXCOPDAY) ----------

  // A run-time template: offsets from the departure at the first stop, per stop of the pattern.
  class TdgJourney {
    constructor(o) {
      Object.assign(this, o);
      this._p = null;
    }
    get passes() {
      if (!this._p) {
        const t = this.tpl;
        const s = this.start;
        this._p = t.stops.map((stop, i) => ({
          order: i + 1, stop,
          arr: t.arr[i] < 0 || s < 0 ? -1 : s + t.arr[i],
          dep: t.dep[i] < 0 || s < 0 ? -1 : s + t.dep[i],
        }));
      }
      return this._p;
    }
  }

  const isoDate = (v) => {
    const mm = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(v || '');
    return mm ? mm[1] + '-' + mm[2] + '-' + mm[3] : '';
  };
  const weekdayDigit = (d) => ((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1; // Mon=1..Sun=7
  function addDays(d, n) {
    const t = new Date(d + 'T12:00:00Z');
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  }

  async function buildTdg(m, log, x) {
    const T = m.tables;

    // ORUN hierarchy: exceptions and validities may be recorded on a parent unit.
    const parents = new Map();
    each(T.ORUNORUN, ['ORGANIZATIONALUNITCODEPARENT', 'ORGANIZATIONALUNITCODECHILD'], (o) =>
      group(parents, o.ORGANIZATIONALUNITCODECHILD, o.ORGANIZATIONALUNITCODEPARENT)
    );
    const chains = new Map();
    const chain = (orun) => {
      let c = chains.get(orun);
      if (!c) {
        c = [orun];
        for (let i = 0; i < c.length && i < 20; i++) {
          for (const p of parents.get(c[i]) || []) {
            if (!c.includes(p)) {
              c.push(p);
            }
          }
        }
        chains.set(orun, c);
      }
      return c;
    };

    const pegrval = new Map(); // orun -> [{pegr, from, thru}]
    each(T.PEGRVAL, ['ORGANIZATIONALUNITCODE', 'PERIODGROUPCODE', 'VALIDFROM', 'VALIDTHRU'], (o) => {
      group(pegrval, o.ORGANIZATIONALUNITCODE, {
        pegr: o.PERIODGROUPCODE, from: isoDate(o.VALIDFROM), thru: isoDate(o.VALIDTHRU) || isoDate(o.VALIDFROM),
      });
    });
    for (const [orun, ps] of pegrval) {
      ps.sort((a, b) => (a.from < b.from ? -1 : 1));
      for (let i = 1; i < ps.length; i++) {
        if (ps[i].from <= ps[i - 1].thru && ps[i].pegr !== ps[i - 1].pegr) {
          x.pegrOverlap.push(orun + ': ' + ps[i - 1].pegr + ' (' + ps[i - 1].from + '–' + ps[i - 1].thru + ') & ' + ps[i].pegr + ' (' + ps[i].from + '–' + ps[i].thru + ')');
        }
      }
    }

    const exc = new Map(); // orun|date -> {wd, specday, pegr}
    const excByOrun = new Map(); // orun -> [date]
    each(T.EXCOPDAY, ['ORGANIZATIONALUNITCODE', 'VALIDDATE', 'DAYTYPEASON', 'SPECIFICDAYCODE', 'PERIODGROUPCODE', 'DESCRIPTION'], (o) => {
      const d = isoDate(o.VALIDDATE);
      if (!d) {
        x.badExc.push(o.ORGANIZATIONALUNITCODE + ' ' + o.VALIDDATE);
        return;
      }
      const digit = (o.DAYTYPEASON.match(/[1-7]/) || [])[0];
      exc.set(o.ORGANIZATIONALUNITCODE + '|' + d, {
        wd: digit ? +digit : 0, specday: o.SPECIFICDAYCODE || 'NORMAL', pegr: o.PERIODGROUPCODE, desc: o.DESCRIPTION,
      });
      group(excByOrun, o.ORGANIZATIONALUNITCODE, d);
    });
    m.exceptions = exc;

    // What a date means for an ORUN: effective weekday and specific day, plus an exception's period group.
    const ctxCache = new Map();
    const ctxFor = (orun, d) => {
      const ck = orun + '|' + d;
      let c = ctxCache.get(ck);
      if (c) {
        return c;
      }
      let e = null;
      for (const o of chain(orun)) {
        e = exc.get(o + '|' + d);
        if (e) {
          break;
        }
      }
      c = { wd: e && e.wd ? e.wd : weekdayDigit(d), specday: e ? e.specday : 'NORMAL', excPegr: e && e.pegr ? e.pegr : '' };
      ctxCache.set(ck, c);
      return c;
    };
    // Several period groups can be valid at once for one ORUN (AVV, De Lijn use one per TIVE),
    // so test the TIVE's own period group rather than picking one per date.
    const pegrValid = (orun, pegr, d) => {
      for (const o of chain(orun)) {
        for (const p of pegrval.get(o) || []) {
          if (p.pegr === pegr && p.from <= d && d <= p.thru) {
            return true;
          }
        }
      }
      return false;
    };

    const tives = new Map();
    each(T.TIVE, ['ORGANIZATIONALUNITCODE', 'TIMETABLEVERSIONCODE', 'PERIODGROUPCODE', 'SPECIFICDAYCODE', 'VALIDFROM', 'VALIDTHRU', 'DESCRIPTION'], (o, i) => {
      const key = o.ORGANIZATIONALUNITCODE + '|' + o.TIMETABLEVERSIONCODE + '|' + o.PERIODGROUPCODE + '|' + (o.SPECIFICDAYCODE || 'NORMAL');
      tives.set(key, {
        key, orun: o.ORGANIZATIONALUNITCODE, code: o.TIMETABLEVERSIONCODE, pegr: o.PERIODGROUPCODE,
        specday: o.SPECIFICDAYCODE || 'NORMAL', from: isoDate(o.VALIDFROM), thru: isoDate(o.VALIDTHRU), desc: o.DESCRIPTION, row: i, scheds: [],
      });
    });
    m.tives = tives;

    log('Building run time templates (TIMDEMRNT, ' + (T.TIMDEMRNT ? T.TIMDEMRNT.length.toLocaleString() : 0) + ' records)');
    await KV1.tick();

    const rnt = new Map(); // lpn|jpc|tdg -> [links]
    each(
      T.TIMDEMRNT,
      ['LINEPLANNINGNUMBER', 'JOURNEYPATTERNCODE', 'TIMEDEMANDGROUPCODE', 'TIMINGLINKORDER', 'USERSTOPCODEBEGIN',
        'USERSTOPCODEEND', 'TOTALDRIVETIME', 'DRIVETIME', 'STOPWAITTIME'],
      (o) => {
        group(rnt, o.LINEPLANNINGNUMBER + '|' + o.JOURNEYPATTERNCODE + '|' + o.TIMEDEMANDGROUPCODE, {
          order: +o.TIMINGLINKORDER, begin: o.USERSTOPCODEBEGIN, end: o.USERSTOPCODEEND,
          total: o.TOTALDRIVETIME === '' ? NaN : +o.TOTALDRIVETIME, drive: +o.DRIVETIME || 0, wait: +o.STOPWAITTIME || 0,
        });
      }
    );

    m.templates = new Map();
    const templateFor = (lpn, jpc, tdg) => {
      const key = lpn + '|' + jpc + '|' + tdg;
      let tpl = m.templates.get(key);
      if (tpl) {
        return tpl;
      }
      const links = (rnt.get(key) || []).sort((a, b) => a.order - b.order);
      let stops;
      let arr;
      let dep;
      if (links.length) {
        stops = [links[0].begin, ...links.map((l) => l.end)];
        arr = new Int32Array(stops.length);
        dep = new Int32Array(stops.length);
        arr[0] = -1;
        dep[0] = 0;
        let t = 0;
        let broken = false;
        links.forEach((l, k) => {
          const total = isFinite(l.total) ? l.total : l.drive + l.wait;
          t += total;
          arr[k + 1] = t - l.wait;
          dep[k + 1] = t;
          if (total < 0) {
            broken = true;
          }
          if (k > 0 && links[k - 1].end !== l.begin) {
            broken = true;
          }
        });
        dep[stops.length - 1] = -1;
        if (broken) {
          x.brokenTemplates.push(key);
        }
        const pat = m.patterns.get(lpn + '|' + jpc);
        if (pat && pat.stops.length && pat.stops.join('|') !== stops.join('|')) {
          x.templateMismatch.push(key + ' (' + stops.length + ' stops vs ' + pat.stops.length + ' in JOPATILI)');
        }
      } else {
        // No run times: use the pattern's stops with only the first departure known.
        const pat = m.patterns.get(lpn + '|' + jpc);
        stops = pat ? pat.stops.slice() : [];
        arr = new Int32Array(stops.length).fill(-1);
        dep = new Int32Array(stops.length).fill(-1);
        if (stops.length) {
          dep[0] = 0;
        }
        x.missingTdg.set(key, (x.missingTdg.get(key) || 0) + 1);
      }
      const n = stops.length;
      tpl = { key, lpn, jpc, tdg, stops, arr, dep, total: n ? Math.max(arr[n - 1], dep[n - 1], 0) : 0, journeys: [], links: links.length };
      m.templates.set(key, tpl);
      return tpl;
    };

    log('Building journeys (PUJO, ' + (T.PUJO ? T.PUJO.length.toLocaleString() : 0) + ' records)');
    await KV1.tick();

    const t = T.PUJO;
    if (t) {
      const ci = {
        tive: t.col('TIMETABLEVERSIONCODE'), orun: t.col('ORGANIZATIONALUNITCODE'), pegr: t.col('PERIODGROUPCODE'),
        spec: t.col('SPECIFICDAYCODE'), dt: t.col('DAYTYPE'), lpn: t.col('LINEPLANNINGNUMBER'), jn: t.col('JOURNEYNUMBER'),
        tdg: t.col('TIMEDEMANDGROUPCODE'), jpc: t.col('JOURNEYPATTERNCODE'), dep: t.col('DEPARTURETIME'),
        wc: t.col('WHEELCHAIRACCESSIBLE'), dio: t.col('DATAOWNERISOPERATOR'), pm: t.col('PLANNEDMONITORED'),
      };
      const v = (r, k) => (k >= 0 && r[k] !== undefined ? r[k].trim() : '');
      const n = t.rows.length;
      for (let i = 0; i < n; i++) {
        if (i % 50000 === 0 && i) {
          log('Building journeys ' + Math.round((i / n) * 100) + '%');
          await KV1.tick();
        }
        const r = KV1.splitLine(t.rows[i], t.delim);
        const orun = v(r, ci.orun);
        const tive = v(r, ci.tive);
        const pegr = v(r, ci.pegr);
        const spec = v(r, ci.spec) || 'NORMAL';
        const dt = v(r, ci.dt);
        const lpn = v(r, ci.lpn);
        const jn = v(r, ci.jn);
        const tiveKey = orun + '|' + tive + '|' + pegr + '|' + spec;
        const schedKey = tiveKey + '|' + dt;
        const key = schedKey + '|' + lpn + '|' + jn;
        if (m.journeys.has(key)) {
          x.duplicateJourneys.push(key);
          continue;
        }
        let s = m.scheds.get(schedKey);
        if (!s) {
          const tv = tives.get(tiveKey);
          if (!tv) {
            x.unknownTive.set(tiveKey, (x.unknownTive.get(tiveKey) || 0) + 1);
          }
          s = {
            key: schedKey, orun, code: tive, stype: dt, pegr, specday: spec, tiveKey,
            codeLabel: tive + (pegr && pegr !== tive ? ' / ' + pegr : ''),
            typeLabel: KV1.dayMaskLabel(dt) + (spec !== 'NORMAL' ? ' · ' + spec : ''),
            validFrom: tv ? tv.from : '', validThru: tv ? tv.thru : '', desc: tv ? tv.desc : '', dates: [], journeys: [],
          };
          m.scheds.set(schedKey, s);
          if (tv) {
            tv.scheds.push(s);
          }
        }
        const tpl = templateFor(lpn, v(r, ci.jpc), v(r, ci.tdg));
        const start = KV1.parseTime(v(r, ci.dep));
        if (start < 0) {
          x.badTimes.push(key + ': ' + v(r, ci.dep));
        }
        const j = new TdgJourney({
          key, schedKey, orun, sched: tive, stype: dt, pegr, specday: spec, lpn, jn, jpc: v(r, ci.jpc), tdg: v(r, ci.tdg),
          wc: v(r, ci.wc), dio: v(r, ci.dio), pm: v(r, ci.pm), start, end: start < 0 ? -1 : start + tpl.total, tpl, rows: [i],
        });
        tpl.journeys.push(j);
        m.journeys.set(key, j);
      }
    }

    // Stop index via templates (far fewer entries than one per passing).
    m.stopTemplates = new Map();
    for (const tpl of m.templates.values()) {
      if (!tpl.journeys.length) {
        continue;
      }
      const line = m.lines.get(tpl.lpn);
      tpl.stops.forEach((s, i) => {
        group(m.stopTemplates, s, [tpl, i]);
        const st = m.stops.get(s);
        if (st && line) {
          st.lines.add(tpl.lpn);
        } else if (!st) {
          x.unknownStops.set(s, (x.unknownStops.get(s) || 0) + 1);
        }
      });
    }

    log('Expanding the calendar (TIVE × PEGRVAL × EXCOPDAY)');
    await KV1.tick();

    // Dates on which each TIVE applies, then per day type mask.
    for (const tv of tives.values()) {
      if (!tv.scheds.length) {
        continue;
      }
      const cand = new Set();
      const c = chain(tv.orun);
      for (const o of c) {
        for (const p of pegrval.get(o) || []) {
          if (p.pegr !== tv.pegr) {
            continue;
          }
          let from = p.from > tv.from ? p.from : tv.from;
          const thru = tv.thru && tv.thru < p.thru ? tv.thru : p.thru;
          for (let k = 0; from <= thru && k < 800; k++) {
            cand.add(from);
            from = addDays(from, 1);
          }
        }
        // Exception dates can switch to this TIVE's period group or specific day.
        for (const d of excByOrun.get(o) || []) {
          cand.add(d);
        }
      }
      for (const d of cand) {
        if ((tv.from && d < tv.from) || (tv.thru && d > tv.thru)) {
          continue;
        }
        const ctx = ctxFor(tv.orun, d);
        if (ctx.specday !== tv.specday) {
          continue;
        }
        if (ctx.excPegr ? ctx.excPegr !== tv.pegr : !pegrValid(tv.orun, tv.pegr, d)) {
          continue;
        }
        for (const s of tv.scheds) {
          const ch = s.stype.charAt(ctx.wd - 1);
          if (ch && ch !== '0') {
            s.dates.push(d);
            group(m.dates, d, s.key);
          }
        }
      }
    }
    for (const s of m.scheds.values()) {
      s.dates.sort();
      if (!s.validThru && s.dates.length) {
        s.validThru = s.dates[s.dates.length - 1];
      }
    }
  }

  // Journeys that run on a date, optionally filtered by line.
  KV1.journeysOn = function (m, date, lpn) {
    const keys = m.dates.get(date) || [];
    const out = [];
    for (const k of keys) {
      const s = m.scheds.get(k);
      if (!s) {
        continue;
      }
      for (const j of s.journeys) {
        if (!lpn || j.lpn === lpn) {
          out.push(j);
        }
      }
    }
    return out;
  };

  // All passings at a stop for journeys whose schedule key is in `keys` (a Set). Returns [[journey, passIndex]].
  KV1.passesAt = function (m, stop, keys) {
    const out = [];
    if (m.variant === 'tdg') {
      for (const [tpl, idx] of m.stopTemplates.get(stop) || []) {
        for (const j of tpl.journeys) {
          if (keys.has(j.schedKey)) {
            out.push([j, idx]);
          }
        }
      }
    } else {
      for (const e of m.stopPasses.get(stop) || []) {
        if (keys.has(e[0].schedKey)) {
          out.push(e);
        }
      }
    }
    return out;
  };

  // The ordered list of [lat, lon] for a pattern, following POOL geometry where available.
  KV1.patternShape = function (m, p) {
    const line = m.lines.get(p.lpn);
    const type = line ? line.type : '';
    const out = [];
    let shaped = 0;
    for (const l of p.links) {
      // Latest POOL version for the line's mode, else the latest of any mode.
      const versions = m.pool.get(l.begin + '|' + l.end) || [];
      let pick = null;
      for (let k = versions.length - 1; k >= 0 && !pick; k--) {
        if (!type || !versions[k].type || versions[k].type === type) {
          pick = versions[k];
        }
      }
      if (!pick && versions.length) {
        pick = versions[versions.length - 1];
      }
      const pts = pick ? pick.pts : null;
      const seg = [];
      if (pts && pts.length >= 2) {
        for (const pt of pts) {
          const pp = m.points.get(pt.code);
          if (pp) {
            seg.push([pp.lat, pp.lon]);
          }
        }
        shaped++;
      }
      if (seg.length < 2) {
        seg.length = 0;
        for (const sc of [l.begin, l.end]) {
          const s = m.stops.get(sc);
          if (s && s.lat !== null) {
            seg.push([s.lat, s.lon]);
          }
        }
      }
      if (out.length && seg.length) {
        seg.shift();
      }
      out.push(...seg);
    }
    return { coords: out, shapedLinks: shaped, links: p.links.length };
  };

  function buildIssues(m, x) {
    const T = m.tables;
    const add = (severity, title, items, detail) => {
      m.issues.push({ severity, title, count: items.length, examples: items.slice(0, 8), detail: detail || '' });
    };

    // Header / file warnings
    for (const t of Object.values(T)) {
      for (const w of t.warnings) {
        m.issues.push({ severity: 'warn', title: t.name + ': ' + w, count: 1, examples: [], detail: '' });
      }
    }
    for (const t of Object.values(T)) {
      for (const n of t.notes) {
        if (!t.headerless) {
          m.issues.push({ severity: 'info', title: t.name + ': ' + n, count: 1, examples: [], detail: '' });
        }
      }
    }
    const headerless = Object.values(T).filter((t) => t.headerless).map((t) => t.name);
    if (headerless.length) {
      add('info', 'Files without a header row; columns named after the KV1 spec order', headerless);
    }

    const common = ['ORUN', 'USRSTOP', 'USRSTAR', 'TILI', 'LINK', 'LINE', 'DEST', 'JOPA', 'CONFINREL', 'CONAREA',
      'JOPATILI', 'POINT', 'POOL'];
    const expected = common.concat(m.variant === 'tdg'
      ? ['TIMDEMGRP', 'TIMDEMRNT', 'PEGR', 'SPECDAY', 'TIVE', 'PUJO', 'PEGRVAL']
      : ['SCHEDVERS', 'PUJOPASS', 'OPERDAY']);
    const missingTables = expected.filter((n) => !T[n]);
    if (missingTables.length) {
      add('error', 'Tables missing for the ' + (m.variant === 'tdg' ? 'time demand groups' : 'schedules & passing times') + ' variant', missingTables);
    }
    const otherVariant = (m.variant === 'tdg' ? ['SCHEDVERS', 'PUJOPASS', 'OPERDAY'] : ['TIVE', 'PUJO', 'TIMDEMRNT']).filter((n) => T[n]);
    if (otherVariant.length) {
      add('warn', 'Tables of the other planning variant are present and ignored', otherVariant);
    }

    if (m.variant === 'tdg') {
      if (x.unknownTive.size) {
        add('error', 'PUJO journeys whose timetable version is not in TIVE (ORUN|TIVE|PEGR|SPECDAY)', [...x.unknownTive.keys()]);
      }
      if (x.missingTdg.size) {
        add('error', 'PUJO refers to a time demand group without TIMDEMRNT run times (only the first departure is known)', [...x.missingTdg.keys()]);
      }
      if (x.brokenTemplates.length) {
        add('error', 'TIMDEMRNT run times with gaps between links or negative times', x.brokenTemplates);
      }
      if (x.templateMismatch.length) {
        add('warn', 'TIMDEMRNT stops differ from the JOPATILI stops of the pattern', x.templateMismatch);
      }
      if (x.duplicateJourneys.length) {
        add('error', 'Duplicate PUJO keys (later ones ignored)', x.duplicateJourneys);
      }
      if (x.badTimes.length) {
        add('error', 'PUJO with an invalid DepartureTime', x.badTimes);
      }
      if (x.pegrOverlap.length) {
        add('info', 'Several period groups valid at the same time for one ORUN (all of them apply)', x.pegrOverlap);
      }
      if (x.badExc.length) {
        add('error', 'EXCOPDAY with an unreadable ValidDate', x.badExc);
      }
      const tdgKeys = new Set();
      each(T.TIMDEMGRP, ['LINEPLANNINGNUMBER', 'JOURNEYPATTERNCODE', 'TIMEDEMANDGROUPCODE'], (o) =>
        tdgKeys.add(o.LINEPLANNINGNUMBER + '|' + o.JOURNEYPATTERNCODE + '|' + o.TIMEDEMANDGROUPCODE)
      );
      if (T.TIMDEMGRP) {
        const noGrp = [...m.templates.keys()].filter((k) => !tdgKeys.has(k));
        if (noGrp.length) {
          add('warn', 'Time demand groups used by PUJO but not in TIMDEMGRP', noGrp);
        }
      }
      const unusedTive = [...(m.tives || new Map()).values()].filter((t) => !t.scheds.length).map((t) => t.key);
      if (unusedTive.length) {
        add('info', 'Timetable versions without journeys', unusedTive);
      }
    }
    const extra = Object.keys(T).filter((n) => !KV1.SCHEMA[n]);
    if (extra.length) {
      add('info', 'Tables not described by the viewer', extra);
    }

    const stopMissing = new Set();
    for (const p of m.patterns.values()) {
      for (const s of p.stops) {
        if (!m.stops.has(s)) {
          stopMissing.add(s + ' (' + p.code + ')');
        }
      }
    }
    if (stopMissing.size) {
      add('error', 'JOPATILI refers to stops not in USRSTOP', [...stopMissing]);
    }
    if (x.unknownStops.size) {
      add('error', (m.variant === 'tdg' ? 'TIMDEMRNT' : 'PUJOPASS') + ' refers to stops not in USRSTOP', [...x.unknownStops.keys()]);
    }
    if (x.unknownPatterns.size) {
      add('error', (m.variant === 'tdg' ? 'PUJO' : 'PUJOPASS') + ' refers to journey patterns not in JOPA/JOPATILI', [...x.unknownPatterns.keys()]);
    }
    const patNoLinks = [...m.patterns.values()].filter((p) => !p.links.length).map((p) => p.key);
    if (patNoLinks.length) {
      add('warn', 'Journey patterns without JOPATILI links', patNoLinks);
    }
    const patMissing = [...m.patterns.values()].filter((p) => p.missing).map((p) => p.key);
    if (patMissing.length) {
      add('error', 'JOPATILI patterns not in JOPA', patMissing);
    }
    const patNoJourneys = [...m.patterns.values()].filter((p) => !p.journeys.length).map((p) => p.key);
    if (patNoJourneys.length) {
      add('info', 'Journey patterns without journeys', patNoJourneys);
    }
    if (x.multiPattern.length) {
      add('error', 'Journeys whose passes refer to more than one journey pattern (spec: all passes use the same JOPA)', x.multiPattern);
    }
    if (x.nonMonotonic.length) {
      add('warn', 'Journeys with passing times that go backwards', x.nonMonotonic);
    }
    if (x.unknownSchedJourneys.size) {
      add('error', 'Journeys whose schedule is not known', [...x.unknownSchedJourneys.keys()]);
    }
    if (x.orphanOperdays.length) {
      add('error', 'OPERDAY rows whose schedule is not in SCHEDVERS', x.orphanOperdays);
    }
    const schedNoDays = [...m.scheds.values()].filter((s) => !s.dates.length).map((s) => s.key);
    if (schedNoDays.length) {
      add('warn', m.variant === 'tdg' ? 'Timetable version / day type combinations that never run (no matching PEGRVAL dates)' : 'Schedule versions without operating days', schedNoDays);
    }
    const schedNoJourneys = [...m.scheds.values()].filter((s) => !s.journeys.length).map((s) => s.key);
    if (schedNoJourneys.length) {
      add('warn', 'Schedule versions without journeys', schedNoJourneys);
    }
    const daysOutside = [];
    for (const s of m.scheds.values()) {
      for (const d of s.dates) {
        if ((s.validFrom && d < s.validFrom) || (s.validThru && d > s.validThru)) {
          daysOutside.push(s.key + ' @ ' + d);
        }
      }
    }
    if (daysOutside.length) {
      add('warn', 'Operating days outside the ' + (m.variant === 'tdg' ? 'TIVE' : 'SCHEDVERS') + ' validity period', daysOutside);
    }
    // Same ORUN with more than one schedule on a date
    const doubles = [];
    for (const [d, keys] of m.variant === 'tdg' ? [] : m.dates) {
      const seen = new Map();
      for (const k of keys) {
        // For time demand groups several day masks of one TIVE can apply; compare the TIVE then.
        const sc = m.scheds.get(k);
        const unit = sc && sc.tiveKey ? sc.tiveKey : k;
        const orun = k.split('|')[0];
        if (seen.has(orun) && seen.get(orun) !== unit) {
          doubles.push(d + ': ' + seen.get(orun) + ' & ' + unit);
        } else {
          seen.set(orun, unit);
        }
      }
    }
    if (doubles.length && m.variant !== 'tdg') {
      add('warn', 'More than one schedule version for the same ORUN on a date', doubles);
    }
    // The same line + journey number running twice on one date usually means overlapping versions.
    // Integer ids per line+journey number and a per-date stamp keep this linear (millions of passes per export).
    const twice = [];
    let twiceCount = 0;
    const ids = new Map();
    for (const j of m.journeys.values()) {
      const jk = j.lpn + '|' + j.jn;
      let id = ids.get(jk);
      if (id === undefined) {
        id = ids.size;
        ids.set(jk, id);
      }
      j._lj = id;
    }
    const stamp = new Int32Array(ids.size).fill(-1);
    let di = 0;
    for (const [d, keys] of m.dates) {
      di++;
      for (const k of keys) {
        const s = m.scheds.get(k);
        if (!s) {
          continue;
        }
        for (const j of s.journeys) {
          if (stamp[j._lj] === di) {
            twiceCount++;
            if (twice.length < 50) {
              twice.push(d + ': line ' + j.lpn + ' journey ' + j.jn + ' (' + k + ')');
            }
          } else {
            stamp[j._lj] = di;
          }
        }
      }
    }
    if (twiceCount) {
      add('warn', 'Journey numbers that run more than once on the same date', twice);
      m.issues[m.issues.length - 1].count = twiceCount;
    }

    const linkMissing = new Set();
    const tiliMissing = new Set();
    const poolMissing = new Set();
    for (const p of m.patterns.values()) {
      for (const l of p.links) {
        const k = l.begin + '|' + l.end;
        if (!m.links.has(k)) {
          linkMissing.add(k);
        }
        if (!m.tili.has(k)) {
          tiliMissing.add(k);
        }
        if (!m.pool.has(k)) {
          poolMissing.add(k);
        }
      }
    }
    if (tiliMissing.size) {
      add('error', 'JOPATILI links without TILI', [...tiliMissing]);
    }
    if (linkMissing.size) {
      add('error', 'JOPATILI links without LINK', [...linkMissing]);
    }
    if (poolMissing.size) {
      add('warn', 'JOPATILI links without POOL geometry (drawn as straight lines)', [...poolMissing]);
    }
    const poolPointMissing = new Set();
    for (const versions of m.pool.values()) {
      for (const v of versions) {
        for (const pt of v.pts) {
          if (!m.points.has(pt.code)) {
            poolPointMissing.add(pt.code);
          }
        }
      }
    }
    if (poolPointMissing.size) {
      add('error', 'POOL refers to points not in POINT', [...poolPointMissing]);
    }
    const noCoord = [...m.stops.values()].filter((s) => s.lat === null).map((s) => s.code + ' ' + s.name);
    if (noCoord.length) {
      add('warn', 'Stops without an SP point (no coordinates)', noCoord);
    }
    const areaMissing = [...m.stops.values()].filter((s) => s.area && !m.areas.has(s.area)).map((s) => s.code + ' → ' + s.area);
    if (areaMissing.length) {
      add('error', 'Stops referring to a stop area not in USRSTAR', areaMissing);
    }
    const destMissing = new Set();
    for (const p of m.patterns.values()) {
      for (const l of p.links) {
        if (l.dest && !m.dests.has(l.dest)) {
          destMissing.add(l.dest);
        }
      }
    }
    if (destMissing.size) {
      add('error', 'JOPATILI refers to destinations not in DEST', [...destMissing]);
    }
    const lineNoPatterns = [...m.lines.values()].filter((l) => !l.patterns.length).map((l) => l.lpn);
    if (lineNoPatterns.length) {
      add('warn', 'Lines without journey patterns', lineNoPatterns);
    }
    const unusedStops = [...m.stops.values()].filter((s) => !s.lines.size).map((s) => s.code + ' ' + s.name);
    if (unusedStops.length) {
      add('info', 'Stops not served by any pattern or journey', unusedStops);
    }

    const rank = { error: 0, warn: 1, info: 2 };
    m.issues.sort((a, b) => rank[a.severity] - rank[b.severity]);
  }
})();
