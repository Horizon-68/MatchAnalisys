'use strict';
/* Gruppi di allenamento sul tablet: si guardano a caratteri grandi oppure si spostano i giocatori; poi il file torna al computer.
   Le contrapposizioni si vedono su due mezzi campi (regole dei posti in campo.js, le stesse del computer).
   Qui non ci sono livelli né criteri: solo cognome, ruolo, gruppo e posto. */
const KEY = 'cm_gruppi_v1';
const $app = document.getElementById('app');
let S = load(), sid = null, edit = false, sel = null, undo = [];
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Memoria piena: invia subito il file al computer.'); } }
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const toast = t => { const e = h('div', {class: 'toast'}, t); document.body.append(e); setTimeout(() => e.remove(), 2800); };
const clone = x => JSON.parse(JSON.stringify(x));
const P = id => S.pkg.players.find(p => p.player_id === id) || {name: '?', short: ''};
const dark = c => { const n = parseInt(String(c).slice(1), 16); return .299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255) < 150; };

/* S.pkg = file del computer; S.work[set_id] = disposizione attuale {groups:[[id]], rest, out, absent, free} */
const base = s => { const inn = new Set([...s.groups.flatMap(g => g.players), ...s.rest]), w = {groups: s.groups.map(g => [...g.players]), rest: [...s.rest], out: [], absent: [], free: S.pkg.players.map(p => p.player_id).filter(i => !inn.has(i))};
  if (s.field) { w.pos = {...s.field.pos}; w.mod = s.field.sides.map(x => x.module); w.flip = s.field.sides.map(x => x.flip); s.field.sides.forEach((_, k) => arrange(s, w, k)); }
  return w; };
const work = s => (S.work[s.set_id] = S.work[s.set_id] || base(s));
const shape = w => JSON.stringify([w.groups.map(g => [...g].sort()), [...w.rest].sort(), [...w.out].sort(), [...w.absent].sort(), w.mod || 0, w.pos ? w.groups.flat().map(i => i + ':' + (w.pos[i] || 0)).sort() : 0]);   // il verso del campo è solo per guardare
/* ---- contrapposizioni ---- */
const module = code => S.pkg.modules.find(m => m.code === code) || S.pkg.modules[0];
function arrange(s, w, k) {
  const x = s.field.sides[k], ids = w.groups[x.g], slots = Campo.slots(module(w.mod[k]), x.depts, ids.some(i => P(i).gk));
  return {slots, at: Campo.place(ids, slots, w.pos, P)};
}
const goalTop = (w, k) => (k === 0) !== w.flip[k];
const changed = s => S.work[s.set_id] && shape(S.work[s.set_id]) !== shape(base(s));
const unsent = () => S.pkg && S.pkg.sets.some(s => changed(s) && S.sent[s.set_id] !== shape(S.work[s.set_id]));

