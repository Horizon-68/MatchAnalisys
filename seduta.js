'use strict';
/* La seduta in campo: piano del giorno, disegni, cronometro delle serie, appello, e alla fine com'è andata. Funziona senza rete.
   Qui ci sono solo cognomi, gruppi ed esercizi: niente livelli, niente motivi delle assenze. */
const KEY = 'cm_seduta_v1', $app = document.getElementById('app'), embedded = window.top !== window.self;
let S = load(), tab = 'piano', bid = null, stn = 0, exn = 0, wide = null, eyes = true;
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Memoria piena: manda subito il file al computer.'); } }
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false && k !== '') e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const toast = t => { document.querySelectorAll('.toast').forEach(x => x.remove()); const e = h('div', {class: 'toast', role: 'status'}, t); document.body.append(e); setTimeout(() => e.remove(), 2800); };
const day = (s, o) => new Date(s + 'T12:00:00').toLocaleDateString('it-IT', o || {weekday: 'long', day: 'numeric', month: 'long'});
const num = v => String(v).replace('.', ',');

/* S.pkg = file del computer; S.log[seduta] = {att, blocks: {id: {done, note, sec}}, result, note, sent}; S.sid = seduta aperta; S.T = cronometro */
const cur = () => S.pkg && S.pkg.sessions.find(x => x.session_id === S.sid);
const log = id => (S.log[id] = S.log[id] || {att: {...S.pkg.sessions.find(x => x.session_id === id).attendance}, blocks: {}, result: '', note: '', sent: ''});
const L = () => log(S.sid), B = id => (L().blocks[id] = L().blocks[id] || {done: null, note: '', sec: 0});
const shape = id => { const l = log(id); return JSON.stringify([l.att, Object.fromEntries(Object.entries(l.blocks).filter(([, b]) => b.done !== null || b.note)), l.result, l.note]); };
const blank = id => { const l = log(id); return !l.result && !l.note && !Object.values(l.blocks).some(b => b.done !== null || b.note) && JSON.stringify(l.att) === JSON.stringify(S.pkg.sessions.find(x => x.session_id === id).attendance); };
const todo = () => S.pkg ? S.pkg.sessions.filter(x => !blank(x.session_id) && log(x.session_id).sent !== shape(x.session_id)) : [];
const P = id => S.pkg.players.find(p => p.player_id === id) || {name: '?', short: ''};

