import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css' };
const bootstrap = `import { mount } from './app.js';
import { createClient } from '/fake-supabase.mjs';
mount(createClient({ demo: true }), undefined, { plannerStorage: localStorage, onboarding: true });`;

const demoNotice = `<aside class="muted" aria-label="Ambiente de demonstração">
  Prévia com dados fictícios. Use <strong>a@example.invalid</strong>, <strong>b@example.invalid</strong> ou <strong>c@example.invalid</strong>
  com a senha <strong>teste</strong>. Evite inserir dados pessoais nesta prévia.
</aside>`;

createServer(async (request, response) => {
  response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; connect-src 'none'");
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    const isIndex = path === '/' || path === '/index.html';
    let body;
    if (isIndex) {
      body = (await readFile(new URL('index.html', root), 'utf8')).replace('<main id="main">', '<main id="main">' + demoNotice);
    } else if (path === '/src/bootstrap.js') {
      body = bootstrap;
    } else if (path === '/fake-supabase.mjs') {
      body = await readFile(new URL('fake-supabase.mjs', import.meta.url));
    } else if (/^\/src\/(?:(?:modules|planner|life)\/)?[a-z-]+\.(?:js|css)$/.test(path) && !['/src/client.js', '/src/deployment.js'].includes(path)) {
      body = await readFile(new URL('.' + path, root));
    } else {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Content-Type', types[isIndex ? 'html' : path.split('.').at(-1)] + '; charset=utf-8');
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(Number(process.env.PORT ?? 3000), '0.0.0.0', () => console.log('Prévia fictícia em ' + fileURLToPath(root)));
