// THE TITLE'S CAT, PORTED: scripts/Title/TitleScreen.cs's spring chain and its layout — no world, no physics body: the question mark's
// points sprung to its shape, the head taken hold of and pulled. Godot's Vector2 is single precision: what TitleScreen works out in
// it (the layout, the screen to the chain's frame, the check's pointer) is rounded so here (Math.fround), the chain itself in double.

import { rint, ieeeRem } from './skin.js';

const f32 = Math.fround;

export const QSPINE = [[0, 0], [4, -12], [2, -26], [-6, -40], [-12, -54], [-10, -67], [-2, -77], [10, -81], [21, -77], [27, -68]];
export const K = { POINTS: 16, STIFF: 260, STIFF_HEAD: 90, DAMP: 0.16, SMOOTH: 600, NEAR: 6, GRAB: 14, EDGE: 8, BREATH: 0, BREATH_HZ: 0.35, STOP_V: 2, STOP_D: 0.07, SETTLE_V: 40, DAMP_SETTLE: 0.9 };
export const H = 1.0 / 240;
const CAT_ZOOM = 14, HEAD_X = f32(0.47), HEAD_Y = f32(0.42), TALL_HEAD_X = f32(0.5), TALL_HEAD_Y = f32(0.62);

const dist = (a, b) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
const turn = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };

/** m points at even steps along a line of points (TitleScreen.Resample) */
export function resample(line, m) {
  const run = new Array(line.length).fill(0);
  for (let i = 1; i < line.length; i++) run[i] = run[i - 1] + dist(line[i], line[i - 1]);
  const len = run[line.length - 1], o = new Array(m);
  for (let k = 0, j = 0; k < m; k++) {
    const s = len * k / (m - 1);
    while (j < line.length - 2 && run[j + 1] < s) j++;
    const u = run[j + 1] > run[j] ? (s - run[j]) / (run[j + 1] - run[j]) : 0;
    o[k] = [line[j][0] + (line[j + 1][0] - line[j][0]) * u, line[j][1] + (line[j + 1][1] - line[j][1]) * u];
  }
  return { pts: o, len };
}

/** the question mark through its points (Catmull-Rom), m of them at even steps along it (TitleScreen.Shape) */
export function shape(q, m) {
  const dense = [], n = q.length, Q = (i) => q[Math.min(Math.max(i, 0), n - 1)];
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < 12; j++) {
      const t = j / 12.0, t2 = t * t, t3 = t2 * t, p0 = Q(i - 1), p1 = Q(i), p2 = Q(i + 1), p3 = Q(i + 2);
      dense.push([0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3)]);
    }
  dense.push(q[n - 1]);
  return resample(dense, m);
}

/** screen px a game px (TitleScreen.Zoom) and the words' scale (Ui) for a screen of w × h px */
export const zoom = (w, h) => Math.max(1, rint(CAT_ZOOM * Math.min(w / 1280.0, h / 720.0)));
export const ui = (w, h) => Math.max(1, rint(12 * Math.min(w / 1280.0, h / 720.0)));
/** where the hips' point is on the screen (TitleScreen.Hips) */
export function hipsAt(w, h, z, portrait) {
  const hx = f32(w * (portrait ? TALL_HEAD_X : HEAD_X)), hy = f32(h * (portrait ? TALL_HEAD_Y : HEAD_Y));
  const q = QSPINE[QSPINE.length - 1];
  return [rint(f32(hx - f32(q[0] * z))), rint(f32(hy - f32(q[1] * z)))];
}

export class Chain {
  constructor() {
    const r = shape(QSPINE, K.POINTS);
    this.rest = r.pts; this.restLen = r.len;
    const m = this.rest.length;
    this.w = this.rest.map((_, k) => Math.pow(k / (m - 1), 1.3));
    this.p = this.rest.map((q) => [q[0], q[1]]); this.v = this.rest.map(() => [0, 0]);
    this.held = false; this.grip = -1; this.t = 0; this.acc = 0;
    this.still = false; this.drawnStill = false; this.settle = false;
    this.stepN = 0; this.stepDrawn = -1; this.facing = 1;
    this.root = [0, 0]; this.z = 12;
  }

  /** the screen's size: the zoom and the hips' place (TitleScreen.Layout's part of it) */
  layout(w, h, portrait) {
    this.z = zoom(w, h); this.root = hipsAt(w, h, this.z, portrait); this.drawnStill = false;
  }

  /** a screen point in the chain's frame (game px from the hips' point; TitleScreen.Local) */
  local(sx, sy) { return [f32(f32(sx - this.root[0]) / this.z), f32(f32(sy - this.root[1]) / this.z)]; }

  head() { return this.p[this.p.length - 1]; }
  /** the body's point nearest a point of the chain's frame (not the hips', not the head's) and how far it is */
  nearest(q) { let k = -1, d = Infinity; for (let i = 1; i < this.p.length - 1; i++) { const e = dist(this.p[i], q); if (e < d) { d = e; k = i; } } return { k, d }; }
  /** the chain's length now */
  length() { let l = 0; for (let i = 1; i < this.p.length; i++) l += dist(this.p[i], this.p[i - 1]); return l; }

