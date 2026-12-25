import { curve } from '../core/util.js';
// grip against water depth (0 dry .. 1 standing water), life = laps-fraction of race distance
export const COMPOUNDS = {
  S: { id: 'S', name: 'Soft', color: '#e8262b', mu: 1.035, life: .45, opt: 98, warm: 1.25, wet: [[0, 1], [.08, .9], [.25, .7], [.5, .53], [1, .4]] },
  M: { id: 'M', name: 'Medium', color: '#f5cf1b', mu: 1.012, life: .72, opt: 102, warm: 1, wet: [[0, 1], [.08, .895], [.25, .69], [.5, .52], [1, .4]] },
  H: { id: 'H', name: 'Hard', color: '#f2f2f2', mu: .99, life: 1.05, opt: 107, warm: .8, wet: [[0, 1], [.08, .89], [.25, .68], [.5, .51], [1, .39]] },
  I: { id: 'I', name: 'Inter', color: '#2fb24c', mu: 1, life: .8, opt: 80, warm: 1.2, wet: [[0, .87], [.1, .89], [.3, .86], [.5, .79], [.75, .7], [1, .6]] },
  W: { id: 'W', name: 'Wet', color: '#2a6fe0', mu: 1, life: 1, opt: 70, warm: 1.2, wet: [[0, .8], [.1, .82], [.3, .82], [.5, .81], [.75, .77], [1, .72]] },
};
export const wetGrip = (c, w) => curve(COMPOUNDS[c].wet, w);
export const bestTyre = w => w > .55 ? 'W' : w > .17 ? 'I' : 'M';
