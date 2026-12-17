import { diaryAudit } from './private-diary.js';
import { UserError } from '../errors.js';
import { nextDay, normalize, toInstant } from '../domain.js';
import { number, safeLink } from '../planner/rules.js';
import { templates } from './catalog.js';

const limits = { day: [1, 31], integer: [0, 10000000], positive: [1, 10000000], parts: [1, 120], percent: [0, 100], scale: [0, 10], decimal: [0, 10000000], money: [0, 100000000] };
export const cents = value => Math.round(value * 100);

export function expensePlan(centsValue, parts) {
  const base = Math.floor(centsValue / parts);
  return Array.from({ length: parts }, (_, index) => base + (index < centsValue % parts ? 1 : 0));
}

export function advanceMonth(day, offset) {
  const [year, month, date] = day.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1 + offset, 1));
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(date, last));
  return next.toISOString().slice(0, 10);
}

export function annualNext(day, today) {
  let years = Math.max(0, Number(today.slice(0, 4)) - Number(day.slice(0, 4)));
  for (;;) {
    const candidate = advanceMonth(day, years * 12);
    if (candidate >= today && candidate.slice(5) === day.slice(5)) return candidate;
    years++;
  }
}

export function periodDate(day, frequency) {
  if (frequency === 'anual') return advanceMonth(day, 12);
  if (frequency === 'mensal') return advanceMonth(day, 1);
  if (frequency === 'semanal') for (let i = 0; i < 6; i++) day = nextDay(day);
  return nextDay(day);
}

export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !isNaN(date) && date.toISOString().slice(0, 10) === value;
}

export function lifeCorrection(kind, row, today) {
  const keys = {
    utilizacoes:['treatment','outcome','date','time'],
    sintomas:['type','date','end','intensity','note'],
    atendimentos:['type','date','time','status','result','document','expense'],
    cuidados:['type','date','status','recurring','intervalDays'],
  }[kind];
  return { kind:'auroraHistory', id:crypto.randomUUID(), before:null, silent:true, fields:{
    action:kind + '_correction', target:row.id, effective:today, date:new Date().toISOString(),
    previous:Object.fromEntries(keys.map(key => [key,row[key] ?? ''])),
    ...(kind === 'cuidados' && {previousProduct:row.product ?? '',previousTime:row.time ?? ''}),
  }};
}

async function privateImage(file) {
  if (!file?.size) return undefined;
  const signatures = { 'image/png': [137,80,78,71,13,10,26,10], 'image/jpeg': [255,216,255] };
  const signature = signatures[file.type];
  if (!signature || file.size > 256 * 1024) throw new UserError('Use uma foto PNG ou JPEG de até 256 KB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!signature.every((byte, i) => bytes[i] === byte)) {
    throw new UserError('Use uma foto PNG ou JPEG de até 256 KB.');
  }
  return 'data:' + file.type + ';base64,' + btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
}

