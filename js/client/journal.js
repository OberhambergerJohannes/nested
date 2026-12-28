'use strict';
// The journal: the birds (each one's nest, clues, facts and the pair), the clues, materials, quests,
// progress, the valley and the diary.

// ===================================================================== journal
class JournalScreen {
  constructor(tab, sp) {
    this.tab = tab || 0;
    this.sel = sp || null;
    this.sub = -1;
    this.pause = true;
    this.matSel = null;
    this.clueScroll = 0;
    Audio2.sfx('page');
  }
  draw(ui) {
    const fr = windowFrame(ui, 'jt', 460, 264, { tabs: true, key: 'journal' });
    if (!fr) return;
    const [x, y, w, h] = fr;
    this.tab = ui.tabs('jt', ['Birds', 'Clues', 'Materials', 'Quests', 'Progress', 'Valley', 'Diary'], x + 6, y, this.tab);
    const bx = x + 8, by = y + 20, bw = w - 16, bh = h - 28;
    if (this.tab === 0) this.drawBirds(ui, bx, by, bw, bh);
    else if (this.tab === 1) this.drawClues(ui, bx, by, bw, bh);
    else if (this.tab === 2) this.drawMats(ui, bx, by, bw, bh);
    else if (this.tab === 3) this.drawQuests(ui, bx, by, bw, bh);
    else if (this.tab === 4) this.drawProgress(ui, bx, by, bw, bh);
    else if (this.tab === 5) this.drawValley(ui, bx, by, bw, bh);
    else this.drawDiary(ui, bx, by, bw, bh);
  }

  // Everything that happened lately, newest first
  drawDiary(ui, x, y, w, h) {
    const list = G.diary.slice().reverse();
    ui.text('Diary', x + 4, y + 2, UI_COL.ink);
    if (!list.length) { ui.wrap('Nothing yet. Messages and morning news are written down here, so you can read them again later.', x + 4, y + 16, w - 8, UI_COL.muted); return; }
    // the time column is as wide as its longest entry, so the icon never covers "am"/"pm"
    const whenW = Math.max(60, ...list.slice(0, 60).map((e) => ui.font.measure(e.when))) + 4;
    const rows = [];
    for (const e of list) {
      const lines = ui.font.wrap(e.text, w - whenW - 30);
      rows.push({ e, lines });
    }
    // pages that fit
    const per = [], avail = h - 34;
    let page = [], used = 0;
    for (const r of rows) {
      const hh = r.lines.length * LINE_H + 3;
      if (used + hh > avail && page.length) { per.push(page); page = []; used = 0; }
      page.push(r); used += hh;
    }
    if (page.length) per.push(page);
    this.diaryPage = clamp(this.diaryPage || 0, 0, per.length - 1);
    let cy = y + 16;
    for (const r of per[this.diaryPage]) {
      ui.text(r.e.when, x + 4, cy, UI_COL.muted);
      if (r.e.icon && r.e.icon !== 'no' && SPR.ui(r.e.icon)) ui.icon(SPR.ui(r.e.icon), x + 4 + whenW, cy - 3, 0.75);
      r.lines.forEach((l, i) => ui.text(l, x + 20 + whenW, cy + i * LINE_H, r.e.icon === 'no' ? UI_COL.bad : UI_COL.ink));
      cy += r.lines.length * LINE_H + 3;
    }
    if (per.length > 1) {
      if (ui.button('dy:pp', '<', x + w - 70, y, 16, 12, { disabled: this.diaryPage === 0 })) this.diaryPage--;
      ui.text((this.diaryPage + 1) + '/' + per.length, x + w - 40, y + 2, UI_COL.muted, { align: 'center' });
      if (ui.button('dy:np', '>', x + w - 22, y, 16, 12, { disabled: this.diaryPage >= per.length - 1 })) this.diaryPage++;
    }
  }

