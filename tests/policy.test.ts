import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowed,
  allowedArtists,
  artistsForAction,
  canActOnArtist,
  canEditShowLocal,
  canManageAgreementScope,
  canManageUnavailability,
  canReadDeal,
  canReadOwnDealHistory,
  canReadShowCommercial,
  canSeeAgendaShow,
  contextAllowed,
  historicalScope,
  type DealAuthSubject,
  type Identity,
} from '../src/domain/policy';

const seller: Identity = { personId: 'p', nineAdmin: false, active: true, memberships: [
  { teamId: 'nine', role: 'SELLER', active: true, artists: [{ artistId: 'sol' }] },
  { teamId: 'nine', role: 'PRODUCER', active: true, artists: [{ artistId: 'lua' }] },
  { teamId: 'externa', role: 'PRODUCER', active: true, artists: [] },
] };

test('papéis acumulam no ambiente e lista artística vazia permanece vazia', () => {
  assert.equal(allowed(seller, 'nine', 'clients'), true);
  assert.equal(allowed(seller, 'externa', 'clients'), false);
  assert.equal(allowed(seller, 'nine', 'access'), false);
  assert.deepEqual(allowedArtists(seller, 'nine'), ['sol', 'lua']);
  assert.deepEqual(allowedArtists(seller, 'externa'), []);
});

test('ADMIN institucional precisa de identidade ativa e ambiente participante', () => {
  const admin = { ...seller, nineAdmin: true };
  assert.equal(contextAllowed(admin, ['externa'], 'externa'), true);
  assert.equal(contextAllowed(admin, ['externa'], 'fora'), false);
  assert.equal(allowed({ ...admin, active: false }, 'externa', 'people'), false);
});

test('G08 preserva autoria e benefício próprios após revogação, com conta ativa', () => {
  const moved = { ...seller, memberships: [] };
  assert.deepEqual(historicalScope(moved), { authorId: 'p', beneficiaryId: 'p' });
  assert.equal(allowed(moved, 'nine', 'clients'), false);
  assert.equal(historicalScope({ ...moved, active: false }), null);
  assert.equal(canReadOwnDealHistory(moved, { ownerPersonId: 'p', createdByPersonId: 'admin' }), true);
  assert.equal(canReadOwnDealHistory(moved, { ownerPersonId: 'other', createdByPersonId: 'p' }), true);
  assert.equal(canReadOwnDealHistory(moved, { ownerPersonId: 'other', createdByPersonId: 'admin' }), false);
  assert.equal(canReadOwnDealHistory({ ...moved, active: false }, { ownerPersonId: 'p', createdByPersonId: 'p' }), false);
});

test('R03: autorização por papel+artista+ação não mistura escopo de Produtor com Comercial', () => {
  assert.deepEqual(artistsForAction(seller, 'nine', 'commercial.sell'), ['sol']);
  assert.deepEqual(artistsForAction(seller, 'nine', 'agenda.read'), ['sol', 'lua']);
  assert.equal(canActOnArtist(seller, 'nine', 'commercial.sell', 'sol'), true);
  assert.equal(canActOnArtist(seller, 'nine', 'commercial.sell', 'lua'), false);
  assert.equal(canActOnArtist(seller, 'nine', 'agenda.read', 'lua'), true);
  assert.equal(canActOnArtist(seller, 'externa', 'agenda.read', 'sol'), false);
});

test('R03/D03: pacote misto, vendedor alheio e gestor externo respeitam limites por apresentação', () => {
  const mixedDeal: DealAuthSubject = {
    teamId: 'nine',
    commercialOrigin: 'NINE',
    ownerPersonId: 'p',
    createdByPersonId: 'p',
    shows: [
      { id: 's1', artistId: 'sol', artistTeamId: 'nine' },
      { id: 's2', artistId: 'lua', artistTeamId: 'externa' },
    ],
  };
  // Vendedor 'p' só tem SELLER para 'sol' (não para 'lua'): lê s1 mas não edita o pacote inteiro
  assert.equal(canReadShowCommercial(seller, 'nine', mixedDeal, mixedDeal.shows[0]), true);
  assert.equal(canReadShowCommercial(seller, 'nine', mixedDeal, mixedDeal.shows[1]), false);
  assert.equal(canEditShowLocal(seller, 'nine', mixedDeal, mixedDeal.shows[0]), true);
  assert.equal(canEditShowLocal(seller, 'nine', mixedDeal, mixedDeal.shows[1]), false);
  assert.equal(canManageAgreementScope(seller, 'nine', mixedDeal), false);
  assert.equal(canManageAgreementScope(seller, 'nine', mixedDeal, ['s1']), true);

  // Gestor externo consulta apresentação da própria equipe (U3B-H10), mas não altera venda Nine unilateralmente
  const extManager: Identity = {
    personId: 'mgr-ext',
    active: true,
    nineAdmin: false,
    memberships: [{ teamId: 'externa', role: 'MANAGER', active: true, artists: [{ artistId: 'lua' }] }],
  };
  assert.equal(canReadDeal(extManager, 'externa', mixedDeal), true);
  assert.equal(canReadShowCommercial(extManager, 'externa', mixedDeal, mixedDeal.shows[1]), true);
  assert.equal(canReadShowCommercial(extManager, 'externa', mixedDeal, mixedDeal.shows[0]), false);
  assert.equal(canEditShowLocal(extManager, 'externa', mixedDeal, mixedDeal.shows[1]), false);

  // Em venda originada na equipe externa, gestor externo edita normalmente
  const extOwnDeal: DealAuthSubject = {
    teamId: 'externa',
    commercialOrigin: 'EXTERNAL_TEAM',
    ownerPersonId: 'ext-seller',
    createdByPersonId: 'ext-seller',
    shows: [{ id: 's3', artistId: 'lua', artistTeamId: 'externa' }],
  };
  assert.equal(canEditShowLocal(extManager, 'externa', extOwnDeal, extOwnDeal.shows[0]), true);
  assert.equal(canManageAgreementScope(extManager, 'externa', extOwnDeal), true);
});

test('D01-DISPONIBILIDADE/S82: somente próprio Artista ou ADMIN Nine gerem indisponibilidade', () => {
  const artistUser: Identity = {
    personId: 'p-sol',
    active: true,
    nineAdmin: false,
    memberships: [{ teamId: 'nine', role: 'ARTIST', active: true, artists: [{ artistId: 'sol' }] }],
  };
  const adminUser: Identity = { ...seller, nineAdmin: true };
  assert.equal(canManageUnavailability(artistUser, 'nine', 'sol', 'p-sol'), true);
  assert.equal(canManageUnavailability(artistUser, 'nine', 'sol', 'p-outro'), false);
  assert.equal(canManageUnavailability(artistUser, 'nine', 'lua', 'p-sol'), false);
  assert.equal(canManageUnavailability(seller, 'nine', 'sol', 'p-sol'), false);
  assert.equal(canManageUnavailability(adminUser, null, 'sol', 'p-sol'), true);
  assert.equal(canSeeAgendaShow(artistUser, 'nine', 'nine', { id: 's1', artistId: 'sol', artistTeamId: 'nine' }), true);
  assert.equal(canSeeAgendaShow(artistUser, 'nine', 'nine', { id: 's2', artistId: 'lua', artistTeamId: 'nine' }), false);
});
