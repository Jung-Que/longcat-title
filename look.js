// MY CAT: the player's own cat and wall for the title. The cat in the air shows one frame of its own — the head (f_air_0, 14 × 14);
// the hips and the body take the head's colours — so a look is a palette (its first two the fur and its shadow, which the body line
// takes too), the head's frame as palette cells, the things worn on it (wear.js) and the wall: one tile of its own palette's cells,
// repeated over the screen at the cat's scale. Every other frame is recoloured by the same palette. Kept in the browser
// (localStorage): no server.

import { rgba32 } from './skin.js';
import { WEAR, PLACES, pixels } from './wear.js';

/** the frames' own colours, in order: fur, shadow, edge, eyes, inner ears */
export const BASE = [[28, 23, 29], [12, 10, 13], [5, 3, 5], [95, 160, 48], [143, 52, 160]];
export const MOST = 8;
/** the wall's own: its colour and its flowers (TitleScreen's WALL, FLOWER); its tile 14 × 14, a flower in two of its 7 × 7 cells */
export const WALL = [[232, 216, 184], [222, 205, 171]];
export const TILE = 14;
const PETALS = [[3, 1], [2, 2], [4, 2], [3, 3]];
const HEAD = 'f_air_0_0_r';

function cellsOf(part, pal) {
  const cells = new Int8Array(part.w * part.h).fill(-1);
  for (let i = 0; i < cells.length; i++) {
    const o = i * 4; if (!part.px[o + 3]) continue;
    const c = [part.px[o], part.px[o + 1], part.px[o + 2]];
    let k = pal.findIndex((q) => q[0] === c[0] && q[1] === c[1] && q[2] === c[2]);
    if (k < 0) { pal.push(c); k = pal.length - 1; }
    cells[i] = k;
  }
  return { w: part.w, h: part.h, cells };
}

function wallTile() {
  const cells = new Int8Array(TILE * TILE);
  for (const [cx, cy] of [[0, 0], [7, 7]]) for (const [x, y] of PETALS) cells[(cy + y) * TILE + cx + x] = 1;
  return { w: TILE, h: TILE, cells };
}

export class Look {
  constructor(parts) { this.base = parts; this.reset(); }

  reset() {
    this.pal = BASE.map((c) => c.slice());
    this.head = cellsOf(this.base[HEAD], this.pal);
    this.wear = Object.fromEntries(PLACES.map((p) => [p, null]));
    this.bg = WALL.map((c) => c.slice());
    this.tile = wallTile();
  }

  clone() {
    const l = Object.create(Look.prototype); l.base = this.base;
    l.pal = this.pal.map((c) => c.slice()); l.head = { ...this.head, cells: this.head.cells.slice() };
    l.wear = { ...this.wear }; l.bg = this.bg.map((c) => c.slice()); l.tile = { ...this.tile, cells: this.tile.cells.slice() };
    return l;
  }
  set(o) {
    this.pal = o.pal.map((c) => c.slice()); this.head.cells.set(o.head.cells);
    this.wear = { ...o.wear }; this.bg = o.bg.map((c) => c.slice()); this.tile.cells.set(o.tile.cells);
  }

  /** the skin's frames in this look (the head with its things on, grown to hold them), and its body line's colours */
  parts() {
    const map = new Map(BASE.map((c, i) => [rgba32(c[0], c[1], c[2]), i]));
    const out = {};
    for (const [name, p] of Object.entries(this.base)) {
      const px = new Uint8Array(p.px);
      const grid = name === HEAD ? this.head : null;
      for (let i = 0; i < p.w * p.h; i++) {
        const o = i * 4;
        let k;
        if (grid) k = grid.cells[i];
        else { if (!px[o + 3]) continue; k = map.get(rgba32(px[o], px[o + 1], px[o + 2], px[o + 3])); if (k === undefined) continue; }
        if (k < 0 || k >= this.pal.length) { px[o] = px[o + 1] = px[o + 2] = px[o + 3] = 0; continue; }
        const c = this.pal[k]; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
      }
      out[name] = { ...p, px };
    }
    const on = PLACES.map((pl) => WEAR.find((w) => w.id === this.wear[pl])).filter(Boolean);
    if (on.length) out[HEAD] = wearOn(out[HEAD], on);
    return { parts: out, ink: rgba32(...this.pal[0]), shade: rgba32(...this.pal[1]) };
  }

