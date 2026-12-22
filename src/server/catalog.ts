import 'server-only';
import { Prisma } from '../generated/prisma/client';
import { allowedArtists, historicalScope, type Role } from '@/domain/policy';
import { isCivilDate } from '@/domain/commercial';
import { type Session, requireArea } from './access';
import { missing } from './problems';

export const participant = { organization: { participates: true } } as const;
// MariaDB 12.3 no host: LIKE do adapter pode misturar collations.
// O parâmetro é vinculado, nunca concatenado ao SQL. O filtro de autorização
// continua no leitor Prisma, antes da seleção e limite do resultado.
const tables = { client: Prisma.sql`Client`, venue: Prisma.sql`Venue`, artist: Prisma.sql`Artist`, team: Prisma.sql`Team`, person: Prisma.sql`Person` } as const;
type SearchTable = keyof typeof tables;
function textContains(column: Prisma.Sql, q: string) {
  return Prisma.sql`LOCATE(CAST(${q} AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci, ${column} COLLATE utf8mb4_unicode_ci) > 0`;
}
async function matchedIds(tx: Prisma.TransactionClient, table: SearchTable, q: string) {
  const match = textContains(Prisma.sql`name`, q);
  const clause = table === 'person' ? Prisma.sql`${match} OR ${textContains(Prisma.sql`reference`, q)}` : match;
  const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT id FROM ${tables[table]} WHERE ${clause}`);
  return rows.map(row => row.id);
}
export async function named(tx: Prisma.TransactionClient, table: SearchTable, q: string) {
  return q ? { id: { in: await matchedIds(tx, table, q) } } : {};
}
const sorted = [{ name: 'asc' }, { id: 'asc' }] as const;
const teamScope = (session: Session) => ({ ...participant, ...(session.teamId ? { id: session.teamId } : {}) });

export function clientScope(session: Session): Prisma.ClientWhereInput {
  requireArea(session, 'clients');
  return {
    team: teamScope(session),
    ...(session.identity.nineAdmin ? {} : { wallet: { some: { personId: session.identity.personId, active: true } } }),
  };
}

export function venueScope(session: Session): Prisma.VenueWhereInput {
  requireArea(session, 'venues');
  return { team: participant };
}

export function artistScope(session: Session): Prisma.ArtistWhereInput {
  requireArea(session, 'artists');
  return {
    teams: { some: { team: teamScope(session) } },
    ...(session.identity.nineAdmin ? {} : { id: { in: allowedArtists(session.identity, session.teamId) } }),
  };
}

const address = {
  country: true, region: true, city: true, postalCode: true, street: true, addressNumber: true, complement: true,
} as const;
const clientFields = {
  id: true, name: true, teamId: true, revision: true, email: true, phone: true, documentType: true,
  documentNumber: true, documentCountry: true, ...address,
} as const;
const venueFields = {
  id: true, name: true, revision: true, addedByTeamId: true, contactName: true, contactPhone: true, ...address,
} as const;
const artistFields = { id: true, name: true } as const;

function windowFor(page?: number) {
  return page ? { skip: (page - 1) * 50, take: 51 } : { skip: 0, take: 100 };
}

export const readers = {
  clients: {
    async list(tx: Prisma.TransactionClient, session: Session, q: string, page?: number) {
      return tx.client.findMany({
        where: { AND: [clientScope(session), await named(tx, 'client', q)] }, orderBy: [...sorted], ...windowFor(page),
        select: { id: true, name: true, city: true, country: true, team: { select: { name: true } } },
      });
    },
    detail(tx: Prisma.TransactionClient, session: Session, id: string) {
      return tx.client.findFirst({ where: { ...clientScope(session), id }, select: clientFields });
    },
  },
  venues: {
    async list(tx: Prisma.TransactionClient, session: Session, q: string, page?: number) {
      return tx.venue.findMany({
        where: { AND: [venueScope(session), await named(tx, 'venue', q)] }, orderBy: [...sorted], ...windowFor(page),
        select: { id: true, name: true, city: true, country: true },
      });
    },
    detail(tx: Prisma.TransactionClient, session: Session, id: string) {
      return tx.venue.findFirst({ where: { ...venueScope(session), id }, select: venueFields });
    },
  },
  artists: {
    async list(tx: Prisma.TransactionClient, session: Session, q: string, page?: number) {
      const rows = await tx.artist.findMany({
        where: { AND: [artistScope(session), await named(tx, 'artist', q)] },
        select: {
          ...artistFields,
          minimumFeeCents: true,
          defaultRiderTitle: true,
          defaultHospitalityRiderTitle: true,
          managementTeam: { select: { name: true } },
          _count: { select: { careerRules: true } },
        },
        orderBy: [...sorted],
        ...windowFor(page),
      });
      return rows.map(row => ({
        ...row,
        minimumFeeCents: row.minimumFeeCents !== null ? row.minimumFeeCents.toString() : null,
      }));
    },
    async detail(tx: Prisma.TransactionClient, session: Session, id: string) {
      const scope = artistScope(session);
      const row = await tx.artist.findFirst({
        where: { ...scope, id, ...(scope.id ? { AND: [{ id: scope.id }] } : {}) },
        select: {
          ...artistFields,
          personId: true,
          managementTeam: { select: { id: true, name: true } },
          minimumFeeCents: true,
          defaultRiderTitle: true,
          defaultRiderText: true,
          defaultRiderRevision: true,
          defaultHospitalityRiderTitle: true,
          defaultHospitalityRiderText: true,
          defaultHospitalityRiderRevision: true,
        },
      });
      if (!row) return null;
      return {
        ...row,
        minimumFeeCents: row.minimumFeeCents !== null ? row.minimumFeeCents.toString() : null,
      };
    },
  },
  people: {
    async list(
      tx: Prisma.TransactionClient,
      session: Session,
      q: string,
      page?: number,
      filters: { status?: string; role?: string; teamId?: string; artistId?: string } = {},
    ) {
      requireArea(session, 'people');
      const [persons, teams, artists] = q ? await Promise.all([
        matchedIds(tx, 'person', q), matchedIds(tx, 'team', q), matchedIds(tx, 'artist', q),
      ]) : [[], [], []];
      const emailMatchedAccounts = q
        ? await tx.$queryRaw<{ personId: string }[]>(
            Prisma.sql`SELECT personId FROM Account WHERE ${textContains(Prisma.sql`email`, q)}`,
          )
        : [];
      const emailPersonIds = emailMatchedAccounts.map(a => a.personId);

      const andClauses: Prisma.PersonWhereInput[] = [{ inEnvironment: true }];
      if (q) {
        andClauses.push({
          OR: [
            { id: { in: persons } },
            { id: { in: emailPersonIds } },
            { memberships: { some: { active: true, team: { AND: [teamScope(session), { id: { in: teams } }] } } } },
            {
              memberships: {
                some: {
                  active: true,
                  team: teamScope(session),
                  artists: { some: { teamArtist: { artistId: { in: artists } } } },
                },
              },
            },
          ],
        });
      }
      if (filters.status === 'active') andClauses.push({ account: { is: { active: true, lifecycleStatus: 'ACTIVE' } } });
      else if (filters.status === 'pending_invite') andClauses.push({ account: { is: { lifecycleStatus: 'PENDING_INVITE' } } });
      else if (filters.status === 'inactive') andClauses.push({ account: { is: { OR: [{ active: false }, { lifecycleStatus: 'DISABLED' }] } } });
      else if (filters.status === 'no_account') andClauses.push({ account: { is: null } });
      else if (filters.status === 'empty_scope') {
        andClauses.push({
          account: { is: { active: true, lifecycleStatus: 'ACTIVE', nineAdmin: false } },
          memberships: { some: { active: true, team: teamScope(session), artists: { none: {} } } },
        });
      }
      if (filters.role === 'ADMIN') {
        andClauses.push({ account: { is: { nineAdmin: true } } });
      } else if (filters.role && ['MANAGER', 'SELLER', 'PRODUCER', 'FINANCE', 'ARTIST'].includes(filters.role)) {
        andClauses.push({
          memberships: {
            some: {
              active: true,
              role: filters.role as Role,
              team: teamScope(session),
              ...(filters.teamId ? { teamId: filters.teamId } : {}),
            },
          },
        });
      }
      if (filters.teamId && filters.role !== 'ADMIN') {
        andClauses.push({
          memberships: { some: { active: true, teamId: filters.teamId, team: teamScope(session) } },
        });
      }
      if (filters.artistId) {
        andClauses.push({
          memberships: {
            some: {
              active: true,
              team: teamScope(session),
              artists: { some: { artistId: filters.artistId } },
            },
          },
        });
      }

      return tx.person.findMany({
        where: { AND: andClauses },
        orderBy: [...sorted], ...windowFor(page),
        select: {
          id: true, name: true, reference: true,
          account: { select: { active: true, lifecycleStatus: true, nineAdmin: true, email: true, lastLoginAt: true, provisionedAt: true } },
          memberships: {
            where: { active: true, team: teamScope(session) },
            select: { role: true, team: { select: { name: true } }, _count: { select: { artists: true } } },
          },
        },
      });
    },
    async detail(tx: Prisma.TransactionClient, session: Session, id: string) {
      requireArea(session, 'people');
      const person = await tx.person.findFirst({
        where: { id, inEnvironment: true },
        select: {
          id: true, name: true, reference: true,
          account: {
            select: {
              id: true, email: true, active: true, lifecycleStatus: true, nineAdmin: true, revision: true,
              lastLoginAt: true, lastSeenAt: true, lastLogoutAt: true, provisionedAt: true, passwordSetAt: true,
            },
          },
          memberships: {
            where: { team: teamScope(session) }, orderBy: [{ team: { name: 'asc' } }, { role: 'asc' }],
            select: {
              active: true, revision: true, teamId: true, role: true,
              team: { select: { name: true } },
              artists: { select: { artistId: true, teamArtist: { select: { artist: { select: { name: true } } } } } },
            },
          },
        },
      });
      if (!person) return null;
      const now = new Date();
      const [activeSessionsCount, openToken] = person.account
        ? await Promise.all([
            tx.session.count({ where: { accountId: person.account.id, expiresAt: { gt: now } } }),
            tx.accountToken.findFirst({
              where: { accountId: person.account.id, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
              orderBy: { createdAt: 'desc' },
              select: { purpose: true, expiresAt: true },
            }),
          ])
        : [0, null];
      return {
        ...person,
        activeSessionsCount,
        pendingToken: openToken ? { purpose: openToken.purpose, expiresAt: openToken.expiresAt } : null,
      };
    },
  },
  teams: {
    async list(tx: Prisma.TransactionClient, session: Session, q: string, page?: number) {
      requireArea(session, 'teams');
      return tx.team.findMany({
        where: { AND: [teamScope(session), await named(tx, 'team', q)] }, orderBy: [...sorted], ...windowFor(page),
        select: { id: true, name: true, organization: { select: { name: true, systemKey: true } } },
      });
    },
    detail(tx: Prisma.TransactionClient, session: Session, id: string) {
      requireArea(session, 'teams');
      return tx.team.findFirst({
        where: { AND: [teamScope(session), { id }] },
        select: {
          id: true, name: true, organization: { select: { name: true, systemKey: true } },
          artists: { select: { artist: { select: artistFields } }, orderBy: { artist: { name: 'asc' } } },
        },
      });
    },
  },
};

export function organizations(tx: Prisma.TransactionClient, session: Session) {
  requireArea(session, 'teams');
  return tx.organization.findMany({
    where: { participates: true },
    select: {
      id: true,
      name: true,
      systemKey: true,
      legalName: true,
      tradeName: true,
      documentType: true,
      documentNumber: true,
      email: true,
      phone: true,
      country: true,
      region: true,
      city: true,
      postalCode: true,
      street: true,
      addressNumber: true,
      complement: true,
      issuerRevision: true,
      _count: { select: { teams: true } },
    },
    orderBy: [...sorted],
  });
}

export async function artistOptions(tx: Prisma.TransactionClient, session: Session, personId: string) {
  requireArea(session, 'access');
  const options = await tx.teamArtist.findMany({
    where: { team: teamScope(session) },
    select: { teamId: true, artist: { select: { ...artistFields, personId: true } } },
    orderBy: [{ artist: { name: 'asc' } }, { artistId: 'asc' }],
  });
  return options.map(({ teamId, artist }) => ({
    teamId, id: artist.id, name: artist.name, self: artist.personId === personId,
  }));
}

export function walletOptions(tx: Prisma.TransactionClient, session: Session, clientId: string, teamId: string) {
  requireArea(session, 'access');
  return tx.person.findMany({
    where: { inEnvironment: true, OR: [
      { memberships: { some: { teamId, role: 'SELLER', active: true } } },
      { wallet: { some: { clientId, active: true } } },
    ] },
    orderBy: [...sorted],
    select: { id: true, name: true, reference: true, wallet: { where: { clientId }, select: { active: true, revision: true } } },
  });
}

export type AuditFilters = {
  page?: number;
  actorId?: string;
  from?: string;
  to?: string;
  action?: string;
  entity?: string;
  teamId?: string;
  q?: string;
};

export async function audit(
  tx: Prisma.TransactionClient,
  session: Session,
  pageOrFilters?: number | AuditFilters,
) {
  requireArea(session, 'audit');
  const f: AuditFilters = typeof pageOrFilters === 'number' ? { page: pageOrFilters } : (pageOrFilters ?? {});
  const page = Math.max(1, Math.min(100000, Math.floor(Number(f.page)) || 1));

  const where: Prisma.AuditEventWhereInput = {};
  if (session.teamId) {
    where.teamId = session.teamId;
  } else if (f.teamId) {
    where.teamId = f.teamId;
  }
  if (f.actorId) where.actorId = f.actorId;
  if (f.action) where.action = f.action;
  if (f.entity) where.entity = f.entity;
  if ((f.from && isCivilDate(f.from)) || (f.to && isCivilDate(f.to))) {
    where.at = {
      ...(f.from && isCivilDate(f.from) ? { gte: new Date(`${f.from}T00:00:00.000-03:00`) } : {}),
      ...(f.to && isCivilDate(f.to) ? { lte: new Date(`${f.to}T23:59:59.999-03:00`) } : {}),
    };
  }
  const q = (f.q ?? '').trim().slice(0, 160);
  if (q) {
    const matchedPeople = await matchedIds(tx, 'person', q);
    const matchedEvents = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT id FROM AuditEvent WHERE ${textContains(Prisma.sql`action`, q)} OR ${textContains(Prisma.sql`entity`, q)} OR ${textContains(Prisma.sql`reason`, q)} OR ${textContains(Prisma.sql`CAST(after AS CHAR)`, q)}`,
    );
    where.OR = [
      { id: { in: matchedEvents.map(r => r.id) } },
      { actor: { personId: { in: matchedPeople } } },
    ];
  }

  return tx.auditEvent.findMany({
    where,
    select: {
      id: true, at: true, action: true, entity: true, entityId: true, before: true, after: true, reason: true,
      actorId: true,
      actor: { select: { person: { select: { id: true, name: true } } } },
      team: { select: { id: true, name: true } },
    },
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * 50,
    take: pageOrFilters !== undefined ? 51 : 50,
  });
}

