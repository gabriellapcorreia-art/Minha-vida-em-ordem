import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import worker from '../deploy/private-pilot-worker.mjs';

test('o navegador preserva o fragmento de recuperação ao passar pela entrada privada',async t => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH === '' ? undefined : process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
    args:['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const pilot = 'senha-piloto-ficticia-12345';
  const fragment = '#type=recovery&access_token=ficticio&refresh_token=ficticio';
  const env = {PILOT_PASSWORD:pilot,ASSETS:{fetch:() => new Response('<h1>Aplicativo privado</h1>',{headers:{'Content-Type':'text/html'}})}};
  await page.route('https://pilot.example.invalid/**',async route => {
    const incoming = route.request();
    assert.equal(new URL(incoming.url()).hash,'');
    assert.doesNotMatch(incoming.postData() ?? '',/access_token|refresh_token/);
    const response = await worker.fetch(new Request(incoming.url(),{
      method:incoming.method(),headers:await incoming.allHeaders(),body:incoming.postData() ?? undefined,
    }),env);
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  await page.goto('https://pilot.example.invalid/' + fragment);
  await page.getByLabel('Senha de acesso').fill(pilot);
  await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Aplicativo privado'}).waitFor();
  assert.equal(new URL(page.url()).hash,fragment);
});
