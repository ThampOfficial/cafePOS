/* ทดสอบหน้าลูกค้า + จอครัว + จอเรียกคิว + POS พร้อมกัน ใช้ข้อมูลชุดเดียวกันผ่าน localStorage */
const { start, shot } = require('./common'), jsQR = require('../node_modules/jsqr'), { PNG } = require('../node_modules/pngjs'), fs = require('fs');
let ok = 0, bad = 0; const is = (n, c, x) => { c ? ok++ : (bad++, console.log('  ✗', n, x === undefined ? '' : JSON.stringify(x))); };
(async () => {
  const t = await start(), W = (p, ms = 350) => p.waitForTimeout(ms), txt = (p, s) => p.textContent(s);
  const c = await t.ctx({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const over = async (p, n) => { const o = await p.evaluate(() => { const W = innerWidth, l = []; document.querySelectorAll('body *').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && r.right > W + 1 && !e.closest('.catbar')) l.push(e.tagName + '.' + e.className + ' ' + Math.round(r.right)); }); return [document.documentElement.scrollWidth, l.slice(0, 5)]; }); if (o[0] > 390 || o[1].length) console.log('  ล้นจอ', n, JSON.stringify(o)); };
  const p = await c.newPage(), S = async n => { await over(p, n); await shot(p, 'o-' + n); };
  { const a = await c.newPage(); await a.goto(t.srv.url + 'pos.html'); await a.evaluate(() => { const k = CAFE.call('staffLogin', ['123456']).key, m = CAFE.call('staffInit', [k]).menu; ['m3', 'm17'].forEach(i => CAFE.call('staffSaveMenuItem', [k, Object.assign({}, m.find(x => x.id === i), { img: 'https://img.test/' + i + '.svg' })])); }); await a.close(); }
  await p.goto(t.srv.url + 'order.html?t=6'); await p.waitForSelector('.item'); await W(p); await S('menu');
  is('ป้ายเมนู', (await txt(p, '.item:has-text("มัทฉะลาเต้")')).includes('ขายดี')); is('โต๊ะ', await txt(p, '#tno') === '6');
  await p.tap('.item:has-text("เดอร์ตี้")'); await W(p, 450); await S('opt-dirty'); is('เดอร์ตี้มีเฉพาะเย็น', (await p.$$eval('[data-o=temp]', l => l.map(x => x.dataset.v).join())) === 'เย็น');
  await p.tap('[data-v="ใหญ่"]'); await p.tap('[data-v="นมโอ๊ต"]'); await p.tap('[data-v="ช็อต"]'); await p.fill('#memo', 'แก้วแยก'); await p.tap('[data-n="1"]'); await W(p, 200); const btn = await txt(p, '#ok'); await S('opt2');
  is('ราคาบนปุ่มคูณจำนวน', btn.includes(String((85 + 15 + 15 + 15) * 2)), btn); await p.tap('#ok'); await W(p, 400);
  await p.evaluate(() => scrollTo(0, 0)); await p.tap('.item:has-text("ลาเต้")'); await W(p, 450); await S('opt-photo'); await p.keyboard.press('Escape'); await W(p, 350); await p.tap('.item:has-text("บานอฟฟี่")'); await W(p, 400); await S('opt-cake'); await p.tap('#ok'); await W(p, 400); await S('menu2');
  await p.tap('#cartBtn'); await W(p, 450); await S('cart'); is('เลือกทานที่ร้านหรือกลับบ้านได้', (await p.$$eval('[data-t]', l => l.map(x => x.dataset.t).join())) === 'ทานที่ร้าน,กลับบ้าน', await p.$$eval('[data-t]', l => l.map(x => x.dataset.t)));
  await p.tap('[data-t="กลับบ้าน"]'); await W(p, 200); await p.fill('#note', '1/2 หวานน้อย'); 
  // เน็ตสะดุดหลังร้านรับไปแล้ว กดซ้ำต้องไม่ได้บิลซ้ำ
  const n0 = await p.evaluate(() => CAFE.gas.sheets.Orders.getLastRow()); await p.evaluate(() => { const o = CAFE.call; let k = 0; CAFE.call = (f, a) => { const r = o(f, a); if (f === 'publicPlaceOrder' && !k++) throw new Error('NetworkError: Connection failure due to HTTP 0'); return r; }; });
  await p.tap('#send'); await W(p, 500); await S('fail'); is('บอกว่าเน็ตมีปัญหา', (await txt(p, '#err')).includes('อินเทอร์เน็ต'), await txt(p, '#err')); await p.tap('#send'); await W(p, 700);
  is('กดซ้ำแล้วได้บิลเดียว', await p.evaluate(() => CAFE.gas.sheets.Orders.getLastRow()) === n0 + 1); await S('mine');
  is('ข้อความ 1/2 ไม่กลายเป็นวันที่', await p.evaluate(() => CAFE.call('publicOrderStatus', [myIds, ''])[Object.keys({ orders: 1 })[0]][0].note) === '1/2 หวานน้อย');
  const amt = +(await txt(p, '.due')).replace(/[฿,]/g, ''), b = await (await p.$('#qr')).screenshot(), im = PNG.sync.read(b), q = jsQR(new Uint8ClampedArray(im.data), im.width, im.height); is('QR พร้อมเพย์อ่านได้และยอดถูก', q && q.data.includes(amt.toFixed(2)), q && q.data);
  await p.tap('[data-a=saveQr]'); await W(p, 500); await S('saveqr'); { const u = await p.getAttribute('.qrimg', 'src'), i2 = PNG.sync.read(Buffer.from(u.split(',')[1], 'base64')), q2 = jsQR(new Uint8ClampedArray(i2.data), i2.width, i2.height); is('รูป QR ที่บันทึกสแกนได้', q2 && q2.data === q.data); } await p.tap('.sheet [data-close]'); await W(p, 400);

  // จอครัว จอเรียกคิว และ POS เปิดพร้อมกัน
  const big = await t.ctx({ storageState: undefined }); await big.close();
  const k = await c.newPage(); await k.setViewportSize({ width: 1180, height: 820 }); await k.goto(t.srv.url + 'kitchen.html'); await W(k, 600); await shot(k, 'k-login'); await k.fill('#pin', '2222'); await k.tap('#loginBtn'); await W(k, 700); await shot(k, 'k-main');
  const d = await c.newPage(); await d.setViewportSize({ width: 1280, height: 720 }); await d.goto(t.srv.url + 'board.html'); await W(d, 700); await shot(d, 'b-main');
  const s = await c.newPage(); await s.setViewportSize({ width: 1280, height: 800 }); await s.goto(t.srv.url + 'pos.html'); await W(s, 900); is('จอครัวกับ POS ใช้การล็อกอินเดียวกันในเครื่องเดียว', await s.isVisible('#app'));
  await s.click('[data-a=nav][data-v=queue]'); await W(s, 300); is('POS เห็นออเดอร์โต๊ะ 6', (await txt(s, '.board')).includes('โต๊ะ 6')); is('POS เห็นว่ากลับบ้านและโน้ต', (await txt(s, '.ticket:has-text("โต๊ะ 6")')).includes('1/2 หวานน้อย'));
  // ลูกค้าเรียก + ขอเช็คบิล + แนบสลิป
  await p.bringToFront(); await p.tap('#callBtn'); await W(p, 400); is('ปุ่มเรียกเปลี่ยนเป็นเรียกแล้ว', (await txt(p, '#callBtn')).includes('เรียกแล้ว')); await p.tap('[data-a=call][data-v=bill]'); await W(p, 400); await S('called');
  await s.bringToFront(); await s.waitForTimeout(5600); await shot(s, 's-call'); is('POS เด้งว่าโต๊ะเรียก', (await txt(s, '#alerts')).includes('โต๊ะ 6') && (await txt(s, '#alerts')).includes('ขอเช็คบิล'), await txt(s, '#alerts'));
  await k.bringToFront(); await k.waitForTimeout(4400); await shot(k, 'k-call'); is('จอครัวเห็นการเรียก', (await txt(k, '#calls')).includes('โต๊ะ 6')); await k.click('#calls button'); await W(k, 400);
  await p.bringToFront(); const png = new PNG({ width: 1500, height: 2400 }); for (let i = 0; i < png.data.length; i += 4) { png.data[i] = (i / 4 % 255); png.data[i + 1] = 180; png.data[i + 2] = 200; png.data[i + 3] = 255; } fs.writeFileSync(__dirname + '/shots/slip.png', PNG.sync.write(png));
  await p.setInputFiles('#slip', __dirname + '/shots/slip.png'); await W(p, 1500); await S('slip'); is('สถานะแนบสลิปแล้ว', (await txt(p, '#view')).includes('ได้รับสลิปแล้ว'));
  await s.bringToFront(); await s.waitForTimeout(5400); await shot(s, 's-slip'); await s.click('.ticket:has-text("โต๊ะ 6") [data-v=wait]'); await W(s, 500);
  await s.click('.upchip:has-text("โต๊ะ 6") [data-a=collect]'); await W(s, 400); await s.click('#sl'); await W(s, 500); await shot(s, 's-slipview'); is('POS เปิดดูสลิปได้', !!(await s.$('.slip img'))); await s.click('#confirm'); await W(s, 700); await s.click('.modal [data-close]'); await W(s, 300);
  await p.bringToFront(); await p.waitForTimeout(7400); await S('paid'); is('มือถือลูกค้าเห็นว่าชำระแล้ว', (await txt(p, '.ocard')).includes('ชำระแล้ว'));
  // ครัวทำ -> จอเรียกคิว
  await k.bringToFront(); await k.waitForTimeout(4300); const tk = '.tk:has-text("โต๊ะ 6")'; await k.click(tk + ' .itm'); await W(k, 150); is('แตะรายการเพื่อขีดฆ่า', !!(await k.$(tk + ' .itm.ok'))); await shot(k, 'k-tick'); await k.click(tk + ' .go'); await W(k, 500); await k.click(tk + ' .go'); await W(k, 500); await shot(k, 'k-ready');
  await p.bringToFront(); await p.waitForTimeout(7400); await S('ready'); is('ลูกค้าเห็นพร้อมเสิร์ฟ', (await p.$$('.steps .step.on')).length === 4);
  // บิลกลับบ้านเสร็จ -> จอเรียกคิวขึ้นเลขเต็มจอ
  await d.bringToFront(); await d.click('#snd'); await k.bringToFront(); await k.click('.tk.make:not(:has-text("โต๊ะ")) .go'); await W(k, 400); const no = await k.evaluate(() => ORD.filter(o => o.status === 'ready' && !o.table).sort((a, b) => b.no - a.no)[0].no);
  await d.bringToFront(); await d.waitForTimeout(4600); await shot(d, 'b-call'); is('จอเรียกคิวขึ้นเลขเต็มจอ', await d.isVisible('#call') && (await txt(d, '#call b')) === String(no).padStart(3, '0'), await txt(d, '#call b')); await d.waitForTimeout(5400); await shot(d, 'b-after'); is('แล้วย้ายไปช่องรับ', !(await d.isVisible('#call')) && (await txt(d, '#ready')).includes(String(no)));
  is('จอเรียกคิวไม่โชว์บิลที่เสิร์ฟถึงโต๊ะ', !(await txt(d, '#ready')).includes(String(await p.evaluate(() => myOrders[0].no)).padStart(3, '0')));
  // ปฏิเสธพร้อมเหตุผล -> ลูกค้าเห็น
  await p.bringToFront(); await p.tap('[data-a=menu]'); await W(p, 300); await p.tap('.item:has-text("ชามะนาว")'); await W(p, 400); await p.tap('#ok'); await W(p, 300); await p.tap('#cartBtn'); await W(p, 400); await p.tap('#send'); await W(p, 600);
  await s.bringToFront(); await s.waitForTimeout(5400); await s.click('.ticket.newt:has-text("โต๊ะ 6") [data-a=void]'); await W(s, 300); await s.click('[data-w="ปิดครัวแล้ว"]'); await s.click('#v-ok'); await W(s, 600); await p.bringToFront(); await p.waitForTimeout(7400); await S('void'); is('ลูกค้าเห็นเหตุผลที่ยกเลิก', (await txt(p, '#view')).includes('ปิดครัวแล้ว'));
  // ปิดรับออเดอร์ / ไม่มีเลขโต๊ะ
  is('พนักงานแก้ตั้งค่าไม่ได้', await s.evaluate(() => sapi('staffSaveSettings', { tableOrdering: 'off' }).then(() => 0, e => e.message.includes('เจ้าของ')))); await s.evaluate(() => { const k = CAFE.call('staffLogin', ['123456']).key; CAFE.call('staffSaveSettings', [k, { tableOrdering: 'off' }]); }); await W(s, 400); const z = await c.newPage(); await z.setViewportSize({ width: 390, height: 844 }); await z.goto(t.srv.url + 'order.html?t=3'); await W(z, 600); await shot(z, 'o-closed'); is('ปิดรับแล้วขึ้นข้อความ', (await txt(z, '#view')).includes('ปิดรับ'));
  console.log(`ผ่าน ${ok} พลาด ${bad}`); console.log('errors', t.errs.slice(0, 10)); await t.stop(); process.exit(bad || t.errs.length ? 1 : 0);
})().catch(e => { console.log('พัง', e.message.split('\n').slice(0, 6).join('\n'), e.stack.split('\n').find(x => x.includes('order.js'))); process.exit(2); });
