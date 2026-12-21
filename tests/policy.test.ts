import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowed,
  allowedArtists,
  artistsForAction,
  canActOnArtist,
  canAssignProduction,
  canClaimProduction,
  canDeliverShowProduction,
  canEditShowFinanceHandoff,
  canOpenShowFinance,
  canEditShowFinance,
  canEditShowLocal,
  canEditShowProduction,
  canManageAgreementScope,
  canManageContractForDeal,
  canManageContractTemplates,
  canManageUnavailability,
  canOpenShowFinanceHandoff,
  canOpenShowProduction,
  canReadDeal,
  canReadOwnDealHistory,
  canReadShowCommercial,
  canSeeAgendaShow,
  contextAllowed,
  historicalScope,
  isArtistOnlyProductionView,
  type DealAuthSubject,
  type Identity,
  type ProductionShowAuthSubject,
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

test('E7.2 Produção (D06/S32/S33/S70): produtor atribuído, artista restrito, financeiro e gestão separados', () => {
  const producerA: Identity = {
    personId: 'prod-a', active: true, nineAdmin: false,
    memberships: [{ teamId: 'nine', role: 'PRODUCER', active: true, artists: [{ artistId: 'sol' }] }],
  };
  const producerB: Identity = {
    personId: 'prod-b', active: true, nineAdmin: false,
    memberships: [{ teamId: 'nine', role: 'PRODUCER', active: true, artists: [{ artistId: 'sol' }] }],
  };
  const artistUser: Identity = {
    personId: 'p-sol', active: true, nineAdmin: false,
    memberships: [{ teamId: 'nine', role: 'ARTIST', active: true, artists: [{ artistId: 'sol' }] }],
  };
  const financeUser: Identity = {
    personId: 'fin', active: true, nineAdmin: false,
    memberships: [{ teamId: 'nine', role: 'FINANCE', active: true, artists: [{ artistId: 'sol' }] }],
  };
  const managerUser: Identity = {
    personId: 'mgr', active: true, nineAdmin: false,
    memberships: [{ teamId: 'nine', role: 'MANAGER', active: true, artists: [{ artistId: 'sol' }] }],
  };
  const show: ProductionShowAuthSubject = {
    id: 'sh1', dealTeamId: 'nine', artistId: 'sol', artistPersonId: 'p-sol', artistTeamId: 'nine',
    confirmed: true, phase: 'ACTIVE', productionMode: 'INTERNAL', productionTeamId: 'nine',
    productionResponsiblePersonId: 'prod-a', financeMode: 'INTERNAL', financeTeamId: 'nine',
  };

  const open = { ...show, productionResponsiblePersonId: null };
  for (const producer of [producerA, producerB]) {
    assert.equal(canClaimProduction(producer, 'nine', open, []), true);
    assert.equal(canOpenShowProduction(producer, 'nine', open), false);
    assert.equal(canClaimProduction(producer, 'nine', show, []), false);
    assert.equal(canClaimProduction(producer, 'nine', open, [{ teamId: 'nine' }]), false);
    assert.equal(canClaimProduction(producer, 'nine', { ...open, confirmed: false }, []), false);
    assert.equal(canClaimProduction(producer, 'nine', { ...open, productionTeamId: 'external' }, []), false);
    assert.equal(canClaimProduction(producer, 'nine', { ...open, artistId: 'other' }, []), false);
    assert.equal(canClaimProduction({ ...producer, active: false }, 'nine', open, []), false);
    for (const phase of ['POSTPONED', 'CANCELED', 'EXPIRED', 'HISTORICAL'] as const) {
      assert.equal(canClaimProduction(producer, 'nine', { ...open, phase }, []), false);
    }
  }
  for (const other of [artistUser, financeUser, managerUser]) {
    assert.equal(canClaimProduction(other, 'nine', open, []), false);
  }
  assert.equal(canOpenShowProduction(producerA, 'nine', show), true);
  assert.equal(canEditShowProduction(producerA, 'nine', show, false), true);
  // UX90-05: produtor responsável pode lançar/corrigir despesas tardias após entrega (antes do fechamento), sem reentregar.
  assert.equal(canEditShowProduction(producerA, 'nine', show, true), true);
  assert.equal(canDeliverShowProduction(producerA, 'nine', show, false, 'nine'), true);
  assert.equal(canDeliverShowProduction(producerA, 'nine', show, true, 'nine'), false);
  assert.equal(canOpenShowFinanceHandoff(producerA, 'nine', show), false);

  // Outro produtor não atribuído ao show não acessa nem edita
  assert.equal(canOpenShowProduction(producerB, 'nine', show), false);
  assert.equal(canEditShowProduction(producerB, 'nine', show, false), false);

  // Artista abre em visão restrita (somente equipe), sem edição nem financeiro
  assert.equal(canOpenShowProduction(artistUser, 'nine', show), true);
  assert.equal(isArtistOnlyProductionView(artistUser, 'nine', show), true);
  assert.equal(canEditShowProduction(artistUser, 'nine', show, false), false);
  assert.equal(canOpenShowFinanceHandoff(artistUser, 'nine', show), false);
  // V80: artista de equipe externa consulta exclusivamente sua produção na equipe própria.
  const externalArtist: Identity = { ...artistUser, memberships: [{ teamId: 'external', role: 'ARTIST', active: true, artists: [{ artistId: 'sol' }] }] };
  const externalShow: ProductionShowAuthSubject = { ...show, artistTeamId: 'external', productionMode: 'EXTERNAL', productionTeamId: 'external', financeMode: 'EXTERNAL', financeTeamId: 'external' };
  assert.equal(canOpenShowProduction(externalArtist, 'external', externalShow), true);
  assert.equal(isArtistOnlyProductionView(externalArtist, 'external', externalShow), true);
  assert.equal(canEditShowProduction(externalArtist, 'external', externalShow, false), false);
  assert.equal(canOpenShowFinanceHandoff(externalArtist, 'external', externalShow), false);
  assert.equal(canOpenShowProduction(externalArtist, 'external', { ...externalShow, productionTeamId: 'nine' }), false);
  assert.equal(canOpenShowProduction(externalArtist, 'external', { ...externalShow, artistPersonId: 'another' }), false);
  assert.equal(canOpenShowProduction(externalArtist, 'external', { ...externalShow, confirmed: false }), false);


  // Financeiro acessa handoff e continua após entrega, mas não edita na área de produção nem atribui
  assert.equal(canOpenShowFinanceHandoff(financeUser, 'nine', show), true);
  assert.equal(canEditShowFinanceHandoff(financeUser, 'nine', show), true);
  assert.equal(canAssignProduction(financeUser, 'nine', show), false);
  assert.equal(canEditShowProduction(financeUser, 'nine', show, false), false);

  // Gestão atribui responsabilidade e acompanha, sem operar custos diretamente nem abrir financeiro
  assert.equal(canAssignProduction(managerUser, 'nine', show), true);
  assert.equal(canOpenShowProduction(managerUser, 'nine', show), true);
  assert.equal(canEditShowProduction(managerUser, 'nine', show, false), false);
  assert.equal(canOpenShowFinanceHandoff(managerUser, 'nine', show), false);

  // Show cancelado bloqueia edição de produção comum, mas permite ao Financeiro resolver obrigações reais (ADV17 / V67 CF03);
  // adiado e expirado não recebem tratamento de cancelado por analogia.
  const canceledShow: ProductionShowAuthSubject = { ...show, phase: 'CANCELED' };
  const postponedShow: ProductionShowAuthSubject = { ...show, phase: 'POSTPONED' };
  const expiredShow: ProductionShowAuthSubject = { ...show, phase: 'EXPIRED' };
  assert.equal(canOpenShowProduction(producerA, 'nine', canceledShow), true);
  assert.equal(canEditShowProduction(producerA, 'nine', canceledShow, false), false);
  assert.equal(canEditShowFinanceHandoff(financeUser, 'nine', canceledShow), true);
  assert.equal(canEditShowFinanceHandoff(financeUser, 'nine', postponedShow), false);
  assert.equal(canEditShowFinanceHandoff(financeUser, 'nine', expiredShow), false);
});

