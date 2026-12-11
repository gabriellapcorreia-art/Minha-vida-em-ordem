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

export function mount(db, options = productDefaults, { plannerStorage } = {}) {
  const product = configureProduct(options);
  const byId = id => document.getElementById(id);
  const status = byId('status');
  const login = byId('login');
  const loginForm = byId('login-form');
  const workspace = byId('workspace');
  const account = byId('account');
  const view = byId('view');
  const routes = new Map([...modules].filter(([key, module]) => product.enabledModules.includes(key) && (!module.isolated || plannerStorage)));
  const navigation = byId('navigation');
  for (const [key, { label }] of routes) {
    const link = el('a', label);
    link.href = '#' + key;
    navigation.append(link);
  }
  document.title = product.title;
  byId('brand-name').textContent = product.name;
  byId('login-title').textContent = product.name;
  byId('account-profile').hidden = !routes.has('perfil');
  let userId;
  let requestedUserId;
  let authVersion = 0;
  let renderVersion = 0;
  let store;
  let profile = defaults;
  let profileFailed = false;
  let selectedDate;
  let planner;
  let monitor;

  function say(message = '') {
    status.textContent = message;
  }

  function applyProfile() {
    document.documentElement.dataset.theme = profile.tema;
    byId('account-profile').textContent = profile.nome_exibicao || 'Meu perfil';
  }

  function reset() {
    renderVersion++;
    userId = undefined;
    store = undefined;
    planner = undefined;
    clearInterval(monitor);
    profile = defaults;
    profileFailed = false;
    selectedDate = undefined;
    account.hidden = true;
    workspace.hidden = true;
    byId('account-profile').textContent = 'Meu perfil';
    view.replaceChildren();
    applyProfile();
  }

  function expireSession() {
    authVersion++;
    requestedUserId = undefined;
    reset();
    loginForm.reset();
    login.hidden = false;
    say('Sessão encerrada. Entre novamente.');
    loginForm.elements.email.focus();
  }

  async function render(message, highlight, focusHeading = false) {
    if (!store) return;
    const activeStore = store;
    const version = ++renderVersion;
    const stillHere = () => store === activeStore && renderVersion === version;
    const requested = location.hash.slice(1);
    const route = routes.has(requested) ? requested : 'inicio';
    const { label, render: createView } = routes.get(route);
    const zone = profile.fuso_horario;
    const today = dayInZone(new Date(), zone);
    const heading = el('header', null, 'hero');
    const headingText = route === 'inicio' && profile.nome_exibicao ? 'Olá, ' + profile.nome_exibicao : label;
    const title = el('h1', headingText);
    title.tabIndex = -1;
    heading.append(title);
    if (route === 'inicio') {
      const day = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: zone }).format(new Date());
      heading.prepend(el('p', day));
    }
    for (const link of navigation.querySelectorAll('a')) {
      if (link.hash === '#' + route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const body = el('div', null, 'stack');
    body.setAttribute('aria-busy', 'true');
    body.append(el('p', 'Carregando…'));
    view.replaceChildren(heading, body);
    if (focusHeading) title.focus();
    say();
    const ctx = {
      store: activeStore, planner, profile, zone, today, date: selectedDate && selectedDate <= today ? selectedDate : today, highlight, enabledModules: [...routes.keys()],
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
      if (route === 'perfil' && profileFailed) {
        const rows = await activeStore.list('perfil');
        if (!stillHere()) return;
        profile = normalizeProfile(rows[0]);
        profileFailed = false;
        applyProfile();
        return render(message, highlight, focusHeading);
      }
      const result = await createView(ctx);
      if (!stillHere()) return;
      body.replaceChildren(...[result].flat());
      body.removeAttribute('aria-busy');
      if (message) say(message);
    } catch {
      if (!stillHere()) return;
      const retry = el('button', 'Tentar novamente', 'quiet');
      retry.onclick = () => void render();
      body.replaceChildren(el('p', 'Não foi possível carregar esta área.'), retry);
      body.removeAttribute('aria-busy');
      say(message);
    }
  }

  async function establish(version, expected) {
    try {
      const { data, error } = await db.auth.getUser();
      if (version !== authVersion) return;
      if (error || data.user?.id !== expected) throw new Error('Sessão inválida');
      const nextStore = createStore(db, expected, () => {
        if (store === nextStore || version === authVersion) expireSession();
      });
      try {
        const rows = await nextStore.list('perfil');
        if (version !== authVersion) return;
        profile = normalizeProfile(rows[0]);
      } catch {
        if (version !== authVersion) return;
        profileFailed = true;
      }
      store = nextStore;
      if (plannerStorage) {
        planner = createPlanner(plannerStorage, store.verifySession);
        const activePlanner = planner;
        const tick = () => {
          if (planner !== activePlanner || !routes.has('aurora-config')) return;
          void runAuroraCheck({ planner, store, zone: profile.fuso_horario, enabledModules: [...routes.keys()] }).catch(() => {});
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

  db.auth.onAuthStateChange((_event, session) => {
    const nextId = session?.user?.id;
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
    try {
      const { error } = await db.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch {
      say('Não foi possível sair. Tente novamente.');
    }
  });

  window.addEventListener('hashchange', () => void render(undefined, undefined, true));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && store) void store.verifySession().catch(() => {});
  });
}
