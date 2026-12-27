import { profileIdentity } from '../modules/perfil.js';
import { planningImportView } from './planning-import-view.js';
import { icon } from '../icons.js';
import { el, card, run, required } from '../ui.js';
import { line, select, area, editor, editForm } from './fields.js';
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
  const identity = editor(
    line('Nome ou apelido', 'nickname', 'text', 'maxlength="60"') +
    line('Nome da assistente', 'assistant', 'text', 'required maxlength="60"') +
    select('Paleta', 'palette', palettes) + select('Tema', 'theme', themes) +
    select('Estilo de comunicação', 'style', styles) + select('Proatividade', 'proactivity', activity) +
    area('Existe alguma área que você gostaria de organizar e que não encontrou aqui?', 'missing'),
    profile.configured ? 'Salvar personalização' : 'Começar minha jornada', profile, data => ctx.saveExperience({
      ...data, nickname: data.nickname.trim(), assistant: required(data.assistant), enabled: [...chosen], configured: true,
    }, !profile.configured));
  const paletteChoices = showPaletteChoices(identity);
  const stylePreview = communicationPreview(identity);
  if (!profile.configured) {
    configureSteps(identity,groupPicker(ctx.moduleCatalog,chosen),paletteChoices,stylePreview);
    const onboarding = card('Comece pelo que faz sentido para você',identity);
    onboarding.classList.add('onboarding-reference');
    return onboarding;
  }

  const control = name => identity.elements.namedItem(name).closest('label');
  const [identityForm, appearanceForm, auroraForm] = [
    ['Salvar apelido',['nickname']],
    ['Salvar aparência',['palette','theme']],
    ['Salvar minha Aurora',['assistant','style','proactivity','missing']],
  ].map(([label,names]) => {
    const section = editor('',label,{},async data => {
      if (data.nickname !== undefined) data.nickname = data.nickname.trim();
      if (data.assistant !== undefined) data.assistant = required(data.assistant);
      await ctx.saveExperience({...profile,...data});
    });
    section.prepend(...names.map(control));
    return section;
  });
  controlIn(appearanceForm,'palette').after(paletteChoices);
  controlIn(auroraForm,'style').after(stylePreview);
  function controlIn(form,name) { return form.elements.namedItem(name).closest('label'); }
  const areas = el('div',null,'settings-areas');
  for (const [key,name] of ctx.moduleCatalog) {
    if (fixedRoutes.includes(key)) continue;
    const title = ctx.moduleLabels[key] || name;
    const position = profile.enabled.indexOf(key);
    const enabled = position !== -1;
    const row = el('div',null,'settings-area');
    const summary = el('div',null,'settings-area-summary');
    const toggle = el('button',enabled ? 'Visível' : 'Oculta','quiet');
    toggle.type = 'button';
    toggle.setAttribute('aria-label',title + ' no menu');
    toggle.setAttribute('aria-pressed',String(enabled));
    toggle.onclick = () => run(toggle,() => ctx.configureModule(key,{enabled:!enabled}));
    summary.append(icon(key),el('span',title),toggle);
    row.append(summary);
    if (enabled) {
      const actions = el('details',null,'settings-area-actions');
      actions.append(el('summary','Organizar ' + title));
      const favorite = el('button','Favorita','quiet');
      favorite.type = 'button';
      favorite.setAttribute('aria-pressed',String(Boolean(profile.favorites?.includes(key))));
      favorite.onclick = () => run(favorite,() => ctx.toggleFavorite(key));
      actions.append(favorite,editForm('Nome e posição',
        line('Nome da área','label','text','maxlength="60"') + line('Posição','position','number','min="1"'),
        'Salvar',{label:ctx.moduleLabels[key],position:position + 1},data =>
          ctx.configureModule(key,{label:data.label,index:Number(data.position) - 1})));
      row.append(actions);
    }
    areas.append(row);
  }
  const custom = editor(line('Nome da nova área','name','text','required maxlength="80"'),'Criar área',{},data => ctx.addArea(data.name));
  const volumes = profile.waterShortcuts ?? [];
  const waterFields = line('Meta diária de água (ml)','waterGoal','number','min="1" max="10000" step="1"') +
    [1,2,3].map(slot => line('Atalho ' + slot + ' (ml)','volume' + slot,'number','min="1" max="10000" step="1"')).join('');
  const water = editor(waterFields,'Salvar atalhos de água',{waterGoal:profile.waterGoal,
    volume1:volumes[0],volume2:volumes[1],volume3:volumes[2]},data =>
    ctx.setWaterShortcuts([data.volume1,data.volume2,data.volume3],data.waterGoal));
  const link = (route,label) => {
    const node = el('a',label,'home-shortcut');
    node.href = '#' + route;
    return node;
  };
  const signOut = el('button','Encerrar sessão','quiet');
  signOut.type = 'button';
  signOut.onclick = ctx.signOut;
  const importStatus = el('p',null,'muted');
  importStatus.setAttribute('role','status');
  const importPlan = settingGroup('Importar um planejamento anual','agenda',importStatus);
  let loadingImport = false;
  let loadedImport = false;
  importPlan.addEventListener('toggle',async () => {
    if (!importPlan.open || loadingImport || loadedImport) return;
    loadingImport = true;
    importStatus.textContent = 'Carregando o planejamento…';
    try {
      const existing = await planningImportView(ctx);
      importPlan.lastElementChild.replaceChildren(...[...existing.children].slice(1));
      loadedImport = true;
    } catch {
      importStatus.textContent = 'Não foi possível carregar. Feche e abra a seção para tentar novamente.';
    } finally {
      loadingImport = false;
    }
  });
  const panel = el('div',null,'settings-panel stack');
  const profileCard = profileIdentity(ctx);
  const identityGroup = settingGroup('Identidade pessoal','perfil',profileCard,identityForm);
  identityGroup.open = ctx.settingsSection === 'identidade';
  const person = profileCard.querySelector('.profile-identity');
  if (ctx.profile.nome_exibicao || profile.nickname || ctx.profile.foto_path) panel.append(person);
  panel.append(
    identityGroup,
    settingGroup('Aparência e paletas','personalizar',appearanceForm),
    settingGroup('Áreas da vida e favoritos','menu',
      el('p','As áreas ocultas guardam seus registros.','muted'),areas,
      settingGroup('Criar área personalizada','menu',custom)),
    settingGroup('Hábitos e hidratação','habitos',water),
    settingGroup('Minha Aurora','aurora',auroraForm,
      ...(ctx.enabledModules.includes('aurora-config') ? [link('aurora-config','Memória, acompanhamento e histórico')] : [])),
    settingGroup('Notificações','lembretes',
      el('p',ctx.pushKey ? 'Gerencie permissões e horários nos controles do dispositivo.' :
        'Lembretes disponíveis no aplicativo. Avisos com o aplicativo fechado não estão disponíveis nesta versão.','muted'),
      ...(ctx.enabledModules.includes('lembretes') ? [link('lembretes','Abrir lembretes')] : []),
      ...(ctx.enabledModules.includes('aurora-config') ? [link('aurora-config','Permissões e avisos da Aurora')] : [])),
    ...(ctx.enabledModules.includes('backup') ? [settingGroup('Privacidade e backup','backup',
      link('backup','Cópias, restauração e exportação'))] : []),
    importPlan,settingGroup('Minha conta','perfil',signOut),
  );
  return panel;
}

function settingGroup(title,symbol,...children) {
  const detail = el('details',null,'settings-group');
  const summary = el('summary');
  summary.append(icon(symbol),el('span',title));
  const content = el('div',null,'settings-group-body');
  content.append(...children);
  detail.append(summary,content);
  return detail;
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
