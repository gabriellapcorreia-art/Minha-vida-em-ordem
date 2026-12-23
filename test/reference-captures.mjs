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
  const page = await browser.newPage({locale:'pt-BR',viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date('2027-01-01T13:00:00Z'));
  page.setDefaultTimeout(25000);
  const origin = 'https://referencia.example.invalid';
  const premiumOnly = process.env.MVO_PREMIUM_CAPTURE === 'yes';
  await page.route('**/*',async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const path = url.pathname;
    if (path === '/src/bootstrap.js') return route.fulfill({contentType:'text/javascript',body:
      "import {mount} from './app.js'; import {createClient} from '/test/fake-supabase.mjs';" +
      "const db = createClient(); const getUser = db.auth.getUser;" +
      "db.auth.getUser = () => window.reviewRead ? window.reviewRead(getUser) : getUser();" +
      "mount(db,undefined,{plannerStorage:localStorage,onboarding:true});"});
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
  async function capture(name,route,{menu = false, fullPage = false} = {}) {
    if (premiumOnly && !['inicio','aurora'].includes(route)) return;
    if (process.env.MVO_AURORA_ONLY === 'yes' && route !== 'aurora') return;
    assert.equal(await page.locator('#view').getAttribute('data-route'),menu ? 'menu' : route);
    const onboarding = await page.locator('body.first-onboarding').count() > 0;
    assert.equal(await page.locator('.tab-bar [href="#aurora"] svg').isVisible(),!onboarding);
    assert.equal(await page.locator('.module-menu').isVisible(),menu);
    if (!onboarding) assert.deepEqual(await page.locator('.tab-bar a').evaluateAll(links => links.map(link => link.hash)),['#inicio','#agenda','#aurora','#evolucao']);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo(0,0);
    });
    const file = name + '-' + commit.slice(0,7) + '.png';
    const path = resolve(output,file);
    await page.screenshot({path,animations:'disabled',fullPage});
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
  if (name) await capture('03-personalizacao-01-nome','personalizar');
  await button('Próxima etapa').click();
  await button('Minha rotina').click();
  await button('Vida saudável').click();
  await button('Carreira e estudos').click();
  assert.equal(await page.locator('.manual-life-tile:visible').count(),8);
  if (name) await capture('03-personalizacao-preenchida','personalizar');
  const nextBounds = await button('Próxima etapa').boundingBox();
  assert.ok(nextBounds.y + nextBounds.height <= 844,'CTA do onboarding fora do primeiro quadro');
  await button('Próxima etapa').click();
  await page.getByLabel('Paleta').selectOption('rose');
  await page.getByLabel('Tema').selectOption('claro');
  if (name) await capture('03-personalizacao-03-aparencia','personalizar');
  await button('Próxima etapa').click();
  if (name) await capture('03-personalizacao-04-assistente','personalizar');
  await button('Próxima etapa').click();
  if (name) await capture('03-personalizacao-05-preferencias','personalizar');
  await button('Começar minha jornada').click();
  await page.locator('.chat-reference').waitFor();
  }
  await page.addInitScript(() => {
    if (localStorage.getItem('test-db')) return;
    const created_at = '2027-01-01T10:00:00Z';
    const rows = [
      ['Água','manha'],['Suplementos','manha'],['Skincare','manha'],
      ['Leitura','tarde'],['Estudo','tarde'],['Movimento','tarde'],
      ['Skincare noturno','noite'],['Mãos e pés','noite'],
    ];
    const common = {user_id:'a',created_at};
    localStorage.setItem('test-db',JSON.stringify({
      habitos:rows.map(([nome,periodo],index) => ({...common,id:'ritual-' + index,nome,periodo,ativo:true})),
      habitos_registros:rows.slice(0,3).map((_,index) => ({...common,id:'marca-' + index,habito_id:'ritual-' + index,data:'2027-01-01',status:'concluido'})),
      agenda:[
        {...common,id:'evento-1',titulo:'Estudar',inicio:'2027-01-01T17:00:00Z',categoria:'Prioridade do dia',status:'agendado'},
        {...common,id:'evento-2',titulo:'Atividade física',inicio:'2027-01-01T23:30:00Z',categoria:'Compromisso',status:'agendado'},
      ],
      compras:[],perfil:[],conquistas:[],test_notes:[],
    }));
  });
  await enter('a');
  await configure('Clara');
  await visit('personalizar');
  await capture('05-configuracoes','personalizar');
  await page.getByText('Áreas da vida e favoritos',{exact:true}).click();
  await capture('05-areas-e-favoritos','personalizar');
  await page.getByText('Criar área personalizada',{exact:true}).click();
  await label('Nome da nova área').fill('Cuidados com pets');
  await button('Criar área').click();
  const petLink = page.locator('#module-menu a').filter({hasText:'Cuidados com pets'});
  await petLink.waitFor({state:'attached'});
  const petRoute = (await petLink.getAttribute('href')).slice(1);
  await visit(petRoute);
  await capture('06-pets-vazio',petRoute);
  await page.getByText('Novo item',{exact:true}).click();
  await label('Título do registro').fill('Organizar a carteira de vacinas');
  await page.locator('#view details[open] select[name=kind]').selectOption('tarefa');
  await button('Adicionar item').click();
  await page.getByRole('heading',{name:'Organizar a carteira de vacinas'}).waitFor();
  await capture('06-pets-preenchido',petRoute);
  if (process.env.MVO_UX_REVIEW_ONLY !== 'yes' || premiumOnly) {
    await visit('personalizar');

    await page.getByText('Hábitos e hidratação',{exact:true}).click();
    await label('Meta diária de água (ml)').fill('2000');
    await button('Salvar atalhos de água').click();
    await page.getByLabel('Meta diária de água (ml)',{exact:true}).waitFor();
    await visit('aurora');
    async function say(text,answer) {
      await label('Comando').fill(text);
      await button('Enviar').click();
      await page.locator('.chat-turn').last().getByText(answer).waitFor();
    }
    await say('cadastrar livro: Livro de demonstração; retomar livro: Livro de demonstração',/Pronto, salvei/);
    await page.reload();
    await visit('aurora');
    await say('Bebi 500 ml de água e li 10 páginas do meu livro.','Prontinho! Registrei os dois.');
    await page.getByText('Leitura +10 páginas',{exact:true}).waitFor();
    await capture('02-aurora-preenchida','aurora',{fullPage:true});
    await visit('habitos');
    await button('+250 ml').click();
    await page.getByText('750 ml / 2.000 ml',{exact:true}).waitFor();
    await page.reload();
    await visit('habitos');
    await capture('04-rituais-preenchidos','habitos');
    await button('+250 ml').click();
    await page.getByText('1.000 ml / 2.000 ml',{exact:true}).waitFor();
    const period = page.locator('.ritual-period[data-period=tarde]');
    await period.locator(':scope > summary').click();
    await capture('04-rituais-expandido','habitos');
    await label('Estudo').check();
    await label('Leitura').check();
    await visit('inicio');
    await page.getByText('1.000 ml / 2.000 ml',{exact:true}).waitFor();
    await capture('01-inicio-preenchido','inicio',{fullPage:true});
    if (premiumOnly) await capture('01-inicio-primeiro-quadro','inicio');
    if (premiumOnly) {
      const ratios = await page.evaluate(() => {
        const colors = getComputedStyle(document.documentElement);
        const luminance = value => {
          const hex = value.trim().replace(/^#/,'');
          const channels = (hex.length === 3 ? [...hex].map(char => char + char) : hex.match(/../g))
            .map(channel => Number.parseInt(channel,16) / 255)
            .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
          return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
        };
        return [['--brand-perola','--brand-amora'],['--muted','--paper'],['--ink','--paper']]
          .map(([a,b]) => [a,b].map(token => luminance(colors.getPropertyValue(token))).sort((x,y) => x - y))
          .map(([dark,light]) => (light + .05) / (dark + .05));
      });
      assert.ok(ratios.every(ratio => ratio >= 4.5), 'Contraste dos pares de texto: ' + ratios.join(', '));
    }
    if (premiumOnly) {
      await visit('personalizar');
      await page.getByText('Áreas da vida e favoritos',{exact:true}).click();
      await page.getByText('Organizar Cuidados com pets',{exact:true}).click();
      const petPreference = page.locator('.settings-area').filter({hasText:'Cuidados com pets'});
      await petPreference.getByRole('button',{name:'Favorita',exact:true}).click();
      await petPreference.getByRole('button',{name:'Favorita',exact:true,pressed:true}).waitFor();
      await visit('inicio');
      await button('Menu').click();
      const menu = page.locator('#module-menu');
      await menu.getByRole('link',{name:'Cuidados com pets',exact:true}).waitFor();
      await capture('03-menu-favoritos','inicio',{menu:true});
      await menu.getByText('Configurações',{exact:true}).scrollIntoViewIfNeeded();
      await capture('03-menu-configuracoes','inicio',{menu:true});
      await label('Pesquisar área').fill('nenhum módulo fictício');
      await menu.getByText('Nenhuma área corresponde à pesquisa.').waitFor();
      await capture('03-menu-busca-vazia','inicio',{menu:true});
      await page.keyboard.press('Escape');
      await visit('aurora');
      await page.evaluate(() => {
        window.reviewRead = () => new Promise(resolve => { window.finishReviewRead = resolve; });
        location.hash = '#inicio';
      });
      await page.locator('#view[data-route=inicio] .route-skeleton').waitFor();
      assert.equal(await page.locator('#view [aria-busy=true]').count(),1);
      await capture('01-inicio-carregando','inicio');
      await page.evaluate(() => {
        delete window.reviewRead;
        window.finishReviewRead({data:null,error:{status:503}});
      });
      await button('Tentar novamente').waitFor();
      await capture('01-inicio-erro','inicio');
      await button('Tentar novamente').click();
      await page.locator('.premium-home').waitFor();
    }
    await page.locator('#session-settings > summary').click();
    await capture('01-inicio-menu-da-conta','inicio');
    await accountAction(page,'Sair');
    await enter('b');
    await configure('');
    await visit('inicio');
    await visit('aurora');
    await capture('02-aurora-vazia','aurora',{fullPage:true});
    await button('Resumo de hoje').click();
    assert.equal(await label('Comando').inputValue(),'Resumo de hoje');
    await capture('02-aurora-sugestao-selecionada','aurora');
    await visit('inicio');
    await page.getByText('Sem compromisso registrado para hoje.',{exact:true}).waitFor();
    await capture('01-inicio-vazio','inicio',{fullPage:true});
    await visit('habitos');
    await page.getByText('Sem hábitos programados neste dia.',{exact:true}).waitFor();
    await capture('04-rituais-vazios','habitos');
    await page.setViewportSize({width:320,height:640});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await visit('aurora');
    const composer = await page.locator('.chat-composer').boundingBox();
    const tabs = await page.locator('.tab-bar').boundingBox();
    assert.ok(composer.y + composer.height <= tabs.y);
    await page.setViewportSize({width:430,height:932});
    await visit('habitos');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await writeFile(resolve(output,'MANIFESTO.json'),JSON.stringify({commit,dados:'fictícios',navegador:'Chromium',viewport:[390,844],pixels:[1170,2532],captured},null,2) + '\n');
} finally {
  await browser.close();
}
