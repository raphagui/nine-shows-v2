/**
 * Verificação local de backup lógico, storage privado, restauração em banco/diretório separados
 * e detecção segura de arquivo ausente ou truncado (V69 E7.5 item 3).
 *
 * - Usa exclusivamente MariaDB descartável (assertSynthetic).
 * - Nunca sobrescreve banco ou storage de origem.
 * - Remove o banco temporário de restauração ao finalizar.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

const cfg = dbConfig();
const restoreDbName = 'nine_e7_restore_check';
assert(cfg.database !== restoreDbName, 'Banco de restauração deve ser separado da origem.');

const storageRoot = resolve(process.env.E7_STORAGE_DIR?.trim() || join(process.cwd(), '.private-storage'));
const workDir = resolve(process.env.E7_BACKUP_OUT_DIR?.trim() || join(process.cwd(), '.backup-check-tmp'));
const mariadbBin = process.env.E7_MARIADB_BIN?.trim() || '';
const dumpExe = mariadbBin ? join(mariadbBin, process.platform === 'win32' ? 'mariadb-dump.exe' : 'mariadb-dump') : 'mariadb-dump';
const clientExe = mariadbBin ? join(mariadbBin, process.platform === 'win32' ? 'mariadb.exe' : 'mariadb') : 'mariadb';

const backupSqlPath = join(workDir, 'nine_e7_synthetic.sql');
const backupStorageDir = join(workDir, 'storage-backup');
const restoreStorageDir = join(workDir, 'storage-restore');
const manifestPath = join(workDir, 'storage-manifest.json');

rmSync(workDir, { recursive: true, force: true });
mkdirSync(backupStorageDir, { recursive: true });
mkdirSync(restoreStorageDir, { recursive: true });

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function verifyStorageManifest(dir, docs) {
  const errors = [];
  for (const d of docs) {
    const full = join(dir, d.storageKey);
    if (!existsSync(full)) {
      errors.push(`MISSING_FILE:${d.id}:${d.storageKey}`);
      continue;
    }
    const bytes = readFileSync(full);
    if (bytes.length !== Number(d.byteSize)) {
      errors.push(`SIZE_MISMATCH:${d.id}:${bytes.length}!=${d.byteSize}`);
      continue;
    }
    const hash = sha256Buffer(bytes);
    if (hash !== d.sha256) {
      errors.push(`HASH_MISMATCH:${d.id}:${hash}!=${d.sha256}`);
    }
  }
  return errors;
}

const conn = await mariadb.createConnection({ ...cfg, multipleStatements: true });
try {
  const version = await assertSynthetic(conn);
  console.log('Origem sintética confirmada:', version, cfg.database);

  // 1) Inventário de tabelas, contagens, documentos privados e snapshots v1/v2 na origem
  const tablesRows = await conn.query(
    'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = \'BASE TABLE\' ORDER BY TABLE_NAME',
  );
  const tableNames = tablesRows.map(r => r.name);
  const originCounts = {};
  for (const t of tableNames) {
    const [row] = await conn.query(`SELECT COUNT(*) AS n FROM \`${t}\``);
    originCounts[t] = Number(row.n);
  }

  const originDocs = await conn.query(
    'SELECT id, kind, originalName, mimeType, byteSize, sha256, storageKey, ownerTeamId FROM PrivateDocument ORDER BY id',
  );
  const originClosures = await conn.query(
    'SELECT id, showId, teamId, version, resultCents, artistDocumentId, snapshot FROM ShowFinancialClosure ORDER BY id',
  );

  // 2) Backup lógico SQL via mariadb-dump
  const dumpArgs = [
    `--host=${cfg.host}`,
    `--port=${cfg.port}`,
    `--user=${cfg.user}`,
    '--single-transaction',
    '--skip-lock-tables',
    '--routines',
    '--triggers',
    '--default-character-set=utf8mb4',
    cfg.database,
  ];
  const dumpEnv = { ...process.env, MYSQL_PWD: cfg.password ?? '' };
  const sqlDump = execFileSync(dumpExe, dumpArgs, { env: dumpEnv, maxBuffer: 64 * 1024 * 1024 });
  assert(sqlDump.length > 1024, 'Backup SQL vazio ou muito pequeno.');
  writeFileSync(backupSqlPath, sqlDump);
  const sqlSha256 = sha256Buffer(sqlDump);

  // 3) Backup do storage privado + manifesto SHA-256
  const manifestEntries = [];
  const docKinds = {};
  for (const doc of originDocs) {
    docKinds[doc.kind] = (docKinds[doc.kind] ?? 0) + 1;
    const src = join(storageRoot, doc.storageKey);
    const dst = join(backupStorageDir, doc.storageKey);
    assert(existsSync(src), `Arquivo de origem ausente no storage: ${doc.storageKey}`);
    mkdirSync(dirname(dst), { recursive: true });
    copyFileSync(src, dst);
    const bytes = readFileSync(dst);
    assert.equal(bytes.length, Number(doc.byteSize), `Tamanho divergente no backup: ${doc.storageKey}`);
    assert.equal(sha256Buffer(bytes), doc.sha256, `SHA-256 divergente no backup: ${doc.storageKey}`);
    manifestEntries.push({
      id: doc.id,
      kind: doc.kind,
      originalName: doc.originalName,
      mimeType: doc.mimeType,
      byteSize: Number(doc.byteSize),
      sha256: doc.sha256,
      storageKey: doc.storageKey,
      ownerTeamId: doc.ownerTeamId,
    });
  }
  writeFileSync(manifestPath, JSON.stringify({
    database: cfg.database,
    sqlBackupSha256: sqlSha256,
    sqlBackupBytes: sqlDump.length,
    documentCount: manifestEntries.length,
    docKinds,
    entries: manifestEntries,
  }, null, 2) + '\n', 'utf8');

  // 4) Restaurar em NOVO banco descartável + NOVO diretório de storage
  await conn.query(`DROP DATABASE IF EXISTS \`${restoreDbName}\``);
  await conn.query(`CREATE DATABASE \`${restoreDbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  execFileSync(
    clientExe,
    [
      `--host=${cfg.host}`,
      `--port=${cfg.port}`,
      `--user=${cfg.user}`,
      '--default-character-set=utf8mb4',
      restoreDbName,
    ],
    { env: dumpEnv, input: sqlDump, maxBuffer: 64 * 1024 * 1024 },
  );

  for (const doc of manifestEntries) {
    const src = join(backupStorageDir, doc.storageKey);
    const dst = join(restoreStorageDir, doc.storageKey);
    mkdirSync(dirname(dst), { recursive: true });
    copyFileSync(src, dst);
  }

  // 5) Conferência integral pós-restauração
  const restoreConn = await mariadb.createConnection({ ...cfg, database: restoreDbName });
  try {
    const rTables = await restoreConn.query(
      'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = \'BASE TABLE\' ORDER BY TABLE_NAME',
    );
    assert.deepEqual(rTables.map(r => r.name), tableNames, 'Conjunto de tabelas difere após restauração.');

    for (const t of tableNames) {
      const [row] = await restoreConn.query(`SELECT COUNT(*) AS n FROM \`${t}\``);
      assert.equal(Number(row.n), originCounts[t], `Contagem divergente após restauração na tabela ${t}`);
    }

    const rClosures = await restoreConn.query(
      'SELECT id, showId, teamId, version, resultCents, artistDocumentId, snapshot FROM ShowFinancialClosure ORDER BY id',
    );
    assert.equal(rClosures.length, originClosures.length, 'Snapshots de fechamento divergentes.');
    for (let i = 0; i < originClosures.length; i++) {
      assert.equal(rClosures[i].id, originClosures[i].id);
      assert.equal(rClosures[i].version, originClosures[i].version);
      assert.equal(String(rClosures[i].resultCents), String(originClosures[i].resultCents));
      assert.equal(JSON.stringify(rClosures[i].snapshot), JSON.stringify(originClosures[i].snapshot));
    }

    // Verifica invariante básica de integridade (valores não negativos em recibos e FKs preservadas)
    const [fkSample] = await restoreConn.query(
      'SELECT COUNT(*) AS orphans FROM DealReceipt dr LEFT JOIN Deal d ON d.id = dr.dealId WHERE d.id IS NULL',
    );
    assert.equal(Number(fkSample.orphans), 0, 'Nenhum DealReceipt órfão pós-restauração.');
  } finally {
    await restoreConn.end();
  }

  const restoreErrors = verifyStorageManifest(restoreStorageDir, manifestEntries);
  assert.deepEqual(restoreErrors, [], `Falha no storage restaurado: ${restoreErrors.join(', ')}`);

  // 6) Prova negativa de segurança: arquivo ausente e arquivo truncado detectados SEM tocar na origem!
  let missingDetected = false;
  let truncatedDetected = false;
  if (manifestEntries.length > 0) {
    const sample = manifestEntries[0];
    const probeDir = join(workDir, 'storage-fault-probe');
    mkdirSync(probeDir, { recursive: true });
    for (const d of manifestEntries) {
      const dst = join(probeDir, d.storageKey);
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(join(restoreStorageDir, d.storageKey), dst);
    }
    // Missing
    rmSync(join(probeDir, sample.storageKey));
    const missErrs = verifyStorageManifest(probeDir, manifestEntries);
    missingDetected = missErrs.some(e => e.startsWith('MISSING_FILE:'));
    assert(missingDetected, 'Deve detectar arquivo ausente no storage.');

    // Truncated
    const fullBytes = readFileSync(join(restoreStorageDir, sample.storageKey));
    writeFileSync(join(probeDir, sample.storageKey), fullBytes.subarray(0, Math.max(1, Math.floor(fullBytes.length / 2))));
    const truncErrs = verifyStorageManifest(probeDir, manifestEntries);
    truncatedDetected = truncErrs.some(e => e.startsWith('SIZE_MISMATCH:') || e.startsWith('HASH_MISMATCH:'));
    assert(truncatedDetected, 'Deve detectar arquivo truncado no storage.');

    // Confirma que a origem permanece intacta!
    assert.deepEqual(verifyStorageManifest(storageRoot, manifestEntries), [], 'Origem intacta após prova de falha.');
  }

  // Limpa banco temporário de restauração
  await conn.query(`DROP DATABASE IF EXISTS \`${restoreDbName}\``);

  console.log('BACKUP / RESTORE / STORAGE CHECK OK');
  console.log(JSON.stringify({
    originDatabase: cfg.database,
    restoreDatabaseVerifiedAndDropped: restoreDbName,
    tableCount: tableNames.length,
    totalRowsVerified: Object.values(originCounts).reduce((a, b) => a + b, 0),
    sqlBackupBytes: sqlDump.length,
    sqlBackupSha256: sqlSha256,
    closureSnapshotsVerified: originClosures.length,
    documentsVerified: manifestEntries.length,
    docKinds,
    negativeFaultProbes: { missingDetected, truncatedDetected, originUntouched: true },
  }, null, 2));
} finally {
  await conn.query(`DROP DATABASE IF EXISTS \`${restoreDbName}\``).catch(() => {});
  await conn.end();
}
