// V100: upgrade one-shot V93 -> V98 + V99 UX do laboratório habitual. Nunca reutilizar após aplicar 0015.
// Compilação ocorre antes deste script. Falha fechada; backup e prova de alvo antes do DDL.
// Apenas Prisma CLI oficial. Não usar fallback SQL, seed, restauração automática ou novo banco.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, realpathSync, readFileSync, writeFileSync, mkdirSync, chmodSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { gzipSync, gunzipSync } from 'node:zlib';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

const origin='https://stormy-lightgray-antelope-99.hostingersite.com';
const root='/home/u652709005/domains/stormy-lightgray-antelope-99.hostingersite.com/nine-lab-private';
const storage=root+'/e7-storage';
const target='u652709005_nine_e7_hom';
const expectedUser='u652709005_ninee7hom';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
const quote=n=>{assert(/^[a-zA-Z0-9_]+$/.test(n),'Identificador não previsto');return '`'+n+'`'};
const verifiedDir=path=>{const s=lstatSync(path);assert(s.isDirectory()&&s.uid===process.getuid()&&(s.mode&0o077)===0&&realpathSync(path)===path,'Diretório privado inválido');};
const volatile=new Set(['Session','LoginWindow','_prisma_migrations']);
const names=[
 '202612170001_initial','202612170002_person_reference','202612170003_access_revision',
 '202612170004_e7_1_commercial_agenda','202612180005_e7_2_production_contracts',
 '202612180006_e7_2_bfix_document_owner_team','202612180007_e7_3_financeiro',
 '202612180008_e7_3_cfix','202612180009_e7_5_notifications',
 '202612180010_artist_responsibility_defaults','202612190011_artist_management','202612190012_command_intent',
 '202612210013_dual_riders_camarim','202612210014_v97_1_pre_e8_foundations','202612220015_v98_pre_pilot_hardening',
];
const migrations=names.map((name,i)=>{
 const bytes=readFileSync('prisma/migrations/'+name+'/migration.sql');
 const sql=bytes.toString('utf8');
 const checksum=sha(bytes);
 const acceptable=i<3?[checksum,sha(Buffer.from(sql.replace(/\r?\n/g,'\r\n')))]:[checksum];
 return {name,sql,checksum,acceptable};
});
async function history(db){return await db.query('SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY migration_name');}
function assertHistory(rows,n) {
 assert.equal(rows.length,n,'Histórico inesperado: preservar e investigar');
 for(let i=0;i<n;i++){
  const row=rows[i],m=migrations[i];
  assert(row.migration_name===m.name&&row.finished_at&&row.rolled_back_at===null&&m.acceptable.includes(row.checksum),'Histórico/checksum divergente');
 }
}
async function columns(db) {
 const rows=await db.query('SELECT TABLE_NAME AS t,COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION');
 const out={};
 for(const {t,c} of rows)(out[t]??=[]).push(c);
 return out;
}
async function fingerprint(db,shape){
 const result={};
 for(const [table,cols] of Object.entries(shape)){
  if(volatile.has(table))continue;
  const rows=await db.query('SELECT '+cols.map(quote).join(', ')+' FROM '+quote(table));
  const items=rows.map(row=>json(cols.map(c=>row[c]))).sort();
  const hash=createHash('sha256');for(const row of items)hash.update(row+'\n');
  result[table]={count:items.length,sha:hash.digest('hex')};
 }
 return result;
}
async function prepare(){
 assert.equal(process.env.E7_HOSTINGER_HOMOLOGATION,'yes');
 assert.equal(process.env.E7_SYNTHETIC,'yes');
 assert.equal(process.env.E7_ORIGIN,origin);
 assert.equal(process.env.E7_DB_NAME,target);
 assert.equal(process.env.E7_DB_USER,expectedUser);
 assert.equal(process.env.E7_STORAGE_DIR,storage);
 const config=dbConfig();
 assert.equal(config.database,target);
 const localDirs=readdirSync('prisma/migrations',{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name).sort();
 assert.deepEqual(localDirs,names);
 verifiedDir(root);verifiedDir(storage);
 // O preflight privado preserva a árvore de origem V93; não confiar em ZIP público.
 const preflights=readdirSync(root).filter(n=>/^v100-preflight-[0-9TZ-]+$/.test(n)).sort();
 assert(preflights.length>0,'Backup V93 de origem não confirmado');
 const preflight=root+'/'+preflights.at(-1);verifiedDir(preflight);
 const manifest=JSON.parse(readFileSync(preflight+'/manifest.json','utf8'));
 for(const [name,key] of [['source.tar.gz','sourceSha256'],['database.sql.gz','databaseSha256'],['storage.tar.gz','storageSha256']]){
  const path=preflight+'/'+name,st=lstatSync(path);
  assert(st.isFile()&&st.uid===process.getuid()&&(st.mode&0o077)===0&&realpathSync(path)===path);
  assert.equal(sha(readFileSync(path)),manifest[key],'Backup de preflight divergente');
 }
 console.log('Backup prévio V93 verificado:',preflights.at(-1));
 const db=await mariadb.createConnection({...config,multipleStatements:true});
 let locked=false;
 try {
  console.log('Alvo habitual exclusivo confirmado:',await assertSynthetic(db));
  const [l]=await db.query("SELECT GET_LOCK('nine-e7-v100-upgrade',10) AS acquired");
  assert.equal(Number(l.acquired),1);
  locked=true;
  const hist=await history(db);assertHistory(hist,12);
  const shape=await columns(db);
  assert.equal(Object.keys(shape).length,50,'Schema inicial V93 esperado');
  assert(shape.CommandIntent&&!shape.AccountToken&&!shape.CalendarSyncItem);
  const [canonical]=await db.query("SELECT COUNT(*) AS n FROM Organization WHERE participates=1 AND name='Nine'");
  assert.equal(Number(canonical.n),1,'Organização Nine ausente ou ambígua; abortar antes do DDL');
  const before=await fingerprint(db,shape);
  // O dump é somente da base de homologação: credencial permanece em env do processo.
  const backup=root+'/v100-before-'+new Date().toISOString().replace(/[:.]/g,'-');
  mkdirSync(backup,{mode:0o700});verifiedDir(backup);
  const dumpArgs=['--protocol=SOCKET','--socket='+config.socketPath,'--user='+config.user,'--single-transaction','--skip-lock-tables','--quick',target];
  const dumpEnv={...process.env,MYSQL_PWD:config.password};
  let dump=spawnSync('mariadb-dump',dumpArgs,{env:dumpEnv,encoding:null,maxBuffer:64*1024*1024,timeout:90000});
  if(dump.error?.code==='ENOENT')dump=spawnSync('mysqldump',dumpArgs,{env:dumpEnv,encoding:null,maxBuffer:64*1024*1024,timeout:90000});
  assert.equal(dump.status,0,'Dump exclusivo falhou, sem DDL');
  assert(dump.stdout?.length>0,'Dump vazio');
  const dumpText=dump.stdout.toString('utf8');
  assert.equal((dumpText.match(/^CREATE TABLE /gm)||[]).length,50,'Dump incompleto');
  assert(/Dump completed/i.test(dumpText),'Marcador final ausente');
  const dbGzip=gzipSync(dump.stdout);
  assert.equal(sha(gunzipSync(dbGzip)),sha(dump.stdout),'Checksum do gzip não coincide');
  writeFileSync(backup+'/v93-before.sql.gz',dbGzip,{flag:'wx',mode:0o600});
  const tar=spawnSync('tar',['-czf',backup+'/e7-storage-before.tar.gz','-C',root,'e7-storage'],{stdio:'ignore',timeout:90000});
  assert.equal(tar.status,0,'Backup de anexos falhou, sem DDL');
  chmodSync(backup+'/e7-storage-before.tar.gz',0o600);
  const tarVerify=spawnSync('tar',['-tzf',backup+'/e7-storage-before.tar.gz'],{stdio:'ignore',timeout:90000});
  assert.equal(tarVerify.status,0,'Backup de anexos inválido, sem DDL');
  const storageSha=sha(readFileSync(backup+'/e7-storage-before.tar.gz'));
  const backupInfo={databaseSha256:sha(dbGzip),databaseBytes:dbGzip.length,storageSha256:storageSha,storageBytes:lstatSync(backup+'/e7-storage-before.tar.gz').size,sourcePreflight:preflights.at(-1),originalTables:Object.keys(shape).length,before};
  writeFileSync(backup+'/manifest.json',JSON.stringify(backupInfo,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log('Backup V93 confirmado antes de DDL:',JSON.stringify({directory:backup.split('/').at(-1),sqlBytes:backupInfo.databaseBytes,sqlSha256:backupInfo.databaseSha256,storageBytes:backupInfo.storageBytes,storageSha256:storageSha,tables:backupInfo.originalTables}));
  assert.deepEqual(await fingerprint(db,shape),before,'Dados alterados durante backup: não migrar');
  // Não reexecutar seed, não redefinir logins, não alterar configurações.
  const native=spawnSync(process.execPath,['scripts/migrate.mjs','deploy'],{env:process.env,encoding:'utf8',maxBuffer:1024*1024,timeout:120000});
  assert.equal(native.status,0,'Prisma CLI não concluiu; não reaplicar nem restaurar automaticamente');
  assertHistory(await history(db),15);
  const after=await fingerprint(db,shape);
  assert.deepEqual(after,before,'Dados em colunas preexistentes divergentes');
  const newShape=await columns(db);
  assert.equal(Object.keys(newShape).length,55,'Schema final com 55 tabelas esperado');
  for(const table of ['AccountToken','ClientAccessRequest','FeedbackReport','Announcement','CalendarSyncItem'])assert(newShape[table]);
  const [nine]=await db.query("SELECT COUNT(*) AS n FROM Organization WHERE systemKey='NINE' AND participates=1");
  assert.equal(Number(nine.n),1);
  const [accounts]=await db.query("SELECT COUNT(*) AS n FROM Account WHERE (active=1 AND lifecycleStatus<>'ACTIVE') OR (active=0 AND lifecycleStatus<>'DISABLED')");
  assert.equal(Number(accounts.n),0,'Estado das contas legadas divergente');
  const mode='Prisma CLI oficial';
  await assertSynthetic(db);
  writeFileSync(backup+'/upgrade-result.json',JSON.stringify({mode,verifiedTables:Object.keys(before).length,allOriginalColumnsIdentical:true,originalFixtureAccounts:before.Account?.count,originalShows:before.Show?.count,originalPrivateDocuments:before.PrivateDocument?.count},null,2)+'\n',{flag:'wx',mode:0o600});
  console.log('Upgrade V100 confirmado:',JSON.stringify({mode,verifiedTables:Object.keys(before).length,originalFixtureAccounts:before.Account?.count,originalShows:before.Show?.count,originalPrivateDocuments:before.PrivateDocument?.count,allOriginalColumnsIdentical:true}));
 } finally {
  if(locked)await db.query("SELECT RELEASE_LOCK('nine-e7-v100-upgrade')");
  await db.end();
 }
}
prepare().catch(e=>{
 console.error('V100 suspenso:',e.code??e.name,e.name==='AssertionError'&&typeof e.message==='string'?e.message:'Falha controlada; preservar backup, estado e investigar.');
 process.exitCode=1;
});
