import { editorialCard, localDay, statTiles } from '../life/highlights.js';
import { actionCard } from '../ui.js';
import { studyWeekView } from './study-week.js';
import { assessmentView } from './study-assessments.js';
import { careerView } from './career.js';
import { UserError } from '../errors.js';
import { number, studyKinds } from './rules.js';
import { card, el, list, line, area, select, options, editor, editForm, entry, required } from './fields.js';

export function studyMetrics(data) {
  const int = value => number(value === '' ? 0 : value, { integer: true });
  const questions = int(data.questions);
  const correct = int(data.correct);
  const wrong = int(data.wrong);
  if (correct + wrong > questions) throw new UserError('Acertos e erros não podem superar o total de questões.');
  const score = data.score === '' ? null : number(data.score);
  const maximum = data.maximum === '' ? null : number(data.maximum, { min: .01 });
  if ((score === null) !== (maximum === null) || score > maximum) {
    throw new UserError('Informe a pontuação obtida e o máximo, com valor obtido dentro do limite.');
  }
  return { minutes: number(data.minutes, { min: 1, integer: true }), questions, correct, wrong, score, maximum };
}

export async function studies(ctx) {
  const { planner, today, saved } = ctx;
  const [courses, subjects, topics, sessions, reviews] = await Promise.all([
    planner.list('courses'), planner.list('subjects'), planner.list('topics'), planner.list('sessions'), planner.list('reminders'),
  ]);
  const progressStates = { novo: 'Novo', revisado: 'Revisado', pendente: 'Pendente', dificuldade: 'Com dificuldade', concluido: 'Concluído', aberto: 'Em estudo' };
  const goalRows = ctx.enabledModules.includes('metas') ? await planner.list('goals') : [];
  const courseName = id => courses.find(course => course.id === id)?.name ?? '';
  const subjectLabel = subject => [courseName(subject.course), subject.name].join(' / ');
  const topicLabel = topic => {
    const subject = subjects.find(row => row.id === topic.subject);
    return [subject && subjectLabel(subject), topic.name].filter(Boolean).join(' / ');
  };
  const subjectOptions = new Map(subjects.map(row => [row.id, subjectLabel(row)]));
  const topicOptions = new Map(topics.map(row => [row.id, topicLabel(row)]));
  const fields = (label, other = '') => line(label, 'name', 'text', 'required maxlength="150"') + other;
  const sessionFields = select('Assunto', 'topic', topicOptions) + select('Tipo de estudo', 'kind', studyKinds) +
    line('Data da sessão', 'day', 'date', 'required max="' + today + '"') +
    line('Minutos estudados', 'minutes', 'number', 'required min="1"') +
    line('Questões', 'questions', 'number', 'min="0"') + line('Acertos', 'correct', 'number', 'min="0"') +
    line('Erros', 'wrong', 'number', 'min="0"') + line('Avaliação', 'assessment', 'text', 'maxlength="120"') +
    line('Pontos obtidos', 'score', 'number', 'min="0" step="any"') + line('Pontos possíveis', 'maximum', 'number', 'min="0.01" step="any"') +
    line('Prazo associado', 'deadline', 'date') + area('Observações', 'note');
  async function saveSession(data, row) {
    if (!topicOptions.has(data.topic) || data.day > today) throw new UserError('Confira o assunto e a data da sessão.');
    await planner.save('sessions', { ...data, ...studyMetrics(data) }, row?.id);
    await saved('Sessão de estudo salva.');
  }
  async function addTo(kind, data, message) {
    await planner.save(kind, { ...data, name: required(data.name) });
    await saved(message);
  }
  const editStructure = (kind, row, label, parentField) => editForm('Editar ' + label.toLowerCase(),
    fields('Nome de ' + label.toLowerCase(), '<label><input type="checkbox" name="archived"> Arquivar sem remover histórico</label>'),
    'Salvar ' + label.toLowerCase(), row, async data => {
      await planner.save(kind, { name: required(data.name), archived: Boolean(data.archived) }, row.id, (candidate, rows) => {
        if (rows(kind).some(item => item.id !== candidate.id && item.name.localeCompare(candidate.name, 'pt-BR', { sensitivity: 'base' }) === 0 &&
            (!parentField || item[parentField] === candidate[parentField]))) throw new UserError('Já existe um título igual nessa origem.');
      });
      await saved('Estrutura de estudos atualizada.');
    });
  const [careers, week] = await Promise.all([careerView(ctx), studyWeekView(ctx, topics, reviews)]);
  const [assessments, audit] = await Promise.all([planner.list('studyAssessments'), planner.list('auroraHistory')]);
  const studyDays = new Set(sessions.map(row => row.day));
  const declaredMisses = [...new Set(audit.filter(row => row.action === 'study_day_missed' && row.effective <= today &&
    !studyDays.has(row.effective)).map(row => row.effective))].sort().reverse();
  const recorded = sessions.filter(row => row.day && row.day <= today && row.day.startsWith(today.slice(0,7)));
  const totals = recorded.reduce((sum,row) => ({
    minutes:sum.minutes + (Number(row.minutes) || 0),questions:sum.questions + (Number(row.questions) || 0),
    correct:sum.correct + (Number(row.correct) || 0),wrong:sum.wrong + (Number(row.wrong) || 0),
  }),{minutes:0,questions:0,correct:0,wrong:0});
  const duration = totals.minutes < 60 ? totals.minutes + ' min' :
    Math.floor(totals.minutes / 60) + ' h' + (totals.minutes % 60 ? ' ' + totals.minutes % 60 + ' min' : '');
  const overview = editorialCard('Meu crescimento','estudos',recorded.length ? statTiles([
    ['Tempo de estudo no mês',duration],['Questões registradas',totals.questions],
    ['Assuntos concluídos',topics.filter(row => row.done && !row.archived).length],
  ]) : el('p','Sua primeira sessão de estudo vai aparecer aqui.','muted'));
  overview.classList.add('study-editorial');
  if (totals.correct + totals.wrong) {
    const scored = totals.correct + totals.wrong;
    const meter = el('meter');
    meter.max = scored;
    meter.value = totals.correct;
    meter.setAttribute('aria-label','Questões com resposta corrigida: acertos');
    overview.append(el('p',totals.correct + ' de ' + scored + ' questões corrigidas foram acertos.'),meter);
  }
  const upcoming = assessments.filter(row => row.day >= today && row.state === 'prevista')
    .sort((a,b) => a.day.localeCompare(b.day)).slice(0,3);
  if (upcoming.length) overview.append(el('h3','Próximas avaliações'),list(upcoming,'',row => {
    const item = entry(row.name);
    item.append(el('p',localDay(row.day)));
    return item;
  }));
  const shortcuts = el('div',null,'life-jumps');
  for (const [label,target] of [['Estudos','Organização de estudos'],['Carreira','Formação e carreira']]) {
    const button = el('button',label,'quiet');
    button.type = 'button';
    button.onclick = () => {
      const heading = [...overview.parentElement.querySelectorAll('h2')].find(item => item.textContent === target);
      if (!heading) return;
      heading.tabIndex = -1;
      heading.focus();
    };
    shortcuts.append(button);
  }
  shortcuts.classList.add('study-section-links');
  return [overview,shortcuts,card('Organização de estudos', list(courses, 'Cadastre um curso para começar.', course => {
    const node = entry(course.name);
    if (course.archived) node.append(el('p', 'Curso arquivado · histórico preservado.'));
    node.append(editStructure('courses', course, 'Curso'));
    const courseSubjects = subjects.filter(subject => subject.course === course.id);
    const ids = new Set(courseSubjects.map(row => row.id));
    const allTopics = topics.filter(topic => ids.has(topic.subject));
    const completed = allTopics.filter(topic => topic.done).length;
    const progress = el('progress');
    progress.max = allTopics.length || 1;
    progress.value = completed;
    progress.setAttribute('aria-label','Progresso em ' + course.name);
    node.append(el('p', allTopics.length ? completed + ' de ' + allTopics.length + ' itens concluídos' : 'Adicione a primeira disciplina.'),
      ...(allTopics.length ? [progress] : []),
      list(courseSubjects, 'Sem disciplinas.', subject => {
        const li = entry(subject.name);
        if (subject.archived) li.append(el('p', 'Disciplina arquivada.'));
        li.append(editStructure('subjects', subject, 'Disciplina', 'course'));
        const members = topics.filter(topic => topic.subject === subject.id);
        const ids = new Set(members.map(topic => topic.id));
        function renderTopic(topic) {
          const item = entry(topic.name);
          item.classList.add(topic.parentTopic ? 'study-lesson' : 'study-topic');
          const parent = topics.find(row => row.id === topic.parentTopic);
          if (parent) item.append(el('p', ({aula:'Aula',atividade:'Atividade',conteudo:'Conteúdo'}[topic.studyItem] ?? 'Conteúdo') + ' de ' + parent.name));
          else item.append(editForm('Adicionar aula ou conteúdo', fields('Título da aula ou conteúdo',
            select('Tipo de item', 'kind', { aula: 'Aula', conteudo: 'Conteúdo', atividade:'Atividade' })), 'Adicionar item', {}, async data => {
              await planner.save('topics', { name: required(data.name), parentTopic: topic.id, subject: topic.subject,
                studyItem: data.kind, done: false, deadline: '' }, undefined, (created, rows) => {
                if (!rows('topics').some(row => row.id === topic.id) || rows('topics').some(row => row.parentTopic === topic.id && row.name === created.name)) {
                  throw new UserError('Confira a origem ou o título do item.');
                }
              });
              await saved('Item de estudo criado.');
            }));
          const goal = goalRows.find(row => row.id === topic.goal);
          if (goal) item.append(el('p', 'Meta vinculada · ' + goal.name));
          const total = sessions.filter(session => session.topic === topic.id).reduce((sum, session) => sum + session.minutes, 0);
          const upcoming = reviews.filter(row => row.studyTopic === topic.id && !row.archived && row.date >= today);
          if (upcoming.length) item.append(el('p', 'Revisões programadas · ' + upcoming.map(row => row.date).join(', ')));
          item.append(el('p', total + ' min · ' + (progressStates[topic.studyState] ?? (topic.done ? 'Concluído' : 'Em estudo')) + (topic.deadline ? ' · Prazo ' + topic.deadline : '')),
            editForm('Editar assunto', fields('Nome do assunto', line('Prazo do assunto', 'deadline', 'date') +
              select('Progresso do assunto', 'state', progressStates)),
            'Salvar assunto', { ...topic, state: topic.studyState ?? (topic.done ? 'concluido' : 'aberto') }, async data => {
              await planner.save('topics', { name: required(data.name), deadline: data.deadline, studyState: data.state, done: data.state === 'concluido' }, topic.id);
              await saved('Assunto salvo.');
            }));
          if (!topic.parentTopic || !ids.has(topic.parentTopic)) {
            const children = members.filter(child => child.parentTopic === topic.id);
            if (children.length) item.append(list(children,'',renderTopic,'entries lesson-list'));
          }
          return item;
        }
        const rootIds = new Set(members.filter(topic => !topic.parentTopic || !ids.has(topic.parentTopic)).map(topic => topic.id));
        const roots = members.filter(topic => rootIds.has(topic.id) || !rootIds.has(topic.parentTopic));
        li.append(list(roots,'Sem assuntos.',renderTopic,'entries topic-list'));
        return li;
      }));
    return node;
  })),
    actionCard('Novo curso','Adicionar curso',editor(fields('Nome do curso'), 'Criar curso', {}, data => addTo('courses', data, 'Curso criado.'))),
    ...(courses.length ? [card('Nova disciplina', editor(fields('Nome da disciplina', select('Curso', 'course', options(courses))),
      'Criar disciplina', {}, data => addTo('subjects', data, 'Disciplina criada.')))] : []),
    ...(subjects.length ? [card('Novo assunto', editor(fields('Nome do assunto', select('Disciplina', 'subject', subjectOptions) +
      line('Prazo do assunto', 'deadline', 'date')), 'Criar assunto', {}, data => addTo('topics', data, 'Assunto criado.')))] : []),
    week, assessmentView(ctx, topics, assessments, audit), careers,
    ...(declaredMisses.length ? [card('Dias informados sem estudo',
      list(declaredMisses, '', day => entry(day)))] : []),
    ...(topics.length ? [card('Nova sessão', editor(sessionFields, 'Registrar sessão', { day: today }, data => saveSession(data))),
      card('Histórico de estudos', list([...sessions].sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '')), 'Nenhuma sessão registrada.', row => {
        const node = entry(topicOptions.get(row.topic) ?? 'Sessão de estudo');
        node.append(el('p', [localDay(row.day), studyKinds[row.kind], row.minutes + ' min', row.questions + ' questões',
          row.correct + ' acertos', row.wrong + ' erros', row.score == null ? null : row.score + '/' + row.maximum + ' pontos',
          row.assessment, row.deadline, row.note].filter(Boolean).join(' · ')),
        editForm('Editar sessão', sessionFields, 'Salvar sessão', row, data => saveSession(data, row)));
        return node;
      }))] : []),
  ];
}