  drawBirds(ui, x, y, w, h) {
    const S = G.state;
    // as many columns as needed to fit every bird; smaller cells once there are lots of them. The grid gets the
    // whole height below the top line, so that the detail panel beside it stays wide.
    const gh = h - 16;
    let cell = 24, rowsFit = Math.max(1, Math.floor(gh / (cell + 1)));
    let cols = Math.max(4, Math.ceil(SPECIES.length / rowsFit));
    if (cols > 7) { cell = 20; rowsFit = Math.max(1, Math.floor(gh / (cell + 1))); cols = Math.max(4, Math.ceil(SPECIES.length / rowsFit)); }
    if (!this.sel) this.sel = SPECIES[0].id;
    // filters: all birds, ones that need clues, blueprints ready to build, nested, visiting today
    const ut = unlockedTier(S);
    const today = new Set([...(S.featured || []), ...(S.visitors || []).map((v) => v.sp)]);
    const FILTERS = [
      ['All birds', () => true],
      ['Need clues', (sp, j) => j.h < 3 && sp.tier <= ut],
      ['Ready to build', (sp, j) => j.h >= 3 && j.n === 0],
      ['Nested', (sp, j) => j.n > 0],
      ['Here today', (sp) => today.has(sp.id)],
    ];
    const gw = cols * (cell + 1) - 1;
    this.filter = this.filter || 0;
    const fcount = SPECIES.filter((sp) => FILTERS[this.filter][1](sp, S.journal[sp.id])).length;
    // the top line: the filter, and how many species have nested so far
    const bw = Math.min(gw, 124);
    if (ui.button('jbf', 'Show: ' + FILTERS[this.filter][0] + ' (' + fcount + ')', x, y, bw, 13, { tip: 'Click to switch: all · need clues · ready to build · nested · here today' })) {
      this.filter = (this.filter + 1) % FILTERS.length;
      Audio2.sfx('tick');
    }
    const shown = SPECIES_BY_TIER.filter((sp) => FILTERS[this.filter][1](sp, S.journal[sp.id]));
    if (!shown.length) ui.wrap(['', 'No birds need clues right now.', 'No blueprints waiting to be built.', 'No species has nested yet.', 'No lead birds are visiting today.'][this.filter], x, y + 18, gw, UI_COL.muted);
    const gy = y + 16;
    shown.forEach((sp, i) => {
      const cx = x + (i % cols) * (cell + 1), cy = gy + Math.floor(i / cols) * (cell + 1);
      const j = S.journal[sp.id];
      const st = ui.widget('jb:' + sp.id, cx, cy, cell, cell);
      const sel = this.sel === sp.id;
      ui.panel(sel ? 'slotsel' : (st.over || st.focused) ? 'slothot' : 'slot', cx, cy, cell, cell);
      birdThumb(ui, sp.id, cx + 1, cy + 1, cell - 2, j.h === 0);
      if (j.n > 0) ui.icon(SPR.ui('star'), cx + cell - 12, cy - 3, 0.75);
      else if (j.h >= 3) ui.icon(SPR.ui('nest'), cx + cell - 12, cy - 3, 0.75);
      else if (j.h > 0) ui.text(j.h + '/3', cx + 2, cy + cell - 9, '#ffffff', { outline: UI_COL.ink });
      if (st.focused) ui.focusRing(cx, cy, cell, cell);
      if (st.clicked || (st.focused && this.sel !== sp.id)) { if (this.sel !== sp.id) { this.sel = sp.id; this.sub = -1; Audio2.sfx('tick'); } }
    });
    const n = nestedCount(S);
    ui.text(n + '/' + SPECIES.length + ' nested', x + bw + 6, y + 1, UI_COL.inkSoft);
    ui.bar(x + bw + 6, y + 10, gw - bw - 6, 3, n / SPECIES.length, '#e8b830');
    // detail
    const dx = x + cols * (cell + 1) + 8, dw = w - (dx - x);
    this.drawDetail(ui, SPECIES_BY_ID[this.sel], dx, y, dw, h);
  }

