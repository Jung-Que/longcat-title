// THE TITLE AS A PAGE: TitleScreen's wall, words and question-mark cat (chain.js, skin.js — the game's to the byte), taken hold of
// by the head and pulled; no game behind it. The page's own: the body taken hold of too, the
// longest the cat was pulled (kept in the browser), the cat's pull sounds and the title's tune on marimba, a picture of the screen
// shared or saved, the X and Steam buttons, and the player's own cat, the things it wears and the wall's tile (look.js, wear.js),
// kept in the browser. Nothing is sent anywhere.

import { CatSkin, K as SK, decodeParts, fineFor, rint } from './skin.js';
import { Chain, K as CK, ui as uiOf } from './chain.js';
import { Look, Editor } from './look.js';

const INK = '#1c171d', SHADE = '#c4b08c', LINE = '#5c4634';
const BIG = 'Galmuri14', SMALL = 'Galmuri11';
const TITLE = 'LONG CAT', LONGEST = 'LONGEST', MAKE = 'MAKE YOUR CAT';
/** cm a game px (the game's scale: the cat some 14 px, 25 cm, its head) */
const CM = 1.8;
/** the body is taken hold of within BODY_GRAB game px of a point of it */
const BODY_GRAB = 8;

const store = {
  get(k, d) { try { const v = localStorage.getItem('longcat.title.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('longcat.title.' + k, JSON.stringify(v)); } catch { /* (private mode: kept for the visit) */ } },
};

// ---- the sounds: the title's tune looped, the grab, the stretch's voice, the let go by length (GameAudio's rules)
const MASTER = 0.8, MUSIC = 0.7, SFX = 0.8;
class Sound {
  constructor() { this.on = store.get('sound', true); this.ctx = null; this.buf = {}; this.stretchV = 0; this.lastL = 0; }
  start() {
    if (this.ctx || !this.on) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    this.master.gain.value = this.on ? 1 : 0;
    const load = async (n) => { try { const r = await fetch(`assets/${n}.ogg`); this.buf[n] = await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch { try { const r = await fetch(`assets/${n}.mp3`); this.buf[n] = await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch { /* (no sound for it) */ } } return this.buf[n]; };
    load('music_title').then((b) => {
      if (!b) return;
      const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true;
      const g = this.ctx.createGain(); const t = this.ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(MASTER * MUSIC, t + 1.2);
      s.connect(g).connect(this.master); s.start();
    });
    load('stretch').then((b) => {
      if (!b) return;
      this.st = this.ctx.createBufferSource(); this.st.buffer = b; this.st.loop = true;
      this.stG = this.ctx.createGain(); this.stG.gain.value = 0;
      this.st.connect(this.stG).connect(this.master); this.st.start();
    });
    for (const n of ['sfx_grab', 'sfx_let_1', 'sfx_let_2', 'sfx_let_3', 'sfx_let_4']) load(n);
  }
  toggle() { this.on = !this.on; store.set('sound', this.on); if (this.on) this.start(); if (this.master) this.master.gain.value = this.on ? 1 : 0; }
  play(n) { if (!this.ctx || !this.buf[n]) return; const s = this.ctx.createBufferSource(); s.buffer = this.buf[n]; const g = this.ctx.createGain(); g.gain.value = MASTER * SFX; s.connect(g).connect(this.master); s.start(); }
  /** the game's let go: none up to 14, then four by length */
  letGo(L) { if (L > 14) this.play(L < 25 ? 'sfx_let_1' : L < 35 ? 'sfx_let_2' : L < 44 ? 'sfx_let_3' : 'sfx_let_4'); }
  /** the stretch's voice (GameAudio.Stretch): pitched by length, sounding while the length changes */
  stretch(on, L, dt) {
    if (!this.st) return;
    const speed = Math.abs(L - this.lastL) / Math.max(dt, 1e-3); this.lastL = L;
    const want = on ? Math.min(0.2, speed / 500) / 0.2 : 0;
    this.stretchV += (want - this.stretchV) * Math.min(1, dt / 0.04);
    this.st.playbackRate.value = Math.min(4, Math.max(0.5, (120 + L * 3.4) / 120));
    this.stG.gain.value = this.stretchV * 0.4 * MASTER * SFX;
  }
  suspend(hidden) { if (this.ctx) hidden ? this.ctx.suspend() : this.ctx.resume(); }
}

// ---- the page
const canvas = document.getElementById('title'), ctx = canvas.getContext('2d');
const catCanvas = document.createElement('canvas'), catCtx = catCanvas.getContext('2d');
let W = 0, H = 0, dpr = 1, portrait = false, wallPic = null, hot = null, boxes = [];

const parts = decodeParts(await (await fetch('assets/parts.json')).json());
SK.AIR_TURN = 0;
const skin = new CatSkin(parts), chain = new Chain(), sound = new Sound();
let longest = Math.max(chain.restLen, store.get('longest', 0) || 0), longestCm = Math.round(longest * CM);
const look = new Look(parts);
{ const mine = store.get('look', null); if (mine) look.decode(mine); }
function applyLook() { const r = look.parts(); skin.setParts(r.parts); skin.ink = r.ink; skin.shade = r.shade; chain.drawnStill = false; catDirty = true; }
let catDirty = true, drawn = null;
const editor = new Editor(look, () => { applyLook(); wall(); store.set('look', look.encode()); });
applyLook();

await Promise.all([BIG, SMALL].map(async (f) => { const ff = new FontFace(f, `url(assets/${f}.woff)`); await ff.load(); document.fonts.add(ff); }));

/** a dot of a word no smaller than about 11 css px (a phone's screen has three px to one) */
const readable = (dot, unit) => Math.max(dot, Math.ceil(11 * dpr / unit));

function size(font, text, px) {
  ctx.font = `${px}px ${font}`; const m = ctx.measureText(text);
  return { w: m.width, h: m.fontBoundingBoxAscent + m.fontBoundingBoxDescent, asc: m.fontBoundingBoxAscent };
}
/** words with their shadow a font px down and right (TitleScreen.Words) */
function words(font, text, x, y, px, dot, color) {
  const s = size(font, text, px), by = y + rint(s.asc);
  ctx.fillStyle = SHADE; ctx.fillText(text, x + dot, by + dot);
  ctx.fillStyle = color; ctx.fillText(text, x, by);
}

function layout() {
  dpr = window.devicePixelRatio || 1;
  W = Math.max(1, Math.round(innerWidth * dpr)); H = Math.max(1, Math.round(innerHeight * dpr));
  canvas.width = W; canvas.height = H;
  portrait = H > W * 1.1;
  chain.layout(W, H, portrait); skin.setFine(fineFor(chain.z)); catDirty = true;
  wall(); cursor();
  // (the buttons and the editor grown with a screen past 1280 × 720, as the words are)
  document.documentElement.style.setProperty('--k', String(Math.max(1, Math.min(innerWidth / 1280, innerHeight / 720))));
}

/** the wall: the look's tile over the whole screen, a cell half the cat's px (TitleScreen.WallPicture's flowers' scale) */
function wall() {
  const u = Math.max(1, Math.trunc(chain.z / 2));
  wallPic = document.createElement('canvas'); wallPic.width = W; wallPic.height = H;
  const w = wallPic.getContext('2d'); w.fillStyle = w.createPattern(look.tilePicture(u), 'repeat'); w.fillRect(0, 0, W, H);
  document.body.style.background = `rgb(${look.bg[0].join(',')})`;
}

/** the game's arrow as the pointer (GameCursor), its pixel a third of the words' scale */
function cursor() {
  const ARROW = [[0, 0], [0, 12], [3, 9], [5.5, 14], [7.5, 13], [5, 8.5], [9, 8.5]];
  const inside = (x, y) => { let c = false; for (let i = 0, j = ARROW.length - 1; i < ARROW.length; j = i++) if ((ARROW[i][1] > y) !== (ARROW[j][1] > y) && x < (ARROW[j][0] - ARROW[i][0]) * (y - ARROW[i][1]) / (ARROW[j][1] - ARROW[i][1]) + ARROW[i][0]) c = !c; return c; };
  const u = Math.max(1, Math.round(Math.round(uiOf(W, H) / 3) / dpr)), pic = (down) => {
    const c = document.createElement('canvas'); c.width = 12 * u; c.height = 17 * u; const g = c.getContext('2d');
    const fill = (x, y) => x >= 1 && y >= 1 && x <= 10 && y <= 15 && inside(x - 0.5, y - 0.5);
    for (let y = 0; y < 17; y++) for (let x = 0; x < 12; x++) {
      let near = false; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (fill(x + dx, y + dy)) near = true;
      if (!fill(x, y) && !near) continue;
      g.fillStyle = fill(x, y) ? (down ? LINE : INK) : '#e8d8b8'; g.fillRect(x * u, y * u, u, u);
    }
    return `url(${c.toDataURL()}) ${u} ${u}, auto`;
  };
  cursor.up = pic(false); cursor.down = pic(true); canvas.style.cursor = cursor.up;
}

/** the words' box (TitleScreen.DrawWords): the title, the longest under it and (not on a saved picture) the editor's word */
function drawWords(picture) {
  const z = uiOf(W, H), s = z / 12;
  const bx0 = portrait ? W * 0.22 : W * 0.585, bx1 = portrait ? W * 0.78 : W - 40 * s, cx = (bx0 + bx1) / 2, y0 = rint(portrait ? H * 0.13 : 150 * s);
  const dot = Math.max(1, Math.min(z, Math.trunc((bx1 - bx0) / Math.max(1, size(BIG, TITLE, 15).w)))), sd = Math.max(1, Math.trunc(z / 3));
  const tw = size(BIG, TITLE, 15 * dot), band = size(BIG, TITLE, 15 * z).h;
  words(BIG, TITLE, rint(cx - tw.w / 2), rint(y0 + (band - tw.h) / 2), 15 * dot, dot, INK);
  const best = `${LONGEST}  ${longestCm} CM`;
  let ld = sd; while (ld > 1 && size(SMALL, best, 12 * ld).w > bx1 - bx0) ld--;
  const lw = size(SMALL, best, 12 * ld), ly = rint(y0 + band + 50 * s);
  words(SMALL, best, rint(cx - lw.w / 2), ly, 12 * ld, ld, LINE);
  boxes = [];
  if (picture) return;
  const md = readable(Math.max(1, sd - 1), 12), mw = size(SMALL, MAKE, 12 * md), mx = rint(cx - mw.w / 2), my = rint(ly + lw.h + 24 * s), on = hot === 'make';
  words(SMALL, MAKE, mx, my, 12 * md, md, on ? INK : LINE);
  ctx.fillStyle = on ? INK : LINE; ctx.fillRect(mx, my + mw.h + md * (on ? 2 : 1), mw.w, md);
  boxes.push({ x: mx - 4 * md, y: my - 2 * md, w: mw.w + 8 * md, h: mw.h + 6 * md, act: 'make' });
}

/** the skin's picture of the cat on the screen: its box of fine px, z / fine screen px each, at the hips' place */
function drawCat() {
  if (catDirty || drawn === null) {
    if (drawn) {
      const { bx, by, bw, bh } = drawn, N = skin.N;
      if (catCanvas.width !== bw || catCanvas.height !== bh) { catCanvas.width = bw; catCanvas.height = bh; }
      const img = catCtx.createImageData(bw, bh);
      for (let y = 0; y < bh; y++) img.data.set(skin.bytes.subarray(((by + y) * N + bx) * 4, ((by + y) * N + bx + bw) * 4), y * bw * 4);
      catCtx.putImageData(img, 0, 0);
    }
    catDirty = false;
  }
  if (!drawn) return;
  const z = chain.z, f = skin.fine;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(catCanvas, chain.root[0] + drawn.x * z, chain.root[1] + drawn.y * z, drawn.bw * z / f, drawn.bh * z / f);
}

function draw(picture) {
  ctx.drawImage(wallPic, 0, 0);
  drawWords(picture);
  drawCat();
}

// ---- the pointer: the head taken hold of within GRAB game px, else the body within BODY_GRAB; the words'
// boxes pressed
let mouse = [0, 0], press = null;
const at = (e) => [e.clientX * dpr, e.clientY * dpr];
const boxAt = (p) => boxes.find((b) => p[0] >= b.x && p[1] >= b.y && p[0] <= b.x + b.w && p[1] <= b.y + b.h);
canvas.addEventListener('pointerdown', (e) => {
  sound.start(); corner.sync();
  const p = at(e), l = chain.local(p[0], p[1]), hd = chain.head();
  mouse = l;
  if (Math.hypot(l[0] - hd[0], l[1] - hd[1]) <= CK.GRAB) {
    chain.held = true; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = cursor.down; sound.play('sfx_grab');
    e.preventDefault(); return;
  }
  const near = chain.nearest(l);
  if (near.d <= BODY_GRAB) {
    chain.grip = near.k; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = cursor.down; sound.play('sfx_grab');
    e.preventDefault(); return;
  }
  press = boxAt(p) || null;
});
canvas.addEventListener('pointermove', (e) => {
  const p = at(e); mouse = chain.local(p[0], p[1]);
  if (!chain.held && chain.grip < 0) { const b = boxAt(p), h = b ? b.act : null; if (h !== hot) hot = h; canvas.style.cursor = b ? 'pointer' : cursor.up; }
});
const up = (e) => {
  if (chain.held || chain.grip >= 0) {
    chain.held = false; chain.grip = -1; canvas.style.cursor = cursor.up;
    sound.letGo(pullL()); store.set('longest', longest);
    return;
  }
  const b = boxAt(at(e));
  if (b && press && b.act === press.act && b.act === 'make') editor.open ? editor.close() : editor.show();
  press = null;
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', () => { chain.held = false; chain.grip = -1; press = null; });

/** the pull in the game's terms: its let go and stretch's voice are tuned to a body of 6 … 48 px — a px of them two of the title's */
const pullL = () => 6 + Math.max(0, chain.length() - chain.restLen) * 0.5;

// ---- the corners: the X and Steam pages and the sound at the top right, a picture of the screen at the bottom right
const corner = (() => {
  const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e; };
  const top = el('div', 'corner top', document.body), bottom = el('div', 'corner bottom', document.body);
  for (const [text, url] of [['X', 'https://x.com/Jung_Que'], ['STEAM', 'https://store.steampowered.com/app/5769820/']]) {
    const a = el('a', 'link-btn', top); a.textContent = text; a.href = url; a.target = '_blank'; a.rel = 'noopener';
  }
  const soundBtn = el('button', 'icon-btn', top);
  const shotBtn = el('button', 'icon-btn', bottom); shotBtn.textContent = '📷'; shotBtn.title = 'SAVE A PICTURE'; shotBtn.setAttribute('aria-label', 'save a picture');
  const sync = () => { soundBtn.textContent = sound.on ? '🔊' : '🔇'; soundBtn.title = sound.on ? 'SOUND ON' : 'SOUND OFF'; soundBtn.setAttribute('aria-label', soundBtn.title.toLowerCase()); };
  soundBtn.onclick = () => { sound.toggle(); sound.start(); sync(); };
  shotBtn.onclick = () => picture();
  for (const c of [top, bottom]) c.addEventListener('pointerdown', (e) => e.stopPropagation());
  sync();
  return { sync };
})();

/** the screen as it is — the wall, the words, the cat; not the buttons — as a PNG: shared where the device shares files (a phone's
 *  share sheet), else saved */
function picture() {
  draw(true);
  canvas.toBlob(async (b) => {
    if (!b) return;
    const name = `longcat-${longestCm}cm.png`, file = new File([b], name, { type: 'image/png' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'LONG CAT' }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}

addEventListener('resize', layout);
document.addEventListener('visibilitychange', () => { sound.suspend(document.hidden); if (document.hidden) store.set('longest', longest); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') editor.close(); });
layout();

// ---- the frame: the chain's steps, the cat drawn again only when it moved, the longest kept
let last = performance.now(), settled = false;
function frame(now) {
  const delta = Math.min(0.25, (now - last) / 1000); last = now;
  if (chain.process(delta, mouse)) { const { pose, dt } = chain.pose(); drawn = skin.draw(pose, dt); catDirty = true; settled = false; }
  // (come to rest within the skin's grace off the ground — the first frames after the page opens — the head would stay on its
  // standing frame: one picture more once still, its time past the grace, puts it in the air frame the look paints)
  else if (!settled) { drawn = skin.draw(chain.pose().pose, 1); catDirty = true; settled = true; }
  const len = chain.length();
  if (len > longest) { longest = len; longestCm = Math.round(longest * CM); }
  sound.stretch((chain.held || chain.grip >= 0) && pullL() > 8, pullL(), delta);
  draw(false);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// (for tools/titleweb_shots.mjs: where the head, a point of the body and the words' boxes are, in css px)
window.longcat = { head: () => { const h = chain.head(); return [(chain.root[0] + h[0] * chain.z) / dpr, (chain.root[1] + h[1] * chain.z) / dpr]; }, body: (k) => { const h = chain.p[k]; return [(chain.root[0] + h[0] * chain.z) / dpr, (chain.root[1] + h[1] * chain.z) / dpr]; }, boxes: () => boxes.map((b) => ({ act: b.act, x: (b.x + b.w / 2) / dpr, y: (b.y + b.h / 2) / dpr })), longest: () => longestCm, still: () => chain.still };
