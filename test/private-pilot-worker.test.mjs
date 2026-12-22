import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import worker from '../deploy/private-pilot-worker.mjs';

const password = randomBytes(32).toString('base64url');
const url = 'https://mvo.example';
const credentials = 'Basic ' + btoa('piloto:' + password);
function fixture() {
  const calls = [];
  const env = {PILOT_PASSWORD:password,ASSETS:{fetch(request) {
    calls.push(request);
    return new Response(request.method === 'HEAD' ? null : 'arquivo fictício',{
      headers:{'Cache-Control':'public, max-age=3600','Content-Security-Policy':"default-src 'self'"},
    });
  }}};
  return {env,calls};
}

test('protege entradas e arquivos diretos mesmo sem configuração ou com senha inválida',async()=>{
  const {env,calls} = fixture();
  for (const path of ['/','/manifest.webmanifest','/mvo-sw.js','/src/bootstrap.js','/icon-192.png']) {
    const denied = await worker.fetch(new Request(url + path),env);
    assert.equal(denied.status,401);
    assert.match(denied.headers.get('WWW-Authenticate'),/^Basic /);
    const wrong = new Request(url + path,{headers:{Authorization:'Basic ' + btoa('piloto:' + 'x'.repeat(43))}});
    assert.equal((await worker.fetch(wrong,env)).status,401);
    assert.equal((await worker.fetch(new Request(url + path),{ASSETS:env.ASSETS})).status,503);
  }
  assert.equal(calls.length,0);
});

test('entrega somente por HTTPS com credencial correta e sem cache compartilhado',async()=>{
  const {env,calls} = fixture();
  const headers = {Authorization:credentials,Cookie:'ficticio=teste'};
  const response = await worker.fetch(new Request(url + '/mvo-sw.js',{headers}),env);
  assert.equal(await response.text(),'arquivo fictício');
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  assert.match(response.headers.get('Content-Security-Policy'),/default-src/);
  assert.equal(calls[0].headers.get('Authorization'),null);
  assert.equal(calls[0].headers.get('Cookie'),null);
  assert.equal((await worker.fetch(new Request(url,{headers,method:'HEAD'}),env)).status,200);
  assert.equal((await worker.fetch(new Request(url,{headers,method:'POST'}),env)).status,405);
  assert.equal((await worker.fetch(new Request('http://mvo.example/',{headers}),env)).status,403);
  assert.equal(calls.length,2);
});

test('aceita a credencial forte já configurada no piloto e rejeita senhas curtas',async()=>{
  const {env} = fixture();
  const savedPassword = randomBytes(15).toString('base64url');
  const request = new Request(url,{headers:{Authorization:'Basic ' + btoa('piloto:' + savedPassword)}});
  const pilot = {'PILOT_PASSWORD.':savedPassword,ASSETS:env.ASSETS};
  assert.equal((await worker.fetch(request,pilot)).status,200);
  assert.equal((await worker.fetch(request,{...pilot,PILOT_PASSWORD:'curta'})).status,503);
});

test('navegação do iPhone abre formulário e libera arquivos somente com sessão válida',async()=>{
  const {env,calls} = fixture();
  const landing = await worker.fetch(new Request(url,{headers:{Accept:'text/html'}}),env);
  assert.equal(landing.status,401);
  assert.equal(landing.headers.get('WWW-Authenticate'),null);
  const html = await landing.text();
  assert.match(html,/Senha de acesso/);
  const nonce = /name="form" type="hidden" value="([^"]+)"/.exec(html)[1];
  const formCookie = landing.headers.get('Set-Cookie').split(';')[0];
  assert.equal(calls.length,0);

  const attempt = (value,origin = url,form = nonce) => {
    const body = new URLSearchParams({password:value,form}).toString();
    return new Request(url + '/__pilot/login',{method:'POST',body,headers:{
      Origin:origin,Cookie:formCookie,'Content-Type':'application/x-www-form-urlencoded',
    }});
  };
  assert.equal((await worker.fetch(attempt(password,'https://ficticio.example'),env)).status,403);
  assert.equal((await worker.fetch(attempt('x'.repeat(43)),env)).status,401);
  assert.equal((await worker.fetch(attempt(password,'null',''),env)).status,403);
  assert.equal((await worker.fetch(attempt('x'.repeat(1025),'null'),env)).status,403);
  const granted = await worker.fetch(attempt(password,'null'),env);
  assert.equal(granted.status,303);
  assert.equal(granted.headers.get('Location'),'/');
  const cookie = granted.headers.get('Set-Cookie');
  assert.match(cookie,/Max-Age=28800; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  const session = cookie.split(';')[0];
  const file = value => new Request(url + '/manifest.webmanifest',{headers:{Cookie:value}});
  assert.equal((await worker.fetch(file(session),env)).status,200);
  assert.equal((await worker.fetch(file(session + '!'),env)).status,401);
  assert.equal((await worker.fetch(file(session),{...env,PILOT_PASSWORD:randomBytes(32).toString('base64url')})).status,401);
  assert.equal(calls[0].headers.get('Cookie'),null);
});
