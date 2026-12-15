import { acknowledgeImpact } from './commercial-impact-support.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARTISTS,
  DEMO_DAY,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  changePhase,
  configureEnvironment,
  expirePastNegotiations,
  findShow,
} from '../src/domain.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';
import { deliver, productionRecord, saveEntry, savePayment } from '../src/production.mjs';
import { receiptKey, saveReceipt } from '../src/receipts.mjs';
import { changeScopes } from '../src/artist-profile.mjs';
import { saveVersion, termsOf } from '../src/economics.mjs';
import { agreedQuote, closeAgreed, payAgreed, reviseSection } from '../src/r1-agreement.mjs';
import {
  attributeReceipt,
  beginReview,
  distributeDealReceipts,
  position,
  recordRights,
  saveTeamTransfer,
  statement,
} from '../src/settlement.mjs';
import {
  confirmTeamFeePayment,
  declareTeamFeePayment,
  markTeamFeeNotLocated,
  overrideShowTeamFee,
} from '../src/team-fees.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  canOpenShowFinance,
  canSeeShow,
  createTeam,
  registerOrLinkPerson,
  transferArtistTeam,
  updatePersonAccess,
} from '../src/teams.mjs';
import {
  buildMetricCompositionCsv,
  buildReportProjection,
  buildTimeSeries,
  evaluateReportModel,
  groupMetricSpec,
} from '../src/reports.mjs';
import { deriveNotifications } from '../src/ux03b-views.mjs';

function withHo05(fn) {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    return fn(ho05Seed());
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

// =========================================================================
// CHECKPOINT A — ADV01, ADV02, ADV03, ADV04, ADV05, ADV10 (+ RP01, RP02, RP06)
// =========================================================================

test('ADV01 / RP02 / RP06 · Pacote 3 equipes (Aimi 5k Nine + Alexia 10k Equipe Alexia + Keevin 15k Equipe C): Financeiro externo de Alexia NÃO vê depósito Nine 30k, parcelas 30k nem repasse Nine->Equipe C 15k', () => {
  withHo05((state) => {
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const teamC = createTeam(state, 'admin', { name: 'Equipe Litoral C', artists: [] });
    transferArtistTeam(state, 'admin', 'DJ Keevin', teamC.id, {
      reason: 'Setup ADV01 3 equipes',
      production: 'external',
      finance: 'external',
    });
    // Matheus apenas como Financeiro externo (viewMode === 'finance', sem papel 'manager'!)
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['finance'],
      artistScopeMode: 'selected',
      artists: ['DJ Alexia'],
    });
    const matheusFinOnly = actorWithContext('matheus', 'team-alexia');

    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      priceMode: 'individual',
      terms: 'Pacote 3 equipes ADV01',
      installments: [{ id: 'inst-30k', amount: '30000,00', date: '2026-12-10' }],
      shows: [
        { ...blankShow(), id: 'adv1-aimi', artist: 'DJ Aimi', title: 'ADV01 Aimi', date: '2026-12-20', pricingMode: 'fee', fee: '5000,00' },
        { ...blankShow(), id: 'adv1-alexia', artist: 'DJ Alexia', title: 'ADV01 Alexia', date: '2026-12-20', pricingMode: 'fee', fee: '10000,00' },
        { ...blankShow(), id: 'adv1-keevin', artist: 'DJ Keevin', title: 'ADV01 Keevin', date: '2026-12-20', pricingMode: 'fee', fee: '15000,00' },
      ],
    });
    addEvidence(state, deal, adminNine, {
      type: 'contract',
      file: 'adv01.pdf',
      signed: true,
      scope: ['adv1-aimi', 'adv1-alexia', 'adv1-keevin'],
    });
    saveReceipt(state, 'adv1-aimi', adminNine, {
      amount: '30000,00',
      date: '2026-12-02',
      book: 'internal',
      holder: 'nine-organization',
    });
    distributeDealReceipts(state, 'adv1-aimi', adminNine);
    saveTeamTransfer(state, 'adv1-aimi', adminNine, {
      fromTeamId: NINE_TEAM_ID,
      toTeamId: teamC.id,
      amount: '15000,00',
      date: '2026-12-02',
      payer: 'nine-organization',
      recipient: 'Equipe Litoral C',
      destination: 'PIX-C',
      destinationType: 'pix',
    });

    const projFin = buildReportProjection(state, matheusFinOnly);
    const mFin = evaluateReportModel(projFin, { period: 'all' });

    // Financeiro externo de Alexia NÃO recebeu na conta da equipe (custódia foi Nine: R$ 0 na equipe) e NUNCA vê repasse Nine -> Equipe C!
    assert.equal(mFin.metrics.clientReceipts.value ?? 0n, 0n, 'Caixa recebido pela própria equipe Alexia é 0 (Nine detém custódia)');
    assert.equal(mFin.metrics.rep.value ?? 0n, 0n, 'Financeiro de Alexia NÃO pode ver repasse de R$ 15.000 entre Nine e Equipe C');
    assert.ok((mFin.metrics.plan.value ?? 0n) <= 1000000n, 'Financeiro de Alexia NÃO pode ver previsão global de R$ 30.000');
    const csvRep = buildMetricCompositionCsv(mFin.metrics.rep, 'Equipe Alexia', true);
    assert.doesNotMatch(csvRep, /Equipe Litoral C|15000/, 'CSV nunca vaza repasse de terceira equipe');
  });
});

