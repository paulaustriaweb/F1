import * as THREE from 'three';
import { patch } from './gfx.js'; import { lerp, clamp, smooth, DEG } from '../core/util.js';

// Livery atlas regions in canvas space [x0, y0, x1, y1] (0..1, y down)
const R = { hullL: [0, 0, 1, .2], hullR: [0, .2, 1, .4], podL: [0, .4, .5, .62], podR: [.5, .4, 1, .62], covL: [0, .62, .5, .8], covR: [.5, .62, 1, .8], fw: [0, .8, .5, .9], rw: [.5, .8, 1, .9], epL: [0, .9, .16, 1], epR: [.16, .9, .32, 1], helm: [.32, .9, .64, 1], sw: [.64, .9, 1, 1] };
const SW = { p: 0, s: 1, a: 2, k: 3, w: 4 }; // swatches
const swUV = i => { const r = R.sw; return [lerp(r[0], r[2], (i + .5) / 5), 1 - (r[1] + r[3]) / 2]; };
const reg = (r, x, y) => [lerp(r[0], r[2], clamp(x, .004, .996)), 1 - lerp(r[1], r[3], clamp(y, .01, .99))];
// material modes: rough, metal, mode (0 tint, 1 livery, 2 carbon, 3 rain light, 4 display glow)
const M = { paint: [.3, .1, 1], carbon: [.46, 0, 2], dark: [.75, 0, 0], metal: [.32, .9, 0], matte: [.6, .1, 0], light: [.4, 0, 3], glass: [.08, .4, 0] };

class Geo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.m = []; this.f = []; this.i = []; this.flap = 0; this.count = 0; }
  vert(p, n, uv, c, m) { this.p.push(...p); this.n.push(...n); this.uv.push(...uv); this.c.push(...c); this.m.push(...m); this.f.push(this.flap); return this.count++; }
  /** Grid of points P[r][c]; normals from central differences. uv(r,c) -> [u,v]. wrap: columns are periodic. */
  grid(P, { uv, col = [1, 1, 1], mat = M.carbon, wrap = false, flip = false, colFn, matFn, split = -1 }) {
    const nr = P.length, nc = P[0].length, N = [];
    for (let r = 0; r < nr; r++) { N.push([]); for (let c = 0; c < nc; c++) {
      const a = P[Math.max(r - 1, 0)][c], b = P[Math.min(r + 1, nr - 1)][c], d = P[r][wrap ? (c - 1 + nc) % nc : Math.max(c - 1, 0)], e = P[r][wrap ? (c + 1) % nc : Math.min(c + 1, nc - 1)];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [e[0] - d[0], e[1] - d[1], e[2] - d[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n), s = flip ? -1 : 1; N[r].push(l < 1e-9 ? [0, r ? -1 : 1, 0] : n.map(q => q / l * s)); } }
    const cols = []; for (let c = 0; c < nc; c++) { cols.push([c, 0]); if (c === split) cols.push([c, 1]); } if (wrap) cols.push([0, 2]);
    const id = P.map((row, r) => cols.map(([c, side], k) => this.vert(row[c], N[r][c], uv ? uv(r, c, side, k) : [0, 0], colFn ? colFn(r, c) : col, matFn ? matFn(r, c) : mat)));
    for (let r = 0; r < nr - 1; r++) for (let k = 0; k < cols.length - 1; k++) { if (cols[k][0] === cols[k + 1][0]) continue; const a = id[r][k], b = id[r][k + 1], c = id[r + 1][k], d = id[r + 1][k + 1]; flip ? this.i.push(a, b, c, b, d, c) : this.i.push(a, c, b, b, c, d); }
    return this;
  }
  tube(pts, rad, { seg = 8, col = [.03, .03, .032], mat = M.carbon, sx = 1, sy = 1, uv, closed = false, n = 24 } = {}) {
    const cv = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed, 'catmullrom', .5), P = []; const T = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), O = new THREE.Vector3();
    if (pts.length === 2) n = 1; for (let i = 0; i <= n; i++) { cv.getPointAt(i / n, O); cv.getTangentAt(i / n, T); U.set(0, 1, 0); if (Math.abs(T.y) > .93) U.set(0, 0, 1); V.crossVectors(T, U).normalize(); U.crossVectors(V, T).normalize(); const row = [], rr = typeof rad === 'function' ? rad(i / n) : rad; for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2, c = Math.cos(a) * rr * sx, s = Math.sin(a) * rr * sy; row.push([O.x + V.x * c + U.x * s, O.y + V.y * c + U.y * s, O.z + V.z * c + U.z * s]); } P.push(row); }
    return this.grid(P, { col, mat, wrap: true, uv: uv && (() => uv), flip: false });
  }
  box(x, y, z, sx, sy, sz, { col = [.03, .03, .03], mat = M.dark, uv = [0, 0], rot } = {}) {
    const g = new THREE.BoxGeometry(sx, sy, sz); if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]); const b = this.count, P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) this.vert([P.getX(i) + x, P.getY(i) + y, P.getZ(i) + z], [N.getX(i), N.getY(i), N.getZ(i)], uv, col, mat); for (const i of g.index.array) this.i.push(b + i); return this;
  }
  /** Extruded polygon plate. pts: [[a,b],...] ccw, map(a,b,side)->xyz */
  plate(pts, map, { col, mat = M.carbon, uvf }) {
    if (!col && mat === M.paint) col = [1, 1, 1];
    const sh = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), []); for (const side of [0, 1]) { const b = this.count, P = pts.map(p => map(p[0], p[1], side)); const A = P[sh[0][0]], B = P[sh[0][1]], C = P[sh[0][2]]; const n = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]).cross(new THREE.Vector3(C[0] - A[0], C[1] - A[1], C[2] - A[2])).normalize(); if (side) n.negate(); P.forEach((p, i) => this.vert(p, [n.x, n.y, n.z], uvf ? uvf(pts[i][0], pts[i][1], side) : [0, 0], col || [.03, .03, .03], mat)); for (const t of sh) this.i.push(...(side ? [b + t[0], b + t[2], b + t[1]] : [b + t[0], b + t[1], b + t[2]])); }
    const n = pts.length; for (let i = 0; i < n; i++) { const a = pts[i], c = pts[(i + 1) % n], p = [map(...a, 0), map(...c, 0), map(...a, 1), map(...c, 1)]; const nn = new THREE.Vector3(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]).cross(new THREE.Vector3(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2])).normalize(); const b = this.count; for (const q of p) this.vert(q, [-nn.x, -nn.y, -nn.z], uvf ? uvf(a[0], a[1], 0) : [0, 0], col || [.03, .03, .03], mat); this.i.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); } return this;
  }
  build() { const g = new THREE.BufferGeometry(); const f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.uv, 2); f('color', this.c, 3); f('aMat', this.m, 3); f('aFlap', this.f, 1); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}

