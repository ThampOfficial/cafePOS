// เทสต์ฝั่งเซิร์ฟเวอร์ของ Cafe POS V4 บนตัวจำลอง Google ที่เลียนแบบนิสัยจริง
const load = require('./env.js'), fs = require('fs'), assert = require('assert'), DIR = __dirname + '/../apps-script/';
const SRC = fs.readFileSync(DIR + 'Code.gs', 'utf8');
let n = 0, bad = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { bad++; console.log('FAIL', name, '\n     ', (e.stack || e).split('\n').slice(0, 4).join('\n      ')); } };
const eq = assert.deepStrictEqual, throws = (f, re) => assert.throws(f, re);
const fresh = o => { const e = load(SRC, o); e.run('doGet({parameter:{}})'); e.key = e.call('staffLogin', '1234').key; return e; };
const live = o => { const e = load(SRC, o); load.liveV2(e); e.run('doGet({parameter:{}})'); e.key = e.call('staffLogin', '1234').key; return e; };
const sell = (e, items, p) => e.call('staffCreateOrder', e.key, Object.assign({ items, disc: { type: 'amt', v: 0 }, pay: 'cash' }, p));
const L = (id, qty, sel, memo) => ({ id, qty, sel, memo });
const mins = 60000;

for (const literalApos of [false, true]) { const O = { literalApos }, tag = literalApos ? ' [เก็บ \' ตรง ๆ]' : '';
  t('อัปเกรดจาก V2 จริง: เติมคอลัมน์ ข้อมูลเดิมอยู่ครบ' + tag, () => {
    const e = live(O), od = e.gas.sheets.Orders, mn = e.gas.sheets.Menu;
    eq(od.cells[0].map(c => c.v).length, 26); eq(od._get(1, 26), 'voidBy'); eq(mn._get(1, 13), 'tag');
    const h = e.call('staffHistory', e.key, '2026-12-10');
    eq(h.length, 1); eq(h[0].total, 70); eq(h[0].date, '2026-12-10'); eq(h[0].paid, true);
    const i = e.call('staffInit', e.key);
    eq(i.settings.shop, 'ร้านทดสอบ'); eq(i.settings.promptpay, '0812345678'); eq(i.url, 'https://thampofficial.github.io/cafePOS/order.html'); eq(i.weakPin, true);
    eq(i.menu.length, 6); eq(i.menu.find(m => m.id === 'm3').desc, 'นมหอม');
  });
  t('บิลจาก V2 ที่ถูกเขียนทับเป็นข้อความวันที่ยาว ๆ ก็ยังอ่านได้' + tag, () => {
    const e = live(O); e.gas.sheets.Orders.cells[1][1] = { v: 'Thu Dec 10 2026 00:00:00 GMT-0700 (Mountain Standard Time)', fmt: '' };
    eq(e.call('staffHistory', e.key, '2026-12-10').length, 1);
  });
  t('ขายแล้วขึ้นในประวัติ รายงาน และปิดยอดทันที' + tag, () => {
    const e = live(O), r = sell(e, [L('m3', 2, { temp: 'เย็น', size: 'ใหญ่', sweet: '50%', milk: 'นมโอ๊ต', top: ['ช็อต'] }), L('m16', 1)], { received: 500 });
    eq(r.order.total, (65 + 5 + 15 + 15 + 15) * 2 + 65); eq(r.order.change, 500 - r.order.total); eq(r.order.no, 1);
    eq(r.order.items[0].mods, 'เย็น · ใหญ่ · หวาน 50% · นมโอ๊ต · +ช็อต');
    const today = e.call('staffPoll', e.key).today; eq(today, '2026-12-25');
    eq(e.call('staffHistory', e.key, today).length, 1);
    eq(e.call('staffReport', e.key, 1).total, r.order.total);
    eq(e.call('staffCloseInfo', e.key).sum.cash, r.order.total);
    eq(e.run("getMenu_().find(m=>m.id==='m16').stock"), 11);
  });
  t('หมายเหตุแปลก ๆ จากลูกค้าไม่ทำให้ POS พัง' + tag, () => {
    const e = live(O), notes = ['1/2', '=IMPORTXML("http://x")', '+66', '0812', '50%', 'TRUE', '12-25', '-5'];
    notes.forEach((x, i) => { const o = e.call('publicPlaceOrder', String(i + 1), [L('m9', 1)], x); eq(o.note, x); });
    const p = e.call('staffPoll', e.key); assert(p, 'poll เป็น null'); eq(p.orders.map(o => o.note), notes); eq(p.orders.map(o => o.table), notes.map((x, i) => String(i + 1)));
    p.orders.forEach(o => e.call('staffSetStatus', e.key, o.id, 'wait'));
    eq(e.call('staffPoll', e.key).orders.map(o => o.note), notes);
    assert(!JSON.stringify(e.gas.sheets.Orders.cells).includes('#FORMULA'));
  });
  t('แก้บิลเดิมซ้ำหลายรอบ ยังหาบิลเจอและข้อความไม่เพี้ยน' + tag, () => {
    const e = live(O), o = e.call('publicPlaceOrder', '3', [L('m9', 1, null, "it's ok")], "'quoted' 1/2");
    ['wait', 'make', 'ready', 'make', 'ready'].forEach(x => eq(e.call('staffSetStatus', e.key, o.id, x).status, x));
    const paid = e.call('staffPay', e.key, [o.id], { pay: 'qr' }).orders[0]; eq(paid.paid, true); eq(e.call('staffSetStatus', e.key, o.id, 'done').status, 'done');
    const h = e.call('staffHistory', e.key, '2026-12-25'); eq(h.length, 1); eq([h[0].id, h[0].table, h[0].type, h[0].date], [o.id, '3', 'ทานที่ร้าน', '2026-12-25']); assert(h[0].items[0].mods.includes("it's ok"));
    eq(e.call('staffVoid', e.key, o.id, 'กดผิด').status, 'void'); eq(e.call('publicOrderStatus', [o.id]).orders[0].why, 'กดผิด');
    const old = e.call('staffHistory', e.key, '2026-12-10')[0]; eq(e.call('staffVoid', e.key, old.id, 'ทดสอบ').status, 'void'); eq(e.call('staffHistory', e.key, '2026-12-10')[0].id, 'oold1');
  });
  t('เบอร์สมาชิกและเบอร์พร้อมเพย์ไม่เสียเลข 0 หน้า' + tag, () => {
    const e = live(O); e.call('staffSaveMember', e.key, { phone: '081-111-2222', name: 'มด' });
    eq(e.call('staffMember', e.key, '0811112222').name, 'มด');
    sell(e, [L('m16', 2)], { member: '0811112222' });
    const m = e.call('staffMember', e.key, '0811112222'); eq([m.points, m.spent, m.visits], [2, 130, 1]);
    eq(e.call('staffPoll', e.key).orders[0].member, '0811112222');
    e.call('staffSaveSettings', e.key, { promptpay: '0899998888', shop: '=1+1' });
    const i = e.call('staffInit', e.key); eq(i.settings.promptpay, '0899998888'); eq(i.settings.shop, '=1+1');
  });
}

