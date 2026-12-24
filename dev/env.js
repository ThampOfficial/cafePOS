// โหลด Code.gs เข้าไปรันกับตัวจำลอง (นาฬิกาปรับได้)
const vm = require('vm'), fs = require('fs'), crypto = require('crypto');
const makeGas = require('./gas.js');
module.exports = function load(src, o) {
  o = o || {};
  const clock = { now: o.now || Date.UTC(2026, 11, 24, 19, 0, 0) }; // 24 ธ.ค. เที่ยงที่แวนคูเวอร์ = 25 ธ.ค. ตี 2 ที่ไทย
  const signed = b => Array.from(b).map(x => x > 127 ? x - 256 : x);
  const gas = makeGas(Object.assign({
    clock,
    hmac: (v, k) => signed(crypto.createHmac('sha256', k).update(v).digest()),
    b64: b => Buffer.from(Array.from(b).map(x => x & 255)).toString('base64'),
    unb64: s => signed(Buffer.from(s, 'base64')),
  }, o));
  const ctx = vm.createContext(Object.assign({ console }, gas.G));
  vm.runInContext(`(function(){const R=Date;globalThis.__clock=null;globalThis.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(__clock.now)}static now(){return __clock.now}};})()`, ctx);
  ctx.__clock = clock;
  vm.runInContext(src, ctx, { filename: 'Code.gs' });
  const names = [...src.matchAll(/^function\s+([A-Za-z0-9_]+)\s*\(/gm)].map(m => m[1]);
  const call = (fn, ...a) => {
    if (/_$/.test(fn) || names.indexOf(fn) < 0) throw new Error('google.script.run: ' + fn + ' is not a function');
    return gas.wire((...x) => vm.runInContext(fn, ctx)(...x), a);
  };
  return { gas, clock, call, names, ctx, run: code => vm.runInContext(code, ctx) };
};
// ชีตโครงเดียวกับของจริงตอนนี้ (V2: Orders 17 คอลัมน์ มีบิลเดียวที่วันที่ถูกแปลงไปแล้ว)
module.exports.liveV2 = function (env) {
  const ss = env.gas.G.SpreadsheetApp.getActiveSpreadsheet();
  const st = ss.insertSheet('Settings');
  st.getRange('B:B').setNumberFormat('@');
  [['key', 'value'], ['shop', 'ร้านทดสอบ'], ['addr', ''], ['footer', 'ขอบคุณ'], ['vatMode', 'none'], ['vatRate', '7'], ['promptpay', '0812345678'], ['cats', 'กาแฟ,ชา,อื่นๆ,เบเกอรี่'], ['tableOrdering', 'on'], ['tables', '10'], ['pin', '1234'], ['webUrl', 'https://thampofficial.github.io/cafePOS/order.html']]
    .forEach((r, i) => st.getRange(i + 1, 1, 1, 2).setValues([r]));
  const mn = ss.insertSheet('Menu');
  mn.getRange(1, 1, 1, 10).setValues([['id', 'cat', 'name', 'price', 'drink', 'milk', 'stock', 'active', 'desc', 'img']]);
  [['m1', 'กาแฟ', 'เอสเปรสโซ', 50, true, false, '', true, '', ''], ['m2', 'กาแฟ', 'อเมริกาโน่', 55, true, false, '', true, '', ''], ['m3', 'กาแฟ', 'ลาเต้', 65, true, true, '', true, 'นมหอม', ''],
   ['m9', 'ชา', 'ชาไทย', 55, true, true, '', true, '', ''], ['m16', 'เบเกอรี่', 'ครัวซองต์เนยสด', 65, false, false, 12, true, '', ''], ['m17', 'เบเกอรี่', 'บานอฟฟี่', 85, false, false, 6, true, '', '']]
    .forEach((r, i) => mn.getRange(i + 2, 1, 1, 10).setValues([r]));
  const od = ss.insertSheet('Orders');
  od.getRange(1, 1, 1, 17).setValues([['id', 'date', 'no', 'ts', 'source', 'table', 'note', 'items', 'sub', 'disc', 'vat', 'total', 'pay', 'paid', 'received', 'change', 'status']]);
  od.getRange('A:H').setNumberFormat('@');
  od.appendRow(['oold1', '2026-12-10', 1, Date.UTC(2026, 11, 9, 20, 0, 0), 'pos', '', '', JSON.stringify([{ id: 'm3', name: 'ลาเต้', unit: 70, qty: 1, mods: 'เย็น · ปกติ · หวาน 50% · นมวัว' }]), 70, 0, 0, 70, 'cash', true, 100, 30, 'done']);
};
