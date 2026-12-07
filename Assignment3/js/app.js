/* ============================================================
   星际总览 · 主控
   竖向分屏导航 / HUD / 信号详情 / 对照 / 术语表
   ============================================================ */

import { SIGNALS, MIRROR, GLOSSARY } from './data.js';
import { burstAt } from './particles.js';
import { initGame } from './game.js';
import { initHud } from './hud.js';
import { initPanels } from './panels.js';
import { initVideo } from './video.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const PAD = n => String(n).padStart(2, '0');

/* ============================================================
   0. 首屏标题逐字拆开
   CSS 只认 .ch + --i（全局序号）/ --gi（金色段内序号）；
   降级模式不拆，标题保持原样直接可见
   ============================================================ */
(function splitHeroTitle() {
  const h = document.querySelector('.hero-title[data-split]');
  if (!h || reduced || h.dataset.split === 'done') return;
  h.dataset.split = 'done';

  const idx = { i: 0, g: 0 };

  (function walk(node, inGold) {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        for (const ch of n.textContent) {
          if (!ch.trim()) { frag.appendChild(document.createTextNode(ch)); continue; }
          const sp = document.createElement('span');
          sp.className = 'ch';
          sp.textContent = ch;
          sp.style.setProperty('--i', idx.i++);
          if (inGold) sp.style.setProperty('--gi', idx.g++);
          frag.appendChild(sp);
        }
        n.replaceWith(frag);
      } else if (n.nodeType === Node.ELEMENT_NODE) {
        walk(n, inGold || n.classList.contains('ht-gold'));
      }
    }
  })(h, false);
})();

/* ============================================================
   1. 竖向舞台导航
   ============================================================ */
const deck     = document.getElementById('deck');
const slides   = [...deck.querySelectorAll('.slide')];
const hudBtns  = [...document.querySelectorAll('.hud-nav button')];
const hudNow   = document.getElementById('hudNow');
const hudBar   = document.getElementById('hudBar');
const edgePrev = document.getElementById('edgePrev');
const edgeNext = document.getElementById('edgeNext');
const keyHint  = document.getElementById('keyHint');

let cur = 0;

/* 竖向：以「视口中点落在哪一屏」判定当前章。
   屏高随内容自然变化，不能靠 clientHeight 做除法，否则超高屏会把索引算偏。 */
function slideIndex() {
  const center = deck.scrollTop + deck.clientHeight / 2;
  let idx = 0;
  for (let i = 0; i < slides.length; i++) {
    if (slides[i].offsetTop <= center) idx = i;
    else break;
  }
  return idx;
}

function goTo(i, opts = {}) {
  const n = Math.max(0, Math.min(slides.length - 1, i));
  const top = slides[n].offsetTop;
  if (opts.instant || reduced) {
    deck.scrollTop = top;
  } else {
    deck.scrollTo({ top, behavior: 'smooth' });
  }
  sync(n);
}

/* 统一刷新 UI 状态 */
let lastSlide = -1;

function sync(i) {
  cur = i;
  hudBtns.forEach((b, k) => {
    b.classList.toggle('on', k === i);
    if (k === i) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  if (hudNow) hudNow.textContent = PAD(i);

  const pct = slides.length > 1 ? (i / (slides.length - 1)) * 100 : 0;
  if (hudBar) hudBar.style.width = pct + '%';

  /* 首屏的星场是「噪声」，离开后转规整 —— 由 particles.js 接住 */
  if (i !== lastSlide) {
    lastSlide = i;
    window.dispatchEvent(new CustomEvent('slidechange', { detail: { index: i } }));
  }

  if (edgePrev) edgePrev.disabled = i === 0;
  if (edgeNext) edgeNext.disabled = i === slides.length - 1;

  /* HUD 当前项滚入可视 */
  const onBtn = hudBtns[i];
  if (onBtn && onBtn.parentElement) {
    const li = onBtn.parentElement.parentElement;
    if (li && li.scrollIntoView && li.offsetLeft !== undefined) {
      /* 仅在溢出时轻推 */
      const list = li.parentElement;
      if (list.scrollWidth > list.clientWidth) {
        const target = li.offsetLeft - list.clientWidth / 2 + li.offsetWidth / 2;
        list.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
      }
    }
  }
}

/* 滚动监听：竖向自由滚动，由 scroll-snap: y proximity 负责轻吸附。
   不再拦截 wheel —— 屏内可滚容器（五题清单 / 详情卡）需要优先拿到滚轮。 */
let scrollTick = null;
deck.addEventListener('scroll', () => {
  if (scrollTick) return;
  scrollTick = requestAnimationFrame(() => {
    scrollTick = null;
    const i = slideIndex();
    if (i !== cur) sync(i);
  });
}, { passive: true });

/* 键盘 */
window.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea')) return;
  if (document.body.classList.contains('vl-open')) return;
  /* 竖版主方向 ↑ ↓；← → 保留兼容（星球上会被自身 handler 拦下） */
  switch (e.key) {
    case 'ArrowDown':
    case 'ArrowRight':
    case 'PageDown':
      e.preventDefault(); goTo(cur + 1); break;
    case 'ArrowUp':
    case 'ArrowLeft':
    case 'PageUp':
      e.preventDefault(); goTo(cur - 1); break;
    case 'Home':
      e.preventDefault(); goTo(0); break;
    case 'End':
      e.preventDefault(); goTo(slides.length - 1); break;
  }
});

