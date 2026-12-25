import { clamp } from '../core/util.js';
const H = s => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstChild; };
const chev = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`, LEFT = chev('M15 4 7 12l8 8'), RIGHT = chev('M9 4l8 8-8 8');

/**
 * On-screen controls for phones and tablets. The left thumb steers and the right thumb works the pedals.
 * Every control follows a finger that slides, so a thumb can roll from the accelerator to the brake, or up onto Boost, without lifting.
 */
export class Touch {
  constructor(ui) {
    this.ui = ui; const g = this.g = ui.g, T = this.T = g.input.touch = { on: false, slide: true, auto: false, steer: 0, dir: 0, gas: false, brake: false, boost: false };
    const el = this.el = H(`<div class="touch hid">
      <div class="st"><div class="base">${LEFT}<i></i>${RIGHT}</div></div>
      <div class="ar"><div data-d="1" aria-label="Steer left">${LEFT}</div><div data-d="-1" aria-label="Steer right">${RIGHT}</div></div>
      <div class="pd dsp"><div class="bo" data-p="boost"><span>Boost</span></div><div class="bk" data-p="brake"><span>Brake</span></div><div class="gs" data-p="gas"><span>Gas</span></div></div>
      <div class="tb"><button data-c="KeyP">Pit</button><button data-c="KeyR">Reset</button><button data-c="KeyC">View</button><button data-c="Escape">Pause</button></div></div>`);
    el.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false }); // no zoom, no text menu, no swipe back
    addEventListener('pointerdown', () => { if (!ui.touch) return; g.input.device = 'touch'; this.quiet(false); if (g.state === 'race' && g.intro > 0) g.intro = .01; }, true); // any touch brings the controls back after a gamepad was used, and skips the parade
    this.steering(el.querySelector('.st')); this.group(el.querySelector('.ar'), q => { T.dir = q.reduce((a, b) => a + +b.dataset.d, 0); }); this.group(el.querySelector('.pd'), q => { for (const k of ['gas', 'brake', 'boost']) T[k] = q.some(b => b.dataset.p === k); });
    el.querySelectorAll('.tb button').forEach(b => { b.onpointerdown = e => { e.preventDefault(); this.press(b.dataset.c); }; }); this.pit = el.querySelector('[data-c=KeyP]'); ui.root.prepend(el); this.apply(); // below the race display, so the tyre choices stay in reach of a finger
  }
  /** Slide steering: the wheel appears under the thumb wherever it lands, and trails behind when the thumb moves past full lock. */
  steering(z) {
    const T = this.T, base = z.firstElementChild, knob = base.querySelector('i'); let id = null, ox = 0, R = 60, rx = 0;
    const put = x => { let d = x - ox; if (Math.abs(d) > R) { ox = x - Math.sign(d) * R; d = Math.sign(d) * R; } const v = d / R; T.steer = -Math.sign(v) * Math.pow(Math.abs(v), 1.35); base.style.transform = `translate(${ox - rx}px,${this.ry}px)`; knob.style.transform = `translateX(${v * base.offsetWidth * .3}px)`; };
    const drop = this.dropWheel = () => { id = null; T.steer = 0; z.classList.remove('on'); base.style.transform = knob.style.transform = ''; };
    z.onpointerdown = e => { if (id !== null) return; id = e.pointerId; try { z.setPointerCapture(id); } catch { } base.style.transform = ''; const r = base.getBoundingClientRect(); rx = r.x + r.width / 2; ox = e.clientX; this.ry = clamp(e.clientY - r.y - r.height / 2, -innerHeight, 0); R = clamp(Math.min(innerWidth, innerHeight) * .17, 48, 96) / this.g.set.tsens; z.classList.add('on'); put(e.clientX); };
    z.onpointermove = e => { if (e.pointerId === id) put(e.clientX); }; z.onpointerup = z.onpointercancel = z.onlostpointercapture = e => { if (e.pointerId === id) drop(); };
  }
  /** A set of buttons that share fingers: each finger presses whichever button it is on, or nearest to. */
  group(z, set) {
    const all = [...z.children], at = new Map(); let rects = []; const tell = () => { const q = [...new Set(at.values())]; all.forEach(b => b.classList.toggle('on', q.includes(b))); set(q); };
    const near = (x, y, old) => { let best = old, bd = 1e9; for (const [b, r] of rects) { const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) - (b === old ? 6 : 0); if (d < bd) { bd = d; best = b; } } return best; };
    z.onpointerdown = e => { try { z.setPointerCapture(e.pointerId); } catch { } rects = all.filter(b => b.offsetWidth).map(b => [b, b.getBoundingClientRect()]); at.set(e.pointerId, near(e.clientX, e.clientY)); tell(); };
    z.onpointermove = e => { const o = at.get(e.pointerId); if (!o) return; const b = near(e.clientX, e.clientY, o); if (b !== o) { at.set(e.pointerId, b); tell(); } }; z.onpointerup = z.onpointercancel = z.onlostpointercapture = e => { if (at.delete(e.pointerId)) tell(); };
    (this.drops || (this.drops = [])).push(() => { at.clear(); tell(); });
  }
  press(c) { const g = this.g, ui = this.ui; if (c === 'Escape' && g.state === 'results') { if (ui.back) { ui.back = 0; ui.on_results(); } return; } g.input.hit.add(c); }
  /** Lets go of everything. A phone call or a pause can swallow the moment a finger lifts. */
  release() { this.dropWheel(); this.drops.forEach(f => f()); }
  /** Puts the player's choices on screen. */
  apply() { const s = this.g.set, T = this.T; T.slide = s.tsteer !== 'buttons'; T.auto = s.tgas === 'auto'; this.el.classList.toggle('btn-steer', !T.slide); this.el.classList.toggle('auto-gas', T.auto); this.release(); }
  /** Hides the driving controls while a gamepad or keyboard is in use. */
  quiet(on) { if (this.q !== on) { this.q = on; this.el.classList.toggle('quiet', on); } }
  session(kind) { this.el.classList.remove('hid', 'idle'); this.pit.classList.toggle('hid', kind !== 'race'); this.release(); }
  frame() { const g = this.g, d = g.input.device; if (d !== 'touch') this.quiet(true); const p = !!g.me?.pitReq; if (this.pr !== p) { this.pr = p; this.pit.classList.toggle('on', p); } }
}
