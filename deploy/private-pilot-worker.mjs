import { createHash, timingSafeEqual } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest();
const passwordFormat = /^[!-~]{20,128}$/;

function gateResponse(status, message, headers = {}) {
  return new Response(message,{status,headers:{
    ...headers,'Cache-Control':'private, no-store','Content-Type':'text/plain; charset=utf-8',
  }});
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).protocol !== 'https:') return gateResponse(403,'Use HTTPS.');
    const password = env.PILOT_PASSWORD ?? env["PILOT_PASSWORD."];
    if (typeof password !== 'string' || !passwordFormat.test(password) || !env.ASSETS?.fetch) {
      return gateResponse(503,'Homologação indisponível.');
    }
    const auth = request.headers.get('Authorization') ?? '';
    const expected = 'Basic ' + btoa('piloto:' + password);
    const normalized = auth.replace(/^basic /i,'Basic ');
    if (normalized.length !== expected.length || !timingSafeEqual(digest(normalized),digest(expected))) {
      return gateResponse(401,'Acesso restrito à homologação.',{'WWW-Authenticate':'Basic realm="Homologacao MVO", charset="UTF-8"'});
    }
    if (!['GET','HEAD'].includes(request.method)) return gateResponse(405,'Método não permitido.',{Allow:'GET, HEAD'});
    const headers = new Headers(request.headers);
    headers.delete('Authorization');
    headers.delete('Cookie');
    const response = await env.ASSETS.fetch(new Request(request.url,{method:request.method,headers}));
    const result = new Response(response.body,response);
    result.headers.set('Cache-Control','private, no-store');
    result.headers.append('Vary','Authorization');
    return result;
  },
};
