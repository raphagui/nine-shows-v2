import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import {
  buildCsvDocument,
  reportCache,
  buildReportsModel,
  escapeCsvCell,
  formatMetricValue,
  formatTenthsPercent,
  percentTenthsHalfUp,
  roundDivHalfUp,
  type ReportDataset,
  type ReportDealInput,
  type ReportFiltersInput,
  type ReportShowInput,
} from '../src/domain/reports';
import {
  BRAZIL_STATES,
  canonicalCityKey,
  formatBrazilCep,
  formatCityLabel,
  getCitiesForBrazilUf,
  isBrazilCountry,
  lookupSyntheticCep,
  matchesCityFilter,
  resolveBrazilUfCode,
} from '../src/domain/geo';

function makeFilters(overrides: Partial<ReportFiltersInput> = {}): ReportFiltersInput {
  return {
    view: 'admin',
    scope: 'all',
    period: 'custom',
    from: '2026-10-01',
    to: '2026-10-31',
    compare: 'none',
    tab: 'overview',
    metric: null,
    artistId: null,
    sellerId: null,
    teamId: null,
    uf: null,
    city: null,
    venueId: null,
    q: '',
    groupBy: 'artist',
    rankMetric: 'cache',
    today: '2026-10-15',
    ...overrides,
  };
}

function makeShow(overrides: Partial<ReportShowInput> & { id: string; dealId: string }): ReportShowInput {
  return {
    dealTeamId: 't-nine',
    dealTeamName: 'Equipe Nine',
    artistId: 'a-1',
    artistName: 'Artista 1',
    artistTeamId: 't-nine',
    artistTeamName: 'Equipe Nine',
    financeTeamId: 't-nine',
    financeTeamName: 'Equipe Nine',
    productionTeamId: 't-nine',
    isFullNineArtist: true,
    isNineSold: true,
    isNineManagedFinance: true,
    ownerPersonId: 'u-ana',
    ownerName: 'Ana',
    clientId: 'c-1',
    clientName: 'Cliente 1',
    venueId: 'v-1',
    venueName: 'Casa 1',
    city: 'São Paulo',
    uf: 'SP',
    title: 'Show ' + overrides.id,
    priceMode: 'INDIVIDUAL',
    showCountInDeal: 1,
    dealTotalCents: 1000000n,
    effectivePhase: 'ACTIVE',
    confirmed: true,
    confirmedEver: true,
    saleDate: '2026-10-10',
    showDate: '2026-11-10',
    canceledDate: null,
    outcomeDate: '2026-10-10',
    grossCents: 1000000n,
    baseCacheCents: 1000000n,
    logisticsBudgetCents: 0n,
    feeDueCents: null,
    feeOpenCents: null,
    feeKnown: false,
    taxDueCents: null,
    taxOpenCents: null,
    taxDeclaredCents: 0n,
    taxConfirmedCents: 0n,
    taxNotLocatedCents: 0n,
    taxExcessCents: 0n,
    commissionEstimatedCents: null,
    commissionDueCents: null,
    commissionOpenCents: null,
    commissionCreditorPersonId: null,
    commissionCreditorName: null,
    costsKnown: true,
    expensesDueCents: 0n,
    careerKnown: true,
    sharesProvisionalCents: 0n,
    closedDate: null,
    closedVersion: null,
    closedReviewOpen: false,
    closedSharesCents: null,
    closedCareerRows: [],
    closedDocumentId: null,
    resultCents: null,
    coveredTotalCents: 0n,
    pendingInboundTransferCents: 0n,
    pendingOutboundTransferCents: 0n,
    canOpenCommercial: true,
    canOpenProduction: true,
    canOpenFinance: true,
    ...overrides,
  };
}

function makeDeal(id: string, shows: ReportShowInput[], overrides: Partial<ReportDealInput> = {}): ReportDealInput {
  const first = shows[0];
  return {
    id,
    teamId: first.dealTeamId,
    teamName: first.dealTeamName,
    commercialOrigin: first.isNineSold ? 'NINE' : 'EXTERNAL_TEAM',
    ownerPersonId: first.ownerPersonId,
    ownerName: first.ownerName,
    createdByPersonId: first.ownerPersonId,
    clientId: first.clientId,
    clientName: first.clientName,
    priceMode: first.priceMode,
    dealTotalCents: first.dealTotalCents,
    datedInstallmentsTotalCents: 0n,
    allCanceled: shows.every(s => s.effectivePhase === 'CANCELED'),
    hasAnyConfirmed: shows.some(s => s.confirmedEver),
    saleDate: first.saleDate,
    shows,
    ...overrides,
  };
}

