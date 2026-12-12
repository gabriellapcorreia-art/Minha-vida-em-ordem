export function createClient(options) {
  const demo = options?.demo === true;
  const storagePrefix = demo ? 'mvo-preview-2027' : 'test';
  const dbKey = storagePrefix + '-db';
  const authKey = storagePrefix + '-auth';
  const photosKey = storagePrefix + '-photos';
  const tables = ['agenda', 'habitos', 'habitos_registros', 'compras', 'perfil', 'conquistas', 'test_notes'];
  const seed = Object.fromEntries(tables.map(table => [table, []]));
  seed.test_notes.push({ id: 'note-1', user_id: 'a', content: 'Nota anterior <b>preservada</b>', created_at: '2026-12-10T00:00:00Z' });
  if (demo) {
    const today = new Date().toISOString();
    const common = { user_id: 'a', created_at: today };
    seed.agenda.push({ ...common, id: 'agenda-1', titulo: 'Planejar a semana', inicio: today, categoria: 'Pessoal', status: 'agendado' });
    seed.habitos.push({ ...common, id: 'habito-1', nome: 'Leitura', ativo: true, periodo: 'noite', categoria: 'Pessoal' });
    seed.compras.push({ ...common, id: 'compra-1', nome: 'Café', quantidade: 1, unidade: 'pacote', comprado: false });
  }
  const data = JSON.parse(localStorage.getItem(dbKey) ?? JSON.stringify(seed));
  const photos = JSON.parse(localStorage.getItem(photosKey) ?? '{}');
  let user = localStorage.getItem(authKey);
  let listener;
  const save = () => localStorage.setItem(dbKey, JSON.stringify(data));
  const emit = event => listener(event, user ? { user: { id: user } } : null);
  const result = data => ({ data, error: null });

  return {
    auth: {
      onAuthStateChange(callback) {
        listener = callback;
        queueMicrotask(() => emit('INITIAL_SESSION'));
      },
      async getUser() {
        if (!demo && localStorage.getItem('test-auth-revoked') === 'yes') {
          return { data: { user: null }, error: { status: 403, code: 'session_not_found' } };
        }
        return result({ user: user ? { id: user } : null });
      },
      async signInWithPassword({ email, password }) {
        if (password !== 'teste' || !['a@example.invalid', 'b@example.invalid', 'c@example.invalid'].includes(email)) return { error: {} };
        user = email[0];
        localStorage.setItem(authKey, user);
        emit('SIGNED_IN');
        return result({});
      },
      async signOut() {
        user = null;
        localStorage.removeItem(authKey);
        emit('SIGNED_OUT');
        return result({});
      },
    },
    from(table) {
      const filters = [];
      let operation;
      let payload;
      let conflict;
      let offset;
      let limit;
      let order;
      const query = {
        select() { return query; },
        eq(key, value) { filters.push(row => row[key] === value); return query; },
        order(key) { order = key; return query; },
        range(start, end) { offset = start; limit = end + 1; return query; },
        insert(value) { operation = 'insert'; payload = value; return query; },
        update(value) { operation = 'update'; payload = value; return query; },
        upsert(value, options) { operation = 'upsert'; payload = value; conflict = options.onConflict.split(','); return query; },
        then(resolve) {
          const rows = data[table].filter(row => row.user_id === user && filters.every(filter => filter(row)));
          if (order) rows.sort((a, b) => a[order].localeCompare(b[order]));
          return Promise.resolve(result(rows.slice(offset, limit))).then(resolve);
        },
        async single() {
          const rows = data[table];
          if (operation !== 'update' && payload.user_id !== user) return { error: {} };
          let row = operation === 'update' ? rows.find(row => row.user_id === user && filters.every(filter => filter(row))) :
            operation === 'upsert' ? rows.find(row => row.user_id === user && conflict.every(key => row[key] === payload[key])) : null;
          if (!row && operation === 'update') return { error: {} };
          if (row) Object.assign(row, payload);
          else {
            row = {
              id: crypto.randomUUID(), created_at: new Date().toISOString(), status: 'agendado',
              quantidade: 1, comprado: false, ativo: true, ...payload,
            };
            rows.push(row);
          }
          save();
          return result(row);
        },
      };
      return query;
    },
    storage: {
      from(bucket) {
        return {
          async upload(path, file) {
            if (!user || !path.startsWith(user + '/')) return { error: {} };
            const body = new Uint8Array(await file.arrayBuffer());
            const base64 = btoa(Array.from(body, byte => String.fromCharCode(byte)).join(''));
            photos[bucket + '/' + path] = 'data:' + file.type + ';base64,' + base64;
            localStorage.setItem(photosKey, JSON.stringify(photos));
            return result({ path });
          },
          async createSignedUrl(path) {
            if (!user || !path.startsWith(user + '/') || !photos[bucket + '/' + path]) return { error: {} };
            return result({ signedUrl: photos[bucket + '/' + path] });
          },
        };
      },
    },
  };
}