  /** the wall's tile as a picture, a cell `u` px */
  tilePicture(u) {
    const c = document.createElement('canvas'); c.width = TILE * u; c.height = TILE * u;
    const g = c.getContext('2d');
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const k = this.tile.cells[y * TILE + x]; g.fillStyle = hex(this.bg[k] || this.bg[0]); g.fillRect(x * u, y * u, u, u); }
    return c;
  }

  /** the look as a short text: a version, the palettes, the things worn, each grid's cells a nibble (0 clear, k + 1 the palette's k) */
  encode() {
    const nib = (cells, off) => { const o = []; for (let i = 0; i < cells.length; i += 2) o.push(((cells[i] + off) << 4) | ((i + 1 < cells.length ? cells[i + 1] : 0) + off)); return o; };
    const bytes = [2, this.pal.length, ...this.pal.flat(), this.bg.length, ...this.bg.flat(),
      ...PLACES.map((p) => WEAR.findIndex((w) => w.id === this.wear[p]) + 1), ...nib(this.head.cells, 1), ...nib(this.tile.cells, 0)];
    let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /** a look's text read into this one; false if it is not one */
  decode(text) {
    try {
      const b = [...atob(text.replace(/-/g, '+').replace(/_/g, '/'))].map((ch) => ch.charCodeAt(0));
      if (b[0] !== 2) return false;
      let i = 1;
      const palette = () => { const n = b[i++]; if (!(n >= 1 && n <= MOST)) throw 0; const p = []; for (let k = 0; k < n; k++, i += 3) p.push(b.slice(i, i + 3)); return p; };
      const pal = palette(); if (pal.length < 2) return false;
      const bg = palette();
      const wear = {}; for (const p of PLACES) { const k = b[i++] - 1; const w = WEAR[k]; wear[p] = w && w.place === p ? w.id : null; }
      const cells = (n, off, most) => { const o = []; while (o.length < n) { if (i >= b.length) throw 0; o.push((b[i] >> 4) - off, (b[i++] & 15) - off); } o.length = n; if (o.some((c) => c >= most)) throw 0; return o; };
      const head = cells(this.head.cells.length, 1, pal.length), tile = cells(TILE * TILE, 0, bg.length);
      this.pal = pal; this.bg = bg; this.wear = wear; this.head.cells.set(head); this.tile.cells.set(tile);
      return true;
    } catch { return false; }
  }
}

/** a frame with things laid over it, grown on any side they go past and its offsets moved to keep its anchor */
function wearOn(p, things) {
  const dots = things.flatMap(pixels);
  const x0 = Math.min(0, ...dots.map((d) => d[0])), y0 = Math.min(0, ...dots.map((d) => d[1]));
  const x1 = Math.max(p.w - 1, ...dots.map((d) => d[0])), y1 = Math.max(p.h - 1, ...dots.map((d) => d[1]));
  const w = x1 - x0 + 1, h = y1 - y0 + 1, px = new Uint8Array(w * h * 4);
  for (let y = 0; y < p.h; y++) px.set(p.px.subarray(y * p.w * 4, (y + 1) * p.w * 4), ((y - y0) * w - x0) * 4);
  for (const [x, y, c] of dots) { const o = ((y - y0) * w + x - x0) * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255; }
  return { ...p, w, h, dx: p.dx + x0, dy: p.dy + y0, px };
}

const WORDS = {
  title: 'MY CAT', tabs: { cat: 'CAT', wear: 'WEAR', wall: 'WALL' }, head: 'HEAD', tile: 'ONE TILE, REPEATED',
  slots: ['FUR', 'SHADOW', 'EDGE', 'EYES', 'EARS'], wallSlots: ['WALL', 'FLOWER'], more: 'COLOUR', add: '+ COLOUR', erase: 'ERASER',
  places: { top: 'ON TOP', ear: 'EAR', face: 'FACE', neck: 'NECK' }, none: 'NONE',
  undo: 'UNDO', reset: 'RESET', close: 'CLOSE',
  hint: { cat: 'CLICK TO PAINT · RIGHT CLICK TO PICK · FUR AND SHADOW COLOUR THE BODY', wear: 'ONE THING A PLACE', wall: 'CLICK TO PAINT · RIGHT CLICK TO PICK · THE TILE FILLS THE SCREEN' },
};

