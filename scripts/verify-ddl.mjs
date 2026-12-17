import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

const expected = ['202612170001_initial', '202612170002_person_reference'];
const db = await mariadb.createConnection({ ...dbConfig(), multipleStatements: true });
try {
  console.log('Alvo sintético confirmado:', await assertSynthetic(db));
  const [lock] = await db.query("SELECT GET_LOCK('nine-e7-ddl', 10) AS acquired");
  assert.equal(lock.acquired, 1);
  const schemas = await db.query('SHOW TABLES');
  const tables = schemas.map(table => Object.values(table)[0]);
  assert(!tables.includes('_prisma_migrations'), 'Use uma instância vazia para o ensaio SQL quando o histórico nativo existir.');
  const newDatabase = tables.length === 0;
  assert(newDatabase || tables.includes('_e7_ddl_probe'), 'Esta base já contém dados sem marca do ensaio.');
  if (newDatabase) {
    await db.query('CREATE TABLE _e7_ddl_probe (name VARCHAR(100) PRIMARY KEY, checksum CHAR(64) NOT NULL, finished BOOLEAN NOT NULL DEFAULT FALSE)');
  }
  for (const [index, name] of expected.entries()) {
    const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const [applied] = await db.query('SELECT checksum, finished FROM _e7_ddl_probe WHERE name = ?', [name]);
    if (applied) {
      assert.equal(applied.checksum, checksum);
      assert.equal(applied.finished, 1, 'DDL anterior incompleto. Use nova instância descartável.');
      console.log('JÁ APLICADA (ensaio SQL)', name, checksum);
      continue;
    }
    await db.query('INSERT INTO _e7_ddl_probe (name, checksum) VALUES (?, ?)', [name, checksum]);
    await db.query(sql);
    if (index === 0) {
      await db.query("INSERT INTO Person (id,name,inEnvironment) VALUES ('e7000000-0000-4000-8000-000000000001','Pessoa de prova A',1)");
    }
    await db.query('UPDATE _e7_ddl_probe SET finished = TRUE WHERE name = ?', [name]);
    console.log('APLICADA (ensaio SQL)', name, checksum);
  }
  const [person] = await db.query("SELECT name, reference FROM Person WHERE id='e7000000-0000-4000-8000-000000000001'");
  assert.deepEqual(person, { name: 'Pessoa de prova A', reference: null });
  const [mapping] = await db.query('SHOW CREATE TABLE LegacyIdentity');
  assert.match(mapping['Create Table'], /LegacyIdentity_entity_target_check/);
  console.log('Sentinela preservada, constraints e checksums conferidos. Histórico do ensaio separado do Prisma Migrate.');
} finally {
  await db.end();
}
