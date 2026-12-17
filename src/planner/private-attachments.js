import { UserError } from '../errors.js';
import { documentLimit, documentTypes } from './document-restore.js';
import { line } from './fields.js';

export function attachmentField(name, label, photo = false) {
  const accepted = photo ? 'image/png,image/jpeg' : 'application/pdf,image/png,image/jpeg';
  return line(label,name,'file','accept="' + accepted + '"');
}

export async function stagePrivateAttachment(ctx, file, documentId, {photo = false} = {}) {
  const extension = documentTypes[file?.type];
  if (!file?.size || file.size > documentLimit || !extension || (photo && extension === 'pdf')) {
    throw new UserError(photo ? 'Escolha uma foto PNG ou JPEG de até 10 MiB.' : 'Escolha um PDF, PNG ou JPEG de até 10 MiB.');
  }
  const owner = await ctx.store.verifySession();
  const path = owner + '/' + documentId + '/' + crypto.randomUUID() + '.' + extension;
  await ctx.store.reserveWorkspaceRestore(path);
  await ctx.store.restoreWorkspaceDocument(path,file);
  return path;
}

export async function newPrivateDocument(ctx,file,metadata,options) {
  const id = crypto.randomUUID();
  const attachment = await stagePrivateAttachment(ctx,file,id,options);
  return {kind:'documentos',id,before:null,fields:{date:ctx.today,...metadata,attachment}};
}
