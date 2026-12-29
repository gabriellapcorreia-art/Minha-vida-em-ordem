import { el } from '../ui.js';

const areaCodes = {
  pessoal:['01'], estudos:['02','03'], biblioteca:['03'], financeiro:['04'],
  saude:['06'], fitness:['07'], beleza:['08'], filhos:['09'], casa:['11'],
  viagens:['12'], espiritualidade:['13'], habitos:['14'], checklists:['14'],
  metas:[], projetos:[], evolucao:[],
};

export function planningContext(route, ctx) {
  if (!Object.hasOwn(areaCodes, route) && route !== 'social') return null;
  const group = el('details',null,'settings-group');
  const content = el('div');
  group.append(el('summary','Planejamento anual'),content);
  let loading = false;
  group.addEventListener('toggle', async () => {
    if (!group.open || loading || content.dataset.loaded) return;
    loading = true;
    content.replaceChildren(el('p','Carregando planejamento…'));
    try {
      const plans = (await ctx.planner.list('rituais'))
        .filter(row => row.kind === 'planejamento-importado' && !row.complementOf)
        .sort((a,b) => b.year - a.year);
      content.replaceChildren();
      for (const plan of plans) {
        const section = el('section');
        section.append(el('h3',String(plan.year)));
        if (route === 'social' && plan.reservedArea) {
          section.append(el('p','Avaliação individual reservada, fora dos indicadores gerais.'));
          if (plan.reservedAreaSummary) section.append(el('p',plan.reservedAreaSummary));
          for (const note of plan.reservedNotes ?? []) section.append(el('p',note));
        } else if (route !== 'social') {
          const codes = areaCodes[route];
          for (const note of plan.areaNotes ?? []) {
            const [key,...parts] = note.split(' · ');
            if (codes.includes(key.replace(/^area-/,''))) {
              section.append(el('h4',parts.shift()?.replace(/^[-–—]+\s*/,'')),el('p',parts.join(' · ')));
            }
          }
          if (route === 'evolucao') {
            for (const review of plan.review ?? []) section.append(el('p','Revisão ' + review));
          }
          if (route === 'metas') {
            for (const month of plan.months ?? []) {
              if (!month.notes?.length) continue;
              const details = el('details');
              const label = new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'})
                .format(new Date(plan.year + '-' + month.month + '-01T12:00Z'));
              details.append(el('summary',label[0].toUpperCase() + label.slice(1)));
              const notes = el('ul');
              for (const note of month.notes) notes.append(el('li',note.replace(/^(?:[-*]|\d+\\?\.)\s+/,'').replace(/\\([.$*_[\]()])/g,'$1')));
              details.append(notes);
              section.append(details);
            }
          }
          if (['metas','projetos'].includes(route)) {
            for (const priority of plan.priorities ?? []) section.append(el('p',priority.replace(/^\d+\\?\.\s*/,'')));
          }
        }
        if (section.childElementCount > 1) content.append(section);
      }
      if (!content.childElementCount) content.append(el('p','Sem informações do planejamento anual nesta área.'));
      content.dataset.loaded = 'true';
    } catch {
      content.replaceChildren(el('p','Não foi possível carregar. Feche e abra esta seção para tentar novamente.'));
    } finally {
      loading = false;
    }
  });
  return group;
}
