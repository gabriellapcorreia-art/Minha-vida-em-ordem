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

function asBase64(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  }
  return btoa(binary);
}

// Adaptador de laboratório. O destino deve gravar temporariamente até a inspeção terminar.
export async function sealDocument(blob, password, write, blockBytes = 4 * 1024 * 1024, binding) {
  if (!(blob instanceof Blob) || !Number.isInteger(blockBytes) || blockBytes < 1 || blockBytes > 4 * 1024 * 1024 ||
      Math.ceil(blob.size / blockBytes) > 99) throw new UserError('Documento fora do limite segmentado.');
  async function* parts() {
    yield JSON.stringify({ format: 'mvo-document-parts-1', size: blob.size, contentType: blob.type, blockBytes, ...(binding && {binding}) });
    for (let start = 0; start < blob.size; start += blockBytes) {
      yield asBase64(new Uint8Array(await blob.slice(start, start + blockBytes).arrayBuffer()));
    }
  }
  return sealBackupParts(parts(), password, write);
}

export async function restoreDocument(manifest, password, read, stage) {
  try {
    const archive = await inspectBackupParts(manifest, password, read);
    if (archive.length < 1) throw new UserError('Documento segmentado vazio.');
    const meta = JSON.parse(await archive.open(0));
    if (meta.format !== 'mvo-document-parts-1' || !Number.isSafeInteger(meta.size) || meta.size < 0 ||
        !Number.isInteger(meta.blockBytes) || meta.blockBytes < 1 || meta.blockBytes > 4 * 1024 * 1024 ||
        archive.length !== 1 + Math.ceil(meta.size / meta.blockBytes)) throw new UserError('Metadados de documento inválidos.');
    await stage.inspect?.(meta);
    let offset = 0;
    for (let index = 1; index < archive.length; index++) {
      const bytes = Uint8Array.from(atob(await archive.open(index)), character => character.charCodeAt(0));
      if (bytes.length !== Math.min(meta.blockBytes, meta.size - offset)) throw new UserError('Parte com tamanho inválido.');
      await stage.write(bytes, offset);
      offset += bytes.length;
    }
    await stage.commit();
    return { size: meta.size };
  } catch (error) {
    await stage.abort();
    throw error;
  }
}
