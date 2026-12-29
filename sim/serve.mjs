import { createServer } from 'node:http'; import { readFileSync, existsSync, appendFileSync } from 'node:fs'; import { extname, join } from 'node:path';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const drive = `<script type="module">
const log = (...a) => fetch('/log', { method: 'POST', body: a.join(' ') }), wait = (ms) => new Promise((d) => setTimeout(d, ms));
addEventListener('error', (e) => log('error', e.message)); addEventListener('unhandledrejection', (e) => log('rejection', e.reason));
const $ = (id) => document.getElementById(id), idle = () => !('busy' in document.body.dataset);
const until = async (f, what) => { const t = performance.now(); while (!f()) { if (performance.now() - t > 60000) { await log('TIMEOUT', what, $('status').textContent, $('save-note').textContent); return -1; } await wait(10); } return Math.round(performance.now() - t); };
await log('start', location.search, performance.getEntriesByType('navigation')[0].type, navigator.userAgent, 'share' in navigator, innerWidth, innerHeight);
await log('ready', await until(() => 'ready' in document.body.dataset, 'ready'));
let shots = 0;
for (const name of ['24', '42']) {
  const blob = await (await fetch('/' + name + '.jpg')).blob(), n = performance.now();
  const dt = new DataTransfer(); dt.items.add(new File([blob], name + '.jpg', { type: 'image/jpeg' })); $('file').files = dt.files; $('file').dispatchEvent(new Event('change'));
  const view = $('view'); shots++;
  await until(() => document.body.dataset.view === 'edit' && (shots === 1 || document.querySelectorAll('.shot').length === shots), 'open'); await wait(30); await until(idle, 'idle');
  await log(name, 'opened', Math.round(performance.now() - n), view.width, view.height);
  const s = $('s-exposure'); let most = 0, sum = 0;
  for (let i = 0; i < 40; i++) { const t = performance.now(); s.value = (i - 20) / 20; s.dispatchEvent(new Event('input', { bubbles: true })); await until(idle, 'slide'); const d = performance.now() - t; sum += d; most = Math.max(most, d); }
  await log(name, 'slider step mean', Math.round(sum / 40), 'most', Math.round(most));
  $('crop').click(); await wait(100); await until(idle, 'crop'); const t = $('s-tilt'); t.value = 5; t.dispatchEvent(new Event('input', { bubbles: true })); await wait(6000);
  let k = performance.now(); $('cropped').click(); await wait(30); await until(idle, 'cropped'); await log(name, 'crop applied', Math.round(performance.now() - k), view.width, view.height); await wait(1500);
  $('export').click(); await wait(200); k = performance.now(); $('go').click(); await until(() => !$('go').disabled, 'save');
  await log(name, 'saved', Math.round(performance.now() - k), $('go').textContent, '|', $('save-note').textContent, '|', $('status').textContent); await wait(6000); if ($('save').open) $('save').close(); await wait(500);
}
await log('end');
</script>`;
createServer((q, r) => {
  const u = new URL(q.url, 'http://x').pathname;
  if (u === '/log') { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { console.log(b); appendFileSync('sim/ios.log', b + '\n'); r.end(); }); return; }
  const p = /^\/\d+\.jpg$/.test(u) ? 'sim' + u : join('sim/dist', u.replace(/\/$/, '/index.html')); if (!existsSync(p)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': T[extname(p)] ?? 'x/y' }); r.end(u === '/' ? readFileSync(p, 'utf8') + drive : readFileSync(p));
}).listen(8080);
