'use strict';
// Modal screens. Each has draw(ui, dt); `pause: true` pauses time in solo play. This file has what every screen
// uses and the menus (title, save slots, your character, joining, help, settings, pause); the other screens are
// in journal.js, shop.js, nestscreens.js, messages.js and mapscreen.js.

function centered(view, w, h) {
  w = Math.min(w, view.w - 6); h = Math.min(h, view.h - 6);
  return [Math.floor((view.w - w) / 2), Math.floor((view.h - h) / 2), w, h];
}
// A window: a centred panel with an optional title and the close button (or Esc).
// Returns [x, y, w, h], or null when it was closed this frame.
// opts: style ('paper'), title, titleLeft, titleCol, titleY, tabs (room above the panel for a row of tabs),
//       key (another key that closes it), typing (Esc doesn't close while a text field is being edited), onClose
function windowFrame(ui, id, w, h, opts) {
  opts = opts || {};
  const [x, y, ww, hh] = centered(ui.view, w, h), top = opts.tabs ? 12 : 0;
  ui.panel(opts.style || 'paper', x, y + top, ww, hh - top);
  if (opts.title && opts.titleLeft) ui.text(opts.title, x + 10, y + 8, opts.titleCol || UI_COL.ink);
  else if (opts.title) ui.text(opts.title, x + ww / 2, y + (opts.titleY || 8), opts.titleCol || UI_COL.ink, { align: 'center' });
  if (ui.closeX(id + ':x', x + ww - 15, y + top + (opts.tabs ? 4 : 5)) || (wantClose(opts.key) && !(opts.typing && ui.editing))) {
    if (opts.onClose) opts.onClose();
    G.closeModal();
    return null;
  }
  return [x, y, ww, hh];
}
// Badge progress as this player sees it (the host's World.statValue counts everyone's friendships)
function statValueClient(S, k) { return badgeStat(S, k, () => isBestFriend(S.prog && S.prog.fr)); }
// "♪ Song title" in the bottom-left corner while a new song starts (the lofi radio)
function nowPlayingLabel(ui, v) {
  const np = Audio2.nowPlaying();
  if (!np) return;
  ui.g.globalAlpha = np.a;
  ui.text('♪ ' + np.title, 5, v.h - 12, UI_COL.cream, { outline: '#2a1a0e' });
  ui.g.globalAlpha = 1;
}
function wantClose(extra) { return Input.hit('cancel') || (extra && Input.hit(extra)); }

function birdThumb(ui, spId, x, y, box, sil, v) {
  const s = SPR.bird(spId, v);
  const img = sil ? SPR.birdSil(spId) : s.perch;
  const big = s.w > box || s.h > box;
  const k = big ? 0.5 : 1;
  const w = Math.round(s.w * k), h = Math.round(s.h * k);
  ui.g.drawImage(img, Math.round(x + (box - w) / 2), Math.round(y + (box - h) / 2), w, h);
}

function matsRow(ui, mats, x, y, maxW) {
  let cx = x;
  const S = G.state;
  for (const k in mats) {
    const need = mats[k], have = S.mats[k] || 0;
    const t = have + '/' + need;
    const w = 16 + ui.font.measure(t) + 4;
    if (cx + w > x + maxW) { cx = x; y += 17; }
    ui.icon(SPR.matIcon(k), cx, y);
    ui.text(t, cx + 16, y + 4, have >= need ? UI_COL.ok : UI_COL.bad);
    const st = ui.widget('mat:' + k + ':' + x + ':' + y, cx, y, w, 16, {});
    if (st.over || st.focused) ui.tip = MATS[k].name + ' — ' + MATS[k].where;
    cx += w;
  }
  return y + 17;
}

