import { acknowledgeImpact } from './commercial-impact-support.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  changePhase,
  configureEnvironment,
  findShow,
} from '../src/domain.mjs';
import { saveVersion } from '../src/economics.mjs';
import { saveProfile } from '../src/artist-profile.mjs';
import { saveEntry, savePayment } from '../src/production.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { position, saveTeamTransfer } from '../src/settlement.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import {
  declareTeamFeePayment,
  markTeamFeeNotLocated,
  overrideShowTeamFee,
  recordDirectTeamFeeReceipt,
} from '../src/team-fees.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  createTeam,
  registerOrLinkPerson,
  transferArtistTeam,
  updatePersonAccess,
} from '../src/teams.mjs';
import {
  availableViewModes,
  buildCsvContent,
  buildFilterOptions,
  buildMetricCompositionCsv,
  buildReportProjection,
  canAccessReports,
  computeComparisonDelta,
  evaluateReportModel,
  formatMetricValue,
  groupMetricSpec,
  resolveActiveMetricKey,
  sanitizeCsvCell,
  setCommercialRankingSharing,
} from '../src/reports.mjs';
import { defaultReportUi, reportsView } from '../src/reports-views.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';
import { r1Seed } from '../src/r1-demo.mjs';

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

function makeCleanState() {
  const s = r1Seed();
  s.deals = [];
  s.production = {};
  s.receivers['nine-organization'] = { id: 'nine-organization', name: 'Nine Shows', destination: 'NINE-PIX', destinationType: 'pix' };
  s.receivers['ana'] = { id: 'ana', name: 'Ana', destination: 'ANA-PIX', destinationType: 'pix' };
  s.receivers['bruno'] = { id: 'bruno', name: 'Bruno', destination: 'BRUNO-PIX', destinationType: 'pix' };
  s.receivers['r1-luna'] = { id: 'r1-luna', name: 'Luna Vale', destination: 'LUNA-PIX', destinationType: 'pix' };
  s.receivers['r1-vereda'] = { id: 'r1-vereda', name: 'Vereda', destination: 'VEREDA-PIX', destinationType: 'pix' };

  saveProfile(s, 'Luna Vale', 'admin', 'responsibility', {
    production: 'internal',
    finance: 'internal',
    teamId: NINE_TEAM_ID,
    defaultFee: '10',
    defaultCommission: '0',
    defaultHolder: 'nine-organization',
    defaultPayer: 'nine-organization',
  });
  saveVersion(s, 'Luna Vale', 'admin', {
    effective: '2025-01-01',
    artistPayee: 'r1-luna',
    shares: [
      { personId: 'r1-luna', percent: '60' },
      { personId: 'r1-vereda', percent: '40' },
    ],
  });

  const extTeam = createTeam(s, 'admin', { id: 'team-ext-rep', name: 'Equipe Externa Rep', artists: ['Caio Nuvem'] });
  saveProfile(s, 'Caio Nuvem', 'admin', 'responsibility', {
    production: 'external',
    finance: 'external',
    teamId: extTeam.id,
  });
  saveProfile(s, 'Caio Nuvem', 'admin', 'external-fee', {
    mode: 'fixed',
    amount: '1000,00',
    effective: '2025-01-01',
  });
  saveVersion(s, 'Caio Nuvem', 'admin', {
    effective: '2025-01-01',
    artistPayee: 'r1-luna',
    shares: [{ personId: 'r1-luna', percent: '100' }],
  });
  return { s, extTeam };
}

function addConfirmedShow(s, {
  owner = 'ana',
  artist = 'Luna Vale',
  title = 'Show Teste',
  saleDate = '2026-10-10',
  showDate = '2026-11-10',
  pricingMode = 'fee',
  price = '10000,00',
  fee = '10000,00',
  logistics = '0',
  externalSale = false,
  originTeamId = null,
  city = 'São Paulo',
  venueId = '',
  installments = null,
} = {}) {
  const actor = externalSale ? 'admin' : owner;
  const client = s.clients.find((c) => c.owner === actor) || s.clients[0];
  const deal = addDeal(s, actor, {
    owner: actor,
    clientId: client.id,
    terms: title,
    ...(externalSale ? { commercialOrigin: 'external_team', originTeamId } : {}),
    ...(installments ? { installments } : {}),
    shows: [
      {
        ...blankShow(),
        artist,
        title,
        date: showDate,
        time: '22:00',
        city,
        venueId: venueId || s.venues[0]?.id || '',
        pricingMode,
        price,
        fee,
        logistics,
      },
    ],
  });
  const show = deal.shows[0];
  addEvidence(s, deal, actor, {
    type: 'contract',
    scope: [show.id],
    signed: true,
    file: 'ctr-' + show.id + '.pdf',
  });
  // Stamp deterministic confirmation date on canonical evidence
  deal.evidence[0].at = saleDate + 'T12:00:00Z';
  return { deal, show };
}