function emptyDataset(partial: Partial<ReportDataset> = {}): ReportDataset {
  return {
    deals: [],
    shows: [],
    receipts: [],
    installments: [],
    transfers: [],
    obligationPayments: [],
    teamFeeEntries: [],
    costPayments: [],
    costOpen: [],
    rankingSellerFacts: [],
    ownCommissions: [],
    canViewAllCommissions: true,
    canViewNineOwnSummary: true,
    ...partial,
  };
}

test('S60 · 300k acompanhado / 270k vendido Nine / 180k full / 90k intermediação / 30k externo + 12k Fee / 1k taxa', () => {
  const sFull = makeShow({ id: 's1', dealId: 'd1', grossCents: 18000000n, baseCacheCents: 18000000n, dealTotalCents: 18000000n, isFullNineArtist: true, isNineSold: true, isNineManagedFinance: true });
  const sInt = makeShow({ id: 's2', dealId: 'd2', artistId: 'a-ext', artistName: 'Ext 1', artistTeamId: 't-ext', financeTeamId: 't-ext', isFullNineArtist: false, isNineSold: true, isNineManagedFinance: false, grossCents: 9000000n, baseCacheCents: 9000000n, dealTotalCents: 9000000n });
  const sExt = makeShow({ id: 's3', dealId: 'd3', artistId: 'a-ext2', artistName: 'Ext 2', artistTeamId: 't-ext', dealTeamId: 't-ext', financeTeamId: 't-ext', isFullNineArtist: false, isNineSold: false, isNineManagedFinance: false, grossCents: 3000000n, baseCacheCents: 3000000n, dealTotalCents: 3000000n });
  const ds = emptyDataset({
    deals: [makeDeal('d1', [sFull]), makeDeal('d2', [sInt]), makeDeal('d3', [sExt])],
    shows: [sFull, sInt, sExt],
    obligationPayments: [
      { id: 'op1', showId: 's1', showTitle: 'S1', artistId: 'a-1', artistName: 'Artista 1', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'Casa', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, kind: 'FEE', date: '2026-10-20', amountCents: 1200000n, coverageKind: 'NONE', coverageCents: 0n, payeeKey: 'org:nine', payeeName: 'Nine Shows', payeePersonId: null, creditorPersonId: null, creditorName: 'Nine Shows', isOwnFeeSettlement: true },
    ],
    teamFeeEntries: [
      { id: 'tf1', showId: 's2', showTitle: 'S2', artistId: 'a-ext', artistName: 'Ext 1', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'Casa', debtorTeamId: 't-ext', debtorTeamName: 'Ext', kind: 'RECEIPT', status: 'CONFIRMED', amountCents: 100000n, date: '2026-10-22' },
    ],
  });

  const all = buildReportsModel(ds, makeFilters({ scope: 'all' }));
  assert.equal(all.metrics.volume.valueCents, 30000000n);
  assert.equal(all.metrics.sold.valueCents, 27000000n);
  assert.equal(all.metrics.external.valueCents, 3000000n);
  assert.equal(all.nineOwnSummary.feeFullPaidCents, 1200000n);
  assert.equal(all.nineOwnSummary.taxExternalConfirmedCents, 100000n);
  assert.equal(all.metrics.clientReceipts.valueCents, 0n);

  const full = buildReportsModel(ds, makeFilters({ scope: 'full', tab: 'finance', metric: 'taxPaid' }));
  assert.equal(full.metrics.sold.valueCents, 18000000n);
  assert.equal(full.metrics.taxPaid.status, 'na');
  // UX4-Q01: métrica ativa cai automaticamente para primeira aplicável!
  assert.notEqual(full.activeMetricKey, 'taxPaid');
});

