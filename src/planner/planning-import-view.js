import { UserError } from '../errors.js';
import { el, form, run } from '../ui.js';
import { applyPlanningImport, preparePlanningImport } from './planning-import.js';

export async function planningImportView(ctx) {
  const panel = el('details',null,'surface review-planning');
  panel.append(el('summary','Importar um planejamento anual'));
  const output = el('div');
  const packages = (await ctx.planner.list('rituais')).filter(row=>row.kind === 'planejamento-importado');
  const formNode = form('<label>Arquivo de planejamento (JSON)<input name="file" type="file" required accept=".json,application/json"></label>',
    'Validar e visualizar',async data => {
      output.replaceChildren();
      if (data.file.size > 256 * 1024) throw new UserError('Escolha um JSON de até 256 KB.');
      const plan = await preparePlanningImport(ctx,await data.file.text());
      if (plan.alreadyApplied) {
        output.append(el('p','Este arquivo já foi aplicado nesta conta. Confira o planejamento salvo abaixo.'));
        return;
      }
      const breakdown = el('details');
      breakdown.append(el('summary','Conferir registros do pacote'));
      const entries = el('ul');
      entries.append(...plan.preview.map(item=>el('li',[item.name,item.type,item.when].filter(Boolean).join(' · '))));
      breakdown.append(entries);
      const button = el('button','Confirmar esta importação');
      button.onclick = () => run(button,async () => {
        await applyPlanningImport(ctx,plan,true);
        await ctx.saved('Planejamento importado.');
      });
      output.append(el('h3','Prévia de ' + plan.year),el('p',plan.vision),
        el('p',plan.areas.length + ' áreas · ' + plan.preview.length + ' itens · ' + plan.legacy.length + ' gravações na Agenda e nos Hábitos'),breakdown,button);
      output.setAttribute('aria-live','polite');
    });
  const saved = packages.map(row => {
    const details = el('details');
    details.append(el('summary','Planejamento de ' + row.year),el('p',row.vision));
    for (const [heading,items] of [['Prioridades',row.priorities],['Áreas',row.areaNotes],['Janeiro',row.january],
      ['Regras de integração',row.rules],['Ritmos de revisão',row.review],['Rotinas',row.routineNotes],['Indicadores e evidências',row.metrics]]) {
      if (!items?.length) continue;
      const list = el('ul');
      list.append(...items.map(text=>el('li',text)));
      details.append(el('h3',heading),list);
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
  panel.append(el('p','Confira o que será criado antes de aplicar.'),formNode,output,...saved);
  return panel;
}
