import 'server-only';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { database } from './db';
import { withAuthority } from './authority';

const duration = 8 * 60 * 60 * 1000;
const loginWindow = 15 * 60 * 1000;
const dummyRecord = '0'.repeat(32) + '.' + '0'.repeat(128);

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  return salt + '.' + (await derive(password, salt)).toString('hex');
}

async function verify(password: string, record: string) {
  const [salt, hash] = record.split('.');
  const stored = Buffer.from(hash, 'hex');
  return timingSafeEqual(stored, await derive(password, salt));
}

export function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function validToken(token: string | undefined): token is string {
  return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
}

export async function signIn(email: string, password: string, previous?: string) {
  const limitAllowed = await withAuthority(async tx => {
    const window = Math.floor(Date.now() / loginWindow);
    await tx.loginWindow.deleteMany({ where: { window: { lt: window } } });
    const global = '0'.repeat(64);
    const total = await tx.loginWindow.findUnique({ where: { key: global } });
    if (total && total.attempts >= 100) return false;
    await tx.loginWindow.upsert({
      where: { key: global }, create: { key: global, window, attempts: 1 }, update: { attempts: { increment: 1 } },
    });
    const key = tokenHash(email);
    const bucket = await tx.loginWindow.upsert({
      where: { key }, create: { key, window, attempts: 1 }, update: { attempts: { increment: 1 } },
    });
    return bucket.attempts <= 8;
  });
  if (!limitAllowed) return { limited: true } as const;

  const db = await database();
  const candidate = await db.account.findUnique({
    where: { email }, select: { id: true, passwordHash: true, active: true, person: { select: { inEnvironment: true } } },
  });
  const matches = await verify(password, candidate?.passwordHash ?? dummyRecord);
  if (!matches || !candidate?.active || !candidate.person.inEnvironment) return null;

  return withAuthority(async tx => {
    const current = await tx.account.findUnique({
      where: { id: candidate.id },
      select: {
        active: true, passwordHash: true, nineAdmin: true,
        person: {
          select: {
            inEnvironment: true,
            memberships: {
              where: { active: true, team: { organization: { participates: true } } },
              orderBy: [{ team: { name: 'asc' } }, { teamId: 'asc' }], select: { teamId: true },
            },
          },
        },
      },
    });
    if (!current?.active || !current.person.inEnvironment || current.passwordHash !== candidate.passwordHash) return null;
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + duration);
    const teamId = current.nineAdmin ? null : current.person.memberships[0]?.teamId ?? null;
    await tx.session.deleteMany({ where: { accountId: candidate.id, expiresAt: { lte: new Date() } } });
    if (validToken(previous)) await tx.session.deleteMany({ where: { tokenHash: tokenHash(previous) } });
    await tx.session.create({ data: { tokenHash: tokenHash(token), accountId: candidate.id, expiresAt, teamId } });
    return { token, expiresAt };
  });
}
