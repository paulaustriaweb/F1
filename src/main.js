import './ui/style.css'; import { Game } from './game/Game.js'; import { UI } from './ui/UI.js';
const start = () => {
  let g; try { if (new URLSearchParams(location.search).has('nogl')) throw new Error('WebGL switched off for a test'); g = window.GAME = new Game(document.getElementById('gl')); } catch (e) {
    console.error(e); document.getElementById('ui').innerHTML = '<div class="shade fatal"><div class="dlg"><h1>This computer cannot show the game</h1><div class="body"><p>APEX 26 needs WebGL 2 graphics, and they are not available here.</p><p>Update your graphics driver, or use the latest Chrome or Edge with hardware acceleration switched on in its settings.</p></div><button class="btn pri" onclick="location.reload()">Try again</button></div></div>'; return;
  }
  const ui = window.UI_ = new UI(g, document.getElementById('ui')); let bad = 0; // frames failed in a row
  const loop = t => {
    requestAnimationFrame(loop); if (bad > 40) return;
    try { g.frame(t); bad = 0; } catch (e) { if (!g.err) { g.err = e; console.error(e); } if (++bad === 40) { bad = 41; ui.on_fatal('The game ran into a problem: ' + e.message); } }
  };
  requestAnimationFrame(loop); ui.boot();
};
start();

