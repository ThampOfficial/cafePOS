/**
 * Cafe POS + สั่งจากโต๊ะ (Google Apps Script + Google Sheet)
 * - หน้า POS พนักงาน:  <URL เว็บแอป>
 * - หน้าสั่งของลูกค้า:  <URL เว็บแอป>?t=5   (5 = เลขโต๊ะ)
 * ข้อมูลทั้งหมดอยู่ในชีต Settings / Menu / Orders ของไฟล์ Google Sheet นี้
 */

const TZ = 'Asia/Bangkok';
const ORD_COLS = ['id','date','no','ts','source','table','note','items','sub','disc','vat','total','pay','paid','received','change','status','member','ptsUsed','ptsEarned'];
const MEM_COLS = ['phone','name','points','spent','visits','joined','last'];
const CLOSE_COLS = ['date','closedAt','bills','total','cash','qr','card','transfer','counted','diff','unpaid','voids','note'];
const MENU_COLS = ['id','cat','name','price','drink','milk','stock','active','desc','img'];
const IMG_FOLDER = 'Cafe POS รูปเมนู';
const OPT = {
  temp:  [['ร้อน',0],['เย็น',5],['ปั่น',10]],
  size:  [['ปกติ',0],['ใหญ่',15]],
  sweet: [['0%',0],['25%',0],['50%',0],['100%',0]],
  milk:  [['นมวัว',0],['นมโอ๊ต',15],['นมอัลมอนด์',15]],
};
const SHOT_PRICE = 15;
const DEFAULT_SETTINGS = {
  shop: 'ร้านกาแฟของฉัน', addr: '', footer: 'ขอบคุณที่แวะมานะคะ',
  vatMode: 'none', vatRate: 7, promptpay: '', cats: 'กาแฟ,ชา,อื่นๆ,เบเกอรี่',
  tableOrdering: 'on', tables: 10, pin: '1234', webUrl: '',
  loyalty: 'on', ptEvery: 50, ptRedeem: 10, ptValue: 50
};
const ACTIVE = ['new','wait','make','ready'];

/* ---------- Web app ---------- */
function doGet(e) {
  ensureSetup_();
  ensureMenuCols_();
  const s = getSettings_();
  const isTable = e && e.parameter && e.parameter.t;
  const isKds = !isTable && e && e.parameter && e.parameter.view === 'kds';
  return HtmlService.createHtmlOutputFromFile(isTable ? 'Order' : isKds ? 'Kitchen' : 'Index')
    .setTitle(isTable ? s.shop + ' · สั่งจากโต๊ะ' : isKds ? s.shop + ' · จอครัว' : s.shop + ' · POS')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/* ---------- Setup ---------- */
function setup() { ensureSetup_(true); }

function ensureSetup_(force) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!force && ss.getSheetByName('Menu') && ss.getSheetByName('Orders') && ss.getSheetByName('Settings')) return;
  let sh = ss.getSheetByName('Settings');
  if (!sh) {
    sh = ss.insertSheet('Settings');
    sh.getRange(1, 1, 1, 2).setValues([['key', 'value']]).setFontWeight('bold');
    const rows = Object.keys(DEFAULT_SETTINGS).map(k => [k, DEFAULT_SETTINGS[k]]);
    sh.getRange(2, 1, rows.length, 2).setValues(rows);
    sh.getRange('B:B').setNumberFormat('@');
  }
  sh = ss.getSheetByName('Menu');
  if (!sh) {
    sh = ss.insertSheet('Menu');
    sh.getRange(1, 1, 1, MENU_COLS.length).setValues([MENU_COLS]).setFontWeight('bold');
    const seed = [
      ['กาแฟ','เอสเปรสโซ',50,true,false,''],['กาแฟ','อเมริกาโน่',55,true,false,''],['กาแฟ','ลาเต้',65,true,true,''],
      ['กาแฟ','คาปูชิโน่',65,true,true,''],['กาแฟ','มอคค่า',70,true,true,''],['กาแฟ','คาราเมลมัคคิอาโต้',75,true,true,''],
      ['กาแฟ','เดอร์ตี้',85,true,true,''],['กาแฟ','โคลด์บรูว์',80,true,false,''],
      ['ชา','ชาไทย',55,true,true,''],['ชา','มัทฉะลาเต้',75,true,true,''],['ชา','ชามะนาว',50,true,false,''],['ชา','ชาพีช',60,true,false,''],
      ['อื่นๆ','โกโก้',60,true,true,''],['อื่นๆ','นมสดคาราเมล',55,true,true,''],['อื่นๆ','น้ำผึ้งมะนาวโซดา',60,true,false,''],
      ['เบเกอรี่','ครัวซองต์เนยสด',65,false,false,12],['เบเกอรี่','บานอฟฟี่',85,false,false,6],
      ['เบเกอรี่','บราวนี่',55,false,false,10],['เบเกอรี่','ขนมปังกล้วยหอม',50,false,false,8],
    ].map((r, i) => ['m' + (i + 1), r[0], r[1], r[2], r[3], r[4], r[5], true, '', '']);
    sh.getRange(2, 1, seed.length, MENU_COLS.length).setValues(seed);
    sh.setFrozenRows(1);
  }
  sh = ss.getSheetByName('Orders');
  if (!sh) {
    sh = ss.insertSheet('Orders');
    sh.getRange(1, 1, 1, ORD_COLS.length).setValues([ORD_COLS]).setFontWeight('bold');
    sh.getRange('A:H').setNumberFormat('@');
    sh.setFrozenRows(1);
  }
}

