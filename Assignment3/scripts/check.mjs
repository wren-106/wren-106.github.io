/* 资源自检 · 零依赖
   用法：node scripts/check.mjs
   检查：缺图 / 缺 alt / 空链接 / iframe 懒加载 / 本地引用是否存在
*/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const files = ['index.html', 'css/theme.css', 'css/main.css',
  'js/app.js', 'js/game.js', 'js/hud.js', 'js/panels.js', 'js/particles.js',
  'js/data.js', 'js/video.js',
  'assets/video/ug-15s.mp4', 'assets/video/ug-15s-720.mp4',
  'assets/video/ug-15s-720.webm',
  'assets/video/ug-15s-poster.webp', 'assets/video/ug-15s.zh.vtt'];

let errors = 0, warns = 0;
const err = m => { errors++; console.log('  ✗ ' + m); };
const warn = m => { warns++; console.log('  ! ' + m); };

console.log('\n— 文件存在性 —');
for (const f of files) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) {
    const kb = (fs.statSync(p).size / 1024).toFixed(1);
    console.log(`  ✓ ${f}  ${kb} KB`);
  } else {
    err(`缺失：${f}`);
  }
}

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

console.log('\n— 本地资源引用 —');
const refs = new Set();
/* <img src> / <link href> / <script src> */
for (const m of html.matchAll(/(?:src|href)="([^"#][^"]*?)"/g)) {
  const v = m[1];
  if (/^(https?:)?\/\//.test(v) || v.startsWith('data:') || v.startsWith('mailto:')) continue;
  refs.add(v);
}
/* js/data.js 与 js/starfield.js 中的 assets 路径 */
for (const f of ['js/data.js', 'js/app.js']) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of src.matchAll(/assets\/[A-Za-z0-9._\-\/]+/g)) refs.add(m[0]);
}
for (const r of [...refs].sort()) {
  const p = path.join(ROOT, r.split('?')[0]);
  if (fs.existsSync(p)) console.log(`  ✓ ${r}`);
  else err(`引用不存在：${r}`);
}

console.log('\n— 可访问性 —');
const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map(m => m[0]);
for (const tag of imgs) {
  const src = (tag.match(/src="([^"]*)"/) || [])[1] || '?';
  if (!/\balt=/.test(tag)) err(`<img> 缺 alt：${src}`);
  if (!/\bloading=/.test(tag)) warn(`<img> 建议加 loading="lazy"：${src}`);
}
console.log(`  <img> 共 ${imgs.length} 个，已检查 alt`);
if (!/<html[^>]*lang=/.test(html)) err('<html> 缺 lang 属性');

console.log('\n— 结构检查 —');
const need = ['s0', 's1', 's2', 's3', 's4', 's5'];
for (const id of need) {
  if (new RegExp(`id="${id}"`).test(html)) console.log(`  ✓ 屏 #${id}`);
  else err(`缺少屏 #${id}`);
}

