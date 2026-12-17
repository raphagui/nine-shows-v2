import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync,
  rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileHash, installationId, privateDir, privateFile, sha256, localSocket } from './config.mjs';
import { expectedSourceDatabase } from './provisioning.mjs';
import { inventory } from './objects.mjs';
import { inspectDdl, nativeHistory } from './migrations.mjs';
import { tableNames } from './database.mjs';

const maxSql = 8 * 1024 * 1024;

async function reconcile(connection) {
  const tableCounts = {};
  const records = {};
  for (const table of await tableNames(connection)) {
    const rows = await connection.query('SELECT * FROM `' + table + '` ORDER BY 1');
    assert(rows.length <= 100, 'volume_fora_do_recorte_sintetico');
    tableCounts[table] = rows.length;
    records[table] = rows;
  }
  return {
    tableCounts, cents: records.LabPayment.reduce((total, row) => total + row.cents, 0),
    rowsSha256: sha256(JSON.stringify(records, (_key, value) => typeof value === 'bigint' ? String(value) : value)),
  };
}

function sqlTool(program, flags, config, root, sql, restore) {
  const temp = mkdtempSync(join(root, '.db-client-'));
  try {
    const options = join(temp, 'client.cnf');
    writeFileSync(options, [
      '[client]', 'protocol=SOCKET', 'socket=' + localSocket(config),
      'user=' + config.user, 'password=' + config.password, '',
    ].join('\n'), { mode: 0o600, flag: 'wx' });
    // V38: mariadb-dump 12.3.4 não reconhece connect-timeout; timeout do subprocesso limita a operação.
    const fd = openSync(sql, restore ? constants.O_RDONLY | constants.O_NOFOLLOW : 'wx', 0o600);
    try {
      const result = spawnSync(program, ['--defaults-file=' + options, ...flags, config.database], {
        env: { PATH: process.env.PATH, LANG: 'C.UTF-8', TZ: 'UTC' },
        stdio: restore ? [fd, 'ignore', 'pipe'] : ['ignore', fd, 'pipe'],
        encoding: 'utf8', timeout: 60000,
      });
      console.log(JSON.stringify({ client: program, exit: result.status }));
      assert(result.status === 0, 'cliente_mariadb_falhou_ou_excedeu_prazo');
    } finally {
      closeSync(fd);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function copyObjects(from, to) {
  const objects = inventory(from);
  mkdirSync(to, { mode: 0o700 });
  for (const { name } of objects) copyFileSync(join(from, name), join(to, name), constants.COPYFILE_EXCL);
  assert.deepEqual(inventory(to), objects, 'copia_dos_objetos_divergente');
  return objects;
}

export async function backup(connection, config, root, label) {
  assert(/^[a-z0-9-]{1,32}$/.test(label ?? ''), 'rotulo_de_captura_invalido');
  await nativeHistory(connection, 2);
  await inspectDdl(connection, 2);
  const started = performance.now();
  const before = await reconcile(connection);
  const capture = join(root, 'capture-' + label);
  mkdirSync(capture, { mode: 0o700 });
  const sql = join(capture, 'backup.sql');
  sqlTool('mariadb-dump', [
    '--single-transaction', '--quick', '--skip-lock-tables', '--skip-add-locks',
    '--skip-add-drop-table', '--skip-triggers', '--no-tablespaces', '--skip-dump-date',
  ], config, root, sql, false);
  assert(privateFile(sql).size <= maxSql, 'dump_fora_do_recorte_sintetico');
  const objects = copyObjects(join(root, 'objects'), join(capture, 'objects'));
  assert.deepEqual(await reconcile(connection), before, 'origem_mudou_durante_captura');
  const path = join(capture, 'manifest.json');
  const manifest = {
    format: 'nine-shows-v17a-recovery-1', source: config.database, installation: installationId(),
    utc: new Date().toISOString(), sqlSha256: fileHash(sql), objects, snapshot: before,
  };
  writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  console.log(JSON.stringify({ capture: 'capture-' + label, manifestSha256: fileHash(path),
    milliseconds: Math.round(performance.now() - started), snapshot: before, objects: objects.length }));
}

export async function restore(connection, config, root, source, expectedHash) {
  const started = performance.now();
  const capture = privateDir(source);
  assert(capture !== root, 'captura_e_destino_devem_ser_separados');
  assert.deepEqual(readdirSync(capture).sort(), ['backup.sql', 'manifest.json', 'objects'], 'captura_incompleta');
  assert(/^[a-f0-9]{64}$/.test(expectedHash ?? ''), 'informe_hash_do_manifesto_capturado');
  const manifestPath = join(capture, 'manifest.json');
  assert(privateFile(manifestPath).size <= 32 * 1024, 'manifesto_grande_demais');
  assert.equal(fileHash(manifestPath), expectedHash, 'hash_do_manifesto_divergente');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert(manifest.format === 'nine-shows-v17a-recovery-1' && manifest.installation === installationId()
    && manifest.source === expectedSourceDatabase(config.database), 'manifesto_fora_da_instalacao');
  const sql = join(capture, 'backup.sql');
  assert(privateFile(sql).size <= maxSql && fileHash(sql) === manifest.sqlSha256, 'dump_adulterado');
  const inputObjects = join(capture, 'objects');
  assert.deepEqual(inventory(inputObjects), manifest.objects, 'hash_de_objeto_divergente');

  const output = join(root, 'restored-' + expectedHash.slice(0, 12));
  mkdirSync(output, { mode: 0o700 });
  sqlTool('mariadb', ['--binary-mode', '--batch', '--local-infile=0'], config, root, sql, true);
  await nativeHistory(connection, 2);
  await inspectDdl(connection, 2);
  assert.equal((await connection.query('SELECT token FROM LabIdentity WHERE id=1'))[0]?.token, installationId());
  assert.deepEqual(await reconcile(connection), manifest.snapshot, 'conciliacao_do_destino_divergente');
  assert.deepEqual(copyObjects(inputObjects, join(output, 'objects')), manifest.objects);
  console.log(JSON.stringify({ restore: 'isolated', snapshot: manifest.snapshot, objects: manifest.objects.length,
    capturedAt: manifest.utc, milliseconds: Math.round(performance.now() - started) }));
}