test('S61 · venda outubro 30k, previsão futura 10k x3 e caixa real out 10k / dez 20k', () => {
  const s = makeShow({ id: 's1', dealId: 'd1', saleDate: '2026-10-05', showDate: '2026-11-15', grossCents: 3000000n, baseCacheCents: 3000000n, dealTotalCents: 3000000n });
  const ds = emptyDataset({
    deals: [makeDeal('d1', [s], { datedInstallmentsTotalCents: 3000000n })],
    shows: [s],
    installments: [
      { id: 'i1', dealId: 'd1', showId: 's1', showTitle: 'S1', artistId: 'a-1', artistName: 'A1', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'C1', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, dueDate: '2026-10-20', amountCents: 1000000n, allCanceled: false },
      { id: 'i2', dealId: 'd1', showId: 's1', showTitle: 'S1', artistId: 'a-1', artistName: 'A1', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'C1', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, dueDate: '2026-11-20', amountCents: 1000000n, allCanceled: false },
      { id: 'i3', dealId: 'd1', showId: 's1', showTitle: 'S1', artistId: 'a-1', artistName: 'A1', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'C1', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, dueDate: '2026-12-20', amountCents: 1000000n, allCanceled: false },
    ],
    receipts: [
      { id: 'r1', dealId: 'd1', showId: 's1', showTitle: 'S1', artistId: 'a-1', artistName: 'A1', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'C1', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, kind: 'RECEIPT', amountCents: 1000000n, date: '2026-10-20', book: 'INTERNAL', holderTeamId: 't-nine', holderLabel: 'Nine', unattributed: false, unattributedAmountCents: 0n },
      { id: 'r2', dealId: 'd1', showId: 's1', showTitle: 'S1', artistId: 'a-1', artistName: 'A1', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'C1', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, kind: 'RECEIPT', amountCents: 2000000n, date: '2026-12-10', book: 'INTERNAL', holderTeamId: 't-nine', holderLabel: 'Nine', unattributed: false, unattributedAmountCents: 0n },
    ],
  });
  const oct = buildReportsModel(ds, makeFilters({ from: '2026-10-01', to: '2026-10-31', today: '2026-10-15' }));
  assert.equal(oct.metrics.sold.valueCents, 3000000n);
  assert.equal(oct.metrics.plan.valueCents, 1000000n);
  assert.equal(oct.metrics.nineReceipts.valueCents, 1000000n);
  assert.equal(oct.metrics.scheduled.valueCount, 0);

  const dec = buildReportsModel(ds, makeFilters({ from: '2026-12-01', to: '2026-12-31', today: '2026-10-15' }));
  assert.equal(dec.metrics.sold.valueCents, 0n);
  assert.equal(dec.metrics.plan.valueCents, 1000000n, 'UX4-Q04: previsão futura não cortada em today');
  assert.equal(dec.metrics.nineReceipts.valueCents, 2000000n);
});

test('S62 + S63 + S64 · cancelamento/devolução, tickets separados sem rateio e conversão 18/27 = 66,7%', () => {
  const active9 = Array.from({ length: 9 }, (_, i) =>
    makeShow({ id: `ok-${i}`, dealId: `d-ok-${i}`, grossCents: 1000000n, baseCacheCents: 1000000n, dealTotalCents: 1000000n }),
  );
  const canc1 = makeShow({ id: 'c-1', dealId: 'd-c1', effectivePhase: 'CANCELED', saleDate: '2026-10-08', canceledDate: '2026-11-02', grossCents: 1000000n, baseCacheCents: 1000000n, dealTotalCents: 1000000n });
  const ds62 = emptyDataset({
    deals: [...active9.map(s => makeDeal(s.dealId, [s])), makeDeal('d-c1', [canc1])],
    shows: [...active9, canc1],
    receipts: [
      { id: 'sig', dealId: 'd-c1', showId: 'c-1', showTitle: 'C1', artistId: 'a-1', artistName: 'A1', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'C1', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, kind: 'RECEIPT', amountCents: 200000n, date: '2026-10-08', book: 'INTERNAL', holderTeamId: 't-nine', holderLabel: 'Nine', unattributed: false, unattributedAmountCents: 0n },
      { id: 'ref', dealId: 'd-c1', showId: 'c-1', showTitle: 'C1', artistId: 'a-1', artistName: 'A1', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'C1', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, kind: 'REFUND', amountCents: 200000n, date: '2026-11-05', book: 'INTERNAL', holderTeamId: 't-nine', holderLabel: 'Nine', unattributed: false, unattributedAmountCents: 0n },
    ],
  });
  const m62Oct = buildReportsModel(ds62, makeFilters({ from: '2026-10-01', to: '2026-10-31' }));
  assert.equal(m62Oct.metrics.soldOriginal.valueCents, 10000000n);
  assert.equal(m62Oct.metrics.sold.valueCents, 9000000n);
  assert.equal(m62Oct.metrics.cancel.valueCents, 1000000n);
  assert.equal(m62Oct.metrics.nineReceipts.valueCents, 200000n);
  const m62Nov = buildReportsModel(ds62, makeFilters({ from: '2026-11-01', to: '2026-11-30' }));
  assert.equal(m62Nov.metrics.cancelEvents.valueCents, 1000000n);
  assert.equal(m62Nov.metrics.refunds.valueCents, 200000n);

  // S63: Show A (10k), Show B (20k bruto / 10k cachê), pacote global 30k sem divisão
  const sa = makeShow({ id: 'sa', dealId: 'da', grossCents: 1000000n, baseCacheCents: 1000000n, dealTotalCents: 1000000n });
  const sb = makeShow({ id: 'sb', dealId: 'db', grossCents: 2000000n, baseCacheCents: 1000000n, dealTotalCents: 2000000n });
  const sp1 = makeShow({ id: 'sp1', dealId: 'dp', priceMode: 'PACKAGE', showCountInDeal: 2, grossCents: null, baseCacheCents: null, dealTotalCents: 3000000n });
  const sp2 = makeShow({ id: 'sp2', dealId: 'dp', priceMode: 'PACKAGE', showCountInDeal: 2, grossCents: null, baseCacheCents: null, dealTotalCents: 3000000n });
  const m63 = buildReportsModel(emptyDataset({
    deals: [makeDeal('da', [sa]), makeDeal('db', [sb]), makeDeal('dp', [sp1, sp2])],
    shows: [sa, sb, sp1, sp2],
  }), makeFilters());
  assert.equal(m63.metrics.sold.valueCents, 6000000n, 'Pacote 30k somado 1x sem duplicar');
  assert.equal(m63.metrics.count.valueCount, 4);
  assert.equal(m63.metrics.cache.valueCents, 1000000n);
  assert.equal(m63.metrics.cache.knownCount, 2);
  assert.equal(m63.metrics.cache.status, 'partial');
  assert.equal(m63.metrics.bruto.valueCents, 1500000n);
  assert.equal(m63.metrics.bruto.knownCount, 2);

  // S64: 18 confirmadas (incluindo cancelada pós-confirmação) / 9 perdidas / 3 abertas
  const conf18 = Array.from({ length: 18 }, (_, i) =>
    makeShow({ id: `cf-${i}`, dealId: `dc-${i}`, confirmedEver: true, effectivePhase: i === 0 ? 'CANCELED' : 'ACTIVE', saleDate: '2026-10-12' }),
  );
  const lost9 = Array.from({ length: 9 }, (_, i) =>
    makeShow({ id: `ls-${i}`, dealId: `dl-${i}`, confirmed: false, confirmedEver: false, effectivePhase: 'EXPIRED', saleDate: null, outcomeDate: '2026-10-14' }),
  );
  const open3 = Array.from({ length: 3 }, (_, i) =>
    makeShow({ id: `op-${i}`, dealId: `do-${i}`, confirmed: false, confirmedEver: false, effectivePhase: 'ACTIVE', saleDate: null, outcomeDate: null }),
  );
  const m64 = buildReportsModel(emptyDataset({
    shows: [...conf18, ...lost9, ...open3],
  }), makeFilters());
  assert.equal(m64.metrics.conversion.valuePercentUnits, 667n);
  assert.equal(formatTenthsPercent(m64.metrics.conversion.valuePercentUnits), '66,7%');
  assert.equal(m64.metrics.openNegotiations.valueCount, 3);

  const mZero = buildReportsModel(emptyDataset(), makeFilters());
  assert.equal(mZero.metrics.conversion.status, 'unknown');
  assert.equal(formatMetricValue(mZero.metrics.conversion), 'Sem base');
});

