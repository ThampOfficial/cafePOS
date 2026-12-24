const { start, shot } = require('./common');
(async () => {
  const t = await start(), W = (p, ms = 350) => p.waitForTimeout(ms);
  for (const [tag, w, h, scheme] of [['L', 390, 844, 'light'], ['D', 360, 740, 'dark']]) {
    const c = await t.ctx({ viewport: { width: w, height: h }, colorScheme: scheme, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await c.newPage();
    const over = async n => { const o = await p.evaluate(() => { const W = innerWidth, l = []; document.querySelectorAll('body *').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && r.right > W + 1 && !e.closest('.tablewrap,#printRoot,.chips')) l.push(e.tagName + '.' + String(e.className).slice(0, 30) + ' ' + Math.round(r.right)); }); return [document.documentElement.scrollWidth, l.slice(0, 5)]; }); if (o[0] > w || o[1].length) console.log('  ล้นจอ', tag, n, JSON.stringify(o)); };
    const S = async n => { await over(n); await shot(p, 'm' + tag + '-' + n); };
    await p.goto(t.srv.url + 'pos.html'); await W(p, 800); await S('login'); await p.fill('#pin', '123456'); await p.tap('#loginBtn'); await p.waitForSelector('#app:not([hidden])'); await W(p); await S('pos');
    await p.tap('.tile:has-text("ลาเต้")'); await W(p, 450); await S('opt'); await p.tap('#okopt'); await W(p, 450); await p.tap('.tile:has-text("เดอร์ตี้")'); await W(p, 400); await p.tap('#okopt'); await W(p, 400);
    await p.tap('#fab'); await W(p, 450); await S('cart'); await p.tap('[data-a=pay]'); await W(p, 450); await S('pay'); await p.tap('.modal [data-pm=qr]'); await W(p); await S('payqr'); await p.tap('.modal [data-pm=cash]'); await W(p, 200); await p.tap('.modal [data-qk="500"]'); await W(p, 200); await p.tap('#confirm'); await W(p, 700); await S('receipt'); await p.tap('.modal [data-close]'); await W(p, 400);
    for (const v of ['queue', 'hist', 'report', 'menu', 'set']) { await p.tap(`[data-a=nav][data-v=${v}]`); await W(p, 700); await S(v); }
    for (const v of ['opts', 'staff', 'device']) { await p.tap(`.chips [data-v=${v}]`); await W(p, 400); await S('set-' + v); }
    await p.tap('[data-a=nav][data-v=hist]'); await W(p, 500); await p.tap('[data-a=close]'); await W(p, 700); await S('close');
    // ลากแผ่นลงเพื่อปิด
    const g = await (await p.$('.grab')).boundingBox(); await p.mouse.move(g.x + 100, g.y + 10); await p.mouse.down(); await p.mouse.move(g.x + 100, g.y + 60, { steps: 4 }); await W(p, 300); await p.mouse.up(); await W(p, 350); console.log(tag, 'ลากสั้นช้า ไม่ปิด:', !!(await p.$('#modalRoot .modal')));
    const g2 = await (await p.$('.grab')).boundingBox(); await p.mouse.move(g2.x + 100, g2.y + 10); await p.mouse.down(); await p.mouse.move(g2.x + 100, g2.y + 220, { steps: 6 }); await p.mouse.up(); await W(p, 400); console.log(tag, 'ลากยาว ปิด:', !(await p.$('#modalRoot .modal')));
    await c.close();
  }
  console.log('errs', t.errs); await t.stop();
})();
