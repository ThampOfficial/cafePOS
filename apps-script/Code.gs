/**
 * Cafe POS V4: ขายหน้าร้าน + ลูกค้าสั่งจากโต๊ะ (Google Apps Script + Google Sheet)
 *
 *   POS พนักงาน       <URL เว็บแอป>
 *   ลูกค้าสั่งที่โต๊ะ     <URL เว็บแอป>?t=5         (5 = เลขโต๊ะ)
 *   จอครัว            <URL เว็บแอป>?view=kds
 *   จอเรียกคิว         <URL เว็บแอป>?view=board
 *
 * ข้อมูลอยู่ในชีต Settings / Menu / Orders / Members / Cash / Closes ของไฟล์นี้
 * ฟังก์ชันที่ลงท้ายด้วย _ เรียกจากหน้าเว็บไม่ได้
 * ฟังก์ชัน staff... ต้องส่งกุญแจที่ได้จาก staffLogin (ใส่ PIN) ทุกตัว ส่วน public... ลูกค้าเรียกได้เลย
 */

const SCHEMA = 'v4';
const MENU_COLS = ['id','cat','name','price','drink','milk','stock','active','desc','img','cost','temps','tag'];
const ORD_COLS = ['id','date','no','ts','source','table','note','items','sub','disc','vat','total','pay','paid','received','change','status',
  'member','ptsUsed','ptsEarned','type','by','paidAt','grp','slip','voidBy'];
const ORD_TEXT = ['id','date','source','table','note','pay','status','member','type','by','grp','slip','voidBy'];
const ORD_NUM = ['no','ts','sub','disc','vat','total','received','change','ptsUsed','ptsEarned','paidAt'];
const MEM_COLS = ['phone','name','points','spent','visits','joined','last'];
const CASH_COLS = ['date','ts','kind','amount','note','by'];
const CLOSE_COLS = ['date','closedAt','bills','total','cash','qr','card','transfer','counted','diff','unpaid','voids','note',
  'float','cashIn','cashOut','expected','by'];
const PAY_NAMES = { cash: 'เงินสด', qr: 'พร้อมเพย์', card: 'บัตร', transfer: 'โอน' };
const ACTIVE = ['new','wait','make','ready'];
const IMG_FOLDER = 'Cafe POS รูปเมนู';
const SLIP_FOLDER = 'Cafe POS สลิป';
const SESSION_DAYS = 30;

const DEFAULTS = {
  shop: 'ร้านกาแฟของฉัน', addr: '', footer: 'ขอบคุณที่แวะมานะคะ', cats: 'กาแฟ,ชา,อื่นๆ,เบเกอรี่',
  channels: 'ทานที่ร้าน,กลับบ้าน', tz: 'Asia/Bangkok',
  vatMode: 'none', vatRate: 7, promptpay: '',
  tableOrdering: 'on', tables: 10, webUrl: '',
  loyalty: 'on', ptEvery: 50, ptRedeem: 10, ptValue: 50,
  pin: '1234', staff: '', opts: '',
  paper: 58, labelW: 40, labelH: 30,
  mail: 'off', mailTo: '', mailHour: 21,
};
// ตัวเลือกเครื่องดื่มเริ่มต้น แก้ได้ในหน้าตั้งค่า: [ชื่อ, ราคาบวกเพิ่ม], def = ข้อที่เลือกไว้ก่อน
const OPT_KEYS = ['temp','size','sweet','milk'];
const OPT_DEFAULT = {
  temp:  { def: 1, list: [['ร้อน',0],['เย็น',5],['ปั่น',10]] },
  size:  { def: 0, list: [['ปกติ',0],['ใหญ่',15]] },
  sweet: { def: 2, list: [['0%',0],['25%',0],['50%',0],['100%',0]] },
  milk:  { def: 0, list: [['นมวัว',0],['นมโอ๊ต',15],['นมอัลมอนด์',15]] },
  top:   { def: 0, list: [['ช็อต',15]] },
};

/* ---------- เปิดหน้าเว็บ ---------- */
function doGet(e) {
  ready_();
  const q = (e && e.parameter) || {};
  const page = q.t ? ['Order', 'สั่งจากโต๊ะ'] : q.view === 'kds' ? ['Kitchen', 'จอครัว'] : q.view === 'board' ? ['Board', 'จอเรียกคิว'] : ['Index', 'POS'];
  let out;
  try { out = HtmlService.createHtmlOutputFromFile(page[0]); }
  catch (err) {
    out = HtmlService.createHtmlOutput('<p style="font:18px/1.7 system-ui;text-align:center;padding:60px 20px">ยังไม่มีไฟล์ <b>' + page[0] +
      '</b> ในโปรเจกต์ Apps Script<br>กด + เลือก HTML ตั้งชื่อตามนี้ แล้ววางโค้ดลงไป จากนั้น Deploy เวอร์ชันใหม่</p>');
  }
  return out.setTitle(getSettings_().shop + ' · ' + page[1])
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/* ---------- เตรียมชีต ---------- */
// กด Run ที่ setup หนึ่งครั้งหลังวางโค้ดใหม่ เพื่ออนุญาตสิทธิ์และเพิ่มคอลัมน์ที่ขาด ข้อมูลเดิมไม่หาย
function setup() {
  CacheService.getScriptCache().remove('schema');
  ready_();
}
function ready_() {
  const c = CacheService.getScriptCache();
  if (c.get('schema') === SCHEMA) return;
  withLock_(prepareSheets_);
  c.put('schema', SCHEMA, 21600);
}
function prepareSheets_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName('Settings')) {
    const sh = newSheet_('Settings', ['key', 'value'], ['B']);
    const keys = Object.keys(DEFAULTS).filter(k => k !== 'staff' && k !== 'opts');
    sh.getRange(2, 1, keys.length, 2).setValues(keys.map(k => [k, text_(DEFAULTS[k])]));
  }
  if (!ss.getSheetByName('Menu')) {
    const sh = newSheet_('Menu', MENU_COLS);
    const seed = [
      ['กาแฟ','เอสเปรสโซ',50,true,false,'','ร้อน'],['กาแฟ','อเมริกาโน่',55,true,false,'',''],['กาแฟ','ลาเต้',65,true,true,'',''],
      ['กาแฟ','คาปูชิโน่',65,true,true,'',''],['กาแฟ','มอคค่า',70,true,true,'',''],['กาแฟ','คาราเมลมัคคิอาโต้',75,true,true,'',''],
      ['กาแฟ','เดอร์ตี้',85,true,true,'','เย็น'],['กาแฟ','โคลด์บรูว์',80,true,false,'','เย็น'],
      ['ชา','ชาไทย',55,true,true,'',''],['ชา','มัทฉะลาเต้',75,true,true,'',''],['ชา','ชามะนาว',50,true,false,'',''],['ชา','ชาพีช',60,true,false,'',''],
      ['อื่นๆ','โกโก้',60,true,true,'',''],['อื่นๆ','นมสดคาราเมล',55,true,true,'',''],['อื่นๆ','น้ำผึ้งมะนาวโซดา',60,true,false,'','เย็น'],
      ['เบเกอรี่','ครัวซองต์เนยสด',65,false,false,12,''],['เบเกอรี่','บานอฟฟี่',85,false,false,6,''],
      ['เบเกอรี่','บราวนี่',55,false,false,10,''],['เบเกอรี่','ขนมปังกล้วยหอม',50,false,false,8,''],
    ].map((r, i) => ['m' + (i + 1), r[0], r[1], r[2], r[3], r[4], r[5], true, '', '', '', r[6], '']);
    sh.getRange(2, 1, seed.length, MENU_COLS.length).setValues(seed);
  }
  if (!ss.getSheetByName('Orders')) newSheet_('Orders', ORD_COLS);
  // ชีตจากเวอร์ชันก่อน: เติมหัวคอลัมน์ที่ยังไม่มี
  [['Menu', MENU_COLS], ['Orders', ORD_COLS], ['Closes', CLOSE_COLS]].forEach(x => { const sh = ss.getSheetByName(x[0]); if (sh) addCols_(sh, x[1]); });
  secret_();
}
function newSheet_(name, cols, textCols) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().insertSheet(name);
  sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
  (textCols || []).forEach(c => sh.getRange(c + ':' + c).setNumberFormat('@'));
  sh.setFrozenRows(1);
  return sh;
}
function addCols_(sh, cols) {
  const lack = cols.length - sh.getMaxColumns();
  if (lack > 0) sh.insertColumnsAfter(sh.getMaxColumns(), lack);
  const head = sh.getRange(1, 1, 1, cols.length).getValues()[0];
  if (cols.some((c, i) => head[i] !== c)) sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
}

