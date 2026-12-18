'use strict';
/* Rilevatore di gara: app per il tablet. Lavora offline, salva sul dispositivo e scambia dati con CalcioManager tramite file. */
const KEY = 'cm_rilevatore_v1';
const $app = document.getElementById('app');
let S = load();           // stato salvato
let tab = 'uscite', team = 'OWN', tick = null, toastT = null;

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
const GROUP_COLOR = {'Finalizzazione': '#34a853', 'Possesso': '#0a84ff', 'Palle inattive': '#e08a00', 'Disciplina': '#d70015', 'Gestione': '#5e5ce6', 'Altro': '#8e8e93'};
const SHORT = {OCCASIONE: 'Occasione', PARATA: 'Parata', PUNIZIONE: 'Punizione', ANGOLO: 'Angolo', TIRO_PORTA: 'Tiro in porta', TIRO_FUORI: 'Tiro fuori', PALLA_PERSA: 'Palla persa', PALLA_RECUPERATA: 'Palla recuperata'};
const kindLabel = code => SHORT[code] || (S.pkg.kinds.find(k => k.code === code) || {label: code}).label;
const TIPO = {CENTRALE: 'Centrale', LATERALE: 'Laterale', LUNGA: 'Palla calciata'};
const player = id => S.pkg.players.find(p => p.player_id === id);

function addEvent(ev) {
  const c = S.clock, p = phase(), half = (p === 'h2' || p === 'end') ? 2 : 1;
  const start = half === 2 ? c.h2 : c.h1;
  const e = {client_id: uid(), half, t_sec: Math.max(0, Math.floor((ev.ts - start) / 1000)), team: ev.team, kind: ev.kind,
             player_id: ev.player_id || null, player2_id: ev.player2_id || null, detail: ev.detail || null, note: ev.note || ''};
  (S.events = S.events || []).push(e); save(); buzz(); render();
  return e;
}
async function tapKind(kind) {
  if (!running()) { toast('Avvia il cronometro per registrare gli eventi.'); return; }
  const ts = Date.now(), t = team, own = t === 'OWN', k = S.pkg.kinds.find(x => x.code === kind);
  if (kind === 'SOSTITUZIONE') {
    if (!own) return;
    const out = await pickPlayer('Chi esce?'); if (!out) return;
    const inn = await pickPlayer('Chi entra?', {exclude: [out.player_id]}); if (!inn) return;
    addEvent({ts, team: t, kind, player_id: out.player_id, player2_id: inn.player_id}); return;
  }
  if (kind === 'NOTA') { const txt = await askText('Nota'); if (txt) addEvent({ts, team: t, kind, note: txt}); return; }
  if (own && kind === 'GOL') {
    const sc = await pickPlayer('Chi ha segnato?', {none: 'Non so'}); if (sc === undefined) return;
    const as = await pickPlayer('Assist?', {none: 'Nessun assist', exclude: sc ? [sc.player_id] : []});
    addEvent({ts, team: t, kind, player_id: sc && sc.player_id, player2_id: as && as.player_id}); return;
  }
  if (own && (kind === 'AMMONIZIONE' || kind === 'ESPULSIONE')) {
    const w = await pickPlayer(kindLabel(kind) + ': chi?', {none: 'Non so'}); if (w === undefined) return;
    addEvent({ts, team: t, kind, player_id: w && w.player_id}); return;
  }
  const e = addEvent({ts, team: t, kind});
  if (kind === 'ANGOLO') { toast('Angolo registrato'); return; }
  toast(kindLabel(kind) + (own ? '' : ' avversario') + ' registrato', own ? 'Aggiungi numero' : 'N° avversario', async () => {
    if (own) { const w = await pickPlayer(kindLabel(kind) + ': chi?'); if (w) { e.player_id = w.player_id; save(); render(); } }
    else { const n = await pickOpp(); if (n) { e.note = 'n.' + n; save(); render(); } }
  });
}
async function tapExit(tipo) {
  if (!running()) { toast('Avvia il cronometro per registrare gli eventi.'); return; }
  const ts = Date.now(), t = team;
  const esito = await pickOption('Come è andata?', TIPO[tipo] + (t === 'OWN' ? '' : ' · avversario'), [
    ['+', '+', 'superata la pressione', '#34a853'], ['=', '=', 'possesso mantenuto', '#8e8e93'], ['-', '−', 'palla persa', '#d70015']]);
  if (!esito) return;
  addEvent({ts, team: t, kind: 'USCITA', detail: {tipo, esito}});
}
function removeEvent(id) {
  const e = S.events.find(x => x.client_id === id); if (!e) return;
  if (!confirm('Eliminare ' + kindLabel(e.kind) + ' delle ' + mmss(e.t_sec) + '?')) return;
  S.events = S.events.filter(x => x.client_id !== id); save(); render();
}
function undoLast() {
  const e = (S.events || [])[S.events.length - 1]; if (e) removeEvent(e.client_id);
}

