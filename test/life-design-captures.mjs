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
const origin = 'https://areas.example.invalid';
const captured = [];
try {
  const page = await browser.newPage({ locale:'pt-BR',viewport:{width:390,height:844}, deviceScaleFactor:3, isMobile:true, hasTouch:true, reducedMotion:'reduce' });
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
  // Attribution for the optional demonstration photograph is in the visual review document.
  const file = process.env.MVO_DEMO_PHOTO;
  const image = file ? 'data:image/jpeg;base64,' + (await readFile(file)).toString('base64') : '';
  await page.addInitScript(image => {
    const enabled = ['financeiro','saude','fitness','beleza','estudos','biblioteca','filhos','casa','desejos',
      'pessoal','espiritualidade','social','viagens','documentos','perfil','projetos','compras','habitos','lembretes','checklists'];
    if (!localStorage.getItem('test-db')) {
      localStorage.setItem('test-db',JSON.stringify({ agenda:[],habitos:[],habitos_registros:[],conquistas:[],test_notes:[],
        compras:[{id:'compra-1',user_id:'a',nome:'Café',categoria:'Despensa',quantidade:1,unidade:'pacote',comprado:false}],
        perfil:[{id:'perfil-a',user_id:'a',nome_exibicao:'Clara Fictícia',tema:'claro',fuso_horario:'America/Sao_Paulo'}] }));
    }
    for (const owner of ['a','b']) {
      const key = 'mvo-planner-2027:' + owner;
      if (localStorage.getItem(key)) continue;
      const experience = [{id:'prefs',configured:true,nickname:owner === 'a' ? 'Clara' : 'Lia',assistant:'Aurora',
        palette:'rose',theme:'claro',style:'acolhedor',proactivity:'discreta',enabled}];
      const filled = {
        orcamentos:[{id:'orc',name:'Alimentação',category:'Alimentação',scope:'pessoal',month:'2027-01',value:500}],
        saldos:[{id:'conta',name:'Conta do cotidiano',scope:'pessoal',value:3450,date:'2027-01-01',balanceType:'credor'}],
        movimentacoes:[
          {id:'m1',name:'Renda de janeiro',date:'2027-01-03',type:'receita',value:1500,status:'realizado',scope:'pessoal',bank:'saldos:conta'},
          {id:'m2',name:'Feira da semana',date:'2027-01-06',type:'despesa',value:176.4,status:'realizado',scope:'pessoal',category:'Alimentação',bank:'saldos:conta'},
        ],
        atendimentos:[{id:'consulta',name:'Consulta de rotina',date:'2027-01-12',time:'09:30',status:'previsto',type:'consulta',specialty:'Clínica geral'}],
        intestino:[{id:'int-1',day:'2027-01-06',state:'normal',bristol:4},{id:'int-2',day:'2027-01-07',state:'ausencia'},{id:'int-3',day:'2027-01-08',state:'dificuldade'}],
        treinos:[
          {id:'t1',name:'Musculação',date:'2027-01-04',modality:'Musculação',status:'realizado',duration:45},
          {id:'t2',name:'Caminhada',date:'2027-01-06',modality:'Caminhada',status:'realizado',duration:30},
          {id:'t3',name:'Pilates',date:'2027-01-09',modality:'Pilates',status:'previsto'},
        ],
        medidas:[{id:'medida',name:'Medição fictícia',date:'2027-01-07',weight:62,waist:74}],
        exercicios:[{id:'carga',name:'Remada',workout:'treinos:t1',load:20,sets:3,repetitions:10}],
        produtos:[{id:'p1',name:'Kit de cuidado capilar',quantity:2,minimum:1}],
        hidratacao:[{id:'a1',name:'Água',date:'2027-01-08',volume:750}],
        cuidados:[{id:'rotina',name:'Skincare da manhã',date:'2027-01-08',time:'07:30',type:'skincare_dia',status:'previsto'},
          {id:'rotina-2',name:'Hidratação capilar',date:'2027-01-08',time:'19:30',type:'hidratacao',status:'previsto'}],
        projects:[{id:'pr',name:'Cantinho de leitura',state:'em_andamento'}],
        tasks:[{id:'tp1',project:'pr',name:'Escolher luminária',state:'aberta',deadline:'2027-01-11',priority:'normal'},{id:'tp2',project:'pr',name:'Medir a estante',state:'concluida',priority:'normal'}],
        courses:[{id:'curso',name:'Design editorial'}],
        subjects:[{id:'disc',name:'Tipografia',course:'curso'}],
        topics:[{id:'tema',name:'Hierarquia visual',subject:'disc',done:true},{id:'aula',name:'Contraste e escala',subject:'disc',parentTopic:'tema',studyItem:'aula',done:false}],
        sessions:[{id:'estudo',day:'2027-01-07',kind:'novo',topic:'tema',minutes:95,questions:12,correct:9,wrong:3}],
        careerRecords:[{id:'carreira',name:'Curso de design editorial',type:'curso',state:'ativo',organization:'Ateliê fictício',date:'2027-01-05'}],
        books:[
          {id:'livro1',name:'O mapa das pequenas coisas',author:'Marina Fictícia',kind:'livro',state:'leitura',pages:240,current:92,cover:'paisagem',rating:4.5},
          {id:'livro2',name:'Cadernos de inverno',author:'Clara Fictícia',kind:'livro',state:'leitura',pages:160,current:40},
        ],
        dependentes:[{id:'m',name:'Mila Fictícia',relation:'Filha',birthday:'2017-04-17'},{id:'l',name:'Léo Fictício',relation:'Filho'}],
        familia:[{id:'comp',name:'Aula de música',child:'dependentes:m',type:'extra',date:'2027-01-12',time:'16:00',status:'previsto'},
          {id:'memoria',name:'Passeio nas montanhas',child:'dependentes:l',type:'memoria',date:'2027-01-07',status:'realizado',photo:'documentos:paisagem'},
          {id:'marco',name:'Primeira apresentação de música',child:'dependentes:m',type:'conquista',date:'2027-01-06',status:'realizado'}],
        documentos:[{id:'paisagem',name:'Paisagem da viagem',person:'Família fictícia',category:'Memórias',date:'2027-01-07',...(image ? {image} : {})}],
        desejos:[{id:'desejo',name:'Quadro de paisagem',category:'Casa',value:180,state:'planejado',priority:'normal',photo:'documentos:paisagem'}],
        destinos:[{id:'destino',name:'Fim de semana nas montanhas',city:'Montanhas de demonstração',photo:'documentos:paisagem',budget:1650,state:'planejado'}],
        roteiros:[],
        ambientes:[{id:'sala',name:'Sala de leitura'}],
        tarefasdomesticas:[{id:'c1',name:'Organizar a estante',room:'ambientes:sala',date:'2027-01-08',status:'previsto'}],
        diario:[{id:'d1',name:'Um começo tranquilo',date:'2027-01-08',type:'diario',note:'Reservei um momento para respirar.'}],
        espiritual:[{id:'e1',name:'Momento de gratidão',type:'compromisso',date:'2027-01-09',status:'previsto'}],
        social:[{id:'s1',name:'Café com as amigas',type:'encontro',date:'2027-01-09'}],
      };
      localStorage.setItem(key,JSON.stringify(owner === 'a' ? {experience,...filled} : {experience}));
    }
  },image);
  const screens = [
    ['financeiro','financas'],['saude','saude'],['saude','saude-intestinal','Saúde Intestinal'],
    ['fitness','atividade-fisica'],['beleza','autocuidado'],['estudos','estudos'],['estudos','carreira','Formação e carreira'],
    ['biblioteca','biblioteca'],['filhos','familia'],['pessoal','diario'],['espiritualidade','espiritualidade'],
    ['social','relacionamentos'],['viagens','viagens'],['casa','casa'],['desejos','lista-de-desejos'],
    ['documentos','documentos'],['projetos','projetos'],['compras','compras'],['perfil','perfil'],['personalizar','personalizacao'],
  ];
  async function capture(name,target) {
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
    if (target) {
      const heading = page.getByRole('heading',{name:target,exact:true});
      await heading.evaluate(node => node.closest('section').scrollIntoView({block:'start'}));
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),name);
    const file = name + '-' + commit.slice(0,7) + '.png';
    const path = resolve(output,file);
    await page.screenshot({path,animations:'disabled'});
    captured.push({file,sha256:createHash('sha256').update(await readFile(path)).digest('hex')});
  }
  const captureOnly = process.env.MVO_CAPTURE_AREAS?.split(',');
  for (const [owner,state] of [['a','preenchida'],['b','vazia']]) {
    await page.goto(origin);
    await page.getByLabel('E-mail',{exact:true}).fill(owner + '@example.invalid');
    await page.getByLabel('Senha',{exact:true}).fill('teste');
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.locator('#workspace').waitFor();
    for (const [route,name,target] of screens) {
      if (captureOnly && !captureOnly.includes(name)) continue;
      await openArea(page,route);
      await page.locator('#view[data-route="' + route + '"]').waitFor();
      await page.locator('#view [aria-busy=true]').waitFor({state:'detached'});
      assert.equal(await page.getByText('Não foi possível carregar esta área.',{exact:true}).count(),0,route);
      if (owner === 'a' && image && route === 'desejos') {
        await page.waitForFunction(() => [...document.images].some(img =>
          img.alt === 'Foto vinculada a Quadro de paisagem' && img.naturalWidth > 0));
      }
      if (route === 'fitness') assert.equal(await page.locator('.training-week > li').count(),7);
      if (owner === 'a' && image && route === 'biblioteca') await page.waitForFunction(() => [...document.images].some(img => img.alt.startsWith('Capa de ') && img.naturalWidth > 0));
      if (route === 'biblioteca') assert.equal(await page.locator('.reading-shelf > li').count(),owner === 'a' ? 2 : 0);
      await capture(name + '-' + state,target);
      if (name === 'financas' && owner === 'a') {
        await page.getByRole('button',{name:'Registrar despesa',exact:true}).click();
        const form = page.getByRole('heading',{name:'Receitas e despesas',exact:true}).locator('..');
        assert.equal(await form.locator(':scope > details select[name=type]').inputValue(),'despesa');
        await capture('financas-despesa-rapida','Receitas e despesas');
      }
      if (name === 'autocuidado' && owner === 'a') {
        await page.getByRole('button',{name:'Mês',exact:true}).click();
        assert.equal(await page.locator('.care-grid button').count(),31);
        await capture('autocuidado-calendario-mensal','Autocuidado de hoje');
      }

      const internals = {
        'saude-intestinal':['Registrar ocorrência','Saúde Intestinal'],
        biblioteca:['Adicionar à biblioteca','Nova referência'],
        diario:['Escrever no diário','Diário, humor e reflexões'],
        familia:['Potinho de Aventuras','Universo da família'],
        perfil:['Editar perfil','Meu perfil'],
      };
      if (name === 'atividade-fisica' && owner === 'a') {
        await page.getByText('Ver evolução de medidas e cargas',{exact:true}).click();
        await capture('fitness-medidas-interno','Comparar períodos de treino');
      }
      if (name === 'estudos' && owner === 'a') await capture('estudos-hierarquia-interno','Organização de estudos');
      if (name === 'saude' && owner === 'a') {
        const access = page.getByRole('heading',{name:'Consultas, exames e retornos',exact:true}).locator('..');
        await access.getByRole('button',{name:'Consultas',exact:true}).click();
        await capture('saude-consultas-interno','Consultas, exames e retornos');
      }
      if (name === 'familia' && owner === 'a') {
        await page.getByRole('button',{name:'Abrir espaço de Mila Fictícia',exact:true}).click();
        await page.getByRole('heading',{name:'Primeira apresentação de música',exact:true}).waitFor();
        await capture('familia-ficha-interno','Rotina, escola e desenvolvimento');
      }
      if (internals[name]) {
        const [action,heading] = internals[name];
        const panel = page.getByRole('heading',{name:heading,exact:true}).locator('..');
        await panel.getByText(action,{exact:true}).click();
        await capture(name + '-interno-' + state,heading);
      }

    }
    await page.setViewportSize({width:320,height:640});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({width:390,height:844});
    await accountAction(page,'Sair');
  }
  await writeFile(resolve(output,'MANIFESTO.json'),JSON.stringify({commit,viewport:[390,844],captured},null,2) + '\n');
} finally {
  await browser.close();
}
