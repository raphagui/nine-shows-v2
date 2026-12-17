import 'server-only';
import type { Prisma } from '../generated/prisma/client';
import { database } from './db';

export async function withAuthority<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>) {
  const db = await database();
  return db.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM AuthorityGate WHERE id = 1 FOR UPDATE`;
    if (rows.length !== 1) throw new Error('Migration de autorização ausente.');
    return operation(tx);
  }, { isolationLevel: 'ReadCommitted', maxWait: 5000, timeout: 10000 });
}