export async function lifeFields(kind, input) {
  const template = templates[kind];
  if (!template) throw new UserError('Módulo indisponível.');
  const name = input.name?.trim() || (kind === 'diario' ? 'Meu diário' : '') || (kind === 'refeicoes' && [input.food,input.time,input.note].some(value => value?.trim()) ? 'Refeição' : '');
  if (!name || name.length > 150) throw new UserError('Informe um título de até 150 caracteres.');
  const values = { name };
  for (const [key, field] of Object.entries(template[1])) {
    const raw = input[key] ?? field.default;
    if (field.type === 'file') {
      const image = await privateImage(raw);
      if (image) values.image = image;
      continue;
    }
    const value = String(raw ?? '').trim();
    if (!value && !field.required && !field.options) { values[key] = ''; continue; }
    if (!value || (field.options && !Object.hasOwn(field.options, value))) throw new UserError('Confira o campo ' + field.label + '.');
    if (field.type === 'date' && !validDate(value)) throw new UserError('Informe uma data válida.');
    if (field.type === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new UserError('Informe uma competência válida.');
    if (field.type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new UserError('Informe uma hora válida.');
    if (limits[field.type]) {
      const [min, max] = limits[field.type];
      values[key] = number(value, { min, max, integer: !['money', 'decimal', 'percent'].includes(field.type) });
    } else values[key] = field.type === 'url' ? safeLink(value) : value.slice(0, 2000);
  }
  if (values.expires && values.date && values.expires < values.date) throw new UserError('A validade precisa ser igual ou posterior à data do documento.');
  if (values.end && values.date && values.end < values.date) throw new UserError('O fim deve ser igual ou posterior à data inicial.');
  return values;
}

const aliases = { projetos: 'projects', metas: 'goals' };
export const collection = key => aliases[key] ?? key;

export function obligationSettled(row, index, movements) {
  return movements.filter(item => item.obligation === 'obrigacoes:' + row.id &&
    (item.obligationPart || 1) === index + 1 && item.status === 'realizado')
    .reduce((total,item) => total + cents(item.value),0);
}

export async function familyHabit(ctx,value) {
  if (!value) return '';
  if (!ctx.enabledModules?.includes('habitos')) throw new UserError('Ative Hábitos para alterar o vínculo.');
  const rows = await ctx.store.list('habitos');
  const eligible = rows.filter(row => row.ativo !== false && (value.startsWith('habitos:')
    ? 'habitos:' + row.id === value : normalize(row.nome) === normalize(value)));
  if (eligible.length !== 1) throw new UserError('Informe um único hábito ativo desta conta.');
  return 'habitos:' + eligible[0].id;
}

export function familyAudit(row, today) {
  return {kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{
    action:'family_record_edit',target:row.id,effective:today,date:new Date().toISOString(),
    previousStatus:row.status ?? '',previousDay:row.date ?? '',previousTime:row.time ?? '',
  }};
}

export async function houseReference(ctx, field, value) {
  if (!value) return '';
  const table = field === 'habit' ? 'habitos' : 'compras';
  if (!ctx.enabledModules.includes(table)) throw new UserError('Ative ' + table + ' para alterar o vínculo.');
  const options = (await ctx.store.list(table)).filter(row => row.ativo !== false && !row.arquivado &&
    (value.includes(':') ? table + ':' + row.id === value : normalize(row.nome) === normalize(value)));
  if (options.length !== 1) throw new UserError('Selecione um único vínculo disponível nesta conta.');
  return table + ':' + options[0].id;
}

export function validateHouseEdit(row, before, rows) {
  if (!before) return;
  if (!before.origin && before.date !== row.date && rows.some(item => item.origin === before.id)) {
    throw new UserError('Reagende uma ocorrência individual para preservar o histórico da série.');
  }
  if (row.status === 'realizado' && before.status !== row.status && (row.scheduled || row.habit || row.restock)) {
    throw new UserError('Use a conclusão de tarefa doméstica para atualizar os vínculos em conjunto.');
  }
  if (before.status === 'realizado' && before.status !== row.status && (before.scheduled || before.habit || before.restock)) {
    throw new UserError('A correção desta execução precisa preservar os registros vinculados. Revise o histórico do lote.');
  }
}

export const linkedLifeCategories = {
  espiritual:'Espiritualidade', social:'Relacionamentos e vida social', roteiros:'Viagens e experiências',
};

export function preserveManualWishState(kind,before,fields) {
  if (kind === 'desejos' && before?.shoppingAcquired && fields.state !== before.state) {
    Object.assign(fields,{shoppingAcquired:false,shoppingAcquiredAt:'',shoppingPreviousState:''});
  }
}

export async function saveLife(ctx, kind, input, id, identity = {}, before) {
  const values = await lifeFields(kind, input);
  preserveManualWishState(kind,before,values);
  if (Object.hasOwn(linkedLifeCategories,kind) && id && before?.id === id) {
    const legacy = before.scheduled && ctx.planner.canCommitMixed ? [await lifeAgendaPatch(ctx,before,values,linkedLifeCategories[kind])] : [];
    await ctx.planner.commitAurora(crypto.randomUUID(),[{kind,id,before,fields:values,validate:(item,list) => validateLifeRecord(kind,item,list)}],legacy);
    return {...before,...values};
  }
  if (kind === 'diario' && before?.id === id && id && Object.entries(values).some(([key,value]) => value !== (before[key] ?? ''))) {
    await ctx.planner.commitAurora(crypto.randomUUID(),[
      {kind,id,before,fields:values},diaryAudit(before,'edit',ctx.today),
    ]);
    return {...before,...values};
  }
  if (kind === 'tarefasdomesticas') {
    for (const field of ['habit','restock']) {
      if (input[field] === undefined) values[field] = before?.[field] ?? '';
      if (values[field] !== (before?.[field] ?? '')) values[field] = await houseReference(ctx,field,values[field]);
    }
    const after = {...before,...values};
    const validate = (row,list) => {
      validateHouseEdit(row,before,list(kind));
      validateLifeRecord(kind,row,list);
    };
    if (id && before?.id === id) {
      const legacy = before.scheduled && ctx.planner.canCommitMixed ? [await lifeAgendaPatch(ctx,before,after,'Organização da casa')] : [];
      await ctx.planner.commitAurora(crypto.randomUUID(),[{kind,id,before,fields:values,validate}],legacy);
      return after;
    }
  }
  if (['familia','cuidados'].includes(kind)) values.habit = input.habit === undefined || input.habit === before?.habit ? before?.habit ?? '' : await familyHabit(ctx,input.habit);
  if (id && before?.id === id && ['utilizacoes','cuidados','atendimentos','sintomas'].includes(kind) &&
      Object.entries(values).some(([key,value]) => value !== (before[key] ?? ''))) {
    const category = kind === 'cuidados' ? 'Beleza e autocuidado' : 'Saúde';
    const legacy = ['cuidados','atendimentos'].includes(kind) && before.scheduled && ctx.planner.canCommitMixed ? [await lifeAgendaPatch(ctx,before,values,category)] : [];
    await ctx.planner.commitAurora(crypto.randomUUID(), [
      { kind, id, before, fields:values, validate:(row,list) => validateLifeRecord(kind,row,list) },
      lifeCorrection(kind,before,ctx.today),
    ],legacy);
    return {...before,...values};
  }
  if (kind === 'familia' && id && before?.id === id) {
    const legacy = before.scheduled && ctx.planner.canCommitMixed ? [await lifeAgendaPatch(ctx,before,values,'Filhos')] : [];
    await ctx.planner.commitAurora(crypto.randomUUID(),[{kind,id,before,fields:values,
      validate:(row,list) => validateLifeRecord(kind,row,list)},familyAudit(before,ctx.today)],legacy);
    return {...before,...values};
  }
  if (id && before?.id === id && ['transferencias','ajustescontas'].includes(kind)) {
    const previous = {previousDate:before.date ?? '',previousValue:before.value ?? null};
    if (kind === 'transferencias') Object.assign(previous,{previousOrigin:before.fromBank,previousDestination:before.toBank,previousStatus:before.status});
    else Object.assign(previous,{previousBill:before.bill,previousAction:before.action});
    await ctx.planner.commitAurora(crypto.randomUUID(),[{kind,id,before,fields:values,
      validate:(row,list) => validateLifeRecord(kind,row,list)},
      {kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{
        action:'finance_record_edit',target:id,kind,effective:ctx.today,date:new Date().toISOString(),...previous,
      }}]);
    return {...before,...values};
  }
  return ctx.planner.save(kind, { ...values, ...identity }, id, (row, rows) => validateLifeRecord(kind, row, rows));
}

export function validateLifeRecord(kind, row, rows) {
  for (const [field, definition] of Object.entries(templates[kind][1])) {
    if (definition.collections && row[field]) {
      const [type, target] = row[field].split(':');
      const linked = definition.collections.includes(type) && rows(collection(type)).find(item => item.id === target);
      if (!linked) {
        throw new UserError('Vínculo não disponível nesta conta.');
      }
      if (['card','invoice','bank','obligation','fromBank','toBank','originalPurchase','purchase'].includes(field) && (linked.scope || 'pessoal') !== (row.scope || 'pessoal')) {
        throw new UserError('Escolha um vínculo da mesma esfera financeira.');
      }
    }
  }
  if (kind === 'utilizacoes') {
    const treatment = rows('tratamentos').find(item => 'tratamentos:' + item.id === row.treatment);
    if (!['medicamento','suplemento'].includes(treatment?.type) || (treatment.date && treatment.date > row.date)) {
      throw new UserError('Selecione um medicamento ou suplemento já registrado para essa data.');
    }
    if (rows(kind).some(item => item.id !== row.id && item.treatment === row.treatment &&
        item.date === row.date && (item.time ?? '') === (row.time ?? ''))) {
      throw new UserError('Já existe uma utilização para este medicamento ou suplemento neste horário.');
    }
  }
  if (kind === 'movimentacoes' && ['pagamento','estorno'].includes(row.invoiceRole) &&
      (!row.invoice || row.type !== (row.invoiceRole === 'pagamento' ? 'despesa' : 'receita'))) {
    throw new UserError('O pagamento ou estorno precisa de uma fatura e do tipo de movimento correspondente.');
  }
  if (kind === 'movimentacoes' && ((row.invoiceRole === 'encargo' && (!row.invoice || row.chargeType === 'principal' || !row.chargeType)) ||
      (row.chargeType && row.chargeType !== 'principal' && (row.type !== 'despesa' || row.invoice && row.invoiceRole !== 'encargo')))) {
    throw new UserError('Registre o encargo em uma despesa discriminada.');
  }
  if (kind === 'movimentacoes' && row.originalPurchase && row.status !== 'cancelado') {
    const moves = rows(kind);
    const original = moves.find(item => 'movimentacoes:' + item.id === row.originalPurchase);
    const invoices = rows('faturas');
    const source = invoices.find(item => 'faturas:' + item.id === original?.invoice);
    const target = invoices.find(item => 'faturas:' + item.id === row.invoice);
    const active = moves.filter(item => item.id !== row.id && item.originalPurchase === row.originalPurchase && item.status !== 'cancelado');
    const refunded = list => list.reduce((sum,item) => sum + cents(item.value),cents(row.value));
    const maximum = expensePlan(cents(original?.value || 0),original?.installments || 1)[row.refundPart - 1];
    if (row.invoiceRole !== 'estorno' || original?.type !== 'despesa' || original.status === 'cancelado' ||
        !['compra',undefined,''].includes(original.invoiceRole) || !source || !target || source.status === 'cancelado' ||
        target.status === 'cancelado' || source.card !== target.card || !cents(row.value) || refunded(active) > cents(original.value) ||
        (row.refundPart && (!maximum || refunded(active.filter(item => item.refundPart === row.refundPart)) > maximum))) {
      throw new UserError('Confira a compra, o cartão e o saldo disponível para estorno.');
    }
  }
  if (kind === 'movimentacoes' && rows(kind).some(item => item.originalPurchase === 'movimentacoes:' + row.id && item.status !== 'cancelado')) {
    const prior = rows(kind).find(item => item.id === row.id);
    if (prior && ['value','invoice','installments','scope','status','invoiceRole','type'].some(key =>
      (prior[key] ?? '') !== (row[key] ?? ''))) throw new UserError('Revise os estornos vinculados antes de corrigir a compra.');
  }
  if (kind === 'obrigacoes' && row.purchase && row.status !== 'cancelado') {
    const original = rows('movimentacoes').find(item => 'movimentacoes:' + item.id === row.purchase);
    const total = rows(kind).filter(item => item.id !== row.id && item.purchase === row.purchase && item.status !== 'cancelado')
      .reduce((sum,item) => sum + cents(item.value),cents(row.value));
    if (row.type !== 'receber' || original?.type !== 'despesa' || original.status === 'cancelado' ||
        ['pagamento','encargo'].includes(original.invoiceRole) || !cents(row.value) || total > cents(original.value)) {
      throw new UserError('Confira o total a receber em relação à compra vinculada.');
    }
  }
  if (kind === 'movimentacoes' && row.installments > 1 && (!row.invoice || row.invoiceRole !== 'compra' || row.type !== 'despesa')) {
    throw new UserError('Parcelas no cartão se aplicam à compra vinculada a uma fatura.');
  }
  if (kind === 'movimentacoes' && row.obligation && row.status !== 'cancelado') {
    const debt = rows('obrigacoes').find(item => 'obrigacoes:' + item.id === row.obligation);
    const part = (row.obligationPart || 1) - 1;
    if (row.invoice || !debt?.due || debt.renegotiatedTo || debt.status !== 'previsto' || debt.settled?.includes(part) ||
        row.status !== 'realizado' || row.type !== (debt.type === 'receber' ? 'receita' : 'despesa')) {
      throw new UserError('Concilie apenas uma parcela pendente com movimento efetivo do mesmo tipo.');
    }
    const amount = expensePlan(cents(debt.value),debt.parts || 1)[part];
    const settled = obligationSettled(debt,part,rows(kind).filter(item => item.id !== row.id));
    if (!amount || settled + cents(row.value) > amount || !cents(row.value)) {
      throw new UserError('O valor informado excede o saldo da parcela ou é inválido.');
    }
  }
  if (kind === 'obrigacoes') {
    const prior = rows(kind).find(item => item.id === row.id && item.renegotiatedTo);
    if (prior && ['value','due','parts','scope','type','status','settled'].some(key =>
        JSON.stringify(prior[key]) !== JSON.stringify(row[key]))) throw new UserError('A obrigação foi renegociada. Edite o novo acordo.');
    const movements = rows('movimentacoes').filter(item => item.obligation === 'obrigacoes:' + row.id && item.status === 'realizado');
    if (movements.length) {
      const parts = expensePlan(cents(row.value),row.parts || 1);
      if (row.status !== 'previsto' || !row.due || movements.some(item => (item.scope || 'pessoal') !== (row.scope || 'pessoal') ||
          item.type !== (row.type === 'receber' ? 'receita' : 'despesa') || !parts[(item.obligationPart || 1) - 1]) ||
          parts.some((amount,index) => {
            const paid = obligationSettled(row,index,movements);
            return paid > amount || paid > 0 && row.settled?.includes(index);
          })) throw new UserError('Revise as liquidações já vinculadas antes de alterar esta obrigação.');
    }
  }
  if (kind === 'transferencias' && (row.fromBank === row.toBank || cents(row.value) <= 0)) {
    throw new UserError('Escolha contas diferentes e um valor positivo.');
  }
  const peers = rows(kind).filter(other => other.id !== row.id);
  if (kind === 'transferencias' && row.status !== 'cancelado' && peers.some(other => other.status !== 'cancelado' &&
      other.fromBank === row.fromBank && other.toBank === row.toBank && other.date === row.date && cents(other.value) === cents(row.value))) {
    throw new UserError('Já existe uma transferência igual nesta data. Confira o registro anterior.');
  }
  if (kind === 'ajustescontas') {
    const bill = rows('contas').find(item => 'contas:' + item.id === row.bill);
    if (!bill?.recurring || bill.recurring === 'nenhuma' || !bill.due ||
        (row.action === 'reajustar' && !Number.isFinite(row.value))) {
      throw new UserError('Informe uma conta recorrente, data válida e valor para reajuste.');
    }
    if (peers.some(other => other.bill === row.bill && other.date === row.date && (other.action === row.action || (other.action !== 'reajustar' && row.action !== 'reajustar')))) {
      throw new UserError('Já existe uma alteração desse tipo para a conta nessa data.');
    }
  }
  if (kind === 'orcamentos' && peers.some(other => other.month === row.month &&
      (other.scope || 'pessoal') === (row.scope || 'pessoal') && normalize(other.category) === normalize(row.category))) {
    throw new UserError('Já existe orçamento para essa categoria, esfera e competência.');
  }
  if (kind === 'faturas' && row.card && peers.some(other => other.card === row.card && other.month === row.month)) {
    throw new UserError('Já existe uma fatura deste cartão nessa competência.');
  }
  if (row.originKind === 'wish' && peers.some(other => other.originKind === 'wish' && other.origin === row.origin)) {
    throw new UserError('O desejo já tem previsão. Atualize a tela antes de tentar novamente.');
  }
  if (row.origin && peers.some(other => other.origin === row.origin && other.date === row.date)) {
    throw new UserError('A próxima ocorrência já está registrada.');
  }
}

export function lifeEventFields(row, category, zone) {
  return {titulo:row.name,categoria:category,inicio:toInstant(row.date + 'T' + (row.time || '12:00'),zone),
    dia_inteiro:!row.time,status:{previsto:'agendado',realizado:'concluido',cancelado:'cancelado',arquivado:'cancelado'}[row.status]};
}

export function socialAgendaDate(row,today) {
  return row.agendaOverride && row.agendaOverride >= today ? row.agendaOverride : annualNext(row.date,today);
}

function agendaLifeRow(ctx,row,category) {
  return category === linkedLifeCategories.social && row.type === 'aniversario' ? {...row,date:socialAgendaDate(row,ctx.today)} : row;
}

export async function lifeAgendaPatch(ctx, before, values, category) {
  if (!ctx.enabledModules.includes('agenda') || !ctx.planner.canCommitMixed) {
    throw new UserError('Ative a Agenda autenticada para atualizar o registro vinculado.');
  }
  const event = (await ctx.store.list('agenda')).find(row => row.id === before.id);
  if (!event) throw new UserError('Compromisso vinculado indisponível.');
  const fields = lifeEventFields(agendaLifeRow(ctx,{...before,...values},category),category,ctx.zone);
  if (event.fim && !fields.dia_inteiro) fields.fim = new Date(Date.parse(fields.inicio) + Date.parse(event.fim) - Date.parse(event.inicio)).toISOString();
  else if (fields.dia_inteiro) fields.fim = null;
  return {table:'agenda',id:event.id,before:event,fields};
}

export async function syncLifeEvent(ctx, row, category) {
  const fields = lifeEventFields(agendaLifeRow(ctx,row,category),category,ctx.zone);
  const exists = async () => (await ctx.store.list('agenda')).some(item => item.id === row.id);
  if (await exists()) return ctx.store.update('agenda', row.id, fields);
  try { return await ctx.store.add('agenda', { ...fields, id: row.id }); }
  catch (error) {
    if (error.code !== '23505' || !await exists()) throw error;
    return ctx.store.update('agenda', row.id, fields);
  }
}

export function familyOccurrencePlan(ctx,row) {
  return recurringLifePlan(ctx,row,'familia','Filhos');
}

export function spiritualOccurrence(ctx,row) {
  return recurringLifePlan(ctx,row,'espiritual','Espiritualidade');
}

async function recurringLifePlan(ctx,row,kind,category) {
  if (!row.date || !row.recurring || row.recurring === 'nenhuma' || ['cancelado','arquivado'].includes(row.status)) {
    throw new UserError('Escolha um registro recorrente ativo.');
  }
  if (row.scheduled && ctx.planner.canCommitMixed && !ctx.enabledModules.includes('agenda')) {
    throw new UserError('Ative a Agenda autenticada para repetir o registro vinculado.');
  }
  const origin = row.origin ?? row.id;
  const step = (row.occurrenceIndex ?? 0) + 1;
  const anchor = row.occurrenceAnchor ?? row.date;
  const date = ['mensal','anual'].includes(row.recurring) ? advanceMonth(anchor,step * (row.recurring === 'anual' ? 12 : 1)) :
    periodDate(row.date,row.recurring);
  const scheduled = Boolean(row.scheduled && ctx.planner.canCommitMixed);
  const id = crypto.randomUUID();
  const fields = {...await lifeFields(kind,{...row,date,status:'previsto'}),origin,occurrenceIndex:step,occurrenceAnchor:anchor,scheduled};
  const changes = [{kind,id,before:null,fields,validate:(item,list) => {
    const siblings = list(kind);
    if (JSON.stringify(siblings.find(previous => previous.id === row.id)) !== JSON.stringify(row)) {
      throw new UserError('O registro de origem mudou.');
    }
    if (siblings.some(previous => previous.origin === origin && previous.occurrenceIndex === step)) {
      throw new UserError('A próxima ocorrência já está registrada.');
    }
    validateLifeRecord(kind,item,list);
  }}];
  return {changes,legacy:scheduled ? [{table:'agenda',id,before:null,fields:lifeEventFields(fields,category,ctx.zone)}] : [],date};
}

export async function executeLifeOperation(ctx, action) {
  // A Aurora pode construir ações tipadas por regras locais. A interface usa o mesmo contrato.
  switch (action.type) {
    case 'salvar_registro': return saveLife(ctx, action.kind, action.fields, action.id, action.identity, action.before);
    case 'sincronizar_compromisso': return syncLifeEvent(ctx, action.record, action.category);
    default: throw new UserError('Operação indisponível.');
  }
}