  drawDetail(ui, sp, x, y, w, h) {
    const S = G.state;
    const j = S.journal[sp.id];
    ui.panel('note', x, y, w, h);
    const ix = x + 8, iy = y + 8;
    if (j.h === 0) {
      ui.panel('slot', ix, iy, 36, 36);
      birdThumb(ui, sp.id, ix + 2, iy + 2, 32, true);
      ui.text('??? Unknown bird', ix + 44, iy + 4, UI_COL.ink);
      const ut = unlockedTier(S);
      if (sp.tier > ut) {
        const need = TIER_UNLOCK[sp.tier] - nestedCount(S);
        ui.wrap('Not seen in the valley yet. Help ' + need + ' more species nest and new birds will arrive.', ix + 44, iy + 16, w - 60, UI_COL.inkSoft);
      } else {
        ui.wrap('Rumoured around ' + ZONES_LABEL[sp.zone] + '. Observe visiting birds (stand still near them and press ' + Input.keyLabel('act') + ') and look for sparkling Field Notes.', ix + 44, iy + 16, w - 60, UI_COL.inkSoft);
      }
      return;
    }
    // the portrait: click it to hear the song (a good birder knows them by ear)
    const s = SPR.bird(sp.id);
    const ps = ui.widget('jd:song', ix, iy, 36, 36);
    ui.panel(ps.over || ps.focused ? 'slothot' : 'slot', ix, iy, 36, 36);
    const big = s.w > 34 || s.h > 34;
    if (big) birdThumb(ui, sp.id, ix + 2, iy + 2, 32, false);
    else ui.g.drawImage(s.perch, Math.round(ix + 18 - s.w / 2), Math.round(iy + 18 - s.h / 2));
    ui.icon(SPR.ui('note'), ix + 26, iy + 26, 0.625);
    if (ps.focused) ui.focusRing(ix, iy, 36, 36);
    if (ps.over || ps.focused) ui.tip = 'Listen to the ' + sp.name;
    if (ps.clicked) Audio2.song(sp.id);
    ui.text(sp.name, ix + 44, iy, UI_COL.ink);
    ui.text(sp.latin, ix + 44, iy + 10, UI_COL.muted);
    const status = j.n > 0 ? 'Nested! (' + j.first + ')' + (j.n > 1 ? ' · ' + j.n + ' broods' : '') : j.h >= 3 ? 'Blueprint known — build its nest!' : 'Clues: ' + j.h + '/3';
    ui.text(status, ix + 44, iy + 21, j.n > 0 ? UI_COL.ok : j.h >= 3 ? UI_COL.blue : UI_COL.inkSoft);
    if (sp.id !== 'cuckoo') ui.text('Nests in: ' + sp.breed.map((b) => SEASON_NAMES[b]).join(', '), ix + 44, iy + 31, UI_COL.inkSoft);
    // eggs
    const egg = SPR.egg(sp.id);
    ui.g.drawImage(egg.img, x + w - 26, iy, egg.w * 2, egg.h * 2);

    // sub tabs
    const subs = ['Nest', 'Clues', 'Facts', 'Pair'];
    if (this.sub < 0) this.sub = j.h >= 2 ? 0 : 1;
    // narrow page (small screens): slimmer tabs and a shorter button, so they never overlap
    const narrow = w < 300;
    this.sub = ui.tabs('js', subs, x + 6, iy + 42, this.sub, narrow ? 31 : 44);
    const findLbl = narrow ? 'Find spots' : 'Where can it nest?', findW = ui.font.measure(findLbl) + 12;
    if (j.h >= 3 && j.n === 0 && sp.site !== 'parasite' && ui.button('jb:find', findLbl, x + w - findW - 8, iy + 41, findW, 14, { tip: 'Where can it nest? Find every spot in the valley where this bird would move in, and point the way' })) {
      const f = G.findNestSpots(sp.id);
      this.sub = 0;
      G.toast(finderText(sp, f), f.count ? 'nest' : 'no');
      Audio2.sfx('page');
    }
    const cy0 = iy + 58, cx = x + 8, cw = w - 16;
    ui.rect(x + 4, cy0 - 3, w - 8, 1, '#c8b48a');
    let cy = cy0;
    if (this.sub === 0) {
      if (j.h < 2) { ui.wrap('Find more clues to learn where this bird nests.', cx, cy, cw, UI_COL.inkSoft); return; }
      ui.text('Site:', cx, cy, UI_COL.inkSoft);
      ui.text(SITES[sp.site].label, cx + 26, cy, UI_COL.ink);
      cy += 10;
      cy += ui.wrap(SITES[sp.site].detail, cx + 26, cy, cw - 26, UI_COL.muted);
      cy += 3;
      if (j.h < 3) { ui.wrap('One more clue reveals the nest materials.', cx, cy, cw, UI_COL.inkSoft); return; }
      if (sp.site === 'parasite') {
        ui.wrap('Needs: a Reed Warbler nest with fresh eggs, after Reed Warblers have raised a brood in the valley.', cx, cy, cw, UI_COL.ink);
        return;
      }
      ui.text('Materials:', cx, cy, UI_COL.inkSoft);
      cy += 9;
      if (Object.keys(sp.mats).length) cy = matsRow(ui, sp.mats, cx, cy, cw);
      else { ui.text('None — it needs no nest material!', cx, cy + 2, UI_COL.ok); cy += 12; }
      if (sp.lining) { ui.text('+ lining:', cx, cy + 4, UI_COL.inkSoft); cy = matsRow(ui, sp.lining, cx + 44, cy, cw - 44); }
      ui.text('Habitat:', cx, cy + 1, UI_COL.inkSoft);
      cy += 11;
      const habs = sp.hab.map((hb) => ({ why: hb.why, t: '• ' + habLabel(hb) }));
      if (sp.terr) habs.push({ t: '• Territorial: no other ' + sp.name.split(' ').pop() + ' nest within ' + sp.terr });
      // the reasons go under each need when there's room; otherwise they show when you point at it
      const bottom = y + h - (j.n === 0 && j.h > 0 ? 20 : 4);
      const full = habs.reduce((n, hb) => n + ui.wrapHeight(hb.t, cw, 9) + (hb.why ? ui.wrapHeight(hb.why, cw - 8, 9) + 1 : 1), 0);
      const showWhy = cy + full <= bottom;
      const m = Input.mouse;
      for (const hb of habs) {
        const y0 = cy;
        cy += ui.wrap(hb.t, cx, cy, cw, UI_COL.ink, 9);
        if (hb.why && showWhy) cy += ui.wrap(hb.why, cx + 8, cy, cw - 8, UI_COL.muted, 9);
        cy += 1;
        if (hb.why && !showWhy && m.x >= cx && m.x < cx + cw && m.y >= y0 && m.y < cy) ui.tip = hb.why;
      }
      // the nest-spot finder's answer for this bird
      const f = G.finder && G.finder.sp === sp.id ? G.finder : null;
      if (f && cy < y + h - 24) ui.wrap(finderText(sp, f), cx, cy + 3, cw, f.count ? UI_COL.ok : '#8a5a1a', LINE_H, Math.max(1, Math.floor((y + h - 8 - cy) / LINE_H)));
    } else if (this.sub === 1) {
      for (let i = 0; i < 3; i++) {
        const known = i < j.h;
        ui.text('Clue ' + (i + 1), cx, cy, known ? UI_COL.blue : UI_COL.muted);
        cy += 9;
        cy += ui.wrap(known ? sp.hints[i] : '???', cx, cy, cw, known ? UI_COL.ink : UI_COL.muted) + 4;
      }
    } else if (this.sub === 3) {
      this.drawPair(ui, sp, cx, cy, cw, y + h - 6);
    } else {
      const nFacts = j.n > 0 ? 4 : j.h >= 3 ? 2 : 1;
      cy += ui.wrap('Real life: ' + sp.real.clutch + ' · incubation ' + sp.real.incub + ' · fledging ' + sp.real.fledge, cx, cy, cw, UI_COL.inkSoft) + 2;
      for (let i = 0; i < nFacts; i++) cy += ui.wrap('• ' + sp.facts[i], cx, cy, cw, UI_COL.ink) + 3;
      if (nFacts < 4) ui.wrap(j.n > 0 ? '' : 'Raise a brood of ' + sp.name + 's to learn more!', cx, cy + 2, cw, UI_COL.muted);
    }
    if (j.n === 0 && j.h > 0 && this.sub !== 3) {
      const tracked = G.tracked === sp.id;
      if (ui.button('jd:track', tracked ? 'Tracking' : 'Track', x + w - 52, y + h - 18, 46, 14, { selected: tracked, tip: 'Show this bird\'s needs on screen while you play.' })) G.tracked = tracked ? null : sp.id;
    }
  }
  // Male and female side by side: how to tell them apart, which ones you have seen, who does what
  drawPair(ui, sp, x, y, w, bottom) {
    const S = G.state, sx = SEXES[sp.id] || { look: 'alike' };
    const seen = ((S.stats && S.stats.sexes) || {})[sp.id] || 0;
    const PW = 48, PH = 44; // room for most birds at double size
    const portrait = (px, sex, v) => {
      const st = ui.widget('jp:' + sex, px, y, PW, PH);
      ui.panel(st.over || st.focused ? 'slothot' : 'slot', px, y, PW, PH);
      const b = SPR.bird(sp.id, v);
      const k = b.w * 2 <= PW && b.h * 2 <= PH ? 2 : b.w <= PW && b.h <= PH ? 1 : 0.5;
      ui.g.drawImage(b.perch, Math.round(px + PW / 2 - b.w * k / 2), Math.round(y + PH / 2 - b.h * k / 2), Math.round(b.w * k), Math.round(b.h * k));
      if (sex !== 'both') ui.text(sex === 'm' ? '♂' : '♀', px + 3, y + 2, sex === 'm' ? UI_COL.blue : '#b04a6a');
      if (st.focused) ui.focusRing(px, y, PW, PH);
      // its voice: the song, the female's own call — or silence, where only the other sex sings
      const song = songFor(sp.id, sex === 'both' ? 'm' : sex);
      if (st.over || st.focused) ui.tip = song ? 'Listen to ' + (sex === 'both' ? 'its song' : sex === 'm' ? 'the male' : 'the female') : sex === 'm' ? 'The male doesn\'t make this call — only the female does.' : 'Only the male sings.';
      if (st.clicked && song) Audio2.song(song);
    };
    const rx = x + PW * 2 + 8, rw = w - PW * 2 - 8;
    let cy = y;
    if (sx.look === 'alike') {
      // one portrait does for both; the note says what (little) tells them apart
      portrait(x, 'both', sexVariant(sp.id, 'm'));
      const same = sx.same || SEX_LOOK_LABEL.alike + '.';
      const th = ui.wrapHeight(same, w - PW - 6, 9);
      ui.wrap(same, x + PW + 6, y + 2, w - PW - 6, UI_COL.ink, 9);
      cy += Math.max(PH + 4, th + 6);
    } else {
      portrait(x, 'm', sexVariant(sp.id, 'm'));
      portrait(x + PW + 4, 'f', sexVariant(sp.id, 'f'));
      ui.wrap(SEX_LOOK_LABEL[sx.look], rx, y + 2, rw, UI_COL.ink, 9, 2);
      ui.text('♂ ' + (seen & 1 ? 'seen ✓' : 'not yet'), rx, y + 23, seen & 1 ? UI_COL.ok : UI_COL.muted);
      ui.text('♀ ' + (seen & 2 ? 'seen ✓' : 'not yet'), rx, y + 33, seen & 2 ? UI_COL.ok : UI_COL.muted);
      cy += PH + 4;
      cy += ui.wrap('♂ ' + sx.m, x, cy, w, UI_COL.ink, 9) + 2;
      cy += ui.wrap('♀ ' + sx.f, x, cy, w, UI_COL.ink, 9) + 3;
    }
    if (sx.life) {
      // whatever doesn't fit shows when you point at it
      const t = 'Family life: ' + sx.life, room = Math.max(1, Math.floor((bottom - cy) / 9));
      const n = ui.font.wrap(t, w).length;
      ui.wrap(t, x, cy, w, UI_COL.inkSoft, 9, room);
      const m = Input.mouse;
      if (n > room && m.x >= x && m.x < x + w && m.y >= cy && m.y < bottom) ui.tip = sx.life;
    }
  }