test('ADV02 · Escopo explícito ou vazio ([]) do Financeiro Nine respeita artistas autorizados em domínio e relatórios; gestor externo restrito não vê depósito de outro artista da mesma equipe', () => {
  withHo05((state) => {
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      priceMode: 'individual',
      terms: 'Pacote ADV02',
      shows: [
        { ...blankShow(), id: 'adv2-aimi', artist: 'DJ Aimi', title: 'ADV02 Aimi', date: '2026-12-21', pricingMode: 'fee', fee: '6000,00' },
        { ...blankShow(), id: 'adv2-jhow', artist: 'Jhow', title: 'ADV02 Jhow', date: '2026-12-21', pricingMode: 'fee', fee: '9000,00' },
      ],
    });
    addEvidence(state, deal, adminNine, {
      type: 'contract',
      file: 'adv02.pdf',
      signed: true,
      scope: ['adv2-aimi', 'adv2-jhow'],
    });

    // 1) Financeiro Nine (Gertrudes) restrito somente a Jhow
    updatePersonAccess(state, 'admin', 'gertrudes', NINE_TEAM_ID, {
      active: true,
      roles: ['finance'],
      artistScopeMode: 'selected',
      artists: ['Jhow'],
    });
    const gertJhow = actorWithContext('gertrudes', NINE_TEAM_ID);
    assert.equal(canSeeShow(state, gertJhow, deal.shows[0], deal), false, 'Financeiro restrito a Jhow não vê DJ Aimi');
    assert.equal(canOpenShowFinance(state, gertJhow, deal.shows[0]), false, 'Financeiro restrito a Jhow não abre financeiro de DJ Aimi');
    assert.equal(canOpenShowFinance(state, gertJhow, deal.shows[1]), true, 'Financeiro restrito a Jhow abre Jhow');
    const projJhow = buildReportProjection(state, gertJhow);
    assert.equal(projJhow.shows.some((s) => s.artist === 'DJ Aimi'), false, 'Projeção de relatórios não inclui DJ Aimi');

    // 2) Financeiro Nine com escopo vazio [] -> ZERO Shows!
    updatePersonAccess(state, 'admin', 'gertrudes', NINE_TEAM_ID, {
      active: true,
      roles: ['finance'],
      artistScopeMode: 'selected',
      artists: [],
    });
    const gertEmpty = actorWithContext('gertrudes', NINE_TEAM_ID);
    assert.equal(canSeeShow(state, gertEmpty, deal.shows[1], deal), false, 'Escopo vazio [] não vê Jhow');
    const projEmpty = buildReportProjection(state, gertEmpty);
    assert.equal(projEmpty.shows.length, 0, 'Financeiro com escopo vazio [] retorna 0 Shows');

    // Controle positivo: ADMIN Nine transversal continua vendo ambos!
    assert.equal(canOpenShowFinance(state, adminNine, deal.shows[0]), true);
    assert.equal(canOpenShowFinance(state, adminNine, deal.shows[1]), true);

    // 3) Equipe externa com 2 artistas (Alexia + Jhow), gestor Matheus autorizado só a DJ Alexia, depósito externo único 20k (10k+10k)
    transferArtistTeam(state, 'admin', 'Jhow', 'team-alexia', {
      reason: 'Setup ADV02 externo multiartista',
      production: 'external',
      finance: 'external',
    });
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance'],
      artistScopeMode: 'selected',
      artists: ['DJ Alexia'],
    });
    const matheusAlexiaOnly = actorWithContext('matheus', 'team-alexia');
    const extDeal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      priceMode: 'individual',
      terms: 'Pacote externo ADV02',
      shows: [
        { ...blankShow(), id: 'adv2-ext-alexia', artist: 'DJ Alexia', title: 'Ext Alexia', date: '2026-12-28', pricingMode: 'fee', fee: '10000,00' },
        { ...blankShow(), id: 'adv2-ext-jhow', artist: 'Jhow', title: 'Ext Jhow', date: '2026-12-28', pricingMode: 'fee', fee: '10000,00' },
      ],
    });
    addEvidence(state, extDeal, adminNine, {
      type: 'contract',
      file: 'adv02-ext.pdf',
      signed: true,
      scope: ['adv2-ext-alexia', 'adv2-ext-jhow'],
    });
    saveReceipt(state, 'adv2-ext-alexia', adminNine, {
      amount: '20000,00',
      date: '2026-12-02',
      book: 'external',
      holderTeamId: 'team-alexia',
    });
    distributeDealReceipts(state, 'adv2-ext-alexia', adminNine);

    const mMatheus = evaluateReportModel(buildReportProjection(state, matheusAlexiaOnly), { period: 'all' });
    assert.ok((mMatheus.metrics.extReceipts.value ?? 0n) <= 1000000n, 'Gestor restrito a Alexia não recebe R$ 20.000 pertencentes também a Jhow');
  });
});

test('ADV03 / RP06 · p03-palco: Ana é dona da venda e Bia é credora/destinatária da comissão paga de R$ 700 -> relatório de Ana NÃO exibe comissão de Bia', () => {
  const state = r1Seed();
  const pos = position(state, 'p03-palco');
  const commRow = pos.rows.find((r) => r.kind === 'commission');
  assert.equal(commRow.personId, 'bia');
  payAgreed(state, 'p03-palco', 'finance', {
    line: commRow.line,
    quote: agreedQuote(pos, commRow),
    date: '2026-12-02',
  });

  const projAna = buildReportProjection(state, 'ana');
  const mAna = evaluateReportModel(projAna, { period: 'all' });
  // Ana continua vendo sua venda própria, mas NUNCA a comissão pertencente e paga a Bia!
  assert.ok((mAna.metrics.sold.value ?? 0n) > 0n, 'Ana vê sua venda própria');
  assert.equal(mAna.metrics.commPaid.value ?? 0n, 0n, 'Ana NÃO pode ver comissão de R$ 700 paga a Bia como comissão própria');
  assert.equal(mAna.metrics.commEstimated.value ?? 0n, 0n, 'Ana NÃO vê direito de comissão cujo credor é Bia');

  // Controle negativo de acesso: Bia enquanto recebedora sem login ativo NÃO acessa relatórios
  assert.equal(buildReportProjection(state, 'bia').authorized, false, 'Recebedora sem login ativo não acessa relatórios');

  // Controle positivo: quando autorizada como vendedora vinculada ao recebedor 'bia', Bia consulta sua própria comissão de R$ 700 mesmo sem ser autora da venda (sem expor cliente de Ana!)
  const biaPerson = registerOrLinkPerson(state, 'admin', {
    name: 'Bia Passo',
    receiverId: 'bia',
    teamId: NINE_TEAM_ID,
    artistScopeMode: 'all',
  });
  updatePersonAccess(state, 'admin', biaPerson.id, NINE_TEAM_ID, {
    active: true,
    roles: ['seller'],
    artistScopeMode: 'all',
  });
  const projBia = buildReportProjection(state, biaPerson.id);
  const mBia = evaluateReportModel(projBia, { period: 'all' });
  assert.equal(mBia.metrics.commPaid.value, 70000n, 'Bia autorizada consulta sua própria comissão paga de R$ 700,00');
  assert.equal(mBia.metrics.sold.value ?? 0n, 0n, 'Bia não assume autoria comercial da venda de Ana');
});

