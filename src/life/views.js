import { selfAssessment } from "../planner/self-assessment.js";
import { careCalendar } from './care-calendar.js';
import { attachmentField, newPrivateDocument, stagePrivateAttachment } from '../planner/private-attachments.js';
import { ageOn, editorialCard, lifeHighlight, localDay, privateCover, statTiles } from './highlights.js';
import { icon } from '../icons.js';
import { tripSummary, tripSummaryLines } from './trip-summary.js';
import { archivePrivateRecord } from './private-diary.js';
import { prepareCareException, prepareCareReplan, completeCare } from './care-replan.js';
import { fitnessMeasurements, fitnessReport, fitnessSummary, fitnessTrends } from './fitness-summary.js';
import { prepareHouse } from './house.js';
import { hairCare, nextRoutine, routineToday } from './recurrence.js';
import { bowelView } from './bowel.js';
import { UserError } from '../errors.js';
import { parseStatement, statementStatus, statementCandidates, statementLink, validateStatement } from './statements.js';
import { cashProjection, availableCash, invoiceBreakdown, categoryBudget, financeDay, financeOccurrences, financeScope } from './finance.js';
import { el, card, list, run, edit, periodSwitch } from '../ui.js';
import { area, line, entry, editor, editForm, select } from '../planner/fields.js';
import { wishForecast, prepareWishShopping, prepareProductRestock, celebrateEntry } from '../planner/wellbeing.js';
import { groups } from './catalog.js';
import { advanceMonth, socialAgendaDate, cents, collection, executeLifeOperation, expensePlan, familyOccurrencePlan, lifeFields, spiritualOccurrence, obligationSettled, periodDate, validateLifeRecord } from './operations.js';

