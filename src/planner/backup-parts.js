import { sealBackup, openBackup } from './encrypted-backup.js';
import { UserError } from '../errors.js';

const encoder = new TextEncoder();
const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))),
  byte => byte.toString(16).padStart(2, '0')).join('');

export async function sealBackupParts(parts, password, write) {
  const entries = [];
  for await (const plain of parts) {
    if (entries.length >= 100 || typeof plain !== 'string' || encoder.encode(plain).length > 8 * 1024 * 1024) {
      throw new UserError('Parte da cópia fora dos limites permitidos.');
    }
    const cipher = await sealBackup(plain, password);
    const index = entries.length;
    entries.push(await digest(cipher));
    await write(index, cipher);
  }
  return sealBackup(JSON.stringify({ format: 'mvo-part-manifest-1', entries }), password);
}

export async function inspectBackupParts(manifest, password, read) {
  const values = JSON.parse(await openBackup(manifest, password));
  if (values.format !== 'mvo-part-manifest-1' || !Array.isArray(values.entries) || values.entries.length > 100 ||
      !values.entries.every(hash => /^[a-f0-9]{64}$/.test(hash))) throw new UserError('Manifesto de cópia inválido.');
  return {
    length: values.entries.length,
    async open(index) {
      const hash = values.entries[index];
      if (!hash) throw new UserError('Parte fora do manifesto.');
      const cipher = await read(index);
      if (typeof cipher !== 'string' || cipher.length > 12 * 1024 * 1024 || await digest(cipher) !== hash) {
        throw new UserError('Parte ausente ou modificada.');
      }
      return openBackup(cipher, password);
    },
  };
}