test('ADV04 / RP01 · Pacote global R$ 30.000 (Aimi + Jhow) sem preço individual: sem atribuir 30k a cada artista, sem vazar 30k ao login de Aimi, e preservando original/cancelamento parcial e total', () => {
  withHo05((state) => {
    state.deals = [];
    updatePersonAccess(state, 'admin', 'artist-aimi', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['DJ Aimi'],
    });
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const aimiActor = actorWithContext('artist-aimi', NINE_TEAM_ID);

    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      priceMode: 'package',
      total: '30000,00',
      terms: 'Pacote global ADV04',
      shows: [
        { ...blankShow(), id: 'adv4-aimi', artist: 'DJ Aimi', title: 'Global Aimi', date: '2026-12-20' },
        { ...blankShow(), id: 'adv4-jhow', artist: 'Jhow', title: 'Global Jhow', date: '2026-12-21' },
      ],
    });
    addEvidence(state, deal, adminNine, {
      type: 'contract',
      file: 'adv04.pdf',
      signed: true,
      scope: ['adv4-aimi', 'adv4-jhow'],
    });

    const projAdmin = buildReportProjection(state, adminNine);
    const mAll = evaluateReportModel(projAdmin, { scope: 'full', artist: 'all', period: 'all' });
    assert.equal(mAll.metrics.sold.value, 3000000n, 'ADMIN vê R$ 30.000 uma única vez no universo completo');
    assert.equal(mAll.metrics.count.value, 2n, 'Contagem preserva 2 apresentações');

    // Filtro por artista individual sem preço atribuído -> Sem base (unknown), NUNCA R$ 30.000 para cada um!
    const mAimiFilter = evaluateReportModel(projAdmin, { scope: 'full', artist: 'DJ Aimi', period: 'all' });
    const mJhowFilter = evaluateReportModel(projAdmin, { scope: 'full', artist: 'Jhow', period: 'all' });
    assert.equal(mAimiFilter.metrics.sold.value, null, 'Filtro DJ Aimi não pode atribuir R$ 30.000 globais sem base individual');
    assert.equal(mAimiFilter.metrics.sold.status, 'unknown');
    assert.equal(mJhowFilter.metrics.sold.value, null, 'Filtro Jhow não pode atribuir R$ 30.000 globais sem base individual');

    // Distribuição por artista no universo completo NÃO joga R$ 30.000 em DJ Aimi!
    const byArtist = groupMetricSpec(mAll.metrics.sold, 'artist');
    const aimiGroup = byArtist.find((g) => g.name === 'DJ Aimi');
    assert.ok(!aimiGroup || aimiGroup.spec.value !== 3000000n, 'Distribuição não atribui R$ 30.000 integrais a DJ Aimi');

    // Login pessoal de DJ Aimi -> NUNCA recebe valor global compartilhado com Jhow (nem na UI nem no CSV!)
    const mArtistSelf = evaluateReportModel(buildReportProjection(state, aimiActor), { period: 'all' });
    assert.equal(mArtistSelf.metrics.sold.value, null, 'Login pessoal de Aimi não vê R$ 30.000 do pacote com Jhow');
    const artistCsv = buildMetricCompositionCsv(mArtistSelf.metrics.sold, 'Artista', false);
    assert.doesNotMatch(artistCsv, /30000/, 'CSV da artista não expõe R$ 30.000 globais');

    // Cancelamento parcial de Aimi (sem preço individual): vigente permanece 30k do pacote ativo e cancelado NÃO inventa +30k!
    changePhase(state, deal, deal.shows[0], adminNine, 'canceled', 'Cancelamento parcial Aimi');
    const mPartialCancel = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: 'all' });
    assert.equal(mPartialCancel.metrics.sold.value, 3000000n);
    assert.notEqual(mPartialCancel.metrics.cancel.value, 3000000n, 'Cancelamento parcial sem valor individual não duplica 30k vigente + 30k cancelado');

    // Cancelamento total (ambas canceladas): original preserva 30k, vigente = 0, cancelado = 30k!
    changePhase(state, deal, deal.shows[1], adminNine, 'canceled', 'Cancelamento total pacote');
    const mTotalCancel = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: 'all' });
    assert.equal(mTotalCancel.metrics.soldOriginal.value, 3000000n, 'Volume original preservado em R$ 30.000 após cancelamento total');
    assert.equal(mTotalCancel.metrics.sold.value, 0n, 'Volume vigente cai para R$ 0,00');
    assert.equal(mTotalCancel.metrics.cancel.value, 3000000n, 'Cancelamento total registra R$ 30.000 uma única vez');
  });
});

test('ADV05 / RP02 · Recebimentos e saldo sem previsão invariantes à ordem dos Shows (Aimi 5k -> Alexia 10k vs Alexia 10k -> Aimi 5k) e atribuição manual respeitada', () => {
  const runOrder = (reverseOrder) =>
    withHo05((state) => {
      state.deals = [];
      const adminNine = actorWithContext('admin', NINE_TEAM_ID);
      const showAimi = { ...blankShow(), id: 'ord-aimi', artist: 'DJ Aimi', title: 'Ord Aimi', date: '2026-12-22', pricingMode: 'fee', fee: '5000,00' };
      const showAlexia = { ...blankShow(), id: 'ord-alexia', artist: 'DJ Alexia', title: 'Ord Alexia', date: '2026-12-22', pricingMode: 'fee', fee: '10000,00' };
      const shows = reverseOrder ? [showAlexia, showAimi] : [showAimi, showAlexia];
      const deal = addDeal(state, adminNine, {
        owner: 'samyr',
        clientId: state.clients[0].id,
        priceMode: 'individual',
        terms: 'Ordem ADV05',
        shows,
      });
      addEvidence(state, deal, adminNine, {
        type: 'contract',
        file: 'adv05.pdf',
        signed: true,
        scope: ['ord-aimi', 'ord-alexia'],
      });
      saveReceipt(state, 'ord-aimi', adminNine, {
        amount: '15000,00',
        date: '2026-12-02',
        book: 'internal',
        holder: 'nine-organization',
      });
      distributeDealReceipts(state, 'ord-aimi', adminNine);

      const proj = buildReportProjection(state, adminNine);
      const mFull = evaluateReportModel(proj, { scope: 'full', period: 'all' });
      const mExt = evaluateReportModel(proj, { scope: 'external', period: 'all' });
      const mAll = evaluateReportModel(proj, { scope: 'all', period: 'all' });
      return {
        fullRec: mFull.metrics.clientReceipts.value,
        extRec: mExt.metrics.clientReceipts.value,
        allRec: mAll.metrics.clientReceipts.value,
        fullUnplanned: mFull.metrics.unknownPlan.value,
        extUnplanned: mExt.metrics.unknownPlan.value,
      };
    });

  const forward = runOrder(false);
  const reverse = runOrder(true);
  assert.deepEqual(forward, reverse, 'Resultados idênticos independentemente da ordem das apresentações no acordo');
  assert.equal(forward.allRec, 1500000n);
  assert.equal(forward.fullRec, 500000n, 'Contribuição atribuída ao recorte Full é R$ 5.000');
  assert.equal(forward.extRec, 1000000n, 'Contribuição atribuída ao recorte Externo é R$ 10.000');
  assert.equal(forward.fullUnplanned, 500000n, 'Saldo sem previsão datada Full = R$ 5.000 (não repete R$ 15.000)');
  assert.equal(forward.extUnplanned, 1000000n, 'Saldo sem previsão datada Externo = R$ 10.000 (não repete R$ 15.000)');

  // Atribuição manual exclusiva a Alexia não pode aparecer no filtro DJ Aimi
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      priceMode: 'individual',
      terms: 'Manual ADV05',
      shows: [
        { ...blankShow(), id: 'man-aimi', artist: 'DJ Aimi', title: 'Man Aimi', date: '2026-12-23', pricingMode: 'fee', fee: '5000,00' },
        { ...blankShow(), id: 'man-alexia', artist: 'DJ Alexia', title: 'Man Alexia', date: '2026-12-23', pricingMode: 'fee', fee: '10000,00' },
      ],
    });
    addEvidence(state, deal, adminNine, {
      type: 'contract',
      file: 'man.pdf',
      signed: true,
      scope: ['man-aimi', 'man-alexia'],
    });
    saveReceipt(state, 'man-aimi', adminNine, {
      amount: '4000,00',
      date: '2026-10-15',
      book: 'internal',
      holder: 'nine-organization',
    });
    const rk = receiptKey(deal.receipts[0]);
    attributeReceipt(state, 'man-aimi', adminNine, {
      receiptId: rk,
      values: { 'man-aimi': '0,00', 'man-alexia': '4000,00' },
      reason: 'Depósito exclusivo de Alexia',
    });
    const proj = buildReportProjection(state, adminNine);
    const mAimi = evaluateReportModel(proj, { scope: 'all', artist: 'DJ Aimi', period: 'all' });
    const mAlexia = evaluateReportModel(proj, { scope: 'all', artist: 'DJ Alexia', period: 'all' });
    assert.equal(mAimi.metrics.clientReceipts.value ?? 0n, 0n, 'Depósito atribuído manualmente a Alexia não aparece em Aimi');
    assert.equal(mAlexia.metrics.clientReceipts.value, 400000n);
  });
});

