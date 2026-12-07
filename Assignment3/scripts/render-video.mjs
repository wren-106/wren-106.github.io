/* 逐帧渲染 15 秒模型讲解片
   用法：node scripts/render-video.mjs [--fps 30] [--keep]
   产物：assets/video/ug-15s.mp4 / ug-15s-720.mp4 / ug-15s-poster.webp / ug-15s.zh.vtt */

import { chromium } from 'file:///C:/Users/Lenovo/AppData/Local/OrcaPPT/skill/node_modules/playwright-core/index.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = 5179;
const FPS = Number(process.argv.find(a => a.startsWith('--fps='))?.split('=')[1] || 30);
const OUT_DIR = path.join(ROOT, 'assets', 'video');
const TMP = path.join(os.tmpdir(), `ug15-${Date.now()}`);
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const FF_CANDIDATES = [
  process.env.FFMPEG,
  'C:/Users/Lenovo/.workbuddy/binaries/python/envs/default/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe',
  'ffmpeg',
].filter(Boolean);
const FF = FF_CANDIDATES.find(p => p === 'ffmpeg' || fs.existsSync(p));
if (!FF) { console.error('找不到 ffmpeg'); process.exit(1); }

const run = (bin, args) => new Promise((res, rej) => {
  const p = spawn(bin, args, { stdio: ['ignore', 'inherit', 'inherit'] });
  p.on('exit', c => (c === 0 ? res() : rej(new Error(`${path.basename(bin)} 退出码 ${c}`))));
});

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

/* —— 起一个本地静态服务：ES Module 在 file:// 下会被 CORS 拦 —— */
const srv = spawn(process.execPath, [path.join(ROOT, 'scripts', 'server.js'), String(PORT)], {
  cwd: ROOT, stdio: 'ignore',
});
const wait = ms => new Promise(r => setTimeout(r, ms));
let up = false;
for (let i = 0; i < 40; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/video/stage.html`); if (r.ok) { up = true; break; } } catch {}
  await wait(150);
}
if (!up) { srv.kill(); console.error('静态服务未启动成功'); process.exit(1); }

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', e => console.error('[pageerror]', e.message));
page.on('console', m => { if (m.type() === 'error') console.error('[console]', m.text()); });

await page.goto(`http://127.0.0.1:${PORT}/video/stage.html`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await wait(250);

const duration = await page.evaluate(() => window.DURATION);
const shots = await page.evaluate(() => window.SHOTS);
const total = Math.round(duration * FPS);
console.log(`渲染 ${duration}s @ ${FPS}fps → ${total} 帧`);

const t0 = Date.now();
for (let i = 0; i < total; i++) {
  await page.evaluate(t => window.renderAt(t), i / FPS);
  await page.screenshot({
    path: path.join(TMP, `f${String(i).padStart(5, '0')}.jpg`),
    type: 'jpeg', quality: 92,
  });
  if (i % 90 === 0) process.stdout.write(`  ${i}/${total}\r`);
}
console.log(`  截图完成，用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);

/* 海报：取差额最清楚的时刻 */
await page.evaluate(() => window.renderAt(8.6));
await page.screenshot({ path: path.join(TMP, 'poster.png'), type: 'png' });
await browser.close();
srv.kill();

/* 编码：JPEG 是全范围，必须显式转 tv/bt709，否则浏览器里暗部发灰 */
const VF = 'scale=in_range=full:out_range=tv';
const common = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '18',
  '-pix_fmt', 'yuv420p', '-x264-params', 'aq-mode=3', '-color_range', 'tv',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
  '-movflags', '+faststart', '-an', '-y'];

const src = ['-framerate', String(FPS), '-i', path.join(TMP, 'f%05d.jpg')];

await run(FF, [...src, '-vf', VF, ...common, path.join(OUT_DIR, 'ug-15s.mp4')]);
console.log('  ✓ ug-15s.mp4');
await run(FF, [...src, '-vf', `${VF},scale=1280:720:flags=lanczos`, ...common,
  path.join(OUT_DIR, 'ug-15s-720.mp4')]);
console.log('  ✓ ug-15s-720.mp4');
await run(FF, ['-i', path.join(TMP, 'poster.png'), '-c:v', 'libwebp', '-quality', '88', '-y',
  path.join(OUT_DIR, 'ug-15s-poster.webp')]);
console.log('  ✓ ug-15s-poster.webp');

/* 字幕：与烧录字幕同源，避免两套文案 */
const tc = s => {
  const h = String(Math.floor(s / 3600)).padStart(2, '0');
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const sec = (s % 60).toFixed(3).padStart(6, '0');
  return `${h}:${m}:${sec}`;
};
const vtt = ['WEBVTT', ''].concat(
  shots.filter(s => s.sub).map((s, i) =>
    `${i + 1}\n${tc(s.t0)} --> ${tc(s.t1)}\n${s.sub}\n`)
).join('\n');
fs.writeFileSync(path.join(OUT_DIR, 'ug-15s.zh.vtt'), vtt, 'utf8');
console.log('  ✓ ug-15s.zh.vtt');

for (const f of ['ug-15s.mp4', 'ug-15s-720.mp4', 'ug-15s-poster.webp', 'ug-15s.zh.vtt']) {
  const st = fs.statSync(path.join(OUT_DIR, f));
  console.log(`  ${f.padEnd(24)} ${(st.size / 1024 / 1024).toFixed(2)} MB`);
}

if (!process.argv.includes('--keep')) fs.rmSync(TMP, { recursive: true, force: true });
else console.log('临时帧保留在', TMP);
