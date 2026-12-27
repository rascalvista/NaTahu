'use strict';
// Run one compositor transition per deadline. Votes and heartbeats must not
// restart the transition or stretch an already running countdown.
const Odpocet = (() => {
  function bar(el, ms, seconds, paused, grace) {
    const mode = !ms ? 'done' : paused ? 'paused' : grace ? 'grace' : 'running';
    if (el.dataset.timer === mode) return;
    el.dataset.timer = mode;
    el.style.transition = 'none';
    el.style.transform = 'scaleX(' + Math.min(1, ms / (seconds * 1000)) + ')';
    if (!ms || paused) return;
    // Commit the starting scale before setting the end point (also on webOS).
    void el.offsetWidth;
    el.style.transition = 'transform ' + Math.ceil(ms) + 'ms linear';
    el.style.transform = 'scaleX(0)';
  }
  function deadline(prev, next, end, now) {
    const target = now + next.left;
    if (!prev || prev.match !== next.match || prev.round !== next.round ||
        prev.phase !== 'ask' || next.phase !== 'ask' || prev.paused || next.paused ||
        prev.epoch !== next.epoch || (!prev.sec && !prev.grace)) return target;
    return Math.min(end, target);
  }
  return { bar, deadline };
})();
