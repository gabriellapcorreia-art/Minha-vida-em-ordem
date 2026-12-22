const paths = {
  adicionar:'M12 5v14M5 12h14', favorito:'m12 3 2.8 5.9 6.4.8-4.7 4.6 1.2 6.3-5.7-3.1-5.7 3.1 1.2-6.3-4.7-4.6 6.4-.8z',
  olho:"M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  buscar:'M15 15l5 5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0', anterior:'M15 5l-7 7 7 7', proximo:'M9 5l7 7-7 7',
  conquista:'M8 3h8l1 3h2v13c0 1-1 2-2 2H7c-1 0-2-1-2-2V6h2z M5 6h14 M12 9l1 3 3 1-3 1-1 3-1-3-3-1 3-1z',
  inicio:'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
  agenda:'M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5',
  aurora:'M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10z',
  evolucao:'M4 20V4 M4 20h17 M8 16l4-4 3 2 5-7',
  menu:'M4 5h6v6H4z M14 5h6v6h-6z M4 15h6v5H4z M14 15h6v5h-6z',
  habitos:'M4 12l5 5L20 6', checklists:'M9 6h11 M9 12h11 M9 18h11 M4 6h1 M4 12h1 M4 18h1',
  agua:'M12 3c-3 5-7 8-7 12a7 7 0 0014 0c0-4-4-7-7-12z',
  enviar:'M12 20V4 M5 11l7-7 7 7',
  microfone:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M9 22h6',
  fechar:'M6 6l12 12M18 6L6 18',
  personalizar:'M4 7h16 M4 17h16 M9 4v6 M15 14v6',
  perfil:'M12 12a4 4 0 100-8 4 4 0 000 8z M4 21a8 8 0 0116 0',
  saude:'M12 5v14 M5 12h14', financeiro:'M3 6h18v13H3z M15 11h6 M16 15h1',
  estudos:'M3 5c5-2 8 0 9 2 1-2 4-4 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2z M12 7v14',
  metas:'M12 21a9 9 0 100-18 9 9 0 000 18z M12 16a4 4 0 100-8 4 4 0 000 8z',
  fitness:'M3 9v6 M21 9v6 M6 7v10 M18 7v10 M6 12h12',
  lembretes:'M5 17h14l-2-3V9a5 5 0 00-10 0v5z M10 21h4',
  projetos:'M3 6h7l2 3h9v11H3z', biblioteca:'M4 4h4v16H4z M10 4h4v16h-4z M16 5l3-1 3 15-3 1z',
  compras:'M5 8h14l2 13H3z M9 10V6a3 3 0 016 0v4',
  filhos:'M12 20s-8-5-8-11a4 4 0 018-1 4 4 0 018 1c0 6-8 11-8 11z',
  beleza:'M12 3v18 M3 12h18 M6 6l12 12 M18 6L6 18', casa:'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
  documentos:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',
  conquistas:'M6 4h12v5a6 6 0 01-12 0z M12 15v5 M8 20h8 M6 6H3v2a4 4 0 004 4 M18 6h3v2a4 4 0 01-4 4',
  pessoal:'M4 4h13v16H4z M7 8h7 M7 12h7 M7 16h4 M19 8h2v12h-2',
  espiritualidade:'M3 17c2-5 5-7 9-7s7 2 9 7c-5 3-13 3-18 0z M12 5V3 M6 7L4 5 M18 7l2-2',
  relacionamentos:'M12 20 4.5 12.5a4.5 4.5 0 0 1 6.4-6.4L12 7.2l1.1-1.1a4.5 4.5 0 0 1 6.4 6.4Z',
  social:'M8 10a3 3 0 100-6 3 3 0 000 6z M17 11a3 3 0 100-6 3 3 0 000 6z M2 20v-2a6 6 0 0112 0v2 M16 14a5 5 0 016 5v1',
  viagens:'M5 8h14v12H5z M9 8V5h6v3 M9 12v4 M15 12v4',
  desejos:'M12 3l2.7 5.7 6.3.8-4.6 4.4 1.1 6.1-5.5-3-5.5 3 1.1-6.1L3 9.5l6.3-.8z',
  backup:'M4 15v5h16v-5 M12 3v12 M7 10l5 5 5-5',
  notas:'M5 4h14v11l-5 5H5z M14 20v-5h5 M8 8h7 M8 11h6',
  'aurora-config':'M4 6h16 M4 12h16 M4 18h16 M8 4v4 M15 10v4 M10 16v4',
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
