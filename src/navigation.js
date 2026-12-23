import { icon } from './icons.js';
import { el } from './ui.js';

const primary = [
  ['inicio','Início'], ['agenda','Agenda'], ['aurora','Aurora'], ['evolucao','Evolução'],
];
const sections = [
  ['Minha organização','agenda habitos projetos metas checklists lembretes compras'],
  ['Meu bem-estar','saude fitness beleza pessoal'],
  ['Minha evolução','estudos biblioteca financeiro conquistas'],
  ['Minha vida pessoal','filhos casa espiritualidade viagens relacionamentos social desejos documentos notas'],
  ['Configurações','personalizar perfil aurora-config backup'],
];
function addIcon(node,key) {
  const graphic = el('span',null,'app-icon');
  graphic.append(icon(key));
  node.prepend(graphic);
}

export function appNavigation(root) {
  const tabs = el('div',null,'tab-bar');
  const panel = el('div',null,'module-menu');
  panel.id = 'module-menu';
  panel.setAttribute('role','region');
  panel.setAttribute('aria-labelledby','module-menu-title');
  panel.hidden = true;
  const menu = el('button','Menu','tab-menu');
  menu.type = 'button';
  menu.setAttribute('aria-controls',panel.id);
  addIcon(menu,'menu');
  let previous = 'inicio';
  let current;
  function closeMenu() {
    window.addEventListener('hashchange',() => menu.focus({preventScroll:true}),{once:true});
    location.hash = previous;
  }
  menu.onclick = () => {
    if (current === 'menu') closeMenu();
    else { previous = current || 'inicio'; location.hash = 'menu'; }
  };
  root.ownerDocument.addEventListener('keydown',event => {
    if (event.key === 'Escape' && current === 'menu') closeMenu();
  });
  root.replaceChildren(panel,tabs);
  function link(key,label) {
    const node = el('a',label);
    node.href = '#' + key;
    node.dataset.area = key;
    addIcon(node,key);
    return node;
  }
  return {
    page() { return panel; },
    rebuild(routes,favorites = [],customLabels = {}) {
      tabs.replaceChildren(...primary.filter(([key]) => routes.has(key))
        .map(([key,label]) => link(key,key === 'inicio' && routes.get(key).label === 'Visão geral' ? label : routes.get(key).label)),menu);
      const groups = new Map([['Favoritos',[]],...sections.map(([name]) => [name,[]])]);
      groups.set('Minhas áreas',[]);
      for (const [key,{label}] of routes) {
        if (primary.some(([route]) => route === key)) continue;
        const category = favorites.includes(key) ? 'Favoritos' : sections.find(([,keys]) => keys.split(' ').includes(key))?.[0] ?? 'Minhas áreas';
        const short = {beleza:'Beleza',pessoal:'Emocional',financeiro:'Finanças',casa:'Casa',viagens:'Viagens'};
        const item = link(key,key === 'personalizar' ? 'Personalizar minhas áreas' : customLabels[key] ? label : short[key] ?? label);
        item.dataset.searchLabel = label;
        item.title = item.textContent;
        item.lastChild.replaceWith(el('span',item.title,'menu-label'));
        groups.get(category).push(item);
      }
      const field = el('input');
      field.type = 'search';
      field.setAttribute('aria-label','Pesquisar área');
      field.placeholder = 'Encontrar uma área…';
      const search = el('div',null,'menu-search');
      search.append(icon('buscar'),field);
      const empty = el('div',null,'menu-empty');
      empty.append(icon('buscar'),el('p','Nenhuma área corresponde à pesquisa.'));
      const clear = el('button','Limpar busca','quiet');
      clear.type = 'button';
      clear.onclick = () => { field.value = ''; field.dispatchEvent(new Event('input')); field.focus(); };
      empty.append(clear);
      empty.hidden = true;
      field.oninput = () => {
        const search = field.value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
        let matched = 0;
        for (const category of panel.querySelectorAll('.menu-group')) {
          const links = [...category.querySelectorAll('a')];
          for (const link of links) {
            link.hidden = !(link.textContent + ' ' + link.dataset.searchLabel).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().includes(search);
            if (!link.hidden) matched++;
          }
          category.hidden = links.every(link => link.hidden);
        }
        empty.hidden = matched > 0;
      };
      const heading = el('header',null,'menu-heading');
      const title = el('h2','Meu Universo');
      title.id = 'module-menu-title';
      const close = el('button',null,'quiet menu-close');
      close.type = 'button';
      close.setAttribute('aria-label','Fechar menu');
      close.append(icon('fechar'));
      close.onclick = closeMenu;
      heading.append(title,close);
      panel.replaceChildren(heading,search,empty,...[...groups]
        .filter(([,items]) => items.length).map(([name,items]) => {
          const section = el('section',null,'menu-group');
          const grid = el('div',null,'menu-grid');
          if (name === 'Configurações') section.classList.add('menu-settings');
          if (name === 'Favoritos') {
            section.classList.add('menu-favorites');
            for (const item of items) {
              const star = icon('favorito');
              star.classList.add('favorite-mark');
              item.append(star);
            }
          }
          grid.append(...items);
          section.append(el('h3',name),grid);
          return section;
        }));
    },
    select(route) {
      if (route === 'menu' && current !== route) {
        const search = panel.querySelector('input');
        search.value = '';
        search.dispatchEvent(new Event('input'));
      }
      current = route;
      panel.hidden = route !== 'menu';
      if (panel.hidden && panel.parentNode !== root) root.prepend(panel);
      menu.setAttribute('aria-expanded',String(route === 'menu'));
      if (route === 'menu') menu.setAttribute('aria-current','page');
      else menu.removeAttribute('aria-current');
      for (const node of root.querySelectorAll('a')) {
        if (node.hash === '#' + route) node.setAttribute('aria-current','page');
        else node.removeAttribute('aria-current');
      }
      menu.classList.toggle('module-active',route === 'menu' || Boolean(panel.querySelector('[aria-current]')));
    },
  };
}