/* ---------- ตัวช่วย ---------- */
function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบชีต ' + name + ' เปิด Apps Script แล้วกด Run ที่ setup');
  return sh;
}
// ชีตที่สร้างเมื่อใช้ครั้งแรก (เรียกตอนเขียนเท่านั้น ตอนอ่านใช้ readSheet_)
function lazySheet_(name, cols, textCols) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name) || newSheet_(name, cols, textCols); }
function readSheet_(name) { const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name); return sh && sh.getLastRow() > 1 ? sh : null; }
// Google Sheet ชอบแปลงข้อความเอง: 2026-12-10 กลายเป็นวันที่, 0812 กลายเป็น 812, =... กลายเป็นสูตร
// ตอนเขียนจึงใส่ ' นำหน้าเสมอ (ชีตจะเก็บเป็นข้อความล้วน) ตอนอ่านก็แปลงกลับเป็นข้อความเสมอ
function text_(v) { return v === '' || v === null || v === undefined ? '' : "'" + v; }
function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
function txt_(v) {
  if (v === null || v === undefined) return '';
  if (isDate_(v)) return Utilities.formatDate(v, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  return String(v).replace(/^'/, '');
}
function yes_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function r2_(n) { return Math.round(n * 100) / 100; }
function uid_() { return 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function parse_(s, d) { try { const v = JSON.parse(s); return v === null ? d : v; } catch (e) { return d; } }
function list_(s) { const o = []; String(s || '').split(',').forEach(x => { x = x.trim(); if (x && o.indexOf(x) < 0) o.push(x); }); return o; }
let TZ_ = '';
function tz_() { if (!TZ_) getSettings_(); return TZ_; }
function dk_(ts) { return Utilities.formatDate(new Date(ts), tz_(), 'yyyy-MM-dd'); }

// เขียนข้อมูลทีละคน: เขียนลงชีตให้เสร็จก่อนปล่อยล็อก แล้วบอกทุกจอว่ามีของใหม่
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('ระบบกำลังบันทึกรายการอื่นอยู่ ลองอีกครั้ง');
  try { const r = fn(); SpreadsheetApp.flush(); bump_(); return r; }
  finally { lock.releaseLock(); }
}
// เลขรอบข้อมูล: จอที่ถือเลขล่าสุดอยู่แล้วไม่ต้องอ่านชีตซ้ำ (หมดอายุ 30 วิ เผื่อแก้ในชีตตรง ๆ)
function bump_() { const r = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); CacheService.getScriptCache().put('rev', r, 30); return r; }
function rev_() { return CacheService.getScriptCache().get('rev') || bump_(); }

/* ---------- ตั้งค่า ---------- */
function getSettings_() {
  const s = Object.assign({}, DEFAULTS);
  sheet_('Settings').getDataRange().getValues().forEach((r, i) => { const k = txt_(r[0]); if (i && k) s[k] = txt_(r[1]); });
  const num = (k, lo, hi, int) => {
    let v = s[k] === '' ? NaN : Number(s[k]);
    if (isNaN(v)) v = DEFAULTS[k];
    v = Math.min(hi, Math.max(lo, v));
    s[k] = int ? Math.floor(v) : v;
  };
  num('vatRate', 0, 100); num('tables', 1, 200, true);
  num('ptEvery', 1, 1e6); num('ptRedeem', 1, 1e6, true); num('ptValue', 0, 1e6);
  num('paper', 40, 120); num('labelW', 20, 120); num('labelH', 15, 120); num('mailHour', 0, 23, true);
  s.cats = list_(s.cats); s.channels = list_(s.channels);
  s.opts = cleanOpts_(parse_(s.opts, null));
  s.staff = parse_(s.staff, []).filter(x => x && x.id && x.pin);
  if (!/^[A-Za-z]+\/[A-Za-z0-9_+\/-]+$/.test(s.tz)) s.tz = DEFAULTS.tz;
  TZ_ = s.tz;
  return s;
}
function cleanOpts_(o) {
  const out = {};
  OPT_KEYS.concat('top').forEach(k => {
    const g = o && o[k] && Array.isArray(o[k].list) ? o[k] : OPT_DEFAULT[k], seen = {}, list = [];
    g.list.slice(0, 30).forEach(x => {
      const name = String((x && x[0]) || '').replace(/,/g, ' ').trim().slice(0, 30);
      if (name && !seen[name]) { seen[name] = 1; list.push([name, r2_(Number(x[1]) || 0)]); }
    });
    out[k] = { def: Math.max(0, Math.min(list.length - 1, Math.floor(Number(g.def)) || 0)), list: list };
  });
  return out;
}
// ส่งให้หน้าเว็บเฉพาะที่ใช้ ไม่ส่ง PIN ออกไป
function settingsOut_(s, role) {
  const o = {};
  ['shop','addr','footer','cats','channels','tz','vatMode','vatRate','promptpay','tableOrdering','tables','webUrl','loyalty','ptEvery','ptRedeem','ptValue','opts','paper','labelW','labelH']
    .forEach(k => o[k] = s[k]);
  if (role === 'owner') {
    o.mail = s.mail; o.mailTo = s.mailTo; o.mailHour = s.mailHour;
    o.staff = s.staff.map(x => ({ id: x.id, name: x.name, on: x.on !== false }));
  }
  return o;
}

/* ---------- เข้าระบบ ---------- */
function secret_() {
  const c = CacheService.getScriptCache();
  let k = c.get('secret');
  if (!k) {
    const p = PropertiesService.getScriptProperties();
    k = p.getProperty('secret');
    if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('secret', k); }
    c.put('secret', k, 21600);
  }
  return k;
}
function sign_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, secret_())).replace(/=+$/, ''); }
function users_(s) {
  return [{ id: 'owner', name: 'เจ้าของร้าน', role: 'owner', pin: s.pin }]
    .concat(s.staff.filter(x => x.on !== false).map(x => ({ id: x.id, name: x.name, role: 'staff', pin: String(x.pin) })));
}
// กันเดา PIN: ผิดครบ 10 ครั้งล็อกการเข้าระบบใหม่ 15 นาที แล้วนานขึ้นเรื่อย ๆ (เครื่องที่เข้าอยู่แล้วใช้ต่อได้)
// ถ้าเจ้าของโดนล็อกเอง เปลี่ยน PIN ในชีต Settings แล้วเข้าได้ทันที
function tryPin_(s, pin, pool) {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(8000)) throw new Error('ระบบกำลังตรวจ PIN อื่นอยู่ ลองใหม่อีกครั้ง');
  try {
    const c = CacheService.getScriptCache(), tag = sign_('try|' + s.pin).slice(0, 8);
    if (c.get('stop' + tag)) throw new Error('ใส่ PIN ผิดหลายครั้ง รอสักพักแล้วลองใหม่ (เครื่องที่เข้าอยู่แล้วใช้ต่อได้)');
    pin = String(pin || '').trim();
    const u = pin ? pool.find(x => x.pin === pin) : null;
    if (u) return u;
    const n = Number(c.get('miss' + tag) || 0) + 1;
    if (n >= 10) {
      const lv = Math.min(4, Number(c.get('lv' + tag) || 0) + 1);
      c.put('stop' + tag, '1', Math.min(21600, 900 * Math.pow(4, lv - 1)));
      c.put('lv' + tag, String(lv), 21600); c.remove('miss' + tag);
    } else c.put('miss' + tag, String(n), 900);
    return null;
  } finally { lock.releaseLock(); }
}
function staffLogin(pin) {
  const s = getSettings_(), u = tryPin_(s, pin, users_(s));
  if (!u) throw new Error('PIN ไม่ถูกต้อง');
  const exp = Date.now() + SESSION_DAYS * 86400000;
  return Object.assign({ key: u.id + '.' + exp + '.' + sign_(u.id + '|' + u.pin + '|' + exp) }, init_(u, s));
}
// กุญแจผูกกับ PIN ของคนนั้น เปลี่ยน PIN หรือปิดบัญชีเมื่อไร กุญแจเก่าใช้ไม่ได้ทันที
function auth_(key, owner) {
  const p = String(key || '').split('.'), s = getSettings_();
  const u = p.length === 3 && Number(p[1]) > Date.now() ? users_(s).find(x => x.id === p[0]) : null;
  if (!u || sign_(u.id + '|' + u.pin + '|' + p[1]) !== p[2]) throw new Error('กรุณาใส่ PIN อีกครั้ง');
  if (owner && u.role !== 'owner') throw new Error('ส่วนนี้เปิดได้เฉพาะเจ้าของร้าน');
  u.s = s;
  return u;
}
function staffInit(key) { const u = auth_(key); return init_(u, u.s); }
function init_(u, s) {
  const rev = rev_(), app = ScriptApp.getService().getUrl();
  return Object.assign({ me: { name: u.name, role: u.role }, settings: settingsOut_(s, u.role), url: s.webUrl || app, appUrl: app,
    weakPin: u.role === 'owner' && s.pin === DEFAULTS.pin }, live_(u, rev));
}
function live_(u, rev, noMenu) {
  const d = { rev: rev, today: dk_(Date.now()), orders: liveOrders_().map(orderOut_), calls: getCalls_() };
  if (!noMenu) d.menu = menuOut_(getMenu_(), u.role);
  return d;
}
function staffPoll(key, rev, noMenu) {
  const u = auth_(key), now = rev_(); // อ่านเลขรอบก่อนอ่านข้อมูลเสมอ
  return rev && rev === now ? { same: true } : live_(u, now, noMenu);
}

