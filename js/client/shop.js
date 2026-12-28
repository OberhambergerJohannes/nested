'use strict';
// The bag, Basil's shop and the workbench.

// ===================================================================== bag
class BagScreen {
  constructor() { this.pause = true; this.sel = -1; this.hover = G.selSlot; }
  draw(ui) {
    const S = G.state;
    const fr = windowFrame(ui, 'bg', 8 * 22 + 24, 128, { title: 'Your bag', titleLeft: true, key: 'bag' });
    if (!fr) return;
    const [x, y, w, h] = fr;
    const cw = ui.font.measure(String(S.coins));
    ui.icon(SPR.ui('coin'), x + w - 58 - cw, y + 4);
    ui.text(String(S.coins), x + w - 40 - cw, y + 8, UI_COL.ink);
    for (let i = 0; i < BAG_SIZE; i++) {
      const sx = x + 12 + (i % 8) * 22, sy = y + 22 + Math.floor(i / 8) * 22 + (i >= 8 ? 4 : 0);
      const it = S.inv[i];
      if (ui.slot('bg:' + i, sx, sy, it ? SPR.itemIcon(it.k) : null, it ? it.n : '', { selected: this.sel === i || (this.sel < 0 && i === G.selSlot), tip: it ? ITEMS[it.k].name : '' })) {
        if (this.sel < 0) { if (it) this.sel = i; else G.selSlot = i < 8 ? i : G.selSlot; }
        else { if (this.sel !== i) G.send({ t: 'act', a: 'swap', i: this.sel, j: i }); this.sel = -1; }
        Audio2.sfx('tick');
      }
      if (ui.focus === 'bg:' + i || (Input.mouse.x >= sx && Input.mouse.x < sx + 20 && Input.mouse.y >= sy && Input.mouse.y < sy + 20)) this.hover = i;
    }
    if (ui.button('bg:sort', 'Sort', x + w - 60, y + 92, 50, 14, { tip: 'Tidy the backpack: merge stacks and sort (the hotbar stays as it is)' })) { G.send({ t: 'act', a: 'sort' }); this.sel = -1; Audio2.sfx('tick'); }
    const it = S.inv[this.sel >= 0 ? this.sel : this.hover];
    if (it) {
      const def = ITEMS[it.k];
      ui.text(def.name, x + 12, y + 92, UI_COL.ink);
      ui.wrap(def.desc, x + 12, y + 102, w - 80, UI_COL.inkSoft, LINE_H, 2);
    } else ui.wrap(this.sel >= 0 ? 'Choose where to move it.' : 'The top row is your hotbar (1–8). Select an item, then a slot to move it.', x + 12, y + 92, w - 80, UI_COL.muted);
    if (this.sel >= 0 && S.inv[this.sel]) {
      if (ui.button('bg:drop', 'Discard', x + w - 60, y + h - 20, 50, 14)) {
        const i = this.sel;
        G.openModal(new ConfirmScreen('Throw away ' + ITEMS[S.inv[i].k].name + '?', () => { G.send({ t: 'act', a: 'trash', i }); }));
        this.sel = -1;
      }
    }
  }
}

