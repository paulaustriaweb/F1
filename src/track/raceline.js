import { clamp, mod, blurLoop, lerp } from '../core/util.js';

const rinv = (ax, az, bx, bz, cx, cz) => {
  const x1 = cx - bx, z1 = cz - bz, x2 = ax - bx, z2 = az - bz, x3 = cx - ax, z3 = cz - az;
  const det = x1 * z2 - x2 * z1, n = Math.sqrt((x1 * x1 + z1 * z1) * (x2 * x2 + z2 * z2) * (x3 * x3 + z3 * z3)); return n > 0 ? 2 * det / n : 0;
};

/** Minimum-curvature-style path: coarse-to-fine curvature averaging (after Rémi Coulom's K1999 method). */
export function solveRaceline(T) {
  const N = T.N, lane = new Float64Array(N), X = new Float64Array(N), Z = new Float64Array(N), lx = new Float64Array(N), lz = new Float64Array(N), W = new Float64Array(N);
  const EXT = 1.35, INT = 1.05;
  for (let i = 0; i < N; i++) { lx[i] = T.tz[i]; lz[i] = -T.tx[i]; W[i] = T.wL[i] + T.wR[i]; lane[i] = T.wR[i] / W[i]; }
  // lane: 0 = right edge, 1 = left edge
  const upd = i => { const d = lane[i] * W[i] - T.wR[i]; X[i] = T.x[i] + lx[i] * d; Z[i] = T.z[i] + lz[i] * d; };
  for (let i = 0; i < N; i++) upd(i);
  const adjust = (p, i, n, target, sec) => {
    const old = lane[i], dx = X[n] - X[p], dz = Z[n] - Z[p];
    const rx = T.x[i] - lx[i] * T.wR[i], rz = T.z[i] - lz[i] * T.wR[i], wx = lx[i] * W[i], wz = lz[i] * W[i];
    const den = dz * wx - dx * wz; if (Math.abs(den) < 1e-9) return;
    let L = clamp((dx * (rz - Z[p]) - dz * (rx - X[p])) / den, -.2, 1.2); lane[i] = L; upd(i);
    const e = 1e-4, dr = rinv(X[p], Z[p], X[i] + e * wx, Z[i] + e * wz, X[n], Z[n]);
    if (Math.abs(dr) > 1e-9) {
      L += e / dr * target;
      const ext = Math.min(.5, (EXT + sec) / W[i]), int = Math.min(.5, (INT + sec) / W[i]);
      // `left` corner when target bends towards +lane
      const leftTurn = e / dr * target < 0; const lo = leftTurn ? ext : int, hi = 1 - (leftTurn ? int : ext);
      if (L < lo) L = old < lo && leftTurn ? Math.max(old, L) : lo;
      if (L > hi) L = 1 - old < 1 - hi && !leftTurn ? Math.min(old, L) : hi;
    }
    lane[i] = L; upd(i);
  };
  for (let step = 128; (step >>= 1) > 0;) {
    const last = Math.floor((N - step) / step) * step, idx = []; for (let i = 0; i <= last; i += step) idx.push(i); const m = idx.length;
    for (let it = Math.floor(90 * Math.sqrt(step)); --it >= 0;) for (let q = 0; q < m; q++) {
      const pp = idx[mod(q - 2, m)], p = idx[mod(q - 1, m)], i = idx[q], n = idx[(q + 1) % m], nn = idx[(q + 2) % m];
      const r0 = rinv(X[pp], Z[pp], X[p], Z[p], X[i], Z[i]), r1 = rinv(X[i], Z[i], X[n], Z[n], X[nn], Z[nn]);
      const lp = Math.hypot(X[i] - X[p], Z[i] - Z[p]), ln = Math.hypot(X[i] - X[n], Z[i] - Z[n]);
      adjust(p, i, n, (ln * r0 + lp * r1) / (ln + lp), lp * ln / 800);
    }
    if (step > 1) for (let q = 0; q < m; q++) { // interpolate the points in between
      const pp = idx[mod(q - 1, m)], p = idx[q], n = idx[(q + 1) % m], nn = idx[(q + 2) % m], len = mod(n - p, N) || step;
      const r0 = rinv(X[pp], Z[pp], X[p], Z[p], X[n], Z[n]), r1 = rinv(X[p], Z[p], X[n], Z[n], X[nn], Z[nn]);
      for (let k = len; --k > 0;) { const f = k / len; adjust(p, (p + k) % N, n, f * r1 + (1 - f) * r0, 0); }
    }
  }
  let n = new Float64Array(N); for (let i = 0; i < N; i++) n[i] = lane[i] * W[i] - T.wR[i];
  n = blurLoop(n, 3);
  for (let i = 0; i < N; i++) n[i] = clamp(n[i], -T.wR[i] + .95, T.wL[i] - .95);
  return finish(T, n);
}

