/* 渲染关键帧到 tmp，用来肉眼检查构图。只截 8 张，不编码。 */

import { chromium } from 'file:///C:/Users/Lenovo/AppData/Local/OrcaPPT/skill/node_modules/playwright-core/index.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = 5181;
const OUT = 'C:/Users/Lenovo/.workbuddy/tmp-vid3';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

fs.mkdirSync(OUT, { recursive: true });

const srv = spawn(process.execPath, [path.join(ROOT, 'scripts', 'server.js'), String(PORT)], {
  cwd: ROOT, stdio: 'ignore',
});
const wait = ms => new Promise(r => setTimeout(r, ms));

let up = false;
for (let i = 0; i < 40; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/video/stage.html`); if (r.ok) { up = true; break; } } catch {}
  await wait(150);
}
if (!up) { srv.kill(); console.error('服务未起'); process.exit(1); }

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', e => console.error('[pageerror]', e.message));
page.on('console', m => { if (m.type() === 'error') console.error('[console]', m.text()); });

await page.goto(`http://127.0.0.1:${PORT}/video/stage.html`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await wait(300);

const stamps = [0.9, 3.75, 5.9, 7.3, 8.6, 10.5, 12.6, 14.6];
for (const t of stamps) {
  await page.evaluate(x => window.renderAt(x), t);
  await page.screenshot({ path: path.join(OUT, `t${String(t).replace('.', '_')}.png`) });
}

/* 顺带测一下每帧耗时 */
const t0 = Date.now();
for (let i = 0; i < 30; i++) {
  await page.evaluate(x => window.renderAt(x), i / 30 + 2);
  await page.screenshot({ path: path.join(OUT, '_bench.jpg'), type: 'jpeg', quality: 90 });
}
console.log(`30 帧耗时 ${Date.now() - t0}ms → 单帧 ${((Date.now() - t0) / 30).toFixed(1)}ms`);
console.log('ok', stamps.length, 'frames →', OUT);

await browser.close();
srv.kill();
