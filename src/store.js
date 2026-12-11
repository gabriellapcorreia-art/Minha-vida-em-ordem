// Camada de dados do protótipo 004, originalmente criada pela Aurora.
const tables = new Set(['agenda', 'habitos', 'habitos_registros', 'compras', 'perfil', 'conquistas', 'test_notes']);
const bucketLimits = new Map([['fotos-perfil', 5], ['fotos-conquistas', 10]]);
const extensions = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);
const pageSize = 500;

export function createStore(db, expectedUserId) {
  async function owner() {
    const { data, error } = await db.auth.getUser();
    if (error || !data?.user) throw new Error('Sessão inválida. Entre novamente.');
    if (expectedUserId && data.user.id !== expectedUserId) throw new Error('A sessão mudou.');
    return data.user.id;
  }

  function table(name) {
    if (!tables.has(name)) throw new Error('Tabela inválida.');
    return db.from(name);
  }

  function unwrap(result) {
    if (result.error) throw result.error;
    return result.data;
  }

  return {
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
      if (!limit) throw new Error('Destino inválido.');
      const ext = extensions.get(file.type);
      if (!ext || !file.size || file.size > limit * 1024 * 1024) {
        throw new Error('Use uma imagem JPEG, PNG ou WebP de até ' + limit + ' MB.');
      }
      const path = uid + '/' + crypto.randomUUID() + '.' + ext;
      unwrap(await db.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type }));
      return path;
    },
    async photo(bucket, path) {
      const uid = await owner();
      if (!bucketLimits.has(bucket) || !path.startsWith(uid + '/')) throw new Error('Foto inválida.');
      return unwrap(await db.storage.from(bucket).createSignedUrl(path, 300)).signedUrl;
    },
  };
}
