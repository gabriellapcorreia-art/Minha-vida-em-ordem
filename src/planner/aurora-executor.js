import { annualPlanCommand, prepareAnnualPlanCommand } from './annual-plan-commands.js';
import { evaluationAnswer, evaluationQuery, evaluationWrite, prepareEvaluationWrite } from './evaluation-results.js';
import { externalCommand, externalKind, prepareExternal } from './external-events.js';
import { conditionalDeadline } from './deadline-options.js';
import { routineCommand, prepareRoutine } from './routine-commands.js';
import { normalizeSpokenMoney } from './spoken-money.js';
import { renameCustomArea } from './custom-areas.js';
import { datedSourceReminder } from './source-reminder.js';
import { prepareWishForecast, prepareWishShopping, prepareProductRestock } from './wellbeing.js';
import { careReplanCommand, prepareCareReplan, prepareCareException, completeCare } from '../life/care-replan.js';
import { houseCommand, prepareHouse } from '../life/house.js';
import { fitnessMeasurements, fitnessQuery, fitnessReport, fitnessSummary } from '../life/fitness-summary.js';
import { hairCare, routineToday } from '../life/recurrence.js';
import { bowelCommand, prepareBowel } from '../life/bowel.js';
import { financeCommand, prepareFinance } from './finance-commands.js';
import { achievementCommand, prepareAchievement } from './achievement-commands.js';
import { readingCommand, prepareReading, readingJournal } from './reading-commands.js';
import { studyCommand, prepareStudy } from './study-commands.js';
import { productivityCommand, prepareProductivity } from './productivity-commands.js';
import { agendaSeriesCommand, prepareAgendaSeries } from './agenda-series.js';
import { dailyCommand, prepareDaily } from './daily-commands.js';
import { legacyCommand, prepareLegacy } from './assistant-legacy.js';
import { approvedContext } from './context-memory.js';
import { UserError } from '../errors.js';
import { normalize, nextDay } from '../domain.js';
import { parseRecordCommand, prepareRecordCommand } from './assistant-records.js';
import { lifeFields, validDate } from '../life/operations.js';

const uuid = () => crypto.randomUUID();
const create = (kind, fields) => ({ kind, id: uuid(), before: null, fields });
const update = (kind, row, fields) => ({ kind, id: row.id, before: row, fields });
const days = { hoje: 0, amanha: 1 };
const frequencies = { diariamente: 'diaria', semanalmente: 'semanal', mensalmente: 'mensal' };