export async function auditFilterOptions(tx: Prisma.TransactionClient, session: Session) {
  requireArea(session, 'audit');
  const [actors, teams] = await Promise.all([
    tx.account.findMany({
      where: { person: { inEnvironment: true } },
      select: { id: true, person: { select: { name: true } } },
      orderBy: [{ person: { name: 'asc' } }],
    }),
    tx.team.findMany({
      where: teamScope(session),
      select: { id: true, name: true },
      orderBy: [...sorted],
    }),
  ]);
  return {
    actors: actors.map(a => ({ id: a.id, name: a.person.name })),
    teams,
  };
}

// This proof returns only the active identity's own authorship and beneficiary flags.
export async function historical(tx: Prisma.TransactionClient, session: Session) {
  const scope = historicalScope(session.identity);
  if (!scope) throw missing();
  const facts = await tx.historicalFact.findMany({
    where: { team: participant, OR: [{ authorId: scope.authorId }, { beneficiaryId: scope.beneficiaryId }] },
    select: { id: true, subject: true, occurredAt: true, authorId: true, beneficiaryId: true },
    orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }], take: 100,
  });
  return facts.map(fact => ({
    id: fact.id, occurredAt: fact.occurredAt, authored: fact.authorId === scope.authorId,
    ownBenefit: fact.beneficiaryId === scope.beneficiaryId,
    ...(fact.authorId === scope.authorId ? { subject: fact.subject } : {}),
  }));
}