/* 所有 data-goto */
document.querySelectorAll('[data-goto]').forEach(el => {
  el.addEventListener('click', e => {
    const i = Number(el.dataset.goto);
    if (Number.isNaN(i)) return;
    e.preventDefault();
    goTo(i);
  });
});

/* 边缘 */
edgePrev?.addEventListener('click', () => goTo(cur - 1));
edgeNext?.addEventListener('click', () => goTo(cur + 1));

/* 键盘提示：首次进入 4 秒后淡出 */
if (keyHint && !reduced && window.innerWidth > 900) {
  setTimeout(() => keyHint.classList.add('show'), 2200);
  setTimeout(() => keyHint.classList.remove('show'), 7000);
}

/* 初始定位（支持刷新后还原） */
window.addEventListener('load', () => {
  const h = Number(location.hash.replace('#s', ''));
  const i = Number.isFinite(h) && h >= 0 && h < slides.length ? h : 0;
  goTo(i, { instant: true });
});
window.addEventListener('resize', () => goTo(cur, { instant: true }), { passive: true });

/* ============================================================
   2. 星球带：点缀星点
   ============================================================ */
(function paintBandStars() {
  const g = document.getElementById('bandStars');
  if (!g) return;
  let html = '';
  for (let i = 0; i < 90; i++) {
    const x = (Math.random() * 1200).toFixed(1);
    const y = (Math.random() * 380).toFixed(1);
    const r = (Math.random() * 1.1 + 0.3).toFixed(2);
    const o = (Math.random() * 0.5 + 0.12).toFixed(2);
    html += `<circle cx="${x}" cy="${y}" r="${r}" opacity="${o}"/>`;
  }
  g.innerHTML = html;
})();

/* ============================================================
   3. 信号详情（S2）
   ============================================================ */
const sigEls = [...document.querySelectorAll('.sig')];
const detail = document.getElementById('sigDetail');
const elCode = document.getElementById('sdCode');
const elName = document.getElementById('sdName');
const elNeed = document.getElementById('sdNeed');
const elCrisis = document.getElementById('sdCrisis');
const elBridge = document.getElementById('sdBridge');
const elCases = document.getElementById('sdCases');
const elDef = document.getElementById('sdDef');
const elAnchor = document.getElementById('sdAnchor');
const elPlain = document.getElementById('sdPlain');

let curSig = 'nav';

function renderSignal(id, opts = {}) {
  const s = SIGNALS.find(x => x.id === id);
  if (!s || !detail) return;
  curSig = id;

  /* 高亮 */
  sigEls.forEach(g => g.classList.toggle('is-on', g.dataset.sig === id));

  /* 换色 */
  detail.style.setProperty('--accent', s.color);

  /* 内容 */
  elCode.textContent = `${s.code} · ${s.freq}`;
  elName.textContent = s.name;
  elNeed.textContent = s.need;
  elCrisis.textContent = s.crisis;
  elBridge.innerHTML = s.bridge;
  elPlain.textContent = s.plain;
  elCases.innerHTML = s.cases.map(c => `<li>${c}</li>`).join('');
  elDef.textContent = s.definition;
  elAnchor.textContent = s.anchor;

  /* 重播淡入：整块换，别让半新半旧的字停在那里 */
  const targets = [document.querySelector('.sd-id'), document.querySelector('.sd-main')];
  targets.forEach(t => {
    if (!t) return;
    t.classList.remove('sd-fade');
    void t.offsetWidth;
    t.classList.add('sd-fade');
  });

  if (opts.burst) {
    const g = sigEls.find(x => x.dataset.sig === id);
    if (g) burstAt(g, s.color, 24);
  }

  /* 通知驾驶舱读数层：换频 + 锁定 */
  window.dispatchEvent(new CustomEvent('signalchange', {
    detail: { id: s.id, code: s.code, freq: s.freq, color: s.color }
  }));
}