t('ติดตั้งใหม่ทั้งหมด', () => { const e = fresh(); eq(Object.keys(e.gas.sheets), ['Settings', 'Menu', 'Orders']); const i = e.call('staffInit', e.key); eq(i.menu.length, 19); eq(i.menu[0].temps, ['ร้อน']); e.run('setup()'); eq(e.call('staffInit', e.key).menu.length, 19); });

t('ทุกฟังก์ชัน staff ต้องมีกุญแจ', () => {
  const e = fresh(), staff = e.names.filter(x => /^staff/.test(x) && x !== 'staffLogin'); assert(staff.length > 20);
  staff.forEach(f => [undefined, '', '1234', 'owner', 'owner.9999999999999.xxx', e.key.slice(0, -2) + 'zz'].forEach(k => throws(() => e.call(f, k, {}, {}, {}), /PIN/, f)));
  const open = e.names.filter(x => !/_$/.test(x) && !/^(staff|public)/.test(x)); eq(open.sort(), ['doGet', 'nightlySummary', 'setup']);
});
t('กุญแจหมดอายุและใช้ไม่ได้หลังเปลี่ยน PIN', () => {
  const e = fresh(), old = e.key; e.clock.now += 31 * 86400000; throws(() => e.call('staffInit', old), /PIN/);
  e.key = e.call('staffLogin', '1234').key; const r = e.call('staffSaveSettings', e.key, { pin: '482913' }); throws(() => e.call('staffInit', e.key), /PIN/); eq(e.call('staffInit', r.key).weakPin, false); throws(() => e.call('staffLogin', '1234'), /ไม่ถูกต้อง/);
});
t('เดา PIN ผิด 10 ครั้งโดนล็อก แต่เครื่องที่เข้าอยู่แล้วใช้ต่อได้', () => {
  const e = fresh(); for (let i = 0; i < 10; i++) throws(() => e.call('staffLogin', '000' + i), /ไม่ถูกต้อง/);
  throws(() => e.call('staffLogin', '1234'), /หลายครั้ง/); assert(e.call('staffPoll', e.key).orders);
  e.clock.now += 14 * mins; throws(() => e.call('staffLogin', '1234'), /หลายครั้ง/); e.clock.now += 2 * mins; assert(e.call('staffLogin', '1234').key);
  for (let i = 0; i < 10; i++) throws(() => e.call('staffLogin', '9999'), /ไม่ถูกต้อง/); e.clock.now += 16 * mins; throws(() => e.call('staffLogin', '1234'), /หลายครั้ง/);
  const st = e.gas.sheets.Settings, row = st.cells.findIndex(r => r[0].v === 'pin'); st.cells[row][1] = { v: '777777', fmt: '@' }; assert(e.call('staffLogin', '777777').key, 'เปลี่ยน PIN ในชีตแล้วต้องเข้าได้');
});
const withStaff = () => { const e = fresh(); e.call('staffSaveSettings', e.key, { staff: [{ name: 'แนน', pin: '2222' }, { name: 'โอ', pin: '0333' }] }); e.nan = e.call('staffLogin', '2222'); return e; };
t('พนักงาน: เข้าได้ ขายได้ แต่เปิดส่วนเจ้าของไม่ได้', () => {
  const e = withStaff(), k = e.nan.key; eq(e.nan.me, { name: 'แนน', role: 'staff' }); assert(e.call('staffLogin', '0333').key);
  assert(!('cost' in e.nan.menu[0])); assert(!('staff' in e.nan.settings)); assert(!JSON.stringify(e.nan).includes('2222'));
  const r = e.call('staffCreateOrder', k, { items: [L('m16', 1)], pay: 'cash', received: 100 }); eq(r.order.by, 'แนน');
  ['staffReport', 'staffSaveMenuItem', 'staffDeleteMenuItem', 'staffUploadImage', 'staffSaveSettings', 'staffTestMail'].forEach(f => throws(() => e.call(f, k, {}, {}), /เจ้าของร้าน/));
  throws(() => e.call('staffHistory', k, '2026-12-01'), /เจ้าของร้าน/); eq(e.call('staffHistory', k, '2026-12-25').length, 1);
  throws(() => e.call('staffVoid', k, r.order.id, 'กดผิด'), /PIN เจ้าของ/); throws(() => e.call('staffVoid', k, r.order.id, 'กดผิด', '2222'), /ไม่ถูกต้อง/);
  eq(e.call('staffVoid', k, r.order.id, 'กดผิด', '1234').voidBy, 'แนน: กดผิด');
  const s = e.call('staffInit', e.key).settings.staff; eq(s.map(x => x.name), ['แนน', 'โอ']); assert(!JSON.stringify(s).includes('2222'));
  e.call('staffSaveSettings', e.key, { staff: [{ id: s[0].id, name: 'แนน', on: false }, { id: s[1].id, name: 'โอ' }] }); throws(() => e.call('staffPoll', k), /PIN/); assert(e.call('staffLogin', '0333').key);
  throws(() => e.call('staffSaveSettings', e.key, { staff: [{ name: 'ซ้ำ', pin: '1234' }] }), /ซ้ำ/); throws(() => e.call('staffSaveSettings', e.key, { staff: [{ name: 'ก', pin: '12' }] }), /4-8/); throws(() => e.call('staffSaveSettings', e.key, { pin: '0333' }), /ซ้ำ/);
});
t('ตัวเลือกเครื่องดื่มแก้ราคาและเพิ่มท็อปปิ้งได้ เซิร์ฟเวอร์คิดราคาเอง', () => {
  const e = fresh(), o = e.call('staffInit', e.key).settings.opts;
  o.temp.list = [['ร้อน', -5], ['เย็น', 0]]; o.temp.def = 1; o.size.list = []; o.top.list = [['ไข่มุก', 10], ['วิปครีม', 15], ['', 5], ['ไข่มุก', 99]]; o.sweet.list = [['ไม่หวาน', 0], ['หวานปกติ', 0]]; o.sweet.def = 1;
  const s = e.call('staffSaveSettings', e.key, { opts: o }).settings.opts; eq(s.top.list, [['ไข่มุก', 10], ['วิปครีม', 15]]); eq(s.size.list, []);
  const r = sell(e, [L('m9', 1, { temp: 'ร้อน', top: ['ไข่มุก', 'วิปครีม', 'ไข่มุก'] }), L('m9', 1)]); eq(r.order.items.map(x => [x.unit, x.mods]), [[75, 'ร้อน · หวานปกติ · นมวัว · +ไข่มุก · +วิปครีม'], [55, 'เย็น · หวานปกติ · นมวัว']]);
  throws(() => sell(e, [L('m9', 1, { temp: 'ปั่น' })]), /ไม่มีแล้ว/); throws(() => sell(e, [L('m9', 1, { temp: 1 })]), /ไม่มีแล้ว/); throws(() => sell(e, [L('m9', 1, { top: ['ทอง'] })]), /ไม่มีแล้ว/);
  throws(() => sell(e, [L('m1', 1, { temp: 'เย็น' })]), /ไม่มีแล้ว/, 'เอสเปรสโซมีแค่ร้อน'); eq(sell(e, [L('m1', 1)]).order.items[0].mods, 'ร้อน · หวานปกติ');
  eq(sell(e, [L('m9', 1, {}, '  ไม่ใส่   หลอด ')]).order.items[0].mods, 'เย็น · หวานปกติ · นมวัว · “ไม่ใส่ หลอด”');
});
t('เมนูที่ทำได้บางแบบ: ราคาในเมนูคือราคาของแบบที่ถูกที่สุดที่ทำได้', () => {
  const e = fresh(), dirty = e.call('staffInit', e.key).menu.find(m => m.name === 'เดอร์ตี้'); eq(dirty.temps, ['เย็น']); eq(dirty.price, 85);
  eq(sell(e, [L(dirty.id, 1, { temp: 'เย็น' })]).order.total, 85); eq(sell(e, [L(dirty.id, 1)]).order.total, 85);
  e.call('staffSaveMenuItem', e.key, Object.assign({}, dirty, { temps: ['เย็น', 'ปั่น'] })); eq(sell(e, [L(dirty.id, 1, { temp: 'ปั่น' })]).order.total, 90);
  const latte = sell(e, [L('m3', 1, { temp: 'ร้อน' })]).order.total; eq(sell(e, [L('m3', 1, { temp: 'เย็น' })]).order.total, latte + 5);
  throws(() => sell(e, [L(dirty.id, 1, { temp: 'ร้อน' })]), /ไม่มีแล้ว/);
});
for (const [file, opts] of [['Index', 'S={settings:{opts:O}}'], ['Order', 'M={opts:O}']]) t('ราคาในหน้า ' + file + ' ตรงกับเซิร์ฟเวอร์ (สุ่ม 3,000 แบบ)', () => {
  const src = fs.readFileSync(DIR + file + '.html', 'utf8'), grab = n => { const i = src.indexOf('function ' + n + '('); assert(i > 0, n); let d = 0, j = src.indexOf('{', i); const k = j; for (; j < src.length; j++) { if (src[j] === '{') d++; if (src[j] === '}' && !--d) break; } return src.slice(i, j + 1); };
  const e = fresh(), O = e.run('getSettings_().opts'), page = new Function('O', 'const OPTK=["temp","size","sweet","milk"],r2=n=>Math.round(n*100)/100,' + opts + ';' + ['optList', 'defSel', 'priceLine'].map(grab).join('\n') + ';return{optList,defSel,priceLine}')(O);
  O.top.list = [['ช็อต', 15], ['ไข่มุก', 10], ['วิปครีม', 12.5]]; O.sweet.list.push(['หวานน้อย', 0], ['ไม่หวาน', -3]);
  let r = 7; const R = n => (r = r * 48271 % 2147483647) % n, pick = l => l[R(l.length)], T = O.temp.list.map(x => x[0]);
  for (let i = 0; i < 3000; i++) {
    const m = { id: 'x', name: 'x', price: 20 + R(400) / 4, drink: R(5) > 0, milk: R(2) > 0, temps: T.filter(() => R(2)), cost: null }, sel = page.defSel(m);
    if (m.drink && R(4)) { for (const k of ['temp', 'size', 'sweet', 'milk']) { const l = page.optList(m, k); if (l.length) sel[k] = pick(l)[0]; } sel.top = O.top.list.map(x => x[0]).filter(() => R(2)); }
    const memo = R(3) ? '' : ' ไม่ใส่   หลอด นะคะ '.repeat(1 + R(3)); const a = page.priceLine(m, sel, memo), b = e.ctx.line_(m, { sel, memo }, O);
    eq([a.unit, a.mods], [b.unit, b.mods]);
  }
});
t('ช่องทางขาย: ทานที่ร้าน กลับบ้าน และช่องที่เพิ่มเอง', () => {
  const e = fresh(); e.call('staffSaveSettings', e.key, { channels: 'ทานที่ร้าน, กลับบ้าน, Grab' });
  eq(sell(e, [L('m16', 1)], { type: 'Grab' }).order.type, 'Grab'); eq(sell(e, [L('m16', 1)], { type: 'xx' }).order.type, 'ทานที่ร้าน'); eq(e.call('publicMenu').types, ['ทานที่ร้าน', 'กลับบ้าน']);
  eq(e.call('publicPlaceOrder', '3', [L('m16', 1)], '', 'กลับบ้าน').type, 'กลับบ้าน'); eq(e.call('staffReport', e.key, 1).byType, { 'Grab': 65, 'ทานที่ร้าน': 65 });
});
t('จ่ายทีหลัง แล้วเก็บเงินรวมทั้งโต๊ะครั้งเดียว', () => {
  const e = fresh(), a = e.call('publicPlaceOrder', '4', [L('m16', 2)]), b = e.call('publicPlaceOrder', '4', [L('m17', 1)]);
  const c = sell(e, [L('m18', 1)], { later: true, table: '4', pay: undefined }); eq([c.order.paid, c.order.status, c.order.table, c.member], [false, 'wait', '4', null]);
  throws(() => e.call('staffPay', e.key, [a.id, b.id, c.order.id], { pay: 'cash', received: 200 }), /น้อยกว่า/); eq(e.call('staffPoll', e.key).orders.filter(o => o.paid).length, 0, 'จ่ายไม่ผ่านต้องไม่มีบิลไหนถูกปิด');
  const r = e.call('staffPay', e.key, [a.id, b.id, c.order.id], { pay: 'cash', received: 500 }), T = 130 + 85 + 55;
  eq(r.orders.map(o => o.paid), [true, true, true]); eq(r.orders.reduce((x, o) => x + o.received, 0), 500); eq(r.orders.reduce((x, o) => x + o.change, 0), 500 - T); eq(new Set(r.orders.map(o => o.grp)).size, 1); assert(r.orders[0].grp);
  eq(r.orders.map(o => o.status), ['wait', 'wait', 'wait']); throws(() => e.call('staffPay', e.key, [a.id], { pay: 'qr' }), /ชำระไปแล้ว/); eq(e.call('staffCloseInfo', e.key).sum.cash, T);
});
t('แต้มสะสม: คิดจากยอดรวมทั้งโต๊ะ ส่วนลดไล่หักข้ามบิล ยกเลิกแล้วคืนแต้ม', () => {
  const e = fresh(); e.call('staffSaveSettings', e.key, { ptEvery: 50, ptRedeem: 2, ptValue: 70 }); e.call('staffSaveMember', e.key, { phone: '0811112222', name: 'มด' });
  const o = [e.call('publicPlaceOrder', '1', [L('m19', 1)]), e.call('publicPlaceOrder', '1', [L('m16', 1)]), e.call('publicPlaceOrder', '1', [L('m19', 1)])].map(x => x.id);
  let r = e.call('staffPay', e.key, o, { pay: 'qr', member: '0811112222' }); eq(r.orders.map(x => x.total), [50, 65, 50]); eq(r.orders.map(x => x.ptsEarned), [1, 1, 1]); eq(r.member.points, 3);
  const p = [e.call('publicPlaceOrder', '1', [L('m19', 1)]), e.call('publicPlaceOrder', '1', [L('m16', 1)])].map(x => x.id);
  r = e.call('staffPay', e.key, p, { pay: 'qr', member: '0811112222', redeem: true }); eq(r.orders.map(x => [x.disc, x.total]), [[50, 0], [20, 45]]); eq(r.member.points, 3 - 2 + 0); eq(r.orders[0].ptsUsed, 2);
  throws(() => sell(e, [L('m16', 1)], { member: '0811112222', redeem: true }), /แต้มไม่พอ/); throws(() => sell(e, [L('m16', 1)], { redeem: true }), /เบอร์สมาชิก/); throws(() => sell(e, [L('m16', 1)], { member: '0899999999' }), /ไม่พบสมาชิก/);
  e.call('staffVoid', e.key, r.orders[0].id); eq(e.call('staffMember', e.key, '0811112222').points, 3);
  e.call('staffSaveSettings', e.key, { ptEvery: 60 }); const q = [e.call('publicPlaceOrder', '1', [L('m19', 1)]), e.call('publicPlaceOrder', '1', [L('m19', 1)])].map(x => x.id); r = e.call('staffPay', e.key, q, { pay: 'qr', member: '0811112222' }); eq(r.orders.map(x => x.ptsEarned), [0, 1], '50+50 = 100 ต้องได้ 1 แต้ม');
});
t('สต็อก: กันขายเกิน เก็บเงินไม่ผ่านไม่ตัด ยกเลิกแล้วคืน แถวว่างในชีตไม่ทำให้ตัดผิดเมนู', () => {
  const e = fresh(), st = () => e.run("getMenu_().find(m=>m.id==='m17').stock"); e.gas.sheets.Menu.cells.splice(5, 0, []); eq(st(), 6);
  throws(() => sell(e, [L('m17', 7)]), /เหลือแค่ 6/); throws(() => sell(e, [L('m17', 1)], { received: 10 }), /น้อยกว่า/); eq(st(), 6);
  const no = e.gas.props.seq; const r = sell(e, [L('m17', 2)]); eq(st(), 4); eq(no, undefined, 'เก็บเงินไม่ผ่านต้องไม่กินเลขบิล'); e.call('staffVoid', e.key, r.order.id, 'ลูกค้าเปลี่ยนใจ'); eq(st(), 6);
  throws(() => e.call('staffVoid', e.key, r.order.id), /ยกเลิกแล้ว/); eq(e.call('staffAdjustStock', e.key, 'm17', -10).find(m => m.id === 'm17').stock, 0); throws(() => sell(e, [L('m17', 1)]), /หมดแล้ว/);
  eq(e.call('staffToggleItem', e.key, 'm1', false).find(m => m.id === 'm1').active, false); throws(() => sell(e, [L('m1', 1)]), /ปิดขาย/); eq(e.call('publicMenu').menu.some(m => m.id === 'm1'), false);
});
t('VAT และส่วนลด', () => {
  const e = fresh(); e.call('staffSaveSettings', e.key, { vatMode: 'excl', vatRate: 7 }); let o = sell(e, [L('m16', 2)], { disc: { type: 'pct', v: 10 }, pay: 'qr' }).order; eq([o.sub, o.disc, o.vat, o.total], [130, 13, 8.19, 125.19]);
  e.call('staffSaveSettings', e.key, { vatMode: 'incl' }); o = sell(e, [L('m16', 1)], { disc: { type: 'amt', v: 999 }, pay: 'qr' }).order; eq([o.disc, o.total], [65, 0]); o = sell(e, [L('m16', 1)], { disc: { type: 'amt', v: -50 }, pay: 'qr' }).order; eq([o.disc, o.vat, o.total], [0, 4.25, 65]);
  eq(e.call('publicPlaceOrder', '1', [L('m16', 1)]).disc, 0);
});
t('ลิ้นชัก: เงินทอน + ขายสด + เติม - เบิก ตรงกับปิดยอด', () => {
  const e = fresh(); e.call('staffCash', e.key, 'float', 1000, ''); e.call('staffCash', e.key, 'float', 1500, 'แก้'); e.call('staffCash', e.key, 'out', 120, 'ซื้อน้ำแข็ง'); e.call('staffCash', e.key, 'in', 200, '');
  sell(e, [L('m16', 1)], { received: 100 }); sell(e, [L('m16', 1)], { pay: 'qr' }); const d = e.call('staffDrawer', e.key); eq([d.float, d.cashIn, d.cashOut, d.sum.cash, d.expected], [1500, 200, 120, 65, 1645]); eq(d.list[2].note, 'ซื้อน้ำแข็ง');
  const c = e.call('staffCloseDay', e.key, d.date, 1640, 'ขาด 5'); eq(c.closes.map(x => [x.counted, x.diff, x.by]), [[1640, -5, 'เจ้าของร้าน']]); throws(() => e.call('staffCloseDay', e.key, d.date, ''), /นับได้/); throws(() => e.call('staffCash', e.key, 'out', -5), /จำนวนเงิน/); throws(() => e.call('staffCash', e.key, 'x', 5), /ประเภท/);
  const o = sell(e, [L('m16', 1)], { later: true }).order; e.clock.now += 86400000; e.call('staffPay', e.key, o.id, { pay: 'cash' }); eq(e.call('staffDrawer', e.key).sum.cash, 65, 'บิลเมื่อวานจ่ายวันนี้ เงินต้องเข้าลิ้นชักวันนี้');
});
t('กำไรและเทียบช่วงก่อนหน้า', () => {
  const e = fresh(), m = e.call('staffInit', e.key).menu.find(x => x.id === 'm16'); e.call('staffSaveMenuItem', e.key, Object.assign({}, m, { cost: 25 }));
  sell(e, [L('m16', 2), L('m19', 1)], { pay: 'qr', disc: { type: 'pct', v: 10 } }); let r = e.call('staffReport', e.key, 1); eq([r.total, r.costNet, r.cost, r.profit], [162, 117, 50, 67]); eq(r.top.map(x => [x.name, x.q, x.p]), [['ครัวซองต์เนยสด', 2, 67], ['ขนมปังกล้วยหอม', 1, null]]);
  e.call('staffSaveMenuItem', e.key, Object.assign({}, m, { cost: 40 })); eq(e.call('staffReport', e.key, 1).profit, 67, 'เปลี่ยนต้นทุนทีหลังต้องไม่กระทบบิลเก่า');
  e.clock.now += 86400000 - 60 * mins; eq(e.call('staffReport', e.key, 1).prev, 0, 'เมื่อวานเวลาเดียวกันยังไม่ขาย'); e.clock.now += 120 * mins; r = e.call('staffReport', e.key, 1); eq([r.total, r.prev], [0, 162]); r = e.call('staffReport', e.key, 7); eq([r.total, r.series.length], [162, 7]); eq(r.series.slice(-2), [162, 0]);
  assert(!JSON.stringify(e.call('staffHistory', e.key, '2026-12-25')).includes('cost'));
});
t('เขตเวลาของร้าน: วันนี้ของร้านตรงกันทุกหน้า', () => {
  const e = fresh(); sell(e, [L('m16', 1)]); eq(e.call('staffPoll', e.key).today, '2026-12-25'); eq(e.call('staffReport', e.key, 1).series.indexOf(65), 2);
  e.call('staffSaveSettings', e.key, { tz: 'America/Vancouver' }); sell(e, [L('m16', 1)]); const d = e.call('staffPoll', e.key).today; eq(d, '2026-12-24'); eq(e.call('staffHistory', e.key, d).length, 1); e.call('staffSaveSettings', e.key, { tz: 'ไม่รู้จัก' }); eq(e.call('staffPoll', e.key).today, '2026-12-25');
});
t('จอที่มีข้อมูลล่าสุดแล้วไม่ต้องอ่านชีตซ้ำ และเห็นของใหม่ทันทีที่มีคนเขียน', () => {
  const e = fresh(), p = e.call('staffPoll', e.key); const w = () => ['Orders', 'Menu'].reduce((a, k) => a + e.gas.sheets[k].reads, 0), r0 = w(); eq(e.call('staffPoll', e.key, p.rev), { same: true }); eq(w(), r0);
  e.call('publicPlaceOrder', '2', [L('m16', 1)]); const q = e.call('staffPoll', e.key, p.rev); eq(q.orders.length, 1); assert(q.rev !== p.rev); e.clock.now += 31000; assert(e.call('staffPoll', e.key, q.rev).orders, 'ครบ 30 วิ ต้องอ่านใหม่'); assert(!('menu' in e.call('staffPoll', e.key, '', true)));
});
t('ลูกค้าเรียกพนักงาน', () => {
  const e = fresh(); e.call('publicCall', '4', 'staff'); e.call('publicCall', '4', 'staff'); e.call('publicCall', '4', 'bill'); let c = e.call('staffPoll', e.key).calls; eq(c.map(x => [x.table, x.kind]), [['4', 'staff'], ['4', 'bill']]);
  eq(e.call('staffAckCall', e.key, c[0].id).length, 1); throws(() => e.call('publicCall', '', 'staff'), /เลขโต๊ะ/); e.clock.now += 31 * mins; eq(e.call('staffPoll', e.key).calls, []); e.call('staffSaveSettings', e.key, { tableOrdering: 'off' }); throws(() => e.call('publicCall', '1'), /ปิดรับ/); throws(() => e.call('publicPlaceOrder', '1', [L('m16', 1)]), /ปิดรับ/); eq(e.call('publicMenu').closed, true);
});
const JPG = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 224, 1, 2, 3]).toString('base64');
t('แนบสลิป: ผูกกับบิลที่ค้าง เก็บเป็นไฟล์ส่วนตัว ดูได้เฉพาะพนักงาน', () => {
  const e = fresh(), a = e.call('publicPlaceOrder', '4', [L('m16', 1)]), b = e.call('publicPlaceOrder', '4', [L('m17', 1)]); throws(() => e.call('publicSlip', [a.id], 'data:image/png;base64,AAAA'), /รูป/); throws(() => e.call('publicSlip', [a.id], 'data:image/jpeg;base64,AAAA'), /รูป/); throws(() => e.call('publicSlip', ['x'], JPG), /รอชำระ/);
  eq(e.call('publicSlip', [a.id, b.id], JPG).map(x => x.slip), [true, true]); const f = Object.values(e.gas.files)[0]; eq(f.shared, undefined); eq(f.parent, 'Cafe POS สลิป'); eq(e.call('staffPoll', e.key).orders.map(o => o.slip), [true, true]); eq(e.call('staffSlip', e.key, a.id), JPG);
  e.call('publicSlip', [a.id], JPG); e.call('publicSlip', [a.id], JPG); throws(() => e.call('publicSlip', [a.id], JPG), /3 ครั้ง/); e.call('staffPay', e.key, [a.id, b.id], { pay: 'qr' }); throws(() => e.call('publicSlip', [b.id], JPG), /รอชำระ/); assert(!JSON.stringify(e.call('publicOrderStatus', [a.id])).includes('file'));
});
t('ลูกค้าเห็นเฉพาะบิลตัวเอง และไม่เห็นข้อมูลภายในร้าน', () => {
  const e = fresh(); e.call('staffSaveMenuItem', e.key, Object.assign({}, e.call('staffInit', e.key).menu[2], { cost: 11.11 })); const a = e.call('publicPlaceOrder', '4', [L('m3', 1)]); e.call('publicPlaceOrder', '5', [L('m3', 1)]); const s = e.call('publicOrderStatus', [a.id]); eq(s.orders.length, 1); eq(e.call('publicOrderStatus', [a.id], s.rev), { same: true }); eq(e.call('publicOrderStatus', 'abc').orders, []);
  const all = JSON.stringify([s, a, e.call('publicMenu'), e.call('publicBoard')]); ['cost', '11.11', 'voidBy', 'member', '"by"', 'pin', 'staff'].forEach(k => assert(!all.includes(k), k));
});
t('กดซ้ำตอนเน็ตสะดุดไม่ได้บิลเบิ้ล', () => { const e = fresh(), p = { cid: 'abc123def456ghi' }, a = sell(e, [L('m16', 1)], p).order, b = sell(e, [L('m16', 1)], p).order; eq(a.id, b.id); eq(e.run("getMenu_().find(m=>m.id==='m16').stock"), 11); const c = e.call('publicPlaceOrder', '2', [L('m16', 1)], '', '', 'zzz123def456ghi'), d = e.call('publicPlaceOrder', '2', [L('m16', 1)], '', '', 'zzz123def456ghi'); eq([c.id, c.no], [d.id, d.no]); eq(sell(e, [L('m16', 1)]).order.no, 3); });
t('ลูกค้าเห็นเหตุผลที่ร้านยกเลิก แต่ไม่เห็นชื่อพนักงาน', () => { const e = fresh(), a = e.call('publicPlaceOrder', '4', [L('m16', 1)]); e.call('staffVoid', e.key, a.id, 'ของหมด'); const o = e.call('publicOrderStatus', [a.id]).orders[0]; eq([o.status, o.why], ['void', 'ของหมด']); assert(!JSON.stringify(o).includes('เจ้าของ')); });
t('กันยิงออเดอร์ปลอม', () => { const e = fresh(); for (let i = 0; i < 5; i++) e.call('publicPlaceOrder', '4', [L('m9', 1)]); throws(() => e.call('publicPlaceOrder', '4', [L('m9', 1)]), /ยังไม่ได้กดรับ/); e.call('publicPlaceOrder', '5', [L('m9', 1)]); throws(() => e.call('publicPlaceOrder', '5', []), /ยังไม่มีรายการ/); throws(() => e.call('publicPlaceOrder', '5', [L('m9', 0)]), /จำนวน/); throws(() => e.call('publicPlaceOrder', '5', [L('m9', 1e9)]), /จำนวน/); throws(() => e.call('publicPlaceOrder', '5', [null]), /ปิดขาย/); throws(() => e.call('publicPlaceOrder', '<b>', [L('m9', 1)].concat([L('zz', 1)])), /ปิดขาย/); });
t('จอเรียกคิว: เฉพาะลูกค้ามารับเอง', () => { const e = fresh(), a = sell(e, [L('m9', 1)]).order, b = sell(e, [L('m9', 1)]).order; e.call('publicPlaceOrder', '4', [L('m9', 1)]); sell(e, [L('m9', 1)], { table: '9' }); e.call('staffSetStatus', e.key, a.id, 'ready'); const q = e.call('publicBoard'); eq([q.make, q.ready], [[b.no], [a.no]]); eq(e.call('publicBoard', q.rev), { same: true }); e.call('staffSetStatus', e.key, a.id, 'done'); eq(e.call('publicBoard', q.rev).ready, []); });
t('เคลียร์คิวค้างจากวันก่อน แต่บิลไม่จ่ายยังอยู่', () => { const e = fresh(); sell(e, [L('m9', 1)]); sell(e, [L('m9', 1)], { later: true }); e.clock.now += 86400000; sell(e, [L('m9', 1)]); eq(e.call('staffPoll', e.key).orders.length, 3); eq(e.call('staffClearOld', e.key), 2); const o = e.call('staffPoll', e.key).orders; eq(o.map(x => [x.status, x.paid]), [['done', false], ['wait', true]]); });
t('เลขบิลเริ่มใหม่ทุกวัน และต่อจากเลขของ V2 ในวันอัปเกรด', () => { const e = live(); e.gas.props['seq_2026-12-25'] = '7'; eq(sell(e, [L('m16', 1)]).order.no, 8); eq(sell(e, [L('m16', 1)]).order.no, 9); e.clock.now += 86400000; eq(sell(e, [L('m16', 1)]).order.no, 1); });
t('อีเมลสรุป: ตั้งเวลา ส่งเนื้อหาถูก และคนนอกสั่งส่งไม่ได้', () => {
  const e = fresh(); throws(() => e.call('staffSaveSettings', e.key, { mail: 'on', mailTo: 'x' }), /อีเมล/); let r = e.call('staffSaveSettings', e.key, { mail: 'on', mailTo: 'a@b.co', mailHour: 22 }); eq(r.warn, ''); eq(e.gas.triggers.map(x => [x.fn, x.hour, x.tz]), [['nightlySummary', 22, 'Asia/Bangkok']]);
  e.call('staffSaveSettings', e.key, { mailHour: 20 }); eq(e.gas.triggers.length, 1); eq(e.gas.triggers[0].hour, 20); sell(e, [L('m16', 2)], { received: 200 }); const v = sell(e, [L('m16', 1)]).order; e.call('staffVoid', e.key, v.id, '<b>ผิด</b>');
  e.call('nightlySummary', {}); e.call('nightlySummary', { triggerUid: 'zzz' }); e.call('nightlySummary'); eq(e.gas.outbox.length, 0); e.call('nightlySummary', { triggerUid: e.gas.triggers[0].id }); eq(e.gas.outbox.length, 1); const m = e.gas.outbox[0]; eq(m.to, 'a@b.co'); assert(m.subject.includes('฿130')); assert(m.htmlBody.includes('ยกเลิก #2')); assert(!m.htmlBody.includes('<b>ผิด'));
  eq(e.call('staffTestMail', e.key), 'a@b.co'); e.call('staffSaveSettings', e.key, { mail: 'off' }); eq(e.gas.triggers.length, 0);
});
t('ยังไม่อนุญาตสิทธิ์อีเมล: ตั้งค่าอื่นบันทึกได้ แค่เตือน', () => { const e = fresh(); e.gas.G.ScriptApp.getProjectTriggers = () => { throw new Error('You do not have permission'); }; const r = e.call('staffSaveSettings', e.key, { mail: 'on', mailTo: 'a@b.co', shop: 'ใหม่' }); assert(/setup/.test(r.warn)); eq(r.settings.shop, 'ใหม่'); });
t('หน้าที่ยังไม่ได้สร้างไฟล์บอกวิธีแก้', () => { const e = fresh({ htmlFiles: ['Index', 'Order'] }); assert(/Board/.test(e.run("doGet({parameter:{view:'board'}})").content)); eq(e.run("doGet({parameter:{t:'5'}})").content, 'file:Order'); eq(e.run("doGet({parameter:{view:'kds'}})").content.includes('Kitchen'), true); });
t('ชีตที่คอลัมน์ไม่พอ ขยายให้เอง', () => { const e = load(SRC); load.liveV2(e); e.gas.sheets.Orders.maxC = 17; e.gas.sheets.Menu.maxC = 10; e.run('doGet({})'); e.key = e.call('staffLogin', '1234').key; eq(sell(e, [L('m16', 1)]).order.no, 1); });
t('รูปเมนู: แชร์ให้ลูกค้าเห็น', () => { const e = fresh(); assert(e.call('staffUploadImage', e.key, JPG, 'ลาเต้').startsWith('https://lh3')); eq(Object.values(e.gas.files)[0].shared[0], 'ANYONE_WITH_LINK'); });
t('จัดการเมนู', () => { const e = fresh(); throws(() => e.call('staffSaveMenuItem', e.key, { name: '', price: 5 }), /ชื่อ/); throws(() => e.call('staffSaveMenuItem', e.key, { name: 'ก', price: null }), /ราคา/); throws(() => e.call('staffSaveMenuItem', e.key, { name: 'ก', price: 5, img: 'javascript:1' }), /https/); let m = e.call('staffSaveMenuItem', e.key, { name: '7-11', cat: 'ชา', price: 40, drink: true, temps: ['เย็น'], tag: 'แนะนำ', stock: '' }); let x = m[m.length - 1]; eq([x.name, x.temps, x.tag, x.stock, x.cost, x.active], ['7-11', ['เย็น'], 'แนะนำ', null, null, true]); m = e.call('staffSaveMenuItem', e.key, Object.assign({}, x, { price: 45, stock: 3 })); eq(m.length, 20); eq([m[19].price, m[19].stock], [45, 3]); eq(e.call('staffDeleteMenuItem', e.key, x.id).length, 19); });

console.log((bad ? 'ไม่ผ่าน ' + bad + ' / ' : 'ผ่านทั้งหมด ') + (n + bad) + ' เทสต์');
process.exit(bad ? 1 : 0);
