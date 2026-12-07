/* ============================================================
   量子星场
   · 三层深度（0.2 / 0.5 / 1.0 视差）+ 各自独立的呼吸与随机游走
   · 同层量子连线（空间哈希加速，按透明度分桶批量描边）
   · 鼠标引力场 + 弹簧回归 + 涟漪环
   · 滚动跃迁：竖向 deck 的切屏速度驱动 Z 轴向冲与拖尾
   · burst()：以爆发点为圆心向四周炸开的烟花（白热核心 / 拖尾 / 冲击环）
   · prefers-reduced-motion / 低端设备降级
   ============================================================ */

const canvas = document.getElementById('quantum');
const ctx = canvas ? canvas.getContext('2d', { alpha: true }) : null;

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isSmall = window.matchMedia('(max-width: 760px)').matches;
const weak = (navigator.hardwareConcurrency || 4) <= 2;

const TAU = Math.PI * 2;

/* —— 四层深度 ——
   末层是「散焦尘埃」：大而虚的圆盘，模拟镜头景深里的金色碎屑。
   案例一那棵圣诞树的体积感，一半来自这种大光斑，一半来自泛光。 */
const LAYERS = [
  { share: .46, rMin: .5,  rMax: 1.0, aMin: .22, aMax: .40, par: .2,  link: false, glow: 3.0 },
  { share: .32, rMin: 1.0,  rMax: 1.8, aMin: .40, aMax: .68, par: .5,  link: true,  glow: 4.2 },
  { share: .15, rMin: 1.8,  rMax: 3.0, aMin: .65, aMax: .95, par: 1,   link: true,  glow: 5.4 },
  { share: .07, rMin: 9,    rMax: 26,  aMin: .05, aMax: .13, par: 1.3, link: false, glow: 1, bokeh: true }
];

/* 香槟金为主、奶白提亮、少量冷白压住整体偏黄 —— 取自案例一的 #d4af37 / #fceea7 */
const PALETTE = [
  { rgb: '255, 246, 222', w: .40 },
  { rgb: '234, 205, 148', w: .33 },
  { rgb: '214, 176, 104', w: .19 },
  { rgb: '205, 220, 255', w: .08 }
];

const STAR = '255, 246, 222';
const LINK = '236, 205, 150';
const LINK_D = isSmall ? 92 : 118;   /* 窄屏缩短连线段，避免糊成一团 */
const LINK_A = isSmall ? .18 : .2;
const MOUSE_R = 150;

let W = 0, H = 0, DPR = 1;
let parts = [];
let sparks = [];
let rings = [];

let warp = 0;              // 当前 Z 冲量 0..1
let warpTarget = 0;
let warpTimer = 0;

/* 混沌度：首屏 1（噪声布朗运动），离开首屏后渐降到 0（规整漂移） */
let chaos = 1;
let chaosTarget = 1;

let rafId = null;
let time = 0;

const ptr = { x: -9999, y: -9999, lx: -9999, ly: -9999, on: false, ringAt: 0 };
const view = { x: 0, y: 0 };   // 缓动后的鼠标中心偏移，用于视差
const scrollMem = new WeakMap();
let lastWinY = 0;

/* 星点贴图：按颜色各存一张。核心近白、外圈拉得很长 —— 「粒光」的扩散感全靠这段衰减。 */
const SPRITES = new Map();
const BOKEH = new Map();

function buildSprite(rgb) {
  const S = 96;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(.10, `rgba(${rgb},.96)`);
  rg.addColorStop(.24, `rgba(${rgb},.46)`);
  rg.addColorStop(.45, `rgba(${rgb},.15)`);
  rg.addColorStop(.70, `rgba(${rgb},.045)`);
  rg.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = rg;
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2, 0, TAU);
  g.fill();
  return c;
}

/* 散焦圆盘：不是「中间亮外面暗」，而是近乎平顶 + 一圈亮边，
   这才像镜头虚化出来的金色光斑，而不是又一颗星。 */
function buildBokeh(rgb) {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, `rgba(${rgb},.30)`);
  rg.addColorStop(.5, `rgba(${rgb},.26)`);
  rg.addColorStop(.74, `rgba(${rgb},.17)`);
  rg.addColorStop(.86, `rgba(${rgb},.34)`);
  rg.addColorStop(.95, `rgba(${rgb},.10)`);
  rg.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  return c;
}