// ===================================================================== title
class TitleScreen {
  constructor() { this.t = 0; this.birds = []; this.full = true; }
  draw(ui, dt) {
    const v = ui.view, g = ui.g;
    this.t += dt;
    // sky
    const sky = g.createLinearGradient(0, 0, 0, v.h);
    sky.addColorStop(0, '#8ec8e8'); sky.addColorStop(0.6, '#cfe8e0'); sky.addColorStop(1, '#f2e6c0');
    g.fillStyle = sky; g.fillRect(0, 0, v.w, v.h);
    // clouds
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 5; i++) {
      const cx = ((this.t / 60 * (0.4 + i * 0.1) + i * 140) % (v.w + 120)) - 60, cy = 18 + i * 14;
      for (const [dx, dy, r] of [[0, 0, 8], [10, -3, 10], [20, 0, 8], [10, 3, 8]]) { g.beginPath(); g.arc(Math.round(cx + dx), Math.round(cy + dy), r, 0, 7); g.fill(); }
    }
    // hills
    const hill = (base, amp, freq, col, off) => {
      g.fillStyle = col;
      for (let x = 0; x < v.w; x += 2) { const h = base + Math.sin((x + off) * freq) * amp + Math.sin((x + off) * freq * 2.3) * amp * 0.4; g.fillRect(x, Math.round(v.h - h), 2, Math.ceil(h)); }
    };
    hill(v.h * 0.45, 10, 0.012, '#9ac48a', 0);
    hill(v.h * 0.33, 8, 0.018, '#6aa65a', 80);
    hill(v.h * 0.2, 6, 0.025, '#4a8a42', 200);
    // trees on the front hill
    for (let i = 0; i < 9; i++) {
      const x = 20 + i * (v.w / 9) + (i % 2) * 14;
      const spr = SPR.tree(i % 3 === 0 ? 'pine' : i % 3 === 1 ? 'oak' : 'birch', 2, SPRING, false);
      g.drawImage(spr.img, Math.round(x - spr.ax / 2), Math.round(v.h - v.h * 0.2 - spr.h / 2 + 6), spr.w / 2, spr.h / 2);
    }
    // birds flying across
    if (this.birds.length < 6 && Math.random() < dt / 900) {
      const sp = pick(['swallow', 'goldfinch', 'bluetit', 'robin', 'kingfisher', 'martin', 'blackbird', 'woodpigeon']);
      this.birds.push({ sp, x: -20, y: 30 + Math.random() * v.h * 0.4, v: 30 + Math.random() * 30, ph: Math.random() * 6 });
    }
    for (const b of this.birds) {
      b.x += b.v * dt / 1000;
      const s = SPR.bird(b.sp);
      const img = Math.floor(this.t / 140 + b.ph) % 2 ? s.fly1 : s.fly2;
      g.drawImage(img, Math.round(b.x), Math.round(b.y + Math.sin(this.t / 400 + b.ph) * 4));
    }
    this.birds = this.birds.filter((b) => b.x < v.w + 30);
    // logo
    const ly = Math.max(14, v.h * 0.12);
    ui.text('NESTED', v.w / 2 + 2, ly + 2, '#2a3a1a', { align: 'center', scale: 4 });
    ui.text('NESTED', v.w / 2, ly, UI_COL.cream, { align: 'center', scale: 4, outline: UI_COL.ink });
    ui.text('A cozy bird-haven life sim', v.w / 2, ly + 40, UI_COL.ink, { align: 'center' });
    // menu
    const bw = 132, bh = 16;
    let y = ly + 58;
    const bx = Math.floor(v.w / 2 - bw / 2);
    // online (cloud mode), the play buttons wait until the player has signed in with Google
    if (Cloud.enabled && Cloud.drawTitleMenu(ui, bx, y, bw, bh)) y += 3 * (bh + 4);
    else {
      if (ui.button('t:solo', 'Play Solo', bx, y, bw, bh, { icon: SPR.ui('home') })) G.openModal(new SlotScreen('solo'));
      y += bh + 4;
      const coop = G.server, where = Cloud.enabled ? 'over the internet' : 'over the network';
      if (ui.button('t:host', 'Host Co-op', bx, y, bw, bh, { icon: SPR.ui('people'), disabled: !coop, tip: coop ? 'Start your valley and let friends join ' + where + '.' : 'Co-op needs the little server: run  python3 server.py  and open the address it prints.' })) G.openModal(new SlotScreen('host'));
      y += bh + 4;
      if (ui.button('t:join', 'Join Co-op', bx, y, bw, bh, { icon: SPR.ui('chat'), disabled: !coop, tip: coop ? 'Join a friend\'s valley.' : 'Co-op needs the little server: run  python3 server.py  and open the address it prints.' })) G.openModal(new JoinScreen());
      y += bh + 4;
    }
    if (ui.button('t:help', 'How to Play', bx, y, bw / 2 - 2, bh)) G.openModal(new HelpScreen());
    if (ui.button('t:set', 'Settings', bx + bw / 2 + 2, y, bw / 2 - 2, bh)) G.openModal(new SettingsScreen());
    if (Cloud.enabled) Cloud.drawAccount(ui);
    ui.text('v' + GAME_VERSION + ' · all art & sound made in code', v.w - 3, v.h - 10, UI_COL.ink, { align: 'right' });
    nowPlayingLabel(ui, v);
  }
}