/* ---------- เมนู ---------- */
function getMenu_() {
  const sh = sheet_('Menu'), last = sh.getLastRow();
  if (last < 2) return [];
  const out = [];
  sh.getRange(2, 1, last - 1, MENU_COLS.length).getValues().forEach((r, i) => {
    if (r[0] === '') return;
    out.push({
      id: txt_(r[0]), cat: txt_(r[1]), name: txt_(r[2]), price: Number(r[3]) || 0, drink: yes_(r[4]), milk: yes_(r[5]),
      stock: r[6] === '' || r[6] === null ? null : Number(r[6]) || 0,
      active: !(r[7] === false || String(r[7]).toUpperCase() === 'FALSE'),
      desc: txt_(r[8]), img: txt_(r[9]), cost: r[10] === '' || r[10] === null || r[10] === undefined ? null : Number(r[10]) || 0,
      temps: list_(txt_(r[11])), tag: txt_(r[12]), _row: i + 2,
    });
  });
  return out;
}
function menuOut_(menu, role) {
  return menu.map(m => { const o = Object.assign({}, m); delete o._row; if (role !== 'owner') delete o.cost; return o; });
}
function setStock_(m, n) { m.stock = Math.max(0, n); sheet_('Menu').getRange(m._row, 7).setValue(m.stock); }

/* ---------- บิล ---------- */
function rowToOrder_(r) {
  const o = {};
  ORD_COLS.forEach((k, i) => {
    const v = r[i];
    o[k] = ORD_TEXT.indexOf(k) >= 0 ? txt_(v) : ORD_NUM.indexOf(k) >= 0 ? (v === '' || v === null || v === undefined ? null : Number(v)) : v;
  });
  o.items = parse_(txt_(o.items), []);
  o.paid = yes_(o.paid);
  o.ptsUsed = o.ptsUsed || 0; o.ptsEarned = o.ptsEarned || 0;
  o.date = dateOf_(o.date, o.ts);
  return o;
}
// บิลจากเวอร์ชันก่อนโดนชีตแปลงวันที่ไปแล้ว ใช้เวลาที่ขายจริงแทน
function dateOf_(d, ts) { d = txt_(d); return /^\d{4}-\d\d-\d\d$/.test(d) ? d : ts ? dk_(Number(ts)) : d; }
function orderToRow_(o) {
  return ORD_COLS.map(k => k === 'id' ? o.id : k === 'items' ? JSON.stringify(o.items) : ORD_TEXT.indexOf(k) >= 0 ? text_(o[k]) : o[k] === null || o[k] === undefined ? '' : o[k]);
}
// ไม่ส่งต้นทุนและรหัสไฟล์สลิปออกไปหน้าเว็บ
function orderOut_(o) {
  const x = Object.assign({}, o);
  delete x._row; x.slip = !!o.slip;
  x.items = o.items.map(i => ({ id: i.id, name: i.name, unit: i.unit, qty: i.qty, mods: i.mods }));
  return x;
}
function readOrders_(lastN) {
  const sh = sheet_('Orders'), last = sh.getLastRow();
  if (last < 2) return [];
  const from = Math.max(2, last - lastN + 1);
  return ordersAt_(sh, from, last);
}
// อ่านเฉพาะบิลตั้งแต่วันที่ที่ขอ ไม่ต้องอ่านทั้งชีต
function ordersSince_(date) {
  const sh = sheet_('Orders'), last = sh.getLastRow();
  if (last < 2) return [];
  const i = sh.getRange(2, 2, last - 1, 3).getValues().findIndex(r => dateOf_(r[0], r[2]) >= date);
  return i < 0 ? [] : ordersAt_(sh, i + 2, last);
}
function ordersAt_(sh, from, last) {
  return sh.getRange(from, 1, last - from + 1, ORD_COLS.length).getValues()
    .map((r, i) => { if (r[0] === '') return null; const o = rowToOrder_(r); o._row = from + i; return o; }).filter(Boolean);
}
// เฉพาะที่ยังต้องทำหรือยังไม่จ่าย ส่วนที่จบแล้วดูในหน้าบิล
function liveOrders_() { return readOrders_(400).filter(o => ACTIVE.indexOf(o.status) >= 0 || (!o.paid && o.status !== 'void')); }
function loadOrder_(id) {
  const sh = sheet_('Orders'), cell = sh.getRange('A:A').createTextFinder(String(id)).matchEntireCell(true).findNext();
  if (!cell) throw new Error('ไม่พบบิลนี้');
  const o = rowToOrder_(sh.getRange(cell.getRow(), 1, 1, ORD_COLS.length).getValues()[0]);
  o._row = cell.getRow();
  return o;
}
// ไม่เขียนทับรหัสบิล (คอลัมน์ A) เพราะใช้ค้นหาแถวแบบตรงทุกตัวอักษร
function saveOrder_(o) { sheet_('Orders').getRange(o._row, 2, 1, ORD_COLS.length - 1).setValues([orderToRow_(o).slice(1)]); }

