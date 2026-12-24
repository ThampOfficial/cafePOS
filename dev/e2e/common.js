/* ตัวช่วยทดสอบในเบราว์เซอร์: เสิร์ฟไฟล์ในเครื่อง ฟอนต์จริงจาก @fontsource และ QR library ในเครื่อง */
require('fs').mkdirSync(__dirname + '/shots', { recursive: true });
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'site'), NM = path.join(__dirname, '..', 'node_modules');
const { chromium } = require('playwright');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.txt': 'text/plain; charset=utf-8' };
function serve() {
  return new Promise(r => { const s = http.createServer((q, a) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { a.writeHead(404); return a.end('nope'); } a.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); a.end(d); }); }).listen(0, () => r({ s, url: 'http://127.0.0.1:' + s.address().port + '/' })); });
}
function fontCss() {
  const out = [];
  for (const [fam, dir] of [['Mitr', 'mitr'], ['Anuphan', 'anuphan']]) for (const w of [400, 500, 600]) for (const [sub, range] of [['thai', 'U+0E01-0E5B,U+200C-200D,U+25CC'], ['latin', 'U+0000-00FF,U+2000-206F,U+20AC,U+2212']]) {
    const f = path.join(NM, '@fontsource', dir, 'files', `${dir}-${sub}-${w}-normal.woff2`);
    if (fs.existsSync(f)) out.push(`@font-face{font-family:"${fam}";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format("woff2");unicode-range:${range}}`);
  }
  return out.join('\n');
}
const FONT = fontCss(), QR = fs.readFileSync(path.join(NM, 'qrcodejs', 'qrcode.min.js'));
async function start(opt = {}) {
  const srv = await serve(), browser = await chromium.launch();
  const errs = [];
  const ctx = async (o = {}) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: 'America/Vancouver', locale: 'th-TH', ...o });
    await c.route('**/*', r => { const u = r.request().url(); if (u.startsWith(srv.url) || u.startsWith('data:') || u.startsWith('blob:')) return r.continue(); if (u.includes('fonts.googleapis.com')) return r.fulfill({ contentType: 'text/css', body: FONT }); if (u.includes('qrcode.min.js')) return r.fulfill({ contentType: 'text/javascript', body: QR }); if (u.startsWith('https://img.test/')) return r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#b98a5a"/><circle cx="400" cy="300" r="210" fill="#f3e3cd"/><circle cx="400" cy="300" r="165" fill="#6b4226"/></svg>' }); errs.push('BLOCKED ' + u); return r.abort(); });
    c.on('page', p => { p.on('pageerror', e => errs.push('PAGEERROR ' + p.url().split('/').pop() + ' ' + e.message + ' ' + String(e.stack).split('\n')[1])); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); });
    return c;
  };
  return { srv, browser, ctx, errs, stop: async () => { await browser.close(); srv.s.close(); } };
}
const shot = (p, n, o = {}) => p.screenshot({ path: path.join(__dirname, 'shots', n + '.png'), ...o });
module.exports = { start, shot };
