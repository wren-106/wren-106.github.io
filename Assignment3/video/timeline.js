/* 15 秒 GS-GO 模型讲解片 · 逐帧渲染
   约束：renderAt(t) 必须是纯函数——同一 t 永远得到同一画面。
   禁止 CSS animation / transition，所有状态由 t 算出。 */

export const DURATION = 15;

export const SHOTS = [
  { t0: 0.0,  t1: 2.0,  sub: '' },
  { t0: 2.0,  t1: 4.4,  sub: '满足不是一次发生的，是五个环节连成的回路。' },
  { t0: 4.4,  t1: 6.85, sub: '先有信念和评价，才长出「寻求的满足」。' },
  { t0: 6.85, t1: 7.95, sub: '期望 80，实得 64。' },
  { t0: 7.95, t1: 9.60, sub: '差 16 分——这一次没填上。' },
  { t0: 9.60, t1: 10.9, sub: '差额被记住，期望往下掉。' },
  { t0: 10.9, t1: 12.0, sub: '于是下一次，它是 66。' },
  { t0: 12.0, t1: 15.0, sub: '' },
];

const GS = 80;
const GO = 64;
const GS_NEXT = 66;

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const easeOut = k => 1 - Math.pow(1 - k, 3);
const easeIO = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const lerp = (a, b, k) => a + (b - a) * k;

const el = {};
const boxes = [];
let wires = [];
let glows = [];

function cache() {
  if (el.ready) return;

  ['dim', 'rig', 'hook', 'sub', 'formula', 'vGs', 'vGo', 'vDelta', 'chipDelta', 'ticks']
    .forEach(id => { el[id] = document.getElementById(id); });

  ['bBelief', 'bEval', 'bGs', 'bExp', 'bGo'].forEach(id => {
    const node = document.getElementById(id);
    boxes.push({ node, face: node.querySelector('.face') });
  });

  glows = [...document.querySelectorAll('.wires .g')];
  el.nets = [...document.querySelectorAll('.wires .w')];

  el.ticks.innerHTML = Array.from({ length: 15 }, () => '<i></i>').join('');
  el.tickEls = [...el.ticks.children];
  el.gsFace = boxes[2].face;
  el.ready = true;
}

/* 一段光沿路径扫过：dasharray 34/260，offset 从 260 走到 -34 */
function sweep(node, t, a, b, rest) {
  const k = seg(t, a, b);
  node.style.strokeDashoffset = (260 - k * 294).toFixed(1);
  node.style.opacity = k <= 0 ? '0' : k >= 1 ? String(rest) : '1';
}