test('V55 ranking por cachê, ordem invariante, beneficiários homônimos, CSV escape e BigInt', () => {
  const ds = emptyDataset({
    rankingSellerFacts: [
      { sellerPersonId: 'u-bia', sellerName: 'Bia', scopeKind: 'full', teamId: 't-nine', saleDate: '2026-10-10', uf: 'SP', city: 'SP', venueId: 'v-1', artistId: 'a-1', artistName: 'Sol', cacheCents: 1200000n, grossCents: 1300000n },
      { sellerPersonId: 'u-ana', sellerName: 'Ana', scopeKind: 'full', teamId: 't-nine', saleDate: '2026-10-11', uf: 'SP', city: 'SP', venueId: 'v-1', artistId: 'a-1', artistName: 'Sol', cacheCents: 900000n, grossCents: 2000000n },
    ],
    costPayments: [
      { id: 'p1', showId: 's1', showTitle: 'S1', artistId: 'a-1', artistName: 'Sol', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'Casa', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, description: 'Luz', nature: 'Despesa', date: '2026-10-15', amountCents: 100000n, payeeKey: 'person:1', payeeName: 'João Silva', payeePersonId: '1', divergent: false },
      { id: 'p2', showId: 's1', showTitle: 'S1', artistId: 'a-1', artistName: 'Sol', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'SP', venueId: 'v-1', venueName: 'Casa', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, description: 'Som', nature: 'Despesa', date: '2026-10-16', amountCents: 200000n, payeeKey: 'person:2', payeeName: 'João Silva', payeePersonId: '2', divergent: false },
    ],
  });
  const mCache = buildReportsModel(ds, makeFilters({ rankMetric: 'cache' }));
  assert.equal(mCache.rankingSellers[0].sellerName, 'Bia', 'V55: ranking padrão ordena por cachê (12k > 9k), não bruto (13k < 20k)');
  const mGross = buildReportsModel(ds, makeFilters({ rankMetric: 'gross' }));
  assert.equal(mGross.rankingSellers[0].sellerName, 'Ana');
  assert.equal(mCache.beneficiaries.length, 2, 'M29: homônimos com IDs distintos não são mesclados');

  // Invariância de ordem
  const shuffled = emptyDataset({
    ...ds,
    rankingSellerFacts: [...ds.rankingSellerFacts].reverse(),
    costPayments: [...ds.costPayments].reverse(),
  });
  const mShuf = buildReportsModel(shuffled, makeFilters({ rankMetric: 'cache' }));
  assert.deepEqual(mShuf.rankingSellers.map(r => r.cacheCents), mCache.rankingSellers.map(r => r.cacheCents));

  // CSV formula injection escape
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+1+1'), "'+1+1");
  assert.equal(escapeCsvCell('-100'), "'-100");
  assert.equal(escapeCsvCell('@evil'), "'@evil");
  const csv = buildCsvDocument(['Nome', 'Valor'], [['=CMD()', 'R$ 100,00']]);
  assert(csv.startsWith('\uFEFFNome;Valor\r\n\'=CMD();"R$ 100,00"\r\n'));

  // Precisão BigInt acima de Number.MAX_SAFE_INTEGER
  assert.equal(roundDivHalfUp(9007199254740993n * 3n, 3n), 9007199254740993n);
  assert.equal(percentTenthsHalfUp(18n, 27n), 667n);
});

