import { countText } from '../domain.js';
import { localDay } from '../life/highlights.js';
import { UserError } from '../errors.js';
import { el, form, run } from '../ui.js';
import { applyPlanningImport, preparePlanningImport } from './planning-import.js';

const kindLabels = {agenda:'Compromisso',habito:'Hábito',projeto:'Projeto',meta:'Meta',tarefa:'Tarefa',
  orçamento:'Orçamento',acontecimento:'Acontecimento',avaliacao:'Avaliação',prioridade:'Prioridade',checklist:'Checklist',itemChecklist:'Item de checklist',lembrete:'Lembrete'};

export async function planningImportView(ctx) {
  const panel = el('details',null,'surface review-planning');
  panel.append(el('summary','Importar um planejamento anual'));
  const output = el('div',null,'planning-import-preview');
  output.setAttribute('aria-live','polite');
  const packages = (await ctx.planner.list('rituais')).filter(row=>row.kind === 'planejamento-importado');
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
        row.append(el('strong',item.name),el('small',[kindLabels[item.type],areaLabels.get(item.area),when].filter(Boolean).join(' · ')));
        return row;
      }));
      breakdown.append(entries);
      const button = el('button','Confirmar esta importação');
      button.onclick = () => run(button,async () => {
        if (validating !== selection) throw new UserError('Gere uma nova prévia para o arquivo selecionado.');
        await applyPlanningImport(ctx,plan,true);
        await ctx.saved('Planejamento importado.');
      });
      const monthly = monthlySummary(plan.months,plan.year);
      output.append(el('h3','Prévia de ' + plan.year),el('p',plan.vision),
        el('p',[
          countText(plan.areas.length,'área','áreas'),plan.reservedArea ? plan.reservedArea + ' reservada' : '',countText(plan.preview.length,'item','itens'),
          plan.projectedOccurrences ? countText(plan.projectedOccurrences,'horário previsto','horários previstos') : '',
        ].filter(Boolean).join(' · ')),breakdown,...(monthly ? [monthly] : []),button);
    });
  formNode.elements.file.addEventListener('change',() => {
    selection++;
    output.replaceChildren();
  });
  const saved = packages.map(row => {
    const details = el('details');
    details.append(el('summary','Planejamento de ' + row.year),el('p',row.vision));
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
    const undo = form('', 'Reverter este lote',async () => {
      await ctx.planner.undoAurora(row.importOperation);
      await ctx.saved('Importação revertida.');
    });
    const confirm = el('details');
    confirm.append(el('summary','Rever esta importação'),el('p','A reversão é bloqueada se os registros do lote foram alterados.'),undo);
    if (row.importOperation) details.append(confirm);
    return details;
  });
  panel.append(el('p','Confira o que será criado antes de aplicar.'),formNode,output,...saved);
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
