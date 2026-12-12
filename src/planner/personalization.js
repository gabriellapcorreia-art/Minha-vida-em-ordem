import { el, card, run, list, required } from '../ui.js';
import { line, select, area, editor, editForm, entry } from './fields.js';
import { activity, fixedRoutes, palettes, starter, styles, themes } from './experience.js';

export function personalization(ctx) {
  const profile = ctx.personal;
  const chosen = new Set(profile.configured ? profile.enabled : starter.filter(key => ctx.moduleCatalog.has(key)));
  const grid = el('div', null, 'grid module-picker');
  for (const [key, name] of ctx.moduleCatalog) {
    if (fixedRoutes.includes(key)) continue;
    const section = el('section', null, 'entry');
    const title = ctx.moduleLabels[key] || name;
    const toggle = el('button', '', 'quiet');
    toggle.type = 'button';
    toggle.setAttribute('aria-label', title);
    const state = () => {
      toggle.textContent = chosen.has(key) ? '✓ Selecionado' : '+ Adicionar';
      toggle.setAttribute('aria-pressed', String(chosen.has(key)));
    };
    toggle.onclick = () => {
      if (chosen.has(key)) chosen.delete(key);
      else chosen.add(key);
      state();
    };
    state();
    section.append(el('h3', title), toggle);
    grid.append(section);
  }
  const identity = editor(
    line('Nome ou apelido', 'nickname', 'text', 'maxlength="60"') +
    line('Nome da assistente', 'assistant', 'text', 'required maxlength="60"') +
    select('Paleta', 'palette', palettes) + select('Tema', 'theme', themes) +
    select('Estilo de comunicação', 'style', styles) + select('Proatividade', 'proactivity', activity) +
    area('Existe alguma área que você gostaria de organizar e que não encontrou aqui?', 'missing'),
    profile.configured ? 'Salvar personalização' : 'Continuar para minha página', profile, data => ctx.saveExperience({
      ...data, nickname: data.nickname.trim(), assistant: required(data.assistant), enabled: [...chosen], configured: true,
    }, !profile.configured));
  const missing = identity.elements.missing.closest('label');
  identity.insertBefore(grid, missing);
  const groups = [card(profile.configured ? 'Sua experiência' : 'Comece pelo que faz sentido para você',
    el('p', 'Selecione as áreas que quer ver. Você pode mudar de ideia depois.'), identity)];
  if (profile.configured) {
    groups.push(card('Organizar áreas', list(profile.enabled, 'Nenhuma área opcional selecionada.', key => {
      const node = entry(ctx.moduleLabels[key] || ctx.moduleCatalog.get(key) || key);
      node.append(editForm('Renomear ou mover', line('Novo nome da área', 'label', 'text', 'maxlength="60"') +
        line('Nova posição', 'position', 'number', 'min="1"'), 'Salvar posição e nome',
      { label: ctx.moduleLabels[key], position: profile.enabled.indexOf(key) + 1 }, data =>
        ctx.configureModule(key, { label: data.label, index: Number(data.position) - 1 })));
      const hide = el('button', 'Ocultar área', 'quiet');
      hide.onclick = () => run(hide, () => ctx.configureModule(key, { enabled: false }));
      node.append(hide);
      return node;
    })), card('Área personalizada', editor(line('Nome da nova área', 'name', 'text', 'required maxlength="80"'),
      'Criar área', {}, data => ctx.addArea(data.name))));
  }
  return groups;
}