// ===================================================================== save slots
class SlotScreen {
  constructor(mode) { this.mode = mode; this.refresh(); this.defaultFocus = this.metas[0] ? 'sl:play0' : 'sl:new0'; }
  refresh() { this.metas = [1, 2, 3].map((i) => Saves.meta(i)); this.ver = Cloud.ver; }
  draw(ui) {
    if (this.ver !== Cloud.ver) this.refresh(); // online saves can arrive or change while this is open
    const fr = windowFrame(ui, 'sl', 260, 170, { title: this.mode === 'host' ? 'Host a valley' : 'Choose a valley' });
    if (!fr) return;
    const [x, y, w] = fr;
    const bx = x + w - 106;
    for (let i = 0; i < 3; i++) {
      const m = this.metas[i];
      const by = y + 24 + i * 46;
      ui.panel('note', x + 8, by, w - 16, 42);
      if (m) {
        ui.text(m.name, x + 16, by + 6, UI_COL.ink);
        ui.text(m.date, x + 16, by + 17, UI_COL.inkSoft);
        ui.icon(SPR.ui('star'), x + 14, by + 25);
        ui.text(m.species + '/' + SPECIES.length + ' species nested', x + 31, by + 29, UI_COL.inkSoft);
        if (ui.button('sl:play' + i, 'Play', bx, by + 7, 84, 14)) { G.startHosting(this.mode, i + 1, null); return; }
        if (ui.button('sl:exp' + i, 'Export', bx, by + 23, 41, 13, { tip: 'Download this valley as a file: a backup, or to take it to another computer.' })) Saves.exportFile(i + 1);
        if (ui.button('sl:del' + i, 'Delete', bx + 43, by + 23, 41, 13)) {
          G.openModal(new ConfirmScreen('Delete "' + m.name + '" forever?', () => { Saves.remove(i + 1); this.refresh(); }));
        }
      } else {
        ui.text('Empty slot', x + 16, by + 10, UI_COL.muted);
        if (ui.button('sl:new' + i, 'New valley', bx, by + 7, 84, 14)) { G.openModal(new CreateScreen({ newWorld: true, slot: i + 1, mode: this.mode })); return; }
        if (ui.button('sl:imp' + i, 'Import file', bx, by + 23, 84, 13, { tip: 'Open a valley exported from Nested, on this or another computer.' })) Saves.importFile(i + 1, () => this.refresh());
      }
    }
  }
}

// ===================================================================== character creation
const LOOK_TABS = ['Body', 'Hair', 'Clothes', 'Extras'];

