import { UserError, sessionRejected } from './errors.js';
// Camada de dados do protótipo 004, originalmente criada pela Aurora.
const tables = new Set(['agenda', 'habitos', 'habitos_registros', 'compras', 'perfil', 'conquistas', 'test_notes']);
const bucketLimits = new Map([['fotos-perfil', 5], ['fotos-conquistas', 10]]);
const extensions = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);
const pageSize = 500;

async function declaredImageMatches(file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const at = (offset, signature) => signature.every((byte, index) => bytes[offset + index] === byte);
  switch (file.type) {
    case 'image/jpeg': return at(0, [255, 216, 255]);
    case 'image/png': return at(0, [137, 80, 78, 71, 13, 10, 26, 10]);
    case 'image/webp': return at(0, [82, 73, 70, 70]) && at(8, [87, 69, 66, 80]);
    default: return false;
  }
}


export function createStore(db, expectedUserId, onSessionRejected) {
  let pendingOwner;
  function owner() {
    pendingOwner ??= verifyOwner().finally(() => { pendingOwner = undefined; });
    return pendingOwner;
  }

  async function verifyOwner() {
    const { data, error } = await db.auth.getUser();
    if (error && !sessionRejected(error)) throw error;
    if (!data?.user || (expectedUserId && data.user.id !== expectedUserId) || error) {
      onSessionRejected?.();
      throw new UserError('Sessão inválida. Entre novamente.');
    }
    return data.user.id;
  }

  function table(name) {
    if (!tables.has(name)) throw new UserError('Tabela inválida.');
    return db.from(name);
  }

  function unwrap(result) {
    if (result.error?.code === '23P01') throw new UserError('Já existe um compromisso nesse horário. Escolha outro intervalo.');
    if (result.error) throw result.error;
    return result.data;
  }

  return {
    verifySession: owner,
    async pushDevice(subscription, enabled) {
      const uid = await owner();
      if (!subscription || typeof subscription.endpoint !== 'string' || !subscription.endpoint.startsWith('https://') ||
          subscription.endpoint.length > 1500) throw new UserError('Inscrição inválida.');
      const devices = db.from('mvo_push_devices');
      const prior = unwrap(await devices.select('id').eq('endpoint', subscription.endpoint).eq('user_id', uid).maybeSingle());
      if (prior) return unwrap(await devices.update({ enabled }).eq('id', prior.id).eq('user_id', uid));
      if (enabled) return unwrap(await devices.insert({ user_id: uid, endpoint: subscription.endpoint, keys: subscription.keys, enabled }));
    },
    async list(name) {
      const uid = await owner();
      const key = name === 'perfil' ? 'user_id' : 'id';
      const rows = [];
      for (let start = 0; ; start += pageSize) {
        const page = unwrap(await table(name).select('*').eq('user_id', uid).order(key).range(start, start + pageSize - 1));
        rows.push(...page);
        if (page.length < pageSize) return rows;
      }
    },
    async add(name, fields) {
      const uid = await owner();
      return unwrap(await table(name).insert({ ...fields, user_id: uid }).select().single());
    },
    async update(name, id, fields) {
      const uid = await owner();
      const { user_id: ignoredOwner, id: ignoredId, ...safe } = fields;
      const key = name === 'perfil' ? 'user_id' : 'id';
      return unwrap(await table(name).update(safe).eq('user_id', uid).eq(key, id).select().single());
    },
    async profile(fields) {
      const uid = await owner();
      return unwrap(await table('perfil').upsert({ ...fields, user_id: uid }, { onConflict: 'user_id' }).select().single());
    },
    async record(habitId, date, status) {
      const uid = await owner();
      const fields = { user_id: uid, habito_id: habitId, data: date, status };
      return unwrap(await table('habitos_registros').upsert(fields, { onConflict: 'habito_id,data' }).select().single());
    },
    async upload(bucket, file) {
      const uid = await owner();
      const limit = bucketLimits.get(bucket);
      if (!limit) throw new UserError('Destino inválido.');
      const ext = extensions.get(file.type);
      if (!ext || !file.size || file.size > limit * 1024 * 1024) {
        throw new UserError('Use uma imagem JPEG, PNG ou WebP de até ' + limit + ' MB.');
      }
      if (!await declaredImageMatches(file)) throw new UserError('O conteúdo do arquivo não corresponde ao formato da imagem.');
      const path = uid + '/' + crypto.randomUUID() + '.' + ext;
      unwrap(await db.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type }));
      return path;
    },
    async restoreAttachment(bucket, path, file) {
      const uid = await owner();
      const limit = bucketLimits.get(bucket);
      const ext = extensions.get(file.type);
      if (!limit || !ext || !path.startsWith(uid + '/') || !path.endsWith('.' + ext) ||
          file.size > limit * 1024 * 1024 || !await declaredImageMatches(file)) throw new UserError('Foto de backup inválida.');
      const storage = db.storage.from(bucket);
      const uploaded = await storage.upload(path, file, { upsert: false, contentType: file.type });
      if (!uploaded.error) return;
      const signed = unwrap(await storage.createSignedUrl(path, 30)).signedUrl;
      const response = await fetch(signed, { redirect: 'error', cache: 'no-store' });
      if (!response.ok) throw uploaded.error;
      const current = new Uint8Array(await response.arrayBuffer());
      const incoming = new Uint8Array(await file.arrayBuffer());
      if (current.length !== incoming.length || current.some((byte, index) => byte !== incoming[index])) {
        throw new UserError('A foto já existe com conteúdo diferente. A restauração não substituiu o arquivo.');
      }
    },
    async reserveWorkspaceRestore(path) {
      const uid = await owner();
      if (!path.startsWith(uid + '/')) throw new UserError('Anexo privado inválido.');
      unwrap(await db.rpc('mvo_reserve_attachment_restore',{object_path:path}));
    },
    async restoreWorkspaceDocument(path,file) {
      const uid = await owner();
      const ext = file.type === 'application/pdf' ? 'pdf' : extensions.get(file.type);
      const parts = path.split('/');
      if (parts.length !== 3 || parts[0] !== uid || !['pdf','jpg','png'].includes(ext) ||
          !/^[a-f0-9-]{36}$/.test(parts[1]) || !/^[a-f0-9-]{36}$/.test(parts[2].split('.')[0]) ||
          !parts[2].endsWith('.' + ext) || !file.size || file.size > 10 * 1024 * 1024) {
        throw new UserError('Anexo privado inválido.');
      }
      const isValid = ext === 'pdf' ? await file.slice(0,5).text() === '%PDF-' : await declaredImageMatches(file);
      if (!isValid) throw new UserError('O conteúdo não corresponde ao formato do anexo.');
      const bucket = db.storage.from('documentos-privados');
      const result = await bucket.upload(path,file,{upsert:false,contentType:file.type});
      if (!result.error) return;
      const existing = await bucket.download(path);
      if (existing.error) throw result.error;
      const expected = new Uint8Array(await file.arrayBuffer());
      const actual = new Uint8Array(await existing.data.arrayBuffer());
      if (actual.length !== expected.length || actual.some((byte,i) => byte !== expected[i])) {
        throw new UserError('Já existe um anexo diferente neste destino.');
      }
    },
    async workspaceDocumentBlob(path) {
      const uid = await owner();
      if (!path.startsWith(uid + '/')) throw new UserError('Anexo privado inválido.');
      return unwrap(await db.storage.from('documentos-privados').download(path));
    },
    async workspaceDocumentUrl(path) {
      const uid = await owner();
      if (!path.startsWith(uid + '/')) throw new UserError('Anexo privado inválido.');
      return unwrap(await db.storage.from('documentos-privados').createSignedUrl(path,60)).signedUrl;
    },
    async photo(bucket, path) {
      const uid = await owner();
      if (!bucketLimits.has(bucket) || !path.startsWith(uid + '/')) throw new UserError('Foto inválida.');
      return unwrap(await db.storage.from(bucket).createSignedUrl(path, 300)).signedUrl;
    },
  };
}
