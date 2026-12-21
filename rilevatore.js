'use strict';
/* Rilevatore di gara: app per il tablet. Lavora offline, salva sul dispositivo e scambia dati con CalcioManager tramite file. */
const KEY = 'cm_rilevatore_v1';
const $app = document.getElementById('app');
let S = load();           // stato salvato
function hydrate() { if (S.pkg) for (const p of S.pkg.players) if (!p.name) p.name = 'N. ' + (p.number ?? '?'); }   // il pacchetto ha già i cognomi
hydrate();
let team = 'OWN', tick = null, toastT = null, pend = null, pendT = null, sel = null;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { alert('Memoria del tablet piena: salva i risultati subito.'); } }
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms || 25); } catch (e) {} };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

/* ------------------------------------------------------------------ cronometro */
function phase() {
  const c = S.clock || {};
  if (!c.h1) return 'pre';
  if (!c.h1e) return 'h1';
  if (!c.h2) return 'int';
  if (!c.h2e) return 'h2';
  return 'end';
}
const running = () => ['h1', 'h2'].includes(phase());
function elapsed(now) {          // secondi dall'inizio del tempo in corso
  const c = S.clock || {}, p = phase();
  if (p === 'h1') return Math.floor((now - c.h1) / 1000);
  if (p === 'h2') return Math.floor((now - c.h2) / 1000);
  if (p === 'int') return Math.floor((c.h1e - c.h1) / 1000);
  if (p === 'end') return Math.floor((c.h2e - c.h2) / 1000);
  return 0;
}
function shown(now) {            // secondi mostrati: nel secondo tempo si riparte da 40:00 (o dalla durata del tempo)
  const hm = (S.pkg && S.pkg.match.half_minutes || 40) * 60, p = phase(), e = elapsed(now);
  return p === 'h2' || p === 'end' ? hm + e : e;
}
const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
function advance() {
  const p = phase(), now = Date.now(), c = S.clock = S.clock || {};
  const msg = {pre: null, h1: 'Fine del primo tempo?', int: null, h2: 'Fine della gara?'}[p];
  if (msg && !confirm(msg)) return;
  if (p === 'pre') c.h1 = now; else if (p === 'h1') c.h1e = now; else if (p === 'int') c.h2 = now; else if (p === 'h2') c.h2e = now;
  buzz(60); save(); render();
  if (p === 'h2') setTimeout(() => toast('Gara finita: apri il menù e salva i risultati.', null), 300);
}
const PH_LABEL = {pre: 'Inizio 1° tempo', h1: 'Fine 1° tempo', int: 'Inizio 2° tempo', h2: 'Fine gara', end: 'Gara conclusa'};
const PH_NAME = {pre: 'Prima del fischio', h1: '1° tempo', int: 'Intervallo', h2: '2° tempo', end: 'Fine gara'};

/* ------------------------------------------------------------------ eventi */
const SHORT = {OCCASIONE: 'Occasione', PARATA: 'Parata', PUNIZIONE: 'Punizione', ANGOLO: 'Angolo', TIRO_PORTA: 'Tiro in porta', TIRO_FUORI: 'Tiro fuori', PALLA_PERSA: 'Palla persa', PALLA_RECUPERATA: 'Palla recuperata', AMMONIZIONE: 'Ammonizione', ESPULSIONE: 'Espulsione', SOSTITUZIONE: 'Cambio', FUORIGIOCO: 'Fuorigioco'};
const GROUP_COLOR = {'Finalizzazione': '#34a853', 'Possesso': '#0a84ff', 'Palle inattive': '#e08a00', 'Disciplina': '#d70015', 'Gestione': '#5e5ce6', 'Altro': '#8e8e93'};
const kindLabel = code => SHORT[code] || (S.pkg.kinds.find(k => k.code === code) || {label: code}).label;
const TIPO = {CENTRALE: 'Uscita centrale', LATERALE: 'Uscita laterale', LUNGA: 'Uscita alta'};
const TIPO_S = {CENTRALE: 'Centrale', LATERALE: 'Laterale', LUNGA: 'Alta'};
const ESITI = [['+', '+', '#34a853'], ['=', '=', '#8e8e93'], ['-', '−', '#d70015']];
const player = id => S.pkg.players.find(p => p.player_id === id);

