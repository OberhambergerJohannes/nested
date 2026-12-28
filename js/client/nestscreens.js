'use strict';
// Choosing a bird for a nest site, and a nest's own window with the nest cam (js/client/nestcam.js).

// ===================================================================== nest site
class SiteScreen {
  constructor(host) { this.host = host; this.pause = true; this.sel = 0; }
  hostObj() { return this.host.tile ? null : G.state.objs.get(this.host.id); }
  draw(ui) {
    const S = G.state;
    const h0 = this.hostObj();
    if (!this.host.tile && !h0) { G.closeModal(); return; }
    const target = this.host.tile ? { tile: this.host.tile } : h0;
    const fr = windowFrame(ui, 'si', 380, 232, { title: this.host.tile ? 'Long grass by the water' : hostName(h0), titleLeft: true });
    if (!fr) return;
    const [x, y, w, h] = fr;
    const sites = sitesOf(S, target);
    let cy = y + 20;
    // existing nests on this host
    const nests = h0 ? nestsOfHost(S, h0.id) : [];
    if (nests.length) {
      for (const n of nests) {
        const sp = SPECIES_BY_ID[n.kind];
        if (ui.button('si:n' + n.id, sp.name + ': ' + NEST_STAGE_LABEL[n.st], x + 10, cy, w - 20, 14, { icon: SPR.ui('nest') })) { G.closeModal(); G.openModal(new NestScreen(n.id)); return; }
        cy += 17;
      }
    }
    const full = h0 && activeNests(S, h0.id).length >= hostSlots(h0);
    // building here clears an old nest away first
    const tileNest = this.host.tile ? S.objs.get(S.occ[tIdx(this.host.tile[0], this.host.tile[1])]) : null;
    const clearsOld = h0 ? nests.length >= hostSlots(h0) : isOldNest(tileNest);
    // candidate species
    const cands = SPECIES.filter((s) => sites.includes(s.site) && S.journal[s.id].h >= 2 && s.site !== 'parasite');
    const unknownCount = SPECIES.filter((s) => sites.includes(s.site) && S.journal[s.id].h < 2).length;
    if (!sites.length) {
      cy += ui.wrap(siteHint(h0), x + 10, cy + 2, w - 20, UI_COL.inkSoft) + 6;
    } else if (full) {
      ui.text('There\'s no room for another nest here.', x + 10, cy + 2, UI_COL.inkSoft);
      cy += 14;
    } else if (!cands.length) {
      cy += ui.wrap('Site type: ' + sites.map((s) => SITES[s].label).join(', ') + '. ' +
        (unknownCount ? 'You don\'t know any bird that nests here yet — ' + unknownCount + (unknownCount === 1 ? ' species uses' : ' species use') + ' this kind of site. Find their clues!' : 'No bird in the valley nests in this kind of site.'), x + 10, cy + 2, w - 20, UI_COL.inkSoft) + 6;
    } else {
      // species list (left) and detail (right)
      this.sel = clamp(this.sel, 0, cands.length - 1);
      const lw = 104;
      cands.forEach((sp, i) => {
        const st = ui.widget('si:sp' + sp.id, x + 8, cy + i * 26, lw, 24);
        ui.panel(this.sel === i ? 'slotsel' : (st.over || st.focused) ? 'slothot' : 'slot', x + 8, cy + i * 26, lw, 24);
        birdThumb(ui, sp.id, x + 10, cy + i * 26 + 2, 20, false);
        ui.text(sp.name.length > 14 ? sp.name.split(' ').pop() : sp.name, x + 32, cy + i * 26 + 8, UI_COL.ink);
        if (st.focused) ui.focusRing(x + 8, cy + i * 26, lw, 24);
        if (st.clicked || st.focused) this.sel = i;
      });
      const sp = cands[this.sel];
      const dx = x + lw + 14, dw = w - lw - 22;
      let dy = cy;
      ui.panel('note', dx, dy, dw, y + h - 8 - dy);
      dy += 6;
      ui.text(sp.name, dx + 6, dy, UI_COL.ink);
      dy += 11;
      const known = S.journal[sp.id].h >= 3;
      if (!known) {
        ui.wrap('You know it nests here, but not what its nest is made of. Find its third clue!', dx + 6, dy, dw - 12, UI_COL.inkSoft);
      } else {
        if (Object.keys(sp.mats).length) dy = matsRow(ui, sp.mats, dx + 6, dy, dw - 12);
        else { ui.text('No materials needed!', dx + 6, dy + 2, UI_COL.ok); dy += 13; }
        const c = this.host.tile ? this.host.tile : hostCenter(h0);
        const ev = evalNest(S, sp, c[0], c[1], 0);
        for (const ch of ev.checks) {
          ui.icon(SPR.ui(ch.ok ? 'check' : 'cross'), dx + 4, dy - 3, 0.75);
          const lbl = ch.label + (ch.have != null && ch.k !== 'open' ? ' (' + ch.have + ')' : ch.have != null ? ' (' + ch.have + ')' : '');
          ui.text(lbl, dx + 18, dy, ch.ok ? UI_COL.ok : UI_COL.bad);
          dy += 9;
          if (ch.why && !ch.ok) { ui.text(ch.why, dx + 18, dy, UI_COL.muted); dy += 9; }
          dy += 1;
        }
        const enough = Object.keys(sp.mats).every((k) => (S.mats[k] || 0) >= sp.mats[k]);
        const label = sp.id === 'wren' ? 'Build cock nest' : Object.keys(sp.mats).length ? 'Build nest' : 'Prepare site';
        const by = y + h - 28;
        if (!ev.ok) ui.wrap('Birds won\'t settle until everything is ✓ — but you can build now.', dx + 6, by - 20, dw - 12, UI_COL.muted, LINE_H, 2);
        else if (clearsOld) ui.wrap('The old nest here is cleaned out first.', dx + 6, by - 11, dw - 12, UI_COL.muted, LINE_H, 1);
        if (ui.button('si:build', label, dx + 6, by, dw - 12, 15, { disabled: !enough, icon: SPR.ui('nest'), tip: enough ? '' : 'Not enough materials in the pouch.' })) {
          const msg = { t: 'act', a: 'nest', sp: sp.id };
          if (this.host.tile) { msg.x = this.host.tile[0]; msg.y = this.host.tile[1]; } else msg.host = h0.id;
          G.send(msg);
          G.closeModal();
          return;
        }
      }
    }
    // remove player-placed things
    if (h0 && h0.pl && !nests.some((n) => n.st !== 'old' && n.st !== 'built')) {
      const lbl = h0.type === 'struct' ? 'Pick up' : 'Dig up';
      if (ui.button('si:pick', lbl, x + 10, y + h - 22, 60, 14)) { G.send({ t: 'act', a: 'pickup', id: h0.id }); G.closeModal(); }
    }
  }
}