test('ADV10 · Despesa pontual de R$ 300 assumida pela Nine em Show externo NÃO aparece para Financeiro nem Produtor externos', () => {
  withHo05((state) => {
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    // Registrar e quitar despesa pontual da Nine no Show externo de DJ Alexia via comandos canônicos
    saveEntry(state, 'ho05-alexia-externa', adminNine, 'financeiro', {
      requestId: 'adv10-nine-300',
      nineCost: true,
      kind: 'expense',
      description: 'Custo interno Nine sigiloso',
      amount: '300,00',
      otherReceiver: true,
      recipient: 'Fornecedor Interno Nine',
      costDestination: 'PIX-NINE-INT',
      costDestinationType: 'pix',
    });
    savePayment(state, 'ho05-alexia-externa', adminNine, {
      entryId: 'adv10-nine-300',
      amount: '300,00',
      date: '2026-12-02',
      recipient: 'Fornecedor Interno Nine',
      destination: 'PIX-NINE-INT',
      destinationType: 'pix',
    });

    // Controle positivo: Nine ADMIN vê sua própria despesa paga de R$ 300 no recorte Todas as operações
    const mAdmin = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'all', period: 'all' });
    assert.equal(mAdmin.beneficiaryRows.some((b) => /Fornecedor Interno Nine/i.test(b.name)), true, 'ADMIN Nine vê sua própria despesa pontual');

    // 1) Matheus como Financeiro externo apenas
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['finance'],
      artists: ['DJ Alexia'],
    });
    const matheusFin = actorWithContext('matheus', 'team-alexia');
    const mFin = evaluateReportModel(buildReportProjection(state, matheusFin), { period: 'all' });
    assert.equal(mFin.metrics.expensesPaid.value ?? 0n, 0n, 'Financeiro externo não vê despesa interna da Nine');
    assert.equal(mFin.beneficiaryRows.some((b) => /Fornecedor Interno Nine/i.test(b.name)), false);

    // 2) Matheus como Produtor externo apenas
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['producer'],
      artists: ['DJ Alexia'],
    });
    const matheusProd = actorWithContext('matheus', 'team-alexia');
    const mProd = evaluateReportModel(buildReportProjection(state, matheusProd), { period: 'all' });
    assert.equal(mProd.metrics.expensesPaid.value ?? 0n, 0n, 'Produtor externo não vê despesa interna da Nine');
  });
});

// =========================================================================
// CHECKPOINT B — ADV06, ADV07, ADV08, ADV09 (+ RP03, RP04)
// =========================================================================

