/* 视频兼容性综合验证：真实点击 / WebM 首源 / 无 H.264 环境 / JS 挂掉时的降级 */
import { chromium } from 'file:///C:/Users/Lenovo/AppData/Local/OrcaPPT/skill/node_modules/playwright-core/index.mjs';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const OUT = 'C:/Users/Lenovo/.workbuddy/tmp-shots2/';
const URL = 'http://127.0.0.1:5173/';
const b = await chromium.launch({ executablePath: EDGE, headless: true });
let bad = 0;
const ok = (c, msg) => { console.log((c ? '  ✓ ' : '  ✗ ') + msg); if (!c) bad++; };

const snap = p => p.evaluate(() => {
  const l = document.getElementById('vLight'), v = document.getElementById('vVideo');
  return {
    hidden: l?.hidden, open: document.body.classList.contains('vl-open'),
    v: { ready: v.readyState, net: v.networkState, paused: v.paused,
         ct: +v.currentTime.toFixed(2), w: v.videoWidth, h: v.videoHeight,
         err: v.error ? { code: v.error.code, msg: v.error.message } : null,
         src: v.currentSrc.split('/').pop(), dead: v.classList.contains('is-dead') }
  };
});

/* —— 1. 正常环境：真实点击首屏 <a>，不应弹新标签 —— */
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const logs = [];
  p.on('pageerror', e => logs.push('[pageerror] ' + e.message));
  p.on('console', m => { if (m.type() === 'error') logs.push('[console] ' + m.text()); });
  let popups = 0;
  ctx.on('page', () => popups++);
  await p.goto(URL, { waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  await p.click('[data-video-open]', { timeout: 5000 });
  await p.waitForTimeout(3000);
  const s = await snap(p);
  console.log('\n— 1. 正常环境（真实点击首屏入口）—');
  ok(popups === 0, '点击 <a> 未弹出新标签（open() 已拦默认跳转）');
  ok(s.hidden === false && s.open, '播放层已打开');
  ok(s.v.src.endsWith('.webm'), '选中 WebM 首源（实得 ' + s.v.src + '）');
  ok(s.v.ready >= 3 && s.v.w === 1280 && s.v.h === 720, '解码成功 1280×720 / readyState=' + s.v.ready);
  ok(s.v.err === null && !s.v.dead, '无解码错误');
  ok(!s.v.paused && s.v.ct > 0, '正在播放 ct=' + s.v.ct);
  ok(logs.length === 0, '控制台/页面零错误' + (logs.length ? ' :: ' + logs.join(' | ') : ''));
  await p.screenshot({ path: OUT + 'vid-ok.png' });

  /* 关闭后测 S1 播放卡 */
  await p.evaluate(() => document.getElementById('vClose')?.click());
  await p.waitForTimeout(300);
  await p.evaluate(() => { const d = document.querySelector('.deck'); const sl = d?.querySelectorAll('.slide'); if (d && sl?.[1]) d.scrollTop = sl[1].offsetTop; });
  await p.waitForTimeout(800);
  await p.click('#demoPlay', { timeout: 5000 });
  await p.waitForTimeout(2500);
  const s2 = await snap(p);
  console.log('\n— 2. S1 播放卡 —');
  ok(s2.hidden === false && !s2.v.paused && s2.v.ct > 0, '同样能打开并播放 ct=' + s2.v.ct);
  await ctx.close();
}

/* —— 3. 模拟「无 H.264」环境：mp4 请求直接掐断，WebM 必须独立可播 —— */
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const blocked = [];
  await p.route('**/*.mp4', r => { blocked.push(r.request().url().split('/').pop()); r.abort(); });
  const logs = [];
  p.on('pageerror', e => logs.push('[pageerror] ' + e.message));
  await p.goto(URL, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(600);
  await p.click('[data-video-open]', { timeout: 5000 });
  await p.waitForTimeout(3200);
  const s = await snap(p);
  console.log('\n— 3. 模拟无 H.264（mp4 全部 abort）—');
  ok(s.v.src.endsWith('.webm'), '落到 WebM（' + s.v.src + '）');
  ok(s.v.ready >= 3 && s.v.w === 1280, '仍解码成功 readyState=' + s.v.ready);
  ok(!s.v.paused && s.v.ct > 0, '仍正常播放 ct=' + s.v.ct);
  ok(s.v.err === null, '无 error');
  ok(blocked.length === 0, '未请求过 mp4（被拦截计数 ' + blocked.length + '）');
  ok(logs.length === 0, '零页面错误');
  await p.screenshot({ path: OUT + 'vid-no-h264.png' });
  await ctx.close();
}

/* —— 4. JS 挂掉（等价 file:// 打开）：<a> 必须仍指向可直开的真实文件 —— */
{
  const ctx = await b.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(URL, { waitUntil: 'domcontentloaded' });
  const info = await p.evaluate(() => {
    const a = document.querySelector('a[data-video-open]');
    const v = document.getElementById('vVideo');
    return { href: a?.getAttribute('href'), target: a?.getAttribute('target'),
             videoHidden: document.getElementById('vLight')?.hidden,
             sources: [...(v?.querySelectorAll('source') || [])].map(s => s.getAttribute('src')) };
  });
  console.log('\n— 4. JS 挂掉时的降级 —');
  ok(info.href === 'assets/video/ug-15s-720.mp4', '入口 href 指向真实 mp4：' + info.href);
  ok(info.target === '_blank', '新窗口打开');
  ok(info.sources.length >= 2, '<video> 仍带 ' + info.sources.length + ' 条 source（原生控件可播）');
  await ctx.close();
}

console.log('\n=== 视频验证：' + (bad ? bad + ' 项未通过' : '全部通过') + ' ===');
await b.close();
process.exit(bad ? 1 : 0);
