import 'server-only';
import type { Prisma } from '../generated/prisma/client';
import { allowed, contextAllowed, membershipsAt, type Area, type Identity } from '@/domain/policy';
import { tokenHash, validToken } from './auth';
import { database } from './db';
import { forbidden, unauthorized } from './problems';

export const cookieName = 'nine_e7_session';

const participant = { organization: { participates: true } } as const;

export async function requireSession(tx: Prisma.TransactionClient, token: string | undefined) {
  if (!validToken(token)) throw unauthorized();
  const key = tokenHash(token);
  const session = await tx.session.findUnique({
    where: { tokenHash: key },
    select: {
      teamId: true, expiresAt: true, accountId: true,
      account: {
        select: {
          active: true, nineAdmin: true, personId: true,
          person: {
            select: {
              name: true, inEnvironment: true,
              memberships: {
                where: { team: participant, active: true },
                select: { teamId: true, role: true, active: true, artists: { select: { artistId: true } } },
              },
            },
          },
        },
      },
    },
  });
  if (!session?.account.active || session.expiresAt <= new Date() || !session.account.person.inEnvironment) throw unauthorized();
  const identity: Identity = {
    personId: session.account.personId, active: session.account.active, nineAdmin: session.account.nineAdmin,
    memberships: session.account.person.memberships,
  };
  const teams = await tx.team.findMany({
    where: { ...participant, ...(identity.nineAdmin ? {} : { id: { in: [...new Set(identity.memberships.map(link => link.teamId))] } }) },
    select: { id: true, name: true, organization: { select: { name: true } } },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  const teamIds = teams.map(team => team.id);
  const selected = contextAllowed(identity, teamIds, session.teamId);
  const teamId = selected ? session.teamId : teamIds[0] ?? null;
  return {
    identity, teams, teamId, team: teams.find(team => team.id === teamId), contextChanged: session.teamId !== null && !selected,
    name: session.account.person.name, accountId: session.accountId, key,
    roles: membershipsAt(identity, teamId).map(link => link.role),
  };
}

export type Session = Awaited<ReturnType<typeof requireSession>>;
export const can = (session: Session, area: Area) => allowed(session.identity, session.teamId, area);
export function requireArea(session: Session, area: Area) {
  if (!can(session, area)) throw forbidden();
}

export async function readAs<T>(token: string | undefined, read: (tx: Prisma.TransactionClient, session: Session) => Promise<T>) {
  const db = await database();
  return db.$transaction(async tx => read(tx, await requireSession(tx, token)), { isolationLevel: 'RepeatableRead' });
}

export function profile(session: Session) {
  return {
    name: session.name, admin: session.identity.nineAdmin, teamId: session.teamId, team: session.team,
    teams: session.teams, roles: session.roles, contextChanged: session.contextChanged,
  };
}

/**
 * Carrega a identidade efetiva atual de uma pessoa para auditoria administrativa
 * (ex.: revalidação de outbox EMAIL_MOCK sob autoridade ADMIN ou prévia somente leitura).
 * Nunca cria sessão, não grava token e nunca executa mutações em nome do alvo.
 */
export async function loadReadOnlyPersonSession(
  tx: Prisma.TransactionClient,
  personId: string,
  preferredTeamId: string | null = null,
): Promise<Session | null> {
  const person = await tx.person.findUnique({
    where: { id: personId },
    select: {
      id: true,
      name: true,
      inEnvironment: true,
      account: { select: { id: true, active: true, nineAdmin: true } },
      memberships: {
        where: { team: participant, active: true },
        select: { teamId: true, role: true, active: true, artists: { select: { artistId: true } } },
      },
    },
  });
  if (!person || !person.inEnvironment || !person.account) return null;
  const identity: Identity = {
    personId: person.id,
    active: person.account.active,
    nineAdmin: person.account.nineAdmin,
    memberships: person.memberships,
  };
  const teams = await tx.team.findMany({
    where: {
      ...participant,
      ...(identity.nineAdmin ? {} : { id: { in: [...new Set(identity.memberships.map(link => link.teamId))] } }),
    },
    select: { id: true, name: true, organization: { select: { name: true } } },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  const teamIds = teams.map(team => team.id);
  const selected = contextAllowed(identity, teamIds, preferredTeamId);
  const teamId = selected ? preferredTeamId : teamIds[0] ?? null;
  return {
    identity,
    teams,
    teamId,
    team: teams.find(team => team.id === teamId),
    contextChanged: preferredTeamId !== null && !selected,
    name: person.name,
    accountId: person.account.id,
    key: '',
    roles: membershipsAt(identity, teamId).map(link => link.role),
  };
}
