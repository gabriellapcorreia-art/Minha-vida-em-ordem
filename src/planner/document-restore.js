import { UserError } from '../errors.js';

export const documentTypes = {'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'};
export const documentLimit = 10 * 1024 * 1024;
const id = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function workspaceDocumentStage(ctx,owner) {
  let target, path, type;
  const chunks = [];
  return {
    async inspect(meta) {
      const binding = meta.binding;
      const ext = documentTypes[meta.contentType];
      if (!binding || binding.owner !== owner || !id.test(binding.document) || !id.test(binding.object)) {
        throw new UserError('O manifesto não pertence a esta conta ou não está vinculado a um documento.');
      }
      if (!ext || !meta.size || meta.size > documentLimit) throw new UserError('Use PDF, JPEG ou PNG de até 10 MiB no acervo.');
      target = (await ctx.planner.list('documentos')).find(row => row.id === binding.document && !row.archived);
      if (!target) throw new UserError('O documento de origem está indisponível nesta conta.');
      path = owner + '/' + target.id + '/' + binding.object + '.' + ext;
      if (target.attachment && target.attachment !== path) throw new UserError('O documento já tem outro anexo. Nenhum arquivo foi substituído.');
      type = meta.contentType;
    },
    write(bytes) { chunks.push(bytes); },
    async commit() {
      if (await ctx.store.verifySession() !== owner) throw new UserError('Sessão inválida.');
      await ctx.store.restoreWorkspaceDocument(path,new Blob(chunks,{type}));
      if (target.attachment !== path) {
        await ctx.planner.commitAurora(crypto.randomUUID(),[
          {kind:'documentos',id:target.id,before:target,fields:{attachment:path}},
        ]);
      }
      chunks.length = 0;
    },
    abort() { chunks.length = 0; },
  };
}