test('S60 (D07.1 / UX4-Q03) · full 180k + externa intermediada 90k + externa acompanhada 30k = 300k acompanhado / 270k Nine / remuneração própria 12k+1k separada de caixa', () => {
  const { s, extTeam } = makeCleanState();
  // Full Nine: 120k (cache 120k -> Fee 10% = 12k) + 60k (global sem fee pago ainda) = 180k
  const full1 = addConfirmedShow(s, {
    artist: 'Luna Vale', title: 'Full 120k', saleDate: '2026-10-05', showDate: '2026-11-05',
    pricingMode: 'fee', price: '120000,00', fee: '120000,00', logistics: '0',
  });
  saveReceipt(s, full1.show.id, 'admin', { amount: '120000,00', date: '2026-10-15', book: 'internal', holder: 'nine-organization' });
  const pFull1 = position(s, full1.show.id, { viewTeamId: NINE_TEAM_ID });
  const feeRow1 = pFull1.rows.find((r) => r.kind === 'fee');
  payAgreed(s, full1.show.id, 'admin', { line: feeRow1.line, quote: agreedQuote(pFull1, feeRow1), date: '2026-10-20' });

  addConfirmedShow(s, {
    artist: 'Luna Vale', title: 'Full 60k', saleDate: '2026-10-08', showDate: '2026-11-08',
    pricingMode: 'global', price: '60000,00', fee: '', logistics: '',
  });

  // Externa intermediada Nine: 90k + Taxa Nine confirmada R$ 1.000
  const extInt = addConfirmedShow(s, {
    artist: 'Caio Nuvem', title: 'Externa Intermediada 90k', saleDate: '2026-10-12', showDate: '2026-11-12',
    pricingMode: 'fee', price: '90000,00', fee: '90000,00', logistics: '0',
  });
  recordDirectTeamFeeReceipt(s, extInt.show.id, 'admin', { amount: '1000,00', date: '2026-10-25', holder: 'nine-organization' });

  // Externa acompanhada (sem autoria Nine): 30k (isenta de taxa)
  const extAcc = addConfirmedShow(s, {
    artist: 'Caio Nuvem', title: 'Externa Acompanhada 30k', saleDate: '2026-10-18', showDate: '2026-11-18',
    pricingMode: 'fee', price: '30000,00', fee: '30000,00', logistics: '0',
    externalSale: true, originTeamId: extTeam.id,
  });
  overrideShowTeamFee(s, extAcc.show.id, 'admin', { mode: 'exempt', reason: 'Acompanhada sem taxa' });

  const proj = buildReportProjection(s, 'admin');
  assert.equal(proj.viewMode, 'institutional');

  // Escopo padrão ADMIN = full (180k)
  const mFull = evaluateReportModel(proj, { scope: 'full', period: '2026-10' });
  assert.equal(mFull.metrics.sold.value, 18000000n, 'Full Nine = R$ 180.000,00');
  assert.equal(mFull.metrics.feePaid.value, 1200000n, 'Fee acertado = R$ 12.000,00');
  assert.equal(mFull.metrics.taxPaid.applicable, false, 'UX4-Q01: Taxas externas são Não se aplica no recorte full');
  assert.equal(mFull.metrics.taxPaid.status, 'na');
  // UX4-Q01: se usuário estava vendo taxPaid e troca para full, motor muda automaticamente para primeira aplicável!
  assert.notEqual(resolveActiveMetricKey('overview', mFull, 'taxPaid'), 'taxPaid');
  // Síntese de remuneração própria Nine destaca Fee Full (12k) + Taxa Externa (1k) = 13k separados de caixa!
  assert.equal(mFull.nineOwnSummary.feePaidFull, 1200000n);
  assert.equal(mFull.nineOwnSummary.taxPaidExternal, 100000n);
  assert.equal(mFull.nineOwnSummary.totalOwnRealized, 1300000n);

  // Escopo intermediação externa = 90k
  const mExtInt = evaluateReportModel(proj, { scope: 'external_intermediated', period: '2026-10' });
  assert.equal(mExtInt.metrics.sold.value, 9000000n);
  assert.equal(mExtInt.metrics.taxPaid.value, 100000n);
  assert.equal(mExtInt.metrics.feePaid.applicable, false);
  assert.notEqual(resolveActiveMetricKey('overview', mExtInt, 'feePaid'), 'feePaid');

  // Escopo acompanhamento externo = 30k
  const mExtAcc = evaluateReportModel(proj, { scope: 'external_accompanied', period: '2026-10' });
  assert.equal(mExtAcc.metrics.volume.value, 3000000n);
  assert.equal(mExtAcc.metrics.external.value, 3000000n);
  assert.equal(mExtAcc.metrics.sold.applicable, false);

  // Escopo todas as operações: 300k acompanhado, 270k vendido Nine, 30k externa acompanhada, caixa Nine 120k separado de 13k próprios!
  const mAll = evaluateReportModel(proj, { scope: 'all', period: '2026-10' });
  assert.equal(mAll.metrics.volume.value, 30000000n, 'Volume acompanhado = R$ 300.000,00');
  assert.equal(mAll.metrics.sold.value, 27000000n, 'Vendido pela Nine = R$ 270.000,00');
  assert.equal(mAll.metrics.external.value, 3000000n, 'Externa acompanhada = R$ 30.000,00');
  assert.equal(mAll.metrics.nineReceipts.value, 12000000n, 'Caixa Nine separado de remuneração própria');
  assert.equal(mAll.metrics.feePaid.value, 1200000n);
  assert.equal(mAll.metrics.taxPaid.value, 100000n);
});

