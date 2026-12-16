import { icon } from '../icons.js';
import { el, card, run, list, required } from '../ui.js';
import { line, select, area, editor, editForm, entry } from './fields.js';
import { activity, fixedRoutes, palettes, starter, styles, themes } from './experience.js';

export function personalization(ctx) {
  const profile = ctx.personal;
  const chosen = new Set(profile.configured ? profile.enabled : starter.filter(key => ctx.moduleCatalog.has(key)));
  const grid = el('div', null, 'grid module-picker');
  for (const [key, name] of ctx.moduleCatalog) {
    if (fixedRoutes.includes(key)) continue;
    const section = profile.configured ? el('section',null,'entry') : null;
    const title = ctx.moduleLabels[key] || name;
    const toggle = el('button', '', 'quiet');
    toggle.type = 'button';
    toggle.setAttribute('aria-label', title);
    const state = () => {
      if (section) toggle.textContent = chosen.has(key) ? 'Selecionado' : 'Adicionar';
      else toggle.replaceChildren(icon(key),el('span',title),...(chosen.has(key) ? [icon('habitos')] : []));
      toggle.setAttribute('aria-pressed', String(chosen.has(key)));
    };
    toggle.onclick = () => {
      if (chosen.has(key)) chosen.delete(key);
      else chosen.add(key);
      state();
    };
    state();
    if (section) section.append(el('h3',title),toggle);
    else toggle.classList.add('onboarding-tile');
    grid.append(section ?? toggle);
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
  if (!profile.configured) {
    grid.setAttribute('role','group');
    grid.setAttribute('aria-label','Áreas disponíveis');
    grid.tabIndex = 0;
    configureSteps(identity,grid);
  }
  const groups = [card(profile.configured ? 'Sua experiência' : 'Comece pelo que faz sentido para você',
    identity)];
  if (!profile.configured) groups[0].classList.add('onboarding-reference');
  if (profile.configured) {
    if (profile.enabled.includes('fitness')) {
      const presets = profile.waterShortcuts ?? [];
      const fields = [1,2,3].map(slot => line('Atalho ' + slot + ' (ml)','volume' + slot,'number','min="1" max="10000" step="1"')).join('');
      groups.push(card('Atalhos de hidratação',editor(fields,'Salvar atalhos de água',
        {volume1:presets[0],volume2:presets[1],volume3:presets[2]},data =>
          ctx.setWaterShortcuts([data.volume1,data.volume2,data.volume3]))));
    }
    groups.push(card('Organizar áreas', list(profile.enabled, 'Nenhuma área opcional selecionada.', key => {
      const node = entry(ctx.moduleLabels[key] || ctx.moduleCatalog.get(key) || key);
      node.append(editForm('Renomear ou mover', line('Novo nome da área', 'label', 'text', 'maxlength="60"') +
        line('Nova posição', 'position', 'number', 'min="1"'), 'Salvar posição e nome',
      { label: ctx.moduleLabels[key], position: profile.enabled.indexOf(key) + 1 }, data =>
        ctx.configureModule(key, { label: data.label, index: Number(data.position) - 1 })));
      const hide = el('button', 'Ocultar área', 'quiet');
      hide.onclick = () => run(hide, () => ctx.configureModule(key, { enabled: false }));
      const isFavorite = profile.favorites?.includes(key);
      const favorite = el('button',isFavorite ? 'Remover dos favoritos' : 'Favoritar área','quiet');
      favorite.type = 'button';
      favorite.setAttribute('aria-pressed',String(Boolean(isFavorite)));
      favorite.onclick = () => run(favorite,() => ctx.toggleFavorite(key));
      node.append(favorite,hide);
      return node;
    })), card('Área personalizada', editor(line('Nome da nova área', 'name', 'text', 'required maxlength="80"'),
      'Criar área', {}, data => ctx.addArea(data.name))));
  }
  return groups;
}


function configureSteps(form,grid) {
  const control = name => form.elements.namedItem(name).closest('label');
  const stepFields = [
    ['Seu nome',[control('nickname')]],
    ['O que você deseja transformar?',[el('p','Escolha suas áreas. Você pode mudar de ideia depois.','muted'),grid]],
    ['Aparência',[control('palette'),control('theme')]],
    ['Sua assistente',[control('assistant'),control('style')]],
    ['Preferências',[control('proactivity'),control('missing')]],
  ];
  const stage = stepFields.map(([title,children]) => {
    const section = el('fieldset',null,'onboarding-step');
    const label = el('legend',title);
    label.tabIndex = -1;
    section.append(label,...children);
    return section;
  });
  const submit = form.querySelector('button:not([type]),button[type=submit]');
  const meter = el('progress');
  meter.max = stage.length;
  meter.setAttribute('aria-label','Etapas de configuração');
  const status = el('p',null,'muted');
  status.setAttribute('role','status');
  const controls = el('div',null,'onboarding-actions');
  const back = el('button','Voltar','quiet');
  const skip = el('button','Pular por agora','quiet');
  const next = el('button','Próxima etapa');
  for (const button of [back,skip,next]) button.type = 'button';
  controls.append(next,submit,back,skip);
  form.append(status,meter,...stage,controls);
  let index = 0;
  function show(step,focus = true) {
    index = step;
    for (const [position,section] of stage.entries()) section.hidden = position !== index;
    meter.value = index + 1;
    status.textContent = 'Etapa ' + (index + 1) + ' de ' + stage.length;
    back.hidden = index === 0;
    skip.hidden = index >= stage.length - 1 || index === 3;
    next.hidden = index === stage.length - 1;
    submit.hidden = !next.hidden;
    if (focus) stage[index].querySelector('legend').focus();
  }
  next.onclick = () => {
    const invalid = stage[index].querySelector(':invalid:not(fieldset)');
    if (invalid) return invalid.reportValidity();
    show(index + 1);
  };
  back.onclick = () => show(index - 1);
  skip.onclick = () => show(index + 1);
  form.addEventListener('submit',event => {
    if (index === stage.length - 1) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    next.click();
  },true);
  show(0,false);
}