/* chi è in campo adesso: parte dai titolari e applica i cambi e le espulsioni registrati */
function onField() {
  let f = S.pkg.players.filter(p => p.starter).map(p => p.player_id);
  for (const e of S.events || []) {
    if (e.team !== 'OWN') continue;
    if (e.kind === 'SOSTITUZIONE' && e.player_id && e.player2_id) f = f.map(x => x === e.player_id ? e.player2_id : x);
    if (e.kind === 'ESPULSIONE' && e.player_id) f = f.filter(x => x !== e.player_id);
  }
  return f;
}
function cards() {
  const c = {};
  for (const e of S.events || []) if (e.team === 'OWN' && e.player_id && (e.kind === 'AMMONIZIONE' || e.kind === 'ESPULSIONE')) c[e.player_id] = (c[e.player_id] || 0) + (e.kind === 'ESPULSIONE' ? 9 : 1);
  return c;
}
function score() {
  let a = 0, b = 0;
  for (const e of S.events || []) if (e.kind === 'GOL') (e.team === 'OWN' ? a++ : b++);
  return [a, b];
}
function addEvent(ev) {
  const c = S.clock, p = phase(), half = (p === 'h2' || p === 'end') ? 2 : 1;
  const start = half === 2 ? c.h2 : c.h1;
  const e = {client_id: uid(), half, t_sec: Math.max(0, Math.floor((ev.ts - start) / 1000)), team: ev.team, kind: ev.kind,
             player_id: ev.player_id || null, player2_id: ev.player2_id || null, detail: ev.detail || null, note: ev.note || ''};
  (S.events = S.events || []).push(e); save(); buzz(); pend = null; sel = null; clearTimeout(pendT); render();
  return e;
}
function setPend(p) {
  pend = p; clearTimeout(pendT);
  if (p) pendT = setTimeout(() => { pend = null; render(); }, 15000);   // se ci si dimentica, l'evento in sospeso decade
  render();
}
const needRun = () => { if (!running()) { toast('Avvia il cronometro per registrare gli eventi.'); return true; } return false; };