test('ADV06 / RP03 · Cancelamento e mudança de gestão preservam Fee/comissão pagos, excedente de taxa e taxa não localizada (+ controle positivo de isenção posterior)', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance'],
      artists: ['DJ Alexia'],
    });
    const matheusExt = actorWithContext('matheus', 'team-alexia');

    // Caso 1: Show interno 10k, recebido 10k, Fee 1k acertado + Comissão 1k paga -> cancelado depois!
    const d1 = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV06 interno',
      shows: [{ ...blankShow(), id: 'adv6-s1', artist: 'DJ Aimi', title: 'ADV06 S1', date: '2026-12-20', pricingMode: 'fee', fee: '10000,00' }],
    });
    addEvidence(state, d1, adminNine, { type: 'contract', file: 's1.pdf', signed: true, scope: ['adv6-s1'] });
    saveReceipt(state, 'adv6-s1', adminNine, { amount: '10000,00', date: '2026-11-10', book: 'internal', holder: 'nine-organization' });
    let p1 = position(state, 'adv6-s1', { viewTeamId: NINE_TEAM_ID });
    const feeRow1 = p1.rows.find((r) => r.kind === 'fee');
    payAgreed(state, 'adv6-s1', adminNine, { line: feeRow1.line, quote: agreedQuote(p1, feeRow1), date: '2026-11-12' });
    p1 = position(state, 'adv6-s1', { viewTeamId: NINE_TEAM_ID });
    const commRow1 = p1.rows.find((r) => r.kind === 'commission');
    payAgreed(state, 'adv6-s1', adminNine, { line: commRow1.line, quote: agreedQuote(p1, commRow1), date: '2026-11-12' });

    acknowledgeImpact(token => changePhase(state, d1, d1.shows[0], adminNine, 'canceled', 'Cancelado pós-acerto', null, token));
    const mAfterCancel = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: 'all' });
    assert.equal(mAfterCancel.metrics.sold.value, 0n);
    assert.equal(mAfterCancel.metrics.soldOriginal.value, 1000000n);
    assert.equal(mAfterCancel.metrics.feePaid.value, 100000n, 'Fee efetivamente acertado (R$ 1.000) permanece após cancelamento');
    assert.equal(mAfterCancel.metrics.commPaid.value, 100000n, 'Comissão paga (R$ 1.000) permanece após cancelamento');

    // Caso 2: Mudança pontual de responsabilidade financeira para externa preserva Fee interno de R$ 500 já pago!
    const d2 = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV06 escopo alterado',
      shows: [{ ...blankShow(), id: 'adv6-s2', artist: 'Jhow', title: 'ADV06 S2', date: '2026-12-21', pricingMode: 'fee', fee: '5000,00' }],
    });
    addEvidence(state, d2, adminNine, { type: 'contract', file: 's2.pdf', signed: true, scope: ['adv6-s2'] });
    saveReceipt(state, 'adv6-s2', adminNine, { amount: '5000,00', date: '2026-11-15', book: 'internal', holder: 'nine-organization' });
    const p2 = position(state, 'adv6-s2', { viewTeamId: NINE_TEAM_ID });
    const feeRow2 = p2.rows.find((r) => r.kind === 'fee');
    payAgreed(state, 'adv6-s2', adminNine, { line: feeRow2.line, quote: agreedQuote(p2, feeRow2), date: '2026-11-16' });
    acknowledgeImpact(token => changeScopes(state, 'adv6-s2', adminNine, { assignment: 'external', finance: 'external', financeTeamId: 'team-alexia' }, token));
    const mAfterScope = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'all', period: 'all' });
    assert.equal(mAfterScope.metrics.feePaid.value, 150000n, 'Mudança posterior para gestão externa preserva Fee R$ 500 já acertado na Nine');

    // Caso 3: Taxa confirmada 1000 -> reduzida 800 (excedente 200) -> cancelada: preserva excedente 200! E taxa 50 não localizada -> cancelada: preserva conferência!
    const d3 = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV06 taxas',
      shows: [
        { ...blankShow(), id: 'adv6-t1', artist: 'DJ Alexia', title: 'Taxa Exc', date: '2026-12-22', pricingMode: 'fee', fee: '10000,00' },
        { ...blankShow(), id: 'adv6-t2', artist: 'DJ Alexia', title: 'Taxa NotLoc', date: '2026-12-23', pricingMode: 'fee', fee: '5000,00' },
        { ...blankShow(), id: 'adv6-t3', artist: 'DJ Alexia', title: 'Taxa Isenta Depois', date: '2026-12-24', pricingMode: 'fee', fee: '8000,00' },
      ],
    });
    addEvidence(state, d3, adminNine, { type: 'contract', file: 't.pdf', signed: true, scope: ['adv6-t1', 'adv6-t2', 'adv6-t3'] });

    overrideShowTeamFee(state, 'adv6-t1', adminNine, { mode: 'fixed', amount: '1000,00', reason: 'Taxa inicial 1000' });
    const dec1 = declareTeamFeePayment(state, 'adv6-t1', matheusExt, { amount: '1000,00', date: '2026-11-18' });
    confirmTeamFeePayment(state, 'adv6-t1', adminNine, { entryId: dec1.id, holderId: 'nine-organization', date: '2026-11-18' });
    overrideShowTeamFee(state, 'adv6-t1', adminNine, { mode: 'fixed', amount: '800,00', reason: 'Redução para 800' });
    acknowledgeImpact(token => changePhase(state, d3, d3.shows[0], adminNine, 'canceled', 'Cancelado com excedente', null, token));

    overrideShowTeamFee(state, 'adv6-t2', adminNine, { mode: 'fixed', amount: '50,00', reason: 'Taxa 50' });
    const dec2 = declareTeamFeePayment(state, 'adv6-t2', matheusExt, { amount: '50,00', date: '2026-11-19' });
    markTeamFeeNotLocated(state, 'adv6-t2', adminNine, { entryId: dec2.id, note: 'Extrato sem Pix' });
    acknowledgeImpact(token => changePhase(state, d3, d3.shows[1], adminNine, 'canceled', 'Cancelado com taxa não localizada', null, token));

    // Controle positivo: taxa 1000 confirmada -> posteriormente isenta -> preserva taxPaid 1000!
    overrideShowTeamFee(state, 'adv6-t3', adminNine, { mode: 'fixed', amount: '1000,00', reason: 'Taxa 1000' });
    const dec3 = declareTeamFeePayment(state, 'adv6-t3', matheusExt, { amount: '1000,00', date: '2026-11-20' });
    confirmTeamFeePayment(state, 'adv6-t3', adminNine, { entryId: dec3.id, holderId: 'nine-organization', date: '2026-11-20' });
    overrideShowTeamFee(state, 'adv6-t3', adminNine, { mode: 'exempt', reason: 'Isenção posterior' });

    const mExt = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'external', period: 'all' });
    assert.equal(mExt.metrics.taxPaid.value, 200000n, 'Controle positivo: ambas as taxas confirmadas (1k + 1k) preservadas');
    assert.equal(mExt.metrics.taxExcess.value, 120000n, 'Excedente de R$ 200 (t1 cancelado) + R$ 1.000 (t3 isento pós-pagamento) preservados');
    assert.equal(mExt.metrics.taxNotLocated.value, 5000n, 'Taxa R$ 50 não localizada permanece visível após cancelamento');
  });
});

test('ADV07 · Resultado carreira fechado lê exclusivamente o snapshot v1 concluído; revisão aberta com novos direitos fica separada como provisória até v2', () => {
  withHo05((state) => {
    state.deals = [];
    updatePersonAccess(state, 'admin', 'artist-aimi', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['DJ Aimi'],
    });
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const aimiActor = actorWithContext('artist-aimi', NINE_TEAM_ID);

    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV07 revisão',
      shows: [{ ...blankShow(), id: 'adv7-s', artist: 'DJ Aimi', title: 'ADV07 Show', date: '2026-12-10', pricingMode: 'fee', fee: '10000,00' }],
    });
    addEvidence(state, deal, adminNine, { type: 'contract', file: 'adv7.pdf', signed: true, scope: ['adv7-s'] });
    saveReceipt(state, 'adv7-s', adminNine, { amount: '10000,00', date: '2026-11-20', book: 'internal', holder: 'nine-organization' });
    deliver(state, 'adv7-s', adminNine);
    for (const line of position(state, 'adv7-s', { viewTeamId: NINE_TEAM_ID }).rows.map((r) => r.line)) {
      const p = position(state, 'adv7-s', { viewTeamId: NINE_TEAM_ID });
      const row = p.rows.find((r) => r.line === line);
      const q = row ? agreedQuote(p, row) : null;
      if (q) payAgreed(state, 'adv7-s', adminNine, { line, quote: q, date: '2026-11-21' });
    }
    const snapV1 = closeAgreed(state, 'adv7-s', adminNine);
    const v1TotalResult = BigInt(snapV1.result);
    const v1ArtistShare = BigInt(snapV1.rows.find((r) => r.kind === 'share' && /Aimi/i.test(r.name)).amount);

    // Abrir revisão e adicionar despesa extra de R$ 700 + constituir novos direitos (reduzindo resultado líquido de 8.000 para 7.300!) SEM fechar v2
    beginReview(state, 'adv7-s', adminNine, 'Revisão ADV07');
    saveEntry(state, 'adv7-s', adminNine, 'financeiro', {
      kind: 'expense',
      description: 'Despesa extra na revisão pós-v1',
      amount: '700,00',
      receiverIdQuery: 'Fornecedor Revisão',
      costDestination: 'PIX-REV-700',
      costDestinationType: 'pix',
    });
    recordRights(state, 'adv7-s', adminNine, { reagreed: true, reason: 'Direitos revisados ainda não fechados em v2' });

    const mAdmin = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: 'all' });
    assert.equal(mAdmin.metrics.sharesClosed.value, v1TotalResult, 'sharesClosed mantém estritamente o snapshot fechado v1');
    assert.ok((mAdmin.metrics.sharesProvisional.value ?? 0n) > 0n && mAdmin.metrics.sharesProvisional.value !== v1TotalResult, 'Posição revisada aberta aparece separadamente em provisório');

    const mArtist = evaluateReportModel(buildReportProjection(state, aimiActor), { period: 'all' });
    assert.equal(mArtist.metrics.sharesClosed.value, v1ArtistShare, 'Artista continua vendo resultado fechado idêntico ao PDF v1 emitido');
    assert.equal(BigInt(statement(state, 'adv7-s', 'admin', 1).result), v1TotalResult);
  });
});

