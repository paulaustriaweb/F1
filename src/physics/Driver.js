import { clamp, lerp, mod, wrapPi, damp } from '../core/util.js';
import { SPEC, invMf } from './Car.js';
import { AERO } from '../track/raceline.js';

const q = {};
/** Drives a Car. Used for the opponents, for the player in the pit lane and for demo mode. */
export class Driver {
  constructor(car, skill = .9, seed = 1) { this.car = car; this.T = car.T; this.skill = skill; this.seed = seed; this.shift = 0; this.goal = 0; this.think = Math.random() * .1; this.aggr = .5; this.speedCap = 1e9; this.caution = 1; this.err = 0; this.pace = 1; this.power = 1; this.ease = 0; }
  vProfile(s, grip) {
    const P = this.T.profiles, T = this.T; let k = 0; while (k < P.length - 2 && grip < P[k + 1].g) k++;
    const a = P[k], b = P[k + 1], t = clamp((grip - b.g) / (a.g - b.g), -.2, 1.1); const low = grip < b.g ? Math.sqrt(grip / b.g) : 1; return lerp(T.at(b.v, s), T.at(a.v, s), Math.max(t, 0)) * low; // below the last table speed falls with the square root of grip
  }
  update(dt, cars, env) {
    const c = this.car, T = this.T, p = c.p, u = Math.max(c.u, 1), inp = c.inp;
    this.think -= dt; if (this.think <= 0 && cars) { this.think = .09; this.plan(cars); }
    const rate = 1.2 + u * .028; this.shift += clamp(this.goal - this.shift, -rate * dt, rate * dt);
    const Ld = clamp(4.5 + u * .30, 7, 33), s1 = p.s + Ld, w = 1.12;
    const eLat = clamp(T.at(T.line.n, p.s) + this.shift - p.d, -3, 3); this.trim = clamp((this.trim || 0) + eLat * dt * .5, -1.4, 1.4) * (Math.abs(eLat) > 2.5 ? .98 : 1); let n = T.at(T.line.n, s1) + this.shift + this.trim * .8; n = clamp(n, -T.at(T.wR, s1) + w, T.at(T.wL, s1) - w);
    T.point(s1, n, q); const beta = Math.atan2(c.v, u), dx = q.x - c.x, dz = q.z - c.z, al = wrapPi(Math.atan2(dx, dz) - c.psi - beta), k = 2 * Math.sin(al) / Math.hypot(dx, dz);
    // steering: inverse tyre model + yaw-rate feedback, expressed as the same [-1,1] input a player uses
    const dwn = .5 * 1.2 * u * u * AERO.cla / 800, grip = c.gripEst, aMax = 1.62 * grip * (9.81 + dwn + T.vk[p.i] * u * u), ay = k * u * u, bF = Math.atan2(c.v + SPEC.a * c.r, u);
    const need = Math.sign(ay) * invMf(Math.abs(ay) / Math.max(aMax, 4)) * .118, fb = (k * u - c.r) * .09, delta = u > 12 ? bF + need + fb : Math.atan(SPEC.wheelbase * k) * 1.05 + fb * .3;
    inp.steer = u > 12 ? clamp((delta - bF) / (.118 * 1.12), -1, 1) : clamp(delta / .34, -1, 1);
    // speed
    const hw = 1 - (env.windX * Math.sin(c.psi) + env.windZ * Math.cos(c.psi)) / Math.max(u, 20), gustK = clamp(1 + (hw * Math.abs(hw) - 1) * .42 * clamp(u / 60), .72, 1.04);
    const g2 = grip * gustK * (1 - .05 * c.damage) * (1 - c.dirty * .03), sk = lerp(.93, 1.0, this.skill) * this.pace * this.caution * (1 - Math.min(.05, Math.abs(this.shift) * .012 * clamp(Math.abs(T.at(T.line.k, p.s + u * .3)) * 90))) * (1 - .02 * clamp(this.err));
    const offT = Math.abs(p.d) > (p.d > 0 ? T.wL[p.i] : T.wR[p.i]) + .6; if (offT) this.speedCap = Math.min(this.speedCap, 24);
    const v0 = this.vProfile(p.s + u * .05, g2), v1 = this.vProfile(p.s + u * .05 + 6, g2), vT = Math.min(v0 * sk, this.speedCap), aReq = clamp((v1 * v1 - v0 * v0) / 12, -60, 20);
    const e = vT - u; let thr = 0, brk = 0;
    if (e < -.4 || aReq < -7) { const bm = SPEC.brake / SPEC.R / (SPEC.mass + c.fuel), drag = .5 * 1.2 * u * u * AERO.cda / 800; brk = clamp((-aReq * (aReq < 0 ? 1 : 0) - drag) / bm + Math.max(0, -e) * .12 - Math.max(0, e) * .2, 0, 1); if (this.speedCap < v0 * sk) brk = Math.max(brk, clamp((-e - .3) * .2, 0, 1)); }
    if (brk < .02) { thr = clamp(.35 + e * .55, 0, 1); const lat = clamp(Math.abs(c.ayf) / aMax, 0, .99); if (u < 70) thr = Math.min(thr, .25 + .95 * Math.sqrt(1 - lat * lat)); }
    thr = Math.min(thr, u < 30 ? 1 : this.power); if (Math.abs(beta) > .16) { thr *= .3; }
    inp.throttle = thr; inp.brake = brk; inp.boost = c.soc > SPEC.soc * (this.fight ? .22 : .72) && u > 50 && thr > .9; inp.xmode = 'auto';
    if (c.stuck > 2 && !c.held && !(this.rev > 0)) { this.rev = 1.5; this.tries = (this.tries || 0) + 1; } if (u > 12) this.tries = 0; if (this.rev > 0) { this.rev -= dt; inp.reverse = c.u < 1.5; inp.throttle = .8; inp.brake = 0; inp.steer = -inp.steer; } else inp.reverse = false;
  }
  /** Sampling planner. Works in offsets from the racing line, so cars that hold station through a corner stay side by side. */
  plan(cars) {
    const c = this.car, T = this.T, L = T.L, u = c.u, s = c.p.s, near = []; this.fight = false; this.speedCap = 1e9;
    for (const o of cars) { if (o === c || o.inPit || o.ghost) continue; let ds = o.p.s - s; if (ds > L / 2) ds -= L; if (ds < -L / 2) ds += L; const rel = u - o.u; if (ds > -10 && ds < 14 + u * .55 + Math.max(0, rel) * 3) near.push([ds, o, rel]); }
    if (this.pitting) { const q = T.pitS(s); if (q > T.pit.in - 190 && q < T.pit.in + 40) { this.goal = -T.at(T.wR, s + 20) + 1.3 - T.at(T.line.n, s + 20); return; } }
    if (!near.length) { this.goal *= .7; return; }
    const lnN = T.line.n, me = c.p.d - T.at(lnN, s), la = clamp(u * .55, 9, 42), nA = T.at(lnN, s + la), wl = T.at(T.wL, s + la) - 1.2, wr = 1.2 - T.at(T.wR, s + la), lo = wr - nA, hi = wl - nA; let best = 1e9, bg = 0;
    for (const N of near) { const o = N[1]; N[3] = clamp(o.p.d - T.at(lnN, o.p.s), lo, hi); N[4] = Math.abs(o.p.d - c.p.d); }
    for (let k = -7; k <= 7; k++) {
      const g = clamp(k * 1.15, lo, hi); let cost = Math.abs(g) * .17 + Math.abs(g - this.goal) * .2 + Math.abs(g - me) * .03;
      for (const [ds, o, rel, os] of near) { const lat = Math.abs(g - os);
        if (ds > 5.8) { const gap = ds - 5.4, ttc = gap / Math.max(rel, .3), clos = clamp(1 - ttc / 2.4) * 1.3 + clamp(1 - gap / (5 + u * .16)) * .75; if (lat < 2.5) cost += clos * 6.5 * (1 - (lat / 2.7) ** 2) * (.6 + this.aggr * .8); }
        else if (ds > -6.5) { if (lat < 2.55) cost += 12 * (1 - (lat / 2.75) ** 2); const sd = Math.sign(me - os) || 1; if (N4(c, o) > .5 && Math.sign(g - os) !== sd) cost += 14; }
        else if (lat < 1.6 && rel < 4 && this.aggr > .7 && u > 60) cost -= .25; }
      if (cost < best) { best = cost; bg = g; }
    }
    this.goal = bg;
    for (const [ds, o, rel, os, lat] of near) {
      if (ds > 0 && ds < 45) this.fight = true; const after = Math.abs(clamp(this.shift, lo, hi) - os), conf = Math.min(lat, after); if (ds <= .5 || conf > 2.1) { if (ds > .5 && ds < 6 && lat < 2.5 && Math.abs(this.goal - os) < 2.2) this.speedCap = Math.min(this.speedCap, o.u - 1.2); continue; }
      const gap = ds - 5.45; if (gap < 1.2) { this.speedCap = Math.min(this.speedCap, Math.max(4, o.u - 2.2 + gap)); continue; }
      const a = 24 * c.gripEst * clamp(.6 + u / 140), safe = Math.sqrt(Math.max(0, o.u) ** 2 + 2 * a * Math.max(gap - 1.4 - u * .022, 0)); this.speedCap = Math.min(this.speedCap, safe);
    }
  }
}
const N4 = (a, b) => Math.abs(a.p.d - b.p.d);
