/* ==========================================================================
   Lark's opening: a dark screen, a glow, then Lark says hello.
   Plays from the Home button, and when the page loads in Filming mode.
   Tap or press any key to skip.
   ========================================================================== */
(function (window, document) {
  'use strict';
  let box = null;
  let timer = 0;

  function close() {
    if (!box) return;
    clearTimeout(timer);
    const old = box;
    box = null;
    document.removeEventListener('keydown', close);
    old.classList.add('is-leaving');
    setTimeout(() => old.remove(), 700);
  }

  function play() {
    if (box) return;
    const hour = new Date().getHours();
    const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const app = window.CreatorApp || window.App;
    const who = String((app && app.state && app.state.settings && app.state.settings.ownerName) || '').trim();
    box = document.createElement('div');
    box.className = 'opening';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Opening. Tap to skip.');
    box.innerHTML = '<div class="opening-glow" aria-hidden="true"></div><img src="img/larkyay.webp" alt="" class="opening-lark"><p class="opening-hello"></p><p class="opening-line">Wings out. Let\'s fly.</p>';
    box.querySelector('.opening-hello').textContent = who ? `${hello}, ${who}` : hello;
    box.addEventListener('click', close);
    document.body.appendChild(box);
    document.addEventListener('keydown', close);
    window.scrollTo(0, 0);
    timer = setTimeout(close, 5200);
  }

  window.LarkOpening = { play, close };
})(window, document);
