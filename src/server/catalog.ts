import 'server-only';
import { Prisma } from '../generated/prisma/client';
import { allowedArtists, historicalScope } from '@/domain/policy';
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
    async list(tx: Prisma.TransactionClient, session: Session, q: string, page?: number) {
      requireArea(session, 'people');
      const [persons, teams, artists] = q ? await Promise.all([
        matchedIds(tx, 'person', q), matchedIds(tx, 'team', q), matchedIds(tx, 'artist', q),
      ]) : [[], [], []];
      return tx.person.findMany({
        where: {
          inEnvironment: true,
          ...(q ? { OR: [
            { id: { in: persons } },
            { memberships: { some: { active: true, team: { AND: [teamScope(session), { id: { in: teams } }] } } } },
            { memberships: { some: {
              active: true, team: teamScope(session), artists: { some: { teamArtist: { artistId: { in: artists } } } },
            } } },
          ] } : {}),
        },
        orderBy: [...sorted], ...windowFor(page),
        select: {
          id: true, name: true, reference: true, account: { select: { active: true, nineAdmin: true } },
          memberships: {
            where: { active: true, team: teamScope(session) },
            select: { role: true, team: { select: { name: true } }, _count: { select: { artists: true } } },
          },
        },
      });
    },
    detail(tx: Prisma.TransactionClient, session: Session, id: string) {
      requireArea(session, 'people');
      return tx.person.findFirst({
        where: { id, inEnvironment: true },
        select: {
          id: true, name: true, reference: true,
          account: { select: { id: true, email: true, active: true, nineAdmin: true, revision: true } },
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
    },
  },
  teams: {
    async list(tx: Prisma.TransactionClient, session: Session, q: string, page?: number) {
      requireArea(session, 'teams');
      return tx.team.findMany({
        where: { AND: [teamScope(session), await named(tx, 'team', q)] }, orderBy: [...sorted], ...windowFor(page),
        select: { id: true, name: true, organization: { select: { name: true } } },
      });
    },
    detail(tx: Prisma.TransactionClient, session: Session, id: string) {
      requireArea(session, 'teams');
      return tx.team.findFirst({
        where: { AND: [teamScope(session), { id }] },
        select: {
          id: true, name: true, organization: { select: { name: true } },
          artists: { select: { artist: { select: artistFields } }, orderBy: { artist: { name: 'asc' } } },
        },
      });
    },
  },
};

export function organizations(tx: Prisma.TransactionClient, session: Session) {
  requireArea(session, 'teams');
  return tx.organization.findMany({ where: { participates: true }, select: { id: true, name: true }, orderBy: [...sorted] });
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

export function audit(tx: Prisma.TransactionClient, session: Session, page?: number) {
  requireArea(session, 'audit');
  return tx.auditEvent.findMany({
    where: session.teamId ? { teamId: session.teamId } : {},
    select: {
      id: true, at: true, action: true, entity: true, entityId: true, before: true, after: true, reason: true,
      actor: { select: { person: { select: { name: true } } } }, team: { select: { name: true } },
    },
    orderBy: [{ at: 'desc' }, { id: 'desc' }], skip: ((page ?? 1) - 1) * 50, take: page ? 51 : 50,
  });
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
