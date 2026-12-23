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
  function toggle(open, restoreFocus = false) {
    if (!open && restoreFocus) menu.focus({preventScroll:true});
    panel.hidden = !open;
    menu.setAttribute('aria-expanded',String(open));
    if (open) {
      panel.scrollTop = 0;
      const field = panel.querySelector('input');
      field.value = '';
      field.dispatchEvent(new Event('input'));
      panel.querySelector('a')?.focus();
    }
  }
  menu.onclick = () => toggle(panel.hidden,!panel.hidden);
  root.addEventListener('keydown',event => {
    if (event.key === 'Escape' && !panel.hidden) toggle(false,true);
  });
  root.addEventListener('focusout',event => {
    if (event.relatedTarget && !root.contains(event.relatedTarget)) toggle(false);
  });
  root.replaceChildren(panel,tabs);
  function link(key,label) {
    const node = el('a',label);
    node.href = '#' + key;
    node.dataset.area = key;
    addIcon(node,key);
    node.addEventListener('click',() => toggle(false));
    return node;
  }
  return {
    rebuild(routes,favorites = []) {
      toggle(false);
      tabs.replaceChildren(...primary.filter(([key]) => routes.has(key))
        .map(([key,label]) => link(key,key === 'inicio' && routes.get(key).label === 'Visão geral' ? label : routes.get(key).label)),menu);
      const groups = new Map([['Favoritos',[]],...sections.map(([name]) => [name,[]])]);
      groups.set('Minhas áreas',[]);
      for (const [key,{label}] of routes) {
        if (primary.some(([route]) => route === key)) continue;
        const category = favorites.includes(key) ? 'Favoritos' : sections.find(([,keys]) => keys.split(' ').includes(key))?.[0] ?? 'Minhas áreas';
        groups.get(category).push(link(key,key === 'personalizar' ? 'Personalizar minhas áreas' : label));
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
            link.hidden = !link.textContent.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().includes(search);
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
      close.onclick = () => toggle(false,true);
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
      toggle(false);
      for (const node of root.querySelectorAll('a')) {
        if (node.hash === '#' + route) node.setAttribute('aria-current','page');
        else node.removeAttribute('aria-current');
      }
      menu.classList.toggle('module-active',Boolean(panel.querySelector('[aria-current]')));
    },
  };
}