function spriteSet(rgb) {
  if (!SPRITES.has(rgb)) SPRITES.set(rgb, buildSprite(rgb));
  return SPRITES.get(rgb);
}
function bokehSet(rgb) {
  if (!BOKEH.has(rgb)) BOKEH.set(rgb, buildBokeh(rgb));
  return BOKEH.get(rgb);
}

function pickColor() {
  let r = Math.random(), acc = 0;
  for (const c of PALETTE) { acc += c.w; if (r <= acc) return c.rgb; }
  return PALETTE[0].rgb;
}

function resize() {
  if (!canvas) return;
  DPR = Math.min(window.devicePixelRatio || 1, isSmall ? 1.5 : 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.floor(W * DPR);
  canvas.height = Math.floor(H * DPR);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  if (ctx) ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  resizeBloom();
}

/* 泛光缓冲：缩小到 1/6 再放大回来 —— 一次降采样就是一次廉价模糊 */
let bloom = null, bctx = null, BW = 1, BH = 1;
function resizeBloom() {
  if (reduced) return;
  if (!bloom) {
    bloom = document.createElement('canvas');
    bctx = bloom.getContext('2d');
  }
  BW = Math.max(2, Math.round(W / 6));
  BH = Math.max(2, Math.round(H / 6));
  bloom.width = BW;
  bloom.height = BH;
}

/* 真正的「泛光」：先把画面压暗部、留高光，再叠加回主画布。
   只加光晕而不提亮整幅，靠的就是 contrast 这一步当阈值。 */
function drawBloom() {
  if (!bloom || reduced || warp > .75) return;
  bctx.setTransform(1, 0, 0, 1, 0, 0);
  bctx.clearRect(0, 0, BW, BH);
  bctx.filter = 'brightness(1.12) contrast(2.5) saturate(1.15)';
  bctx.drawImage(canvas, 0, 0, BW, BH);
  bctx.filter = 'none';

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .5;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(bloom, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function makeParticle(layer) {
  const L = LAYERS[layer];
  const ang = Math.random() * TAU;
  const sp = .05 + Math.random() * .1;          // 0.05–0.15 px/frame
  const rgb = pickColor();
  const big = !!L.bokeh;
  return {
    l: layer,
    x: Math.random() * W,
    y: Math.random() * H,
    r: L.rMin + Math.random() * (L.rMax - L.rMin),
    a: L.aMin + Math.random() * (L.aMax - L.aMin),
    ph: Math.random() * TAU,
    om: TAU / (2 + Math.random() * 3),          // 呼吸周期 2–5s
    vx: Math.cos(ang) * sp,
    vy: Math.sin(ang) * sp,
    cvx: 0, cvy: 0,                             // 混沌速度（首屏布朗运动）
    ox: 0, oy: 0, ovx: 0, ovy: 0,
    rgb,
    spr: big ? bokehSet(rgb) : spriteSet(rgb),
    cs: `rgb(${rgb})`,
    big
  };
}

function seed() {
  parts = [];
  if (!COUNT) return;
  for (let i = 0; i < LAYERS.length; i++) {
    const n = Math.round(COUNT * LAYERS[i].share);
    for (let k = 0; k < n; k++) parts.push(makeParticle(i));
  }
}

const COUNT = reduced ? 0 : (isSmall || weak ? 320 : 1100);

/* ---------------- 对外：粒子爆发（烟花） ---------------- */

/* 三层同爆：白热核心 → 主体亮色 → 外圈暗壳
   R 是这一层最终扩散到的半径（衰减终点），dur 是寿命（ms）。
   由内向外：半径变大、亮度变低、寿命变长 —— 层次感就来自这三个方向的错开。 */
const FIRE = [
  { share: .18, rMin: 1.2, rMax: 2.1, RMin: 10, RMax: 26,  dMin: 500, dMax: 700,  wht: .84, am: 1.00 },
  { share: .46, rMin: 1.0, rMax: 1.9, RMin: 34, RMax: 80,  dMin: 800, dMax: 1100, wht: .24, am: .98 },
  { share: .36, rMin: .9,  rMax: 1.7, RMin: 72, RMax: 140, dMin: 1100, dMax: 1600, wht: .03, am: .92 }
];

const flashes = [];   // 中心闪光
const shocks  = [];   // 冲击环

function hexToRgb(h) {
  let s = String(h).replace('#', '');
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const v = parseInt(s, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mixRgb(a, b, k) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k)
  ];
}
function rgbaStr(c, a) { return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

/* 中心辉光贴图：只按颜色缓存一次，避免每帧建渐变 */
const glowCache = new Map();
function getGlow(hex) {
  let c = glowCache.get(hex);
  if (c) return c;
  const S = 128;
  c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rgb = hexToRgb(hex);
  const hot = mixRgb(rgb, [255, 252, 244], .78);
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, 'rgba(255,255,255,.95)');
  rg.addColorStop(.14, rgbaStr(hot, .78));
  rg.addColorStop(.36, rgbaStr(rgb, .38));
  rg.addColorStop(.68, rgbaStr(rgb, .09));
  rg.addColorStop(1, rgbaStr(rgb, 0));
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  glowCache.set(hex, c);
  return c;
}

export function burst(x, y, color = '#D9B26A', count = 32) {
  if (reduced) return;
  const now = performance.now();
  const rgb = hexToRgb(color);
  const n = Math.max(6, Math.round(count));

  /* 粒子多则炸得更开：答错的 14 发收成一小团，通关的 70 发铺满半个屏幕 */
  const scale = Math.min(1.35, Math.max(.6, Math.sqrt(n / 30)));

  let used = 0;
  for (let ti = 0; ti < FIRE.length; ti++) {
    const T = FIRE[ti];
    const c = ti === FIRE.length - 1 ? n - used : Math.round(n * T.share);
    used += c;
    if (c <= 0) continue;

    const col = mixRgb(rgb, [255, 252, 244], T.wht);
    const crgb = `rgb(${col[0]},${col[1]},${col[2]})`;

    for (let i = 0; i < c; i++) {
      sparks.push({
        x0: x, y0: y,
        a: Math.random() * TAU,
        curl: (Math.random() - .5) * .34,          // 轻微旋开，破掉绝对对称
        R: (T.RMin + Math.random() * (T.RMax - T.RMin)) * scale,
        r: T.rMin + Math.random() * (T.rMax - T.rMin),
        born: now,
        dur: T.dMin + Math.random() * (T.dMax - T.dMin),
        rgb: crgb,
        am: T.am * (.82 + Math.random() * .18)
      });
    }
  }

  /* 炸开瞬间的两下：白核心 + 一圈向外推的冲击环 */
  const rs = FIRE[FIRE.length - 1].RMax * scale;
  flashes.push({
    x, y, born: now,
    dur: 240 + 90 * scale,
    s0: 10 * scale,
    s1: rs * 1.15,
    spr: getGlow(color)
  });
  shocks.push({
    x, y, born: now,
    dur: 460 + 160 * scale,
    R: rs * 1.1,
    c: rgb
  });
}

export function burstAt(el, color, count) {
  if (!el) return;
  const b = el.getBoundingClientRect();
  burst(b.left + b.width / 2, b.top + b.height / 2, color, count);
}

/* ---------------- 交互输入 ---------------- */

function onMove(e) {
  ptr.lx = ptr.x;
  ptr.ly = ptr.y;
  ptr.x = e.clientX;
  ptr.y = e.clientY;
  ptr.on = true;

  const now = performance.now();
  if (now - ptr.ringAt > 140) {
    ptr.ringAt = now;
    rings.push({ x: ptr.x, y: ptr.y, r: MOUSE_R, a: .5 });
    if (rings.length > 6) rings.shift();
  }
}

function onLeave() {
  ptr.on = false;
  ptr.x = -9999;
  ptr.y = -9999;
}

/* 切屏 / 内部滚动都会推高 Z 冲量 */
function onScroll(e) {
  const t = e.target;
  let d = 0;

  if (t === document || t === window || t === document.documentElement) {
    d = Math.abs(window.scrollY - lastWinY);
    lastWinY = window.scrollY;
  } else if (t && typeof t.scrollLeft === 'number') {
    const prev = scrollMem.get(t);
    if (!prev) {                       // 首次记录不当作位移，避免开局假冲量
      scrollMem.set(t, { x: t.scrollLeft, y: t.scrollTop });
      return;
    }
    d = Math.hypot(t.scrollLeft - prev.x, t.scrollTop - prev.y);
    scrollMem.set(t, { x: t.scrollLeft, y: t.scrollTop });
  }

  if (d < 1) return;
  warpTarget = Math.min(.6, warpTarget + Math.min(d / 420, .35));
  warpTimer = 320;
}

/* ---------------- 主循环 ---------------- */

function step() {
  const now = performance.now();
  time += 1 / 60;

  /* 视差跟随鼠标（缓动） */
  const tx = ptr.on ? (ptr.x - W / 2) * .012 : 0;
  const ty = ptr.on ? (ptr.y - H / 2) * .012 : 0;
  view.x += (tx - view.x) * .05;
  view.y += (ty - view.y) * .05;

  /* Z 冲量：滚动时抬升，停止后 800ms 内回落 */
  if (warpTimer > 0) {
    warpTimer -= 1000 / 60;
    warpTarget *= .93;
    if (warpTimer <= 0) warpTarget = 0;
  } else {
    warpTarget = 0;
  }
  warp += (warpTarget - warp) * .16;

  /* 混沌度缓慢过渡：离开首屏后约 2s 回到规整 */
  chaos += (chaosTarget - chaos) * .015;

  const cx = W / 2, cy = H / 2;
  const zoom = 1 + warp * .55;

  ctx.clearRect(0, 0, W, H);

  /* —— 连线先画，压在星点下面 —— */
  drawLinks(cx, cy, zoom);

  /* —— 星点 —— */
  ctx.globalCompositeOperation = 'lighter';

  /* 散焦尘埃先画：大光斑压在最底层，星点才像浮在它们前面 */
  for (const p of parts) {
    if (!p.big) continue;
    p.x += p.vx * 1.7;
    p.y += p.vy * 1.7;
    if (p.x < -60) p.x = W + 60;
    if (p.x > W + 60) p.x = -60;
    if (p.y < -60) p.y = H + 60;
    if (p.y > H + 60) p.y = -60;

    const x = cx + (p.x + view.x * p.r * .02 - cx) * zoom;
    const y = cy + (p.y + view.y * p.r * .02 - cy) * zoom;
    const size = p.r * 2.8;
    ctx.globalAlpha = p.a * (1 + Math.sin(time * p.om * .55 + p.ph) * .35);
    ctx.drawImage(p.spr, x - size / 2, y - size / 2, size, size);
  }

  for (const p of parts) {
    if (p.big) continue;
    const L = LAYERS[p.l];

    /* 随机游走 */
    p.x += p.vx;
    p.y += p.vy;

    /* 首屏：混沌布朗运动，方向随机抖动，速度上限 0.3 px/frame */
    if (chaos > .02) {
      p.cvx += (Math.random() - .5) * .14 * chaos;
      p.cvy += (Math.random() - .5) * .14 * chaos;
      p.cvx *= .94;
      p.cvy *= .94;
      const sp2 = Math.hypot(p.cvx, p.cvy);
      const cap = .3 * chaos;
      if (sp2 > cap) {
        const k = cap / sp2;
        p.cvx *= k;
        p.cvy *= k;
      }
      p.x += p.cvx;
      p.y += p.cvy;
    }

    if (p.x < -30) p.x = W + 30;
    if (p.x > W + 30) p.x = -30;
    if (p.y < -30) p.y = H + 30;
    if (p.y > H + 30) p.y = -30;

    /* 鼠标引力 + 弹簧回归 */
    if (ptr.on) {
      const dx = ptr.x - p.x, dy = ptr.y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < MOUSE_R * MOUSE_R) {
        const d = Math.sqrt(d2) || 1;
        const f = (1 - d / MOUSE_R) * .05 * L.par;
        p.ovx += (dx / d) * f;
        p.ovy += (dy / d) * f;
      }
    }
    p.ovx = (p.ovx - p.ox * .02) * .9;
    p.ovy = (p.ovy - p.oy * .02) * .9;
    p.ox += p.ovx;
    p.oy += p.ovy;

    /* 呼吸：基础透明度 ±30% */
    const breath = 1 + Math.sin(time * p.om * 1.0 + p.ph) * .3;
    let alpha = p.a * breath;
    if (alpha < 0) alpha = 0;

    const bx = p.x + p.ox + view.x * L.par;
    const by = p.y + p.oy + view.y * L.par;
    const x = cx + (bx - cx) * zoom;
    const y = cy + (by - cy) * zoom;
    const size = p.r * L.glow * (1 + warp * 1.1);

    alpha *= 1 - warp * .35;

    /* 拖尾：只在跃迁时出现 */
    if (warp > .08) {
      const dx = x - cx, dy = y - cy;
      const m = Math.hypot(dx, dy) || 1;
      const len = warp * 90 * L.par;
      ctx.globalAlpha = alpha * .55;
      ctx.strokeStyle = p.cs;
      ctx.lineWidth = Math.max(.5, p.r * .8);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - (dx / m) * len, y - (dy / m) * len);
      ctx.stroke();
    }

    ctx.globalAlpha = alpha;
    ctx.drawImage(p.spr, x - size / 2, y - size / 2, size, size);

    /* 前景星再罩一层大范围光晕：粒光的「扩散」主要靠这一道 */
    if (warp < .5 && L.par === 1) {
      const bs = size * 2.6;
      ctx.globalAlpha = alpha * .12;
      ctx.drawImage(p.spr, x - bs / 2, y - bs / 2, bs, bs);
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  /* 泛光：整幅走一遍阈值 + 模糊再叠回去，金色才会「发光」而不只是「亮」 */
  drawBloom();

  drawRings();

  /* 火花的加色叠加单独开一段，避免影响上面的常规绘制 */
  if (sparks.length || flashes.length || shocks.length) {
    ctx.globalCompositeOperation = 'lighter';
    drawShocks(now);
    drawSparks(now);
    drawFlashes(now);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  rafId = requestAnimationFrame(step);
}

function drawLinks(cx, cy, zoom) {
  const CELL = LINK_D;
  const paths = [null, null, null, null];
  let any = false;

  /* 逐层做空间哈希，只在同层的 3×3 邻域里找配对 */
  for (let layer = 1; layer < LAYERS.length; layer++) {
    if (!LAYERS[layer].link) continue;

    const grid = new Map();
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.l !== layer) continue;
      const key = ((Math.floor(p.x / CELL) + 512) << 10) + (Math.floor(p.y / CELL) + 512);
      let arr = grid.get(key);
      if (!arr) grid.set(key, arr = []);
      arr.push(i);
    }
    if (grid.size < 2) continue;

    for (const [key, arr] of grid) {
      const gx = (key >> 10) - 512;
      const gy = (key & 1023) - 512;

      for (let ii = 0; ii < arr.length; ii++) {
        const a = arr[ii];
        const pa = parts[a];
        const ax = cx + (pa.x - cx) * zoom;
        const ay = cy + (pa.y - cy) * zoom;

        for (let nx = -1; nx <= 1; nx++) {
          for (let ny = -1; ny <= 1; ny++) {
            const near = grid.get(((gx + nx + 512) << 10) + (gy + ny + 512));
            if (!near) continue;

            for (let jj = 0; jj < near.length; jj++) {
              const b = near[jj];
              if (b <= a) continue;                 // 每对只画一次

              const pb = parts[b];
              const dx = pa.x - pb.x;
              const dy = pa.y - pb.y;
              const d2 = dx * dx + dy * dy;
              if (d2 > CELL * CELL) continue;

              const alpha = (1 - Math.sqrt(d2) / CELL) * LINK_A;
              if (alpha < .05) continue;

              const bi = Math.min(3, (alpha / LINK_A * 4) | 0);
              const path = paths[bi] || (paths[bi] = new Path2D());
              path.moveTo(ax, ay);
              path.lineTo(cx + (pb.x - cx) * zoom, cy + (pb.y - cy) * zoom);
              any = true;
            }
          }
        }
      }
    }
  }

  if (!any) return;

  ctx.lineWidth = .5;
  ctx.strokeStyle = `rgb(${LINK})`;
  for (let i = 0; i < 4; i++) {
    if (!paths[i]) continue;
    ctx.globalAlpha = LINK_A * ((i + 1) / 4) * Math.max(0, 1 - warp * 1.05);
    ctx.stroke(paths[i]);
  }
  ctx.globalAlpha = 1;
}

function drawRings() {
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.r += .9;
    r.a -= .008;
    if (r.a <= 0) { rings.splice(i, 1); continue; }
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, TAU);
    ctx.strokeStyle = `rgba(${LINK},${(r.a * .15).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/* 火花：位置按进度算，不靠速度积分 —— 这样"最终扩散到哪"是确定的，
   而且位移曲线本身自带"冲出去、然后慢下来"的减速感。 */
function drawSparks(now) {
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    const k = (now - s.born) / s.dur;
    if (k >= 1) { sparks.splice(i, 1); continue; }

    /* 位移：前段快、后段收敛（1-(1-k)^1.9），冲出感来自这里，范围也在这里收住 */
    const p = 1 - Math.pow(1 - k, 1.9);
    const d = p * s.R;
    const ang = s.a + s.curl * p;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const x = s.x0 + ux * d;
    const y = s.y0 + uy * d;

    /* 亮度：慢衰减，让外圈有足够时间铺开再暗下去 */
    const fade = Math.pow(1 - k, .75);
    const a = s.am * fade;

    /* 拖尾取"几帧之前"的进度位置：速度降下来它自动变短；
       给一个最小长度，否则减速之后烟花会退化成一片散点，看不出是从哪儿炸出来的 */
    const kPrev = Math.max(0, k - .09);
    const pPrev = 1 - Math.pow(1 - kPrev, 1.9);
    if (pPrev > 0 && p > pPrev) {
      const tail = Math.max(2.2 + s.r * 1.6, (p - pPrev) * s.R);
      ctx.globalAlpha = a * .5;
      ctx.strokeStyle = s.rgb;
      ctx.lineWidth = Math.max(.45, s.r * fade * .9);
      ctx.beginPath();
      ctx.moveTo(x - ux * tail, y - uy * tail);
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    ctx.globalAlpha = a;
    ctx.fillStyle = s.rgb;
    ctx.beginPath();
    ctx.arc(x, y, s.r * (.5 + fade * .6), 0, TAU);
    ctx.fill();

    /* 头点外的软晕：只在外圈还亮的时候可见，进一步压出层次 */
    ctx.globalAlpha = a * .2;
    ctx.beginPath();
    ctx.arc(x, y, s.r * 4.2, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFlashes(now) {
  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i];
    const k = (now - f.born) / f.dur;
    if (k >= 1) { flashes.splice(i, 1); continue; }
    const e = 1 - Math.pow(1 - k, 2.4);
    const size = f.s0 + (f.s1 - f.s0) * e;
    ctx.globalAlpha = Math.pow(1 - k, 2.2) * .9;
    ctx.drawImage(f.spr, f.x - size / 2, f.y - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
}

function drawShocks(now) {
  for (let i = shocks.length - 1; i >= 0; i--) {
    const s = shocks[i];
    const k = (now - s.born) / s.dur;
    if (k >= 1) { shocks.splice(i, 1); continue; }
    const e = 1 - Math.pow(1 - k, 2.6);
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.R * e, 0, TAU);
    ctx.strokeStyle = rgbaStr(s.c, Math.pow(1 - k, 1.8) * .3);
    ctx.lineWidth = (1 - k) * 1.8 + .3;
    ctx.stroke();
  }
}

/* ---------------- 启动 ---------------- */

function start() {
  if (!canvas || !ctx) return;
  /* 四种色号各建一张贴图，之后按粒子取用，不在每帧新建渐变 */
  PALETTE.forEach(c => { spriteSet(c.rgb); bokehSet(c.rgb); });
  resize();
  seed();

  window.addEventListener('resize', () => {
    const oldW = W;
    resize();
    if (oldW && W !== oldW) seed();
  }, { passive: true });

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerleave', onLeave, { passive: true });
  document.addEventListener('mouseout', e => { if (!e.relatedTarget) onLeave(); });

  /* capture 才能收到内部滚动容器的 scroll */
  window.addEventListener('scroll', onScroll, { capture: true, passive: true });

  /* 首屏 = 噪声，其余屏 = 规整 */
  window.addEventListener('slidechange', e => {
    chaosTarget = (e.detail && e.detail.index === 0) ? 1 : 0;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId);
      rafId = null;
    } else if (!rafId && !reduced) step();
  });

  if (reduced) {
    /* 静态星点：不给动画，保留星空质感 */
    const sp = spriteSet(PALETTE[0].rgb);
    for (let i = 0; i < 140; i++) {
      const size = Math.random() * 2.4 + .5;
      ctx.globalAlpha = Math.random() * .45 + .12;
      ctx.drawImage(sp, Math.random() * W, Math.random() * H, size, size);
    }
    ctx.globalAlpha = 1;
    return;
  }

  step();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
