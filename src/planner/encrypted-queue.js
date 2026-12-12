import { sealBackup, openBackup } from './encrypted-backup.js';
import { UserError } from '../errors.js';

export function encryptedQueue({ storage, owner, passphrase, optIn = false, locks = globalThis.navigator?.locks }) {
  if (!optIn || !owner || typeof passphrase !== 'string' || passphrase.length < 12 || !locks) {
    throw new UserError('A fila privada exige ativação, senha e suporte a travas locais.');
  }
  const key = 'mvo-offline-queue:' + owner;
  const lock = callback => locks.request(key, callback);
  async function read() {
    const cipher = storage.getItem(key);
    if (!cipher) return [];
    const parsed = JSON.parse(await openBackup(cipher, passphrase));
    if (parsed.owner !== owner || parsed.version !== 1 || !Array.isArray(parsed.items) || parsed.items.length > 30) {
      throw new UserError('Fila protegida inválida.');
    }
    return parsed.items;
  }
  async function write(items) {
    if (!items.length) storage.removeItem(key);
    else storage.setItem(key, await sealBackup(JSON.stringify({ version: 1, owner, items }), passphrase));
  }
  return {
    enqueue(command) {
      return lock(async () => {
        const items = await read();
        if (typeof command !== 'string' || !command.trim() || command.length > 1200 || items.length >= 30) {
          throw new UserError('Confira o comando e o limite da fila.');
        }
        const id = crypto.randomUUID();
        items.push({ id, command: command.trim(), date: new Date().toISOString() });
        await write(items);
        return id;
      });
    },
    review: () => lock(read),
    acknowledge(id) {
      return lock(async () => {
        const items = await read();
        await write(items.filter(item => item.id !== id));
      });
    },
    clear: () => lock(() => storage.removeItem(key)),
  };
}
