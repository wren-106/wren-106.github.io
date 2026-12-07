/* ============================================================
   建站任务 · 5 题 → 5 个模块
   五道题全部渲染、各自独立作答；答对安装模块，答错可重试；
   全部装好 → 空间站建成
   ============================================================ */

import { MISSIONS } from './data.js';
import { burstAt } from './particles.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* 模块飞入方向 */
const FLY = {
  core:   { x: 0,   y: 56 },
  lab:    { x: 0,   y: -64 },
  dock:   { x: 0,   y: 64 },
  solarL: { x: -96, y: 0 },
  solarR: { x: 96,  y: 0 }
};

export function initGame({ onComplete } = {}) {
  const els = {
    list:     document.getElementById('msList'),
    progress: document.getElementById('msProgress'),
    reset:    document.getElementById('msReset'),
    next:     document.getElementById('msNext'),
    count:    document.getElementById('modCount'),
    pips:     document.getElementById('modPips'),
    overlay:  document.getElementById('launchOverlay'),
    loClose:  document.getElementById('loClose'),
    loNext:   document.getElementById('loNext'),
    station:  document.getElementById('stationSvg')
  };

  if (!els.list) return;   /* 不在本页 */

  const solved = MISSIONS.map(() => false);
  let solvedCount = 0;

  /* —— 初始化 pips：一题一个 —— */
  if (els.pips) {
    els.pips.innerHTML = MISSIONS.map(() => '<i class="pip"></i>').join('');
  }

  /* —— 空间站背景星点 —— */
  (function stars() {
    const g = document.getElementById('stStars');
    if (!g) return;
    let s = '';
    for (let i = 0; i < 46; i++) {
      s += `<circle cx="${(Math.random() * 460).toFixed(1)}" cy="${(Math.random() * 400).toFixed(1)}"
             r="${(Math.random() * 1 + 0.3).toFixed(2)}" opacity="${(Math.random() * .5 + .12).toFixed(2)}"/>`;
    }
    g.innerHTML = s;
  })();

  /* —— 一次性渲染全部 5 题 —— */
  els.list.innerHTML = MISSIONS.map((m, i) => {
    return `
      <article class="ms-card" data-idx="${i}" role="listitem" aria-labelledby="msTitle${i}">
        <div class="ms-card-head">
          <span class="ms-step">${m.step}</span>
          <h3 class="ms-card-title" id="msTitle${i}">${m.title}</h3>
          <span class="ms-state" data-state aria-live="polite">待判定</span>
        </div>

        <p class="ms-scene">${m.scene}</p>

        <ul class="ms-opts" data-opts>
          ${m.options.map(o => `
            <li>
              <button type="button" class="ms-opt" data-k="${o.k}">
                <span class="opt-k">${o.k}</span>
                <span>${o.t}</span>
              </button>
            </li>`).join('')}
        </ul>

        <div class="ms-feedback" data-feedback aria-live="polite">
          <div class="mf-head" data-head><i></i><span data-verdict></span></div>
          <p class="mf-why" data-why></p>
          <p class="mf-anchor"><span data-anchor></span></p>
          <p class="mf-research" data-research></p>
        </div>
      </article>`;
  }).join('');

  const cards = [...els.list.querySelectorAll('.ms-card')];

  cards.forEach(card => {
    const i = Number(card.dataset.idx);
    card.querySelectorAll('.ms-opt').forEach(btn => {
      btn.addEventListener('click', () => answer(i, btn, card));
    });
  });

  /* —— 作答 —— */
  function answer(i, btn, card) {
    if (solved[i]) return;
    const m = MISSIONS[i];
    const k = btn.dataset.k;
    const ok = k === m.answer;
    const opts = [...card.querySelectorAll('.ms-opt')];

    /* 先全部锁住，防止连点 */
    opts.forEach(b => { b.disabled = true; b.classList.remove('right', 'wrong'); });
    btn.classList.add(ok ? 'right' : 'wrong');
    if (ok) {
      opts.forEach(b => { if (b.dataset.k === m.answer) b.classList.add('right'); });
      card.classList.add('is-solved');
      card.classList.remove('is-wrong');
    } else {
      card.classList.add('is-wrong');
    }

    /* 反馈 */
    const head = card.querySelector('[data-head]');
    head.className = 'mf-head ' + (ok ? 'ok' : 'err');
    card.querySelector('[data-verdict]').textContent = ok ? '判定通过 · 模块已接入' : '判定失败 · 再试一次';
    card.querySelector('[data-why]').textContent = m.why;
    card.querySelector('[data-anchor]').textContent = m.anchor;
    card.querySelector('[data-research]').textContent = m.research;
    setState(card, ok ? '已接入' : '再试一次');

    openFeedback(card);

    if (ok) {
      solved[i] = true;
      solvedCount += 1;
      install(m.module);
      updateProgress();
      if (!reduced) burstAt(btn, '#D9B26A', 24);
      if (solvedCount === MISSIONS.length) {
        els.next.disabled = false;
        els.next.textContent = `完成建造 · ${solvedCount}/${MISSIONS.length}`;
      }
    } else {
      if (!reduced) burstAt(btn, '#E2554E', 14);
      /* 1.4s 后放行重试；不标出正确项，避免直接送答案。
         解析保留在卡内，方便对照「为什么不是这个需求」。 */
      setTimeout(() => {
        if (solved[i]) return;
        card.classList.remove('is-wrong');
        setState(card, '再试一次');
        opts.forEach(b => {
          b.disabled = false;
          b.classList.remove('wrong');
        });
      }, 1400);
    }
  }

  /* —— 反馈区：同时只展开一条，避免五题反馈把列表撑长 —— */
  function openFeedback(card) {
    cards.forEach(c => {
      if (c === card) return;
      c.querySelector('[data-feedback]')?.classList.remove('open');
      if (!c.classList.contains('is-solved')) c.classList.remove('is-active');
    });
    card.querySelector('[data-feedback]')?.classList.add('open');
    card.classList.add('is-active');

    /* 让作答的卡片停在可视区（只滚列表面板，不带动整页） */
    requestAnimationFrame(() => {
      const cr = card.getBoundingClientRect();
      const lr = els.list.getBoundingClientRect();
      const delta = (cr.bottom - lr.bottom) + 10;
      if (delta > 0) {
        els.list.scrollTo({ top: els.list.scrollTop + delta, behavior: reduced ? 'auto' : 'smooth' });
      } else if (cr.top < lr.top) {
        els.list.scrollTo({ top: els.list.scrollTop - (lr.top - cr.top) - 8, behavior: reduced ? 'auto' : 'smooth' });
      }
    });
  }

  function setState(card, text) {
    const el = card.querySelector('[data-state]');
    if (el) el.textContent = text;
  }

  /* —— 安装模块 —— */
  function install(modId) {
    const g = els.station?.querySelector(`.mod[data-mod="${modId}"]`);
    if (!g) return;

    const dir = FLY[modId] || { x: 0, y: 0 };
    g.style.transition = 'none';
    g.style.transform = `translate(${dir.x}px, ${dir.y}px) scale(.4)`;
    g.setAttribute('opacity', '0');

    requestAnimationFrame(() => {
      g.style.transition = reduced
        ? 'none'
        : 'transform .75s cubic-bezier(.22,.9,.24,1), opacity .75s cubic-bezier(.22,.9,.24,1)';
      g.style.transform = 'translate(0,0) scale(1)';
      g.setAttribute('opacity', '1');
    });

    if (!reduced) {
      setTimeout(() => {
        const r = g.getBoundingClientRect();
        if (r.width) {
          import('./particles.js').then(m => {
            m.burst(r.left + r.width / 2, r.top + r.height / 2, '#D9B26A', 18);
          });
        }
      }, 640);
    }
  }

  /* —— 进度：模块计数 / pips / 顶部读数 / 按钮 —— */
  function updateProgress() {
    if (els.count) els.count.textContent = `${solvedCount} / ${MISSIONS.length}`;
    if (els.progress) els.progress.textContent = `${solvedCount} / ${MISSIONS.length} 已接入`;
    if (els.pips) {
      [...els.pips.children].forEach((p, i) => p.classList.toggle('on', solved[i]));
    }
    if (solvedCount < MISSIONS.length) {
      els.next.disabled = true;
      els.next.textContent = `完成建造 · ${solvedCount}/${MISSIONS.length}`;
    }
  }

  /* —— 完成建造 —— */
  els.next?.addEventListener('click', () => {
    if (solvedCount < MISSIONS.length) return;
    finish();
  });

  function finish() {
    els.station?.querySelector('.frame')?.classList.add('is-built');
    if (els.overlay) {
      els.overlay.classList.add('show');
      els.overlay.setAttribute('aria-hidden', 'false');
    }
    if (!reduced) celebrate();
  }

  function celebrate() {
    const svg = els.station;
    if (!svg) return;
    const pt = svg.createSVGPoint();
    const spots = [[230, 200], [92, 200], [368, 200], [230, 142], [230, 252]];
    spots.forEach(([x, y], i) => {
      setTimeout(() => {
        pt.x = x; pt.y = y;
        const sp = pt.matrixTransform(svg.getScreenCTM());
        import('./particles.js').then(m => m.burst(sp.x, sp.y, '#D9B26A', 34));
      }, i * 170);
    });
    setTimeout(() => {
      pt.x = 230; pt.y = 200;
      const sp = pt.matrixTransform(svg.getScreenCTM());
      import('./particles.js').then(m => m.burst(sp.x, sp.y, '#A992E2', 70));
    }, 900);
  }

  /* —— 关闭遮罩 —— */
  els.loClose?.addEventListener('click', () => {
    els.overlay.classList.remove('show');
    els.overlay.setAttribute('aria-hidden', 'true');
  });
  els.loNext?.addEventListener('click', () => {
    els.overlay.classList.remove('show');
    els.overlay.setAttribute('aria-hidden', 'true');
    if (typeof onComplete === 'function') onComplete();
  });

  /* —— 重置 —— */
  els.reset?.addEventListener('click', reset);

  function reset() {
    solved.fill(false);
    solvedCount = 0;

    cards.forEach(card => {
      card.classList.remove('is-solved', 'is-wrong', 'is-active');
      card.querySelector('[data-feedback]')?.classList.remove('open');
      setState(card, '待判定');
      card.querySelectorAll('.ms-opt').forEach(b => {
        b.disabled = false;
        b.classList.remove('right', 'wrong');
      });
    });

    els.station?.querySelectorAll('.mod').forEach(g => {
      g.style.transition = 'none';
      g.style.transform = 'none';
      g.setAttribute('opacity', '0');
    });
    els.overlay?.classList.remove('show');
    els.overlay?.setAttribute('aria-hidden', 'true');
    els.station?.querySelector('.frame')?.classList.remove('is-built');
    els.list.scrollTop = 0;
    updateProgress();
  }

  updateProgress();
}
