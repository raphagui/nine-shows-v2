import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { appDir, fileHash, installationId, privateDir, privateFile, sha256, localSocket } from './config.mjs';

const migrations = ['202612160001_initial', '202612160002_expand'];
const migrationDir = join(appDir, 'prisma/migrations');

async function verifiedEngine() {
  // O pacote instalado é CommonJS; a exportação nomeada ESM não é garantida.
  const { default: platformApi } = await import('@prisma/get-platform');
  const { getBinaryTargetForCurrentPlatform } = platformApi;
  const lock = JSON.parse(readFileSync(join(appDir, 'package-lock.json')));
  const commit = lock.packages['node_modules/@prisma/engines-version'].version.split('.').at(-1);
  assert(/^[a-f0-9]{40}$/.test(commit), 'commit_de_engine_invalido');
  const platform = await getBinaryTargetForCurrentPlatform();
  const root = privateDir(process.env.V17_PRIVATE_DIR);
  const dir = privateDir(join(root, 'prisma-' + commit + '-' + platform));
  const binary = join(dir, 'schema-engine');
  const checksum = join(dir, 'schema-engine.sha256');
  privateFile(binary);
  privateFile(checksum);
  const expected = readFileSync(checksum, 'utf8').trim().split(/\s/)[0].toLowerCase();
  assert(/^[a-f0-9]{64}$/.test(expected) && fileHash(binary) === expected, 'checksum_do_engine_divergente');
  const version = spawnSync(binary, ['--version'], { encoding: 'utf8', timeout: 5000 });
  assert(version.status === 0 && version.stdout.includes(commit), 'versao_do_engine_divergente');
  return binary;
}

function prisma(engine, args, { config, path } = {}) {
  // Lista positiva evita herdar mirror, configurações de bypass e variáveis da aplicação.
  const env = {
    PATH: process.env.PATH,
    LANG: 'C.UTF-8',
    TZ: 'UTC',
    CHECKPOINT_DISABLE: '1',
    PRISMA_HIDE_UPDATE_MESSAGE: '1',
    PRISMA_GENERATE_SKIP_AUTOINSTALL: 'true',
    PRISMA_SCHEMA_ENGINE_BINARY: engine,
    V17_MIGRATIONS_PATH: path,
    V17_PRISMA_URL: config
      ? 'mysql://' + config.user + ':' + config.password + '@localhost/' + config.database
        + '?socket=' + encodeURIComponent(localSocket(config)) + '&connection_limit=1&connect_timeout=3'
      : undefined,
  };
  const result = spawnSync(process.execPath, [join(appDir, 'node_modules/prisma/build/index.js'), ...args], {
    cwd: appDir, env, encoding: 'utf8', timeout: 90000,
  });
  const safeCode = (result.stderr ?? '').match(/\bP\d{4}\b/)?.[0];
  console.log(JSON.stringify({ prisma: args.slice(0, 2).join(' '), exit: result.status, code: safeCode }));
  if (args[1] === 'diff' && result.status === 2) throw new Error('drift_detectado_pelo_prisma');
  assert(result.status === 0, 'prisma_falhou_ou_excedeu_prazo');
}

export async function generate() {
  prisma(await verifiedEngine(), ['generate']);
}

export async function nativeHistory(connection, count) {
  const rows = await connection.query(`SELECT id, migration_name, checksum, finished_at, rolled_back_at
    FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(rows.length, count, 'historico_nativo_quantidade_divergente');
  for (let i = 0; i < count; i++) {
    assert.equal(rows[i].migration_name, migrations[i], 'nome_de_migration_divergente');
    assert.equal(rows[i].checksum, fileHash(join(migrationDir, migrations[i], 'migration.sql')),
      'checksum_da_migration_divergente');
    assert(rows[i].finished_at && !rows[i].rolled_back_at, 'migration_incompleta_ou_revertida');
  }
  return rows.map(row => ({ id: row.id, name: row.migration_name, checksum: row.checksum }));
}

export async function inspectDdl(connection, count) {
  const show = (await connection.query('SHOW CREATE TABLE LabShow'))[0]['Create Table'];
  const payment = (await connection.query('SHOW CREATE TABLE LabPayment'))[0]['Create Table'];
  const outbox = (await connection.query('SHOW CREATE TABLE LabOutbox'))[0]['Create Table'];
  assert(/CHECK \(`budgetCents` > 0\)/i.test(show) && /CHECK \(`cents` > 0\)/i.test(payment),
    'checks_de_centavos_divergentes');
  assert(/FOREIGN KEY \(`showId`\) REFERENCES `LabShow` \(`id`\)/i.test(payment)
    && /KEY `LabPayment_showId_idx` \(`showId`\)/i.test(payment)
    && /KEY `LabOutbox_status_retryAt_id_idx` \(`status`,`retryAt`,`id`\)/i.test(outbox),
  'chave_estrangeira_ou_indice_divergente');
  assert.equal(show.includes('`labNote`'), count === 2, 'coluna_aditiva_divergente');
  if (count === 2) assert(/`labNote` varchar\(40\) DEFAULT NULL/i.test(show), 'coluna_aditiva_invalida');
  console.log(JSON.stringify({ ddl: [sha256(show), sha256(payment), sha256(outbox)] }));
}

async function facts(connection) {
  const shows = await connection.query('SELECT id, budgetCents, revision, state FROM LabShow ORDER BY id');
  const payments = await connection.query('SELECT intent, showId, cents FROM LabPayment ORDER BY intent');
  return { shows, payments };
}

export async function migrate(connection, config, operation) {
  const count = operation === 'initial' || operation === 'verify-initial' ? 1 : 2;
  const engine = await verifiedEngine();
  const root = privateDir(process.env.V17_PRIVATE_DIR);
  const stage = mkdtempSync(join(root, '.migrations-'));
  try {
    copyFileSync(join(migrationDir, 'migration_lock.toml'), join(stage, 'migration_lock.toml'));
    for (const migration of migrations.slice(0, count)) {
      cpSync(join(migrationDir, migration), join(stage, migration), { recursive: true });
    }
    const context = { config, path: stage };
    if (operation === 'initial') {
      prisma(engine, ['migrate', 'deploy'], context);
      await nativeHistory(connection, 1);
      await connection.query('INSERT INTO LabIdentity VALUES (1, ?)', [installationId()]);
    } else if (operation === 'expand') {
      const prior = await nativeHistory(connection, 1);
      await inspectDdl(connection, 1);
      const before = await facts(connection);
      assert(before.payments.length > 0, 'grave_fato_sintetico_antes_da_expansao');
      prisma(engine, ['migrate', 'deploy'], context);
      const expanded = await nativeHistory(connection, 2);
      assert.deepEqual(expanded.slice(0, 1), prior, 'historico_inicial_foi_alterado');
      assert.deepEqual(await facts(connection), before, 'fatos_alterados_na_expansao');
    }
    const beforeRetry = await nativeHistory(connection, count);
    prisma(engine, ['migrate', 'deploy'], context);
    assert.deepEqual(await nativeHistory(connection, count), beforeRetry, 'repeticao_alterou_historico');
    prisma(engine, ['migrate', 'status'], context);
    const schema = count === 1 ? 'prisma/schema.prisma' : 'prisma/expanded.prisma';
    prisma(engine, ['migrate', 'diff', '--from-config-datasource', '--to-schema', schema, '--exit-code'], context);
    await inspectDdl(connection, count);
    console.log(JSON.stringify({ migrations: beforeRetry.map(({ name, checksum }) => ({ name, checksum })) }));
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