test('E7.2 Contratos R4 (D01-CON-01 / R03): modelos exclusivos ADMIN Nine e minuta exige escopo integral do acordo', () => {
  const admin: Identity = { ...seller, nineAdmin: true };
  assert.equal(canManageContractTemplates(admin), true);
  assert.equal(canManageContractTemplates(seller), false);
  assert.equal(allowed(admin, 'nine', 'contractTemplates'), true);
  assert.equal(allowed(seller, 'nine', 'contractTemplates'), false);

  const mixedDeal: DealAuthSubject = {
    teamId: 'nine', commercialOrigin: 'NINE', ownerPersonId: 'p', createdByPersonId: 'p',
    shows: [
      { id: 's1', artistId: 'sol', artistTeamId: 'nine' },
      { id: 's2', artistId: 'lua', artistTeamId: 'nine' },
    ],
  };
  const singleDeal: DealAuthSubject = { ...mixedDeal, shows: [mixedDeal.shows[0]] };
  // Vendedor 'p' só tem SELLER para 'sol': pode gerar contrato no acordo simples, mas NUNCA no pacote misto parcial
  assert.equal(canManageContractForDeal(seller, 'nine', singleDeal), true);
  assert.equal(canManageContractForDeal(seller, 'nine', mixedDeal), false);
  assert.equal(canManageContractForDeal(admin, 'nine', mixedDeal), true);
});

test('V86 S37 · matriz por livro, vínculo, artista, fase e responsabilidade explícita', () => {
  const show: ProductionShowAuthSubject = {
    id: 's', dealTeamId: 'venda', artistTeamId: 'gestão', artistId: 'a', artistPersonId: null,
    confirmed: true, phase: 'ACTIVE', productionMode: 'INTERNAL', productionTeamId: 'produção',
    productionResponsiblePersonId: null, financeMode: 'EXTERNAL', financeTeamId: 'financeiro',
  };
  for (const teamId of ['venda', 'gestão', 'produção', 'financeiro', 'anterior', 'terceira']) {
    const identity: Identity = { active: true, nineAdmin: false, personId: 'p',
      memberships: [{ teamId, active: true, role: 'FINANCE', artists: [{ artistId: 'a' }] }] };
    const books = new Set(['anterior']);
    const current = teamId === 'financeiro';
    assert.equal(canOpenShowFinance(identity, teamId, show, books), current || teamId === 'anterior');
    assert.equal(canEditShowFinance(identity, teamId, show), current);
    assert.equal(canEditShowFinanceHandoff(identity, teamId, show), current);
    assert(!canOpenShowFinance({ ...identity, active: false }, teamId, show, books));
    assert(!canOpenShowFinance({ ...identity, memberships: [] }, teamId, show, books));
    assert(!canOpenShowFinance(identity, teamId, { ...show, artistId: 'b' }, books));
    assert(!canEditShowFinance(identity, teamId, { ...show, phase: 'EXPIRED' }, books));
    for (const financeMode of ['NONE', 'UNASSIGNED'] as const) {
      assert(!canEditShowFinance(identity, teamId, { ...show, financeMode }));
    }
  }
});
