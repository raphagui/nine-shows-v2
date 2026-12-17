import { spawnSync } from 'node:child_process';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

const action = process.argv[2];
if (!['deploy', 'status', 'diff'].includes(action)) throw new Error('Ação de migration inválida.');
const config = dbConfig();
const connection = await mariadb.createConnection(config);
try {
  console.log('Alvo sintético confirmado:', await assertSynthetic(connection));
  const probe = await connection.query("SHOW TABLES LIKE '_e7_ddl_probe'");
  if (probe.length) throw new Error('O ensaio SQL usa um banco separado. Escolha uma instância descartável vazia para o Prisma Migrate.');
} finally {
  await connection.end();
}
// A homologação usa apenas socket local e o motor oficial, nunca o alvo de ensaio SQL.
if (process.env.E7_HOSTINGER_HOMOLOGATION === 'yes' && !config.socketPath) {
  throw new Error('Transporte de homologação inválido.');
}
const url = config.socketPath
  ? `mysql://${config.user}:${encodeURIComponent(config.password)}@localhost/${config.database}?socket=${encodeURIComponent(config.socketPath)}&connection_limit=1&connect_timeout=3`
  : `mysql://${config.user}:${encodeURIComponent(config.password)}@${config.host}:${config.port}/${config.database}`;
if (process.env.PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING) throw new Error('Não ignore a verificação de checksum do motor.');
const result = spawnSync(process.execPath, [
  'node_modules/prisma/build/index.js', 'migrate',
  ...(action === 'diff' ? ['diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--exit-code'] : [action]),
], {
  env: {
    ...process.env,
    E7_PRISMA_URL: url,
  },
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