// The look editor shared by character creation and the wardrobe: tabs of option steppers.
function lookEditor(ui, st, x, y, w) {
  const t = ui.tabs('lk:tab', LOOK_TABS, x, y, st.tab, Math.floor((w - 3) / 4));
  if (!ui.editing) st.tab = t;
  const lk = st.look;
  let cy = y + 20;
  const lx = x + 2, fx = x + 62, fw = w - 64;
  const sw = (col) => (sx, sy, swd) => { ui.rect(sx + swd / 2 - 12, sy + 2, 24, 10, UI_COL.ink); ui.rect(sx + swd / 2 - 11, sy + 3, 22, 8, col); };
  const row = (label) => { ui.text(label, lx, cy + 3, UI_COL.inkSoft); const yy = cy; cy += 18; return yy; };
  const opt = (label, key, list) => { const yy = row(label); lk[key] = ui.stepper('lk:' + key, LOOK_LABELS[list[lk[key]]] || '', fx, yy, fw, lk[key], list.length); };
  const colour = (label, key, cols, order) => {
    const yy = row(label);
    const pos = Math.max(0, order ? order.indexOf(lk[key]) : lk[key]);
    const n = ui.stepper('lk:' + key, '', fx, yy, fw, pos, cols.length, sw(cols[lk[key]]));
    lk[key] = order ? order[n] : n;
  };
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  if (st.tab === 0) {
    colour('Skin', 'skin', SKIN_COLORS, SKIN_ORDER);
    colour('Eyes', 'eyes', EYE_COLORS, range(EYE_COLORS.length));
    opt('Face', 'face', FACE_EXTRAS);
  } else if (st.tab === 1) {
    opt('Style', 'style', HAIR_STYLES);
    colour('Colour', 'hair', HAIR_COLORS, HAIR_ORDER);
  } else if (st.tab === 2) {
    opt('Top', 'top', TOP_STYLES);
    colour('Colour', 'shirt', SHIRT_COLORS, SHIRT_ORDER);
    opt('Bottoms', 'bottom', BOTTOM_STYLES);
    colour('Colour', 'pants', PANTS_COLORS, range(PANTS_COLORS.length));
    colour('Shoes', 'shoes', SHOE_COLORS, range(SHOE_COLORS.length));
  } else {
    opt('Hat', 'hat', HAT_STYLES);
    colour('Hat/scarf', 'hatc', SHIRT_COLORS, SHIRT_ORDER);
    opt('Glasses', 'eyewear', EYEWEAR);
    opt('Extra', 'acc', ACCESSORIES);
  }
}

function randomLook() {
  const r = (n) => Math.floor(Math.random() * n);
  const maybe = (p, n) => (Math.random() < p ? 1 + r(n - 1) : 0);
  return cleanLook({
    v: 2, skin: r(SKIN_COLORS.length), hair: r(HAIR_COLORS.length), style: r(HAIR_STYLES.length), eyes: r(EYE_COLORS.length),
    top: r(TOP_STYLES.length), shirt: r(SHIRT_COLORS.length), bottom: r(BOTTOM_STYLES.length), pants: r(PANTS_COLORS.length),
    shoes: r(SHOE_COLORS.length), hat: maybe(0.45, HAT_STYLES.length), hatc: r(SHIRT_COLORS.length),
    eyewear: maybe(0.25, EYEWEAR.length), acc: maybe(0.5, ACCESSORIES.length), face: maybe(0.45, FACE_EXTRAS.length),
  });
}

// A turning, walking preview of a look
function lookPreview(ui, look, x, y, t, scale) {
  const dir = [0, 2, 3, 1][Math.floor(t / 1600) % 4];
  const fr = [0, 1, 0, 2][Math.floor(t / 160) % 4];
  const spr = SPR.player(look, dir, fr, false);
  const k = scale || 3;
  ui.rect(x + 8 * k - 9, y + spr.h * k - 3, 18, 3, 'rgba(30,20,10,0.25)');
  ui.g.drawImage(spr.img, x, y, spr.w * k, spr.h * k);
}

