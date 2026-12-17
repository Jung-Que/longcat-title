// THE CAT'S SKIN, PORTED: scripts/Skin/CatSkin.cs line for line, the parts the title uses — a pose and the baked frames in, one
// buffer of fine pixels out. No tail (the title's cat has none) and the options the game keeps at 0 (FINE_PLACE, AIR_NECK, AIR_WEDGE,
// AIR_TILT_OFF, AIR_NOPAW) left out. Every rounding as .NET's (Math.Round to even, Math.IEEERemainder), so the buffer is the game's
// to the byte: python tools/titleweb.py check.

export const C = { STEP: 1 / 120, SPINE_REST: 6 };

export const K = {
  EASE: 0.04, STRIDE: 2.6, IDLE_FPS: 4, FRONT: 60, FLAT: 1.5,
  FEET: 6.5, HOP: 7, AIR: 3, KEEP: 2.5,
  BODY_W: 4.2, BRIDGE: 14, GRID_HELD: 1,
  FILL_FROM: 10, FILL_TO: 18, BODY_BUTT: 1,
  AIR_BACK: 2, AIR_UP: 2, AIR_FROM: 8,
  AIR_TURN: -1, REACH_HEAD: 0,
  BRIDGE_AXIS: 1, BRIDGE_TURNED: 1, AIR_LINE: 1,
  WAIST_ALIGN: 1, WAIST_LOW: 13,
  SIDE: 144, FINE: 4, FINE_MOST: 8, CROP_STEP: 64,
};

/** .NET Math.Round: halves to even */
export function rint(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : r;
}

/** .NET Math.IEEERemainder */
export function ieeeRem(x, y) {
  if (Number.isNaN(x)) return x;
  if (Number.isNaN(y)) return y;
  const regularMod = x % y;
  if (Number.isNaN(regularMod)) return NaN;
  if (regularMod === 0 && (x < 0 || Object.is(x, -0))) return -0;
  const alternativeResult = regularMod - Math.abs(y) * Math.sign(x);
  if (Math.abs(alternativeResult) === Math.abs(regularMod)) {
    const divisionResult = x / y;
    const roundedResult = rint(divisionResult);
    return Math.abs(roundedResult) > Math.abs(divisionResult) ? alternativeResult : regularMod;
  }
  return Math.abs(alternativeResult) < Math.abs(regularMod) ? alternativeResult : regularMod;
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrap = (a) => ieeeRem(a, 2 * Math.PI);
/** four bytes as one little-endian word, as the buffer holds them */
export const rgba32 = (r, g, b, a = 255) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;

/** fine px a game px for a zoom of `zoom` screen px a game px (CatSkin.FineFor) */
export function fineFor(zoom) {
  if (zoom <= K.FINE_MOST) return Math.max(K.FINE, zoom);
  for (let f = K.FINE_MOST; f >= K.FINE; f--) if (zoom % f === 0) return f;
  return K.FINE_MOST;
}

/** the frames as parts.json has them: name → { w, h, dx, dy, px (Uint8Array RGBA) } */
export function decodeParts(json) {
  const out = {};
  for (const [name, e] of Object.entries(json)) {
    const bin = typeof atob === 'function' ? atob(e.px) : Buffer.from(e.px, 'base64').toString('binary');
    const px = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);
    out[name] = { w: e.w, h: e.h, dx: e.dx, dy: e.dy, px };
  }
  return out;
}

export class CatSkin {
  /** parts: decodeParts' map; ink / shade: the body line's colours (the frames' fur and its shadow) */
  constructor(parts) {
    this.ink = rgba32(28, 23, 29); this.shade = rgba32(12, 10, 13);
    this.setParts(parts);
    this._fine = 0; this.N = 0;
    this._x0 = 0; this._y0 = 0; this._x1 = -1; this._y1 = -1;
    this._rotR = 0; this._rotF = 0; this._walk = 0; this._idle = 0; this._offR = 0; this._offF = 0;
    this._mWas = 1; this._mFWas = 1; this._on = false; this._drawnR = false; this._drawnF = false; this._was = [0, 0];
    this.setFine(K.FINE);
  }

