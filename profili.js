'use strict';
const KEY = 'cm_profili_v1';
const $app = document.getElementById('app');
let P = load(), cur = null, tab = 'profilo', q = '';
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { alert('Memoria piena: invia subito il file al mister.'); } }
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else e.setAttribute(k, v);
  }
  for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const toast = t => { const e = h('div', {class: 'toast'}, t); document.body.append(e); setTimeout(() => e.remove(), 2600); };
const clone = o => JSON.parse(JSON.stringify(o));
const KEYS = ['first_name', 'last_name', 'display_code', 'birth_date', 'notes', 'foot_dx', 'foot_sx'];

/* ---- dati ---- */
const base = pid => P.pkg.players.find(p => p.player_id === pid);
const get = pid => (P.work && P.work[pid]) || base(pid);
function edit(pid) { P.work = P.work || {}; if (!P.work[pid]) P.work[pid] = clone(base(pid)); return P.work[pid]; }
const norm = v => v === '' || v === undefined ? null : v;
const rkey = r => [r.position, r.family, r.focus, r.ability].join('|');
function diff(pid) {
  const w = P.work && P.work[pid]; if (!w) return null;
  const b = base(pid), d = {};
  const prof = {}; for (const k of KEYS) if (norm(w[k]) !== norm(b[k]) && !(k.startsWith('foot') && (w[k] || 0) === (b[k] || 0))) prof[k] = w[k] === '' ? null : w[k];
  if (Object.keys(prof).length) d.profile = prof;
  if ([...w.roles.map(rkey)].sort().join() !== [...b.roles.map(rkey)].sort().join()) d.roles = w.roles;
  if (JSON.stringify(Object.entries(w.traits).sort()) !== JSON.stringify(Object.entries(b.traits).sort())) d.traits = w.traits;
  return Object.keys(d).length ? d : null;
}
const nChanged = () => P.pkg ? P.pkg.players.filter(p => diff(p.player_id)).length : 0;

/* ---- scambio file ---- */
function results() {
  return {format: 'calciomanager-profili-risultati', version: 1, season_id: P.pkg.season_id, evaluator: (P.evaluator || '').trim(),
    observed_on: new Date().toLocaleDateString('sv-SE'), exported: new Date().toISOString(),
    players: P.pkg.players.map(p => { const d = diff(p.player_id); return d ? {player_id: p.player_id, name: p.last_name + ' ' + p.first_name, ...d} : null; }).filter(Boolean)};
}
async function send() {
  if (!(P.evaluator || '').trim()) { toast('Scrivi prima il tuo nome in alto.'); document.getElementById('ev')?.focus(); return; }
  const r = results(); if (!r.players.length) { toast('Nessuna modifica da inviare.'); return; }
  const name = 'Schede giocatori modificate ' + r.observed_on + '.json';
  const blob = new Blob([JSON.stringify(r)], {type: 'application/json'});
  const file = new File([blob], name, {type: 'application/json'});
  if (navigator.canShare && navigator.canShare({files: [file]})) { try { await navigator.share({files: [file], title: name}); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = h('a', {href: URL.createObjectURL(blob), download: name}); document.body.append(a); a.click(); a.remove();
  toast('File salvato nella cartella Download: mandalo al mister.');
}
function loadPackage() {
  const inp = h('input', {type: 'file', accept: '.json,application/json'});
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.format !== 'calciomanager-profili') throw new Error('Non è un pacchetto «Schede giocatori».');
      if (P.pkg && nChanged() && !confirm('Ci sono modifiche non ancora inviate. Sostituire comunque il pacchetto?')) return;
      P = {pkg: j, work: {}, evaluator: P.evaluator || ''}; cur = null; save(); render();
    } catch (e) { alert('File non valido: ' + e.message); }
  };
  inp.click();
}

/* ---- componenti ---- */
function dots(val, on, was) {
  const bs = [1, 2, 3, 4, 5].map(i => h('button', {type: 'button', onclick: () => { const v = val === i ? 0 : i; on(v); }}));
  bs.forEach((b, j) => { b.classList.toggle('on', j < (val || 0)); });
  return h('div', {class: 'dots'}, bs);
}
const ini = p => ((p.first_name || '')[0] || '') + ((p.last_name || '')[0] || '');

