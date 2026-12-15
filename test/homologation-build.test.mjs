import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildHomologation, publicKey } from './homologation-build.mjs';

test('pacote de homologação rejeita chaves administrativas e exclui arquivos de configuração locais',async t => {
  const dir = await mkdtemp(join(tmpdir(),'mvo-build-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const admin = 'a.' + Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url') + '.b';
  assert.throws(() => publicKey(admin),/chave pública/);
  await assert.rejects(buildHomologation({out:join(dir,'invalid'),url:'/backend',key:'sb_publishable_teste',version:'v1'}));
  const out = await buildHomologation({out:join(dir,'static'),url:'https://ficticio.supabase.co',key:'sb_publishable_teste',version:'v1'});
  const files = await readdir(out,{recursive:true});
  assert.ok(files.includes('_headers'));
  assert.ok(!files.some(path => /(^|\/)(?:\.env|deployment\.js|client\.js|fake-supabase\.mjs)$/.test(path)));
  const config = await readFile(join(out,'src/bootstrap.js'),'utf8');
  assert.ok(config.includes('https://ficticio.supabase.co'));
  assert.ok(config.includes('sb_publishable_teste'));
  assert.ok(!config.includes(admin));
  assert.match(await readFile(join(out,'mvo-sw.js'),'utf8'),/mvo-shell-offline-v1/);
});