/** Interpolate table rows [z, ...params] with Catmull-Rom. */
function table(rows) { return z => { let i = 0; while (i < rows.length - 2 && z < rows[i + 1][0]) i++; const a = rows[Math.max(i - 1, 0)], b = rows[i], c = rows[i + 1], d = rows[Math.min(i + 2, rows.length - 1)], t = clamp((b[0] - z) / (b[0] - c[0])); return b.map((_, k) => { if (!k) return z; const h = b[0] - c[0], m1 = (c[k] - a[k]) / Math.max(a[0] - c[0], 1e-6) * h, m2 = (d[k] - b[k]) / Math.max(b[0] - d[0], 1e-6) * h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c[k] + (t3 - t2) * m2; }); }; }
const zs = (a, b, n, extra = []) => { const s = new Set(extra); for (let i = 0; i <= n; i++) s.add(+lerp(a, b, i / n).toFixed(4)); return [...s].sort((x, y) => y - x); };
const pw = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

//            z     halfW  yBot  yTop  yMid  nTop nBot
const HULL = table([[2.62, .012, .236, .250, .5, 2, 2], [2.585, .062, .2, .285, .5, 2.2, 2.2], [2.45, .1, .182, .325, .5, 2.6, 2.4], [2.1, .124, .178, .392, .52, 2.9, 2.8], [1.7, .150, .17, .462, .55, 3.2, 3], [1.35, .188, .15, .528, .58, 3.4, 3], [1, .235, .12, .588, .6, 3.4, 3], [.7, .282, .1, .628, .62, 3.2, 3], [.42, .32, .085, .648, .64, 3, 3], [0, .345, .075, .66, .66, 3, 3], [-.32, .345, .075, .672, .66, 2.8, 3], [-.62, .35, .075, .655, .6, 2.4, 3], [-1, .325, .08, .59, .55, 2.2, 3], [-1.4, .25, .095, .51, .5, 2.1, 3], [-1.8, .165, .13, .44, .5, 2.2, 2.6], [-2.15, .11, .18, .395, .5, 2.4, 2.4], [-2.4, .07, .235, .36, .5, 2.4, 2.4]]);
//            z    inner  outer  yBot  yTop  under nn
const POD = table([[.70, .30, .800, .335, .598, .06, 4.2], [.66, .28, .826, .318, .612, .10, 4], [.45, .26, .845, .262, .62, .18, 3.6], [.1, .25, .848, .185, .608, .23, 3.4], [-.35, .24, .82, .128, .568, .21, 3], [-.8, .2, .735, .098, .49, .15, 2.7], [-1.2, .15, .585, .086, .4, .08, 2.5], [-1.55, .1, .40, .088, .315, .03, 2.4], [-1.85, .06, .265, .1, .25, 0, 2.4]]);
//              z     halfW yBot yTop nTop
const COVER = table([[-.40, .118, .60, .955, 2.6], [-.44, .132, .58, .972, 2.6], [-.62, .137, .54, .965, 2.3], [-.95, .125, .48, .905, 1.9], [-1.3, .1, .42, .795, 1.6], [-1.65, .072, .38, .668, 1.5], [-1.95, .045, .36, .555, 1.6], [-2.15, .025, .35, .48, 2]]);