test('Escala sintética isolada · 1.200 apresentações reconciliadas em centavos BigInt', () => {
  const shows: ReportShowInput[] = [];
  const deals: ReportDealInput[] = [];
  let expectedSum = 0n;
  for (let i = 0; i < 1200; i++) {
    const month = String((i % 12) + 1).padStart(2, '0');
    const day = String((i % 28) + 1).padStart(2, '0');
    const amt = BigInt(500000 + (i % 7) * 100000 + (i % 13));
    const canceled = i % 20 === 0;
    const s = makeShow({
      id: `sc-${i}`,
      dealId: `dc-${i}`,
      artistId: `art-${i % 10}`,
      artistName: `Artista ${i % 10}`,
      ownerPersonId: `sel-${i % 8}`,
      ownerName: `Vendedor ${i % 8}`,
      uf: ['SP', 'RJ', 'MG', 'BA'][i % 4],
      city: `Cidade ${i % 12}`,
      saleDate: `2026-${month}-${day}`,
      effectivePhase: canceled ? 'CANCELED' : 'ACTIVE',
      grossCents: amt,
      baseCacheCents: amt,
      dealTotalCents: amt,
    });
    shows.push(s);
    deals.push(makeDeal(s.dealId, [s]));
    if (!canceled) expectedSum += amt;
  }
  const t0 = performance.now();
  const model = buildReportsModel(emptyDataset({ deals, shows }), makeFilters({ period: 'year', from: null, to: null }));
  const elapsedMs = performance.now() - t0;
  assert.equal(model.metrics.sold.valueCents, expectedSum, 'Soma exata em centavos para 1.200 apresentações');
  assert.equal(model.metrics.count.valueCount, 1140);
  assert.equal(model.metrics.cancel.entries.length, 60);
  console.log(`Escala sintética Relatórios: 1.200 apresentações processadas em ${elapsedMs.toFixed(1)} ms (ambiente local, não certificação de carga).`);
});

