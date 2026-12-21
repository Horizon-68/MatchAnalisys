'use strict';
/* Match Analysis sul tablet: calendario delle partite, stesse domande del programma, risposte salvate sul tablet.
   Il pacchetto arriva dal PC come file; al ritorno si manda solo l'elenco delle modifiche (domanda, valore di partenza, nuovo valore). */
const KEY = 'cm_analisi_v1';
const $app = document.getElementById('app');
let S = load(), mid = null, ym = null, OPEN = localStorage.getItem('cm_an_open') || '';
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Memoria piena: invia subito il file al mister.'); } }
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const toast = t => { const e = h('div', {class: 'toast'}, t); document.body.append(e); setTimeout(() => e.remove(), 2800); };
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/* ------------------------------------------------------------ dati della partita */
const match = id => (S.pkg ? S.pkg.matches : []).find(m => m.match_id === id);
const edits = id => ((S.edits = S.edits || {})[id] = S.edits[id] || {});
const baseOf = (m, kind, key) => kind === 'r' ? ((m.players.find(p => p.player_id === key) || {}).rating ?? undefined) : (kind === 'a' ? m.answers : m.notes)[key];
function viewOf(m, kind) {
  const out = {...(kind === 'a' ? m.answers : m.notes)};
  for (const [k, e] of Object.entries(edits(m.match_id))) if (k[0] === kind && k[1] === ':') { const key = k.slice(2); if (e.v === null || e.v === '') delete out[key]; else out[key] = e.v; }
  return out;
}
function setEdit(m, kind, key, val) {
  const e = edits(m.match_id), k = kind + ':' + key, base = baseOf(m, kind, key);
  if (same(val, base) || (val === null && base === undefined)) delete e[k]; else e[k] = {v: val, t: new Date().toISOString()};
  persist();
}
let CACHE = null;
function ctx() {
  const m = match(mid); if (!m) return null;
  if (!CACHE || CACHE.id !== mid) { const Q = {}; for (const f of m.families) for (const b of f.branches) for (const q of b.questions) Q[q.id] = q; CACHE = {id: mid, Q}; }
  CACHE.A = viewOf(m, 'a'); CACHE.N = viewOf(m, 'n');
  return {m, Q: CACHE.Q, A: CACHE.A, N: CACHE.N};
}
const vals = (c, id) => { const v = c.A[id]; return v === undefined ? [] : Array.isArray(v) ? v : [v]; };
const tone = o => o[0] === '+' ? 'good' : o[0] === '~' ? 'mid' : o[0] === '-' ? 'bad' : '';
const label = o => /^[+~-]/.test(o) ? o.slice(1) : o;
function visible(c, q) {
  if (!q.when) return true;
  const p = c.Q[q.when[0]]; if (!p || !visible(c, p)) return false;
  return vals(c, p.id).some(v => q.when[1].includes(v));
}
function themes(c) {
  const out = {};
  for (const q of Object.values(c.Q)) {
    if (q.dyn === '@THEMES' || !visible(c, q)) continue;
    for (const a of vals(c, q.id)) {
      const th = (q.themes || {})[a] || (q.theme && /^[-~]/.test(a) ? q.theme : null); if (!th) continue;
      const t = out[th] || (out[th] = {theme: th, weight: 0, bad: 0, mid: 0});
      if (a[0] === '-') { t.weight += 2; t.bad++; } else { t.weight += 1; t.mid++; }
    }
  }
  return Object.values(out).sort((x, y) => y.weight - x.weight || x.theme.localeCompare(y.theme));
}
function optsOf(c, q) {
  if (q.dyn !== '@THEMES') return q.opts;
  const list = themes(c).map(t => t.theme);
  for (const v of vals(c, q.id)) if (!list.includes(v)) list.push(v);
  return list;
}
function progress(m) {
  const A = viewOf(m, 'a'), Q = {}; for (const f of m.families) for (const b of f.branches) for (const q of b.questions) Q[q.id] = q;
  const c = {Q, A};
  let n = 0, t = 0;
  for (const q of Object.values(Q)) if (!q.when) { t++; if (vals(c, q.id).length) n++; }
  return [n, t];
}
const nEdits = () => Object.values(S.edits || {}).reduce((a, e) => a + Object.keys(e).length, 0);
const status = m => { const [n, t] = progress(m); return S.done && S.done[m.match_id] ? 3 : n ? 2 : 1; };
const STATUS = {1: 'Da compilare', 2: 'In corso', 3: 'Completata'};