// "Label  [text field]" in the character windows
function labeledField(ui, label, id, value, x, y, maxLen, placeholder) {
  ui.text(label, x + 12, y + 3, UI_COL.inkSoft);
  return ui.textField(id, value, x + 82, y, 132, maxLen, placeholder ? { placeholder } : undefined);
}
// The look editor with a turning preview and "Surprise me" (character creation and the wardrobe)
function lookSection(ui, id, st, t, x, y, w, cy) {
  lookEditor(ui, st, x + 10, cy, 222);
  const px = x + w - 82, py = y + 22;
  ui.panel('note', px, py, 70, 104);
  lookPreview(ui, st.look, px + 11, py + 10, t, 3);
  if (ui.button(id + ':rnd', 'Surprise me', px, py + 108, 70, 15)) { st.look = randomLook(); Audio2.sfx('pop'); }
}

class CreateScreen {
  constructor(o) {
    this.o = o;
    const p = Profile.get() || { name: '', look: {} };
    this.name = p.name || (Cloud.enabled ? Cloud.suggestedName() : '');
    this.st = { look: cleanLook(p.look), tab: 0 };
    if (!p.name) this.st.look = Object.assign(cleanLook({}), { skin: 1, hair: 1 });
    this.valley = 'Featherbrook';
    this.t = 0;
    this.defaultFocus = this.name ? 'cr:go' : 'cr:name';
  }
  draw(ui, dt) {
    this.t += dt;
    const fr = windowFrame(ui, 'cr', 330, this.o.newWorld ? 222 : 202, { title: this.o.newWorld ? 'A new valley' : 'Your birder', typing: true, onClose: () => ui.stopEditing() });
    if (!fr) return;
    const [x, y, w, h] = fr;
    let cy = y + 24;
    this.name = labeledField(ui, 'Your name', 'cr:name', this.name, x, cy, 14, 'type a name');
    cy += 20;
    if (this.o.newWorld) { this.valley = labeledField(ui, 'Valley name', 'cr:valley', this.valley, x, cy, 18); cy += 20; }
    lookSection(ui, 'cr', this.st, this.t, x, y, w, cy);
    const ok = this.name.trim().length > 0 && (!this.o.newWorld || this.valley.trim().length > 0);
    if (ui.button('cr:go', this.o.newWorld ? 'Create valley' : 'Let\'s go!', x + w / 2 - 60, y + h - 22, 120, 16, { disabled: !ok, tip: ok ? '' : 'Please enter a name.' })) {
      ui.stopEditing();
      const prof = { name: this.name.trim().slice(0, 14), look: Object.assign({}, this.st.look) };
      Profile.set(prof);
      G.closeModal();
      if (this.o.join) G.joinRoom(this.o.join);
      else G.startHosting(this.o.mode, this.o.slot, this.o.newWorld ? this.valley.trim().slice(0, 18) : null);
    }
  }
}

// In-game wardrobe: change your look (and name) at any time
class LookScreen {
  constructor() {
    const me = G.state && G.state.meP;
    const prof = Profile.get() || { name: '', look: {} };
    this.name = (me && me.name) || prof.name || '';
    this.st = { look: cleanLook((me && me.look) || prof.look), tab: 0 };
    this.t = 0;
    this.pause = true;
    this.defaultFocus = 'lk:save';
  }
  draw(ui, dt) {
    this.t += dt;
    const fr = windowFrame(ui, 'lk', 330, 196, { title: 'Wardrobe', typing: true, onClose: () => ui.stopEditing() });
    if (!fr) return;
    const [x, y, w, h] = fr;
    this.name = labeledField(ui, 'Your name', 'lk:name', this.name, x, y + 24, 14, 'type a name');
    lookSection(ui, 'lk', this.st, this.t, x, y, w, y + 44);
    const ok = this.name.trim().length > 0;
    if (ui.button('lk:save', 'Looking good!', x + w / 2 - 60, y + h - 22, 120, 16, { disabled: !ok })) {
      ui.stopEditing();
      const prof = Object.assign({}, Profile.get() || {}, { name: this.name.trim().slice(0, 14), look: Object.assign({}, this.st.look) });
      Profile.set(prof);
      G.send({ t: 'act', a: 'look', name: prof.name, look: prof.look });
      Audio2.sfx('craft');
      G.closeModal();
    }
  }
}