// ชีต Menu ที่สร้างก่อนมีรูปและคำอธิบาย: เติมหัวคอลัมน์ desc / img ให้
function ensureMenuCols_() {
  const sh = sheet_('Menu');
  if (!sh) return;
  const h = sh.getRange(1, 1, 1, MENU_COLS.length).getValues()[0];
  if (h[8] !== 'desc' || h[9] !== 'img') sh.getRange(1, 9, 1, 2).setValues([['desc', 'img']]).setFontWeight('bold');
  const osh = sheet_('Orders');
  if (osh && osh.getRange(1, 18).getValue() !== 'member') {
    osh.getRange(1, 18, 1, 3).setValues([['member', 'ptsUsed', 'ptsEarned']]).setFontWeight('bold');
    osh.getRange('R:R').setNumberFormat('@');
  }
}
function ensureSheet_(name, cols, textCols) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    (textCols || []).forEach(c => sh.getRange(c + ':' + c).setNumberFormat('@'));
    sh.setFrozenRows(1);
  }
  return sh;
}

/* ---------- Helpers ---------- */
function sheet_(name) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name); }
function dk_(ts) { return Utilities.formatDate(new Date(ts), TZ, 'yyyy-MM-dd'); }
function r2_(n) { return Math.round(n * 100) / 100; }
function uid_() { return 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function getSettings_() {
  const vals = sheet_('Settings').getDataRange().getValues().slice(1);
  const s = Object.assign({}, DEFAULT_SETTINGS);
  vals.forEach(r => { if (r[0] !== '') s[r[0]] = r[1]; });
  s.vatRate = Number(s.vatRate) || 0;
  s.tables = Math.max(1, Math.min(200, Number(s.tables) || 10));
  s.cats = String(s.cats || '').split(',').map(x => x.trim()).filter(Boolean);
  s.pin = String(s.pin);
  s.promptpay = String(s.promptpay || '');
  s.ptEvery = Math.max(1, Number(s.ptEvery) || 50);
  s.ptRedeem = Math.max(1, Math.floor(Number(s.ptRedeem) || 10));
  s.ptValue = Math.max(0, Number(s.ptValue) || 0);
  return s;
}
function publicSettings_(s) {
  const o = Object.assign({}, s); delete o.pin; return o;
}
function checkPin_(pin) {
  if (String(pin) !== getSettings_().pin) throw new Error('PIN ไม่ถูกต้อง');
}

function getMenu_() {
  const sh = sheet_('Menu');
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, MENU_COLS.length).getValues()
    .filter(r => r[0] !== '')
    .map((r, i) => ({
      id: String(r[0]), cat: String(r[1]), name: String(r[2]), price: Number(r[3]) || 0,
      drink: r[4] === true || String(r[4]).toUpperCase() === 'TRUE',
      milk: r[5] === true || String(r[5]).toUpperCase() === 'TRUE',
      stock: r[6] === '' || r[6] === null ? null : Number(r[6]),
      active: !(r[7] === false || String(r[7]).toUpperCase() === 'FALSE'),
      desc: String(r[8] || ''), img: String(r[9] || ''),
      _row: i + 2,
    }));
}
function cleanMenu_(m) { return m.map(x => { const o = Object.assign({}, x); delete o._row; return o; }); }