  drawClues(ui, x, y, w, h) {
    const S = G.state;
    const log = S.log.slice().reverse();
    if (!log.length) { ui.wrap('No clues yet. Visiting birds and Field Notes (sparkling papers) hold clues about birds that might nest in the valley.', x + 6, y + 6, w - 12, UI_COL.inkSoft); return; }
    const per = Math.max(1, Math.floor((h - 18) / 30));
    const pages = Math.ceil(log.length / per);
    this.clueScroll = clamp(this.clueScroll, 0, pages - 1);
    let cy = y + 2;
    for (const e of log.slice(this.clueScroll * per, this.clueScroll * per + per)) {
      const sp = SPECIES_BY_ID[e.sp];
      ui.panel('note', x, cy, w, 28);
      birdThumb(ui, e.sp, x + 3, cy + 3, 22, false);
      const src = e.src === 'obs' ? 'observed' : e.src === 'note' ? 'Field Note' : e.src === 'quest' ? 'tip from a villager' : 'from Ada';
      ui.text(sp.name + ' · clue ' + (e.i + 1) + '/3 · ' + src + (e.by ? ' by ' + e.by : '') + ' · ' + e.d, x + 28, cy + 3, UI_COL.blue);
      ui.wrap(sp.hints[e.i], x + 28, cy + 12, w - 34, UI_COL.ink, LINE_H, 2);
      cy += 30;
    }
    if (pages > 1) {
      if (ui.button('jc:prev', '<', x + w / 2 - 40, y + h - 14, 16, 13, { disabled: this.clueScroll === 0 })) this.clueScroll--;
      ui.text((this.clueScroll + 1) + '/' + pages, x + w / 2, y + h - 11, UI_COL.inkSoft, { align: 'center' });
      if (ui.button('jc:next', '>', x + w / 2 + 24, y + h - 14, 16, 13, { disabled: this.clueScroll >= pages - 1 })) this.clueScroll++;
    }
  }

