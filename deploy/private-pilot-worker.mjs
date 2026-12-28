import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest();
const equal = (a,b) => timingSafeEqual(digest(a),digest(b));
const passwordFormat = /^[!-~]{20,128}$/;
const sessionName = '__Host-mvo-piloto';
const formName = '__Host-mvo-piloto-form';
const loginPath = '/__pilot/login';
const sessionSeconds = 8 * 60 * 60;
const recoveryScript =
  "const fragment=location.hash;const params=new URLSearchParams(fragment.slice(1));" +
  "if(params.get('type')==='recovery'&&params.get('access_token')&&params.get('refresh_token'))" +
  "{document.querySelector('form').action='/__pilot/login'+fragment;}";
const recoveryScriptHash = createHash('sha256').update(recoveryScript).digest('base64');

function gateResponse(status, message, headers = {}) {
  return new Response(message,{status,headers:{
    'Cache-Control':'private, no-store','Content-Type':'text/plain; charset=utf-8',...headers,
  }});
}

function loginPage(status = 401, feedback = '') {
  const nonce = randomBytes(16).toString('base64url');
  return gateResponse(status,'<!doctype html><html lang="pt-BR"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Acesso à homologação</title><style>' +
    'body{font:1rem system-ui;background:#FCF6F1;color:#623858;margin:0;padding:2rem 1.25rem}' +
    'main{max-width:26rem;margin:auto}label,input,button{display:block;width:100%;box-sizing:border-box}' +
    'input,button{font:inherit;min-height:48px;border:1px solid #623858;border-radius:.7rem;padding:.75rem;margin:.4rem 0 1rem}' +
    'button{background:#623858;color:#FCF6F1}</style><main><h1>Acesso à homologação</h1>' +
    '<p>Use a senha de acesso que você guardou para o usuário piloto.</p>' +
    (feedback ? '<p role="alert">' + feedback + '</p>' : '') +
    '<form method="post" action="' + loginPath + '">' +
    '<input name="form" type="hidden" value="' + nonce + '">' +
    '<label for="pilot-password">Senha de acesso</label>' +
    '<input id="pilot-password" name="password" type="password" autocomplete="current-password" maxlength="128" required>' +
    '<button>Entrar</button></form></main><script>' + recoveryScript + '</script></html>',{
      'Content-Type':'text/html; charset=utf-8',
      'Content-Security-Policy':"default-src 'none'; script-src 'sha256-" + recoveryScriptHash + "'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      'Set-Cookie':formName + '=' + nonce + '; Max-Age=600; Path=/; Secure; HttpOnly; SameSite=Strict',
      'Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
    });
}

function signature(payload,password) {
  return createHmac('sha256',password).update('mvo-pilot-session:' + payload).digest('base64url');
}

function cookieValue(request,name) {
  return (request.headers.get('Cookie') ?? '').split(/;\s*/)
    .find(value => value.startsWith(name + '='))?.slice(name.length + 1) ?? '';
}

function validSession(request,password) {
  const match = /^(\d{10})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(cookieValue(request,sessionName));
  if (!match) return false;
  const now = Math.floor(Date.now() / 1000);
  const expires = Number(match[1]);
  return expires > now && expires <= now + sessionSeconds && equal(match[3],signature(match[1] + '.' + match[2],password));
}

async function readForm(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const body = new Uint8Array(1024);
  let length = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    if (length + value.byteLength > body.length) {
      await reader.cancel();
      return null;
    }
    body.set(value,length);
    length += value.byteLength;
  }
  return new URLSearchParams(new TextDecoder().decode(body.subarray(0,length)));
}

async function openSession(request,url,password) {
  if (request.method === 'GET') return loginPage();
  if (request.method !== 'POST') return gateResponse(405,'Método não permitido.',{Allow:'GET, POST'});
  const origin = request.headers.get('Origin');
  if ((origin && origin !== 'null' && origin !== url.origin) ||
      request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
      !/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
    return loginPage(403,'Reabra a tela de acesso e tente novamente.');
  }
  const form = await readForm(request);
  const nonce = form?.get('form') ?? '';
  const expectedNonce = cookieValue(request,formName);
  if (!/^[A-Za-z0-9_-]{22}$/.test(nonce) || !equal(nonce,expectedNonce)) {
    return loginPage(403,'Esta tela de acesso expirou. Digite a senha novamente.');
  }
  const submitted = form.get('password') ?? '';
  if (!passwordFormat.test(submitted) || !equal(submitted,password)) {
    return loginPage(401,'A senha não conferiu. Tente novamente.');
  }
  const expires = Math.floor(Date.now() / 1000) + sessionSeconds;
  const payload = expires + '.' + randomBytes(16).toString('base64url');
  const cookie = sessionName + '=' + payload + '.' + signature(payload,password) +
    '; Max-Age=' + sessionSeconds + '; Path=/; Secure; HttpOnly; SameSite=Strict';
  return gateResponse(303,null,{Location:'/','Set-Cookie':cookie});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol !== 'https:') return gateResponse(403,'Use HTTPS.');
    const password = env.PILOT_PASSWORD ?? env["PILOT_PASSWORD."];
    if (typeof password !== 'string' || !passwordFormat.test(password) || !env.ASSETS?.fetch) {
      return gateResponse(503,'Homologação indisponível.');
    }
    if (url.pathname === loginPath) return openSession(request,url,password);
    const auth = (request.headers.get('Authorization') ?? '').replace(/^basic /i,'Basic ');
    const expected = 'Basic ' + btoa('piloto:' + password);
    if (!(auth.length === expected.length && equal(auth,expected)) && !validSession(request,password)) {
      if (request.method === 'GET' && ['/', '/index.html'].includes(url.pathname) &&
          request.headers.get('Accept')?.includes('text/html')) return loginPage();
      return gateResponse(401,'Acesso restrito à homologação.',{'WWW-Authenticate':'Basic realm="Homologacao MVO", charset="UTF-8"'});
    }
    if (!['GET','HEAD'].includes(request.method)) return gateResponse(405,'Método não permitido.',{Allow:'GET, HEAD'});
    const headers = new Headers(request.headers);
    headers.delete('Authorization');
    headers.delete('Cookie');
    const response = await env.ASSETS.fetch(new Request(request.url,{method:request.method,headers}));
    const result = new Response(response.body,response);
    result.headers.set('Cache-Control','private, no-store');
    result.headers.append('Vary','Authorization, Cookie');
    return result;
  },
};
