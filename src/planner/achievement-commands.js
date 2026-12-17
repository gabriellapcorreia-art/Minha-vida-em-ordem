import { editForm } from './fields.js';
import { UserError } from '../errors.js';
import { normalize } from '../domain.js';

export function achievementCommand(text) {
  const completed = /^celebrar\s+(meta|projeto)\s*:\s*(.+)$/iu.exec(text);
  if (completed) return {type:'achievement',verb:'celebrar',parts:[completed[2].trim(),normalize(completed[1])]};
  const match = /^(registrar|corrigir|arquivar|reativar|consultar|vincular)\s+conquista\s*:\s*(.+)$/iu.exec(text);
  if (match) return { type: 'achievement', verb: normalize(match[1]), parts: match[2].split('|').map(item => item.trim()) };
  return null;
}

export async function achievementLinks(ctx) {
  const kinds = [['goals','metas','Meta'], ['projects','projetos','Projeto'],
    ['topics','estudos','Estudo'], ['careerRecords','estudos','Carreira'], ['books','biblioteca','Leitura']];
  const pairs = await Promise.all(kinds.map(async ([kind, route, label]) => {
    const rows = ctx.enabledModules.includes(route) ? await ctx.planner.list(kind) : [];
    return rows.filter(row => row.name).map(row => [kind + ':' + row.id, { row, id: row.id, name: row.name, kind, label }]);
  }));
  return new Map(pairs.flat());
}

export function achievementRetrospective(rows, period) {
  const selection = rows.filter(row => !row.arquivado && (!period || row.data_conquista?.startsWith(period)));
  const categories = new Map();
  for (const row of selection) {
    const category = row.categoria?.trim() || 'Pessoal';
    categories.set(category, (categories.get(category) ?? 0) + 1);
  }
  return { selection, categories: [...categories].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')) };
}

export async function prepareAchievement(ctx, action, plan) {
  if (!ctx.enabledModules.includes('conquistas')) throw new UserError('Ative o Pote das Conquistas.');
  const [title, value, detail, category] = action.parts;
  const wins = await ctx.store.list('conquistas');
  if (action.verb === 'consultar') {
    if (!/^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(title)) throw new UserError('Informe o ano ou o mês, por exemplo 2027-03.');
    const { selection, categories } = achievementRetrospective(wins, title);
    (plan.reads ??= []).push([selection.length + ' conquista(s)', categories.map(([category, count]) => category + ' (' + count + ')').join(', '),
      selection.slice(0,8).map(row => row.titulo).join(', ')].filter(Boolean).join(' · '));
    return;
  }
  if (!ctx.planner.canCommitMixed) throw new UserError('Use a prévia autenticada para registrar conquistas pela Aurora.');
  if (!title || title.length > 150) throw new UserError('Informe um título válido.');
  if (action.verb === 'celebrar') {
    const kind = value === 'meta' ? 'goals' : 'projects';
    const route = value === 'meta' ? 'metas' : 'projetos';
    if (!ctx.enabledModules.includes(route)) throw new UserError('Ative a área que contém o registro original.');
    const eligible = (await ctx.planner.list(kind)).filter(row =>
      row.state === (kind === 'goals' ? 'concluida' : 'concluido') && normalize(row.name) === normalize(title));
    if (eligible.length !== 1) throw new UserError('Identifique uma única meta ou projeto concluído.');
    const [source] = eligible;
    if (wins.some(row => row.id === source.id || row.vinculo_tipo === kind && row.vinculo_id === source.id)) {
      (plan.reads ??= []).push('Já existe uma conquista vinculada a esse registro.');
      return;
    }
    (plan.checks ??= []).push({kind,before:source});
    plan.legacy.push({table:'conquistas',id:source.id,before:null,fields:{
      titulo:source.name, categoria:value === 'meta' ? 'Meta' : 'Projeto',
      data_conquista:source.completedDay && source.completedDay <= ctx.today ? source.completedDay : ctx.today,
      vinculo_tipo:kind,vinculo_id:source.id,
    }});
    plan.requiresConfirmation = true;
    plan.steps.push('Guardar no Pote a conclusão de ' + source.name);
    return;
  }
  const candidates = wins.filter(row => normalize(row.titulo) === normalize(title));
  let before = null;
  let fields;
  if (action.verb === 'registrar') {
    const day = !value || normalize(value) === 'hoje' ? ctx.today : value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0,10) !== day || day > ctx.today) throw new UserError('Informe hoje ou uma data anterior no formato AAAA-MM-DD.');
    if (candidates.some(row => row.data_conquista === day && !row.arquivado)) throw new UserError('Já existe uma conquista igual nesse dia.');
    fields = { titulo: title, data_conquista: day, descricao: detail ?? '', categoria: category?.slice(0, 80) || 'Pessoal' };
  } else {
    if (candidates.length !== 1) throw new UserError('Informe o título exato de uma única conquista.');
    [before] = candidates;
    if (action.verb === 'corrigir' && value && value.length <= 150) fields = { titulo: value };
    else if (action.verb === 'vincular' && value && detail) {
      const sources = await achievementLinks(ctx);
      const options = [...sources.values()].filter(row => normalize(row.label) === normalize(value) && normalize(row.name) === normalize(detail));
      if (options.length !== 1) throw new UserError('Informe o tipo e o título exato do vínculo.');
      const [linked] = options;
      fields = { vinculo_tipo: linked.kind, vinculo_id: linked.id };
      (plan.checks ??= []).push({ kind: linked.kind, before: linked.row });
    } else if (['arquivar','reativar'].includes(action.verb)) fields = { arquivado: action.verb === 'arquivar' };
    else throw new UserError('Confira o novo título ou vínculo.');
  }
  if (action.verb === 'arquivar') plan.requiresConfirmation = true;
  const id = before?.id ?? crypto.randomUUID();
  plan.legacy.push({ table: 'conquistas', id, before, fields });
  plan.changes.push({ kind: 'auroraHistory', id: crypto.randomUUID(), before: null, silent: true, fields: {
    action: 'achievement_' + action.verb, target: id, date: new Date().toISOString(), effective: ctx.today,
  } });
  plan.steps.push(action.verb + ' conquista · ' + title);
}


export function celebrateCompleted(ctx,kind,row) {
  if (!ctx.enabledModules.includes('conquistas') || !ctx.planner.canCommitMixed ||
      row.state !== (kind === 'goals' ? 'concluida' : 'concluido')) return [];
  return [editForm('Celebrar no Pote','','Confirmar conquista',{},async () => {
    const plan = {changes:[],legacy:[],steps:[]};
    await prepareAchievement(ctx,{verb:'celebrar',parts:[row.name,kind === 'goals' ? 'meta' : 'projeto']},plan);
    if (plan.legacy.length) await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy,plan.checks);
    await ctx.saved(plan.legacy.length ? 'Conquista guardada no Pote.' : plan.reads[0]);
  })];
}
