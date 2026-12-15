import { UserError } from '../errors.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const rounds = 600000;
const format = 'mvo-sealed-1';
const additionalData = encoder.encode(format);
export const sealLimit = 44 * 1024 * 1024;
const b64 = bytes => {
  const parts = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  return btoa(parts.join(''));
};
const unb64 = text => {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
};
async function key(password, salt, usage) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, material,
    { name: 'AES-GCM', length: 256 }, false, [usage]);
}
export async function sealBackup(payload, password) {
  if (password.length < 12) throw new UserError('Use uma senha de pelo menos 12 caracteres.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const binary = encoder.encode(payload);
  if (binary.length > 32 * 1024 * 1024) throw new UserError('A cópia excede 32 MB.');
  const value = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, await key(password, salt, 'encrypt'), binary);
  return JSON.stringify({ format, salt: b64(salt), iv: b64(iv), value: b64(new Uint8Array(value)) });
}
export async function openBackup(raw, password) {
  if (raw.length > sealLimit) throw new UserError('A cópia excede o tamanho permitido.');
  let data;
  try { data = JSON.parse(raw); } catch { throw new UserError('Cópia inválida.'); }
  if (data?.format !== format) return raw;
  try {
    if (password.length < 12) throw new Error();
    const salt = unb64(data.salt), iv = unb64(data.iv);
    if (salt.length !== 16 || iv.length !== 12) throw new Error();
    return decoder.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData },
      await key(password, salt, 'decrypt'), unb64(data.value)));
  } catch {
    throw new UserError('A senha está incorreta ou a cópia foi alterada.');
  }
}
