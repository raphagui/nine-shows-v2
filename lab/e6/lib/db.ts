import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/client.ts';
import type { Prisma } from '../generated/client.ts';
import { databaseOptions } from './database-env.ts';

export type Tx = Prisma.TransactionClient;
export function createDb(port?: number) {
  return new PrismaClient({
    adapter: new PrismaMariaDb(databaseOptions(port)),
    transactionOptions: { maxWait: 5000, timeout: 10000, isolationLevel: 'ReadCommitted' },
  });
}

export const db = createDb();
