import { randomInt } from 'node:crypto';

const names = Object.freeze({
  source: Object.freeze({ database: 'nine_v2_lab', user: 'ninev2lab' }),
  restore: Object.freeze({ database: 'nine_v2_rest', user: 'ninev2rest' }),
});

export function matchesDbTarget(role, database, user) {
  if (role !== 'source' && role !== 'restore') return false;
  const target = names[role];
  const match = /^(u[0-9]+_)?([a-z0-9_]+)$/.exec(database);
  return Boolean(match && match[2] === target.database && user === (match[1] ?? '') + target.user);
}

export function expectedSourceDatabase(restoreDatabase) {
  const match = /^(u[0-9]+_)?nine_v2_rest$/.exec(restoreDatabase);
  return match ? (match[1] ?? '') + names.source.database : null;
}

export function isDbSecret(value) {
  return typeof value === 'string' && /^[A-Za-z0-9]{48}$/.test(value)
    && /[A-Z]/.test(value) && /[a-z]/.test(value) && /[0-9]/.test(value)
    && new Set(value).size >= 16;
}

// Use somente em ambiente privado. Não imprimir nem persistir em logs.
export function generateDbSecret() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let value;
  do {
    value = Array.from({ length: 48 }, () => alphabet[randomInt(alphabet.length)]).join('');
  } while (!isDbSecret(value));
  return value;
}
