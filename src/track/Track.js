import RAW from '../data/tracks.gen.js';
import { clamp, lerp, mod, blurLoop, smooth, rng, noise2 } from '../core/util.js';
import { solveRaceline, speedProfile } from './raceline.js';

export const SURF = { ROAD: 0, KERB: 1, GRASS: 2, GRAVEL: 3, TARMAC: 4, PIT: 5 };
export const KERB_W = 1.25;
const DS = 2.5;

function decode(id) {
  const f = RAW[id].split(' ').map(Number), p = []; let x = 0, y = 0;
  for (let i = 0; i < f.length; i += 4) { x += f[i]; y += f[i + 1]; p.push([x / 10, -y / 10, f[i + 2] / 10, f[i + 3] / 10]); }
  return p; // [X, Z, widthRight, widthLeft]
}

/** Periodic monotone-ish cubic through sparse control points, returned on the n sample grid. */
function periodicProfile(ctrl, L, n, shift) {
  const out = new Float64Array(n), m = ctrl.length;
  for (let i = 0; i < n; i++) {
    const s = mod(i * L / n + shift, L);
    let j = 0; while (j < m && ctrl[j][0] <= s) j++;
    const g = k => { const q = ctrl[mod(k, m)]; return [q[0] + Math.floor(k / m) * L, q[1]]; };
    const a = g(j - 1), b = g(j), z = g(j - 2), c = g(j + 1);
    const S = s < a[0] ? s + L : s, h = b[0] - a[0], t = clamp((S - a[0]) / h);
    const ma = (b[1] - z[1]) / (b[0] - z[0]) * h, mb = (c[1] - a[1]) / (c[0] - a[0]) * h, t2 = t * t, t3 = t2 * t;
    out[i] = (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b[1] + (t3 - t2) * mb;
  }
  return out;
}

export class Track {
  constructor(def) {
    this.def = def; this.id = def.id;
    const raw = decode(def.id), m = raw.length;
    let L0 = 0; for (let i = 0; i < m; i++) { const a = raw[i], b = raw[(i + 1) % m]; L0 += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    this.rawLength = L0;
    // light smoothing, then dense Catmull-Rom and uniform arc-length resampling
    const cols = [0, 1, 2, 3].map(c => blurLoop(raw.map(p => p[c]), c < 2 ? .9 : 3));
    const D = 8, dense = [];
    const cr = (a, b, c, d, t) => .5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
    for (let i = 0; i < m; i++) for (let k = 0; k < D; k++) dense.push(cols.map(c => cr(c[mod(i - 1, m)], c[i], c[(i + 1) % m], c[(i + 2) % m], k / D)));
    const cum = [0]; for (let i = 0; i < dense.length; i++) { const a = dense[i], b = dense[(i + 1) % dense.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const L = cum[dense.length], N = Math.round(L / DS); this.L = L; this.N = N; this.ds = L / N;
    const F = () => new Float64Array(N);
    const x = this.x = F(), z = this.z = F(), wL = this.wL = F(), wR = this.wR = F();
    let j = 0; const shift = def.line * L / L0, sIdx = [];
    for (let i = 0; i < N; i++) sIdx.push([mod(i * this.ds + shift, L), i]);
    sIdx.sort((a, b) => a[0] - b[0]);
    for (const [s, i] of sIdx) {
      while (cum[j + 1] < s) j++;
      const t = (s - cum[j]) / (cum[j + 1] - cum[j]), a = dense[j], b = dense[(j + 1) % dense.length];
      x[i] = lerp(a[0], b[0], t); z[i] = lerp(a[1], b[1], t); wR[i] = Math.max(5.3, lerp(a[2], b[2], t)); wL[i] = Math.max(5.3, lerp(a[3], b[3], t));
    }
    this.wL = blurLoop(wL, 6); this.wR = blurLoop(wR, 6);
    const tx = this.tx = F(), tz = this.tz = F(), k = F(); this.psi = F();
    for (let i = 0; i < N; i++) {
      const a = mod(i - 1, N), b = (i + 1) % N, dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz);
      tx[i] = dx / l; tz[i] = dz / l; this.psi[i] = Math.atan2(dx, dz);
    }
    for (let i = 0; i < N; i++) {
      const a = mod(i - 2, N), b = (i + 2) % N; let d = this.psi[b] - this.psi[a]; d = Math.atan2(Math.sin(d), Math.cos(d)); k[i] = d / (4 * this.ds);
    }
    this.k = blurLoop(k, 2);
    this.y = blurLoop(periodicProfile(def.elev.map(([s, h]) => [s, h]), L0, N, def.line), 10);
    const grade = F(), vk = F();
    for (let i = 0; i < N; i++) grade[i] = (this.y[(i + 1) % N] - this.y[mod(i - 1, N)]) / (2 * this.ds);
    for (let i = 0; i < N; i++) vk[i] = (grade[(i + 1) % N] - grade[mod(i - 1, N)]) / (2 * this.ds);
    this.grade = grade; this.vk = blurLoop(vk, 6);
    this.bank = blurLoop(this.k, 8).map(v => clamp(v * 1.7, -.055, .055));
    this.corners = def.corners.map(([name, s]) => ({ name, s: mod(s * L / L0 - shift, L) })).sort((a, b) => a.s - b.s);
    this.#grid();
    this.#pit();
    this.line = solveRaceline(this);
    this.#kerbs();
    this.#edges();
    this.profiles = [1, .8, .62, .46].map(g => ({ g, v: speedProfile(this, this.line, g) }));
    this.#zones();
    this.sectors = [0, L * .335, L * .67];
  }

  idx(s) { return Math.floor(mod(s, this.L) / this.ds) % this.N; }

  #grid() {
    const c = this.cell = 30, map = this.hash = new Map();
    for (let i = 0; i < this.N; i++) { const key = Math.floor(this.x[i] / c) * 73856093 ^ Math.floor(this.z[i] / c) * 19349663; let a = map.get(key); if (!a) map.set(key, a = []); a.push(i); }
  }
  /** Nearest centreline sample within ~R metres. Returns {i, d}. */
  nearest(px, pz, R = 60) {
    const c = this.cell, r = Math.ceil(R / c), cx = Math.floor(px / c), cz = Math.floor(pz / c); let best = R * R, bi = -1;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const arr = this.hash.get((cx + a) * 73856093 ^ (cz + b) * 19349663); if (!arr) continue;
      for (const i of arr) { const dx = this.x[i] - px, dz = this.z[i] - pz, q = dx * dx + dz * dz; if (q < best) { best = q; bi = i; } }
    }
    return { i: bi, d: Math.sqrt(best) };
  }

  #pit() {
    // pit lane sits on the drivers' right along the start straight on every circuit in the game
    const N = this.N, ds = this.ds;
    let back = 0, fwd = 0;
    while (back < 420 && Math.abs(this.k[mod(-Math.round((back + 20) / ds), N)]) < 1 / 170) back += 5;
    while (fwd < 480 && Math.abs(this.k[Math.round((fwd + 20) / ds)]) < 1 / 170) fwd += 5;
    back = clamp(back - 10, 150, 330); fwd = clamp(fwd - 10, 170, 330);
    this.pit = { in: -back, out: fwd, wall0: -back + 65, wall1: fwd - 75, off: 13.5, speed: 80 / 3.6, side: -1 };
    this.pit.box = t => lerp(this.pit.wall0 + 35, this.pit.wall1 - 30, (t + .5) / 11); // box position of team t
  }
  pitS(s) { return s > this.L / 2 ? s - this.L : s; }
  /** Lateral offset of the pit lane fast path at lap distance s, or null outside the pit zone. */
  pitPath(s) {
    const p = this.pit, q = this.pitS(s); if (q < p.in - 60 || q > p.out + 40) return null;
    const w = -this.wR[this.idx(s)], lane = w - p.off + 4.2;
    if (q < p.in) return w + 1.6;
    if (q < p.wall0) return lerp(w + 1.6, lane, smooth(p.in, p.wall0 - 5, q));
    if (q < p.wall1) return lane;
    return lerp(lane, w + 1.6, smooth(p.wall1 + 5, p.out, q));
  }

  #kerbs() {
    const N = this.N, kl = new Float64Array(N), kr = new Float64Array(N), n = this.line.n;
    for (let i = 0; i < N; i++) {
      const cur = Math.abs(this.line.k[i]);
      if (cur > 1 / 420 || Math.abs(this.k[i]) > 1 / 300) {
        if (this.wL[i] - n[i] < 2.3) kl[i] = 1; if (this.wR[i] + n[i] < 2.3) kr[i] = 1;
      }
      if (Math.abs(this.k[i]) > 1 / 75) (this.k[i] > 0 ? kl : kr)[i] = 1; // tight apex
    }
    const grow = a => { const o = new Float64Array(N); for (let i = 0; i < N; i++) for (let j = -5; j <= 5; j++) if (a[mod(i + j, N)]) o[i] = 1; return blurLoop(o, 1.6); };
    this.kerbL = grow(kl); this.kerbR = grow(kr);
    for (let i = 0; i < N; i++) { const q = this.pitS(i * this.ds); if (q > this.pit.in - 5 && q < this.pit.out + 5) this.kerbR[i] = 0; }
  }

  #edges() {
    const N = this.N, d = this.def, ds = this.ds;
    // 1. wanted barrier distance from road edge: wide on the outside of fast corners
    const wantL = new Float64Array(N).fill(d.straightWall), wantR = new Float64Array(N).fill(d.straightWall);
    const outL = new Float64Array(N), outR = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const c = this.k[i]; if (Math.abs(c) < 1 / 260) continue;
      const sev = smooth(1 / 260, 1 / 60, Math.abs(c)), out = c > 0 ? outR : outL;
      for (let j = -10; j < 34; j++) { const q = mod(i + j, N); out[q] = Math.max(out[q], (.45 + .55 * sev) * (j < 0 ? 1 + j / 14 : 1 - Math.max(0, j - 16) / 26)); }
    }
    const bl = blurLoop(outL, 5), br = blurLoop(outR, 5), wide = d.cornerWall;
    for (let i = 0; i < N; i++) { wantL[i] = lerp(d.straightWall, wide, bl[i]); wantR[i] = lerp(d.straightWall, wide, br[i]); }
    // 2. shrink until the corridor does not reach over a neighbouring piece of track or fold inside a hairpin
    const limit = (sgn, w, extra) => {
      const o = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const lx = this.tz[i] * sgn, lz = -this.tx[i] * sgn; let D = w[i] + extra[i];
        for (; D > w[i] + 2.4; D -= 1.5) {
          const q = this.nearest(this.x[i] + lx * D, this.z[i] + lz * D, D + 5); if (q.d > D - .6) break;
        }
        o[i] = Math.max(D, w[i] + 2.2);
      }
      const mn = new Float64Array(N); for (let i = 0; i < N; i++) { let v = 1e9; for (let j = -4; j <= 4; j++) v = Math.min(v, o[mod(i + j, N)]); mn[i] = v; }
      return blurLoop(mn, 2.2);
    };
    this.barL = limit(1, this.wL, wantL); this.barR = limit(-1, this.wR, wantR);
    // 3. pit wall and paddock override on the right of the start straight
    const p = this.pit; this.outR = Float64Array.from(this.barR, v => v + .6); this.outL = Float64Array.from(this.barL, v => v + .6);
    for (let i = 0; i < N; i++) {
      const q = this.pitS(i * ds), w = this.wR[i];
      if (q > p.wall0 && q < p.wall1) { this.barR[i] = w + 3.4; this.outR[i] = w + p.off + 5.5; }
      else if (q > p.in - 12 && q < p.out + 12) {
        const f = q <= p.wall0 ? smooth(p.in - 12, p.in + 40, q) : 1 - smooth(p.out - 40, p.out + 12, q);
        this.outR[i] = lerp(this.outR[i], w + p.off + 5.5, f); this.barR[i] = lerp(this.barR[i], w + p.off + 4, f);
      }
      if (q > -260 && q < 320) this.barL[i] = Math.min(this.barL[i], this.wL[i] + 7);
    }
    // 4. no sudden steps: barriers close in gradually, except at the ends of the pit wall
    const step = ds * .6, inPitZone = i => { const q = this.pitS(i * ds); return q > p.in - 30 && q < p.out + 30; }; for (let k = -N; k < N; k++) for (const [B, a, b] of [[this.barL, mod(k, N), mod(k - 1, N)], [this.barL, mod(-k, N), mod(-k + 1, N)], [this.barR, mod(k, N), mod(k - 1, N)], [this.barR, mod(-k, N), mod(-k + 1, N)]]) if (B === this.barL || !inPitZone(a)) B[a] = Math.min(B[a], B[b] + step);
    for (let i = 0; i < N; i++) { this.outL[i] = this.barL[i] + .6; if (!inPitZone(i)) this.outR[i] = this.barR[i] + .6; }
    // 4. skirt limit beyond the barrier (embankment towards open terrain)
    const sk = (sgn, out) => {
      const o = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const lx = this.tz[i] * sgn, lz = -this.tx[i] * sgn; let D = out[i] + 26;
        for (; D > out[i] + .5; D -= 2) { const q = this.nearest(this.x[i] + lx * D, this.z[i] + lz * D, D + 5); if (q.d > D - 1) break; }
        o[i] = D;
      }
      return blurLoop(o, 2).map((v, i) => Math.max(out[i] + .3, Math.min(v, o[i] + 1)));
    };
    this.skL = sk(1, this.outL); this.skR = sk(-1, this.outR);
    // 5. run-off type per side
    const typ = (bar, w, b, seed) => {
      const t = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        const s = i * ds, big = b[i] > .22, n = noise2(s / 310 + seed, seed * 3.1);
        t[i] = !big ? SURF.GRASS : d.runoff === 'gravel' ? SURF.GRAVEL : d.runoff === 'tarmac' ? (n > .66 && d.id !== 'sakhir' ? SURF.GRAVEL : SURF.TARMAC) : (n > .48 ? SURF.GRAVEL : SURF.TARMAC);
        if (d.env === 'desert' && !big) t[i] = SURF.GRASS;
      }
      return t;
    };
    this.runL = typ(this.barL, this.wL, bl, 3.3); this.runR = typ(this.barR, this.wR, br, 8.1);
    for (let i = 0; i < N; i++) { const q = this.pitS(i * ds); if (q > p.in - 14 && q < p.out + 14) this.runR[i] = SURF.PIT; }
  }

  #zones() {
    // straight-mode zones: long flat-out stretches of the dry profile
    const N = this.N, v = this.profiles[0].v, z = [], full = i => Math.abs(this.line.k[i]) < 1 / 600 && v[(i + 24) % N] >= v[i] - .8 && v[i] > 44;
    let i0 = 0; while (i0 < N && full(i0)) i0++;
    for (let a = i0; a < i0 + N;) {
      if (!full(a % N)) { a++; continue; }
      let b = a, gap = 0; while (b < i0 + N && gap < 8) { gap = full(b % N) ? 0 : gap + 1; b++; }
      b -= gap; const len = (b - a) * this.ds; if (len > 330) z.push({ s0: mod(a * this.ds, this.L), len: len - 20 }); a = b + 1;
    }
    this.zones = z; this.inZone = new Uint8Array(N);
    for (const q of z) for (let d = 0; d < q.len; d += this.ds) this.inZone[this.idx(q.s0 + d)] = 1;
  }

  /** Height profile across the corridor. d: lateral offset, + is left. */
  height(i, d) {
    const left = d >= 0, w = left ? this.wL[i] : this.wR[i], e = Math.abs(d) - w, b = this.bank[i];
    if (e <= 0) return this.y[i] - b * d;
    const sgn = left ? 1 : -1, slope = -b * sgn;
    let y = this.y[i] + slope * (w + Math.min(e, 3));
    if (e > 3) y += (e - 3) * -.012;
    const kb = left ? this.kerbL[i] : this.kerbR[i];
    if (kb > .05 && e < KERB_W + .35) y += kb * .055 * (e < .35 ? e / .35 : e < KERB_W ? 1 : 1 - (e - KERB_W) / .35);
    return y;
  }
  surface(i, d) {
    const left = d >= 0, e = Math.abs(d) - (left ? this.wL[i] : this.wR[i]);
    if (e <= .05) return SURF.ROAD;
    if ((left ? this.kerbL : this.kerbR)[i] > .3 && e < KERB_W + .1) return SURF.KERB;
    const t = (left ? this.runL : this.runR)[i];
    if (t === SURF.GRAVEL && e < 3.2) return SURF.TARMAC;
    return t;
  }

  /** Project a world position. `hint` is the previous sample index (or -1). Writes into out. */
  project(px, pz, hint, out) {
    const { x, z, N } = this; let i = hint;
    if (i < 0) { const q = this.nearest(px, pz, 400); i = q.i < 0 ? 0 : q.i; }
    let best = (x[i] - px) ** 2 + (z[i] - pz) ** 2;
    for (let dir = 1; dir >= -1; dir -= 2) for (let n = 0; n < 60; n++) {
      const j = mod(i + dir, N), q = (x[j] - px) ** 2 + (z[j] - pz) ** 2; if (q >= best) break; best = q; i = j;
    }
    let f = (px - x[i]) * this.tx[i] + (pz - z[i]) * this.tz[i];
    let a = i; if (f < 0) { a = mod(i - 1, N); f += this.ds; }
    const b = (a + 1) % N, t = clamp(f / this.ds);
    const cx = lerp(x[a], x[b], t), cz = lerp(z[a], z[b], t); let ux = lerp(this.tx[a], this.tx[b], t), uz = lerp(this.tz[a], this.tz[b], t);
    const l = Math.hypot(ux, uz); ux /= l; uz /= l;
    out.i = i; out.a = a; out.b = b; out.t = t; out.s = mod((a + t) * this.ds, this.L); out.tx = ux; out.tz = uz;
    out.d = (px - cx) * uz - (pz - cz) * ux; out.k = lerp(this.k[a], this.k[b], t);
    return out;
  }
  heightP(p, d) { return lerp(this.height(p.a, d), this.height(p.b, d), p.t); }
  /** World position at lap distance s and lateral offset d. */
  point(s, d = 0, out = {}) {
    const f = mod(s, this.L) / this.ds, a = Math.floor(f) % this.N, b = (a + 1) % this.N, t = f - Math.floor(f);
    let ux = lerp(this.tx[a], this.tx[b], t), uz = lerp(this.tz[a], this.tz[b], t); const l = Math.hypot(ux, uz); ux /= l; uz /= l;
    out.x = lerp(this.x[a], this.x[b], t) + uz * d; out.z = lerp(this.z[a], this.z[b], t) - ux * d;
    out.y = lerp(this.height(a, d), this.height(b, d), t); out.tx = ux; out.tz = uz; out.psi = Math.atan2(ux, uz); out.i = a; return out;
  }
  at(arr, s) { const f = mod(s, this.L) / this.ds, a = Math.floor(f) % this.N; return lerp(arr[a], arr[(a + 1) % this.N], f - Math.floor(f)); }
}
