// Loading and parsing of KV1 exports.
//
// Two file layouts are supported:
//  - CSV (GVB): one pipe-delimited <TABLE>.csv per table with a header row, UTF-8 with BOM,
//    delivered as KV1_GVB_*.zip containing Csv.zip and Xml.zip.
//  - TMI: one <TABLE>XXXX.TMI (or <TABLE>.TMI) per table. Either with a [Bracketed] header row,
//    or without any header (older exports); then the columns follow the spec order.
// Inputs can be zips (nested), 7z archives, loose files or dropped folders.
(function () {
  const KV1 = (window.KV1 = window.KV1 || {});

  const SEVENZIP_URL = 'https://cdn.jsdelivr.net/npm/7z-wasm@1.2.0/7zz.umd.js';

  // ---------- input collection ----------

  // Returns a flat list of {name, path, read: () => Promise<Uint8Array>}, descending into archives.
  async function collectEntries(inputs, log) {
    const out = [];
    for (const input of inputs) {
      await addInput(input.path || input.name, () => readBlob(input.blob), out, log, 0);
    }
    return out;
  }

  async function addInput(path, read, out, log, depth) {
    const name = path.split('/').pop();
    if (/\.zip$/i.test(name)) {
      if (depth > 3) {
        return;
      }
      log('Opening ' + path);
      const zip = await JSZip.loadAsync(await read());
      const files = Object.values(zip.files).filter((f) => !f.dir && !/(^|\/)(__MACOSX|\.)/.test(f.name));
      // GVB ships the same data as Xml.zip and Csv.zip. Skip the XML when CSV is present.
      const hasCsv = files.some((f) => /csv/i.test(f.name.split('/').pop()));
      for (const f of files) {
        const base = f.name.split('/').pop();
        if (hasCsv && /^xml\.zip$/i.test(base)) {
          log('Skipping ' + base + ' (same data as Csv.zip)');
          continue;
        }
        await addInput(path + '/' + f.name, () => f.async('uint8array'), out, log, depth + 1);
      }
      return;
    }
    if (/\.7z$/i.test(name)) {
      if (depth > 3) {
        return;
      }
      log('Loading 7-Zip to open ' + name);
      const files = await extract7z(await read(), log);
      for (const f of files) {
        await addInput(path + '/' + f.path, () => Promise.resolve(f.data), out, log, depth + 1);
      }
      return;
    }
    out.push({ name, path, read });
  }

  function readBlob(blob) {
    return blob.arrayBuffer().then((b) => new Uint8Array(b));
  }

  let sevenZipPromise = null;
  function loadSevenZip() {
    if (!sevenZipPromise) {
      sevenZipPromise = new Promise((resolve, reject) => {
        if (window.SevenZip) {
          resolve(window.SevenZip);
          return;
        }
        const s = document.createElement('script');
        s.src = SEVENZIP_URL;
        s.onload = () => resolve(window.SevenZip);
        s.onerror = () => reject(new Error('Could not load 7-Zip from ' + SEVENZIP_URL + '. Extract the archive and drop the files instead.'));
        document.head.appendChild(s);
      });
    }
    return sevenZipPromise;
  }

  async function extract7z(bytes, log) {
    const SevenZip = await loadSevenZip();
    const sz = await SevenZip({ print: () => {}, printErr: () => {} });
    sz.FS.writeFile('/in.7z', bytes);
    sz.FS.mkdir('/out');
    log('Extracting 7z archive');
    await KV1.tick();
    sz.callMain(['x', '/in.7z', '-o/out', '-y', '-bso0', '-bsp0']);
    const files = [];
    const walk = (dir, rel) => {
      for (const n of sz.FS.readdir(dir)) {
        if (n === '.' || n === '..') {
          continue;
        }
        const p = dir + '/' + n;
        const st = sz.FS.stat(p);
        if (sz.FS.isDir(st.mode)) {
          walk(p, rel + n + '/');
        } else {
          files.push({ path: rel + n, data: sz.FS.readFile(p) });
        }
      }
    };
    walk('/out', '');
    if (!files.length) {
      throw new Error('The 7z archive is empty or could not be extracted.');
    }
    return files;
  }

  // ---------- text decoding ----------

  function decode(bytes) {
    let text;
    let encoding = 'UTF-8';
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      // Older exports (e.g. Connexxion) are Windows-1252 / Latin-1.
      text = new TextDecoder('windows-1252').decode(bytes);
      encoding = 'Windows-1252';
    }
    let bom = false;
    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1);
      bom = true;
    }
    return { text, encoding, bom };
  }

  // ---------- line splitting ----------

  // Splits one record. Handles double-quoted fields (allowed by the spec for text with delimiters).
  function splitLine(line, delim) {
    if (line.indexOf('"') < 0) {
      return line.split(delim);
    }
    const out = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            q = false;
          }
        } else {
          cur += c;
        }
      } else if (c === '"' && cur.trim() === '') {
        q = true;
        cur = '';
      } else if (c === delim) {
        out.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    out.push(cur);
    return out;
  }
  KV1.splitLine = splitLine;

  function detectDelimiter(line) {
    const counts = ['|', ';', ',', '\t'].map((d) => [d, line.split(d).length]);
    counts.sort((a, b) => b[1] - a[1]);
    return counts[0][0];
  }

  // ---------- table ----------

  class Table {
    constructor(name, file) {
      this.name = name;
      this.file = file;
      this.header = []; // as in file (or inferred)
      this.fields = []; // normalised names, same length as header
      this.rows = []; // raw record lines; split on demand to keep memory low
      this.delim = '|';
      this.warnings = [];
      this.notes = [];
      this.encoding = 'UTF-8';
      this.bom = false;
      this.headerless = false;
      this._idx = null;
    }

    get length() {
      return this.rows.length;
    }

    row(i) {
      const r = splitLine(this.rows[i], this.delim);
      for (let k = 0; k < r.length; k++) {
        r[k] = r[k].trim();
      }
      return r;
    }

    // Index of a field by normalised spec name; -1 if absent.
    col(...names) {
      if (!this._idx) {
        this._idx = new Map();
        this.fields.forEach((f, i) => {
          if (!this._idx.has(f)) {
            this._idx.set(f, i);
          }
        });
      }
      for (const n of names) {
        const i = this._idx.get(n);
        if (i !== undefined) {
          return i;
        }
      }
      return -1;
    }
  }
  KV1.Table = Table;

  // Table name from the RECORDTYPE of the first record, or from the file name
  // (DESTXXXXXX.TMI -> DEST, JOPATILI.csv -> JOPATILI).
  function tableName(fileName, text) {
    const fromFile = fileName.replace(/\.[^.]+$/, '').toUpperCase().replace(/X+$/, '');
    const lines = text.slice(0, 4000).split(/\r\n|\n|\r/);
    for (const l of lines) {
      const t = l.trim();
      if (!t || t.startsWith(';') || t.startsWith('[') || /^RECORDTYPE\W/i.test(t)) {
        continue;
      }
      const rt = t.split(detectDelimiter(t))[0].trim().toUpperCase();
      if (/^[A-Z]{3,10}$/.test(rt)) {
        return rt;
      }
      break;
    }
    return fromFile;
  }

  function parseTable(name, file, text) {
    const t = new Table(name, file);
    const lines = text.split(/\r\n|\n|\r/);
    let first = null;
    let i = 0;
    for (; i < lines.length; i++) {
      const l = lines[i].trim();
      if (l === '' || l.startsWith(';')) {
        continue;
      }
      first = l;
      break;
    }
    if (first === null) {
      t.notes.push('File has no records.');
      const spec = KV1.SCHEMA[name];
      if (spec) {
        t.header = spec.fields.slice();
        t.fields = spec.fields.slice();
      }
      return t;
    }
    t.delim = detectDelimiter(first);
    const firstCells = splitLine(first, t.delim).map((s) => s.trim());
    const isHeader = first.startsWith('[') || KV1.normField(name, firstCells[0].replace(/^\[|\]$/g, '')) === 'RECORDTYPE';
    if (isHeader) {
      t.header = firstCells.map((s) => s.replace(/^\[|\]$/g, '').trim());
      i++;
    }
    for (; i < lines.length; i++) {
      const l = lines[i];
      if (l === '' || l.charCodeAt(0) === 59 /* ; */ || l.trim() === '') {
        continue;
      }
      t.rows.push(l);
    }
    if (isHeader) {
      t.fields = t.header.map((h) => KV1.normField(name, h));
      repairHeader(t);
    } else {
      inferHeader(t);
    }
    checkRecordType(t);
    return t;
  }

  function recordWidth(t) {
    const sample = Math.min(t.rows.length, 50);
    const widths = new Map();
    for (let i = 0; i < sample; i++) {
      const w = splitLine(t.rows[i], t.delim).length;
      widths.set(w, (widths.get(w) || 0) + 1);
    }
    return [...widths.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }

  // Headerless files (older TMI exports): fields are the first N of the spec, since later versions
  // only append fields.
  function inferHeader(t) {
    t.headerless = true;
    const width = t.rows.length ? recordWidth(t) : 0;
    const spec = KV1.SCHEMA[t.name];
    const fields = spec ? spec.fields.slice(0, width) : [];
    while (fields.length < width) {
      fields.push('COL' + (fields.length + 1));
    }
    t.fields = fields;
    t.header = fields.slice();
    t._idx = null;
    if (!spec) {
      t.warnings.push('No header row and the table is unknown; columns are numbered.');
    } else if (width > spec.fields.length) {
      t.warnings.push('No header row and records have ' + width + ' columns, more than the ' + spec.fields.length + ' in the spec.');
    } else {
      t.notes.push('No header row; the ' + width + ' columns were named after the KV1 spec order.');
    }
  }

  // Some exports have a header with fewer columns than the data (GVB: POINT lacks VALIDFROM).
  // When the missing spec fields exactly account for the difference, insert them in spec order.
  function repairHeader(t) {
    if (t.rows.length === 0) {
      return;
    }
    const width = recordWidth(t);
    if (width === t.fields.length) {
      return;
    }
    const spec = KV1.SCHEMA[t.name];
    const diff = width - t.fields.length;
    if (spec && diff > 0) {
      const have = new Set(t.fields);
      const missing = spec.fields.filter((f) => !have.has(f));
      if (missing.length === diff) {
        const fields = t.fields.slice();
        const header = t.header.slice();
        for (const m of missing) {
          // Insert after the closest preceding spec field present in the header.
          const si = spec.fields.indexOf(m);
          let at = 0;
          for (let k = si - 1; k >= 0; k--) {
            const p = fields.indexOf(spec.fields[k]);
            if (p >= 0) {
              at = p + 1;
              break;
            }
          }
          fields.splice(at, 0, m);
          header.splice(at, 0, m + '*');
        }
        t.warnings.push(
          'Header has ' + t.header.length + ' columns but records have ' + width +
          '. Inserted ' + missing.join(', ') + ' (from the KV1 spec column order); marked with * in the table view.'
        );
        t.fields = fields;
        t.header = header;
        t._idx = null;
        return;
      }
    }
    if (diff > 0) {
      for (let k = 0; k < diff; k++) {
        t.header.push('COL' + (t.fields.length + 1));
        t.fields.push('COL' + (t.fields.length + 1));
      }
      t.warnings.push('Header has ' + (t.header.length - diff) + ' columns but most records have ' + width + '.');
    } else if (diff < 0) {
      // Trailing empty optional columns are often omitted; that is harmless.
      t.notes.push('Header has ' + t.header.length + ' columns but most records have ' + width + '; the missing trailing fields are read as empty.');
    }
  }

  function checkRecordType(t) {
    const ci = t.col('RECORDTYPE');
    if (ci < 0 || t.rows.length === 0) {
      return;
    }
    const rt = t.row(0)[ci];
    if (rt && rt.toUpperCase() !== t.name) {
      t.warnings.push('Table ' + t.name + ' but RECORDTYPE is ' + rt + '.');
    }
  }

  // ---------- entry point ----------

  // inputs: [{name, path?, blob}]
  KV1.load = async function (inputs, log) {
    const entries = await collectEntries(inputs, log);
    const csv = entries.filter((e) => /\.csv$/i.test(e.name));
    const tmi = entries.filter((e) => /\.tmi$/i.test(e.name));
    const xml = entries.filter((e) => /\.xml$/i.test(e.name));

    let files;
    let format;
    if (tmi.length && tmi.length >= csv.length) {
      files = tmi;
      format = 'TMI';
    } else if (csv.length) {
      files = csv;
      format = 'CSV';
    } else if (xml.length) {
      throw new Error('Only XML was found. Load the Csv.zip (or the whole KV1_GVB_*.zip) instead.');
    } else {
      throw new Error('No KV1 tables (.csv or .TMI) found in ' + inputs.map((i) => i.name).join(', ') + '.');
    }

    const tables = {};
    for (const e of files) {
      log('Parsing ' + e.name);
      await tick();
      const { text, encoding, bom } = decode(await e.read());
      const name = tableName(e.name, text);
      const t = parseTable(name, e.path, text);
      t.encoding = encoding;
      t.bom = bom;
      if (tables[name]) {
        // Some exports split a table over several files: append the records.
        const prev = tables[name];
        if (prev.fields.join('|') === t.fields.join('|')) {
          for (const r of t.rows) {
            prev.rows.push(r);
          }
          prev.notes.push('Also read from ' + e.path + '.');
          continue;
        }
        t.warnings.push('Duplicate table file with other columns; ' + prev.file + ' was replaced.');
      }
      tables[name] = t;
    }
    const headerless = Object.values(tables).filter((t) => t.headerless).length;
    const formatLabel =
      format === 'CSV' ? 'CSV with header' : headerless ? 'TMI without header' : 'TMI with header';
    return { format, formatLabel, tables, source: inputs.map((i) => i.name).join(', ') };
  };

  function tick() {
    return new Promise((r) => setTimeout(r, 0));
  }
  KV1.tick = tick;
})();