/* ------------------------------------------------------------------ finestre di scelta */
function sheet(content) {
  const o = h('div', {class: 'sheet', onclick: ev => { if (ev.target === o) close(undefined); }}, h('div', {class: 'panel'}, content));
  let res; const p = new Promise(r => res = r);
  function close(v) { o.remove(); res(v); }
  document.body.append(o);
  return {p, close};
}
function pickPlayer(title, opt = {}) {
  const ex = new Set(opt.exclude || []);
  return new Promise(resolve => {
    let s;
    const pl = [...S.pkg.players].sort((a, b) => (a.number ?? 99) - (b.number ?? 99)).filter(p => !ex.has(p.player_id));
    const grid = h('div', {class: 'grid'}, pl.map(p => h('button', {class: 'pl' + (p.role === 'POR' ? ' gk' : p.starter ? '' : ' bench'), onclick: () => { s.close(p); }},
      h('span', {class: 'n'}, p.number ?? '·'), p.name)),
      opt.none ? h('button', {class: 'pl alt', onclick: () => s.close(null)}, opt.none) : null);
    s = sheet([h('h2', {}, title), h('p', {}, team === 'OWN' ? 'Tocca il giocatore' : ''), grid, h('button', {class: 'cancel', onclick: () => s.close(undefined)}, 'Annulla')]);
    s.p.then(resolve);
  });
}
function pickOpp() {
  return new Promise(resolve => {
    let s;
    const grid = h('div', {class: 'grid'}, Array.from({length: 20}, (_, i) => h('button', {class: 'pl bench', onclick: () => s.close(i + 1)}, h('span', {class: 'n'}, i + 1))));
    s = sheet([h('h2', {}, 'Numero di maglia avversario'), grid, h('button', {class: 'cancel', onclick: () => s.close(undefined)}, 'Annulla')]);
    s.p.then(resolve);
  });
}
function pickOption(title, sub, opts) {
  return new Promise(resolve => {
    let s;
    s = sheet([h('h2', {}, title), h('p', {}, sub), h('div', {class: 'opt'}, opts.map(([v, big, small, col]) =>
      h('button', {style: 'background:' + col, onclick: () => s.close(v)}, big, h('small', {}, small)))), h('button', {class: 'cancel', onclick: () => s.close(undefined)}, 'Annulla')]);
    s.p.then(resolve);
  });
}
function askText(title) {
  return new Promise(resolve => {
    const ta = h('textarea', {rows: 4, placeholder: 'Scrivi la nota…'}); let s;
    s = sheet([h('h2', {}, title), ta, h('button', {class: 'big', onclick: () => s.close(ta.value.trim())}, 'Salva'), h('button', {class: 'cancel', onclick: () => s.close(undefined)}, 'Annulla')]);
    s.p.then(resolve); setTimeout(() => ta.focus(), 100);
  });
}
function toast(text, action, fn) {
  document.querySelectorAll('.toast').forEach(x => x.remove()); clearTimeout(toastT);
  const t = h('div', {class: 'toast'}, h('span', {}, text), action && fn ? h('button', {onclick: () => { t.remove(); fn(); }}, action) : null);
  document.body.append(t); toastT = setTimeout(() => t.remove(), action ? 7000 : 2600);
}

