'use strict';
// Cloud mode: the game is served by the Nested cloud server (see cloud/ - it runs on Cloudflare's free plan).
// Players sign in with Google, their valleys, diaries and birder are kept on the server so they can play on
// any computer, and co-op works over the internet. Opened as a file or from server.py, this stays off.
//
// The game keeps its synchronous Saves/Profile API: saves are held in memory, copied to localStorage at once
// (closing the tab never loses anything) and uploaded in the background, gzip-compressed. Every upload names
// the revision it builds on, so two devices playing the same valley can't silently overwrite each other.

function gzipText(text) { return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(); }
function gunzipText(buf) { return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }

const Cloud = {
  enabled: !!window.NESTED_CLOUD,
  state: 'off',       // off · loading · signedout · unconfigured · error · ready
  email: '',
  name: '',           // first name from Google, suggested for a new birder
  token: '',          // this account's player id inside valleys (the co-op relay vouches for it)
  profile: null,      // the birder: { name, look }
  slots: {},          // slot -> { save, diary, rev, dirty, busy, timer, fails, conflict, force }
  deleting: {},       // slot -> promise of a pending delete
  ver: 0,             // bumps when the list of valleys changes
  offline: false,     // an upload failed: the game waits in this browser until the server can be reached
  ignore: 0,          // a slot whose running game must not be saved (its newer copy from another device wins)

  get ready() { return this.state === 'ready'; },

  start() { this.init().then(() => { G.server = this.ready; }); },

  async init() {
    this.state = 'loading';
    try {
      const me = await this._json(await fetch('/api/me', { cache: 'no-store' }));
      if (!me.signedIn) { this.state = me.configured ? 'signedout' : 'unconfigured'; return; }
      this.email = me.email || '';
      this.name = me.name || '';
      this.token = me.token;
      this.profile = me.profile || null;
      const slots = {};
      await Promise.all((me.saves || []).map(async (row) => { const s = await this._download(row.slot); if (s) slots[row.slot] = s; }));
      this.slots = slots;
      this._recover();
      this.ver++;
      this.state = 'ready';
    } catch (e) {
      console.warn('Nested cloud: could not load the account', e);
      this.state = 'error';
    }
  },

  signIn() { location.href = '/auth/login'; },
  async signOut() {
    // a last upload, but don't hang on a bad connection: unsent saves stay in this browser for next time
    await Promise.race([this.flush(), new Promise((r) => setTimeout(r, 5000))]);
    try { await fetch('/auth/logout', { method: 'POST' }); } catch (e) { /* reload anyway */ }
    location.reload();
  },

  // ---------------------------------------------------------------- the Saves / Profile backend
  load(slot) { const s = this.slots[slot]; return s ? s.save : null; },
  loadDiary(slot) { const s = this.slots[slot]; return s && s.diary ? s.diary.slice() : []; },
  save(slot, data) {
    if (this.ignore === slot) return true;
    let s = this.slots[slot];
    if (!s) { s = this.slots[slot] = { rev: 0, diary: [] }; this.ver++; }
    s.save = data;
    this._changed(slot, s);
    return true;
  },
  saveDiary(slot, diary) {
    const s = this.slots[slot];
    if (!s || this.ignore === slot) return;
    s.diary = diary;
    this._changed(slot, s);
  },
  remove(slot) {
    const s = this.slots[slot];
    if (s && s.timer) clearTimeout(s.timer);
    delete this.slots[slot];
    this.ver++;
    this._dropCopy(slot);
    const p = Promise.resolve(s && s.busy)
      .then(() => fetch('/api/saves/' + slot, { method: 'DELETE' }))
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); })
      .catch(() => G.toast('Couldn\'t delete the valley on the server. Try again later.', 'no'))
      .finally(() => { if (this.deleting[slot] === p) delete this.deleting[slot]; });
    this.deleting[slot] = p;
  },
  setProfile(p) {
    this.profile = p;
    this.profileDirty = true;
    this._sendProfile();
  },
  suggestedName() { return cleanName(this.name); },

  // Upload whatever hasn't reached the server yet (quitting, hiding the page, signing out)
  flush() {
    if (this.profileDirty) this._sendProfile();
    return Promise.all(Object.keys(this.slots).map((k) => this._upload(Number(k))));
  },

  // ---------------------------------------------------------------- co-op
  // Keep an idle co-op connection open; the server answers without waking up (free).
  keepAlive(ws) {
    if (!this.enabled) return;
    const t = setInterval(() => { if (ws.readyState === 1) ws.send('@ping'); else if (ws.readyState > 1) clearInterval(t); }, 30000);
  },

  // ---------------------------------------------------------------- title screen & pause menu
  // The menu while not signed in (in place of the three play buttons). Returns true when it drew it.
  drawTitleMenu(ui, x, y, w, h) {
    if (this.ready) return false;
    const cx = ui.view.w / 2;
    const lines = (text, ty, col) => { for (const l of ui.font.wrap(text, w + 60)) { ui.text(l, cx, ty, col || UI_COL.ink, { align: 'center' }); ty += LINE_H; } return ty; };
    if (this.state === 'signedout') {
      if (ui.button('t:signin', 'Sign in with Google', x, y, w, h, { icon: SPR.ui('people') })) this.signIn();
      lines('Your valleys are kept in your Google account, so you can play on any computer and with friends.', y + h + 6);
    } else if (this.state === 'error') {
      lines('Couldn\'t reach the server.', y + 3);
      if (ui.button('t:retry', 'Try again', x, y + 16, w, h)) this.start();
    } else if (this.state === 'unconfigured') {
      lines('Sign-in isn\'t set up on this server yet. Its owner can follow the steps in cloud/README.md.', y + 3);
    } else lines('Connecting…', y + 4);
    return true;
  },
  drawAccount(ui) {
    if (!this.ready) return;
    const v = ui.view;
    ui.text(this.email, v.w - 6, 5, UI_COL.ink, { align: 'right' });
    if (ui.button('t:signout', 'Sign out', v.w - 60, 16, 54, 13, { tip: 'Your valleys stay saved in your account.' })) this.signOut();
  },
  statusText() {
    if (this.state === 'signedout') return 'Signed out: kept in browser';
    if (this.offline) return 'Offline: kept in browser';
    for (const k in this.slots) if (this.slots[k].dirty || this.slots[k].busy) return 'Saving to your account…';
    return 'Saved to your account';
  },

  // ---------------------------------------------------------------- conflicts
  keepMine(slot) {
    const s = this.slots[slot];
    if (!s) return;
    s.conflict = false; s.force = true; s.dirty = true;
    this._upload(slot);
  },
  async takeTheirs(slot) {
    this.ignore = slot;
    if (G.isHost && G.slot === slot && G.link) G.quitToTitle();
    this.ignore = 0;
    const s = this.slots[slot];
    if (s) { if (s.timer) clearTimeout(s.timer); s.timer = null; s.dirty = false; } // s.conflict stays set: it uploads nothing more
    this._dropCopy(slot);
    try {
      const fresh = await this._download(slot);
      if (this.slots[slot] === s) { if (fresh) this.slots[slot] = fresh; else delete this.slots[slot]; this.ver++; }
      G.toast('Loaded the newer save of this valley.', 'star');
    } catch (e) {
      G.toast('Couldn\'t load the other save. Try again later.', 'no');
    }
  },

  // ---------------------------------------------------------------- internals
  _json(res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); },

  async _download(slot) {
    const res = await fetch('/api/saves/' + slot, { cache: 'no-store' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rev = Number(res.headers.get('x-save-rev')) || 0;
    const d = JSON.parse(await gunzipText(await res.arrayBuffer()));
    return { save: d.save, diary: Array.isArray(d.diary) ? d.diary : [], rev };
  },

  _key(slot) { return 'nested.cloud.' + this.token + '.' + slot; },

  _changed(slot, s) {
    s.dirty = true;
    // one copy per save, even though the world and its diary arrive one after the other
    if (!s.copyQueued) { s.copyQueued = true; queueMicrotask(() => { s.copyQueued = false; this._copy(slot, s); }); }
    this._schedule(slot, 2000);
  },
  _copy(slot, s) {
    if (this.slots[slot] !== s || !s.dirty) return;
    try { localStorage.setItem(this._key(slot), JSON.stringify({ rev: s.rev, save: s.save, diary: s.diary || [] })); } catch (e) { /* full: the upload still goes ahead */ }
  },
  _dropCopy(slot) { try { localStorage.removeItem(this._key(slot)); } catch (e) { /* ignore */ } },

  // A copy left in this browser means the last upload didn't finish (the tab closed, or there was no
  // connection). If the server still has the version it was based on, carry on from the copy.
  _recover() {
    for (let slot = 1; slot <= 3; slot++) {
      let b = null;
      try { b = JSON.parse(localStorage.getItem(this._key(slot)) || 'null'); } catch (e) { b = null; }
      if (!b || !b.save) continue;
      const s = this.slots[slot];
      if (b.rev === (s ? s.rev : 0) && (!s || (b.save.savedAt || 0) > (s.save.savedAt || 0))) {
        this.slots[slot] = { save: b.save, diary: b.diary || [], rev: b.rev, dirty: true };
        this._schedule(slot, 500);
      } else this._dropCopy(slot);
    }
  },

  _schedule(slot, ms) {
    const s = this.slots[slot];
    if (!s || s.timer || s.conflict || this.state === 'signedout') return;
    s.timer = setTimeout(() => { s.timer = null; this._upload(slot); }, ms);
  },

  _upload(slot) {
    const s = this.slots[slot];
    if (!s || s.conflict || this.state === 'signedout') return Promise.resolve();
    if (s.busy) return s.busy.then(() => this._upload(slot));
    if (!s.dirty) return Promise.resolve();
    if (s.timer) { clearTimeout(s.timer); s.timer = null; }
    s.dirty = false;
    const body = JSON.stringify({ v: 1, save: s.save, diary: s.diary || [] });
    const base = s.force ? '*' : String(s.rev);
    s.busy = (async () => {
      try {
        if (this.deleting[slot]) await this.deleting[slot];
        const res = await fetch('/api/saves/' + slot, {
          method: 'PUT', headers: { 'content-type': 'application/octet-stream', 'x-save-rev': base }, body: await gzipText(body),
        });
        if (res.status === 409) { s.dirty = true; s.conflict = true; G.openModal(new CloudConflictScreen(slot, (s.save && s.save.name) || 'This valley')); return; }
        if (res.status === 401) { s.dirty = true; this._signedOut(); return; }
        const j = await this._json(res);
        s.rev = j.rev; s.force = false; s.fails = 0;
        if (s.dirty) this._copy(slot, s); else if (this.slots[slot] === s) this._dropCopy(slot);
        if (this.offline) { this.offline = false; G.toast('Connected again. Your valley is saved.', 'star'); }
      } catch (e) {
        s.dirty = true;
        s.fails = (s.fails || 0) + 1;
        if (!this.offline) { this.offline = true; G.toast('Can\'t reach the server. Your game is kept in this browser until it can be saved.', 'no'); }
      } finally {
        s.busy = null;
        if (s.dirty) this._schedule(slot, s.fails ? Math.min(60000, 5000 * s.fails) : 1500);
      }
    })();
    return s.busy;
  },

  _sendProfile() {
    if (!this.profile || this.state !== 'ready') return;
    this.profileDirty = false;
    fetch('/api/profile', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(this.profile) })
      .then((r) => { if (r.status === 401) this._signedOut(); else if (!r.ok) throw new Error('HTTP ' + r.status); })
      .catch(() => { this.profileDirty = true; });
  },

  _signedOut() {
    if (this.state === 'signedout') return;
    this.state = 'signedout';
    G.server = false;
    G.toast('You were signed out. Your game is kept in this browser: sign in again on the title screen.', 'no');
  },
};

// Two devices played the same valley: the player picks which game survives (Esc doesn't decide for them).
class CloudConflictScreen {
  constructor(slot, name) { this.slot = slot; this.name = name; this.pause = true; this.defaultFocus = 'cc:keep'; }
  draw(ui) {
    const msg = '"' + this.name + '" was also saved on another device since you opened it here. Keep the game on this device (replacing the other save), or load the other one?';
    const [x, y, w, h] = centered(ui.view, 250, 46 + ui.wrapHeight(msg, 226));
    ui.panel('paper', x, y, w, h);
    ui.wrap(msg, x + 12, y + 10, w - 24, UI_COL.ink);
    const bw = Math.floor((w - 30) / 2), by = y + h - 24;
    if (ui.button('cc:keep', 'Keep this game', x + 12, by, bw, 15)) { G.closeModal(); Cloud.keepMine(this.slot); return; }
    if (ui.button('cc:other', 'Load the other', x + 18 + bw, by, bw, 15)) { G.closeModal(); Cloud.takeTheirs(this.slot); }
  }
}
