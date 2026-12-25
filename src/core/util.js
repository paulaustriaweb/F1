export const TAU = Math.PI * 2, DEG = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
export const mod = (a, n) => ((a % n) + n) % n;
export const wrapPi = a => { a = mod(a + Math.PI, TAU); return a - Math.PI; };
export const approach = (a, b, d) => a < b ? Math.min(a + d, b) : Math.max(a - d, b);

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
export function fbm2(x, y, oct = 4) {
  let a = .5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x, y); n += a; a *= .5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; }
  return s / n;
}
/** Piecewise linear lookup in [[x,y],...] sorted by x. */
export function curve(tab, x) {
  if (x <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) return lerp(tab[i - 1][1], tab[i][1], (x - tab[i - 1][0]) / (tab[i][0] - tab[i - 1][0]));
  return tab[tab.length - 1][1];
}
/** Gaussian blur of a periodic array. */
export function blurLoop(a, sigma) {
  const n = a.length, r = Math.ceil(sigma * 3), w = [], out = new Float64Array(n);
  let sum = 0; for (let i = -r; i <= r; i++) { const g = Math.exp(-i * i / (2 * sigma * sigma)); w.push(g); sum += g; }
  for (let i = 0; i < n; i++) { let v = 0; for (let j = -r; j <= r; j++) v += a[mod(i + j, n)] * w[j + r]; out[i] = v / sum; }
  return out;
}
export const fmtTime = (t, sign = false) => {
  if (t == null || !isFinite(t)) return '--:--.---';
  const neg = t < 0; t = Math.abs(t); const m = Math.floor(t / 60), s = t - m * 60;
  const str = m ? `${m}:${s.toFixed(3).padStart(6, '0')}` : s.toFixed(3);
  return (neg ? '-' : sign ? '+' : '') + str;
};
