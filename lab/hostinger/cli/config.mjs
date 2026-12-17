import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { matchesDbTarget, isDbSecret } from './provisioning.mjs';

export const appDir = resolve(import.meta.dirname, '..');
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const fileHash = (path) => sha256(readFileSync(path));
export const installationId = () => {
  const id = process.env.V17_INSTALLATION_ID ?? '';
  assert(/^[a-f0-9]{32}$/.test(id), 'installation_id_invalido');
  return id;
};

function inside(base, path) {
  const rel = relative(base, path);
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
}

export function privateDir(value) {
  assert(value && isAbsolute(value), 'diretorio_privado_absoluto_obrigatorio');
  const path = realpathSync(value);
  assert(!inside(realpathSync(appDir), path) && !inside(path, realpathSync(appDir)),
    'diretorio_privado_deve_ficar_separado_da_app');
  const st = lstatSync(path);
  assert(st.isDirectory() && st.uid === process.getuid() && (st.mode & 0o077) === 0,
    'diretorio_privado_requer_dono_atual_e_modo_0700');
  return path;
}

export function privateFile(path) {
  const st = lstatSync(path);
  assert(st.isFile() && st.uid === process.getuid() && (st.mode & 0o077) === 0,
    'arquivo_invalido_ou_sem_protecao');
  return st;
}

export function dbConfig(role, env = process.env) {
  assert(role === 'source' || role === 'restore', 'papel_de_banco_invalido');
  assert(env.V17_SCOPE === 'nine-shows-v17a-synthetic' && env.V17_DB_ROLE === role,
    'escopo_ou_papel_incorreto');
  const db = env.V17_DB_NAME ?? '';
  const user = env.V17_DB_USER ?? '';
  assert(matchesDbTarget(role, db, user), 'banco_usuario_fora_do_laboratorio');
  assert(env.V17_DB_ACCESS === 'loopback-approved', 'caminho_do_banco_nao_autorizado');
  const port = Number(env.V17_DB_PORT ?? '3306');
  assert(Number.isInteger(port) && port > 0 && port <= 65535, 'porta_invalida');
  const password = env.V17_DB_SECRET ?? '';
  assert(isDbSecret(password), 'senha_privada_invalida');
  const server = env.V17_DB_SERVER ?? '';
  const version = env.V17_DB_VERSION ?? '';
  assert(/^[a-zA-Z0-9.-]{1,128}$/.test(server) && /^\d+\.\d+\.\d+-MariaDB[\w.+~:-]*$/i.test(version),
    'metadados_confirmados_obrigatorios');
  const [major, minor] = version.split('.').map(Number);
  assert(major > 10 || (major === 10 && minor >= 6), 'versao_sem_skip_locked');
  return { host: '127.0.0.1', port, database: db, user, password, server, version };
}

export function assertGrants(grants, database) {
  // Em grants por schema, os sublinhados escapados fixam o nome literal.
  const scope = '`' + database.replaceAll('_', '\\_') + '`.*';
  assert(grants.some(line => line.includes(' ON ' + scope + ' TO ')), 'grant_do_schema_ausente');
  assert(grants.every(line => {
    if (line.startsWith('GRANT USAGE ON *.* TO ')) return !/WITH GRANT OPTION/i.test(line);
    return line.startsWith('GRANT ') && line.includes(' ON ' + scope + ' TO ')
      && !/WITH GRANT OPTION/i.test(line);
  }), 'grant_fora_do_schema_exclusivo');
}

// V37: laboratório Hostinger confirmado. Sem fallback TCP nem resolução DNS.
export function localSocket(config) {
  assert(config.host === '127.0.0.1' && config.port === 3306
    && config.server === 'br-asc-web1939.main-hosting.eu', 'alvo_socket_fora_do_recorte_v37');
  const path = '/var/lib/mysql/mysql.sock';
  for (const [dir, uid] of [['/', 0], ['/var', 0], ['/var/lib', 0], ['/var/lib/mysql', 991]]) {
    const st = lstatSync(dir);
    assert(st.isDirectory() && st.uid === uid && (st.mode & 0o022) === 0
      && uid !== process.getuid(), 'ancestral_socket_nao_confiavel');
  }
  const st = lstatSync(path);
  assert(st.isSocket() && st.uid === 991 && st.uid !== process.getuid()
    && realpathSync(path) === path, 'socket_local_nao_confiavel');
  return path;
}