// ===================================================================== join
class JoinScreen {
  constructor() { this.rooms = null; this.t = 99999; this.code = ''; }
  draw(ui, dt) {
    this.t += dt;
    if (this.t > 3000) { this.t = 0; G.fetchRooms().then((r) => { this.rooms = r; }).catch(() => { this.rooms = []; }); }
    const fr = windowFrame(ui, 'jn', 280, 190, { title: 'Join a friend\'s valley', typing: true, onClose: () => ui.stopEditing() });
    if (!fr) return;
    const [x, y, w, h] = fr;
    let cy = y + 24;
    if (!this.rooms) ui.text('Looking for valleys…', x + 12, cy, UI_COL.inkSoft);
    else if (!this.rooms.length) ui.wrap('No valleys are open on this server yet. Ask your friend to choose "Host Co-op".', x + 12, cy, w - 24, UI_COL.inkSoft);
    else for (const r of this.rooms.slice(0, 5)) {
      const label = r.valley + ' — ' + r.host + ' (' + (r.players + 1) + ')';
      if (ui.button('jn:' + r.code, label, x + 12, cy, w - 24, 16, { icon: SPR.ui('home') })) { this._join(r.code); return; }
      cy += 19;
    }
    const by = y + h - 40;
    ui.text('Room code', x + 12, by + 3, UI_COL.inkSoft);
    this.code = ui.textField('jn:code', this.code.toUpperCase(), x + 72, by, 60, 4, { placeholder: 'ABCD' }).toUpperCase();
    if (ui.button('jn:go', 'Join', x + 140, by, 50, 14, { disabled: this.code.length !== 4 })) { this._join(this.code); return; }
    ui.text(Cloud.enabled ? 'Friends on the guest list can sign in here and join.' : 'Players on your network can open this page and join.', x + 12, y + h - 18, UI_COL.muted);
  }
  // check name and look (prefilled from the profile), then join
  _join(code) {
    G.ui.stopEditing();
    G.closeModal();
    G.openModal(new CreateScreen({ join: code }));
  }
}

// ===================================================================== confirm
class ConfirmScreen {
  constructor(msg, onYes, yes, no, focusYes) { this.msg = msg; this.onYes = onYes; this.yes = yes || 'Yes'; this.no = no || 'No'; this.pause = true; this.defaultFocus = focusYes ? 'cf:y' : 'cf:n'; }
  draw(ui) {
    const [x, y, w, h] = centered(ui.view, 220, 34 + ui.wrapHeight(this.msg, 196) + 22);
    ui.panel('paper', x, y, w, h);
    ui.wrap(this.msg, x + 12, y + 10, w - 24, UI_COL.ink);
    const by = y + h - 24;
    if (ui.button('cf:y', this.yes, x + w / 2 - 74, by, 70, 15)) { G.closeModal(); this.onYes(); return; }
    if (ui.button('cf:n', this.no, x + w / 2 + 4, by, 70, 15) || wantClose()) G.closeModal();
  }
}