  setParts(parts) {
    this._parts = {};
    for (const [name, p] of Object.entries(parts)) {
      const px32 = new Uint32Array(p.px.buffer.slice(p.px.byteOffset, p.px.byteOffset + p.w * p.h * 4));
      // (the opaque box, CatSkin.Blit's first loop — kept with the frame)
      let sx0 = p.w, sy0 = p.h, sx1 = -1, sy1 = -1;
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (px32[y * p.w + x] >>> 24) { if (x < sx0) sx0 = x; if (x > sx1) sx1 = x; if (y < sy0) sy0 = y; if (y > sy1) sy1 = y; }
      this._parts[name] = { ...p, px32, box: [sx0, sy0, sx1, sy1], waist: new Map() };
    }
  }

  setFine(f) {
    f = clamp(f, K.FINE, Math.max(K.FINE, K.FINE_MOST));
    if (f === this._fine) return;
    this._fine = f; this.N = K.SIDE * f;
    this.px = new Uint32Array(this.N * this.N); this.bytes = new Uint8Array(this.px.buffer);
    this._x1 = this._y1 = -1;
  }
  get fine() { return this._fine; }

  game(fine) { return (fine + 0.5) / this._fine - 0.5; }
  fineLo(g) { return Math.floor((g + 0.5) * this._fine); }

