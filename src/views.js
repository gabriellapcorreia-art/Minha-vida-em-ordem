import { home } from './modules/inicio.js';
import { agenda } from './modules/agenda.js';
import { habits } from './modules/habitos.js';
import { shopping } from './modules/compras.js';
import { achievements } from './modules/conquistas.js';
import { notes } from './modules/notas.js';
import { aurora } from './modules/aurora.js';
import { profile } from './modules/perfil.js';

import { checklists } from './planner/checklists.js';
import { goals } from './planner/goals.js';
import { projects } from './planner/projects.js';
import { studies } from './planner/studies.js';
import { library } from './planner/library.js';

import { groups } from './life/catalog.js';
import { lifeView } from './life/views.js';

import { evolution } from './planner/evolution.js';
import { reminders } from './planner/reminders.js';

import { backupView } from './planner/backup-view.js';

import { auroraSettings } from './planner/aurora-settings.js';

import { personalization } from './planner/personalization.js';

export const modules = new Map([
  ['inicio', { label: 'Visão geral', render: home }],
  ['agenda', { label: 'Agenda', render: agenda }],
  ['habitos', { label: 'Hábitos', render: habits }],
  ['checklists', { label: 'Checklists', isolated: true, render: checklists }],
  ['metas', { label: 'Metas', isolated: true, render: goals }],
  ['projetos', { label: 'Projetos', isolated: true, render: projects }],
  ['estudos', { label: 'Estudos', isolated: true, render: studies }],
  ['biblioteca', { label: 'Biblioteca', isolated: true, render: library }],
  ...Object.entries(groups).map(([key, group]) => [key, { label: group.title, isolated: true, render: lifeView(key) }]),
  ['evolucao', { label: 'Evolução', isolated: true, render: evolution }],
  ['lembretes', { label: 'Lembretes', isolated: true, render: reminders }],
  ['personalizar', { label: 'Personalizar', isolated: true, render: personalization }],
  ['backup', { label: 'Backup', isolated: true, render: backupView }],
  ['compras', { label: 'Compras', render: shopping }],
  ['conquistas', { label: 'Pote das Conquistas', render: achievements }],
  ['notas', { label: 'Notas', render: notes }],
  ['aurora', { label: 'Aurora', render: aurora }],
  ['aurora-config', { label: 'Configurar Aurora', isolated: true, render: auroraSettings }],
  ['perfil', { label: 'Perfil', render: profile }],
]);