// ===================================================================== help
const HELP_PAGES = [
  ['Controls', [
    'Move: WASD / arrow keys (or left stick, or drag on the left of a touch screen). Hold Shift (or a trigger) to run.',
    'E or Space: interact — gather, talk, pick up, plant, place, observe birds',
    'F (or right-click): nest site / details of the thing in front of you',
    '1–8, mouse wheel, Q/R: choose a hotbar item. Hold a seed or box and press E to plant/place it.',
    'Tab: journal · I: bag · M: map (click to set a pin or travel) · T: chat (co-op) · Esc: menu',
    'Gamepad: A interact · X nest site · Y journal · B back · LB/RB hotbar · Start menu',
  ]],
  ['How to play', [
    '1. Find clues. Visiting birds and Field Notes (sparkling papers) reveal who a bird is, where it nests and what its nest is made of.',
    '2. Gather materials. Shake trees for twigs, cut long grass, scoop mud, scrape moss and lichen, brush sheep, collect dewy spider silk in the morning…',
    '3. Create habitat. Plant trees, shrubs, thistles, herbs and reeds; craft nest boxes, platforms and banks; dig ponds.',
    '4. Build the nest at the right site (press F there). If the habitat is right and it\'s the breeding season, a pair moves in.',
    '5. Watch eggs hatch and chicks fledge on the nest cam (F at the nest) — then the species is nested! Nest all ' + SPECIES.length + ' species.',
  ]],
  ['Tips', [
    'Sleep in your cottage to end the day. Eggs, chicks and plants grow overnight.',
    'Each species has a season: most nest in spring & summer, some even in autumn or winter.',
    'Check a nest site with F before building: it shows exactly which habitat needs are met. Or press "Where can it nest?" in the journal and follow the arrow.',
    'Mud is easier to find after rain. Spider webs only sparkle until 11:00.',
    'Watch a bird closely and you\'ll see whether it\'s a male or a female — where their plumage differs. The journal\'s Pair page shows both, and who does what at the nest.',
    'On day ' + FEST_DAY + ' of every season the village holds a festival on the green, with ribbons to win and a keepsake for gold. A letter arrives the day before.',
    'Sell mushrooms, berries and nuts to Basil for coins. Fledged species earn conservation grants.',
    'Co-op: everyone shares the valley, the coins and the nest-material pouch.',
  ]],
];

class HelpScreen {
  constructor() { this.page = 0; this.pause = true; }
  draw(ui) {
    const fr = windowFrame(ui, 'hp', 340, 228, { tabs: true });
    if (!fr) return;
    const [x, y, w] = fr;
    this.page = ui.tabs('hp', HELP_PAGES.map((p) => p[0]), x + 6, y, this.page);
    let cy = y + 26;
    for (const line of HELP_PAGES[this.page][1]) {
      cy += ui.wrap(line, x + 12, cy, w - 24, UI_COL.ink) + 4;
    }
  }
}