test('ADV08 · Identidade única por ID canônico (Samyr produção 250 + comissão 500 = 1 pessoa 750) e pagamento redirecionado a outro fornecedor não atribui pago a Bruno', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV08 beneficiários',
      shows: [{ ...blankShow(), id: 'adv8-s', artist: 'DJ Aimi', title: 'ADV08 Show', date: '2026-12-12', pricingMode: 'fee', fee: '5000,00' }],
    });
    addEvidence(state, deal, adminNine, { type: 'contract', file: 'adv8.pdf', signed: true, scope: ['adv8-s'] });
    saveReceipt(state, 'adv8-s', adminNine, { amount: '5000,00', date: '2026-11-25', book: 'internal', holder: 'nine-organization' });

    // 1) Samyr recebe R$ 250 em Produção (via receiverId ho05-samyr) e R$ 500 em Comissão (via owner samyr)
    saveEntry(state, 'adv8-s', adminNine, 'producao', {
      kind: 'team',
      personId: 'ho05-samyr',
      description: 'Apoio técnico Samyr',
      amount: '250,00',
    });
    const samyrEntry = productionRecord(state, 'adv8-s').entries.at(-1);
    savePayment(state, 'adv8-s', adminNine, { entryId: samyrEntry.id, amount: '250,00', date: '2026-11-26' });

    const p = position(state, 'adv8-s', { viewTeamId: NINE_TEAM_ID });
    const commRow = p.rows.find((r) => r.kind === 'commission');
    payAgreed(state, 'adv8-s', adminNine, { line: commRow.line, quote: agreedQuote(p, commRow), date: '2026-11-26' });

    // 2) Despesa R$ 500 para Bruno, paga R$ 300, depois corrigida para R$ 200 pagos a "Fornecedor Substituto"
    saveEntry(state, 'adv8-s', adminNine, 'producao', {
      kind: 'team',
      personId: 'ho05-bruno',
      description: 'Coordenação Bruno',
      amount: '500,00',
    });
    const brunoEntry = productionRecord(state, 'adv8-s').entries.at(-1);
    savePayment(state, 'adv8-s', adminNine, { entryId: brunoEntry.id, amount: '300,00', date: '2026-11-26' });
    const payId = productionRecord(state, 'adv8-s').entries.at(-1).payments[0].id;
    savePayment(state, 'adv8-s', adminNine, {
      entryId: brunoEntry.id,
      paymentId: payId,
      amount: '200,00',
      date: '2026-11-26',
      recipient: 'Fornecedor Substituto',
      destination: 'PIX-SUBST',
      destinationType: 'pix',
      note: 'Pago diretamente ao substituto',
    });

    const m = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: 'all' });
    const samyrRows = m.beneficiaryRows.filter((b) => /Samyr/i.test(b.name));
    assert.equal(samyrRows.length, 1, 'Samyr consolidado em uma única identidade canônica');
    assert.equal(samyrRows[0].expensesPaid, 25000n);
    assert.equal(samyrRows[0].commissionsPaid, 50000n);
    assert.equal(samyrRows[0].totalPaid, 75000n);

    const brunoRow = m.beneficiaryRows.find((b) => /Bruno/i.test(b.name));
    const substRow = m.beneficiaryRows.find((b) => /Fornecedor Substituto/i.test(b.name));
    assert.equal(brunoRow?.totalPaid ?? 0n, 0n, 'Bruno NÃO recebeu os R$ 200 redirecionados a outro fornecedor');
    assert.equal(brunoRow?.totalDue, 50000n, 'Saldo contratual devido a Bruno permanece separado em R$ 500,00 sem somar com pagamento');
    assert.equal(brunoRow?.paidEntries.length, 0);
    assert.equal(substRow?.totalPaid, 20000n, 'Destinatário efetivo Fornecedor Substituto recebe R$ 200 pagos');
  });
});

test('ADV09 / RP04 · Cobertura orientada à população: externo sem custos/carreira = unknown (não R$ 0 ok), venda sem preço = unknown, bruto sem composição = Fee unknown, e depósito externo com 2 equipes sem titular = origem indefinida', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);

    // 1) Show externo confirmado de R$ 10.000 sem despesas ou carreira visíveis internamente
    const dExt = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV09 externo',
      shows: [{ ...blankShow(), id: 'adv9-ext', artist: 'DJ Alexia', title: 'ADV09 Ext', date: '2026-12-18', pricingMode: 'fee', fee: '10000,00' }],
    });
    addEvidence(state, dExt, adminNine, { type: 'contract', file: 'ext.pdf', signed: true, scope: ['adv9-ext'] });
    const mExt = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'external', period: 'all' });
    assert.equal(mExt.metrics.expensesPaid.status, 'unknown', 'Show externo sem gestão de custos interna não pode exibir R$ 0,00 confirmado (ok)');
    assert.equal(mExt.metrics.expensesPaid.value, null);
    assert.equal(mExt.metrics.sharesPaid.status, 'unknown', 'Show externo sem carreira interna conhecida não pode exibir R$ 0,00 confirmado');

    // 2) Show interno confirmado sem preço conhecido e Show interno bruto 10k sem composição cachê/logística
    state.deals = [];
    const dNoPrice = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV09 sem preço',
      shows: [{ ...blankShow(), id: 'adv9-noprice', artist: 'DJ Aimi', title: 'Sem Preço', date: '2026-12-19' }],
    });
    addEvidence(state, dNoPrice, adminNine, { type: 'contract', file: 'np.pdf', signed: true, scope: ['adv9-noprice'] });
    const mNoPrice = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: 'all' });
    assert.equal(mNoPrice.metrics.sold.status, 'unknown', 'Show confirmado sem preço não pode resultar em Venda R$ 0,00 (ok)');
    assert.equal(mNoPrice.metrics.sold.value, null);

    state.deals = [];
    const dNoComp = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV09 global sem cachê',
      shows: [{ ...blankShow(), id: 'adv9-nocomp', artist: 'DJ Aimi', title: 'Global 10k', date: '2026-12-19', pricingMode: 'global', price: '10000,00' }],
    });
    addEvidence(state, dNoComp, adminNine, { type: 'contract', file: 'nc.pdf', signed: true, scope: ['adv9-nocomp'] });
    const mNoComp = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: 'all' });
    assert.equal(mNoComp.metrics.feeDue.status, 'unknown', 'Bruto 10k sem cachê discriminado tem Fee devido Sem base (unknown), não R$ 0,00');
    assert.equal(mNoComp.metrics.commEstimated.status, 'unknown', 'Bruto 10k sem cachê discriminado tem comissão prevista Sem base (unknown)');

    // 3) Recebimento externo de R$ 1.800 em pacote com 2 equipes externas distintas e titular não identificado
    state.deals = [];
    const teamC = createTeam(state, 'admin', { name: 'Equipe C ADV09', artists: [] });
    transferArtistTeam(state, 'admin', 'DJ Keevin', teamC.id, { reason: 'ADV09 2 ext', production: 'external', finance: 'external' });
    const d2Ext = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      priceMode: 'individual',
      terms: 'ADV09 2 equipes externas',
      shows: [
        { ...blankShow(), id: 'adv9-e1', artist: 'DJ Alexia', title: 'E1', date: '2026-12-25', pricingMode: 'fee', fee: '5000,00' },
        { ...blankShow(), id: 'adv9-e2', artist: 'DJ Keevin', title: 'E2', date: '2026-12-25', pricingMode: 'fee', fee: '5000,00' },
      ],
    });
    addEvidence(state, d2Ext, adminNine, { type: 'contract', file: '2e.pdf', signed: true, scope: ['adv9-e1', 'adv9-e2'] });
    saveReceipt(state, 'adv9-e1', adminNine, {
      amount: '1800,00',
      date: '2026-12-01',
      book: 'external',
    });
    const m2Ext = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'external', period: 'all' });
    assert.equal(m2Ext.metrics.clientReceipts.value, 180000n);
    assert.ok(m2Ext.unknownReceiptsCount >= 1, 'Depósito externo sem equipe titular identificada deve ser contabilizado como titular indefinido');
  });
});

