import 'server-only';
import type { Command } from '@/domain/input';
import { contextAllowed } from '@/domain/policy';
import { Prisma } from '../generated/prisma/client';
import { requireArea, requireSession, type Session } from './access';
import { withAuthority } from './authority';
import { updateArtistResponsibilities } from './responsibilities';
import { artistScope, clientScope, participant, venueScope } from './catalog';
import {
  createDeal,
  createUnavailability,
  extendSignalEvidence,
  includeShowInDeal,
  recordContractEvidence,
  recordSignalEvidence,
  removeUnavailability,
  replaceDealClient,
  setShowPhase,
  updateArtistCommercial,
  updateDealInstallments,
  updateDealPacts,
  updateDealPartial,
  updateDealPricing,
  updateShowConditions,
  updateShowIdentity,
  updateShowLocation,
  updateShowSchedule,
} from './commercial';
import {
  archiveContractTemplate,
  createContractTemplate,
  duplicateContractTemplate,
  initDealContractDraft,
  issueContractDocumentVersion,
  markContractVersionSent,
  saveDealContractDraft,
  saveDraftAsContractTemplate,
  updateContractTemplate,
} from './contracts';
import {
  assignProduction,
  claimProduction,
  deliverProduction,
  importProductionTeam,
  markProductionEntryPaid,
  recordProductionPayment,
  recordProductionResource,
  registerProductionPerson,
  removeProductionEntry,
  savePersonDestination,
  saveProductionEntry,
  voidProductionPayment,
} from './production';
import {
  attributeDealReceipt,
  closeShowFinancial,
  markInstallmentReceived,
  markObligationPaid,
  openShowFinancialReview,
  overrideShowTeamFeeRule,
  recordObligationPayment,
  recordShowTeamFeeEntry,
  reviewShowTeamFeeEntry,
  reviewSignalConference,
  saveArtistCareerRule,
  saveDealReceipt,
  saveDealShowPrices,
  saveDealTeamTransfer,
  saveShowEconomicTerms,
  voidDealReceipt,
  voidDealTeamTransfer,
  voidObligationPayment,
  voidShowTeamFeeEntry,
} from './finance';
import {
  markAllNotificationsRead,
  retryMockEmailDelivery,
  setNotificationReadState,
  syncMockEmailOutbox,
} from './notifications';
import {
  createFeedbackReport,
  publishAnnouncement,
  updateFeedbackReportStatus,
  withdrawAnnouncement,
} from './local-ops';
import { retryCalendarSyncItem, simulateCalendarSync } from './calendar-sync';
import {
  changeOwnPassword,
  createOrganization,
  createResetToken,
  provisionAccount,
  revokeAccountSessions,
  updateOrganization,
} from './accounts';
import {
  findDuplicateClientInTeam,
  invalidateStaleClientAccessRequests,
  normalizeClientDocumentKey,
  requestClientAccess,
  reviewClientAccessRequest,
} from './client-access';
import { changed, forbidden, missing, Problem } from './problems';

type Tx = Prisma.TransactionClient;
type AuditValue = Prisma.InputJsonObject;

function log(tx: Tx, session: Session, event: {
  teamId?: string | null; action: Command['action']; entity: string; entityId: string;
  before?: AuditValue; after?: AuditValue; reason?: string | null; label?: string;
}) {
  const { label, after, ...fields } = event;
  return tx.auditEvent.create({ data: {
    teamId: session.teamId, actorId: session.accountId, ...fields,
    after: label ? { ...after, label } : after,
  } });
}

function catalogChange<T extends Record<string, string | null | undefined>>(record: T, updated: T) {
  const keys = Object.keys(updated).filter(key => updated[key] !== undefined && record[key] !== updated[key]);
  return {
    before: Object.fromEntries(keys.map(key => [key, record[key]])),
    after: Object.fromEntries(keys.map(key => [key, updated[key]])),
  };
}

