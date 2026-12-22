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