  /** a frame of delta s with the pointer at `mouse` (the chain's frame): the steps run; true if the cat is to be drawn again */
  process(delta, mouse) {
    this.t += delta; this.acc += Math.min(delta, 0.1);
    while (this.acc >= H) { this.step(mouse); this.acc -= H; this.stepN++; }
    if (this.still && this.drawnStill) return false;
    this.drawnStill = this.still;
    return true;
  }

  /** the head where it is held (or at rest), the shape turned and stretched to it, each point sprung to its place (TitleScreen.Step) */
  step(mouse) {
    const p = this.p, v = this.v, w = this.w, rest = this.rest, n = p.length - 1, rh = rest[n];
    let want = this.held ? [mouse[0], mouse[1]] : [rh[0], rh[1] + K.BREATH * Math.sin(this.t * K.BREATH_HZ * 2 * Math.PI)];
    const lo = this.local(0, 0);
    want = [want[0], Math.max(want[1], lo[1] + K.EDGE)];
    const d = Math.sqrt(want[0] * want[0] + want[1] * want[1]);
    if (d < K.NEAR) want = d > 1e-6 ? [want[0] * K.NEAR / d, want[1] * K.NEAR / d] : [0, -K.NEAR];
    let tn = Math.atan2(want[1], want[0]) - Math.atan2(rh[1], rh[0]);
    tn = ieeeRem(tn, 2 * Math.PI);
    const rot = turn(rh, tn), left = [want[0] - rot[0], want[1] - rot[1]];
    const to = new Array(n + 1);
    for (let i = 0; i <= n; i++) { const r = turn(rest[i], tn * w[i]); to[i] = [r[0] + left[0] * w[i], r[1] + left[1] * w[i]]; }
    for (let i = 1; i <= n; i++) {
      if (i === n && this.held) { v[i] = [(to[i][0] - p[i][0]) / H, (to[i][1] - p[i][1]) / H]; p[i] = to[i]; continue; }
      // (the page's own: a point of the body held at the pointer — `grip`, its index; the rest sprung after it as ever)
      if (i === this.grip) { const g = [mouse[0], Math.max(mouse[1], lo[1] + K.EDGE)]; v[i] = [(g[0] - p[i][0]) / H, (g[1] - p[i][1]) / H]; p[i] = g; continue; }
      const ks = K.STIFF + (K.STIFF_HEAD - K.STIFF) * w[i], c = 2 * (this.settle ? K.DAMP_SETTLE : K.DAMP) * Math.sqrt(ks);
      let ax = ks * (to[i][0] - p[i][0]) - c * v[i][0], ay = ks * (to[i][1] - p[i][1]) - c * v[i][1];
      const ia = i - 1, ib = Math.min(i + 1, n);
      ax += K.SMOOTH * ((p[ia][0] + p[ib][0] - 2 * p[i][0]) - (to[ia][0] + to[ib][0] - 2 * to[i][0]));
      ay += K.SMOOTH * ((p[ia][1] + p[ib][1] - 2 * p[i][1]) - (to[ia][1] + to[ib][1] - 2 * to[i][1]));
      v[i] = [v[i][0] + ax * H, v[i][1] + ay * H];
      p[i] = [p[i][0] + v[i][0] * H, p[i][1] + v[i][1] * H];
    }
    if (this.held || this.grip >= 0) this.settle = false;
    else if (!this.settle) { let calm = true; for (let i = 1; i <= n && calm; i++) calm = v[i][0] * v[i][0] + v[i][1] * v[i][1] < K.SETTLE_V * K.SETTLE_V; this.settle = calm; }
    let slow = !this.held && this.grip < 0;
    for (let i = 1; i <= n && slow; i++) slow = v[i][0] * v[i][0] + v[i][1] * v[i][1] < K.STOP_V * K.STOP_V && (to[i][0] - p[i][0]) * (to[i][0] - p[i][0]) + (to[i][1] - p[i][1]) * (to[i][1] - p[i][1]) < K.STOP_D * K.STOP_D;
    if (slow && !this.still) for (let i = 1; i <= n; i++) { p[i] = to[i]; v[i] = [0, 0]; }
    if (!slow) this.drawnStill = false;
    this.still = slow;
  }

  /** the pose the skin is given and the time since its last picture (TitleScreen.DrawCat) */
  pose() {
    const dt = this.stepDrawn < 0 ? H : (this.stepN - this.stepDrawn) * H; this.stepDrawn = this.stepN;
    const p = this.p, n = p.length - 1;
    const spine = new Array(p.length); let len = 0;
    for (let i = 0; i <= n; i++) { spine[i] = { x: p[i][0], y: p[i][1] }; if (i > 0) len += dist(p[i], p[i - 1]); }
    const dx = p[n][0] - p[n - 1][0];
    if (dx > 1) this.facing = 1; else if (dx < -1) this.facing = -1;
    const hips = { x: 0, y: 0, vx: 0, vy: 0, footX: 0, footY: 6.5, faceA: 0, gap: 0, lean: 0, stand: true, pin: false, slide: false, laid: false };
    const head = { x: p[n][0], y: p[n][1], vx: this.v[n][0], vy: this.v[n][1], footX: p[n][0], footY: p[n][1] + 6.5, faceA: 0, gap: 99, lean: 0, stand: false, pin: false, slide: false, laid: false };
    return { pose: { hips, head, facing: this.facing, facingR: 0, facingF: 0, len, t: Math.trunc(this.t * 120), spine, hipsHeld: false, leans: false }, dt };
  }
}

