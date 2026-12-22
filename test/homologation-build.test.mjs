import assert from 'node:assert/strict';
import test from 'node:test';
import { createECDH } from 'node:crypto';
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
  await assert.rejects(buildHomologation({out:join(dir,'invalid-push'),url:'https://ficticio.supabase.co',
    key:'sb_publishable_teste',version:'v1',pushKey:Buffer.alloc(32).toString('base64url')}),/chave pública VAPID/);
  const out = await buildHomologation({out:join(dir,'static'),url:'https://ficticio.supabase.co',key:'sb_publishable_teste',version:'v1'});
  const files = await readdir(out,{recursive:true});
  assert.ok(files.includes('_headers'));
  const appleIcon = await readFile(join(out,'apple-touch-icon.png'));
  assert.equal(appleIcon.readUInt32BE(16),180);
  assert.equal(appleIcon.readUInt32BE(20),180);
  const iconData = 'data:image/png;base64,' + appleIcon.toString('base64');
  const html = await readFile(join(out,'index.html'),'utf8');
  assert.ok(html.includes('sizes="180x180" href="/apple-touch-icon.png"'));
  assert.ok(html.includes(iconData));
  const manifest = JSON.parse(await readFile(join(out,'manifest.webmanifest'),'utf8'));
  assert.ok(manifest.icons.some(icon => icon.sizes === '180x180' && icon.src === iconData));
  for (const font of ['playfairdisplay','plusjakartasans']) {
    const data = await readFile(join(out,'public/fonts',font + '.woff2'));
    assert.equal(data.subarray(0,4).toString(),'wOF2');
    assert.match(await readFile(join(out,'public/fonts',font + '-OFL.txt'),'utf8'),/SIL OPEN FONT LICENSE/i);
  }

  assert.ok(!files.some(path => /(^|\/)(?:\.env|deployment\.js|client\.js|fake-supabase\.mjs)$/.test(path)));
  const config = await readFile(join(out,'src/bootstrap.js'),'utf8');
  assert.ok(config.includes('https://ficticio.supabase.co'));
  assert.ok(config.includes('sb_publishable_teste'));
  assert.ok(!config.includes(admin));
  assert.match(config,/pushKey:null/);
  const pair = createECDH('prime256v1');
  const pushKey = pair.generateKeys('base64url');
  const withPush = await buildHomologation({out:join(dir,'push'),url:'https://ficticio.supabase.co',
    key:'sb_publishable_teste',version:'v2',pushKey});
  const pushConfig = await readFile(join(withPush,'src/bootstrap.js'),'utf8');
  assert.ok(pushConfig.includes(pushKey));
  assert.ok(!pushConfig.includes(pair.getPrivateKey('base64url')));

  assert.match(await readFile(join(out,'mvo-sw.js'),'utf8'),/mvo-shell-offline-v1/);
});