  /** the cat as the pose has it, a step on (dt s); returns where the drawn box is ({ bx, by, bw, bh, x, y } — x, y game px from
   *  the hips' frame of the pose to the box's corner) or null when nothing is drawn */
  draw(p, dt) {
    const a = p.hips, b = p.head, sp = p.spine, n = sp.length - 1;
    const m0 = p.facing >= 0 ? 1 : -1, m = !p.facingR ? m0 : p.facingR > 0 ? 1 : -1, mF = !p.facingF ? m0 : p.facingF > 0 ? 1 : -1, deg = Math.PI / 180;
    const Axis = (i, j) => { const x = sp[j].x - sp[i].x, y = sp[j].y - sp[i].y; if (x * x + y * y < 0.04) return 0; return m > 0 ? Math.atan2(y, x) : wrap(Math.atan2(y, x) - Math.PI); };
    const together = p.len < C.SPINE_REST + 4;
    const onR = p.leans ? a.laid : a.stand || a.pin || a.slide, onF = p.leans ? b.laid : b.stand || b.pin || b.slide;
    let sr = onR || (!p.leans && together && a.gap < K.HOP), sf = onF || (!p.leans && together && b.gap < K.HOP);
    this._offR = sr ? 0 : this._offR + dt; this._offF = sf ? 0 : this._offF + dt;
    if (this._on) { sr = sr || this._offR <= K.AIR * C.STEP + 1e-9; sf = sf || this._offF <= K.AIR * C.STEP + 1e-9; }
    const keptR = this._on && !sr && this._drawnR && a.gap <= K.KEEP, keptF = this._on && !sf && this._drawnF && b.gap <= K.KEEP;
    sr = sr || keptR; sf = sf || keptF; this._drawnR = sr; this._drawnF = sf;
    const wantR = p.leans ? (keptR ? a.faceA : a.lean) : sr ? a.faceA : Axis(0, 1);
    let wantF = p.leans ? (keptF ? b.faceA : b.lean) : sf ? b.faceA : clamp(Axis(n - 1, n), -K.FRONT * deg, K.FRONT * deg);
    const vR = Math.sqrt(a.vx * a.vx + a.vy * a.vy), vF = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    let pr = sr ? (vR > 8 && !a.pin ? 'walk' : 'idle') : 'air', pf = sf ? (vF > 8 && !b.pin ? 'walk' : 'idle') : 'air';
    if (pf === 'air' && K.AIR_TURN >= 0) wantF = clamp(wantF, -K.AIR_TURN * deg, K.AIR_TURN * deg);
    if (pf === 'air' && sr && K.REACH_HEAD > 0) pf = 'idle';
    if (together && sr && sf && pr !== pf && !p.hipsHeld) pr = pf = 'walk';
    const fPose = pf;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (!this._on) this._was = [mx, my];
    if (pr === 'walk' || pf === 'walk') this._walk += Math.sqrt((mx - this._was[0]) * (mx - this._was[0]) + (my - this._was[1]) * (my - this._was[1]));
    this._was = [mx, my]; this._idle += dt;
    const Frame = (pose) => pose === 'walk' ? Math.trunc(this._walk / K.STRIDE) % 6 : pose === 'idle' ? Math.trunc(this._idle * K.IDLE_FPS) % 12 : 0;
    const qr = this._parts[`r_${pr}_${Frame(pr)}_0_r`], qf = this._parts[`f_${fPose}_${Frame(fPose)}_0_r`];
    if (!qr || !qf) return null;
    const ease = !this._on || m !== this._mWas || K.EASE <= 0 ? 1 : 1 - Math.exp(-dt / K.EASE), easeF = !this._on || mF !== this._mFWas || K.EASE <= 0 ? 1 : 1 - Math.exp(-dt / K.EASE);
    this._mWas = m; this._mFWas = mF; this._on = true;
    this._rotR = wrap(this._rotR + wrap(wantR - this._rotR) * ease); this._rotF = wrap(this._rotF + wrap(wantF - this._rotF) * easeF);
    const shR = Math.abs(this._rotR) < K.FLAT * deg ? 0 : this._rotR, shF = Math.abs(this._rotF) < K.FLAT * deg ? 0 : this._rotF;
    const atR = [a.x, a.y], atF = [b.x, b.y];
    const byF = K.GRID_HELD > 0 && p.hipsHeld, at0 = byF ? atF : atR;
    const half = Math.trunc(K.SIDE / 2);
    const ox = at0[0] - rint(at0[0]) + rint((atR[0] + atF[0]) / 2) - half, oy = at0[1] - rint(at0[1]) + rint((atR[1] + atF[1]) / 2) - half;
    const q = shR === 0 && shF === 0 ? 1 : this._fine;
    const qR = byF ? q : 1, qF = byF ? 1 : q;
    const gR = [rint((atR[0] - ox) * qR) / qR, rint((atR[1] - oy) * qR) / qR], gF = [rint((atF[0] - ox) * qF) / qF, rint((atF[1] - oy) * qF) / qF];
    this.wipe();
    const realLen = Math.sqrt((gF[0] - gR[0]) * (gF[0] - gR[0]) + (gF[1] - gR[1]) * (gF[1] - gR[1]));
    const kB = clamp((realLen - K.AIR_FROM) / Math.max(0.1, K.BRIDGE - K.AIR_FROM), 0, 1);
    const gB = pf === 'air' && !sf ? [gF[0] + kB * (-mF * K.AIR_BACK * Math.cos(shF) + K.AIR_UP * Math.sin(shF)), gF[1] + kB * (-mF * K.AIR_BACK * Math.sin(shF) - K.AIR_UP * Math.cos(shF))] : gF;
    this._frontAt = gF; this._halfR = [a.x, a.y]; this._halfF = [b.x, b.y];
    this.body(sp, gR, gB, shR, shF, m, mF, ox, oy, K.WAIST_ALIGN > 0 ? this.waistMid(qr, 9) : 0, K.WAIST_ALIGN > 0 && fPose !== 'air' && fPose !== 'airnp' ? this.waistMid(qf, 11) : 0, K.AIR_LINE > 0 && (pr === 'air' || pf === 'air'));
    this.blit(qr, 8 - qr.dx + 0.5, 10 - qr.dy + 0.5, gR, shR, m);
    this.blit(qf, 14 - qf.dx + 0.5, 10 - qf.dy + 0.5, gF, shF, mF);
    this.clean();
    if (this._x1 < 0) return null;
    const N = this.N, CS = K.CROP_STEP;
    const cx0 = Math.max(0, this._x0 - 2), cy0 = Math.max(0, this._y0 - 2), cx1 = Math.min(N - 1, this._x1 + 2), cy1 = Math.min(N - 1, this._y1 + 2);
    const bw = Math.min(N, Math.trunc((cx1 - cx0 + 1 + CS - 1) / CS) * CS), bh = Math.min(N, Math.trunc((cy1 - cy0 + 1 + CS - 1) / CS) * CS);
    const bx = Math.min(cx0, N - bw), by = Math.min(cy0, N - bh);
    const f = this._fine;
    return { bx, by, bw, bh, x: Math.fround(rint((ox - 0.5) * f) / f + bx / f), y: Math.fround(rint((oy - 0.5) * f) / f + by / f) };
  }

  rows(x0, x1, y0, y1, row) {
    const N = this.N;
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(N - 1, x1); y1 = Math.min(N - 1, y1);
    if (x1 < x0 || y1 < y0) return;
    if (this._x1 < 0) { this._x0 = x0; this._x1 = x1; this._y0 = y0; this._y1 = y1; }
    else { this._x0 = Math.min(this._x0, x0); this._x1 = Math.max(this._x1, x1); this._y0 = Math.min(this._y0, y0); this._y1 = Math.max(this._y1, y1); }
    for (let y = y0; y <= y1; y++) row(y);
  }

