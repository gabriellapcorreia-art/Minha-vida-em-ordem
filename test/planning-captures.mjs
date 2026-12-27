import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { openArea, accountAction } from './navigation.cjs';

const commit = process.env.MVO_CAPTURE_SHA;
const output = process.env.MVO_CAPTURE_DIR;
if (!/^[a-f0-9]{40}$/.test(commit ?? '') || !output) throw new Error('Informe o SHA completo e um diretório novo.');
await mkdir(output);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'],
});
const origin = 'https://planejamento.example.invalid';
const captured = [];
try {
  const page = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:3, locale:'pt-BR', isMobile:true, hasTouch:true, reducedMotion:'reduce' });
  await page.clock.setFixedTime(new Date('2027-01-08T13:00Z'));
  page.setDefaultTimeout(8000);
  await page.route('**/*', async route => {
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
  await page.addInitScript(() => {
    if (localStorage.getItem('test-db')) return;
    const created_at = '2027-01-04T11:00:00Z';
    const common = { user_id:'a',created_at };
    localStorage.setItem('test-db',JSON.stringify({
      agenda:[
        { ...common,id:'proxima-semana',titulo:'Encontro fictício da próxima semana',inicio:'2027-01-11T13:00:00Z',categoria:'Pessoal',status:'agendado' },
        ...[
        ['Rotina da manhã','13:00','Autocuidado'],['Trabalho','16:00','Carreira'],
        ['Estudos','17:00','Estudos'],['Treino','23:30','Bem-estar'],
      ].map(([titulo,hour,categoria],i) => ({ ...common,id:'agenda-' + i,titulo,inicio:'2027-01-08T' + hour + ':00Z',categoria,status:'agendado' }))],
      habitos:[{ ...common,id:'leitura',nome:'Leitura',periodo:'manha',ativo:true }],
      habitos_registros:['04','05','07','08'].map(day => ({ ...common,id:'leitura-' + day,habito_id:'leitura',data:'2027-01-' + day,status:'concluido' })),
      conquistas:[
        { ...common,id:'conquista-1',titulo:'Primeira trilha do ano',data_conquista:'2027-01-05',categoria:'Bem-estar' },
        { ...common,id:'conquista-2',titulo:'Concluí meu minicurso',data_conquista:'2027-01-07',categoria:'Estudos' },
      ],
      compras:[],perfil:[],test_notes:[],
    }));
  });

  const button = (name, scope = page) => scope.getByRole('button',{name,exact:true});
  const label = (name, scope = page) => scope.getByLabel(name,{exact:true});
  async function visit(route) {
    await openArea(page,route);
    await page.locator('#view[data-route="' + route + '"]').waitFor();
    await page.locator('#view [aria-busy=true]').waitFor({state:'detached'});
  }
  async function capture(name, scrollTo) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
    if (scrollTo) await scrollTo.evaluate(node => node.scrollIntoView({block:'start'}));
    const file = name + '-' + commit.slice(0,7) + '.png';
    const path = resolve(output,file);
    await page.screenshot({path,animations:'disabled'});
    captured.push({file,sha256:createHash('sha256').update(await readFile(path)).digest('hex')});
  }
  async function enter(account,name,groups) {
    await page.goto(origin);
    await label('E-mail').fill(account + '@example.invalid');
    await label('Senha').fill('teste');
    await button('Entrar').click();
    await label('Nome ou apelido').fill(name);
    await button('Próxima etapa').click();
    for (const group of groups) await button(group).click();
    await button('Próxima etapa').click();
    await page.getByLabel('Paleta').selectOption('rose');
    await page.getByLabel('Tema').selectOption('claro');
    await button('Próxima etapa').click();
    await button('Próxima etapa').click();
    await button('Começar minha jornada').click();
    await page.locator('.chat-reference').waitFor();
  }
  async function createGoal(name,description,photo) {
    const create = page.getByRole('heading',{name:'Nova meta',exact:true}).locator('..');
    await create.getByText('Adicionar meta',{exact:true}).click();
    await label('Nome da meta',create).fill(name);
    await label('Descrição',create).fill(description);
    await label('Prazo',create).fill('2027-06-30');
    await label('Mostrar no mural dos sonhos',create).check();
    if (photo) await label('Enviar foto PNG ou JPEG (até 256 KB)',create).setInputFiles(photo);
    await button('Criar meta',create).click();
    const tile = page.locator('.dream-tile').filter({hasText:name});
    await tile.waitFor();
    if (photo) {
      await tile.locator('img[src^="data:image/"]').waitFor();
      await tile.getByRole('link',{name,exact:true}).click();
      assert.equal(await page.locator(':focus').getAttribute('id').then(id => id.startsWith('goal-detail-')),true);
    }
  }

  await page.goto(origin);
  await button('Entrar').waitFor();
  await capture('00-boas-vindas');
  await capture('00-entrar',page.locator('.login-content'));
  await enter('a','Clara',['Metas e sonhos','Carreira e estudos','Vida saudável','Finanças','Família']);
  await visit('agenda');
  await page.locator('.agenda-timeline').getByText('Rotina da manhã',{exact:true}).waitFor();
  await capture('01-agenda-preenchida');
  await button('Mês',page.locator('.agenda-overview')).click();
  assert.ok(await page.locator('.agenda-period button').count() >= 28);
  assert.equal(await page.locator('.agenda-month-weekday').count(),7);
  assert.equal(await page.locator('.agenda-period > span[aria-hidden=true]').count(),4);
  await capture('01-agenda-mes');

  await button('Menu').click();
  await capture('02-menu-areas');
  await label('Pesquisar área').fill('biblioteca');
  assert.equal(await page.locator('#module-menu a:visible').count(),1);
  await capture('02-menu-pesquisa');
  await label('Pesquisar área').fill('sem resultado fictício');
  await page.getByText('Nenhuma área corresponde à pesquisa.').waitFor();
  await capture('02-menu-vazio');
  await page.keyboard.press('Escape');

  await visit('metas');
  await createGoal('Minha casa','Planejar um espaço acolhedor.',process.env.MVO_DEMO_PHOTO);
  await createGoal('Minha saúde','Construir uma rotina de movimento.');
  await createGoal('Minha formação','Concluir um curso de fotografia.');
  await page.reload();
  await visit('metas');
  await capture('03-metas-mural');
  const firstGoal = page.getByRole('heading',{name:'Minha casa',exact:true}).locator('..');
  const editor = firstGoal.getByText('Editar meta',{exact:true});
  await editor.click();
  await label('Nome da meta',firstGoal).waitFor();
  await capture('03-metas-edicao',firstGoal);

  await visit('evolucao');
  await page.getByText('Revisão e reflexão da semana',{exact:true}).click();
  await page.getByRole('heading',{name:'Minha revisão semanal',exact:true}).waitFor();
  await page.getByText('Ver compromissos e prazos',{exact:true}).click();
  const nextWeek = page.getByRole('heading',{name:'Na próxima semana',exact:true}).locator('..');
  await nextWeek.getByRole('link',{name:'Encontro fictício da próxima semana',exact:true}).waitFor();
  await capture('04-evolucao-preenchida');
  await capture('04-revisao-proxima-semana',nextWeek);
  await button('Mês',page.locator('.evolution-period')).click();
  assert.equal(await button('Mês',page.locator('.evolution-period')).getAttribute('aria-pressed'),'true');
  await capture('04-evolucao-mensal');
  const proposal = page.locator('.review-planning').filter({hasText:'Planejar a partir da revisão'});
  await proposal.getByText('Planejar a partir da revisão',{exact:true}).click();
  await label('Ação',proposal).fill('Rever prioridades de janeiro');
  await button('Adicionar à revisão',proposal).click();
  await proposal.getByRole('checkbox').waitFor();
  assert.equal(await page.locator('html').getAttribute('data-palette'),'rose');
  await capture('04-revisao-proposta',proposal);
  const events = page.locator('.review-planning').filter({hasText:'Acontecimentos que mudam o planejamento'});
  await events.getByText('Acontecimentos que mudam o planejamento',{exact:true}).click();
  await events.getByText('Acompanhar um acontecimento',{exact:true}).click();
  await label('Nome',events).fill('Resultado de uma prova fictícia');
  await label('Condição esperada',events).fill('Receber o resultado oficial');
  await button('Acompanhar',events).click();
  await events.getByText('Acontecimentos que mudam o planejamento',{exact:true}).click();
  await events.getByText('Resultado de uma prova fictícia',{exact:true}).waitFor();
  await capture('04-acontecimento-aguardando',events);

  await page.getByRole('link',{name:'Abrir meu Pote das Conquistas',exact:true}).click();
  await page.locator('#view[data-route=conquistas] .achievement-feature').waitFor();
  await capture('05-pote-preenchido');
  await button('Abrir meu pote').click();
  assert.equal(await page.evaluate(() => document.activeElement.textContent),'Memórias guardadas');
  await button('Lembrar esta semana').click();
  await page.getByText('2 conquistas registradas',{exact:true}).waitFor();
  await capture('05-pote-memorias',page.getByRole('heading',{name:'Memórias guardadas',exact:true}));

  await page.evaluate(() => { location.hash = 'perfil'; });
  await page.locator('#view[data-route=perfil]').waitFor();
  const importPanel = page.locator('.review-planning').filter({hasText:'Importar um planejamento anual'});
  await importPanel.getByText('Importar um planejamento anual',{exact:true}).click();
  const fictitious = {
    format:'mvo-planejamento',version:1,year:2027,key:'captura-ficticia',
    vision:'Reservar tempo para aprender e cuidar de mim.',
    priorities:['Estudar','Ler','Descansar','Criar','Planejar'],
    areas:Array.from({length:13},(_,i)=>({key:'area-' + i,name:'Área fictícia ' + (i + 1)})),
    records:[
      {key:'aula',type:'projeto',name:'Curso de fotografia fictício',area:'area-0'},
      {key:'meta',type:'meta',name:'Completar a formação fictícia',project:'aula',mode:'projetos',area:'area-0'},
      {key:'avaliar',type:'avaliacao',name:'Revisar o começo do ano',date:'2027-01-08',frequency:'trimestral',goal:'meta'},
    ],
  };
  await importPanel.locator('input[type=file]').setInputFiles({name:'planejamento-ficticio.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(fictitious))});
  await button('Conferir planejamento',importPanel).click();
  await importPanel.getByRole('heading',{name:'Prévia de 2027',exact:true}).waitFor();
  await importPanel.getByText('Conferir registros do pacote',{exact:true}).click();
  await capture('06-planejamento-previa',importPanel);
  await button('Confirmar esta importação',importPanel).click();
  await page.getByText('Planejamento importado.',{exact:true}).waitFor();
  await visit('evolucao');
  const evaluations = page.getByRole('heading',{name:'Avaliações do planejamento',exact:true}).locator('..');
  await evaluations.getByText('Histórico e próximas datas',{exact:true}).click();
  await evaluations.getByText('Registrar avaliação',{exact:true}).click();
  await label('Ponto de partida',evaluations).fill('Uma sessão por semana');
  await label('Resultado',evaluations).fill('Três sessões nesta semana');
  await label('Próximo passo',evaluations).fill('Manter o bloco de estudo de sexta');
  await button('Salvar avaliação',evaluations).click();
  await page.getByText('Avaliação salva.',{exact:true}).waitFor();
  await evaluations.getByText('Histórico e próximas datas',{exact:true}).click();
  await evaluations.getByText(/Três sessões nesta semana/).waitFor();
  await capture('07-avaliacao-resultado',evaluations);


  await accountAction(page,'Sair');
  await enter('b','Lia',['Metas e sonhos']);
  for (const [route,file] of [['agenda','01-agenda-vazia'],['metas','03-metas-vazia'],['evolucao','04-evolucao-vazia'],['conquistas','05-pote-vazio']]) {
    await visit(route);
    await capture(file);
  }
  await page.setViewportSize({width:320,height:640});
  for (const route of ['agenda','metas','evolucao','conquistas']) {
    await visit(route);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.deepEqual(await page.locator('.tab-bar a').evaluateAll(links => links.map(link => link.hash)),
    ['#inicio','#agenda','#aurora','#evolucao']);
  await writeFile(resolve(output,'MANIFESTO.json'),JSON.stringify({commit,viewport:[390,844],captured},null,2) + '\n');
} finally {
  await browser.close();
}
