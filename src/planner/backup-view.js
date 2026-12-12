import { sealBackup, openBackup } from './encrypted-backup.js';
import { UserError } from '../errors.js';
import { card, el, line, editor, fromStore } from './fields.js';
import { limitBackup } from './backup.js';
import { downloadFile } from './reminders.js';

export function backupView(ctx) {
  let pending;
  const review = el('p', 'Selecione uma cópia para validar antes de restaurar.');
  review.setAttribute('role', 'status');
  const check = '<label class="check"><input type="checkbox" name="confirm" required> Confirmo esta operação nesta conta</label>';
  const stage = editor(line('Cópia do planejador', 'file', 'file', 'accept=".json,application/json" required') +
    line('Senha da cópia criptografada', 'password', 'password', 'autocomplete="off"'), 'Validar cópia', {}, async data => {
    pending = undefined;
    if (!data.file.size || data.file.size > limitBackup * 1.5) throw new UserError('Escolha um arquivo JSON de até 4 MB.');
    const raw = await openBackup(await data.file.text(), data.password ?? '');
    const count = await ctx.planner.inspectBackup(raw);
    pending = raw;
    review.textContent = count + ' registro(s) validados. Confirme para mesclar sem substituir registros atuais.';
  });
  return [card('Exportar dados', el('p', 'A cópia contém dados privados. Guarde o arquivo em local de sua confiança.'),
    editor(line('Senha para criptografar a cópia', 'password', 'password', 'required minlength="12" autocomplete="new-password"') +
      check, 'Baixar cópia criptografada do planejador', {}, async (data, node) => {
      const payload = await sealBackup(JSON.stringify(await ctx.planner.exportBackup()), data.password);
      downloadFile('mvo-planejador-criptografado.json', payload, 'application/json');
      node.reset();
    }),
    editor(check, 'Baixar cópia restaurável do planejador', {}, async () => {
      downloadFile('mvo-planejador.json', JSON.stringify(await ctx.planner.exportBackup()), 'application/json');
    }),
    editor(check, 'Exportar agenda, hábitos, conquistas e notas', {}, async () => {
      const keys = { agenda: 'agenda', habitos: 'habitos', habitos_registros: 'habitos', conquistas: 'conquistas',
        test_notes: 'notas', compras: 'compras', perfil: 'perfil' };
      const records = Object.fromEntries(await Promise.all(Object.entries(keys)
        .map(async ([table, route]) => [table, await fromStore(ctx, table, route)])));
      const clean = Object.fromEntries(Object.entries(records).map(([table, rows]) => [table, rows.map(({ user_id, foto_path, ...row }) => row)]));
      downloadFile('mvo-prototipo.json', JSON.stringify({ version: 1, records: clean }), 'application/json');
    })),
  card('Restaurar o planejador', stage, review, editor(check, 'Confirmar restauração', {}, async () => {
    if (!pending) throw new UserError('Valide a cópia primeiro.');
    const { added, skipped } = await ctx.planner.restoreBackup(pending);
    pending = undefined;
    review.textContent = added + ' incluído(s) · ' + skipped + ' já existentes.';
  }))];
}