/* ---------- ราคา (คิดที่เซิร์ฟเวอร์เท่านั้น) ---------- */
// เมนูที่ทำได้บางแบบ (เช่น เย็นอย่างเดียว): ราคาในเมนูคือราคาของแบบที่ถูกที่สุดที่ทำได้ แบบอื่นบวกจากตรงนั้น
function tempList_(m, all) {
  const some = all.filter(x => m.temps.indexOf(x[0]) >= 0);
  if (!some.length) return all;
  const low = Math.min.apply(null, some.map(x => x[1]));
  return some.map(x => [x[0], r2_(x[1] - low)]);
}
function line_(m, it, O) {
  const sel = it.sel || {}, mods = [];
  let unit = m.price;
  if (m.drink) {
    const lost = n => new Error('ตัวเลือก "' + String(n).slice(0, 20) + '" ของ ' + m.name + ' ไม่มีแล้ว โหลดหน้านี้ใหม่แล้วเลือกอีกครั้ง');
    OPT_KEYS.forEach(k => {
      if (k === 'milk' && !m.milk) return;
      const g = O[k], list = k === 'temp' ? tempList_(m, g.list) : g.list;
      if (!list.length) return;
      const want = sel[k], def = (g.list[g.def] || [])[0];
      const x = want === undefined || want === null || want === '' ? list.find(y => y[0] === def) || list[0] : list.find(y => y[0] === String(want));
      if (!x) throw lost(want);
      unit += x[1];
      mods.push(k === 'sweet' && !/หวาน/.test(x[0]) ? 'หวาน ' + x[0] : x[0]);
    });
    const tops = Array.isArray(sel.top) ? sel.top.filter((t, i, a) => a.indexOf(t) === i).slice(0, 10) : [];
    tops.forEach(t => { const x = O.top.list.find(y => y[0] === String(t)); if (!x) throw lost(t); unit += x[1]; mods.push('+' + x[0]); });
  }
  const memo = String(it.memo || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (memo) mods.push('“' + memo + '”');
  const l = { id: m.id, name: m.name, unit: Math.max(0, r2_(unit)), qty: 0, mods: mods.join(' · ') };
  if (m.cost !== null) l.cost = m.cost;
  return l;
}
function calc_(lines, disc, s) {
  const sub = lines.reduce((a, x) => a + x.unit * x.qty, 0);
  disc = disc || {};
  let d = disc.type === 'pct' ? sub * (Number(disc.v) || 0) / 100 : (Number(disc.v) || 0);
  d = Math.min(Math.max(d, 0), sub);
  const after = sub - d;
  let vat = 0, total = after;
  if (s.vatMode === 'excl') { vat = after * s.vatRate / 100; total = after + vat; }
  else if (s.vatMode === 'incl') vat = after * s.vatRate / (100 + s.vatRate);
  return { sub: r2_(sub), disc: r2_(d), vat: r2_(vat), total: r2_(total) };
}

/* ---------- เปิดบิล ---------- */
function cleanTable_(t) { return String(t || '').replace(/[^0-9A-Za-z\u0E00-\u0E7F -]/g, '').trim().slice(0, 12); }
function cleanNote_(t, n) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, n); }
function nextNo_(date) {
  const p = PropertiesService.getScriptProperties(), last = String(p.getProperty('seq') || '').split(':');
  const no = (last[0] === date ? Number(last[1]) || 0 : Number(p.getProperty('seq_' + date)) || 0) + 1;
  p.setProperty('seq', date + ':' + no);
  return no;
}
function createOrder_(source, p, u) {
  return withLock_(() => {
    const s = getSettings_(), menu = getMenu_(), byId = {}, items = Array.isArray(p.items) ? p.items : [];
    menu.forEach(m => byId[m.id] = m);
    if (!items.length) throw new Error('ยังไม่มีรายการในออเดอร์');
    if (items.length > 40) throw new Error('รายการมากเกินไป แบ่งเป็นสองบิลได้เลย');
    // หน้าเว็บส่งรหัสประจำออเดอร์มาด้วย ถ้าเน็ตสะดุดแล้วกดซ้ำจะได้บิลเดิม ไม่เปิดบิลเบิ้ล
    const id = /^[a-z0-9]{12,30}$/.test(String(p.cid)) ? 'o' + p.cid : uid_(), dup = p.cid ? readOrders_(60).find(o => o.id === id) : null;
    if (dup) return { order: orderOut_(dup), member: null };
    const table = cleanTable_(p.table);
    if (source === 'table') checkFlood_(table);
    const lines = [], need = {};
    items.forEach(it => {
      const m = byId[it && it.id];
      if (!m || !m.active) throw new Error('มีเมนูที่ปิดขายไปแล้ว โหลดหน้านี้ใหม่แล้วเลือกอีกครั้ง');
      const qty = Math.floor(Number(it.qty));
      if (!(qty >= 1 && qty <= 50)) throw new Error('จำนวนไม่ถูกต้อง');
      const l = line_(m, it, s.opts), ex = lines.find(x => x.id === l.id && x.mods === l.mods);
      if (ex) ex.qty += qty; else { l.qty = qty; lines.push(l); }
      need[m.id] = (need[m.id] || 0) + qty;
    });
    Object.keys(need).forEach(id => { const m = byId[id]; if (m.stock !== null && need[id] > m.stock) throw new Error(m.name + (m.stock > 0 ? ' เหลือแค่ ' + m.stock : ' หมดแล้ว')); });
    const c = calc_(lines, source === 'pos' ? p.disc : null, s), ts = Date.now();
    const o = {
      id: id, date: dk_(ts), no: 0, ts: ts, source: source, table: table, note: cleanNote_(p.note, 120), items: lines,
      sub: c.sub, disc: c.disc, vat: c.vat, total: c.total, pay: '', paid: false, received: null, change: null,
      status: source === 'table' ? 'new' : 'wait', member: '', ptsUsed: 0, ptsEarned: 0,
      type: s.channels.indexOf(String(p.type)) >= 0 ? String(p.type) : s.channels[0] || '', by: u ? u.name : '', paidAt: null, grp: '', slip: '', voidBy: '',
    };
    const member = source === 'pos' && !p.later ? settle_([o], s, p, u) : null;
    // ผ่านทุกเงื่อนไขแล้วค่อยออกเลขบิล ตัดสต็อก และบันทึก
    o.no = nextNo_(o.date);
    Object.keys(need).forEach(id => { const m = byId[id]; if (m.stock !== null) setStock_(m, m.stock - need[id]); });
    sheet_('Orders').appendRow(orderToRow_(o));
    return { order: orderOut_(o), member: member };
  });
}
// กันคนนอกยิงออเดอร์ปลอมเข้ามาเยอะ ๆ
function checkFlood_(table) {
  const w = readOrders_(200).filter(o => o.status === 'new' && Date.now() - o.ts < 6 * 3600000);
  if (w.filter(o => o.table === table).length >= 5) throw new Error('โต๊ะนี้มีออเดอร์ที่ร้านยังไม่ได้กดรับอยู่ 5 รายการ รอสักครู่หรือเรียกพนักงานได้เลยค่ะ');
  if (w.length >= 40) throw new Error('ตอนนี้ออเดอร์เข้าเยอะมาก รบกวนสั่งที่เคาน์เตอร์นะคะ');
}
function staffCreateOrder(key, p) { return createOrder_('pos', p || {}, auth_(key)); }

