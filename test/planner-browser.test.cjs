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
  await nav('agenda', 'Compromissos');
  await heading('Reservar espaço').waitFor();
  assert.equal(await heading('Reservar espaço').count(), 1);
  await nav('projetos', 'Novo projeto');
  await task.getByText('Editar tarefa', { exact: true }).click();
  await field('Hora na agenda (opcional)', task).fill('14:00');
  await field('Prazo da tarefa', task).fill('2027-04-04');
  await click('Salvar tarefa', task);
  await page.getByText('Tarefa salva.', { exact: true }).waitFor();
  await nav('agenda', 'Compromissos');
  await box('Reservar espaço').getByText(/04\/04\/2027 às 14:00/).waitFor();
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
  await nav('agenda', 'Compromissos');
  await box('Reservar espaço').getByText(/Concluído/).waitFor();
  await nav('projetos', 'Novo projeto');
  await task.getByText('Editar tarefa', { exact: true }).click();
  await task.getByLabel('Situação da tarefa').selectOption('cancelada');
  await click('Salvar tarefa', task);
  await page.getByText('Tarefa salva.', { exact: true }).waitFor();
  await nav('agenda', 'Compromissos');
  await box('Reservar espaço').getByText(/Cancelado/).waitFor();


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

  await field('Título da avaliação').fill('Prova fictícia');
  await click('Cadastrar avaliação');
  const assessment = box('Prova fictícia');
  await assessment.getByText('Sem nota registrada', { exact: false }).waitFor();
  await assessment.getByText('Corrigir avaliação', { exact: true }).click();
  await field('Novo título', assessment).fill('Prova corrigida');
  await click('Salvar correção', assessment);
  const correctedAssessment = box('Prova corrigida');
  await correctedAssessment.getByText('Cancelar avaliação', { exact: true }).click();
  await click('Confirmar cancelamento', correctedAssessment);
  await correctedAssessment.getByText(/Cancelada/).waitFor();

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

  const openNew = async (route, name) => {
    await nav(route, name);
    const section = box(name);
    await section.getByText('Novo registro', { exact: true }).click();
    return section;
  };
  const finance = await openNew('financeiro', 'Dívidas e valores a receber');
  await field('Título', finance).fill('Dívida fictícia');
  await field('Valor (R$)', finance).fill('100');
  await field('Quantidade de parcelas', finance).fill('3');
  await field('Vencimento', finance).fill('2027-03-01');
  await click('Adicionar registro', finance);
  await box('Dívida fictícia').getByText(/1\/3/).waitFor();
  await click('Liquidar parcela 1', box('Dívida fictícia'));
  await box('Dívida fictícia').getByRole('button', { name: 'Reabrir parcela 1' }).waitFor();

  const docs = await openNew('documentos', 'Documentos privados');
  await field('Título', docs).fill('Foto fictícia da evolução');
  await field('Categoria', docs).fill('Evolução');
  await field('Foto fictícia opcional', docs).setInputFiles({
    name: 'ficticia.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQMcAAAAASUVORK5CYII=', 'base64'),
  });
  await click('Adicionar registro', docs);
  await heading('Foto fictícia da evolução').waitFor();
  await field('Buscar por título ou categoria').fill('Inexistente');
  await heading('Foto fictícia da evolução').waitFor({ state: 'hidden' });
  await field('Buscar por título ou categoria').fill('evolução');
  await heading('Foto fictícia da evolução').waitFor();

  const family = await openNew('filhos', 'Rotina, escola e desenvolvimento');
  await field('Título', family).fill('Encontro fictício');
  await family.getByLabel('Tipo de registro').selectOption('conexao');
  await family.getByLabel('Documento privado associado').selectOption({ label: 'Foto fictícia da evolução' });
  await click('Adicionar registro', family);
  await click('Enviar para agenda', box('Encontro fictício'));
  await page.getByText('Compromisso sincronizado.', { exact: true }).waitFor();

  const fitness = await openNew('fitness', 'Medidas e bioimpedância');
  await field('Título', fitness).fill('Medida fictícia');
  await field('Peso (kg)', fitness).fill('62.5');
  await fitness.getByLabel('Foto de evolução').selectOption({ label: 'Foto fictícia da evolução' });
  await click('Adicionar registro', fitness);
  await box('Medida fictícia').getByRole('img').waitFor();
  await nav('aurora', 'Comandos da Aurora');
  await field('Comando').fill('registrar hidratação 250 ml');
  await click('Enviar');
  await page.getByText('Hidratação registrada.', { exact: true }).waitFor();
  await field('Comando').fill('corrigir para 275 ml');
  await click('Enviar');
  await page.getByText('1 alteração(ões) realizada(s).', { exact: true }).waitFor();
  await nav('fitness', 'Acompanhamento');
  await page.getByText(/275 ml hoje/).waitFor();

  const beauty = await openNew('beleza', 'Produtos e reposição');
  await field('Título', beauty).fill('Produto fictício');
  await field('Quantidade disponível', beauty).fill('1');
  await field('Avisar reposição a partir de', beauty).fill('2');
  await click('Adicionar registro', beauty);
  await page.getByText('Reposição necessária.', { exact: true }).waitFor();

  const house = await openNew('casa', 'Limpeza, organização e manutenção');
  await field('Título', house).fill('Limpeza fictícia');
  await house.getByLabel('Frequência').selectOption('semanal');
  await click('Adicionar registro', house);
  await heading('Limpeza fictícia').waitFor();
  await click('Criar próxima ocorrência', box('Limpeza fictícia'));
  await page.getByText('Próxima ocorrência criada.', { exact: true }).waitFor();
  assert.equal(await heading('Limpeza fictícia').count(), 2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  const health = await openNew('saude', 'Prescrições, medicamentos e suplementos');
  await field('Título', health).fill('Orientação fictícia');
  await field('Horário informado', health).fill('08:00');
  await health.getByLabel('Frequência').selectOption('diaria');
  await field('Orientação recebida (transcrição)', health).fill('Horário exemplo para teste');
  await click('Adicionar registro', health);
  await heading('Orientação fictícia').waitFor();
  await nav('lembretes', 'Novo lembrete');
  await field('Título do lembrete').fill('Rotina privada fictícia');
  await page.getByLabel('Registro de origem').selectOption({ label: 'Orientação fictícia' });
  await click('Criar lembrete');
  const reminder = box('Rotina privada fictícia');
  await reminder.getByText(/08:00 · Diário/).waitFor();
  const receipt = page.waitForEvent('download');
  await click('Exportar para calendário', reminder);
  const calendar = await receipt;
  assert.equal(calendar.suggestedFilename(), 'lembrete.ics');
  assert.doesNotMatch(readFileSync(await calendar.path(), 'utf8'), /Orientação fictícia|Rotina privada/);

  await nav('aurora', 'Comandos da Aurora');
  await field('Comando').fill('registrar reflexão: pensamento fictício');
  await click('Enviar');
  await click('Confirmar registro privado');
  await page.getByText('Reflexão guardada no diário.', { exact: true }).waitFor();
  await nav('pessoal', 'Diário, humor e reflexões');
  await box('Reflexão da Aurora').getByText(/pensamento fictício/).waitFor();
  await click('Celebrar no Pote', box('Reflexão da Aurora'));
  await page.getByText('Conquista registrada no Pote.', { exact: true }).waitFor();

  const spirit = await openNew('espiritualidade', 'Orações, gratidão e estudos');
  await field('Título', spirit).fill('Gratidão fictícia');
  await spirit.getByLabel('Tipo').selectOption('gratidao');
  await click('Adicionar registro', spirit);
  await heading('Gratidão fictícia').waitFor();

  const social = await openNew('social', 'Datas, aniversários e memórias');
  await field('Título', social).fill('Aniversário fictício');
  await social.getByLabel('Tipo').selectOption('aniversario');
  await click('Adicionar registro', social);
  await box('Aniversário fictício').getByText(/Próximo aniversário/).waitFor();

  const trip = await openNew('viagens', 'Destinos desejados e viagens');
  await field('Título', trip).fill('Viagem fictícia');
  await field('Destino', trip).fill('Destino de teste');
  await click('Adicionar registro', trip);
  await heading('Viagem fictícia').first().waitFor();
  const itinerary = await openNew('viagens', 'Roteiros, reservas e experiências');
  await field('Título', itinerary).fill('Passeio fictício');
  await itinerary.getByLabel('Viagem vinculada').selectOption({ label: 'Viagem fictícia' });
  await itinerary.getByLabel('Tipo').selectOption('familia');
  await click('Adicionar registro', itinerary);
  await heading('Passeio fictício').waitFor();

  const wish = await openNew('desejos', 'Produtos desejados');
  await field('Título', wish).fill('Item fictício de desejo');
  await field('Valor (R$)', wish).fill('53');
  await field('Data planejada', wish).fill('2027-09-10');
  await click('Adicionar registro', wish);
  await click('Atualizar previsão financeira', box('Item fictício de desejo'));
  await page.getByText('Previsão financeira atualizada.', { exact: true }).waitFor();
  await nav('evolucao', 'Período do balanço');
  await box('Período do balanço').locator('select[name=period]').selectOption('mes');
  await click('Atualizar balanço');
  await page.getByText(/sem registro · .* não programado/).waitFor();
  await heading('Estudos por semana').waitFor();
  await heading('Projetos no período').waitFor();
  await nav('inicio', 'Ritual matinal');
  await field('Intenção da manhã').fill('Intenção fictícia');
  await click('Salvar intenção da manhã');
  await page.getByText('Registro do dia salvo.', { exact: true }).waitFor();
  await nav('backup', 'Restaurar o planejador');
  const exportBox = box('Exportar dados');
  await exportBox.getByRole('button', { name: 'Baixar cópia restaurável do planejador' }).locator('..').getByRole('checkbox').check();
  const exported = page.waitForEvent('download');
  await click('Baixar cópia restaurável do planejador', exportBox);
  const backup = await exported;
  const restoreBox = box('Restaurar o planejador');
  await field('Cópia do planejador', restoreBox).setInputFiles(await backup.path());
  await click('Validar cópia', restoreBox);
  await restoreBox.getByText(/registro\(s\) validados/).waitFor();
  await restoreBox.getByRole('checkbox').check();
  await click('Confirmar restauração', restoreBox);
  await restoreBox.getByText(/0 incluído/).waitFor();

  await nav('aurora', 'Comandos da Aurora');
  await field('Comando').fill('registrar hidratação 180 ml; registrar despesa 33 reais: Material de teste');
  await click('Enviar');
  await page.getByText('2 alteração(ões) realizada(s).', { exact: true }).waitFor();
  await nav('aurora-config', 'Histórico de lotes');
  await page.getByRole('listitem').filter({ hasText: '2 alteração(ões)' }).getByRole('button', { name: 'Desfazer lote', exact: true }).click();
  await page.getByText('Lote desfeito.', { exact: true }).waitFor();
  await page.getByText('Nova memória', { exact: true }).click();
  await field('Título da memória').fill('Rotina fictícia');
  await field('O que a Aurora pode lembrar').fill('Revisar o plano pela manhã');
  await click('Guardar memória');
  await heading('Rotina fictícia').waitFor();
  await nav('aurora', 'Comandos da Aurora');
  await field('Comando').fill('balanço anual');
  await click('Enviar');
  await page.getByText(/ml registrados.*conquista/).waitFor();

  await nav('biblioteca', 'Nova referência');
  await page.reload();
  await heading('Livro Fictício').waitFor();
  await click('Sair');
  await login('b');
  await nav('biblioteca', 'Nova referência');
  assert.equal(await heading('Livro Fictício').count(), 0);
  await nav('checklists', 'Nova lista personalizada');
  assert.equal(await heading('Rotina pessoal').count(), 0);
  await nav('documentos', 'Documentos privados');
  assert.equal(await heading('Foto fictícia da evolução').count(), 0);
  await nav('saude', 'Prescrições, medicamentos e suplementos');
  assert.equal(await heading('Orientação fictícia').count(), 0);
  await nav('pessoal', 'Diário, humor e reflexões');
  assert.equal(await heading('Reflexão da Aurora').count(), 0);
  await nav('aurora-config', 'Memória da Aurora');
  assert.equal(await heading('Rotina fictícia').count(), 0);
  assert.deepEqual(failures, []);
});
