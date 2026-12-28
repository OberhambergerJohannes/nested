'use strict';
// Screens that tell you something: villagers talking, a new rank, the notice board, landmarks, letters,
// a clue found, the morning summary, and going to sleep.

// ===================================================================== dialogue
class DialogueScreen {
  constructor(d) { this.set(d); this.pause = true; }
  set(d) { this.d = d; this.line = 0; this.chars = 0; this.focused = false; Audio2.sfx('open'); }
  draw(ui, dt) {
    const v = ui.view;
    const w = Math.min(v.w - 10, 420), h = 74;
    const x = Math.floor((v.w - w) / 2), y = v.h - h - 6;
    ui.panel('paper', x, y, w, h);
    ui.panel('slot', x + 14, y + 6, 36, 36);
    ui.icon(SPR.portrait(this.d.npc), x + 16, y + 8);
    const npc = NPCS[this.d.npc];
    ui.text(npc.name, x + 32, y + 46, UI_COL.ink, { align: 'center' });
    ui.text(npc.role, x + 32, y + 56, UI_COL.muted, { align: 'center' });
    const fr = (G.state.prog && G.state.prog.fr && G.state.prog.fr[this.d.npc]) || 0, hearts = Math.min(MAX_HEARTS, Math.floor(fr / HEART));
    for (let hh = 0; hh < MAX_HEARTS; hh++) ui.text(hh < hearts ? '♥' : '♡', x + 16 + hh * 7, y + 64, hh < hearts ? '#d8485a' : '#c8b898');
    const text = this.d.lines[this.line] || '';
    this.chars = Math.min(text.length, this.chars + dt * 0.06);
    const shown = text.slice(0, Math.floor(this.chars));
    if (Math.floor(this.chars) % 3 === 0 && this.chars < text.length) Audio2.sfx('tick');
    ui.wrap(shown, x + 70, y + 8, w - 78, UI_COL.ink, LINE_H, 5);
    const done = this.chars >= text.length;
    const last = this.line >= this.d.lines.length - 1;
    const adv = Input.hit('act') || Input.hit('enter') || (Input.mouse.clicked && Input.mouse.y > y);
    if (!done) { if (adv) { this.chars = text.length; Input.mouse.clicked = false; } return; }
    if (!last) {
      const kl = Input.keyLabel('ok');
      if (Input.touchMode) ui.text('▼', x + w - 14, y + h - 12, UI_COL.inkSoft);
      else { ui.text('▼', x + w - 18 - ui.keyHintW(kl), y + h - 13, UI_COL.inkSoft); ui.keyHint(kl, x + w - 10 - ui.keyHintW(kl), y + h - 15); }
      if (adv) { this.line++; this.chars = 0; Input.mouse.clicked = false; Audio2.sfx('page'); }
      return;
    }
    // options: the way out is focused, so Space (or A) leaves the conversation
    const opts = this.d.opts || [{ id: 'bye', label: 'Bye' }];
    const exitId = (opts.find((o) => o.id === 'bye') || opts[opts.length - 1]).id;
    if (!this.focused) { ui.wantFocus = 'dl:' + exitId; this.focused = true; }
    const key = Input.keyLabel('ok');
    let bx = x + 70;
    const by = y + h - 19;
    for (const o of opts) {
      const bw = ui.font.measure(o.label) + 14, kw = o.id === exitId && !Input.touchMode ? ui.keyHintW(key) + 3 : 0;
      if (bx + bw + kw > x + w - 4) break;
      if (ui.button('dl:' + o.id, o.label, bx, by, bw, 14, { key: o.id === exitId ? key : null })) { this.choose(o.id); return; }
      bx += bw + kw + 4;
    }
    if (wantClose()) this.choose('bye');
  }
  choose(id) {
    if (id === 'bye') { G.closeModal(); return; }
    if (id === 'shop') { G.closeModal(); G.openModal(new ShopScreen()); return; }
    G.send({ t: 'act', a: 'opt', npc: this.d.npc, o: id });
  }
}

