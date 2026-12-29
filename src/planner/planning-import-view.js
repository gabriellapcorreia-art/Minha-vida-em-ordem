import { applyPlanningRepair, preparePlanningRepair } from './planning-repair.js';
import { countText } from '../domain.js';
import { localDay } from '../life/highlights.js';
import { UserError } from '../errors.js';
import { el, form, run } from '../ui.js';
import { applyPlanningImport, preparePlanningImport } from './planning-import.js';

const kindLabels = {agenda:'Compromisso',habito:'Hábito',projeto:'Projeto',meta:'Meta',tarefa:'Tarefa',
  orçamento:'Orçamento',acontecimento:'Acontecimento',avaliacao:'Avaliação',prioridade:'Prioridade',checklist:'Checklist',itemChecklist:'Item de checklist',lembrete:'Lembrete',destino:'Destino desejado',vinculoMeta:'Vínculo entre meta e projeto',fundo:'Fundo previsto',leitura:'Leitura',ambiente:'Ambiente',familiar:'Espaço familiar',pratica:'Prática',cuidado:'Cuidado',curso:'Curso',carreira:'Oportunidade a confirmar'};

const planningLabels = {ativo:'Ativo',programado:'Programado',condicional:'Condicional',pausado:'Pausado',
  manutencao:'Manutenção',sem_programacao:'Sem programação'};

