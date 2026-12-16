import { el } from './ui.js';

const primary = [
  ['inicio','Início','⌂'], ['agenda','Agenda','▦'], ['aurora','Aurora','✦'], ['evolucao','Evolução',''],
];
const sections = [
  ['Minha organização','habitos checklists lembretes compras casa'],
  ['Minha evolução','metas projetos estudos biblioteca conquistas desejos viagens'],
  ['Meu bem-estar','saude fitness beleza pessoal espiritualidade'],
  ['Minha vida pessoal','financeiro filhos relacionamentos documentos personalizar perfil aurora-config backup notas'],
];
const iconByRoute = {
  habitos:'✓', checklists:'☷', lembretes:'◷', compras:'⊞', casa:'⌂', beleza:'✧',
  metas:'◎', projetos:'◇', estudos:'▤', biblioteca:'▥', conquistas:'✦', desejos:'♡', viagens:'»',
  financeiro:'$', filhos:'♡', saude:'+', fitness:'×', pessoal:'◇', espiritualidade:'✧',
  relacionamentos:'♡', documentos:'▤', personalizar:'◈', perfil:'◉', backup:'⇩',
};

function addIcon(node,symbol) {
  const icon = el('span',symbol,'app-icon');
  icon.setAttribute('aria-hidden','true');
  node.prepend(icon);
}

export function appNavigation(root) {
  const tabs = el('div',null,'tab-bar');
  const panel = el('div',null,'module-menu');
  panel.id = 'module-menu';
  panel.hidden = true;
  const menu = el('button','Menu','tab-menu');
  menu.type = 'button';
  menu.setAttribute('aria-controls',panel.id);
  addIcon(menu,'☷');
  function toggle(open, restoreFocus = false) {
    if (!open && restoreFocus) menu.focus({preventScroll:true});
    panel.hidden = !open;
    menu.setAttribute('aria-expanded',String(open));
    if (open) {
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
  function link(key,label,icon) {
    const node = el('a',label);
    node.href = '#' + key;
    addIcon(node,icon);
    node.addEventListener('click',() => toggle(false));
    return node;
  }
  return {
    rebuild(routes,favorites = []) {
      toggle(false);
      tabs.replaceChildren(...primary.filter(([key]) => routes.has(key))
        .map(([key,label,icon]) => link(key,key === 'inicio' && routes.get(key).label === 'Visão geral' ? label : routes.get(key).label,icon)),menu);
      const groups = new Map([['Favoritos',[]],...sections.map(([name]) => [name,[]])]);
      groups.set('Minhas áreas',[]);
      for (const [key,{label}] of routes) {
        if (primary.some(([route]) => route === key)) continue;
        const category = favorites.includes(key) ? 'Favoritos' : sections.find(([,keys]) => keys.split(' ').includes(key))?.[0] ?? 'Minhas áreas';
        groups.get(category).push(link(key,label,iconByRoute[key] ?? '◇'));
      }
      const field = el('input');
      field.type = 'search';
      field.setAttribute('aria-label','Pesquisar área');
      field.placeholder = 'Pesquisar área';
      const empty = el('p','Nenhuma área corresponde à pesquisa.','muted');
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
      panel.replaceChildren(el('h2','Meu Universo'),field,empty,...[...groups]
        .filter(([,items]) => items.length).map(([name,items]) => {
          const section = el('section',null,'menu-group');
          const grid = el('div',null,'menu-grid');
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