// ===================================================================== rank up
class LevelUpScreen {
  constructor(lvl, got) { this.lvl = lvl; this.got = got || []; this.pause = true; this.t = 0; this.defaultFocus = 'lu:ok'; Audio2.sfx('fanfare'); this.burst = false; }
  draw(ui, dt) {
    this.t += dt;
    if (!this.burst && G.me) { this.burst = true; G.fx.burst('confetti', G.me.x, G.me.y - 30, 24); }
    const v = ui.view;
    ui.rect(0, 0, v.w, v.h, 'rgba(20,18,32,0.4)');
    const lines = this.got.length ? this.got : ['Keep watching and helping the birds!'];
    const hgt = 66 + lines.reduce((a, l) => a + ui.wrapHeight('• ' + l, 220), 0);
    const [x, y, w, h] = centered(v, 250, hgt);
    ui.panel('note', x, y, w, h);
    const sc = this.t < 250 ? 1 : 1;
    ui.text('★ New birder rank! ★', x + w / 2, y + 8, '#c8961a', { align: 'center', scale: sc });
    ui.text('Rank ' + this.lvl + ': ' + RANKS[this.lvl - 1], x + w / 2, y + 20, UI_COL.ink, { align: 'center' });
    let cy = y + 34;
    for (const l of lines) cy += ui.wrap('• ' + l, x + 15, cy, 220, UI_COL.inkSoft);
    if (ui.button('lu:ok', 'Wonderful!', x + w / 2 - 40, y + h - 21, 80, 15, { key: Input.keyLabel('ok') }) || (this.t > 400 && wantClose())) G.closeModal();
  }
}

// ===================================================================== notice board
class BoardScreen {
  constructor() { this.pause = true; this.defaultFocus = 'nb:x'; Audio2.sfx('page'); }
  draw(ui) {
    const S = G.state;
    const foot = ui.font.wrap('New notices every morning. They\'re optional — help when you like!', 284);
    const fr = windowFrame(ui, 'nb', 300, 140 + foot.length * LINE_H, { style: 'wood', title: 'Notice Board', titleCol: UI_COL.cream, titleY: 6 });
    if (!fr) return;
    const [x, y, w, h] = fr;
    const tasks = S.board || [];
    if (!tasks.length) ui.wrap('No notices today. Check back tomorrow morning!', x + 12, y + 30, w - 24, UI_COL.cream);
    tasks.forEach((t, i) => {
      const cy = y + 22 + i * 58;
      ui.panel('note', x + 8, cy, w - 16, 52);
      ui.icon(SPR.portrait(t.npc), x + 12, cy + 4, 0.7);
      ui.text(NPCS[t.npc].name + ': "' + t.text + '"', x + 40, cy + 6, UI_COL.ink);
      ui.icon(SPR.matIcon(t.mat), x + 40, cy + 16);
      const have = S.mats[t.mat] || 0;
      ui.text(t.n + ' ' + MATS[t.mat].name + ' (you have ' + have + ')', x + 58, cy + 20, have >= t.n ? UI_COL.ok : UI_COL.inkSoft);
      ui.text('Reward: ' + (15 + t.n * 6) + ' coins · friendship', x + 40, cy + 32, UI_COL.muted);
      if (t.done) ui.text('Done by ' + t.done + ' ✓', x + w - 20, cy + 32, UI_COL.ok, { align: 'right' });
      else if (ui.button('nb:' + i, 'Hand in', x + w - 74, cy + 30, 58, 14, { disabled: have < t.n })) G.send({ t: 'act', a: 'board', i });
    });
    foot.forEach((l, i) => ui.text(l, x + w / 2, y + h - 3 - (foot.length - i) * LINE_H, '#e8d8b8', { align: 'center' }));
  }
}

// ===================================================================== landmarks
class LoreScreen {
  constructor(kind, first) { this.kind = kind; this.first = first; this.pause = true; this.t = 0; this.defaultFocus = 'lo:ok'; Audio2.sfx(first ? 'clue' : 'page'); }
  draw(ui, dt) {
    this.t += dt;
    const l = LANDMARKS[this.kind];
    const [x, y, w, h] = centered(ui.view, 280, 60 + ui.wrapHeight(l.lore, 250) + (this.first ? 12 : 0));
    ui.panel('note', x, y, w, h);
    if (this.first) ui.text('★ Landmark discovered! ★', x + w / 2, y + 8, '#c8961a', { align: 'center' });
    ui.text(l.name, x + w / 2, y + (this.first ? 20 : 10), UI_COL.ink, { align: 'center' });
    const ty = y + (this.first ? 34 : 24);
    ui.wrap(l.lore, x + 15, ty, w - 30, UI_COL.inkSoft);
    if (this.first) ui.text('+' + LANDMARK_REWARD + ' coins', x + w / 2, y + h - 34, '#a8761a', { align: 'center' });
    if (ui.button('lo:ok', 'Lovely!', x + w / 2 - 35, y + h - 21, 70, 15, { key: Input.keyLabel('ok') }) || (this.t > 300 && wantClose())) G.closeModal();
  }
}