test('S61 (D07.2 / UX4-Q04) · venda 30k em outubro, Show em novembro, previsão 10k x3 + futuro 2027 sem corte retroativo, efetivo 10k out / 20k dez', () => {
  const { s } = makeCleanState();
  const { deal, show } = addConfirmedShow(s, {
    title: 'Festival Outubro 30k',
    saleDate: '2026-10-10',
    showDate: '2026-11-20',
    pricingMode: 'fee',
    price: '30000,00',
    fee: '30000,00',
    logistics: '0',
    installments: [
      { id: 'p1', amount: '10000,00', date: '2026-10-15' },
      { id: 'p2', amount: '10000,00', date: '2026-11-15' },
      { id: 'p3', amount: '10000,00', date: '2026-12-15' },
    ],
  });
  saveReceipt(s, show.id, 'admin', { amount: '10000,00', date: '2026-10-15', book: 'internal', holder: 'nine-organization' });
  saveReceipt(s, show.id, 'admin', { amount: '20000,00', date: '2026-12-05', book: 'internal', holder: 'nine-organization' });

  // Segundo Show com parcela futura em 2027-02-10 e saldo sem previsão datada
  addConfirmedShow(s, {
    title: 'Show Futuro 2027',
    saleDate: '2026-11-28',
    showDate: '2027-02-20',
    pricingMode: 'fee',
    price: '15000,00',
    fee: '15000,00',
    logistics: '0',
    installments: [{ id: 'pf1', amount: '5000,00', date: '2027-02-10' }],
  });

  const proj = buildReportProjection(s, 'admin', { cutoff: '2026-12-02' });
  const mOct = evaluateReportModel(proj, { scope: 'full', period: '2026-10' });
  const mNov = evaluateReportModel(proj, { scope: 'full', period: '2026-11' });
  const mDec = evaluateReportModel(proj, { scope: 'full', period: '2026-12' });
  const mNext90 = evaluateReportModel(proj, { scope: 'full', period: 'next90' });

  assert.equal(mOct.metrics.sold.value, 3000000n, 'Venda 30k integral em outubro');
  assert.equal(mOct.metrics.plan.value, 1000000n, 'Previsão 10k em outubro');
  assert.equal(mOct.metrics.clientReceipts.value, 1000000n, 'Efetivo 10k em outubro');
  assert.equal(mOct.metrics.scheduled.value, 0n);

  assert.equal(mNov.metrics.scheduled.value, 1n, 'Show programado em novembro');
  assert.equal(mNov.metrics.plan.value, 1000000n, 'Previsão 10k em novembro');
  assert.equal(mNov.metrics.clientReceipts.value, 0n, 'Zero efetivo em novembro');
  assert.equal(mNov.metrics.unknownPlan.value, 1000000n, 'Saldo contratado sem previsão datada de 10k (15k - 5k)');

  assert.equal(mDec.metrics.plan.value, 1000000n, 'Previsão 10k em dezembro');
  assert.equal(mDec.metrics.clientReceipts.value, 2000000n, 'Efetivo 20k em dezembro sem deslocar venda de outubro');

  // UX4-Q04: horizonte futuro NÃO cortado em 02/12/2026 -> inclui 10k (15/12/2026) + 5k (10/02/2027) = 15k!
  assert.equal(mNext90.metrics.plan.value, 1500000n, 'Horizonte futuro next90 inclui parcelas após data de observação');
  assert.equal(mOct.metrics.planFuture.value, 1500000n, 'planFuture preserva todo horizonte futuro >= cutoff');
});

