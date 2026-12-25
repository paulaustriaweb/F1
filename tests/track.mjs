import { Track } from '../src/track/Track.js'; import { CIRCUITS } from '../src/data/circuits.js'; import { lapTime } from '../src/track/raceline.js';
for (const c of CIRCUITS) {
  const t0 = performance.now(), T = new Track(c), ms = performance.now() - t0, v = T.profiles[0].v;
  let mk = 0, bad = 0, minOut = 1e9; for (let i = 0; i < T.N; i++) { mk = Math.max(mk, Math.abs(T.line.k[i])); if (T.line.n[i] > T.wL[i] - .9 || T.line.n[i] < -T.wR[i] + .9) bad++; minOut = Math.min(minOut, T.barL[i] - T.wL[i], T.barR[i] - T.wR[i]); }
  console.log(c.id.padEnd(12), 'L', T.L.toFixed(0), 'N', T.N, 'ms', ms.toFixed(0), '| lap', T.profiles.map(p => lapTime(T.line, p.v).toFixed(1)).join(' '), '| vmax', (Math.max(...v) * 3.6).toFixed(0), 'vmin', (Math.min(...v) * 3.6).toFixed(0), 'minR', (1 / mk).toFixed(1), 'bad', bad, 'minBar', minOut.toFixed(1), 'grade', (Math.max(...T.grade.map(Math.abs)) * 100).toFixed(0) + '%', 'pit', T.pit.in, T.pit.out, 'zones', T.zones.map(z => z.s0.toFixed(0) + '+' + z.len.toFixed(0)).join(' '));
  console.log('   ', T.corners.map(q => { const i = T.idx(q.s); let m = 1e9; for (let j = -24; j < 24; j++) m = Math.min(m, v[(i + j + T.N) % T.N]); return q.name + ' ' + (m * 3.6).toFixed(0); }).join(', '));
}
