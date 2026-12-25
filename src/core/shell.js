/** What makes the web page behave like an installed app: full screen, landscape, install button, offline copy, no accidental zooming. */
const D = document, R = D.documentElement, N = navigator, no = () => { };
export const framed = (() => { try { return window.top !== window; } catch { return true; } })();
export const iOS = /iPhone|iPad|iPod/.test(N.userAgent) || N.platform === 'MacIntel' && N.maxTouchPoints > 1;
export const installed = !!window.APEX_APP || N.standalone === true || matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches;

export const canFull = () => !!window.APEX_APP || !!(D.fullscreenEnabled && R.requestFullscreen) || !!(D.webkitFullscreenEnabled && R.webkitRequestFullscreen);
export const isFull = () => !!(D.fullscreenElement || D.webkitFullscreenElement);
/** Must be called from a tap or key press, or the browser refuses. Phones also turn to landscape where the browser allows it. */
export async function enterFull(land) {
  if (window.APEX_APP || !canFull()) return; try { if (!isFull()) await (R.requestFullscreen ? R.requestFullscreen({ navigationUI: 'hide' }) : R.webkitRequestFullscreen()); if (land) await screen.orientation?.lock?.('landscape'); } catch { }
}
export function leaveFull() { try { if (isFull()) (D.exitFullscreen || D.webkitExitFullscreen).call(D)?.catch?.(no); } catch { } }
export function toggleFull() { if (window.APEX_APP) return window.APEX_APP.fullscreen(); isFull() ? leaveFull() : enterFull(false); }

/** iPhone browsers have no full-screen button for games. There the Home Screen icon is the only way. */
export const needsHomeScreen = () => iOS && !installed && !framed && !canFull();
let ask = null, tell = no; export const canInstall = () => !!ask, onInstall = f => { tell = f; };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; tell(); }); addEventListener('appinstalled', () => { ask = null; tell(); });
export async function install() { const e = ask; if (!e) return; ask = null; try { await e.prompt(); await e.userChoice; } catch { } tell(); }

let lock = null, want = false; const wake = async () => { try { if (want && !lock && D.visibilityState === 'visible' && N.wakeLock) { lock = await N.wakeLock.request('screen'); lock.addEventListener('release', () => lock = null); if (!want) lock.release(); } } catch { lock = null; } };
/** Stops the screen dimming during a race. */
export function awake(on) { want = on; if (on) wake(); else lock?.release().catch(no); } D.addEventListener('visibilitychange', wake);

/** The stylesheet stops zooming in browsers that follow touch-action. These cover the ones that do not. */
export function noZoom() {
  const stop = e => { if (e.cancelable) e.preventDefault(); }, o = { passive: false }; for (const t of ['gesturestart', 'gesturechange', 'gestureend']) D.addEventListener(t, stop, o);
  D.addEventListener('touchmove', e => { if (e.touches.length > 1 || e.scale && e.scale !== 1) stop(e); }, o); D.addEventListener('dblclick', stop, o); D.addEventListener('contextmenu', e => { if (!e.target.matches?.('input')) stop(e); }); D.addEventListener('focusout', () => scrollTo(0, 0));
}

/** On a website: lets the browser install the game and keep an offline copy. Not used in the Windows app, in an embedded page or for a file opened from disk. */
if (!framed && !window.APEX_APP && /^https?:$/.test(location.protocol)) {
  const m = D.createElement('link'); m.rel = 'manifest'; m.href = 'manifest.webmanifest'; D.head.append(m);
  if (N.serviceWorker && (location.protocol === 'https:' || /[?&]pwa\b/.test(location.search))) addEventListener('load', () => N.serviceWorker.register('sw.js').catch(no));
}