  drawMats(ui, x, y, w, h) {
    const S = G.state;
    ui.text('Shared nest-material pouch (everyone in the valley uses it)', x + 2, y, UI_COL.inkSoft);
    // two columns when there's room for every row plus the description, otherwise three
    const cols = 12 + Math.ceil(MAT_ORDER.length / 2) * 18 + 34 <= h ? 2 : 3;
    const colW = Math.floor((w - 4) / cols), rowsN = Math.ceil(MAT_ORDER.length / cols);
    MAT_ORDER.forEach((k, i) => {
      const cx = x + (i % cols) * colW, cy = y + 12 + Math.floor(i / cols) * 18;
      const st = ui.widget('jm:' + k, cx, cy, colW - 4, 17);
      if (st.over || st.focused || this.matSel === k) ui.rect(cx, cy, colW - 4, 17, '#efe0bc');
      ui.icon(SPR.matIcon(k), cx + 1, cy);
      ui.text(MATS[k].name, cx + 20, cy + 4, UI_COL.ink);
      ui.text(String(S.mats[k] || 0), cx + colW - 10, cy + 4, (S.mats[k] || 0) > 0 ? UI_COL.ok : UI_COL.muted, { align: 'right' });
      if (st.over || st.focused || st.clicked) this.matSel = k;
    });
    const k = this.matSel || MAT_ORDER[0];
    const iy = y + 12 + rowsN * 18 + 2;
    ui.rect(x, iy - 2, w, 1, '#c8b48a');
    ui.text(MATS[k].name + ': ' + MATS[k].where, x + 2, iy + 1, UI_COL.blue);
    ui.wrap(MATS[k].info, x + 2, iy + 11, w - 4, UI_COL.ink, LINE_H, 2);
  }