function hull(g, hi) {
  const m = hi ? 15 : 7, Z = zs(2.62, -2.4, hi ? 44 : 20, [2.585, 2.53]); const P = Z.map(z => {
    const [, w, yb, yt, ym, nt, nb] = HULL(z), yw = lerp(yb, yt, ym), row = []; // cockpit opening: ellipse in plan
    const cz = .13, cr = .475, q = (z - cz) / cr, op = Math.abs(q) < 1 ? Math.pow(1 - Math.pow(Math.abs(q), 2.6), 1 / 2.6) : 0, rim = .222 * op * (z > cz ? 1 - .18 * q : 1), half = [];
    for (let k = 0; k <= m; k++) { const a = lerp(-Math.PI / 2, Math.PI / 2, k / m), c = Math.max(0, Math.cos(a)), s = Math.sin(a); let x = w * Math.pow(c, 2 / (s > 0 ? nt : nb)), y = s > 0 ? yw + (yt - yw) * Math.pow(s, 2 / nt) : yw - (yw - yb) * Math.pow(-s, 2 / nb); half.push([x, y]); }
    if (rim > .004) { // remap the top part of the ring into lip + inner wall
      const kTop = Math.round(m * .73); const yl = yt + .012; for (let k = Math.round(m * .5); k <= kTop; k++) { const t = (k - m * .5) / (kTop - m * .5); const e = half[Math.round(m * .5)]; const a = t * Math.PI / 2; half[k] = [lerp(rim, w, Math.pow(Math.cos(a), .75)), lerp(e[1], yl, Math.pow(Math.sin(a), .75))]; }
      for (let k = kTop + 1; k <= m; k++) { const t = (k - kTop) / (m - kTop); half[k] = t < .72 ? [rim * lerp(.985, .86, t / .72), lerp(yl, .27, t / .72)] : [rim * .86 * (1 - (t - .72) / .28), .25]; }
    }
    for (let k = 0; k <= m; k++) row.push([half[k][0], half[k][1], z]); for (let k = m - 1; k > 0; k--) row.push([-half[k][0], half[k][1], z]); return row;
  });
  const kT = Math.round(m * .73), inside = (r, c) => { const k = c <= m ? c : 2 * m - c, z = Z[r]; return k > kT && z < .6 && z > -.35; };
  g.grid(P, { wrap: true, split: m, mat: M.paint, uv: (r, c, side, k) => { const L = k <= m, t = (c <= m ? c : 2 * m - c) / m; const zz = (2.62 - Z[r]) / 5.02; return L ? reg(R.hullL, zz, 1 - t) : reg(R.hullR, 1 - zz, 1 - t); }, matFn: (r, c) => inside(r, c) ? M.dark : M.paint, colFn: (r, c) => inside(r, c) ? [.012, .012, .013] : [1, 1, 1] });
}
function pod(g, hi, s) {
  const m = hi ? 22 : 12, Z = zs(.7, -1.85, hi ? 22 : 11, [.66]); const P = Z.map(z => { const [, xi, xo, yb, yt, un, nn] = POD(z), cx = (xi + xo) / 2, w = (xo - xi) / 2, cy = (yb + yt) / 2, h = (yt - yb) / 2, row = []; for (let k = 0; k < m; k++) { const a = -Math.PI / 2 + k / m * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), y = cy + h * pw(sn, 2 / nn), f = Math.pow(clamp((yt - .10 - y) / (yt - .1 - yb)), 1.3), out = clamp((c + 1) / 2); row.push([s * (cx + w * pw(c, 2 / nn) - un * f * out), y, z]); } return row; });
  const rr = s > 0 ? R.podL : R.podR; g.grid(P, { wrap: true, flip: s < 0, mat: M.paint, uv: (r, c, side) => { const t = (side === 2 ? m : c) / m, zz = (.7 - Z[r]) / 2.55; const v = t < .5 ? 1 - t / .5 : (t - .5) / .5 * .6; return reg(rr, s > 0 ? zz : 1 - zz, v); } });
  // inlet: lip inside surface going into a dark duct
  const lip = P[0], cx = s * .565, cy = .47, sc = (k, dz, e) => lip.map(p => [cx + (p[0] - cx) * k, cy + (p[1] - cy) * e, .7 + dz]); g.grid([lip, sc(.95, .004, .9), sc(.92, -.03, .85), sc(.8, -.25, .7), sc(.02, -.3, .02)], { wrap: true, flip: s > 0, mat: M.dark, colFn: r => r < 2 ? [.02, .02, .022] : [.004, .004, .005] });
}
function cover(g, hi) {
  const m = hi ? 9 : 5, Z = zs(-.4, -2.15, hi ? 18 : 9, [-.44]); const P = Z.map(z => { const [, w, yb, yt, nt] = COVER(z), row = [], h = []; for (let k = 0; k <= m; k++) { const a = k / m * Math.PI / 2; h.push([w * Math.pow(Math.max(0, Math.cos(a)), 2 / nt) + (k === 0 ? .02 : 0), yb + (yt - yb) * Math.pow(Math.sin(a), 2 / Math.max(nt, 2))]); } for (let k = 0; k <= m; k++) row.push([h[k][0], h[k][1], z]); for (let k = m - 1; k >= 0; k--) row.push([-h[k][0], h[k][1], z]); return row; });
  g.grid(P, { split: m, mat: M.paint, uv: (r, c, side, k) => { const L = k <= m, t = (c <= m ? c : 2 * m - c) / m, zz = (-.4 - Z[r]) / 1.75; return L ? reg(R.covL, zz, 1 - t) : reg(R.covR, 1 - zz, 1 - t); } });
  // air intake
  const n = hi ? 20 : 10, ring = (k, z, dy = 0) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [Math.cos(a) * .112 * k, .845 + dy + Math.sin(a) * .102 * k * (Math.sin(a) < 0 ? 1.15 : 1), z]; }); g.grid([ring(1.02, -.405), ring(1, -.372), ring(.9, -.366), ring(.84, -.40), ring(.7, -.62), ring(.01, -.66)], { wrap: true, flip: true, colFn: r => r < 3 ? [1, 1, 1] : [.004, .004, .005], matFn: r => r < 3 ? M.paint : M.dark, uv: () => swUV(SW.k) });
  // shark fin
  g.plate([[-1.02, .80], [-1.5, .62], [-2.02, .47], [-2.12, .50], [-2.1, .70], [-1.75, .80], [-1.3, .875]], (z, y, side) => [side ? -.004 : .004, y, z], { mat: M.paint, uvf: (z, y, side) => side ? reg(R.covR, 1 - (-.4 - z) / 1.75, .12) : reg(R.covL, (-.4 - z) / 1.75, .12) });
}

/** Cambered wing element swept along x. sec(x) -> {y, z, chord, ang, th} leading edge position. */
function wing(g, xs, sec, { hi, mat = M.carbon, col = mat === M.paint ? [1, 1, 1] : [.028, .028, .03], uvf, flap = 0, camber = .11 }) {
  const n = hi ? 10 : 5, prof = []; for (let k = 0; k <= n; k++) { const t = k / n, x = .5 - .5 * Math.cos(t * Math.PI); prof.push([x, 1]); } for (let k = n - 1; k > 0; k--) { const t = k / n, x = .5 - .5 * Math.cos(t * Math.PI); prof.push([x, -1]); }
  g.flap = flap; const P = xs.map(x => { const q = sec(x); return prof.map(([c, s]) => { const th = q.th * q.chord * 2.6 * (.2969 * Math.sqrt(c) - .126 * c - .3516 * c * c + .2843 * c ** 3 - .1036 * c ** 4) + .0016, cb = -camber * q.chord * 4 * c * (1 - c), yy = cb + s * th, xx = c * q.chord, ca = Math.cos(q.ang), sa = Math.sin(q.ang); return [x, q.y + xx * sa + yy * ca, q.z - xx * ca + yy * sa]; }); });
  g.grid(P, { wrap: true, mat, col, flip: false, uv: uvf && ((r, c) => uvf(xs[r], prof[c][0], prof[c][1])) });
  // end caps
  for (const r of [0, P.length - 1]) { const row = P[r], b = g.count, nx = r ? 1 : -1; row.forEach(p => g.vert(p, [nx * Math.sign(xs[P.length - 1] - xs[0]), 0, 0], uvf ? uvf(xs[r], .5, 1) : [0, 0], col, mat)); for (let k = 1; k < row.length - 1; k++) nx * Math.sign(xs[P.length - 1] - xs[0]) > 0 ? g.i.push(b, b + k + 1, b + k) : g.i.push(b, b + k, b + k + 1); } g.flap = 0;
}
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

