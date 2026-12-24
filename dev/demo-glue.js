/* หลังบ้านจำลองสำหรับหน้าลองเล่น: รัน Code.gs ตัวจริงในเบราว์เซอร์ ข้อมูลอยู่ในเครื่องนี้เท่านั้น */
(function () {
  const SAVE = 'cafe-pos-v4-demo';
  function host() {
    const hash = (v, k) => { const o = []; let h1 = 0x811c9dc5, h2 = 0x1000193; const s = k + '|' + v; for (let r = 0; r < 4; r++) { for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 0x01000193) >>> 0; h2 = Math.imul(h2 + s.charCodeAt(i) + r, 0x85ebca6b) >>> 0; h2 ^= h2 >>> 13; } for (let j = 0; j < 4; j++) o.push(((h1 >>> j * 8) & 255) - 128, ((h2 >>> j * 8) & 255) - 128); } return o; };
    const gas = makeGas({ hmac: hash, b64: b => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i] & 255); return btoa(s); }, unb64: s => { const t = atob(s), o = new Array(t.length); for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); o[i] = c > 127 ? c - 256 : c; } return o; } });
    const api = makeServer(gas.G); let stamp = '';
    const save = () => { try { const files = {}; Object.keys(gas.files).slice(-6).forEach(k => { const b = gas.files[k].getBlob(); files[k] = [b.getBytes(), b.getContentType()]; }); stamp = Date.now() + '-' + Math.random(); localStorage.setItem(SAVE, JSON.stringify({ stamp, at: Date.now(), props: gas.props, sheets: Object.values(gas.sheets).map(s => ({ n: s.name, c: s.cells, r: s.maxR, k: s.maxC, f: s.colFmt })), files })); localStorage.setItem(SAVE + '-stamp', stamp); } catch (e) {} };
    const read = () => { let d = null; try { d = JSON.parse(localStorage.getItem(SAVE)); } catch (e) {} if (!d || Date.now() - d.at > 86400000) return false; stamp = d.stamp; Object.keys(gas.sheets).forEach(k => delete gas.sheets[k]); d.sheets.forEach(x => { const s = new gas.Sheet(x.n, x.r, x.k); s.cells = x.c; s.colFmt = x.f; gas.sheets[x.n] = s; }); Object.keys(gas.props).forEach(k => delete gas.props[k]); Object.assign(gas.props, d.props); Object.keys(d.files || {}).forEach(k => { gas.files[k] = { getId: () => k, getBlob: () => ({ getBytes: () => d.files[k][0], getContentType: () => d.files[k][1] }) }; }); Object.keys(gas.cache).forEach(k => { if (k === 'rev') delete gas.cache[k]; }); return true; };
    const seed = () => { Object.keys(gas.sheets).forEach(k => delete gas.sheets[k]); Object.keys(gas.props).forEach(k => delete gas.props[k]); Object.keys(gas.cache).forEach(k => delete gas.cache[k]); let tz = 'Asia/Bangkok'; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch (e) {} if (!/^[A-Za-z]+\/[A-Za-z0-9_+\/-]+$/.test(tz)) tz = 'Asia/Bangkok'; api.__seed(tz); save(); };
    const fresh = () => { try { const s = localStorage.getItem(SAVE + '-stamp'); if (s && s !== stamp) read(); } catch (e) {} };
    if (!read()) seed();
    return {
      call(fn, args) { fresh(); if (fn === 'staffUploadImage') throw new Error('หน้าลองเล่นยังเก็บรูปไม่ได้ ใช้ได้เมื่อติดตั้งบน Google Sheet แล้ว'); if (/_$|^__/.test(fn) || !api[fn]) throw new Error('ไม่พบฟังก์ชัน ' + fn); const before = JSON.stringify([gas.props, Object.values(gas.sheets).map(s => s.writes)]); const r = gas.wire(api[fn], args); if (JSON.stringify([gas.props, Object.values(gas.sheets).map(s => s.writes)]) !== before) save(); return r; },
      reset() { try { Object.keys(localStorage).filter(k => /^cafe-/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {} seed(); },
      outbox: gas.outbox, gas: gas,
    };
  }
  let H = null; try { if (parent !== window && parent.CAFE) H = parent.CAFE; } catch (e) {}
  if (!H) H = window.CAFE = host();
  const q = {}; try { new URLSearchParams(location.search).forEach((v, k) => q[k] = v); } catch (e) {}
  if (!q.t) q.t = H.table || '4';
  // หน้าลองเล่นสั่งพิมพ์และส่งอีเมลจริงไม่ได้ เลยเปิดตัวอย่างให้ดูแทน
  const peek = (title, body) => {
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:99;background:rgba(30,18,12,.78);overflow:auto;display:grid;place-items:center;padding:24px 16px;cursor:pointer';
    d.innerHTML = '<div style="display:grid;gap:16px;justify-items:center;width:100%"><div style="color:#FFF8F0;font:500 18px/1.5 Mitr,Anuphan,sans-serif;text-align:center">' + title + '<div style="font:400 14px Anuphan,sans-serif;opacity:.8">แตะตรงไหนก็ได้เพื่อปิด</div></div>' + body + '</div>';
    d.onclick = () => d.remove(); document.body.appendChild(d);
  };
  window.print = () => {
    const r = document.querySelector('#printRoot'), m = document.querySelector('#pageCss').textContent.match(/size:(\d+)mm (\d+)mm/);
    if (!r || !m || !document.body.classList.contains('printing')) return peek('ตัวจริงจะพิมพ์ QR ทุกโต๊ะลงกระดาษ A4 แถวละ 3 ใบ', '');
    const z = Math.min(1.7, (innerWidth - 40) / (m[1] * 3.78));
    peek('ตัวอย่างงานพิมพ์ ' + m[1] + ' × ' + m[2] + ' มม.', '<div style="zoom:' + z.toFixed(2) + ';display:flex;flex-wrap:wrap;gap:8px;justify-content:center">' + Array.from(r.children).map(x => '<div style="background:#fff;border-radius:3px;width:' + m[1] + 'mm">' + x.outerHTML + '</div>').join('') + '</div>');
    document.body.classList.remove('printing');
  };
  addEventListener('DOMContentLoaded', () => {
    const l = document.querySelector('#login'); if (!l) return;
    const p = document.createElement('p'); p.textContent = 'หน้าลองเล่น: เจ้าของใช้ PIN 123456 พนักงานใช้ 2222'; p.style.cssText = 'font-size:14px;opacity:.75;margin:0;text-align:center'; (l.querySelector('.box') || l).appendChild(p);
  });
  const run = (ok, bad) => new Proxy({}, { get(_, k) { if (k === 'withSuccessHandler') return f => run(f, bad); if (k === 'withFailureHandler') return f => run(ok, f); return (...a) => { const args = JSON.parse(JSON.stringify(a)); setTimeout(() => { let r; try { r = H.call(k, args); } catch (e) { bad && bad(new Error('Error: ' + e.message)); return; } ok && ok(r); if (k === 'staffTestMail') peek('ตัวอย่างอีเมลสรุปยอด (หน้าลองเล่นไม่ได้ส่งจริง)', '<div style="background:#fff;border-radius:16px;padding:20px;width:min(480px,100%)">' + H.outbox[H.outbox.length - 1].htmlBody + '</div>'); }, H.lag || 90); }; } });
  window.google = { script: { run: run(null, null), url: { getLocation: cb => setTimeout(() => cb({ parameter: q, hash: '' }), 0) } } };
})();
