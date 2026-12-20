import { lstatSync, realpathSync } from 'node:fs';
import { hostname } from 'node:os';

const homologationDb = 'u652709005_nine_e7_v88';
const homologationUser = 'u652709005_ninee7v88';
const homologationOrigin = 'https://civic-darkturquoise-anteater-66.hostingersite.com';
const homologationServer = 'br-asc-web1939.main-hosting.eu';
const homologationSocket = '/var/lib/mysql/mysql.sock';

function hostingerMode() {
  if (process.env.E7_HOSTINGER_HOMOLOGATION !== undefined &&
      !['yes', 'no'].includes(process.env.E7_HOSTINGER_HOMOLOGATION)) {
    throw new Error('Modo de homologação inválido.');
  }
  return process.env.E7_HOSTINGER_HOMOLOGATION === 'yes';
}

function verifiedSocket() {
  // Política focal do nó observado em V37/V38, nunca fallback de rede.
  for (const [path, uid] of [['/', 0], ['/var', 0], ['/var/lib', 0], ['/var/lib/mysql', 991]]) {
    const st = lstatSync(path);
    if (!st.isDirectory() || st.uid !== uid || (st.mode & 0o022) !== 0 || uid === process.getuid()) {
      throw new Error('Diretório do socket não confirmado.');
    }
  }
  const st = lstatSync(homologationSocket);
  if (!st.isSocket() || st.uid !== 991 || st.uid === process.getuid() || realpathSync(homologationSocket) !== homologationSocket) {
    throw new Error('Socket local não confirmado.');
  }
  return homologationSocket;
}

function assertExclusiveGrants(rows, database) {
  const scope = '`' + database.replaceAll('_', '\\_') + '`.*';
  const grants = rows.map(row => Object.values(row)[0]);
  if (!grants.some(line => typeof line === 'string' && line.includes(' ON ' + scope + ' TO ')) ||
      !grants.every(line => typeof line === 'string' && line.startsWith('GRANT ') &&
        (line.startsWith('GRANT USAGE ON *.* TO ') || line.includes(' ON ' + scope + ' TO ')) &&
        !/WITH GRANT OPTION/i.test(line))) {
    throw new Error('Permissões do banco de homologação não exclusivas.');
  }
}

export function dbConfig() {
  if (hostingerMode()) {
    const password = process.env.E7_DB_PASSWORD;
    const origin = process.env.E7_ORIGIN ?? '';
    if (origin !== homologationOrigin) {
      throw new Error('Origem HTTPS da homologação inválida.');
    }
    if (process.env.E7_SYNTHETIC !== 'yes' ||
        process.env.E7_DB_NAME !== homologationDb || process.env.E7_DB_USER !== homologationUser ||
        !/^[A-Za-z0-9]{32,128}$/.test(password ?? '') ||
        !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) ||
        new Set(password).size < 16 ||
        (process.env.E7_DB_PORT !== undefined && process.env.E7_DB_PORT !== '3306')) {
      throw new Error('Configure exclusivamente o banco sintético reservado da homologação.');
    }
    return { host: '127.0.0.1', port: 3306, socketPath: verifiedSocket(), user: homologationUser,
      database: homologationDb, password, connectTimeout: 3000, allowPublicKeyRetrieval: false };
  }
  const port = Number(process.env.E7_DB_PORT);
  const password = process.env.E7_DB_PASSWORD;
  if (process.env.E7_SYNTHETIC !== 'yes' || !Number.isInteger(port) || port < 1024 || port > 65535 ||
      !/^[a-f0-9]{48}$/.test(password ?? '')) {
    throw new Error('Configure o MariaDB descartável da E7.0.');
  }
  return {
    host: '127.0.0.1', port, user: 'nine_e7', database: 'nine_e7_synthetic', password,
  };
}

export async function assertSynthetic(connection) {
  if (hostingerMode()) {
    const config = dbConfig();
    const [target] = await connection.query(`
      SELECT DATABASE() AS db, @@hostname AS host, VERSION() AS version,
             SUBSTRING_INDEX(CURRENT_USER(),'@',1) AS account, @@socket AS socketPath,
             @@port AS port, @@session.foreign_key_checks AS fks,
             @@session.check_constraint_checks AS checks
    `);
    if (target.db !== config.database || target.account !== config.user ||
        target.host !== homologationServer || !/^12\.3\.\d+-MariaDB/.test(target.version) ||
        target.socketPath !== config.socketPath || Number(target.port) !== 3306 ||
        Number(target.fks) !== 1 || Number(target.checks) !== 1) {
      throw new Error('Identidade do banco de homologação divergente.');
    }
    assertExclusiveGrants(await connection.query('SHOW GRANTS'), config.database);
    const [objects] = await connection.query(`SELECT
      (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()) +
      (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE()) +
      (SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE()) AS amount`);
    if (Number(objects.amount) !== 0) throw new Error('Objetos inesperados no banco de homologação.');
    return target.version;
  }
  const [target] = await connection.query(
    'SELECT DATABASE() AS db, @@hostname AS host, @@port AS port, @@datadir AS datadir, VERSION() AS version, CURRENT_USER() AS account',
  );
  const portable = process.env.E7_LOCAL_MARIADB_MODE === 'portable';
  const expectedPort = Number(process.env.E7_DB_PORT);
  const hostOk = portable
    ? typeof target.host === 'string' && target.host.toLowerCase() === hostname().toLowerCase() &&
      Number(target.port) === expectedPort &&
      typeof target.datadir === 'string' && target.datadir.toLowerCase().includes('nine-e7-synthetic')
    : target.host === 'nine-e7-synthetic';
  if (target.db !== 'nine_e7_synthetic' || !hostOk ||
      !/^12\.3\.\d+-MariaDB/.test(target.version) || target.account !== 'nine_e7@%') {
    throw new Error('O servidor conectado não é o MariaDB descartável da E7.0.');
  }
  return target.version;
}