/* ------------------------------------------------------------ scambio file */
function applyPackage(text) {
  const j = JSON.parse(text);
  if (j.format !== 'calciomanager-analisi') throw new Error('Non è un pacchetto «Match Analysis».');
  const old = S.pkg;
  if (old && old.season_id !== j.season_id && nEdits() && !confirm('Questo pacchetto è di un\'altra stagione e ci sono modifiche non ancora inviate. Sostituire comunque?')) return false;
  S.pkg = j; S.edits = S.edits || {};
  for (const m of j.matches) { // le modifiche già uguali alla nuova base non servono più
    const e = S.edits[m.match_id] || {};
    for (const [k, x] of Object.entries(e)) if (same(x.v, baseOf(m, k[0], k.slice(2)))) delete e[k];
  }
  CACHE = null; mid = null; ym = null; persist(); render(); toast(j.matches.length + (j.matches.length === 1 ? ' partita caricata.' : ' partite caricate.'));
  return true;
}
window.loadText = applyPackage;    // usata dall'app unica del vice
function loadPackage() {
  const inp = h('input', {type: 'file', accept: '.json,application/json'});
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try { applyPackage(await f.text()); } catch (e) { alert('File non valido: ' + e.message); }
  };
  inp.click();
}
function results() {
  const ms = [];
  for (const m of S.pkg.matches) {
    const e = edits(m.match_id), ch = [];
    for (const [k, x] of Object.entries(e)) ch.push({kind: k[0], key: k.slice(2), was: baseOf(m, k[0], k.slice(2)) ?? null, now: x.v === '' ? null : x.v, t: x.t});
    const done = !!(S.done && S.done[m.match_id]);
    if (ch.length || done) ms.push({match_id: m.match_id, done, changes: ch});
  }
  return {format: 'calciomanager-analisi-risultati', version: 1, season_id: S.pkg.season_id, evaluator: (S.evaluator || '').trim(), exported: S.pkg.exported, saved: new Date().toISOString(), matches: ms};
}
async function send() {
  if (!(S.evaluator || '').trim()) { toast('Scrivi prima il tuo nome in alto.'); document.getElementById('ev')?.focus(); return; }
  const r = results(); if (!r.matches.length) { toast('Nessuna modifica da inviare.'); return; }
  const name = 'Risposte analisi ' + new Date().toLocaleDateString('sv-SE') + '.json';
  const blob = new Blob([JSON.stringify(r)], {type: 'application/json'}), file = new File([blob], name, {type: 'application/json'});
  if (navigator.canShare && navigator.canShare({files: [file]})) { try { await navigator.share({files: [file], title: name}); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = h('a', {href: URL.createObjectURL(blob), download: name}); document.body.append(a); a.click(); a.remove();
  toast('File salvato nella cartella Download: mandalo al mister.');
}

/* ------------------------------------------------------------ calendario */
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const dayOf = m => String(m.kickoff || '').slice(0, 10);
const short = s => String(s || '—').replace(/^(A\.?S\.?D\.?|S\.?S\.?D\.?|A\.?C\.?)\s+/i, '').slice(0, 22);
function topBar(sub) {
  const n = nEdits();
  return h('div', {class: 'top'}, h('div', {}, h('b', {}, 'Match Analysis'), h('small', {}, sub || (S.pkg ? S.pkg.season : ''))), h('span', {class: 'sp'}),
    S.pkg ? h('small', {}, n ? n + (n === 1 ? ' risposta cambiata' : ' risposte cambiate') : 'nessuna modifica') : null,
    S.pkg ? h('input', {id: 'ev', placeholder: 'Il tuo nome', value: S.evaluator || '', oninput: e => { S.evaluator = e.target.value; persist(); }}) : null,
    S.pkg ? h('button', {class: 'g', onclick: loadPackage}, 'Altro pacchetto') : null,
    S.pkg ? h('button', {disabled: !n && !Object.values(S.done || {}).some(Boolean), onclick: send}, 'Invia al mister') : null);
}
function renderCalendar() {
  if (!S.pkg) {
    $app.replaceChildren(topBar(), h('div', {class: 'body'}, h('div', {class: 'empty'}, h('h2', {}, 'Match Analysis'),
      h('p', {}, 'Carica il pacchetto «Analisi» che ti ha dato il mister (si scarica dalla pagina Tablet e file di scambio). Poi rispondi alle domande delle partite e rimandagli il file.'),
      h('button', {onclick: loadPackage}, 'Carica il pacchetto'))));
    return;
  }
  const ms = [...S.pkg.matches].sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  const months = [...new Set(ms.map(m => dayOf(m).slice(0, 7)).filter(Boolean))];
  if (!ym || !months.includes(ym)) {
    const today = new Date().toISOString().slice(0, 10);
    const todo = [...ms].reverse().find(m => dayOf(m) <= today && status(m) < 3) || ms[ms.length - 1];
    ym = todo ? dayOf(todo).slice(0, 7) : months[0];
  }
  const [Y, Mo] = ym.split('-').map(Number), i = months.indexOf(ym);
  const first = new Date(Y, Mo - 1, 1), lead = (first.getDay() + 6) % 7, days = new Date(Y, Mo, 0).getDate(), today = new Date().toLocaleDateString('sv-SE');
  const cells = [...['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].map(d => h('div', {class: 'dow'}, d))];
  for (let k = 0; k < lead; k++) cells.push(h('div', {class: 'day off'}));
  const inMonth = ms.filter(m => dayOf(m).startsWith(ym));
  for (let d = 1; d <= days; d++) {
    const key = ym + '-' + String(d).padStart(2, '0');
    cells.push(h('div', {class: 'day' + (key === today ? ' today' : '')}, d, inMonth.filter(m => dayOf(m) === key).map(m =>
      h('button', {class: 'm s' + status(m), onclick: () => { mid = m.match_id; render(); }}, short(m.opponent)))));
  }
  const list = inMonth.map(m => {
    const [n, t] = progress(m), d = new Date(dayOf(m) + 'T12:00:00'), sc = m.gf !== null && m.gf !== undefined && m.ga !== null && m.ga !== undefined ? m.gf + '–' + m.ga : '';
    return h('button', {class: 'mcard', onclick: () => { mid = m.match_id; render(); }},
      h('span', {class: 'd'}, d.toLocaleDateString('it-IT', {weekday: 'short'}), h('b', {}, d.getDate())),
      h('span', {class: 't'}, 'contro ' + (m.opponent || '—'), h('small', {}, [sc, m.module ? 'modulo ' + m.module : '', n + ' di ' + t + ' domande'].filter(Boolean).join(' · '))),
      h('span', {class: 'chip s' + status(m)}, STATUS[status(m)]));
  });
  $app.replaceChildren(topBar(), h('div', {class: 'body'},
    h('div', {class: 'cal-h'}, h('button', {disabled: i <= 0, onclick: () => { ym = months[i - 1]; render(); }}, '‹'), h('h2', {}, MESI[Mo - 1] + ' ' + Y),
      h('button', {disabled: i >= months.length - 1, onclick: () => { ym = months[i + 1]; render(); }}, '›')),
    h('div', {class: 'grid'}, cells),
    h('div', {class: 'legend'}, h('span', {}, h('i', {style: 'background:#ff9f0a'}), 'da compilare'), h('span', {}, h('i', {style: 'background:#0a84ff'}), 'in corso'), h('span', {}, h('i', {style: 'background:#34c759'}), 'completata')),
    list.length ? list : h('p', {class: 'note-info'}, 'Nessuna partita in questo mese.')));
}

/* ------------------------------------------------------------ partita */
const tc = s => String(s || '').toLowerCase().replace(/(^|[\s'])\S/g, c => c.toUpperCase());
function choose(c, q, o) {
  const cur = vals(c, q.id);
  let next;
  if (q.many) {
    next = cur.includes(o) ? cur.filter(x => x !== o) : [...cur, o];
    if (q.dyn === '@THEMES' && next.length > 3) { toast('Al massimo tre priorità.'); return; }
    if (!next.length) next = null;
  } else next = cur[0] === o ? null : o;
  setEdit(c.m, 'a', q.id, next);
  const c2 = ctx();   // le domande figlie che spariscono perdono la risposta
  for (const k of Object.values(c2.Q)) if (k.when && !visible(c2, k) && c2.A[k.id] !== undefined) setEdit(c2.m, 'a', k.id, null);
  return true;
}
function noteEl(c, key, ph) {
  const t = h('textarea', {class: 'note', placeholder: ph, value: c.N[key] || ''});
  t.oninput = () => { setEdit(c.m, 'n', key, t.value.trim() ? t.value : null); refreshTop(); };
  return t;
}
const noteOpen = new Set();
function qEl(c, q, fam, redraw) {
  const opts = optsOf(c, q), sel = vals(c, q.id), sug = c.m.suggest[q.id];
  const scale = opts.length && opts.every(o => /^\d$/.test(o));
  const box = h('div', {class: 'q'});
  const tag = sug && !sel.length && opts.includes(sug) ? h('span', {class: 'tag'}, 'proposta dai dati') : null;
  box.append(h('div', {class: 'qt'}, q.text, tag));
  if (q.hint) box.append(h('div', {class: 'qh'}, q.hint));
  const row = h('div', {class: 'opts'});
  if (!opts.length) row.append(h('span', {class: 'qh'}, q.dyn === '@THEMES' ? 'Le proposte compaiono man mano che rispondi alle altre domande.' : 'Nessun dato per questa partita.'));
  for (const o of opts) {
    const on = sel.includes(o);
    row.append(h('button', {type: 'button', class: 'opt' + (scale ? ' sc' : '') + (on ? ' on ' + tone(o) : '') + (!on && !sel.length && o === sug ? ' sug' : ''), onclick: () => { if (choose(c, q, o)) redraw(); }}, label(o)));
  }
  box.append(row);
  const key = q.id;
  if (c.N[key] || noteOpen.has(key)) box.append(noteEl(c, key, 'Nota (facoltativa)'));
  else box.append(h('button', {type: 'button', class: 'nb', onclick: () => { noteOpen.add(key); redraw(); }}, '+ nota'));
  return box;
}
function famEl(c, f, redraw) {
  let n = 0, t = 0;
  for (const b of f.branches) for (const q of b.questions) if (!q.when) { t++; if (vals(c, q.id).length) n++; }
  const open = OPEN === f.id, pct = t ? Math.round(n / t * 100) : 0;
  const box = h('section', {class: 'fam' + (open ? ' open' : '')},
    h('button', {type: 'button', class: 'fam-h', onclick: () => { OPEN = open ? '' : f.id; localStorage.setItem('cm_an_open', OPEN); redraw(); }},
      h('span', {class: 'dot', style: 'background:' + f.color}), h('span', {class: 't'}, f.title, h('small', {}, f.sub)),
      h('span', {class: 'p'}, h('span', {class: 'mini'}, h('i', {style: 'width:' + pct + '%;background:' + f.color})), n + '/' + t), h('span', {class: 'chev'}, '›')));
  if (!open) return box;
  const body = h('div', {class: 'fam-b'}), fc = c.m.facts[f.id] || [];
  const pend = f.branches.flatMap(b => b.questions).filter(q => c.m.suggest[q.id] && !vals(c, q.id).length && visible(c, q) && q.opts.includes(c.m.suggest[q.id]));
  if (fc.length || pend.length) body.append(h('div', {class: 'facts'}, h('div', {class: 'lab'}, 'Dai dati della gara'), fc.map(x => h('div', {}, x)),
    pend.length ? h('button', {type: 'button', class: 'acc', onclick: () => { for (const q of pend) setEdit(c.m, 'a', q.id, q.many ? [c.m.suggest[q.id]] : c.m.suggest[q.id]); toast(pend.length === 1 ? 'Una proposta confermata' : pend.length + ' proposte confermate'); redraw(); }}, pend.length === 1 ? 'Conferma la proposta' : 'Conferma le ' + pend.length + ' proposte') : null));
  for (const b of f.branches) {
    const br = h('div', {class: 'br'}, f.branches.length > 1 ? h('div', {class: 'br-t'}, b.title) : null), kids = {};
    for (const q of b.questions) if (q.when) (kids[q.when[0]] = kids[q.when[0]] || []).push(q);
    const draw = (q, into) => {
      if (!visible(c, q)) return;
      into.append(qEl(c, q, f, redraw));
      const k = (kids[q.id] || []).filter(x => visible(c, x));
      if (k.length) { const s = h('div', {class: 'sub'}); k.forEach(x => draw(x, s)); into.append(s); }
    };
    b.questions.filter(q => !q.when || !b.questions.some(x => x.id === q.when[0])).forEach(q => draw(q, br));
    body.append(br);
  }
  body.append(h('div', {class: 'fam-note'}, h('label', {}, 'Note generali · ' + f.title), noteEl(c, 'fam:' + f.id, 'Quello che le domande non dicono: momenti, minuti, giocatori…')));
  box.append(body);
  return box;
}
function matchBar() {
  const n = nEdits();
  return h('div', {class: 'top'}, h('button', {class: 'g', onclick: () => { mid = null; render(); }}, '‹ Calendario'), h('div', {}, h('b', {}, 'Match Analysis'), h('small', {}, mtitle())), h('span', {class: 'sp'}),
    h('small', {}, n ? n + (n === 1 ? ' risposta cambiata' : ' risposte cambiate') : 'nessuna modifica'),
    h('input', {id: 'ev', placeholder: 'Il tuo nome', value: S.evaluator || '', oninput: e => { S.evaluator = e.target.value; persist(); }}),
    h('button', {disabled: !n && !Object.values(S.done || {}).some(Boolean), onclick: send}, 'Invia al mister'));
}
const fmtR = v => v === null || v === undefined ? '—' : ('%g'.replace('%g', v)).replace('.', ',');
function ratingOf(m, pid) { const e = edits(m.match_id)['r:' + pid]; return e ? e.v : (baseOf(m, 'r', pid) ?? null); }
function votesEl(c, redraw) {
  const m = c.m, open = OPEN === 'VOTI', used = m.players.filter(p => p.starter || (p.minutes || 0) > 0);
  const n = used.filter(p => ratingOf(m, p.player_id) !== null).length;
  const box = h('section', {class: 'fam' + (open ? ' open' : '')},
    h('button', {type: 'button', class: 'fam-h', onclick: () => { OPEN = open ? '' : 'VOTI'; localStorage.setItem('cm_an_open', OPEN); redraw(); }},
      h('span', {class: 'dot', style: 'background:#ff9f0a'}), h('span', {class: 't'}, 'Voti e note dei giocatori', h('small', {}, 'Voto da 1 a 10 (anche mezzi punti) e una nota per chi ha giocato.')),
      h('span', {class: 'p'}, n + '/' + used.length), h('span', {class: 'chev'}, '›')));
  if (!open) return box;
  const body = h('div', {class: 'fam-b'});
  for (const p of used) {
    const v = ratingOf(m, p.player_id), key = 'q.' + p.player_id;
    const set = nv => { setEdit(m, 'r', p.player_id, nv); refreshTop(); redraw(); };
    body.append(h('div', {class: 'prow'},
      h('span', {class: 'pn'}, p.n ?? '·'), h('span', {class: 'pt'}, p.name, h('small', {}, [p.short, p.minutes ? p.minutes + '’' : ''].filter(Boolean).join(' · '))),
      h('span', {class: 'step'}, h('button', {type: 'button', onclick: () => set(v === null ? 5.5 : Math.max(1, v - 0.5))}, '−'),
        h('button', {type: 'button', class: 'val', onclick: () => set(null)}, fmtR(v)), h('button', {type: 'button', onclick: () => set(v === null ? 6 : Math.min(10, v + 0.5))}, '+')),
      c.N[key] || noteOpen.has(key) ? null : h('button', {type: 'button', class: 'nb', onclick: () => { noteOpen.add(key); redraw(); }}, '+ nota')));
    if (c.N[key] || noteOpen.has(key)) body.append(noteEl(c, key, 'Nota su ' + p.name));
  }
  box.append(body); return box;
}
function refreshTop() { const t = document.querySelector('.top'); if (t) t.replaceWith(mid ? matchBar() : topBar()); }
function mtitle() { const m = match(mid); return m ? 'contro ' + (m.opponent || '—') : ''; }
function renderMatch() {
  const c = ctx(); if (!c) { mid = null; renderCalendar(); return; }
  const {m} = c, y = document.querySelector('.body')?.scrollTop || 0;
  const redraw = () => { const keep = document.querySelector('.body')?.scrollTop || 0; renderMatch(); const b = document.querySelector('.body'); if (b) b.scrollTop = keep; };
  const [n, t] = progress(m), pct = t ? Math.round(n / t * 100) : 0;
  const score = m.gf !== null && m.gf !== undefined && m.ga !== null && m.ga !== undefined ? ' · ' + m.gf + '–' + m.ga : '';
  const starters = m.players.filter(p => p.starter);
  const done = h('input', {type: 'checkbox'}); done.checked = !!(S.done && S.done[m.match_id]);
  done.onchange = () => { S.done = S.done || {}; if (done.checked) S.done[m.match_id] = true; else delete S.done[m.match_id]; persist(); refreshTop(); };
  const th = themes(c), pr = vals(c, 'g4.priorita');
  const themesBox = h('div', {class: 'themes'}, h('h2', {}, 'Temi per l’allenamento'), h('p', {}, th.length ? 'Nascono dalle risposte «a metà» e «da migliorare». Rosso = da migliorare, arancio = a tratti.' : 'Compariranno qui man mano che rispondi.'),
    th.slice(0, 12).map(x => h('div', {class: 'th'}, h('span', {class: 'w'}, [...Array(Math.min(x.bad, 4))].map(() => h('i', {class: 'b'})), [...Array(Math.min(x.mid, 4))].map(() => h('i', {class: 'm'}))), x.theme, pr.includes(x.theme) ? h('span', {class: 'pr'}, 'priorità') : null)));
  const bar = matchBar();
  const body = h('div', {class: 'body'},
    h('div', {class: 'mtop'}, h('h1', {}, 'Match Analysis'), h('div', {class: 's'}, ['contro ' + (m.opponent || '—') + score, m.module ? 'modulo ' + m.module : '', String(m.kickoff || '').slice(0, 10).split('-').reverse().join('/')].filter(Boolean).join(' · ')),
      starters.length ? h('div', {class: 'line'}, starters.map(p => h('span', {class: 'pill'}, p.short ? h('b', {}, p.short) : null, p.name))) : null,
      m.subs.length ? h('div', {class: 'line'}, m.subs.map(s => h('span', {class: 'pill'}, h('b', {}, (s.minute ?? '') + "'"), tc(s.in) + ' per ' + tc(s.out)))) : null,
      h('div', {class: 'bar'}, h('div', {class: 'prog'}, h('i', {style: 'width:' + pct + '%'})), h('span', {class: 'n'}, n + ' di ' + t + ' domande'), h('label', {}, done, 'Ho finito questa partita'))),
    m.families.length ? m.families.map(f => famEl(c, f, redraw)) : h('div', {class: 'empty'}, 'Nessuna famiglia di analisi attiva per questa partita.'), votesEl(c, redraw), themesBox);
  $app.replaceChildren(bar, body); body.scrollTop = y;
}
function render() { if (mid) renderMatch(); else renderCalendar(); }
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
