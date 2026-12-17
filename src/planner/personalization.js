import { editorialCard } from '../life/highlights.js';
import { icon } from '../icons.js';
import { el, card, run, list, required } from '../ui.js';
import { line, select, area, editor, editForm, entry } from './fields.js';
import { activity, fixedRoutes, palettes, starter, styles, themes } from './experience.js';

const lifeGroups = [
  ['Minha rotina','agenda',['habitos','checklists','lembretes','casa','compras']],
  ['Autocuidado','beleza',['beleza','pessoal']],
  ['Finanças','financeiro',['financeiro']],
  ['Carreira e estudos','estudos',['estudos','biblioteca']],
  ['Família','filhos',['filhos','relacionamentos']],
  ['Vida saudável','fitness',['fitness','saude']],
  ['Espiritualidade','espiritualidade',['espiritualidade']],
  ['Metas e sonhos','metas',['metas','projetos','conquistas','viagens']],
];

function groupPicker(catalog, chosen) {
  const grid = el('div',null,'manual-life-groups');
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label','Áreas da vida');
  for (const [label,symbol,keys] of lifeGroups) {
    const modules = keys.filter(key => catalog.has(key));
    if (!modules.length) continue;
    const tile = el('button',null,'manual-life-tile');
    tile.type = 'button';
    const badge = el('span',null,'life-selection');
    badge.setAttribute('aria-hidden','true');
    tile.append(icon(symbol),el('span',label),badge);
    const refresh = () => {
      const selected = modules.filter(key => chosen.has(key)).length;
      tile.setAttribute('aria-pressed',selected === modules.length ? 'true' : selected ? 'mixed' : 'false');
      badge.replaceChildren(...(selected === modules.length ? [icon('habitos')] : []));
    };
    tile.onclick = () => {
      const remove = tile.getAttribute('aria-pressed') === 'true';
      for (const key of modules) remove ? chosen.delete(key) : chosen.add(key);
      refresh();
    };
    refresh();
    grid.append(tile);
  }
  return grid;
}

const paletteColors = {
  rose:['#fcf6f1','#eee1e8','#c58f9c','#623858'],
  neutra:['#f6f5ef','#fffdf7','#aaa58e','#4b5140'],
  oceano:['#f0f6f9','#d5e6ec','#77a9bd','#205e76'],
  bosque:['#f0f6ef','#dce9db','#7aa388','#2e6348'],
};

function communicationPreview(form) {
  const field = form.elements.style;
  const example = el('p',null,'assistant-style-preview');
  example.setAttribute('aria-live','polite');
  const copy = {
    direto:'Seu próximo compromisso é às 14h.',
    acolhedor:'Quer organizar sua tarde? Seu próximo compromisso é às 14h.',
    detalhado:'Seu próximo compromisso começa às 14h. Posso mostrar a lista do dia para você se organizar.',
  };
  const refresh = () => { example.textContent = 'Exemplo de resposta. ' + copy[field.value]; };
  field.addEventListener('change',refresh);
  refresh();
  field.closest('label').after(example);
  return example;
}

function showPaletteChoices(form) {
  const field = form.elements.palette;
  const panel = el('div',null,'palette-choices');
  panel.setAttribute('role','group');
  panel.setAttribute('aria-label','Amostras de cores');
  const controls = [];
  for (const [key,label] of Object.entries(palettes)) {
    const button = el('button',null,'quiet palette-sample');
    button.type = 'button';
    const tones = el('span',null,'palette-tones');
    tones.setAttribute('aria-hidden','true');
    for (const color of paletteColors[key]) {
      const tone = el('span');
      tone.style.backgroundColor = color;
      tones.append(tone);
    }
    button.append(tones,el('span',label));
    button.onclick = () => {
      field.value = key;
      field.dispatchEvent(new Event('change'));
    };
    controls.push([key,button]);
    panel.append(button);
  }
  const redraw = () => controls.forEach(([key,button]) => button.setAttribute('aria-pressed',String(field.value === key)));
  field.addEventListener('change',redraw);
  redraw();
  field.closest('label').after(panel);
  return panel;
}

