import { Track } from '../src/track/Track.js'; import { CIRCUITS } from '../src/data/circuits.js'; import { lapTime } from '../src/track/raceline.js';
import { Car } from '../src/physics/Car.js'; import { Env } from '../src/physics/Env.js'; import { Driver } from '../src/physics/Driver.js';
const only = process.argv[2], comp = process.argv[3] || 'M', wet = +(process.argv[4] || 0), skill = +(process.argv[5] || 1);
for (const cd of CIRCUITS) {
  if (only && only !== 'all' && cd.id !== only) continue;
  const T = new Track(cd), car = new Car(T, 1); car.setup(comp); car.reset(T.L - 40, T.line.n[0], 60); car.wearRate = 0;
  const env = new Env(); env.wet = wet; env.windKmh = 0; env.rain = wet > .5 ? .8 : wet > 0 ? wet : 0; env.air = cd.temp;
  const D = new Driver(car, skill), dt = 1 / 200; let t = 0, laps = [], t0 = null, last = car.p.s, off = 0, maxE = 0, vmax = 0, gl = 0, gb = 0, ga = 0, slipMax = 0, log = [], cpu = performance.now();
  while (laps.length < 2 && t < 400) {
    if (Math.round(t / dt) % 4 === 0) D.update(dt * 4, [car], env); car.step(dt, env); t += dt;
    const s = car.p.s; if (last > T.L - 100 && s < 100) { if (t0 != null) laps.push(t - t0); t0 = t; } last = s;
    if (t > 3) { off += car.offtrack ? dt : 0; const e = Math.abs(car.p.d - T.line.n[car.p.i]); if (e > maxE) { maxE = e; log = [s.toFixed(0), car.p.d.toFixed(1), (car.kmh).toFixed(0)]; } vmax = Math.max(vmax, car.kmh); gl = Math.max(gl, Math.abs(car.ay) / 9.81); gb = Math.min(gb, car.ax / 9.81); ga = Math.max(ga, car.ax / 9.81); slipMax = Math.max(slipMax, Math.abs(Math.atan2(car.v, Math.max(car.u, 5)))); }
  }
  cpu = performance.now() - cpu;
  console.log(cd.id.padEnd(12), comp, 'wet', wet, '| laps', laps.map(x => x.toFixed(1)).join(' '), 'ideal', lapTime(T.line, T.profiles[0].v).toFixed(1), '| vmax', vmax.toFixed(0), 'g lat', gl.toFixed(1), 'brk', gb.toFixed(1), 'acc', ga.toFixed(1), '| off', off.toFixed(1), 's maxErr', maxE.toFixed(1), '@', log.join('/'), 'beta', (slipMax * 57).toFixed(0), 'T', [...car.temp].map(x => x.toFixed(0)).join(','), 'soc', (car.soc / 4e6).toFixed(2), 'us/step', (cpu / (t / dt) * 1000).toFixed(1));
}
