const { openArea, accountAction } = require('./navigation.cjs');
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');

const root = resolve(__dirname, '..');
const mock = readFileSync(resolve(__dirname, 'fake-supabase.mjs'), 'utf8');

test('fluxo autenticado do protótipo em Chromium', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH === '' ? undefined : process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.route('https://cdn.jsdelivr.net/**', route => route.fulfill({ contentType: 'text/javascript', body: mock }));
  await page.route('https://app.example.invalid/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ path: resolve(root, '.' + (path === '/' ? '/index.html' : path)) });
  });
  await page.goto('https://app.example.invalid/');
  const navigate = async (route, heading) => {
    await openArea(page,route);
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
  };
  const login = async (user, password) => {
    await page.getByLabel('E-mail').fill(user + '@example.invalid');
    await page.getByLabel('Senha').fill(password);
    await page.getByRole('button', { name: 'Entrar' }).click();
  };
  assert.equal(await page.locator('#workspace').isVisible(), false);
  await page.getByRole('link',{name:'Começar minha jornada',exact:true}).click();
  await login('a', 'inválida');
  await page.getByText('Não foi possível entrar.', { exact: false }).waitFor();
  await login('a', 'teste');
  await page.getByRole('heading', { name: 'Visão geral' }).waitFor();
  assert.equal(await page.locator('html').evaluate(node => getComputedStyle(node).colorScheme), 'dark');

  await navigate('notas', 'Minhas notas');
  await page.getByText('Nota anterior <b>preservada</b>', { exact: true }).waitFor();
  assert.equal(await page.locator('#view b').count(), 0);
  await page.getByLabel('Anotação').fill('Nova nota fictícia');
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await page.getByText('Nova nota fictícia').waitFor();

  await navigate('perfil', 'Meu perfil');
  await page.getByText('Editar perfil',{exact:true}).click();
  await page.getByLabel('Nome de exibição').fill('Pessoa de teste');
  await page.getByLabel('Tema').selectOption('claro');
  const image = { name: 'teste.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQMcAAAAASUVORK5CYII=', 'base64') };
  await page.getByRole('button',{name:'Usar o fuso deste aparelho'}).click();
  assert.equal(await page.getByLabel('Fuso horário').inputValue(),await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
  await page.getByLabel('Foto').setInputFiles(image);
  await page.getByRole('img',{name:'Prévia da nova foto de perfil'}).waitFor();
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await page.getByRole('img', { name: 'Foto do perfil' }).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'claro');
  await page.getByText('Editar perfil',{exact:true}).click();
  await page.getByLabel('Tema').selectOption('escuro');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'escuro');

  await navigate('agenda', 'Seu calendário');
  const calendar = page.getByRole('heading',{name:'Seu calendário',exact:true}).locator('..');
  await calendar.getByRole('button',{name:'Ano',exact:true}).click();
  assert.equal(await calendar.locator('.agenda-period button').count(),12);
  await calendar.locator('.agenda-period button').first().click();
  assert.equal(await calendar.getByRole('button',{name:'Mês',exact:true}).getAttribute('aria-pressed'),'true');
  await calendar.getByRole('button',{name:'Semana',exact:true}).click();
  assert.equal(await calendar.locator('.agenda-period button').count(),7);

  const selectedDay = await calendar.locator('.agenda-period button[aria-pressed=true] strong').textContent();
  await calendar.getByRole('button',{name:'Adicionar à agenda',exact:true}).click();
  assert.equal(Number((await page.getByLabel('Início',{exact:true}).inputValue()).slice(-2)),Number(selectedDay));
  await page.getByLabel('Título').fill('Consulta fictícia');
  await page.getByRole('button', { name: 'Adicionar compromisso' }).click();
  await page.getByRole('heading', { name: 'Consulta fictícia' }).waitFor();
  const newEvent = page.getByRole('heading', { name: 'Novo compromisso' }).locator('..');
  await page.getByRole('button',{name:'Adicionar à agenda'}).click();
  await newEvent.getByLabel('Título').fill('Dia de planejamento');
  await newEvent.getByLabel('Dia inteiro').check();
  assert.equal(await newEvent.getByLabel('Hora de início').isVisible(), false);
  await newEvent.getByRole('button', { name: 'Adicionar compromisso' }).click();
  const allDay = page.getByRole('heading', { name: 'Dia de planejamento' }).locator('xpath=../..');
  await allDay.getByText('Dia inteiro', { exact: false }).filter({ visible: true }).first().waitFor();
  await allDay.getByText('Editar compromisso').click();
  await allDay.getByLabel('Situação').selectOption('cancelado');
  await allDay.getByRole('button', { name: 'Salvar compromisso' }).click();
  await allDay.getByText('Cancelado', { exact: false }).filter({ visible: true }).first().waitFor();

  await navigate('habitos', 'Novo hábito');
  if (await page.getByText(/^Consultando /).isVisible()) {
    await page.getByText(/^Consultando /).click();
    await page.getByRole('button',{name:'Voltar para hoje',exact:true}).click();
  }
  await page.getByText('Ver calendário de constância',{exact:true}).click();
  const constancy = page.getByRole('heading',{name:'Calendário de constância',exact:true}).locator('..');
  await constancy.waitFor();
  assert.equal(await constancy.locator('.constancy-grid button').count(),7);
  await constancy.getByRole('button',{name:'Mês',exact:true}).click();
  assert.ok(await constancy.locator('.constancy-grid button').count() >= 28);
  await page.getByText('Adicionar hábito',{exact:true}).click();
  await page.getByLabel('Nome', { exact: true }).fill('Leitura');
  await page.getByRole('button', { name: 'Criar hábito' }).click();
  await page.locator('.ritual-period[data-period=manha] > summary').click();
  await page.getByLabel('Leitura', { exact: true }).check();
  await page.getByText('Checklist atualizado.',{exact:true}).waitFor();
  await page.getByText('Ações do hábito',{exact:true}).click();
  await page.getByText('Mudar situação do dia', { exact: true }).click();
  await page.getByLabel('Situação diária').selectOption('nao_programado');
  await page.getByRole('button', { name: 'Salvar situação' }).click();
  await page.getByText('Não programado', { exact: false }).filter({ visible: true }).first().waitFor();
  assert.equal(await page.getByLabel('Leitura', { exact: true }).isChecked(), false);

  await navigate('aurora', 'Comandos da Aurora');
  const command = async (input, result) => {
    await page.getByLabel('Comando', { exact: true }).fill(input);
    await page.getByRole('button', { name: 'Enviar' }).click();
    await page.getByText(result, { exact: true }).waitFor();
  };
  await command('concluí Leitura', 'Hábito registrado no checklist de hoje.');
  await command('marcar reunião amanhã às 14h30', 'Compromisso adicionado à agenda.');
  await command('adicionar café à lista de compras', 'Item adicionado à lista.');
  await command('adicionar café à lista de compras', 'O item já está na lista.');
  await navigate('compras', 'Sua lista');
  await page.getByLabel('café', { exact: true }).check();
  await page.getByText('Lista atualizada.', { exact: true }).waitFor();

  await navigate('conquistas', 'Memórias guardadas');
  await page.getByRole('button',{name:'Abrir meu pote'}).click();
  assert.ok(await page.getByRole('heading',{name:'Memórias guardadas',exact:true}).evaluate(node => node === document.activeElement));
  await page.getByText('Registrar conquista',{exact:true}).click();
  await page.getByLabel('Título').fill('Uma vitória');
  await page.getByLabel('Foto').setInputFiles(image);
  await page.getByRole('button', { name: 'Guardar conquista' }).click();
  await page.getByRole('img', { name: 'Foto da conquista Uma vitória' }).waitFor();
  assert.equal(await page.locator('.celebrate').evaluate(node => getComputedStyle(node).animationName), 'none');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  await page.reload();
  await page.getByRole('heading', { name: 'Uma vitória' }).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'escuro');
  await page.getByRole('img', { name: 'Foto da conquista Uma vitória' }).waitFor();
  await page.getByText('Editar conquista', { exact: true }).click();
  await page.getByLabel('Remover foto atual').check();
  await page.getByRole('button', { name: 'Salvar conquista' }).click();
  await page.getByText('Conquista guardada no pote.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('img', { name: 'Foto da conquista Uma vitória' }).count(), 0);
  await page.getByRole('heading', { name: 'Uma vitória' }).waitFor();
  await accountAction(page,'Sair');
  await page.getByRole('button', { name: 'Entrar' }).waitFor();
  assert.equal(await page.locator('#view').textContent(), '');
  await login('b', 'teste');
  await page.getByText('Guarde sua primeira conquista.').waitFor();
  await navigate('notas', 'Minhas notas');
  await page.getByText('Nenhuma nota cadastrada.').waitFor();
  assert.deepEqual(failures, []);

  const variant = await browser.newPage();
  await variant.addInitScript(() => {
    localStorage.setItem('test-auth', 'a');
    localStorage.setItem('test-db', JSON.stringify({
      agenda: [], habitos: [], habitos_registros: [], compras: [], conquistas: [], test_notes: [],
      perfil: [{ user_id: 'a', tema: 'automatico', fuso_horario: 'Inválido/Fuso' }],
    }));
  });
  await variant.route('https://cdn.jsdelivr.net/**', route => route.fulfill({ contentType: 'text/javascript', body: mock }));
  await variant.route('https://app.example.invalid/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/src/deployment.js') {
      const code = readFileSync(resolve(root, 'src/deployment.js'), 'utf8')
        .replace('product: {}', "product: { name: 'Equipe Exemplo', title: 'Agenda da equipe', enabledModules: ['agenda', 'perfil'] }");
      return route.fulfill({ contentType: 'text/javascript', body: code });
    }
    return route.fulfill({ path: resolve(root, '.' + (path === '/' ? '/index.html' : path)) });
  });
  await variant.goto('https://app.example.invalid/#compras');
  await variant.getByRole('heading', { name: 'Visão geral' }).waitFor();
  assert.equal(await variant.title(), 'Agenda da equipe');
  assert.equal(await variant.locator('#brand-name').textContent(),'Equipe Exemplo');
  assert.equal(await variant.locator('.masthead .brand').isVisible(),false);
  assert.equal(await variant.locator('nav a[href="#compras"]').count(), 0);
  await openArea(variant,'perfil');
  await variant.getByRole('heading',{name:'Meu perfil',exact:true}).waitFor();
  assert.equal(await variant.locator('#view h1').evaluate(node => node.matches(':focus-visible')),false);
  await variant.locator('.tab-bar a[href="#agenda"]').press('Enter');
  await variant.locator('#view[data-route=agenda] h1:focus-visible').waitFor();
  await openArea(variant,'perfil');
  await variant.getByText('Editar perfil',{exact:true}).click();
  assert.equal(await variant.getByLabel('Fuso horário').inputValue(), 'America/Sao_Paulo');
  await variant.evaluate(() => {
    localStorage.setItem('test-auth-revoked', 'yes');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await variant.getByText('Sessão encerrada. Entre novamente.').waitFor();
  assert.equal(await variant.locator('#view').textContent(), '');
  assert.equal(await variant.evaluate(() => document.activeElement.name), 'email');
});