/* ---- schermate ---- */
function render() {
  if (!P.pkg) {
    $app.replaceChildren(h('div', {class: 'empty'}, h('h2', {}, 'Schede giocatori'),
      h('p', {}, 'Carica il pacchetto «Schede giocatori» che ti ha dato il mister (si scarica dalla pagina Squadra del programma). Poi correggi profilo, ruoli e caratteristiche e rimandagli il file.'),
      h('button', {onclick: loadPackage}, 'Carica il pacchetto')));
    return;
  }
  const n = nChanged();
  const ev = h('input', {id: 'ev', placeholder: 'Il tuo nome', value: P.evaluator || '', oninput: e => { P.evaluator = e.target.value; save(); }});
  const top = h('div', {class: 'top'}, h('div', {}, h('b', {}, 'Schede giocatori'), h('br'), h('small', {}, P.pkg.season)), h('small', {}, n ? n + ' giocatori modificati' : 'nessuna modifica'),
    ev, h('button', {class: 'g', onclick: loadPackage}, 'Altro pacchetto'), h('button', {disabled: !n, onclick: send}, 'Invia al mister'));
  const ps = P.pkg.players.filter(p => (p.last_name + ' ' + p.first_name).toLowerCase().includes(q.toLowerCase()));
  const list = h('div', {class: 'list'}, h('input', {type: 'search', placeholder: 'Cerca', value: q, oninput: e => { q = e.target.value; renderRows(); }}), h('div', {class: 'rows', id: 'rows'}));
  $app.replaceChildren(top, h('div', {class: 'main'}, list, h('div', {class: 'det', id: 'det'})));
  renderRows(); renderDet();
}
function renderRows() {
  const rows = document.getElementById('rows'); if (!rows) return;
  const ps = P.pkg.players.filter(p => (p.last_name + ' ' + p.first_name).toLowerCase().includes(q.toLowerCase()));
  rows.replaceChildren(...ps.map(p0 => { const p = get(p0.player_id); return h('button', {class: 'pr' + (cur === p0.player_id ? ' on' : ''), onclick: () => { cur = p0.player_id; renderRows(); renderDet(); }},
    h('span', {class: 'av'}, ini(p)), h('span', {}, p.last_name + ' ' + p.first_name, h('small', {}, p.roles.slice(0, 3).map(r => r.position).join(' · ') || 'ruoli da indicare')), diff(p0.player_id) ? h('i', {class: 'mod'}) : null); }));
}
function refreshTop() { const t = document.querySelector('.top'); if (!t) return; const n = nChanged(); t.children[1].textContent = n ? n + ' giocatori modificati' : 'nessuna modifica'; t.querySelectorAll('button')[1].disabled = !n; }
function touch() { save(); renderRows(); refreshTop(); }
function renderDet() {
  const el = document.getElementById('det'); if (!el) return;
  if (!cur) { el.replaceChildren(h('div', {class: 'empty'}, 'Scegli un giocatore dall\'elenco.')); return; }
  const p = get(cur);
  const tabs = [['profilo', 'Profilo'], ['ruoli', 'Ruoli'], ['caratt', 'Caratteristiche']];
  el.replaceChildren(h('h2', {}, p.last_name + ' ' + p.first_name),
    h('div', {class: 'tabs'}, tabs.map(([k, l]) => h('button', {class: tab === k ? 'on' : '', onclick: () => { tab = k; renderDet(); }}, l))),
    {profilo, ruoli, caratt}[tab]());
}

function profilo() {
  const pid = cur, p = get(pid);
  const f = (lab, key, type) => h('label', {}, lab, h('input', {type: type || 'text', value: p[key] || '', oninput: e => { edit(pid)[key] = e.target.value; touch(); }, onchange: renderDet}));
  const foot = (key, lab) => { const row = h('div', {class: 'frow'}, h('span', {}, lab)); const paint = () => { row.querySelector('.dots')?.remove(); row.append(dots(get(pid)[key] || 0, v => { edit(pid)[key] = v; touch(); paint(); })); }; paint(); return row; };
  const notes = h('textarea', {rows: 3, placeholder: 'Solo note tecniche, niente informazioni sanitarie.'}); notes.value = p.notes || ''; notes.oninput = () => { edit(pid).notes = notes.value; touch(); };
  return h('div', {}, h('div', {class: 'box'}, h('div', {class: 'grid'}, f('Nome', 'first_name'), f('Cognome', 'last_name'), f('Data di nascita', 'birth_date', 'date'), f('Sigla', 'display_code'))),
    h('div', {class: 'box'}, h('h4', {style: 'margin-top:0'}, 'Piede · da 1 a 5 pallini, tocca di nuovo l\'ultimo per azzerare'), foot('foot_dx', 'Destro'), foot('foot_sx', 'Sinistro')),
    h('div', {class: 'box'}, h('h4', {style: 'margin-top:0'}, 'Note tecniche'), notes));
}