/* ------------------------------------------------------------------ file di scambio */
function results() {
  return {format: 'calciomanager-risultati', version: 1, match_id: S.pkg.match.match_id, half_minutes: S.pkg.match.half_minutes,
          exported: new Date().toISOString(), clock: S.clock || {}, events: S.events || []};
}
async function saveResults() {
  const m = S.pkg.match, name = 'Risultati ' + (m.date || '').split('/').reverse().join('-') + ' ' + (m.own_home ? m.away : m.home).replace(/[^\w ]/g, '').trim() + '.json';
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
      S = {pkg: j, clock: {}, events: []}; team = 'OWN'; save(); render();
    } catch (e) { alert('File non valido: ' + e.message); }
  };
  inp.click();
}

/* ------------------------------------------------------------------ schermate */
function menu() {
  let s;
  const evn = (S.events || []).length;
  s = sheet([h('h2', {}, 'Menù'), h('p', {}, evn + ' eventi registrati' + (S.exportedAt ? ' · ultimo salvataggio ' + new Date(S.exportedAt).toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'}) : ' · non ancora salvati')),
    h('div', {class: 'menu'},
      h('button', {onclick: () => { s.close(); saveResults(); }}, 'Salva i risultati (file per CalcioManager)'),
      h('button', {onclick: () => { s.close(); adjust(); }}, 'Correggi il cronometro'),
      h('button', {onclick: () => { s.close(); loadPackage(); }}, 'Carica un altro pacchetto gara'),
      h('button', {class: 'danger', onclick: () => { if (confirm('Cancellare tutti gli eventi e azzerare il cronometro?')) { S.events = []; S.clock = {}; save(); s.close(); render(); } }}, 'Azzera la partita')),
    h('button', {class: 'cancel', onclick: () => s.close()}, 'Chiudi')]);
}
function adjust() {
  const p = phase(); let s;
  if (p === 'pre') { alert('Il cronometro non è ancora partito.'); return; }
  const key = (p === 'h2' || p === 'end') ? 'h2' : 'h1';
  const shift = sec => { S.clock[key] -= sec * 1000; save(); render(); };
  s = sheet([h('h2', {}, 'Correggi il cronometro'), h('p', {}, 'Se hai premuto Inizio in ritardo o in anticipo. Gli eventi già registrati non cambiano.'),
    h('div', {class: 'grid'}, [['+1 minuto', 60], ['+10 secondi', 10], ['−10 secondi', -10], ['−1 minuto', -60]].map(([l, v]) => h('button', {class: 'pl', onclick: () => shift(v)}, l))),
    h('button', {class: 'cancel', onclick: () => s.close()}, 'Chiudi')]);
}
let pressT;
function render() {
  clearInterval(tick);
  if (!S.pkg) {
    $app.replaceChildren(h('div', {class: 'start'}, h('h1', {}, 'Rilevatore gara'), h('p', {}, 'Carica il «pacchetto gara» che ti ha preparato l\'allenatore con CalcioManager, poi premi Inizio al fischio d\'inizio.'),
      h('button', {class: 'big', onclick: loadPackage}, 'Carica il pacchetto gara')));
    return;
  }
  const m = S.pkg.match, p = phase();
  const clk = h('div', {class: 'clock'}, mmss(shown(Date.now())), h('small', {}, PH_NAME[p]));
  const title = h('div', {class: 'm'}, h('b', {}, m.home + ' – ' + m.away), h('span', {}, m.date + ' · tieni premuto per il menù'));
  title.onpointerdown = () => { pressT = setTimeout(menu, 1200); }; title.onpointerup = title.onpointerleave = () => clearTimeout(pressT);
  const btn = h('button', {class: 'phase' + (p === 'h1' || p === 'h2' ? ' end' : p === 'end' ? ' off' : ''), onclick: p === 'end' ? menu : advance}, p === 'end' ? 'Salva i risultati' : PH_LABEL[p]);
  const top = h('div', {class: 'top'}, title, clk, btn);
  const own = m.own_home ? m.home : m.away, opp = m.own_home ? m.away : m.home;
  const teams = h('div', {class: 'teams'},
    h('button', {class: 'team own' + (team === 'OWN' ? ' on' : ''), onclick: () => { team = 'OWN'; render(); }}, 'NOI · ' + own.split(' ').slice(-1)[0]),
    h('button', {class: 'team opp' + (team === 'OPP' ? ' on' : ''), onclick: () => { team = 'OPP'; render(); }}, 'LORO · ' + opp.split(' ').slice(0, 2).join(' ')));
  const tabs = h('div', {class: 'tabs'}, [['uscite', 'Uscite della palla'], ['eventi', 'Altri eventi']].map(([k, l]) => h('button', {class: 'tab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; render(); }}, l)));
  let pane;
  if (tab === 'uscite') {
    pane = h('div', {class: 'exits'}, Object.keys(TIPO).map(k => h('button', {class: 'exit', onclick: () => tapExit(k)}, TIPO[k],
      h('small', {}, {CENTRALE: 'dal portiere ai centrali', LATERALE: 'sul terzino / fascia', LUNGA: 'lancio lungo'}[k]))));
  } else {
    const groups = {};
    for (const k of S.pkg.kinds) { if (k.code === 'USCITA') continue; if (team === 'OPP' && k.teams === 'OWN') continue; (groups[k.group] ||= []).push(k); }
    pane = h('div', {class: 'groups'}, Object.entries(groups).map(([g, ks]) => h('div', {class: 'g'}, h('h4', {}, g),
      h('div', {class: 'kg'}, ks.map(k => h('button', {class: 'k', style: '--c:' + (GROUP_COLOR[g] || '#0a84ff'), onclick: () => tapKind(k.code)}, SHORT[k.code] || k.label))))));
  }
  const evs = [...(S.events || [])].reverse();
  const log = h('div', {class: 'log'}, evs.length ? evs.slice(0, 40).map(e => {
    const pl = e.player_id && player(e.player_id), pl2 = e.player2_id && player(e.player2_id);
    const info = e.kind === 'USCITA' && e.detail ? TIPO[e.detail.tipo] + ' ' + (e.detail.esito === '-' ? '−' : e.detail.esito)
      : [pl && ((pl.number ? pl.number + ' ' : '') + pl.name), pl2 && (e.kind === 'SOSTITUZIONE' ? '→ ' : 'assist ') + pl2.name, e.note].filter(Boolean).join(' ');
    return h('div', {class: 'ev'}, h('i', {}, (e.half === 2 ? '2T ' : '') + mmss(e.t_sec)), h('span', {class: 'd', style: 'background:' + (e.team === 'OWN' ? '#0a84ff' : '#48484a')}),
      h('b', {}, kindLabel(e.kind) + (e.team === 'OPP' ? ' (loro)' : ''), info ? h('small', {}, info) : null), h('button', {onclick: () => removeEvent(e.client_id), 'aria-label': 'Elimina'}, '✕'));
  }) : h('div', {style: 'color:#8e8e93;padding:12px'}, 'Gli eventi appariranno qui, con il loro time code.'));
  const right = h('div', {class: 'right'}, h('h3', {}, h('span', {}, 'Cronaca'), h('span', {}, (S.events || []).length)), log, h('button', {class: 'undo', onclick: undoLast}, 'Annulla l\'ultimo evento'));
  $app.replaceChildren(top, h('div', {class: 'main'}, h('div', {class: 'left'}, p === 'pre' ? h('div', {class: 'banner'}, 'Premi «Inizio 1° tempo» quando l\'arbitro fischia: da lì parte il time code.') : null, teams, tabs, h('div', {class: 'pane'}, pane)), right));
  if (running() || p === 'int') tick = setInterval(() => { const c = document.querySelector('.clock'); if (c) c.firstChild.textContent = mmss(shown(Date.now())); }, 500);
}
async function keepAwake() { try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); render(); } });
window.addEventListener('beforeunload', save);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
keepAwake(); render();
