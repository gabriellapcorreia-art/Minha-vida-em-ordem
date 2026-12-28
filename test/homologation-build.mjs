import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appIcon } from '../server/app-icon.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));

export function publicKey(value = '') {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return value;
  try {
    const segments = value.split('.');
    const claims = JSON.parse(Buffer.from(segments[1],'base64url').toString());
    if (segments.length === 3 && segments.every(part => /^[A-Za-z0-9_-]+$/.test(part)) && claims.role === 'anon' &&
        Object.keys(claims).every(key => ['role','iss','exp','iat','ref'].includes(key))) return value;
  } catch {}
  throw new Error('Informe exclusivamente uma chave pública do Supabase dedicado.');
}

function backendUrl(value,loopback) {
  if (value === '/backend' && loopback) return value;
  const parsed = new URL(value);
  if (parsed.protocol !== 'https:' || parsed.origin !== value || !/^[a-z0-9-]+\.supabase\.co$/.test(parsed.hostname)) {
    throw new Error('Informe a origem HTTPS do Supabase isolado, sem caminho nem parâmetros.');
  }
  return value;
}

const read = (path) => readFile(resolve(root,path));
export async function buildHomologation({out,url,key,version,pushKey,loopback = false}) {
  const endpoint = backendUrl(url,loopback);
  const anon = publicKey(key);
  if (pushKey !== undefined && (!/^[A-Za-z0-9_-]{87}$/.test(pushKey) ||
      Buffer.from(pushKey,'base64url')[0] !== 4)) throw new Error('Informe somente a chave pública VAPID em formato P-256.');

  if (!/^[a-z0-9-]{1,40}$/i.test(version)) throw new Error('Use um identificador de versão simples.');
  const output = resolve(out);
  await mkdir(output);
  const emit = async (name,bytes) => {
    const destination = resolve(output,name);
    await mkdir(dirname(destination),{recursive:true});
    await writeFile(destination,bytes,{flag:'wx'});
  };
  const seen = new Set();
  async function source(path) {
    if (!/^src\/(?:(?:modules|planner|life)\/)?[a-z-]+\.js$/.test(path) ||
        ['src/deployment.js','src/client.js','src/bootstrap.js'].includes(path)) throw new Error('Dependência fora do pacote.');
    if (seen.has(path)) return;
    seen.add(path);
    const code = (await read(path)).toString();
    await emit(path,code);
    for (const match of code.matchAll(/(?:\bfrom\s*|\bimport\s*)(['"])(\.[^'"]+)\1/g)) {
      await source(posix.normalize(posix.join(posix.dirname(path),match[2])));
    }
  }
  await source('src/app.js');
  for (const path of ['src/planner/pwa.js','src/planner/supabase-repository.js','src/planner/offline-screen.js']) await source(path);
  const sdk = 'node_modules/@supabase/supabase-js/dist/umd/';
  for (const name of ['supabase.js','591.supabase.js']) await emit(name,await read(sdk + name));
  await emit('src/bootstrap.js',`
import { mount } from './app.js';
import { supabaseRepository } from './planner/supabase-repository.js';
import { registerPwa } from './planner/pwa.js';
import '/supabase.js';
const backend = ${JSON.stringify(endpoint)};
const recoveryParams = new URLSearchParams(location.hash.slice(1));
const recoveryLanding = recoveryParams.get('type') === 'recovery' &&
  Boolean(recoveryParams.get('access_token') && recoveryParams.get('refresh_token'));
const db = globalThis.supabase.createClient(backend === '/backend' ? location.origin + backend : backend,
  ${JSON.stringify(anon)}, {auth:{detectSessionInUrl:recoveryLanding}});
mount(db,undefined,{plannerRepository:supabaseRepository(db),onboarding:true,welcome:true,passwordRecovery:true,recoveryLanding,pushKey:${JSON.stringify(pushKey ?? null)}});
void registerPwa().catch(() => {});
`);
  await emit('src/styles.css',await read('src/styles.css'));
  const appleIcon = appIcon(180);
  const appleIconData = 'data:image/png;base64,' + appleIcon.toString('base64');
  const index = (await read('index.html')).toString().replace('</head>',
    '<link rel="icon" href="/icon-192.png"><link rel="manifest" href="/manifest.webmanifest">' +
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">' +
    `<link rel="apple-touch-icon" sizes="180x180" href="${appleIconData}"></head>`);
  await emit('index.html',index);
  await emit('offline.html',await read('public/offline.html'));
  const manifest = JSON.parse((await read('public/manifest.webmanifest')).toString());
  manifest.icons.push({src:appleIconData,sizes:'180x180',type:'image/png'});
  await emit('manifest.webmanifest',JSON.stringify(manifest));
  await emit('apple-touch-icon.png',appleIcon);
  const paths = ['/offline.html','/src/styles.css','/src/planner/offline-screen.js','/src/planner/offline-vault.js',
    '/src/planner/encrypted-queue.js','/src/planner/encrypted-backup.js','/src/errors.js'];
  for (const font of ['playfairdisplay','plusjakartasans']) {
    for (const suffix of ['.woff2','-OFL.txt']) await emit('public/fonts/' + font + suffix,await read('public/fonts/' + font + suffix));
    paths.push('/public/fonts/' + font + '.woff2');
  }
  const shell = await Promise.all(paths.map(async path => {
    const type = path.endsWith('.html') ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript';
    const bytes = await readFile(resolve(output,path.slice(1)));
    if (path.endsWith('.woff2')) return {path,type:'font/woff2',base64:bytes.toString('base64')};
    const body = bytes.toString('utf8');
    return {path,type,body};
  }));
  const worker = (await read('public/mvo-sw.js')).toString()
    .replace('mvo-shell-offline-1','mvo-shell-offline-' + version)
    .replace('const packagedAssets = null;',() => 'const packagedAssets = ' + JSON.stringify(shell) + ';');
  await emit('mvo-sw.js',worker);
  for (const size of [192,512]) await emit('icon-' + size + '.png',appIcon(size));
  const connect = endpoint === '/backend' ? "'self'" : "'self' " + endpoint;
  await emit('_headers', `/*
  Content-Security-Policy: default-src 'self'; connect-src ${connect}; img-src 'self' data: ${endpoint === '/backend' ? "" : endpoint}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cache-Control: no-cache
  X-Robots-Tag: noindex, nofollow
/mvo-sw.js
  Cache-Control: no-store
`);
  return output;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {MVO_BUILD_OUTPUT:out,MVO_PUBLIC_SUPABASE_URL:url,MVO_PUBLIC_SUPABASE_KEY:key,MVO_BUILD_VERSION:version,MVO_PUBLIC_VAPID_KEY:pushKey} = process.env;
  if (!out) throw new Error('Informe um novo diretório de saída.');
  await buildHomologation({out,url,key,version,pushKey});
  console.log('Pacote preparado localmente.');
}
