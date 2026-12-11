export function createClient() {
  const tables = ['agenda', 'habitos', 'habitos_registros', 'compras', 'perfil', 'conquistas', 'test_notes'];
  const seed = Object.fromEntries(tables.map(table => [table, []]));
  seed.test_notes.push({ id: 'note-1', user_id: 'a', content: 'Nota anterior <b>preservada</b>', created_at: '2026-12-10T00:00:00Z' });
  const data = JSON.parse(localStorage.getItem('test-db') ?? JSON.stringify(seed));
  let user = localStorage.getItem('test-auth');
  let listener;
  const save = () => localStorage.setItem('test-db', JSON.stringify(data));
  const emit = event => listener(event, user ? { user: { id: user } } : null);
  const result = data => ({ data, error: null });

  return {
    auth: {
      onAuthStateChange(callback) {
        listener = callback;
        queueMicrotask(() => emit('INITIAL_SESSION'));
      },
      async getUser() {
        return result({ user: user ? { id: user } : null });
      },
      async signInWithPassword({ email, password }) {
        if (password !== 'teste') return { error: {} };
        user = email[0];
        localStorage.setItem('test-auth', user);
        emit('SIGNED_IN');
        return result({});
      },
      async signOut() {
        user = null;
        localStorage.removeItem('test-auth');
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
      from() {
        return {
          async upload(path) { return path.startsWith(user + '/') ? result({ path }) : { error: {} }; },
          async createSignedUrl(path) {
            if (!path.startsWith(user + '/')) return { error: {} };
            return result({ signedUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQMcAAAAASUVORK5CYII=' });
          },
        };
      },
    },
  };
}
