const paths = {
  inicio:'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
  agenda:'M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5',
  aurora:'M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10z',
  evolucao:'M4 20V4 M4 20h17 M8 16l4-4 3 2 5-7',
  menu:'M4 5h6v6H4z M14 5h6v6h-6z M4 15h6v5H4z M14 15h6v5h-6z',
  habitos:'M4 12l5 5L20 6', checklists:'M9 6h11 M9 12h11 M9 18h11 M4 6h1 M4 12h1 M4 18h1',
  agua:'M12 3c-3 5-7 8-7 12a7 7 0 0014 0c0-4-4-7-7-12z',
  enviar:'M12 20V4 M5 11l7-7 7 7',
  perfil:'M12 12a4 4 0 100-8 4 4 0 000 8z M4 21a8 8 0 0116 0',
  saude:'M12 5v14 M5 12h14', financeiro:'M3 6h18v13H3z M15 11h6 M16 15h1',
  estudos:'M3 5c5-2 8 0 9 2 1-2 4-4 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2z M12 7v14',
  metas:'M12 21a9 9 0 100-18 9 9 0 000 18z M12 16a4 4 0 100-8 4 4 0 000 8z',
  fitness:'M3 9v6 M21 9v6 M6 7v10 M18 7v10 M6 12h12',
  outros:'M4 12l8-8 8 8-8 8z',
};
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const graphic = document.createElementNS(ns,'svg');
  graphic.setAttribute('viewBox','0 0 24 24');
  graphic.setAttribute('aria-hidden','true');
  graphic.setAttribute('focusable','false');
  graphic.classList.add('reference-icon');
  const path = document.createElementNS(ns,'path');
  path.setAttribute('d',paths[name] ?? paths.outros);
  graphic.append(path);
  return graphic;
}