function rowToOrder_(r) {
  const o = {};
  ORD_COLS.forEach((k, i) => o[k] = r[i]);
  o.no = Number(o.no); o.ts = Number(o.ts);
  ['sub','disc','vat','total','received','change'].forEach(k => o[k] = o[k] === '' ? null : Number(o[k]));
  o.member = o.member === undefined || o.member === null ? '' : String(o.member);
  o.ptsUsed = Number(o.ptsUsed) || 0; o.ptsEarned = Number(o.ptsEarned) || 0;
  o.paid = o.paid === true || String(o.paid).toUpperCase() === 'TRUE';
  try { o.items = JSON.parse(o.items || '[]'); } catch (e) { o.items = []; }
  o.date = String(o.date);
  return o;
}
function orderToRow_(o) {
  return ORD_COLS.map(k => k === 'items' ? JSON.stringify(o.items)
    : k === 'member' ? (o.member ? "'" + o.member : '')
    : (o[k] === null || o[k] === undefined ? '' : o[k]));
}
function findRow_(id) {
  const sh = sheet_('Orders');
  const cell = sh.getRange('A:A').createTextFinder(String(id)).matchEntireCell(true).findNext();
  return cell ? cell.getRow() : 0;
}
function readOrders_(lastN) {
  const sh = sheet_('Orders');
  const last = sh.getLastRow();
  if (last < 2) return [];
  const start = lastN ? Math.max(2, last - lastN + 1) : 2;
  return sh.getRange(start, 1, last - start + 1, ORD_COLS.length).getValues().filter(r => r[0] !== '').map(rowToOrder_);
}

/* ---------- Pricing (single source of truth) ---------- */
function priceLine_(m, sel) {
  if (!m.drink) return { unit: m.price, mods: '' };
  sel = sel || {};
  const pick = (k, d) => { const i = Math.floor(Number(sel[k])); return OPT[k][i] ? i : d; };
  const t = pick('temp', 1), z = pick('size', 0), w = pick('sweet', 2), k = m.milk ? pick('milk', 0) : -1;
  const shot = !!sel.shot;
  const unit = m.price + OPT.temp[t][1] + OPT.size[z][1] + (k >= 0 ? OPT.milk[k][1] : 0) + (shot ? SHOT_PRICE : 0);
  const mods = [OPT.temp[t][0], OPT.size[z][0], 'หวาน ' + OPT.sweet[w][0], k >= 0 ? OPT.milk[k][0] : null, shot ? '+ช็อต' : null]
    .filter(Boolean).join(' · ');
  return { unit: unit, mods: mods };
}
function calc_(lines, disc, s) {
  const sub = lines.reduce((a, x) => a + x.unit * x.qty, 0);
  disc = disc || {};
  let d = disc.type === 'pct' ? sub * (Number(disc.v) || 0) / 100 : (Number(disc.v) || 0);
  d = Math.min(Math.max(d, 0), sub);
  const after = sub - d;
  let vat = 0, total = after;
  if (s.vatMode === 'excl') { vat = after * s.vatRate / 100; total = after + vat; }
  else if (s.vatMode === 'incl') { vat = after * s.vatRate / (100 + s.vatRate); }
  return { sub: r2_(sub), disc: r2_(d), vat: r2_(vat), total: r2_(total) };
}