test('S62 (D07.3) · 100k -> 90k vigente, 10k cancelado em novembro, sinal 2k preservado em outubro e devolução real em novembro', () => {
  const { s } = makeCleanState();
  for (let i = 1; i <= 9; i++) {
    addConfirmedShow(s, {
      title: 'Show Ativo ' + i,
      saleDate: '2026-10-0' + i,
      showDate: '2026-11-' + String(10 + i),
      pricingMode: 'fee',
      price: '10000,00',
      fee: '10000,00',
      logistics: '0',
    });
  }
  const { deal: cancDeal, show: cancShow } = addConfirmedShow(s, {
    title: 'Show Cancelado 10k',
    saleDate: '2026-10-15',
    showDate: '2026-11-25',
    pricingMode: 'fee',
    price: '10000,00',
    fee: '10000,00',
    logistics: '0',
  });
  saveReceipt(s, cancShow.id, 'admin', { amount: '2000,00', date: '2026-10-15', book: 'internal', holder: 'nine-organization' });
  acknowledgeImpact(token => changePhase(s, cancDeal, cancShow, 'admin', 'canceled', 'Cancelado pelo contratante', null, token));
  // Stamp deterministic November timestamp on the canonical changePhase history entry (no show.canceledAt injection!)
  cancShow.history.at(-1).at = '2026-11-05T12:00:00Z';
  // Analytical read-fixture only: operational write-flow for refunds/retentions/penalties remains open in D05 (partial coverage)
  cancShow.refunds = [{ id: 'ref-1', amount: 200000, date: '2026-11-08', note: 'Devolução integral do sinal (fixture leitura D05 aberta)' }];

  const proj = buildReportProjection(s, 'admin');
  const mOct = evaluateReportModel(proj, { scope: 'full', period: '2026-10' });
  const mNov = evaluateReportModel(proj, { scope: 'full', period: '2026-11' });

  assert.equal(mOct.metrics.soldOriginal.value, 10000000n, 'Volume original outubro = 100k');
  assert.equal(mOct.metrics.sold.value, 9000000n, 'Volume vigente outubro = 90k');
  assert.equal(mOct.metrics.cancel.value, 1000000n, 'Cancelamento da coorte de outubro = 10k');
  assert.equal(mOct.metrics.cancelEvents.value, 0n, 'Nenhum cancelamento ocorrido em outubro');
  assert.equal(mOct.metrics.nineReceipts.value, 200000n, 'Sinal real de 2k preservado em outubro após cancelamento');
  assert.equal(mOct.metrics.refunds.value, 0n);

  assert.equal(mNov.metrics.cancelEvents.value, 1000000n, 'Evento de cancelamento registrado em novembro');
  assert.equal(mNov.metrics.refunds.value, 200000n, 'Devolução real registrada na data de novembro');
});

test('S63 (D07.4 / ADV-05) · tickets cachê (10k) e bruto (15k) separados, pacote global 30k contado 1x sem rateio fictício e cobertura explícita', () => {
  const { s } = makeCleanState();
  // Show A: 10k cachê / 10k bruto
  addConfirmedShow(s, {
    title: 'Show A 10k', saleDate: '2026-10-02', showDate: '2026-11-02',
    pricingMode: 'fee', price: '10000,00', fee: '10000,00', logistics: '0',
  });
  // Show B: 10k cachê + 10k logística = 20k bruto
  addConfirmedShow(s, {
    title: 'Show B 20k', saleDate: '2026-10-04', showDate: '2026-11-04',
    pricingMode: 'breakdown', price: '20000,00', fee: '10000,00', logistics: '10000,00',
  });
  // Pacote global C+D: R$ 30.000 (2 apresentações sem valor individual nem cachê conhecido!)
  const pkg = addDeal(s, 'ana', {
    clientId: s.clients[0].id,
    priceMode: 'package',
    total: '30000,00',
    terms: 'Pacote Global 30k',
    shows: [
      { ...blankShow(), artist: 'Luna Vale', title: 'Pacote C', date: '2026-11-10', time: '22:00', pricingMode: 'global', price: '' },
      { ...blankShow(), artist: 'Luna Vale', title: 'Pacote D', date: '2026-11-11', time: '22:00', pricingMode: 'global', price: '' },
    ],
  });
  addEvidence(s, pkg, 'ana', { type: 'contract', scope: pkg.shows.map((x) => x.id), signed: true, file: 'ctr-pkg.pdf' });
  pkg.evidence[0].at = '2026-10-06T12:00:00Z';

  const proj = buildReportProjection(s, 'admin');
  const m = evaluateReportModel(proj, { scope: 'full', period: '2026-10' });

  assert.equal(m.metrics.sold.value, 6000000n, 'Volume total = 10k + 20k + 30k (pacote contado 1x!)');
  assert.equal(m.metrics.count.value, 4n, 'ADV-05: 4 apresentações confirmadas');
  assert.equal(m.metrics.cache.value, 1000000n, 'Ticket médio cachê = (10k + 10k) / 2 = R$ 10.000,00');
  assert.equal(m.metrics.cache.status, 'partial');
  assert.equal(m.metrics.cache.coverage, '2 de 4 apresentações com base conhecida');
  assert.equal(m.metrics.cache.numerator, 2000000n);
  assert.equal(m.metrics.cache.denominator, 2);

  assert.equal(m.metrics.bruto.value, 1500000n, 'Ticket médio bruto = (10k + 20k) / 2 = R$ 15.000,00');
  assert.equal(m.metrics.bruto.status, 'partial');
  assert.equal(m.metrics.bruto.coverage, '2 de 4 apresentações com preço individual conhecido');

  // Show global puro sem nenhum cachê conhecido -> Sem base (nunca R$ 0,00!)
  const mOnlyGlobal = evaluateReportModel(proj, { scope: 'full', period: '2026-10-06|2026-10-06' });
  assert.equal(mOnlyGlobal.metrics.cache.value, null);
  assert.equal(mOnlyGlobal.metrics.cache.status, 'unknown');
  assert.equal(formatMetricValue(mOnlyGlobal.metrics.cache), 'Sem base');
  assert.equal(mOnlyGlobal.metrics.bruto.value, null);
  assert.equal(mOnlyGlobal.metrics.bruto.status, 'unknown');
});