export function parseOperation(text) {
  text = normalizeSpokenMoney(text);
  if (/^quais projetos (?:estao )?aguardando (?:condicoes|condicao)[?!.]?$/.test(normalize(text))) return {type:'waiting-projects'};
  const annual = annualPlanCommand(text);
  if (annual) return annual;
  const evaluation = evaluationWrite(text) || evaluationQuery(text);
  if (evaluation) return evaluation;
  const external = externalCommand(text);
  if (external) return external;
  const selection = routineCommand(text);
  if (selection) return selection;
  const renameArea = /^renomear [áa]rea personalizada\s*:\s*([^|]+)\|\s*(.+)$/iu.exec(text);
  if (renameArea) return {type:'rename-custom-area',name:renameArea[1].trim(),replacement:renameArea[2].trim()};
  const celebration = /^celebrar di[áa]rio no pote\s*:\s*(.+)$/iu.exec(text);
  if (celebration) return {type:'diary-celebration',name:celebration[1].trim()};
  const validity = /^lembrar validade do documento\s*:\s*(.+?)\s*\|\s*([01]\d|2[0-3]):([0-5]\d)$/iu.exec(text);
  if (validity) return {type:'document-reminder',name:validity[1].trim(),time:validity[2] + ':' + validity[3]};
  const restock = /^vincular reposi[çc][ãa]o [àa]s compras\s*:\s*(.+)$/iu.exec(text);
  if (restock) return {type:'product-restock',name:restock[1].trim()};
  const shoppingWish = /^adicionar desejo [àa]s compras\s*:\s*(.+)$/iu.exec(text);
  if (shoppingWish) return {type:'wish-shopping',name:shoppingWish[1].trim()};
  const wish = /^planejar compra de desejo\s*:\s*(.+)$/iu.exec(text);
  if (wish) return {type:'wish-forecast',name:wish[1].trim()};
  const replan = careReplanCommand(text);
  if (replan) return replan;
  const house = houseCommand(text);
  if (house) return house;
  const careEdit = text.match(/^ajustar etapa capilar\s*:\s*([^|]+)\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\S+)$/iu);
  if (careEdit) return {type:'care-edit',name:careEdit[1].trim(),day:careEdit[2],stage:normalize(careEdit[3])};
  const careDelay = text.match(/^adiar etapa capilar\s*:\s*([^|]+)\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\d{4}-\d{2}-\d{2})$/iu);
  if (careDelay) return {type:'care-edit',name:careDelay[1].trim(),day:careDelay[2],destination:careDelay[3]};
  const fitness = fitnessQuery(text);
  if (fitness) return fitness;
  const query = normalize(text).replace(/[.!?]$/,'');
  const care = query.match(/^(?:qual e meu autocuidado de|qual a etapa capilar de|qual o tratamento capilar (?:de|para)) (hoje|amanha|ontem|\d{4}-\d{2}-\d{2})$/);
  if (care) return {type:'care-today', day:care[1]};
  const bowel = bowelCommand(text);
  if (bowel) return bowel;
  const finance = financeCommand(text);
  if (finance) return finance;
  const achievement = achievementCommand(text);
  if (achievement) return achievement;
  const localReading = readingCommand(text);
  if (localReading) return localReading;
  const study = studyCommand(text);
  if (study) return study;
  const productivity = productivityCommand(text);
  if (productivity) return productivity;
  const series = agendaSeriesCommand(text);
  if (series) return series;
  let match;
  if (match = text.match(/^registrar hidrata[çc][ãa]o\s+(\d+)\s*ml$/iu)) return { type: 'hydration', volume: match[1] };
  if (match = text.match(/^registrar reflex[ãa]o\s*:\s*(.+)$/iu)) return { type: 'reflection', note: match[1] };
  if (match = text.match(/^(?:gastei|paguei)\s+(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:reais?\s+)?(?:em|no|na|com)\s+(.+?)(?:\s+(hoje|ontem))?$/iu)) {
    return { type: 'expense', amount: match[1].replaceAll('.', '').replace(',', '.'), name: match[2], yesterday: match[3]?.toLowerCase() === 'ontem' };
  }
  if (match = text.match(/^bebi\s+(\d+)\s*ml(?:\s+de [áa]gua)?$/iu)) return { type: 'hydration', volume: match[1] };
  if (match = text.match(/^registrar despesa\s+([0-9]+(?:[.,]\d{1,2})?)\s*reais?\s*:\s*(.+)$/iu)) return { type: 'expense', amount: match[1].replace(',', '.'), name: match[2] };
  if (match = text.match(/^atualizar leitura\s*:\s*(.+?)\s+p[áa]gina\s+(\d+)$/iu)) return { type: 'reading', name: match[1], page: Number(match[2]) };
  if (match = text.match(/^planejar autocuidado\s*:\s*(.+?)\s+(hoje|amanh[ãa])$/iu)) {
    return { type: 'routine', name: match[1], offset: days[normalize(match[2])], frequency: 'nenhuma' };
  }
  if (match = text.match(/^(ideia|tarefa)\s*:\s*(.+)$/iu)) return { type: 'capture', itemType: match[1].toLowerCase(), name: match[2] };
  if (match = text.match(/^lembrete\s*:\s*(.+?)\s+(hoje|amanh[ãa])\s+[àa]s\s+(\d{1,2})(?:h|:)(\d{2})?$/iu)) {
    const hours = Number(match[3]), minutes = Number(match[4] ?? 0);
    if (hours > 23 || minutes > 59 || /[0-9]:$/.test(text)) throw new UserError('Informe um horário válido.');
    return { type: 'reminder', name: match[1], offset: days[normalize(match[2])], time: [hours, minutes].map(x => String(x).padStart(2, '0')).join(':') };
  }
  if (match = text.match(/^concluir autocuidado\s*:\s*(.+)$/iu)) return { type: 'finish-care', name: match[1] };
  if (match = text.match(/^concluir compromisso\s*:\s*(.+)$/iu)) return { type: 'event', name: match[1] };
  if (match = text.match(/^planejar autocuidado\s*:\s*(.+?)\s+(hoje|amanh[ãa])\s+[àa]s\s+(\d{1,2})(?:h|:)(\d{2})?(?:\s+(diariamente|semanalmente|mensalmente))?$/iu)) {
    const hour = Number(match[3]), minute = Number(match[4] ?? 0);
    if (hour > 23 || minute > 59 || (text.includes(':') && /\d:$/.test(text))) throw new UserError('Informe um horário válido.');
    return { type: 'routine', name: match[1], offset: days[normalize(match[2])], time: [hour,minute].map(n => String(n).padStart(2,'0')).join(':'),
      frequency: frequencies[match[5]?.toLowerCase()] ?? 'nenhuma' };
  }
  const daily = dailyCommand(text);
  return daily ? { type: 'daily', daily } : parseRecordCommand(text);
}

