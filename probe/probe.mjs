import { webkit, devices } from 'playwright';
import { writeFileSync } from 'node:fs';
const url = 'https://silverhour.rdotli.workers.dev/', log = [];
const b = await webkit.launch();
for (const [name, options] of [['phone', devices['iPhone 15']], ['desktop', { viewport: { width: 1440, height: 900 } }]]) {
  const p = await b.newPage(options), say = (t) => { log.push(`${name} ${t}`); console.log(name, t); };
  p.on('pageerror', (e) => say('PAGEERROR ' + e.message + ' ' + e.stack)); p.on('console', (m) => say(m.type() + ' ' + m.text())); p.on('requestfailed', (r) => say('FAILED ' + r.url() + ' ' + r.failure()?.errorText)); p.on('crash', () => say('CRASH'));
  const t = Date.now(); await p.goto(url);
  await p.waitForSelector('body[data-ready]', { timeout: 20000 }).then(() => say('ready ' + (Date.now() - t)), (e) => say('NOT READY'));
  await p.waitForTimeout(8000);
  say('hung ' + await p.evaluate(() => document.querySelectorAll('.sample[data-hung]').length) + ' wall hidden ' + await p.evaluate(() => document.getElementById('wall').hidden) + ' text ' + await p.evaluate(() => document.getElementById('empty').innerText.slice(0, 200)));
  await p.screenshot({ path: `probe/${name}-start.png` });
  try { await p.click('[data-sample=karystos]', { timeout: 5000 }); await p.waitForTimeout(8000); say('view ' + await p.evaluate(() => document.body.dataset.view + ' busy ' + ('busy' in document.body.dataset) + ' status ' + document.getElementById('status').textContent)); } catch (e) { say('CLICK ' + e.message.slice(0, 200)); }
  await p.screenshot({ path: `probe/${name}-edit.png` });
}
writeFileSync('probe/webkit.log', log.join('\n')); await b.close();