test('S64 (D07.5) · conversão 18/(18+9) = 66,7% com 3 abertas à parte; cancelada pós-confirmação conta confirmada; denominador zero = Sem base', () => {
  const { s } = makeCleanState();
  // 18 confirmadas (incluindo 2 canceladas APÓS confirmação -> ainda contam como confirmadas!)
  for (let i = 1; i <= 18; i++) {
    const { deal, show } = addConfirmedShow(s, {
      title: 'Conf ' + i, saleDate: '2026-10-' + String(1 + (i % 20)).padStart(2, '0'),
      showDate: '2026-11-' + String(1 + (i % 20)).padStart(2, '0'),
      pricingMode: 'fee', price: '5000,00', fee: '5000,00', logistics: '0',
    });
    if (i <= 2) {
      changePhase(s, deal, show, 'admin', 'canceled', 'Cancelada após confirmar');
      show.canceledAt = '2026-10-25';
    }
  }
  // 9 expiradas / perdidas NUNCA confirmadas
  for (let i = 1; i <= 9; i++) {
    const deal = addDeal(s, 'ana', {
      clientId: s.clients[0].id,
      terms: 'Expirada ' + i,
      shows: [{ ...blankShow(), artist: 'Luna Vale', title: 'Exp ' + i, date: '2026-10-10', time: '22:00', pricingMode: 'fee', fee: '5000,00' }],
    });
    deal.shows[0].phase = i <= 6 ? 'expired' : 'canceled';
    if (i > 6) deal.shows[0].canceledAt = '2026-10-12';
  }
  // 3 abertas (fora do denominador!)
  for (let i = 1; i <= 3; i++) {
    addDeal(s, 'ana', {
      clientId: s.clients[0].id,
      terms: 'Aberta ' + i,
      shows: [{ ...blankShow(), artist: 'Luna Vale', title: 'Aberta ' + i, date: '2026-12-20', time: '22:00', pricingMode: 'fee', fee: '5000,00' }],
    });
  }

  const proj = buildReportProjection(s, 'admin');
  const m = evaluateReportModel(proj, { scope: 'full', period: '2026-10' });
  assert.equal(m.metrics.conversion.numerator, 18);
  assert.equal(m.metrics.conversion.denominator, 27);
  assert.equal(m.metrics.conversion.value, 667n, '18/27 = 66,7%');
  assert.equal(formatMetricValue(m.metrics.conversion), '66,7%');
  assert.equal(m.metrics.openNegotiations.value, 3n, '3 negociações abertas exibidas à parte');

  // Mês sem desfechos -> Sem base (NEVER 0%!)
  const mEmpty = evaluateReportModel(proj, { scope: 'full', period: '2026-01' });
  assert.equal(mEmpty.metrics.conversion.value, null);
  assert.equal(mEmpty.metrics.conversion.status, 'unknown');
  assert.equal(formatMetricValue(mEmpty.metrics.conversion), 'Sem base');

  // Comparação contra base zero -> Sem base percentual!
  const delta = computeComparisonDelta(m.metrics.sold, mEmpty.metrics.sold);
  assert.equal(delta.text, 'Sem base percentual');
});

