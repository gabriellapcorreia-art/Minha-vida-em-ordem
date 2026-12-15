import { UserError } from '../errors.js';
import { restoreDocument } from './backup-parts.js';
import { card, el, editor, line } from './fields.js';

export async function inspectSegmentedFiles(manifest,files,password) {
  if (!manifest?.size || manifest.size > 32 * 1024 || !files.length || files.length > 100) {
    throw new UserError('Selecione o manifesto e de 1 a 100 partes cifradas.');
  }
  const parts = new Map();
  for (const file of files) {
    const match = /^parte-(\d{3})\.json$/.exec(file.name);
    if (!match || !file.size || file.size > 12 * 1024 * 1024 || parts.has(Number(match[1]))) {
      throw new UserError('Use arquivos distintos chamados parte-000.json, parte-001.json e assim por diante.');
    }
    parts.set(Number(match[1]),file);
  }
  let readCount = 0;
  return restoreDocument(await manifest.text(),password,async index => {
    const part = parts.get(index);
    if (part) readCount++;
    return part?.text();
  },{
    write() {},
    commit() {
      if (readCount !== parts.size) throw new UserError('A seleção contém partes que não pertencem ao manifesto.');
    },
    abort() {},
  });
}

export function segmentedBackupCard() {
  const status = el('p');
  status.setAttribute('role','status');
  return card('Inspecionar anexo segmentado',
    el('p','Selecione o manifesto e todas as partes cifradas. A inspeção ocorre neste aparelho e não grava o anexo na conta.'),
    editor(line('Manifesto segmentado','manifest','file','required accept=".json,application/json"') +
      line('Partes cifradas','parts','file','required multiple accept=".json,application/json"') +
      line('Senha do anexo segmentado','password','password','required minlength="12" autocomplete="off"'),
    'Inspecionar partes',{},async (data,node) => {
      status.textContent = '';
      try {
        const {size} = await inspectSegmentedFiles(data.manifest,[...node.elements.namedItem('parts').files],data.password);
        status.textContent = new Intl.NumberFormat('pt-BR').format(size) + ' byte(s) autenticados. Inspeção concluída.';
      } finally {
        node.elements.namedItem('password').value = '';
      }
    }),status);
}
