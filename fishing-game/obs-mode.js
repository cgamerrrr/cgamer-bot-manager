'use strict';
(() => {
  const root = document.documentElement;
  const params = new URLSearchParams(window.location.search);
  if(params.get('controller')==='1')root.classList.add('scene-suspended');
  let obsMode = params.get('obs') === '1';
  const apply = () => {
    root.classList.toggle('obs-mode', obsMode);
    root.classList.toggle('obs-no-hud', params.get('hud') === '0');
    root.classList.toggle('obs-no-branding', params.get('branding') === '0');
    document.title = obsMode ? 'CGamer Fishing Overlay — OBS' : 'CGamer Fishing Overlay';
  };
  apply();
  window.addEventListener('keydown', event => {
    if (event.ctrlKey && event.shiftKey && event.code === 'KeyO') {
      event.preventDefault();
      obsMode = !obsMode;
      apply();
    }
  });
})();