async function findTeam(tx: Tx, session: Session, id: string, respectSelection = true) {
  if (!session.teams.some(team => team.id === id) || (respectSelection && session.teamId && session.teamId !== id)) throw missing();
  const team = await tx.team.findFirst({ where: { id, ...participant }, select: { id: true, name: true } });
  if (!team) throw missing();
  return team;
}

async function findPerson(tx: Tx, id: string) {
  const person = await tx.person.findFirst({
    where: { id, inEnvironment: true }, select: { id: true, name: true, reference: true },
  });
  if (!person) throw missing();
  return person;
}

async function mutate(tx: Tx, session: Session, cmd: Command): Promise<Record<string, unknown>> {
  const action = cmd.action;
  if (action === 'context') {
    if (!contextAllowed(session.identity, session.teams.map(team => team.id), cmd.teamId)) throw forbidden();
    if (cmd.teamId !== session.teamId || session.contextChanged) {
      await tx.session.update({ where: { tokenHash: session.key }, data: { teamId: cmd.teamId } });
      await log(tx, session, {
        action, teamId: cmd.teamId, entity: 'session-context', entityId: session.accountId,
        before: { teamId: session.teamId }, after: { teamId: cmd.teamId },
      });
    }
    return {};
  }
  if (cmd.context !== session.teamId) throw new Problem(409, 'Seu ambiente mudou. Abra o cadastro novamente.');
  switch (action) {
    case 'person.create': {
      requireArea(session, 'people');
      const { name, reference } = cmd;
      const person = await tx.person.create({ data: { name, reference, inEnvironment: true }, select: { id: true } });
      await log(tx, session, { action, entity: 'person', entityId: person.id, label: name, after: { name, reference: reference ?? null } });
      return person;
    }
    case 'person.update': {
      requireArea(session, 'people');
      const person = await findPerson(tx, cmd.id);
      const data = { name: cmd.name, reference: cmd.reference };
      const change = catalogChange(person, data);
      if (Object.keys(change.after).length) {
        await tx.person.update({ where: { id: person.id }, data });
        await log(tx, session, { action, entity: 'person', entityId: person.id, label: cmd.name, ...change });
      }
      return { id: person.id };
    }
    case 'team.create': {
      requireArea(session, 'teams');
      const org = await tx.organization.findFirst({ where: { id: cmd.organizationId, participates: true }, select: { id: true } });
      if (!org) throw missing();
      const team = await tx.team.create({
        data: { name: cmd.name, organizationId: org.id }, select: { id: true },
      });
      await log(tx, session, { action, teamId: team.id, entity: 'team', entityId: team.id, label: cmd.name, after: { name: cmd.name, organizationId: org.id } });
      return team;
    }
    case 'team.update': {
      requireArea(session, 'teams');
      const team = await findTeam(tx, session, cmd.id);
      if (team.name !== cmd.name) {
        await tx.team.update({ where: { id: team.id }, data: { name: cmd.name } });
        await log(tx, session, { action, teamId: team.id, entity: 'team', entityId: team.id, label: cmd.name, before: { name: team.name }, after: { name: cmd.name } });
      }
      return { id: team.id };
    }
    case 'artist.create': {
      requireArea(session, 'teams');
      const team = await findTeam(tx, session, cmd.teamId);
      const person = cmd.personId ? await findPerson(tx, cmd.personId) : null;
      const artist = await tx.artist.create({
        data: { name: cmd.name, personId: person?.id, managementTeamId: team.id, teams: { create: { teamId: team.id } } },
        select: { id: true },
      });
      await log(tx, session, { action, teamId: team.id, entity: 'artist', entityId: artist.id, label: cmd.name, after: { name: cmd.name, personId: person?.id ?? null } });
      return artist;
    }
    case 'artist.update': {
      requireArea(session, 'teams');
      const artist = await tx.artist.findFirst({ where: { ...artistScope(session), id: cmd.id }, select: { id: true, name: true } });
      if (!artist) throw missing();
      if (artist.name !== cmd.name) {
        await tx.artist.update({ where: { id: artist.id }, data: { name: cmd.name } });
        await log(tx, session, { action, entity: 'artist', entityId: artist.id, label: cmd.name, before: { name: artist.name }, after: { name: cmd.name } });
      }
      return { id: artist.id };
    }
    case 'artist.management': {
      if (!session.identity.nineAdmin || session.teamId) throw forbidden();
      const team = await findTeam(tx, session, cmd.teamId);
      const artist = await tx.artist.findFirst({
        where: { id: cmd.artistId, teams: { some: { teamId: team.id } } },
        select: { id: true, name: true, managementTeamId: true, managementRevision: true },
      });
      if (!artist) throw missing();
      if (artist.managementRevision !== cmd.revision) throw changed();
      if (artist.managementTeamId === team.id) return { id: artist.id };
      const result = await tx.artist.updateMany({
        where: { id: artist.id, managementRevision: cmd.revision },
        data: { managementTeamId: team.id, managementRevision: { increment: 1 } },
      });
      if (!result.count) throw changed();
      await log(tx, session, {
        action, teamId: team.id, entity: 'artist', entityId: artist.id, label: artist.name,
        before: { managementTeamId: artist.managementTeamId, revision: cmd.revision },
        after: { managementTeamId: team.id, revision: cmd.revision + 1 },
      });
      return { id: artist.id };
    }
    case 'artist.link': {
      requireArea(session, 'teams');
      const team = await findTeam(tx, session, cmd.teamId);
      const artist = await tx.artist.findFirst({
        where: { id: cmd.artistId, teams: { some: { team: participant } } }, select: { id: true, name: true },
      });
      if (!artist) throw missing();
      const key = { teamId: team.id, artistId: artist.id };
      if (!await tx.teamArtist.findUnique({ where: { teamId_artistId: key } })) {
        await tx.teamArtist.create({ data: key });
        await log(tx, session, { action, teamId: team.id, entity: 'artist', entityId: artist.id, label: artist.name, after: key });
      }
      return { id: artist.id };
    }
    case 'membership.set': {
      requireArea(session, 'access');
      const team = await findTeam(tx, session, cmd.teamId);
      const person = await findPerson(tx, cmd.personId);
      const artistIds = [...new Set(cmd.artistIds)].sort();
      const artists = await tx.teamArtist.findMany({
        where: { teamId: team.id, artistId: { in: artistIds }, ...(cmd.role === 'ARTIST' ? { artist: { personId: person.id } } : {}) },
        select: { artistId: true, artist: { select: { name: true } } },
      });
      if (artists.length !== artistIds.length) throw missing();
      const key = { personId: person.id, teamId: team.id, role: cmd.role };
      const where = { personId_teamId_role: key };
      const prior = await tx.membership.findUnique({ where, include: { artists: { select: { artistId: true, teamArtist: { select: { artist: { select: { name: true } } } } }, orderBy: { artistId: 'asc' } } } });
      if ((prior?.revision ?? null) !== cmd.expectedRevision) throw changed();
      const before = prior ? {
        role: cmd.role, active: prior.active, revision: prior.revision, artistIds: prior.artists.map(scope => scope.artistId),
        artistNames: prior.artists.map(scope => scope.teamArtist.artist.name),
      } : undefined;
      if (prior && prior.active === cmd.active && JSON.stringify(before?.artistIds) === JSON.stringify(artistIds)) return { id: person.id };
      await tx.membership.upsert({
        where, create: { ...key, active: cmd.active }, update: { active: cmd.active, revision: { increment: 1 } },
      });
      await tx.artistScope.deleteMany({ where: key });
      if (artistIds.length) await tx.artistScope.createMany({ data: artistIds.map(artistId => ({ ...key, artistId })) });
      // V98 R04: ao desativar vínculo SELLER na equipe, invalida solicitações de carteira PENDING da pessoa nessa equipe.
      if (cmd.role === 'SELLER' && !cmd.active) {
        await invalidateStaleClientAccessRequests(tx, session, {
          personId: person.id,
          teamId: team.id,
          reason: 'Vínculo Comercial (Vendedor) desativado nesta equipe antes da decisão.',
        });
      }
      await log(tx, session, {
        action, teamId: team.id, entity: 'membership', entityId: person.id, label: person.name, before,
        after: { ...key, active: cmd.active, revision: prior ? prior.revision + 1 : 0, artistIds, artistNames: artists.map(scope => scope.artist.name) }, reason: cmd.reason,
      });
      return { id: person.id };
    }
    case 'account.active': {
      requireArea(session, 'access');
      const account = await tx.account.findFirst({
        where: { id: cmd.id, person: { inEnvironment: true } },
        select: {
          id: true,
          personId: true,
          active: true,
          lifecycleStatus: true,
          nineAdmin: true,
          revision: true,
          person: { select: { name: true } },
        },
      });
      if (!account) throw missing();
      if (account.nineAdmin) throw forbidden();
      if (account.revision !== cmd.revision) throw changed();
      const nextLifecycle = cmd.active ? 'ACTIVE' : 'DISABLED';
      if (account.active !== cmd.active || account.lifecycleStatus !== nextLifecycle) {
        const now = new Date();
        const updated = await tx.account.updateMany({
          where: { id: account.id, revision: cmd.revision },
          data: { active: cmd.active, lifecycleStatus: nextLifecycle, revision: { increment: 1 } },
        });
        if (updated.count !== 1) throw changed();
        if (!cmd.active) {
          await tx.session.deleteMany({ where: { accountId: account.id } });
          await tx.accountToken.updateMany({
            where: { accountId: account.id, usedAt: null, revokedAt: null },
            data: { revokedAt: now },
          });
          // V98 R04: invalida solicitações de carteira pendentes ao desativar conta
          await tx.clientAccessRequest.updateMany({
            where: { requesterPersonId: account.personId, status: 'PENDING' },
            data: {
              status: 'INVALIDATED',
              reviewNote: 'Solicitação invalidada automaticamente pela desativação da conta.',
              reviewedByAccountId: session.accountId,
              reviewedByPersonId: session.identity.personId,
              reviewedAt: now,
            },
          });
        }
        await log(tx, session, {
          action,
          entity: 'account',
          entityId: account.id,
          label: account.person.name,
          before: { active: account.active, lifecycleStatus: account.lifecycleStatus },
          after: { active: cmd.active, lifecycleStatus: nextLifecycle, personId: account.personId },
          reason: cmd.reason,
        });
      }
      return { id: account.personId };
    }
    case 'organization.create':
      return createOrganization(tx, session, cmd);
    case 'organization.update':
      return updateOrganization(tx, session, cmd);
    case 'account.provision':
      return provisionAccount(tx, session, cmd);
    case 'account.resetToken.create':
      return createResetToken(tx, session, cmd);
    case 'account.sessions.revoke':
      return revokeAccountSessions(tx, session, cmd);
    case 'account.password.change':
      return changeOwnPassword(tx, session, cmd);
    case 'client.create': {
      requireArea(session, 'clients');
      const team = await findTeam(tx, session, cmd.teamId);
      const docKey = normalizeClientDocumentKey(cmd.data.documentType, cmd.data.documentNumber, cmd.data.documentCountry);
      if (docKey) {
        const dup = await findDuplicateClientInTeam(tx, team.id, docKey);
        if (dup) {
          const inOwnWallet = session.identity.nineAdmin || dup.wallet.some(w => w.personId === session.identity.personId);
          throw new Problem(
            409,
            inOwnWallet
              ? 'Já existe um cliente cadastrado com este documento na sua carteira.'
              : 'Já existe um cliente cadastrado com este documento nesta equipe fora da sua carteira. Solicite liberação de acesso ao administrador.',
          );
        }
      }
      const created = await tx.client.create({
        data: {
          ...cmd.data,
          normalizedDocKey: docKey,
          teamId: team.id,
          ...(session.identity.nineAdmin ? {} : { wallet: { create: { personId: session.identity.personId } } }),
        },
        select: { id: true },
      });
      await log(tx, session, { action, teamId: team.id, entity: 'client', entityId: created.id, label: cmd.data.name, after: { name: cmd.data.name } });
      return created;
    }
    case 'client.update': {
      const current = await tx.client.findFirst({ where: { ...clientScope(session), id: cmd.id } });
      if (!current) throw missing();
      if (current.revision !== cmd.revision) throw changed();
      const docKey = normalizeClientDocumentKey(cmd.data.documentType, cmd.data.documentNumber, cmd.data.documentCountry);
      if (docKey) {
        const dup = await findDuplicateClientInTeam(tx, current.teamId, docKey, current.id);
        if (dup) {
          const inOwnWallet = session.identity.nineAdmin || dup.wallet.some(w => w.personId === session.identity.personId);
          throw new Problem(
            409,
            inOwnWallet
              ? 'Já existe outro cliente cadastrado com este documento na sua carteira.'
              : 'Já existe outro cliente cadastrado com este documento nesta equipe fora da sua carteira. Solicite liberação de acesso ao administrador.',
          );
        }
      }
      const prior = Object.fromEntries(Object.keys(cmd.data).map(key => [key, current[key as keyof typeof cmd.data]]));
      const change = catalogChange(prior, cmd.data);
      if (Object.keys(change.after).length || current.normalizedDocKey !== docKey) {
        await tx.client.update({ where: { id: current.id }, data: { ...cmd.data, normalizedDocKey: docKey, revision: { increment: 1 } } });
        if (Object.keys(change.after).length) {
          await log(tx, session, { action, teamId: current.teamId, entity: 'client', entityId: current.id, label: cmd.data.name, ...change });
        }
      }
      return { id: current.id };
    }
    case 'client.access.request':
      return requestClientAccess(tx, session, cmd);
    case 'client.access.review':
      return reviewClientAccessRequest(tx, session, cmd);
    case 'wallet.set': {
      requireArea(session, 'access');
      const scoped = await tx.client.findFirst({ where: { ...clientScope(session), id: cmd.clientId }, select: { id: true, teamId: true, name: true } });
      if (!scoped) throw missing();
      const person = await findPerson(tx, cmd.personId);
      const key = { clientId: scoped.id, personId: cmd.personId };
      const where = { clientId_personId: key };
      const prior = await tx.walletGrant.findUnique({ where, select: { active: true, revision: true } });
      if ((prior?.revision ?? null) !== cmd.expectedRevision) throw changed();
      if (cmd.active && !await tx.membership.findFirst({
        where: { personId: cmd.personId, teamId: scoped.teamId, role: 'SELLER', active: true }, select: { personId: true },
      })) throw new Problem(409, 'Vincule esta pessoa ao Comercial da equipe antes de liberar a carteira.');
      if (prior?.active !== cmd.active) {
        await tx.walletGrant.upsert({ where, create: { ...key, active: cmd.active }, update: { active: cmd.active, revision: { increment: 1 } } });
        await log(tx, session, {
          action, teamId: scoped.teamId, entity: 'wallet', entityId: scoped.id, label: scoped.name,
          before: prior ?? undefined, after: { ...key, seller: person.name, active: cmd.active, revision: prior ? prior.revision + 1 : 0 }, reason: cmd.reason,
        });
      }
      return { id: scoped.id };
    }
    case 'venue.create': {
      requireArea(session, 'venues');
      const team = await findTeam(tx, session, cmd.teamId);
      const created = await tx.venue.create({ data: { ...cmd.data, addedByTeamId: team.id }, select: { id: true } });
      await log(tx, session, { action, teamId: team.id, entity: 'venue', entityId: created.id, label: cmd.data.name, after: { name: cmd.data.name } });
      return created;
    }
    case 'venue.update': {
      const current = await tx.venue.findFirst({ where: { ...venueScope(session), id: cmd.id } });
      if (!current) throw missing();
      if (!session.identity.nineAdmin && current.addedByTeamId !== session.teamId) throw forbidden();
      if (current.revision !== cmd.revision) throw changed();
      const prior = Object.fromEntries(Object.keys(cmd.data).map(key => [key, current[key as keyof typeof cmd.data]]));
      const change = catalogChange(prior, cmd.data);
      if (Object.keys(change.after).length) {
        await tx.venue.update({ where: { id: current.id }, data: { ...cmd.data, revision: { increment: 1 } } });
        await log(tx, session, { action, teamId: current.addedByTeamId, entity: 'venue', entityId: current.id, label: cmd.data.name, ...change });
      }
      return { id: current.id };
    }
    case 'artist.responsibilities.update':
      return updateArtistResponsibilities(tx, session, cmd);
    case 'artist.commercial.update':
      return updateArtistCommercial(tx, session, cmd);
    case 'deal.create':
      return createDeal(tx, session, cmd);
    case 'deal.pricing.update':
      return updateDealPricing(tx, session, cmd);
    case 'deal.partial.update':
      return updateDealPartial(tx, session, cmd);
    case 'deal.pacts.update':
      return updateDealPacts(tx, session, cmd);
    case 'deal.installments.update':
      return updateDealInstallments(tx, session, cmd);
    case 'deal.client.replace':
      return replaceDealClient(tx, session, cmd);
    case 'show.include':
      return includeShowInDeal(tx, session, cmd);
    case 'show.identity.update':
      return updateShowIdentity(tx, session, cmd);
    case 'show.schedule.update':
      return updateShowSchedule(tx, session, cmd);
    case 'show.location.update':
      return updateShowLocation(tx, session, cmd);
    case 'show.conditions.update':
      return updateShowConditions(tx, session, cmd);
    case 'show.phase.set':
      return setShowPhase(tx, session, cmd);
    case 'evidence.signal.record':
      return recordSignalEvidence(tx, session, cmd);
    case 'evidence.signal.extend':
      return extendSignalEvidence(tx, session, cmd);
    case 'evidence.contract.record':
      return recordContractEvidence(tx, session, cmd);
    case 'unavailability.create':
      return createUnavailability(tx, session, cmd);
    case 'unavailability.remove':
      return removeUnavailability(tx, session, cmd);
    case 'production.claim':
      return claimProduction(tx, session, cmd);
    case 'production.assign':
      return assignProduction(tx, session, cmd);
    case 'production.entry.save':
      return saveProductionEntry(tx, session, cmd);
    case 'production.entry.remove':
      return removeProductionEntry(tx, session, cmd);
    case 'production.deliver':
      return deliverProduction(tx, session, cmd);
    case 'production.team.import':
      return importProductionTeam(tx, session, cmd);
    case 'production.person.register':
      return registerProductionPerson(tx, session, cmd);
    case 'production.person.destination.save':
      return savePersonDestination(tx, session, cmd);
    case 'production.resource.record':
      return recordProductionResource(tx, session, cmd);
    case 'production.payment.record':
      return recordProductionPayment(tx, session, cmd);
    case 'production.payment.markPaid':
      return markProductionEntryPaid(tx, session, cmd);
    case 'production.payment.void':
      return voidProductionPayment(tx, session, cmd);
    case 'contract.draft.init':
      return initDealContractDraft(tx, session, cmd);
    case 'contract.draft.save':
      return saveDealContractDraft(tx, session, cmd);
    case 'contract.version.issue':
      return issueContractDocumentVersion(tx, session, cmd);
    case 'contract.version.markSent':
      return markContractVersionSent(tx, session, cmd);
    case 'contract.template.create':
      return createContractTemplate(tx, session, cmd);
    case 'contract.template.update':
      return updateContractTemplate(tx, session, cmd);
    case 'contract.template.duplicate':
      return duplicateContractTemplate(tx, session, cmd);
    case 'contract.template.saveFromDraft':
      return saveDraftAsContractTemplate(tx, session, cmd);
    case 'contract.template.archive':
      return archiveContractTemplate(tx, session, cmd);
    case 'finance.careerRule.save':
      return saveArtistCareerRule(tx, session, cmd);
    case 'finance.prices.save':
      return saveDealShowPrices(tx, session, cmd);
    case 'finance.terms.save':
      return saveShowEconomicTerms(tx, session, cmd);
    case 'finance.receipt.save':
      return saveDealReceipt(tx, session, cmd);
    case 'finance.receipt.markReceived':
      return markInstallmentReceived(tx, session, cmd);
    case 'finance.receipt.void':
      return voidDealReceipt(tx, session, cmd);
    case 'finance.receipt.attribute':
      return attributeDealReceipt(tx, session, cmd);
    case 'finance.signal.review':
      return reviewSignalConference(tx, session, cmd);
    case 'finance.transfer.save':
      return saveDealTeamTransfer(tx, session, cmd);
    case 'finance.transfer.void':
      return voidDealTeamTransfer(tx, session, cmd);
    case 'finance.obligation.payment.record':
      return recordObligationPayment(tx, session, cmd);
    case 'finance.obligation.payment.markPaid':
      return markObligationPaid(tx, session, cmd);
    case 'finance.obligation.payment.void':
      return voidObligationPayment(tx, session, cmd);
    case 'finance.teamFee.override':
      return overrideShowTeamFeeRule(tx, session, cmd);
    case 'finance.teamFee.entry.record':
      return recordShowTeamFeeEntry(tx, session, cmd);
    case 'finance.teamFee.entry.review':
      return reviewShowTeamFeeEntry(tx, session, cmd);
    case 'finance.teamFee.entry.void':
      return voidShowTeamFeeEntry(tx, session, cmd);
    case 'finance.show.close':
      return closeShowFinancial(tx, session, cmd);
    case 'finance.show.review.open':
      return openShowFinancialReview(tx, session, cmd);
    case 'notification.read':
      return setNotificationReadState(tx, session, cmd);
    case 'notification.readAll':
      return markAllNotificationsRead(tx, session);
    case 'notification.syncMock':
      return syncMockEmailOutbox(tx, session, {
        simulateFailureEventKey: cmd.simulateFailureEventKey ?? null,
        targetPersonId: cmd.targetPersonId ?? null,
        targetTeamId: cmd.targetTeamId ?? null,
      });
    case 'notification.retryMock':
      return retryMockEmailDelivery(tx, session, cmd);
    case 'feedback.create':
      return createFeedbackReport(tx, session, cmd);
    case 'feedback.updateStatus':
      return updateFeedbackReportStatus(tx, session, cmd);
    case 'announcement.publish':
      return publishAnnouncement(tx, session, cmd);
    case 'announcement.withdraw':
      return withdrawAnnouncement(tx, session, cmd);
    case 'calendar.sync.simulate':
      return simulateCalendarSync(tx, session, cmd);
    case 'calendar.sync.retry':
      return retryCalendarSyncItem(tx, session, cmd);
  }
}

// O mesmo AuthorityGate serializa a consulta com um POST ainda em trânsito.
// Se a consulta chegar primeiro, a marca negativa impede o POST tardio.
export function reconcileIntent(token: string | undefined, id: string) {
  return withAuthority(async tx => {
    const { accountId } = await requireSession(tx, token);
    const marker = await tx.commandIntent.upsert({
      where: { id }, update: {}, create: { id, accountId, committed: false },
    });
    if (marker.accountId !== accountId) throw forbidden();
    return { committed: marker.committed };
  });
}

export function apply(token: string | undefined, cmd: Command, id?: string) {
  return withAuthority(async tx => {
    const session = await requireSession(tx, token);
    if (id) {
      if (await tx.commandIntent.findUnique({ where: { id } })) throw changed();
      await tx.commandIntent.create({ data: { id, accountId: session.accountId, committed: true } });
    }
    return mutate(tx, session, cmd);
  });
}
