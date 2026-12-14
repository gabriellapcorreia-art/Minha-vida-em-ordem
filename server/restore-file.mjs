import { link, mkdtemp, open, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function privateFileStage(destination) {
  const temporary = await mkdtemp(join(dirname(destination), '.mvo-restore-'));
  const stagingPath = join(temporary,'document');
  let file;
  try {
    file = await open(stagingPath,'wx',0o600);
  } catch (error) {
    await rm(temporary,{recursive:true,force:true});
    throw error;
  }
  let closed = false;
  async function close() {
    if (!closed) {
      closed = true;
      await file.close();
    }
  }
  async function abort() {
    await close();
    await rm(temporary,{recursive:true,force:true});
  }
  return {
    async write(bytes,position) {
      let written = 0;
      while (written < bytes.byteLength) {
        const {bytesWritten} = await file.write(bytes,written,bytes.byteLength - written,position + written);
        if (bytesWritten === 0) throw new Error('A gravação do documento foi interrompida.');
        written += bytesWritten;
      }
    },
    async commit() {
      await file.sync();
      await close();
      await link(stagingPath,destination);
      await rm(temporary,{recursive:true,force:true});
    },
    abort,
  };
}
