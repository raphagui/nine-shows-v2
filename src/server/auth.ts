import 'server-only';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { database } from './db';
import { withAuthority } from './authority';
import { Problem } from './problems';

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
    where: { email },
    select: { id: true, passwordHash: true, active: true, lifecycleStatus: true, person: { select: { inEnvironment: true } } },
  });
  const matches = await verifyPassword(password, candidate?.passwordHash ?? dummyRecord);
  if (!matches || !candidate?.active || candidate.lifecycleStatus !== 'ACTIVE' || !candidate.person.inEnvironment) return null;

  return withAuthority(async tx => {
    const current = await tx.account.findUnique({
      where: { id: candidate.id },
      select: {
        active: true, lifecycleStatus: true, passwordHash: true, nineAdmin: true,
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
    if (!current?.active || current.lifecycleStatus !== 'ACTIVE' || !current.person.inEnvironment || current.passwordHash !== candidate.passwordHash) return null;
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
 * V97.1 R09 + V98 R02: consome token descartável (INVITE ou RESET) sob rate limit global + por prefixo e AuthorityGate.
 * - Valida formato, existência, validade e ciclo de vida explícito (PENDING_INVITE vs ACTIVE vs DISABLED) ANTES de scrypt.
 * - Nunca revela oráculo de existência/bloqueio em tokens inválidos, nunca promove nineAdmin e nunca reativa conta DISABLED.
 * - Protege contra corrida concorrente disable/consume por revision + lifecycleStatus na mesma transação.
 */
const INVALID_TOKEN_MESSAGE = 'Este link é inválido, já foi utilizado ou expirou.';

function isTokenAccountEligible(
  purpose: string,
  account: { active: boolean; lifecycleStatus: string; passwordSetAt: Date | null },
): boolean {
  if (purpose === 'INVITE') {
    return account.lifecycleStatus === 'PENDING_INVITE' && !account.active && account.passwordSetAt === null;
  }
  if (purpose === 'RESET') {
    return account.lifecycleStatus === 'ACTIVE' && account.active;
  }
  return false;
}

export async function consumeAccountTokenPassword(rawToken: string, newPassword: string) {
  const limitAllowed = await withAuthority(async tx => {
    const window = Math.floor(Date.now() / loginWindow);
    await tx.loginWindow.deleteMany({ where: { window: { lt: window } } });
    const globalKey = tokenHash('token-password-global');
    const globalBucket = await tx.loginWindow.upsert({
      where: { key: globalKey },
      create: { key: globalKey, window, attempts: 1 },
      update: { attempts: { increment: 1 } },
    });
    if (globalBucket.attempts > 60) return false;
    const prefix = typeof rawToken === 'string' ? rawToken.slice(0, 12) : '';
    const bucketKey = tokenHash('token-password:' + prefix);
    const bucket = await tx.loginWindow.upsert({
      where: { key: bucketKey },
      create: { key: bucketKey, window, attempts: 1 },
      update: { attempts: { increment: 1 } },
    });
    return bucket.attempts <= 8;
  });
  if (!limitAllowed) return { status: 429 as const, message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };

  if (!validToken(rawToken)) {
    return { status: 410 as const, message: INVALID_TOKEN_MESSAGE };
  }

  const hashed = tokenHash(rawToken);
  const db = await database();
  const preNow = new Date();
  const candidate = await db.accountToken.findUnique({
    where: { tokenHash: hashed },
    select: {
      id: true,
      purpose: true,
      usedAt: true,
      revokedAt: true,
      expiresAt: true,
      account: {
        select: {
          active: true,
          lifecycleStatus: true,
          passwordSetAt: true,
          person: { select: { inEnvironment: true } },
        },
      },
    },
  });
  if (
    !candidate ||
    !candidate.account.person.inEnvironment ||
    candidate.usedAt !== null ||
    candidate.revokedAt !== null ||
    candidate.expiresAt <= preNow ||
    !isTokenAccountEligible(candidate.purpose, candidate.account)
  ) {
    return { status: 410 as const, message: INVALID_TOKEN_MESSAGE };
  }

  // Derivação custosa (scrypt) somente após confirmação de token válido e elegível, fora da transação de escrita.
  const nextHash = await passwordHash(newPassword);

  try {
    return await withAuthority(async tx => {
      const now = new Date();
      const row = await tx.accountToken.findUnique({
        where: { tokenHash: hashed },
        include: {
          account: {
            select: {
              id: true,
              active: true,
              lifecycleStatus: true,
              nineAdmin: true,
              revision: true,
              email: true,
              provisionedAt: true,
              passwordSetAt: true,
              person: { select: { id: true, name: true, inEnvironment: true } },
            },
          },
        },
      });
      if (
        !row ||
        !row.account.person.inEnvironment ||
        row.usedAt !== null ||
        row.revokedAt !== null ||
        row.expiresAt <= now ||
        !isTokenAccountEligible(row.purpose, row.account)
      ) {
        throw new Problem(410, INVALID_TOKEN_MESSAGE);
      }

      const updatedToken = await tx.accountToken.updateMany({
        where: { id: row.id, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (updatedToken.count !== 1) {
        throw new Problem(410, INVALID_TOKEN_MESSAGE);
      }

      // Atualização atômica protegida por lifecycleStatus + active + revision contra corrida concorrente de bloqueio
      const updatedAccount =
        row.purpose === 'INVITE'
          ? await tx.account.updateMany({
              where: {
                id: row.accountId,
                active: false,
                lifecycleStatus: 'PENDING_INVITE',
                passwordSetAt: null,
                revision: row.account.revision,
              },
              data: {
                passwordHash: nextHash,
                passwordSetAt: now,
                active: true,
                lifecycleStatus: 'ACTIVE',
                revision: { increment: 1 },
              },
            })
          : await tx.account.updateMany({
              where: {
                id: row.accountId,
                active: true,
                lifecycleStatus: 'ACTIVE',
                revision: row.account.revision,
              },
              data: {
                passwordHash: nextHash,
                passwordSetAt: now,
                revision: { increment: 1 },
              },
            });

      if (updatedAccount.count !== 1) {
        throw new Problem(410, INVALID_TOKEN_MESSAGE);
      }

      await tx.accountToken.updateMany({
        where: { accountId: row.accountId, id: { not: row.id }, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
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
          after: { label: row.account.person.name, purpose: row.purpose, active: true, lifecycleStatus: 'ACTIVE' },
        },
      });

      return { status: 200 as const, ok: true, purpose: row.purpose };
    });
  } catch (error) {
    if (error instanceof Problem && (error.status === 410 || error.status === 403 || error.status === 409)) {
      return { status: error.status as 410 | 403 | 409, message: error.message };
    }
    throw error;
  }
}