console.log('\n— 视频 —');
const vtag = (html.match(/<video\b[^>]*>[\s\S]*?<\/video>/) || [])[0];
if (!vtag) err('作业三要求含视频，但页面没有 <video>');
else {
  console.log('  ✓ 存在 <video>');
  if (!/\bposter="[^"]+"/.test(vtag)) err('<video> 缺 poster');
  else console.log('  ✓ 有 poster');
  if (!/<track\b[^>]*kind="subtitles"/.test(vtag)) err('<video> 缺字幕轨 <track kind="subtitles">');
  else console.log('  ✓ 有字幕轨');
  if (!/\bplaysinline\b/.test(vtag)) warn('<video> 建议加 playsinline（iOS 会强制全屏）');
  if (!/\bpreload="(none|metadata)"/.test(vtag)) warn('<video> 建议 preload="none" 或 "metadata"，别自动拉整段');
}
/* 播放层要能被点到：首屏按钮与 S1 播放卡都绑定同一个 vLight */
const vTriggers = (html.match(/data-video-open/g) || []).length + (html.match(/id="demoPlay"/g) || []).length;
if (vTriggers < 2) err(`视频入口不足（现存 ${vTriggers} 个，应为首屏按钮 + S1 播放卡）`);
else if (!/id="vLight"/.test(html)) err('缺播放层 #vLight');
else console.log(`  ✓ 播放入口 ${vTriggers} 处（首屏 + S1 播放卡）`);
for (const f of ['assets/video/ug-15s.mp4', 'assets/video/ug-15s-720.mp4']) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) {
    const mb = (fs.statSync(p).size / 1024 / 1024);
    if (mb < 0.05) err(`${f} 体积异常（${mb.toFixed(2)} MB），可能没渲染成功`);
  }
}
/* 双编码兜底：内置预览 / Electron 常缺 H.264，靠 WebM(VP9) 接管；source 必须带 codecs 让缺解码器环境正确跳过 */
if (!fs.existsSync(path.join(ROOT, 'assets/video/ug-15s-720.webm'))) err('缺 WebM 备用源 assets/video/ug-15s-720.webm');
else if (!/type=['"]video\/webm/.test(html)) err('播放层未引用 WebM 备用源');
else console.log('  ✓ WebM 备用源（缺 H.264 环境兜底）');
if (!/codecs=/.test(html)) err('source 缺 codecs 声明，缺解码器环境不会正确回退');
else console.log('  ✓ source 带 codecs 声明');
if (!/rel="noopener" data-video-open/.test(html)) err('首屏视频入口不是可降级链接');
else console.log('  ✓ 首屏入口可降级直开（JS 挂掉也能打开）');
if (!/在新窗口打开/.test(html)) err('播放层缺常驻「在新窗口打开」出口');
else console.log('  ✓ 播放层有常驻直开出口');

console.log('\n— JS 数据自检 —');
const dataSrc = fs.readFileSync(path.join(ROOT, 'js/data.js'), 'utf8');
const quizBlocks = (dataSrc.match(/step: 'STEP/g) || []).length;
console.log(`  测验题目：${quizBlocks} 题`);
if (quizBlocks !== 5) err('建站任务应为 5 题');
/* 每题必须有 answer 且 answer 在选项里 */
const ans = [...dataSrc.matchAll(/answer: '([A-D])'/g)].map(m => m[1]);
console.log(`  answer 字段：${ans.length} 个 → ${ans.join(' ')}`);
if (ans.length !== quizBlocks) err('answer 数量与题目数不一致');

/* 防止回退成「一次只渲染一道题」：必须有清单容器，且遍历整个 MISSIONS */
console.log('\n— 建站题目渲染 —');
const gameSrc = fs.readFileSync(path.join(ROOT, 'js/game.js'), 'utf8');
if (/id="msList"/.test(html)) console.log('  ✓ 五题清单容器 #msList');
else err('index.html 缺少五题清单容器 #msList');
if (/MISSIONS\.map\s*\(/.test(gameSrc)) console.log('  ✓ 遍历 MISSIONS 渲染全部题目');
else err('game.js 未一次性渲染全部题目（缺少 MISSIONS.map）');
if (/MISSIONS\[idx\]/.test(gameSrc)) err('game.js 仍在使用单题索引 MISSIONS[idx]');

/* —— 竖版布局 + 新文案回归闸门（防止被改回横版 / 旧标题） —— */
console.log('\n— 竖版布局 —');
const cssSrc = fs.readFileSync(path.join(ROOT, 'css/main.css'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
if (cssSrc.includes('scroll-snap-type: y proximity')) console.log('  ✓ .deck 竖向滚动 + 轻吸附');
else err('css/main.css 未使用竖向 scroll-snap（可能被改回横版）');
if (cssSrc.includes('scroll-snap-type: x mandatory')) err('css/main.css 仍残留横向 scroll-snap');
/* 只查 deck 自身；HUD 导航条内部仍允许横向 list.scrollTo({ left }) */
if (appSrc.includes('deck.scrollLeft') || appSrc.includes('deck.scrollTo({ left')) err('js/app.js 仍在用横向定位');
else console.log('  ✓ 主控已改为 scrollTop');

console.log('\n— 标题与章名 —');
if (html.includes('<title>使用与满足理论</title>')) console.log('  ✓ 网页标题');
else err('网页 <title> 不是「使用与满足理论」');
if (html.includes('aria-label="使用与满足理论"')) console.log('  ✓ 首屏主标题');
else err('首屏 h1 不是「使用与满足理论」');
if (html.includes('>星际总览</span>')) console.log('  ✓ HUD 品牌为「星际总览」');
else err('HUD 品牌不是「星际总览」');
if (html.includes('>媒介需求</span>')) console.log('  ✓ 导航 03 为「媒介需求」');
else err('导航 03 不是「媒介需求」');
if (html.includes('四种读法')) err('index.html 仍残留「四种读法」');
if (html.includes('深空调频')) err('index.html 仍残留「深空调频」');
if (html.includes('DEEP SPACE OVERVIEW') || html.includes('SCROLL TO TUNE')) err('index.html 仍残留旧品牌英文文案');
else console.log('  ✓ 品牌英文副标 / 滚动提示已对齐');

console.log(`\n=== 结果：${errors} 个错误，${warns} 个提醒 ===\n`);
process.exit(errors > 0 ? 1 : 0);
