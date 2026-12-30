'use strict';
// The host chooses the pool. Each phone chooses only how to display it.
const Mundo = (() => {
  const params = new URLSearchParams(location.search);
  const on = params.get('mix') === 'es';
  const suffix = on ? '?mix=es' : '';
  const key = on ? '.mundo' : '';
  const lookup = row => MundoBank.get(JSON.stringify(row.slice(1, 6)));
  const matches = (row, level) => on
    ? !!lookup(row) && (!level || Number(row[8]) === level)
    : Difficulty.matches(row, level);
  const phone = document.getElementById('duel');
  const originals = animals.slice(), grades = Difficulty.labels.slice();
  let es = false;
  function t(s) {
    return es && Object.prototype.hasOwnProperty.call(MundoUI, s) ? MundoUI[s] : s;
  }
  function question(row) {
    if (!es) return row;
    const pair = lookup(row);
    return pair ? [t(row[0])].concat(pair, [row[6], '', row[8], row[9]]) : row;
  }
  function setup(refresh) {
    if (!on || !phone) return;
    let preferred = params.get('lang');
    try { preferred = preferred || localStorage.getItem('nt.mundo.lang'); } catch (e) {}
    const bar = document.getElementById('brand');
    bar.id = 'languages';
    bar.innerHTML = '<button type="button" lang="cs" data-lang="cs">Čeština</button><button type="button" lang="es" data-lang="es">Español</button>';
    const captions = Array.from(document.querySelectorAll('#photoBox h2,#photoBox p,#photoBox label,dialog form button')).map(el => [el, el.textContent]);
    function choose(lang) {
      es = lang === 'es';
      document.documentElement.lang = lang;
      document.title = 'Na tahu! · ' + (es ? 'Quiz internacional' : 'Mezinárodní kvíz');
      originals.forEach((s, i) => { animals[i] = t(s); });
      grades.forEach((s, i) => { Difficulty.labels[i] = t(s); });
      captions.forEach(([el, s]) => { el.textContent = t(s); });
      document.getElementById('zoom').setAttribute('aria-label', es ? 'Zoom' : 'Přiblížení');
      bar.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.lang === lang)));
    }
    choose(preferred === 'es' || (!preferred && /^es/i.test(navigator.language)) ? 'es' : 'cs');
    bar.onclick = e => {
      const lang = e.target.dataset.lang;
      if (!lang || lang === document.documentElement.lang) return;
      choose(lang);
      try { localStorage.setItem('nt.mundo.lang', lang); } catch (err) {}
      history.replaceState(null, '', location.pathname + suffix + '&lang=' + lang + location.hash);
      refresh();
    };
  }
  // Manual PIN entry may start from the other edition. Rejoin before choosing a seat.
  function redirect(mixed, pin) {
    if (!!mixed === on) return false;
    location.replace(location.pathname + (mixed ? '?mix=es' : '') + '#' + pin);
    return true;
  }
  return { on, suffix, key, lookup, matches, question, t, setup, redirect, get es() { return es; } };
})();