test('S65 + D07.6 · ranking 125k vs 110k (privado por padrão + toggle ADMIN agregado), visões pessoais por função, multipapel, sem login, revogação e CSV seguro', () => {
  withHo05((state) => {
    state.deals = [];
    state.production = {};

    // Vendedor A (samyr): 2 Shows totalizando 125k (um cadastrado por ADMIN atribuído a samyr -> autoria real = samyr!)
    const samyrClient = state.clients.find((c) => c.owner === 'samyr') || state.clients[0];
    const petersonClient = state.clients.find((c) => c.owner === 'peterson') || state.clients[1] || state.clients[0];
    if (petersonClient) petersonClient.owner = 'peterson';

    const dSamyr1 = addDeal(state, 'samyr', {
      clientId: samyrClient.id,
      terms: 'Venda Samyr 75k',
      shows: [{ ...blankShow(), artist: 'DJ Aimi', title: 'Samyr 75k', date: '2026-12-10', time: '22:00', city: 'São Paulo', pricingMode: 'fee', price: '75000,00', fee: '75000,00', logistics: '0' }],
    });
    addEvidence(state, dSamyr1, 'samyr', { type: 'contract', scope: [dSamyr1.shows[0].id], signed: true, file: 'c1.pdf' });
    dSamyr1.evidence[0].at = '2026-10-05T12:00:00Z';

    const dSamyr2 = addDeal(state, 'admin', {
      owner: 'samyr',
      clientId: samyrClient.id,
      terms: 'Venda Samyr 50k via ADMIN',
      shows: [{ ...blankShow(), artist: 'DJ Aimi', title: 'Samyr 50k', date: '2026-12-12', time: '22:00', city: 'Campinas', pricingMode: 'fee', price: '50000,00', fee: '50000,00', logistics: '0' }],
    });
    addEvidence(state, dSamyr2, 'admin', { type: 'contract', scope: [dSamyr2.shows[0].id], signed: true, file: 'c2.pdf' });
    dSamyr2.evidence[0].at = '2026-10-10T12:00:00Z';

    // Vendedor B (peterson): 3 Shows totalizando 110k (50k + 30k + 30k)
    for (const [idx, val] of [[1, '50000,00'], [2, '30000,00'], [3, '30000,00']]) {
      const dPet = addDeal(state, 'peterson', {
        clientId: petersonClient.id,
        terms: 'Venda Peterson ' + idx,
        shows: [{ ...blankShow(), artist: 'Jhow', title: 'Peterson ' + idx, date: '2026-12-1' + idx, time: '22:00', city: 'Curitiba', pricingMode: 'fee', price: val, fee: val, logistics: '0' }],
      });
      addEvidence(state, dPet, 'peterson', { type: 'contract', scope: [dPet.shows[0].id], signed: true, file: 'cp' + idx + '.pdf' });
      dPet.evidence[0].at = '2026-10-1' + idx + 'T12:00:00Z';
    }

    // 1. ADMIN vê ranking completo: Volume #1 Samyr (125k) / #2 Peterson (110k); Quantidade #1 Peterson (3) / #2 Samyr (2)
    const projAdmin = buildReportProjection(state, actorWithContext('admin', NINE_TEAM_ID));
    const mAdmin = evaluateReportModel(projAdmin, { scope: 'full', period: '2026-10' });
    assert.equal(mAdmin.canSeeRanking, true);
    assert.equal(mAdmin.rankingByValue[0].sellerId, 'samyr');
    assert.equal(mAdmin.rankingByValue[0].volume, 12500000n, 'Autoria real Samyr = 125k (incl. cadastrada por ADMIN)');
    assert.equal(mAdmin.rankingByValue[1].sellerId, 'peterson');
    assert.equal(mAdmin.rankingByValue[1].volume, 11000000n);
    assert.equal(mAdmin.rankingByCount[0].sellerId, 'peterson');
    assert.equal(mAdmin.rankingByCount[0].count, 3);
    assert.equal(mAdmin.rankingByCount[1].sellerId, 'samyr');
    assert.equal(mAdmin.rankingByCount[1].count, 2);

    // 2. Vendedor Samyr (PADRÃO PRIVADO): vê APENAS seus 125k; NÃO vê Peterson nem ranking nem cidade Curitiba!
    const samyrActor = actorWithContext('samyr', NINE_TEAM_ID);
    const projSamyr = buildReportProjection(state, samyrActor);
    const mSamyr = evaluateReportModel(projSamyr, { period: '2026-10' });
    assert.equal(mSamyr.canSeeRanking, false, 'D07.6: ranking é privado ao ADMIN por padrão');
    assert.equal(mSamyr.metrics.sold.value, 12500000n);
    assert.equal(mSamyr.metrics.count.value, 2n);
    const samyrFilters = buildFilterOptions(projSamyr);
    assert.equal(samyrFilters.cities.includes('Curitiba'), false, 'Filtros não vazam cidade de colega');
    assert.equal(samyrFilters.artists.includes('Jhow'), false, 'Filtros não vazam artista só de colega');
    const samyrCsv = buildMetricCompositionCsv(mSamyr.metrics.sold, 'Outubro 2026');
    assert.doesNotMatch(samyrCsv, /Peterson|Curitiba|Jhow/);

    // Não-ADMIN não pode habilitar compartilhamento do ranking!
    assert.throws(() => setCommercialRankingSharing(state, samyrActor, true), /ADMIN Nine/);

    // 3. ADMIN ativa compartilhamento agregado -> Samyr vê ranking agregado SEM vazar fichas/clientes/comissões de Peterson!
    setCommercialRankingSharing(state, actorWithContext('admin', NINE_TEAM_ID), true);
    const projSamyrShared = buildReportProjection(state, samyrActor);
    const mSamyrShared = evaluateReportModel(projSamyrShared, { period: '2026-10' });
    assert.equal(mSamyrShared.canSeeRanking, true);
    assert.equal(mSamyrShared.rankingIsAggregatedOnly, true);
    assert.equal(mSamyrShared.rankingByValue[0].volume, 12500000n);
    assert.equal(mSamyrShared.rankingByValue[1].volume, 11000000n);
    assert.equal(mSamyrShared.metrics.sold.value, 12500000n, 'Seus próprios totais continuam estritamente isolados');
    const htmlSamyr = reportsView(state, { report: { ...defaultReportUi(), tab: 'commercial', period: '2026-10' } }, samyrActor);
    assert.match(htmlSamyr, /Ranking agregado compartilhado/);
    assert.doesNotMatch(htmlSamyr, /Peterson 1|Curitiba/, 'Nenhuma ficha ou local de colega vaza');

    // 4. Beneficiário SEM login não tem acesso a relatórios!
    const noLogin = registerOrLinkPerson(state, 'admin', { name: 'Roadie Sem Login', teamId: NINE_TEAM_ID, artists: ['DJ Aimi'] });
    assert.equal(canAccessReports(state, actorWithContext(noLogin.id, NINE_TEAM_ID)), false);
    assert.equal(buildReportProjection(state, actorWithContext(noLogin.id, NINE_TEAM_ID)).authorized, false);

    // 5. Escopo vazio (gestor externo com 0 artistas) -> zero vazamento!
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true, roles: ['manager'], artistScopeMode: 'selected', artists: [],
    });
    const projEmpty = buildReportProjection(state, actorWithContext('matheus', 'team-alexia'));
    assert.equal(projEmpty.authorized, true);
    assert.equal(projEmpty.shows.length, 0);

    // 6. Revogação imediata corta relatórios instantaneamente!
    updatePersonAccess(state, 'admin', 'samyr', NINE_TEAM_ID, { active: false, roles: [] });
    assert.equal(canAccessReports(state, samyrActor), false);
    assert.equal(buildReportProjection(state, samyrActor).authorized, false);

    // 7. CSV injection neutralization (OWASP = + - @ \t \r)
    assert.equal(sanitizeCsvCell('=SUM(A1:A5)'), `"'=SUM(A1:A5)"`);
    assert.equal(sanitizeCsvCell('+cmd|/C calc'), `"'+cmd|/C calc"`);
    assert.equal(sanitizeCsvCell('@HYPERLINK("x")'), `"'@HYPERLINK(""x"")"`);
    assert.equal(sanitizeCsvCell('-2+3'), `"'-2+3"`);
    assert.equal(sanitizeCsvCell('\t=1+1'), `"'\t=1+1"`);
    assert.equal(sanitizeCsvCell('-123,45'), `"-123,45"`);
    const csvOut = buildCsvContent(['Col1', 'Col2'], [['=1+1', 'Normal "texto"']]);
    assert.ok(csvOut.startsWith('\ufeff'));
    assert.match(csvOut, /"'=1\+1";"Normal ""texto"""/);
  });
});