export const FLAP = { front: { y: .175, z: 2.33 }, rear: { y: .905, z: -2.42 } };
function frontWing(g, hi) {
  const n = hi ? 26 : 12, sw = x => Math.pow(Math.abs(x) / .93, 1.6), mainU = (x, c, s) => reg(R.fw, .5 + x / 1.9, s > 0 ? c : 1 - c);
  wing(g, span(-.93, .93, n), x => ({ y: .098 + .035 * Math.exp(-((x / .2) ** 2)) + .012 * sw(x), z: 2.66 - .27 * sw(x), chord: .235, ang: .06, th: .085 }), { hi, mat: M.carbon });
  for (const s of [1, -1]) {
    const X = s > 0 ? span(.115, .925, hi ? 14 : 7) : span(-.925, -.115, hi ? 14 : 7), k = x => Math.pow(clamp((Math.abs(x) - .115) / .81), .8);
    wing(g, X, x => ({ y: .142 + .012 * sw(x) + .01 * (1 - k(x)), z: 2.448 - .25 * sw(x), chord: .15 - .02 * k(x), ang: .36 - .08 * k(x), th: .075 }), { hi, flap: 1, mat: M.paint, uvf: mainU });
    wing(g, X, x => ({ y: .206 + .006 * sw(x) + .012 * (1 - k(x)), z: 2.318 - .235 * sw(x), chord: .14 - .035 * k(x), ang: .62 - .16 * k(x), th: .07 }), { hi, flap: 1, mat: M.paint, uvf: mainU });
    // endplate with rolled footplate
    g.plate([[2.52, .06], [2.02, .055], [1.985, .16], [2.02, .30], [2.15, .315], [2.40, .20], [2.52, .11]], (z, y, side) => [s * (.932 + .018 * smooth(.1, .3, y) + (side ? .007 : 0) * s), y, z], { mat: M.paint, uvf: (z, y) => reg(s > 0 ? R.epL : R.epR, (2.52 - z) / .54, 1 - (y - .05) / .27) });
    g.plate([[2.5, 0], [2.02, 0], [2.0, .055], [2.2, .06], [2.46, .03]], (z, o, side) => [s * (.93 + o), .058 + (side ? .006 : 0) + o * .25, z], { mat: M.carbon });
    g.plate([[2.56, .13], [2.28, .16], [2.26, .235], [2.46, .215]], (z, y, side) => [s * (.075 + (side ? .008 : 0)), y, z], { mat: M.carbon }); // nose pylons
  }
}
function rearWing(g, hi) {
  const n = hi ? 14 : 8, X = span(-.475, .475, n), u = (x, c, s) => reg(R.rw, s > 0 ? .5 - x / .96 : .5 - x / .96, s > 0 ? c : 1 - c);
  wing(g, X, x => ({ y: .775 + .035 * Math.pow(Math.abs(x) / .475, 4), z: -2.13, chord: .25, ang: .20, th: .1 }), { hi, mat: M.carbon, camber: .13 });
  wing(g, X, x => ({ y: .852 + .018 * Math.pow(Math.abs(x) / .475, 4), z: -2.345, chord: .13, ang: .62, th: .08 }), { hi, flap: 2, mat: M.paint, uvf: () => reg(R.rw, .02, .5) });
  wing(g, X, x => ({ y: .93 + .008 * Math.pow(Math.abs(x) / .475, 4), z: -2.445, chord: .105, ang: .86, th: .075 }), { hi, flap: 2, mat: M.paint, uvf: u });
  for (const s of [1, -1]) {
    g.plate([[-2.02, .60], [-2.1, .42], [-2.44, .40], [-2.56, .62], [-2.575, 1.0], [-2.5, 1.025], [-2.12, .93], [-2.05, .82]], (z, y, side) => [s * (.478 + (side ? .009 : 0) - .03 * Math.pow(clamp((.62 - y) / .22), 2)), y, z], { mat: M.paint, uvf: (z, y) => reg(s > 0 ? R.epL : R.epR, (-2.02 - z) / .56, 1 - (y - .4) / .63) });
    g.box(s * .483, .70, -2.572, .014, .24, .012, { mat: M.light, col: [1, .02, .02] });
    g.tube([[s * .085, .40, -2.06], [s * .085, .60, -2.03], [s * .083, .83, -2.05], [s * .08, .875, -2.12], [s * .078, .83, -2.2]], .012, { seg: 6, sx: .7, sy: 1.9, n: hi ? 14 : 7 });
  }
  g.box(0, .345, -2.46, .11, .075, .12, { mat: M.carbon }); g.box(0, .345, -2.527, .085, .055, .018, { mat: M.light, col: [1, .02, .02] });
}
function floor(g, hi) {
  const F = table([[1.12, .34, .06], [.98, .56, .055], [.7, .74, .052], [.2, .795, .05], [-.5, .80, .05], [-.95, .775, .05], [-1.25, .62, .055], [-1.4, .56, .07], [-1.7, .54, .115], [-2.0, .53, .185], [-2.18, .525, .235]]); const Z = zs(1.12, -2.18, hi ? 30 : 14);
  for (const [dy, fl, off] of [[.012, false, 0], [0, true, -.012]]) g.grid(Z.map(z => { const [, w, y] = F(z); return span(-1, 1, 12).map(x => { const e = Math.pow(Math.abs(x), 10); return [x * w, y + dy + (z > -1.2 ? e * .026 : 0) + (fl ? -.004 : 0), z]; }); }), { mat: M.carbon, col: [.026, .026, .028], flip: !fl });
  g.box(0, .036, -.15, .3, .02, 2.4, { col: [.12, .085, .05], mat: M.matte });
  for (const s of [1, -1]) {
    for (let k = 0; k < 3; k++) g.plate([[1.14 - k * .05, .055], [.72 - k * .03, .055], [.70 - k * .03, .19 - k * .02], [.98 - k * .05, .23 - k * .03]], (z, y, side) => [s * (.36 + k * .1 + (1.1 - z) * .16 + (side ? .005 : 0)), y, z], { mat: M.carbon });
    g.tube([[s * .80, .10, .55], [s * .845, .115, .1], [s * .85, .11, -.5], [s * .82, .10, -.88]], .007, { seg: 5, sx: 3.2, sy: .8, n: hi ? 12 : 6 });
    for (let k = 0; k < 3; k++) g.plate([[-1.45, .075], [-2.17, .13], [-2.17, .23], [-1.45, .09]], (z, y, side) => [s * (.14 + k * .14 + (side ? .005 : 0)), y, z], { mat: M.carbon });
    g.plate([[-1.35, .055], [-2.18, .08], [-2.18, .27], [-1.7, .2]], (z, y, side) => [s * (.535 + (side ? .006 : 0)), y, z], { mat: M.carbon });
  }
}
function details(g, hi, driver) {
  // halo
  const h = hi ? 10 : 6, hc = [1, 1, 1], hu = swUV(SW.k); const arc = [[.0, .905, .47], [.13, .912, .44], [.255, .918, .27], [.292, .905, .0], [.285, .855, -.24], [.268, .775, -.42], [.25, .66, -.52]];
  for (const s of [1, -1]) g.tube(arc.map(p => [p[0] * s, p[1], p[2]]), t => .0275 + .004 * t, { seg: h, mat: M.paint, col: hc, uv: hu, n: hi ? 26 : 12, sx: 1.12, sy: .92 });
  g.tube([[0, .60, .69], [0, .73, .60], [0, .85, .50], [0, .908, .462]], t => .021 + .008 * t, { seg: h, mat: M.paint, col: hc, uv: hu, sx: .62, sy: 1.7, n: hi ? 10 : 5 });
  // mirrors
  for (const s of [1, -1]) { g.box(s * .60, .715, .56, .20, .062, .07, { mat: M.paint, uv: swUV(SW.p), col: hc, rot: [0, s * -.12, 0] }); g.box(s * .60, .715, .522, .175, .047, .006, { mat: M.glass, col: [.5, .55, .6], rot: [0, s * -.12, 0] }); g.tube([[s * .33, .60, .52], [s * .47, .67, .55], [s * .56, .69, .56]], .008, { seg: 5, sx: 1.6, n: 6 }); g.tube([[s * .62, .69, .55], [s * .66, .62, .54]], .006, { seg: 5, sx: 1.6 }); }
  // T-cam, antenna, pitot
  g.box(0, 1.005, -.46, .19, .038, .075, { mat: M.paint, uv: swUV(SW.a), col: hc }); g.box(0, .98, -.46, .03, .04, .06, { mat: M.dark }); g.tube([[0, .53, 1.36], [0, .62, 1.37]], .003, { seg: 4 }); g.tube([[0, .56, 1.18], [.0, .635, 1.2], [0, .637, 1.26]], .003, { seg: 4, n: 5 });
  // cockpit surround and headrest
  g.tube([[.235, .665, .30], [.238, .69, .05], [.225, .72, -.18], [.13, .745, -.31], [0, .75, -.345], [-.13, .745, -.31], [-.225, .72, -.18], [-.238, .69, .05], [-.235, .665, .30]], .032, { seg: hi ? 8 : 5, col: [.02, .02, .022], mat: M.dark, n: hi ? 30 : 14, sy: 1.2 });
  // exhaust and gearbox crash structure
  g.tube([[0, .475, -2.0], [0, .478, -2.33]], .055, { seg: 12, mat: M.metal, col: [.35, .33, .31] }); g.tube([[0, .477, -2.20], [0, .478, -2.332]], .045, { seg: 12, mat: M.dark, col: [.005, .005, .005] });
  // suspension
  const arm = (a, b, r = .011) => g.tube([a, b], r, { seg: 6, sx: 2.5, sy: .75, col: [.03, .03, .033] });
  for (const s of [1, -1]) {
    const F = s * .67; arm([s * .13, .42, 1.98], [F, .455, 1.72]); arm([s * .16, .445, 1.38], [F, .455, 1.69]); arm([s * .13, .225, 1.96], [F, .20, 1.73]); arm([s * .17, .2, 1.34], [F, .20, 1.68]); arm([s * .16, .47, 1.62], [F, .23, 1.7], .009); arm([s * .14, .335, 1.90], [F, .34, 1.83], .008);
    const Q = s * .60; arm([s * .2, .40, -1.22], [Q, .47, -1.68]); arm([s * .13, .40, -1.95], [Q, .47, -1.72]); arm([s * .22, .20, -1.2], [Q, .19, -1.68]); arm([s * .13, .22, -1.95], [Q, .19, -1.72]); arm([s * .13, .30, -1.7], [s * .62, .335, -1.7], .016); arm([s * .16, .22, -1.35], [Q, .42, -1.68], .009);
    // brake ducts / drums behind the wheels
    for (const [z, x0, x1, r] of [[1.7, .655, .74, .205], [-1.7, .565, .66, .21]]) g.tube([[s * x0, .355, z], [s * x1, .355, z]], r, { seg: hi ? 20 : 10, col: [.02, .02, .022] }); g.box(s * .665, .40, 1.93, .05, .17, .10, { mat: M.carbon }); g.box(s * .575, .42, -1.46, .06, .20, .10, { mat: M.carbon });
  }
  if (driver) helmet(g, hi, [0, .735, .02]);
}
export function helmet(g, hi, o) {
  const n = hi ? 24 : 12, m = hi ? 16 : 8, P = []; for (let r = 0; r <= m; r++) { const v = r / m, a = v * Math.PI, row = []; for (let c = 0; c < n; c++) { const t = c / n * Math.PI * 2, sx = Math.sin(a) * Math.sin(t), sz = Math.sin(a) * Math.cos(t), sy = Math.cos(a); row.push([o[0] + sx * .122, o[1] + sy * .135 + (sz > 0 && sy < 0 ? -sz * .02 : 0), o[2] + sz * .148 * (sz > 0 && sy < -.1 ? 1.06 : 1)]); } P.push(row); }
  const vis = (r, c) => { const v = r / m, t = c / n * Math.PI * 2, f = Math.cos(t); return v > .37 && v < .60 && f > .2; }; g.grid(P, { wrap: true, flip: false, uv: (r, c, s) => reg(R.helm, (s === 2 ? n : c) / n, r / m), colFn: (r, c) => vis(r, c) ? [.02, .025, .04] : [1, 1, 1], matFn: (r, c) => vis(r, c) ? [.06, .6, 0] : [.22, .05, 1] });
  g.tube([[-.2, o[1] - .17, o[2] - .07], [0, o[1] - .12, o[2] - .07], [.2, o[1] - .17, o[2] - .07]], .075, { seg: hi ? 9 : 6, col: [1, 1, 1], mat: [.8, 0, 1], uv: swUV(SW.p), n: 8 }); // shoulders / HANS
}
export function buildCarGeometry(hi, driver = true) { const g = new Geo(); hull(g, hi); pod(g, hi, 1); pod(g, hi, -1); cover(g, hi); frontWing(g, hi); rearWing(g, hi); floor(g, hi); details(g, hi, driver); return g.build(); }
export function buildHelmetGeometry() { const g = new Geo(); helmet(g, true, [0, 0, 0]); return g.build(); }

