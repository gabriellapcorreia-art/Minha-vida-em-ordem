import { planningContext } from './planner/planning-context.js';
import { testAccessEnabled, testAccessPanel } from './test-access.js';
import { icon } from './icons.js';
import { appNavigation } from './navigation.js';
import { removeOfflineVault, revokeOfflineVaultForAccount } from './planner/offline-vault.js';
import { UserError } from './errors.js';
import { fixedRoutes, neutral, palettes, personalRoutes, styles, themes, activity } from './planner/experience.js';
import { customAreaView } from './planner/custom-areas.js';
import { runAuroraCheck } from './planner/aurora-monitor.js';
import { createPlanner } from './planner/store.js';
import { createStore } from './store.js';
import { dayInZone, defaultZone } from './domain.js';
import { el, run } from './ui.js';
import { modules } from './views.js';
import { productDefaults, configureProduct } from './product.js';

const defaults = { nome_exibicao: '', tema: 'automatico', fuso_horario: defaultZone };

function normalizeProfile(row) {
  const value = { ...defaults, ...row };
  try {
    dayInZone(new Date(), value.fuso_horario);
  } catch {
    value.fuso_horario = defaultZone;
  }
  return value;
}

export function mount(db, options = productDefaults, { plannerStorage, plannerRepository, onboarding = false, pushKey, testAccess = false, welcome = false, passwordRecovery = false, recoveryLanding = false } = {}) {
  const product = configureProduct(options);
  const byId = id => document.getElementById(id);
  const status = byId('status');
  const login = byId('login');
  const loginForm = byId('login-form');
  const welcomeArt = login.querySelector('.login-art');
  const welcomeAction = welcomeArt.querySelector('.button-link');
  const accessContent = login.querySelector('.login-content');
  const welcomeBack = byId('access-back');
  function showWelcome(show) {
    if (!welcome) return;
    welcomeArt.hidden = !show;
    accessContent.hidden = show;
    welcomeBack.hidden = show;
    login.classList.toggle('access-screen',true);
    login.setAttribute('aria-labelledby',show ? 'login-title' : 'access-heading');
  }
  showWelcome(welcome);
  welcomeAction.onclick = event => {
    event.preventDefault();
    showWelcome(false);
    loginForm.elements.email.focus();
  };
  welcomeBack.onclick = () => {
    access?.reset();
    showWelcome(true);
    welcomeAction.focus();
  };
  const workspace = byId('workspace');
  const account = byId('account');
  const sessionSettings = byId('session-settings');
  sessionSettings.querySelector('summary').append(icon('perfil'));
  const view = byId('view');
  const available = new Map([...modules].filter(([key, module]) => product.enabledModules.includes(key) && (!module.isolated || plannerStorage || plannerRepository)));
  const appNav = appNavigation(byId('navigation'));
  const conversation = [];
  let routes = available;
  let personal = { ...neutral, assistant: onboarding ? neutral.assistant : 'Aurora' };
  let custom = new Map();
  let labels = {};
  let setupRequired = false;

  function rebuildNavigation() {
    routes = personalRoutes(available, personal, custom, labels);
    appNav.rebuild(routes,personal.favorites ?? [],labels);
    byId('account-profile').hidden = !routes.has('perfil');
  }
  rebuildNavigation();
  document.title = product.title;
  byId('brand-name').textContent = product.name;
  byId('account-profile').hidden = !routes.has('perfil');
  let userId;
  let requestedUserId;
  let authVersion = 0;
  let renderVersion = 0;
  let store;
  let profile = defaults;
  let profileFailed = false;
  let selectedDate;
  let previewDate;
  let goalYear;
  let planner;
  let monitor;

  function say(message = '') {
    status.textContent = message;
  }

  function applyProfile() {
    document.documentElement.dataset.theme = personal.configured ? personal.theme : profile.tema;
    document.documentElement.dataset.palette = store && !setupRequired ? personal.palette : 'rose';
    byId('account-profile').textContent = personal.nickname || profile.nome_exibicao || 'Meu perfil';
    byId('account-profile').href = personal.configured && routes.has('personalizar') ? '#personalizar/identidade' : '#perfil';
  }

  function reset() {
    renderVersion++;
    userId = undefined;
    store = undefined;
    planner = undefined;
    personal = { ...neutral, assistant: onboarding ? neutral.assistant : 'Aurora' };
    labels = {};
    custom = new Map();
    setupRequired = false;
    rebuildNavigation();
    clearInterval(monitor);
    profile = defaults;
    profileFailed = false;
    selectedDate = undefined;
    previewDate = undefined;
    goalYear = undefined;
    account.hidden = true;
    workspace.hidden = true;
    document.body.classList.remove('reference-active','first-onboarding');
    byId('navigation').hidden = false;
    sessionSettings.open = true;
    conversation.length = 0;
    byId('account-profile').textContent = 'Meu perfil';
    view.replaceChildren();
    delete view.dataset.route;
    applyProfile();
  }

  function expireSession() {
    authVersion++;
    requestedUserId = undefined;
    reset();
    loginForm.reset();
    login.hidden = false;
    showWelcome(false);
    say('Sessão encerrada. Entre novamente.');
    loginForm.elements.email.focus();
  }

  async function render(message, highlight, focusHeading = false) {
    if (!store) return;
    const activeStore = store;
    const version = ++renderVersion;
    const stillHere = () => store === activeStore && renderVersion === version;
    const hash = location.hash.slice(1);
    const requested = setupRequired ? 'personalizar' : hash === 'antonella' ? 'filhos' : hash === 'conquistas/nova' ? 'conquistas' : hash === 'personalizar/identidade' ? 'personalizar' : hash;
    const route = requested === 'menu' || routes.has(requested) ? requested : 'inicio';
    const { label, render: createView } = route === 'menu' ? {label:'Meu universo',render:appNav.page} : routes.get(route);
    const zone = profile.fuso_horario;
    const realDate = dayInZone(new Date(), zone);
    const today = previewDate ?? realDate;
    const heading = el('header', null, 'hero');
    const displayName = personal.nickname || profile.nome_exibicao;
    const captions = {agenda:'Minha agenda',metas:'Metas e sonhos',evolucao:'Minha evolução',financeiro:'Minha vida financeira',saude:'Minha saúde',conquistas:'Pote das Conquistas',
      fitness:'Minha vida fitness',estudos:'Estudos e carreira',biblioteca:'Minha biblioteca',
      filhos:'Universo familiar',projetos:'Meus projetos',casa:'Meu lar, meu refúgio',
      espiritualidade:'Minha conexão interior',pessoal:'Um encontro comigo',social:'Pessoas que amo',
      viagens:'O mundo me espera',compras:'Minhas compras',documentos:'Meu cofre digital',personalizar:'Do meu jeito',backup:'Privacidade e backup','aurora-config':'Minha Aurora',
    };
    const headingText = route === 'inicio' && displayName ? 'Olá, ' + displayName : route === 'inicio' && personal.configured ? 'Seu dia' : route === 'habitos' ? 'Meus rituais' : labels[route] || captions[route] || label;
    const title = el('h1', headingText);
    title.tabIndex = -1;
    heading.append(title);
    const accountTrigger = sessionSettings.querySelector('summary');
    accountTrigger.textContent = route === 'inicio' && displayName
      ? displayName.trim().split(/\s+/).slice(0,2).map(part => [...part][0]).join('').toUpperCase() : '';
    accountTrigger.classList.toggle('has-initials',Boolean(accountTrigger.textContent));
    if (!accountTrigger.textContent) accountTrigger.append(icon('perfil'));
    if (route === 'inicio') {
      heading.classList.add('home-heading');
      const day = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: previewDate ? 'UTC' : zone })
        .format(previewDate ? new Date(previewDate + 'T12:00Z') : new Date());
      const hour = Number(new Intl.DateTimeFormat('pt-BR',{timeZone:zone,hour:'numeric',hourCycle:'h23'}).format(new Date()));
      const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
      if (displayName) title.textContent = greeting + ', ' + displayName + '!';
      heading.append(el('p',day.charAt(0).toUpperCase() + day.slice(1),'context-date'));
      if (routes.has('lembretes')) {
        const alerts = el('a',null,'context-alerts');
        alerts.href = '#lembretes';
        alerts.setAttribute('aria-label','Notificações e lembretes');
        alerts.append(icon('lembretes'));
        heading.append(alerts);
      }
    }
    const sectionIntro = {
      fitness:'Mais forte a cada dia, no meu ritmo.', beleza:'Um tempo reservado para mim.',
      estudos:'Aprender, praticar e acompanhar meus próximos passos.', biblioteca:'Um capítulo de cada vez.',
      filhos:'Rotina e memórias de quem eu cuido.', projetos:'Transformando ideias em realidade.',
      casa:'Um espaço de cuidado e tranquilidade.', espiritualidade:'Um espaço para minhas práticas e reflexões.',
      pessoal:'Meu espaço de autoconhecimento.', social:'Cultivando conexões que fazem sentido.',
      viagens:'Novos lugares, novas histórias.', compras:'Escolhas conscientes, no meu ritmo.',
      desejos:'Planeje o que vale a pena realizar.', documentos:'Meus documentos em um só lugar.',
      metas:'Construindo a vida que desejo viver.',
      evolucao:'Reconheça o quanto você já caminhou.',
      saude:'Cuidar de mim também é prioridade.',
      conquistas:'Guarde o que você quer lembrar.',
    };
    if (Object.hasOwn(sectionIntro,route)) heading.append(el('p',sectionIntro[route],'context-date'));
    if (route === 'habitos') heading.append(el('p','Pequenas escolhas, grandes mudanças.','context-date'));
    if (route === 'aurora') {
      heading.classList.add('assistant-heading');
      const symbol = el('span',null,'assistant-avatar');
      symbol.append(icon('aurora'));
      symbol.setAttribute('aria-hidden','true');
      heading.prepend(symbol);
      heading.append(el('p','Sua assistente pessoal','assistant-mode'));
    }
    appNav.select(route);
    const reference = ['inicio','aurora','habitos','checklists','agenda','metas','evolucao','conquistas','financeiro','saude','fitness','beleza','estudos','biblioteca','filhos','pessoal','espiritualidade','social','viagens','casa','desejos','documentos','perfil','projetos','compras','lembretes','aurora-config','backup','notas'].includes(route) || ['personalizar','menu'].includes(route) || custom.has(route);
    workspace.classList.toggle('reference-workspace',reference);
    document.body.classList.toggle('reference-active',reference);
    document.body.classList.toggle('first-onboarding',setupRequired);
    byId('navigation').hidden = setupRequired;
    if (!setupRequired && (route === 'inicio' || previewDate)) {
      const preview = el('details');
      preview.append(el('summary',previewDate ? 'Prévia de ' + previewDate.split('-').reverse().join('/') : 'Consultar uma data de 2027'));
      const label = el('label','Data da prévia');
      const date = el('input');
      date.type = 'date';
      date.value = previewDate ?? '2027-01-01';
      label.append(date);
      const consult = el('button','Consultar data');
      consult.onclick = () => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return;
        previewDate = date.value;
        selectedDate = date.value;
        return render();
      };
      preview.append(label,consult);
      if (previewDate) {
        preview.append(el('p','Consulta sem gravações. As atividades futuras ainda não contam como faltas.'));
        const exit = el('button','Voltar à data real');
        exit.onclick = () => {
          previewDate = undefined;
          selectedDate = undefined;
          return render();
        };
        heading.append(preview,exit);
      } else heading.append(preview);
    }
    const sameRoute = view.dataset.route === route;
    if (!sameRoute) sessionSettings.open = !reference;
    view.dataset.route = route;
    if (!sameRoute) window.scrollTo(0,0);
    workspace.classList.toggle('manual-v2',['inicio','aurora','agenda','habitos'].includes(route));
    const previousBody = sameRoute ? view.querySelector(':scope > .stack') : null;
    const body = previousBody ?? el('div', null, 'stack');
    body.setAttribute('aria-busy', 'true');
    if (previousBody) {
      body.inert = true;
      view.firstElementChild.replaceWith(heading);
    } else {
      const loading = el('div',null,'route-loading');
      loading.setAttribute('role','status');
      const label = el('span','Preparando esta área…','route-loading-label');
      const skeleton = el('div',null,'route-skeleton');
      skeleton.setAttribute('aria-hidden','true');
      skeleton.append(el('span'),el('span'),el('span'));
      loading.append(label,skeleton);
      body.append(loading);
      view.replaceChildren(heading,body);
    }
    if (focusHeading && keyboardNavigation) title.focus({preventScroll:true});
    say();
    const catalog = new Map([...available, ...custom].map(([key, item]) => [key, item.label]));
    const activePlanner = planner;
    const assertCurrent = () => {
      if (!activePlanner || planner !== activePlanner || store !== activeStore) throw new UserError('Sessão inválida.');
    };
    const saveExperience = async (fields, first = false) => {
      assertCurrent();
      const allowed = [...new Set(fields.enabled ?? [])].filter(key => catalog.has(key) && !fixedRoutes.includes(key));
      if (!Object.hasOwn(palettes, fields.palette) || !Object.hasOwn(themes, fields.theme) ||
          !Object.hasOwn(styles, fields.style) || !Object.hasOwn(activity, fields.proactivity)) throw new UserError('Confira as opções de personalização.');
      const previous = (await activePlanner.list('experience'))[0];
      const favorites = [...new Set(fields.favorites ?? previous?.favorites ?? [])].filter(key => allowed.includes(key));
      const agendaColors = fields.agendaColors ?? previous?.agendaColors ?? {};
      const waterShortcuts = fields.waterShortcuts ?? previous?.waterShortcuts ?? [];
      const result = await activePlanner.save('experience', { ...fields, enabled: allowed, favorites, agendaColors, waterShortcuts }, previous?.id, (row, tables) => {
        if (tables('experience').some(other => other.id !== row.id)) throw new UserError('As preferências mudaram em outra aba. Atualize.');
      });
      assertCurrent();
      personal = result;
      setupRequired = false;
      applyProfile();
      rebuildNavigation();
      if (first && available.has('aurora')) history.replaceState(null, '', '#aurora');
      await render(first ? 'Personalização salva. Configure sua primeira área com a assistente.' : 'Personalização salva.', undefined, true);
    };
    const configureModule = async (key, changes) => {
      assertCurrent();
      if (fixedRoutes.includes(key) || !catalog.has(key)) throw new UserError('Essa área não pode ser alterada.');
      const enabled = [...(personal.configured ? personal.enabled : [...catalog.keys()].filter(key => !fixedRoutes.includes(key)))];
      const index = enabled.indexOf(key);
      if (changes.enabled === false && index !== -1) enabled.splice(index, 1);
      if (changes.enabled === true && index === -1) enabled.push(key);
      if (changes.index !== undefined) {
        const old = enabled.indexOf(key);
        if (!Number.isInteger(changes.index) || changes.index < 0 || changes.index >= enabled.length || old < 0) {
          throw new UserError('Informe uma posição válida para uma área ativa.');
        }
        enabled.splice(old, 1);
        enabled.splice(changes.index, 0, key);
      }
      if (changes.label !== undefined) {
        const label = String(changes.label).trim().slice(0, 60);
        const stored = (await activePlanner.list('moduleLabels')).find(row => row.module === key);
        await activePlanner.save('moduleLabels', { module: key, label }, stored?.id);
        assertCurrent();
        labels = { ...labels, [key]: label };
      }
      await saveExperience({ ...personal, configured: true, enabled });
    };
    const addArea = async name => {
      assertCurrent();
      const title = String(name).trim().slice(0,80);
      if (!title) throw new UserError('Informe um nome para a área.');
      const row = await activePlanner.save('customAreas', { name: title }, undefined, (newRow, tables) => {
        if (tables('customAreas').some(other => other.name.toLowerCase() === newRow.name.toLowerCase())) throw new UserError('Já existe uma área com esse nome.');
      });
      assertCurrent();
      const key = 'area-' + row.id;
      custom.set(key, { label: row.name, render: customAreaView(row.id) });
      catalog.set(key, title);
      await configureModule(key, { enabled: true });
    };
    const readOnly = (source,allowed) => new Proxy(source,{get(target,key) {
      const value = Reflect.get(target,key);
      if (typeof value !== 'function' || allowed.includes(key)) return value;
      return () => { throw new UserError('Saia da prévia para alterar registros.'); };
    }});
    const ctx = {
      userId, pushKey, personal, settingsSection:hash === 'personalizar/identidade' ? 'identidade' : undefined, signOut: () => byId('logout').click(), conversation, openAchievementEditor: hash === 'conquistas/nova' && !highlight, moduleCatalog: catalog, moduleLabels: labels, saveExperience, configureModule: planner && configureModule, addArea,
      goalYear:goalYear ?? previewDate?.slice(0,4), goalYearChanged:year => { goalYear = year; return render(); },
      availableModules: [...available.keys()],
      previewDate, store: previewDate ? readOnly(activeStore,['list','workspaceDocumentUrl']) : activeStore,
      planner:previewDate && planner ? readOnly(planner,['list','signedAttachment']) : planner, profile, zone, today, date: selectedDate && selectedDate <= today ? selectedDate : today, highlight, enabledModules: [...routes.keys()],
      toggleFavorite: key => {
        const favorites = new Set(personal.favorites ?? []);
        if (favorites.has(key)) favorites.delete(key);
        else favorites.add(key);
        return saveExperience({...personal,favorites:[...favorites]});
      },
      setWaterShortcuts: (values,goal) => {
        const waterShortcuts = [...new Set(values.filter(value => value !== '').map(Number))];
        if (waterShortcuts.some(value => !Number.isInteger(value) || value < 1 || value > 10000)) throw new UserError('Use volumes inteiros entre 1 e 10.000 ml.');
        const waterGoal = goal ? Number(goal) : null;
        if (waterGoal !== null && (!Number.isInteger(waterGoal) || waterGoal < 1 || waterGoal > 10000)) throw new UserError('Informe uma meta inteira entre 1 e 10.000 ml.');
        return saveExperience({...personal,waterShortcuts,waterGoal});
      },
      setAgendaColor: (category,color) => {
        if (!personal.configured || !/^#[\da-f]{6}$/i.test(color) || !category || category.length > 80) throw new UserError('Confira a categoria e a cor.');
        return saveExperience({...personal,agendaColors:{...personal.agendaColors,[category]:color}});
      },
      planningRepairSaved: async () => {
        const [stored] = await activePlanner.list('experience');
        assertCurrent();
        if (stored) personal = {...personal,...stored};
        if (stillHere()) await render('Correção aplicada.',undefined,true);
      },
      clearNotice: () => { if (stillHere()) say(); },
      saved: (notice, id) => stillHere() && render(notice, id, true),
      dateChanged: day => {
        if (!stillHere()) return;
        selectedDate = day;
        return render(undefined, undefined, true);
      },
      profileSaved: value => {
        if (store !== activeStore) return;
        profile = normalizeProfile(value);
        applyProfile();
        if (stillHere()) return render('Perfil salvo.', undefined, true);
      },
    };
    try {
      if (['perfil','personalizar'].includes(route) && profileFailed) {
        const rows = await activeStore.list('perfil');
        if (!stillHere()) return;
        profile = normalizeProfile(rows[0]);
        profileFailed = false;
        applyProfile();
        return render(message, highlight, focusHeading);
      }
      const result = await createView(ctx);
      if (!stillHere()) return;
      const openSettings = new Set([...body.querySelectorAll(':is(.settings-group,.settings-area-actions)[open] > summary')]
        .map(summary => summary.textContent));
      const annual = planningContext(route, ctx);
      body.replaceChildren(...[result].flat(), ...(annual ? [annual] : []));
      if (previewDate) {
        for (const control of body.querySelectorAll('button,input,select,textarea,[contenteditable]')) {
          if (!control.dataset.previewControl) control.disabled = true;
        }
        for (const form of body.querySelectorAll('form')) form.addEventListener('submit',event => {
          event.preventDefault();
          event.stopImmediatePropagation();
        },true);
      }
      for (const group of body.querySelectorAll('details:is(.settings-group,.settings-area-actions)')) {
        if (openSettings.has(group.firstElementChild.textContent)) group.open = true;
      }
      body.inert = false;
      body.removeAttribute('aria-busy');
      if (message) say(message);
    } catch {
      if (!stillHere()) return;
      const retry = el('button', 'Tentar novamente', 'quiet');
      retry.onclick = () => void render();
      body.replaceChildren(el('p', 'Não foi possível carregar esta área.'), retry);
      body.inert = false;
      body.removeAttribute('aria-busy');
      say(message);
    }
  }

  async function readWorkspaceSettings(source) {
    return Promise.all([source.list('experience'), source.list('customAreas'), source.list('moduleLabels')]);
  }

  function applyWorkspaceSettings([preferences, areaRows, labelRows]) {
    const stored = preferences[0];
    personal = stored ? { ...neutral, ...stored, enabled: (stored.enabled ?? []).map(key => key === 'antonella' ? 'filhos' : key) }
      : { ...neutral, assistant: onboarding ? neutral.assistant : 'Aurora' };
    labels = Object.fromEntries(labelRows.map(row => [row.module, row.label]));
    custom = new Map(areaRows.map(row => ['area-' + row.id, { label: row.name, render: customAreaView(row.id) }]));
    setupRequired = onboarding && !personal.configured && available.has('personalizar');
    rebuildNavigation();
  }

  async function establish(version, expected) {
    try {
      const nextStore = createStore(db, expected, () => {
        if (store === nextStore || version === authVersion) expireSession();
      });
      const nextPlanner = plannerStorage || plannerRepository
        ? createPlanner(plannerStorage, nextStore.verifySession, globalThis.navigator?.locks, plannerRepository)
        : undefined;
      const verified = nextStore.verifySession();
      const [rows, settings] = await Promise.all([
        nextStore.list('perfil').catch(() => null),
        nextPlanner && readWorkspaceSettings(nextPlanner),
        verified,
      ]);
      if (version !== authVersion) return;
      profileFailed = rows === null;
      if (rows) profile = normalizeProfile(rows[0]);
      store = nextStore;
      planner = nextPlanner;
      if (planner) {
        const activePlanner = planner;
        applyWorkspaceSettings(settings);
        const tick = () => {
          if (plannerRepository || planner !== activePlanner || !available.has('aurora-config') || personal.configured && personal.proactivity === 'desligada') return;
          void runAuroraCheck({ planner, store, personal, zone: profile.fuso_horario, enabledModules: [...routes.keys()] }).catch(() => {});
        };
        tick();
        monitor = setInterval(tick, 5 * 60 * 1000);
      }
      userId = expected;
      login.hidden = true;
      account.hidden = false;
      workspace.hidden = false;
      applyProfile();
      await render();
    } catch {
      if (version !== authVersion) return;
      reset();
      requestedUserId = undefined;
      login.hidden = false;
      say('Não foi possível verificar a sessão. Entre novamente.');
    }
  }

  const localTestAccess = testAccessEnabled(testAccess,location);
  const access = localTestAccess || passwordRecovery
    ? testAccessPanel(db.auth,loginForm,say,{allowSignup:localTestAccess}) : null;
  let awaitingRecovery = Boolean(access && recoveryLanding);
  db.auth.onAuthStateChange((_event, session) => {
    const nextId = session?.user?.id;
    if (awaitingRecovery && _event === 'INITIAL_SESSION') {
      if (!nextId) {
        awaitingRecovery = false;
        if (new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery') {
          history.replaceState(history.state,'',location.pathname);
        }
        login.hidden = false;
        showWelcome(false);
        say('Este link de recuperação não está disponível. Solicite um novo.');
      }
      return;
    }
    if (_event === 'PASSWORD_RECOVERY') awaitingRecovery = false;
    if (_event === 'PASSWORD_RECOVERY' || access?.isRecovering(nextId)) {
      ++authVersion;
      reset();
      requestedUserId = undefined;
      login.hidden = false;
      if (access && nextId) { showWelcome(false); access.recover(nextId); }
      else setTimeout(() => void db.auth.signOut({scope:'local'}),0);
      return;
    }
    if (_event === 'SIGNED_OUT') { access?.reset(); showWelcome(false); }
    if (_event === 'SIGNED_OUT' || userId && nextId !== userId) removeOfflineVault(localStorage);
    if (nextId) void revokeOfflineVaultForAccount(localStorage,nextId).catch(() => {});
    if (nextId && (nextId === userId || nextId === requestedUserId)) return;
    const version = ++authVersion;
    reset();
    requestedUserId = nextId;
    loginForm.reset();
    if (!nextId) {
      login.hidden = false;
      say();
      return;
    }
    login.hidden = true;
    say('Verificando sua sessão…');
    setTimeout(() => void establish(version, nextId), 0);
  });

  loginForm.addEventListener('submit', event => {
    event.preventDefault();
    const button = loginForm.querySelector('button');
    const { email, password } = Object.fromEntries(new FormData(loginForm));
    void run(button, async () => {
      say('Entrando…');
      try {
        const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } catch {
        say('Não foi possível entrar. Confira seus dados e tente novamente.');
      } finally {
        loginForm.elements.password.value = '';
      }
    });
  });

  const logout = byId('logout');
  logout.onclick = () => run(logout, async () => {
    removeOfflineVault(localStorage);
    try {
      const { error } = await db.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch {
      say('Não foi possível sair. Tente novamente.');
    }
  });

  const refresh = byId('sync-workspace');
  refresh.hidden = !plannerRepository;
  let lastSyncedRevision;
  async function refreshWorkspace(message) {
    const active = store, source = planner;
    if (!active || !source) return;
    const [profiles, settings] = await Promise.all([active.list('perfil'), readWorkspaceSettings(source)]);
    if (active !== store || source !== planner) return;
    profile = normalizeProfile(profiles[0]);
    profileFailed = false;
    applyWorkspaceSettings(settings);
    applyProfile();
    await render(message);
  }
  refresh.onclick = () => run(refresh, () => refreshWorkspace('Dados sincronizados.'));
  if (plannerRepository) {
    let checking = false;
    const safeToRefresh = () => !document.hidden && navigator.onLine && !setupRequired &&
      (!location.hash || location.hash === '#inicio') && !view.contains(document.activeElement) &&
      ![...view.querySelectorAll('input')].some(input => input.value !== input.defaultValue) &&
      !view.querySelector('[data-command-confirmation]:not([hidden])');
    async function checkRevision() {
      if (checking || !store || !userId || !safeToRefresh()) return;
      const active = store, owner = userId;
      checking = true;
      try {
        const { revision } = await (plannerRepository.readRevision?.(owner) ?? plannerRepository.read(owner));
        if (active !== store || owner !== userId || !safeToRefresh()) return;
        if (lastSyncedRevision?.owner === owner && lastSyncedRevision.revision !== revision) {
          await refreshWorkspace('Alterações recebidas de outro dispositivo.');
        }
        lastSyncedRevision = { owner, revision };
      } catch {
        // A próxima verificação recupera falhas transitórias.
      } finally { checking = false; }
    }
    setInterval(() => void checkRevision(), 15000);
    document.addEventListener('visibilitychange', () => void checkRevision());
    window.addEventListener('offline', () => say('Sem conexão. Reconecte para sincronizar e gravar.'));
    window.addEventListener('online', () => {
      if (store) {
        say('Conexão restabelecida. Revise a fila privada antes de enviar rascunhos.');
        void checkRevision();
      }
    });
  }
  let keyboardNavigation = false;
  document.addEventListener('pointerdown',() => { keyboardNavigation = false; },true);
  document.addEventListener('keydown',() => { keyboardNavigation = true; },true);
  window.addEventListener('hashchange', () => void render(undefined, undefined, true));
  const viewport = window.visualViewport;
  if (viewport) {
    const fitComposer = () => document.documentElement.style.setProperty('--keyboard-offset',
      Math.max(0,window.innerHeight - viewport.height - viewport.offsetTop) + 'px');
    viewport.addEventListener('resize',fitComposer);
    viewport.addEventListener('scroll',fitComposer);
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && store) void store.verifySession().catch(() => {});
  });
}
