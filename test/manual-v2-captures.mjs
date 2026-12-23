import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const [project,output,variant] = process.argv.slice(2);
if (!project || !output || !variant) throw new Error('Informe a raiz do código, a saída e a versão da captura.');
await mkdir(output,{recursive:true});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox']});
const origin = 'https://manual-v2.example.invalid';

try {
  for (const [width,height] of [[390,844],[320,640]]) {
    const page = await browser.newPage({viewport:{width,height},locale:'pt-BR',isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    await page.clock.setFixedTime(new Date('2027-01-01T13:00:00Z'));
    await page.addInitScript(() => {
      localStorage.setItem('test-auth','a');
      const common = {user_id:'a',created_at:'2027-01-01T12:00:00Z'};
      localStorage.setItem('test-db',JSON.stringify({
        agenda:[{...common,id:'evento-1',titulo:'Estudar',categoria:'Estudos',inicio:'2027-01-01T17:00:00Z',status:'agendado'},
          {...common,id:'evento-2',titulo:'Atividade física',categoria:'Bem-estar',inicio:'2027-01-01T23:30:00Z',status:'agendado'}],
        habitos:[{...common,id:'h1',nome:'Leitura',periodo:'manha',ativo:true}],
        habitos_registros:[{...common,id:'r1',habito_id:'h1',data:'2027-01-01',status:'concluido'}],
        compras:[],perfil:[],conquistas:[],test_notes:[],
      }));
      localStorage.setItem('mvo-planner-2027:a',JSON.stringify({
        experience:[{id:'prefs',configured:true,nickname:'Clara',assistant:'Aurora',theme:'claro',palette:'rose',waterGoal:2000,
          enabled:['habitos','projetos','metas','fitness','saude','beleza','pessoal','estudos','biblioteca','financeiro','filhos','casa','espiritualidade','viagens','checklists','lembretes'],
          favorites:['habitos']}],
        hidratacao:[{id:'water',date:'2027-01-01',volume:750}],
      }));
    });
    await page.route('**/*',route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const path = url.pathname;
      if (path === '/src/bootstrap.js') return route.fulfill({contentType:'text/javascript',body:
        "import {mount} from './app.js'; import {createClient} from '/test/fake-supabase.mjs'; mount(createClient(),undefined,{plannerStorage:localStorage,onboarding:true});"});
      if (path === '/' || /^\/(?:src\/[a-z/-]+\.(?:js|css)|public\/fonts\/[a-z]+\.woff2|test\/fake-supabase\.mjs)$/.test(path)) {
        return route.fulfill({path:resolve(project,'.' + (path === '/' ? '/index.html' : path))});
      }
      return route.fulfill({status:404});
    });
    await page.goto(origin);
    const nav = page.locator('#navigation');
    const menu = page.getByRole('button',{name:'Menu',exact:true});
    async function visit(name) {
      await page.evaluate(route => { location.hash = route; },name);
      const view = page.locator('#view[data-route="' + name + '"]');
      await view.locator('.stack:not([aria-busy])').waitFor();
      assert.equal(await view.getByRole('button',{name:'Tentar novamente'}).count(),0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true,name);
    }
    async function capture(screen) {
      await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
      await page.screenshot({path:resolve(output,variant+'-'+width+'-'+screen+'.png'),animations:'disabled'});
    }
    await visit('inicio');
    const tokens = await page.evaluate(() => {
      const styles = getComputedStyle(document.querySelector('.workspace'));
      return ['--ink','--muted','--paper','--brand-amora','--brand-perola'].map(key => styles.getPropertyValue(key).trim());
    });
    const luminance = color => {
      const hex = color.slice(1);
      const rgb = (hex.length === 3 ? [...hex].map(v => v.repeat(2)) : hex.match(/../g)).map(v => Number.parseInt(v,16)/255);
      return rgb.map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
        .reduce((sum,v,index) => sum + v*[.2126,.7152,.0722][index],0);
    };
    for(const [a,b] of [[0,2],[1,2],[3,4]]) {
      const [dark,light] = [luminance(tokens[a]),luminance(tokens[b])].sort((x,y)=>x-y);
      assert.ok((light+.05)/(dark+.05)>=4.5);
    }
    await capture('inicio');
    const tabHeights = await nav.locator('.tab-bar > *').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
    assert.equal(tabHeights.length,5);
    assert.ok(tabHeights.every(value => value >= 44));
    await menu.click();
    const panel = page.locator('#module-menu');
    await panel.getByRole('link',{name:'Hábitos',exact:true}).waitFor();
    await capture('menu');
    await page.keyboard.press('Escape');
    await page.locator('#view[data-route=inicio]').waitFor();
    assert.equal(await menu.getAttribute('aria-expanded'),'false');
    await visit('aurora');
    await page.getByRole('button',{name:'Resumo de hoje',exact:true}).click();
    await page.getByRole('button',{name:'Enviar',exact:true}).click();
    await page.locator('.chat-answer-copy').waitFor();
    const composer = await page.locator('.chat-composer').boundingBox();
    const tabs = await nav.locator('.tab-bar').boundingBox();
    assert.ok(composer.y + composer.height <= tabs.y);
    await capture('aurora');
    await visit('agenda');
    await page.locator('.agenda-overview').waitFor();
    assert.match(await page.locator('.period-label').textContent(), /2026.*2027/);
    assert.equal(await page.getByRole('heading',{name:'Estudar',exact:true}).count(),1);
    await capture('agenda');
    await page.getByRole('button',{name:'Adicionar à agenda'}).click();
    await page.getByRole('dialog',{name:'Novo compromisso'}).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog',{name:'Novo compromisso'}).waitFor({state:'hidden'});
    await page.getByRole('heading',{name:'Minha agenda',exact:true}).tap();
    await visit('habitos');
    await page.getByText('750 ml / 2.000 ml',{exact:true}).waitFor();
    await capture('rituais');
    console.log(variant + ': cinco telas em ' + width + ' × ' + height);
    await page.close();
  }
} finally {
  await browser.close();
}