  wipe() {
    if (this._x1 >= 0) for (let y = this._y0; y <= this._y1; y++) this.px.fill(0, y * this.N + this._x0, y * this.N + this._x1 + 1);
    this._x1 = this._y1 = -1;
  }

  /** a frame into the picture: its point (ax, ay) on `at`, mirrored (mx −1) and turned (CatSkin.Blit) */
  blit(part, ax, ay, at, rot, mx) {
    const cs = Math.cos(rot), sn = Math.sin(rot), w = part.w, src = part.px32;
    const [sx0, sy0, sx1, sy1] = part.box;
    if (sx1 < 0) return;
    let far = 0;
    for (const [cx, cy] of [[sx0, sy0], [sx1 + 1, sy0], [sx0, sy1 + 1], [sx1 + 1, sy1 + 1]]) far = Math.max(far, Math.sqrt((cx - ax) * (cx - ax) + (cy - ay) * (cy - ay)));
    const reach = far + 1, N = this.N, px = this.px;
    const x0 = Math.max(0, this.fineLo(at[0] - reach)), x1 = Math.min(N - 1, this.fineLo(at[0] + reach)), y0 = Math.max(0, this.fineLo(at[1] - reach)), y1 = Math.min(N - 1, this.fineLo(at[1] + reach));
    this.rows(x0, x1, y0, y1, (y) => {
      const py = this.game(y) - at[1], pysn = py * sn, pycs = py * cs;
      for (let x = x0; x <= x1; x++) {
        const qx = this.game(x) - at[0], lx = (qx * cs + pysn) * mx, ly = -qx * sn + pycs;
        const u = Math.floor(lx + ax), v = Math.floor(ly + ay);
        if (u < sx0 || v < sy0 || u > sx1 || v > sy1) continue;
        const c = src[v * w + u];
        if (c >>> 24) px[y * N + x] = c;
      }
    });
  }

  /** a fine pixel with nothing beside it taken out, a hole of one filled with the body's colour (CatSkin.Clean, the one-thread way) */
  clean() {
    if (this._x1 < 0) return;
    const N = this.N, px = this.px;
    const ya = Math.max(1, this._y0 - 1), yb = Math.min(N - 2, this._y1 + 1), xa = Math.max(1, this._x0 - 1), xb = Math.min(N - 2, this._x1 + 1);
    if (yb < ya || xb < xa) return;
    const off = [], fill = [];
    for (let y = ya; y <= yb; y++) {
      const row = y * N;
      for (let x = xa; x <= xb; x++) {
        const i = row + x;
        if (px[i] >>> 24) { if (!(px[i - 1] >>> 24) && !(px[i + 1] >>> 24) && !(px[i - N] >>> 24) && !(px[i + N] >>> 24)) off.push(i); }
        else if ((px[i - 1] >>> 24) && (px[i + 1] >>> 24) && (px[i - N] >>> 24) && (px[i + N] >>> 24)) fill.push(i);
      }
    }
    for (const o of off) px[o] = 0;
    for (const o of fill) px[o] = this.ink;
  }

  /** the middle of a frame's opaque run in column fx, off its point's row 10 (CatSkin.WaistMid) */
  waistMid(q, fx) {
    if (q.waist.has(fx)) return q.waist.get(fx);
    const sx = fx - q.dx; let top = -1, bot = -1;
    if (sx >= 0 && sx < q.w) for (let y = 0; y < q.h; y++) if ((q.px32[y * q.w + sx] >>> 24) && (K.WAIST_LOW <= 0 || y + q.dy <= K.WAIST_LOW)) { if (top < 0) top = y; bot = y; }
    const v = top < 0 ? 0 : ((top + q.dy) + (bot + q.dy + 1)) / 2.0 - 10.5;
    q.waist.set(fx, v); return v;
  }

