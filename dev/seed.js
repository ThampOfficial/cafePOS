/* ข้อมูลตัวอย่างของหน้าลองเล่น (ไม่ใช่ข้อมูลจริง) */
function __seed(tz) {
  const real = Date.now();
  prepareSheets_();
  const st = sheet_('Settings'), put = (k, v) => { const i = st.getDataRange().getValues().findIndex(r => r[0] === k); i > 0 ? st.getRange(i + 1, 2).setValue(text_(v)) : st.appendRow([k, text_(v)]); };
  const O = JSON.parse(JSON.stringify(OPT_DEFAULT)); O.top.list = [['ช็อต', 15], ['ไข่มุก', 10], ['วิปครีม', 15]];
  Object.entries({ shop: 'คาเฟ่ตัวอย่าง', addr: 'เปิด 7:00 - 18:00', promptpay: '0000000000', pin: '123456', channels: 'ทานที่ร้าน,กลับบ้าน,Grab', tz: tz, opts: JSON.stringify(O), tables: 8,
    staff: JSON.stringify([{ id: 's1', name: 'แนน', pin: '2222', on: true }, { id: 's2', name: 'โอ', pin: '3333', on: true }]) }).forEach(x => put(x[0], x[1]));
  TZ_ = '';
  const mn = sheet_('Menu'), costs = [14, 15, 22, 22, 26, 29, 33, 24, 17, 28, 14, 18, 21, 19, 16, 28, 38, 20, 18];
  costs.forEach((c, i) => mn.getRange(i + 2, 11).setValue(c));
  [[3, 9, 'นมสดเนื้อนุ่ม เมล็ดคั่วกลาง หอมช็อกโกแลต'], [3, 13, 'แนะนำ'], [7, 9, 'นมเย็นจัด ราดช็อตเข้มร้อน ๆ ด้านบน'], [10, 9, 'มัทฉะอูจิ ตีสดทุกแก้ว'], [10, 13, 'ขายดี'], [16, 9, 'อบใหม่ทุกเช้า ขอให้อุ่นได้'], [17, 13, 'ใหม่']].forEach(x => mn.getRange(x[0] + 1, x[1]).setValue(text_(x[2])));
  const menu = getMenu_(), s = getSettings_();
  let a = 20261224; const R = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = l => l[Math.floor(R() * l.length)], hour = Number(Utilities.formatDate(new Date(real), tz, 'H')), min = Number(Utilities.formatDate(new Date(real), tz, 'mm')), start = real - (hour * 60 + min) * 60000, sh = sheet_('Orders');
  let last = '';
  for (let d = 29; d >= 0; d--) {
    const day = start - d * 86400000, n = Math.round(20 + R() * 12 + (d % 7 < 2 ? 8 : 0) - d * .2), ts = [];
    for (let i = 0; i < n; i++) { const t = day + (7 + Math.pow(R(), .85) * 11) * 3600000; if (t < real - 40 * 60000) ts.push(Math.floor(t)); }
    ts.sort((x, y) => x - y).forEach((t, i) => {
      const lines = [], k = 1 + Math.floor(R() * R() * 4);
      for (let j = 0; j < k; j++) { const m = menu[Math.floor(Math.pow(R(), 1.35) * menu.length)], tl = m.temps.length ? m.temps : ['ร้อน', 'เย็น', 'เย็น', 'เย็น', 'ปั่น']; const l = line_(m, { sel: m.drink ? { temp: pick(tl), size: R() < .75 ? 'ปกติ' : 'ใหญ่', sweet: pick(['25%', '50%', '50%', '100%']), top: R() < .15 ? ['ไข่มุก'] : [] } : {} }, s.opts); l.qty = R() < .85 ? 1 : 2; lines.push(l); }
      const c = calc_(lines, { type: 'amt', v: R() < .06 ? 10 : 0 }, s), r = R(), pay = r < .46 ? 'qr' : r < .8 ? 'cash' : r < .93 ? 'transfer' : 'card', table = R() < .3 ? String(1 + Math.floor(R() * 8)) : '', got = Math.ceil(c.total / 100) * 100, bad = R() < .012;
      last = dk_(t);
      sh.appendRow(orderToRow_({ id: 'd' + d + 'x' + i, date: last, no: i + 1, ts: t, source: table ? 'table' : 'pos', table: table, note: '', items: lines, sub: c.sub, disc: c.disc, vat: c.vat, total: c.total, pay: pay, paid: true, received: pay === 'cash' ? got : null, change: pay === 'cash' ? got - c.total : null, status: bad ? 'void' : 'done', member: '', ptsUsed: 0, ptsEarned: 0, type: table ? 'ทานที่ร้าน' : pick(['ทานที่ร้าน', 'กลับบ้าน', 'กลับบ้าน', 'Grab']), by: pick(['แนน', 'แนน', 'โอ']), paidAt: t, grp: '', slip: '', voidBy: bad ? 'แนน: กดผิด' : '' }));
      PropertiesService.getScriptProperties().setProperty('seq', last + ':' + (i + 1));
    });
  }
  // คิวที่กำลังเดินอยู่ตอนนี้
  const back = (o, m) => { const x = loadOrder_(o.id); x.ts = real - m * 60000; if (x.paidAt) x.paidAt = x.ts; saveOrder_(x); return x; }, boss = { name: 'แนน', role: 'staff' };
  const q = (id, qty, sel, memo) => ({ id: id, qty: qty, sel: sel, memo: memo });
  const live = [
    ['ready', 16, 'pos', { items: [q('m10', 1, { temp: 'เย็น' }), q('m18', 2)], type: 'กลับบ้าน', pay: 'qr' }],
    ['make', 12, 'table', { table: '4', items: [q('m9', 2, { temp: 'เย็น', top: ['ไข่มุก'] }), q('m17', 1)] }],
    ['make', 7, 'pos', { items: [q('m2', 1, { temp: 'ร้อน', sweet: '0%' })], type: 'กลับบ้าน', pay: 'qr' }],
    ['wait', 5, 'pos', { items: [q('m3', 2, { temp: 'เย็น', size: 'ใหญ่', sweet: '25%', milk: 'นมโอ๊ต' }), q('m16', 1, {}, 'อุ่นร้อน')], note: 'คุณมด', type: 'กลับบ้าน', pay: 'cash', received: 500 }],
    ['wait', 3, 'table', { table: '4', items: [q('m3', 1, { temp: 'ร้อน' })] }],
    ['new', 1, 'table', { table: '2', items: [q('m7', 1), q('m11', 1, { temp: 'เย็น', sweet: '25%' })], note: 'ขอน้ำเปล่าด้วย' }]];
  live.forEach(x => { const o = back(createOrder_(x[2], x[3], x[2] === 'pos' ? boss : null).order, x[1]); o.status = x[0]; saveOrder_(o); });
  createMember('0000000001', 'คุณมด', 14, 1840, 23); createMember('0000000002', 'พี่ต้น', 6, 720, 9);
  function createMember(phone, name, points, spent, visits) { writeMember_({ phone: phone, name: name, points: points, spent: spent, visits: visits, joined: last, last: last }); }
  const cash = lazySheet_('Cash', CASH_COLS, ['A']), td = dk_(real); cash.appendRow([text_(td), start + 6.9 * 3600000, 'float', 1500, '', text_('แนน')]); cash.appendRow([text_(td), Math.min(real - 60000, start + 9.5 * 3600000), 'out', 120, text_('ซื้อน้ำแข็ง'), text_('แนน')]);
}
