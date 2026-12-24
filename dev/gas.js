/* ตัวจำลอง Google Apps Script + Google Sheet สำหรับทดสอบ
   เลียนแบบนิสัยจริงที่เคยทำระบบพัง:
   - Sheet แปลงข้อความเอง: '2026-12-10' -> วันที่, '0812' -> 812, '=...' -> สูตร (appendRow แปลงแม้คอลัมน์เป็น Plain text)
   - ตารางมีขอบ (1000 x 26) อ่านเกินขอบแล้ว error
   - google.script.run ส่ง Date กลับไม่ได้ ทั้งก้อนจะกลายเป็น null
   - ล็อกซ้อนกันไม่ได้, แคชหมดอายุ, ฟังก์ชันลงท้าย _ เรียกจากหน้าเว็บไม่ได้ */
(function (root) {
  function makeGas(opt) {
    opt = opt || {};
    const ssTz = opt.ssTz || 'America/Whitehorse';
    const literalApos = !!opt.literalApos; // true = ช่อง Plain text เก็บ ' ไว้ตรง ๆ
    const clock = opt.clock || { get now() { return Date.now(); } };
    const isDate = v => Object.prototype.toString.call(v) === '[object Date]';
    const RD = Date;

    function tzOffset(ts, tz) {
      const p = {};
      new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
        .formatToParts(new RD(ts)).forEach(x => p[x.type] = +x.value);
      return RD.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000;
    }
    function midnight(y, m, d) { const u = RD.UTC(y, m - 1, d); return new RD(u - tzOffset(u - tzOffset(u, ssTz), ssTz)); }
    function formatDate(d, tz, f) {
      const s = new RD(d.getTime() + tzOffset(d.getTime(), tz)).toISOString();
      const map = { yyyy: s.slice(0, 4), MM: s.slice(5, 7), dd: s.slice(8, 10), HH: s.slice(11, 13), mm: s.slice(14, 16), ss: s.slice(17, 19), H: String(+s.slice(11, 13)), d: String(+s.slice(8, 10)), M: String(+s.slice(5, 7)) };
      return f.replace(/yyyy|MM|dd|HH|mm|ss|H|d|M/g, k => map[k]);
    }

    // ค่าที่พิมพ์ลงช่อง
    function enter(v, fmt, append) {
      if (v === null || v === undefined) return { v: '', fmt: fmt };
      if (typeof v !== 'string') return { v: v, fmt: fmt };
      if (fmt === '@' && !append) {
        if (v[0] === "'" && !literalApos) return { v: v.slice(1), fmt: fmt };
        return { v: v, fmt: fmt };
      }
      if (v[0] === "'") return { v: v.slice(1), fmt: literalApos && fmt === '@' ? '@' : '' }; // แบบเข้มสุด: ช่องยังเป็น Plain text ต่อหลัง appendRow
      if (/^=/.test(v)) return { v: '#FORMULA!', formula: v, fmt: '' };
      if (/^\s*[-+]?\d+(\.\d+)?\s*$/.test(v)) return { v: Number(v), fmt: fmt === '@' ? '@' : '' };
      if (/^\d+(\.\d+)?%$/.test(v)) return { v: parseFloat(v) / 100, fmt: '0%' };
      let m;
      if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return { v: midnight(+m[1], +m[2], +m[3]), fmt: 'yyyy-mm-dd' };
      if ((m = v.match(/^(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?$/)) && +m[1] <= 12 && +m[2] <= 31)
        return { v: midnight(m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : new RD(clock.now).getUTCFullYear(), +m[1], +m[2]), fmt: 'm/d' };
      if (/^(true|false)$/i.test(v)) return { v: /^true$/i.test(v), fmt: '' };
      return { v: v, fmt: '' };
    }
    const colNo = s => s.split('').reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0);

    class Sheet {
      constructor(name, rows, cols) { this.name = name; this.maxR = rows || 1000; this.maxC = cols || 26; this.cells = []; this.colFmt = {}; this.reads = 0; this.writes = 0; }
      getName() { return this.name; }
      getMaxRows() { return this.maxR; }
      getMaxColumns() { return this.maxC; }
      insertColumnsAfter(a, n) { if (a !== this.maxC) throw new Error('mock: only append columns'); this.maxC += n; return this; }
      getLastRow() { for (let i = this.cells.length; i > 0; i--) if ((this.cells[i - 1] || []).some(c => c && c.v !== '')) return i; return 0; }
      getLastColumn() { let m = 0; this.cells.forEach(r => (r || []).forEach((c, j) => { if (c && c.v !== '' && j + 1 > m) m = j + 1; })); return m; }
      _get(r, c) { const x = (this.cells[r - 1] || [])[c - 1]; return x ? x.v : ''; }
      _fmt(r, c) { const x = (this.cells[r - 1] || [])[c - 1]; return x && x.fmt !== undefined ? x.fmt : (this.colFmt[c] || ''); }
      _set(r, c, v, append) { while (this.cells.length < r) this.cells.push([]); const row = this.cells[r - 1] = this.cells[r - 1] || []; row[c - 1] = enter(v, append ? (this.colFmt[c] || '') : this._fmt(r, c), append); }
      getRange(a, b, nr, nc) {
        const S = this;
        if (typeof a === 'string') {
          const m = a.match(/^([A-Z]+)(\d*):([A-Z]+)(\d*)$/);
          if (!m) throw new Error('mock: range ' + a);
          const c1 = colNo(m[1]), r1 = +m[2] || 1;
          if (colNo(m[3]) > S.maxC) throw new Error('Range out of bounds');
          return S._range(r1, c1, (+m[4] || S.maxR) - r1 + 1, colNo(m[3]) - c1 + 1);
        }
        nr = nr === undefined ? 1 : nr; nc = nc === undefined ? 1 : nc;
        if (nr < 1) throw new Error('The number of rows in the range must be at least 1.');
        if (nc < 1) throw new Error('The number of columns in the range must be at least 1.');
        if (a < 1 || b < 1 || a + nr - 1 > S.maxR || b + nc - 1 > S.maxC) throw new Error('The coordinates or dimensions of the range are invalid. ' + S.name + ' ' + [a, b, nr, nc]);
        return S._range(a, b, nr, nc);
      }
      _range(a, b, nr, nc) {
        const S = this;
        const R = {
          getRow: () => a, getColumn: () => b,
          getValues() { S.reads++; const o = []; for (let i = 0; i < nr; i++) { const x = []; for (let j = 0; j < nc; j++) x.push(S._get(a + i, b + j)); o.push(x); } return o; },
          getValue() { S.reads++; return S._get(a, b); },
          setValues(v) {
            S.writes++;
            if (v.length !== nr || v.some(r => r.length !== nc)) throw new Error('The number of columns in the data does not match the range (' + S.name + ' ' + v.length + 'x' + (v[0] || []).length + ' vs ' + nr + 'x' + nc + ')');
            v.forEach((r, i) => r.forEach((x, j) => S._set(a + i, b + j, x))); return R;
          },
          setValue(x) { S.writes++; S._set(a, b, x); return R; },
          setNumberFormat(f) { for (let j = 0; j < nc; j++) { if (nr >= S.maxR - 1) S.colFmt[b + j] = f; for (let i = 0; i < Math.min(nr, S.cells.length); i++) { const c = (S.cells[a + i - 1] || [])[b + j - 1]; if (c) c.fmt = f; } } return R; },
          setFontWeight() { return R; }, clearContent() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) S._set(a + i, b + j, ''); return R; },
          createTextFinder(t) { return { matchEntireCell() { return this; }, findNext() { S.reads++; for (let i = a; i < a + nr && i <= S.cells.length; i++) for (let j = b; j < b + nc; j++) { const v = S._get(i, j); if (!isDate(v) && String(v) === String(t) && t !== '') return S._range(i, j, 1, 1); } return null; } }; },
        };
        return R;
      }
      getDataRange() { return this._range(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
      appendRow(r) { S_append(this, r); return this; }
      deleteRow(i) { this.cells.splice(i - 1, 1); this.maxR--; return this; }
      setFrozenRows() { return this; }
    }
    function S_append(S, r) {
      if (r.length > S.maxC) throw new Error('appendRow เกินจำนวนคอลัมน์ของชีต ' + S.name);
      S.writes++;
      const at = S.getLastRow() + 1;
      if (at > S.maxR) S.maxR = at;
      r.forEach((x, j) => S._set(at, j + 1, x, true));
    }

    const sheets = {};
    const ss = {
      getSheetByName: n => sheets[n] || null,
      insertSheet: n => { if (sheets[n]) throw new Error('sheet exists ' + n); return sheets[n] = new Sheet(n); },
      getSpreadsheetTimeZone: () => ssTz, getId: () => 'demo', getUrl: () => 'https://docs.google.com/spreadsheets/d/demo',
    };
    const props = {}, cache = {}, locks = {}, triggers = [], outbox = [], files = {}, folders = {};
    const mkLock = k => ({
      waitLock() { if (locks[k]) throw new Error('mock: nested lock ' + k); locks[k] = true; },
      tryLock() { if (locks[k]) return false; locks[k] = true; return true; },
      hasLock: () => !!locks[k], releaseLock() { locks[k] = false; },
    });
    const mkFile = (id, blob, parent) => files[id] = {
      getId: () => id, getBlob: () => blob, setSharing(a, p) { files[id].shared = [a, p]; return files[id]; }, setTrashed(t) { files[id].trashed = t; }, isTrashed: () => !!files[id].trashed, parent: parent,
    };
    let seq = 0;
    const G = {
      SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
      PropertiesService: { getScriptProperties: () => ({ getProperty: k => k in props ? props[k] : null, setProperty(k, v) { if (String(v).length > 9 * 1024) throw new Error('Argument too large: value'); props[k] = String(v); return this; }, deleteProperty(k) { delete props[k]; return this; }, getProperties: () => Object.assign({}, props) }) },
      CacheService: { getScriptCache: () => ({
        get: k => cache[k] && cache[k].exp > clock.now ? cache[k].v : null,
        put(k, v, t) { if (typeof v !== 'string') throw new Error('mock: cache value must be a string'); if (t > 21600) throw new Error('mock: cache ttl'); cache[k] = { v: v, exp: clock.now + (t || 600) * 1000 }; },
        remove(k) { delete cache[k]; } }) },
      LockService: { getScriptLock: () => mkLock('script'), getUserLock: () => mkLock('user') },
      Utilities: {
        formatDate: (d, tz, f) => { if (!isDate(d)) throw new Error('mock: formatDate needs a Date'); return formatDate(d, tz, f); },
        computeHmacSha256Signature: (v, k) => opt.hmac(v, k),
        base64Encode: b => opt.b64(b), base64EncodeWebSafe: b => opt.b64(b).replace(/\+/g, '-').replace(/\//g, '_'), base64Decode: s => opt.unb64(s),
        newBlob: (bytes, type, name) => ({ getBytes: () => bytes, getContentType: () => type, getName: () => name }),
        getUuid: () => 'u' + (++seq) + '-' + Math.random().toString(16).slice(2, 10),
        sleep() {},
      },
      ScriptApp: {
        getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/DEMO/exec' }),
        getProjectTriggers: () => triggers.slice(),
        deleteTrigger(t) { triggers.splice(triggers.indexOf(t), 1); },
        newTrigger(fn) { const t = { fn: fn, id: 'trg' + (++seq), getHandlerFunction: () => fn, getUniqueId: () => t.id }; const b = { timeBased: () => b, everyDays: () => b, atHour: h => (t.hour = h, b), nearMinute: () => b, inTimezone: z => (t.tz = z, b), create() { triggers.push(t); return t; } }; return b; },
      },
      MailApp: { sendEmail(m) { outbox.push(m); }, getRemainingDailyQuota: () => 100 },
      DriveApp: {
        getFoldersByName: n => { let used = false; return { hasNext: () => !used && !!folders[n], next: () => (used = true, folders[n]) }; },
        createFolder: n => folders[n] = { name: n, createFile: blob => mkFile('file' + (++seq), blob, n) },
        getFileById: id => { if (!files[id]) throw new Error('No item with the given ID could be found'); return files[id]; },
        Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
      },
      HtmlService: {
        createHtmlOutputFromFile(n) { if ((opt.htmlFiles || ['Index', 'Order', 'Kitchen', 'Board']).indexOf(n) < 0) throw new Error('No HTML file named ' + n + ' was found.'); return G.HtmlService.createHtmlOutput('file:' + n); },
        createHtmlOutput(c) { const o = { content: c, setTitle(t) { o.title = t; return o; }, addMetaTag() { return o; } }; return o; },
      },
    };
    const hasDate = v => isDate(v) || (v && typeof v === 'object' && Object.keys(v).some(k => hasDate(v[k])));
    return {
      G: G, sheets: sheets, Sheet: Sheet, props: props, cache: cache, triggers: triggers, outbox: outbox, files: files, enter: enter,
      // แบบเดียวกับ google.script.run
      wire(fn, args) {
        const a = JSON.parse(JSON.stringify(args === undefined ? [] : args));
        const r = fn.apply(null, a);
        if (r === undefined || r === null) return null;
        if (hasDate(r)) return null;
        return JSON.parse(JSON.stringify(r));
      },
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = makeGas; else root.makeGas = makeGas;
})(typeof self !== 'undefined' ? self : this);
