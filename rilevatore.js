'use strict';
/* Rilevatore di gara: app per il tablet. Lavora offline, salva sul dispositivo e scambia dati con CalcioManager tramite file. */
const KEY = 'cm_rilevatore_v1';
const $app = document.getElementById('app');
let S = load();           // stato salvato
function hydrate() { if (S.pkg) for (const p of S.pkg.players) p.name = Rubrica.name(p.player_id, p.name && p.name !== 'Giocatore' ? p.name : null); }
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
          exported: new Date().toISOString(), clock: S.clock || {}, events: S.events || [],
          analysis: S.analysis && Object.keys(S.analysis).length ? S.analysis : undefined};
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
      S = {pkg: j, clock: {}, events: [], analysis: {...(j.analysis || {})}}; hydrate(); team = 'OWN'; save();
      if (j.anonymous && !Rubrica.has()) { alert('Pacchetto senza nomi: carica anche il file «Rubrica giocatori» (menu ⋯).'); }
      render();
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
      h('button', {onclick: () => { o.remove(); openAnalysis(); }}, 'Analisi della gara (domande e valutazioni)'),
      h('button', {onclick: () => { o.remove(); adjust(); }}, 'Correggi il cronometro'),
      h('button', {onclick: () => { o.remove(); loadPackage(); }}, 'Carica un altro pacchetto gara'),
      h('button', {onclick: () => { o.remove(); Rubrica.pick(() => { hydrate(); save(); render(); toast('Rubrica caricata.'); }); }}, Rubrica.has() ? 'Aggiorna la rubrica giocatori' : 'Carica la rubrica giocatori'),
      h('button', {class: 'danger', onclick: () => { if (confirm('Cancellare tutti gli eventi e azzerare il cronometro?')) { S.events = []; S.clock = {}; save(); o.remove(); render(); } }}, 'Azzera la partita')),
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
function render() {
  clearInterval(tick);
  if (!S.pkg) {
    $app.replaceChildren(h('div', {class: 'start'}, h('h1', {}, 'Rilevatore gara'), h('p', {}, 'Carica il «pacchetto gara» che ti ha preparato l\'allenatore con CalcioManager, poi premi Inizio al fischio d\'inizio.'),
      h('button', {class: 'big', onclick: loadPackage}, 'Carica il pacchetto gara')));
    return;
  }
  const m = S.pkg.match, p = phase(), [ga, gb] = score();
  const own = m.own_home ? m.home : m.away, opp = m.own_home ? m.away : m.home;
  const title = h('div', {class: 'm'}, h('b', {}, m.home + ' – ' + m.away), h('span', {}, m.date + ' · tieni premuto per il menù'));
  title.onpointerdown = () => { pressT = setTimeout(menu, 1200); }; title.onpointerup = title.onpointerleave = () => clearTimeout(pressT);
  const top = h('div', {class: 'top'}, title,
    h('div', {class: 'score'}, h('span', {}, ga), '–', h('span', {}, gb)),
    h('div', {class: 'clock'}, mmss(shown(Date.now())), h('small', {}, PH_NAME[p])),
    (p === 'int' || p === 'end') && S.pkg.analysis_schema ? h('button', {class: 'phase btn-ana', onclick: openAnalysis}, 'Analisi') : null,
    h('button', {class: 'phase' + (p === 'h1' || p === 'h2' ? ' end' : p === 'end' ? ' off' : ''), onclick: p === 'end' ? menu : advance}, p === 'end' ? 'Salva i risultati' : PH_LABEL[p]));
  const teams = h('div', {class: 'teams'},
    h('button', {class: 'team own' + (team === 'OWN' ? ' on' : ''), onclick: () => { team = 'OWN'; sel = null; setPend(null); }}, 'NOI · ' + own.split(' ').slice(-1)[0]),
    h('button', {class: 'team opp' + (team === 'OPP' ? ' on' : ''), onclick: () => { team = 'OPP'; sel = null; setPend(null); }}, 'LORO · ' + opp.split(' ').slice(0, 2).join(' ')));
  const pe = pend && pend.type === 'exit' ? pend : {};
  const exits = h('div', {class: 'exits'}, h('div', {class: 'lab'}, 'Uscita della palla'),
    h('div', {class: 'xrow'},
      Object.entries(TIPO).map(([k, l]) => h('button', {class: 'xb' + (pe.tipo === k ? ' on' : ''), onclick: () => tapExit('tipo', k)}, l)),
      h('span', {class: 'sep'}),
      ESITI.map(([v, l, c]) => h('button', {class: 'xe' + (pe.esito === v ? ' on' : ''), style: '--c:' + c, onclick: () => tapExit('esito', v)}, l))));
  const kinds = S.pkg.kinds.filter(k => k.code !== 'USCITA' && !(team === 'OPP' && k.teams === 'OWN'));
  const evs = h('div', {class: 'kg'}, kinds.map(k => h('button', {class: 'k' + (pend && pend.type === 'ev' && pend.kind === k.code ? ' on' : ''), style: '--c:' + (GROUP_COLOR[k.group] || '#0a84ff'), onclick: () => tapKind(k.code)}, SHORT[k.code] || k.label)));
  const list = [...(S.events || [])].reverse();
  const log = h('div', {class: 'logbar'}, h('div', {class: 'lh'}, h('span', {}, 'Cronaca · ' + list.length), h('button', {onclick: undoLast}, 'Annulla l\'ultimo')),
    h('div', {class: 'lg'}, list.length ? list.map(e => {
      const pl = e.player_id && player(e.player_id), pl2 = e.player2_id && player(e.player2_id);
      const info = e.kind === 'USCITA' && e.detail ? TIPO_S[e.detail.tipo] + ' ' + (e.detail.esito === '-' ? '−' : e.detail.esito)
        : [pl && (pl.number ? pl.number + ' ' : '') + pl.name, pl2 && (e.kind === 'SOSTITUZIONE' ? '→ ' : 'assist ') + pl2.name, e.note].filter(Boolean).join(' ');
      return h('div', {class: 'ev'}, h('i', {}, (e.half === 2 ? '2T ' : '') + mmss(e.t_sec)), h('span', {class: 'd', style: 'background:' + (e.team === 'OWN' ? '#0a84ff' : '#48484a')}),
        h('b', {}, kindLabel(e.kind) + (e.team === 'OPP' ? ' (loro)' : '')), h('em', {}, info), h('button', {onclick: () => removeEvent(e.client_id), 'aria-label': 'Elimina'}, '✕'));
    }) : h('div', {class: 'ev'}, 'Gli eventi appariranno qui con il loro time code.')));
  $app.replaceChildren(top, h('div', {class: 'main'},
    h('div', {class: 'left'}, p === 'pre' ? h('div', {class: 'banner'}, 'Premi «Inizio 1° tempo» al fischio: da lì parte il time code.') : null, teams, exits, evs), sidePanel()), log);
  if (running() || p === 'int') tick = setInterval(() => { const c = document.querySelector('.clock'); if (c) c.firstChild.textContent = mmss(shown(Date.now())); }, 500);
}