// ===================================================================== shop
class ShopScreen {
  constructor() { this.pause = true; this.tab = 0; this.sel = 0; }
  draw(ui) {
    const S = G.state;
    const fr = windowFrame(ui, 'sh', 360, 236, { tabs: true });
    if (!fr) return;
    const [x, y, w, h] = fr;
    this.tab = ui.tabs('sh', ['Buy', 'Sell'], x + 6, y, this.tab);
    ui.icon(SPR.ui('coin'), x + w - 86, y + 16);
    ui.text(String(S.coins), x + w - 68, y + 20, UI_COL.ink);
    const lx = x + 8, ly = y + 32, colW = 108;
    if (this.tab === 0) {
      SHOP_STOCK.forEach((k, i) => {
        const cx = lx + (i % 2) * (colW + 2), cy = ly + Math.floor(i / 2) * 22;
        const wood = k === 'mat:wood';
        const name = wood ? 'Wood (pouch)' : ITEMS[k].name, price = wood ? WOOD_PRICE : ITEMS[k].price;
        const st = ui.widget('shb:' + i, cx, cy, colW, 20);
        ui.panel(this.sel === i ? 'slotsel' : (st.over || st.focused) ? 'slothot' : 'slot', cx, cy, colW, 20);
        ui.icon(wood ? SPR.matIcon('wood') : SPR.itemIcon(k), cx + 2, cy + 2);
        ui.text(name.length > 15 ? name.slice(0, 14) + '…' : name, cx + 20, cy + 3, UI_COL.ink);
        ui.text(price + 'c', cx + 20, cy + 11, S.coins >= price ? '#8a6a1a' : UI_COL.bad);
        if (st.focused) ui.focusRing(cx, cy, colW, 20);
        if (st.clicked || st.focused) { if (this.sel !== i && st.clicked) Audio2.sfx('tick'); this.sel = i; }
      });
      const k = SHOP_STOCK[this.sel];
      const wood = k === 'mat:wood';
      const dx = lx + 2 * (colW + 2) + 4, dw = x + w - 8 - dx;
      ui.panel('note', dx, ly, dw, h - 44);
      ui.icon(wood ? SPR.matIcon('wood') : SPR.itemIcon(k), dx + 6, ly + 6, 2);
      const name = wood ? 'Wood' : ITEMS[k].name, price = wood ? WOOD_PRICE : ITEMS[k].price;
      ui.wrap(name, dx + 42, ly + 8, dw - 48, UI_COL.ink);
      ui.text(price + ' coins', dx + 42, ly + 28, '#8a6a1a');
      ui.wrap(wood ? 'For crafting nest boxes, platforms and more. Goes straight into the shared pouch.' : ITEMS[k].desc, dx + 6, ly + 44, dw - 12, UI_COL.inkSoft);
      const by = ly + h - 66;
      if (ui.button('sh:b1', 'Buy 1', dx + 6, by, (dw - 16) / 2, 15, { disabled: S.coins < price })) { if (!wood) G.autoSelect = k; G.send({ t: 'act', a: 'buy', k, n: 1 }); }
      if (ui.button('sh:b5', 'Buy 5', dx + 10 + (dw - 16) / 2, by, (dw - 16) / 2, 15, { disabled: S.coins < price * 5 })) { if (!wood) G.autoSelect = k; G.send({ t: 'act', a: 'buy', k, n: 5 }); }
    } else {
      const items = [];
      S.inv.forEach((s, i) => { if (s) items.push(i); });
      if (!items.length) ui.text('Your bag is empty.', lx, ly + 4, UI_COL.muted);
      let fn = 0, fc = 0;
      for (const s of S.inv) if (s && ITEMS[s.k].cat === 'forage' && !ITEMS[s.k].price) { fn += s.n; fc += itemSellPrice(s.k) * s.n; }
      if (fn && ui.button('sh:sf', 'Sell all forage (' + fn + ') for ' + fc + 'c', lx, y + h - 20, 2 * colW + 2, 14)) G.send({ t: 'act', a: 'sellforage' });
      items.slice(0, fn ? 16 : 20).forEach((slot, n) => {
        const s = S.inv[slot];
        const cx = lx + (n % 2) * (colW + 2), cy = ly + Math.floor(n / 2) * 22;
        const st = ui.widget('shs:' + slot, cx, cy, colW, 20);
        ui.panel(this.sel === slot ? 'slotsel' : (st.over || st.focused) ? 'slothot' : 'slot', cx, cy, colW, 20);
        ui.icon(SPR.itemIcon(s.k), cx + 2, cy + 2);
        ui.text(ITEMS[s.k].name.slice(0, 15), cx + 20, cy + 3, UI_COL.ink);
        ui.text('x' + s.n + '  ' + itemSellPrice(s.k) + 'c', cx + 20, cy + 11, '#8a6a1a');
        if (st.focused) ui.focusRing(cx, cy, colW, 20);
        if (st.clicked || st.focused) this.sel = slot;
      });
      const s = S.inv[this.sel];
      const dx = lx + 2 * (colW + 2) + 4, dw = x + w - 8 - dx;
      ui.panel('note', dx, ly, dw, h - 44);
      if (s) {
        ui.icon(SPR.itemIcon(s.k), dx + 6, ly + 6, 2);
        ui.wrap(ITEMS[s.k].name, dx + 42, ly + 8, dw - 48, UI_COL.ink);
        ui.text(itemSellPrice(s.k) + ' coins each', dx + 42, ly + 28, '#8a6a1a');
        ui.wrap(ITEMS[s.k].desc, dx + 6, ly + 44, dw - 12, UI_COL.inkSoft);
        const by = ly + h - 66;
        if (ui.button('sh:s1', 'Sell 1', dx + 6, by, (dw - 16) / 2, 15)) G.send({ t: 'act', a: 'sell', slot: this.sel, n: 1 });
        if (ui.button('sh:sa', 'Sell all', dx + 10 + (dw - 16) / 2, by, (dw - 16) / 2, 15)) G.send({ t: 'act', a: 'sell', slot: this.sel, n: s.n });
      } else ui.wrap('Select something to sell. Basil pays well for mushrooms, berries and nuts.', dx + 6, ly + 8, dw - 12, UI_COL.inkSoft);
    }
  }
}