/* ---------- Create order ---------- */
function createOrder_(source, p) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const s = getSettings_();
    const menu = getMenu_();
    const byId = {}; menu.forEach(m => byId[m.id] = m);
    if (!Array.isArray(p.items) || !p.items.length) throw new Error('ยังไม่มีรายการในออเดอร์');
    if (p.items.length > 40) throw new Error('รายการมากเกินไป');
    const lines = [], need = {};
    p.items.forEach(it => {
      const m = byId[it.id];
      if (!m || !m.active) throw new Error('มีเมนูที่ไม่เปิดขายแล้ว กรุณาโหลดเมนูใหม่');
      const qty = Math.floor(Number(it.qty));
      if (!(qty >= 1 && qty <= 50)) throw new Error('จำนวนไม่ถูกต้อง');
      const pl = priceLine_(m, it.sel);
      const ex = lines.find(x => x.id === m.id && x.mods === pl.mods);
      if (ex) ex.qty += qty; else lines.push({ id: m.id, name: m.name, unit: pl.unit, qty: qty, mods: pl.mods });
      need[m.id] = (need[m.id] || 0) + qty;
    });
    Object.keys(need).forEach(id => {
      const m = byId[id];
      if (m.stock !== null && need[id] > m.stock) throw new Error(m.name + ' เหลือแค่ ' + m.stock);
    });
    const c = calc_(lines, source === 'pos' ? p.disc : null, s);
    const ts = Date.now(), date = dk_(ts);
    const props = PropertiesService.getScriptProperties();
    const no = Number(props.getProperty('seq_' + date) || 0) + 1;
    props.setProperty('seq_' + date, String(no));
    const o = {
      id: uid_(), date: date, no: no, ts: ts, source: source,
      table: String(p.table || '').replace(/[^0-9A-Za-z฀-๿ -]/g, '').slice(0, 12),
      note: String(p.note || '').slice(0, 120), items: lines,
      sub: c.sub, disc: c.disc, vat: c.vat, total: c.total,
      pay: '', paid: false, received: null, change: null,
      status: source === 'table' ? 'new' : 'wait',
    };
    if (source === 'pos') finishPay_(o, s, p.pay, p.received, p.member, p.redeem);
    // ตัดสต็อกหลังเก็บเงินผ่านแล้ว ถ้าเก็บเงินไม่ผ่านสต็อกจะไม่ถูกตัด
    const msh = sheet_('Menu');
    Object.keys(need).forEach(id => {
      const m = byId[id];
      if (m.stock !== null) msh.getRange(m._row, 7).setValue(m.stock - need[id]);
    });
    sheet_('Orders').appendRow(orderToRow_(o));
    return o;
  } finally { lock.releaseLock(); }
}
/* ---------- สะสมแต้ม ---------- */
function cleanPhone_(p) { return String(p || '').replace(/\D/g, '').slice(0, 15); }
function memberRow_(phone) {
  const sh = ensureSheet_('Members', MEM_COLS, ['A']);
  if (sh.getLastRow() < 2) return null;
  const cell = sh.getRange('A2:A').createTextFinder(phone).matchEntireCell(true).findNext();
  if (!cell) return null;
  const r = sh.getRange(cell.getRow(), 1, 1, MEM_COLS.length).getValues()[0];
  return { row: cell.getRow(), phone: String(r[0]), name: String(r[1]), points: Number(r[2]) || 0, spent: Number(r[3]) || 0,
           visits: Number(r[4]) || 0, joined: String(r[5]), last: String(r[6]) };
}
function memberOut_(m) { if (!m) return null; const o = Object.assign({}, m); delete o.row; return o; }
function writeMember_(m) {
  const sh = ensureSheet_('Members', MEM_COLS, ['A']);
  const row = ["'" + m.phone, m.name, m.points, r2_(m.spent), m.visits, m.joined, m.last];
  if (m.row) sh.getRange(m.row, 1, 1, MEM_COLS.length).setValues([row]); else sh.appendRow(row);
}
// ใช้แต้มเป็นส่วนลด แล้วบวกแต้มจากยอดที่จ่ายจริง เรียกเฉพาะตอนเก็บเงิน
function finishPay_(o, s, pay, received, member, redeem) {
  const phone = cleanPhone_(member);
  let m = null;
  if (phone && s.loyalty === 'on') {
    m = memberRow_(phone);
    if (!m) throw new Error('ไม่พบสมาชิกเบอร์นี้');
    if (redeem) {
      if (m.points < s.ptRedeem) throw new Error('แต้มไม่พอ (มี ' + m.points + ' ต้องใช้ ' + s.ptRedeem + ')');
      const c = calc_(o.items, { type: 'amt', v: (o.disc || 0) + s.ptValue }, s);
      o.sub = c.sub; o.disc = c.disc; o.vat = c.vat; o.total = c.total; o.ptsUsed = s.ptRedeem;
    }
  }
  applyPay_(o, pay, received);
  if (m) {
    o.member = phone;
    o.ptsEarned = Math.floor(o.total / s.ptEvery);
    m.points = m.points - (o.ptsUsed || 0) + o.ptsEarned;
    m.spent += o.total; m.visits += 1; m.last = dk_(Date.now());
    writeMember_(m);
  }
}
function staffMember(pin, phone) {
  checkPin_(pin);
  return memberOut_(memberRow_(cleanPhone_(phone)));
}
function staffSaveMember(pin, p) {
  checkPin_(pin);
  const phone = cleanPhone_(p.phone);
  if (phone.length < 9) throw new Error('เบอร์โทรไม่ถูกต้อง');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const m = memberRow_(phone) || { phone: phone, name: '', points: 0, spent: 0, visits: 0, joined: dk_(Date.now()), last: '' };
    m.name = String(p.name || m.name || '').trim().slice(0, 60);
    writeMember_(m);
    return memberOut_(memberRow_(phone));
  } finally { lock.releaseLock(); }
}

