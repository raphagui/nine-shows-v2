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

export async function verifyPassword(password: string, record: string) {
  const parts = record.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const [salt, hash] = parts;
  const stored = Buffer.from(hash, 'hex');
  const derived = await derive(password, salt);
  if (stored.length !== derived.length) return false;
  return timingSafeEqual(stored, derived);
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
  const matches = await verifyPassword(password, candidate?.passwordHash ?? dummyRecord);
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
    const now = new Date();
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(now.getTime() + duration);
    const teamId = current.nineAdmin ? null : current.person.memberships[0]?.teamId ?? null;
    await tx.session.deleteMany({ where: { accountId: candidate.id, expiresAt: { lte: now } } });
    if (validToken(previous)) await tx.session.deleteMany({ where: { tokenHash: tokenHash(previous) } });
    await tx.session.create({
      data: { tokenHash: tokenHash(token), accountId: candidate.id, expiresAt, teamId, createdAt: now, lastSeenAt: now },
    });
    await tx.account.update({
      where: { id: candidate.id },
      data: { lastLoginAt: now, lastSeenAt: now },
    });
    return { token, expiresAt };
  });
}

export async function recordLogout(token: string | undefined) {
  if (!validToken(token)) return;
  const key = tokenHash(token);
  await withAuthority(async tx => {
    const sess = await tx.session.findUnique({ where: { tokenHash: key }, select: { accountId: true } });
    if (!sess) return;
    await tx.session.deleteMany({ where: { tokenHash: key } });
    await tx.account.update({ where: { id: sess.accountId }, data: { lastLogoutAt: new Date() } });
  });
}

/**
 * V97.1 R09: consome token descartável (INVITE ou RESET) sob rate limit + AuthorityGate.
 * Nunca armazena/loga senha ou token em texto puro, nunca promove nineAdmin e nunca reativa conta bloqueada via RESET.
 */
export async function consumeAccountTokenPassword(rawToken: string, newPassword: string) {
  const limitAllowed = await withAuthority(async tx => {
    const window = Math.floor(Date.now() / loginWindow);
    await tx.loginWindow.deleteMany({ where: { window: { lt: window } } });
    const bucketKey = tokenHash('token-password:' + rawToken.slice(0, 12));
    const bucket = await tx.loginWindow.upsert({
      where: { key: bucketKey },
      create: { key: bucketKey, window, attempts: 1 },
      update: { attempts: { increment: 1 } },
    });
    return bucket.attempts <= 12;
  });
  if (!limitAllowed) return { status: 429 as const, message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };

  const hashed = tokenHash(rawToken);
  const nextHash = await passwordHash(newPassword);

  return withAuthority(async tx => {
    const now = new Date();
    const row = await tx.accountToken.findUnique({
      where: { tokenHash: hashed },
      include: {
        account: {
          select: {
            id: true,
            active: true,
            nineAdmin: true,
            email: true,
            provisionedAt: true,
            passwordSetAt: true,
            person: { select: { id: true, name: true, inEnvironment: true } },
          },
        },
      },
    });
    if (!row || !row.account.person.inEnvironment) {
      return { status: 410 as const, message: 'Este link é inválido ou já expirou.' };
    }
    if (row.usedAt !== null || row.revokedAt !== null || row.expiresAt <= now) {
      return { status: 410 as const, message: 'Este link já foi utilizado, revogado ou expirou.' };
    }
    if (row.purpose === 'RESET' && !row.account.active) {
      return {
        status: 403 as const,
        message: 'Esta conta está desativada e não pode ser reativada por redefinição de senha.',
      };
    }
    if (row.purpose === 'INVITE' && !row.account.active && row.account.passwordSetAt !== null) {
      return {
        status: 403 as const,
        message: 'Esta conta foi desativada após a configuração inicial e exige ativação administrativa.',
      };
    }

    const updatedToken = await tx.accountToken.updateMany({
      where: { id: row.id, usedAt: null, revokedAt: null },
      data: { usedAt: now },
    });
    if (updatedToken.count !== 1) {
      return { status: 410 as const, message: 'Este link já foi utilizado.' };
    }

    await tx.accountToken.updateMany({
      where: { accountId: row.accountId, id: { not: row.id }, usedAt: null, revokedAt: null },
      data: { revokedAt: now },
    });

    await tx.account.update({
      where: { id: row.accountId },
      data: {
        passwordHash: nextHash,
        passwordSetAt: now,
        active: row.purpose === 'INVITE' ? true : row.account.active,
        revision: { increment: 1 },
      },
    });
    // Revoga todas as sessões anteriores da conta ao redefinir/definir senha
    await tx.session.deleteMany({ where: { accountId: row.accountId } });

    await tx.auditEvent.create({
      data: {
        actorId: row.accountId,
        teamId: null,
        action: 'account.password.tokenSet',
        entity: 'account',
        entityId: row.account.person.id,
        after: { label: row.account.person.name, purpose: row.purpose, active: true },
      },
    });

    return { status: 200 as const, ok: true, purpose: row.purpose };
  });
}
