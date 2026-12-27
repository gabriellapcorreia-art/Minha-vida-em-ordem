import { localDay } from '../life/highlights.js';
import { countText } from '../domain.js';
import { habitReminderView } from './habit-reminder-view.js';
import { optInPush } from './pwa.js';
import { UserError } from '../errors.js';
import { el, card, run, list, edit } from '../ui.js';
import { line, area, editor, editForm, select, entry, required } from './fields.js';
import { number } from './rules.js';
import { alertAreas, defaultAlerts, runAuroraCheck } from './aurora-monitor.js';

const categories = { preferencia: 'Preferência', rotina: 'Rotina', objetivo: 'Objetivo', prioridade: 'Prioridade', decisao: 'Decisão' };
const styles = { direto: 'Direto e curto', acolhedor: 'Acolhedor', detalhado: 'Detalhado' };
const checked = (name, label) => '<label class="check"><input type="checkbox" name="' + name + '">' + label + '</label>';

export async function auroraSettings(ctx) {
  const { planner } = ctx;
  const assistant = ctx.personal?.assistant ?? 'Aurora';
  const [savedPrefs, memory, evaluations, operations, habitReminders] = await Promise.all([
    planner.list('auroraPreferences'), planner.list('auroraMemory'), planner.list('auroraAlerts'), planner.list('auroraOperations'), habitReminderView(ctx),
  ]);
  const prefs = { ...defaultAlerts, ...savedPrefs[0] };
  const alerts = [...evaluations].reverse().flatMap(row => row.alerts).slice(0, 12);
  const group = (label, fields) => '<details><summary>' + label + '</summary>' + fields + '</details>';
  const preferenceFields = (ctx.personal?.configured ? '' : group('Comunicação e personalidade',select('Estilo de resposta', 'style', styles))) +
    group('Proatividade e alertas',checked('enabled', 'Ativar verificações') +
    select('Frequência', 'frequency', { diaria: 'Diária', semanal: 'Semanal' }) + line('A partir de', 'at', 'time', 'required') +
    select('Prioridade dos alertas', 'priority', { todos: 'Todas as prioridades', prioritarios: 'Apenas prioritários' }) +
    line('Orçamento mensal (R$)', 'budget', 'number', 'min="0" step=".01"') +
    line('Saldo inicial do mês (R$)', 'opening', 'number', 'step=".01"') +
    line('Limite de alerta (%)', 'limit', 'number', 'required min="1" max="100"') +
    line('Antecedência em dias', 'lead', 'number', 'required min="0" max="30"') +
    line('Livros por mês', 'reading', 'number', 'required min="0"') +
    line('Minutos de estudo por semana', 'study', 'number', 'required min="0"') +
    line('Limite de hábitos não realizados na semana', 'habit', 'number', 'required min="1"')) + group('Áreas acompanhadas',Object.entries(alertAreas).map(([key, label]) => checked('alert_' + key, label)).join(''));
  const initial = { ...prefs, ...Object.fromEntries(Object.keys(alertAreas).map(key => ['alert_' + key, prefs.areas.includes(key)])) };
  const configuration = editor(preferenceFields, 'Salvar configurações da ' + assistant, initial, async data => {
    const budget = data.budget === '' ? null : number(data.budget, { min: 0 });
    const opening = data.opening === '' ? null : Number(data.opening);
    if (opening !== null && !Number.isFinite(opening)) throw new UserError('Confira o saldo inicial.');
    const previous = (await planner.list('auroraPreferences'))[0];
    await planner.save('auroraPreferences', {
      enabled: Boolean(data.enabled), frequency: data.frequency, at: data.at, style: data.style ?? prefs.style, priority: data.priority,
      budget, opening, limit: number(data.limit, { min: 1, max: 100, integer: true }),
      lead: number(data.lead, { min: 0, max: 30, integer: true }), study: number(data.study, { min: 0, integer: true }),
      habit: number(data.habit, { min: 1, integer: true }), reading: number(data.reading, { min: 0, integer: true }),
      areas: Object.keys(alertAreas).filter(key => data['alert_' + key]), channel: 'in_app',
    }, previous?.id, (row, rows) => {
      if (rows('auroraPreferences').some(item => item.id !== row.id)) throw new UserError('As preferências mudaram em outra aba. Atualize a tela.');
    });
    await runAuroraCheck(ctx);
    await ctx.saved('Configurações salvas.');
  });
  configuration.addEventListener('invalid', event => {
    const section = event.target.closest('details');
    if (section) section.open = true;
  }, true);
  const fields = line('Título da memória', 'name', 'text', 'required maxlength="100"') +
    select('Categoria da memória', 'category', categories) + area('O que a ' + assistant + ' pode lembrar', 'note');
  async function saveMemory(data, old) {
    await planner.save('auroraMemory', { name: required(data.name), category: data.category, note: required(data.note) }, old?.id);
    await ctx.saved('Memória salva.');
  }
  const history = list(operations.slice(-10).reverse(), 'Nenhuma atividade registrada.', row => {
    const node = entry();
    node.append(el('p', localDay(row.date.slice(0, 10)) + ' · ' + countText(row.count,'alteração','alterações') + (row.undone ? ' · Desfeita' : ' · Registrada')));
    if (!row.undone && (!row.mixed || row.legacyUndo?.length)) {
      const button = el('button', 'Desfazer alterações', 'quiet');
      button.onclick = () => run(button, async () => { await planner.undoAurora(row.id); await ctx.saved('Alterações desfeitas.'); });
      node.append(button);
    }
    return node;
  });
  const devices = [];
  if (ctx.pushKey) {
    const notify = el('p', 'Avisos da tela bloqueada usam uma mensagem genérica.');
    const allow = el('button', 'Ativar neste dispositivo');
    allow.onclick = () => run(allow, async () => {
      const registration = await navigator.serviceWorker?.getRegistration();
      const publicKey = Uint8Array.from(atob(ctx.pushKey.replaceAll('-', '+').replaceAll('_', '/') + '='), char => char.charCodeAt(0));
      const result = await optInPush(registration, publicKey, subscription => ctx.store.pushDevice(subscription, true));
      notify.textContent = result.state === 'ativo' ? 'Avisos genéricos ativos neste dispositivo.' : 'Notificações indisponíveis ou recusadas.';
    });
    const revoke = el('button', 'Desativar neste dispositivo', 'quiet');
    revoke.onclick = () => run(revoke, async () => {
      const registration = await navigator.serviceWorker?.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await ctx.store.pushDevice(subscription.toJSON(), false);
        await subscription.unsubscribe();
      }
      notify.textContent = 'Avisos desativados neste dispositivo.';
    });
    devices.push(card('Notificações deste dispositivo', notify, allow, revoke));
  }
  const communication = el('a','Comunicação e personalidade em Do meu jeito','home-shortcut');
  communication.href = '#personalizar';
  return [card(assistant,el('p','Sua assistente pessoal','muted'),...(ctx.personal?.configured ? [communication] : [])),
    edit('Sobre o processamento da Aurora',el('p','A Aurora interpreta comandos e usa os registros disponíveis no aplicativo. Esta versão não usa inteligência artificial externa.','muted')),
    ...devices,
    ...(habitReminders ? [habitReminders] : []),
    card('Alertas da ' + assistant, el('p', 'Canal disponível nesta prévia: dentro do aplicativo.'), list(alerts, 'Nenhum alerta registrado.', text => {
      const node = entry();
      node.append(el('p', text));
      return node;
    })),
    card('Preferências e alertas', configuration),
    edit('Memória e preferências', card('Memória da ' + assistant, el('p', 'Você escolhe o que guardar. Experimente “horário preferido: 20:00” ou “prioridade: estudos”.'), list(memory, 'Sem memória cadastrada.', row => {
      const node = entry(row.name);
      node.append(el('p', categories[row.category] + ' · ' + row.note),
        editForm('Corrigir memória', fields, 'Salvar memória', row, data => saveMemory(data, row)),
        editForm('Excluir memória', '<label class="check"><input type="checkbox" name="confirm" required> Confirmo a exclusão desta memória</label>',
          'Excluir esta memória', {}, async () => { await planner.forgetAurora(row.id); await ctx.saved('Memória excluída.'); }));
      return node;
    }), editForm('Nova memória', fields, 'Guardar memória', {}, data => saveMemory(data)))),
    edit('Histórico de atividades', history),
  ];
}