export function renderAt(time) {
  cache();
  const t = Math.max(0, Math.min(DURATION, time));

  /* ——— 镜头：缓慢右移，模型台有空间感 ——— */
  const camK = easeIO(seg(t, 1.6, 14.6));
  const ry = lerp(-14.0, 6.0, camK);
  const rx = lerp(-6.5, -3.5, camK);
  const outK = easeOut(seg(t, 12.0, 12.8));

  el.rig.style.transform =
    `translateY(44px) scale(${(1.04 - outK * 0.34).toFixed(3)})` +
    ` rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)` +
    ` translate3d(${(-outK * 110).toFixed(1)}px, ${(outK * 46).toFixed(1)}px, ${(-outK * 1500).toFixed(1)}px)`;
  el.dim.style.opacity = (1 - outK * 0.88).toFixed(3);

  /* ——— 钩子 ——— */
  const hIn = easeOut(seg(t, 0.05, 0.42));
  const hOut = easeOut(seg(t, 1.72, 2.02));
  el.hook.style.opacity = (hIn * (1 - hOut)).toFixed(4);
  el.hook.style.transform =
    `translateY(${(-50 - hOut * 46).toFixed(1)}%) scale(${(1 + hOut * 0.035).toFixed(4)})`;

  /* ——— 五块节点板：依次从景深里飞入 ——— */
  boxes.forEach((b, i) => {
    const a = 2.00 + i * 0.28;
    const k = easeOut(seg(t, a, a + 0.46));
    b.face.style.opacity = k.toFixed(4);
    b.node.style.transform =
      `translate3d(0, ${((1 - k) * 48).toFixed(2)}px, ${((1 - k) * -260).toFixed(2)}px)`;
  });

  /* ——— 连线：底网后于节点板出现，五段主路依次点亮 ——— */
  const netIn = seg(t, 4.10, 4.62);
  el.nets.forEach(n => { n.style.opacity = (netIn * 0.85).toFixed(3); });

  const wireAt = [[4.35, 4.80], [4.60, 5.05], [4.85, 5.30], [5.15, 5.62], [5.45, 5.92]];
  for (let i = 0; i < 5; i++) sweep(glows[i], t, wireAt[i][0], wireAt[i][1], 0.24);

  /* ——— 读数：0 滚到 80 / 64；反馈时 GS 再被压低 ——— */
  const gsOn = seg(t, 6.15, 6.30);
  if (gsOn <= 0) {
    el.vGs.textContent = '—';
    el.vGs.style.color = 'rgba(232,200,140,.24)';
  } else {
    const up = easeOut(seg(t, 6.15, 6.70));
    const down = easeIO(seg(t, 9.62, 10.85));
    el.vGs.textContent = String(Math.round(lerp(GS * up, GS_NEXT, down)));
    const hit = Math.sin(seg(t, 9.62, 10.96) * Math.PI);
    el.vGs.style.color =
      `rgb(${Math.round(lerp(232, 242, hit))},${Math.round(lerp(200, 148, hit))},${Math.round(lerp(140, 178, hit))})`;
  }
  const goOn = seg(t, 6.28, 6.43);
  if (goOn <= 0) {
    el.vGo.textContent = '—';
    el.vGo.style.color = 'rgba(127,196,224,.24)';
  } else {
    const k = easeOut(seg(t, 6.28, 6.85));
    el.vGo.textContent = String(Math.round(GO * k));
    el.vGo.style.color = '#7FC4E0';
  }

  /* ——— 差额：浮标弹出，数字滚到 16；反馈开始时压暗，表示已是上一轮 ——— */
  const chIn = easeOut(seg(t, 7.62, 7.98));
  const chDim = 1 - 0.66 * seg(t, 9.55, 10.05);
  const chOut = seg(t, 11.75, 12.05);
  el.chipDelta.style.opacity = (chIn * chDim * (1 - chOut)).toFixed(4);
  el.chipDelta.style.transform =
    `translate3d(0, ${((1 - chIn) * 22).toFixed(1)}px, ${((1 - chIn) * -120).toFixed(1)}px)`;
  el.vDelta.textContent = '−' + Math.round(16 * easeOut(seg(t, 7.62, 8.42)));

  /* ——— 反馈：反向光带走一圈，GS 被改写 ——— */
  if (t < 10.30) {
    sweep(glows[5], t, 9.00, 10.30, 0.30);
  } else {
    const phase = ((t - 10.30) * 205) % 294;
    glows[5].style.strokeDasharray = '30 264';
    glows[5].style.strokeDashoffset = (260 - phase).toFixed(1);
    glows[5].style.opacity = '0.92';
  }

  /* 改写瞬间：GS 边框泛红一下 */
  const frameHit = Math.sin(seg(t, 9.62, 10.96) * Math.PI);
  el.gsFace.style.borderColor =
    `rgba(${Math.round(lerp(217, 226, frameHit))},${Math.round(lerp(178, 126, frameHit))},` +
    `${Math.round(lerp(106, 148, frameHit))},${(0.52 + frameHit * 0.34).toFixed(3)})`;

  /* ——— 公式 ——— */
  const fIn = easeOut(seg(t, 12.00, 12.72));
  el.formula.style.opacity = fIn.toFixed(4);
  el.formula.style.transform = `translateY(${((1 - fIn) * 26).toFixed(1)}px)`;

  /* ——— 字幕 ——— */
  const shot = SHOTS.find(s => t >= s.t0 && t < s.t1) || SHOTS[SHOTS.length - 1];
  let subA = 0;
  if (shot.sub) {
    const a = seg(t, shot.t0 + 0.02, shot.t0 + 0.20);
    const b = 1 - seg(t, shot.t1 - 0.18, shot.t1 - 0.02);
    subA = Math.min(a, b);
  }
  el.sub.style.opacity = subA.toFixed(4);
  el.sub.textContent = shot.sub;

  /* ——— 底部刻度 ——— */
  const cur = Math.min(14, Math.floor(t));
  el.tickEls.forEach((n, i) => { n.className = i === cur ? 'on' : ''; });
}

if (typeof location !== 'undefined' && location.search.includes('play')) {
  const start = performance.now();
  const loop = () => {
    const t = ((performance.now() - start) / 1000) % DURATION;
    renderAt(t);
    requestAnimationFrame(loop);
  };
  loop();
} else {
  renderAt(0);
}

window.renderAt = renderAt;
window.DURATION = DURATION;
window.SHOTS = SHOTS;