  drawQuests(ui, x, y, w, h) {
    const S = G.state;
    const colW = Math.floor(w * 0.58);
    ui.text('Requests from villagers', x + 4, y + 2, UI_COL.ink);
    let cy = y + 15;
    const active = QUESTS.filter((q) => S.side[q.id] && S.side[q.id].st === 'on');
    const done = QUESTS.filter((q) => S.side[q.id] && S.side[q.id].st === 'done');
    if (!active.length) cy += ui.wrap(questGateOpen(S) ? 'No open requests. Villagers with a yellow "!" above their head need a hand — talk to them!' : 'Build your first nest, then the villagers will start asking for your help.', x + 6, cy, colW - 10, UI_COL.muted) + 4;
    const per = Math.max(1, Math.floor((h - 34) / 52)), pages = Math.max(1, Math.ceil(active.length / per));
    this.qPage = clamp(this.qPage || 0, 0, pages - 1);
    if (pages > 1) {
      if (ui.button('jq:pp', '<', x + colW - 64, y, 14, 11, { disabled: this.qPage === 0 })) this.qPage--;
      ui.text((this.qPage + 1) + '/' + pages, x + colW - 41, y + 2, UI_COL.muted, { align: 'center' });
      if (ui.button('jq:np', '>', x + colW - 26, y, 14, 11, { disabled: this.qPage >= pages - 1 })) this.qPage++;
    }
    for (const q of active.slice(this.qPage * per, this.qPage * per + per)) {
      const ready = questReady(S, q);
      ui.panel('note', x + 2, cy - 2, colW - 6, 48);
      ui.text(q.title, x + 8, cy + 2, ready ? UI_COL.ok : UI_COL.ink);
      ui.text(NPCS[q.npc].name + (q.kind === 'deliver' ? ' → ' + NPCS[q.to].name : ''), x + colW - 10, cy + 2, UI_COL.muted, { align: 'right' });
      ui.wrap(q.hint, x + 8, cy + 13, colW - 20, UI_COL.inkSoft, LINE_H, 2);
      const p = questProgress(S, q);
      if (q.n > 1) { ui.bar(x + 8, cy + 35, 70, 5, p / q.n, ready ? '#5ac05a' : '#e8b830'); ui.text(p + '/' + q.n, x + 82, cy + 33, UI_COL.inkSoft); }
      if (ready) ui.text('Ready! Go back to ' + NPCS[q.npc].name, x + (q.n > 1 ? 104 : 8), cy + 33, UI_COL.ok);
      // point the guide arrow at this request
      if (questTarget(S, q)) {
        const on = G.guideQuest === q.id;
        if (ui.button('jq:g:' + q.id, on ? 'Guiding' : 'Guide', x + colW - 50, cy + 31, 40, 12, { selected: on, tip: on ? 'Stop pointing the way' : 'Point the guide arrow here' })) {
          G.guideQuest = on ? null : q.id;
          if (!on) { G.pin = null; G.finder = null; }
        }
      }
      cy += 52;
    }
    ui.text('Completed: ' + done.length + ' of ' + QUESTS.length + ' requests', x + 6, y + h - 12, UI_COL.muted);
    // landmarks
    const lx = x + colW + 6, lw = w - colW - 8;
    const found = Object.keys(S.found || {});
    ui.text('Landmarks ' + found.length + '/' + Object.keys(LANDMARKS).length, lx, y + 2, UI_COL.ink);
    let ly = y + 15;
    for (const k in LANDMARKS) {
      const f = S.found && S.found[k] != null;
      if (f) ui.icon(SPR.ui('star'), lx, ly - 4, 0.75); else ui.text('?', lx + 4, ly, UI_COL.muted);
      ui.text(f ? LANDMARKS[k].name : '???', lx + 15, ly, f ? UI_COL.ink : UI_COL.muted);
      ly += 13;
    }
    ui.wrap('Explore the whole valley — each landmark you find earns ' + LANDMARK_REWARD + ' coins.', lx, ly + 4, lw, UI_COL.muted);
  }

