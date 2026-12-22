import { deflateSync, crc32 } from 'node:zlib';

function chunk(name, bytes) {
  const type = Buffer.from(name);
  const info = Buffer.alloc(8);
  info.writeUInt32BE(bytes.length);
  info.writeUInt32BE(crc32(Buffer.concat([type, bytes])), 4);
  return Buffer.concat([info.subarray(0, 4), type, bytes, info.subarray(4)]);
}
const starPoints = [[.50,0],[.62,.37],[1,.50],[.62,.63],[.50,1],[.38,.63],[0,.50],[.38,.37]];

function insideStar(x, y, left, top, width) {
  const pointX = (x - left) / width;
  const pointY = (y - top) / width;
  let inside = false;
  for (let index = 0; index < starPoints.length; index++) {
    const [ax, ay] = starPoints[index];
    const [bx, by] = starPoints[(index + 1) % starPoints.length];
    if ((ay > pointY) !== (by > pointY) && pointX < ax + (bx - ax) * (pointY - ay) / (by - ay)) {
      inside = !inside;
    }
  }
  return inside;
}

export function appIcon(size) {
  if (![180, 192, 512].includes(size)) throw new Error('Tamanho de ícone inválido.');
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8; header[9] = 2;
  const stride = size * 3 + 1;
  const png = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const pointX = (x + .5) / size;
    const pointY = (y + .5) / size;
    const primary = insideStar(pointX, pointY, .17, .29, .49);
    const secondary = insideStar(pointX, pointY, .58, .17, .25);
    const color = primary ? [252,246,241] : secondary ? [232,205,194] : [98,56,88];
    png.set(color,y * stride + 1 + x * 3);
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(png)), chunk('IEND', Buffer.alloc(0))]);
}
