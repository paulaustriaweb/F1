// Bundles the game into ONE self-contained HTML file (no network needed). --serve adds a live-reloading dev server.
import { build } from 'esbuild'; import fs from 'fs'; import http from 'http'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), serve = process.argv.includes('--serve');
const PORT = +process.env.PORT || 5180, web = path.join(root, 'web'), TYPES = { '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
let html = '<!doctype html><meta charset=utf-8><body style="background:#111;color:#eee;font:16px sans-serif;padding:40px">Building the first version…', err = '';
async function make() {
  const r = await build({ entryPoints: [path.join(root, 'src/main.js')], bundle: true, write: false, outdir: 'out', format: 'iife', minify: !serve, legalComments: 'none', target: 'es2022', loader: { '.woff2': 'dataurl', '.glsl': 'text' }, logLevel: 'silent' });
  const js = r.outputFiles.find(f => f.path.endsWith('.js')).text.replace(/<\/script/gi, '<\\/script'), css = r.outputFiles.find(f => f.path.endsWith('.css'))?.text || '';
  const tpl = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  return tpl.replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
}
if (!serve) {
  const out = await make(); fs.mkdirSync(path.join(root, 'dist'), { recursive: true }); fs.writeFileSync(path.join(root, 'dist/index.html'), out); fs.cpSync(web, path.join(root, 'dist'), { recursive: true }); // web/ holds the icons, manifest and offline helper for the website
  fs.writeFileSync(path.join(root, 'APEX 26.html'), out); console.log('Built', (out.length / 1024).toFixed(0) + ' kB -> "APEX 26.html"');
} else {
  const clients = new Set(); let timer = 0;
  const go = async () => { try { html = await make(); err = ''; console.log('built', (html.length / 1024).toFixed(0) + ' kB'); for (const c of clients) c.write('data: reload\n\n'); } catch (e) { err = e.message; console.error('BUILD ERROR', err); } };
  await go(); fs.watch(path.join(root, 'src'), { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(go, 400); });
  http.createServer((q, s) => {
    if (q.url === '/__live') { s.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); clients.add(s); q.on('close', () => clients.delete(s)); return; }
    if (/^\/__(keybot|ff|touch)\.js$/.test(q.url)) { s.writeHead(200, { 'content-type': 'text/javascript' }); s.end(fs.readFileSync(path.join(root, 'tests', q.url.slice(3)))); return; }
    if (q.url === '/__status') { s.end(err || 'ok'); return; }
    const file = path.join(web, path.basename(q.url.split('?')[0])); if (TYPES[path.extname(file)] && fs.existsSync(file)) { s.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-store' }); s.end(fs.readFileSync(file)); return; }
    if (q.url.startsWith('/favicon')) { s.writeHead(204); s.end(); return; }
    const live = q.url.includes('nolive') ? '' : '<script>new EventSource("/__live").onmessage=()=>location.reload()</script>';
    s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); s.end(html + live);
  }).listen(PORT, 'localhost', () => console.log('http://localhost:' + PORT));
}
