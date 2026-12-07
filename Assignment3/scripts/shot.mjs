// 截图 + 交互回归（playwright-core + 本机 Edge）
import { chromium } from 'file:///C:/Users/Lenovo/AppData/Local/OrcaPPT/skill/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = 'http://127.0.0.1:5173/';
const OUT = 'C:/Users/Lenovo/.workbuddy/tmp-shots2';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const errs = [];
page.on('console', m => { if (m.type() === 'error') errs.push('[console] ' + m.text()); });
page.on('pageerror', e => errs.push('[pageerror] ' + e.message));

await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(1600);

const go = async (i) => {
  await page.evaluate((n) => {
    const deck = document.getElementById('deck');
    deck.scrollTop = deck.querySelectorAll(".slide")[n].offsetTop;
    deck.dispatchEvent(new Event('scroll'));
  }, i);
  await page.waitForTimeout(2000);
};

for (let i = 0; i < 6; i++) {
  await go(i);
  await page.screenshot({ path: `${OUT}/s${i}.png` });
  console.log('shot s' + i);
}

// 每屏是否溢出（内容高度 vs 视口）
const overflow = await page.evaluate(() => {
  return [...document.querySelectorAll('.slide')].map((s, i) => ({
    i, scrollH: s.scrollHeight, clientH: s.clientHeight,
    over: s.scrollHeight - s.clientHeight
  }));
});
console.log('slide overflow:', JSON.stringify(overflow));

// 点击第 2 颗星球
await go(2);
await page.evaluate(() => document.querySelector('.sig[data-sig="comm"]').dispatchEvent(new MouseEvent('click', {bubbles:true})));
await page.waitForTimeout(700);
const name = await page.textContent('#sdName');
const need = await page.textContent('#sdNeed');
console.log('after click comm ->', name, '/', need);
await page.screenshot({ path: `${OUT}/s2-comm.png` });

// 建站游戏：五道题全部渲染，逐题作答
await go(4);
const cards = await page.evaluate(() => ({
  n: document.querySelectorAll('.ms-card').length,
  opts: document.querySelectorAll('.ms-card .ms-opt').length
}));
console.log('mission cards:', cards.n, '/ options:', cards.opts);
const answers = ['D', 'A', 'B', 'C', 'B'];
for (let i = 0; i < 5; i++) {
  await page.evaluate(({ i, k }) => {
    document.querySelectorAll('.ms-card')[i].querySelector(`.ms-opt[data-k="${k}"]`).click();
  }, { i, k: answers[i] });
  await page.waitForTimeout(650);
  const cnt = await page.textContent('#modCount');
  console.log(`Q${i + 1} answered -> modules ${cnt}`);
}
const allSolved = await page.evaluate(() =>
  [...document.querySelectorAll('.ms-card [data-state]')].map(e => e.textContent));
console.log('states:', allSolved.join(' / '));
await page.evaluate(() => document.getElementById('msNext').click());
await page.waitForTimeout(1200);
const overlayShown = await page.evaluate(() =>
  document.getElementById('launchOverlay').classList.contains('show'));
console.log('overlay shown:', overlayShown);
await page.screenshot({ path: `${OUT}/s4-done.png` });

// 错误答案测试
await go(4);
await page.evaluate(() => document.getElementById('msReset').click());
await page.waitForTimeout(500);
const resetCount = await page.textContent('#modCount');
await page.evaluate(() => document.querySelector('.ms-card .ms-opt[data-k="A"]').click());  // 第1题正确答案是 D
await page.waitForTimeout(800);
const cnt2 = await page.textContent('#modCount');
const nextDisabled = await page.evaluate(() => document.getElementById('msNext').disabled);
console.log('after reset ->', resetCount, '| wrong answer -> modules', cnt2, 'next disabled:', nextDisabled);

console.log('\n=== errors ===');
console.log(errs.length ? errs.join('\n') : '(none)');

// 移动端
const b2 = await chromium.launch({ executablePath: EDGE, headless: true });
const m = await b2.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await m.goto(URL, { waitUntil: 'networkidle' });
await m.waitForTimeout(1400);
await m.screenshot({ path: `${OUT}/m-hero.png` });
const ox = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
console.log('mobile page overflow-x:', ox);
await m.evaluate(() => {
  const deck = document.getElementById('deck');
  deck.scrollTop = deck.querySelectorAll(".slide")[2].offsetTop;
});
await m.waitForTimeout(900);
await m.screenshot({ path: `${OUT}/m-signals.png` });

// 窄屏建站：五题应全部在 DOM 中，页面可纵向滚动
await m.evaluate(() => {
  const deck = document.getElementById('deck');
  deck.scrollTop = deck.querySelectorAll(".slide")[4].offsetTop;
});
await m.waitForTimeout(900);
const mGame = await m.evaluate(() => ({
  cards: document.querySelectorAll('.ms-card').length,
  opts: document.querySelectorAll('.ms-card .ms-opt').length,
  slideScroll: document.getElementById('s4').scrollHeight,
  slideClient: document.getElementById('s4').clientHeight
}));
console.log('mobile s4:', JSON.stringify(mGame));
await m.screenshot({ path: `${OUT}/m-s4.png` });

await b2.close();
await browser.close();
