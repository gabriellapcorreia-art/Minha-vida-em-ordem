import { documentLimit, documentTypes, workspaceDocumentStage } from './document-restore.js';
import { downloadFile } from './reminders.js';
import { UserError } from '../errors.js';
import { restoreDocument, sealDocument } from './backup-parts.js';
import { card, el, editor, line, select } from './fields.js';

const exportLimit = 32 * 1024 * 1024;

export async function exportSegmentedFiles(file,password,binding) {
  if (!(file instanceof Blob) || !file.size || file.size > exportLimit) {
    throw new UserError('Selecione um anexo de até 32 MiB.');
  }
  if (binding && (file.size > documentLimit || !documentTypes[file.type])) throw new UserError('Use PDF, JPEG ou PNG de até 10 MiB no acervo.');
  const parts = [];
  const manifest = await sealDocument(file,password,(index,cipher) => {
    parts.push(new File([cipher],'parte-' + String(index).padStart(3,'0') + '.json',{type:'application/json'}));
  },undefined,binding);
  return {manifest:new File([manifest],'manifesto.json',{type:'application/json'}),parts};
}

export function segmentedExportCard(ctx,documents = []) {
  const status = el('p');
  status.setAttribute('role','status');
  const downloads = el('div',null,'stack');
  return card('Criar cópia segmentada',
    el('p','Escolha um arquivo local de até 32 MiB ou deixe o campo vazio para copiar o anexo do documento selecionado. Guarde o manifesto e todas as partes juntos.'),
    editor(line('Anexo para cifrar','attachment','file') +
      (documents.length ? select('Documento de destino','document',new Map(documents.map(row => [row.id,row.name])),'Cópia local sem vínculo') : '') +
      line('Senha da cópia segmentada','password','password','required minlength="12" autocomplete="new-password"'),
    'Preparar cópia segmentada',{},async (data,node) => {
      downloads.replaceChildren();
      status.textContent = '';
      try {
        const document = documents.find(row => row.id === data.document);
        let file = data.attachment;
        let object = crypto.randomUUID();
        if (document?.attachment) {
          if (file?.size) throw new UserError('Este documento já tem um anexo. Deixe o arquivo vazio para copiar o anexo salvo.');
          file = await ctx.store.workspaceDocumentBlob(document.attachment);
          object = document.attachment.split('/').at(-1).split('.')[0];
          const extension = document.attachment.split('.').at(-1);
          const type = Object.keys(documentTypes).find(mime => documentTypes[mime] === extension);
          file = new Blob([file],{type});
        }
        const binding = document ? {owner:await ctx.store.verifySession(),document:document.id,object} : undefined;
        const {manifest,parts} = await exportSegmentedFiles(file,data.password,binding);
        const buttons = [manifest,...parts].map(file => {
          const button = el('button','Baixar ' + file.name,'quiet');
          button.type = 'button';
          button.onclick = () => downloadFile(file.name,file,file.type);
          return button;
        });
        downloads.append(...buttons);
        status.textContent = 'Manifesto e ' + parts.length + ' parte(s) prontos para baixar.';
        node.reset();
      } finally {
        node.elements.namedItem('password').value = '';
      }
    }),status,downloads);
}

export async function inspectSegmentedFiles(manifest,files,password,stage) {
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
    inspect:stage?.inspect,
    write:stage?.write ?? (() => {}),
    async commit() {
      if (readCount !== parts.size) throw new UserError('A seleção contém partes que não pertencem ao manifesto.');
      await stage?.commit();
    },
    abort:stage?.abort ?? (() => {}),
  });
}

export function segmentedBackupCard(ctx) {
  const status = el('p');
  status.setAttribute('role','status');
  return card('Inspecionar anexo segmentado',
    el('p','Selecione o manifesto e todas as partes cifradas. A inspeção ocorre neste aparelho e não grava o anexo na conta.'),
    editor(line('Manifesto segmentado','manifest','file','required accept=".json,application/json"') +
      line('Partes cifradas','parts','file','required multiple accept=".json,application/json"') +
      line('Senha do anexo segmentado','password','password','required minlength="12" autocomplete="off"') +
      (ctx?.planner.canRestoreLegacy ? '<label><input type="checkbox" name="restore"> Restaurar no documento vinculado após conferir todas as partes</label>' : ''),
    'Inspecionar partes',{},async (data,node) => {
      status.textContent = '';
      try {
        const stage = data.restore ? workspaceDocumentStage(ctx,await ctx.store.verifySession()) : undefined;
        const {size} = await inspectSegmentedFiles(data.manifest,[...node.elements.namedItem('parts').files],data.password,stage);
        status.textContent = new Intl.NumberFormat('pt-BR').format(size) + ' byte(s) autenticados. ' + (stage ? 'Anexo restaurado no documento.' : 'Inspeção concluída.');
      } finally {
        node.elements.namedItem('password').value = '';
      }
    }),status);
}
