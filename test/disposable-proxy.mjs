import { Readable } from 'node:stream';

export function disposableBackend(env) {
  if (!env.MVO_PREVIEW_SUPABASE_ORIGIN) return null;
  const origin = new URL(env.MVO_PREVIEW_SUPABASE_ORIGIN);
  const apiKey = env.MVO_PREVIEW_PUBLIC_KEY ?? '';
  let anon = false;
  try { anon = JSON.parse(Buffer.from(apiKey.split('.')[1], 'base64url').toString()).role === 'anon'; } catch {}
  if (env.MVO_DISPOSABLE !== 'yes' || origin.origin !== env.MVO_PREVIEW_SUPABASE_ORIGIN ||
      origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port ||
      (!apiKey.startsWith('sb_publishable_') && !anon)) {
    throw new Error('A prévia real aceita somente Supabase descartável em loopback com chave publicável.');
  }
  async function proxy(request, response, url) {
    if (!/^\/backend\/(auth|rest|storage)\/v1(?:\/|$)/.test(url.pathname)) return false;
    const headers = new Headers({ apikey: apiKey });
    for (const name of ['authorization', 'content-type', 'accept', 'prefer', 'range', 'range-unit', 'x-upsert']) {
      if (request.headers[name]) headers.set(name, request.headers[name]);
    }
    if (Number(request.headers['content-length']) > 12 * 1024 * 1024) {
      response.writeHead(413).end();
      return true;
    }
    try {
      const upstream = await fetch(origin.origin + url.pathname.slice('/backend'.length) + url.search, {
        method: request.method, headers, redirect: 'error', signal: AbortSignal.timeout(15000),
        ...(['GET', 'HEAD'].includes(request.method) ? {} : { body: request, duplex: 'half' }),
      });
      response.statusCode = upstream.status;
      for (const name of ['content-type', 'content-range', 'cache-control']) {
        if (upstream.headers.has(name) && name !== 'cache-control') response.setHeader(name, upstream.headers.get(name));
      }
      if (upstream.body) Readable.fromWeb(upstream.body).pipe(response);
      else response.end();
    } catch {
      response.writeHead(502).end();
    }
    return true;
  }
  return { apiKey, proxy };
}