// ===================================================================== mail
class MailScreen {
  constructor() { this.pause = true; this.sel = null; this.page = 0; }
  draw(ui) {
    const S = G.state;
    const fr = windowFrame(ui, 'ml', 400, 236, { title: 'Letters', titleLeft: true });
    if (!fr) return;
    const [x, y, w, h] = fr;
    const letters = S.mail.slice().reverse();
    if (this.sel == null && letters.length) this.open(letters.find((l) => !l.read) || letters[0]);
    const lw = 116;
    letters.slice(0, 12).forEach((l, i) => {
      const cy = y + 22 + i * 17;
      const st = ui.widget('ml:' + l.id, x + 8, cy, lw, 16);
      ui.panel(this.sel === l.id ? 'slotsel' : (st.over || st.focused) ? 'slothot' : 'slot', x + 8, cy, lw, 16);
      ui.icon(SPR.ui('letter'), x + 9, cy);
      ui.text(l.title.length > 17 ? l.title.slice(0, 16) + '…' : l.title, x + 26, cy + 4, l.read ? UI_COL.inkSoft : UI_COL.ink);
      if (!l.read) ui.rect(x + lw + 2, cy + 6, 3, 3, '#c8483a');
      if (st.focused) ui.focusRing(x + 8, cy, lw, 16);
      if (st.clicked || st.focused) this.open(l);
    });
    const l = S.mail.find((m) => m.id === this.sel);
    const dx = x + lw + 14, dw = w - lw - 22;
    ui.panel('note', dx, y + 22, dw, h - 30);
    if (!l) return;
    ui.text(l.title, dx + 8, y + 30, UI_COL.ink);
    ui.text('From ' + l.from + ' · ' + l.d, dx + 8, y + 40, UI_COL.muted);
    const lines = ui.font.wrap(l.body, dw - 16);
    const per = Math.floor((h - 64) / LINE_H);
    const pages = Math.ceil(lines.length / per);
    this.page = clamp(this.page, 0, pages - 1);
    lines.slice(this.page * per, this.page * per + per).forEach((s, i) => ui.text(s, dx + 8, y + 54 + i * LINE_H, UI_COL.ink));
    if (pages > 1) {
      if (ui.button('ml:pp', '<', dx + dw - 58, y + h - 22, 16, 12, { disabled: this.page === 0 })) this.page--;
      ui.text((this.page + 1) + '/' + pages, dx + dw - 30, y + h - 20, UI_COL.inkSoft, { align: 'center' });
      if (ui.button('ml:np', '>', dx + dw - 20, y + h - 22, 16, 12, { disabled: this.page >= pages - 1 })) this.page++;
    }
  }
  open(l) {
    if (this.sel === l.id) return;
    this.sel = l.id; this.page = 0;
    Audio2.sfx('page');
    if (!l.read) G.send({ t: 'act', a: 'mail', id: l.id });
  }
}

// ===================================================================== clue card
class ClueScreen {
  constructor(sp, i, src) { this.sp = sp; this.i = i; this.src = src; this.pause = true; this.t = 0; this.defaultFocus = 'cl:ok'; Audio2.sfx('clue'); }
  draw(ui, dt) {
    this.t += dt;
    const sp = SPECIES_BY_ID[this.sp];
    const [x, y, w, h] = centered(ui.view, 300, 150);
    ui.panel('note', x, y, w, h);
    ui.text(this.src === 'obs' ? 'You observed a bird!' : this.src === 'quest' ? 'A tip from a friend!' : 'You found a Field Note!', x + w / 2, y + 10, UI_COL.blue, { align: 'center' });
    ui.panel('slot', x + 10, y + 24, 36, 36);
    birdThumb(ui, sp.id, x + 12, y + 26, 32, false);
    ui.text(sp.name, x + 54, y + 26, UI_COL.ink);
    ui.text('Clue ' + (this.i + 1) + ' of 3', x + 54, y + 37, UI_COL.inkSoft);
    for (let k = 0; k < 3; k++) ui.rect(x + 54 + k * 14, y + 48, 12, 4, k <= this.i ? '#4a8a3a' : '#d8c8a0');
    ui.wrap(sp.hints[this.i], x + 12, y + 66, w - 24, UI_COL.ink, LINE_H, 5);
    if (this.i >= 2) {
      const sc = 1 + Math.max(0, 0.3 - this.t / 1000);
      ui.text('★ Nest blueprint learned! ★', x + w / 2, y + h - 36, '#c8961a', { align: 'center', scale: sc > 1.1 ? 1 : 1 });
    }
    if (ui.button('cl:jr', 'Journal', x + w / 2 - 74, y + h - 22, 70, 15)) { G.closeModal(); G.openModal(new JournalScreen(0, sp.id)); return; }
    if (ui.button('cl:ok', 'OK', x + w / 2 + 4, y + h - 22, 70, 15) || wantClose()) G.closeModal();
  }
}