/* ---------- เก็บเงิน ---------- */
// เก็บครั้งเดียวได้หลายบิล (ทั้งโต๊ะ): ส่วนลดแต้มหักไล่ทีละบิล แต้มที่ได้คิดจากยอดรวม
function settle_(list, s, p, u) {
  if (Object.keys(PAY_NAMES).indexOf(p.pay) < 0) throw new Error('เลือกช่องทางชำระเงินก่อน');
  const phone = s.loyalty === 'on' ? cleanPhone_(p.member) : '';
  const m = phone ? findMember_(phone) : null;
  if (phone && !m) throw new Error('ไม่พบสมาชิกเบอร์นี้');
  if (p.redeem) {
    if (!m) throw new Error('ใส่เบอร์สมาชิกก่อนใช้แต้ม');
    if (m.points < s.ptRedeem) throw new Error('แต้มไม่พอ มี ' + m.points + ' ต้องใช้ ' + s.ptRedeem);
    let left = s.ptValue;
    list.forEach(o => {
      const cut = Math.min(left, r2_(o.sub - (o.disc || 0)));
      if (cut > 0) { Object.assign(o, calc_(o.items, { type: 'amt', v: (o.disc || 0) + cut }, s)); left = r2_(left - cut); }
    });
    list[0].ptsUsed = s.ptRedeem;
  }
  const total = r2_(list.reduce((a, o) => a + o.total, 0)), cash = p.pay === 'cash';
  const got = !cash ? 0 : p.received === '' || p.received === null || p.received === undefined ? total : r2_(Number(p.received));
  if (cash && !(got >= total)) throw new Error('รับเงินน้อยกว่ายอดสุทธิ');
  const now = Date.now(), grp = list.length > 1 ? 'g' + uid_().slice(1) : '';
  let sum = 0, pts = 0;
  list.forEach((o, i) => {
    o.pay = p.pay; o.paid = true; o.paidAt = now; o.grp = grp; o.by = u.name;
    if (cash) { o.received = i ? o.total : r2_(got - total + o.total); o.change = i ? 0 : r2_(got - total); }
    if (o.status === 'new') o.status = 'wait';
    if (m) { sum = r2_(sum + o.total); const all = Math.floor(sum / s.ptEvery); o.member = phone; o.ptsEarned = all - pts; pts = all; }
  });
  if (!m) return null;
  m.points += pts - (p.redeem ? s.ptRedeem : 0); m.spent += total; m.visits += 1; m.last = dk_(now);
  writeMember_(m);
  return memberOut_(m);
}
function staffPay(key, ids, p) {
  const u = auth_(key);
  ids = (Array.isArray(ids) ? ids : [ids]).map(String).filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 20);
  if (!ids.length) throw new Error('เลือกบิลที่จะเก็บเงินก่อน');
  return withLock_(() => {
    const list = ids.map(loadOrder_);
    list.forEach(o => {
      if (o.status === 'void') throw new Error('บิล #' + o.no + ' ถูกยกเลิกแล้ว');
      if (o.paid) throw new Error('บิล #' + o.no + ' ชำระไปแล้ว');
    });
    const member = settle_(list, u.s, p || {}, u);
    list.forEach(saveOrder_);
    return { orders: list.map(orderOut_), member: member };
  });
}
function staffSetStatus(key, id, status) {
  auth_(key);
  if (['new','wait','make','ready','done'].indexOf(status) < 0) throw new Error('สถานะไม่ถูกต้อง');
  return withLock_(() => {
    const o = loadOrder_(id);
    if (o.status === 'void') throw new Error('บิลนี้ถูกยกเลิกแล้ว');
    o.status = status; saveOrder_(o);
    return orderOut_(o);
  });
}
// ออเดอร์วันก่อน ๆ ที่ลืมกดเสิร์ฟ ปิดทีเดียว (บิลที่ยังไม่จ่ายยังอยู่ในรายการค้างชำระ)
function staffClearOld(key) {
  auth_(key);
  return withLock_(() => {
    const today = dk_(Date.now()), old = readOrders_(400).filter(o => o.date < today && ACTIVE.indexOf(o.status) >= 0);
    old.forEach(o => { o.status = 'done'; saveOrder_(o); });
    return old.length;
  });
}
// พนักงานยกเลิกบิลที่จ่ายแล้วต้องมี PIN เจ้าของ ทุกครั้งบันทึกชื่อคนและเหตุผล
function staffVoid(key, id, why, pin) {
  const u = auth_(key);
  if (u.role !== 'owner' && pin && !tryPin_(u.s, pin, users_(u.s).slice(0, 1))) throw new Error('PIN เจ้าของร้านไม่ถูกต้อง');
  return withLock_(() => {
    const o = loadOrder_(id);
    if (o.status === 'void') throw new Error('บิลนี้ถูกยกเลิกแล้ว');
    if (o.paid && u.role !== 'owner' && !pin) throw new Error('บิลที่จ่ายแล้วต้องใส่ PIN เจ้าของร้าน');
    const menu = getMenu_();
    o.items.forEach(it => { const m = menu.find(x => x.id === it.id); if (m && m.stock !== null) setStock_(m, m.stock + it.qty); });
    if (o.member && o.paid) {
      const m = findMember_(o.member);
      if (m) { m.points = Math.max(0, m.points + o.ptsUsed - o.ptsEarned); m.spent = Math.max(0, m.spent - o.total); m.visits = Math.max(0, m.visits - (o.grp ? 0 : 1)); writeMember_(m); }
    }
    o.status = 'void'; o.voidBy = u.name + (cleanNote_(why, 80) ? ': ' + cleanNote_(why, 80) : '');
    saveOrder_(o);
    return orderOut_(o);
  });
}

/* ---------- สมาชิก ---------- */
function cleanPhone_(p) { return String(p || '').replace(/\D/g, '').slice(0, 15); }
function findMember_(phone) {
  const sh = readSheet_('Members');
  if (!sh) return null;
  const last = sh.getLastRow();
  const short = phone.replace(/^0+/, '');
  const i = sh.getRange(2, 1, last - 1, 1).getValues().findIndex(r => cleanPhone_(txt_(r[0])).replace(/^0+/, '') === short);
  if (i < 0) return null;
  const r = sh.getRange(i + 2, 1, 1, MEM_COLS.length).getValues()[0];
  return { _row: i + 2, phone: phone, name: txt_(r[1]), points: Number(r[2]) || 0, spent: Number(r[3]) || 0, visits: Number(r[4]) || 0, joined: txt_(r[5]), last: txt_(r[6]) };
}
function memberOut_(m) { if (!m) return null; const o = Object.assign({}, m); delete o._row; return o; }
function writeMember_(m) {
  const sh = lazySheet_('Members', MEM_COLS, ['A']), row = [text_(m.phone), text_(m.name), m.points, r2_(m.spent), m.visits, text_(m.joined), text_(m.last)];
  if (m._row) sh.getRange(m._row, 1, 1, MEM_COLS.length).setValues([row]); else sh.appendRow(row);
}
function staffMember(key, phone) { auth_(key); return memberOut_(findMember_(cleanPhone_(phone))); }
function staffSaveMember(key, p) {
  auth_(key);
  const phone = cleanPhone_(p && p.phone);
  if (phone.length < 9) throw new Error('เบอร์โทรไม่ครบ');
  return withLock_(() => {
    const m = findMember_(phone) || { phone: phone, name: '', points: 0, spent: 0, visits: 0, joined: dk_(Date.now()), last: '' };
    m.name = cleanNote_(p.name || m.name, 60);
    writeMember_(m);
    return memberOut_(m);
  });
}

/* ---------- ลูกค้าเรียกพนักงาน ---------- */
function getCalls_() {
  return parse_(PropertiesService.getScriptProperties().getProperty('calls'), []).filter(c => Date.now() - c.ts < 30 * 60000);
}
function saveCalls_(list) { PropertiesService.getScriptProperties().setProperty('calls', JSON.stringify(list)); }
function staffAckCall(key, id) {
  auth_(key);
  return withLock_(() => { const l = getCalls_().filter(c => c.id !== id); saveCalls_(l); return l; });
}