test('E0 (E74-R01/R02) · paridade ADV17 retenção 1500 (2000-500), fatias 600/400 e ordem invariante', async () => {
  const { computeShowFinancePosition, computeTeamFeeSummary, resolveShowReceiptAndTransferInputs } = await import('../src/domain/finance');

  // 1) Retenção 1500 (2000 recebido - 500 devolvido) em Show cancelado não pode ser tratada como devolução integral!
  const retentionFacts = resolveShowReceiptAndTransferInputs({
    showId: 's-ret',
    dealShowIds: ['s-ret'],
    showFinanceTeams: new Map([['s-ret', 't-nine']]),
    receiptInputs: [
      { id: 'r1', kind: 'RECEIPT', signalEvidenceId: null, installmentId: null, amountCents: 200000n, receivedAt: '2026-12-01', book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderName: 'Nine', holderTeamId: 't-nine', originShowId: 's-ret', splitGroupId: null, note: null, voided: false, attributions: null },
      { id: 'r2', kind: 'REFUND', signalEvidenceId: null, installmentId: null, amountCents: 50000n, receivedAt: '2026-12-02', book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderName: 'Nine', holderTeamId: 't-nine', originShowId: 's-ret', splitGroupId: null, note: null, voided: false, attributions: null },
    ],
    signals: [],
    activeTransfers: [],
    operatingTeamId: 't-nine',
    nineTeamId: 't-nine',
    effectiveScope: 'INTERNAL',
    payerIsNineOrg: true,
    payerPersonId: null,
  });
  const baseInput = {
    showId: 's-ret',
    phase: 'CANCELED' as const,
    confirmed: true,
    grossCents: 1000000n,
    commercialComposition: 'FEE' as const,
    commercialFeeCents: null,
    commercialLogisticsCents: null,
    careerRule: null,
    careerPayeeMeta: new Map(),
    costs: [{ id: 'c1', name: 'Custo real', kind: 'EXPENSE' as const, amountCents: 20000n, funding: 'DUE' as const, costCategory: 'UNCLASSIFIED' as const, hasPayee: true, removed: false, payments: [] }],
    obligationPayments: [],
    teamFeeSummary: computeTeamFeeSummary(null, null, [], false),
    operatingTeamId: 't-nine',
    isNineContext: true,
    ...retentionFacts,
  };
  const posPending = computeShowFinancePosition({
    ...baseInput,
    terms: {
      scope: 'INTERNAL', payerIsNineOrg: true, payerPersonId: null, payerName: 'Nine',
      holderIsNineOrg: true, holderPersonId: null, holderName: 'Nine',
      feeUnits: 1000n, feeIsNineOrg: true, feePersonId: null, feeCreditorName: 'Nine', feeCreditorDestination: null, feeCreditorDestinationType: null, feeSpecific: false,
      commissionUnits: 500n, commissionPersonId: 'u-ana', commissionCreditorName: 'Ana', commissionCreditorDestination: null, commissionCreditorDestinationType: null, commissionSpecific: false,
      compositionMode: 'FEE', baseFeeCents: null, logisticsBudgetCents: null,
      canceledTermsConfirmed: false, canceledFeeCents: null, canceledCommissionCents: null,
    },
  });
  assert.equal(posPending.isCanceledFullyRefunded, false, 'Retenção de 1500 nunca é devolução integral');
  assert.equal(posPending.canceledNeedsResolution, true);
  assert.equal(posPending.baseFeeCents, 150000n);
  assert.equal(posPending.resultCents, 130000n, '1500 retido - 200 custo = 1300 provisório');

  const posResolved = computeShowFinancePosition({
    ...baseInput,
    terms: {
      scope: 'INTERNAL', payerIsNineOrg: true, payerPersonId: null, payerName: 'Nine',
      holderIsNineOrg: true, holderPersonId: null, holderName: 'Nine',
      feeUnits: 1000n, feeIsNineOrg: true, feePersonId: null, feeCreditorName: 'Nine', feeCreditorDestination: null, feeCreditorDestinationType: null, feeSpecific: false,
      commissionUnits: 500n, commissionPersonId: 'u-ana', commissionCreditorName: 'Ana', commissionCreditorDestination: null, commissionCreditorDestinationType: null, commissionSpecific: false,
      compositionMode: 'FEE', baseFeeCents: null, logisticsBudgetCents: null,
      canceledTermsConfirmed: true, canceledFeeCents: 15000n, canceledCommissionCents: 10000n,
    },
  });
  assert.equal(posResolved.canceledNeedsResolution, false);
  assert.equal(posResolved.feeCents, 15000n);
  assert.equal(posResolved.commissionCents, 10000n);
  assert.equal(posResolved.resultCents, 105000n, '1500 - 200 - 150 - 100 = 1050 exato');

  // 2) E74-R02: fatias explícitas 600/400 + parcela global sem imputar ao 1º Show + invariância de ordem
  const sA = makeShow({ id: 's-a', dealId: 'd-pkg', artistId: 'art-a', artistName: 'Artista A', uf: 'SP', city: 'São Paulo', grossCents: null, baseCacheCents: null, dealTotalCents: 1000000n, priceMode: 'PACKAGE', showCountInDeal: 2 });
  const sB = makeShow({ id: 's-b', dealId: 'd-pkg', artistId: 'art-b', artistName: 'Artista B', uf: 'RJ', city: 'Rio', grossCents: null, baseCacheCents: null, dealTotalCents: 1000000n, priceMode: 'PACKAGE', showCountInDeal: 2 });
  const deal = makeDeal('d-pkg', [sA, sB], { priceMode: 'PACKAGE', dealTotalCents: 1000000n, datedInstallmentsTotalCents: 500000n });
  const recA = { id: 'rec:s:s-a', dealId: 'd-pkg', showId: 's-a', showTitle: 'Show A', artistId: 'art-a', artistName: 'Artista A', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'SP', city: 'São Paulo', venueId: 'v-1', venueName: 'Casa 1', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, kind: 'RECEIPT' as const, amountCents: 60000n, date: '2026-10-12', book: 'INTERNAL' as const, holderTeamId: 't-nine', holderLabel: 'Nine', unattributed: false, unattributedAmountCents: 0n };
  const recB = { id: 'rec:s:s-b', dealId: 'd-pkg', showId: 's-b', showTitle: 'Show B', artistId: 'art-b', artistName: 'Artista B', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: 'RJ', city: 'Rio', venueId: 'v-1', venueName: 'Casa 1', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, kind: 'RECEIPT' as const, amountCents: 40000n, date: '2026-10-12', book: 'INTERNAL' as const, holderTeamId: 't-nine', holderLabel: 'Nine', unattributed: false, unattributedAmountCents: 0n };
  const instGlobal = { id: 'inst-1', dealId: 'd-pkg', showId: null, showTitle: 'Cliente 1', artistId: null, artistName: 'Pacote (2 apresentações)', ownerPersonId: 'u-ana', ownerName: 'Ana', uf: '', city: '', venueId: null, venueName: 'Pacote (previsão global)', teamId: 't-nine', teamName: 'Nine', isFullNineArtist: true, isNineSold: true, dueDate: '2026-10-25', amountCents: 500000n, allCanceled: false };

  const dsFwd = emptyDataset({ deals: [deal], shows: [sA, sB], receipts: [recA, recB], installments: [instGlobal] });
  const dsRev = emptyDataset({ deals: [deal], shows: [sB, sA], receipts: [recB, recA], installments: [instGlobal] });
  const allFwd = buildReportsModel(dsFwd, makeFilters());
  const allRev = buildReportsModel(dsRev, makeFilters());
  assert.equal(allFwd.metrics.clientReceipts.valueCents, 100000n);
  assert.equal(allRev.metrics.clientReceipts.valueCents, 100000n);
  assert.equal(allFwd.metrics.plan.valueCents, 500000n);
  assert.equal(allFwd.metrics.unknownPlan.valueCents, 500000n);

  const onlyA = buildReportsModel(dsFwd, makeFilters({ artistId: 'art-a' }));
  const onlyB = buildReportsModel(dsRev, makeFilters({ artistId: 'art-b' }));
  assert.equal(onlyA.metrics.clientReceipts.valueCents, 60000n, 'Filtro A mostra só fatia 600');
  assert.equal(onlyB.metrics.clientReceipts.valueCents, 40000n, 'Filtro B mostra só fatia 400');
  assert.equal(onlyA.metrics.plan.valueCents, 0n, 'Parcela global não imputada ao Artista A');
  assert.equal(onlyA.metrics.unknownPlan.valueCents, 0n, 'Saldo global sem data não imputado ao Artista A');
});