export function finish(T, n) {
  const N = T.N, X = new Float64Array(N), Z = new Float64Array(N), psi = new Float64Array(N), ds = new Float64Array(N); let k = new Float64Array(N);
  for (let i = 0; i < N; i++) { X[i] = T.x[i] + T.tz[i] * n[i]; Z[i] = T.z[i] - T.tx[i] * n[i]; }
  for (let i = 0; i < N; i++) { const a = mod(i - 1, N), b = (i + 1) % N; psi[i] = Math.atan2(X[b] - X[a], Z[b] - Z[a]); ds[i] = Math.hypot(X[b] - X[i], Z[b] - Z[i]); }
  for (let i = 0; i < N; i++) { const a = mod(i - 2, N), b = (i + 2) % N; let d = psi[b] - psi[a]; d = Math.atan2(Math.sin(d), Math.cos(d)); k[i] = d / (ds[a] + ds[mod(i - 1, N)] + ds[i] + ds[(i + 1) % N]); }
  k = blurLoop(k, 2.2);
  return { n, x: X, z: Z, psi, k, ds };
}

export const AERO = { cla: 4.35, cda: 1.18, claX: 2.5, cdaX: .80 };
const G = 9.81, RHO = 1.2;
/** Forward/backward pass speed profile. g scales tyre grip. */
export function speedProfile(T, line, g, M = 800) {
  const N = T.N, v = new Float64Array(N), mu = 1.62 * g, muL = 1.5 * g, VMAX = 96;
  for (let i = 0; i < N; i++) {
    const k = Math.abs(line.k[i]), down = mu * (.5 * RHO * AERO.cla / M + T.vk[i]), bank = T.bank[i] * Math.sign(line.k[i]) * G;
    const den = k - down; v[i] = den > 1e-6 ? Math.min(VMAX, Math.sqrt((mu * G + bank) / den)) : VMAX;
  }
  const lat = i => v[i] * v[i] * Math.abs(line.k[i]);
  for (let pass = 0; pass < 2; pass++) {
    for (let q = 2 * N; q-- > 0;) { // braking
      const i = q % N, n = (i + 1) % N, vn = v[n], q2 = .5 * RHO * vn * vn, grip = muL * (G + q2 * AERO.cla / M + T.vk[i] * vn * vn), used = clamp(vn * vn * Math.abs(line.k[n]) / Math.max(grip * 1.05, 1), 0, .98);
      const a = grip * Math.sqrt(1 - used * used) * .86 + q2 * AERO.cda / M + G * T.grade[i]; v[i] = Math.min(v[i], Math.sqrt(vn * vn + 2 * Math.max(a, 1) * line.ds[i]));
    }
    for (let q = 0; q < 2 * N; q++) { // traction and power
      const i = q % N, n = (i + 1) % N, vi = v[i], q2 = .5 * RHO * vi * vi, grip = muL * .60 * (G + q2 * AERO.cla / M), used = clamp(lat(i) / Math.max(1.05 * mu * (G + q2 * AERO.cla / M), 1), 0, .985);
      const pw = 600e3 / Math.max(vi, 12) / M, a = Math.min(grip * Math.sqrt(1 - used * used), pw) - q2 * (T.inZone && T.inZone[i] ? AERO.cdaX : 1.0) / M - G * T.grade[i] - .12;
      v[n] = Math.min(v[n], Math.sqrt(Math.max(9, vi * vi + 2 * a * line.ds[i])));
    }
  }
  return v;
}
export const lapTime = (line, v) => { let t = 0; for (let i = 0; i < v.length; i++) t += line.ds[i] / ((v[i] + v[(i + 1) % v.length]) / 2); return t; };