export function personalization(ctx) {
  const profile = ctx.personal;
  const chosen = new Set(profile.configured ? profile.enabled : starter.filter(key => ctx.moduleCatalog.has(key)));
  const grid = el('div', null, 'grid module-picker');
  for (const [key, name] of ctx.moduleCatalog) {
    if (!profile.configured || fixedRoutes.includes(key)) continue;
    const section = el('section',null,'entry');
    const title = ctx.moduleLabels[key] || name;
    const toggle = el('button', '', 'quiet');
    toggle.type = 'button';
    toggle.setAttribute('aria-label', title);
    const state = () => {
      toggle.textContent = chosen.has(key) ? 'Selecionado' : 'Adicionar';
      toggle.setAttribute('aria-pressed', String(chosen.has(key)));
    };
    toggle.onclick = () => {
      if (chosen.has(key)) chosen.delete(key);
      else chosen.add(key);
      state();
    };
    state();
    section.append(el('h3',title),toggle);
    grid.append(section);
  }
  const identity = editor(
    line('Nome ou apelido', 'nickname', 'text', 'maxlength="60"') +
    line('Nome da assistente', 'assistant', 'text', 'required maxlength="60"') +
    select('Paleta', 'palette', palettes) + select('Tema', 'theme', themes) +
    select('Estilo de comunicação', 'style', styles) + select('Proatividade', 'proactivity', activity) +
    area('Existe alguma área que você gostaria de organizar e que não encontrou aqui?', 'missing'),
    profile.configured ? 'Salvar personalização' : 'Começar minha jornada', profile, data => ctx.saveExperience({
      ...data, nickname: data.nickname.trim(), assistant: required(data.assistant), enabled: [...chosen], configured: true,
    }, !profile.configured));
  const missing = identity.elements.missing.closest('label');
  const paletteChoices = showPaletteChoices(identity);
  const stylePreview = communicationPreview(identity);
  if (profile.configured) identity.insertBefore(grid,missing);
  else configureSteps(identity,groupPicker(ctx.moduleCatalog,chosen),paletteChoices,stylePreview);
  const groups = [profile.configured ? editorialCard('Sua experiência','perfil',identity) :
    card('Comece pelo que faz sentido para você',identity)];
  if (!profile.configured) groups[0].classList.add('onboarding-reference');
  if (profile.configured) {
    if (profile.enabled.includes('fitness')) {
      const presets = profile.waterShortcuts ?? [];
      const fields = line('Meta diária de água (ml)','waterGoal','number','min="1" max="10000" step="1"') + [1,2,3].map(slot => line('Atalho ' + slot + ' (ml)','volume' + slot,'number','min="1" max="10000" step="1"')).join('');
      groups.push(card('Atalhos de hidratação',editor(fields,'Salvar atalhos de água',
        {waterGoal:profile.waterGoal,volume1:presets[0],volume2:presets[1],volume3:presets[2]},data =>
          ctx.setWaterShortcuts([data.volume1,data.volume2,data.volume3],data.waterGoal))));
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


function configureSteps(form,grid,paletteChoices,stylePreview) {
  const control = name => form.elements.namedItem(name).closest('label');
  const stepFields = [
    ['Como podemos chamar você?',[el('p','Vamos organizar seus dias do seu jeito. Comece pelo nome que você prefere.','muted'),control('nickname')]],
    ['O que você deseja transformar?',[el('p','Escolha suas áreas.','muted'),grid]],
    ['Aparência',[el('p','Escolha a paleta e a aparência que fazem você se sentir em casa.','muted'),control('palette'),paletteChoices,control('theme')]],
    ['Sua assistente',[el('p','Dê um nome à sua assistente e escolha como deseja conversar.','muted'),control('assistant'),control('style'),stylePreview]],
    ['Preferências',[el('p','Ajuste quando deseja receber sugestões e conte se está sentindo falta de alguma área.','muted'),control('proactivity'),control('missing')]],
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