test('G71-02 · mesma base de cachê no ranking e no ticket sem imputar logística ou global', () => {
  const show = { pricingComposition: 'GLOBAL', feeCents: null };
  assert.equal(reportCache(show, 150000n), null);
  assert.equal(reportCache({ ...show, pricingComposition: 'CLIENT_LOGISTICS' }, 150000n), 150000n);
  assert.equal(reportCache(show, 150000n, { compositionMode: 'BREAKDOWN', baseFeeCents: 105000n }), 105000n);
  assert.equal(reportCache(show, 150000n, { compositionMode: 'CLIENT_LOGISTICS', baseFeeCents: null }), 150000n);
  assert.equal(reportCache({ ...show, feeCents: 70000n }, 150000n), 70000n);
});

test('H94-08 · catálogo geográfico offline (27 UFs, municípios, CEP sintético) e filtro sem acento em Relatórios', () => {
  assert.equal(BRAZIL_STATES.length, 27);
  assert.equal(isBrazilCountry('Brasil'), true);
  assert.equal(isBrazilCountry('Portugal'), false);
  assert.equal(resolveBrazilUfCode('sao paulo'), 'SP');
  assert.equal(resolveBrazilUfCode('mg'), 'MG');
  assert.equal(formatBrazilCep('01310100'), '01310-100');
  assert.ok(getCitiesForBrazilUf('MG').includes('Belo Horizonte'));
  assert.ok(getCitiesForBrazilUf('BA').includes('Costa Clara'));
  const cep = lookupSyntheticCep('01310-100');
  assert.equal(cep?.city, 'São Paulo');
  assert.equal(cep?.region, 'SP');
  assert.equal(lookupSyntheticCep('99999-999'), null);

  const spShow = makeShow({ id: 's-sp', dealId: 'd-sp', city: 'São Paulo', uf: 'SP', grossCents: 500000n, baseCacheCents: 500000n, dealTotalCents: 500000n });
  const ds = emptyDataset({ deals: [makeDeal('d-sp', [spShow])], shows: [spShow] });
  const res = buildReportsModel(ds, makeFilters({ city: 'sao paulo', uf: 'sp' }));
  assert.equal(res.metrics.sold.valueCents, 500000n);
});

