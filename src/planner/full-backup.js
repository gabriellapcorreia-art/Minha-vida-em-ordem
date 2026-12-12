import { UserError } from '../errors.js';

export const legacyTables = ['agenda','habitos','habitos_registros','compras','perfil','conquistas','test_notes'];
const photoTables = { perfil: 'fotos-perfil', conquistas: 'fotos-conquistas' };
const key = (bucket, path) => bucket + '/' + path;
const pathMatch = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/i;
const maxBytes = 18 * 1024 * 1024;
const imagePrefix = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function encode(bytes) {
  const pieces = [];
  for (let start = 0; start < bytes.length; start += 8192) pieces.push(String.fromCharCode(...bytes.subarray(start, start + 8192)));
  return btoa(pieces.join(''));
}
const refs = legacy => Object.entries(photoTables).flatMap(([table,bucket]) => legacy[table].filter(row => row.foto_path)
  .map(row => ({ bucket, path: row.foto_path })));

export async function exportFull(ctx, fetcher = fetch) {
  const snapshot = await ctx.planner.exportLegacySnapshot?.();
  const planner = snapshot?.planner ?? await ctx.planner.exportBackup();
  const owner = await ctx.store.verifySession();
  if (planner.owner !== owner) throw new UserError('Sessão inválida.');
  const legacy = snapshot?.legacy ?? Object.fromEntries(await Promise.all(legacyTables.map(async table => [table, await ctx.store.list(table)])));
  const attachments = {};
  let bytes = 0;
  for (const { bucket, path } of refs(legacy)) {
    if (Object.hasOwn(attachments, key(bucket, path))) continue;
    const url = await ctx.store.photo(bucket, path);
    const response = await fetcher(url, { redirect: 'error', cache: 'no-store' });
    if (!response.ok) throw new UserError('Um anexo não pôde ser exportado. A cópia não foi criada.');
    const stream = response.body?.getReader();
    if (!stream) throw new UserError('Um anexo não pôde ser exportado.');
    const chunks = [];
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      bytes += value.length;
      if (bytes > maxBytes) {
        await stream.cancel();
        throw new UserError('Os anexos excedem o limite de 18 MB para esta cópia.');
      }
      chunks.push(value);
    }
    const body = new Uint8Array(await new Blob(chunks).arrayBuffer());
    const mime = response.headers.get('content-type')?.split(';')[0];
    const data = 'data:' + mime + ';base64,' + encode(body);
    if (!imagePrefix.test(data)) throw new UserError('Um anexo não é uma foto suportada.');
    attachments[key(bucket, path)] = data;
  }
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
  const expected = new Set();
  for (const { bucket, path } of refs(input.legacy)) {
    if (typeof path !== 'string' || !pathMatch.test(path) || !path.startsWith(owner + '/')) throw invalid();
    expected.add(key(bucket, path));
  }
  const attached = Object.entries(input.attachments);
  if (attached.length !== expected.size || attached.some(([name,data]) => !expected.has(name) || !imagePrefix.test(data))) throw invalid();
  let total = 0;
  for (const [name, data] of attached) {
    const [header, payload] = data.split(',');
    if (payload.length % 4 !== 0) throw invalid();
    total += Math.floor(payload.length * 3 / 4) - (payload.endsWith('==') ? 2 : Number(payload.endsWith('=')));
    const extension = name.split('.').at(-1);
    const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[extension];
    if (header !== 'data:' + mime + ';base64') throw invalid();
    const signature = { png: [137,80,78,71,13,10,26,10], jpg: [255,216,255], webp: [82,73,70,70] }[extension];
    let head;
    try { head = atob(payload.slice(0, 16)); } catch { throw invalid(); }
    if (total > maxBytes || !signature || !signature.every((byte, index) => head.charCodeAt(index) === byte) ||
        (extension === 'webp' && head.slice(8, 12) !== 'WEBP')) throw invalid();
  }
  const planner = JSON.stringify(input.planner);
  const count = await ctx.planner.inspectBackup(planner);
  return { input, planner, count: count + legacyTables.reduce((sum, table) => sum + input.legacy[table].length, 0) };
}

export async function restoreFull(ctx, inspected) {
  const { input, planner } = await inspectFull(ctx, inspected.input);
  for (const [name, data] of Object.entries(input.attachments)) {
    const slash = name.indexOf('/');
    const match = data.match(/^data:([^;]+);base64,(.+)$/);
    const blob = new Blob([Uint8Array.from(atob(match[2]), value => value.charCodeAt(0))], { type: match[1] });
    await ctx.store.restoreAttachment(name.slice(0, slash), name.slice(slash+1), blob);
  }
  return ctx.planner.restoreFull(planner, input.legacy);
}
