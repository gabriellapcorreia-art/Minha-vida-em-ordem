import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { disposableBackend } from './disposable-proxy.mjs';
import { appIcon } from '../server/app-icon.mjs';

const root = new URL('../', import.meta.url);
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', png: 'image/png', woff2: 'font/woff2' };
const backend = disposableBackend(process.env);
const pwa = "import { registerPwa } from './planner/pwa.js';\nvoid registerPwa().catch(() => {});\n";
const pushKey = /^[A-Za-z0-9_-]{87}$/.test(process.env.MVO_PREVIEW_VAPID_PUBLIC ?? '') ? process.env.MVO_PREVIEW_VAPID_PUBLIC : null;
const bootstrap = pwa + (backend ? `import { mount } from './app.js';
import { supabaseRepository } from './planner/supabase-repository.js';
import '/supabase-sdk.js';
const db = globalThis.supabase.createClient(location.origin + '/backend', ${JSON.stringify(backend.apiKey)});
mount(db, undefined, { plannerRepository: supabaseRepository(db), onboarding: true, welcome: true, testAccess: ${process.env.MVO_PREVIEW_TEST_ACCESS === 'yes'}, pushKey: ${JSON.stringify(pushKey)} });
` : `import { mount } from './app.js';
import { createClient } from '/fake-supabase.mjs';
mount(createClient({ demo: true }), undefined, { plannerStorage: localStorage, onboarding: true });`);
const demoNotice = backend ? '<aside>Supabase descartável. Use somente contas fictícias.</aside>' :
  '<aside class="muted">Prévia fictícia. Contas a@example.invalid, b@example.invalid ou c@example.invalid, senha teste.</aside>';

const packageRoot = process.env.MVO_PREVIEW_STATIC_DIR;
const cert = process.env.MVO_PREVIEW_TLS_CERT;
const key = process.env.MVO_PREVIEW_TLS_KEY;
if ((cert || key || packageRoot) && !(cert && key && packageRoot && backend)) {
  throw new Error('O ensaio HTTPS precisa de pacote estático, certificado e Supabase descartável.');
}
const handler = async (request, response) => {
  response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; connect-src " + (backend ? "'self'" : "'none'"));
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const url = new URL(request.url, 'http://localhost');
    if (backend && await backend.proxy(request, response, url)) return;
    const path = url.pathname;
    if (path === '/mvo-sw.js') response.setHeader('Content-Security-Policy',
      "default-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'");
    const isIndex = path === '/' || path === '/index.html';
    let body;
    const font = /^\/public\/fonts\/(playfairdisplay|plusjakartasans)\.woff2$/.test(path);
    if (packageRoot) {
      const file = isIndex ? 'index.html' : path.slice(1);
      if (!font && !/^(?:(?:src\/(?:(?:modules|planner|life)\/)?[a-z-]+|offline|mvo-sw|manifest|apple-touch-icon|icon-(?:192|512)|(?:591\.)?supabase)\.(?:html|js|css|webmanifest|png)|index\.html)$/.test(file)) {
        response.writeHead(404).end();
        return;
      }
      body = await readFile(resolve(packageRoot,file));
    } else if (font) {
      body = await readFile(new URL('.' + path,root));
    } else if (isIndex) {
      body = (await readFile(new URL('index.html', root), 'utf8'))
        .replace('</head>', '<link rel="icon" href="/icon-192.png"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon-192.png"></head>')
        .replace('<main id="main">', '<main id="main">' + demoNotice);
    } else if (path === '/src/bootstrap.js') {
      body = bootstrap;
    } else if (path === '/fake-supabase.mjs' && !backend) {
      body = await readFile(new URL('fake-supabase.mjs', import.meta.url));
    } else if (backend && ['/supabase-sdk.js','/591.supabase.js'].includes(path)) {
      body = await readFile(new URL('node_modules/@supabase/supabase-js/dist/umd/' +
        (path === '/supabase-sdk.js' ? 'supabase.js' : '591.supabase.js'), root));
    } else if (['/manifest.webmanifest', '/mvo-sw.js', '/offline.html'].includes(path)) {
      body = await readFile(new URL('public' + path, root));
    } else if (path === '/icon-192.png' || path === '/icon-512.png') {
      body = appIcon(Number(path.match(/\d+/)[0]));
    } else if (/^\/src\/(?:(?:modules|planner|life)\/)?[a-z-]+\.(?:js|css)$/.test(path) && !['/src/client.js', '/src/deployment.js'].includes(path)) {
      body = await readFile(new URL('.' + path, root));
    } else {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Content-Type', types[isIndex ? 'html' : path.split('.').at(-1)]);
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
};
const server = cert ? createHttpsServer({cert:await readFile(cert),key:await readFile(key)},handler) : createServer(handler);
server.listen(Number(process.env.PORT ?? 3000), backend ? '127.0.0.1' : '0.0.0.0', () => {
  console.log('Prévia pronta na porta ' + server.address().port);
});