function hostName(o) {
  if (!o) return '';
  if (o.type === 'tree' || o.type === 'shrub' || o.type === 'plant') {
    const f = FLORA[o.kind];
    return f.name + (o.st < 2 && o.type !== 'plant' ? (o.st === 0 ? ' (sapling)' : ' (young)') : '');
  }
  if (o.type === 'struct') return STRUCTS[o.kind].name;
  if (o.type === 'building') return BUILDINGS[o.kind].name;
  return o.kind;
}

function siteHint(o) {
  if (!o) return 'Ground-nesting birds are fussy: long grass by water, long grass far from trees, or bare gravel at the water\'s edge.';
  if ((o.type === 'tree' || o.type === 'shrub') && o.st < 2) return 'It\'s still growing. Birds only nest in fully grown trees and shrubs — sleep a few nights and come back.';
  if (o.type === 'plant' && o.kind === 'reed') return o.st < 2 ? 'These reeds are still growing.' : 'A single clump isn\'t enough — plant more reeds or cattails close together (6 within 2 tiles) for a dense reed bed.';
  if (o.type === 'tree' && o.kind === 'willow') return 'A good tree.';
  return 'This isn\'t a nest site.';
}

// ===================================================================== nest info
class NestScreen {
  constructor(id) { this.id = id; this.pause = true; this.fact = Math.floor(Math.random() * 4); this.cam = new NestCam(id); this.defaultFocus = 'ns:jr'; }
  draw(ui, dt) {
    const S = G.state;
    const n = S.objs.get(this.id);
    if (!n) { G.closeModal(); return; }
    const sp = SPECIES_BY_ID[n.kind];
    const j = S.journal[sp.id];
    const fr = windowFrame(ui, 'ns', 336, 212);
    if (!fr) return;
    const [x, y, w, h] = fr;
    ui.panel('slot', x + 10, y + 8, 36, 36);
    birdThumb(ui, n.cu && (n.st === 'chicks' || n.st === 'fledged') ? 'cuckoo' : sp.id, x + 12, y + 10, 32, false);
    ui.text(sp.name + ' nest', x + 54, y + 9, UI_COL.ink);
    ui.text(NEST_STAGE_LABEL[n.st], x + 54, y + 20, UI_COL.blue);
    ui.text('Built by ' + (n.by || '?'), x + 54, y + 31, UI_COL.muted);
    if (j.h > 0 && ui.button('ns:song', 'Listen', x + w - 72, y + 27, 60, 15, { icon: SPR.ui('note'), tip: 'Play the song of the ' + sp.name })) Audio2.song(sp.id);
    // the nest cam
    const camX = x + 10, camY = y + 49;
    ui.rect(camX - 2, camY - 2, CAM_W * 2 + 4, CAM_H * 2 + 4, UI_COL.ink);
    this.cam.draw(ui, camX, camY, dt);
    // what's happening, to the right of the cam
    const rx = camX + CAM_W * 2 + 10, rw = x + w - 10 - rx, bottom = y + h - 24;
    let cy = camY;
    const say = (txt, col) => { cy += ui.wrap(txt, rx, cy, rw, col || UI_COL.ink) + 4; };
    if (n.st === 'eggs') {
      say(plural(n.eggs, 'egg') + (n.cu ? ' — and one that is a little bigger…' : '') + '.', UI_COL.ink);
      say((n.t === 0 ? 'Still laying — one egg a day. ' : eggsLine(sp.id) + ' ') + 'Hatching in about ' + plural(Math.max(1, sp.incub - n.t), 'day') + '.', UI_COL.inkSoft);
    } else if (n.st === 'chicks') {
      const left = Math.max(1, sp.nestling - n.t);
      if (n.cu) say('One huge chick: the cuckoo! Its foster parents feed it as if it were their own.', UI_COL.ink);
      else say(plural(n.ch, 'chick') + (sp.precocial ? ', out and about.' : ', hungry all day.'), UI_COL.ink);
      say((n.cu ? '' : sp.id === 'mallard' ? 'The ducklings follow their mother on the water. ' : chicksLine(sp.id) + ' ') + 'Fledging in about ' + plural(left, 'day') + '.', UI_COL.inkSoft);
    } else if (n.st === 'pair') {
      say('A pair has moved in! The first eggs are usually laid early in the morning — sleep and check back.');
    } else if (n.st === 'cock') {
      say('A male wren built this "cock nest" to impress a female. Build a second one within 10 tiles — she\'ll inspect both and choose one.');
    } else if (n.st === 'lining') {
      say('The female chose this nest! She lines it with soft feathers before laying.');
      cy = matsRow(ui, sp.lining, rx, cy, rw);
      if (ui.button('ns:line', 'Add the lining', rx, cy + 2, 100, 15, { disabled: !Object.keys(sp.lining).every((k) => (S.mats[k] || 0) >= sp.lining[k]) })) G.send({ t: 'act', a: 'line', id: n.id });
      cy += 20;
    } else if (n.st === 'built') {
      const c = nestCenter(S, n);
      const ev = evalNest(S, sp, c[0], c[1], n.id);
      say(ev.ok ? 'Everything is ready — a pair should arrive soon!' : 'Not quite right yet:', ev.ok ? UI_COL.ok : UI_COL.bad);
      cy -= 2;
      const rows = ev.checks.map((ch) => ({ ch, t: ch.label + (ch.have != null ? ' (' + ch.have + ')' : '') }));
      const full = rows.reduce((a, r) => a + ui.wrapHeight(r.t, rw - 12, 9) + (!r.ch.ok && r.ch.why ? ui.wrapHeight(r.ch.why, rw - 12, 9) : 0) + 1, 0);
      const why = cy + full <= bottom;
      for (const r of rows) {
        if (cy > bottom - 9) break;
        ui.icon(SPR.ui(r.ch.ok ? 'check' : 'cross'), rx - 2, cy - 3, 0.75);
        cy += ui.wrap(r.t, rx + 12, cy, rw - 12, r.ch.ok ? UI_COL.ok : UI_COL.bad, 9);
        if (!r.ch.ok && r.ch.why && why) cy += ui.wrap(r.ch.why, rx + 12, cy, rw - 12, UI_COL.muted, 9);
        cy += 1;
      }
    } else if (n.st === 'fledged') {
      say('The young have left the nest! The family stays nearby today.');
    } else if (n.st === 'old') {
      say(sp.reuse ? 'An old nest. ' + sp.name + 's often reuse their nests — a pair may return in the breeding season.'
        : inNestBox(S, n) ? 'An old nest in a nest box. Clean the box out (the action key does it) to get rid of fleas and mites — or just build a new nest: that cleans it out first.'
          : 'An old, empty nest. No need to tidy it away: it falls apart by itself within a few days, and a new nest can be built here at any time.');
    }
    // a fact under the cam
    if (j.h > 0) ui.wrap('Did you know? ' + sp.facts[this.fact % (j.n > 0 ? 4 : 2)], camX, camY + CAM_H * 2 + 6, CAM_W * 2, UI_COL.inkSoft, LINE_H, Math.max(1, Math.floor((bottom - camY - CAM_H * 2 - 4) / LINE_H)));
    const by = y + h - 20;
    if (n.st === 'old') { if (ui.button('ns:clean', 'Clean out', x + w - 150, by, 72, 14)) { G.send({ t: 'act', a: 'nclear', id: n.id }); G.closeModal(); } }
    else if (n.st === 'built' || n.st === 'cock' || n.st === 'lining') {
      if (ui.button('ns:rm', 'Remove nest', x + w - 150, by, 72, 14)) G.openModal(new ConfirmScreen('Remove this nest? Half of the materials will be returned.', () => { G.send({ t: 'act', a: 'nclear', id: n.id }); G.closeModal(); }));
    }
    if (ui.button('ns:jr', 'Journal', x + w - 72, by, 60, 14)) {
      G.closeModal();
      const under = G.modal; // opened from the journal: go back to it rather than opening a second one
      if (under instanceof JournalScreen) { under.tab = 0; under.sel = sp.id; under.sub = -1; }
      else G.openModal(new JournalScreen(0, sp.id));
    }
  }
}
