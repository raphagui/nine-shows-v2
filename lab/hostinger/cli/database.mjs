import assert from 'node:assert/strict';
import { getCACertificates } from 'node:tls';
import mariadb from 'mariadb';
import { assertGrants, installationId } from './config.mjs';

export const tables = ['LabIdentity', 'LabShow', 'LabPayment', 'LabOutbox', 'LabReceipt', '_prisma_migrations'];
export function options({ host, port, database, user, password, server }) {
  // V36: identidade TLS do host experimental, independente do destino TCP local.
  assert(host === '127.0.0.1' && port === 3306 && server === 'br-asc-web1939.main-hosting.eu', 'alvo_tls_fora_do_recorte_v36');
  const ca = getCACertificates('default');
  assert(ca.length > 0, 'raizes_tls_ausentes');
  return {
    host, port, database, user, password,
    ssl: { ca, servername: 'srv1939.hstgr.io', rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    connectTimeout: 3000, socketTimeout: 10000, acquireTimeout: 4000,
    connectionLimit: 2, timezone: '+00:00', allowPublicKeyRetrieval: false,
    multipleStatements: false,
  };
}

export async function tableNames(connection) {
  const rows = await connection.query(
    'SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()',
  );
  assert(rows.every(row => tables.includes(row.name) && row.engine === 'InnoDB'), 'objeto_inesperado_no_banco');
  return rows.map(row => row.name).sort();
}

export async function preflight(connection, config, state) {
  const [row] = await connection.query(`
    SELECT DATABASE() AS dbName, SUBSTRING_INDEX(CURRENT_USER(), '@', 1) AS dbUser,
           VERSION() AS dbVersion, @@hostname AS hostname, @@port AS port,
           @@session.foreign_key_checks AS fks, @@session.check_constraint_checks AS checks
  `);
  assert(row.dbName === config.database && row.dbUser === config.user && row.dbVersion === config.version
    && row.hostname === config.server && Number(row.port) === config.port,
  'identidade_efetiva_do_banco_divergente');
  assert(Number(row.fks) === 1 && Number(row.checks) === 1, 'constraints_desabilitadas');
  assertGrants((await connection.query('SHOW GRANTS')).map(grant => Object.values(grant)[0]), config.database);
  const [objects] = await connection.query(`SELECT
    (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()) +
    (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE()) +
    (SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE()) AS amount`);
  assert(Number(objects.amount) === 0, 'rotina_trigger_ou_evento_inesperado');
  const found = await tableNames(connection);
  if (state === 'empty') assert(found.length === 0, 'banco_deve_estar_vazio');
  if (state === 'ready') {
    assert.deepEqual(found, [...tables].sort(), 'tabelas_incompletas');
    const rows = await connection.query('SELECT id, token FROM LabIdentity');
    assert(rows.length === 1 && rows[0].id === 1 && rows[0].token === installationId(), 'instalacao_divergente');
  }
  const [ssl] = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  assert(Boolean(ssl?.Value), 'tls_obrigatorio');
  console.log(JSON.stringify({ preflight: state, database: config.database, version: row.dbVersion,
    tables: found.length, tls: Boolean(ssl?.Value) }));
}

export async function withDb(config, state, run) {
  const connection = await mariadb.createConnection(options(config));
  try {
    // Serializa as operações privadas. Dentro do cron, os consumidores usam locks de linha.
    const name = 'nine-v17a:' + config.database;
    const [row] = await connection.query('SELECT GET_LOCK(?, 0) AS acquired', [name]);
    assert(Number(row.acquired) === 1, 'operacao_privada_em_andamento');
    await preflight(connection, config, state);
    return await run(connection);
  } finally {
    await connection.end();
  }
}

export async function client(config) {
  const { PrismaMariaDb } = await import('@prisma/adapter-mariadb');
  const { PrismaClient } = await import('../generated/client.ts');
  return new PrismaClient({
    adapter: new PrismaMariaDb(options(config)),
    transactionOptions: { maxWait: 4000, timeout: 8000, isolationLevel: 'ReadCommitted' },
  });
}
