import { clamp, lerp, approach, noise2 } from '../core/util.js';
import { SURF } from '../track/Track.js';
import { AERO } from '../track/raceline.js';
import { COMPOUNDS, wetGrip } from './tyres.js';

export const SPEC = {
  mass: 772, wheelbase: 3.4, a: 1.836, b: 1.564, h: .285, trF: 1.6, trR: 1.52, Iz: 1080, R: .355, len: 5.35, wid: 1.9, nose: 2.75, tail: 2.6,
  gears: [0, 92, 128, 163, 199, 236, 273, 312, 352], redline: 12600, shiftUp: 11900, idle: 4200, brake: 12800, soc: 4e6, Pk: 350e3,
};
const G = 9.81, RHO = 1.2, S = SPEC, KPK = .085, APK = .118, B = 1.732, C = 1.5;
const RATIO = S.gears.map(v => v ? (12000 * Math.PI / 30) / (v / 3.6 / S.R) : 0);
const PICE = [[0, 0], [3000, 70], [5000, 165], [7000, 262], [9000, 352], [10500, 398], [11800, 402], [12600, 385], [13200, 0]];
const pice = rpm => { for (let i = 1; i < PICE.length; i++) if (rpm <= PICE[i][0]) { const a = PICE[i - 1], b = PICE[i]; return (a[1] + (b[1] - a[1]) * (rpm - a[0]) / (b[0] - a[0])) * 1e3; } return 0; };
const mf = s => Math.sin(C * Math.atan(B * s));
/** Slip (in units of peak slip) needed for a fraction of peak force. */
export const invMf = y => Math.tan(Math.asin(clamp(y, 0, .995)) / C) / B;
const SURF_MU = [1, .94, .44, .5, .97, 1], SURF_ROLL = [0, .1, 1.3, 5.2, .05, 0], SURF_BUMP = [0, .6, 1, .75, .06, 0];

export class Car {
  constructor(track, id) {
    this.T = track; this.id = id; this.p = { i: -1 };
    this.inp = { throttle: 0, brake: 0, steer: 0, boost: false, xmode: 'auto', up: false, down: false, reverse: false };
    this.assist = { tc: 1, abs: 1, stab: 1, steer: 1, gears: true };
    this.Fz = new Float64Array(4); this.w = new Float64Array(4); this.slip = new Float64Array(4); this.kappa = new Float64Array(4); this.surf = new Uint8Array(4); this.wheelY = new Float64Array(4);
    this.temp = new Float64Array(4); this.wear = new Float64Array(4); this.fuel = 8; this.wearRate = 1; this.reset(0, 0);
  }
  reset(s, d, speed = 0) {
    const q = this.T.point(s, d); this.x = q.x; this.z = q.z; this.y = q.y; this.psi = q.psi; this.u = speed; this.v = 0; this.r = 0;
    this.p.i = q.i; this.T.project(this.x, this.z, q.i, this.p); this.w.fill(speed / S.R); this.gear = 1; while (this.gear < 8 && speed * 3.6 > S.gears[this.gear] * .93) this.gear++;
    this.rpm = S.idle; this.shift = 0; this.ax = 0; this.ay = 0; this.axf = 0; this.ayf = 0; this.delta = 0; this.xm = 0; this.xmOn = false; this.tow = 0; this.dirty = 0;
    this.pitch = 0; this.roll = 0; this.heave = 0; this.pitchV = 0; this.rollV = 0; this.bump = 0; this.hit = 0; this.scrape = 0; this.offtrack = 0; this.lock = 0; this.spin = 0; this.pwr = 0; this.pk = 0; this.regen = 0; this.held = false; this.water = 0; this.stuck = 0;
    this.roadPitch = 0; this.roadRoll = 0;
  }
  fit(comp, temp) { this.tyre = comp; this.wear.fill(0); this.temp.fill(temp ?? COMPOUNDS[comp].opt - 18); }
  setup(comp = 'M') { this.fit(comp); this.soc = S.soc * .85; this.damage = 0; this.overtake = 0; }
  get speed() { return Math.hypot(this.u, this.v); }
  get kmh() { return this.u * 3.6; }
  gripFactor(axle) {
    const c = COMPOUNDS[this.tyre], i = axle * 2, wr = (this.wear[i] + this.wear[i + 1]) / 2, t = (this.temp[i] + this.temp[i + 1]) / 2, dt = (t - c.opt) / 60;
    return c.mu * (1 - .075 * wr - (wr > .8 ? (wr - .8) * .7 : 0)) * clamp(1 - dt * dt * (dt < 0 ? .5 : .42), .87, 1);
  }
  get gripEst() { return (this.gripFactor(0) + this.gripFactor(1)) / 2 * wetGrip(this.tyre, this.water); }

