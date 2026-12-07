/* ============================================================
   S1 / S5 的页内交互
   ------------------------------------------------------------
   S1：问题转向时间轴，点节点换下面的说明
   S5：剂量衰减，点「第 N 次」换文案并压暗画面
   两块都只在各自屏内生效，不影响竖向翻页
   ============================================================ */

const ERA_NOTE = {
  old: '不是学者笨，是问题本身只允许一个答案。',
  new: '主语一换，因果方向就反了：从「媒介对人」变成「人对媒介」。',
  now: '推荐系统筛掉了大部分噪声，但「为什么点开这一条」，仍然只有你能回答。'
};

const DOSE = {
  1:  { line: '第一次，它确实把倦意按下去了。', veil: 0 },
  10: { line: '第十次，同样的视频，笑意短了一截。', veil: .34 },
  30: { line: '第三十次，你不再是在放松，是在找上一次的感觉。', veil: .6 }
};

const reduced = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ———— S1：时间轴 ———— */
function initPivot() {
  const list = document.getElementById('pivotTl');
  const note = document.getElementById('pivotNote');
  if (!list || !note) return;

  const items = [...list.querySelectorAll('.tl-item')];

  function pick(el) {
    if (el.classList.contains('is-on')) return;
    items.forEach((x) => {
      const on = x === el;
      x.classList.toggle('is-on', on);
      x.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    const text = ERA_NOTE[el.dataset.era] || '';
    if (reduced()) { note.textContent = text; return; }

    note.classList.add('is-swap');
    setTimeout(() => {
      note.textContent = text;
      note.classList.remove('is-swap');
    }, 180);
  }

  items.forEach((el) => {
    el.addEventListener('click', () => pick(el));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick(el);
      }
    });
  });
}

/* ———— S5：剂量 ———— */
function initDose() {
  const box = document.getElementById('doseBox');
  const line = document.getElementById('doseLine');
  if (!box || !line) return;

  const veil = box.querySelector('.dose-veil');
  const img = box.querySelector('img');
  const tabs = [...box.querySelectorAll('.dose-tabs button')];

  function pick(btn) {
    if (btn.classList.contains('is-on')) return;
    tabs.forEach((b) => {
      const on = b === btn;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    const d = DOSE[btn.dataset.dose] || DOSE[1];
    if (veil) veil.style.opacity = d.veil;
    if (img) img.style.filter = `saturate(${(.78 - d.veil * .55).toFixed(2)}) brightness(${(.92 - d.veil * .3).toFixed(2)})`;

    if (reduced()) { line.textContent = d.line; return; }
    line.classList.add('is-swap');
    setTimeout(() => {
      line.textContent = d.line;
      line.classList.remove('is-swap');
    }, 180);
  }

  tabs.forEach((b) => b.addEventListener('click', () => pick(b)));
}

export function initPanels() {
  initPivot();
  initDose();
}