  /** the body between the halves (CatSkin.Body without the options kept off) */
  body(sp, gR, gF, shR, shF, m, mF, ox, oy, midR, midF, air) {
    const dx = this._frontAt[0] - gR[0], dy = this._frontAt[1] - gR[1], len = Math.sqrt(dx * dx + dy * dy);
    const n = sp.length, N = this.N, fine = this._fine;
    let e0 = [gR[0] - (this._halfR[0] - ox), gR[1] - (this._halfR[1] - oy)], e1 = [gF[0] - (this._halfF[0] - ox), gF[1] - (this._halfF[1] - oy)];
    e0 = [e0[0] - midR * Math.sin(shR), e0[1] + midR * Math.cos(shR)]; e1 = [e1[0] - midF * Math.sin(shF), e1[1] + midF * Math.cos(shF)];
    const At = (i) => { i = clamp(i, 0, n - 1); const t = i / (n - 1); return [sp[i].x - ox + e0[0] * (1 - t) + e1[0] * t, sp[i].y - oy + e0[1] * (1 - t) + e1[1] * t]; };
    const line = [];
    for (let i = 0; i < n - 1; i++) {
      const p0 = At(i - 1), p1 = At(i), p2 = At(i + 1), p3 = At(i + 2);
      for (let j = 0; j < 8; j++) {
        const t = j / 8.0, t2 = t * t, t3 = t2 * t;
        line.push([0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3), 0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3)]);
      }
    }
    line.push(At(n - 1));
    let spineLen = 0; for (let i = 1; i < sp.length; i++) spineLen += Math.sqrt((sp[i].x - sp[i - 1].x) * (sp[i].x - sp[i - 1].x) + (sp[i].y - sp[i - 1].y) * (sp[i].y - sp[i - 1].y));
    const fillEnd = K.FILL_TO > 0 ? K.FILL_TO : K.BRIDGE;
    const longBody = len > C.SPINE_REST + 1.5 || Math.max(len, spineLen) >= fillEnd;
    const px = this.px;
    const Stroke = (c, down) => {
      const r = K.BODY_W / 2, butt = K.BODY_BUTT > 0, S = line.length - 1;
      const sg = new Array(S);
      let X0 = Infinity, X1 = -1, Y0 = Infinity, Y1 = -1;
      for (let s = 0; s < S; s++) {
        const ax = line[s][0], ay = line[s][1] + down, bx = line[s + 1][0], by = line[s + 1][1] + down, ex = bx - ax, ey = by - ay;
        const x0 = Math.max(0, this.fineLo(Math.min(ax, bx) - r)), x1 = Math.min(N - 1, this.fineLo(Math.max(ax, bx) + r));
        const y0 = Math.max(0, this.fineLo(Math.min(ay, by) - r)), y1 = Math.min(N - 1, this.fineLo(Math.max(ay, by) + r));
        sg[s] = { ax, ay, ex, ey, ll: ex * ex + ey * ey, x0, x1, y0, y1 };
        if (x1 < x0 || y1 < y0) { sg[s].y0 = 1; sg[s].y1 = 0; continue; }
        X0 = Math.min(X0, x0); X1 = Math.max(X1, x1); Y0 = Math.min(Y0, y0); Y1 = Math.max(Y1, y1);
      }
      if (X1 < 0) return;
      this.rows(X0, X1, Y0, Y1, (y) => {
        const gy = this.game(y);
        const runs = [];
        for (let s = 0; s < S; s++) {
          const g = sg[s]; if (y < g.y0 || y > g.y1) continue;
          const qy = gy - g.ay; let lo = Number.MAX_VALUE, hi = -Number.MAX_VALUE;
          const Span = (a, b) => { if (a <= b) { if (a < lo) lo = a; if (b > hi) hi = b; } };
          const Round = (cx, cy) => { const ddy = gy - cy; if (ddy * ddy <= r * r) { const hw = Math.sqrt(r * r - ddy * ddy); Span(cx - hw, cx + hw); } };
          if (!(butt && s === 0)) Round(g.ax, g.ay);
          if (!(butt && s === S - 1)) Round(g.ax + g.ex, g.ay + g.ey);
          if (g.ll >= 1e-9) {
            const L = Math.sqrt(g.ll); let a0 = -Number.MAX_VALUE, b0 = Number.MAX_VALUE;
            if (g.ey !== 0) { const p = (g.ex * qy - r * L) / g.ey, q = (g.ex * qy + r * L) / g.ey; a0 = Math.max(a0, Math.min(p, q)); b0 = Math.min(b0, Math.max(p, q)); }
            else if (Math.abs(g.ex * qy) > r * L) b0 = -Number.MAX_VALUE;
            if (g.ex !== 0) { const p = -qy * g.ey / g.ex, q = (g.ll - qy * g.ey) / g.ex; a0 = Math.max(a0, Math.min(p, q)); b0 = Math.min(b0, Math.max(p, q)); }
            else if (qy * g.ey < 0 || qy * g.ey > g.ll) b0 = -Number.MAX_VALUE;
            if (b0 >= a0) Span(g.ax + a0, g.ax + b0);
          } else if (butt && (s === 0 || s === S - 1)) Round(g.ax, g.ay);
          if (lo > hi) continue;
          const xa = Math.max(g.x0, Math.ceil((lo + 0.5) * fine - 0.5)), xb = Math.min(g.x1, Math.floor((hi + 0.5) * fine - 0.5));
          if (xa <= xb) runs.push([xa, xb]);
        }
        if (runs.length === 0) return;
        runs.sort((u, v) => u[0] - v[0]);
        let ra = runs[0][0], rb = runs[0][1];
        for (let k = 1; k <= runs.length; k++) {
          if (k < runs.length && runs[k][0] <= rb + 1) { if (runs[k][1] > rb) rb = runs[k][1]; continue; }
          px.fill(c, y * N + ra, y * N + rb + 1);
          if (k < runs.length) { ra = runs[k][0]; rb = runs[k][1]; }
        }
      });
    };
    const lined = air || longBody;
    if (lined) { Stroke(this.shade, 1); Stroke(this.ink, 0); }
    const fillLen = Math.max(len, spineLen);
    let kF = K.FILL_TO > 0 ? clamp((fillLen - K.FILL_FROM) / Math.max(0.1, K.FILL_TO - K.FILL_FROM), 0, 1) : 0; kF = kF * kF * (3 - 2 * kF);
    const In = (up) => up * (1 - kF);
    if (!air && fillLen < fillEnd && (len > C.SPINE_REST + 0.75 || Math.abs(wrap(shR - shF)) > 0.01 || (K.BRIDGE_TURNED > 0 && (shR !== 0 || shF !== 0)))) {
      const On = (at, rot, lx, ly) => { const cs = Math.cos(rot), sn = Math.sin(rot); return [at[0] + m * lx * cs - ly * sn, at[1] + m * lx * sn + ly * cs]; };
      let c0 = On(gR, shR, 1.5, -3.5), c1 = On(gF, shF, -2.5, -3.5), c2 = On(gF, shF, -2.5, 2.5), c3 = On(gR, shR, 1.5, 3.5);
      if (K.BRIDGE_AXIS > 0 && len > 0.5) {
        const ux = (gF[0] - gR[0]) / len, uy = (gF[1] - gR[1]) / len, nx = m * uy, ny = -m * ux;
        const Ax = (at, along, up) => [at[0] + ux * along + nx * up, at[1] + uy * along + ny * up];
        c0 = Ax(gR, 1.5, In(3.5)); c1 = Ax(gF, -2.5, In(3.5)); c2 = Ax(gF, -2.5, In(-2.5)); c3 = Ax(gR, 1.5, In(-3.5));
      }
      const Tri = (u, v, w) => {
        const d = (v[1] - w[1]) * (u[0] - w[0]) + (w[0] - v[0]) * (u[1] - w[1]); if (Math.abs(d) < 1e-9) return;
        const x0 = Math.max(0, this.fineLo(Math.min(u[0], Math.min(v[0], w[0])))), x1 = Math.min(N - 1, this.fineLo(Math.max(u[0], Math.max(v[0], w[0]))));
        this.rows(x0, x1, this.fineLo(Math.min(u[1], Math.min(v[1], w[1]))), this.fineLo(Math.max(u[1], Math.max(v[1], w[1]))), (y) => {
          for (let x = x0; x <= x1; x++) {
            const gx = this.game(x), gy = this.game(y), s = ((v[1] - w[1]) * (gx - w[0]) + (w[0] - v[0]) * (gy - w[1])) / d, t = ((w[1] - u[1]) * (gx - w[0]) + (u[0] - w[0]) * (gy - w[1])) / d;
            if (s >= -0.02 && t >= -0.02 && s + t <= 1.02) px[y * N + x] = this.ink;
          }
        });
      };
      Tri(c0, c1, c2); Tri(c0, c2, c3);
    }
  }
}