export async function planningImportView(ctx) {
  const panel = el('details',null,'surface review-planning');
  panel.append(el('summary','Importar um planejamento anual'));
  const output = el('div',null,'planning-import-preview');
  output.setAttribute('aria-live','polite');
  const packages = (await ctx.planner.list('rituais')).filter(row=>row.kind === 'planejamento-importado');
  const repair = el('button','Conferir correção do Planejamento 2027','quiet');
  repair.type = 'button';
  repair.onclick = () => run(repair,async () => {
    const validating = ++selection;
    const plan = await preparePlanningRepair(ctx);
    if (validating !== selection) return;
    output.replaceChildren();
    if (!plan) {
      output.append(el('p','Nenhuma correção incremental disponível nesta conta.'));
      return;
    }
    output.append(el('h3','Prévia da correção'),el('p',[
      countText(plan.preview.titles,'título a corrigir','títulos a corrigir'),
      countText(plan.preview.references,'referência técnica a arquivar','referências técnicas a arquivar'),
      plan.preview.concepts ? countText(plan.preview.concepts,'conceito na seção de diretrizes','conceitos na seção de diretrizes') : '',
      plan.preview.projectTitles ? countText(plan.preview.projectTitles,'título de projeto a corrigir','títulos de projetos a corrigir') : '',
      plan.preview.goalIndicators ? countText(plan.preview.goalIndicators,'meta com indicador vinculado','metas com indicadores vinculados') : '',
      plan.preview.conditionalGoals ? countText(plan.preview.conditionalGoals,'meta aguardando condição','metas aguardando condição') : '',
      plan.preview.linkedSteps ? countText(plan.preview.linkedSteps,'tarefa vinculada à fase e ao módulo','tarefas vinculadas à fase e ao módulo') : '',
      plan.preview.newSteps ? countText(plan.preview.newSteps,'etapa de janeiro','etapas de janeiro') : '',
      plan.preview.skincare ? 'Skincare da manhã e da noite separados, histórico original preservado' : '',
      plan.preview.studyItems ? countText(plan.preview.studyItems,'disciplina da OAB','disciplinas da OAB') : '',
      plan.preview.series ? countText(plan.preview.series,'série de janeiro','séries de janeiro') : '',
      plan.preview.cadences ? countText(plan.preview.cadences,'frequência preservada sem ativação','frequências preservadas sem ativação') : '',
      plan.preview.periods ? countText(plan.preview.periods,'período organizado','períodos organizados') : '',
      plan.preview.fitness ? countText(plan.preview.fitness,'treino previsto','treinos previstos') : '',
      plan.preview.family ? 'Rotina escolar vinculada ao espaço familiar' : '',
      plan.preview.water ? 'Meta de água: 2 litros por dia' : '',
    ].filter(Boolean).join(' · ')),el('p','A correção poderá ser desfeita no histórico de atividades da Aurora.'));
    const details = el('details');
    const items = el('ul');
    const labels = {projects:'Projeto',goals:'Meta',tasks:'Tarefa',courses:'Curso',subjects:'Disciplina',topics:'Assunto',
      checklistItems:'Checklist',treinos:'Treino',familia:'Família',agendaRules:'Série da Agenda',habitos:'Hábito'};
    for (const change of [...plan.changes,...plan.legacy]) {
      const label = labels[change.kind ?? change.table];
      const before = change.before?.name ?? change.before?.nome;
      const after = change.fields.name ?? change.fields.nome ?? before;
      if (!label || !after) continue;
      const action = change.fields.planningRole === 'reference' ? 'Mover para diretrizes' :
        change.fields.archived || change.fields.state === 'arquivada' || change.fields.ativo === false ? 'Preservar no histórico' :
        change.before ? 'Atualizar' : 'Adicionar';
      items.append(el('li',[action + ' · ' + label, before && before !== after ? before + ' → ' + after : after,
        change.fields.planningWindowStart ? localDay(change.fields.planningWindowStart) + ' a ' + localDay(change.fields.planningWindowEnd) : '']
        .filter(Boolean).join(' · ')));
    }
    if (items.childElementCount) {
      details.append(el('summary','Ver registros da correção'),items);
      output.append(details);
    }
    const confirm = el('button','Confirmar correção');
    confirm.onclick = () => run(confirm,async () => {
      if (validating !== selection) return;
      await applyPlanningRepair(ctx,plan);
      await ctx.planningRepairSaved();
    });
    output.append(confirm);
  });
  let selection = 0;
  const formNode = form('<label>Arquivo do seu planejamento<input name="file" type="file" required accept=".json,application/json"><small>Formato aceito: JSON</small></label>',
    'Conferir planejamento',async data => {
      const validating = ++selection;
      output.replaceChildren();
      if (data.file.size > 256 * 1024) throw new UserError('Escolha um JSON de até 256 KB.');
      const plan = await preparePlanningImport(ctx,await data.file.text());
      if (validating !== selection) return;
      if (plan.alreadyApplied) {
        output.append(el('p','Este arquivo já foi aplicado nesta conta. Confira o planejamento salvo abaixo.'));
        return;
      }
      const breakdown = el('details');
      breakdown.append(el('summary','Conferir registros do pacote'));
      const areaLabels = new Map(plan.areas.map(([key,name]) => [key,name]));
      const entries = el('ul',null,'entries life-compact-timeline');
      entries.append(...plan.preview.map(item=>{
        const row = el('li');
        const when = item.when.length === 10 ? localDay(item.when) : item.when.split('-').reverse().join('/');
        row.append(el('strong',item.name),el('small',[kindLabels[item.type],areaLabels.get(item.area),planningLabels[item.planningStatus],item.standby ? 'Inativo' : '',when].filter(Boolean).join(' · ')));
        return row;
      }));
      breakdown.append(entries);
      const button = el('button','Confirmar esta importação');
      button.onclick = () => run(button,async () => {
        if (validating !== selection) throw new UserError('Gere uma nova prévia para o arquivo selecionado.');
        await applyPlanningImport(ctx,plan,true);
        await ctx.saved('Planejamento importado.');
      });
      const standby = plan.preview.filter(item => item.type === 'habito' && item.standby).length;
      const monthly = monthlySummary(plan.months,plan.year);
      const sources = sourceSummary(plan.sourceNotes);
      const reserved = sourceSummary(plan.reservedNotes,'Relacionamentos · avaliação individual reservada');
      output.append(el('h3','Prévia de ' + plan.year),el('p',plan.vision),
        el('p',[
          countText(plan.areas.length,'área','áreas'),plan.reservedArea ? plan.reservedArea + ' reservada' : '',countText(plan.preview.length,'item','itens'),
          standby ? countText(standby,'hábito inativo','hábitos inativos') : '',
          plan.projectedOccurrences ? countText(plan.projectedOccurrences,'horário previsto','horários previstos') : '',
        ].filter(Boolean).join(' · ')),breakdown,...(monthly ? [monthly] : []),...(sources ? [sources] : []),...(reserved ? [reserved] : []),button);
    });
  formNode.elements.file.addEventListener('change',() => {
    selection++;
    output.replaceChildren();
  });
  const saved = packages.map(row => {
    const details = el('details');
    details.append(el('summary',(row.complementOf ? 'Complemento de ' : 'Planejamento de ') + row.year),el('p',row.vision));
    if (row.reservedArea) details.append(el('p',[row.reservedArea,'Área reservada',row.reservedAreaSummary].filter(Boolean).join(' · ')));
    for (const [heading,items] of [['Prioridades',row.priorities],['Áreas',row.areaNotes],['Janeiro',row.january],
      ['Regras de integração',row.rules],['Ritmos de revisão',row.review],['Rotinas',row.routineNotes],['Indicadores e evidências',row.metrics]]) {
      if (!items?.length) continue;
      const list = el('ul');
      list.append(...items.map(text=>el('li',text)));
      details.append(el('h3',heading),list);
    }
    const monthly = monthlySummary(row.months,row.year);
    if (monthly) details.append(monthly);
    const sources = sourceSummary(row.sourceNotes);
    if (sources) details.append(sources);
    const reserved = sourceSummary(row.reservedNotes,'Relacionamentos · avaliação individual reservada');
    if (reserved) {
      reserved.firstElementChild.after(el('p','Conteúdo individual. Fora dos indicadores gerais.','muted'));
      details.append(reserved);
    }
    const undo = form('', 'Reverter este lote',async () => {
      await ctx.planner.undoAurora(row.importOperation);
      await ctx.saved('Importação revertida.');
    });
    const confirm = el('details');
    confirm.append(el('summary','Rever esta importação'),el('p','A reversão é bloqueada se os registros do lote foram alterados.'),undo);
    if (row.importOperation) details.append(confirm);
    return details;
  });
  panel.append(el('p','Confira o que será criado antes de aplicar.'),repair,formNode,output,...saved);
  return panel;
}

function monthlySummary(months,year) {
  if (!months?.length) return null;
  const details = el('details');
  details.append(el('summary','Planejamento mensal'));
  const format = new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'});
  for (const month of months) {
    const title = format.format(new Date(year + '-' + month.month + '-01T00:00:00Z'));
    const list = el('ul');
    list.append(...month.notes.map(note => el('li',note)));
    details.append(el('h4',title),list);
  }
  return details;
}

function sourceSummary(notes,titleLabel = 'Notas recuperadas do planejamento') {
  if (!notes?.length) return null;
  const section = el('details');
  section.append(el('summary',titleLabel));
  for (const note of notes) {
    const [title,...lines] = note.split('\n');
    const chapter = el('details');
    chapter.append(el('summary',title));
    const body = el('p',lines.join('\n'));
    body.style.whiteSpace = 'pre-wrap';
    body.style.overflowWrap = 'anywhere';
    chapter.append(body);
    section.append(chapter);
  }
  return section;
}