// ===================================================================== morning summary
class DayScreen {
  constructor(sum) {
    this.sum = sum; this.pause = true; this.t = 0; this.defaultFocus = 'dy:ok';
    if (sum.newSpecies && sum.newSpecies.length) Audio2.sfx('fanfare'); else Audio2.sfx('arrive');
    G.note('Good morning! ' + dateStr(G.state.time) + '.', 'sun');
    for (const [ic, line] of sum.lines) G.note(line, ic);
  }
  draw(ui, dt) {
    this.t += dt;
    const v = ui.view;
    ui.rect(0, 0, v.w, v.h, 'rgba(20,18,32,0.55)');
    const [x, y, w, h] = centered(v, 330, 74 + Math.max(1, this.sum.lines.length) * 11 + (this.sum.newSpecies.length ? 30 : 0));
    ui.panel('paper', x, y, w, h);
    const wIcon = { sun: 'sun', rain: 'rain', cloud: 'cloud', snow: 'snow' }[this.sum.weather] || 'sun';
    ui.icon(SPR.ui(wIcon), x + 10, y + 8);
    ui.text('Good morning!', x + 30, y + 8, UI_COL.ink);
    ui.text(this.sum.date, x + 30, y + 18, UI_COL.inkSoft);
    let cy = y + 34;
    if (!this.sum.lines.length) { ui.text('A quiet night in the valley.', x + 14, cy, UI_COL.inkSoft); cy += 11; }
    for (const [ic, line] of this.sum.lines) {
      ui.icon(SPR.ui({ heart: 'heart', egg: 'egg', chick: 'chick', star: 'star', nest: 'nest', leaf: 'leaf' }[ic] || 'leaf'), x + 10, cy - 4, 0.75);
      ui.wrap(line, x + 24, cy, w - 34, line.startsWith('NEW SPECIES') ? '#a8761a' : UI_COL.ink, LINE_H, 1);
      cy += 11;
    }
    if (this.sum.newSpecies.length) {
      cy += 4;
      this.sum.newSpecies.forEach((id, i) => {
        const bob = Math.round(Math.sin(this.t / 200 + i) * 2);
        birdThumb(ui, id, x + w / 2 - this.sum.newSpecies.length * 14 + i * 28, cy + bob, 24, false);
      });
      cy += 26;
    }
    if (G.isHost) ui.text('Game saved.', x + w - 10, y + 8, UI_COL.muted, { align: 'right' });
    if (ui.button('dy:ok', 'Start the day', x + w / 2 - 50, y + h - 22, 100, 15, { key: Input.keyLabel('ok') }) || (this.t > 400 && wantClose())) G.closeModal();
  }
}

// ===================================================================== sleeping
class SleepScreen {
  constructor() { this.pause = false; this.t = 0; }
  draw(ui, dt) {
    this.t += dt;
    const S = G.state, v = ui.view;
    ui.rect(0, 0, v.w, v.h, 'rgba(10,10,30,0.7)');
    const [x, y, w, h] = centered(v, 220, 60);
    ui.panel('dark', x, y, w, h);
    ui.text('Zzz… waiting for everyone to sleep', x + w / 2, y + 10, UI_COL.paper, { align: 'center' });
    ui.text((S.sleepN || 1) + ' of ' + (S.sleepTotal || 1) + ' asleep', x + w / 2, y + 22, '#c8c0e0', { align: 'center' });
    if (ui.button('slp:c', 'Get up', x + w / 2 - 35, y + h - 20, 70, 14) || wantClose()) { G.send({ t: 'act', a: 'sleep', v: false }); G.closeModal(); }
  }
}