// ===================================================================== settings
class SettingsScreen {
  constructor() { this.pause = true; }
  draw(ui) {
    const fr = windowFrame(ui, 'st', 230, 216, { title: 'Settings', onClose: () => Audio2.savePrefs() });
    if (!fr) return;
    const [x, y, w] = fr;
    let cy = y + 26;
    const row = (label, key) => {
      ui.text(label, x + 14, cy + 3, UI_COL.inkSoft);
      const v = Math.round(Audio2.vol[key] * 10);
      const nv = ui.stepper('st:' + key, '', x + 100, cy, 110, v, 11, (sx, sy, sw) => {
        ui.bar(sx + 2, sy + 4, sw - 4, 6, v / 10, '#4a8a3a');
      });
      if (nv !== v) {
        // stepper wraps around; clamp instead
        const want = (nv === 0 && v === 10) ? 10 : (nv === 10 && v === 0) ? 0 : nv;
        Audio2.vol[key] = want / 10; Audio2.applyVolumes();
        if (key === 'sfx') Audio2.sfx('pop');
      }
      cy += 20;
    };
    row('Music', 'music');
    row('Sounds', 'sfx');
    ui.text('Touch controls', x + 14, cy + 3, UI_COL.inkSoft);
    if (ui.button('st:touch', G.touchPref === 'on' ? 'Always' : G.touchPref === 'off' ? 'Hidden' : 'Auto', x + 100, cy, 110, 14)) {
      G.touchPref = G.touchPref === 'auto' ? 'on' : G.touchPref === 'on' ? 'off' : 'auto';
      try { localStorage.setItem('nested.touch', G.touchPref); } catch (e) { /* ignore */ }
    }
    cy += 20;
    // gameplay comfort
    const P = G.prefs;
    const cycle = (id, label, value, onClick, opts) => {
      ui.text(label, x + 14, cy + 3, UI_COL.inkSoft);
      if (ui.button(id, value, x + 100, cy, 110, 14, opts || {})) { onClick(); Prefs.save(P); Audio2.sfx('tick'); }
      cy += 20;
    };
    cycle('st:run', 'Always run', P.run ? 'On (Shift walks)' : 'Off (Shift runs)', () => { P.run = !P.run; });
    cycle('st:zoom', 'View', (ZOOMS.find((z) => z.v === (P.zoom | 0)) || ZOOMS[1]).label, () => {
      const i = ZOOMS.findIndex((z) => z.v === (P.zoom | 0));
      P.zoom = ZOOMS[(i + 1) % ZOOMS.length].v;
      G.resize();
    });
    const FX = ['auto', 'full', 'light'];
    cycle('st:fx', 'Effects', P.fx === 'auto' ? 'Auto (' + (G.autoLight ? 'light' : 'full') + ')' : P.fx === 'full' ? 'Full' : 'Light (faster)', () => {
      P.fx = FX[(FX.indexOf(P.fx) + 1) % FX.length];
    }, { tip: 'Light effects skip the weather dimming by day and the extra night colour pass, and use fewer raindrops — much faster on slow computers.' });
    const host = !G.state || G.isHost;
    cycle('st:day', 'Day length', host ? (DAY_SPEEDS[P.day] || DAY_SPEEDS[0]).label : 'set by the host', () => {
      P.day = ((P.day | 0) + 1) % DAY_SPEEDS.length;
      if (G.link && G.link.world) G.link.world.setDaySpeed(DAY_SPEEDS[P.day].ms);
    }, { disabled: !host });
    if (ui.button('st:fs', 'Toggle fullscreen', x + 14, cy, w - 28, 14)) {
      try {
        const pr = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
        if (pr && pr.catch) pr.catch(() => G.toast('Fullscreen is not available here.', 'no'));
      } catch (e) { G.toast('Fullscreen is not available here.', 'no'); }
    }
  }
}

// ===================================================================== pause menu
class PauseScreen {
  constructor() { this.pause = true; }
  draw(ui) {
    const cloudLine = Cloud.enabled && G.isHost;
    const [x, y, w, h] = centered(ui.view, 170, (G.roomCode ? 191 : 169) + (cloudLine ? 10 : 0));
    ui.panel('paper', x, y, w, h);
    ui.text('Paused', x + w / 2, y + 8, UI_COL.ink, { align: 'center' });
    if (G.state && G.state.players.size > 1) ui.text('(time keeps running in co-op)', x + w / 2, y + 18, UI_COL.muted, { align: 'center' });
    let cy = y + 30;
    const b = (id, label) => { const r = ui.button(id, label, x + 20, cy, w - 40, 15); cy += 19; return r; };
    if (b('ps:res', 'Resume') || wantClose()) { G.closeModal(); return; }
    if (b('ps:jr', 'Journal')) { G.closeModal(); G.openModal(new JournalScreen()); return; }
    if (b('ps:look', 'Wardrobe')) { G.closeModal(); G.openModal(new LookScreen()); return; }
    if (b('ps:help', 'How to play')) { G.openModal(new HelpScreen()); return; }
    if (b('ps:set', 'Settings')) { G.openModal(new SettingsScreen()); return; }
    if (b('ps:quit', G.isHost ? 'Save & quit to title' : 'Leave valley')) { G.quitToTitle(); return; }
    if (G.roomCode) {
      ui.text('Room code: ' + G.roomCode, x + w / 2, cy + 2, UI_COL.blue, { align: 'center' });
      ui.text('Friends: open ' + location.host, x + w / 2, cy + 12, UI_COL.muted, { align: 'center' });
      cy += 22;
    }
    if (cloudLine) ui.text(Cloud.statusText(), x + w / 2, cy + 4, UI_COL.muted, { align: 'center' });
  }
}
