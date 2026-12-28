'use strict';
// Where valleys are kept: their saves and diaries, and the player's profile — in this browser, or online in
// the player's Google account (see js/net/cloud.js).

const Saves = {
  key(i) { return 'nested.save.' + i; },
  load(i) {
    if (Cloud.enabled) return Cloud.load(i);
    try { const s = localStorage.getItem(this.key(i)); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  },
  save(i, data) {
    if (Cloud.enabled) return Cloud.save(i, data);
    try { localStorage.setItem(this.key(i), JSON.stringify(data)); return true; }
    catch (e) { console.warn('save failed', e); return false; }
  },
  remove(i) {
    if (Cloud.enabled) { Cloud.remove(i); return; }
    try { localStorage.removeItem(this.key(i)); } catch (e) { /* ignore */ }
  },
  // the diary (every message of a valley) is kept with its save slot
  loadDiary(i) {
    if (Cloud.enabled) return Cloud.loadDiary(i);
    try { return JSON.parse(localStorage.getItem('nested.diary.' + i) || '[]') || []; } catch (e) { return []; }
  },
  saveDiary(i, diary) {
    if (Cloud.enabled) { Cloud.saveDiary(i, diary); return; }
    try { localStorage.setItem('nested.diary.' + i, JSON.stringify(diary)); } catch (e) { /* ignore */ }
  },
  // A valley as a file: a backup, or a way to take it to another computer (or online)
  exportFile(i) {
    const save = this.load(i);
    if (!save) return;
    const file = JSON.stringify({ nested: 'valley', v: 1, token: Profile.token(), save, diary: this.loadDiary(i) });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([file], { type: 'application/json' }));
    a.download = 'nested-' + (String(save.name || '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'valley') + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  },
  importFile(i, done) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const f = input.files && input.files[0];
      if (!f) return;
      f.text().then((text) => {
        const file = JSON.parse(text);
        const save = file && file.nested === 'valley' ? file.save : file;
        if (!save || typeof save.tiles !== 'string' || !Array.isArray(save.objs) || !save.time) throw new Error('not a valley');
        World.fromSave(JSON.parse(JSON.stringify(save))); // throws if this game can't open it
        // whoever exported it carries on as themselves here (players are known by browser, or by account online)
        const me = Profile.token();
        if (file.token && file.token !== me && save.players && save.players[file.token]) {
          save.players[me] = save.players[file.token];
          delete save.players[file.token];
        }
        save.savedAt = Date.now();
        this.save(i, save);
        this.saveDiary(i, Array.isArray(file.diary) ? file.diary.slice(-150) : []);
        G.toast('Imported "' + save.name + '".', 'star');
        if (done) done();
      }).catch((e) => { console.warn(e); G.toast('That file isn\'t a Nested valley.', 'no'); });
    };
    input.click();
  },
  meta(i) {
    const d = this.load(i);
    if (!d) return null;
    let n = 0;
    for (const k in d.journal) if (d.journal[k].n > 0) n++;
    return { name: d.name, date: SEASON_NAMES[d.time.season] + ' ' + d.time.day + ', Year ' + d.time.year, species: n };
  },
};

const Profile = {
  get() {
    if (Cloud.enabled) return Cloud.profile;
    try { const p = JSON.parse(localStorage.getItem('nested.profile') || 'null'); if (p) return p; } catch (e) { /* ignore */ }
    return null;
  },
  set(p) {
    if (Cloud.enabled) { Cloud.setProfile(p); return; }
    try { localStorage.setItem('nested.profile', JSON.stringify(p)); } catch (e) { /* ignore */ }
  },
  token() {
    if (Cloud.enabled) return Cloud.token;
    let t = null;
    try { t = localStorage.getItem('nested.token'); } catch (e) { /* ignore */ }
    if (!t) { t = makeToken(); try { localStorage.setItem('nested.token', t); } catch (e) { /* ignore */ } }
    return t;
  },
};
