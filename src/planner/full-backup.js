import { UserError } from '../errors.js';

export const legacyTables = ['agenda','habitos','habitos_registros','compras','perfil','conquistas','test_notes'];
const photoTables = { perfil: 'fotos-perfil', conquistas: 'fotos-conquistas' };
const key = (bucket, path) => bucket + '/' + path;
const pathMatch = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/i;
const maxBytes = 18 * 1024 * 1024;
const payloadPattern = /^data:(?:image\/(?:jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/]+={0,2}$/;
const documentBucket = 'documentos-privados';
const documentPath = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|pdf)$/i;
const mimeByExtension = {png:'image/png',jpg:'image/jpeg',webp:'image/webp',pdf:'application/pdf'};
const signatures = {png:[137,80,78,71,13,10,26,10],jpg:[255,216,255],webp:[82,73,70,70],pdf:[37,80,68,70,45]};

function attachmentLimit(name) {
  return (name.startsWith('fotos-perfil/') ? 5 : 10) * 1024 * 1024;
}

function validReference(ref,owner) {
  const {bucket,path,document} = ref;
  if (typeof path !== 'string' || !path.startsWith(owner + '/')) return false;
  return bucket === documentBucket ? documentPath.test(path) && path.split('/')[1] === document : pathMatch.test(path);
}

function payloadSize(name,data) {
  if (typeof data !== 'string' || !payloadPattern.test(data)) return -1;
  const [header,payload] = data.split(',');
  const extension = name.split('.').at(-1);
  const mime = mimeByExtension[extension];
  if (payload.length % 4 || !mime || header !== 'data:' + mime + ';base64' ||
      (extension === 'pdf' && !name.startsWith(documentBucket + '/'))) return -1;
  let head;
  try { head = atob(payload.slice(0,16)); } catch { return -1; }
  if (!signatures[extension].every((byte,index) => head.charCodeAt(index) === byte) ||
      extension === 'webp' && head.slice(8,12) !== 'WEBP') return -1;
  const size = payload.length * 3 / 4 - (payload.endsWith('==') ? 2 : Number(payload.endsWith('=')));
  return size <= attachmentLimit(name) ? size : -1;
}

function encode(bytes) {
  const pieces = [];
  for (let start = 0; start < bytes.length; start += 8192) pieces.push(String.fromCharCode(...bytes.subarray(start, start + 8192)));
  return btoa(pieces.join(''));
}
const refs = (legacy,planner) => [
  ...Object.entries(photoTables).flatMap(([table,bucket]) => legacy[table].filter(row => row.foto_path)
    .map(row => ({bucket,path:row.foto_path}))),
  ...(planner?.records?.documentos ?? []).filter(row => row.attachment)
    .map(row => ({bucket:documentBucket,path:row.attachment,document:row.id})),
];

export async function exportFull(ctx, fetcher = fetch) {
  const snapshot = await ctx.planner.exportLegacySnapshot?.();
  const planner = snapshot?.planner ?? await ctx.planner.exportBackup();
  const owner = await ctx.store.verifySession();
  if (planner.owner !== owner) throw new UserError('Sessão inválida.');
  const legacy = snapshot?.legacy ?? Object.fromEntries(await Promise.all(legacyTables.map(async table => [table, await ctx.store.list(table)])));
  const attachments = {};
  let bytes = 0;
  for (const ref of refs(legacy,planner)) {
    if (!validReference(ref,owner)) throw new UserError('Referência de anexo inválida para esta conta.');
    const {bucket,path} = ref;
    if (Object.hasOwn(attachments, key(bucket, path))) continue;
    const url = bucket === documentBucket ? await ctx.store.workspaceDocumentUrl(path) : await ctx.store.photo(bucket,path);
    const response = await fetcher(url, { redirect: 'error', cache: 'no-store' });
    if (!response.ok) throw new UserError('Um anexo não pôde ser exportado. A cópia não foi criada.');
    const stream = response.body?.getReader();
    if (!stream) throw new UserError('Um anexo não pôde ser exportado.');
    const chunks = [];
    let attachmentBytes = 0;
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      bytes += value.length;
      attachmentBytes += value.length;
      if (attachmentBytes > attachmentLimit(key(bucket,path))) {
        await stream.cancel().catch(() => {});
        throw new UserError('Um anexo excede o limite individual da cópia.');
      }
      if (bytes > maxBytes) {
        await stream.cancel().catch(() => {});
        throw new UserError('Os anexos excedem o limite de 18 MB para esta cópia.');
      }
      chunks.push(value);
    }
    const body = new Uint8Array(await new Blob(chunks).arrayBuffer());
    const mime = response.headers.get('content-type')?.split(';')[0];
    const data = 'data:' + mime + ';base64,' + encode(body);
    if (payloadSize(key(bucket,path),data) < 0) throw new UserError('Um anexo tem formato ou conteúdo inválido.');
    attachments[key(bucket, path)] = data;
  }
  if (await ctx.store.verifySession() !== owner) throw new UserError('Sessão inválida.');
  return { format: 'mvo-full-1', owner, planner, legacy, attachments };
}

export async function inspectFull(ctx, input) {
  function invalid() { return new UserError('A cópia completa é inválida ou pertence a outra conta.'); }
  const owner = await ctx.store.verifySession();
  if (input?.format !== 'mvo-full-1' || input.owner !== owner || !input.legacy || !input.attachments) throw invalid();
  for (const table of legacyTables) {
    const rows = input.legacy[table];
    if (!Array.isArray(rows) || rows.some(row => row?.user_id !== owner)) throw invalid();
  }
  if (Object.keys(input.legacy).some(table => !legacyTables.includes(table))) throw invalid();
  const planner = JSON.stringify(input.planner);
  const count = await ctx.planner.inspectBackup(planner);
  if (input.planner?.owner !== owner) throw invalid();
  const expected = new Set();
  for (const ref of refs(input.legacy,input.planner)) {
    if (!validReference(ref,owner)) throw invalid();
    expected.add(key(ref.bucket,ref.path));
  }
  const attached = Object.entries(input.attachments);
  if (attached.length !== expected.size) throw invalid();
  let total = 0;
  for (const [name,data] of attached) {
    const size = payloadSize(name,data);
    if (!expected.has(name) || size < 1) throw invalid();
    total += size;
    if (total > maxBytes) throw invalid();
  }
  return { input, planner, count: count + legacyTables.reduce((sum, table) => sum + input.legacy[table].length, 0) };
}

export async function restoreFull(ctx, inspected) {
  const { input, planner } = await inspectFull(ctx, inspected.input);
  const documentRows = input.planner.records?.documentos ?? [];
  const current = documentRows.length ? new Map((await ctx.planner.list('documentos')).map(row => [row.id,row])) : new Map();
  for (const [name, data] of Object.entries(input.attachments)) {
    const slash = name.indexOf('/');
    const match = data.match(/^data:([^;]+);base64,(.+)$/);
    const blob = new Blob([Uint8Array.from(atob(match[2]), value => value.charCodeAt(0))], { type: match[1] });
    const bucket = name.slice(0,slash);
    const path = name.slice(slash + 1);
    if (bucket === documentBucket) {
      const existing = current.get(path.split('/')[1]);
      if (!existing || existing.attachment === path) {
        await ctx.store.reserveWorkspaceRestore(path);
        await ctx.store.restoreWorkspaceDocument(path,blob);
      }
    } else {
      await ctx.store.restoreAttachment(bucket,path,blob);
    }
  }
  return ctx.planner.restoreFull(planner, input.legacy);
}
