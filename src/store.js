// Camada de dados do protótipo 004. Sem credenciais privadas.
export function createStore(db) {
  const tables = new Set(['agenda','habitos','habitos_registros','compras','perfil','conquistas','test_notes']);
  async function owner() {
    const {data,error}=await db.auth.getUser();
    if(error || !data.user) throw new Error('Sessão inválida. Entre novamente.');
    return data.user.id;
  }
  function table(name){if(!tables.has(name)) throw new Error('Tabela inválida');return db.from(name);}
  function unwrap(result){if(result.error) throw result.error;return result.data;}
  return {
    async list(name){const uid=await owner();return unwrap(await table(name).select('*').eq('user_id',uid));},
    async add(name,fields){const uid=await owner();return unwrap(await table(name).insert({...fields,user_id:uid}).select().single());},
    async update(name,id,fields){const uid=await owner();const {user_id,id:ignored,...safe}=fields;return unwrap(await table(name).update(safe).eq('user_id',uid).eq(name==='perfil'?'user_id':'id',id).select().single());},
    async profile(fields){const uid=await owner();return unwrap(await table('perfil').upsert({...fields,user_id:uid},{onConflict:'user_id'}).select().single());},
    async record(habitId,date,status){const uid=await owner();return unwrap(await table('habitos_registros').upsert({user_id:uid,habito_id:habitId,data:date,status},{onConflict:'habito_id,data'}).select().single());},
    async upload(bucket,file){const uid=await owner();if(!['fotos-perfil','fotos-conquistas'].includes(bucket))throw new Error('Destino inválido');const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];if(!ext||file.size>(bucket==='fotos-perfil'?5:10)*1024*1024)throw new Error('Imagem inválida ou muito grande');const path=uid+'/'+crypto.randomUUID()+'.'+ext;unwrap(await db.storage.from(bucket).upload(path,file,{upsert:false,contentType:file.type}));return path;},
    async photo(bucket,path){const uid=await owner();if(!['fotos-perfil','fotos-conquistas'].includes(bucket)||!path.startsWith(uid+'/'))throw new Error('Foto inválida');return unwrap(await db.storage.from(bucket).createSignedUrl(path,300)).signedUrl;}
  };
}
