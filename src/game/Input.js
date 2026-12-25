import { clamp, approach } from '../core/util.js';
/** Keyboard, gamepad and touch merged into one analogue state. */
export class Input {
  constructor() {
    this.k = new Set(); this.hit = new Set(); this.steer = 0; this.thr = 0; this.brk = 0; this.touch = null; this.sens = 1; this.pad = null; this.padPrev = []; this.device = 'keys';
    addEventListener('keydown', e => { if (e.target.matches?.('input[type=text]')) return; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code) && !document.body.classList.contains('menu')) e.preventDefault(); if (!e.repeat) this.hit.add(e.code); this.k.add(e.code); this.device = 'keys'; }); addEventListener('keyup', e => this.k.delete(e.code)); addEventListener('blur', () => { this.k.clear(); this.hold = false; });
  }
  down(...c) { return c.some(x => this.k.has(x)); }
  took(...c) { let r = false; for (const x of c) if (this.hit.delete(x)) r = true; return r; }
  poll(dt, speed) {
    const K = this, T = K.touch?.on && K.device === 'touch' ? K.touch : null, l = K.down('ArrowLeft', 'KeyA') || T?.dir > 0, r = K.down('ArrowRight', 'KeyD') || T?.dir < 0, dn = K.down('ArrowDown', 'KeyS') || !!T?.brake, up = K.down('ArrowUp', 'KeyW') || !!T && !dn && (T.gas || T.boost || T.auto), tgt = (l ? 1 : 0) - (r ? 1 : 0), cap = 1 - .32 * clamp((speed - 40) / 50); const rate = tgt === 0 ? 6.5 : Math.sign(tgt) !== Math.sign(this.steer) && this.steer !== 0 ? 9 : 3.4 - 1.1 * clamp(speed / 80); let steer = this.steer = T?.slide ? approach(this.steer, T.steer * cap, 12 * dt) : approach(this.steer, tgt * cap, rate * this.sens * dt), thr = this.thr = approach(this.thr, up ? 1 : 0, dt * (up ? 6 : 10)), brk = this.brk = approach(this.brk, dn ? 1 : 0, dt * (dn ? 6.5 : 12)); let boost = K.down('Space') || !!K.hold || !!T?.boost, back = K.down('KeyB');
    const p = this.pad = [...(navigator.getGamepads?.() || [])].find(g => g && g.connected && g.axes.length >= 2); if (p) { const b = i => p.buttons[i]?.value || 0, dz = v => Math.abs(v) < .08 ? 0 : (v - Math.sign(v) * .08) / .92, x = dz(p.axes[0]); if (Math.abs(x) > .02 || b(7) > .05 || b(6) > .05) this.device = 'pad'; if (this.device === 'pad') { steer = -Math.sign(x) * Math.pow(Math.abs(x), 1.55) * (1 - .15 * clamp((speed - 40) / 50)); thr = b(7); brk = b(6); boost = boost || b(0) > .5; back = back || b(11) > .5; } const map = { 2: 'KeyX', 3: 'KeyC', 4: 'KeyQ', 5: 'KeyE', 9: 'Escape', 12: 'KeyT', 13: 'KeyP', 14: 'Comma', 15: 'Period', 8: 'KeyR' }; p.buttons.forEach((q, i) => { if (q.pressed && !this.padPrev[i] && map[i] && !this.hush) this.hit.add(map[i]); this.padPrev[i] = q.pressed; }); } this.hush = false;
    return { steer: clamp(steer, -1, 1), thr, brk, boost, back };
  }
  rumble(a, b, ms = 80) { if (this.device === 'touch') { if (ms > 100 && navigator.userActivation?.hasBeenActive !== false) try { navigator.vibrate?.(Math.round(20 + 60 * clamp(a))); } catch { } return; } try { this.pad?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(a), weakMagnitude: clamp(b) }); } catch { } }
  flush() { this.hit.clear(); this.hush = true; } // hush: a button still held from the menu must not act in the race
}
