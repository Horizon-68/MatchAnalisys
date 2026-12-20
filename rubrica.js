'use strict';
/* Rubrica: tabella ID giocatore -> «Cognome Nome». Si carica una volta sola sul dispositivo (file cifrato con password)
   e resta qui: i pacchetti e i file di scambio contengono solo gli ID. Condivisa da tutte le app di questo sito. */
const Rubrica = (() => {
  const KEY = 'cm_rubrica_v1';
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  const name = (pid, fallback) => { const r = get(); return (r && r.players && r.players[pid]) || fallback || 'Giocatore'; };
  const has = () => !!get();
  async function decrypt(enc, password) {
    const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({name: 'PBKDF2', salt: b64(enc.salt), iterations: enc.iter, hash: 'SHA-256'}, km, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
    const buf = await crypto.subtle.decrypt({name: 'AES-GCM', iv: b64(enc.iv)}, key, b64(enc.data));
    return JSON.parse(new TextDecoder().decode(buf));
  }
  async function loadText(text) {
    let j = JSON.parse(text);
    if (j.format !== 'calciomanager-rubrica') throw new Error('Non è un file «Rubrica giocatori».');
    if (j.enc) {
      const pw = prompt('Password della rubrica (te l\'ha detta il mister):'); if (pw === null) return false;
      try { j = await decrypt(j.enc, pw); } catch (e) { throw new Error('Password sbagliata.'); }
    }
    localStorage.setItem(KEY, JSON.stringify({season_id: j.season_id, players: j.players, loaded: new Date().toISOString()}));
    return true;
  }
  function pick(done) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { if (await loadText(await f.text())) done && done(true); } catch (e) { alert(e.message); } };
    inp.click();
  }
  const forget = () => localStorage.removeItem(KEY);
  return {get, name, has, pick, forget, loadText};
})();