const maskedFinance = new WeakSet();
const currency = centsValue => (centsValue / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function fieldMarkup(field, name, references) {
  if (field.options) return select(field.label, name, field.options);
  if (field.collections) return select(field.label, name, references, 'Sem vínculo');
  if (field.type === 'textarea') return area(field.label, name);
  if (field.type === 'file') return line(field.label, name, 'file', 'accept="image/png,image/jpeg"');
  const numeric = ['money', 'day', 'integer', 'positive', 'parts', 'percent', 'decimal', 'scale'].includes(field.type);
  const step = ['money', 'decimal', 'percent'].includes(field.type) ? 'min="0" step="0.01" ' : 'min="0" step="1" ';
  return line(field.label, name, numeric ? 'number' : field.type, (numeric ? step : '') + (field.required ? 'required' : ''));
}

export { cashProjection } from './finance.js';

function download(data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = el('a');
  link.href = url;
  link.download = 'documentos-privados.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function lifeView(group) {
  return async ctx => {
    const definitions = groups[group].entities;
    const kinds = new Set(Object.keys(definitions));
    for (const [, fields] of Object.values(definitions)) {
      for (const field of Object.values(fields)) for (const related of field.collections ?? []) kinds.add(related);
    }
    const datasets = Object.fromEntries(await Promise.all([...kinds].map(async kind => [kind, await ctx.planner.list(collection(kind))])));
    const corrections = ['saude','beleza'].includes(group) ? await ctx.planner.list('auroraHistory') : [];
    const canonical = new Map(Object.entries(datasets).flatMap(([kind, rows]) => rows.map(row => [kind + ':' + row.id, row])));
    const familyHabits = ['filhos','casa','beleza'].includes(group) && ctx.enabledModules.includes('habitos')
      ? new Map((await ctx.store.list('habitos')).filter(row => row.ativo !== false).map(row => ['habitos:' + row.id,row.nome]))
      : new Map();
    const restockItems = group === 'casa' && ctx.enabledModules.includes('compras')
      ? new Map((await ctx.store.list('compras')).filter(row => !row.arquivado).map(row => ['compras:' + row.id,row.nome]))
      : new Map();
    const authenticatedFiles = ctx.planner.canRestoreLegacy && ctx.moduleCatalog.has('documentos');
    const documentReferences = fields => Object.entries(fields).filter(([key,field]) =>
      ['photo','document'].includes(key) && field.collections?.includes('documentos'));
    function moodPicker(options) {
      const faces = {sem_registro:'M9 12h6',baixo:'M8 16q4-5 8 0',neutro:'M8 15h8',bom:'M8 14q4 5 8 0',otimo:'M8 13h8q-4 7-8 0Z'};
      return '<fieldset class="diary-moods"><legend>Como me senti</legend>' +
        Object.entries(options).map(([key,label]) => '<label><input type="radio" name="mood" value="' + key + '"' +
          (key === 'sem_registro' ? ' checked' : '') + '><span><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/>' +
          (key === 'sem_registro' ? '' : '<path d="M9 9h.1m5.9 0h.1"/>') +
          '<path d="' + faces[key] + '"/></svg>' + label + '</span></label>').join('') + '</fieldset>';
    }
    function markup(fields, kind) {
      const title = line(kind === 'diario' ? 'Título opcional' : 'Título','name','text',
        ['refeicoes','diario'].includes(kind) ? 'maxlength="150"' : 'required maxlength="150"');
      if (kind === 'diario') return moodPicker(fields.mood.options) +
        area('O que você quer guardar sobre hoje?', 'note') +
        '<details class="diary-extra"><summary>Adicionar detalhes</summary>' + title +
        select('Tipo','type',fields.type.options) + line('Data','date','date') +
        line('Data para reler','future','date') + '</details>';
      return title + Object.entries(fields).map(([name, field]) => {
        if (name === 'habit' && ['filhos','casa','beleza'].includes(group)) return familyHabits.size ? select(field.label,name,familyHabits,'Sem vínculo') : '';
        if (name === 'restock') return restockItems.size ? select(field.label,name,restockItems,'Sem vínculo') : '';
        const refs = new Map((field.collections ?? []).flatMap(kind => datasets[kind].map(row => [kind + ':' + row.id, row.name])));
        if (authenticatedFiles && kind === 'documentos' && field.type === 'file') return attachmentField('privateFile','Enviar ou substituir anexo privado');
        const control = fieldMarkup(field, name, refs);
        return authenticatedFiles && documentReferences({[name]:field}).length ?
          control + attachmentField(name + 'File',name === 'photo' ? 'Enviar foto privada' : 'Enviar documento privado',name === 'photo') : control;
      }).join('');
    }
    async function save(kind, data, row) {
      if (authenticatedFiles && kind === 'documentos' && data.privateFile?.size) {
        const fields = await lifeFields(kind,data);
        const id = row?.id ?? crypto.randomUUID();
        fields.attachment = await stagePrivateAttachment(ctx,data.privateFile,id);
        fields.image = null;
        await ctx.planner.commitAurora(crypto.randomUUID(),[{kind,id,before:row ?? null,fields,
          validate:(item,list) => validateLifeRecord(kind,item,list)}]);
        return ctx.saved('Documento privado salvo.');
      }
      const uploads = authenticatedFiles ? documentReferences(definitions[kind][1]).filter(([key]) => data[key + 'File']?.size) : [];
      if (uploads.length) await lifeFields(kind,data);
      const documents = [];
      for (const [key] of uploads) {
        const document = await newPrivateDocument(ctx,data[key + 'File'],{
          name:(key === 'photo' ? 'Foto · ' : 'Documento · ') + data.name.trim().slice(0,130),
          category:groups[group].title,
        },{photo:key === 'photo'});
        documents.push(document);
        data[key] = 'documentos:' + document.id;
      }
      if (documents.length) await ctx.planner.commitAurora(crypto.randomUUID(),documents);
      let record;
      try {
        record = await executeLifeOperation(ctx, { type: 'salvar_registro', kind, fields: data, id: row?.id, before:row });
      } catch (error) {
        if (!documents.length) throw error;
        throw new UserError('O arquivo está no acervo privado. Abra o registro novamente e selecione o arquivo já enviado.');
      }
      if (row?.scheduled && ctx.enabledModules.includes('agenda') && !(['familia','atendimentos','tarefasdomesticas','cuidados','espiritual','social','roteiros'].includes(kind) && ctx.planner.canCommitMixed)) {
        try { await executeLifeOperation(ctx, { type: 'sincronizar_compromisso', record, category: groups[group].title }); }
        catch { return ctx.saved('Registro salvo. Sincronização pendente; use Enviar para agenda.'); }
      }
      await ctx.saved('Registro salvo.');
    }
    let selectFamilyMember;
    function section(kind, label, fields) {
      const rows = datasets[kind];
      const compactGallery = ['destinos','desejos','produtos'].includes(kind);
      const empty = {
        diario:'Escolha Novo registro para guardar um pensamento ou registrar como se sente.',
        espiritual:'Adicione uma oração, uma reflexão ou um momento de gratidão.',
        social:'Guarde uma data ou uma memória que vale revisitar.',
        destinos:'Adicione seu primeiro destino para começar a planejar.',
        desejos:'Guarde algo que você quer lembrar, com preço ou foto se desejar.',
        produtos:'Cadastre um produto para acompanhar o uso e a reposição.',
        documentos:'Adicione um documento privado para começar seu acervo.',
      }[kind] ?? 'Ainda não há registros aqui.';
      function recordsList(members) {
        const records = list(members,empty,row => {
          const node = entry(row.name);
          node.classList.add('life-entry','life-entry-' + kind);
          const condensed = ['atendimentos','tratamentos','destinos','produtos','desejos','familia'].includes(kind);
          const context = [];
          for (const [key, field] of Object.entries(fields)) {
            const value = row[key];
            if (value === '' || value == null || field.type === 'file') continue;
            const display = key === 'habit' ? familyHabits.get(value) : key === 'restock' ? restockItems.get(value) : field.options?.[value] ?? (field.collections ? canonical.get(value)?.name : field.type === 'money' ? currency(cents(value)) : field.type === 'date' ? localDay(value) : value);
            if (display == null) continue;
            if (condensed && ['type','date','time','status','specialty','state','price','priority','stock'].includes(key)) context.push(String(display));
            else if (!condensed || !['child','photo'].includes(key)) node.append(el('p', field.label + ' · ' + display));

          }
          if (context.length) node.querySelector('h3,h4')?.after(el('p',context.join(' · '),'life-context'));
          const cover = privateCover(ctx,row.image ? row : canonical.get(row.photo),'Foto vinculada a ' + row.name);
          if (cover) {
            cover.classList.add('photo');
            if (compactGallery) node.prepend(cover);
            else node.append(cover);
          }
          if (kind === 'documentos' && row.attachment && ctx.planner.canRestoreLegacy) {
            const button = el('button','Preparar acesso ao anexo','quiet');
            button.type = 'button';
            button.onclick = () => run(button,async () => {
              const url = await ctx.store.workspaceDocumentUrl(row.attachment);
              const link = el('a','Abrir anexo privado');
              link.href = url;
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
              button.replaceWith(link);
            });
            node.append(button);
          }
          if (row.reference && ['documentos', 'desejos'].includes(kind)) {
            const link = el('a', 'Abrir referência externa');
            link.href = row.reference;
            link.rel = 'noopener noreferrer';
            link.target = '_blank';
            node.append(link);
          }
          if (kind === 'orcamentos') {
            const budget = categoryBudget({movements:datasets.movimentacoes,bills:datasets.contas,obligations:datasets.obrigacoes,
              invoices:datasets.faturas,cards:datasets.cartoes,billAdjustments:datasets.ajustescontas},row);
            if (budget && budget.limit > 0) {
              const progress = el('progress');
              progress.max = budget.limit;
              progress.value = Math.min(budget.limit,Math.max(0,budget.projected));
              progress.setAttribute('aria-label','Projeção do orçamento de ' + row.name);
              node.append(progress);
            }
            if (budget) node.append(el('p','Realizado fora do cartão · ' + currency(budget.actual) + ' · Comprometido no cartão · ' +
              currency(budget.committed) + ' · Previsto fora do cartão · ' + currency(budget.expected) +
              ' · Estornos categorizados · ' + currency(budget.credits) + ' · Projeção da categoria · ' + currency(budget.projected) +
              ' · ' + (budget.remaining < 0 ? 'Acima do limite · ' : 'Margem restante · ') + currency(Math.abs(budget.remaining))));
          }
          if (kind === 'faturas') {
            const amounts = invoiceBreakdown(row,datasets.movimentacoes,datasets.cartoes,datasets.faturas);
            node.append(el('p','Compras e parcelas · ' + currency(amounts.purchases) + ' · Estornos · ' + currency(amounts.credits) +
              ' · Pago · ' + currency(amounts.paid) + ' · Em aberto · ' + currency(amounts.remaining)));
            if (amounts.fees) node.append(el('p','Encargos discriminados · ' + currency(amounts.fees)));
            if (amounts.appliedCredit) node.append(el('p','Crédito anterior aplicado · ' + currency(amounts.appliedCredit)));
            if (amounts.credit) node.append(el('p','Crédito para próxima competência · ' + currency(amounts.credit)));
          }
          if (kind === 'obrigacoes' && row.due) {
            const parts = expensePlan(cents(row.value), row.parts || 1);
            node.append(el('h4', 'Parcelas'));
            // A obrigação é a origem de suas parcelas. Alterar a situação de uma parcela não cria outro lançamento.
            const installments = el('ol', null, 'entries');
            parts.forEach((value, index) => {
              const part = entry();
              part.append(el('p', (index + 1) + '/' + parts.length + ' · ' + localDay(advanceMonth(row.due,index)) + ' · ' + currency(value)));
              const paid = obligationSettled(row,index,datasets.movimentacoes ?? []);
              if (paid) part.append(el('p','Liquidado na conta · ' + currency(paid) + ' · Pendente · ' + currency(value - paid)));
              if (row.status === 'previsto' && !paid && !row.renegotiatedTo) {
                const button = el('button', row.settled?.includes(index) ? 'Reabrir parcela ' + (index + 1) : 'Liquidar parcela ' + (index + 1), 'quiet');
                button.onclick = () => run(button, async () => {
                    const old = row.settled ?? [];
                    await ctx.planner.commitAurora(crypto.randomUUID(),[{kind,id:row.id,before:row,
                      fields:{settled:old.includes(index) ? old.filter(value => value !== index) : [...old,index]},
                      validate:(candidate,list) => validateLifeRecord(kind,candidate,list)}]);
                    await ctx.saved('Parcela atualizada.');
                });
                part.append(button);
              }
              installments.append(part);
            });
            node.append(installments);
            if (row.renegotiatedTo) node.append(el('p','Renegociada · previsão transferida ao novo acordo.'));
          }
          if (kind === 'produtos' && Number.isFinite(row.quantity) && Number.isFinite(row.minimum) && row.quantity <= row.minimum) {
            node.append(el('p', 'Reposição necessária.'));
            if (ctx.enabledModules.includes('compras') && ctx.planner.canCommitMixed) node.append(
              editor('', 'Vincular reposição às compras',{},async () => {
                const plan = {changes:[],legacy:[]};
                await prepareProductRestock(ctx,row,plan);
                if (plan.changes.length) await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy);
                await ctx.saved('Reposição disponível na lista de compras.');
              }));

          }
          if (kind === 'produtos') {
            const uses = datasets.cuidados.filter(item => item.product === 'produtos:' + row.id &&
              item.status === 'realizado' && item.date <= ctx.today).sort((a,b) => b.date.localeCompare(a.date));
            if (uses.length) node.append(edit('Histórico de uso',list(uses,'',item =>
              el('li',localDay(item.date) + ' · ' + item.name))));
          }
          if (['cuidados','utilizacoes','atendimentos','sintomas'].includes(kind)) {
            const updates = corrections.filter(entry => entry.target === row.id && entry.action === kind + '_correction');
            for (const entry of updates.slice(-5).reverse()) {
              const previous = entry.previous;
              const previousLabel = kind === 'utilizacoes' ? fields.outcome.options[previous.outcome] :
                [fields.type.options[previous.type], previous.intervalDays ? 'a cada ' + previous.intervalDays + (previous.intervalDays === 1 ? ' dia' : ' dias') :
                  fields.recurring?.options[previous.recurring]].filter(Boolean).join(' · ');
              node.append(el('p','Alteração em ' + entry.effective + ' · Antes: ' + [previousLabel,previous.date].filter(Boolean).join(' · ')));
            }
          }
          node.append(editForm(kind === 'diario' ? 'Revisar anotação' : 'Editar registro', markup(fields, kind), 'Salvar registro', row, data => save(kind, data, row)));
          if (kind === 'hidratacao') {
            if (row.archived) node.append(el('p', 'Arquivado · fora do total do dia.'));
            node.append(editor('', row.archived ? 'Reativar hidratação' : 'Arquivar hidratação', {}, async () => {
              await ctx.planner.save(kind, { archived: !row.archived }, row.id);
              await ctx.saved('Registro de hidratação atualizado.');
            }));
          }
          if (['diario','documentos'].includes(kind)) {
            if (row.archived) node.append(el('p','Entrada arquivada'));
            node.append(editForm(row.archived ? 'Reativar entrada' : 'Arquivar entrada','',
              row.archived ? 'Confirmar reativação' : 'Confirmar arquivo',{},async () => {
                await ctx.planner.commitAurora(crypto.randomUUID(),archivePrivateRecord(kind,row,!row.archived,ctx.today));
                await ctx.saved(row.archived ? 'Entrada reativada.' : 'Entrada arquivada.');
              }));
          }
          if (kind === 'diario' && !row.archived && ctx.enabledModules.includes('conquistas')) {
            node.append(editor('', 'Celebrar no Pote', {}, async () => {
              await celebrateEntry(ctx, row);
              await ctx.saved('Conquista registrada no Pote.');
            }));
          }
          if (kind === 'destinos') {
            const summary = tripSummary(row,datasets.roteiros,ctx.enabledModules.includes('financeiro') ? datasets.movimentacoes : []);
            for (const message of tripSummaryLines(summary)) node.append(el('p',message));
          }
          if (kind === 'social' && row.type === 'aniversario') {
            node.append(el('p', 'Próximo aniversário · ' + socialAgendaDate(row, ctx.today)));
          }
          if (kind === 'desejos' && ctx.enabledModules.includes('compras') && ctx.planner.canCommitMixed &&
              !row.shoppingId && !['adquirido','arquivado'].includes(row.state)) {
            node.append(editor('', 'Vincular à lista de compras', {}, async () => {
              const plan = {changes:[],legacy:[]};
              await prepareWishShopping(ctx,row,plan);
              await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy);
              await ctx.saved('Desejo vinculado à lista de compras.');
            }));
          }
          if (kind === 'desejos' && ctx.enabledModules.includes('financeiro') && row.value !== '' && row.due && !['adquirido', 'arquivado'].includes(row.state)) {
            node.append(editor('', 'Atualizar previsão financeira', {}, async () => {
              await wishForecast(ctx, row);
              await ctx.saved('Previsão financeira atualizada.');
            }));
          }
          if (['atendimentos', 'tratamentos', 'social', 'espiritual', 'roteiros'].includes(kind) &&
              ctx.enabledModules.includes('lembretes') && row.date) {
            const link = el('a', 'Lembrete vinculado');
            link.href = '#lembretes';
            node.append(link);
          }
          if (kind === 'tarefasdomesticas' && !row.origin) {
            const last = datasets.tarefasdomesticas.filter(item => (item.id === row.id || item.origin === row.id) &&
              item.status === 'realizado' && item.date <= ctx.today).map(item => item.date).sort().at(-1);
            if (routineToday(datasets.tarefasdomesticas,ctx.today).some(item => [item.id,item.origin].includes(row.id) && !(item.date === ctx.today && item.status === 'realizado'))) {
              node.append(editor('', 'Concluir tarefa de hoje e atualizar vínculos', {}, async () => {
                const plan = { changes: [], legacy: [], steps: [] };
                await prepareHouse(ctx,{id:row.id},plan);
                if (plan.changes.length) await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy,plan.checks);
                await ctx.saved('Tarefa doméstica atualizada.');
              }));
            }
            const next = nextRoutine(row,ctx.today);
            node.append(el('p','Última execução: ' + (last || 'sem registro') + ' · Próxima previsão: ' + (next || 'sem previsão')));
          }
          if (kind === 'cuidados' && routineToday(rows,ctx.today).some(item => item.id === row.id && !(row.date === ctx.today && row.status === 'realizado'))) {
            node.append(editor('', 'Concluir autocuidado de hoje', {}, async () => {
              const plan = {changes:[],legacy:[],steps:[]};
              await completeCare(ctx,{id:row.id},plan);
              if (plan.changes.length) await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy,plan.checks);
              await ctx.saved('Autocuidado concluído.');
            }));
          }
          if (kind === 'cuidados' && hairCare.has(row.type) && row.date && !row.origin && !row.until &&
              (row.intervalDays || row.recurring && row.recurring !== 'nenhuma') && !['cancelado','arquivado'].includes(row.status)) {
            const review = el('div');
            review.setAttribute('aria-live','polite');
            node.append(editForm('Replanejar próximas etapas',
              line('Vigência','date','date','required') + line('Intervalo em dias','interval','number','required min="1" max="365"') +
              select('Produto a partir da vigência','product',new Map(datasets.produtos.map(item => ['produtos:' + item.id,item.name])), 'Manter o produto'),
              'Propor mudança',{date:ctx.today,interval:row.intervalDays},async data => {
                review.replaceChildren();
                const plan = {changes:[],steps:[],legacy:[]};
                await prepareCareReplan(ctx,{name:row.name,date:data.date,interval:Number(data.interval),product:data.product},plan);
                review.append(el('p',plan.steps[0]),editor('', 'Aplicar replanejamento', {}, async () => {
                  await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy,plan.checks);
                  await ctx.saved('Cronograma replanejado.');
                }));
              }),review);
          }
          if (row.date && !row.until && (row.intervalDays || row.recurring && row.recurring !== 'nenhuma') && !['arquivado','cancelado'].includes(row.status) && ['familia', 'cuidados', 'tarefasdomesticas', 'espiritual'].includes(kind)) {
            node.append(editor('', 'Criar próxima ocorrência', {}, async () => {
              if (kind === 'familia') {
                const plan = await familyOccurrencePlan(ctx,row);
                await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy);
                await ctx.saved('Próxima ocorrência criada.');
                return;
              }
              if (kind === 'espiritual' && (ctx.planner.canCommitMixed || !row.scheduled)) {
                const plan = await spiritualOccurrence(ctx,row);
                await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy);
                await ctx.saved('Próxima ocorrência criada.');
                return;
              }
              const root = row.origin ?? row.id;
              const date = nextRoutine(row,row.date) || periodDate(row.date,row.recurring);
              await executeLifeOperation(ctx, { type: 'salvar_registro', kind, fields: { ...row, date, status: 'previsto' }, identity: { origin: root } });
              await ctx.saved('Próxima ocorrência criada.');
            }));
          }
          if (row.date && ctx.enabledModules.includes('agenda') &&
              (kind === 'familia' && ['compromisso','escolar','extra','saude','vitamina','conexao','passeio','tradicao','tarefa','desenvolvimento'].includes(row.type) && row.status !== 'arquivado' || ['cuidados', 'tarefasdomesticas', 'atendimentos', 'social', 'roteiros'].includes(kind) || kind === 'espiritual' && row.type === 'compromisso')) {
            node.append(editor('', 'Enviar para agenda', {}, async () => {
              await executeLifeOperation(ctx, { type: 'sincronizar_compromisso', record: row, category: groups[group].title });
              await ctx.planner.save(kind, { scheduled: true }, row.id);
              await ctx.saved('Compromisso sincronizado.');
            }));
          }
          return node;
        });
        if (compactGallery && members.length) records.classList.add('life-gallery');
        return records;
      }
      let entries;
      if (kind === 'familia' && datasets.dependentes.length) {
        const spaces = el('div',null,'family-spaces');
        const partitions = [...new Set([...datasets.dependentes.map(row => 'dependentes:' + row.id),...rows.map(row => row.child || '')])];
        const panes = new Map(partitions.map(child => {
          const pane = el('section');
          const member = canonical.get(child);
          const items = rows.filter(row => (row.child || '') === child);
          const heading = el('h3',member?.name ?? 'Sem espaço vinculado');
          heading.tabIndex = -1;
          pane.append(heading);
          if (member) {
            const portrait = privateCover(ctx,member.image ? member : canonical.get(member.photo),'');
            const age = ageOn(member.birthday,ctx.today);
            const profile = el('div',null,'family-portrait');
            if (portrait) profile.append(portrait);
            else {
              const avatar = el('span',null,'family-avatar');
              avatar.append(icon('filhos'));
              avatar.setAttribute('aria-hidden','true');
              profile.append(avatar);
            }
            const identity = el('div');
            identity.append(heading);
            if (age) identity.append(el('p',age));
            profile.append(identity);
            pane.append(profile);
            const areas = [
              ['escola','Escola',item => ['escolar','leitura'].includes(item.type)],
              ['atividades','Atividades',item => item.type === 'extra'],
              ['saude','Saúde',item => Boolean(item.health) || ['saude','vitamina'].includes(item.type)],
              ['rotina','Rotina',item => ['tarefa','compromisso','desenvolvimento'].includes(item.type)],
              ['documentos','Documentos',item => Boolean(item.document)],
              ['financas','Finanças',item => Boolean(item.finance) || ['despesa','previdencia'].includes(item.type)],
              ['memorias','Memórias',item => ['memoria','passeio','conexao','tradicao'].includes(item.type)],
              ['conquistas','Conquistas',item => item.type === 'conquista'],
            ];
            const results = el('div');
            const display = area => {
              const match = areas.find(([key]) => key === area)?.[2];
              results.replaceChildren(recordsList(match ? items.filter(match) : items));
            };
            const filter = periodSwitch([['tudo','Visão geral'],...areas.map(([key,label]) => [key,label])],
              'Áreas de ' + member.name,'tudo',display);
            filter.group.classList.add('family-domains');
            display('tudo');
            pane.append(filter.group,results);
          } else pane.append(recordsList(items));
          spaces.append(pane);
          return [child,pane];
        }));
        const show = value => {
          for (const [child,pane] of panes) pane.hidden = value !== 'todos' && value !== child;
        };
        const filters = periodSwitch([['todos','Todos'],...partitions.map(child => [child,canonical.get(child)?.name ?? 'Sem espaço'])],
          'Espaços da família','todos',show);
        selectFamilyMember = id => {
          if (!panes.has(id)) return;
          filters.select(id);
          show(id);
          panes.get(id).querySelector('h3').focus();
        };
        entries = [filters.group,spaces];
      } else if (group === 'saude' && ['atendimentos','tratamentos'].includes(kind)) {
        const listPanel = el('div');
        const show = value => {
          const selected = rows.filter(row => value === 'todos' || row.type === value);
          const specialties = [...new Set(selected.map(row => row.specialty || 'Sem especialidade'))];
          listPanel.replaceChildren(...(specialties.length ? specialties.flatMap(specialty =>
            [el('h3',specialty),recordsList(selected.filter(row => (row.specialty || 'Sem especialidade') === specialty))]) :
            [el('p','Ainda não há registros nesta categoria.','muted')]));
        };
        const types = kind === 'atendimentos' ?
          [['consulta','Consultas'],['exame','Exames'],['vacina','Vacinas'],['retorno','Retornos'],['checkup','Check-ups'],['ginecologia','Ginecologia']] :
          [['medicamento','Medicamentos'],['suplemento','Suplementos'],['prescricao','Prescrições']];
        const filters = periodSwitch([['todos','Todos'],...types],'Categoria do histórico de saúde','todos',show);
        filters.group.classList.add('health-filters');
        filters.group.querySelectorAll('button').forEach((button,index) => {
          if (index > 0) button.dataset.healthCategory = types[index-1][0];
        });
        show('todos');
        entries = [filters.group,listPanel];
      } else if (['espiritual','social','desejos'].includes(kind)) {
        const filtered = el('div');
        const by = kind === 'desejos' ? 'state' : 'type';
        const available = Object.entries(fields[by].options).filter(([key]) => rows.some(row => row[by] === key));
        const show = value => filtered.replaceChildren(recordsList(value === 'todos' ? rows : rows.filter(row => row[by] === value)));
        const filters = periodSwitch([['todos','Todos'],...available],'Filtrar ' + label.toLocaleLowerCase('pt-BR'),'todos',show);
        filters.group.classList.add('context-record-filters');
        show('todos');
        entries = available.length ? [filters.group,filtered] : [filtered];
      } else if (kind === 'diario') {
        const timeline = el('div',null,'diary-timeline');
        const months = new Map();
        for (const row of [...rows].sort((a,b) => (b.date ?? '').localeCompare(a.date ?? ''))) {
          const month = row.date?.slice(0,7) || '';
          if (!months.has(month)) months.set(month,[]);
          months.get(month).push(row);
        }
        const monthLabel = new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
        for (const [month,items] of months) {
          timeline.append(el('h3',month ? monthLabel.format(new Date(month + '-01T12:00Z')) : 'Sem data'),recordsList(items));
        }
        if (!months.size) timeline.append(recordsList([]));
        entries = [timeline];
      } else if (kind === 'produtos') {
        const catalog = el('div');
        const categories = [...new Set(rows.map(row => row.category?.trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b,'pt-BR'));
        const category = el('select');
        category.append(new Option('Todas as categorias',''),...categories.map(value => new Option(value,value)));
        const filter = el('label','Categoria dos produtos');
        filter.append(category);
        const draw = () => catalog.replaceChildren(recordsList(rows.filter(row => !category.value || category.value === row.category)));
        category.onchange = draw;
        draw();
        entries = [filter,catalog];
      } else entries = [recordsList(rows)];
      const form = editForm(kind === 'diario' ? 'Escrever no diário' : 'Novo registro', markup(fields, kind),
        kind === 'diario' ? 'Guardar no diário' : 'Adicionar registro', { date: ctx.today }, data => save(kind, data));
      const panel = card(label,...(kind === 'diario' ? [form,...entries] : [...entries,form]));
      panel.classList.add('life-records','life-panel-' + kind);
      return panel;
    }
    const highlight = lifeHighlight(group,datasets,ctx.today,ctx,canonical,id => selectFamilyMember?.(id));
    const result = highlight ? [highlight] : [];
    if (group === 'pessoal') result.push(await selfAssessment(ctx));
    if (group === 'beleza') {
      const products = new Map(datasets.produtos.map(row => ['produtos:' + row.id,row]));
      function careActions(row,day,completed) {
        if (completed || day < ctx.today) return undefined;
        const actions = el('div',null,'care-day-actions');
        if (day === ctx.today) actions.append(editor('', 'Concluir cuidado', {},async () => {
          const plan = {changes:[],legacy:[],steps:[]};
          await completeCare(ctx,{id:row.id},plan);
          if (plan.changes.length) await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy,plan.checks);
          await ctx.saved('Autocuidado concluído.');
        }));
        const seriesAnchor = day === row.date && !row.origin && (row.intervalDays || row.recurring && row.recurring !== 'nenhuma');
        if (hairCare.has(row.type) && !seriesAnchor) {
          const review = el('div');
          review.setAttribute('aria-live','polite');
          actions.append(editForm('Adiar cuidado',line('Nova data','destination','date','required min="' + day + '"'),
            'Revisar alteração',{},async data => {
              review.replaceChildren();
              const plan = {changes:[],legacy:[],steps:[]};
              await prepareCareException(ctx,{name:row.name,day,destination:data.destination},plan);
              review.append(el('p',plan.steps[0]),editor('', 'Confirmar adiamento',{},async () => {
                await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy,plan.checks);
                await ctx.saved('Cuidado adiado.');
              }));
            }),review);
        }
        return actions.childElementCount ? actions : undefined;
      }
      const calendar = editorialCard('Autocuidado de hoje','beleza',
        careCalendar(ctx.today,datasets.cuidados,definitions.cuidados[1].type.options,products,careActions));
      calendar.classList.add('care-editorial-calendar');
      result.push(calendar);
    }
    if (group === 'financeiro') {
      const entries = datasets.extratos;
      const reconcile = list(entries,'Nenhuma linha importada.',row => {
        const node = entry(row.name);
        const {exact} = statementCandidates(row,datasets.movimentacoes);
        const bankName = canonical.get(row.bank)?.name ?? '';
        node.append(el('p', [bankName,localDay(row.date),currency(cents(row.value)),statementStatus(row,datasets.movimentacoes,entries)].join(' · ')));
        if (exact.length || row.movement) node.append(editForm('Revisar vínculo',
          select('Movimento correspondente','movement',new Map(exact.map(item => [item.id,item.name])),'Sem vínculo'),
          'Confirmar vínculo',row,async data => {
            await ctx.planner.commitAurora(crypto.randomUUID(),statementLink(row,data.movement,ctx.today));
            await ctx.saved('Vínculo de extrato atualizado.');
          }));
        return node;
      });
      result.push(card('Conciliação de extratos',edit('Ajuda com o formato',el('p','O CSV pode ter até 100 linhas e usar o cabeçalho data;descricao;valor;id. Valores negativos indicam saída.')),
        edit('Importar um extrato',editor(select('Conta do extrato','bank',new Map(datasets.saldos.map(row => ['saldos:' + row.id,row.name]))) +
          line('Arquivo CSV (opcional)','file','file','accept=".csv,text/csv"') + area('Conteúdo do CSV','csv'),'Importar e conferir',{},async data => {
            if (data.file?.size > 32768) throw new UserError('CSV maior que o limite de importação.');
            const rows = parseStatement(data.file?.size ? await data.file.text() : data.csv,data.bank);
            await ctx.planner.commitAurora(crypto.randomUUID(),rows.map(fields => ({
              kind:'extratos',id:crypto.randomUUID(),before:null,fields,validate:validateStatement,
            })));
            await ctx.saved('Extrato importado. Confira os vínculos.');
          })),reconcile));
    }

    if (group === 'saude') {
      result.push(await bowelView(ctx));
      result.push(card('Registros pessoais', el('p', 'Registre apenas orientações recebidas. A agenda e os lembretes não geram prescrições nem alteram tratamentos.')));
      for (const type of ['atendimentos', 'tratamentos']) {
        datasets[type].sort((a, b) => (a.specialty || '').localeCompare(b.specialty || '', 'pt-BR') || b.date.localeCompare(a.date));
      }
    }
    if (group === 'social') {
      const dates = datasets.social.filter(row => !row.archived && row.status !== 'arquivado' && row.status !== 'cancelado' && row.date)
        .map(row => ({ row,day:row.type === 'aniversario' ? socialAgendaDate(row,ctx.today) : row.date }))
        .filter(item => item.day >= ctx.today).sort((a,b) => a.day.localeCompare(b.day)).slice(0,3);
      result.push(card('Próximas datas',list(dates,'Adicione um aniversário, encontro ou data importante.', ({row,day}) => {
        const node = entry(row.name);
        node.classList.add('social-date');
        node.prepend(el('time',localDay(day)));
        return node;
      })));
    }
    if (group === 'casa') {
      const forecast = datasets.tarefasdomesticas.filter(row => !row.archived &&
        !['cancelado','arquivado'].includes(row.status))
        .flatMap(row => {
          const todayPending = row.status === 'previsto' && row.date && row.date >= ctx.today;
          const day = todayPending ? row.date : nextRoutine(row,ctx.today);
          return day ? [{row,day}] : [];
        }).sort((a,b) => a.day.localeCompare(b.day)).slice(0,4);
      result.unshift(card('Próximos cuidados com a casa',list(forecast,
        'Organize uma tarefa por ambiente e ela aparecerá aqui quando tiver uma próxima data.',({row,day}) => {
          const item = entry();
          item.append(el('strong',row.name));
          const room = canonical.get(row.room);
          item.append(el('p',[localDay(day),room?.name].filter(Boolean).join(' · ')));
          return item;
        },'entries life-compact-timeline')));
    }
    if (group === 'viagens') {
      const upcoming = datasets.roteiros.filter(row => !row.archived && row.date >= ctx.today &&
        row.status === 'previsto').sort((a,b) => a.date.localeCompare(b.date)).slice(0,3);
      const next = datasets.destinos.filter(row => !row.archived && ['planejado','reservado'].includes(row.state) &&
        (!row.date || row.date >= ctx.today)).sort((a,b) => (a.date || '9999').localeCompare(b.date || '9999'))[0];
      const trip = el('div',null,'travel-next');
      trip.append(el('h3',next?.name ?? 'Escolha um próximo destino'),
        el('p',next ? [next.city,next.date ? localDay(next.date) : 'Sem data de ida'].filter(Boolean).join(' · ') :
          'Salve um destino para reunir os preparativos da viagem.'));
      if (next?.date) {
        const days = Math.round((Date.parse(next.date) - Date.parse(ctx.today)) / 86400000);
        trip.append(el('small',days === 0 ? 'A viagem começa hoje' : 'Faltam ' + days + (days === 1 ? ' dia' : ' dias')));
      }
      result.push(editorialCard('Minha próxima viagem','viagens',trip,el('h3','Próximos passos do roteiro'),
        list(upcoming,'Planeje uma atividade ou reserva com data para acompanhar por aqui.',row => {
          const item = entry();
          item.append(el('strong',row.name));
          item.append(el('p',[localDay(row.date),canonical.get(row.trip)?.name].filter(Boolean).join(' · ')));
          return item;
        },'entries life-compact-timeline')));
    }
    let financeVisibility;
    if (group === 'financeiro') {
      const preview = el('div',null,'finance-forecast');
      const pending = el('div',null,'finance-pending');
      const financeData = {movements:datasets.movimentacoes,bills:datasets.contas,obligations:datasets.obrigacoes,
        invoices:datasets.faturas,cards:datasets.cartoes,banks:datasets.saldos,transfers:datasets.transferencias,billAdjustments:datasets.ajustescontas};
      const balance = el('p',null,'cash-value');
      const accountBalances = el('ul');
      const balanceNote = el('small',null,'balance-note');
      const movements = el('div',null,'finance-flow');
      const distribution = el('div',null,'finance-distribution');
      const reserveSummary = el('div',null,'finance-reserve-summary');
      const amounts = el('div',null,'finance-amounts');
      amounts.append(balance,balanceNote,movements,edit('Ver saldos por conta',accountBalances));
      const privacy = el('button',null,'quiet finance-eye');
      privacy.append(icon('olho'));
      privacy.type = 'button';
      const masked = el('div',null,'finance-mask-layout');
      masked.append(el('p','••••','finance-mask'),statTiles([['Entradas','••••'],['Saídas','••••']]),el('small','Valores ocultos'));
      const period = el('p',null,'finance-period-caption');
      const dashboard = card('Saldo disponível hoje',period,amounts,masked,privacy);
      dashboard.classList.add('goal-journey','finance-balance');
      const setVisibility = (hidden,panels) => {
        amounts.hidden = hidden;
        masked.hidden = !hidden;
        panels.forEach(panel => panel.toggleAttribute('data-finance-masked',hidden));
        privacy.setAttribute('aria-pressed',String(hidden));
        privacy.setAttribute('aria-label',hidden ? 'Mostrar valores do painel' : 'Ocultar valores do painel');
      };
      const monthFormat = new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
      function update(month,scope = 'pessoal') {
        const { actual, expected, total } = cashProjection(financeData,month,scope);
        const monthLabel = monthFormat.format(new Date(month + '-01T12:00Z'));
        period.textContent = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1) +
          (scope === 'empresarial' ? ' · Empresarial' : '');
        const cash = availableCash(financeData,ctx.today,scope,true);
        balance.textContent = cash.accounts ? currency(cash.amount) : 'Sem saldo informado';
        balanceNote.hidden = !cash.unlinked;
        balanceNote.textContent = cash.unlinked ? cash.unlinked + (cash.unlinked === 1 ? ' movimento sem conta cadastrada' : ' movimentos sem conta cadastrada') : '';
        accountBalances.replaceChildren(...cash.balances.map(row => el('li',row.name + ' · ' + currency(row.amount))));
        const occurrences = financeOccurrences(financeData,month + '-01',financeDay(month,31),scope);
        const paid = occurrences.filter(row => row.status === 'realizado');
        const income = paid.reduce((sum,row) => sum + Math.max(0,row.amount),0);
        const outgoing = new Map();
        for (const {row,amount} of paid) {
          if (amount >= 0) continue;
          const label = row.category || row.categoria || 'Sem categoria';
          outgoing.set(label,(outgoing.get(label) ?? 0) - amount);
        }
        const expenses = [...outgoing].sort((a,b) => b[1] - a[1]);
        const totalExpenses = expenses.reduce((sum,[,amount]) => sum + amount,0);
        movements.replaceChildren(paid.length ? statTiles([['Entradas',currency(income)],['Saídas',currency(totalExpenses)]]) :
          el('p','Adicione uma movimentação para acompanhar o mês.'));
        distribution.replaceChildren(el('p','Saídas realizadas por categoria','muted'),
          ...expenses.map(([label,amount]) => {
            const item = el('div');
            const meter = el('meter');
            meter.max = totalExpenses;
            meter.value = amount;
            meter.setAttribute('aria-label',label);
            const share = new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(amount / totalExpenses);
            const caption = el('div',null,'finance-bar-caption');
            caption.append(el('strong',label),el('span',currency(amount) + ' · ' + share));
            item.append(caption,meter);
            return item;
          }),...(expenses.length ? [] : [el('p','Sem saídas realizadas neste mês.','muted')]));


        const funds = datasets.reservas.filter(row => !row.archived && financeScope(row) === scope && row.total > 0 && !row.importPackage);
        reserveSummary.replaceChildren(...(funds.length ? funds.map(row => {
          const amount = row.current ?? 0;
          const progress = el('progress');
          progress.max = row.total;
          progress.value = Math.max(0,Math.min(amount,row.total));
          progress.setAttribute('aria-label','Progresso de ' + row.name);
          const note = el('div');
          note.append(el('strong',row.name),el('p',currency(cents(amount)) + ' de ' + currency(cents(row.total))),progress);
          return note;
        }) : [el('p','Nenhuma reserva com valor-alvo nesta esfera.','muted')]));
        preview.replaceChildren(occurrences.length ? statTiles([
          ['Realizado',currency(actual)],['A realizar',currency(expected)],['Projeção',currency(total)],
        ]) : el('p','Registre uma entrada ou saída para acompanhar a previsão.','muted'));
        const due = occurrences.filter(item => item.status !== 'realizado')
          .sort((a,b) => a.date.localeCompare(b.date));
        pending.replaceChildren(el('h3','Movimentações pendentes'),
          list(due.slice(0,5),'Nenhuma movimentação pendente neste mês.',({row,date,amount}) => {
            const item = entry(row.name);
            item.append(el('p',localDay(date) + ' · ' + currency(Math.abs(amount)) + ' · ' +
              (amount > 0 ? 'Entrada prevista' : 'Saída prevista')));
            return item;
          },'entries finance-due-list'),
          ...(due.length > 5 ? [el('small','Mostrando as 5 primeiras de ' + due.length + ' pendências.')] : []));
      }
      const planningMonth = (ctx.date ?? ctx.today).slice(0,7);
      update(planningMonth);
      const flow = card('Para onde vai meu dinheiro?',distribution,
        edit('Previsão mensal',preview),edit('Movimentações pendentes',pending),
        edit('Mudar mês ou esfera',editor(line('Mês da previsão', 'month', 'month', 'required') +
          select('Esfera da previsão','scope',{pessoal:'Pessoal',empresarial:'Empresarial'}), 'Consultar previsão',
          { month:planningMonth,scope:'pessoal' }, data => update(data.month,data.scope))));
      flow.classList.add('finance-editorial-flow');
      financeVisibility = panels => {
        for (const panel of panels) {
          for (const child of panel.children) if (child.tagName !== 'H2') child.classList.add('finance-private-detail');
          const placeholder = el('div',null,'finance-private-placeholder');
          const reveal = el('button','Mostrar valores e detalhes','quiet');
          reveal.type = 'button';
          reveal.onclick = () => {
            privacy.click();
            panel.tabIndex = -1;
            panel.focus();
          };
          placeholder.append(el('p','Detalhes protegidos enquanto os valores estão ocultos.','muted'),reveal);
          panel.append(placeholder);
        }
        setVisibility(maskedFinance.has(ctx.planner),panels);
        privacy.onclick = () => {
          const hidden = !maskedFinance.has(ctx.planner);
          if (hidden) maskedFinance.add(ctx.planner);
          else maskedFinance.delete(ctx.planner);
          setVisibility(hidden,panels);
        };
      };
      const reserveCard = card('Minhas reservas',reserveSummary);
      reserveCard.classList.add('finance-editorial-flow');
      result.unshift(dashboard,flow,reserveCard);
    }
    if (group === 'fitness') {
      const todayMeasures = [...datasets.medidas].filter(row => !row.archived && row.date && row.date <= ctx.today)
        .sort((a,b) => b.date.localeCompare(a.date));
      const latestMetrics = [['Peso','weight','kg'],['Cintura','waist','cm'],['Gordura corporal','fat','%']]
        .flatMap(([label,field,unit]) => {
          const row = todayMeasures.find(item => Number.isFinite(item[field]));
          return row ? [[label + ' · ' + localDay(row.date),row[field].toLocaleString('pt-BR') + ' ' + unit]] : [];
        });
      const trainingByMode = new Map();
      for (const row of datasets.treinos.filter(row => !row.archived && row.status === 'realizado' &&
          row.date?.startsWith(ctx.today.slice(0,7)) && row.date <= ctx.today)) {
        const modality = row.modality?.trim() || 'Sem modalidade';
        trainingByMode.set(modality,(trainingByMode.get(modality) ?? 0) + 1);
      }
      const body = editorialCard('Minha evolução corporal','fitness',latestMetrics.length ? statTiles(latestMetrics) :
        el('p','Adicione uma medida para acompanhar sua evolução com o tempo.','muted'));
      const trainingModes = list([...trainingByMode.entries()].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0],'pt-BR')),
        'Ainda não há treinos realizados neste mês.',([name,count]) => {
          const item = entry(name);
          item.append(el('p',count + (count === 1 ? ' treino' : ' treinos')));
          return item;
        },'entries modality-list');
      if (ctx.enabledModules.includes('metas')) {
        const goals = el('a','Acompanhar metas de treino','button-link');
        goals.href = '#metas';
        body.append(goals);
      }
      result.push(body,card('Treinos por modalidade no mês',trainingModes));
      const performance = el('div');
      performance.setAttribute('aria-live','polite');
      const compare = period => {
        const summary = fitnessSummary(datasets.treinos,ctx.today,period);
        const bars = el('div',null,'training-comparison');
        const max = Math.max(1,summary.current.done,summary.previous.done);
        for (const [label,report] of [['Treinos realizados no período',summary.current],['Realizados no período anterior',summary.previous]]) {
          const row = el('div');
          row.append(el('p',label + ' · ' + (report.count ? report.done : 'Sem registro')));
          if (report.count) {
            const bar = el('meter');
            bar.max = max;
            bar.value = report.done;
            bar.setAttribute('aria-label',label);
            row.append(bar);
          }
          bars.append(row);
        }
        const details = el('div');
        for (const line of [...fitnessReport(summary),
          ...fitnessMeasurements(datasets.treinos,datasets.exercicios,datasets.medidas,ctx.today,period)]) details.append(el('p',line));
        const trends = el('div',null,'fitness-trends');
        for (const {label,unit,points} of fitnessTrends(datasets.treinos,datasets.exercicios,datasets.medidas,ctx.today,period)) {
          const figure = el('figure');
          figure.append(el('figcaption',label));
          const visible = points.slice(-6);
          const max = Math.max(1,...visible.map(point => point.value));
          for (const {date,value} of visible) {
            const row = el('div',null,'fitness-trend-row');
            const meter = el('meter');
            meter.max = max;
            meter.value = value;
            const text = localDay(date) + ' · ' + value.toLocaleString('pt-BR') + ' ' + unit;
            meter.setAttribute('aria-hidden','true');
            row.append(el('span',text),...(visible.length > 1 ? [meter] : []));
            figure.append(row);
          }
          trends.append(figure);
        }
        performance.replaceChildren(bars,...(trends.childElementCount ? [edit('Ver evolução de medidas e cargas',trends)] : []),
          edit('Ver medidas, cargas e detalhes',details));
      };
      compare('semana');
      const periods = periodSwitch([['semana','Semana'],['mes','Mês']],'Comparação de treinos','semana',compare);
      result.push(card('Comparar períodos de treino',periods.group,performance));
      const meals = await ctx.planner.list('refeicoes');
      const todayMeals = meals.filter(row => row.date === ctx.today);
      const health = el('a','Abrir registros de alimentação');
      health.href = '#saude';
      result.push(card('Alimentação registrada',el('p',todayMeals.length
        ? todayMeals.length + (todayMeals.length === 1 ? ' registro hoje' : ' registros hoje') : 'Nenhum registro de alimentação hoje.'),
      ...(ctx.enabledModules.includes('saude') ? [health] : [])));

      const monday = new Date(ctx.today + 'T00:00Z');
      monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
      const week = monday.toISOString().slice(0,10);
      const sunday = new Date(monday.getTime() + 6 * 86400000).toISOString().slice(0,10);
      const weekly = datasets.treinos.filter(row => row.date >= week && row.date <= sunday).sort((a,b) => a.date.localeCompare(b.date));
      result.push(card('Planejamento semanal de treino',list(weekly,'Nenhum treino registrado nesta semana.',row => {
        const item = entry(row.name);
        item.append(el('p',[localDay(row.date),row.modality,{previsto:'Planejado',realizado:'Realizado',cancelado:'Cancelado'}[row.status]].filter(Boolean).join(' · ')));
        return item;
      })));
      const hydrated = datasets.hidratacao.filter(row => row.date === ctx.today && !row.archived).reduce((sum, row) => sum + row.volume, 0);
      let start = new Date(ctx.today + 'T00:00Z');
      start.setUTCDate(start.getUTCDate() - 6);
      const frequency = new Set(datasets.treinos.filter(row => row.status === 'realizado' && row.date >= start.toISOString().slice(0, 10) && row.date <= ctx.today).map(row => row.date)).size;
      result.push(card('Acompanhamento', el('p', hydrated + ' ml hoje · ' + frequency + (frequency === 1 ? ' dia de treino' : ' dias de treino') + ' nos últimos 7 dias')));
    }
    if (group === 'documentos') {
      const search = el('input');
      search.type = 'search';
      const label = el('label', 'Buscar por título, pessoa ou categoria');
      label.append(search);
      const exportButton = el('button', 'Exportar documentos desta conta', 'quiet');
      exportButton.onclick = async () => download(await ctx.planner.list('documentos'));
      const documents = section('documentos', 'Documentos privados', definitions.documentos[1]);
      const filter = (title,key) => {
        const wrapper = el('label',title);
        const control = el('select');
        const all = el('option','Todas');
        all.value = '';
        control.append(all);
        for (const value of [...new Set(datasets.documentos.map(row => row[key]).filter(Boolean))].sort((a,b) => a.localeCompare(b,'pt-BR'))) {
          const option = el('option',value);
          option.value = value;
          control.append(option);
        }
        wrapper.append(control);
        return {wrapper,control};
      };
      const people = filter('Pessoa','person');
      const categories = filter('Categoria','category');
      const status = el('p',null,'muted');
      status.setAttribute('role','status');
      status.hidden = true;
      function applyFilters() {
        const find = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR');
        const term = find(search.value.trim());
        let count = 0;
        documents.querySelector('ul')?.querySelectorAll(':scope > li').forEach((node,index) => {
          const item = datasets.documentos[index];
          node.hidden = Boolean((people.control.value && item.person !== people.control.value) ||
            (categories.control.value && item.category !== categories.control.value) ||
            ![item.name,item.person,item.category].some(value => find(value).includes(term)));
          if (!node.hidden) count++;
        });
        status.textContent = count === 1 ? '1 documento encontrado' : count ? count + ' documentos encontrados' : 'Nenhum documento encontrado.';
        status.hidden = false;
      }
      search.oninput = people.control.onchange = categories.control.onchange = applyFilters;
      const filters = el('div',null,'document-filters');
      filters.append(people.wrapper,categories.wrapper);
      const overview = editorialCard('Acervo da conta','documentos',label,edit('Filtrar por pessoa ou categoria',filters),status);
      overview.classList.add('document-directory');
      return [overview,documents,card('Exportar acervo',exportButton)];
    }
    const sections = new Map(Object.entries(definitions).filter(([kind]) => !['extratos','intestino'].includes(kind))
      .map(([kind,[label,fields]]) => [kind,section(kind,label,fields)]));
    const quickLinks = {
      financeiro:[['Registrar receita','movimentacoes','receita'],['Registrar despesa','movimentacoes','despesa'],['Cartões','cartoes'],['Faturas','faturas'],['Orçamentos','orcamentos'],['Dívidas','obrigacoes'],['Contas fixas','contas'],['Reservas e investimentos','reservas']],
      saude:[['Consultas','atendimentos','consulta'],['Exames','atendimentos','exame'],
        ['Medicamentos','tratamentos','medicamento'],['Vacinas','atendimentos','vacina'],
        ['Sintomas','sintomas'],['Saúde intestinal','intestino']],
      fitness:[['Treinos','treinos'],['Exercícios','exercicios'],['Medidas','medidas']],
      beleza:[['Rotinas','cuidados'],['Produtos','produtos']],
      filhos:[['Espaços individuais','dependentes'],['Rotina familiar','familia']],
    }[group];
    if (quickLinks) {
      const jumps = el('div',null,'life-jumps');
      const secondary = group === 'financeiro' ? el('div',null,'life-jumps') : null;
      jumps.setAttribute('role','group');
      jumps.setAttribute('aria-label','Atalhos desta área');
      const financeIcons = {receita:'adicionar',despesa:'compras',cartoes:'financeiro',faturas:'documentos',
        orcamentos:'metas',obrigacoes:'checklists',contas:'agenda',reservas:'evolucao'};
      for (const [label,kind,action] of quickLinks) {
        const button = el('button',null,'quiet');
        if (group === 'financeiro') button.append(icon(financeIcons[action || kind]));
        if (group === 'saude') button.append(icon({atendimentos:'agenda',tratamentos:'saude',sintomas:'notas',intestino:'habitos'}[kind]));
        button.append(el('span',label));
        button.type = 'button';
        button.onclick = () => {
          const panel = kind === 'intestino' ? result[1] : sections.get(kind);
          const disclosure = panel.closest('details');
          if (disclosure) disclosure.open = true;
          if (action && group === 'saude') panel.querySelector('[data-health-category="' + action + '"]').click();
          if (action && group === 'financeiro') {
            const details = panel.querySelector(':scope > details');
            details.open = true;
            details.querySelector('select[name=type]').value = action;
            if (!panel.hasAttribute('data-finance-masked')) {
              details.querySelector('input[name=name]').focus();
              return;
            }
          }
          const heading = panel.querySelector('h2');
          heading.tabIndex = -1;
          heading.focus();
        };
        (group === 'financeiro' && !action ? secondary : jumps).append(button);
      }
      if (group === 'financeiro') {
        const access = card('Organizar minhas finanças',jumps,edit('Cartões, dívidas, reservas e outros',secondary));
        access.classList.add('finance-access');
        result.splice(1,0,access);
      } else result[0].append(jumps);
    }
    if (group === 'financeiro') financeVisibility([...result.slice(2),...sections.values()]);
    if (group === 'saude') {
      const history = el('h2','Meu histórico de saúde','health-history-heading');
      result.push(history);
    }
    if (group === 'financeiro' && sections.has('reservas')) {
      const reserves = sections.get('reservas');
      sections.set('reservas',edit('Reservas, fundos e planejamento futuro',reserves));
    }
    return [...result,...sections.values()];
  };
}
