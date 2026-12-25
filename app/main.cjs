// Windows app shell: shows the finished single-file game in its own window. No internet access, no other pages.
const { app, BrowserWindow, protocol, net, ipcMain, Menu, powerSaveBlocker, screen, session } = require('electron'); const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
app.commandLine.appendSwitch('force_high_performance_gpu'); app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
protocol.registerSchemesAsPrivileged([{ scheme: 'apex', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const GAME = path.join(__dirname, '..', 'dist', 'index.html'), STATE = () => path.join(app.getPath('userData'), 'window.json'); let win = null, crashes = 0;
const load = () => { try { const s = JSON.parse(fs.readFileSync(STATE(), 'utf8')); return s && typeof s === 'object' ? s : {}; } catch { return {}; } };
const save = () => { if (!win || win.isDestroyed()) return; try { fs.writeFileSync(STATE(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized(), full: win.isFullScreen() })); } catch { } };
const visible = s => Number.isFinite(s.x) && Number.isFinite(s.y) && s.width >= 640 && s.height >= 400 && screen.getAllDisplays().some(({ workArea: a }) => s.x < a.x + a.width - 100 && s.x + s.width > a.x + 100 && s.y >= a.y - 20 && s.y < a.y + a.height - 100);

function open() {
  const s = load(), ok = visible(s); win = new BrowserWindow({ ...(ok ? { x: s.x, y: s.y, width: s.width, height: s.height } : { width: 1280, height: 720 }), minWidth: 640, minHeight: 400, show: false, backgroundColor: '#0b0c10', title: 'APEX 26', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  const quiet = app.commandLine.hasSwitch('quiet-test'); // used by tests/app.mjs: keeps the window off the screen
  win.once('ready-to-show', () => { if (quiet) { win.setBounds({ x: -4000, y: 0, width: 1280, height: 720 }); win.showInactive(); return; } if (s.full) win.setFullScreen(true); else if (s.max !== false) win.maximize(); win.show(); win.focus(); }); win.on('close', () => quiet || save()); win.on('closed', () => win = null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('apex://game/')) e.preventDefault(); });
  win.webContents.on('before-input-event', (e, k) => { if (k.type !== 'keyDown') return; if (k.key === 'F11' || (k.alt && k.key === 'Enter')) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  win.webContents.on('render-process-gone', (_, d) => { if (d.reason !== 'clean-exit' && crashes++ < 3) win?.webContents.reload(); }); win.loadURL('apex://game/index.html');
}
if (!app.requestSingleInstanceLock()) app.quit(); else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null); session.defaultSession.setPermissionRequestHandler((_, p, done) => done(p === 'fullscreen')); session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: /^(https?|wss?|ftp):/.test(d.url) }));
    protocol.handle('apex', r => new URL(r.url).pathname === '/index.html' ? net.fetch(pathToFileURL(GAME).href) : new Response('Not found', { status: 404 }));
    ipcMain.on('quit', () => app.quit()); ipcMain.on('fullscreen', () => win?.setFullScreen(!win.isFullScreen())); powerSaveBlocker.start('prevent-display-sleep'); open();
  }); app.on('window-all-closed', () => app.quit());
}