// =========================================================================
// CHECKPOINT C — ADV11, ADV12, ADV13, ADV14, ADV15 (+ RP05)
// =========================================================================

test('ADV11 · addDeal preserva origem comercial externa autorizada para acompanhamento sem mutação manual de deal.externalSale', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(state, adminNine, {
      owner: 'admin',
      clientId: state.clients[0].id,
      commercialOrigin: 'external_team',
      originTeamId: 'team-alexia',
      terms: 'Show externo apenas acompanhado',
      shows: [{ ...blankShow(), id: 'adv11-ext', artist: 'DJ Alexia', title: 'Acompanhado ADV11', date: '2026-12-26', pricingMode: 'fee', fee: '30000,00' }],
    });
    addEvidence(state, deal, adminNine, { type: 'contract', file: 'adv11.pdf', signed: true, scope: ['adv11-ext'] });

    const mAll = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'all', period: 'all' });
    assert.equal(mAll.metrics.volume.value, 3000000n, 'Volume acompanhado = R$ 30.000');
    assert.equal(mAll.metrics.sold.value ?? 0n, 0n, 'Vendido pela Nine = R$ 0 (operação apenas acompanhada)');
    assert.equal(mAll.metrics.external.value, 3000000n, 'Vendas externas acompanhadas = R$ 30.000');
  });
});

test('ADV12 · Pagamento vinculado explicitamente à 2ª parcela futura (fev/2027) NÃO oculta aviso da 1ª parcela vencida (nov/2026)', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const gertrudes = actorWithContext('gertrudes', NINE_TEAM_ID);
    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV12 parcelas fora de ordem',
      installments: [
        { id: 'inst-nov', amount: '2500,00', date: '2026-11-30' },
        { id: 'inst-feb', amount: '2500,00', date: '2027-02-10' },
      ],
      shows: [{ ...blankShow(), id: 'adv12-s', artist: 'DJ Aimi', title: 'ADV12 Show', date: '2026-12-20', pricingMode: 'fee', fee: '5000,00' }],
    });
    addEvidence(state, deal, adminNine, { type: 'contract', file: 'adv12.pdf', signed: true, scope: ['adv12-s'] });

    // Pagar explicitamente a parcela de fevereiro/2027!
    saveReceipt(state, 'adv12-s', gertrudes, {
      amount: '2500,00',
      date: '2026-12-01',
      installmentId: 'inst-feb',
      book: 'internal',
      holder: 'nine-organization',
    });

    const notices = deriveNotifications(state, gertrudes);
    assert.equal(
      notices.some((n) => n.id === 'inst-due:' + deal.id + ':inst-nov'),
      true,
      '1ª parcela vencida em 30/11 continua emitindo aviso urgente até ser quitada',
    );
    assert.equal(
      notices.some((n) => n.id === 'inst-due:' + deal.id + ':inst-feb'),
      false,
      '2ª parcela já quitada não emite aviso',
    );
  });
});

test('ADV13 / RP05 · Ranking ADMIN e síntese de remuneração própria acompanham filtros dimensionais ativos (ex.: cidade Santos)', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const dSp = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'SP',
      shows: [{ ...blankShow(), id: 'adv13-sp', artist: 'DJ Aimi', title: 'Show SP', date: '2026-12-15', venueId: 'ho05-ven-galpao', city: 'São Paulo', pricingMode: 'fee', fee: '10000,00' }],
    });
    const dSantos = addDeal(state, adminNine, {
      owner: 'peterson',
      clientId: state.clients.find((c) => c.owner === 'peterson')?.id || state.clients[2].id,
      terms: 'Santos',
      shows: [{ ...blankShow(), id: 'adv13-st', artist: 'Jhow', title: 'Show Santos', date: '2026-12-16', venueId: 'ho05-ven-costa', city: 'Santos', pricingMode: 'fee', fee: '20000,00' }],
    });
    addEvidence(state, dSp, adminNine, { type: 'contract', file: 'sp.pdf', signed: true, scope: ['adv13-sp'] });
    addEvidence(state, dSantos, adminNine, { type: 'contract', file: 'st.pdf', signed: true, scope: ['adv13-st'] });
    saveReceipt(state, 'adv13-sp', adminNine, { amount: '10000,00', date: '2026-12-01', book: 'internal', holder: 'nine-organization' });
    const pSp = position(state, 'adv13-sp', { viewTeamId: NINE_TEAM_ID });
    const feeSp = pSp.rows.find((r) => r.kind === 'fee');
    payAgreed(state, 'adv13-sp', adminNine, { line: feeSp.line, quote: agreedQuote(pSp, feeSp), date: '2026-12-01' });

    const mSantos = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', city: 'Santos', period: 'all' });
    assert.equal(mSantos.metrics.sold.value, 2000000n);
    assert.equal(mSantos.rankingByValue.length, 1, 'Ranking filtrado por Santos contém apenas Peterson');
    assert.equal(mSantos.rankingByValue[0].volume, 2000000n);
    assert.equal(mSantos.nineOwnSummary.feePaidFull, 0n, 'Síntese própria no recorte Santos não inclui Fee R$ 1.000 de São Paulo');
  });
});