/* ------------------------------------------------------------------ analisi della gara (47 domande, valutazioni, note finali) */
function openAnalysis() {
  const sc = S.pkg.analysis_schema;
  if (!sc) { alert('Questo pacchetto non contiene l\'analisi: scaricane uno nuovo da CalcioManager.'); return; }
  const A = S.analysis = S.analysis || {};
  let opened = null;
  const set = (key, v) => {
    if (v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length)) delete A[key]; else A[key] = v;
    save(); const st = document.getElementById('anaSt'); if (st) st.textContent = 'Salvato sul tablet';
    for (const sec of sc.sections) { const c = document.getElementById('ac' + sec.id); if (c) c.textContent = done(sec) + '/' + sec.questions.length; }
  };
  const done = sec => sec.questions.filter(q => q.fields.some(f => { const v = A[f.key]; return Array.isArray(v) ? v.length : !!v; })).length;
  function field(f) {
    if (f.type === 'choice') {
      const cur = () => { const v = A[f.key]; return Array.isArray(v) ? v : v ? [v] : []; };
      const chips = f.options.map(o => {
        const b = h('button', {type: 'button', class: 'chip' + (cur().includes(o) ? ' on' : '')}, o);
        b.onclick = () => {
          let v = cur();
          if (f.max === 1) v = v.includes(o) ? [] : [o];
          else if (v.includes(o)) v = v.filter(x => x !== o);
          else { if (f.max && v.length >= f.max) v = v.slice(1); v = [...v, o]; }
          chips.forEach(c => c.classList.toggle('on', v.includes(c.textContent)));
          set(f.key, f.max === 1 ? (v[0] || '') : v);
        };
        return b;
      });
      return h('div', {class: 'fr'}, f.label ? h('label', {}, f.label) : null, chips);
    }
    const inp = h('input', {type: 'text', class: f.kind || 's', value: A[f.key] || ''});
    if (f.kind === 'n') inp.setAttribute('inputmode', 'numeric');
    inp.oninput = () => set(f.key, inp.value.trim());
    return h('div', {class: 'fr'}, f.label ? h('label', {}, f.label) : null, inp);
  }
  const rating = r => {
    const bs = [1, 2, 3, 4, 5].map(i => h('button', {type: 'button', onclick: () => { const v = A[r.key] === i ? 0 : i; bs.forEach((b, j) => b.classList.toggle('on', j < v)); set(r.key, v || ''); }}));
    bs.forEach((b, j) => b.classList.toggle('on', j < (A[r.key] || 0)));
    return h('div', {class: 'rate'}, h('span', {}, r.label), bs);
  };
  const sections = sc.sections.map(sec => {
    const d = h('details', {class: 'asec'}, h('summary', {}, h('span', {class: 'dot', style: 'background:' + sec.color}), sec.id + ' · ' + sec.title, h('span', {class: 'cnt', id: 'ac' + sec.id}, done(sec) + '/' + sec.questions.length)),
      h('div', {class: 'qs'}, sec.sub ? h('p', {class: 'sub'}, sec.sub) : null,
        sec.questions.map(q => h('div', {class: 'q'}, h('div', {class: 't'}, h('i', {}, q.n), q.title), q.hint ? h('div', {class: 'hint2'}, q.hint) : null, q.fields.map(field)))));
    d.ontoggle = () => { if (d.open) { if (opened && opened !== d) opened.open = false; opened = d; } };
    return d;
  });
  const texts = sc.texts.map(t => { const ta = h('textarea', {rows: 3, placeholder: t.label}); ta.value = A[t.key] || ''; ta.oninput = () => set(t.key, ta.value.trim()); return h('div', {class: 'abox'}, h('h3', {}, t.label), ta); });
  const o = h('div', {class: 'anaov'},
    h('div', {class: 'ah'}, h('b', {}, 'Analisi della gara'), h('span', {id: 'anaSt'}, 'Si salva da sola'), h('button', {onclick: () => { o.remove(); render(); }}, 'Chiudi')),
    h('div', {class: 'ab'}, h('div', {class: 'abox'}, h('h3', {}, 'Come ha funzionato il modello'), sc.ratings.map(rating)), sections, texts,
      h('p', {class: 'sub'}, 'Finita l\'analisi: menù → «Salva i risultati». Le risposte vanno nel Report gara di CalcioManager insieme agli eventi.')));
  document.body.append(o);
}
async function keepAwake() { try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); render(); } });
window.addEventListener('beforeunload', save);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
keepAwake(); render();
