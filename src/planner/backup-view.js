import { segmentedBackupCard, segmentedExportCard } from './backup-parts-view.js';
import { exportFull, inspectFull, restoreFull } from './full-backup.js';
import { sealBackup, openBackup, sealLimit } from './encrypted-backup.js';
import { UserError } from '../errors.js';
import { card, el, line, editor, fromStore } from './fields.js';
import { limitBackup } from './backup.js';
import { downloadFile } from './reminders.js';

export async function backupView(ctx) {
  let pending;
  const review = el('p', 'Selecione uma cópia para validar antes de restaurar.');
  review.setAttribute('role', 'status');
  const check = '<label class="check"><input type="checkbox" name="confirm" required> Confirmo esta operação nesta conta</label>';
  const stage = editor(line('Cópia do planejador', 'file', 'file', 'accept=".json,application/json" required') +
    line('Senha da cópia criptografada', 'password', 'password', 'autocomplete="off"'), 'Validar cópia', {}, async data => {
    pending = undefined;
    if (!data.file.size || data.file.size > (ctx.planner.canRestoreLegacy ? sealLimit : limitBackup * 1.5)) throw new UserError('Escolha uma cópia dentro do limite de tamanho.');
    const raw = await openBackup(await data.file.text(), data.password ?? '');
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new UserError('Cópia inválida.'); }
    if (parsed.format === 'mvo-full-1' && !ctx.planner.canRestoreLegacy) throw new UserError('Use o ambiente descartável autenticado para esta cópia.');
    pending = parsed.format === 'mvo-full-1' ? await inspectFull(ctx, parsed) : raw;
    const count = typeof pending === 'string' ? await ctx.planner.inspectBackup(raw) : pending.count;
    review.textContent = count + ' registro(s) validados. Confirme para mesclar sem substituir registros atuais.';
  });
  const documents = ctx.planner.canRestoreLegacy && ctx.enabledModules.includes('documentos')
    ? (await ctx.planner.list('documentos')).filter(row => !row.archived) : [];
  return [segmentedExportCard(ctx,documents),segmentedBackupCard(ctx),card('Exportar dados', el('p', 'A cópia contém dados privados. Guarde o arquivo em local de sua confiança.'),
    editor(line('Senha para criptografar a cópia', 'password', 'password', 'required minlength="12" autocomplete="new-password"') +
      check, 'Baixar cópia criptografada do planejador', {}, async (data, node) => {
      const payload = await sealBackup(JSON.stringify(await ctx.planner.exportBackup()), data.password);
      downloadFile('mvo-planejador-criptografado.json', payload, 'application/json');
      node.reset();
    }),
    ...(ctx.planner.canRestoreLegacy ? [editor(line('Senha para cópia completa', 'password', 'password',
      'required minlength="12" autocomplete="new-password"') + check, 'Baixar cópia completa criptografada', {}, async (data, node) => {
        const full = await exportFull(ctx);
        const payload = await sealBackup(JSON.stringify(full), data.password);
        downloadFile('mvo-backup-completo.json', payload, 'application/json');
        node.reset();
      })] : []),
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
    const full = typeof pending !== 'string';
    const outcome = !full ? await ctx.planner.restoreBackup(pending) : await restoreFull(ctx, pending);
    const { added, skipped } = outcome;
    pending = undefined;
    review.textContent = (full ? 'Legado mesclado. Planejador: ' : '') +
      added + ' incluído(s) · ' + skipped + ' já existentes.';
  }))];
}