/* ---------- ปิดยอดรายวัน ---------- */
function daySummary_(date) {
  const all = readOrders_().filter(o => o.date === date);
  const paid = all.filter(o => o.status !== 'void' && o.paid);
  const r = { date: date, bills: paid.length, total: 0, cash: 0, qr: 0, card: 0, transfer: 0,
              unpaid: all.filter(o => o.status !== 'void' && !o.paid).length, voids: all.filter(o => o.status === 'void').length };
  paid.forEach(o => { r.total += o.total; if (r[o.pay] !== undefined) r[o.pay] += o.total; });
  ['total','cash','qr','card','transfer'].forEach(k => r[k] = r2_(r[k]));
  return r;
}
function staffCloseInfo(pin, date) {
  checkPin_(pin);
  date = String(date || dk_(Date.now()));
  const sh = ensureSheet_('Closes', CLOSE_COLS, ['A']);
  const prev = sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, CLOSE_COLS.length).getValues()
    .filter(r => String(r[0]) === date).map(r => { const o = {}; CLOSE_COLS.forEach((k, i) => o[k] = r[i] instanceof Date ? r[i].getTime() : r[i]); return o; });
  return { summary: daySummary_(date), closes: prev };
}
function staffCloseDay(pin, date, counted, note) {
  checkPin_(pin);
  date = String(date || dk_(Date.now()));
  const c = Number(counted);
  if (!(c >= 0)) throw new Error('ใส่ยอดเงินสดที่นับได้');
  const r = daySummary_(date);
  const row = ["'" + date, Date.now(), r.bills, r.total, r.cash, r.qr, r.card, r.transfer, r2_(c), r2_(c - r.cash), r.unpaid, r.voids, String(note || '').slice(0, 200)];
  ensureSheet_('Closes', CLOSE_COLS, ['A']).appendRow(row);
  return staffCloseInfo(pin, date);
}

