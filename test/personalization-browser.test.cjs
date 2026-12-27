const { openArea, accountAction } = require('./navigation.cjs');
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('três perfis preservam identidades, áreas e registros independentes', async t => {
  const root = resolve(__dirname, '..');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH === '' ? undefined :
    process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  page.setDefaultTimeout(10000);
  await page.route('https://profiles.example.invalid/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/src/bootstrap.js') return route.fulfill({ contentType:'text/javascript', body:
      "import {mount} from './app.js';import {createClient} from '/test/fake-supabase.mjs';mount(createClient(),undefined,{plannerStorage:localStorage,onboarding:true});" });
    if (path.endsWith('.mjs')) return route.fulfill({ contentType:'text/javascript', body:readFileSync(resolve(root,'.'+path),'utf8') });
    return route.fulfill({ path: resolve(root, '.' + (path === '/' ? '/index.html' : path)) });
  });
  await page.goto('https://profiles.example.invalid/');
  const button = (name, scope = page) => scope.getByRole('button', { name, exact:true });
  const heading = name => page.getByRole('heading', { name, exact:true });
  const card = name => heading(name).locator('..');
  const nav = key => openArea(page,key);
  async function login(id) {
    await page.getByLabel('E-mail').fill(id+'@example.invalid');
    await page.getByLabel('Senha').fill('teste');
    await button('Entrar').click();
    await page.locator('#workspace').waitFor();
  }
  async function setup(name, assistant, palette, theme, style, proactive, keys) {
    await heading('Comece pelo que faz sentido para você').waitFor();
    await page.getByLabel('Nome ou apelido').fill(name);
    await button('Próxima etapa').click();
    for (const label of keys) await button(label).click();
    await button('Próxima etapa').click();
    const samples = page.getByRole('group',{name:'Amostras de cores'});
    const option = {rose:'Rosé & Amora',oceano:'Oceano',bosque:'Bosque',neutra:'Neutra'}[palette];
    await button(option,samples).click();
    assert.equal(await page.getByLabel('Paleta').inputValue(),palette);
    await page.getByLabel('Tema').selectOption(theme);
    await button('Próxima etapa').click();
    await page.getByLabel('Nome da assistente').fill(assistant);
    await page.getByLabel('Estilo de comunicação').selectOption(style);
    await button('Próxima etapa').click();
    await page.getByLabel('Proatividade').selectOption(proactive);
    await button('Começar minha jornada').click();
    await heading('Comandos da '+assistant).waitFor();
  }
  async function command(text) {
    await page.getByLabel('Comando', { exact:true }).fill(text);
    await button('Enviar').click();
  }
  await login('a');
  await setup('Perfil A','Íris','oceano','escuro','direto','desligada',['Finanças']);
  assert.equal(await page.locator('nav a[href="#filhos"]').count(),0);
  assert.ok(await page.getByLabel('Comando',{exact:true}).evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
  const contrast = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    function luminance(token) {
      const hex = style.getPropertyValue(token).trim().slice(1);
      const rgb = [0,2,4].map(index => parseInt(hex.slice(index,index+2),16) / 255);
      const linear = rgb.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
      return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
    }
    return [['--muted','--paper'],['--ink','--soft'],['--on-accent','--accent']].map(pair => {
      const values = pair.map(luminance).sort((left,right) => left - right);
      return (values[1] + .05) / (values[0] + .05);
    });
  });
  assert.ok(contrast.every(ratio => ratio >= 4.5),contrast.join(', '));
  await command('Íris, como foi essa semana?');
  await page.getByText(/min de estudo registrados/).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-palette'),'oceano');
  await nav('inicio');
  await heading(/Bo[ma] (dia|tarde|noite), Perfil A!/).waitFor();
  await page.getByText('Captura rápida',{exact:true}).filter({visible:true}).click();
  await page.getByLabel('Captura rápida por texto ou ditado').fill('registrar despesa 21 reais: Material fictício');
  await button('Registrar').click();
  await page.getByText('Pronto, salvei a alteração.', { exact:true }).waitFor();
  assert.equal(await button('Confirmar alterações').isVisible(),false);
  await nav('aurora');
  await command('ocultar Central financeira');
  await page.locator('nav a[href="#financeiro"]').waitFor({state:'detached'});
  await command('ativar Central financeira');
  await nav('financeiro');
  await heading('Material fictício').waitFor();
  await nav('personalizar');
  await page.getByText('Áreas da vida e favoritos',{exact:true}).click();
  await page.getByText('Criar área personalizada',{exact:true}).click();
  await page.getByLabel('Nome da nova área').fill('Cuidados com pets');
  await button('Criar área').click();
  await page.locator('#module-menu a').filter({hasText:'Cuidados com pets'}).waitFor({state:'attached'});
  await page.locator('#view [aria-busy=true]').waitFor({state:'detached'});
  const menu = button('Menu');
  await menu.press('Enter');
  await page.locator('#view[data-route=menu] #module-menu').waitFor();
  assert.equal(await menu.getAttribute('aria-expanded'),'true');
  await page.keyboard.press('Escape');
  await page.locator('.tab-menu[aria-expanded=false]:focus').waitFor();
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  assert.ok(await menu.evaluate(node => node === document.activeElement));
  await menu.click();
  await page.getByLabel('Pesquisar área').fill('cuidados');
  assert.equal(await page.locator('#module-menu a:visible').count(),1);
  await page.getByRole('link',{name:'Cuidados com pets',exact:true}).click();
  await page.getByLabel('Nome do campo').fill('Espécie');
  await button('Adicionar campo').click();
  await page.getByText('Novo item',{exact:true}).click();
  await page.getByLabel('Espécie', { exact: true }).waitFor();
  await page.getByLabel('Título do registro').fill('Animal fictício');
  await page.getByLabel('Espécie',{exact:true}).fill('Espécie fictícia');
  await button('Adicionar item').click();
  await heading('Animal fictício').waitFor();
  await nav('personalizar');
  await page.getByText('Áreas da vida e favoritos',{exact:true}).click();
  await page.getByText('Organizar Cuidados com pets',{exact:true}).click();
  const petPreference = page.locator('.settings-area').filter({hasText:'Cuidados com pets'});
  await petPreference.getByRole('button',{name:'Favorita',exact:true}).click();
  await page.locator('#view [aria-busy=true]').waitFor({state:'detached'});
  await petPreference.getByRole('button',{name:'Favorita',exact:true,pressed:true}).waitFor();
  await nav('inicio');
  await page.locator('#view').getByRole('link',{name:'Cuidados com pets',exact:true}).waitFor();
  await page.reload();
  await page.locator('#view').getByRole('link',{name:'Cuidados com pets',exact:true}).waitFor();

  await accountAction(page,'Sair');

  await login('b');
  await setup('Perfil B','Nina','rose','claro','acolhedor','discreta',['Família','Vida saudável']);
  assert.equal(await page.locator('#module-menu a').filter({hasText:'Cuidados com pets'}).count(),0);
  assert.equal(await page.locator('.chat-user').count(),0);
  await nav('filhos');
  const dependents = card('Espaços individuais');
  await dependents.getByText('Novo registro',{exact:true}).click();
  await dependents.getByRole('textbox',{name:'Título',exact:true}).fill('Dependente fictício um');
  await button('Adicionar registro',dependents).click();
  await dependents.getByRole('heading',{name:'Dependente fictício um',exact:true}).waitFor();
  await dependents.getByText('Novo registro',{exact:true}).click();
  await dependents.getByRole('textbox',{name:'Título',exact:true}).fill('Dependente fictício dois');
  await button('Adicionar registro',dependents).click();
  await dependents.getByRole('heading',{name:'Dependente fictício dois',exact:true}).waitFor();
  const family = card('Rotina, escola e desenvolvimento');
  await family.getByText('Novo registro',{exact:true}).click();
  await family.getByLabel('Título',{exact:true}).fill('Rotina fictícia');
  await family.getByLabel('Espaço individual').selectOption({label:'Dependente fictício dois'});
  await button('Adicionar registro',family).click();
  const routine = family.getByRole('heading',{name:'Rotina fictícia',exact:true});
  await routine.waitFor();
  const spaces = family.getByRole('group',{name:'Espaços da família'});
  await button('Dependente fictício um',spaces).click();
  assert.equal(await routine.isVisible(),false);
  await button('Abrir espaço de Dependente fictício dois').click();
  assert.equal(await button('Dependente fictício dois',spaces).getAttribute('aria-pressed'),'true');
  await routine.waitFor();
  const individual = family.getByRole('group',{name:'Áreas de Dependente fictício dois'});
  await button('Conquistas',individual).click();
  assert.equal(await routine.isVisible(),false);
  await button('Visão geral',individual).click();
  await routine.waitFor();
  await accountAction(page,'Sair');

  await login('c');
  await setup('Perfil C','Sol','bosque','automatico','detalhado','ativa',['Carreira e estudos','Vida saudável']);
  assert.equal(await page.locator('nav a[href="#filhos"]').count(),0);
  assert.equal(await page.locator('nav a[href="#biblioteca"]').count(),1);
  await nav('personalizar');
  await page.getByText('Hábitos e hidratação',{exact:true}).click();
  await page.getByLabel('Atalho 1 (ml)').fill('325');
  await page.getByLabel('Meta diária de água (ml)').fill('2000');
  await button('Salvar atalhos de água').click();
  await page.locator('#status').getByText('Personalização salva.',{exact:true}).waitFor();
  await nav('personalizar');
  assert.equal(await page.getByLabel('Meta diária de água (ml)').inputValue(),'2000');
  await page.getByText('Importar um planejamento anual',{exact:true}).click();
  await page.getByRole('button',{name:'Conferir planejamento',exact:true}).waitFor();
  await page.getByText('Minha conta',{exact:true}).click();
  await page.getByRole('button',{name:'Encerrar sessão',exact:true}).waitFor();
  await nav('inicio');
  await heading(/Bo[ma] (dia|tarde|noite), Perfil C!/).waitFor();
  await page.locator('#view [aria-busy=true]').waitFor({state:'detached'});

  assert.equal(await page.locator('html').getAttribute('data-palette'),'bosque');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  await accountAction(page,'Sair');
  await login('a');
  await page.getByRole('link',{name:'Íris',exact:true}).waitFor();
  await nav('financeiro');
  await heading('Material fictício').waitFor();
  assert.equal(await page.locator('html').getAttribute('data-palette'),'oceano');
});
