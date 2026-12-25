import { clamp, noise2, smooth, approach } from '../core/util.js';
/** Weather as physics sees it. The renderer reads the same object. */
export class Env {
  constructor() { this.t = 0; this.rain = 0; this.cloud = .2; this.wet = 0; this.line = 0; this.windKmh = 10; this.windDir = 200; this.gust = .4; this.air = 22; this.fog = 0; this.snow = 0; this.windX = 0; this.windZ = 0; this.local = 1; this.target = null; this.noXmode = false; this.gustNow = 1; }
  update(dt) {
    this.t += dt; const g = noise2(this.t * .23, 3.7) * 1.3 + noise2(this.t * .9, 8.1) * .5 - .55; this.gustNow = 1 + g * this.gust;
    const T = this.target; if (T) for (const k of ['rain', 'cloud', 'windKmh', 'gust', 'fog']) if (T[k] != null) this[k] = approach(this[k], T[k], dt * (k === 'windKmh' ? 1.6 : k === 'rain' ? .028 : .035));
    const dir = (this.windDir + (noise2(this.t * .11, 21) - .5) * 40 * this.gust) * Math.PI / 180, s0 = this.windKmh / 3.6 * this.gustNow, s = s0 > 14 ? 14 + (s0 - 14) * .42 : s0; // gusts flatten out near 70 km/h, about the most a race would run in
    this.windNow = s * 3.6;
    this.windX = -Math.sin(dir) * s; this.windZ = Math.cos(dir) * s; // direction the wind blows towards
    const inflow = this.rain * .0125, dry = .0026 + .0011 * (this.air / 25) + this.windKmh * 2e-5; this.wet = clamp(this.wet + (inflow * (1.05 - this.wet * .5) - dry * (1 - this.rain) * (this.wet > 0 ? 1 : 0)) * dt, 0, clamp(this.rain * 1.25 + .0, this.wet - dry * dt, 1));
    // cars sweep a dry line once the rain eases
    this.line = clamp(this.line + ((this.rain < .3 && this.wet > .02 ? .006 : -.03 * this.rain) - (this.wet < .02 ? .02 : 0)) * dt, 0, .85); this.noXmode = this.wet > .3 || this.rain > .35;
  }
  windAt() { return 1; }
  wetAt(T, p, d) { const e = d - T.line.n[p.i], f = Math.exp(-e * e / 5); return clamp(this.wet * (1 - this.line * f)); }
  /** Standing water on parts of the lap once the track is properly wet. */
  puddleAt(T, p) { if (this.wet < .45) return 0; const n = noise2(p.s / 55, 91) + (noise2(p.s / 9, p.d / 3.2) - .5) * .5; return smooth(.7, .9, n) * smooth(.45, .9, this.wet) * (1 - this.line * .8); }
  set(o) { Object.assign(this, o); }
}
/** Mean wind speed for a circuit in a given weather, km/h. */
export const windFor = (def, W) => Math.max(def.wind * 3.6 * W.wind, W.min || 0);
export const WEATHER = {
  clear: { name: 'Clear', cloud: .22, rain: 0, wet: 0, fog: 0, wind: 1 },
  windy: { name: 'Windy', cloud: .58, rain: 0, wet: 0, fog: .07, wind: 2.2, min: 44, gust: .9 },
  light: { name: 'Light rain', cloud: .88, rain: .34, wet: .3, fog: .3, wind: 1.7 },
  storm: { name: 'Storm', cloud: 1, rain: 1, wet: .92, fog: .55, wind: 2.1, min: 34, gust: .75 },
  dynamic: { name: 'Changeable', cloud: .62, rain: 0, wet: 0, fog: .1, wind: 1.8 },
  snow: { name: 'Snow', cloud: .92, rain: .22, wet: .26, fog: .45, wind: 1.8, snow: 1 },
};