function applyPackage(text) {
  const j = JSON.parse(text);
  if (j.format !== 'calciomanager-gruppi') throw new Error('Non è un file «Gruppi» del computer.');
  if (unsent() && !confirm('Ci sono spostamenti non ancora mandati al computer. Sostituire comunque i gruppi?')) return false;
  S = {pkg: j, work: {}, sent: {}}; undo = []; sel = null; edit = false; sid = j.sets.length === 1 ? j.sets[0].set_id : null;
  persist(); render(); return true;
}
window.loadText = applyPackage;    // usata dall'app unica del vice
function loadPackage() {
  const inp = h('input', {type: 'file', accept: '.json,application/json'});
  inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { applyPackage(await f.text()); } catch (e) { alert('File non valido: ' + e.message); } };
  inp.click();
}
/* solo i posti di chi sta su un campo */
const posOf = (s, w) => Object.fromEntries(s.field.sides.flatMap(x => w.groups[x.g]).filter(i => w.pos[i]).map(i => [i, w.pos[i]]));
async function send() {
  const sets = S.pkg.sets.filter(changed);
  if (!sets.length) return toast('Non hai spostato nessuno.');
  const out = {format: 'calciomanager-gruppi-risultati', version: 1, season_id: S.pkg.season_id, exported: S.pkg.exported, sent: new Date().toISOString(),
    sets: sets.map(s => { const w = work(s); return {set_id: s.set_id, name: s.name, rev: s.rev, groups: s.groups.map((g, i) => ({name: g.name, color: g.color, players: w.groups[i]})), rest: w.rest, out: w.out, absent: w.absent, ...(s.field ? {field: {pos: posOf(s, w), modules: w.mod}} : {})}; })};
  const name = 'Gruppi dal tablet ' + new Date().toLocaleDateString('sv-SE') + '.json';
  const blob = new Blob([JSON.stringify(out)], {type: 'application/json'}), file = new File([blob], name, {type: 'application/json'});
  const ok = () => { sets.forEach(s => { S.sent[s.set_id] = shape(work(s)); }); persist(); render(); };
  if (navigator.canShare && navigator.canShare({files: [file]})) { try { await navigator.share({files: [file], title: name}); return ok(); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = h('a', {href: URL.createObjectURL(blob), download: name}); document.body.append(a); a.click(); a.remove(); ok();
  toast('File salvato nella cartella Download: caricalo sul computer.');
}

/* ---- spostare: tieni premuto e trascina, oppure tocca il nome e poi il gruppo ---- */
const cur = () => S.pkg.sets.find(s => s.set_id === sid);
const LOW = ['free', 'out', 'absent'];
const listOf = (w, z) => /^g\d+$/.test(z) ? w.groups[+z.slice(1)] : w[z];
const where = (w, id) => { const g = w.groups.findIndex(x => x.includes(id)); return g >= 0 ? 'g' + g : ['rest', ...LOW].find(z => w[z].includes(id)); };
function move(id, z, other, slot) {
  const w = work(cur()), from = where(w, id), was = w.pos && w.pos[id], his = other && w.pos && w.pos[other];
  if (!from || (from === z && !(slot && slot !== was))) { sel = null; return render(); }
  undo.push([sid, clone(w)]);
  const a = listOf(w, from), b = listOf(w, z);
  if (from !== z) { if (other) { a[a.indexOf(id)] = other; b[b.indexOf(other)] = id; } else { a.splice(a.indexOf(id), 1); b.push(id); } }
  if (w.pos) { delete w.pos[id]; if (other) { delete w.pos[other]; if (his) w.pos[id] = his; if (was) w.pos[other] = was; } else if (slot) w.pos[id] = slot; }
  sel = null; persist(); render();
}
let D = null;
function target(x, y) {
  const e = document.elementFromPoint(x, y), z = e && e.closest('[data-z]'), c = e && e.closest('[data-p]');
  const t = {z: z && z.dataset.z, zel: z, p: c && c.dataset.p, cel: c};
  if (z && z.classList.contains('area')) { const q = Campo.nearest(z, x, y); if (q) { t.slot = +q.dataset.slot; t.zel = q; } }
  t.swap = t.p && t.p !== D.id && (t.z !== D.from || (t.slot && t.slot !== work(cur()).pos[D.id])) && /^(g\d+|rest)$/.test(t.z) && /^(g\d+|rest)$/.test(D.from);
  return t;
}
const unmark = () => document.querySelectorAll('.over,.swap').forEach(e => e.classList.remove('over', 'swap'));
function down(ev, id) {
  if (!edit || ev.button) return;
  D = {id, el: ev.currentTarget, x: ev.clientX, y: ev.clientY, from: where(work(cur()), id), on: false, touch: ev.pointerType !== 'mouse'};
  if (D.touch) D.t = setTimeout(start, 220);
}
function start() { if (!D) return; D.on = true; D.g = D.el.cloneNode(true); D.g.classList.add('ghost'); document.body.append(D.g); D.el.classList.add('off'); place(D.x, D.y); if (navigator.vibrate) navigator.vibrate(15); }
function place(x, y) { D.g.style.left = x - 60 + 'px'; D.g.style.top = y - 34 + 'px'; }
addEventListener('pointermove', ev => {
  if (!D) return;
  if (!D.on) { if (Math.hypot(ev.clientX - D.x, ev.clientY - D.y) < 8) return; if (D.touch) return drop(); start(); }
  D.x = ev.clientX; D.y = ev.clientY; place(D.x, D.y);
  const b = document.querySelector('.body'); if (D.y < 110) b.scrollTop -= 12; else if (D.y > innerHeight - 70) b.scrollTop += 12;
  unmark(); const t = target(D.x, D.y); if (t.swap) t.cel.classList.add('swap'); else if (t.zel) t.zel.classList.add('over');
});
addEventListener('pointerup', ev => {
  if (!D) return; const d = D;
  if (!d.on) { drop(); if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 8) { sel = sel === d.id ? null : d.id; render(); } return; }
  const t = target(ev.clientX, ev.clientY); drop(); if (t.z) move(d.id, t.z, t.swap ? t.p : null, t.slot);
});
addEventListener('pointercancel', drop);
/* durante il trascinamento la pagina non deve scorrere */
addEventListener('touchmove', ev => { if (D && D.on) ev.preventDefault(); }, {passive: false});
addEventListener('contextmenu', ev => { if (edit) ev.preventDefault(); });
function drop() { if (!D) return; clearTimeout(D.t); if (D.g) D.g.remove(); D.el.classList.remove('off'); unmark(); D = null; }

/* ---- disegno ---- */
const chip = id => h('div', {class: 'pl' + (sel === id ? ' sel' : ''), 'data-p': id, onpointerdown: e => down(e, id)}, h('i', {}, P(id).short || '–'), h('span', {}, P(id).name));
const zone = (z, name, ids, color) => h('section', {class: 'z', 'data-z': z, style: color ? '--c:' + color + ';--k:' + (dark(color) ? '#fff' : '#1d1d1f') : null,
  onclick: e => { if (sel && !e.target.closest('.pl')) move(sel, z); }}, h('header', {}, h('span', {}, name), h('span', {}, ids.length)), ids.map(chip));
/* i due mezzi campi: in altezza stanno nello schermo, se i nomi ci stanno */
function fields(s, w) {
  const chips = s.field.sides.map((x, k) => {
    const g = s.groups[x.g], top = goalTop(w, k), {slots, at} = arrange(s, w, k), row = 38;
    const pts = slots.map(q => ({q, ids: at.get(q.n), ...Campo.point(q, top)})), H = Campo.height(pts, row, Math.max(250, (innerHeight - (embedded ? 210 : 190)) / 2));
    const area = h('div', {class: 'area', 'data-z': 'g' + x.g, style: 'height:' + Math.round(H) + 'px', onclick: e => { if (sel && !e.target.closest('.pl')) { const n = Campo.nearest(area, e.clientX, e.clientY); move(sel, 'g' + x.g, null, n ? +n.dataset.slot : undefined); } }});
    area.innerHTML = Campo.LINES; if (!top) area.firstChild.style.transform = 'scaleY(-1)';
    for (const p of pts) {
      const hh = Math.max(p.ids.length, 1) * row, y = Math.min(Math.max(p.y * H - hh / 2, 6), H - hh - 6);
      area.append(h('div', {class: 'spot' + (p.ids.length ? '' : ' void'), 'data-slot': p.q.n, style: 'left:' + (p.x * 100).toFixed(2) + '%;top:' + y.toFixed(0) + 'px;--c:' + g.color}, p.ids.length ? p.ids.map(chip) : h('span', {}, Campo.SIG[p.q.label] || p.q.label)));
    }
    const setMod = c => { if (c === w.mod[k]) return; undo.push([sid, clone(w)]); w.mod[k] = c; w.groups[x.g].forEach(i => { delete w.pos[i]; }); persist(); render(); };
    return h('div', {class: 'half'}, h('div', {class: 'fcol'}, h('div', {class: 'fbar'}, h('i', {style: 'background:' + g.color}), h('b', {}, g.name), h('small', {}, w.groups[x.g].length),
        edit ? h('div', {class: 'mods'}, S.pkg.modules.map(m => h('button', {class: m.code === w.mod[k] ? 'on' : '', onclick: () => setMod(m.code)}, m.code))) : h('small', {class: 'mm'}, w.mod[k]),
        h('div', {class: 'mods dir'}, [[true, '▲', 'Porta in alto'], [false, '▼', 'Porta in basso']].map(([v, t, lb]) => h('button', {class: v === top ? 'on' : '', 'aria-label': lb, onclick: () => { if (v !== top) { w.flip[k] = !w.flip[k]; persist(); render(); } }}, t)))), area),
      x.bench !== null && (edit || w.groups[x.bench].length) ? zone('g' + x.bench, 'Cambi', w.groups[x.bench], g.color) : null);
  });
  return h('div', {class: 'fields' + (w.flip[0] || w.flip[1] ? '' : ' joined')}, chips);
}
const embedded = window.top !== window.self;

function render() {
  const old = document.querySelector('.body'), y = old ? old.scrollTop : 0;
  if (!S.pkg || !S.pkg.sets.length) return $app.replaceChildren(h('div', {class: 'empty'}, h('h2', {}, 'Gruppi di allenamento'),
    'Sul computer apri Allenamenti › Gruppi, tocca «Tablet» e scarica il file. Poi caricalo qui.', h('div', {}, h('button', {onclick: loadPackage}, 'Carica il file'))));
  const n = S.pkg.sets.filter(changed).length, todo = unsent();
  const sendB = h('button', {class: todo ? 'p' : '', disabled: !n, onclick: send}, todo || !n ? 'Manda al computer' : 'Manda di nuovo');
  const s = sid && cur();
  if (!s) {
    $app.replaceChildren(h('div', {class: 'top'}, h('div', {}, h('b', {}, 'Gruppi'), h('small', {}, 'file del ' + new Date(S.pkg.exported).toLocaleDateString('it-IT', {day: 'numeric', month: 'long'}))), h('span', {class: 'sp'}),
      embedded ? null : h('button', {onclick: loadPackage}, 'Carica un file'), sendB),
      h('div', {class: 'body'}, h('div', {class: 'sets'}, S.pkg.sets.map(x => h('button', {class: 'set', onclick: () => { sid = x.set_id; edit = false; sel = null; render(); }},
        h('span', {class: 't'}, h('b', {}, x.name), h('small', {}, x.groups.length + ' gruppi · ' + work(x).groups.flat().length + ' giocatori'), changed(x) ? h('div', {class: 'm'}, S.sent[x.set_id] === shape(work(x)) ? 'Modificato, già mandato' : 'Modificato, da mandare') : null),
        h('span', {class: 'dt'}, x.groups.slice(0, 6).map(g => h('i', {style: 'background:' + g.color}))))))));
    return;
  }
  const w = work(s), can = undo.length && undo[undo.length - 1][0] === sid;
  $app.replaceChildren(h('div', {class: 'top'}, S.pkg.sets.length > 1 ? h('button', {onclick: () => { sid = null; sel = null; render(); }}, '‹ Elenco') : null, h('div', {}, h('b', {}, s.name), h('small', {}, changed(s) ? 'modificato' : 'come sul computer')), h('span', {class: 'sp'}),
      edit ? h('button', {disabled: !can, onclick: () => { S.work[sid] = undo.pop()[1]; sel = null; persist(); render(); }}, 'Annulla') : null,
      edit && changed(s) ? h('button', {onclick: () => { if (!confirm('Torno ai gruppi del computer?')) return; undo.push([sid, clone(w)]); delete S.work[sid]; sel = null; persist(); render(); }}, 'Ripristina') : null,
      S.pkg.sets.length === 1 && !embedded && !edit ? h('button', {onclick: loadPackage}, 'Carica un file') : null,
      h('button', {class: edit ? 'p' : '', onclick: () => { edit = !edit; sel = null; render(); }}, edit ? 'Fine' : 'Sposta'), edit ? null : sendB),
    h('div', {class: 'body ' + (edit ? 'edit' : 'look')},
      edit ? h('p', {class: 'hint'}, sel ? 'Ora tocca il gruppo dove spostare ' + P(sel).name + '.' : 'Tieni premuto un nome e trascinalo. Rilasciato su un altro nome li scambia. Oppure tocca il nome e poi il gruppo.') : null,
      s.field ? fields(s, w) : null,
      s.field ? (w.rest.length || s.rest.length ? h('div', {class: 'low'}, zone('rest', s.rest_name, w.rest)) : null) : h('div', {class: 'grid'}, s.groups.map((g, i) => edit || w.groups[i].length ? zone('g' + i, g.name, w.groups[i], g.color) : null), w.rest.length || s.rest.length ? zone('rest', s.rest_name, w.rest) : null),
      h('div', {class: 'low'}, edit ? [zone('out', 'Fuori', w.out), zone('absent', 'Assenti', w.absent), zone('free', 'Non nei gruppi', w.free)] : [w.out.length ? zone('out', 'Fuori', w.out) : null, w.absent.length ? zone('absent', 'Assenti', w.absent) : null])));
  document.querySelector('.body').scrollTop = y;
}
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (S.pkg && !D) render(); }, 150); });
if (S.pkg) { S.work = S.work || {}; S.sent = S.sent || {}; if (S.pkg.sets.length === 1) sid = S.pkg.sets[0].set_id; }
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