/* ---------- ลิ้นชักเงินสด และปิดยอด ---------- */
function staffDrawer(key) { auth_(key); return drawer_(dk_(Date.now())); }
function staffCash(key, kind, amount, note) {
  const u = auth_(key), n = r2_(Number(amount));
  if (['float','in','out'].indexOf(kind) < 0) throw new Error('เลือกประเภทรายการก่อน');
  if (!(n > 0 || (kind === 'float' && n === 0)) || n > 1e7) throw new Error('ใส่จำนวนเงินให้ถูกต้อง');
  return withLock_(() => {
    const now = Date.now();
    lazySheet_('Cash', CASH_COLS, ['A']).appendRow([text_(dk_(now)), now, kind, n, text_(cleanNote_(note, 100)), text_(u.name)]);
    return drawer_(dk_(now));
  });
}
function cashRows_(date) {
  const sh = readSheet_('Cash');
  if (!sh) return [];
  const last = sh.getLastRow(), from = Math.max(2, last - 499);
  return sh.getRange(from, 1, last - from + 1, CASH_COLS.length).getValues()
    .map(r => ({ date: dateOf_(r[0], r[1]), ts: Number(r[1]), kind: txt_(r[2]), amount: Number(r[3]) || 0, note: txt_(r[4]), by: txt_(r[5]) })).filter(x => x.date === date);
}
// เงินที่ควรอยู่ในลิ้นชัก = เงินทอนตั้งต้น + ขายเงินสด + เติมเข้า - เบิกออก
function drawer_(date) {
  const list = cashRows_(date), sum = daySummary_(date), add = k => r2_(list.filter(x => x.kind === k).reduce((a, x) => a + x.amount, 0));
  const fl = list.filter(x => x.kind === 'float').pop(), d = { date: date, list: list, float: fl ? fl.amount : 0, cashIn: add('in'), cashOut: add('out'), sum: sum };
  d.expected = r2_(d.float + sum.cash + d.cashIn - d.cashOut);
  return d;
}
function daySummary_(date) {
  const all = ordersSince_(dk_(Date.parse(date + 'T12:00:00Z') - 7 * 86400000)), day = o => o.paidAt ? dk_(o.paidAt) : o.date;
  const paid = all.filter(o => o.status !== 'void' && o.paid && day(o) === date);
  const r = { date: date, bills: paid.length, total: 0, cash: 0, qr: 0, card: 0, transfer: 0,
    unpaid: all.filter(o => o.date === date && o.status !== 'void' && !o.paid).length, voids: all.filter(o => o.date === date && o.status === 'void').length };
  paid.forEach(o => { r.total += o.total; if (r[o.pay] !== undefined) r[o.pay] += o.total; });
  ['total','cash','qr','card','transfer'].forEach(k => r[k] = r2_(r[k]));
  return r;
}
function staffCloseInfo(key, date) {
  auth_(key);
  date = String(date || dk_(Date.now()));
  const d = drawer_(date), sh = readSheet_('Closes');
  d.closes = !sh ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, CLOSE_COLS.length).getValues()
    .filter(r => dateOf_(r[0], r[1]) === date).map(r => ({ at: Number(r[1]), counted: Number(r[8]) || 0, diff: Number(r[9]) || 0, by: txt_(r[17]) }));
  return d;
}
function staffCloseDay(key, date, counted, note) {
  const u = auth_(key), c = counted === '' || counted === null || counted === undefined ? NaN : r2_(Number(counted));
  if (!(c >= 0)) throw new Error('ใส่ยอดเงินสดที่นับได้');
  date = /^\d{4}-\d\d-\d\d$/.test(String(date)) ? String(date) : dk_(Date.now());
  withLock_(() => {
    const d = drawer_(date), r = d.sum;
    lazySheet_('Closes', CLOSE_COLS, ['A']).appendRow([text_(date), Date.now(), r.bills, r.total, r.cash, r.qr, r.card, r.transfer, c, r2_(c - d.expected),
      r.unpaid, r.voids, text_(cleanNote_(note, 200)), d.float, d.cashIn, d.cashOut, d.expected, text_(u.name)]);
  });
  return staffCloseInfo(key, date);
}

/* ---------- ประวัติและรายงาน ---------- */
function staffHistory(key, date) {
  const u = auth_(key);
  if (u.role !== 'owner' && date < dk_(Date.now() - 86400000)) throw new Error('ดูย้อนหลังเกินเมื่อวานได้เฉพาะเจ้าของร้าน');
  return ordersSince_(String(date)).filter(o => o.date === date).map(orderOut_);
}
function good_(o) { return o.status !== 'void' && o.paid; }
// รวมยอดจากบิลที่จ่ายแล้ว กำไรคิดเฉพาะเมนูที่ใส่ต้นทุนไว้ (หักส่วนลดและ VAT แล้ว)
function sum_(os, menu) {
  const catOf = {}, costOf = {};
  menu.forEach(m => { catOf[m.id] = m.cat; if (m.cost !== null) costOf[m.id] = m.cost; });
  const r = { total: 0, count: os.length, disc: 0, cups: 0, net: 0, costNet: 0, cost: 0, byPay: {}, byCat: {}, byType: {}, byStaff: {}, bySource: { pos: 0, table: 0 }, top: {} };
  const add = (o, k, v) => { if (k) o[k] = r2_((o[k] || 0) + v); };
  os.forEach(o => {
    const keep = o.sub ? (o.total - (o.vat || 0)) / o.sub : 0;
    r.total += o.total; r.disc += o.disc || 0; r.net += o.total - (o.vat || 0);
    add(r.byPay, o.pay, o.total); add(r.byType, o.type, o.total); add(r.byStaff, o.by, o.total);
    r.bySource[o.source] = (r.bySource[o.source] || 0) + 1;
    o.items.forEach(x => {
      const v = x.unit * x.qty, t = r.top[x.name] = r.top[x.name] || { q: 0, v: 0, p: null }, c = x.cost !== undefined && x.cost !== null ? x.cost : costOf[x.id];
      r.cups += x.qty; add(r.byCat, catOf[x.id] || 'อื่นๆ', v); t.q += x.qty; t.v = r2_(t.v + v);
      if (c !== undefined) { r.costNet += v * keep; r.cost += c * x.qty; t.p = r2_((t.p || 0) + v * keep - c * x.qty); }
    });
  });
  ['total','disc','net','costNet','cost'].forEach(k => r[k] = r2_(r[k]));
  r.profit = r.costNet ? r2_(r.costNet - r.cost) : null;
  r.top = Object.keys(r.top).map(k => Object.assign({ name: k }, r.top[k])).sort((a, b) => b.q - a.q || b.v - a.v).slice(0, 10);
  return r;
}
function staffReport(key, days) {
  auth_(key, true);
  days = [1, 7, 30].indexOf(Number(days)) >= 0 ? Number(days) : 1;
  const now = Date.now(), span = days * 86400000, keys = [];
  for (let i = days - 1; i >= 0; i--) keys.push(dk_(now - i * 86400000));
  const start = dk_(now - span - (days - 1) * 86400000), rows = ordersSince_(start), cur = rows.filter(o => o.date >= keys[0]);
  const os = cur.filter(good_), r = sum_(os, getMenu_());
  // เทียบช่วงก่อนหน้าถึงเวลาเดียวกัน เช่น วันนี้ถึงบ่ายสอง เทียบเมื่อวานถึงบ่ายสอง
  r.prev = r2_(rows.filter(o => good_(o) && o.date < keys[0] && o.date >= start && o.ts <= now - span).reduce((a, o) => a + o.total, 0));
  r.days = days; r.keys = keys;
  r.voids = cur.filter(o => o.status === 'void').length; r.unpaid = cur.filter(o => o.status !== 'void' && !o.paid).length;
  if (days === 1) {
    r.series = Array(24).fill(0);
    os.forEach(o => { const h = Number(Utilities.formatDate(new Date(o.ts), tz_(), 'H')); r.series[h] = r2_(r.series[h] + o.total); });
  } else r.series = keys.map(k => r2_(os.filter(o => o.date === k).reduce((a, o) => a + o.total, 0)));
  return r;
}