test('ADV14 · Série temporal de previsão futura coloca cada parcela somente no seu intervalo negociado (fev/2027 fora de set/2026) e Todo o histórico alcança cancelamento de dezembro', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV14 série',
      installments: [{ id: 'inst-2027', amount: '2500,00', date: '2027-02-10' }],
      shows: [{ ...blankShow(), id: 'adv14-s', artist: 'DJ Aimi', title: 'ADV14 Show', date: '2026-11-15', pricingMode: 'fee', fee: '2500,00' }],
    });
    addEvidence(state, deal, adminNine, { type: 'signal', amount: '500,00', paidAt: '2026-09-10', scope: ['adv14-s'] });

    const proj = buildReportProjection(state, adminNine);
    const sepSeries = buildTimeSeries(proj, { scope: 'full', period: '2026-09' }, 'planFuture', ['2026-09-01', '2026-09-30']);
    const nonZeroSep = sepSeries.filter((pt) => (pt.v ?? 0n) > 0n);
    assert.equal(nonZeroSep.length, 0, 'Parcela de fevereiro/2027 NÃO pode repetir R$ 2.500 nos dias de setembro/2026');

    const febSeries = buildTimeSeries(proj, { scope: 'full', period: '2027-02' }, 'planFuture', ['2027-02-01', '2027-02-28']);
    const sumFeb = febSeries.reduce((acc, pt) => acc + (pt.v ?? 0n), 0n);
    assert.equal(sumFeb, 250000n, 'Parcela de fevereiro/2027 aparece uma única vez em fevereiro/2027');

    // Cancelar em dezembro/2026 (DEMO_DAY = 2026-12-02) quando venda foi set/2026 e Show nov/2026: série 'all' de cancelEvents inclui 12/26!
    state.deals[0].installments = [];
    acknowledgeImpact(token => changePhase(state, deal, deal.shows[0], adminNine, 'canceled', 'Cancelado em dezembro', null, token));
    const projAfterCancel = buildReportProjection(state, adminNine);
    const cancelSeriesAll = buildTimeSeries(projAfterCancel, { scope: 'full', period: 'all' }, 'cancelEvents', ['1900-01-01', '2999-12-31']);
    const totalCancelInChart = cancelSeriesAll.reduce((acc, pt) => acc + (pt.v ?? 0n), 0n);
    assert.equal(totalCancelInChart, 250000n, 'Gráfico Todo o histórico de cancelamentos ocorridos alcança evento de dezembro');
  });
});

test('ADV15 · Arredondamento half-up unificado (18.000,02 / 3 = R$ 6.000,01) e cobertura recalculada dinamicamente em subconjunto/CSV', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      priceMode: 'individual',
      terms: 'ADV15 arredondamento',
      shows: [
        { ...blankShow(), id: 'adv15-1', artist: 'DJ Aimi', title: 'S1', date: '2026-12-10', pricingMode: 'fee', fee: '6000,01' },
        { ...blankShow(), id: 'adv15-2', artist: 'DJ Aimi', title: 'S2', date: '2026-12-11', pricingMode: 'fee', fee: '6000,01' },
        { ...blankShow(), id: 'adv15-3', artist: 'Jhow', title: 'S3', date: '2026-12-12', pricingMode: 'fee', fee: '6000,00' },
      ],
    });
    addEvidence(state, deal, adminNine, { type: 'contract', file: 'adv15.pdf', signed: true, scope: ['adv15-1', 'adv15-2', 'adv15-3'] });

    const m = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: 'all' });
    assert.equal(m.metrics.cache.value, 600001n, '18.000,02 / 3 = R$ 6.000,01 (half-up)');

    // Subconjunto filtrado localmente para Jhow recomputa cobertura '1 de 1' no CSV!
    const jhowEntries = m.metrics.cache.entries.filter((e) => e.s?.artist === 'Jhow');
    const jhowCsv = buildMetricCompositionCsv({ ...m.metrics.cache, entries: jhowEntries }, 'Filtro Jhow', true);
    assert.doesNotMatch(jhowCsv, /3 de 3/, 'CSV filtrado para Jhow não pode carregar cobertura estática 3 de 3');
    assert.match(jhowCsv, /1 de 1/, 'CSV filtrado recomputa cobertura real 1 de 1');
  });
});

test('ADV16 + ADV17 · expirePastNegotiations determinístico/idempotente (preserva confirmados, sem data e futuros) + cancelamento canônico extrai data real do histórico sem injeção de canceledAt', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const samyr = actorWithContext('samyr', NINE_TEAM_ID);

    // 1) Negociação ativa não confirmada com data anterior a DEMO_DAY (2026-12-02) -> expira automaticamente;
    //    negociação sem data, negociação futura e Show confirmado passado permanecem intactos!
    const dPastNeg = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'ADV16 negociações',
      shows: [
        { ...blankShow(), id: 'adv16-past', artist: 'DJ Aimi', title: 'Neg Passada', date: '2026-12-02' },
        { ...blankShow(), id: 'adv16-nodate', artist: 'Jhow', title: 'Neg Sem Data', date: '' },
        { ...blankShow(), id: 'adv16-future', artist: 'DJ Keevin', title: 'Neg Futura', date: '2026-12-20' },
        { ...blankShow(), id: 'adv16-conf', artist: 'DJ Aimi', title: 'Conf Passada', date: '2026-12-03', pricingMode: 'fee', fee: '5000,00' },
      ],
    });
    addEvidence(state, dPastNeg, adminNine, { type: 'contract', file: 'c16.pdf', signed: true, scope: ['adv16-conf'] });
    // Ajustar datas históricas anteriores a DEMO_DAY para o teste do relógio determinístico (preparação de data passada antes do boot)
    dPastNeg.shows[0].date = '2026-11-15';
    dPastNeg.shows[3].date = '2026-11-10';

    const exp1 = expirePastNegotiations(state, DEMO_DAY);
    assert.deepEqual(exp1, ['adv16-past'], 'Apenas a negociação não confirmada anterior a DEMO_DAY expira');
    assert.equal(dPastNeg.shows[0].phase, 'expired');
    assert.equal(dPastNeg.shows[1].phase, 'active', 'Negociação sem data permanece ativa');
    assert.equal(dPastNeg.shows[2].phase, 'active', 'Negociação futura permanece ativa');
    assert.equal(dPastNeg.shows[3].phase, 'active', 'Show confirmado passado NÃO expira');

    // Idempotência na recarga
    const histLenBefore = dPastNeg.shows[0].history.length;
    const exp2 = expirePastNegotiations(state, DEMO_DAY);
    assert.deepEqual(exp2, [], 'Segunda execução na recarga é 100% idempotente');
    assert.equal(dPastNeg.shows[0].history.length, histLenBefore);

    // Controle negativo de permissão em ADV11: vendedor comum NÃO pode criar operação externa apenas acompanhada
    assert.throws(
      () =>
        addDeal(state, samyr, {
          clientId: state.clients[0].id,
          commercialOrigin: 'external_team',
          originTeamId: 'team-alexia',
          terms: 'Tentativa indevida vendedor',
          shows: [{ ...blankShow(), id: 'adv11-deny', artist: 'DJ Alexia', title: 'Deny', date: '2026-12-28', pricingMode: 'fee', fee: '5000,00' }],
        }),
      /ADMIN Nine/,
    );

    // ADV17: Cancelamento canônico via changePhase extrai cancelDate diretamente do histórico sem mutar show.canceledAt
    changePhase(state, dPastNeg, dPastNeg.shows[3], adminNine, 'canceled', 'Cancelamento canônico ADV17');
    assert.equal(Object.hasOwn(dPastNeg.shows[3], 'canceledAt'), false);
    const mDec = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: '2026-12' });
    assert.equal(mDec.metrics.cancelEvents.value, 500000n);
  });
});