function moduleEnabled(ctx, route) {
  if (!ctx.enabledModules.includes(route)) throw new UserError('O módulo necessário está desativado.');
}

export async function prepareBatch(ctx, input) {
  const careAndReading = /^j[áa] fiz (?:meu|minha) (.{1,120}?) e (li .+? p[áa]ginas?)[.!]?$/iu.exec(input.trim());
  if (careAndReading) input = 'concluir autocuidado: ' + careAndReading[1] + '; ' + careAndReading[2] + ' hoje';
  const parts = input.split(/\s*;\s*|\n+/).map(part => part.trim()).filter(Boolean);
  if (!parts.length || parts.length > 8) throw new UserError('Envie de 1 a 8 operações separadas por ponto e vírgula.');
  if (new Set(parts.map(normalize)).size !== parts.length) throw new UserError('Há comandos repetidos na mesma mensagem.');
  const specs = parts.map(part => {
    const parsed = parseOperation(part);
    if (['evaluation-write','annual-plan-read','annual-priority','external-event','routine-selection','routine-read','daily','agenda-series','productivity','study','reading-local','achievement','finance-local','bowel','care-today','fitness-report','house-complete','care-edit','care-replan','finish-care','wish-forecast','wish-shopping','product-restock','document-reminder','diary-celebration','rename-custom-area'].includes(parsed?.type)) return parsed;
    const action = ctx.planner.canCommitMixed && legacyCommand(part, ctx.today);
    return action ? { type: 'legacy', action } : parsed;
  });
  if (specs.some(action => !action)) throw new UserError('Há comandos que a Aurora ainda não entende. Nenhuma operação foi executada.');
  const plan = { id: uuid(), requiresConfirmation: false, steps: [], changes: [], legacy: [] };
  for (const action of specs) {
    switch (action.type) {
      case 'annual-plan-read':
      case 'annual-priority':
        await prepareAnnualPlanCommand(ctx,action,plan);
        break;
      case 'evaluation-write':
        moduleEnabled(ctx,'evolucao');
        await prepareEvaluationWrite(ctx,action,plan);
        break;
      case 'evaluation-query':
        if (!ctx.enabledModules.includes('evolucao')) throw new UserError('Ative Evolução para consultar avaliações.');
        (plan.reads ??= []).push(evaluationAnswer(await ctx.planner.list('rituais'),action.name,ctx.today));
        break;
      case 'external-event':
        await prepareExternal(ctx,action,plan);
        break;
      case 'waiting-projects': {
        moduleEnabled(ctx,'projetos');
        const [projects,tasks,rituals] = await Promise.all([ctx.planner.list('projects'),ctx.planner.list('tasks'),ctx.planner.list('rituais')]);
        const events = rituals.filter(row => row.kind === externalKind);
        const waiting = projects.filter(row => !['concluido','arquivado'].includes(row.state) && conditionalDeadline(row,tasks,events).waiting);
        (plan.reads ??= []).push(waiting.length ? waiting.slice(0,8).map(row => row.name + ' · ' +
          (conditionalDeadline(row,tasks,events).trigger || row.deadlineCondition || 'Condição ainda não confirmada')).join('\n') :
          'Não há projetos com condições pendentes registradas.');
        break;
      }
      case 'routine-selection':
      case 'routine-read':
        await prepareRoutine(ctx,action,plan);
        break;
      case 'rename-custom-area': {
        const areas = (await ctx.planner.list('customAreas')).filter(row => normalize(row.name) === normalize(action.name));
        if (areas.length !== 1) throw new UserError('Identifique uma única área personalizada.');
        plan.changes.push(renameCustomArea(areas[0],action.replacement));
        plan.requiresConfirmation = true;
        plan.steps.push('Renomear a área sem mover os registros');
        break;
      }
      case 'diary-celebration': {
        moduleEnabled(ctx,'pessoal');
        moduleEnabled(ctx,'conquistas');
        if (!ctx.planner.canCommitMixed) throw new UserError('Use a sessão autenticada para incluir a conquista.');
        const notes = (await ctx.planner.list('diario')).filter(row => !row.archived && normalize(row.name) === normalize(action.name));
        if (notes.length !== 1) throw new UserError('Identifique uma única entrada ativa do diário.');
        const [note] = notes;
        if ((await ctx.store.list('conquistas')).some(row => row.id === note.id)) {
          (plan.reads ??= []).push('Esta entrada já tem uma conquista vinculada.');
          break;
        }
        (plan.checks ??= []).push({kind:'diario',before:note});
        plan.legacy.push({table:'conquistas',id:note.id,before:null,
          fields:{titulo:note.name,categoria:'Pessoal',data_conquista:note.date}});
        plan.requiresConfirmation = true;
        plan.steps.push('Incluir no Pote somente o título e a data da entrada');
        break;
      }
      case 'document-reminder': {
        moduleEnabled(ctx,'documentos');
        moduleEnabled(ctx,'lembretes');
        const docs = (await ctx.planner.list('documentos')).filter(row => !row.archived && normalize(row.name) === normalize(action.name));
        if (docs.length !== 1) throw new UserError('Identifique um único documento ativo pelo título.');
        const [doc] = docs;
        const source = 'documentos:' + doc.id;
        const reminders = (await ctx.planner.list('reminders')).filter(row => row.source === source);
        const [before] = reminders;
        if (reminders.length > 1) throw new UserError('Revise os lembretes já vinculados ao documento.');
        const fields = datedSourceReminder({source,time:action.time,name:'Revisar validade de documento'},doc);
        if (fields.archived) throw new UserError('Informe a validade no documento antes de programar o lembrete.');
        (plan.checks ??= []).push({kind:'documentos',before:doc},{kind:'reminders',filter:{source},rows:reminders});
        plan.changes.push({kind:'reminders',id:before?.id ?? uuid(),before:before ?? null,fields});
        plan.requiresConfirmation = true;
        plan.steps.push('Programar lembrete privado para ' + fields.date + ' às ' + fields.time);
        break;
      }
      case 'product-restock': {
        moduleEnabled(ctx,'beleza');
        const selection = (await ctx.planner.list('produtos')).filter(row => normalize(row.name) === normalize(action.name));
        if (selection.length !== 1) throw new UserError('Identifique um único produto cadastrado pelo título.');
        await prepareProductRestock(ctx,selection[0],plan);
        plan.steps.push('Vincular a reposição ao item da lista de compras');
        break;
      }
      case 'wish-shopping': {
        moduleEnabled(ctx,'desejos');
        const wishes = (await ctx.planner.list('desejos')).filter(row => normalize(row.name) === normalize(action.name));
        if (wishes.length !== 1) throw new UserError('Identifique um único desejo pelo título.');
        await prepareWishShopping(ctx,wishes[0],plan);
        plan.steps.push('Vincular o desejo a um item da lista de compras');
        break;
      }
      case 'wish-forecast': {
        moduleEnabled(ctx,'desejos');
        moduleEnabled(ctx,'financeiro');
        const wishes = (await ctx.planner.list('desejos')).filter(row => normalize(row.name) === normalize(action.name));
        if (wishes.length !== 1) throw new UserError('Identifique um único desejo pelo título.');
        const [wish] = wishes;
        await prepareWishForecast(ctx,wish,plan);
        plan.checks.push({kind:'desejos',before:wish});
        plan.requiresConfirmation = true;
        plan.steps.push('Atualizar a previsão financeira vinculada a ' + wish.name + ' em ' + wish.due);
        break;
      }
      case 'house-complete':
        await prepareHouse(ctx,action,plan);
        break;
      case 'fitness-report': {
        moduleEnabled(ctx,'fitness');
        const [workouts, exercises, measurements] = await Promise.all(['treinos','exercicios','medidas'].map(kind => ctx.planner.list(kind)));
        (plan.reads ??= []).push(...fitnessReport(fitnessSummary(workouts,ctx.today,action.period)),
          ...fitnessMeasurements(workouts,exercises,measurements,ctx.today,action.period));
        break;
      }
      case 'care-replan':
        moduleEnabled(ctx,'beleza');
        await prepareCareReplan(ctx,action,plan);
        break;
      case 'care-edit': {
        moduleEnabled(ctx,'beleza');
        await prepareCareException(ctx,action,plan);
        break;
      }
      case 'care-today': {
        moduleEnabled(ctx,'beleza');
        const date = action.day === 'amanha' ? nextDay(ctx.today) : action.day === 'hoje' ? ctx.today
          : action.day === 'ontem' ? new Date(Date.parse(ctx.today) - 86400000).toISOString().slice(0,10) : action.day;
        if (!validDate(date)) throw new UserError('Informe uma data válida.');
        const care = await ctx.planner.list('cuidados');
        const planned = routineToday(care,date);
        const hasPlan = care.some(row => hairCare.has(row.type) && !['cancelado','arquivado'].includes(row.status) &&
          row.date <= date && (row.intervalDays || row.recurring && row.recurring !== 'nenhuma'));
        (plan.reads ??= []).push(planned.map(row => row.name + (row.date === date && row.status === 'realizado' ? ' (realizado)' : ' (previsto)')).join(' · ') ||
          'Nenhuma etapa prevista em ' + date + '.');
        if (hasPlan && !planned.some(row => hairCare.has(row.type))) plan.reads.push('Dia sem lavagem prevista no cronograma registrado.');
        break;
      }
      case 'bowel':
        await prepareBowel(ctx,action,plan);
        break;
      case 'finance-local':
        await prepareFinance(ctx,action,plan);
        break;
      case 'achievement':
        await prepareAchievement(ctx, action, plan);
        break;
      case 'reading-local':
        await prepareReading(ctx, action, plan);
        break;
      case 'study':
        await prepareStudy(ctx, action, plan);
        break;
      case 'productivity':
        await prepareProductivity(ctx, action, plan);
        break;
      case 'agenda-series':
        await prepareAgendaSeries(ctx, action, plan);
        break;
      case 'daily':
        await prepareDaily(ctx, { ...action.daily, recordId: parts.length === 1 ? ctx.correctionRecordId : undefined }, plan);
        break;
      case 'legacy':
        await prepareLegacy(ctx, action.action, plan);
        break;
      case 'records':
        await prepareRecordCommand(ctx, action, plan);
        break;
      case 'hydration': {
        moduleEnabled(ctx, 'fitness');
        plan.steps.push('Registrar ' + action.volume + ' ml de hidratação');
        plan.changes.push(create('hidratacao', await lifeFields('hidratacao', { name: 'Hidratação', date: ctx.today, volume: action.volume })));
        break;
      }
      case 'reflection': {
        moduleEnabled(ctx, 'pessoal');
        plan.requiresConfirmation = true;
        plan.steps.push('Guardar reflexão privada');
        plan.changes.push(create('diario', await lifeFields('diario', {
          name: 'Reflexão da ' + (ctx.personal?.assistant ?? 'Aurora'), type: 'reflexao', date: ctx.today, mood: 'sem_registro', note: action.note,
        })));
        break;
      }
      case 'expense': {
        moduleEnabled(ctx, 'financeiro');
        plan.steps.push('Registrar despesa de R$ ' + action.amount);
        const day = new Date(ctx.today + 'T00:00:00Z');
        if (action.yesterday) day.setUTCDate(day.getUTCDate() - 1);
        plan.changes.push(create('movimentacoes', await lifeFields('movimentacoes', {
          name: action.name, type: 'despesa', date: day.toISOString().slice(0, 10), value: action.amount, recurring: 'nenhuma', status: 'realizado',
        })));
        break;
      }
      case 'reading': {
        moduleEnabled(ctx, 'biblioteca');
        const books = (await ctx.planner.list('books')).filter(row => row.kind === 'livro' && normalize(row.name) === normalize(action.name));
        if (books.length !== 1) throw new UserError('Identifique um único livro pelo título exato.');
        const [book] = books;
        if (book.pages && action.page > book.pages) throw new UserError('A página excede o total do livro.');
        plan.steps.push('Atualizar página de leitura');
        plan.changes.push(update('books', book, { current: action.page, progressPercent: null }),
          readingJournal(book.id, { current: action.page }, ctx.today));
        break;
      }
      case 'routine': {
        moduleEnabled(ctx, 'beleza');
        moduleEnabled(ctx, 'lembretes');
        const date = action.offset ? nextDay(ctx.today) : ctx.today;
        const time = action.time ?? approvedContext(await ctx.planner.list('auroraMemory')).time;
        if (!time) throw new UserError('Informe o horário da rotina ou cadastre um horário preferido na memória.');
        const care = create('cuidados', await lifeFields('cuidados', {
          name: action.name, type: 'procedimento', date, recurring: action.frequency, status: 'previsto',
        }));
        plan.requiresConfirmation = true;
        plan.steps.push('Criar rotina de autocuidado e lembrete em ' + date + ' às ' + time);
        plan.changes.push(care, create('reminders', { name: 'Rotina de autocuidado', date, time, frequency: action.frequency, source: 'cuidados:' + care.id }));
        break;
      }
      case 'capture': {
        if (action.itemType === 'ideia' && ctx.enabledModules.includes('projetos')) {
          plan.changes.push(create('projects', { name: action.name.trim(), state: 'ideia', priority: 'normal', owner: '', budget: null, deadline: '' }));
          plan.steps.push('Anotar ideia no banco de projetos');
        } else {
          plan.changes.push(create('personalInbox', { name: action.name.trim(), date: ctx.today, kind: action.itemType, done: false }));
          plan.steps.push('Anotar ' + action.itemType + ' na página inicial');
        }
        break;
      }
      case 'reminder':
        moduleEnabled(ctx, 'lembretes');
        plan.changes.push(create('reminders', { name: action.name.trim(), date: action.offset ? nextDay(ctx.today) : ctx.today,
          time: action.time, frequency: 'nenhuma' }));
        plan.steps.push('Registrar lembrete');
        break;
      case 'finish-care': {
        moduleEnabled(ctx, 'beleza');
        await completeCare(ctx,action,plan);
        break;
      }
      case 'event':
        throw new UserError('Conclua esse compromisso pela agenda. Este lote local ainda não modifica registros da agenda.');
    }
  }
  if (plan.legacy.length > 16 && !(plan.legacy.length <= 800 && plan.legacy.every(row=>row.table === 'habitos' && Object.keys(row.fields).length === 1 && row.fields.programacao))) throw new UserError('Este lote excede o limite de vínculos. Nenhuma alteração foi gravada.');
  return plan;
}

export async function executeBatch(planner, plan, approved = false) {
  if (plan.requiresConfirmation && !approved) throw new UserError('Confirme o plano antes de executar.');
  for (const guard of plan.guards ?? []) await guard();
  const result = (plan.changes.length || plan.legacy?.length) ? await planner.commitAurora(plan.id, plan.changes, plan.legacy, plan.checks, plan.agendaVersion) : { applied: 0 };
  return plan.reads ? { ...result, reads: plan.reads } : result;
}
