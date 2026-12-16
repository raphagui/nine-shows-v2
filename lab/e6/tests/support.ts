import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createDb } from '../lib/db.ts';

export const run = promisify(execFile);
export const origin = 'http://127.0.0.1:33300';
export const endpoint = origin + '/api/lab';
export const evidence = '../../discovery/evidence/e6-local';

export function get(params: string, actor?: string) {
  return fetch(endpoint + '?' + params, { headers: actor ? { 'X-Lab-Actor': actor } : {} });
}

export function post(actor: string, data: Record<string, unknown>) {
  return fetch(endpoint, {
    method: 'POST',
    headers: { 'X-Lab-Actor': actor, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function status(response: Promise<Response> | Response, expected: number, code?: string) {
  const result = await response;
  if (result.status !== expected) assert.equal(result.status, expected, await result.clone().text());
  assert.match(result.headers.get('cache-control') ?? '', /private, no-store/);
  if (code) assert.equal((await result.clone().json()).error, code);
  return result;
}

export async function mariaStatus(name: string) {
  const client = createDb();
  try {
    // Constant names held by the suite, parameterized in the query.
    const [row] = await client.$queryRaw<Array<{ VALUE: string }>>`
      SELECT VARIABLE_VALUE AS VALUE FROM information_schema.GLOBAL_STATUS
      WHERE VARIABLE_NAME = ${name}
    `;
    return Number(row.VALUE);
  } finally {
    await client.$disconnect();
  }
}