// ---------------------------------------------------------------------------------------------------- livery
const FONT = '"Saira Condensed", "Arial Narrow", Impact, sans-serif';
export function paintLivery(team, num, size, aniso = 4) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d'), S = size; const { p, s, a, t, style } = team;
  const box = r => [r[0] * S, r[1] * S, (r[2] - r[0]) * S, (r[3] - r[1]) * S]; x.fillStyle = p; x.fillRect(0, 0, S, S);
  const clip = (r, f) => { const [X, Y, W, H] = box(r); x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip(); x.translate(X, Y); f(W, H); x.restore(); };
  const text = (str, cx, cy, h, col, { al = 'center', w = 800, it = true, sk = -.18, max } = {}) => { x.save(); x.translate(cx, cy); if (it) x.transform(1, 0, sk, 1, 0, 0); x.fillStyle = col; x.textAlign = al; x.textBaseline = 'middle'; x.font = `${w} ${h}px ${FONT}`; const mw = x.measureText(str).width; if (max && mw > max) x.scale(max / mw, 1); x.fillText(str, 0, h * .06); x.restore(); };
  const poly = (pts, c, W, H) => { x.fillStyle = c; x.beginPath(); pts.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](q[0] * W, q[1] * H)); x.closePath(); x.fill(); };
  const mirror = (r, f) => { clip(r[0], (W, H) => f(W, H, 1, u => u)); clip(r[1], (W, H) => f(W, H, -1, u => 1 - u)); };
  // hull: v=0 is the top centre line, v=1 the bottom. u: nose -> tail
  mirror([R.hullL, R.hullR], (W, H, d, u) => {
    const P = (pts, c) => poly(pts.map(q => [u(q[0]), q[1]]), c, W, H);
    if (style === 'sweep') { P([[0, .55], [.18, .52], [.42, .7], [1, .62], [1, 1], [0, 1]], s); P([[0, .52], [.18, .49], [.42, .67], [1, .59], [1, .63], [.42, .71], [.18, .53], [0, .56]], a); }
    if (style === 'fade') { const g = x.createLinearGradient(u(.25) * W, 0, u(.75) * W, 0); g.addColorStop(0, p); g.addColorStop(1, s); x.fillStyle = g; x.fillRect(0, 0, W, H); P([[0, .84], [1, .7], [1, .76], [0, .9]], a); }
    if (style === 'split') { P([[.30, 0], [.42, 0], [.32, 1], [.20, 1]], a); P([[.42, 0], [1, 0], [1, 1], [.32, 1]], s); P([[0, 0], [.035, 0], [.035, 1], [0, 1]], s); }
    if (style === 'bull') { P([[0, 0], [.06, 0], [.08, 1], [0, 1]], a); P([[.10, .70], [.40, .58], [.40, .74], [.12, .84]], s); }
    if (style === 'line') { P([[0, .30], [.4, .34], [.4, .39], [0, .36]], a); P([[0, .82], [1, .78], [1, 1], [0, 1]], s); }
    const dark = style === 'split'; text(num, u(.16) * W, H * .22, H * .30, dark ? t : style === 'bull' ? a : t, { sk: 0 }); text(team.sub, u(.245) * W, H * .53, H * .17, style === 'sweep' ? a : t, { max: W * .13 }); text(team.sponsor, u(.36) * W, H * .20, H * .14, style === 'split' ? '#fff' : t, { max: W * .1 });
  });
  mirror([R.podL, R.podR], (W, H, d, u) => {
    const P = (pts, c) => poly(pts.map(q => [u(q[0]), q[1]]), c, W, H);
    if (style === 'sweep') { P([[0, .78], [.5, .62], [1, .3], [1, 1], [0, 1]], s); P([[0, .74], [.5, .58], [1, .26], [1, .32], [.5, .64], [0, .8]], a); }
    if (style === 'fade') { const g = x.createLinearGradient(u(.1) * W, 0, u(.95) * W, 0); g.addColorStop(0, p); g.addColorStop(1, s); x.fillStyle = g; x.fillRect(0, 0, W, H); P([[0, .80], [1, .52], [1, .58], [0, .88]], a); }
    if (style === 'split') { P([[.62, 0], [1, 0], [1, 1], [.44, 1]], s); P([[.57, 0], [.62, 0], [.44, 1], [.39, 1]], a); }
    if (style === 'bull') { P([[0, .74], [1, .56], [1, 1], [0, 1]], s); P([[0, .70], [1, .52], [1, .57], [0, .75]], a); }
    if (style === 'line') { P([[0, .76], [1, .6], [1, 1], [0, 1]], s); P([[0, .72], [1, .56], [1, .61], [0, .77]], a); }
    text(team.sponsor, u(.43) * W, H * .40, H * .27, t, { max: W * .60 }); text(team.sub, u(.30) * W, H * .66, H * .10, style === 'fade' ? t : style === 'split' ? t : '#fff', { max: W * .3 });
  });
  mirror([R.covL, R.covR], (W, H, d, u) => {
    const P = (pts, c) => poly(pts.map(q => [u(q[0]), q[1]]), c, W, H);
    if (style === 'split' || style === 'fade') { x.fillStyle = s; x.fillRect(0, 0, W, H); } if (style === 'sweep') P([[0, .75], [1, .4], [1, 1], [0, 1]], s); if (style === 'bull') P([[.55, 0], [1, 0], [1, 1], [.75, 1]], a); if (style === 'line') P([[0, .56], [1, .5], [1, .6], [0, .66]], a); P([[.0, 0], [.03, 0], [.03, 1], [0, 1]], a);
    const tc = style === 'split' || style === 'fade' ? '#fff' : t; text(num, u(.60) * W, H * .34, H * .42, style === 'bull' ? s : tc, { sk: 0 }); text(team.sponsor, u(.30) * W, H * .52, H * .24, tc, { max: W * .34 });
  });
  clip(R.fw, (W, H) => { x.fillStyle = style === 'fade' ? s : p; x.fillRect(0, 0, W, H); x.fillStyle = a; x.fillRect(0, 0, W * .06, H); x.fillRect(W * .94, 0, W * .06, H); for (const c of [.24, .76]) { x.save(); x.translate(c * W, H * .5); x.scale(1, -1); text(team.sub, 0, 0, H * .5, style === 'fade' ? '#fff' : t, { max: W * .28 }); x.restore(); } });
  clip(R.rw, (W, H) => { x.fillStyle = style === 'split' ? s : p; x.fillRect(0, 0, W, H); text(team.sponsor, W * .5, H * .5, H * .86, style === 'split' ? '#fff' : t, { max: W * .8 }); });
  clip(R.epL, (W, H) => { x.fillStyle = style === 'line' || style === 'split' ? s : p; x.fillRect(0, 0, W, H); x.fillStyle = a; x.fillRect(0, H * .82, W, H * .08); text(team.short.split(' ')[0].toUpperCase(), W * .5, H * .42, H * .24, style === 'line' || style === 'split' ? '#fff' : t, { max: W * .8 }); });
  clip(R.epR, (W, H) => { x.fillStyle = style === 'line' || style === 'split' ? s : p; x.fillRect(0, 0, W, H); x.fillStyle = a; x.fillRect(0, H * .82, W, H * .08); text(team.short.split(' ')[0].toUpperCase(), W * .5, H * .42, H * .24, style === 'line' || style === 'split' ? '#fff' : t, { max: W * .8 }); });
  clip(R.helm, (W, H) => { x.fillStyle = p; x.fillRect(0, 0, W, H); x.fillStyle = a; x.fillRect(0, H * .12, W, H * .1); x.fillStyle = s; x.fillRect(0, H * .66, W, H * .34); x.fillStyle = a; x.fillRect(0, H * .64, W, H * .04); text(num, W * .5, H * .45, H * .34, t, { sk: 0 }); });
  clip(R.sw, (W, H) => { [p, s, a, style === 'line' ? '#101113' : style === 'fade' ? a : '#0c0d0f', '#ffffff'].forEach((c, i) => { x.fillStyle = c; x.fillRect(i * W / 5, 0, W / 5 + 1, H); }); });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; return tex;
}

