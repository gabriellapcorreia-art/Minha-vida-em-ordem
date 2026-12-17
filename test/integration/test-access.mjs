import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

export async function verifyTestAccess(browser, origin, config, serviceKey) {
  if (!serviceKey || !config.provision || new URL(config.base).hostname !== '127.0.0.1') {
    throw new Error('O teste de acesso precisa de um servidor descartável em loopback.');
  }
  const context = await browser.newContext({viewport:{width:390,height:844}});
  try {
    const page = await context.newPage();
    await page.route(origin + '/src/bootstrap.js', route => route.fulfill({contentType:'text/javascript',body:`
      import { mount } from './app.js';
      import '/supabase.js';
      mount(globalThis.supabase.createClient(location.origin + '/backend', ${JSON.stringify(config.key)}),
        undefined,{testAccess:true});
    `}));
    const account = {email:'acesso-' + crypto.randomUUID() + '@example.test',password:'Senha inicial fictícia 2027'};
    await page.goto(origin + '/');
    await page.getByRole('button',{name:'Criar conta de teste',exact:true}).click();
    await page.getByLabel('E-mail da conta').fill(account.email);
    await page.getByLabel('Nova senha',{exact:true}).fill(account.password);
    const signup = page.waitForResponse(response => new URL(response.url()).pathname === '/backend/auth/v1/signup' &&
      response.request().method() === 'POST');
    await page.getByRole('button',{name:'Criar conta',exact:true}).click();
    const created = await signup;
    assert.equal(created.ok(),true,'Cadastro real no Supabase descartável');
    const client = createClient(config.base,config.key,{auth:{persistSession:false,autoRefreshToken:false}});
    const original = await client.auth.signInWithPassword(account);
    assert.ok(original.data.user?.id);
    const admin = createClient(config.base,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const generated = await admin.auth.admin.generateLink({type:'recovery',email:account.email});
    assert.ok(generated.data?.properties?.action_link,'Link local de recuperação');
    const link = new URL(generated.data.properties.action_link);
    assert.equal(link.origin === config.base,true,'O link fica no servidor descartável');
    const verification = await fetch(link,{redirect:'manual',signal:AbortSignal.timeout(15000)});
    const location = verification.headers.get('location');
    assert.ok(location,'O verificador local emite redirecionamento de sessão');
    const recovered = new URL(location);
    assert.equal(new URLSearchParams(recovered.hash.slice(1)).get('type'),'recovery');
    await context.clearCookies();
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto(origin + '/index.html' + recovered.hash);
    await page.getByRole('heading',{name:'Escolher nova senha'}).waitFor();
    assert.equal(await page.locator('#workspace').isVisible(),false);
    const password = 'Senha substituída fictícia 2027';
    await page.getByLabel('Nova senha',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Salvar nova senha',exact:true}).click();
    await page.getByText('Senha atualizada. Entre com a nova senha.').waitFor();
    assert.ok((await client.auth.signInWithPassword(account)).error);
    assert.equal((await client.auth.signInWithPassword({email:account.email,password})).data.user?.id,original.data.user.id);
    console.log('Cadastro, link local e troca de senha verificados com Supabase descartável.');
  } finally {
    await context.close();
  }
}
