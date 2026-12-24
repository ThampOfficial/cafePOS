const { start, shot } = require('./common');
let ok = 0, bad = 0; const is = (n, c, x) => { c ? ok++ : (bad++, console.log('  ✗', n, x === undefined ? '' : JSON.stringify(x))); };
(async () => {
  const t = await start(), W = (p, ms = 500) => p.waitForTimeout(ms);
  // จอกว้าง: POS คู่มือถือลูกค้า
  const c = await t.ctx({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage(); await p.goto(t.srv.url + 'index.html'); await W(p, 1800); await shot(p, 'h-wide');
  const pos = p.frames().find(f => f.url().includes('pos.html')), ph = p.frames().find(f => f.url().includes('order.html')); is('เข้า POS ให้เลย', await pos.isVisible('#app'));
  await ph.click('.item:has-text("ชาไทย")'); await W(p, 400); await ph.click('#ok'); await W(p, 400); await ph.click('#cartBtn'); await W(p, 400); await ph.click('#send'); await W(p, 5600); await shot(p, 'h-wide2'); is('สั่งจากมือถือแล้ว POS เห็นใน 5 วินาที', (await pos.textContent('.toast').catch(() => '')).includes('โต๊ะ 4') || (await pos.textContent('.navbtn .badge')) === '7', await pos.textContent('.navbtn .badge'));
  await p.click('[data-v=kitchen]'); await W(p, 1200); await shot(p, 'h-kitchen'); await p.click('[data-v=board]'); await W(p, 1200); await shot(p, 'h-board');
  await p.click('[data-v=pos]'); await W(p, 300); await pos.click('[data-a=nav][data-v=hist]'); await W(p, 600); await pos.click('.hist tr.click >> nth=6'); await W(p, 400); await pos.click('#pl'); await W(p, 600); await shot(p, 'h-label'); is('ตัวอย่างสติกเกอร์แก้ว', (await pos.locator('text=ตัวอย่างงานพิมพ์').count()) === 1); await pos.locator('text=ตัวอย่างงานพิมพ์').click(); await W(p, 200); await pos.click('#pr'); await W(p, 500); await shot(p, 'h-rcpt'); await pos.locator('text=ตัวอย่างงานพิมพ์').click(); await pos.click('.modal [data-close]'); await W(p, 300);
  await pos.click('[data-a=nav][data-v=set]'); await W(p, 300); await pos.click('.chips [data-v=mail]'); await W(p, 300); await pos.fill('#s-mailTo', 'me@example.com'); await pos.click('[data-a=testMail]'); await W(p, 900); await shot(p, 'h-mail'); is('ตัวอย่างอีเมล', (await pos.locator('text=ตัวอย่างอีเมลสรุปยอด').count()) === 1);
  // วิธีลง
  await p.click('[data-v=install]'); await W(p, 500); await shot(p, 'h-how');
  for (const k of ['Code', 'Index', 'Order', 'Kitchen', 'Board']) { await p.click('#copy-' + k); await W(p, 150); const got = await p.evaluate(() => navigator.clipboard.readText()), want = require('fs').readFileSync(__dirname + '/../../apps-script/' + (k === 'Code' ? 'Code.gs' : k + '.html'), 'utf8'); is('คัดลอก ' + k + ' ตรงทุกตัวอักษร', got === want, [got.length, want.length]); }
  await p.evaluate(() => document.querySelector('#how').scrollTo(0, 99999)); await W(p, 200); await shot(p, 'h-how2');
  await p.click('#reset'); await p.click('#reset'); await W(p, 1500); is('ล้างแล้วกลับหน้าเดิม', await p.isVisible('#how')); await c.close();
  // มือถือ
  for (const [n, w, h, s] of [['p', 390, 780, 'light'], ['d', 360, 700, 'dark']]) { const m = await t.ctx({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: s }), q = await m.newPage(); await q.goto(t.srv.url + 'index.html'); await W(q, 1500); await shot(q, 'h-' + n + '-pos'); await q.tap('[data-v=order]'); await W(q, 1100); await shot(q, 'h-' + n + '-order'); await q.tap('[data-v=install]'); await W(q, 500); await shot(q, 'h-' + n + '-how'); await q.evaluate(() => document.querySelector('#how').scrollTo(0, 700)); await W(q, 200); await shot(q, 'h-' + n + '-how2'); is('ไม่ล้นจอ ' + w, await q.evaluate(() => document.documentElement.scrollWidth) <= w); await m.close(); }
  console.log(`ผ่าน ${ok} พลาด ${bad}`, t.errs.slice(0, 6)); await t.stop();
})().catch(e => { console.log('พัง', e.message.split('\n').slice(0, 5).join('\n'), e.stack.split('\n').find(x => x.includes('hub.js'))); process.exit(2); });
