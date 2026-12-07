/* 模型演示播放层：点击 S1 的缩略卡打开，ESC / 点背景 / 点关闭收起 */

export function initVideo() {
  const light = document.getElementById('vLight');
  const close = document.getElementById('vClose');
  const video = document.getElementById('vVideo');
  const fallback = document.getElementById('vFallback');
  if (!light || !close || !video) return;

  /* 首屏按钮、S1 播放卡都走同一个播放层 */
  const triggers = [...document.querySelectorAll('[data-video-open], #demoPlay')];
  if (!triggers.length) return;

  let lastFocus = null;
  let isOpen = false;

  /* 解不出码 / 取不到文件时不再让人对着黑屏，给一条能走的路 */
  const fail = () => {
    video.classList.add('is-dead');
    if (fallback) fallback.hidden = false;
  };
  video.addEventListener('error', fail);
  [...video.querySelectorAll('source')].forEach(s => {
    s.addEventListener('error', () => { if (video.networkState === 3) fail(); });
  });

  const open = (e) => {
    /* 首屏入口是 <a href>：JS 正常时拦掉跳转、开内嵌播放层；JS 挂了则退化为直接打开视频 */
    if (e && e.preventDefault) e.preventDefault();
    if (isOpen) return;
    isOpen = true;
    lastFocus = document.activeElement;
    light.hidden = false;
    document.body.classList.add('vl-open');
    close.focus();
    /* 上次失败过就重新走一次加载，别让错误状态一直粘着 */
    if (video.error) { video.classList.remove('is-dead'); if (fallback) fallback.hidden = true; video.load(); }
    try { video.currentTime = 0; } catch { /* 元数据未就绪时忽略 */ }
    const p = video.play();
    if (p && p.catch) p.catch(() => { /* 被浏览器拦下时留给用户点播放键 */ });
  };

  const shut = () => {
    if (!isOpen) return;
    isOpen = false;
    video.pause();
    light.hidden = true;
    document.body.classList.remove('vl-open');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  };

  triggers.forEach(el => el.addEventListener('click', open));
  close.addEventListener('click', shut);
  light.addEventListener('click', e => { if (e.target === light) shut(); });

  /* 播放时只接管 Esc；翻屏键由 app.js 依据 body.vl-open 自行让路 */
  window.addEventListener('keydown', e => {
    if (!isOpen || e.key !== 'Escape') return;
    e.preventDefault();
    shut();
  });
}
