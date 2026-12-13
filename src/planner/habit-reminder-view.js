import { card, el, list } from '../ui.js';
import { editor, entry, line, select } from './fields.js';
import { decideHabitReminder, habitReminderModels, habitReminderModes } from './habit-reminders.js';

const confirmation = '<label class="check"><input type="checkbox" name="approved" required> Confirmo esta escolha</label>';

export async function habitReminderView(ctx) {
  if (!ctx.enabledModules.includes('habitos') || !ctx.enabledModules.includes('lembretes')) return null;
  const models = await habitReminderModels(ctx);
  const describe = (mode, time) => habitReminderModes[mode] + (time && mode !== 'desligado' ? ' às ' + time : '');
  return card('Lembretes dos hábitos', list(models, 'Nenhum hábito ativo.', model => {
    const { habit, current, proposal, suggestedTime, latest } = model;
    const node = entry(habit.nome);
    const currentMode = habit.lembrete === false ? 'desligado' : current?.habitMode ?? 'desligado';
    node.append(el('p', 'Atual · ' + describe(currentMode, current?.time)));
    async function apply(data) {
      await decideHabitReminder(ctx, model, data.decision, data, data.approved === 'on');
      await ctx.saved('Escolha sobre lembrete salva.');
    }
    if (proposal) {
      node.append(el('p', 'Proposta · ' + describe(proposal.mode, proposal.time)), el('p', proposal.reason),
        editor(select('Decisão sobre a proposta', 'decision', { accept: 'Aceitar', refuse: 'Recusar', snooze: 'Adiar por 14 dias' }) +
          confirmation, 'Salvar decisão', {}, apply));
    }
    if (habit.lembrete !== false) node.append(editor(
      '<input type="hidden" name="decision" value="custom">' +
      select('Frequência do lembrete', 'mode', habitReminderModes) + line('Horário do lembrete', 'time', 'time', 'required') +
      confirmation, 'Personalizar lembrete', { mode: currentMode, time: current?.time ?? suggestedTime }, apply));
    if (latest?.newRule) {
      const previous = JSON.parse(latest.previousRule);
      node.append(el('p', 'Regra anterior · ' + describe(previous.mode, previous.time)));
    }
    if (latest?.action === 'habit_changed') node.append(editor(
      '<input type="hidden" name="decision" value="restore">' + confirmation, 'Restaurar regra anterior', {}, apply));
    return node;
  }));
}