function ruoli() {
  const pid = cur, cat = P.pkg.catalog, p = get(pid);
  const fam = pos => cat.roles[pos] || [];
  const sel = (opts, v, on) => { const s = h('select', {onchange: e => on(e.target.value)}, opts.map(([k, l]) => h('option', {value: k}, l))); s.value = v; return s; };
  const used = new Set(p.roles.map(r => r.position));
  const rows = [...p.roles].sort((a, b) => b.ability - a.ability).map(r => {
    const f = fam(r.position).find(x => x.code === r.family) || fam(r.position)[0] || {focus: []};
    const posName = (cat.positions.find(x => x.code === r.position) || {}).name || r.position;
    return h('div', {class: 'role'}, h('b', {}, r.position + ' · ' + posName),
      sel(fam(r.position).map(x => [x.code, x.name]), r.family, v => { const w = edit(pid).roles.find(x => x.position === r.position); w.family = v; w.focus = (fam(r.position).find(x => x.code === v).focus || [])[0]; touch(); renderDet(); }),
      sel(f.focus.map(c => [c, cat.focuses[c] || c]), r.focus, v => { edit(pid).roles.find(x => x.position === r.position).focus = v; touch(); }),
      dots(r.ability, v => { if (!v) return; edit(pid).roles.find(x => x.position === r.position).ability = v; touch(); renderDet(); }),
      h('button', {class: 'x', onclick: () => { const w = edit(pid); w.roles = w.roles.filter(x => x.position !== r.position); touch(); renderDet(); }}, '✕'));
  });
  const addSel = sel([['', 'Aggiungi posizione…'], ...cat.positions.filter(x => !used.has(x.code)).map(x => [x.code, x.code + ' · ' + x.name])], '', v => {
    if (!v) return; const f = fam(v)[0]; edit(pid).roles.push({position: v, family: f.code, focus: f.focus[0], ability: 3}); touch(); renderDet(); });
  return h('div', {}, h('div', {class: 'box'}, rows.length ? rows : h('p', {class: 'note'}, 'Nessun ruolo assegnato.'),
      (p.pending_positions || []).length ? h('p', {class: 'note'}, 'Posizioni importate ancora da qualificare: ' + p.pending_positions.join(', ') + '. Aggiungile qui con funzione e voto.') : null, addSel),
    h('p', {class: 'note'}, 'Il voto (pallini) è la competenza nel ruolo. La funzione indica come lo interpreta, la sfumatura se è più difensivo o offensivo.'));
}

function caratt() {
  const pid = cur, p = get(pid), b = base(pid), ev = P.pkg.evaluation;
  const isGk = p.roles.some(r => r.position === 'POR') || (p.pending_positions || []).includes('POR');
  const dom = code => h('div', {class: 'box'}, h('h4', {style: 'margin-top:0'}, ev.domains[code]), ev.traits.filter(t => t.domain === code).map(t =>
    h('div', {class: 'trait'}, h('span', {}, t.name), dots(get(pid).traits[t.code] || 0, v => { const w = edit(pid); if (v) w.traits[t.code] = v; else delete w.traits[t.code]; touch(); renderDet(); }))));
  return h('div', {}, h('p', {class: 'note'}, (b.traits_on ? 'Ultima valutazione nel programma: ' + b.traits_on + '. ' : 'Nessuna valutazione nel programma. ') + 'Da 1 (iniziale) a 5 (eccellente). Valuta solo quello che hai osservato; le modifiche arrivano al mister come nuova valutazione col tuo nome.'),
    ['TEC', 'TAT', 'COG', 'MOT'].map(dom), isGk ? dom('POR') : h('details', {}, h('summary', {class: 'note', style: 'padding:6px 2px;cursor:pointer'}, 'Caratteristiche del portiere'), dom('POR')));
}

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