sigEls.forEach(g => {
  const pick = () => renderSignal(g.dataset.sig, { burst: true });
  g.addEventListener('click', pick);
  g.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
  });
  /* 左右键在星球间移动焦点 */
  g.addEventListener('keydown', e => {
    const i = SIGNALS.findIndex(s => s.id === g.dataset.sig);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      sigEls[(i + 1) % sigEls.length].focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      sigEls[(i - 1 + sigEls.length) % sigEls.length].focus();
    }
  });
});

initHud();
initPanels();
initVideo();
renderSignal('nav');

/* ============================================================
   3b. 星球带响应式重排
   小屏：四星改 2×2 网格并放大，避免缩成一排小点
   ============================================================ */
const bandSvg = document.getElementById('bandSvg');
const linksG = document.querySelector('.links');
const ORIGIN = [[230, 200], [460, 200], [740, 200], [1020, 200]];
const MOBILE_POS = [[186, 118], [534, 118], [186, 302], [534, 302]];
const LINK_D = [
  'M230 200 Q345 108 460 200',
  'M460 200 Q600 120 740 200',
  'M740 200 Q880 124 1020 200'
];
const LINK_M = [
  'M186 118 Q360 58 534 118',
  'M534 118 Q616 210 534 302',
  'M534 302 Q360 362 186 302'
];

function layoutBand() {
  if (!bandSvg) return;
  const narrow = window.innerWidth < 760;
  const paths = bandSvg.querySelectorAll('.links path');
  if (narrow) {
    bandSvg.setAttribute('viewBox', '0 0 720 420');
    sigEls.forEach((g, i) => {
      const [x, y] = MOBILE_POS[i];
      const [ox, oy] = ORIGIN[i];
      g.setAttribute('transform', `translate(${x - ox} ${y - oy})`);
    });
    paths.forEach((p, i) => p.setAttribute('d', LINK_M[i] || ''));
    document.querySelectorAll('.clouds').forEach(g => g.style.display = 'none');
  } else {
    bandSvg.setAttribute('viewBox', '0 0 1200 380');
    sigEls.forEach(g => g.removeAttribute('transform'));
    paths.forEach((p, i) => p.setAttribute('d', LINK_D[i] || ''));
    document.querySelectorAll('.clouds').forEach(g => g.style.display = '');
  }
}
layoutBand();
window.addEventListener('resize', () => {
  layoutBand();
  goTo(cur, { instant: true });
}, { passive: true });

/* ============================================================
   4. 媒介需求（S3）
   ============================================================ */
(function renderMirror() {
  const wrap = document.getElementById('mirrorList');
  if (!wrap) return;
  wrap.innerHTML = MIRROR.map(m => `
    <div class="mirror-row" style="--accent:${m.color}">
      <div class="mr-code">
        <i class="mr-dot" style="background:${m.color};box-shadow:0 0 10px 1px ${m.color}90"></i>
        <b style="color:${m.color}">${m.code}</b>
        <em>${m.freq}</em>
      </div>
      <div class="mr-cell">${m.read}</div>
      <div class="mr-arrow" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M4 12h16M14 6l6 6-6 6"/>
        </svg>
      </div>
      <div class="mr-cell real">
        ${m.act}
        <span class="mr-tag accent">${m.need}</span>
      </div>
    </div>
  `).join('');
})();

/* ============================================================
   5. 术语表（S5）
   ============================================================ */
(function renderGlossary() {
  const wrap = document.getElementById('glossaryList');
  if (!wrap) return;
  wrap.innerHTML = GLOSSARY.map(g => `
    <div class="gl-row" style="--accent:${g.color}">
      <span class="gl-code" style="color:${g.color}">
        <i class="gl-dot" style="background:${g.color};box-shadow:0 0 8px 1px ${g.color}80"></i>${g.code}
        <em>${g.freq}</em>
      </span>
      <span class="gl-need">${g.need}</span>
      <span class="gl-line">${g.line}<em class="gl-crisis">缺了会${g.crisis}</em><em class="gl-after">满足了，${g.after}</em></span>
    </div>
  `).join('');
})();

/* ============================================================
   6. 空间站游戏
   ============================================================ */
initGame({ onComplete: () => goTo(5) });
