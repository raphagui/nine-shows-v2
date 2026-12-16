import assert from 'node:assert/strict';
import { dbConfig, assertGrants } from '../cli/config.mjs';
import { matchesDbTarget, expectedSourceDatabase, isDbSecret, generateDbSecret } from '../cli/provisioning.mjs';

let count = 0;
function check(value, message) { assert(value, message); count++; }
for (const prefix of ['', 'u123456789_']) {
  check(matchesDbTarget('source', prefix + 'nine_v2_lab', prefix + 'ninev2lab'), 'fonte');
  check(matchesDbTarget('restore', prefix + 'nine_v2_rest', prefix + 'ninev2rest'), 'restore');
  check(!matchesDbTarget('source', prefix + 'nine_v2_rest', prefix + 'ninev2rest'), 'troca de papel');
  check(!matchesDbTarget('restore', prefix + 'nine_v2_lab', prefix + 'ninev2lab'), 'troca de papel inversa');
  check(!matchesDbTarget('restore', prefix + 'nine_v2_lab_restore', prefix + 'ninev2lab_restore'), 'nome antigo');
  check(expectedSourceDatabase(prefix + 'nine_v2_rest') === prefix + 'nine_v2_lab', 'origem correspondente');
}
for (const [role, db, user] of [
  ['source', 'legacy', 'legacy'], ['source', 'nine_v2_lab_extra', 'ninev2lab'],
  ['source', 'u123_nine_v2_lab', 'u456_ninev2lab'], ['source', 'u123_nine_v2_lab', 'ninev2lab'],
  ['source', 'u123_nine_v2_lab', 'u123_ninev2rest'], ['unknown', 'nine_v2_lab', 'ninev2lab'],
  ['restore', 'nine_v2_rest;DROP', 'ninev2rest'], ['source', 'nine_v2_lab\n', 'ninev2lab'],
]) check(!matchesDbTarget(role, db, user), 'alvo indevido');
check(expectedSourceDatabase('legacy') === null, 'manifesto de origem indevido');
check(expectedSourceDatabase('u123_nine_v2_rest') !== 'u456_nine_v2_lab', 'prefixo de manifesto divergente');
check(!isDbSecret('a'.repeat(64)), 'formato anterior');
check(!isDbSecret('Aa0'.repeat(16)), 'baixa diversidade');
check(!isDbSecret('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789012345678901'), 'sem minuscula');
check(!isDbSecret('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0,48)), 'sem numero');
check(!isDbSecret('Aa0!'.repeat(12)), 'caractere fora da lista');
check(!isDbSecret('A1b'.repeat(17)), 'tamanho excedido');
const seen = new Set();
for (let i = 0; i < 128; i++) {
  const secret = generateDbSecret();
  check(isDbSecret(secret), 'geracao valida');
  check(!seen.has(secret), 'amostra sem repeticao');
  seen.add(secret);
}
const env = { V17_SCOPE: 'nine-shows-v17a-synthetic', V17_DB_ROLE: 'source',
  V17_DB_NAME: 'u123_nine_v2_lab', V17_DB_USER: 'u123_ninev2lab',
  V17_DB_ACCESS: 'loopback-approved', V17_DB_SECRET: generateDbSecret(),
  V17_DB_SERVER: 'synthetic.local', V17_DB_VERSION: '12.3.4-MariaDB-log' };
check(dbConfig('source', env).host === '127.0.0.1', 'loopback fixo');
for (const override of [{ V17_SCOPE: 'production' }, { V17_DB_ROLE: 'restore' },
  { V17_DB_ACCESS: 'remote' }, { V17_DB_NAME: 'legacy' }, { V17_DB_PORT: '0' },
  { V17_DB_VERSION: '10.5.0-MariaDB' }, { V17_DB_SECRET: 'a'.repeat(64) }]) {
  assert.throws(() => dbConfig('source', { ...env, ...override })); count++;
}
check(dbConfig('restore', { ...env, V17_DB_ROLE: 'restore', V17_DB_NAME: 'u123_nine_v2_rest',
  V17_DB_USER: 'u123_ninev2rest' }).database === 'u123_nine_v2_rest', 'config restore');
const usage = "GRANT USAGE ON *.* TO 'synthetic'@'localhost'";
const grant = "GRANT ALL PRIVILEGES ON `u123\\_nine\\_v2\\_lab`.* TO 'synthetic'@'localhost'";
assertGrants([usage, grant], env.V17_DB_NAME); count++;
for (const extra of ["GRANT ALL PRIVILEGES ON *.* TO 'synthetic'@'localhost'", grant + ' WITH GRANT OPTION',
  "GRANT SELECT ON `legacy`.* TO 'synthetic'@'localhost'"]) {
  assert.throws(() => assertGrants([usage, grant, extra], env.V17_DB_NAME)); count++;
}
console.log(`${count} verificacoes OK; nenhum segredo exibido; nenhum banco acessado.`);