export function carMaterial(map, gloss = .3, clear = false) {
  const U = { uFlapA: { value: 0 }, uLight: { value: 0 }, uWetCar: { value: 0 }, uGloss: { value: gloss } };
  const m = new (clear ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ map, vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: .8 }); if (clear) { m.clearcoat = 1; m.clearcoatRoughness = .06; }
  patch(m, {
    vPars: 'attribute vec3 aMat; attribute float aFlap; varying vec3 vM; varying vec3 vL; uniform float uFlapA;\n',
    vPos: `vM=aMat; vL=position; if(aFlap>.5){ vec2 pv=aFlap<1.5?vec2(${FLAP.front.y},${FLAP.front.z}):vec2(${FLAP.rear.y},${FLAP.rear.z}); float an=(aFlap<1.5?.34:.62)*uFlapA; vec2 q=transformed.yz-pv; float cs=cos(an),sn=sin(an); transformed.yz=pv+vec2(q.x*cs+q.y*sn,-q.x*sn+q.y*cs); }`,
    fPars: 'varying vec3 vM; varying vec3 vL; uniform float uLight,uGloss,uWetCar;\n',
    fColor: `if(vM.z<.5||vM.z>1.5) diffuseColor.rgb=vec3(1.); float gWeave=0.; if(vM.z>1.5&&vM.z<2.5){ vec2 q=(abs(vL.y-.2)<.6?vL.xz:vL.zy)*95.; float d2=length(vWP-cameraPosition); float w=step(.5,fract((floor(q.x)+floor(q.y))*.25)); gWeave=(w-.5)*smoothstep(9.,2.,d2); }`,
    fAfterColor: 'diffuseColor.rgb*=1.+gWeave*.55;',
    fRough: 'roughnessFactor=vM.z>.5&&vM.z<1.5?max(uGloss*vM.x/.3,.06):vM.x+gWeave*.12; metalnessFactor=vM.y; roughnessFactor=mix(roughnessFactor,roughnessFactor*.55,uWetCar);',
    fMat: `float paint=vM.z>.5&&vM.z<1.5?1.:0.;\n#ifdef USE_CLEARCOAT\n material.clearcoat*=paint;\n#endif\n if(paint<.5&&vM.y<.3){ material.specularF90*=.30; }`,
    fLit: `{ float low=smoothstep(-.02,.42,vL.y); float occ=mix(.22,1.,low); reflectedLight.indirectSpecular*=occ; reflectedLight.indirectDiffuse*=mix(.45,1.,low);\n#ifdef USE_CLEARCOAT\n clearcoatSpecularIndirect*=occ;\n#endif\n }`,
    fEmis: 'if(vM.z>2.5) totalEmissiveRadiance+=vec3(1.,.012,.02)*(.03+uLight*26.);',
  }, U); m.userData.U = U; return m;
}

