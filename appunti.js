'use strict';
/* Appunti gara: time code + appunti dettati. Funziona anche senza rete; nessun dato esce dal telefono se non nel file che esporti. */
const KEY = 'cm_appunti_v1';
const $app = document.getElementById('app');
let S = load(), tick = null, sheet = null, rec = null;
function load() { try { return Object.assign({clock: {}, notes: [], offset: 0}, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { return {clock: {}, notes: [], offset: 0}; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Memoria piena: esporta subito il file.'); } }
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else e.setAttribute(k, v);
  }
  for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/-/g, '').slice(0, 20);
const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.max(0, s) % 60).padStart(2, '0');
function toast(t) { const e = h('div', {class: 'toast'}, t); document.body.append(e); setTimeout(() => e.remove(), 3000); }
const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

/* ---- audio in IndexedDB (i file audio sono grandi: non vanno in localStorage) ---- */
const idb = () => new Promise((ok, ko) => { const r = indexedDB.open('cm_appunti_audio', 1); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
async function audioPut(id, blob) { const db = await idb(); return new Promise((ok, ko) => { const t = db.transaction('a', 'readwrite'); t.objectStore('a').put(blob, id); t.oncomplete = ok; t.onerror = () => ko(t.error); }); }
async function audioGet(id) { const db = await idb(); return new Promise((ok, ko) => { const r = db.transaction('a').objectStore('a').get(id); r.onsuccess = () => ok(r.result || null); r.onerror = () => ko(r.error); }); }
async function audioDel(id) { try { const db = await idb(); db.transaction('a', 'readwrite').objectStore('a').delete(id); } catch (e) {} }

/* ---- cronometro (stessa logica del Rilevatore: i tempi si contano dal fischio) ---- */
const hm = () => (S.pkg && S.pkg.match.half_minutes) || 40;
function phase() { const c = S.clock; return !c.h1 ? 'pre' : !c.h1e ? 'h1' : !c.h2 ? 'int' : !c.h2e ? 'h2' : 'end'; }
function elapsed(now) { const c = S.clock, p = phase(); return p === 'h1' ? Math.floor((now - c.h1) / 1000) : p === 'h2' ? Math.floor((now - c.h2) / 1000) : p === 'int' ? Math.floor((c.h1e - c.h1) / 1000) : p === 'end' ? Math.floor((c.h2e - c.h2) / 1000) : 0; }
function stamp(now = Date.now()) {            // {half, t} del momento, oppure null prima del fischio
  const p = phase(); if (p === 'pre') return null;
  return {half: p === 'h2' || p === 'end' ? 2 : 1, t: elapsed(now)};
}
const shownClock = (st) => mmss((st.half === 2 ? hm() * 60 : 0) + st.t);
const PH_LABEL = {pre: 'Inizio 1° tempo', h1: 'Fine 1° tempo', int: 'Inizio 2° tempo', h2: 'Fine gara', end: 'Gara conclusa'};
const PH_NAME = {pre: 'Prima del fischio', h1: '1° tempo', int: 'Intervallo', h2: '2° tempo', end: 'Fine gara'};
function advance() {
  const p = phase(), now = Date.now(), c = S.clock;
  const msg = {h1: 'Fine del primo tempo?', h2: 'Fine della gara?'}[p];
  if (msg && !confirm(msg)) return;
  if (p === 'pre') c.h1 = now; else if (p === 'h1') c.h1e = now; else if (p === 'int') c.h2 = now; else if (p === 'h2') c.h2e = now; else return;
  buzz(60); save(); render();
}

/* ---- appunti ---- */
function openSheet(note) {
  const st = note ? {half: note.half, t: note.t_sec} : stamp();
  if (!st) { toast('Premi prima «Inizio 1° tempo» al fischio.'); return; }
  buzz(30);
  const state = {id: note ? note.client_id : 'ap-' + uid(), half: st.half, t: st.t, tag: note ? note.tag || '' : '', audio: note ? !!note.audio : false, blob: null};
  const ta = h('textarea', {placeholder: 'Detta o scrivi…', value: note ? note.text : ''});
  const chips = [['Nostro', 'NOSTRO'], ['Avversario', 'AVV'], ['Da allenare', 'ALL']].map(([l, k]) => {
    const c = h('button', {class: 'chip' + (state.tag === k ? ' on' : ''), onclick: () => { state.tag = state.tag === k ? '' : k; chips.forEach((x, i) => x.classList.toggle('on', state.tag === ['NOSTRO', 'AVV', 'ALL'][i])); }}, l); return c; });
  const recBtn = h('button', {class: 'rec off', onclick: toggleRec}, state.audio ? 'Audio ✓' : 'Registra audio');
  async function toggleRec() {
    if (rec) { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const mt = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
      const r = new MediaRecorder(stream, mt ? {mimeType: mt} : undefined), parts = [];
      r.ondataavailable = e => e.data.size && parts.push(e.data);
      r.onstop = () => { stream.getTracks().forEach(t => t.stop()); state.blob = new Blob(parts, {type: r.mimeType || 'audio/mp4'}); state.audio = true; rec = null; recBtn.classList.add('off'); recBtn.textContent = 'Audio ✓ (rifai)'; };
      r.start(); rec = r; recBtn.classList.remove('off'); recBtn.textContent = '■ Ferma audio';
    } catch (e) { toast('Microfono non disponibile: consenti l\'accesso nelle impostazioni.'); }
  }
  const close = () => { if (rec) { try { rec.stop(); } catch (e) {} rec = null; } sheet.remove(); sheet = null; render(); };
  const ok = async () => {
    if (rec) { rec.stop(); await new Promise(r => setTimeout(r, 400)); }
    const text = ta.value.trim();
    if (!text && !state.audio) { close(); return; }
    const end = stamp(); const n = {client_id: state.id, half: state.half, t_sec: state.t, t_end: end && end.half === state.half ? end.t : state.t, text: text || '(solo audio)', tag: state.tag, audio: state.audio};
    if (state.blob) await audioPut(n.client_id, state.blob);
    const i = S.notes.findIndex(x => x.client_id === n.client_id); if (i >= 0) S.notes[i] = n; else S.notes.push(n);
    save(); close(); toast('Appunto salvato.');
  };
  sheet = h('div', {class: 'sheet'},
    h('div', {class: 'sh'}, h('b', {}, shownClock(st)), h('span', {}, st.half === 1 ? '1° tempo' : '2° tempo')),
    ta, h('p', {class: 'hint'}, 'Tocca il microfono sulla tastiera per dettare. Il tempo segnato è quello di quando hai aperto l\'appunto.'),
    h('div', {class: 'chips'}, chips),
    h('div', {class: 'act'}, h('button', {onclick: close}, 'Annulla'), recBtn, h('button', {class: 'ok', onclick: ok}, 'Salva')));
  document.body.append(sheet);
  setTimeout(() => ta.focus(), 50);
}
const TAGS = {NOSTRO: 'Nostro', AVV: 'Avversario', ALL: 'Da allenare'};
async function playAudio(n) { const b = await audioGet(n.client_id); if (!b) { toast('Audio non trovato.'); return; } const a = new Audio(URL.createObjectURL(b)); a.play().catch(() => toast('Non riesco a riprodurre l\'audio.')); }
function del(n) { if (!confirm('Eliminare questo appunto?')) return; S.notes = S.notes.filter(x => x !== n); audioDel(n.client_id); save(); render(); }

/* ---- file per il mister ---- */
function results() {
  const off = S.offset || 0;
  return {format: 'calciomanager-risultati', version: 1, match_id: S.pkg ? S.pkg.match.match_id : null, half_minutes: hm(), exported: new Date().toISOString(), clock: S.clock, source: 'appunti',
    events: S.notes.map(n => ({client_id: n.client_id, half: n.half, t_sec: Math.max(0, n.t_sec + off), team: 'OWN', kind: 'NOTA', player_id: null, player2_id: null, detail: null,
      note: (n.tag ? '[' + TAGS[n.tag] + '] ' : '') + n.text}))};
}
async function shareFiles(files, title) {
  if (navigator.canShare && navigator.canShare({files})) { try { await navigator.share({files, title}); return true; } catch (e) { if (e.name === 'AbortError') return true; } }
  for (const f of files) { const a = h('a', {href: URL.createObjectURL(f), download: f.name}); document.body.append(a); a.click(); a.remove(); }
  toast('File salvato.'); return false;
}
async function exportNotes() {
  if (!S.pkg) { toast('Prima carica il pacchetto gara (menù), così gli appunti vanno alla partita giusta.'); return; }
  if (!S.notes.length) { toast('Nessun appunto da esportare.'); return; }
  const name = 'Appunti gara ' + new Date().toLocaleDateString('sv-SE') + '.json';
  await shareFiles([new File([JSON.stringify(results())], name, {type: 'application/json'})], name);
}
async function exportAudio() {
  const files = [];
  for (const n of S.notes.filter(x => x.audio)) { const b = await audioGet(n.client_id); if (b) files.push(new File([b], 'Appunto ' + n.half + 'T ' + shownClock({half: n.half, t: n.t_sec}).replace(':', '-') + (b.type.includes('webm') ? '.webm' : '.m4a'), {type: b.type})); }
  if (!files.length) { toast('Nessun audio registrato.'); return; }
  await shareFiles(files, 'Audio appunti gara');
}
function loadPackage() {
  const inp = h('input', {type: 'file', accept: '.json,application/json'});
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (j.format !== 'calciomanager-pacchetto') throw new Error('Non è un pacchetto gara.'); S.pkg = j; save(); render(); toast('Partita: ' + j.match.home + ' - ' + j.match.away); }
    catch (e) { alert('File non valido: ' + e.message); }
  };
  inp.click();
}
function menu() {
  const m = h('div', {class: 'menu', onclick: e => { if (e.target === m) m.remove(); }}, h('div', {},
    h('button', {onclick: () => { m.remove(); exportNotes(); }}, 'Salva il file per il mister'),
    h('button', {onclick: () => { m.remove(); exportAudio(); }}, 'Salva gli audio'),
    h('button', {onclick: () => { m.remove(); loadPackage(); }}, S.pkg ? 'Cambia pacchetto gara' : 'Carica il pacchetto gara'),
    h('button', {onclick: () => { m.remove(); const v = prompt('Sposta tutti gli appunti di quanti secondi? (es. 5 oppure -8)', String(S.offset || 0)); if (v !== null && !isNaN(parseInt(v))) { S.offset = parseInt(v); save(); toast('Spostamento: ' + S.offset + ' s'); } }}, 'Allinea con l\'orologio del tablet (' + (S.offset || 0) + ' s)'),
    h('button', {class: 'r', onclick: () => { m.remove(); if (confirm('Cancellare tutti gli appunti e il cronometro?')) { S.notes.forEach(n => audioDel(n.client_id)); S = {clock: {}, notes: [], offset: 0, pkg: S.pkg}; save(); render(); } }}, 'Nuova partita (cancella tutto)')));
  document.body.append(m);
}

/* ---- schermata ---- */
function render() {
  const p = phase();
  const title = S.pkg ? S.pkg.match.home + ' – ' + S.pkg.match.away : 'Partita senza pacchetto';
  const clock = h('div', {class: 'clock'}, h('div', {class: 'p', id: 'ph'}, PH_NAME[p]), h('div', {class: 't', id: 'tm'}, '00:00'));
  const notes = [...S.notes].sort((a, b) => b.half - a.half || b.t_sec - a.t_sec);
  $app.replaceChildren(
    h('div', {class: 'head'}, h('div', {}, h('b', {}, title), h('small', {}, S.pkg ? S.pkg.match.date : 'Carica il pacchetto dal menù per abbinare la partita')), h('button', {onclick: menu, style: 'font-size:26px;padding:0 4px'}, '⋯')),
    clock,
    h('button', {class: 'phase' + (p === 'pre' || p === 'int' ? ' go' : ''), onclick: advance, disabled: p === 'end'}, PH_LABEL[p]),
    h('button', {class: 'big', disabled: p === 'pre', onclick: () => openSheet()}, '🎙 Appunto'),
    h('div', {class: 'list'}, notes.length ? notes.map(n => h('div', {class: 'n'},
      h('div', {class: 'tc'}, h('span', {}, shownClock({half: n.half, t: n.t_sec}) + ' · ' + (n.half === 1 ? '1° tempo' : '2° tempo') + (n.tag ? ' · ' + TAGS[n.tag] : '')), n.audio ? h('span', {}, '🔊') : null),
      h('div', {class: 'tx'}, n.text),
      h('div', {class: 'row'}, h('button', {onclick: () => openSheet(n)}, 'Modifica'), n.audio ? h('button', {onclick: () => playAudio(n)}, 'Ascolta') : null, h('button', {class: 'd', onclick: () => del(n)}, 'Elimina')))) :
      h('div', {class: 'empty'}, p === 'pre' ? 'Al fischio d\'inizio premi «Inizio 1° tempo». Poi, quando vuoi fissare un appunto, premi «Appunto» e detta.' : 'Nessun appunto ancora.')),
    h('div', {class: 'bar'}, h('button', {class: 'p', onclick: exportNotes}, 'Salva il file per il mister')));
  paintClock();
}
function paintClock() { const t = document.getElementById('tm'); if (!t) return; const st = stamp(); t.textContent = st ? shownClock(st) : '00:00'; const p = document.getElementById('ph'); if (p) p.textContent = PH_NAME[phase()]; }
setInterval(paintClock, 500);
async function keepAwake() { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', keepAwake); keepAwake();
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