const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const unhex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** the editor: a panel over the page; every change shown on the title at once (onChange), kept by the page */
export class Editor {
  constructor(look, onChange) {
    this.look = look; this.onChange = onChange; this.tab = 'cat'; this.slot = { cat: 0, wall: 1 }; this.undo = [];
    this.el = document.createElement('div'); this.el.className = 'panel editor'; this.el.hidden = true;
    document.body.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get open() { return !this.el.hidden; }
  close() { this.el.hidden = true; }
  show() { this.el.hidden = false; this.render(); }

  /** the grid and palette the tab paints: the head on the cat's palette (an eraser too), the tile on the wall's */
  get grid() { return this.tab === 'wall' ? this.look.tile : this.look.head; }
  get pal() { return this.tab === 'wall' ? this.look.bg : this.look.pal; }

  changed() { this.onChange(); if (this.tab !== 'wear') { this.drawGrid(); this.drawSwatches(); } else this.drawWear(); }
  snapshot() { this.undo.push(this.look.clone()); if (this.undo.length > 100) this.undo.shift(); }

  render() {
    const w = WORDS;
    this.el.innerHTML = '';
    const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    this.el.appendChild(h('div', 'panel-title', w.title));
    const tabs = h('div', 'row tabs');
    for (const t of ['cat', 'wear', 'wall']) { const b = h('button', t === this.tab ? 'on' : null, w.tabs[t]); b.onclick = () => { this.tab = t; this.render(); }; tabs.appendChild(b); }
    this.el.appendChild(tabs);
    if (this.tab === 'wear') {
      this.wearBox = h('div', 'wear'); this.el.appendChild(this.wearBox); this.drawWear();
    } else {
      const box = h('div', 'grid-box'); box.appendChild(h('div', 'label', this.tab === 'wall' ? w.tile : w.head));
      this.canvas = document.createElement('canvas'); this.canvas.className = 'grid';
      box.appendChild(this.canvas); this.el.appendChild(box); this.bindGrid(this.canvas);
      this.sw = h('div', 'swatches'); this.el.appendChild(this.sw);
      const row = h('div', 'row');
      this.picker = document.createElement('input'); this.picker.type = 'color'; this.picker.className = 'picker';
      this.picker.addEventListener('pointerdown', () => this.snapshot());
      this.picker.addEventListener('input', () => { const k = this.slot[this.tab]; if (k >= 0) { this.pal[k] = unhex(this.picker.value); this.changed(); } });
      row.appendChild(this.picker);
      const add = h('button', null, w.add);
      add.onclick = () => { const pal = this.pal, k = this.slot[this.tab]; if (pal.length >= MOST) return; this.snapshot(); pal.push(pal[k >= 0 ? k : 0].slice()); this.slot[this.tab] = pal.length - 1; this.changed(); };
      row.appendChild(add); this.addBtn = add;
      this.el.appendChild(row);
    }
    const acts = h('div', 'row');
    const btn = (text, fn) => { const b = h('button', null, text); b.onclick = fn; acts.appendChild(b); return b; };
    btn(w.undo, () => { const u = this.undo.pop(); if (u) { this.look.set(u); this.changed(); } });
    btn(w.reset, () => { this.snapshot(); this.look.reset(); this.slot = { cat: 0, wall: 1 }; this.changed(); });
    btn(w.close, () => this.close());
    this.el.appendChild(acts);
    this.el.appendChild(h('div', 'hint', w.hint[this.tab]));
    if (this.tab !== 'wear') { this.drawSwatches(); this.drawGrid(); }
  }

  drawWear() {
    const w = WORDS, box = this.wearBox; box.innerHTML = '';
    for (const place of PLACES) {
      const row = document.createElement('div'); row.className = 'row';
      const label = document.createElement('div'); label.className = 'label place'; label.textContent = w.places[place]; row.appendChild(label);
      for (const thing of [null, ...WEAR.filter((t) => t.place === place)]) {
        const b = document.createElement('button'); b.className = 'thing' + ((thing ? thing.id : null) === this.look.wear[place] ? ' on' : '');
        if (thing) b.appendChild(icon(thing));
        b.appendChild(document.createTextNode(thing ? thing.name : w.none));
        b.onclick = () => { this.snapshot(); this.look.wear[place] = thing ? thing.id : null; this.changed(); };
        row.appendChild(b);
      }
      box.appendChild(row);
    }
  }

  drawSwatches() {
    const w = WORDS, wall = this.tab === 'wall', pal = this.pal, slot = this.slot[this.tab];
    this.sw.innerHTML = '';
    for (let k = wall ? 0 : -1; k < pal.length; k++) {
      const b = document.createElement('button'); b.className = 'swatch' + (k === slot ? ' on' : '');
      const chip = document.createElement('span'); chip.className = 'chip' + (k < 0 ? ' clear' : '');
      if (k >= 0) chip.style.background = hex(pal[k]);
      b.appendChild(chip);
      b.appendChild(document.createTextNode(k < 0 ? w.erase : (wall ? w.wallSlots : w.slots)[k] ?? `${w.more} ${k + 1}`));
      b.onclick = () => { this.slot[this.tab] = k; this.drawSwatches(); };
      this.sw.appendChild(b);
    }
    this.picker.disabled = slot < 0;
    if (slot >= 0) this.picker.value = hex(pal[slot]);
    this.addBtn.disabled = pal.length >= MOST;
  }

  drawGrid() {
    const cv = this.canvas, g = this.grid, pal = this.pal, room = this.el.clientWidth - 40, dpr = window.devicePixelRatio || 1;
    // (a cell as big as the panel's width and the screen's height let it: the rest of the panel some 300 css px)
    const tall = parseFloat(getComputedStyle(this.el).maxHeight) || innerHeight;
    const cell = Math.max(10, Math.min(24, Math.floor(room / g.w), Math.floor((tall - 300) / g.h)));
    cv.style.width = `${g.w * cell}px`; cv.style.height = `${g.h * cell}px`;
    cv.width = Math.round(g.w * cell * dpr); cv.height = Math.round(g.h * cell * dpr);
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      const k = g.cells[y * g.w + x];
      c.fillStyle = k >= 0 ? hex(pal[k]) : (x + y) % 2 ? '#e8d8b8' : '#ded0b0';
      c.fillRect(x * cell, y * cell, cell, cell);
    }
    c.strokeStyle = 'rgba(92,70,52,0.25)'; c.lineWidth = 1 / dpr;
    for (let x = 0; x <= g.w; x++) { c.beginPath(); c.moveTo(x * cell, 0); c.lineTo(x * cell, g.h * cell); c.stroke(); }
    for (let y = 0; y <= g.h; y++) { c.beginPath(); c.moveTo(0, y * cell); c.lineTo(g.w * cell, y * cell); c.stroke(); }
    cv._cell = cell;
  }

