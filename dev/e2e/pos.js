/* ทดสอบหน้า POS ครบทุกทาง: ขาย พัก จ่ายทีหลัง เก็บเงินโต๊ะ ยกเลิก ลิ้นชัก ปิดยอด เมนู ตั้งค่า */
const { start, shot } = require('./common'), fs = require('fs'), path = require('path');
const jsQR = require('../node_modules/jsqr'), { PNG } = require('../node_modules/pngjs');
let ok = 0, bad = 0; const is = (n, c, x) => { c ? ok++ : (bad++, console.log('  ✗', n, x === undefined ? '' : JSON.stringify(x))); };
const only = process.argv[2];
(async () => {
  const t = await start(), W = (p, ms = 260) => p.waitForTimeout(ms);
  const open = async (o = {}, pin = '123456') => { const c = await t.ctx(o), p = await c.newPage(); await p.goto(t.srv.url + 'pos.html'); await W(p, 700); await p.fill('#pin', pin); await p.click('#loginBtn'); await p.waitForSelector('#app:not([hidden])'); await W(p, 300); return p; };
  const orders = p => p.evaluate(() => { const s = window.CAFE.gas.sheets.Orders.getDataRange().getValues(), h = s[0]; return s.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]]))); });
  const txt = (p, s) => p.textContent(s), nav = async (p, v) => { await p.click(`[data-a=nav][data-v=${v}]`); await W(p, 420); };
  const qrText = async (p, sel) => { const b = await (await p.$(sel)).screenshot(); const i = PNG.sync.read(b); const r = jsQR(new Uint8ClampedArray(i.data), i.width, i.height); return r && r.data; };
  const run = async (n, f) => { if (only && !n.includes(only)) return; console.log('•', n); try { await f(); } catch (e) { bad++; console.log('  ✗ พัง', e.message.split('\n').slice(0, 4).join(' / ')); } };

  await run('ขายหน้าร้าน', async () => {
    const p = await open();
    await p.click('.tile:has-text("ลาเต้")'); await W(p); await shot(p, 'pos-opt');
    for (const v of ['ใหญ่', '0%', 'นมโอ๊ต', 'ช็อต', 'ไข่มุก']) await p.click(`.modal [data-v="${v}"]`);
    await p.fill('#memo', 'ไม่ใส่หลอด'); await shot(p, 'pos-opt2');
    await p.click('#okopt'); await W(p);
    is('ชื่อตัวเลือกในตะกร้า', (await txt(p, '.line .md')).includes('ใหญ่ · หวาน 0% · นมโอ๊ต · +ช็อต · +ไข่มุก · “ไม่ใส่หลอด”'), await txt(p, '.line .md'));
    await p.click('.tile:has-text("บราวนี่")'); await p.click('.tile:has-text("บราวนี่")'); await W(p);
    is('ขนมไม่ถามตัวเลือก รวมเป็นแถวเดียว', await p.$$eval('.line', l => l.length) === 2);
    await p.click('[data-a=type][data-v="กลับบ้าน"]'); await p.fill('#note', 'พี่แอน'); await p.fill('#disc', '15'); await W(p);
    await shot(p, 'pos-cart');
    const total = (await txt(p, '.row.total .num')).replace(/[฿,]/g, '');
    await p.click('[data-a=pay]'); await W(p); await shot(p, 'pos-pay');
    is('หัวหน้าต่างจ่ายเงินยอดตรง', (await txt(p, '.phead .num')).replace(/[฿,]/g, '') === total);
    await p.fill('#m-phone', '000-000-0001'); await p.click('#m-find'); await W(p, 400);
    is('เจอสมาชิก', (await txt(p, '.memb')).includes('คุณมด')); 
    is('แลกแต้มได้เมื่อครบ', !!(await p.$('#m-redeem'))); await p.check('#m-redeem'); await W(p);
    const after = +(await txt(p, '.phead .num')).replace(/[฿,]/g, ''); is('ใช้แต้มแล้วยอดลด', after < +total, [after, total]);
    await p.click('.modal [data-qk="500"]'); await W(p); is('เงินทอนถูก', +(await txt(p, '#chg')).replace(/[฿,]/g, '') === 500 - after); await shot(p, 'pos-pay2');
    await p.click('#confirm'); await W(p, 700); await shot(p, 'pos-receipt');
    const o = (await orders(p)).pop();
    is('บิลเข้าชีต ยอดตรงกับหน้าจอ', +o.total === after && o.pay === 'cash' && +o.received === 500 && o.type === 'กลับบ้าน' && o.note === 'พี่แอน', o);
    is('เก็บชื่อคนขาย', o.by === 'เจ้าของร้าน', o.by);
    is('ใบเสร็จมีแต้มและเลขบิล', /สมาชิก 000xxx0001/.test(await txt(p, '.receipt')) && (await txt(p, '.receipt')).includes('#0' + o.no));
    // พิมพ์ใบเสร็จและสติกเกอร์
    for (const [b, n] of [['#pr', 'print-receipt'], ['#pl', 'print-label']]) {
      await p.evaluate(() => { window.print = () => { window.__printed = 1; }; }); await p.click(b); await W(p, 250);
      const css = await p.evaluate(() => document.querySelector('#pageCss').textContent); await p.pdf({ path: __dirname + '/shots/' + n + '.pdf', preferCSSPageSize: true, printBackground: true }); console.log('   ', n, css, await p.evaluate(() => window.__printed));
    }
    await p.click('.modal [data-close]'); await W(p, 400); is('ตะกร้าล้างแล้ว', !!(await p.$('.cart .empty')));
    is('ช่องทางกลับเป็นค่าเริ่มต้น', await p.getAttribute('[data-a=type][data-v="ทานที่ร้าน"]', 'aria-pressed') === 'true');
    await p.context().close();
  });

  await run('พักบิล และจ่ายทีหลัง', async () => {
    const p = await open(); await p.click('.tile:has-text("ครัวซองต์")'); await p.fill('#tbl', '7'); await p.click('[data-a=hold]'); await W(p);
    is('ขึ้นปุ่มพักไว้', (await txt(p, '[data-a=held]')).includes('1')); await p.click('[data-a=held]'); await W(p); await shot(p, 'pos-held'); await p.click('[data-use]'); await W(p);
    is('เรียกคืนพร้อมโต๊ะ', await p.inputValue('#tbl') === '7' && await p.$$eval('.line', l => l.length) === 1);
    await p.reload(); await W(p, 900); is('รีเฟรชแล้วตะกร้ายังอยู่ ไม่ต้องใส่ PIN ใหม่', await p.inputValue('#tbl') === '7');
    await p.click('[data-a=later]'); await W(p, 600); const o = (await orders(p)).pop(); is('จ่ายทีหลังเข้าคิวแบบยังไม่ชำระ', o.paid !== true && String(o.table) === '7' && o.status === 'wait', o);
    await p.click('[data-a=dues]'); await W(p); await shot(p, 'pos-dues'); is('อยู่ในรายการรอเก็บเงิน', (await txt(p, '.modal')).includes('โต๊ะ 7')); await p.context().close();
  });

  await run('เก็บเงินรวมโต๊ะด้วย QR', async () => {
    const p = await open(); await p.click('[data-a=dues]'); await W(p); await p.click('.modal .row:has-text("โต๊ะ 4") [data-a=collect]'); await W(p); await shot(p, 'pos-table-bill');
    const sum = (await orders(p)).filter(o => String(o.table) === '4' && o.paid !== true && o.status !== 'void').reduce((a, o) => a + +o.total, 0);
    is('ยอดรวมสองบิลของโต๊ะ', +(await txt(p, '.phead .num')).replace(/[฿,]/g, '') === sum, sum);
    await p.click('.modal [data-pm=qr]'); await W(p); await shot(p, 'pos-table-qr'); const q = await qrText(p, '#qr');
    is('QR อ่านได้และยอดถูก', !!q && q.includes('54' + String(sum.toFixed(2).length).padStart(2, '0') + sum.toFixed(2)), q);
    const pk = await p.$$('[data-pk]'); await pk[1].click(); await W(p); is('เลือกจ่ายเฉพาะบางบิลได้', +(await txt(p, '.phead .num')).replace(/[฿,]/g, '') < sum);
    await (await p.$$('[data-pk]'))[1].click(); await W(p); await p.click('#confirm'); await W(p, 700); await shot(p, 'pos-table-receipt');
    const l = (await orders(p)).filter(o => String(o.table) === '4').slice(-2); is('สองบิลชำระพร้อมกัน', l.every(o => o.paid === true && o.pay === 'qr') && l[0].grp && l[0].grp === l[1].grp, l.map(o => [o.no, o.paid, o.grp])); await p.context().close();
  });

  await run('คิว รับและปฏิเสธ', async () => {
    const p = await open(); await nav(p, 'queue'); await p.click('.ticket.newt [data-a=void]'); await W(p); await shot(p, 'pos-reject'); await p.click('.modal [data-w="ของหมด"]'); await p.click('#v-ok'); await W(p, 700);
    const o = (await orders(p)).find(x => String(x.table) === '2' && x.status === 'void' && String(x.note).includes('น้ำเปล่า')); is('ปฏิเสธพร้อมเหตุผล', o && /ของหมด/.test(o.voidBy), o && o.voidBy);
    await p.click('.ticket [data-v=make]'); await W(p, 500); is('ขยับไปกำลังทำ', (await orders(p)).filter(x => x.status === 'make').length === 3); await p.context().close();
  });

  await run('ลิ้นชักและปิดยอด', async () => {
    const p = await open(); await nav(p, 'hist'); await p.click('[data-a=drawer]'); await W(p, 500); await shot(p, 'pos-drawer');
    const before = +(await txt(p, '.phead .num')).replace(/[฿,]/g, ''); await p.fill('#d-amt', '80'); await p.fill('#d-note', 'ซื้อนม'); await p.click('#d-ok'); await W(p, 500);
    is('เบิกแล้วยอดลิ้นชักลด', +(await txt(p, '.phead .num')).replace(/[฿,]/g, '') === before - 80); await p.click('.modal [data-a=close]'); await W(p, 600);
    await p.click('.modal summary'); await p.fill('[data-n="1000"]', '2'); await p.fill('[data-n="100"]', '3'); await p.fill('[data-n="5"]', '2'); await W(p); is('นับแบงก์รวมให้', await p.inputValue('#cd-count') === '2310'); await shot(p, 'pos-close');
    await p.click('#cd-ok'); await W(p, 600); const c = await p.evaluate(() => window.CAFE.gas.sheets.Closes.getDataRange().getValues()); is('ปิดยอดลงชีต', c.length === 2 && c[1].includes(2310), c); await p.context().close();
  });

  await run('ยกเลิกบิลที่จ่ายแล้ว (พนักงาน)', async () => {
    const p = await open({}, '2222'); is('พนักงานเห็นแค่ 4 เมนู', (await p.$$eval('.navbtn', l => l.map(x => x.textContent.replace(/\d+/g, '')))).join() === 'ขาย,คิว,บิล,สต็อก', await p.$$eval('.navbtn', l => l.map(x => x.textContent)));
    await nav(p, 'menu'); await shot(p, 'staff-stock'); is('พนักงานไม่เห็นต้นทุน', !(await txt(p, '#view')).includes('ต้นทุน'));
    const cost = await p.evaluate(() => S.menu.some(m => m.cost !== null && m.cost !== undefined)); is('ต้นทุนไม่ถูกส่งมาให้พนักงานเลย', !cost);
    await nav(p, 'hist'); await p.click('.hist tr.click:has-text("เสิร์ฟแล้ว")'); await W(p); await shot(p, 'pos-bill'); await p.click('#vd'); await W(p); await shot(p, 'pos-void');
    await p.click('#v-ok'); await W(p, 200); is('ต้องใส่ PIN เจ้าของ', (await txt(p, '.toast')).includes('PIN')); await p.fill('#v-pin', '9999'); await p.click('#v-ok'); await W(p, 400); is('PIN ผิดยกเลิกไม่ได้', !!(await p.$('#v-ok')), await txt(p, '.toast'));
    await p.fill('#v-pin', '123456'); await p.click('#v-ok'); await W(p, 700); const v = (await orders(p)).filter(o => o.status === 'void' && String(o.voidBy).startsWith('แนน') && String(o.voidBy).includes('ลูกค้าเปลี่ยนใจ')); is('ยกเลิกได้และบันทึกชื่อคน', v.length === 1, v.map(x => x.voidBy)); await p.context().close();
  });

  await run('เมนู เพิ่ม แก้ ลบ อัปรูป', async () => {
    const p = await open(); await nav(p, 'menu'); await p.click('[data-a=editMenu][data-id=""]'); await W(p); await p.fill('#e-name', 'ลาเต้ส้ม'); await p.fill('#e-price', '95'); await p.fill('#e-cost', '30'); await p.click('[data-tag="ใหม่"]'); await p.uncheck('[data-temp="ร้อน"]'); await p.uncheck('[data-temp="ปั่น"]').catch(() => {}); await p.check('#e-milk');
    fs.writeFileSync(__dirname + '/shots/pic.png', PNG.sync.write(Object.assign(new PNG({ width: 1200, height: 900 }), {}))); await p.setInputFiles('#e-file', __dirname + '/shots/pic.png'); await W(p, 700); await shot(p, 'pos-editmenu'); is('หน้าลองเล่นบอกว่าอัปรูปไม่ได้', (await txt(p, '.toast')).includes('หน้าลองเล่น')); await p.fill('#e-img', 'https://img.test/a.svg'); await W(p, 200);
    await p.click('#e-ok'); await W(p, 500); const m = await p.evaluate(() => S.menu.find(x => x.name === 'ลาเต้ส้ม')); is('เพิ่มเมนูแล้ว', m && m.price === 95 && m.cost === 30 && m.tag === 'ใหม่' && m.temps.join() === 'เย็น' && m.milk, m);
    await p.click(`[data-a=editMenu][data-id="${m.id}"]`); await W(p); await p.fill('#e-price', '99'); await p.click('#e-ok'); await W(p, 500); is('แก้ราคาแล้ว', await p.evaluate(() => S.menu.find(x => x.name === 'ลาเต้ส้ม').price) === 99);
    await p.click(`[data-a=toggle][data-id="${m.id}"]`); await W(p, 400); is('ปิดขาย', await p.evaluate(() => !S.menu.find(x => x.name === 'ลาเต้ส้ม').active));
    await p.click(`[data-a=editMenu][data-id="${m.id}"]`); await W(p); await p.click('#e-del'); await p.click('#e-del'); await W(p, 500); is('ลบแล้ว', await p.evaluate(() => !S.menu.find(x => x.name === 'ลาเต้ส้ม')));
    const st = await p.evaluate(() => S.menu.find(x => x.stock !== null)); await p.click(`[data-a=stock][data-id="${st.id}"][data-d="1"]`); await W(p, 400); is('เพิ่มสต็อก', await p.evaluate(i => S.menu.find(x => x.id === i).stock, st.id) === st.stock + 1); await p.context().close();
  });

  await run('ตั้งค่าทุกแท็บ', async () => {
    const p = await open(); await nav(p, 'set'); await p.fill('#s-channels', 'ทานที่ร้าน, กลับบ้าน, Grab, LINE MAN'); await p.click('#s-save'); await W(p, 500); is('ช่องทางใหม่', await p.evaluate(() => S.settings.channels.length) === 4);
    const tab = async v => { await p.click(`.chips [data-v=${v}]`); await W(p, 400); await shot(p, 'set-' + v); }, save = async () => { await p.click('#s-save'); await W(p, 500); };
    await tab('table'); is('QR ครบทุกโต๊ะ', (await p.$$('.qrcard canvas, .qrcard img')).length >= 8); await p.fill('#s-tables', '10'); await save(); is('จำนวนโต๊ะ', await p.evaluate(() => S.settings.tables) === 10);
    const q = await qrText(p, '.qrcard:nth-child(3) .q'); is('QR โต๊ะ 3 พาไปลิงก์โต๊ะ 3', !!q && /[?&]t=3$/.test(q), q);
    await tab('money'); await p.click('#s-vm [data-seg=incl]'); await p.fill('#s-ptEvery', '40'); await save(); is('VAT รวมในราคา', await p.evaluate(() => S.settings.vatMode + S.settings.ptEvery) === 'incl40');
    await tab('opts'); await p.click('[data-g=top] [data-more=top]'); const r = await p.$$('[data-g=top] .optrow'); await (await r[r.length - 1].$('input:not([type=radio])')).fill('วุ้นมะพร้าว'); await (await r[r.length - 1].$('input[type=number]')).fill('12'); await save(); is('เพิ่มท็อปปิ้ง', await p.evaluate(() => JSON.stringify(S.settings.opts.top.list.slice(-1)[0])) === '["วุ้นมะพร้าว",12]', await p.evaluate(() => S.settings.opts.top.list));
    await tab('staff'); await p.click('#s-addstaff'); const sr = await p.$$('#s-staff .staffrow'); const ins = await sr[sr.length - 1].$$('input'); await ins[0].fill('มิ้น'); await ins[1].fill('4444'); await shot(p, 'set-staff2'); await save(); is('เพิ่มพนักงาน', await p.evaluate(() => S.settings.staff.map(x => x.name).join()) === 'แนน,โอ,มิ้น', await p.evaluate(() => S.settings.staff)); is('ไม่ส่ง PIN พนักงานกลับมาที่หน้าเว็บ', !(await p.evaluate(() => JSON.stringify(S.settings))).includes('4444'));
    await tab('device'); await p.click('#s-paper [data-seg="58"]'); await p.click('#s-label [data-seg="50x30"]'); await save(); is('กระดาษ', await p.evaluate(() => S.settings.paper + 'x' + S.settings.labelW) === '58x50');
    await tab('mail'); await p.click('#s-mail [data-seg=on]'); await p.fill('#s-mailTo', 'owner@example.com'); await save(); is('เปิดส่งสรุป', await p.evaluate(() => S.settings.mail) === 'on' && await p.evaluate(() => window.CAFE.gas.triggers.length) === 1); await p.click('[data-a=testMail]'); await W(p, 600); is('ส่งทดสอบ', await p.evaluate(() => window.CAFE.gas.outbox.length) === 1); await p.click('text=ตัวอย่างอีเมลสรุปยอด'); await W(p, 200);
    await tab('staff'); await p.fill('#s-pin', '777777'); await save(); await p.reload(); await W(p, 900); is('เปลี่ยน PIN แล้วเครื่องนี้ยังใช้ต่อได้', await p.isVisible('#app')); await p.context().close();
  });

  await run('เครื่องอยู่คนละเขตเวลากับร้าน', async () => {
    const p = await open(); await p.evaluate(() => { const k = CAFE.call('staffLogin', ['123456']).key; CAFE.call('staffSaveSettings', [k, { tz: 'Asia/Bangkok' }]); }); await p.reload(); await W(p, 900); await shot(p, 'pos-tz'); is('ถามเรื่องเขตเวลา', (await txt(p, '#alerts')).includes('Vancouver'), await txt(p, '#alerts'));
    await p.click('[data-a=tz][data-v=here]'); await W(p, 700); is('เปลี่ยนเป็นเวลาเครื่องนี้', await p.evaluate(() => S.settings.tz) === 'America/Vancouver' && !(await txt(p, '#alerts')).includes('Vancouver')); is('วันนี้ตรงกับเครื่อง', await p.evaluate(() => S.today === new Date().toLocaleDateString('en-CA')));
    await p.evaluate(() => { const k = CAFE.call('staffLogin', ['123456']).key; CAFE.call('staffSaveSettings', [k, { tz: 'Asia/Bangkok' }]); }); await p.reload(); await W(p, 900); await p.click('[data-a=tz][data-v=keep]'); await p.reload(); await W(p, 900); is('กดคงไว้แล้วไม่ถามอีก', !(await txt(p, '#alerts')).includes('Vancouver')); await p.context().close();
  });

  await run('รายงาน', async () => { const p = await open(); await nav(p, 'report'); await shot(p, 'rep-1', { fullPage: false }); await p.click('[data-a=range][data-v="7"]'); await W(p, 600); await shot(p, 'rep-7'); await p.click('[data-a=range][data-v="30"]'); await W(p, 600); await p.evaluate(() => document.querySelector('#main').scrollTop = 9999); await shot(p, 'rep-30'); await p.context().close(); });

  console.log(`ผ่าน ${ok} พลาด ${bad}`); console.log('errors', t.errs.slice(0, 10)); await t.stop(); process.exit(bad || t.errs.length ? 1 : 0);
})();