/* uscita della palla: tipo e esito si toccano in qualsiasi ordine; il time code è quello del primo tocco */
function tapExit(part, val) {
  if (needRun()) return;
  const cur = pend && pend.type === 'exit' ? pend : {type: 'exit', ts: Date.now(), team};
  if (cur[part] === val) { cur[part] = null; if (!cur.tipo && !cur.esito) { setPend(null); return; } }
  else cur[part] = val;
  if (cur.tipo && cur.esito) { addEvent({ts: cur.ts, team: cur.team, kind: 'USCITA', detail: {tipo: cur.tipo, esito: cur.esito}}); return; }
  setPend(cur);
}
async function tapKind(kind) {
  if (needRun()) return;
  const ts = Date.now(), t = team, own = t === 'OWN';
  if (kind === 'NOTA') { const txt = await askText('Nota'); if (txt) addEvent({ts, team: t, kind, note: txt}); return; }
  if (own && kind === 'SOSTITUZIONE') { setPend({type: 'ev', kind, ts, team: t, need: 'out'}); return; }
  if (own && kind === 'GOL') { setPend({type: 'ev', kind, ts, team: t, need: sel ? 'assist' : 'scorer', data: {scorer: sel}}); return; }
  if (own && (kind === 'AMMONIZIONE' || kind === 'ESPULSIONE')) {
    if (sel) { addEvent({ts, team: t, kind, player_id: sel}); return; }
    setPend({type: 'ev', kind, ts, team: t, need: 'actor'}); return;
  }
  addEvent({ts, team: t, kind, player_id: own ? sel : null, note: !own && sel ? sel : ''});
}
/* tocco su un giocatore nella lista laterale */
function tapPlayer(id) {
  if (pend && pend.type === 'ev') {
    const p = pend, d = p.data || (p.data = {});
    if (p.need === 'scorer') { d.scorer = id; p.need = 'assist'; setPend(p); return; }
    if (p.need === 'assist') { addEvent({ts: p.ts, team: p.team, kind: 'GOL', player_id: d.scorer, player2_id: id === d.scorer ? null : id}); return; }
    if (p.need === 'actor') { addEvent({ts: p.ts, team: p.team, kind: p.kind, player_id: id}); return; }
    if (p.need === 'out') { if (!onField().includes(id)) return; d.out = id; p.need = 'in'; setPend(p); return; }
    if (p.need === 'in') { if (onField().includes(id)) return; addEvent({ts: p.ts, team: p.team, kind: 'SOSTITUZIONE', player_id: d.out, player2_id: id}); return; }
  }
  sel = sel === id ? null : id; render();
}
function pendSkip() {            // "Nessun assist" / "Non so"
  const p = pend; if (!p || p.type !== 'ev') return;
  const d = p.data || {};
  if (p.need === 'assist') addEvent({ts: p.ts, team: p.team, kind: 'GOL', player_id: d.scorer || null});
  else if (p.need === 'scorer') { d.scorer = null; p.data = d; p.need = 'assist'; setPend(p); }
  else if (p.need === 'actor') addEvent({ts: p.ts, team: p.team, kind: p.kind});
}
function removeEvent(id) {
  const e = S.events.find(x => x.client_id === id); if (!e) return;
  if (!confirm('Eliminare ' + kindLabel(e.kind) + ' delle ' + mmss(e.t_sec) + '?')) return;
  S.events = S.events.filter(x => x.client_id !== id); save(); render();
}
function undoLast() { const e = (S.events || [])[S.events.length - 1]; if (e) removeEvent(e.client_id); }

/* ------------------------------------------------------------------ testo libero e avvisi */
function askText(title) {
  return new Promise(resolve => {
    const ta = h('textarea', {rows: 4, placeholder: 'Scrivi la nota…'});
    const o = h('div', {class: 'sheet'}, h('div', {class: 'panel'}, h('h2', {}, title), ta,
      h('button', {class: 'big', onclick: () => { o.remove(); resolve(ta.value.trim()); }}, 'Salva'),
      h('button', {class: 'cancel', onclick: () => { o.remove(); resolve(''); }}, 'Annulla')));
    document.body.append(o); setTimeout(() => ta.focus(), 100);
  });
}
function toast(text) {
  document.querySelectorAll('.toast').forEach(x => x.remove()); clearTimeout(toastT);
  const t = h('div', {class: 'toast'}, h('span', {}, text));
  document.body.append(t); toastT = setTimeout(() => t.remove(), 2600);
}
/* ------------------------------------------------------------------ file di scambio */
function results() {
  return {format: 'calciomanager-risultati', version: 1, match_id: S.pkg.match.match_id, half_minutes: S.pkg.match.half_minutes,
          exported: new Date().toISOString(), clock: S.clock || {}, events: S.events || [], device: S.mode || 'tablet'};
}
async function saveResults() {
  const m = S.pkg.match, name = 'Risultati ' + (m.date || '').split('/').reverse().join('-') + ' ' + (m.own_home ? m.away : m.home).replace(/[^\w ]/g, '').trim() + ' ' + (MODES[S.mode] || MODES.tablet).short + '.json';
  const blob = new Blob([JSON.stringify(results())], {type: 'application/json'}), file = new File([blob], name, {type: 'application/json'});
  S.exportedAt = Date.now(); save();
  if (navigator.canShare && navigator.canShare({files: [file]})) {
    try { await navigator.share({files: [file], title: name}); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = h('a', {href: URL.createObjectURL(blob), download: name}); document.body.append(a); a.click(); a.remove();
  toast('File salvato nella cartella Download.');
}
function loadPackage() {
  const inp = h('input', {type: 'file', accept: '.json,application/json'});
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.format !== 'calciomanager-pacchetto') throw new Error('Non è un pacchetto gara.');
      if (S.pkg && (S.events || []).length && !confirm('Sul tablet ci sono eventi non ancora salvati. Sostituire comunque la partita?')) return;
      S = {pkg: j, clock: {}, events: [], mode: S.mode, palle: S.palle}; hydrate(); team = 'OWN'; screen = null; save();
      if (j.anonymous) alert('Questo pacchetto non contiene i cognomi: chiedi al mister di scaricarne uno nuovo.');
      render(); if (!S.mode) pickMode();
    } catch (e) { alert('File non valido: ' + e.message); }
  };
  inp.click();
}