/* ---------- จัดการเมนู ---------- */
function staffSaveMenuItem(key, item) {
  const u = auth_(key, true), name = cleanNote_(item.name, 80), price = Number(item.price), img = String(item.img || '').trim();
  if (!name) throw new Error('ใส่ชื่อเมนู');
  if (item.price === '' || item.price === null || !(price >= 0)) throw new Error('ใส่ราคาให้ถูกต้อง');
  if (img && !/^https:\/\//.test(img)) throw new Error('ลิงก์รูปต้องขึ้นต้นด้วย https');
  const n = v => v === null || v === undefined || v === '' ? '' : Math.max(0, Number(v) || 0);
  return withLock_(() => {
    const sh = sheet_('Menu'), ex = item.id ? getMenu_().find(m => m.id === item.id) : null;
    const row = [ex ? ex.id : 'm' + Date.now().toString(36), text_(item.cat), text_(name), price, !!item.drink, !!item.milk, item.stock === '' || n(item.stock) === '' ? '' : Math.floor(n(item.stock)),
      item.active !== false, text_(String(item.desc || '').trim().slice(0, 300)), text_(img), n(item.cost), text_((Array.isArray(item.temps) ? item.temps : []).join(',')), text_(cleanNote_(item.tag, 20))];
    if (ex) sh.getRange(ex._row, 1, 1, MENU_COLS.length).setValues([row]); else sh.appendRow(row);
    return menuOut_(getMenu_(), u.role);
  });
}
function staffDeleteMenuItem(key, id) {
  const u = auth_(key, true);
  return withLock_(() => { const m = getMenu_().find(x => x.id === id); if (m) sheet_('Menu').deleteRow(m._row); return menuOut_(getMenu_(), u.role); });
}
function staffAdjustStock(key, id, delta) {
  const u = auth_(key);
  return withLock_(() => {
    const menu = getMenu_(), m = menu.find(x => x.id === id);
    if (!m || m.stock === null) throw new Error('เมนูนี้ไม่ได้นับสต็อก');
    setStock_(m, m.stock + (Math.floor(Number(delta)) || 0));
    return menuOut_(menu, u.role);
  });
}
function staffToggleItem(key, id, on) {
  const u = auth_(key);
  return withLock_(() => {
    const menu = getMenu_(), m = menu.find(x => x.id === id);
    if (!m) throw new Error('ไม่พบเมนูนี้');
    m.active = !!on; sheet_('Menu').getRange(m._row, 8).setValue(m.active);
    return menuOut_(menu, u.role);
  });
}
function folder_(name) { const it = DriveApp.getFoldersByName(name); return it.hasNext() ? it.next() : DriveApp.createFolder(name); }
// รูปเมนูต้องเปิดดูได้ทุกคน เพราะลูกค้าเห็นในหน้าสั่ง
function staffUploadImage(key, dataUrl, name) {
  auth_(key, true);
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!m) throw new Error('ไฟล์รูปไม่ถูกต้อง');
  const bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > 3 * 1024 * 1024) throw new Error('รูปใหญ่เกิน 3 MB');
  const file = folder_(IMG_FOLDER).createFile(Utilities.newBlob(bytes, m[1], String(name || 'menu').slice(0, 60)));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w800';
}

/* ---------- บันทึกการตั้งค่า ---------- */
function staffSaveSettings(key, ns) {
  const u = auth_(key, true), s = u.s, put = {};
  ns = ns || {};
  ['shop','addr','footer','vatMode','vatRate','promptpay','tableOrdering','tables','tz','loyalty','ptEvery','ptRedeem','ptValue','paper','labelW','labelH','mail','mailTo','mailHour']
    .forEach(k => { if (ns[k] !== undefined) put[k] = String(ns[k]).trim(); });
  ['cats','channels'].forEach(k => { if (ns[k] !== undefined) put[k] = list_(Array.isArray(ns[k]) ? ns[k].join(',') : ns[k]).join(','); });
  if (put.cats === '') throw new Error('ต้องมีหมวดเมนูอย่างน้อย 1 หมวด');
  if (ns.opts !== undefined) put.opts = JSON.stringify(cleanOpts_(ns.opts));
  if (put.mail === 'on' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(put.mailTo === undefined ? s.mailTo : put.mailTo)) throw new Error('ใส่อีเมลที่จะรับสรุปยอดให้ถูกต้อง');
  const okPin = p => /^\d{4,8}$/.test(p);
  if (ns.pin) { put.pin = String(ns.pin).trim(); if (!okPin(put.pin)) throw new Error('PIN ต้องเป็นตัวเลข 4-8 หลัก'); }
  if (ns.staff !== undefined) {
    const seen = {};
    seen[put.pin || s.pin] = 1;
    put.staff = JSON.stringify((Array.isArray(ns.staff) ? ns.staff : []).slice(0, 30).map(x => {
      const old = s.staff.find(y => y.id === x.id), name = cleanNote_(x.name, 30), pin = String(x.pin || (old && old.pin) || '').trim();
      if (!name) throw new Error('ใส่ชื่อพนักงานให้ครบ');
      if (!okPin(pin)) throw new Error('PIN ของ ' + name + ' ต้องเป็นตัวเลข 4-8 หลัก');
      if (seen[pin]) throw new Error('PIN ของ ' + name + ' ซ้ำกับคนอื่น ใช้เลขอื่น');
      seen[pin] = 1;
      return { id: old ? old.id : 's' + uid_().slice(1), name: name, pin: pin, on: x.on !== false };
    }));
  } else if (put.pin && s.staff.some(x => String(x.pin) === put.pin)) throw new Error('PIN นี้ซ้ำกับของพนักงาน ใช้เลขอื่น');
  withLock_(() => {
    const sh = sheet_('Settings'), have = sh.getDataRange().getValues().map(r => txt_(r[0]));
    Object.keys(put).forEach(k => { const i = have.indexOf(k); if (i > 0) sh.getRange(i + 1, 2).setValue(text_(put[k])); else sh.appendRow([k, text_(put[k])]); });
  });
  const now = getSettings_();
  let warn = '';
  if (put.mail !== undefined || (now.mail === 'on' && (put.mailHour !== undefined || put.tz !== undefined))) {
    try { syncMail_(now); } catch (e) { warn = 'บันทึกแล้ว แต่ยังตั้งเวลาส่งอีเมลไม่ได้ เปิด Apps Script กด Run ที่ setup แล้วอนุญาตสิทธิ์ก่อน'; }
  }
  const me = users_(now)[0];
  return Object.assign({ warn: warn, key: put.pin ? newKey_(me) : '' }, { settings: settingsOut_(now, 'owner'), url: now.webUrl || ScriptApp.getService().getUrl(), weakPin: now.pin === DEFAULTS.pin });
}
function newKey_(u) { const exp = Date.now() + SESSION_DAYS * 86400000; return u.id + '.' + exp + '.' + sign_(u.id + '|' + u.pin + '|' + exp); }

