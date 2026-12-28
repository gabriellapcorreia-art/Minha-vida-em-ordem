const { chromium } = require('playwright');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');

test('acesso de teste fica restrito a loopback e recuperação bloqueia o painel durante a troca',async t => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH === '' ? undefined : process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
    args:['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport:{width:360,height:800} });
  await page.route('**/*',async route => {
    const {pathname} = new URL(route.request().url());
    if (pathname === '/src/bootstrap.js') return route.fulfill({contentType:'text/javascript',body:`
      import { mount } from './app.js';
      let callback;
      const auth = {
        onAuthStateChange(fn) { callback = fn; queueMicrotask(() => fn('INITIAL_SESSION',location.hash === '#recuperacao-ficticia' ? {user:{id:'titular-ficticia'}} : null)); },
        signUp(params) { window.calls.push(['signup',params.email,params.options.emailRedirectTo]); return {}; },
        resetPasswordForEmail(email,params) { window.calls.push(['request',email,params.redirectTo]); return {}; },
        updateUser() { window.calls.push(['update']); return {}; },
        signOut() { callback('SIGNED_OUT',null); return {}; },
      };
      window.calls = [];
      window.recovery = id => callback('PASSWORD_RECOVERY',{user:{id}});
      mount({auth},undefined,{testAccess:true,passwordRecovery:location.hostname === 'piloto.example.invalid',
        recoveryLanding:location.hash === '#recuperacao-ficticia'});
    `});
    return route.fulfill({path:resolve(__dirname,'..','.' + (pathname === '/' ? '/index.html' : pathname))});
  });
  await page.goto('https://fora.example.invalid/');
  await page.getByRole('button',{name:'Entrar',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Criar conta de teste',exact:true}).count(),0);

  await page.goto('https://piloto.example.invalid/#recuperacao-ficticia');
  assert.equal(await page.getByRole('button',{name:'Criar conta de teste',exact:true}).count(),0);
  assert.equal(await page.locator('#workspace').isVisible(),false);
  await page.evaluate(() => window.recovery('titular-ficticia'));
  await page.getByLabel('Nova senha',{exact:true}).fill('Senha fictícia segura');
  await page.getByRole('button',{name:'Salvar nova senha'}).click();
  await page.getByText('Senha atualizada. Entre com a nova senha.').waitFor();
  assert.deepEqual(await page.evaluate(() => window.calls),[['update']]);

  await page.goto('http://127.0.0.1:4173/');
  await page.getByRole('button',{name:'Criar conta de teste',exact:true}).click();
  await page.getByLabel('E-mail da conta').fill('pessoa@example.invalid');
  await page.getByLabel('Nova senha',{exact:true}).fill('Senha fictícia local');
  const folder = process.env.MVO_ACCESS_CAPTURES;
  if (folder) await page.screenshot({path:resolve(folder,'criar-conta-teste.png'),animations:'disabled'});
  await page.getByRole('button',{name:'Criar conta',exact:true}).click();
  await page.getByText('Solicitação recebida.',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Esqueci minha senha'}).click();
  await page.getByLabel('E-mail da conta').fill('pessoa@example.invalid');
  await page.getByRole('button',{name:'Enviar link de recuperação'}).click();
  await page.getByText('Se houver uma conta apta',{exact:false}).waitFor();
  await page.evaluate(() => window.recovery('titular-ficticia'));
  await page.getByRole('heading',{name:'Escolher nova senha'}).waitFor();
  assert.equal(await page.locator('#workspace').isVisible(),false);
  if (folder) await page.screenshot({path:resolve(folder,'nova-senha-teste.png'),animations:'disabled'});
  await page.getByLabel('Nova senha',{exact:true}).fill('Outra senha fictícia local');
  await page.getByRole('button',{name:'Salvar nova senha'}).click();
  await page.getByText('Senha atualizada. Entre com a nova senha.').waitFor();
  assert.deepEqual(await page.evaluate(() => window.calls),[
    ['signup','pessoa@example.invalid','http://127.0.0.1:4173/'],
    ['request','pessoa@example.invalid','http://127.0.0.1:4173/'],
    ['update'],
  ]);
});
