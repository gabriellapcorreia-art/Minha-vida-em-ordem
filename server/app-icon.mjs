import { deflateSync, crc32 } from 'node:zlib';

function chunk(name, bytes) {
  const type = Buffer.from(name);
  const info = Buffer.alloc(8);
  info.writeUInt32BE(bytes.length);
  info.writeUInt32BE(crc32(Buffer.concat([type, bytes])), 4);
  return Buffer.concat([info.subarray(0, 4), type, bytes, info.subarray(4)]);
}
export function appIcon(size) {
  if (![192, 512].includes(size)) throw new Error('Tamanho de ícone inválido.');
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8; header[9] = 2;
  const stride = size * 3 + 1;
  const png = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const star = (cx,cy,radius) =>
      (Math.abs(x / size - cx) / radius) ** .75 + (Math.abs(y / size - cy) / radius) ** .75 <= 1;
    const color = star(.43,.55,.25) ? [252,246,241] : star(.70,.31,.12) ? [232,205,194] : [98,56,88];
    png.set(color,y * stride + 1 + x * 3);
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(png)), chunk('IEND', Buffer.alloc(0))]);
}
