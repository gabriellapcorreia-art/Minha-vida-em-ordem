import { UserError } from '../errors.js';
import { normalize } from '../domain.js';
import { card, el, list, entry, editor, editForm, line, area, select, options, required } from './fields.js';

const types = { formacao: 'Formação', certificado: 'Certificado', curriculo: 'Currículo', candidatura: 'Candidatura', oportunidade: 'Oportunidade' };
const states = { rascunho: 'Rascunho', andamento: 'Em andamento', enviado: 'Enviado', concluido: 'Concluído', arquivado: 'Arquivado' };

export function validateCareer(item, list) {
  if (!Object.hasOwn(types, item.type) || !Object.hasOwn(states, item.state)) throw new UserError('Confira categoria e situação.');
  if (!item.name || item.name.length > 150) throw new UserError('Informe um título válido.');
  for (const value of [item.date, item.deadline].filter(Boolean)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0,10) !== value) throw new UserError('Informe uma data válida.');
  }
  if (item.document && !list('documentos').some(row => row.id === item.document)) throw new UserError('Documento privado indisponível.');
  if (list('careerRecords').some(row => row.id !== item.id && row.type === item.type && normalize(row.name) === normalize(item.name))) {
    throw new UserError('Já existe um registro nessa categoria com esse título.');
  }
}

export async function prepareCareer(ctx, action, plan) {
  const rows = await ctx.planner.list('careerRecords');
  const [first, second, third] = action.parts;
  const add = action.operation === 'cadastrar';
  const found = !add && rows.filter(row => normalize(row.name) === normalize(first));
  if (!add && found.length !== 1) throw new UserError('Informe o título exato de um registro de carreira.');
  const before = add ? null : found[0];
  if (action.operation === 'consultar') {
    (plan.reads ??= []).push([before.name, types[before.type], states[before.state], before.deadline, before.organization].filter(Boolean).join(' · '));
    return;
  }
  let fields;
  if (add) fields = { name: second, type: normalize(first), state: 'rascunho', organization: third ?? '', date: ctx.today };
  else if (action.operation === 'arquivar') {
    fields = { state: 'arquivado' };
    plan.requiresConfirmation = true;
  } else if (action.operation === 'corrigir') {
    fields = { name: second };
  } else if (action.operation === 'vincular') {
    if (!ctx.enabledModules.includes('documentos')) throw new UserError('Ative Documentos para escolher um vínculo.');
    const documents = (await ctx.planner.list('documentos')).filter(row => normalize(row.name) === normalize(second ?? ''));
    if (documents.length !== 1) throw new UserError('Informe o título exato de um documento privado.');
    fields = { document: documents[0].id };
  } else {
    fields = { state: normalize(second ?? '') };
  }
  plan.changes.push({ kind: 'careerRecords', id: before?.id ?? crypto.randomUUID(), before, fields, validate: validateCareer });
  plan.steps.push(action.operation + ' carreira · ' + (before?.name ?? second));
}

export async function careerView(ctx) {
  const documents = ctx.enabledModules.includes('documentos') ? await ctx.planner.list('documentos') : [];
  const choices = options(documents);
  const rows = await ctx.planner.list('careerRecords');
  const form = line('Título de carreira', 'name', 'text', 'required maxlength="150"') +
    select('Categoria de carreira', 'type', types) + select('Situação de carreira', 'state', states) +
    line('Organização', 'organization', 'text', 'maxlength="150"') + line('Data do registro', 'date', 'date') +
    line('Prazo de carreira', 'deadline', 'date') + area('Notas de carreira', 'note');
  async function save(data, row) {
    await ctx.planner.save('careerRecords', { ...data, name: required(data.name) }, row?.id, validateCareer);
    await ctx.saved('Registro de carreira salvo.');
  }
  return card('Formação e carreira', list(rows, 'Nenhum registro de carreira.', row => {
    const node = entry(row.name);
    node.append(el('p', [types[row.type], states[row.state], row.organization, row.deadline].filter(Boolean).join(' · ')),
      el('p', row.note), editForm('Editar carreira', form, 'Salvar carreira', row, data => save(data, row)));
    const linked = choices.get(row.document);
    if (linked) node.append(el('p', 'Documento privado · ' + linked));
    if (choices.size) node.append(editForm('Vincular documento privado', select('Documento de carreira', 'document', choices, 'Sem vínculo'),
      'Salvar vínculo de carreira', row, async data => {
        await ctx.planner.save('careerRecords', { document: data.document }, row.id, validateCareer);
        await ctx.saved('Vínculo salvo.');
      }));
    return node;
  }), editor(form, 'Cadastrar registro de carreira', { date: ctx.today }, data => save(data)));
}
