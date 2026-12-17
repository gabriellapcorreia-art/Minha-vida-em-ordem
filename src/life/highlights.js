import { icon } from '../icons.js';
import { card, el } from '../ui.js';

export function localDay(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value ?? '')) return value;
  return value.split('-').reverse().join('/');
}

export function editorialCard(title, symbol, ...content) {
  const result = card(title,...content);
  result.classList.add('life-feature');
  const mark = el('span',null,'life-feature-icon');
  mark.append(icon(symbol));
  result.prepend(mark);
  return result;
}

export function statTiles(items) {
  const result = el('dl',null,'life-stats');
  for (const [label,value] of items) {
    const tile = el('div');
    tile.append(el('dt',label),el('dd',String(value)));
    result.append(tile);
  }
  return result;
}

const present = rows => rows.filter(row => !row.archived && !['arquivado','arquivada','cancelado'].includes(row.status ?? row.state));
const upcoming = (rows,today) => present(rows).filter(row => row.date >= today && row.status === 'previsto')
  .sort((a,b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''))[0];

function dateFeature(row,empty) {
  if (!row) return el('p',empty,'muted');
  const detail = el('div',null,'life-date-feature');
  detail.append(el('time',localDay(row.date)),el('strong',row.name));
  detail.querySelector('time').dateTime = row.date;
  if (row.time) detail.append(el('small',row.time));
  return detail;
}

export function lifeHighlight(group,data,today,ctx,canonical,openFamilyMember) {
  if (group === 'saude') return editorialCard('Carteira de saúde','saude',
    dateFeature(upcoming(data.atendimentos,today),'Organize consultas e retornos e acompanhe seus registros privados.'),
    statTiles([['Atendimentos',present(data.atendimentos).length],['Orientações registradas',present(data.tratamentos).length]]));
  if (group === 'fitness') {
    const start = new Date(today + 'T12:00Z');
    start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
    const days = el('ol',null,'training-week');
    let count = 0;
    for (const label of ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom']) {
      const date = start.toISOString().slice(0,10);
      const workouts = data.treinos.filter(row => row.date === date && !row.archived);
      const status = workouts.some(row => row.status === 'realizado') ? 'Realizado'
        : workouts.some(row => row.status === 'previsto') ? 'Planejado'
        : workouts.some(row => row.status === 'cancelado') ? 'Cancelado' : 'Sem registro';
      if (status === 'Realizado') count++;
      const day = el('li',label);
      day.dataset.state = status;
      day.setAttribute('aria-label',label + ', ' + localDay(date) + ': ' + status);
      days.append(day);
      start.setUTCDate(start.getUTCDate()+1);
    }
    return editorialCard('Minha semana de treino','fitness',el('p', count ? count + (count === 1 ? ' dia com treino realizado' : ' dias com treino realizado') : 'Registre um treino para acompanhar sua frequência.'),days,
      el('small','Dias destacados mostram treinos realizados. O contorno indica treino planejado.'));
  }
  if (group === 'filhos') {
    const members = present(data.dependentes);
    const roster = el('ul',null,'family-roster');
    for (const member of members) {
      const node = el('li');
      const avatar = el('span',[...member.name.trim()][0]?.toLocaleUpperCase('pt-BR') || '','family-initial');
      avatar.setAttribute('aria-hidden','true');
      const cover = privateCover(ctx,canonical.get(member.photo),'Foto de ' + member.name);
      const open = el('button',null,'quiet family-open');
      open.type = 'button';
      open.setAttribute('aria-label','Abrir espaço de ' + member.name);
      open.onclick = () => openFamilyMember('dependentes:' + member.id);
      open.append(cover ?? avatar,el('strong',member.name),el('small',[member.relation,ageOn(member.birthday,today)].filter(Boolean).join(' · ') || 'Espaço individual'));
      node.append(open);
      roster.append(node);
    }
    const adventures = el('details',null,'family-adventures');
    const albums = el('ul',null,'family-album');
    for (const row of present(data.familia).filter(row => ['memoria','conexao','passeio','tradicao','conquista'].includes(row.type))
      .sort((a,b) => (b.date ?? '').localeCompare(a.date ?? ''))) {
      const entry = el('li');
      const cover = privateCover(ctx,canonical.get(row.photo),'Memória de ' + row.name);
      if (cover) entry.append(cover);
      entry.append(el('strong',row.name),el('small',[canonical.get(row.child)?.name,localDay(row.date)].filter(Boolean).join(' · ')));
      albums.append(entry);
    }
    adventures.append(el('summary','Potinho de Aventuras'),albums.childElementCount ? albums :
      el('p','As memórias, passeios e momentos de conexão registrados na rotina aparecem aqui.'));
    return editorialCard('Universo da família','filhos',members.length ? roster : el('p','Crie um espaço individual para acompanhar a rotina de cada pessoa.','muted'),
      dateFeature(upcoming(data.familia,today),'Nenhum compromisso familiar previsto.'),adventures);
  }
  if (group === 'pessoal') return editorialCard('Um encontro comigo','pessoal',
    el('p',data.diario.some(row => !row.archived && row.date === today) ? 'Você já reservou um momento para si hoje.' : 'Reserve um momento para registrar como você está se sentindo.'));
  if (group === 'espiritualidade') return editorialCard('Minha conexão interior','espiritualidade',
    dateFeature(upcoming(data.espiritual,today),'Organize suas práticas e reflexões no seu ritmo.'));
  if (group === 'social') return editorialCard('Pessoas que amo','relacionamentos',
    el('p',present(data.social).length ? 'Encontre suas datas especiais e memórias reunidas abaixo.' : 'Guarde uma data, uma história ou um próximo encontro.'));
  if (group === 'casa') return editorialCard('Meu lar, meu refúgio','casa',
    statTiles([['Ambientes',present(data.ambientes).length],['Tarefas previstas',present(data.tarefasdomesticas).filter(row => row.status === 'previsto').length]]));
  if (group === 'desejos') return editorialCard('Minha lista de desejos','desejos',
    statTiles([['Desejados',data.desejos.filter(row => !row.archived && row.state === 'desejado').length],['Planejados',data.desejos.filter(row => !row.archived && row.state === 'planejado').length]]));
  return null;
}

export function privateCover(ctx, document, description) {
  if (!document || document.archived) return null;
  const authorizedPath = ctx.planner.canRestoreLegacy && /\.(?:jpg|png)$/i.test(document.attachment ?? '');
  if (!document.image && !authorizedPath) return null;
  const image = el('img',null,'private-cover');
  image.alt = description;
  image.loading = 'lazy';
  image.referrerPolicy = 'no-referrer';
  if (document.image) image.src = document.image;
  else void ctx.store.workspaceDocumentUrl(document.attachment).then(url => {
    if (image.isConnected && url) image.src = url;
  }).catch(() => {});
  return image;
}

export function ageOn(birthday,today) {
  if (!birthday || birthday > today) return '';
  const years = Number(today.slice(0,4)) - Number(birthday.slice(0,4)) -
    Number(today.slice(5) < birthday.slice(5));
  return years + (years === 1 ? ' ano' : ' anos');
}