/* ------------------------------------------------------------------ schermate */
function sheetOf(content) {
  const o = h('div', {class: 'sheet', onclick: ev => { if (ev.target === o) o.remove(); }}, h('div', {class: 'panel'}, content));
  document.body.append(o); return o;
}
function menu() {
  const evn = (S.events || []).length; let o;
  o = sheetOf([h('h2', {}, 'Menù'), h('p', {}, evn + ' eventi registrati' + (S.exportedAt ? ' · ultimo salvataggio ' + new Date(S.exportedAt).toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'}) : ' · non ancora salvati')),
    h('div', {class: 'menu'},
      h('button', {onclick: () => { o.remove(); saveResults(); }}, 'Salva i risultati (file per CalcioManager)'),
      h('button', {onclick: () => { o.remove(); pickMode(); }}, 'Questo dispositivo: ' + mode().label + ' (cambia)'),
      S.mode === 'master' ? h('button', {onclick: () => { S.palle = !S.palle; save(); o.remove(); render(); }}, S.palle ? 'Master da solo: palle perse/recuperate ATTIVE (tocca per toglierle)' : 'Master da solo: aggiungi palle perse e recuperate') : null,
      hasScen() ? h('button', {onclick: () => { o.remove(); scenarios(); }}, 'Scenari dei cambi') : null,
      h('button', {onclick: () => { o.remove(); adjust(); }}, 'Correggi il cronometro'),
      h('button', {onclick: () => { o.remove(); loadPackage(); }}, 'Carica un altro pacchetto gara'),
      h('button', {class: 'danger', onclick: () => { if (confirm('Cancellare tutti gli eventi e azzerare il cronometro?')) { S.events = []; S.clock = {}; save(); o.remove(); render(); } }}, 'Azzera la partita')),
    h('button', {class: 'cancel', onclick: () => o.remove()}, 'Chiudi')]);
}
/* scenari dei cambi preparati sul PC (v0.60): solo da leggere, i cambi veri si segnano con «Cambio» */
const hasScen = () => (S.pkg.scenarios || []).some(x => x.items.length);
function scenarios() {
  const who = id => { const p = id && player(id); return p ? (p.number ? p.number + ' ' : '') + p.name : '?'; };
  const line = it => it.kind === 'SUB' ? who(it.in) + ' per ' + who(it.out)
    : it.kind === 'ROT' ? who(it.in) + ' entra, ' + who(it.shift) + ' va al posto di ' + who(it.out)
    : it.kind === 'MOVE' ? who(it.out) + ' passa a ' + it.role
    : who(it.out) + ' e ' + who(it.shift) + ' si scambiano';
  let o;
  o = sheetOf([h('h2', {}, 'Scenari dei cambi'),
    h('div', {class: 'scen'}, (S.pkg.scenarios || []).filter(x => x.items.length).map(x => h('div', {class: 'scb'}, h('h4', {}, x.name),
      x.items.map(it => h('div', {class: 'sci'}, h('b', {}, it.minute + "'"), h('span', {}, line(it))))))),
    h('button', {class: 'cancel', onclick: () => o.remove()}, 'Chiudi')]);
}
function adjust() {
  const p = phase(); let o;
  if (p === 'pre') { alert('Il cronometro non è ancora partito.'); return; }
  const key = (p === 'h2' || p === 'end') ? 'h2' : 'h1';
  const shift = sec => { S.clock[key] -= sec * 1000; save(); render(); };
  o = sheetOf([h('h2', {}, 'Correggi il cronometro'), h('p', {}, 'Se hai premuto Inizio in ritardo o in anticipo. Gli eventi già registrati non cambiano.'),
    h('div', {class: 'grid'}, [['+1 minuto', 60], ['+10 secondi', 10], ['−10 secondi', -10], ['−1 minuto', -60]].map(([l, v]) => h('button', {class: 'pl', onclick: () => shift(v)}, l))),
    h('button', {class: 'cancel', onclick: () => o.remove()}, 'Chiudi')]);
}
let pressT;
const PROMPT = {scorer: 'Chi ha segnato?', assist: 'Assist?', actor: 'Chi?', out: 'Chi esce?', in: 'Chi entra?'};
function sidePanel() {
  const own = team === 'OWN';
  const askBar = pend && pend.type === 'ev'
    ? h('div', {class: 'ask'}, h('b', {}, (pend.kind === 'GOL' ? 'Gol · ' : pend.kind === 'SOSTITUZIONE' ? 'Cambio · ' : kindLabel(pend.kind) + ' · ') + PROMPT[pend.need]),
        pend.need === 'assist' ? h('button', {onclick: pendSkip}, 'Nessun assist') : pend.need === 'scorer' || pend.need === 'actor' ? h('button', {onclick: pendSkip}, 'Non so') : null,
        h('button', {class: 'x', onclick: () => setPend(null)}, '✕'))
    : pend && pend.type === 'exit' ? h('div', {class: 'ask'}, h('b', {}, 'Uscita · ' + (pend.tipo ? TIPO_S[pend.tipo] : 'scegli il tipo') + (pend.esito ? ' ' + (pend.esito === '-' ? '−' : pend.esito) : pend.tipo ? ' · scegli l\'esito' : '')),
        h('button', {class: 'x', onclick: () => setPend(null)}, '✕'))
    : h('div', {class: 'hint'}, own ? 'Tocca un giocatore prima di un evento per collegarlo (facoltativo).' : 'Numero avversario (facoltativo): toccalo prima dell\'evento.');
  if (!own) {
    return h('div', {class: 'side'}, askBar, h('h4', {}, 'Numeri avversari'),
      h('div', {class: 'nums'}, Array.from({length: 20}, (_, i) => {
        const v = 'n.' + (i + 1);
        return h('button', {class: 'num' + (sel === v ? ' sel' : ''), onclick: () => { sel = sel === v ? null : v; render(); }}, i + 1);
      })));
  }
  const field = onField(), fset = new Set(field), cd = cards();
  const row = p => {
    const need = pend && pend.type === 'ev' ? pend.need : null;
    const dis = need === 'out' ? !fset.has(p.player_id) : need === 'in' ? fset.has(p.player_id) : false;
    const y = cd[p.player_id] >= 9 ? 'r' : cd[p.player_id] ? 'y' : '';
    return h('button', {class: 'pr' + (sel === p.player_id ? ' sel' : '') + (dis ? ' dis' : '') + (p.role === 'POR' ? ' gk' : ''), onclick: () => tapPlayer(p.player_id)},
      h('span', {class: 'n'}, p.number ?? '·'), h('span', {class: 'nm'}, p.name), y ? h('span', {class: 'card ' + y}) : null);
  };
  const byNum = (a, b) => (a.number ?? 99) - (b.number ?? 99);
  const inField = field.map(player).filter(Boolean).sort(byNum);
  const bench = S.pkg.players.filter(p => !fset.has(p.player_id) && !(cd[p.player_id] >= 9)).sort(byNum);
  return h('div', {class: 'side'}, askBar, h('h4', {}, 'In campo'), h('div', {class: 'list'}, inField.map(row)), h('h4', {}, 'Panchina'), h('div', {class: 'list bench'}, bench.map(row)));
}
/* ------------------------------------------------------------------ modalità del dispositivo e schermate */
const MODES = {
  tablet: {label: 'Tablet', short: 'Tablet', desc: 'Un solo dispositivo con tre schermate che cambi con un tocco: Gara, Costruzione, Cronaca.', screens: ['gara', 'costr', 'cron']},
  master: {label: 'Telefono Master', short: 'Master', desc: 'Il telefono principale: gol, tiri, cartellini, cambi e uscite dal basso. Se hai un solo rilevatore usa questo.', screens: ['gara', 'cron']},
  costr: {label: 'Telefono Costruzione', short: 'Costruzione', desc: 'Il secondo telefono: solo uscite dal basso, palle perse e palle recuperate. Premi Inizio insieme al Master.', screens: ['costr', 'cron']}};
const SCR = {gara: 'Gara', costr: 'Costruzione', cron: 'Cronaca'};
let screen = null;
const mode = () => MODES[S.mode] || MODES.tablet;
const curScreen = () => { const sc = mode().screens; if (!sc.includes(screen)) screen = sc[0]; return screen; };
const PALLE = ['PALLA_PERSA', 'PALLA_RECUPERATA'];
function pickMode() {
  let o;
  const pick = k => { S.mode = k; screen = null; save(); o.remove(); render(); };
  o = sheetOf([h('h2', {}, 'Che dispositivo è questo?'), h('p', {}, 'Si cambia in ogni momento dal menù (tieni premuto il titolo della partita).'),
    h('div', {class: 'menu'}, Object.entries(MODES).map(([k, m]) => h('button', {class: S.mode === k ? 'cur' : '', onclick: () => pick(k)}, h('b', {}, m.label), h('small', {style: 'display:block;font-weight:400;opacity:.7;margin-top:3px'}, m.desc)))),
    h('button', {class: 'cancel', onclick: () => o.remove()}, 'Chiudi')]);
}
function tally() {
  const ex = {CENTRALE: {'+': 0, '=': 0, '-': 0}, LATERALE: {'+': 0, '=': 0, '-': 0}, LUNGA: {'+': 0, '=': 0, '-': 0}}, pal = {PALLA_PERSA: 0, PALLA_RECUPERATA: 0};
  for (const e of S.events || []) {
    if (e.team !== 'OWN') continue;
    if (e.kind === 'USCITA' && e.detail && ex[e.detail.tipo]) ex[e.detail.tipo][e.detail.esito]++;
    if (pal[e.kind] !== undefined) pal[e.kind]++;
  }
  return {ex, pal};
}
function logRows(list) {
  return list.length ? list.map(e => {
    const pl = e.player_id && player(e.player_id), pl2 = e.player2_id && player(e.player2_id);
    const info = e.kind === 'USCITA' && e.detail ? TIPO_S[e.detail.tipo] + ' ' + (e.detail.esito === '-' ? '−' : e.detail.esito)
      : [pl && (pl.number ? pl.number + ' ' : '') + pl.name, pl2 && (e.kind === 'SOSTITUZIONE' ? '→ ' : 'assist ') + pl2.name, e.note].filter(Boolean).join(' ');
    return h('div', {class: 'ev'}, h('i', {}, (e.half === 2 ? '2T ' : '') + mmss(e.t_sec)), h('span', {class: 'd', style: 'background:' + (e.team === 'OWN' ? '#0a84ff' : '#48484a')}),
      h('b', {}, kindLabel(e.kind) + (e.team === 'OPP' ? ' (loro)' : '')), h('em', {}, info), h('button', {onclick: () => removeEvent(e.client_id), 'aria-label': 'Elimina'}, '✕'));
  }) : h('div', {class: 'ev'}, 'Gli eventi appariranno qui con il loro time code.');
}
function exitsRow(big) {
  const pe = pend && pend.type === 'exit' ? pend : {};
  return h('div', {class: 'exits' + (big ? ' xl' : '')}, h('div', {class: 'lab'}, 'Uscita della palla'),
    h('div', {class: 'xrow'},
      Object.entries(TIPO).map(([k, l]) => h('button', {class: 'xb' + (pe.tipo === k ? ' on' : ''), onclick: () => tapExit('tipo', k)}, l)),
      h('span', {class: 'sep'}),
      ESITI.map(([v, l, c]) => h('button', {class: 'xe' + (pe.esito === v ? ' on' : ''), style: '--c:' + c, onclick: () => tapExit('esito', v)}, l))));
}
function screenGara(p, own, opp) {
  const teams = h('div', {class: 'teams'},
    h('button', {class: 'team own' + (team === 'OWN' ? ' on' : ''), onclick: () => { team = 'OWN'; sel = null; setPend(null); }}, 'NOI · ' + own.split(' ').slice(-1)[0]),
    h('button', {class: 'team opp' + (team === 'OPP' ? ' on' : ''), onclick: () => { team = 'OPP'; sel = null; setPend(null); }}, 'LORO · ' + opp.split(' ').slice(0, 2).join(' ')));
  const withPalle = S.mode === 'master' && S.palle;
  const kinds = S.pkg.kinds.filter(k => k.code !== 'USCITA' && !(PALLE.includes(k.code) && !withPalle) && !(team === 'OPP' && k.teams === 'OWN'));
  const evs = h('div', {class: 'kg'}, kinds.map(k => h('button', {class: 'k' + (pend && pend.type === 'ev' && pend.kind === k.code ? ' on' : ''), style: '--c:' + (GROUP_COLOR[k.group] || '#0a84ff'), onclick: () => tapKind(k.code)}, SHORT[k.code] || k.label)));
  const left = h('div', {class: 'left'}, p === 'pre' ? h('div', {class: 'banner'}, 'Premi «Inizio 1° tempo» al fischio: da lì parte il time code.') : null, teams,
    S.mode === 'master' && team === 'OWN' ? exitsRow() : null, evs);
  return h('div', {class: 'main'}, left, sidePanel());
}
function screenCostr(p) {
  team = 'OWN'; sel = null;
  const t = tally(), TT = {CENTRALE: 'Centrale', LATERALE: 'Laterale', LUNGA: 'Alta'};
  const big = k => h('button', {class: 'kbig' + (pend && pend.type === 'ev' && pend.kind === k ? ' on' : ''), style: '--c:' + (k === 'PALLA_PERSA' ? '#d70015' : '#34a853'), onclick: () => tapKind(k)},
    h('span', {}, k === 'PALLA_PERSA' ? 'Palla persa' : 'Palla recuperata'), h('b', {}, t.pal[k]));
  const rows = Object.entries(t.ex).map(([k, v]) => h('div', {class: 'trow'}, h('span', {}, TT[k]), h('b', {style: 'color:#34a853'}, v['+'] + ' ✓'), h('b', {style: 'color:#8e8e93'}, v['='] + ' ='), h('b', {style: 'color:#d70015'}, v['-'] + ' ✗')));
  const mine = [...(S.events || [])].filter(e => e.team === 'OWN' && (e.kind === 'USCITA' || PALLE.includes(e.kind))).reverse().slice(0, 4);
  return h('div', {class: 'cscreen'}, p === 'pre' ? h('div', {class: 'banner'}, 'Premi «Inizio 1° tempo» nello stesso momento del Master.') : null,
    exitsRow(true), h('div', {class: 'kbigs'}, big('PALLA_PERSA'), big('PALLA_RECUPERATA')),
    h('div', {class: 'tally'}, h('div', {class: 'lab'}, 'Uscite finora'), rows),
    h('div', {class: 'tally'}, h('div', {class: 'lab'}, 'Ultimi eventi'), h('div', {class: 'lg2'}, logRows(mine)), h('button', {class: 'undo', onclick: undoLast}, 'Annulla l\'ultimo')));
}
function render() {
  clearInterval(tick);
  if (!S.pkg) {
    $app.replaceChildren(h('div', {class: 'start'}, h('h1', {}, 'Rilevatore gara'), h('p', {}, 'Carica il «pacchetto gara» che ti ha preparato l\'allenatore con CalcioManager, poi premi Inizio al fischio d\'inizio.'),
      h('button', {class: 'big', onclick: loadPackage}, 'Carica il pacchetto gara')));
    return;
  }
  if (!S.mode) { S.mode = 'tablet'; save(); setTimeout(pickMode, 50); }
  const m = S.pkg.match, p = phase(), [ga, gb] = score(), scr = curScreen();
  const own = m.own_home ? m.home : m.away, opp = m.own_home ? m.away : m.home;
  const title = h('div', {class: 'm'}, h('b', {}, m.home + ' – ' + m.away), h('span', {}, mode().short + ' · tieni premuto per il menù'));
  title.onpointerdown = () => { pressT = setTimeout(menu, 1200); }; title.onpointerup = title.onpointerleave = () => clearTimeout(pressT);
  const top = h('div', {class: 'top'}, title,
    h('div', {class: 'score'}, h('span', {}, ga), '–', h('span', {}, gb)),
    h('div', {class: 'clock'}, mmss(shown(Date.now())), h('small', {}, PH_NAME[p])),
    hasScen() ? h('button', {class: 'phase btn-ana', onclick: scenarios}, 'Scenari') : null,
    h('button', {class: 'phase' + (p === 'h1' || p === 'h2' ? ' end' : p === 'end' ? ' off' : ''), onclick: p === 'end' ? menu : advance}, p === 'end' ? 'Salva i risultati' : PH_LABEL[p]));
  const body = scr === 'gara' ? screenGara(p, own, opp)
    : scr === 'costr' ? screenCostr(p)
    : h('div', {class: 'cronaca'}, h('div', {class: 'lh'}, h('span', {}, 'Cronaca · ' + (S.events || []).length + ' eventi'), h('button', {onclick: undoLast}, 'Annulla l\'ultimo')), h('div', {class: 'lg full'}, logRows([...(S.events || [])].reverse())));
  const screens = mode().screens;
  const bar = screens.length > 1 ? h('div', {class: 'tabbar'}, screens.map(k => h('button', {class: k === scr ? 'on' : '', onclick: () => { screen = k; setPend(null); }}, SCR[k]))) : null;
  const list = [...(S.events || [])].reverse();
  const log = scr === 'gara' ? h('div', {class: 'logbar'}, h('div', {class: 'lh'}, h('span', {}, 'Cronaca · ' + list.length), h('button', {onclick: undoLast}, 'Annulla l\'ultimo')), h('div', {class: 'lg'}, logRows(list))) : null;
  $app.replaceChildren(...[top, body, log, bar].filter(Boolean));
  if (running() || p === 'int') tick = setInterval(() => { const c = document.querySelector('.clock'); if (c) c.firstChild.textContent = mmss(shown(Date.now())); }, 500);
}

async function keepAwake() { try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); render(); } });
window.addEventListener('beforeunload', save);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
keepAwake(); render();