  step(dt, env) {
    const { T, inp, p, w, Fz } = this, u = this.u, v = this.v, r = this.r;
    T.project(this.x, this.z, p.i, p);
    const sn = Math.sin(this.psi), cs = Math.cos(this.psi), sE = sn * p.tz - cs * p.tx, cE = sn * p.tx + cs * p.tz; // relative to track
    const grade = lerp(T.grade[p.a], T.grade[p.b], p.t), bank = T.bank[p.i], vk = T.vk[p.i];
    const M = S.mass + this.fuel, abs = Math.abs(u);
    // --- aero -------------------------------------------------------------
    const wx = env.windX * env.windAt(p.s), wz = env.windZ * env.windAt(p.s), uf = u - (wx * sn + wz * cs), vf = v - (wx * cs - wz * sn);
    const q = .5 * RHO * uf * Math.abs(uf), xm = this.xm, wing = 1 - .32 * this.damage;
    const down = Math.max(0, q) * lerp(AERO.cla, AERO.claX, xm) * (1 - .2 * this.dirty), dF = down * .438 * wing, dR = down * .562;
    const drag = q * lerp(AERO.cda, AERO.cdaX, xm) * (1 - .34 * this.tow) + Math.sign(u) * 110;
    this.downN = down; this.dragN = Math.abs(drag); this.head = -(wx * sn + wz * cs); this.cross = wx * cs - wz * sn; const side = -.5 * RHO * vf * Math.abs(vf) * 1.5 - .5 * RHO * Math.abs(uf) * vf * .55;
    // --- loads ------------------------------------------------------------
    const kx = Math.min(1, dt / .05); this.axf += (this.ax - this.axf) * kx; this.ayf += (this.ay - this.ayf) * kx;
    const gn = M * Math.max(2, G + vk * u * u), lt = M * this.axf * S.h / S.wheelbase;
    const FF = Math.max(300, gn * S.b / S.wheelbase + dF - lt), FR = Math.max(300, gn * S.a / S.wheelbase + dR + lt);
    const tl = M * this.ayf * S.h, tf = clamp(tl * .52 / S.trF, -FF * .47, FF * .47), tr = clamp(tl * .48 / S.trR, -FR * .47, FR * .47);
    Fz[0] = FF / 2 - tf; Fz[1] = FF / 2 + tf; Fz[2] = FR / 2 - tr; Fz[3] = FR / 2 + tr;
    // --- steering ----------------------------------------------------------
    const sp = Math.max(abs, 1), betaF = Math.atan2(v + S.a * r, sp), as = this.assist.steer, st = inp.steer;
    const lock = .34 / (1 + abs * abs / 900) + .035, raw = st * lerp(.34, lock, clamp(abs / 12));
    let aim = raw;
    if (as && u > 6) { // steer relative to the direction of travel so full input sits at peak front grip
      const auto = clamp(betaF, -.4, .4) * clamp((u - 6) / 10) + st * APK * 1.12, lim = Math.atan(S.wheelbase * .11); aim = lerp(raw, clamp(auto, -lim * 1.05, lim * 1.05), as * clamp((u - 6) / 14));
    }
    this.delta = approach(this.delta, aim, dt * (as ? 2.6 : 3.2));
    const cd = Math.cos(this.delta), sd = Math.sin(this.delta);
    // --- power unit --------------------------------------------------------
    const wr = (w[2] + w[3]) / 2, wet = this.water; let thr = inp.throttle, brk = inp.brake;
    if (this.held) { thr = 0; }
    this.#gearbox(dt, thr, brk, wr);
    const ratio = RATIO[Math.max(1, this.gear)], rev = this.gear < 0;
    let rpmW = Math.abs(wr) * ratio * 30 / Math.PI; const launch = 4500 + 5500 * thr;
    this.rpm += ((this.held ? 4300 + 6200 * inp.throttle + 260 * Math.sin(performance.now() * .05) * inp.throttle : Math.max(rpmW, u < 22 ? Math.min(launch, rpmW + 5200) : S.idle)) - this.rpm) * Math.min(1, dt * 28);
    const cut = this.shift > 0 ? .15 : 1, rpmE = Math.max(this.rpm, 3500), wE = rpmE * Math.PI / 30;
    let Pi = this.rpm > S.redline ? 0 : pice(rpmE) * thr * cut;
    // hybrid
    const kmh = u * 3.6, soc = this.soc / S.soc, ot = this.overtake > 0 && inp.boost; let pk = 0;
    if (thr > .85 && u > 18 && this.shift <= 0) {
      pk = inp.boost ? S.Pk : S.Pk * (.12 + .62 * soc); const t0 = ot ? 337 : 290; pk *= clamp((355 - kmh) / (355 - t0)); if (soc < .012) pk = 0;
    }
    if (ot && pk > 0) this.overtake = Math.max(0, this.overtake - pk * dt / .5e6 * .35);
    this.pk += (pk - this.pk) * Math.min(1, dt * 15); const Pt = Pi + this.pk; this.pwr = Pt;
    let drive = Pt / Math.max(wE, 420) * ratio * .95; if (rev) drive = -4200 * thr; // reverse handled as a fixed torque
    if (thr < .05 && !rev && !this.held) drive -= (260 + this.rpm * .035) * ratio * .12 * clamp(wr / 8); // engine braking
    // brakes: front/rear hydraulic plus MGU-K harvesting
    const bF = brk * S.brake * .57 / 2, bR = brk * S.brake * .43 / 2; let reg = 0;
    if (brk > .05 && u > 14) reg = Math.min(S.Pk, brk * bR * 2 * Math.abs(wr)); else if (thr < .75 && u > 20) reg = 150e3 * (1 - thr);
    this.regen = reg; this.soc = clamp(this.soc + (reg * 1.75 - this.pk) * dt, 0, S.soc);
    // --- wheels ------------------------------------------------------------
    let Fx = 0, Fy = 0, Mz = 0, bump = 0, rollF = 0, off = 0, maxLock = 0, maxSpin = 0; const gF = this.gripFactor(0), gR = this.gripFactor(1);
    const wetNow = env.wetAt(T, p, p.d), wg = wetGrip(this.tyre, wetNow), aqua = env.puddleAt(T, p) * clamp((u - 38) / 45) * (this.tyre === 'W' ? .22 : this.tyre === 'I' ? .5 : 1); this.water = wetNow; this.aqua = aqua;
    for (let i = 0; i < 4; i++) {
      const front = i < 2, left = !(i & 1), X = front ? S.a : -S.b, Y = (front ? S.trF : S.trR) / 2 * (left ? 1 : -1);
      const vx0 = u - r * Y, vy0 = v + r * X, vl = front ? vx0 * cd + vy0 * sd : vx0, vt = front ? -vx0 * sd + vy0 * cd : vy0;
      const dW = p.d + X * sE + Y * cE, sf = T.surface(p.i, dW); this.surf[i] = sf;
      if (sf === SURF.GRASS || sf === SURF.GRAVEL) off++;
      const F0 = Fz[i], onRoad = sf === SURF.ROAD || sf === SURF.PIT || sf === SURF.KERB || sf === SURF.TARMAC;
      const mu = 1.80 * (1 - 1.55e-5 * (F0 - 2500)) * SURF_MU[sf] * (onRoad ? wg * (sf === SURF.KERB ? 1 - .22 * Math.min(1, wetNow * 2) : 1) : 1 - .3 * wetNow) * (front ? gF : gR * 1.045) * (1 - .5 * aqua);
      const den = Math.max(Math.abs(vl), 4), kap = (w[i] * S.R - vl) / den, sx = kap / KPK, sy = -vt / den / APK, sg = Math.max(Math.hypot(sx, sy), 1e-4), F = mu * F0 * mf(sg), K = F / sg / KPK / den;
      const slope = Math.abs(sx) > 1.5 ? .5 : 1, I = front ? 1.1 : 1.5 + .0022 * ratio * ratio;
      let Td = front ? 0 : drive / 2 - 90 * (w[i] - wr) ;
      const lim = 1 + .1 * wetNow; if (!front && this.assist.tc && drive > 0) Td *= clamp(1 - (Math.max(sx, sg * .8) / lim - .62) * 2.6, .04, 1) * this.assist.tc + (1 - this.assist.tc);
      let Tb = front ? bF : bR; if (this.held) Tb = 6000; if (this.assist.abs && !this.held && u > 3) Tb *= clamp(1 - (-sx - .85) * 2.2, .08, 1) * this.assist.abs + (1 - this.assist.abs);
      const den2 = 1 + dt / I * K * S.R * S.R * slope; let wn = (w[i] + dt / I * (Td + S.R * K * vl * slope - (1 - slope) * S.R * K * (w[i] * S.R - vl))) / den2;
      const db = dt * Tb / I / den2; wn = Math.abs(wn) <= db ? 0 : wn - Math.sign(wn) * db;
      if (rev) wn = clamp(wn, -28, 2); else if (wn < 0 && u > -1) wn = Math.max(wn, Math.min(0, vl / S.R));
      let fx = K * (wn * S.R - vl), fy = F * sy / sg; const m = Math.hypot(fx, fy), cap = mu * F0; if (m > cap) { fx *= cap / m; fy *= cap / m; }
      w[i] = wn; this.slip[i] = sg; this.kappa[i] = kap;
      if (u > 8) { if (kap < -.35) maxLock = Math.max(maxLock, Math.min(1, -kap)); if (kap > .18) maxSpin = Math.max(maxSpin, Math.min(1, kap)); }
      const fX = front ? fx * cd - fy * sd : fx, fY = front ? fx * sd + fy * cd : fy; Fx += fX; Fy += fY; Mz += X * fY - Y * fX;
      const roll = SURF_ROLL[sf] * F0 / G * clamp(abs / 3); rollF += roll; bump += SURF_BUMP[sf];
      // heat and wear
      const pw = Math.abs(fx * (wn * S.R - vl)) + Math.abs(fy * vt), c = COMPOUNDS[this.tyre], cool = (.018 + abs * .00052) * (1 + 2.2 * wetNow) * (1 + Math.max(0, this.temp[i] - c.opt - 8) * .034);
      this.temp[i] += (pw * (front ? .00034 : .00022) * c.warm + abs * F0 * 7.6e-6 - (this.temp[i] - env.air - 12) * cool) * dt;
      if (this.wearRate) this.wear[i] = Math.min(1, this.wear[i] + (pw * 2.3e-8 + abs * 4.8e-6) * this.wearRate / c.life * dt);
    }
    this.lock = maxLock; this.spin = maxSpin; this.offtrack = off; bump /= 4;
    // --- integrate ----------------------------------------------------------
    const cosE = cE, gx = -G * grade * cosE, gy = G * bank * cE + G * grade * sE * -1 * 0; // lateral grade component is negligible
    const ax = (Fx - drag - Math.sign(u) * Math.min(rollF, Math.abs(u) * 4000)) / M + gx, ay = (Fy + side) / M + gy;
    this.ax = ax; this.ay = (Fy + side) / M;
    let nu = u + (ax + v * r) * dt, nv = v + (ay - u * r) * dt, damp = 0;
    if (this.assist.stab && abs > 8) { const sl = Math.atan2(v, abs), rate = Math.abs(sl) > .05 ? 1 : .35; damp = -r * S.Iz * 1.7 * rate * this.assist.stab; const wantR = clamp(this.delta * u / (S.wheelbase + .0035 * u * u), -2, 2); damp += (wantR - r) * S.Iz * 1.3 * this.assist.stab * (Math.abs(r) > Math.abs(wantR) ? 1.6 : 0); }
    const yawAero = -side * 0 + .5 * RHO * uf * vf * -.55 * 0; let nr = r + (Mz + damp + yawAero + side * -.18) / S.Iz * dt;
    if (this.held || (brk > .3 && Math.abs(nu) < .35 && thr < .05)) { nu = 0; nv *= .6; nr *= .6; }
    if (abs < 1.5) { nv *= 1 - Math.min(1, dt * 8); nr *= 1 - Math.min(1, dt * 5); }
    this.u = nu; this.v = nv; this.r = nr; this.psi += nr * dt;
    const s2 = Math.sin(this.psi), c2 = Math.cos(this.psi); this.x += (nu * s2 + nv * c2) * dt; this.z += (nu * c2 - nv * s2) * dt;
    // --- active aero --------------------------------------------------------
    const allow = T.inZone[p.i] && !env.noXmode && brk < .05 && Math.abs(inp.steer) < .55 && u > 25;
    if (inp.xmode === 'auto') this.xmOn = allow && thr > .8; else { if (inp.xmode === 'toggle') { this.xmOn = !this.xmOn && allow; inp.xmode = 'manual'; } if (!allow) this.xmOn = false; }
    this.xm = approach(this.xm, this.xmOn ? 1 : 0, dt / (this.xmOn ? .35 : .16));
    // --- body motion (visual) -------------------------------------------------
    const n = bump * clamp(abs / 25) + .035 * clamp(abs / 70), t = this.dist = (this.dist || 0) + abs * dt; this.bump = n;
    const jx = (noise2(t * 1.9, this.id) - .5) * n, jz = (noise2(t * 1.7, this.id + 40) - .5) * n, jy = (noise2(t * 2.3, this.id + 80) - .5) * n;
    const kp = 420, cp = 26; this.pitchV += (kp * (this.axf * -.00062 + jx * .03 - this.pitch) - cp * this.pitchV) * dt; this.rollV += (kp * (this.ayf * -.00052 + jz * .035 - this.roll) - cp * this.rollV) * dt;
    this.pitch += this.pitchV * dt; this.roll += this.rollV * dt; this.heave += (-(down / 40000) * .035 + jy * .05 - this.heave) * Math.min(1, dt * 30);
    const hf = T.heightP(p, p.d + S.a * sE) + grade * S.a * cE, hr = T.heightP(p, p.d - S.b * sE) - grade * S.b * cE;
    this.y = (hf * S.b + hr * S.a) / S.wheelbase; const k2 = Math.min(1, dt * 22); this.roadPitch += (Math.atan2(hf - hr, S.wheelbase) - this.roadPitch) * k2; this.roadRoll += (-bank * cE + grade * sE * 0 - this.roadRoll) * k2;
    this.stuck = this.speed < 2.5 && !this.held ? this.stuck + dt : 0;
  }

  #gearbox(dt, thr, brk, wr) {
    if (this.shift > 0) { this.shift -= dt; }
    this.shiftWait = Math.max(0, (this.shiftWait || 0) - dt);
    const inp = this.inp, g = this.gear;
    if (inp.reverse && this.u < 1.5) { this.gear = -1; return; }
    if (g < 0) { if (!inp.reverse) this.gear = 1; return; }
    const kin = k => Math.abs(this.u) / S.R * RATIO[k] * 30 / Math.PI;
    let ng = g;
    if (this.assist.gears) {
      if (g < 8 && kin(g) > S.shiftUp && this.shiftWait <= 0 && thr > .2) ng = g + 1;
      else if (g > 1 && this.shiftWait <= 0 && kin(g - 1) < (brk > .1 ? 10900 : 9300)) ng = g - 1;
    } else {
      if (inp.up && g < 8) ng = g + 1; if (inp.down && g > 1 && kin(g - 1) < 13200) ng = g - 1; inp.up = inp.down = false;
    }
    if (ng !== g) { this.shiftDir = ng - g; this.gear = ng; this.shift = .045; this.shiftWait = ng > g ? .16 : .085; this.shiftEvt = (this.shiftEvt || 0) + 1; }
  }
}