test('R05-R15 + H14 + 3 equipes + multipapel beneficiário + Artista provisório vs fechado nos Relatórios', () => {
  withHo05((state) => {
    // 1. Taxa declarada e marcada Não localizado NÃO conta em taxPaid; conta em taxDeclared e taxNotLocated!
    const adminActor = actorWithContext('admin', NINE_TEAM_ID);
    const { show: alexiaShow } = findShow(state, 'ho05-alexia-externa');
    overrideShowTeamFee(state, alexiaShow.id, adminActor, { mode: 'fixed', amount: '50,00', reason: 'Taxa H14' });
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true, roles: ['manager', 'finance', 'producer'], artistScopeMode: 'all',
    });
    const matheusActor = actorWithContext('matheus', 'team-alexia');
    const decl = declareTeamFeePayment(state, alexiaShow.id, matheusActor, { amount: '50,00', date: '2026-12-16' });
    markTeamFeeNotLocated(state, alexiaShow.id, adminActor, { entryId: decl.id, note: 'A conferir' });

    const projAdmin = buildReportProjection(state, adminActor);
    const mExt = evaluateReportModel(projAdmin, { scope: 'external', period: 'all' });
    assert.equal(mExt.metrics.taxPaid.value, 0n, 'D05.5/H14: declaração pendente/não localizada NUNCA entra em receita confirmada Nine');
    assert.equal(mExt.metrics.taxDeclared.value, 5000n);
    assert.equal(mExt.metrics.taxNotLocated.value, 5000n);

    // 2. Pacote 3 equipes (Nine 5k / Alexia 10k / TeamC 15k) com 1 depósito 30k na Nine + repasse 10k -> ZERO duplicação!
    const teamC = createTeam(state, 'admin', { id: 'team-c-rep', name: 'Equipe C Rep', artists: [] });
    transferArtistTeam(state, 'admin', 'DJ Keevin', teamC.id, { reason: 'Equipe C teste 3 equipes', finance: 'external', production: 'external' });
    const d3 = addDeal(state, 'samyr', {
      clientId: state.clients[0].id,
      priceMode: 'individual',
      terms: 'Pacote 3 equipes relatórios',
      shows: [
        { ...blankShow(), artist: 'DJ Aimi', title: 'Triplo', date: '2026-12-28', time: '20:00', pricingMode: 'fee', price: '5000,00', fee: '5000,00', logistics: '0' },
        { ...blankShow(), artist: 'DJ Alexia', title: 'Triplo', date: '2026-12-28', time: '21:30', pricingMode: 'fee', price: '10000,00', fee: '10000,00', logistics: '0' },
        { ...blankShow(), artist: 'DJ Keevin', title: 'Triplo', date: '2026-12-28', time: '23:00', pricingMode: 'fee', price: '15000,00', fee: '15000,00', logistics: '0' },
      ],
    });
    addEvidence(state, d3, 'samyr', { type: 'contract', scope: d3.shows.map((x) => x.id), signed: true, file: 'c3.pdf' });
    d3.evidence[0].at = '2026-09-15T12:00:00Z';
    saveReceipt(state, d3.shows[0].id, adminActor, { amount: '30000,00', date: '2026-09-20', book: 'internal', holder: 'nine-organization', autoAttribute: true });
    saveTeamTransfer(state, d3.shows[0].id, adminActor, {
      fromTeamId: NINE_TEAM_ID, toTeamId: 'team-alexia', amount: '10000,00', date: '2026-09-22', note: 'Repasse Alexia',
    });

    const projAfter3 = buildReportProjection(state, adminActor);
    const mSep = evaluateReportModel(projAfter3, { scope: 'all', period: '2026-09' });
    assert.equal(mSep.metrics.sold.value, 3000000n, 'Pacote 3 equipes somado 1x = 30k');
    assert.equal(mSep.metrics.clientReceipts.value, 3000000n, 'Depósito único de 30k não duplicado pelos 3 Shows');
    assert.equal(mSep.metrics.rep.value, 1000000n, 'Repasse realizado = 10k');
    assert.equal(mSep.metrics.transitPending.value, 1500000n, 'Trânsito pendente para Equipe C = 15k');

    // Equipe Alexia vê APENAS sua fatia de 10k e repasse recebido de 10k (NUNCA 5k da Nine nem 15k da Equipe C!)
    const projAlexiaTeam = buildReportProjection(state, matheusActor);
    const mAlexiaSep = evaluateReportModel(projAlexiaTeam, { period: '2026-09' });
    assert.equal(mAlexiaSep.metrics.sold.value, 1000000n);
    assert.equal(mAlexiaSep.metrics.rep.value, 1000000n);

    // 3. Mesmo beneficiário multipapel (Bruno recebe despesa de produção R$ 300 + participação na carreira): 1 beneficiário único!
    const aimiShow = d3.shows[0];
    saveEntry(state, aimiShow.id, adminActor, 'producao', {
      kind: 'team', personId: 'ho05-bruno', description: 'Direção artística', amount: '300,00',
    });
    const brunoCost = state.production[aimiShow.id].entries.at(-1);
    savePayment(state, aimiShow.id, adminActor, { entryId: brunoCost.id, amount: '300,00', date: '2026-09-25' });
    const pAimi = position(state, aimiShow.id, { viewTeamId: NINE_TEAM_ID });
    const brunoShare = pAimi.rows.find((r) => r.kind === 'share' && r.payee?.id === 'ho05-bruno');
    if (brunoShare) {
      payAgreed(state, aimiShow.id, adminActor, { line: brunoShare.line, quote: agreedQuote(pAimi, brunoShare), date: '2026-09-26' });
    }
    const mCostsSep = evaluateReportModel(buildReportProjection(state, adminActor), { scope: 'full', period: '2026-09' });
    const brunoRow = mCostsSep.beneficiaryRows.find((b) => /Bruno/i.test(b.name));
    assert.ok(brunoRow, 'Bruno presente na prestação por beneficiário');
    assert.equal(brunoRow.expensesPaid, 30000n);
    assert.ok(brunoRow.sharesPaid > 0n);
    assert.equal(brunoRow.totalPaid, brunoRow.expensesPaid + brunoRow.sharesPaid);
    assert.equal(mCostsSep.beneficiaryRows.filter((b) => /Bruno/i.test(b.name)).length, 1, 'Identidade única sem duplicar multipapel');

    // 4. Visão Artista (DJ Aimi): vê apenas próprios Shows, separa carreira provisória (aberto) de fechada (definitivo)!
    const aimiPerson = state.people.find((p) => p.artist === 'DJ Aimi');
    updatePersonAccess(state, 'admin', aimiPerson.id, NINE_TEAM_ID, {
      active: true, roles: ['artist'], artistScopeMode: 'selected', artists: ['DJ Aimi'],
    });
    const aimiActor = actorWithContext(aimiPerson.id, NINE_TEAM_ID);
    const projAimi = buildReportProjection(state, aimiActor);
    assert.equal(projAimi.viewMode, 'artist');
    assert.ok(projAimi.shows.every((sh) => sh.artist === 'DJ Aimi'));
    const mAimi = evaluateReportModel(projAimi, { period: '2026-09' });
    assert.equal(mAimi.metrics.sharesClosed.value, 0n, 'Show aberto NÃO entra em resultado fechado definitivo');
    assert.ok(mAimi.metrics.sharesProvisional.value > 0n, 'Show aberto aparece como provisório em andamento');
    assert.equal(mAimi.metrics.expensesPaid.applicable, false, 'Artista não vê custos operacionais internos');

    // 5. Transferência de artista preserva isolamento histórico nos relatórios!
    const teamD = createTeam(state, 'admin', { id: 'team-d-rep', name: 'Equipe D Pós-Transfer', artists: [] });
    transferArtistTeam(state, 'admin', 'DJ Alexia', teamD.id, { reason: 'Transferência pós-histórico relatórios' });
    const pD = registerOrLinkPerson(state, 'admin', { name: 'Gestor D Relatórios', teamId: teamD.id, artists: ['DJ Alexia'] });
    updatePersonAccess(state, 'admin', pD.id, teamD.id, { active: true, roles: ['manager'], artistScopeMode: 'all' });
    const projTeamD = buildReportProjection(state, actorWithContext(pD.id, teamD.id));
    assert.equal(projTeamD.shows.length, 0, 'Nova equipe não vê Shows históricos da equipe anterior nos relatórios');
  });
});
