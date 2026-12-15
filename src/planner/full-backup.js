import { UserError } from '../errors.js';
import { openBackup,sealBackup } from './encrypted-backup.js';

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

async function snapshot(ctx) {
  const capture = await ctx.planner.exportLegacySnapshot?.();
  const planner = capture?.planner ?? await ctx.planner.exportBackup();
  const owner = await ctx.store.verifySession();
  if (planner.owner !== owner) throw new UserError('Sessão inválida.');
  const legacy = capture?.legacy ?? Object.fromEntries(await Promise.all(legacyTables.map(async table => [table, await ctx.store.list(table)])));
  return {format:'mvo-full-1',owner,planner,legacy};
}

async function readAttachment(ctx,ref,fetcher) {
  const {bucket,path} = ref;
  const name = key(bucket,path);
  const url = bucket === documentBucket ? await ctx.store.workspaceDocumentUrl(path) : await ctx.store.photo(bucket,path);
  const response = await fetcher(url,{redirect:'error',cache:'no-store'});
  const reader = response.ok && response.body?.getReader();
  if (!reader) throw new UserError('Um anexo não pôde ser exportado.');
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > attachmentLimit(name)) {
      await reader.cancel().catch(() => {});
      throw new UserError('Um anexo excede o limite individual da cópia.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  const mime = response.headers.get('content-type')?.split(';')[0];
  const data = 'data:' + mime + ';base64,' + encode(bytes);
  if (payloadSize(name,data) < 1) throw new UserError('Um anexo tem formato ou conteúdo inválido.');
  return {data,size};
}

function expectedRefs(input) {
  const references = new Map();
  for (const ref of refs(input.legacy,input.planner)) {
    if (!validReference(ref,input.owner)) throw new UserError('Referência de anexo inválida para esta conta.');
    references.set(key(ref.bucket,ref.path),ref);
  }
  return references;
}

export async function exportFull(ctx,fetcher = fetch) {
  const input = await snapshot(ctx);
  const attachments = {};
  let total = 0;
  for (const [name,ref] of expectedRefs(input)) {
    const {data,size} = await readAttachment(ctx,ref,fetcher);
    total += size;
    if (total > maxBytes) throw new UserError('Os anexos excedem o limite de 18 MiB para esta cópia.');
    attachments[name] = data;
  }
  if (await ctx.store.verifySession() !== input.owner) throw new UserError('Sessão inválida.');
  return {...input,attachments};
}

async function inspectSnapshot(ctx,input) {
  function invalid() { return new UserError('A cópia completa é inválida ou pertence a outra conta.'); }
  const owner = await ctx.store.verifySession();
  if (input?.format !== 'mvo-full-1' || input.owner !== owner || !input.legacy) throw invalid();
  for (const table of legacyTables) {
    const rows = input.legacy[table];
    if (!Array.isArray(rows) || rows.some(row => row?.user_id !== owner)) throw invalid();
  }
  if (Object.keys(input.legacy).some(table => !legacyTables.includes(table))) throw invalid();
  const planner = JSON.stringify(input.planner);
  const count = await ctx.planner.inspectBackup(planner);
  if (input.planner?.owner !== owner) throw invalid();
  return {input,planner,count:count + legacyTables.reduce((sum,table) => sum + input.legacy[table].length,0),
    expected:expectedRefs(input)};
}

export async function inspectFull(ctx,input) {
  const inspected = await inspectSnapshot(ctx,input);
  const {expected} = inspected;
  const invalid = () => new UserError('A cópia completa possui uma parte inválida.');
  if (!input.attachments) throw invalid();
  const attached = Object.entries(input.attachments);
  if (attached.length !== expected.size) throw invalid();
  let total = 0;
  for (const [name,data] of attached) {
    const size = payloadSize(name,data);
    if (!expected.has(name) || size < 1) throw invalid();
    total += size;
    if (total > maxBytes) throw invalid();
  }
  return inspected;
}

export async function restoreFull(ctx, inspected) {
  const { input, planner } = await inspectFull(ctx, inspected.input);
  return restoreAttachments(ctx,input,planner,Object.entries(input.attachments));
}

async function restoreAttachments(ctx,input,planner,entries) {
  const documentRows = input.planner.records?.documentos ?? [];
  const current = documentRows.length ? new Map((await ctx.planner.list('documentos')).map(row => [row.id,row])) : new Map();
  for await (const [name,data] of entries) {
    const slash = name.indexOf('/');
    const match = data.match(/^data:([^;]+);base64,(.+)$/);
    const content = match[2];
    const chunks = [];
    for (let start = 0; start < content.length; start += 65536) {
      const binary = atob(content.slice(start,start + 65536));
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
      chunks.push(bytes);
    }
    const blob = new Blob(chunks,{type:match[1]});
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

const segmentFormat = 'mvo-full-segmented-1';
const partLimit = 500;

async function openSegment(raw,password) {
  let cipher;
  try { cipher = JSON.parse(raw); } catch { throw new UserError('Arquivo cifrado inválido.'); }
  if (cipher?.format !== 'mvo-sealed-1') throw new UserError('Selecione um arquivo cifrado desta cópia.');
  return JSON.parse(await openBackup(raw,password));
}

export async function exportFullSegments(ctx,password,writePart,fetcher = fetch) {
  const input = await snapshot(ctx);
  const expected = expectedRefs(input);
  if (expected.size > partLimit) throw new UserError('A cópia excede 500 anexos.');
  const archive = crypto.randomUUID();
  const parts = [];
  for (const [name,ref] of expected) {
    if (await ctx.store.verifySession() !== input.owner) throw new UserError('Sessão inválida.');
    const file = archive + '-' + (parts.length + 1) + '.json';
    const {data} = await readAttachment(ctx,ref,fetcher);
    const cipher = await sealBackup(JSON.stringify({archive,owner:input.owner,name,data}),password);
    await writePart(file,cipher);
    parts.push({file,name});
  }
  if (await ctx.store.verifySession() !== input.owner) throw new UserError('Sessão inválida.');
  return sealBackup(JSON.stringify({format:segmentFormat,archive,input,parts}),password);
}

async function inspectSegments(ctx,manifest,password,readPart,partCount) {
  const invalid = () => new UserError('Uma parte está ausente, duplicada ou não pertence a esta cópia.');
  const archive = await openSegment(manifest,password);
  if (archive?.format !== segmentFormat || !/^[0-9a-f-]{36}$/.test(archive.archive) ||
      !Array.isArray(archive.parts) || archive.parts.length > partLimit || (partCount !== undefined && partCount !== archive.parts.length)) throw invalid();
  const inspected = await inspectSnapshot(ctx,archive.input);
  const names = new Set(archive.parts.map(part => part?.name));
  if (names.size !== inspected.expected.size || names.size !== archive.parts.length ||
      archive.parts.some((part,index) => !inspected.expected.has(part.name) ||
        part.file !== archive.archive + '-' + (index + 1) + '.json')) throw invalid();
  async function* attachments() {
    for (const {file,name} of archive.parts) {
      if (await ctx.store.verifySession() !== inspected.input.owner) throw new UserError('Sessão inválida.');
      const raw = await readPart(file);
      if (typeof raw !== 'string') throw invalid();
      const part = await openSegment(raw,password);
      if (part?.archive !== archive.archive || part.owner !== inspected.input.owner ||
          part.name !== name || payloadSize(name,part.data) < 1) throw invalid();
      yield [name,part.data];
    }
  }
  return {...inspected,attachments};
}

export async function restoreFullSegments(ctx,manifest,password,readPart,partCount) {
  const {input,planner,attachments} = await inspectSegments(ctx,manifest,password,readPart,partCount);
  for await (const verified of attachments()) { /* Verifica todas as partes antes de gravar. */ }
  return restoreAttachments(ctx,input,planner,attachments());
}