  drawProgress(ui, x, y, w, h) {
    const S = G.state, me = S.prog || { xp: 0, lvl: 1, fr: {} };
    // rank
    const need = xpForLevel(me.lvl), top = me.lvl >= MAX_LEVEL;
    ui.text('★ Rank ' + me.lvl + ': ' + RANKS[me.lvl - 1], x + 4, y + 2, UI_COL.ink);
    ui.bar(x + 4, y + 13, 170, 7, top ? 1 : me.xp / need, '#7ac05a');
    ui.text(top ? 'Top rank!' : me.xp + ' / ' + need + ' XP', x + 180, y + 12, UI_COL.inkSoft);
    const next = !top && LEVEL_REWARDS[me.lvl + 1];
    if (next) {
      const bits = [];
      if (next.coins) bits.push(next.coins + ' coins');
      for (const k in next.items || {}) bits.push(ITEMS[k].name);
      if (next.recipe) bits.push('recipe: ' + ITEMS[next.recipe].name);
      if (next.perk) bits.push(next.perk === 'binoculars' ? 'better binoculars' : 'quiet steps');
      ui.text('Next rank: ' + bits.join(', '), x + 4, y + 23, UI_COL.muted);
    }
    // badges
    const colW = Math.floor((w - 8) / 2);
    ui.text('Badges ' + Object.keys(S.badges || {}).length + '/' + BADGES.length, x + 4, y + 36, UI_COL.ink);
    // rows squeeze a little on short screens so every badge and every friend fits
    const nNpc = Object.keys(NPCS).length, bRows = Math.ceil(BADGES.length / 2);
    const rowH = clamp(Math.floor((h - 47 - (15 + Math.ceil(nNpc / 3) * 11) - 2) / bRows), 11, 15);
    let i = 0;
    for (const b of BADGES) {
      const bx = x + 4 + (i % 2) * colW, by = y + 47 + Math.floor(i / 2) * rowH;
      const got = S.badges && S.badges[b.id] != null;
      const goal = badgeGoal(b), have = Math.min(goal, statValueClient(S, b.s));
      ui.icon(SPR.ui(got ? 'star' : 'lock'), bx, by - 3, 0.75);
      ui.text(b.name, bx + 14, by, got ? UI_COL.ink : UI_COL.inkSoft);
      if (!got) { ui.bar(bx + 104, by + 1, 40, 5, have / goal, '#e8b830'); ui.text(have + '/' + goal, bx + 148, by - 1, UI_COL.muted); }
      else ui.text('earned!', bx + 104, by, UI_COL.ok);
      const st = ui.widget('bd:' + b.id, bx, by - 2, colW - 4, 12);
      if (st.over || st.focused) ui.tip = b.desc;
      i++;
    }
    // friends
    const fy = y + 47 + bRows * rowH + 4;
    ui.text('Friends', x + 4, fy, UI_COL.ink);
    let k = 0;
    for (const npc in NPCS) {
      const fx = x + 4 + (k % 3) * Math.floor((w - 8) / 3), fyy = fy + 11 + Math.floor(k / 3) * 11;
      const pts = (me.fr && me.fr[npc]) || 0, hearts = Math.min(MAX_HEARTS, Math.floor(pts / HEART));
      ui.text(NPCS[npc].name, fx, fyy, UI_COL.inkSoft);
      for (let hh = 0; hh < MAX_HEARTS; hh++) ui.text(hh < hearts ? '♥' : '♡', fx + 62 + hh * 7, fyy, hh < hearts ? '#d8485a' : '#b8a888');
      // favourite gifts you've found out about
      const known = (me.gk && me.gk[npc]) || {};
      const loves = Object.keys(known).filter((it) => known[it] === 'love'), likes = Object.keys(known).filter((it) => known[it] === 'like');
      [...loves, ...likes].slice(0, 4).forEach((it, n) => ui.icon(SPR.itemIcon(it), fx + 99 + n * 9, fyy - 3, 0.5));
      const st = ui.widget('fr:' + npc, fx, fyy - 2, Math.floor((w - 8) / 3) - 4, 11);
      if (st.over || st.focused) {
        const nm = (l) => l.map((it) => ITEMS[it].name).join(', ');
        ui.tip = NPCS[npc].name + ' · ' + hearts + '/' + MAX_HEARTS + ' hearts' + (loves.length ? ' · Loves: ' + nm(loves) : '') + (likes.length ? ' · Likes: ' + nm(likes) : '') + (!loves.length && !likes.length ? ' · Give gifts to find out what they love!' : '');
      }
      k++;
    }
  }

