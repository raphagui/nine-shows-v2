// Provisionamento focal EXCLUSIVO do novo laboratório V88.
// Não reutiliza o banco V73; não executa CLI Prisma Migrate nem simula seu sucesso.
// Reexecução somente com ledger integral e checksums idênticos; DDL parcial exige investigação.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

const domain = 'civic-darkturquoise-anteater-66.hostingersite.com';
const dbName = 'u652709005_nine_e7_v88';
const dbUser = 'u652709005_ninee7v88';
const privateParent = '/home/u652709005/domains/' + domain + '/nine-v88-private';
const storage = privateParent + '/storage';
const expected = [
  '202612170001_initial', '202612170002_person_reference',
  '202612170003_access_revision', '202612170004_e7_1_commercial_agenda',
  '202612180005_e7_2_production_contracts', '202612180006_e7_2_bfix_document_owner_team',
  '202612180007_e7_3_financeiro', '202612180008_e7_3_cfix',
  '202612180009_e7_5_notifications', '202612180010_artist_responsibility_defaults',
  '202612190011_artist_management', '202612190012_command_intent',
];
const ledger = '_e7_v88_sql_install';
const seedName = 'fixture-initial-v88';
function verifyPrivateDirectory(path) {
  const st = lstatSync(path);
  assert(st.isDirectory() && st.uid === process.getuid() && (st.mode & 0o077) === 0 && realpathSync(path) === path, 'Diretório privado divergente.');
}
async function prepare() {
  assert.equal(process.env.E7_LAB_BOOTSTRAP, 'yes');
  assert.equal(process.env.E7_HOSTINGER_HOMOLOGATION, 'yes');
  assert.equal(process.env.E7_SYNTHETIC, 'yes');
  assert.equal(process.env.E7_ORIGIN, 'https://' + domain);
  assert.equal(process.env.E7_DB_NAME, dbName);
  assert.equal(process.env.E7_DB_USER, dbUser);
  assert.equal(process.env.E7_STORAGE_DIR, storage);
  assert(/^[a-f0-9]{40}$/.test(process.env.E7_FIXTURE_PASSWORD ?? ''), 'Senha sintética ausente.');
  const config = dbConfig();
  assert.equal(config.database, dbName);
  const migrations = readdirSync('prisma/migrations', { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
  assert.deepEqual(migrations, expected);
  const files = expected.map(name => {
    const bytes = readFileSync('prisma/migrations/' + name + '/migration.sql');
    return { name, sql: bytes.toString('utf8'), sha: createHash('sha256').update(bytes).digest('hex') };
  });
  const seedSha = createHash('sha256').update(readFileSync('scripts/seed.ts')).update(readFileSync('scripts/fixture-ids.mjs')).digest('hex');
  const db = await mariadb.createConnection({ ...config, multipleStatements: true });
  let locked = false;
  try {
    console.log('Alvo exclusivo confirmado:', await assertSynthetic(db));
    const [lock] = await db.query("SELECT GET_LOCK('nine-e7-v88-install', 10) AS acquired");
    assert.equal(Number(lock.acquired), 1);
    locked = true;
    const tables = (await db.query('SHOW TABLES')).map(row => Object.values(row)[0]);
    if (tables.length === 0) {
      await db.query('CREATE TABLE ' + ledger + ' (name VARCHAR(100) PRIMARY KEY, checksum CHAR(64) NOT NULL, finished BOOLEAN NOT NULL DEFAULT FALSE)');
      for (const {name, sql, sha} of files) {
        await db.query('INSERT INTO ' + ledger + ' (name, checksum) VALUES (?, ?)', [name, sha]);
        await db.query(sql);
        await db.query('UPDATE ' + ledger + ' SET finished=TRUE WHERE name=?', [name]);
        console.log('SQL versionado aplicado:', name, sha);
      }
    } else {
      assert(tables.includes(ledger), 'Base não vazia sem ledger exclusivo. Nenhuma alteração.');
      const rows = await db.query('SELECT name, checksum, finished FROM ' + ledger);
      assert(rows.length === expected.length || rows.length === expected.length + 1, 'Instalação parcial; preserve e investigue.');
      for (const {name, sha} of files) {
        const row = rows.find(r => r.name === name);
        assert(row && row.checksum === sha && Number(row.finished) === 1, 'SQL anterior incompleto ou checksum divergente.');
      }
      assert(rows.every(r => expected.includes(r.name) || r.name === seedName), 'Ledger contém registro inesperado.');
      console.log('12 SQL versionados já conferidos; sem reaplicação.');
    }
    const after = await db.query("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'");
    assert.equal(Number(after[0].n), 50, 'Contagem de tabelas divergente (49 domínio + ledger).');
    const [prior] = await db.query('SELECT checksum, finished FROM ' + ledger + ' WHERE name=?', [seedName]);
    if (prior) {
      assert(prior.checksum === seedSha && Number(prior.finished) === 1, 'Carga inicial parcial ou divergente.');
      console.log('Carga fictícia já concluída; dados de avaliação preservados.');
    } else {
      const [a] = await db.query('SELECT COUNT(*) AS n FROM Account');
      const [s] = await db.query('SELECT COUNT(*) AS n FROM `Show`');
      assert(Number(a.n) === 0 && Number(s.n) === 0, 'Base contém fatos; não executar seed inicial.');
      await db.query('INSERT INTO ' + ledger + ' (name, checksum) VALUES (?, ?)', [seedName, seedSha]);
      // O seed original usa o mesmo dbConfig/validação e uma transação.
      const run = spawnSync(process.execPath, [
        '--conditions=react-server', '--import', 'tsx', 'scripts/seed.ts'
      ], { env: process.env, stdio: 'ignore', timeout: 90000 });
      assert.equal(run.status, 0, 'Seed não concluído; verificar sem reaplicação.');
      const counts = await db.query('SELECT (SELECT COUNT(*) FROM Account) AS accounts, (SELECT COUNT(*) FROM Artist) AS artists, (SELECT COUNT(*) FROM `Show`) AS shows, (SELECT COUNT(*) FROM Team) AS teams');
      assert.deepEqual([Number(counts[0].accounts), Number(counts[0].artists), Number(counts[0].shows), Number(counts[0].teams)], [12,4,4,4]);
      await db.query('UPDATE ' + ledger + ' SET finished=TRUE WHERE name=?', [seedName]);
      console.log('Seed inicial confirmado: 12 contas, 4 artistas, 4 apresentações, 4 equipes.');
    }
    mkdirSync(privateParent, { mode: 0o700, recursive: true });
    verifyPrivateDirectory(privateParent);
    mkdirSync(storage, { mode: 0o700, recursive: true });
    verifyPrivateDirectory(storage);
    console.log('Storage privado separado confirmado. Instalação SQL direta; CLI Prisma Migrate não validado.');
  } finally {
    if (locked) await db.query("SELECT RELEASE_LOCK('nine-e7-v88-install')");
    await db.end();
  }
}
prepare().catch(e => {
  console.error('Preparação V88 suspensa:', e.code ?? e.name, e.name === 'AssertionError' || e.name === 'Error' && !e.sql ? e.message : 'Falha de conexão/SQL; investigar sem divulgar segredos.');
  process.exitCode = 1;
});
