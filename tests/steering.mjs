// How well the car turns for a person at each driving level, using the game's own input, help and physics code. node tests/steering.mjs [check|step|laps|all] [circuit]. check: passes or fails, for npm test
import { build } from 'esbuild'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url';
globalThis.addEventListener ??= () => { }; globalThis.document ??= { body: { classList: { contains: () => false } }, addEventListener() { }, documentElement: {} };
const out = path.join(os.tmpdir(), 'apex-steer-' + process.pid + '.mjs'); await build({ stdin: { contents: "export { Game, PRESETS, DEFAULTS } from './src/game/Game.js'; export { Input } from './src/game/Input.js'; export { Track } from './src/track/Track.js'; export { CIRCUITS } from './src/data/circuits.js'; export { Car } from './src/physics/Car.js'; export { Env } from './src/physics/Env.js'; export { Driver } from './src/physics/Driver.js';", resolveDir: process.cwd() }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error' });
const { Game, PRESETS, DEFAULTS, Input, Track, CIRCUITS, Car, Env, Driver } = await import(pathToFileURL(out)); fs.unlinkSync(out);
const DT = 1 / 200, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), mode = process.argv[2] || 'all', where = process.argv[3] || 'silverstone';
/** One car, one player. Frames at 60 a second like the game. */
export function rig(T, level, wet = 0) {
  const car = new Car(T, 1); car.setup(wet > .5 ? 'W' : 'M'); car.wearRate = 0; const env = new Env(); env.wet = wet; env.windKmh = 0; const input = new Input(), set = { ...DEFAULTS, ...PRESETS[level] }; input.device = 'keys';
  const g = { set, world: { T }, race: { cars: [car], env }, me: { car }, input, want: null, helper: null, help: Game.prototype.help }; Object.assign(car.assist, Game.prototype.assists.call(g)); let acc = 0;
  g.frame = () => { const dt = 1 / 60, inp = input.poll(dt, Math.abs(car.u)), i = car.inp; i.throttle = inp.thr; i.steer = inp.steer; i.boost = inp.boost; g.help(inp, i, car, dt); i.brake = inp.brk; i.xmode = 'auto'; if (car.gear >= car.autoGear) { } acc += dt; while (acc >= DT) { car.assist.gears = true; car.step(DT, env); acc -= DT; } }; g.key = (c, on) => on ? input.k.add(c) : input.k.delete(c); g.car = car; return g;
}
const def = CIRCUITS.find(c => c.id === where);
if (mode === 'step' || mode === 'all') {
  const T = new Track(CIRCUITS.find(c => c.id === 'monza')); T.surface = () => 0; console.log('Holding left with the accelerator down, then with it lifted. Seconds to reach 90% of full cornering, best cornering force, degrees turned after 1 s and 2 s');
  for (const level of ['easy', 'normal', 'real']) for (const kmh of [80, 150, 220, 290]) { const row = []; for (const gas of [true, false]) { const g = rig(T, level), c = g.car; g.set.brakes = false; if (level === 'easy') g.set.steer = 1; c.reset(300, 0, kmh / 3.6); g.key('ArrowUp', gas); for (let i = 0; i < 6; i++) g.frame(); g.key('ArrowLeft', true); const p0 = c.psi, ay = []; let d1 = 0, d2 = 0; for (let i = 0; i < 120; i++) { g.frame(); ay.push(Math.abs(c.ayf) / 9.81); if (i === 59) d1 = wrap(c.psi - p0); } d2 = c.psi - p0; const pk = Math.max(...ay), t90 = ay.findIndex(a => a > pk * .9) / 60; row.push(`${t90.toFixed(2)} s  ${pk.toFixed(1)} g  ${Math.abs(d1 * 57.3).toFixed(0).padStart(3)}  ${Math.abs(d2 * 57.3).toFixed(0).padStart(3)} deg  ends ${(c.u * 3.6).toFixed(0)}`); } console.log(`${level.padEnd(7)} ${kmh} km/h | gas ${row[0]} | lifted ${row[1]}`); }
}
if (mode === 'step' || mode === 'all') {
  const T = new Track(CIRCUITS.find(c => c.id === 'monza')); T.surface = () => 0; console.log('\nBraking hard and turning left together from speed. Degrees turned, and seconds with a front wheel locked, until 60 km/h'); const wide = {};
  for (const level of ['easy', 'normal', 'real']) for (const wet of [0, .7]) { const g = rig(T, level, wet), c = g.car; g.set.brakes = false; if (level === 'easy') g.set.steer = 1; c.reset(300, 0, 200 / 3.6); g.key('ArrowDown', true); for (let i = 0; i < 12; i++) g.frame(); g.key('ArrowLeft', true); const p0 = c.psi, x0 = c.x, z0 = c.z; let t = 0, lock = 0; while (c.u > 60 / 3.6 && t < 6) { g.frame(); t += 1 / 60; if (c.kappa[0] < -.3 || c.kappa[1] < -.3) lock += 1 / 60; } console.log(`${level.padEnd(7)} ${wet ? 'wet' : 'dry'} | ${Math.abs((c.psi - p0) * 57.3).toFixed(0).padStart(4)} deg in ${t.toFixed(1)} s, ${Math.hypot(c.x - x0, c.z - z0).toFixed(0)} m, locked ${lock.toFixed(1)} s`); }
}
if (mode === 'laps' || mode === 'all') {
  /** A beginner on a keyboard: sees things late, presses keys fully, brakes late. brakes=false never brakes and only lifts off. */
  const lap = (T, level, who, wet, secs = 110) => {
    const g = rig(T, level, wet), c = g.car, D = new Driver(c, .8, 3), want = {}, line = T.line.n, q = []; c.reset(T.L - 60, line[0], 40); let sNow = 0, off = 0, lost = 0, spin = 0, dist = 0, last = c.p.s, cool = 0;
    for (let n = 0; n < secs * 60; n++) {
      if (n % 6 === 0) { const r = c.inp; c.inp = want; D.pace = .97; D.speedCap = 1e9; D.rev = 0; D.update(.1, null, g.race.env); c.inp = r; q.push({ s: want.steer, b: want.brake, t: want.throttle }); const o = q[Math.max(0, q.length - 1 - who.late)]; sNow = o.s; const br = who.brakes && o.b > .3; g.key('ArrowDown', br); g.key('ArrowUp', !br && (!who.lifts || o.t > .3)); }
      { const cap = 1 - .32 * clamp((c.u - 40) / 50), e = clamp(sNow, -cap, cap) - g.input.steer; g.key('ArrowLeft', sNow > .05 && e > -.04); g.key('ArrowRight', sNow < -.05 && e < .04); }
      g.frame(); let ds = c.p.s - last; if (ds < -T.L / 2) ds += T.L; if (ds > T.L / 2) ds -= T.L; dist += ds; last = c.p.s; const out = c.p.d > T.wL[c.p.i] + 1 || c.p.d < -T.wR[c.p.i] - 1; if (out) off += 1 / 60; const sl = Math.abs(Math.atan2(c.v, Math.max(c.u, 3))); cool -= 1 / 60;
      if (process.env.WHERE && cool < 0 && (sl > .8 || c.u < 3 || out && c.p.d > T.wL[c.p.i] + 9 || c.p.d < -T.wR[c.p.i] - 9)) console.log('   ', level, sl > .8 ? 'spun' : 'ran off', 's', c.p.s.toFixed(0), (c.u * 3.6).toFixed(0) + ' km/h', 'brake', g.input.brk.toFixed(1), 'gas', g.input.thr.toFixed(1), 'steer', g.input.steer.toFixed(1));
      if (cool < 0 && (sl > .8 || c.u < 3 || c.p.d > T.wL[c.p.i] + 9 || c.p.d < -T.wR[c.p.i] - 9)) { sl > .8 ? spin++ : lost++; c.reset(c.p.s, T.at(line, c.p.s), 20); last = c.p.s; q.length = 0; cool = 2; }
    } return { off: off / secs * 100, lost, spin, kmh: dist / secs * 3.6 };
  };
  const people = { 'quick, brakes': { late: 1, brakes: true, lifts: true }, 'slow, brakes': { late: 2, brakes: true, lifts: true }, 'quick, only lifts': { late: 1, brakes: false, lifts: true }, 'slow, only lifts': { late: 2, brakes: false, lifts: true } }; console.log(`\nBeginner on ${where}: share of time off the track, times lost it (ran off + spun), average speed`); const T = new Track(def);
  const levels = process.env.LEVEL?.split(',') || ['easy', 'normal', 'real']; for (const wet of [0, .6]) for (const level of levels) console.log(`${wet ? 'wet' : 'dry'} ${level.padEnd(7)}` + Object.entries(people).map(([n, w]) => { const r = lap(T, level, w, wet); return `| ${n}: off ${r.off.toFixed(0).padStart(2)}%  ${r.lost}+${r.spin}  ${r.kmh.toFixed(0)} km/h `; }).join(''));
}
if (mode === 'check') {
  let bad = 0; const ok = (n, v) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n); }, T = new Track(def), at = (a, s) => T.at(a, s);
  /** Someone who aims for the middle of the road, 0.2 s late, and slows down by what they see of the bend. Shares nothing with the computer drivers or the guide. */
  const N = Math.ceil(T.L / 4), bend = new Float64Array(N), pt = s => ({ ...T.point((s + T.L) % T.L, 0, {}) }); for (let i = 0; i < N; i++) { const a = pt(i * 4 - 8), b = pt(i * 4), c = pt(i * 4 + 8), A = Math.hypot(b.x - a.x, b.z - a.z), B = Math.hypot(c.x - b.x, c.z - b.z), C = Math.hypot(c.x - a.x, c.z - a.z); bend[i] = 2 * Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / (A * B * C); }
  const LATE = +(process.env.LATE ?? 2), CARE = +(process.env.CARE ?? .8);
  const middle = (level, change, secs = 75) => {
    const g = rig(T, level), c = g.car, q = [], p = {}; change?.(g); c.reset(T.L - 60, 0, 40); let lost = 0, cool = 0, s = 0, off = 0;
    for (let n = 0; n < secs * 60; n++) {
      if (n % 6 === 0) { const u = Math.max(c.u, 5), L = clamp(6 + u * .38, 9, 42); T.point(c.p.s + L, 0, p); const al = wrap(Math.atan2(p.x - c.x, p.z - c.z) - Math.atan2(c.u * Math.sin(c.psi) + c.v * Math.cos(c.psi), c.u * Math.cos(c.psi) - c.v * Math.sin(c.psi))), k = 2 * Math.sin(al) / L; let v = 95; for (let d = 0; d < 190; d += 8) { const kk = bend[Math.floor(((c.p.s + d) % T.L) / 4) % N], g0 = 16 * CARE, g1 = .0042 * CARE, vc = Math.sqrt(g0 / Math.max(kk - g1, g0 / 9025)); v = Math.min(v, Math.sqrt(vc * vc + 2 * 19 * Math.max(0, d - u * .35))); } q.push([clamp(k * u * u / (15 + u * u * .0042), -1, 1), v - u]); const o = q[Math.max(0, q.length - 1 - LATE)]; s = o[0]; g.key('ArrowUp', o[1] > 0); g.key('ArrowDown', o[1] < -3); }
      const e = s - g.input.steer; g.key('ArrowLeft', s > .06 && e > -.05); g.key('ArrowRight', s < -.06 && e < .05); g.frame(); cool -= 1 / 60; const out = c.p.d > T.wL[c.p.i] + 1 || c.p.d < -T.wR[c.p.i] - 1; if (out) off++;
      if (cool < 0 && (Math.abs(Math.atan2(c.v, Math.max(c.u, 3))) > .8 || c.u < 3 || c.p.d > T.wL[c.p.i] + 9 || c.p.d < -T.wR[c.p.i] - 9)) { lost++; c.reset(c.p.s, 0, 20); q.length = 0; cool = 2; }
    } return { lost, off: off / secs / .6 };
  }, say = r => `lost the car ${r.lost} times, ${r.off.toFixed(0)}% off the track`;
  const n1 = middle('normal'), n0 = middle('normal', g => { g.help = () => { }; }), r1 = middle('real'), r0 = middle('real', g => { Object.assign(g.car.assist, { tc: 0, abs: 0, stab: 0, steer: 0 }); }), e1 = middle('easy');
  ok('Easy: ' + say(e1), !e1.lost); ok(`Normal: ${say(n1)} (without the guide: ${say(n0)})`, n1.lost <= 1 && n1.off <= 6 && n1.off < n0.off + .5); ok(`Real on keys: ${say(r1)} (with nothing at all: ${say(r0)})`, r1.lost <= 8 && r1.lost < r0.lost / 3);
  // the guide must never win against the driver
  for (const level of ['easy', 'normal', 'real']) { let min = 1e9; for (let s = 50; s < T.L; s += 97) { const go = key => { const g = rig(T, level), c = g.car; g.set.brakes = false; c.reset(s, 0, 42); for (let i = 0; i < 30; i++) { g.key(key, true); g.frame(); } return c.psi; }; min = Math.min(min, wrap(go('ArrowLeft') - go('ArrowRight')) * 57.3); } ok(`${level}: left and right always turn the car their own way, at least ${min.toFixed(0)} degrees apart after half a second`, min > (level === 'easy' ? 5 : 12)); }
  { const g = rig(T, 'real'); g.input.device = 'pad'; const a = Game.prototype.assists.call(g); ok('Real on a gamepad has no help', !a.tc && !a.abs && !a.stab && !a.steer); }
  console.log(bad ? bad + ' failed' : 'all steering checks passed'); process.exit(bad ? 1 : 0);
}