function applyPay_(o, pay, received) {
  if (['cash','qr','card','transfer'].indexOf(pay) < 0) throw new Error('ช่องทางชำระไม่ถูกต้อง');
  o.pay = pay; o.paid = true;
  if (pay === 'cash') {
    const r = received === '' || received === null || received === undefined ? o.total : Number(received);
    if (!(r >= o.total)) throw new Error('รับเงินน้อยกว่ายอดสุทธิ');
    o.received = r2_(r); o.change = r2_(r - o.total);
  }
}
function updateOrder_(id, fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const row = findRow_(id);
    if (!row) throw new Error('ไม่พบบิลนี้');
    const sh = sheet_('Orders');
    const o = rowToOrder_(sh.getRange(row, 1, 1, ORD_COLS.length).getValues()[0]);
    fn(o);
    sh.getRange(row, 1, 1, ORD_COLS.length).setValues([orderToRow_(o)]);
    return o;
  } finally { lock.releaseLock(); }
}

/* ---------- Staff API (ต้องใช้ PIN) ---------- */
function staffInit(pin) {
  checkPin_(pin);
  const s = getSettings_();
  return { settings: publicSettings_(s), menu: cleanMenu_(getMenu_()), orders: liveOrders_(),
           url: s.webUrl || ScriptApp.getService().getUrl(), appUrl: ScriptApp.getService().getUrl(), opt: OPT, shot: SHOT_PRICE };
}
function liveOrders_() {
  const today = dk_(Date.now());
  return readOrders_(500).filter(o => o.date === today || (ACTIVE.indexOf(o.status) >= 0) || (!o.paid && o.status !== 'void'));
}
function staffPoll(pin) {
  checkPin_(pin);
  return { orders: liveOrders_(), menu: cleanMenu_(getMenu_()) };
}
function staffCreateOrder(pin, p) { checkPin_(pin); return createOrder_('pos', p); }
function staffSetStatus(pin, id, status) {
  checkPin_(pin);
  if (['new','wait','make','ready','done'].indexOf(status) < 0) throw new Error('สถานะไม่ถูกต้อง');
  return updateOrder_(id, o => { if (o.status === 'void') throw new Error('บิลนี้ถูกยกเลิกแล้ว'); o.status = status; });
}
function staffPay(pin, id, pay, received, member, redeem) {
  checkPin_(pin);
  const s = getSettings_();
  return updateOrder_(id, o => {
    if (o.status === 'void') throw new Error('บิลนี้ถูกยกเลิกแล้ว');
    if (o.paid) throw new Error('บิลนี้ชำระแล้ว');
    finishPay_(o, s, pay, received, member, redeem);
  });
}
function staffVoid(pin, id) {
  checkPin_(pin);
  const o = updateOrder_(id, x => { if (x.status === 'void') throw new Error('บิลนี้ถูกยกเลิกแล้ว'); x.status = 'void'; });
  const menu = getMenu_(), msh = sheet_('Menu');
  o.items.forEach(it => { const m = menu.find(x => x.id === it.id); if (m && m.stock !== null) { m.stock += it.qty; msh.getRange(m._row, 7).setValue(m.stock); } });
  if (o.member && o.paid) {
    const mm = memberRow_(o.member);
    if (mm) { mm.points = Math.max(0, mm.points + (o.ptsUsed || 0) - (o.ptsEarned || 0)); mm.spent = Math.max(0, mm.spent - o.total); mm.visits = Math.max(0, mm.visits - 1); writeMember_(mm); }
  }
  return o;
}
function staffHistory(pin, date) {
  checkPin_(pin);
  return readOrders_().filter(o => o.date === date);
}
function staffReport(pin, days) {
  checkPin_(pin);
  days = [1, 7, 30].indexOf(Number(days)) >= 0 ? Number(days) : 1;
  const keys = [];
  for (let i = days - 1; i >= 0; i--) keys.push(dk_(Date.now() - i * 86400000));
  const all = readOrders_().filter(o => keys.indexOf(o.date) >= 0);
  const os = all.filter(o => o.status !== 'void' && o.paid);
  const menu = getMenu_(), catOf = {}; menu.forEach(m => catOf[m.id] = m.cat);
  const r = { days: days, keys: keys, total: 0, count: os.length, voids: all.filter(o => o.status === 'void').length,
    unpaid: all.filter(o => o.status !== 'void' && !o.paid).length, disc: 0, cups: 0,
    byPay: {}, byCat: {}, bySource: { pos: 0, table: 0 }, top: {}, series: [] };
  os.forEach(o => {
    r.total += o.total; r.disc += o.disc; r.byPay[o.pay] = (r.byPay[o.pay] || 0) + o.total;
    r.bySource[o.source] = (r.bySource[o.source] || 0) + 1;
    o.items.forEach(x => {
      r.cups += x.qty;
      const c = catOf[x.id] || 'อื่นๆ'; r.byCat[c] = (r.byCat[c] || 0) + x.unit * x.qty;
      r.top[x.name] = r.top[x.name] || { q: 0, v: 0 }; r.top[x.name].q += x.qty; r.top[x.name].v += x.unit * x.qty;
    });
  });
  if (days === 1) {
    r.series = Array(13).fill(0);
    os.forEach(o => { const h = Number(Utilities.formatDate(new Date(o.ts), TZ, 'H')); if (h >= 7 && h <= 19) r.series[h - 7] += o.total; });
  } else {
    r.series = keys.map(k => os.filter(o => o.date === k).reduce((a, o) => a + o.total, 0));
  }
  r.top = Object.keys(r.top).map(k => ({ name: k, q: r.top[k].q, v: r.top[k].v })).sort((a, b) => b.q - a.q).slice(0, 10);
  r.total = r2_(r.total); r.disc = r2_(r.disc);
  return r;
}
function staffSaveMenuItem(pin, item) {
  checkPin_(pin);
  const name = String(item.name || '').trim();
  if (!name) throw new Error('ใส่ชื่อเมนู');
  const price = Number(item.price);
  if (!(price >= 0)) throw new Error('ราคาไม่ถูกต้อง');
  const stock = item.stock === null || item.stock === '' || item.stock === undefined ? '' : Math.max(0, Math.floor(Number(item.stock)));
  const sh = sheet_('Menu');
  const menu = getMenu_();
  const ex = item.id ? menu.find(m => m.id === item.id) : null;
  const img = String(item.img || '').trim();
  if (img && !/^https:\/\//.test(img)) throw new Error('ลิงก์รูปต้องขึ้นต้นด้วย https://');
  const row = [ex ? ex.id : 'm' + Date.now().toString(36), String(item.cat || ''), name, price, !!item.drink, !!item.milk, stock, item.active !== false,
               String(item.desc || '').trim().slice(0, 300), img];
  if (ex) sh.getRange(ex._row, 1, 1, MENU_COLS.length).setValues([row]); else sh.appendRow(row);
  return cleanMenu_(getMenu_());
}
// อัปโหลดรูปเมนูไปเก็บใน Google Drive (โฟลเดอร์ "Cafe POS รูปเมนู") แล้วคืนลิงก์รูป
function staffUploadImage(pin, dataUrl, name) {
  checkPin_(pin);
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!m) throw new Error('ไฟล์รูปไม่ถูกต้อง');
  const bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > 3 * 1024 * 1024) throw new Error('รูปใหญ่เกิน 3 MB');
  const it = DriveApp.getFoldersByName(IMG_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(IMG_FOLDER);
  const file = folder.createFile(Utilities.newBlob(bytes, m[1], String(name || 'menu').slice(0, 60)));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w800';
}
function staffDeleteMenuItem(pin, id) {
  checkPin_(pin);
  const m = getMenu_().find(x => x.id === id);
  if (m) sheet_('Menu').deleteRow(m._row);
  return cleanMenu_(getMenu_());
}
function staffAdjustStock(pin, id, delta) {
  checkPin_(pin);
  const m = getMenu_().find(x => x.id === id);
  if (!m || m.stock === null) throw new Error('เมนูนี้ไม่ได้นับสต็อก');
  sheet_('Menu').getRange(m._row, 7).setValue(Math.max(0, m.stock + Number(delta)));
  return cleanMenu_(getMenu_());
}
function staffSaveSettings(pin, ns) {
  checkPin_(pin);
  const sh = sheet_('Settings');
  const vals = sh.getDataRange().getValues();
  const allowed = ['shop','addr','footer','vatMode','vatRate','promptpay','cats','tableOrdering','tables','webUrl','pin','loyalty','ptEvery','ptRedeem','ptValue'];
  allowed.forEach(k => {
    if (ns[k] === undefined) return;
    let v = ns[k];
    if (k === 'cats' && Array.isArray(v)) v = v.join(',');
    if (k === 'pin') { v = String(v).trim(); if (!/^\d{4,8}$/.test(v)) throw new Error('PIN ต้องเป็นตัวเลข 4-8 หลัก'); }
    const i = vals.findIndex(r => r[0] === k);
    if (i >= 0) sh.getRange(i + 1, 2).setValue(String(v)); else sh.appendRow([k, String(v)]);
  });
  const s = getSettings_();
  return { settings: publicSettings_(s), url: s.webUrl || ScriptApp.getService().getUrl() };
}