  drawValley(ui, x, y, w, h) {
    const S = G.state;
    const n = nestedCount(S);
    ui.text(S.name + ' Valley', x + 4, y + 2, UI_COL.ink, { scale: 2 });
    ui.text(dateStr(S.time), x + 4, y + 22, UI_COL.inkSoft);
    ui.text('Species nested: ' + n + '/' + SPECIES.length, x + 4, y + 36, UI_COL.ink);
    ui.bar(x + 4, y + 46, 180, 8, n / SPECIES.length, '#e8b830');
    const ut = unlockedTier(S);
    const next = TIER_UNLOCK[ut + 1];
    ui.text(next != null ? 'New birds arrive when ' + (next === 1 ? 'your first species has' : next + ' species have') + ' nested.' : 'Every bird of the valley has been reported!', x + 4, y + 58, UI_COL.inkSoft);
    const stats = S.stats || {};
    ui.text('Broods fledged: ' + (stats.fledged || 0) + '   Nests built: ' + (stats.built || 0) + '   Days: ' + (stats.days || 1), x + 4, y + 70, UI_COL.inkSoft);
    // rare visitors: a little collection of its own
    const rx = x + w - 150, seen = S.rareLog || {};
    const ry = y + 16;
    ui.panel('note', rx - 6, ry, 152, 22 + RARE.length * 10);
    ui.text('Rare visitors ' + Object.keys(seen).length + '/' + RARE.length, rx, ry + 6, UI_COL.ink);
    RARE.forEach((r, k) => {
      const got = seen[r.id];
      ui.text(got ? '★ ' + r.name : '? ??? (' + r.present.map((q) => SEASON_NAMES[q]).join('/') + ')', rx, ry + 18 + k * 10, got ? '#a8761a' : UI_COL.muted);
    });
    // festivals: the best ribbon won at each, and when the next one is
    const nx = festivalNext(S.time);
    ui.text('Festivals', x + 4, y + 84, UI_COL.ink);
    ui.text('· ' + nx.f.name + (nx.days === 0 ? ' is today!' : nx.days === 1 ? ' is tomorrow' : ' in ' + nx.days + ' days'), x + 8 + ui.font.measure('Festivals'), y + 84, UI_COL.muted);
    let fx = x + 6;
    for (const f of FESTIVALS) {
      const log = (S.festLog || {})[f.id], best = log ? log.best : 0, short = f.name.replace(/ (Day|Fair|Watch)$/, '');
      const fw = 16 + ui.font.measure(short);
      ui.icon(SPR.ui('ribbon' + best), fx, y + 93, 0.75);
      ui.text(short, fx + 13, y + 96, best ? UI_COL.ink : UI_COL.muted);
      const st = ui.widget('jv:f:' + f.id, fx, y + 94, fw, 11);
      if (st.over || st.focused) ui.tip = f.name + ' — ' + SEASON_NAMES[f.season] + ' ' + FEST_DAY + '. ' + f.task + '. ' + (best ? 'Best: ' + RIBBONS[best] + ' ribbon.' : 'No ribbon yet.') + (log && log.keep ? ' Keepsake: ' + ITEMS[f.keep].name + '.' : ' Gold ribbon keepsake: ' + ITEMS[f.keep].name + '.');
      fx += fw + 4;
    }
    const nests = S.activeNests();
    ui.text('Active nests', x + 4, y + 112, UI_COL.ink);
    if (nests.length) ui.text('· pick one to watch its nest cam', x + 8 + ui.font.measure('Active nests'), y + 112, UI_COL.muted);
    let cy = y + 123;
    if (!nests.length) ui.text('None yet — build one at a nest site (press ' + Input.keyLabel('alt') + ').', x + 8, cy, UI_COL.muted);
    let i = 0;
    const rowW = x + w - 160 - (x + 6);
    for (const nn of nests) {
      if (cy > y + h - 12) { ui.text('…and ' + (nests.length - i) + ' more', x + 8, cy, UI_COL.muted); break; }
      const sp = SPECIES_BY_ID[nn.kind];
      const st = ui.widget('jv:n' + nn.id, x + 6, cy - 1, rowW, 10);
      if (st.over || st.focused) ui.rect(x + 6, cy - 1, rowW, 10, '#efe0bc');
      ui.text('• ' + sp.name + ': ' + NEST_STAGE_LABEL[nn.st] + (nn.st === 'eggs' ? ' (' + nn.eggs + ')' : nn.st === 'chicks' ? ' (' + nn.ch + ')' : ''), x + 8, cy, st.over || st.focused ? UI_COL.blue : UI_COL.ink);
      if (st.clicked) { Audio2.sfx('page'); G.openModal(new NestScreen(nn.id)); }
      cy += 10; i++;
    }
  }
}

// What the nest-spot finder found, in words
function finderText(sp, f) {
  const S = G.state;
  if (f.count) {
    const now = sp.breed.includes(S.time.season);
    return f.count + (f.count === 1 ? ' spot is' : ' spots are') + ' ready for the ' + sp.name + (now ? '' : ' — they\'ll settle in ' + sp.breed.map((b) => SEASON_NAMES[b]).join(' or ')) + '. Follow the green arrow; spots are marked on your map too.';
  }
  if (f.best) return 'No spot is ready yet. The closest (yellow arrow) still needs: ' + f.best.missing.join('; ') + '.';
  return 'There is no "' + SITES[sp.site].label.toLowerCase() + '" in the valley yet — ' + SITES[sp.site].detail.charAt(0).toLowerCase() + SITES[sp.site].detail.slice(1);
}
