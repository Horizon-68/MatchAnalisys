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

/* ---- Ruoli: stessa interfaccia della versione desktop (campo, funzione con mappa, focus, competenza) ---- */
const RS = {pid: null, pos: null, fam: null, focus: null, ability: 3};
function heatmap(position, family, focusCode) {
  const d = P.pkg.catalog.positions.find(x => x.code === position);
  const advance = focusCode === 'ATT' ? .24 : focusCode === 'COS' ? .14 : focusCode === 'SUP' ? .12 : focusCode === 'BIL' ? .07 : 0;
  const dx = position.endsWith('S') ? -.06 : position.endsWith('D') ? .06 : 0;
  const c = [[d.x, d.y, 1]];
  if (['INV', 'FAL'].includes(family)) c.push([.5, Math.max(.16, d.y - advance), .85]);
  else if (['MEZ', 'BRA', 'EST', 'TOF', 'ALA', 'MEL'].includes(family)) c.push([Math.min(.89, Math.max(.11, d.x + dx * 2)), Math.max(.13, d.y - advance), .8]);
  else if (['F9', 'REG', 'COS', 'ORG', 'PCO'].includes(family)) c.push([.5, Math.min(.86, d.y + .12), .8]);
  else c.push([d.x, Math.max(.12, d.y - advance), .8]);
  if (['DIF', 'REC', 'AGG'].includes(focusCode)) c.push([d.x, Math.min(.88, d.y + .11), .65]);
  const el = c.map(([x, y, w], k) => `<ellipse cx="${(x * 100).toFixed(1)}" cy="${(y * 100).toFixed(1)}" rx="${k ? 24 : 19}" ry="${k ? 21 : 26}" fill="#ffd356" opacity="${(w * .64).toFixed(2)}"/>`).join('');
  const box = h('span'); box.innerHTML = `<svg class="hm" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="100" rx="5" fill="#2c7a52"/><path d="M5 5H95V95H5Z M5 50H95 M36 5V17H64V5 M36 95V83H64V95" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width=".6"/><g style="filter:blur(8px)">${el}</g><g>${el}</g></svg>`;
  return box.firstChild;
}
function rolePick(code) {
  RS.pos = code; const r = get(cur).roles.find(x => x.position === code);
  if (r) { RS.fam = r.family; RS.focus = r.focus; RS.ability = r.ability; } else { RS.fam = null; RS.focus = null; RS.ability = 3; }
  renderDet();
}
function roleApply() {
  if (!RS.pos || !RS.fam || !RS.focus) { renderDet(); return; }
  const w = edit(cur); w.roles = w.roles.filter(r => r.position !== RS.pos); w.roles.push({position: RS.pos, family: RS.fam, focus: RS.focus, ability: RS.ability || 3});
  w.pending_positions = (w.pending_positions || []).filter(c => c !== RS.pos);
  touch(); renderDet();
}
function ruoli() {
  if (RS.pid !== cur) { RS.pid = cur; RS.pos = RS.fam = RS.focus = null; RS.ability = 3; }
  const cat = P.pkg.catalog, p = get(cur), has = c => p.roles.find(r => r.position === c), pend = c => (p.pending_positions || []).includes(c);
  const pitch = h('div', {class: 'pitch'}, cat.positions.map(x => { const r = has(x.code);
    return h('button', {type: 'button', class: 'pos' + (r ? ' has' : pend(x.code) ? ' pend' : '') + (RS.pos === x.code ? ' sel' : ''), style: `left:${x.x * 100}%;top:${x.y * 100}%`, onclick: () => rolePick(x.code)}, x.code, r ? h('i', {}, r.ability) : null); }));
  const right = h('div', {});
  if (!RS.pos) right.append(h('div', {class: 'empty', style: 'padding:30px 10px'}, 'Tocca una posizione sul campo per assegnare un ruolo.'));
  else {
    const pd = cat.positions.find(x => x.code === RS.pos), curRole = has(RS.pos);
    right.append(h('h3', {style: 'margin:0 0 10px'}, pd.code + ' — ' + pd.name),
      h('div', {class: 'fams'}, cat.roles[RS.pos].map(f => h('button', {type: 'button', class: 'fam' + (RS.fam === f.code ? ' on' : ''),
        onclick: () => { RS.fam = f.code; if (!f.focus.includes(RS.focus)) RS.focus = f.focus[0]; roleApply(); }}, heatmap(RS.pos, f.code, RS.fam === f.code ? RS.focus : f.focus[0]), h('b', {}, f.name), h('span', {}, f.origin)))));
    if (RS.fam) {
      const fam = cat.roles[RS.pos].find(f => f.code === RS.fam);
      right.append(h('div', {class: 'ctl'}, h('span', {class: 'lab'}, 'Focus'), h('div', {class: 'seg'}, fam.focus.map(c => h('button', {class: RS.focus === c ? 'on' : '', onclick: () => { RS.focus = c; roleApply(); }}, cat.focuses[c])))),
        h('div', {class: 'ctl'}, h('span', {class: 'lab'}, 'Competenza'), h('span', {class: 'dots5'}, [1, 2, 3, 4, 5].map(n => h('button', {type: 'button', class: RS.ability === n ? 'on' : '', onclick: () => { RS.ability = n; roleApply(); }}, n)))),
        curRole ? h('button', {class: 'sec', onclick: () => { const w = edit(cur); w.roles = w.roles.filter(r => r.position !== RS.pos); RS.fam = null; touch(); renderDet(); }}, 'Togli questo ruolo') : null);
    } else if (pend(RS.pos)) right.append(h('p', {class: 'note'}, 'Posizione importata: scegli la funzione per qualificarla.'));
  }
  const list = [...p.roles].sort((a, b) => b.ability - a.ability);
  const alist = h('div', {class: 'alist'}, list.length || (p.pending_positions || []).length ? [
    ...list.map(r => { const f = (cat.roles[r.position] || []).find(x => x.code === r.family);
      return h('div', {class: 'arow', onclick: () => rolePick(r.position)}, h('span', {class: 'p'}, r.position), h('span', {class: 'd'}, f ? f.name : r.family, h('small', {}, cat.focuses[r.focus])), h('span', {class: 'mini5'}, '●'.repeat(r.ability) + '○'.repeat(5 - r.ability))); }),
    ...(p.pending_positions || []).map(c => h('div', {class: 'arow', onclick: () => rolePick(c)}, h('span', {class: 'p pend'}, c), h('span', {class: 'd'}, 'Da qualificare', h('small', {}, 'importata dal Word')), h('span')))]
    : h('p', {class: 'note'}, 'Nessun ruolo assegnato.'));
  return h('div', {class: 'box'}, h('div', {class: 'roles'}, h('div', {}, pitch, alist), right),
    h('p', {class: 'note'}, 'Il numero sul cerchio è la competenza da 1 a 5. I ruoli valgono per questa stagione e compaiono nella Formazione.'));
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