// ===================================================================== crafting
class CraftScreen {
  constructor() { this.pause = true; this.sel = 0; }
  draw(ui) {
    const S = G.state;
    const fr = windowFrame(ui, 'cf', 360, 222, { title: 'Workbench', titleLeft: true });
    if (!fr) return;
    const [x, y, w, h] = fr;
    const lx = x + 8, ly = y + 22, colW = 108;
    RECIPES.forEach((r, i) => {
      const cx = lx + (i % 2) * (colW + 2), cy = ly + Math.floor(i / 2) * 22;
      const locked = r.lvl && (S.prog.lvl || 1) < r.lvl;
      const can = !locked && Object.keys(r.mats).every((k) => (S.mats[k] || 0) >= r.mats[k]);
      const st = ui.widget('cfr:' + i, cx, cy, colW, 20);
      ui.panel(this.sel === i ? 'slotsel' : (st.over || st.focused) ? 'slothot' : 'slot', cx, cy, colW, 20);
      ui.icon(SPR.itemIcon(r.id), cx + 2, cy + 2);
      const nm = ITEMS[r.id].name;
      ui.text(nm.length > 15 ? nm.slice(0, 14) + '…' : nm, cx + 20, cy + 3, UI_COL.ink);
      ui.text(locked ? 'birder rank ' + r.lvl : can ? 'ready' : 'need materials', cx + 20, cy + 11, locked ? '#a8761a' : can ? UI_COL.ok : UI_COL.muted);
      if (st.focused) ui.focusRing(cx, cy, colW, 20);
      if (st.clicked || st.focused) this.sel = i;
    });
    const r = RECIPES[this.sel];
    const dx = lx + 2 * (colW + 2) + 4, dw = x + w - 8 - dx;
    ui.panel('note', dx, ly, dw, h - 30);
    ui.icon(SPR.itemIcon(r.id), dx + 6, ly + 6, 2);
    ui.wrap(ITEMS[r.id].name, dx + 42, ly + 8, dw - 48, UI_COL.ink);
    let cy = ly + 42;
    cy = matsRow(ui, r.mats, dx + 6, cy, dw - 12) + 2;
    cy += ui.wrap(ITEMS[r.id].desc, dx + 6, cy, dw - 12, UI_COL.inkSoft) + 4;
    // which known birds use it
    const site = STRUCTS[r.id] && STRUCTS[r.id].site;
    if (site) {
      const users = SPECIES.filter((s) => s.site === site && S.journal[s.id].h >= 2);
      if (users.length) cy += ui.wrap('Used by: ' + users.map((s) => s.name).join(', '), dx + 6, cy, dw - 12, UI_COL.blue);
    }
    const locked = r.lvl && (S.prog.lvl || 1) < r.lvl;
    if (locked) ui.wrap('Unlocks at birder rank ' + r.lvl + ' (' + RANKS[r.lvl - 1] + ').', dx + 6, cy, dw - 12, '#a8761a');
    const can = !locked && Object.keys(r.mats).every((k) => (S.mats[k] || 0) >= r.mats[k]);
    if (ui.button('cf:go', 'Craft', dx + 6, ly + h - 50, dw - 12, 15, { disabled: !can, icon: SPR.ui('hammer') })) { G.autoSelect = r.id; G.send({ t: 'act', a: 'craft', r: r.id }); }
  }
}
