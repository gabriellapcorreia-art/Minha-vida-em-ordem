const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');

test('planejador completo funciona em tela estreita e isola duas contas fictícias', async t => {
  const root = resolve(__dirname, '..');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH === '' ? undefined : process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  page.setDefaultTimeout(8000);
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.route('https://planner.example.invalid/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/src/bootstrap.js') return route.fulfill({ contentType: 'text/javascript', body:
      "import {mount} from './app.js'; import {createClient} from '/test/fake-supabase.mjs'; mount(createClient(), undefined, {plannerStorage:localStorage});" });
    if (path.endsWith('.mjs')) return route.fulfill({ contentType: 'text/javascript', body: readFileSync(resolve(root, '.' + path), 'utf8') });
    return route.fulfill({ path: resolve(root, '.' + (path === '/' ? '/index.html' : path)) });
  });
  await page.goto('https://planner.example.invalid/');
  const heading = name => page.getByRole('heading', { name, exact: true });
  const box = name => heading(name).locator('..');
  const field = (name, target = page) => target.getByLabel(name, { exact: true });
  const click = (name, target = page) => target.getByRole('button', { name, exact: true }).click();
  const nav = async (route, ready) => {
    await page.locator('nav a[href="#' + route + '"]').click();
    await heading(ready).waitFor();
  };
  async function login(user) {
    await field('E-mail').fill(user + '@example.invalid');
    await field('Senha').fill('teste');
    await click('Entrar');
    await page.locator('#workspace').waitFor();
  }
  await login('a');
  await nav('habitos', 'Novo hábito');
  await field('Nome').fill('Alongamento');
  await click('Criar hábito');
  await field('Alongamento').waitFor();
  await nav('agenda', 'Novo compromisso');
  await field('Título').fill('Rotina na agenda');
  await click('Adicionar compromisso');
  await heading('Rotina na agenda').waitFor();
  await nav('checklists', 'Nova lista personalizada');
  await field('Alongamento').check();
  await page.getByText('Hábito atualizado.', { exact: true }).waitFor();
  await page.getByRole('checkbox', { name: /^Rotina na agenda/ }).check();
  await page.getByText('Compromisso atualizado.', { exact: true }).waitFor();
  await field('Nome da lista').fill('Rotina pessoal');
  await click('Criar lista');
  await heading('Rotina pessoal').waitFor();
  const personal = box('Rotina pessoal');
  await personal.getByLabel('Ou vincular registro existente').selectOption({ label: 'Hábito · Alongamento' });
  await click('Adicionar à lista', personal);
  assert.equal(await field('Alongamento', personal).isChecked(), true);
  await field('Título do item avulso', personal).fill('Separar materiais');
  await click('Adicionar à lista', personal);
  await field('Separar materiais', personal).check();
  await page.getByText('Checklist atualizado.', { exact: true }).waitFor();

  await nav('projetos', 'Novo projeto');
  await field('Nome do projeto').fill('Projeto Feira');
  await field('Orçamento (R$)').fill('350');
  await click('Criar projeto');
  const project = box('Projeto Feira');
  await heading('Projeto Feira').waitFor();
  await project.getByText('Nova tarefa', { exact: true }).click();
  await field('Nome da tarefa', project).fill('Reservar espaço');
  await field('Prazo da tarefa', project).fill('2027-04-02');
  await click('Adicionar tarefa', project);
  await heading('Reservar espaço').waitFor();
  const task = box('Reservar espaço');
  await task.getByText('Vincular à agenda', { exact: true }).click();
  await click('Agendar tarefa', task);
  await task.getByText('Atualizar na agenda', { exact: true }).click();
  await field('Hora (opcional)', task).fill('14:00');
  await click('Atualizar compromisso', task);
  await page.getByText('Compromisso vinculado.', { exact: true }).waitFor();
  await nav('agenda', 'Compromissos');
  assert.equal(await heading('Reservar espaço').count(), 1);

  await nav('metas', 'Nova meta');
  await field('Nome da meta').fill('Entregar feira');
  await page.getByLabel('Cálculo').selectOption('projetos');
  await page.getByLabel('Projetos vinculados').selectOption({ label: 'Projeto Feira' });
  await click('Criar meta');
  await box('Entregar feira').getByText(/0 de 1 tarefas/).waitFor();
  await nav('projetos', 'Novo projeto');
  await box('Reservar espaço').getByText('Editar tarefa', { exact: true }).click();
  await box('Reservar espaço').getByLabel('Situação da tarefa').selectOption('concluida');
  await click('Salvar tarefa', box('Reservar espaço'));
  await page.getByText('Tarefa salva.', { exact: true }).waitFor();
  await nav('metas', 'Nova meta');
  await box('Entregar feira').getByText(/1 de 1 tarefas/).waitFor();

  await nav('estudos', 'Novo curso');
  await field('Nome do curso').fill('Curso fictício');
  await click('Criar curso');
  await field('Nome da disciplina').fill('Matemática');
  await click('Criar disciplina');
  await field('Nome do assunto').fill('Frações');
  await click('Criar assunto');
  await page.getByLabel('Tipo de estudo').selectOption('revisao');
  await field('Minutos estudados').fill('30');
  await field('Questões').fill('10');
  await field('Acertos').fill('8');
  await field('Erros').fill('2');
  await click('Registrar sessão');
  await page.getByText(/30 min · 10 questões · 8 acertos · 2 erros/).waitFor();

  await nav('biblioteca', 'Nova referência');
  await field('Título da referência').fill('Livro Fictício');
  await page.getByLabel('Situação da leitura').selectOption('concluido');
  await field('Total de páginas').fill('80');
  await field('Páginas lidas').fill('80');
  await click('Adicionar referência');
  await heading('Livro Fictício').waitFor();
  await box('Livro Fictício').getByText('Nova citação', { exact: true }).click();
  await field('Texto da citação').fill('Citação fictícia');
  await click('Guardar citação', box('Livro Fictício'));
  await page.getByText('Citação fictícia', { exact: true }).waitFor();
  await field('Quantidade de livros').fill('3');
  await click('Salvar meta anual');
  await page.getByText('1 de 3 livros concluídos', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  await page.reload();
  await heading('Livro Fictício').waitFor();
  await click('Sair');
  await login('b');
  await nav('biblioteca', 'Nova referência');
  assert.equal(await heading('Livro Fictício').count(), 0);
  await nav('checklists', 'Nova lista personalizada');
  assert.equal(await heading('Rotina pessoal').count(), 0);
  assert.deepEqual(failures, []);
});
