/* ============================================================
   驾驶舱装饰层 · 读数逻辑
   竖排坐标微跳 / FREQ 调频 / SIG 方块强度 / LOCK 锁定
   数据来源：app.js 里 renderSignal() 派发的 signalchange 事件
   ============================================================ */

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const freqEl   = document.getElementById('cpFreq');
const blocksEl = document.getElementById('cpBlocks');
const pctEl    = document.getElementById('cpPct');
const lockEl   = document.getElementById('cpLock');
const readout  = document.querySelector('.cp-readout');

const jitEls = {
  ra:  document.querySelector('[data-jit="ra"]'),
  dec: document.querySelector('[data-jit="dec"]'),
  sig: document.querySelector('[data-jit="sig"]')
};

const PAD = n => String(n).padStart(2, '0');
const rnd = (a, b) => a + Math.random() * (b - a);

/* ———— 1. 左侧竖排坐标 ———— */
/* sig 同时驱动左侧 SIG 0.xx 与右下 8 格方块，避免两处读数打架 */
const pos = { raS: 21, decS: 44, sig: 0.42 };

function paintPos() {
  if (jitEls.ra)  jitEls.ra.textContent  = `RA 12h 43m ${PAD(pos.raS)}s`;
  if (jitEls.dec) jitEls.dec.textContent = `DEC -12° 30' ${PAD(pos.decS)}"`;
  if (jitEls.sig) jitEls.sig.textContent = `SIG ${pos.sig.toFixed(2)}`;
}

/* 数值变化时短暂高亮为导航金 */
function tick(el) {
  if (!el) return;
  el.classList.add('is-tick');
  setTimeout(() => el.classList.remove('is-tick'), 200);
}

function jitter() {
  pos.raS  = (pos.raS + Math.round(rnd(1, 3) * (Math.random() < .5 ? -1 : 1)) + 60) % 60;
  pos.decS = (pos.decS + Math.round(rnd(1, 3) * (Math.random() < .5 ? -1 : 1)) + 60) % 60;
  /* 锁定期间强度钉在 100%，不让微跳把它拽下来 */
  if (!locked) pos.sig = Math.min(.87, Math.max(.21, pos.sig + rnd(-.03, .03)));
  paintPos();
  paintSig();
  tick(jitEls.ra);
  tick(jitEls.dec);
  tick(jitEls.sig);
}

/* ———— 2. FREQ 调频 ———— */
let shownFreq = 1420;
let freqRaf = 0;
let lockTimer = 0;
let locked = false;

/* "1420 MHz" / "2.4 GHz" → MHz 数值 */
function toMHz(freq) {
  const m = /([\d.]+)\s*(MHz|GHz)/i.exec(String(freq || ''));
  if (!m) return 1420;
  return parseFloat(m[1]) * (/ghz/i.test(m[2]) ? 1000 : 1);
}

/* 数字滚动 + 收尾时的一点调谐抖动，读起来像真的在找频 */
function tweenFreq(target) {
  cancelAnimationFrame(freqRaf);
  const from = shownFreq;
  const dur = reduced ? 0 : 720;
  const t0 = performance.now();

  const step = now => {
    const k = dur ? Math.min(1, (now - t0) / dur) : 1;
    const e = 1 - Math.pow(1 - k, 3);
    const wobble = dur ? Math.sin(k * Math.PI * 3) * 9 * (1 - k) : 0;
    shownFreq = from + (target - from) * e;
    if (freqEl) freqEl.textContent = (shownFreq + wobble).toFixed(2) + ' MHz';
    if (k < 1) freqRaf = requestAnimationFrame(step);
    else {
      shownFreq = target;
      if (freqEl) freqEl.textContent = target.toFixed(2) + ' MHz';
    }
  };
  freqRaf = requestAnimationFrame(step);
}

/* ———— 3. SIG 方块强度 ———— */
const BLOCKS = 8;

function paintSig() {
  const pct = pos.sig * 100;
  const filled = Math.round((pct / 100) * BLOCKS);
  if (blocksEl) blocksEl.textContent = '█'.repeat(filled) + '░'.repeat(BLOCKS - filled);
  if (pctEl) pctEl.textContent = Math.round(pct) + '%';
  if (jitEls.sig) jitEls.sig.textContent = `SIG ${pos.sig.toFixed(2)}`;
}

/* ———— 4. LOCK 状态 ———— */
function acquire() {
  locked = true;
  if (lockEl) {
    lockEl.textContent = 'ACQUIRED';
    lockEl.classList.remove('is-acquired');
    void lockEl.offsetWidth;          /* 重启动画 */
    lockEl.classList.add('is-acquired');
  }
  readout?.classList.add('is-lock');
  pos.sig = 1;
  paintSig();

  clearTimeout(lockTimer);
  lockTimer = setTimeout(release, 2600);
}

function release() {
  locked = false;
  if (lockEl) {
    lockEl.textContent = 'SEARCHING';
    lockEl.classList.remove('is-acquired');
  }
  readout?.classList.remove('is-lock');
  pos.sig = rnd(.38, .46);
  paintSig();
}

/* ———— 5. 启动 ———— */
export function initHud() {
  paintPos();
  paintSig();

  /* 坐标微跳：800ms 一次，降级模式下不跑 */
  if (!reduced) setInterval(jitter, 800);

  /* 搜索态下强度一直轻微浮动，锁定后由 acquire() 接管 */
  if (!reduced) {
    setInterval(() => {
      if (locked) return;
      pos.sig = rnd(.38, .46);
      paintSig();
    }, 1100);
  }

  window.addEventListener('signalchange', e => {
    const freq = e.detail?.freq;
    if (!freq) return;
    tweenFreq(toMHz(freq));
    acquire();
  });
}