/* ---------- อีเมลสรุปยอดทุกคืน ---------- */
function syncMail_(s) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'nightlySummary').forEach(t => ScriptApp.deleteTrigger(t));
  if (s.mail === 'on') ScriptApp.newTrigger('nightlySummary').timeBased().everyDays(1).atHour(s.mailHour).inTimezone(s.tz).create();
}
// ตัวตั้งเวลาของ Google เป็นคนเรียก ถ้าไม่ได้มาจากตัวตั้งเวลาจริงจะไม่ทำอะไร
function nightlySummary(e) {
  const id = e && e.triggerUid;
  if (!id || !ScriptApp.getProjectTriggers().some(t => t.getUniqueId() === String(id))) return;
  const s = getSettings_();
  if (s.mail === 'on' && s.mailTo) sendSummary_(s, s.mailHour < 5 ? dk_(Date.now() - 86400000) : dk_(Date.now()));
}
function staffTestMail(key) {
  const u = auth_(key, true);
  if (!u.s.mailTo) throw new Error('ใส่อีเมลแล้วกดบันทึกก่อน');
  try { sendSummary_(u.s, dk_(Date.now())); }
  catch (e) { throw new Error('ส่งไม่สำเร็จ เปิด Apps Script กด Run ที่ setup แล้วอนุญาตสิทธิ์ส่งอีเมลก่อน'); }
  return u.s.mailTo;
}
function sendSummary_(s, date) {
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const baht = n => '฿' + String(r2_(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const menu = getMenu_(), yest = dk_(Date.parse(date + 'T12:00:00Z') - 86400000), rows = ordersSince_(yest), day = rows.filter(o => o.date === date);
  const r = sum_(day.filter(good_), menu), before = r2_(rows.filter(o => o.date === yest && good_(o)).reduce((a, o) => a + o.total, 0));
  const voids = day.filter(o => o.status === 'void'), unpaid = rows.filter(o => !o.paid && o.status !== 'void'), low = menu.filter(m => m.active && m.stock !== null && m.stock <= 3), d = drawer_(date);
  const tr = (a, b, bold) => '<tr><td style="padding:6px 0;color:#776A61">' + a + '</td><td style="padding:6px 0;text-align:right' + (bold ? ';font-weight:600' : '') + '">' + b + '</td></tr>';
  const box = (h, body) => body ? '<h3 style="margin:22px 0 4px;font-size:15px">' + h + '</h3><table style="width:100%;border-collapse:collapse;font-size:14px">' + body + '</table>' : '';
  const html = '<div style="font-family:system-ui,sans-serif;max-width:460px;margin:auto;color:#2A1B14">' +
    '<div style="background:#3B2519;color:#FFF8F0;border-radius:14px;padding:20px 22px"><div style="font-size:14px;opacity:.75">' + esc(s.shop) + ' ' + date + '</div>' +
    '<div style="font-size:34px;font-weight:600">' + baht(r.total) + '</div><div style="font-size:14px;opacity:.85">' + r.count + ' บิล เฉลี่ย ' + baht(r.count ? Math.round(r.total / r.count) : 0) +
    (before ? ' เมื่อวาน ' + baht(before) : '') + '</div></div>' +
    box('รับเงิน', Object.keys(PAY_NAMES).filter(k => r.byPay[k]).map(k => tr(PAY_NAMES[k], baht(r.byPay[k]))).join('') + (r.profit !== null ? tr('กำไรขั้นต้น (เมนูที่ใส่ต้นทุน)', baht(r.profit), 1) : '') + tr('เงินสดที่ควรอยู่ในลิ้นชัก', baht(d.expected), 1)) +
    box('ขายดี', r.top.slice(0, 5).map(t => tr(esc(t.name), t.q + ' ' + '(' + baht(t.v) + ')')).join('')) +
    box('ต้องดู', (unpaid.length ? tr('ค้างชำระ ' + unpaid.length + ' บิล', baht(unpaid.reduce((a, o) => a + o.total, 0)), 1) : '') +
      voids.map(o => tr('ยกเลิก #' + o.no + ' ' + esc(o.voidBy), baht(o.total))).join('') + low.map(m => tr(esc(m.name), m.stock ? 'เหลือ ' + m.stock : 'หมด')).join('')) +
    '<p style="font-size:12px;color:#776A61;margin-top:24px">ปิดอีเมลนี้ได้ที่ POS หน้าตั้งค่า</p></div>';
  MailApp.sendEmail({ to: s.mailTo, subject: s.shop + ' ยอดขาย ' + date + ' ' + baht(r.total), htmlBody: html, name: 'Cafe POS' });
}

/* ---------- ฝั่งลูกค้า (ไม่ต้องล็อกอิน) ---------- */
function open_() { const s = getSettings_(); if (s.tableOrdering !== 'on') throw new Error('ร้านปิดรับออเดอร์จากโต๊ะชั่วคราว สั่งที่เคาน์เตอร์ได้เลยค่ะ'); return s; }
function publicMenu() {
  const s = getSettings_();
  if (s.tableOrdering !== 'on') return { closed: true, shop: s.shop };
  return {
    shop: s.shop, addr: s.addr, cats: s.cats, promptpay: s.promptpay, vatMode: s.vatMode, vatRate: s.vatRate, tz: s.tz, opts: s.opts,
    types: s.channels.filter(c => c === s.channels[0] || c === 'กลับบ้าน').slice(0, 2),
    menu: getMenu_().filter(m => m.active).map(m => ({ id: m.id, cat: m.cat, name: m.name, price: m.price, drink: m.drink, milk: m.milk, temps: m.temps, tag: m.tag, desc: m.desc, img: m.img, soldout: m.stock !== null && m.stock <= 0, left: m.stock })),
  };
}
function publicOut_(o) {
  return { id: o.id, no: o.no, table: o.table, note: o.note, type: o.type, items: o.items.map(x => ({ name: x.name, unit: x.unit, qty: x.qty, mods: x.mods })),
    sub: o.sub, disc: o.disc, vat: o.vat, total: o.total, status: o.status, paid: o.paid, slip: !!o.slip, ts: o.ts,
    why: o.status === 'void' ? o.voidBy.split(': ').slice(1).join(': ') : '' };
}
function publicPlaceOrder(table, items, note, type, cid) {
  open_();
  if (!cleanTable_(table)) throw new Error('ไม่พบเลขโต๊ะ สแกน QR ที่โต๊ะอีกครั้งนะคะ');
  return publicOut_(createOrder_('table', { table: table, items: items, note: note, type: type, cid: cid }).order);
}
// รหัสบิลเดาไม่ได้ เลยใช้เป็นตัวยืนยันว่าเป็นคนสั่งเอง
function mine_(ids) {
  ids = (Array.isArray(ids) ? ids : []).slice(0, 15).map(String);
  return ids.length ? readOrders_(400).filter(o => ids.indexOf(o.id) >= 0 && Date.now() - o.ts < 12 * 3600000) : [];
}
function publicOrderStatus(ids, rev) {
  const now = rev_();
  return rev && rev === now ? { same: true } : { rev: now, orders: mine_(ids).map(publicOut_) };
}
function publicCall(table, kind) {
  open_();
  table = cleanTable_(table);
  if (!table) throw new Error('ไม่พบเลขโต๊ะ สแกน QR ที่โต๊ะอีกครั้งนะคะ');
  kind = kind === 'bill' ? 'bill' : 'staff';
  return withLock_(() => {
    const l = getCalls_();
    if (l.some(c => c.table === table && c.kind === kind)) return true;
    if (l.length >= 30) throw new Error('ตอนนี้มีหลายโต๊ะเรียก รบกวนแจ้งที่เคาน์เตอร์นะคะ');
    l.push({ id: uid_(), table: table, kind: kind, ts: Date.now() });
    saveCalls_(l);
    return true;
  });
}
// สลิปเก็บเป็นไฟล์ส่วนตัวใน Drive ของเจ้าของร้าน ดูได้ผ่านหน้า POS เท่านั้น
function publicSlip(ids, dataUrl) {
  open_();
  const m = String(dataUrl || '').match(/^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/);
  if (!m) throw new Error('แนบได้เฉพาะไฟล์รูป');
  if (m[1].length > 1500000) throw new Error('รูปใหญ่เกินไป');
  const wait = () => mine_(ids).filter(o => !o.paid && o.status !== 'void'), first = wait()[0];
  if (!first) throw new Error('ไม่มีบิลที่รอชำระแล้วค่ะ');
  const c = CacheService.getScriptCache(), k = 'slip' + first.id, n = Number(c.get(k) || 0);
  if (n >= 3) throw new Error('แนบได้ไม่เกิน 3 ครั้ง แสดงสลิปให้พนักงานดูได้เลยค่ะ');
  const bytes = Utilities.base64Decode(m[1]);
  if (!(bytes[0] === -1 && bytes[1] === -40)) throw new Error('แนบได้เฉพาะไฟล์รูป');
  c.put(k, String(n + 1), 21600);
  const file = folder_(SLIP_FOLDER).createFile(Utilities.newBlob(bytes, 'image/jpeg', first.date + ' โต๊ะ ' + first.table + ' บิล ' + first.no + '.jpg'));
  return withLock_(() => wait().map(o => { o.slip = file.getId(); saveOrder_(o); return publicOut_(o); }));
}
function staffSlip(key, id) {
  auth_(key);
  const o = loadOrder_(id);
  if (!o.slip) throw new Error('บิลนี้ไม่มีสลิป');
  const b = DriveApp.getFileById(o.slip).getBlob();
  return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}
// จอเรียกคิวหน้าเคาน์เตอร์: โชว์แค่เลขคิวของคนที่มารับเอง (ไม่รวมออเดอร์ที่เสิร์ฟถึงโต๊ะ)
function publicBoard(rev) {
  const now = rev_();
  if (rev && rev === now) return { same: true };
  const l = readOrders_(200).filter(o => !o.table && Date.now() - o.ts < 12 * 3600000), pick = f => l.filter(f).map(o => o.no);
  return { rev: now, shop: getSettings_().shop, tz: tz_(), make: pick(o => o.status === 'wait' || o.status === 'make'), ready: pick(o => o.status === 'ready') };
}
