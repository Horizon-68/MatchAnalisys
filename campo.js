'use strict';
/* Mezzi campi delle contrapposizioni: regole comuni al computer (Allenamenti › Gruppi) e al tablet (app Gruppi).
   Un modulo è {code, slots: [{n, label, x, y}]} con il portiere in basso; un giocatore è {gk, can: [ruoli in ordine], foot}. */
window.Campo = (function () {
  const SIG = {POR: 'P', DC: 'DC', TD: 'T', TS: "T'", CDC: 'M', CC: 'MA', COC: 'TQ', ED: 'EA', ES: "EA'", AD: 'EA', AS: "EA'", ATT: 'AC'};
  const DEPT = {DC: ['DIF'], TD: ['DIF'], TS: ['DIF'], CDC: ['CEN'], CC: ['CEN'], COC: ['CEN'], ATT: ['ATT'], AD: ['ATT'], AS: ['ATT']};
  const KIN = {ED: ['AD'], AD: ['ED'], ES: ['AS'], AS: ['ES'], CDC: ['CC'], CC: ['CDC', 'COC'], COC: ['CC', 'CDC'], TD: ['TS', 'DC'], TS: ['TD', 'DC'], DC: ['TD', 'TS'], ATT: ['ED', 'ES', 'COC']};
  /* negli schemi a tre e a cinque gli esterni a tutta fascia stanno a centrocampo: li può fare anche un esterno */
  const wide = s => (s.label === 'TD' || s.label === 'TS') && s.y < .6;
  const depts = s => wide(s) ? ['DIF', 'CEN'] : s.label === 'ED' || s.label === 'ES' ? (s.y < .3 ? ['ATT'] : ['CEN', 'ATT']) : DEPT[s.label] || [];
  const slots = (mod, ds, keeper) => mod.slots.filter(s => s.label === 'POR' ? keeper : depts(s).some(d => ds.includes(d)));
  /* quanto un giocatore è adatto a un posto: ruolo principale, ruoli secondari, ruolo vicino, piede per il lato (più basso = meglio) */
  function fit(p, s) {
    if (s.label === 'POR' || p.gk) return s.label === 'POR' && p.gk ? 0 : 60;
    const can = p.can || [], n = can.indexOf(s.label), near = can.length ? (KIN[can[0]] || []).indexOf(s.label) : -1;
    const side = ['DC', 'CC', 'CDC', 'COC'].includes(s.label) && Math.abs(s.x - .5) > .05 ? (s.x > .5 ? -1 : 1) * Math.sign(p.foot || 0) * .4 : 0;
    if (n < 0 && wide(s) && (s.label === 'TD' ? ['ED', 'AD'] : ['ES', 'AS']).includes(can[0])) return 1.2;
    return (n === 0 ? 0 : n > 0 ? 2 + n : near >= 0 ? 7 + near : 14) + side;
  }
  /* ids nei posti: chi ha già un posto valido ci resta, gli altri vanno nel più adatto. Completa 'pos' e ritorna Map(posto → ids) */
  function place(ids, sl, pos, P) {
    const at = new Map(sl.map(s => [s.n, []])), todo = [];
    for (const i of ids) if (at.has(pos[i])) at.get(pos[i]).push(i); else todo.push(i);
    if (!sl.length) return at;
    const best = i => Math.min(...sl.map(s => fit(P(i), s)));
    todo.sort((x, y) => best(x) - best(y));
    for (const i of todo) {
      const s = sl.reduce((a, b) => fit(P(i), b) + 1.5 * at.get(b.n).length < fit(P(i), a) + 1.5 * at.get(a.n).length ? b : a);
      at.get(s.n).push(i); pos[i] = s.n;
    }
    /* un posto vuoto si copre con chi è in più altrove, solo fra quelli messi adesso */
    for (const s of sl) if (!at.get(s.n).length) {
      const c = todo.filter(i => at.get(pos[i]).length > 1 && fit(P(i), s) < 14).sort((x, y) => fit(P(x), s) - fit(P(y), s))[0];
      if (c) { const o = at.get(pos[c]); o.splice(o.indexOf(c), 1); at.get(s.n).push(c); pos[c] = s.n; }
    }
    return at;
  }
  /* posto del modulo → punto sul mezzo campo: con la porta in alto la destra della squadra è a sinistra di chi guarda */
  function point(s, top) { const d = Math.min(1, Math.max(0, (.93 - s.y) / .80)); return {x: top ? .92 - .84 * s.x : .08 + .84 * s.x, y: top ? d : 1 - d}; }
  /* altezza del campo: si allunga se le colonne di nomi si toccherebbero */
  function height(pts, row, base) {
    let H = base;
    for (const p of pts) for (const q of pts) if (p !== q && Math.abs(p.x - q.x) < .17 && Math.abs(p.y - q.y) > .04) H = Math.max(H, ((Math.max(p.ids.length, 1) + Math.max(q.ids.length, 1)) * row / 2 + 8) / Math.abs(p.y - q.y));
    return Math.min(Math.max(H, ...pts.map(p => p.ids.length * row + 24)), 900);
  }
  function nearest(area, x, y) {
    let best = null, d = 1e9;
    for (const e of area.querySelectorAll('[data-slot]')) { const r = e.getBoundingClientRect(), q = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); if (q < d) { d = q; best = e; } }
    return best;
  }
  const LINES = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="st" d="M0 0H100V16.6H0zM0 33.3H100V50H0zM0 66.6H100V83.3H0z"/><g class="ln"><path d="M20.4 0V31H79.6V0M36.5 0V11H63.5V0M39 31A13.4 17 0 0 0 61 31M36.5 100A13.5 17 0 0 1 63.5 100M0 4A2 4 0 0 0 2 0M98 0A2 4 0 0 0 100 4"/></g></svg>';
  return {SIG, slots, fit, place, point, height, nearest, LINES};
})();
