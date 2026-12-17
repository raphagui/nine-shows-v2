import { dbConfig, installationId, privateDir } from './config.mjs';
import { client, withDb } from './database.mjs';
import { generate, migrate } from './migrations.mjs';
import { pdfProof } from './objects.mjs';
import { cron, cronSeed, rollbackCheck, rollbackWrite, transactions } from './probes.mjs';
import { backup, restore } from './recovery.mjs';

const [operation, arg, extra] = process.argv.slice(2);
process.umask(0o077);

async function run() {
  if (process.versions.node.split('.')[0] !== '24') throw new Error('node_24_obrigatorio');
  // V36: candidato parcial; somente preflights até validar transporte do engine e clientes nativos.
  if (!['preflight-source', 'preflight-restore'].includes(operation)) {
    throw new Error('v36_somente_preflight_ate_validar_transportes');
  }
  if (operation === 'generate') return generate();
  if (operation === 'pdf') return pdfProof(privateDir(process.env.V17_PRIVATE_DIR));

  const role = operation === 'restore' || operation === 'preflight-restore' ? 'restore' : 'source';
  if (!['preflight-source', 'preflight-restore', 'initial', 'expand', 'verify-initial', 'verify-expanded',
    'transactions', 'cron-seed', 'cron', 'cron-proof', 'backup', 'restore', 'rollback-write', 'rollback-check'].includes(operation)) {
    throw new Error('comando_desconhecido_consulte_README');
  }
  const config = dbConfig(role);
  installationId();
  const empty = ['preflight-source', 'preflight-restore', 'initial', 'restore'].includes(operation);
  await withDb(config, empty ? 'empty' : 'ready', async (connection) => {
    if (operation.startsWith('preflight-')) return;
    if (['initial', 'expand', 'verify-initial', 'verify-expanded'].includes(operation)) {
      return migrate(connection, config, operation);
    }
    if (operation === 'backup' || operation === 'restore') {
      const root = privateDir(process.env.V17_PRIVATE_DIR);
      return operation === 'backup' ? backup(connection, config, root, arg) : restore(connection, config, root, arg, extra);
    }
    const db = await client(config);
    try {
      if (operation === 'transactions') return await transactions(db, connection);
      if (operation === 'rollback-write') return await rollbackWrite(db, connection);
      if (operation === 'rollback-check') return await rollbackCheck(db, connection);
      if (operation === 'cron-seed') return await cronSeed(db);
      return await cron(db, connection, operation === 'cron-proof');
    } finally {
      await db.$disconnect();
    }
  });
}

try {
  await run();
} catch (error) {
  // Mensagens de bibliotecas e saídas brutas podem conter URL, valores e parâmetros.
  const simple = error instanceof Error && /^[a-z][a-z0-9_]{3,80}$/.test(error.message) ? error.message : 'falha_privada';
  const code = typeof error?.code === 'string' && /^[A-Z0-9_]{3,40}$/.test(error.code) ? error.code : undefined;
  console.error(JSON.stringify({ status: 'interrompido', reason: simple, code }));
  process.exitCode = 1;
}
