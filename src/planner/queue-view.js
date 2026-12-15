import { prepareOfflineVault, removeOfflineVault } from './offline-vault.js';
import { card, el, form, run } from '../ui.js';
import { encryptedQueue } from './encrypted-queue.js';
import { prepareBatch, executeBatch } from './aurora-executor.js';
import { dayInZone } from '../domain.js';
import { line } from './fields.js';
import { UserError } from '../errors.js';

export function queueCard(ctx) {
  const status = el('p', 'Desativada. Ative apenas no seu dispositivo pessoal.');
  status.setAttribute('role', 'status');
  const items = el('div');
  let queue;
  let generation = 0;
  const screen = async (activeQueue = queue) => {
    const rows = await activeQueue.review();
    if (queue !== activeQueue) return;
    status.textContent = rows.length + ' comando(s) na fila privada.';
    items.replaceChildren();
    for (const item of rows) {
      const line = el('p', item.command);
      const review = el('button', 'Revisar para sincronizar', 'quiet');
      review.type = 'button';
      review.onclick = () => run(review, async () => {
        if (queue !== activeQueue) return;
        const completed = (await ctx.planner.list('auroraOperations')).some(row => row.id === item.id);
        if (queue !== activeQueue) return;
        if (completed) {
          await activeQueue.acknowledge(item.id);
          await screen(activeQueue);
          if (queue === activeQueue) status.textContent = 'Comando já sincronizado.';
          return;
        }
        const today = dayInZone(new Date(item.date), ctx.zone);
        const plan = await prepareBatch({ ...ctx, today }, item.command);
        if (queue !== activeQueue) return;
        if (!plan.changes.length && !plan.legacy.length) {
          status.textContent = 'A fila é para alterações. Copie o texto para consultar online.';
          return;
        }
        plan.id = item.id;
        const confirm = el('button', 'Confirmar envio');
        confirm.type = 'button';
        confirm.onclick = () => run(confirm, async () => {
          if (queue !== activeQueue) return;
          let result;
          try {
            result = await executeBatch(ctx.planner, plan, true);
          } catch (error) {
            if (error instanceof UserError || queue !== activeQueue) throw error;
            const saved = await ctx.planner.list('auroraOperations').catch(() => []);
            if (!saved.some(row => row.id === item.id)) throw error;
            result = {duplicate:true};
          }
          await activeQueue.acknowledge(item.id);
          await screen(activeQueue);
          if (queue === activeQueue) status.textContent = result.duplicate ? 'Comando já sincronizado.' : result.applied + ' alteração(ões) sincronizada(s).';
        });
        line.replaceChildren(document.createTextNode(plan.steps.join(' · ') + ' '), confirm);
      });
      const discard = el('button', 'Descartar rascunho', 'quiet');
      discard.type = 'button';
      discard.onclick = () => run(discard, async () => {
        if (queue !== activeQueue) return;
        await activeQueue.acknowledge(item.id);
        await screen(activeQueue);
      });
      items.append(line, review, discard);
    }
  };
  const capture = form(line('Comando para revisar depois', 'command', 'text', 'required maxlength="1200"'),
    'Guardar na fila criptografada', async (data, node) => {
      const activeQueue = queue;
      if (!activeQueue) return;
      await activeQueue.enqueue(data.command);
      await screen(activeQueue);
      if (queue === activeQueue) node.reset();
    });
  capture.hidden = true;
  const activate = form(line('Senha da fila neste aparelho', 'passphrase', 'password', 'required minlength="12" autocomplete="off"') +
    '<label><input type="checkbox" required> Este é meu dispositivo pessoal</label>',
  'Desbloquear fila', async (data, node) => {
    const request = ++generation;
    const candidate = encryptedQueue({ storage: localStorage, owner: ctx.userId, passphrase: data.passphrase, optIn: true });
    await candidate.review();
    if (request !== generation) return;
    queue = candidate;
    await screen(candidate);
    if (queue !== candidate) return;
    capture.hidden = false;
    node.reset();
  });
  const close = el('button', 'Bloquear fila neste aparelho', 'quiet');
  close.type = 'button';
  close.onclick = () => {
    generation++;
    queue = undefined;
    activate.reset();
    capture.reset();
    capture.hidden = true;
    items.replaceChildren();
    status.textContent = 'Fila bloqueada. Os rascunhos continuam criptografados neste aparelho.';
  };
  const ordinaryScopes = { agenda:'Contagem de compromissos', habitos:'Nomes de hábitos', projetos:'Títulos e prazos de tarefas',
    checklists:'Contagem de itens de checklist', fitness:'Total de hidratação', estudos:'Tempo total de estudo' };
  const scopeFields = Object.entries(ordinaryScopes).filter(([route]) => ctx.enabledModules.includes(route))
    .map(([route,label]) => '<label><input type="checkbox" name="' + route + '" checked> ' + label + '</label>').join('');
  const prepare = form(line('Senha já usada na fila','password','password','required minlength="12" autocomplete="off"') +
    '<label><input type="checkbox" required> Guardar tarefas e nomes de hábitos neste dispositivo pessoal por 24 horas</label>' +
    '<fieldset><legend>Informações desta cópia cifrada</legend>' + scopeFields +
    '<label><input type="checkbox" name="health"> Incluir somente a contagem de registros intestinais</label>' +
    '<label><input type="checkbox" name="finance"> Incluir somente a contagem de lançamentos financeiros</label></fieldset>',
    'Preparar abertura offline',async (data,node) => {
      try {
        const candidate = encryptedQueue({storage:localStorage,owner:ctx.userId,passphrase:data.password,optIn:true});
        await candidate.review();
        const modules = Object.keys(ordinaryScopes).filter(route => data[route]);
        if (data.health) modules.push('saude');
        if (data.finance) modules.push('financeiro');
        await prepareOfflineVault(ctx,localStorage,data.password,Date.now(),{modules,health:Boolean(data.health),finance:Boolean(data.finance)});
        status.textContent = 'Cópia offline preparada para este aparelho.';
      } finally { node.reset(); }
    });
  const remove = el('button','Remover cópia offline','quiet');
  remove.type = 'button';
  remove.onclick = () => { removeOfflineVault(localStorage); status.textContent = 'Cópia offline removida.'; };
  return card('Fila de comandos offline', status, activate, capture, close, items, prepare, remove);
}