test('V97 R06 · identidade geográfica canônica: homônimos distintos, acentos unificados e exterior preservado', () => {
  // Homônimos Santa Maria/RS vs Santa Maria/RN nunca se fundem
  assert.notEqual(canonicalCityKey('Santa Maria', 'RS', 'Brasil'), canonicalCityKey('Santa Maria', 'RN', 'Brasil'));
  assert.equal(canonicalCityKey('São Paulo', 'SP', 'Brasil'), canonicalCityKey('sao paulo', 'São Paulo', 'Brasil'));
  assert.equal(formatCityLabel('Santa Maria', 'RS', 'Brasil'), 'Santa Maria/RS');
  assert.equal(formatCityLabel('Santa Maria', 'RN', 'Brasil'), 'Santa Maria/RN');
  assert.equal(formatCityLabel('Lisboa', 'Lisboa', 'Portugal'), 'Lisboa, Lisboa, Portugal');
  assert.equal(matchesCityFilter({ city: 'Santa Maria', region: 'RS', country: 'Brasil' }, 'Santa Maria/RS'), true);
  assert.equal(matchesCityFilter({ city: 'Santa Maria', region: 'RN', country: 'Brasil' }, 'Santa Maria/RS'), false);

  const smRs = makeShow({ id: 's-sm-rs', dealId: 'd-sm-rs', city: 'Santa Maria', uf: 'RS', country: 'Brasil', grossCents: 300000n, baseCacheCents: 300000n, dealTotalCents: 300000n });
  const smRn = makeShow({ id: 's-sm-rn', dealId: 'd-sm-rn', city: 'Santa Maria', uf: 'RN', country: 'Brasil', grossCents: 400000n, baseCacheCents: 400000n, dealTotalCents: 400000n });
  const sp1 = makeShow({ id: 's-sp1', dealId: 'd-sp1', city: 'sao paulo', uf: 'SP', country: 'Brasil', grossCents: 100000n, baseCacheCents: 100000n, dealTotalCents: 100000n });
  const sp2 = makeShow({ id: 's-sp2', dealId: 'd-sp2', city: 'São Paulo', uf: 'SP', country: 'Brasil', grossCents: 200000n, baseCacheCents: 200000n, dealTotalCents: 200000n });
  const lisboa = makeShow({ id: 's-pt', dealId: 'd-pt', city: 'Lisboa', uf: 'Lisboa', country: 'Portugal', grossCents: 500000n, baseCacheCents: 500000n, dealTotalCents: 500000n });

  const ds = emptyDataset({
    deals: [
      makeDeal('d-sm-rs', [smRs]),
      makeDeal('d-sm-rn', [smRn]),
      makeDeal('d-sp1', [sp1]),
      makeDeal('d-sp2', [sp2]),
      makeDeal('d-pt', [lisboa]),
    ],
    shows: [smRs, smRn, sp1, sp2, lisboa],
  });

  // Distribuição por cidade mantém homônimos separados, unifica variantes de acento e inclui exterior
  const grouped = buildReportsModel(ds, makeFilters({ groupBy: 'city', metric: 'sold' }));
  assert.equal(grouped.distribution.length, 4, 'Deve haver 4 cidades canônicas (Santa Maria/RS, Santa Maria/RN, São Paulo/SP, Lisboa)');
  const byLabel = new Map(grouped.distribution.map(d => [d.label, d.valueCents]));
  assert.equal(byLabel.get('Santa Maria/RS'), 300000n);
  assert.equal(byLabel.get('Santa Maria/RN'), 400000n);
  assert.equal(byLabel.get('São Paulo/SP'), 300000n, 'sao paulo + São Paulo consolidam sob São Paulo/SP');
  assert.equal(byLabel.get('Lisboa, Lisboa, Portugal'), 500000n);

  // Opções de filtro de cidade expõem homônimos disambiguados
  assert.ok(grouped.filterOptions.cities.includes('Santa Maria/RS'));
  assert.ok(grouped.filterOptions.cities.includes('Santa Maria/RN'));
  assert.ok(grouped.filterOptions.cities.includes('São Paulo/SP'));
  assert.ok(grouped.filterOptions.cities.includes('Lisboa, Lisboa, Portugal'));

  // Filtrar por Santa Maria/RS retorna APENAS R$ 3.000,00 (jamais soma Santa Maria/RN)
  const onlyRs = buildReportsModel(ds, makeFilters({ city: 'Santa Maria/RS' }));
  assert.equal(onlyRs.metrics.sold.valueCents, 300000n);
});
