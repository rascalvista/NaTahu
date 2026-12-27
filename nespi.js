'use strict';
// Keep the display awake while a room is open. A sleeping phone drops its connection.
const Nespi = (() => {
  let wanted = false,
    lock = null,
    asking = false;
  const supported = 'wakeLock' in navigator;
  function ask() {
    if (!wanted || lock || asking || !supported || document.hidden) return;
    asking = true;
    navigator.wakeLock
      .request('screen')
      .then((l) => {
        asking = false;
        if (!wanted) return l.release();
        lock = l;
        l.addEventListener('release', () => {
          if (lock === l) {
            lock = null;
            if (wanted && !document.hidden) setTimeout(ask, 2000);
          }
        });
      })
      .catch(() => {
        asking = false;
      });
  }
  // The system releases the lock with every switch to another app.
  document.addEventListener('visibilitychange', ask);
  window.addEventListener('pageshow', ask);
  document.addEventListener('keydown', ask);
  document.addEventListener('click', ask);
  function hold(on) {
    wanted = on;
    if (on) ask();
    else if (lock) {
      const l = lock;
      lock = null;
      l.release().catch(() => {});
    }
  }
  return { hold, supported, active: () => !!lock };
})();
