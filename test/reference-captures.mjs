import { chromium } from 'playwright';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { openArea, accountAction } from './navigation.cjs';

const commit = process.env.MVO_CAPTURE_SHA;
const output = process.env.MVO_CAPTURE_DIR;
if (!/^[a-f0-9]{40}$/.test(commit ?? '') || !output) throw new Error('Informe o SHA completo e um diretório novo.');
await mkdir(output,{recursive:false});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args:['--no-sandbox'],
});
const captured = [];
try {
  const page = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date('2027-01-08T13:00:00Z'));
  page.setDefaultTimeout(8000);
  const origin = 'https://referencia.example.invalid';
  await page.route('**/*',async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const path = url.pathname;
    if (path === '/src/bootstrap.js') return route.fulfill({contentType:'text/javascript',body:
      "import {mount} from './app.js'; import {createClient} from '/test/fake-supabase.mjs'; mount(createClient(),undefined,{plannerStorage:localStorage,onboarding:true});"});
    if (path === '/') return route.fulfill({path:resolve('index.html')});
    if (/^\/src\/[a-z/-]+\.(?:js|css)$/.test(path) || path === '/test/fake-supabase.mjs') return route.fulfill({path:resolve('.' + path)});
    if (/^\/public\/fonts\/[a-z]+\.woff2$/.test(path)) return route.fulfill({path:resolve('.' + path),contentType:'font/woff2'});
    return route.fulfill({status:404});
  });
  const button = name => page.getByRole('button',{name,exact:true});
  const label = name => page.getByLabel(name,{exact:true});
  async function visit(route) {
    await openArea(page,route);
    await page.locator('#view[data-route="' + route + '"]').waitFor();
    await page.locator('#view [aria-busy=true]').waitFor({state:'detached'});
  }
  async function capture(name,route) {
    assert.equal(await page.locator('#view').getAttribute('data-route'),route);
    assert.equal(await page.locator('.tab-bar [href="#aurora"] svg').isVisible(),route !== 'personalizar');
    assert.equal(await page.locator('.module-menu').isVisible(),false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo(0,0);
    });
    const file = name + '-' + commit.slice(0,7) + '.png';
    const path = resolve(output,file);
    await page.screenshot({path,animations:'disabled'});
    captured.push({file,route,sha256:createHash('sha256').update(await readFile(path)).digest('hex')});
  }
  async function enter(account) {
  await page.goto(origin);
  await label('E-mail').fill(account + '@example.invalid');
  await label('Senha').fill('teste');
  await button('Entrar').click();
  await label('Nome ou apelido').waitFor();
  }
  async function configure(name) {
  if (name) await label('Nome ou apelido').fill(name);
  if (!name) await capture('03-personalizacao-vazia','personalizar');
  await button('Próxima etapa').click();
  await button('Fitness').click();
  await button('Evolução').click();
  await page.locator('.module-picker').evaluate(node => { node.scrollTop = 0; });
  if (name) await capture('03-personalizacao-preenchida','personalizar');
  const nextBounds = await button('Próxima etapa').boundingBox();
  assert.ok(nextBounds.y + nextBounds.height <= 844,'CTA do onboarding fora do primeiro quadro');
  await button('Próxima etapa').click();
  await page.getByLabel('Paleta').selectOption('rose');
  await page.getByLabel('Tema').selectOption('claro');
  await button('Próxima etapa').click();
  await button('Próxima etapa').click();
  await button('Continuar para minha página').click();
  await page.locator('.chat-reference').waitFor();
  }
  await enter('a');
  await configure('Clara');

  await visit('habitos');
  const habitForm = page.getByRole('heading',{name:'Novo hábito',exact:true}).locator('..');
  for (const [name,period,marked] of [['Alongar ao acordar','manha',true],['Ler 10 páginas','tarde',true],['Desligar telas','noite',false]]) {
    await habitForm.getByText('Adicionar hábito',{exact:true}).click();
    await habitForm.getByLabel('Nome',{exact:true}).fill(name);
    await habitForm.getByLabel('Período').selectOption(period);
    await habitForm.getByRole('button',{name:'Criar hábito',exact:true}).click();
    await label(name).waitFor();
    if (marked) await label(name).check();
  }
  await visit('aurora');
  async function say(text,answer) {
    await label('Comando').fill(text);
    await button('Enviar').click();
    await page.locator('.chat-turn').last().getByText(answer).waitFor();
  }
  await say('marcar planejar a semana hoje às 15h','Compromisso adicionado à agenda.');
  await say('registrar hidratação 500 ml','Hidratação registrada.');
  await say('resumo de hoje',/500 ml registrados/);
  await capture('02-aurora-preenchida','aurora');
  await visit('inicio');
  await page.getByText('500 ml registrados hoje',{exact:true}).waitFor();
  assert.ok(await page.locator('#view form').evaluateAll(forms => forms.length > 0 &&
    forms.every(form => form.closest('details:not([open])'))));
  await capture('01-inicio-preenchido','inicio');
  await visit('habitos');
  await capture('04-rituais-preenchidos','habitos');
  await accountAction(page,'Sair');
  await enter('b');
  await configure('');
  await visit('inicio');
  await visit('aurora');
  await capture('02-aurora-vazia','aurora');
  await visit('inicio');
  await page.getByText('Sem compromisso registrado para hoje.',{exact:true}).waitFor();
  await capture('01-inicio-vazio','inicio');
  await visit('habitos');
  await page.getByText('Sem hábitos programados neste dia.',{exact:true}).waitFor();
  await capture('04-rituais-vazios','habitos');
  await page.setViewportSize({width:320,height:640});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await visit('aurora');
  const composer = await page.locator('.chat-composer').boundingBox();
  const tabs = await page.locator('.tab-bar').boundingBox();
  assert.ok(composer.y + composer.height <= tabs.y);
  await writeFile(resolve(output,'MANIFESTO.json'),JSON.stringify({commit,dados:'fictícios',navegador:'Chromium',viewport:[390,844],pixels:[1170,2532],captured},null,2) + '\n');
} finally {
  await browser.close();
}