function applyPackage(text) {
  const j = JSON.parse(text);
  if (j.format !== 'calciomanager-seduta') throw new Error('Non è un file «Seduta» del computer.');
  if (todo().length && !confirm('C’è una seduta non ancora mandata al computer. La sostituisco comunque?')) return false;
  const t = new Date().toLocaleDateString('sv-SE'), keep = {};
  for (const x of j.sessions) if (S.log && S.log[x.session_id]) keep[x.session_id] = S.log[x.session_id];        // stessa seduta ricaricata: gli appunti restano
  S = {pkg: j, log: keep, sid: j.sessions.length === 1 ? j.sessions[0].session_id : (j.sessions.find(x => x.date === t) || {}).session_id || null, T: null};
  tab = 'piano'; bid = null; persist(); render(); return true;
}
window.loadText = applyPackage;    // usata dall'app unica del vice
function pick() {
  const i = h('input', {type: 'file', accept: '.json,application/json'});
  i.onchange = async () => { const f = i.files[0]; if (!f) return; try { applyPackage(await f.text()); } catch (e) { alert('File non valido: ' + e.message); } };
  i.click();
}
async function send() {
  const xs = todo().length ? todo() : S.pkg.sessions.filter(x => !blank(x.session_id));
  if (!xs.length) return toast('Non hai ancora segnato niente.');
  const out = {format: 'calciomanager-seduta-risultati', version: 1, season_id: S.pkg.season_id, sent: new Date().toISOString(), sessions: xs.map(x => { const l = log(x.session_id);
    return {session_id: x.session_id, attendance: l.att, result: l.result, note: l.note, blocks: x.blocks.filter(b => l.blocks[b.id]).map(b => ({id: b.id, name: nameOf(b), done: l.blocks[b.id].done, minutes: l.blocks[b.id].sec ? Math.max(1, Math.round(l.blocks[b.id].sec / 60)) : null, note: l.blocks[b.id].note}))}; })};
  const name = 'Seduta dal tablet ' + xs[xs.length - 1].date + '.json', blob = new Blob([JSON.stringify(out)], {type: 'application/json'}), file = new File([blob], name, {type: 'application/json'});
  const ok = () => { xs.forEach(x => { log(x.session_id).sent = shape(x.session_id); }); persist(); render(); };
  if (navigator.canShare && navigator.canShare({files: [file]})) { try { await navigator.share({files: [file], title: name}); return ok(); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = h('a', {href: URL.createObjectURL(blob), download: name}); document.body.append(a); a.click(); a.remove(); ok(); toast('File salvato nella cartella Download: caricalo sul computer.');
}

/* ---------- cronometro: vive di orari, quindi resta giusto anche se lo schermo si spegne ---------- */
let audio = null, lock = null, said = null;
const nameOf = b => b.stations.map(s => s.name).join(' + ');
const slot = b => b.minutes / b.stations.length;
function program(b, n) {
  const s = b.stations[n], out = [];
  if (!s.work) return [{k: 'work', n: 1, s: Math.round(slot(b) * 60)}];
  for (let i = 1; i <= (s.series || 1); i++) { out.push({k: 'work', n: i, s: Math.round(s.work * 60)}); if (i < (s.series || 1) && s.rest) out.push({k: 'rest', n: i, s: Math.round(s.rest * 60)}); }
  return out;
}
const left = () => S.T.run ? Math.max(0, (S.T.end - Date.now()) / 1000) : S.T.left;
const mine = (b, n) => S.T && S.T.sid === S.sid && S.T.b === b.id && S.T.n === n;
function beep(f, ms, at = 0) { if (!audio) return; try { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at; o.frequency.value = f; o.connect(g); g.connect(audio.destination); g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(.9, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + ms / 1000); o.start(t); o.stop(t + ms / 1000 + .05); } catch (e) { /* senza suono si va avanti */ } }
const buzz = p => { if (navigator.vibrate) navigator.vibrate(p); };
async function awake() { try { if (S.T && S.T.run && navigator.wakeLock && !lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) { lock = null; } }
const asleep = () => { if (lock) { lock.release().catch(() => {}); lock = null; } };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { awake(); tick(); } });
function count(sec) { const l = S.log[S.T.sid]; if (!l) return; const b = l.blocks[S.T.b] = l.blocks[S.T.b] || {done: null, note: '', sec: 0}; b.sec = (b.sec || 0) + sec; if (b.done === null) b.done = true; }
function go(b, n) {
  const A = window.AudioContext || window.webkitAudioContext; if (!audio && A) audio = new A(); if (audio && audio.state === 'suspended') audio.resume();
  if (!mine(b, n)) { if (S.T && S.T.run && !confirm('Il cronometro sta andando su un altro esercizio. Lo fermo e parto con questo?')) return; if (S.T && S.T.run) halt(); const p = program(b, n); S.T = {sid: S.sid, b: b.id, n, p, i: 0, left: p[0].s, run: false, over: false}; }
  if (S.T.over) { S.T.p.forEach(f => { f.used = 0; }); S.T.i = 0; S.T.left = S.T.p[0].s; S.T.over = false; }
  S.T.run = true; S.T.end = Date.now() + S.T.left * 1000; said = null; beep(880, 250); buzz(80); awake(); persist(); render();
}
/* quanto è passato della fase in corso finisce nei minuti del blocco */
function halt() { const l = left(); count(S.T.p[S.T.i].s - l - (S.T.p[S.T.i].used || 0)); S.T.p[S.T.i].used = S.T.p[S.T.i].s - l; S.T.left = l; S.T.run = false; asleep(); persist(); }
function jump(d) {
  const run = S.T.run; if (run) halt(); const i = S.T.i + d; S.T.over = false;
  if (i >= S.T.p.length) { S.T.over = true; S.T.left = 0; persist(); return render(); }
  S.T.i = Math.max(0, i); S.T.p[S.T.i].used = 0; S.T.left = S.T.p[S.T.i].s; if (run) { S.T.run = true; S.T.end = Date.now() + S.T.left * 1000; said = null; awake(); } persist(); render();
}
function more(s) { if (S.T.over) { S.T.over = false; S.T.left = 0; } if (S.T.run) S.T.end += s * 1000; else S.T.left = Math.max(1, S.T.left + s); S.T.p[S.T.i].s = Math.max(1, S.T.p[S.T.i].s + s); said = null; persist(); paint(); }
function tick() {
  if (!S.T || !S.T.run) return; let moved = false;
  while (S.T.run && Date.now() >= S.T.end) {
    const f = S.T.p[S.T.i], late = Date.now() - S.T.end; count(f.s - (f.used || 0)); f.used = f.s; moved = true;
    if (S.T.i + 1 >= S.T.p.length) { S.T.run = false; S.T.over = true; S.T.left = 0; asleep(); if (late < 4000) { [0, .35, .7].forEach(t => beep(990, 300, t)); buzz([200, 100, 200, 100, 400]); } }
    else { S.T.i++; const g = S.T.p[S.T.i]; g.used = 0; S.T.end += g.s * 1000; said = null; if (late < 4000) { beep(g.k === 'rest' ? 520 : 990, 700); buzz(g.k === 'rest' ? [300, 100, 300] : 500); } }
  }
  if (moved) { persist(); return render(); }
  const n = Math.ceil(left()); if (n <= 3 && n > 0 && said !== n) { said = n; beep(700, 120); }
  paint();
}
setInterval(tick, 200);
const clock = s => { s = Math.ceil(s - .05); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const phase = () => { const f = S.T.p[S.T.i], tot = S.T.p.filter(x => x.k === 'work').length; return S.T.over ? 'Finito' : f.k === 'rest' ? 'Recupero' : tot > 1 ? 'Serie ' + f.n + ' di ' + tot : 'Lavoro'; };
function paint() {
  document.querySelectorAll('[data-clock]').forEach(e => { e.textContent = clock(left()); });
  document.querySelectorAll('[data-fill]').forEach(e => { e.style.width = (S.T.over ? 100 : 100 * (1 - left() / S.T.p[S.T.i].s)) + '%'; });
}

/* ---------- schermate ---------- */
const KINDS = {me: ['c', 'cerchio blu'], opp: ['q', 'quadrato verde'], gk: ['g', 'cerchio bianco'], joker: ['j', 'cerchio arancio'], pass: ['', 'freccia grigia'], run: ['', 'freccia blu tratteggiata'], dribble: ['', 'freccia blu intera'], opp_run: ['', 'freccia verde tratteggiata']};
const doseText = s => s.work ? (s.series || 1) + ' × ' + num(s.work) + '’' + (s.rest && s.series > 1 ? ', recupero ' + num(s.rest) + '’' : '') : '';
const lines = t => t.split('\n').map(x => x.trim()).filter(Boolean);
function bar(...right) {
  const s = cur();
  return h('div', {class: 'top'}, bid ? h('button', {onclick: () => { bid = null; render(); }}, '‹ Piano') : s && S.pkg.sessions.length > 1 ? h('button', {onclick: () => { S.sid = null; persist(); render(); }}, '‹ Sedute') : null,
    h('div', {class: 'tt'}, h('b', {}, s ? day(s.date) : 'Sedute'), h('small', {}, s ? s.theme || 'senza tema' : 'file del ' + new Date(S.pkg.exported).toLocaleDateString('it-IT', {day: 'numeric', month: 'long'}))), h('span', {class: 'sp'}), right);
}
function sendBtn() { const n = todo().length, any = S.pkg.sessions.some(x => !blank(x.session_id)); return h('button', {class: n ? 'p' : '', disabled: !any, onclick: send}, n || !any ? 'Manda al computer' : 'Manda di nuovo'); }
function list() {
  return [bar(embedded ? null : h('button', {onclick: pick}, 'Carica un file'), sendBtn()), h('div', {class: 'body'}, h('div', {class: 'col'}, S.pkg.sessions.map(x => h('button', {class: 'row big', onclick: () => { S.sid = x.session_id; tab = 'piano'; bid = null; persist(); render(); }},
    h('span', {class: 't'}, h('b', {}, day(x.date)), h('small', {}, [x.theme, x.blocks.reduce((a, b) => a + b.minutes, 0) + ' minuti'].filter(Boolean).join(' · ')), blank(x.session_id) ? null : h('em', {}, log(x.session_id).sent === shape(x.session_id) ? 'mandata' : 'da mandare')), h('i', {class: 'ch'}, '›')))))];
}
const tabs = () => h('div', {class: 'tabs', role: 'group'}, [['piano', 'Piano'], ['appello', 'Appello'], ['fine', 'Com’è andata']].map(([k, t]) => h('button', {class: tab === k ? 'on' : '', 'aria-pressed': String(tab === k), onclick: () => { tab = k; render(); }}, t)));
function plan() {
  let t = 0; const s = cur();
  return h('div', {class: 'col'}, s.focus ? h('div', {class: 'focus'}, h('b', {}, s.focus.name.split(':')[0] + ' · ' + s.focus.stage_name), h('span', {}, s.focus.text), coach(s)) : null, s.blocks.map(b => {
    const from = t, l = L().blocks[b.id] || {}; t += b.minutes; const on = S.T && S.T.sid === S.sid && S.T.b === b.id && !S.T.over;
    return h('button', {class: 'row' + (l.done ? ' done' : l.done === false ? ' no' : '') + (on ? ' now' : ''), onclick: () => { bid = b.id; stn = on ? S.T.n : 0; exn = 0; render(); }}, h('span', {class: 'mm'}, h('b', {}, b.minutes + '’'), h('small', {}, from + '’-' + t + '’')),
      h('span', {class: 't'}, b.stations.map(x => h('span', {class: 'ln'}, h('b', {}, x.name), h('small', {}, x.items.map(i => i.title).join(' · ') || x.guide)))), l.done ? h('i', {class: 'ok'}, '✓') : l.done === false ? h('i', {class: 'ko'}, 'non fatto') : h('i', {class: 'ch'}, '›'));
  }), material(s));
}
/* dalla scheda dell'allenatore: dove guardare e le domande della tappa. I file fatti prima non le hanno */
const coach = s => { const c = s.focus && s.focus.coach; return c ? h('div', {class: 'ch-in'}, h('h4', {}, 'Dove guardare'), h('p', {}, c.look), h('h4', {}, 'Le domande'), h('ul', {}, c.asks.map(q => h('li', {}, '«' + q + '»')))) : null; };
function material(s) {
  const m = {}; for (const b of s.blocks) for (const x of b.stations) for (const k of x.material.split(/[,;]/)) if (k.trim()) m[k.trim().toLowerCase()] = k.trim();
  return Object.keys(m).length ? h('details', {class: 'card'}, h('summary', {}, 'Da portare in campo'), h('p', {}, Object.values(m).join(', '))) : null;
}
function roll() {
  const l = L(), all = [...S.pkg.players].sort((a, b) => a.name.localeCompare(b.name, 'it')), n = v => all.filter(p => l.att[p.player_id] === v).length, un = all.length - n('P') - n('A');
  const set = (id, v) => { if (l.att[id] === v) delete l.att[id]; else l.att[id] = v; persist(); render(); };
  return h('div', {class: 'col wide'}, h('div', {class: 'sum'}, h('span', {}, h('b', {}, n('P')), ' presenti'), h('span', {}, h('b', {}, n('A')), ' assenti'), un ? h('button', {onclick: () => { all.forEach(p => { if (!l.att[p.player_id]) l.att[p.player_id] = 'P'; }); persist(); render(); }}, 'Presenti gli altri ' + un) : h('span', {class: 'okk'}, 'appello completo')),
    h('div', {class: 'roll'}, all.map(p => h('div', {class: 'pl ' + (l.att[p.player_id] || '')}, h('span', {}, p.name), h('button', {class: 'P', 'aria-pressed': String(l.att[p.player_id] === 'P'), onclick: () => set(p.player_id, 'P')}, 'C’è'), h('button', {class: 'A', 'aria-pressed': String(l.att[p.player_id] === 'A'), onclick: () => set(p.player_id, 'A')}, 'Manca')))),
    h('p', {class: 'hint'}, 'Il motivo delle assenze si scrive sul computer.'));
}
const area = (val, ph, save) => h('textarea', {rows: 3, maxlength: 2000, placeholder: ph, value: val, 'aria-label': ph, oninput: e => { save(e.target.value); persist(); }});
function end() {
  const s = cur(), l = L(), seg = (v, xs, f) => h('div', {class: 'seg'}, xs.map(([k, t]) => h('button', {class: v === k ? 'on ' + k : '', 'aria-pressed': String(v === k), onclick: () => { f(v === k ? null : k); persist(); render(); }}, t)));
  return h('div', {class: 'col'}, s.focus ? h('div', {class: 'card'}, h('h3', {}, 'La tappa è riuscita?'), h('p', {}, h('b', {}, s.focus.name.split(':')[0] + ' · ' + s.focus.stage_name.toLowerCase() + '. '), s.focus.text), h('p', {class: 'q'}, 'Il percorso è acquisito quando: ' + s.focus.done),
      seg(l.result, [['yes', 'Sì'], ['part', 'A tratti'], ['no', 'Non ancora']], k => { l.result = k || ''; }), h('p', {class: 'hint'}, 'Giudichi la squadra, non i singoli. Se non hai visto abbastanza, lascia vuoto.')) : null,
    h('div', {class: 'card'}, h('h3', {}, 'Che cosa avete fatto'), s.blocks.map(b => { const x = L().blocks[b.id] || {}; return h('div', {class: 'bk'}, h('span', {}, h('b', {}, nameOf(b)), h('small', {}, [x.sec ? Math.max(1, Math.round(x.sec / 60)) + ' minuti di cronometro' : '', x.note].filter(Boolean).join(' · '))), seg(x.done === true ? 'yes' : x.done === false ? 'no' : '', [['yes', 'Fatto'], ['no', 'No']], k => { B(b.id).done = k === 'yes' ? true : k === 'no' ? false : null; })); })),
    h('div', {class: 'card'}, h('h3', {}, 'Appunti'), area(l.note, 'Che cosa ha funzionato, che cosa cambiare', v => { l.note = v; })),
    h('div', {class: 'fin'}, sendBtn()));
}
/* un blocco: disegno grande, punti chiave, gruppi, cronometro */
function block() {
  const s = cur(), b = s.blocks.find(x => x.id === bid), i = s.blocks.indexOf(b), st = b.stations[stn] || b.stations[0]; exn = Math.min(exn, Math.max(0, st.items.length - 1));
  const it = st.items[exn], ex = it && it.ex && S.pkg.exercises[it.ex], x = L().blocks[b.id] || {}, near = s.blocks[i + 1];
  const pts = lines(st.points || (ex ? ex.points : ''));
  const pic = ex ? ex.drawings.map(d => h('figure', {}, d.title ? h('figcaption', {}, d.title) : null, h('img', {src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d.svg), alt: d.title || ex.title, onclick: () => { wide = d; render(); }}),
    d.steps.length ? h('ol', {}, d.steps.map(q => h('li', {}, q.n ? h('i', {}, q.n) : null, q.text))) : null, d.legend.length ? h('p', {class: 'leg'}, d.legend.filter(q => KINDS[q.k] && q.k !== 'mini').map(q => KINDS[q.k][1] + ': ' + q.text).join(' · ')) : null)) : [];
  return [bar(near ? h('button', {onclick: () => { bid = near.id; stn = 0; exn = 0; render(); }}, 'Dopo: ' + near.stations[0].name + ' ›') : h('button', {onclick: () => { bid = null; tab = 'fine'; render(); }}, 'Com’è andata ›')),
    h('div', {class: 'body'}, h('div', {class: 'blk' + (pic.length ? '' : ' nopic')},
      h('div', {class: 'left'}, b.stations.length > 1 ? h('div', {class: 'tabs in'}, b.stations.map((q, n) => h('button', {class: n === stn ? 'on' : '', onclick: () => { stn = n; exn = 0; render(); }}, q.name))) : null,
        st.items.length > 1 ? h('div', {class: 'chips'}, st.items.map((q, n) => h('button', {class: n === exn ? 'on' : '', onclick: () => { exn = n; render(); }}, q.title))) : null,
        h('h2', {}, it ? it.title : st.name), h('p', {class: 'meta'}, [st.name, st.guide && 'guida: ' + st.guide, st.space, doseText(st) || num(slot(b)) + ' minuti'].filter(Boolean).join(' · ')), pic.length ? h('div', {class: 'pics' + (pic.length > 1 ? ' many' : '')}, pic) : null),
      h('div', {class: 'right'}, pts.length ? h('div', {class: 'card key'}, h('h3', {}, 'Punti chiave'), h('ul', {}, pts.map(q => h('li', {}, q)))) : null,
        st.theme && s.focus && s.focus.coach ? h('details', {class: 'card focus', open: eyes, ontoggle: e => { eyes = e.target.open; }}, h('summary', {}, 'Dalla scheda dell’allenatore'), coach(s)) : null,
        it && it.text ? h('div', {class: 'card'}, lines(it.text).map(q => h('p', {}, q))) : null,
        ex && ex.description ? h('details', {class: 'card', open: !pic.length}, h('summary', {}, 'Come si svolge'), lines(ex.description).map(q => h('p', {}, q))) : null,
        ex && ex.variants ? h('details', {class: 'card'}, h('summary', {}, 'Varianti'), h('ul', {}, lines(ex.variants).map(q => h('li', {}, q)))) : null,
        b.groups.length ? h('div', {class: 'grs'}, b.groups.map(g => h('div', {class: 'gr'}, h('b', {}, h('i', {style: 'background:' + g.color}), g.name), g.players.map(p => h('span', {class: L().att[p] === 'A' ? 'gone' : ''}, P(p).name))))) : null,
        h('div', {class: 'card'}, area(x.note || '', 'Appunto su questo esercizio', v => { B(b.id).note = v; }), h('div', {class: 'seg'}, [[true, 'Fatto', 'yes'], [false, 'Non fatto', 'no']].map(([v, t, c]) => h('button', {class: x.done === v ? 'on ' + c : '', 'aria-pressed': String(x.done === v), onclick: () => { const k = B(b.id); k.done = k.done === v ? null : v; persist(); render(); }}, t))))))),
    timer(b, stn)];
}
function timer(b, n) {
  if (!mine(b, n)) { const p = program(b, n); return h('div', {class: 'tm idle'}, S.T && S.T.run ? mini() : null, h('div', {class: 'big'}, clock(p[0].s)), h('div', {class: 'inf'}, doseText(b.stations[n]) || num(slot(b)) + ' minuti'), h('button', {class: 'go', onclick: () => go(b, n)}, 'Via')); }
  const f = S.T.p[S.T.i];
  return h('div', {class: 'tm ' + (S.T.over ? 'over' : f.k) + (S.T.run ? ' run' : '')}, h('div', {class: 'bar'}, h('i', {'data-fill': true})), h('div', {class: 'big', 'data-clock': true}), h('div', {class: 'inf'}, h('b', {}, phase()), S.T.over ? null : S.T.p[S.T.i + 1] ? h('small', {}, 'poi ' + (S.T.p[S.T.i + 1].k === 'rest' ? 'recupero ' : 'serie ' + S.T.p[S.T.i + 1].n + ', ') + clock(S.T.p[S.T.i + 1].s)) : h('small', {}, 'ultima')),
    h('div', {class: 'ctl'}, h('button', {'aria-label': 'Indietro di una fase', onclick: () => jump(S.T.over ? 0 : -1)}, '⏮'), h('button', {onclick: () => more(30)}, '+30″'), S.T.over ? null : h('button', {'aria-label': 'Salta alla fase dopo', onclick: () => jump(1)}, '⏭'),
      h('button', {class: 'go', onclick: () => { if (S.T.run) { halt(); render(); } else go(b, n); }}, S.T.run ? 'Pausa' : S.T.over ? 'Ancora' : 'Via')));
}
const mini = () => h('button', {class: 'mini', onclick: () => { S.sid = S.T.sid; bid = S.T.b; stn = S.T.n; exn = 0; persist(); render(); }}, h('span', {'data-clock': true}), ' ' + phase());
function render() {
  const old = document.querySelector('.body'), y = old && old.dataset.k === [S.sid, tab, bid, stn].join() ? old.scrollTop : 0;
  if (wide) return $app.replaceChildren(h('div', {class: 'zoom', onclick: () => { wide = null; render(); }}, h('img', {src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(wide.svg), alt: ''}), h('span', {}, 'Tocca per chiudere'), S.T && !S.T.over ? h('div', {class: 'zt'}, h('b', {'data-clock': true}), ' ' + phase()) : null)), S.T && paint();
  if (!S.pkg || !S.pkg.sessions.length) return $app.replaceChildren(h('div', {class: 'empty'}, h('h2', {}, 'La seduta in campo'), 'Sul computer apri Allenamenti › Sedute, tocca «Tablet» e scarica il file. Poi caricalo qui.', h('div', {}, h('button', {onclick: pick}, 'Carica il file'))));
  const s = cur();
  $app.replaceChildren(...(!s ? list() : bid && s.blocks.some(b => b.id === bid) ? block() : [bar(S.pkg.sessions.length === 1 && !embedded ? h('button', {onclick: pick}, 'Carica un file') : null), h('div', {class: 'body'}, tabs(), tab === 'appello' ? roll() : tab === 'fine' ? end() : plan()), S.T && !S.T.over ? h('div', {class: 'tm small'}, mini()) : null]).flat().filter(Boolean));
  const n = document.querySelector('.body'); if (n) { n.dataset.k = [S.sid, tab, bid, stn].join(); n.scrollTop = y; }
  if (S.T) paint();
}
if (S.pkg) S.log = S.log || {};
if (S.T && S.T.run) tick();
render(); awake();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
