import 'server-only';
import mariadb from 'mariadb';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client';
import { assertSynthetic, dbConfig } from './synthetic-db.mjs';

async function connect() {
  const config = dbConfig();
  const configuredLimit = Number(process.env.E7_DB_POOL ?? '4');
  if (!Number.isInteger(configuredLimit) || configuredLimit < 2 || configuredLimit > 10) {
    throw new Error('E7_DB_POOL deve conter um número inteiro de 2 a 10.');
  }
  const probe = await mariadb.createConnection(config);
  try {
    await assertSynthetic(probe);
  } finally {
    await probe.end();
  }
  return new PrismaClient({
    adapter: new PrismaMariaDb({ ...config, connectionLimit: configuredLimit, acquireTimeout: 5000 }),
  });
}

const runtime = globalThis as typeof globalThis & { nineE7Db?: ReturnType<typeof connect> };

export function database() {
  runtime.nineE7Db ??= connect().catch(error => {
    delete runtime.nineE7Db;
    throw error;
  });
  return runtime.nineE7Db;
}