// ---------------------------------------------------------------------------------------------------- wheels
export function wheelTexture(aniso) {
  const S = 1024, h = S / 2, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  // R luminance, G compound mask, B brake glow mask
  const face = document.createElement('canvas'); face.width = face.height = h; const f = face.getContext('2d'), c = h / 2, Rt = h / 2 - 1, rim = Rt * .655; const ring = (r0, r1, col) => { f.fillStyle = col; f.beginPath(); f.arc(c, c, r1, 0, 7); f.arc(c, c, r0, 0, 7, true); f.fill(); };
  f.fillStyle = 'rgb(16,0,0)'; f.fillRect(0, 0, h, h); ring(rim, Rt, 'rgb(20,0,0)'); ring(Rt * .955, Rt, 'rgb(26,0,0)'); ring(rim, rim + 4, 'rgb(9,0,0)');
  for (let k = 0; k < 2; k++) { f.strokeStyle = 'rgb(150,230,0)'; f.lineWidth = Rt * .036; f.beginPath(); f.arc(c, c, Rt * .915, k * Math.PI + .35, k * Math.PI + Math.PI - .35); f.stroke(); }
  f.textAlign = 'center'; f.textBaseline = 'middle'; for (let k = 0; k < 2; k++) { const w = 'VELOCE'; f.font = `900 ${Rt * .17}px ${FONT}`; for (let i = 0; i < w.length; i++) { f.save(); f.translate(c, c); f.rotate(k * Math.PI + (i - 2.5) * .135); f.fillStyle = 'rgb(205,235,0)'; f.fillText(w[i], 0, -Rt * .795); f.restore(); } const v = 'P-RACE'; f.font = `800 ${Rt * .1}px ${FONT}`; for (let i = 0; i < v.length; i++) { f.save(); f.translate(c, c); f.rotate(k * Math.PI + Math.PI / 2 + (i - 2.5) * .085); f.fillStyle = 'rgb(130,0,0)'; f.fillText(v[i], 0, -Rt * .80); f.restore(); } }
  ring(0, rim, 'rgb(7,0,70)'); ring(rim * .93, rim, 'rgb(78,0,0)'); ring(rim * .955, rim * .975, 'rgb(150,0,0)');
  for (let k = 0; k < 9; k++) { f.save(); f.translate(c, c); f.rotate(k / 9 * Math.PI * 2); for (const o of [-.13, .13]) { f.save(); f.rotate(o); const g = f.createLinearGradient(-6, 0, 6, 0); g.addColorStop(0, 'rgb(34,0,0)'); g.addColorStop(.45, 'rgb(98,0,0)'); g.addColorStop(1, 'rgb(28,0,0)'); f.fillStyle = g; f.beginPath(); f.moveTo(-rim * .035, -rim * .95); f.lineTo(rim * .035, -rim * .95); f.lineTo(rim * .05, -rim * .2); f.lineTo(-rim * .05, -rim * .2); f.fill(); f.restore(); } f.restore(); }
  ring(0, rim * .27, 'rgb(52,0,0)'); ring(rim * .2, rim * .23, 'rgb(100,0,0)'); ring(0, rim * .13, 'rgb(150,60,0)'); f.fillStyle = 'rgb(15,0,0)'; f.beginPath(); for (let k = 0; k < 6; k++) f.lineTo(c + Math.cos(k * Math.PI / 3) * rim * .07, c + Math.sin(k * Math.PI / 3) * rim * .07); f.fill();
  x.drawImage(face, 0, 0); // sharp
  x.save(); x.beginPath(); x.rect(h, 0, h, h); x.clip(); const n = 60; for (let k = 0; k < n; k++) { x.save(); x.globalAlpha = 1 / (k + 1); x.translate(h + c, c); x.rotate(k / n * Math.PI * 2); x.drawImage(face, -c, -c); x.restore(); } x.restore(); // spinning
  const d = x.getImageData(0, h, h, h); for (let i = 0; i < d.data.length; i += 4) { const v = 20 + Math.random() * 7; d.data[i] = v; d.data[i + 1] = 0; d.data[i + 2] = 0; d.data[i + 3] = 255; } x.putImageData(d, 0, h); x.putImageData(d, h, h);
  x.fillStyle = 'rgb(5,0,0)'; x.fillRect(0, h, h * .03, h); for (let j = 0; j < 8; j++) for (const s of [0, 1]) { const y = h + j * h / 8, X = v => h + (s ? h - v : v); x.strokeStyle = 'rgb(3,0,0)'; x.lineWidth = h * .022; x.beginPath(); x.moveTo(X(h * .02), y + h * .10); x.quadraticCurveTo(X(h * .25), y + h * .09, X(h * .42), y + h * .01); x.stroke(); } x.fillStyle = 'rgb(3,0,0)'; for (const q of [.32, .5, .68]) x.fillRect(h + h * q - h * .012, h, h * .024, h);
  const t = new THREE.CanvasTexture(cv); t.anisotropy = aniso; return t;
}
/** All wheels of the field in one instanced draw. inst attributes: aCol compound colour, aSt (spin blur, grooved, brake glow, dirt) */
export class Wheels {
  constructor(max, tex, addEnv, seg = 36) {
    this.max = max; const w = 1, prof = [[-.5, .2], [-.5, .236], [-.497, .243], [-.50, .29], [-.485, .325], [-.44, .345], [-.36, .352], [-.15, .3548], [.15, .3548], [.36, .352], [.44, .345], [.485, .325], [.50, .29], [.497, .243], [.485, .236]];
    const P = [], N = [], U = [], F = [], I = []; const add = (pts, face, all, o = 0) => { const b = P.length / 3; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; pts.forEach((p, k) => { const A = all || pts, q0 = A[Math.max(o + k - 1, 0)], q1 = A[Math.min(o + k + 1, A.length - 1)]; let nx = -(q1[1] - q0[1]), nr = (q1[0] - q0[0]) * .32; const l = Math.hypot(nx, nr) || 1; nx /= l; nr /= l; const c = Math.cos(a), s = Math.sin(a); P.push(p[0], c * p[1], s * p[1]); N.push(nx, c * nr, s * nr); const f = face; F.push(f ? 1 : 0); f ? U.push(.25 + c * p[1] / .355 * .249, .75 + s * p[1] / .355 * .249) : U.push((p[0] + .5) * .5, i / seg * 4 * .5); }); }
      const m = pts.length; for (let i = 0; i < seg; i++) for (let k = 0; k < m - 1; k++) { const p = b + i * m + k, q = p + m; I.push(p, q, p + 1, p + 1, q, q + 1); } };
    add(prof.slice(0, 6), true, prof, 0); add(prof.slice(5, 10), false, prof, 5); add(prof.slice(9), true, prof, 9); add([[.485, .236], [.40, .215], [.36, .12], [.42, .06], [.43, 0]], true); add([[-.35, 0], [-.35, .236], [-.5, .236]], true);
    const g = new THREE.InstancedBufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', P, 3); f('normal', N, 3); f('uv', U, 2); f('aFace', F, 1); g.setIndex(I);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.aSt = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('aCol', this.aCol); g.setAttribute('aSt', this.aSt); for (const a of [this.aCol, this.aSt]) a.setUsage(THREE.DynamicDrawUsage);
    const mat = addEnv(patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, metalness: 0 }), {
      vPars: 'attribute float aFace; attribute vec3 aCol; attribute vec4 aSt; varying vec3 vCol; varying vec4 vSt; varying vec3 vF;\n', vPos: 'vCol=aCol; vSt=aSt; vF=vec3(uv,aFace);',
      fPars: 'uniform sampler2D uW; varying vec3 vCol; varying vec4 vSt; varying vec3 vF; float gB;\n',
      fColor: `{ vec3 t; if(vF.z>.5){ t=mix(texture(uW,vF.xy).rgb,texture(uW,vF.xy+vec2(.5,0.)).rgb,vSt.x); } else { vec2 q=vec2(vF.x*.98+.005,fract(vF.y)*.5); vec3 a=textureGrad(uW,q,dFdx(vF.xy),dFdy(vF.xy)).rgb; vec3 b=textureGrad(uW,q+vec2(.5,0.),dFdx(vF.xy),dFdy(vF.xy)).rgb; t=mix(a,b,vSt.y); t=mix(t,vec3(.075),vSt.x*.5); t.b=0.; } gB=t.b*3.6; float l=pow(t.r,1.7); vec3 c=mix(vec3(l),vCol*l*1.9,min(1.,t.g*1.35)); c=mix(c,vec3(.16,.13,.10)*(.4+l),vSt.w*(1.-.5*vF.z)); diffuseColor.rgb=c; }`,
      fRough: 'roughnessFactor=vF.z>.5?.62:.93; metalnessFactor=gB>.2||(vF.z>.5&&length(vF.xy-vec2(.25,.75))<.163)?.75:0.;', fEmis: 'totalEmissiveRadiance+=vec3(1.,.17,.02)*gB*vSt.z*vSt.z*3.2;',
    }, { uW: { value: tex } }));
    this.mesh = new THREE.InstancedMesh(g, mat, max); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.count = 0;
  }
  flush(n) { this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.aCol.needsUpdate = true; this.aSt.needsUpdate = true; }
}
export const WHEEL = { x: [.80, -.80, .757, -.757], z: [1.7, 1.7, -1.7, -1.7], w: [.30, .30, .385, .385], r: .355 };
