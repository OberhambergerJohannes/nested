'use strict';
// The map of the valley.

// ===================================================================== map
class MapScreen {
  constructor() { this.pause = false; this.cv = null; this.season = -1; }
  draw(ui) {
    const S = G.state, v = ui.view;
    if (!this.cv || this.season !== S.time.season || S.mapDirty) this.build();
    // the legend goes below the map, or beside it when that lets the map be drawn bigger
    const SIDE = 104;
    const scBelow = Math.max(1, Math.min(Math.floor((v.w - 20) / MAP_W), Math.floor((v.h - 46) / MAP_H)));
    const scSide = Math.max(1, Math.min(Math.floor((v.w - 20 - SIDE) / MAP_W), Math.floor((v.h - 24) / MAP_H)));
    const side = scSide >= scBelow, sc = side ? scSide : scBelow;
    const mw = MAP_W * sc, mh = MAP_H * sc;
    const pw = mw + 12 + (side ? SIDE : 0), ph = mh + (side ? 20 : 37);
    const x = Math.floor((v.w - pw) / 2) + 6, y = Math.floor((v.h - ph) / 2) + 16;
    ui.panel('wood', x - 6, y - 16, pw, ph);
    ui.text(S.name + ' Valley', x, y - 12, UI_COL.cream);
    if (ui.closeX('mp:x', x + pw - 23, y - 14) || wantClose('map')) { G.closeModal(); return; }
    ui.g.drawImage(this.cv, x, y, mw, mh);
    const P = (wx, wy) => [x + wx / TS * sc, y + wy / TS * sc];
    // labels
    const label = (t, tx, ty) => { const [lx, ly] = [x + tx * sc, y + ty * sc]; ui.text(t, lx, ly, '#ffffff', { outline: '#2a1a0e', align: 'center' }); };
    if (sc >= 3) {
      label('Forest', 30, 6); label('Pine grove', 9, 4); label('Hills', 84, 8); label('Farm', 14, 20); label('Hay meadow', 15, 43);
      label('Pond', 24, 52); label('Home', 44, 23); label('Village', 66, 24); label('Orchard', 52, 47); label('Wet meadow', 89, 56); label('South meadow', 66, 62);
    }
    // nests
    for (const o of S.objs.values()) {
      if (o.type !== 'nest' || o.st === 'old') continue;
      const [nx, ny] = nestCenter(S, o);
      ui.rect(x + nx * sc + sc / 2 - 2, y + ny * sc + sc / 2 - 2, 4, 4, o.st === 'built' || o.st === 'cock' ? UI_COL.paper : '#f6c83a');
    }
    // leads
    const t = performance.now();
    for (const id of S.featured || []) {
      const sp = SPECIES_BY_ID[id];
      if (!sp || S.journal[id].h >= 3) continue;
      const z = sp.zone === 'river' ? [74, 30, 82, 46] : ZONES[sp.zone];
      const cx = x + (z[0] + z[2]) / 2 * sc, cy = y + (z[1] + z[3]) / 2 * sc;
      const r = 4 + (t / 200) % 4;
      ui.g.strokeStyle = '#ffffff'; ui.g.lineWidth = 1;
      ui.g.strokeRect(Math.round(cx - r), Math.round(cy - r), Math.round(r * 2), Math.round(r * 2));
      ui.text('?', cx - 1, cy - 4, '#ffffff', { outline: UI_COL.blue });
    }
    for (const [, n] of npcsAbout(S.clock())) ui.rect(x + n.x * sc - 1, y + n.y * sc - 2, 3, 3, '#c070d8');
    for (const o of S.objs.values()) if (o.type === 'landmark' && S.found && S.found[o.kind] != null) ui.icon(SPR.ui('star'), x + o.x * sc - 4, y + o.y * sc - 4, 0.5);
    for (const p of S.players.values()) {
      const [px, py] = P(p.x, p.y);
      const blink = p.pid === S.me && Math.floor(t / 300) % 2;
      ui.rect(px - 2, py - 2, 5, 5, blink ? '#ffffff' : '#e8485a');
      if (S.players.size > 1) ui.text(p.name, px + 4, py - 4, '#ffffff', { outline: '#2a1a0e' });
    }
    // nest spots from the finder (green), the guide target and the pin
    const g = ui.g, pulse = 3 + (t / 160) % 3;
    if (G.finder) {
      g.strokeStyle = '#7aff7a'; g.lineWidth = 1;
      for (const [sx, sy] of G.finder.spots) g.strokeRect(Math.round(x + sx * sc + sc / 2 - pulse), Math.round(y + sy * sc + sc / 2 - pulse), Math.round(pulse * 2), Math.round(pulse * 2));
      if (G.finder.best) { g.strokeStyle = '#f6c83a'; g.strokeRect(Math.round(x + G.finder.best.x * sc + sc / 2 - pulse), Math.round(y + G.finder.best.y * sc + sc / 2 - pulse), Math.round(pulse * 2), Math.round(pulse * 2)); }
    }
    const gt = G.guideTarget();
    if (gt && gt.kind === 'quest') { const [qx, qy] = P(gt.x, gt.y); ui.text('!', qx - 1, qy - 5, '#f6c83a', { outline: '#2a1a0e' }); }
    if (G.pin) { const [qx, qy] = P(G.pin.x, G.pin.y); ui.rect(qx, qy - 7, 1, 8, '#2a1a0e'); ui.rect(qx + 1, qy - 7, 4, 3, '#e8485a'); }
    // quick travel: home, the Field Station, the farm and landmarks you've found
    let overPoint = false;
    for (const pt of travelPoints(S)) {
      const [qx, qy] = P(pt.x, pt.y - 10);
      const st = ui.widget('mp:t:' + pt.key, qx - 4, qy - 4, 9, 9);
      ui.rect(qx - 3, qy - 3, 7, 7, '#2a1a0e');
      ui.rect(qx - 2, qy - 2, 5, 5, st.over || st.focused ? '#fff4b0' : '#6ab0e0');
      if (st.over || st.focused) { ui.tip = 'Travel to ' + pt.label; overPoint = true; }
      if (st.focused) ui.focusRing(qx - 4, qy - 4, 9, 9);
      if (st.clicked) {
        G.openModal(new ConfirmScreen('Travel to ' + pt.label + '?', () => { G.closeAll(); G.travelTo(pt); }, 'Travel', 'Stay', true));
        return;
      }
    }
    // click the map to set a pin (click it again, or right-click, to remove it)
    const mx = Input.mouse.x, my = Input.mouse.y, inside = mx >= x && my >= y && mx < x + mw && my < y + mh;
    if (inside && !overPoint && Input.mouse.clicked) {
      const wx = (mx - x) / sc * TS, wy = (my - y) / sc * TS;
      if (G.pin && dist2(G.pin.x, G.pin.y, wx, wy) < (3 * TS) ** 2) G.pin = null;
      else { G.pin = { x: wx, y: wy }; Audio2.sfx('tick'); }
      Input.mouse.clicked = false;
    }
    if (inside && Input.mouse.rclicked) G.pin = null;
    // legend, with the same colours as the marks on the map
    const keys = [['#e8485a', 'you'], ['#f6c83a', 'nest'], ['?', 'lead'], ['#c070d8', 'villager'], ['#6ab0e0', 'travel']];
    const swatch = (c, lx, ly) => {
      if (c === '?') ui.text('?', lx, ly - 1, '#ffffff', { outline: UI_COL.blue });
      else { ui.rect(lx, ly + 1, 5, 5, '#2a1a0e'); ui.rect(lx + 1, ly + 2, 3, 3, c); }
    };
    const hasGuide = G.pin || G.finder || G.guideQuest;
    if (side) {
      const lx = x + mw + 8;
      let ly = y + 2;
      for (const [c, name] of keys) { swatch(c, lx, ly); ui.text(name, lx + 9, ly, UI_COL.cream); ly += 11; }
      ly += 6;
      ly += ui.wrap('Click the map to drop a pin.', lx, ly, SIDE - 10, '#e8d8b8') + 3;
      ly += ui.wrap('Click a blue point to travel there.', lx, ly, SIDE - 10, '#e8d8b8') + 6;
      if (hasGuide && ui.button('mp:clr', 'Clear guide', lx, ly, 70, 14)) { G.pin = null; G.finder = null; G.guideQuest = null; }
    } else {
      let lx = x;
      for (const [c, name] of keys) { swatch(c, lx, y + mh + 1); ui.text(name, lx + 8, y + mh + 1, UI_COL.cream); lx += 14 + ui.font.measure(name); }
      ui.text('Click: pin  ·  click a blue point: travel', x, y + mh + 11, '#e8d8b8');
      if (hasGuide && ui.button('mp:clr', 'Clear guide', x + mw - 62, y + mh + 2, 62, 14)) { G.pin = null; G.finder = null; G.guideQuest = null; }
    }
  }
  build() {
    const S = G.state;
    const px = new Pix(MAP_W, MAP_H);
    const colOf = { 0: '#5aa04a', 1: '#3a7a3a', 2: '#d8b070', 3: '#7a5a3a', 4: '#ecd9a0', 5: '#a49c8e', 6: '#6a4e34', 7: '#6fc0e0', 8: '#3383b8', 9: '#9a9ea6', 10: '#5a5862', 11: '#6aa080', 12: '#a8743f', 13: '#c07a52' };
    for (let i = 0; i < MAP_W * MAP_H; i++) {
      let c = colOf[S.tiles[i]];
      if (S.tiles[i] === T.GRASS && S.grass[i] === 2) c = '#7ab85a';
      if (S.time.season === WINTER && (S.tiles[i] === T.GRASS || S.tiles[i] === T.FOREST)) c = '#e4ecf4';
      px.p[i] = C(c);
    }
    for (const o of S.objs.values()) {
      const [fw, fh] = footprint(o);
      const c = o.type === 'tree' ? (o.kind === 'pine' ? '#1e4a32' : '#2f6a2e') : o.type === 'shrub' ? '#457e36' : o.type === 'building' ? '#b4503a' : o.type === 'rock' ? '#c8c6cc' : o.type === 'fence' ? '#c89458' : o.type === 'struct' ? '#e8c890' : null;
      if (!c) continue;
      for (let dy = 0; dy < fh; dy++) for (let dx = 0; dx < fw; dx++) px.set(o.x + dx, o.y + dy, c);
    }
    this.cv = px.canvas();
    this.season = S.time.season;
    S.mapDirty = false;
  }
}
