import { icon } from '../icons.js';
import { edit } from '../ui.js';
import { segmentedBackupCard, segmentedExportCard } from './backup-parts-view.js';
import { exportFull, inspectFull, restoreFull, exportFullSegments, restoreFullSegments } from './full-backup.js';
import { sealBackup, openBackup, sealLimit } from './encrypted-backup.js';
import { UserError } from '../errors.js';
import { card, el, line, editor, fromStore } from './fields.js';
import { limitBackup } from './backup.js';
import { downloadFile } from './reminders.js';

export async function backupView(ctx) {
  let pending;
  let selection = 0;
  const review = el('p', 'Selecione uma cópia para validar antes de restaurar.');
  review.setAttribute('role', 'status');
  const check = '<label class="check"><input type="checkbox" name="confirm" required> Confirmo esta operação nesta conta</label>';
  const stage = editor(line('Cópia do planejador', 'file', 'file', 'accept=".json,application/json" required') +
    line('Senha da cópia criptografada', 'password', 'password', 'autocomplete="off"'), 'Validar cópia', {}, async data => {
    pending = undefined;
    const validating = ++selection;
    confirmation.hidden = true;
    confirmation.reset();
    review.textContent = 'Valide a cópia antes de restaurar.';
    if (!data.file.size || data.file.size > (ctx.planner.canRestoreLegacy ? sealLimit : limitBackup * 1.5)) throw new UserError('Escolha uma cópia dentro do limite de tamanho.');
    const raw = await openBackup(await data.file.text(), data.password ?? '');
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new UserError('Cópia inválida.'); }
    if (parsed.format === 'mvo-full-1' && !ctx.planner.canRestoreLegacy) throw new UserError('Use o ambiente descartável autenticado para esta cópia.');
    const candidate = parsed.format === 'mvo-full-1' ? await inspectFull(ctx, parsed) : raw;
    const count = typeof candidate === 'string' ? await ctx.planner.inspectBackup(raw) : candidate.count;
    if (validating !== selection) return;
    pending = candidate;
    confirmation.hidden = false;
    review.textContent = count + ' registro(s) validados. Confirme para mesclar sem substituir registros atuais.';
  });
  const documents = ctx.planner.canRestoreLegacy && ctx.enabledModules.includes('documentos')
    ? (await ctx.planner.list('documentos')).filter(row => !row.archived) : [];
  const create = edit('Criar cópia de segurança', card('Cópia criptografada', el('p', 'Prefira uma cópia criptografada. Guarde o arquivo e a senha em locais seguros.'),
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
      })] : [])));
  const download = edit('Exportar meus dados', card('Exportar dados', el('p', 'Os arquivos desta seção não são criptografados. Guarde-os em local seguro.'),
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
    })));
  const confirmation = editor(check, 'Confirmar restauração', {}, async () => {
    if (!pending) throw new UserError('Valide a cópia primeiro.');
    const full = typeof pending !== 'string';
    const outcome = !full ? await ctx.planner.restoreBackup(pending) : await restoreFull(ctx, pending);
    const { added, skipped } = outcome;
    pending = undefined;
    review.textContent = (full ? 'Legado mesclado. Planejador: ' : '') +
      added + ' incluído(s) · ' + skipped + ' já existentes.';
    confirmation.hidden = true;
  });
  confirmation.hidden = true;
  stage.elements.file.addEventListener('change', () => {
    selection++;
    pending = undefined;
    confirmation.hidden = true;
    review.textContent = 'Valide a cópia antes de restaurar.';
  });
  const advanced = el('div',null,'stack');
  advanced.append(...(ctx.planner.canRestoreLegacy ? [fullSegmentsCard(ctx,check)] : []),
    segmentedExportCard(ctx,documents),segmentedBackupCard(ctx));
  const rows = [create,edit('Restaurar uma cópia',card('Restaurar o planejador',stage,review,confirmation)),
    download,edit('Opções avançadas',advanced)];
  rows.forEach((row,index) => {
    row.classList.add('settings-group');
    const summary = row.firstElementChild;
    const title = summary.textContent;
    summary.replaceChildren(icon(['backup','anterior','documentos','personalizar'][index]),el('span',title));
  });
  return rows;
}


function fullSegmentsCard(ctx,check) {
  const status = el('p');
  status.setAttribute('role','status');
  const downloads = el('div',null,'stack');
  const password = name => line(name,'password','password','required minlength="12" autocomplete="off"');
  return card('Cópia integral em partes',
    el('p','Guarde o manifesto e todas as partes na mesma pasta. Use a conta titular para restaurar.'),
    editor(password('Senha da cópia integral em partes') + check,'Preparar cópia integral em partes',{},async (data,node) => {
      downloads.replaceChildren();
      status.textContent = 'Preparando a cópia…';
      const parts = [];
      const addDownload = (name,payload,label) => {
        const button = el('button',label,'quiet');
        button.type = 'button';
        button.onclick = () => downloadFile(name,payload,'application/json');
        downloads.append(button);
      };
      try {
        const manifest = await exportFullSegments(ctx,data.password,(name,cipher) => {
          parts.push(new File([cipher],name,{type:'application/json'}));
        });
        addDownload('mvo-manifesto-integral.json',manifest,'Baixar manifesto da cópia integral');
        for (const [index,file] of parts.entries()) addDownload(file.name,file,'Baixar parte ' + (index + 1));
        status.textContent = 'Manifesto e ' + parts.length + ' parte(s) prontos para baixar.';
      } catch (error) {
        status.textContent = 'A cópia integral não foi concluída.';
        throw error;
      } finally { node.reset(); }
    }),
    downloads,
    editor(line('Manifesto da cópia integral','manifest','file','accept=".json" required') +
      line('Partes da cópia integral','parts','file','accept=".json" multiple') +
      password('Senha para restaurar a cópia integral') + check,'Restaurar cópia integral em partes',{},async (_data,node) => {
      const manifest = node.elements.manifest.files[0];
      const files = [...node.elements.parts.files];
      const parts = new Map(files.map(file => [file.name,file]));
      if (!manifest?.size || manifest.size > sealLimit || files.length > 500 || parts.size !== files.length ||
          files.some(file => !file.size || file.size > sealLimit)) throw new UserError('Selecione um manifesto e partes cifradas distintas.');
      try {
        const result = await restoreFullSegments(ctx,await manifest.text(),node.elements.password.value,
          name => parts.get(name)?.text(),parts.size);
        status.textContent = result.added + ' incluído(s) · ' + result.skipped + ' já existentes.';
        node.reset();
      } finally { node.elements.password.value = ''; }
    }),status);
}
