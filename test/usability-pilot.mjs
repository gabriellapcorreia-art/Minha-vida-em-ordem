import { openArea } from './navigation.cjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { performance } from 'node:perf_hooks';

const url = 'http://127.0.0.1:3000/';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH === '' ? undefined : process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
  args: ['--no-sandbox'],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(8000);
  const times = {};
  const task = async (name, action) => {
    const now = performance.now();
    await action();
    times[name] = Math.round((performance.now() - now) / 100) / 10;
  };
  const button = name => page.getByRole('button', { name, exact: true });
  const field = name => page.getByLabel(name, { exact: true });
  const heading = name => page.getByRole('heading', { name, exact: true });
  const nav = route => openArea(page,route);
  const type = (target, content) => target.pressSequentially(content, { delay: 65 });
  await page.goto(url);
  await task('configuracao', async () => {
    await type(field('E-mail'), 'c@example.invalid');
    await type(field('Senha'), 'teste');
    await button('Entrar').click();
    await type(field('Nome ou apelido'), 'Perfil fictício');
    await button('Próxima etapa').click();
    await button('Finanças').click();
    await button('Vida saudável').click();
    await button('Próxima etapa').click();
    await page.getByLabel('Paleta').selectOption('oceano');
    await button('Próxima etapa').click();
    await field('Nome da assistente').fill('');
    await type(field('Nome da assistente'), 'Íris');
    await button('Próxima etapa').click();
    await page.getByLabel('Proatividade').selectOption('ativa');
    await button('Começar minha jornada').click();
    await heading('Comandos da Íris').waitFor();
  });
  await task('despesa_por_texto', async () => {
    await nav('inicio');
    await page.getByText('Captura rápida',{exact:true}).filter({visible:true}).click();
    await type(field('Captura rápida por texto ou ditado'), 'registrar despesa 25 reais: caderno');
    await button('Registrar').click();
    await page.getByText('Pronto, salvei a alteração.', { exact: true }).waitFor();
  });
  await task('lote_em_duas_areas', async () => {
    await type(field('Captura rápida por texto ou ditado'), 'registrar hidratacao 250 ml; registrar despesa 12 reais: livro');
    await button('Registrar').click();
    await page.getByText('Pronto, salvei 2 alterações.', { exact: true }).waitFor();
  });
  await task('area_e_campo', async () => {
    await nav('personalizar');
    await type(field('Nome da nova área'), 'Horta fictícia');
    await button('Criar área').click();
    await button('Menu').click();
    await page.getByRole('link', { name: 'Horta fictícia', exact: true }).click();
    await type(field('Nome do campo'), 'Data de plantio');
    await button('Adicionar campo').click();
    await page.getByLabel('Data de plantio', { exact: true }).waitFor();
  });
  await task('rotina_aprovada', async () => {
    await nav('inicio');
    await page.getByText('Captura rápida',{exact:true}).filter({visible:true}).click();
    await type(field('Captura rápida por texto ou ditado'), 'planejar autocuidado: pausa amanhã às 20h semanalmente');
    await button('Registrar').click();
    await button('Confirmar alterações').click();
    await page.getByText('Pronto, salvei 2 alterações.', { exact: true }).waitFor();
  });
  await task('consulta', async () => {
    await nav('aurora');
    await type(field('Comando'), 'balanço semanal');
    await button('Enviar').click();
    await page.getByText(/250 ml registrados.*conquista/).waitFor();
  });
  await task('lembrete', async () => {
    await nav('inicio');
    await page.getByText('Captura rápida',{exact:true}).filter({visible:true}).click();
    await type(field('Captura rápida por texto ou ditado'), 'lembrete: separar caderno hoje às 20h');
    await button('Registrar').click();
    await page.getByText('Pronto, salvei a alteração.', { exact: true }).waitFor();
    await nav('lembretes');
    await heading('separar caderno').waitFor();
  });
  await task('alerta_financeiro', async () => {
    await nav('personalizar');
    const alerts = button('Configurar Aurora');
    if (await alerts.getAttribute('aria-pressed') === 'false') {
      await alerts.click();
      await button('Salvar personalização').click();
      await page.getByText('Personalização salva.',{exact:true}).waitFor();
    }
    await nav('aurora-config');
    await page.getByLabel('Ativar verificações').check();
    await field('A partir de').fill('00:00');
    await type(field('Orçamento mensal (R$)'), '30');
    await button('Salvar configurações da Íris').click();
    await page.getByText(/do orçamento usado/).waitFor();
  });
  await task('navegacao', async () => {
    await nav('financeiro');
    await heading('caderno').waitFor();
    await nav('agenda');
    await heading('Compromissos').waitFor();
    await nav('inicio');
    await page.getByText('Captura rápida',{exact:true}).filter({visible:true}).click();
    await heading(/Bo[ma] (dia|tarde|noite), Perfil fictício!/).waitFor();
  });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  console.log(JSON.stringify(times));
} finally { await browser.close(); }
