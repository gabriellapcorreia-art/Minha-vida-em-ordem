import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const accessEntry = /^\/cdn-cgi\/access\/login(?:\/|$)/;

function httpsOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.href !== url.origin + '/') {
    throw new Error('Informe uma origem HTTPS sem caminho, credenciais ou parâmetros.');
  }
  return url.origin;
}

async function assetPaths(directory, prefix = '') {
  const paths = [];
  for (const entry of await readdir(directory, { withFileTypes:true })) {
    const path = prefix + '/' + encodeURIComponent(entry.name);
    if (entry.isDirectory()) paths.push(...await assetPaths(join(directory,entry.name),path));
    else if (entry.isFile() && entry.name !== '_headers' && entry.name !== '_redirects') paths.push(path);
    else if (entry.isSymbolicLink()) throw new Error('O pacote contém um link simbólico.');
  }
  return paths;
}

export async function verifyPrivateAssets(directory, site, access, fetcher = fetch) {
  const origin = httpsOrigin(site);
  const accessOrigin = httpsOrigin(access);
  if (!new URL(accessOrigin).hostname.endsWith('.cloudflareaccess.com')) {
    throw new Error('Informe a origem oficial cloudflareaccess.com da equipe.');
  }
  const assets = await assetPaths(directory);
  for (const required of ['/index.html','/manifest.webmanifest','/mvo-sw.js','/src/bootstrap.js']) {
    if (!assets.includes(required)) throw new Error('Arquivo obrigatório ausente: ' + required);
  }
  const paths = ['/',...assets];
  for (const path of paths) {
    const response = await fetcher(origin + path,{
      redirect:'manual',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000),
    });
    await response.body?.cancel();
    if ([401,403].includes(response.status)) continue;
    const location = response.headers.get('location');
    const redirect = location && new URL(location,origin);
    if ([302,303,307,308].includes(response.status) && redirect?.origin === accessOrigin &&
        accessEntry.test(redirect.pathname)) continue;
    throw new Error('Proteção não confirmada para ' + path + ' (HTTP ' + response.status + ').');
  }
  return paths.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory,site,access] = process.argv.slice(2);
  if (!directory || !site || !access) {
    console.error('Uso: node deploy/verify-private-assets.mjs PASTA ORIGEM_HTTPS ORIGEM_CLOUDFLARE_ACCESS');
    process.exitCode = 1;
  } else {
    try {
      const count = await verifyPrivateAssets(directory,site,access);
      console.log(count + ' caminhos bloqueados para uma sessão anônima. Repita para cada alias ativo.');
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
