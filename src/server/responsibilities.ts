import 'server-only';
import type { Prisma } from '../generated/prisma/client';
import { canActOnArtist } from '@/domain/policy';
import {
  canChangeResponsibilityTeam, isEligibleDefaultProducer, isValidResponsibilityChoice, materializeArtistResponsibilities,
  type ArtistResponsibilityDefaults, type ResponsibilityChoice, type ResponsibilityProducer, type ResponsibilityTeam,
} from '@/domain/responsibilities';
import type { Command } from '@/domain/input';
import type { Session } from './access';
import { participant, artistScope } from './catalog';
import { changed, forbidden, missing, Problem } from './problems';

type Tx = Prisma.TransactionClient;
const defaultSelect = {
  id: true, name: true,
  defaultProductionMode: true, defaultProductionTeamId: true, defaultProducerPersonId: true,
  defaultFinanceMode: true, defaultFinanceTeamId: true, defaultResponsibilityRevision: true,
} as const;

async function candidates(tx: Tx, artistIds: string[], teamIds: string[]) {
  const [teams, memberships] = await Promise.all([
    tx.team.findMany({ where: { id: { in: teamIds }, ...participant }, select: { id: true, name: true, organization: { select: { name: true, systemKey: true } } }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
    tx.membership.findMany({
      where: { teamId: { in: teamIds }, team: participant, role: 'PRODUCER', active: true, person: { inEnvironment: true }, artists: { some: { artistId: { in: artistIds } } } },
      select: { personId: true, teamId: true, person: { select: { name: true } }, artists: { where: { artistId: { in: artistIds } }, select: { artistId: true } } },
      orderBy: [{ person: { name: 'asc' } }, { personId: 'asc' }],
    }),
  ]);
  return {
    teams: teams.map(t => ({ id: t.id, name: t.name, organizationName: t.organization.name, isNineOrg: t.organization.systemKey === 'NINE' })),
    producers: memberships.flatMap(m => m.artists.map(a => ({ personId: m.personId, teamId: m.teamId, artistId: a.artistId, name: m.person.name }))),
  };
}

export async function loadInheritedResponsibilities(tx: Tx, artists: readonly (ArtistResponsibilityDefaults & { id: string })[]) {
  const ids = [...new Set(artists.flatMap(a => [a.defaultProductionTeamId, a.defaultFinanceTeamId]).filter((id): id is string => id !== null))];
  const pool = ids.length ? await candidates(tx, artists.map(a => a.id), ids) : { teams: [], producers: [] };
  return new Map(artists.map(a => [a.id, materializeArtistResponsibilities(a.id, a, pool.teams, pool.producers)]));
}

export async function getArtistResponsibilitySettings(tx: Tx, session: Session, artistId: string) {
  if (!canActOnArtist(session.identity, session.teamId, 'artist.commercial.edit', artistId)) return null;
  const scope = artistScope(session);
  const artist = await tx.artist.findFirst({
    where: { AND: [scope, { id: artistId }] }, select: defaultSelect,
  });
  if (!artist) return null;
  const ids = session.identity.nineAdmin ? session.teams.map(t => t.id) : session.teamId ? [session.teamId] : [];
  const pool = await candidates(tx, [artist.id], ids);
  const canEditProduction = canChangeResponsibilityTeam(session.identity.nineAdmin, session.teamId, artist.defaultProductionTeamId, artist.defaultProductionTeamId);
  const canEditFinance = canChangeResponsibilityTeam(session.identity.nineAdmin, session.teamId, artist.defaultFinanceTeamId, artist.defaultFinanceTeamId);
  return {
    revision: artist.defaultResponsibilityRevision,
    production: canEditProduction ? { mode: artist.defaultProductionMode, teamId: artist.defaultProductionTeamId, producerPersonId: artist.defaultProducerPersonId } : null,
    finance: canEditFinance ? { mode: artist.defaultFinanceMode, teamId: artist.defaultFinanceTeamId } : null,
    teams: pool.teams,
    producers: pool.producers,
  };
}

export async function updateArtistResponsibilities(tx: Tx, session: Session, cmd: Extract<Command, { action: 'artist.responsibilities.update' }>) {
  if (!canActOnArtist(session.identity, session.teamId, 'artist.commercial.edit', cmd.id)) throw forbidden();
  const artist = await tx.artist.findFirst({ where: { AND: [artistScope(session), { id: cmd.id }] }, select: defaultSelect });
  if (!artist) throw missing();
  if (artist.defaultResponsibilityRevision !== cmd.revision) throw changed();
  const next = {
    production: cmd.production,
    finance: cmd.finance,
  };
  if (!next.production && !next.finance) throw new Problem(422, 'Escolha uma responsabilidade para alterar.');
  if (next.production && !canChangeResponsibilityTeam(session.identity.nineAdmin, session.teamId, artist.defaultProductionTeamId, next.production.teamId)) throw forbidden();
  if (next.finance && !canChangeResponsibilityTeam(session.identity.nineAdmin, session.teamId, artist.defaultFinanceTeamId, next.finance.teamId)) throw forbidden();
  const teamIds = [...new Set([next.production?.teamId, next.finance?.teamId].filter((id): id is string => !!id))];
  const pool: { teams: ResponsibilityTeam[]; producers: ResponsibilityProducer[] } = teamIds.length ? await candidates(tx, [artist.id], teamIds) : { teams: [], producers: [] };
  const verify = (choice: ResponsibilityChoice) => {
    if (!isValidResponsibilityChoice(choice, pool.teams)) throw new Problem(422, 'Selecione uma equipe válida para esta responsabilidade.');
    if (choice.producerPersonId && !isEligibleDefaultProducer(artist.id, choice.teamId, choice.producerPersonId, pool.producers)) throw new Problem(422, 'Selecione um produtor ativo, da equipe e com acesso ao artista.');
  };
  if (next.production) verify(next.production);
  if (next.finance) verify(next.finance);
  const before = {
    productionMode: artist.defaultProductionMode, productionTeamId: artist.defaultProductionTeamId, producerPersonId: artist.defaultProducerPersonId,
    financeMode: artist.defaultFinanceMode, financeTeamId: artist.defaultFinanceTeamId, revision: artist.defaultResponsibilityRevision,
  };
  const after = {
    productionMode: next.production?.mode ?? before.productionMode,
    productionTeamId: next.production ? next.production.teamId : before.productionTeamId,
    producerPersonId: next.production ? next.production.producerPersonId ?? null : before.producerPersonId,
    financeMode: next.finance?.mode ?? before.financeMode,
    financeTeamId: next.finance ? next.finance.teamId : before.financeTeamId,
  };
  if (after.productionMode === before.productionMode && after.productionTeamId === before.productionTeamId && after.producerPersonId === before.producerPersonId && after.financeMode === before.financeMode && after.financeTeamId === before.financeTeamId) return { id: artist.id, revision: before.revision };
  const result = await tx.artist.updateMany({
    where: { id: artist.id, defaultResponsibilityRevision: cmd.revision },
    data: {
      ...(next.production ? { defaultProductionMode: after.productionMode, defaultProductionTeamId: after.productionTeamId, defaultProducerPersonId: after.producerPersonId } : {}),
      ...(next.finance ? { defaultFinanceMode: after.financeMode, defaultFinanceTeamId: after.financeTeamId } : {}),
      defaultResponsibilityRevision: { increment: 1 },
    },
  });
  if (result.count !== 1) throw changed();
  await tx.auditEvent.create({ data: {
    teamId: session.teamId, actorId: session.accountId, action: cmd.action, entity: 'artist', entityId: artist.id,
    before, after: { ...after, revision: before.revision + 1, label: artist.name },
  } });
  return { id: artist.id, revision: before.revision + 1 };
}