/* ---------- Public API (ลูกค้า ไม่ต้องล็อกอิน) ---------- */
function publicMenu() {
  const s = getSettings_();
  if (s.tableOrdering !== 'on') return { closed: true, shop: s.shop };
  return {
    shop: s.shop, addr: s.addr, cats: s.cats, promptpay: s.promptpay, vatMode: s.vatMode, vatRate: s.vatRate,
    opt: OPT, shot: SHOT_PRICE,
    menu: getMenu_().filter(m => m.active).map(m => ({ id: m.id, cat: m.cat, name: m.name, price: m.price, drink: m.drink, milk: m.milk, desc: m.desc, img: m.img, soldout: m.stock !== null && m.stock <= 0, left: m.stock })),
  };
}
function publicPlaceOrder(table, items, note) {
  const s = getSettings_();
  if (s.tableOrdering !== 'on') throw new Error('ร้านปิดรับออเดอร์จากโต๊ะชั่วคราว');
  if (!String(table || '').trim()) throw new Error('ไม่พบเลขโต๊ะ กรุณาสแกน QR ที่โต๊ะอีกครั้ง');
  const o = createOrder_('table', { table: table, items: items, note: note });
  return { id: o.id, no: o.no, table: o.table, items: o.items, sub: o.sub, vat: o.vat, total: o.total, status: o.status, paid: o.paid, ts: o.ts };
}
function publicOrderStatus(ids) {
  if (!Array.isArray(ids)) return [];
  ids = ids.slice(0, 15).map(String);
  const today = dk_(Date.now() - 12 * 3600000);
  return readOrders_(500).filter(o => ids.indexOf(o.id) >= 0 && o.date >= today)
    .map(o => ({ id: o.id, no: o.no, table: o.table, items: o.items, total: o.total, vat: o.vat, status: o.status, paid: o.paid, ts: o.ts }));
}