  bindGrid(cv) {
    let down = false;
    const at = (e) => { const r = cv.getBoundingClientRect(), g = this.grid, c = r.width / g.w; const x = Math.floor((e.clientX - r.left) / c), y = Math.floor((e.clientY - r.top) / c); return x >= 0 && y >= 0 && x < g.w && y < g.h ? y * g.w + x : -1; };
    const paint = (e) => { const i = at(e); if (i < 0) return; const g = this.grid, k = this.slot[this.tab]; if (g.cells[i] === k) return; g.cells[i] = k; this.changed(); };
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.button === 2) { const i = at(e); if (i >= 0) { this.slot[this.tab] = this.grid.cells[i]; this.drawSwatches(); } return; }
      down = true; cv.setPointerCapture(e.pointerId); this.snapshot(); paint(e);
    });
    cv.addEventListener('pointermove', (e) => { if (down) paint(e); });
    cv.addEventListener('pointerup', () => { down = false; });
    cv.addEventListener('pointercancel', () => { down = false; });
  }
}

/** a thing's small picture for its button */
function icon(thing) {
  const dots = pixels(thing), x0 = Math.min(...dots.map((d) => d[0])), y0 = Math.min(...dots.map((d) => d[1]));
  const w = Math.max(...dots.map((d) => d[0])) - x0 + 1, h = Math.max(...dots.map((d) => d[1])) - y0 + 1, u = Math.max(2, Math.floor(18 / Math.max(w, h)));
  const c = document.createElement('canvas'); c.width = w * u; c.height = h * u; c.className = 'icon';
  const g = c.getContext('2d');
  for (const [x, y, rgb] of dots) { g.fillStyle = hex(rgb); g.fillRect((x - x0) * u, (y - y0) * u, u, u); }
  return c;
}

