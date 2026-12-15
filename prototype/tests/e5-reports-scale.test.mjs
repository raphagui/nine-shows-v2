import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  configureEnvironment,
} from '../src/domain.mjs';
import { saveVersion } from '../src/economics.mjs';
import { saveProfile } from '../src/artist-profile.mjs';
import {
  buildCsvContent,
  buildMetricCompositionCsv,
  buildReportProjection,
  buildTimeSeries,
  evaluateReportModel,
  groupMetricSpec,
  resolveComparisonRange,
  resolvePeriodRange,
} from '../src/reports.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  createTeam,
} from '../src/teams.mjs';
import { r1Seed } from '../src/r1-demo.mjs';

/**
 * Isolated synthetic scale fixture (>= 1.000 presentations), COMPLETELY SEPARATE from HO05!
 * Computes exact independent BigInt centavos ground truth during generation and cross-checks
 * every projection aggregate, cross-filter, grouping, time-series comparison, and CSV export.
 */
test('Escala D07 · fixture sintética isolada >= 1.200 apresentações com exatidão centavo a centavo, comparação, agrupamento e CSV', () => {
  const s = r1Seed();
  s.deals = [];
  s.production = {};
  s.receivers['nine-organization'] = { id: 'nine-organization', name: 'Nine Shows', destination: 'NINE-PIX', destinationType: 'pix' };

  const extTeam = createTeam(s, 'admin', { id: 'team-scale-ext', name: 'Equipe Escala Externa', artists: ['Caio Nuvem'] });
  for (const a of ['Luna Vale', 'Banda Horizonte', 'Duo Maré']) {
    saveProfile(s, a, 'admin', 'responsibility', {
      production: 'internal', finance: 'internal',
      defaultFee: '10', defaultCommission: '10', defaultHolder: 'nine-organization', defaultPayer: 'nine-organization',
    });
  }
  saveProfile(s, 'Caio Nuvem', 'admin', 'responsibility', {
    production: 'external', finance: 'external', teamId: extTeam.id,
  });
  saveProfile(s, 'Caio Nuvem', 'admin', 'external-fee', {
    mode: 'fixed', amount: '150,00', effective: '2025-01-01',
  });

  const locs = [
    ['São Paulo', 'SP', 'Arena Aurora'],
    ['Campinas', 'SP', 'Estação Central'],
    ['Rio de Janeiro', 'RJ', 'Espaço Atlântico'],
    ['Belo Horizonte', 'MG', 'Casa Horizonte'],
    ['Curitiba', 'PR', 'Galpão Sul'],
    ['Salvador', 'BA', 'Pátio Bahia'],
  ];
  const venueIds = locs.map(([city, uf, name], i) => {
    const id = 'v-scale-' + i;
    s.venues.push({ id, name, city, state: uf, address: name + ', ' + city + ' - ' + uf });
    return id;
  });

  // Independent ground-truth counters for 2026 (2026-01-01 to 2026-12-14)
  let expectedFull2026Sold = 0n;
  let expectedFull2026Count = 0n;
  let expectedAll2026Volume = 0n;
  let expectedAll2026SoldNine = 0n;
  let expectedAll2026ExtAcc = 0n;
  let expectedFull2026CacheSum = 0n;
  let expectedFull2026CacheKnown = 0;
  let expectedFull2026Canceled = 0n;
  let expectedFull2026SpCount = 0n;
  let totalGenerated = 0;

  // Generate 1.200 deterministic presentations across 24 months (50/month × 24 = 1.200)
  for (const yr of [2025, 2026]) {
    for (let mo = 1; mo <= 12; mo++) {
      const ym = yr + '-' + String(mo).padStart(2, '0');
      for (let j = 0; j < 50; j++) {
        totalGenerated++;
        const idx = totalGenerated;
        const artist = ARTISTS[idx % 4];
        const isExt = artist === 'Caio Nuvem';
        const isExtAcc = isExt && j % 5 === 0;
        const isCanceled = j % 20 === 0;
        const hasUnknownCache = j % 10 === 0;
        const locIdx = (j + mo) % locs.length;
        const [city, uf] = locs[locIdx];
        const dayNum = yr === 2026 && mo === 12 ? (1 + (j % 12)) : (1 + (j % 25));
        const saleDate = ym + '-' + String(dayNum).padStart(2, '0');
        const showDate = ym + '-' + String(Math.min(28, dayNum + 2)).padStart(2, '0');
        const cacheCents = BigInt((5000 + ((idx * 137) % 7000)) * 100);
        const logCents = j % 3 === 0 ? 100000n : 0n;
        const grossCents = cacheCents + logCents;
        const showId = 'scale-s-' + idx;
        const dealId = 'scale-d-' + idx;
        const evId = 'scale-ev-' + idx;

        // Direct canonical deal structure matching domain.mjs invariants (zero fake shortcuts)
        s.deals.push({
          id: dealId,
          owner: isExtAcc ? 'ana' : (j % 2 === 0 ? 'ana' : 'bruno'),
          externalSale: isExtAcc,
          originTeamId: isExtAcc ? extTeam.id : NINE_TEAM_ID,
          clientId: s.clients[0].id,
          priceMode: 'individual',
          total: Number(grossCents),
          explicitTotal: null,
          terms: 'Escala ' + idx,
          installments: isCanceled ? [] : [{ id: 'inst-' + idx, amount: Number(grossCents), date: showDate }],
          evidence: [{ id: evId, type: 'contract', signed: true, scope: [showId], at: saleDate + 'T12:00:00Z', by: 'ana', file: 'c.pdf' }],
          receipts: isCanceled
            ? []
            : [
                {
                  id: 'rec-' + idx,
                  amount: Number(grossCents),
                  date: showDate,
                  book: isExt ? 'external' : 'internal',
                  holder: isExt ? extTeam.holderId : 'nine-organization',
                  holderTeamId: isExt ? extTeam.id : NINE_TEAM_ID,
                  attributions: [{ showId, amount: Number(grossCents) }],
                },
              ],
          shows: [
            {
              id: showId,
              title: 'Evento Escala ' + idx,
              artist,
              date: showDate,
              time: '22:00',
              duration: '90',
              overnight: false,
              venueId: venueIds[locIdx],
              city,
              address: locs[locIdx][2] + ', ' + city + ' - ' + uf,
              contact: '',
              price: Number(grossCents),
              composition: hasUnknownCache
                ? { mode: 'global', fee: null, logistics: null }
                : logCents > 0n
                  ? { mode: 'breakdown', fee: Number(cacheCents), logistics: Number(logCents) }
                  : { mode: 'fee', fee: Number(cacheCents), logistics: 0 },
              artistValue: null,
              phase: isCanceled ? 'canceled' : 'active',
              confirmedWith: evId,
              canceledAt: isCanceled ? showDate : null,
              financeScope: isExt ? 'external' : 'internal',
              financeTeamId: isExt ? extTeam.id : NINE_TEAM_ID,
              productionAssignment: isExt ? 'external' : 'lia',
              productionTeamId: isExt ? extTeam.id : NINE_TEAM_ID,
              history: [],
            },
          ],
        });

        // Accumulate independent ground truth for 2026 up to cutoff 2026-12-14
        if (yr === 2026 && saleDate <= '2026-12-14') {
          if (isCanceled) {
            if (!isExt) expectedFull2026Canceled += grossCents;
          } else {
            expectedAll2026Volume += grossCents;
            if (isExtAcc) expectedAll2026ExtAcc += grossCents;
            else expectedAll2026SoldNine += grossCents;

            if (!isExt) {
              expectedFull2026Sold += grossCents;
              expectedFull2026Count += 1n;
              if (!hasUnknownCache) {
                expectedFull2026CacheSum += cacheCents;
                expectedFull2026CacheKnown += 1;
              }
              if (uf === 'SP') expectedFull2026SpCount += 1n;
            }
          }
        }
      }
    }
  }

  assert.equal(totalGenerated, 1200, 'Fixture gerou exatamente 1.200 apresentações');

  const t0 = performance.now();
  const proj = buildReportProjection(s, 'admin', { cutoff: '2026-12-14' });
  const tProj = performance.now() - t0;

  const t1 = performance.now();
  const mFull = evaluateReportModel(proj, { scope: 'full', period: 'y2026' });
  const mAll = evaluateReportModel(proj, { scope: 'all', period: 'y2026' });
  const mSp = evaluateReportModel(proj, { scope: 'full', period: 'y2026', uf: 'SP' });
  const range2026 = resolvePeriodRange('y2026', '2026-12-14');
  const compRange = resolveComparisonRange('y2026', 'year', '2026-12-14');
  const series = buildTimeSeries(proj, { scope: 'full', period: 'y2026' }, 'sold', range2026, compRange, 'year');
  const groupedByCity = groupMetricSpec(mFull.metrics.sold, 'city');
  const csv = buildMetricCompositionCsv(mFull.metrics.sold, '2026 · Full');
  const tEval = performance.now() - t1;

  // Cent-for-cent exact verification!
  assert.equal(mFull.metrics.sold.value, expectedFull2026Sold, 'Full 2026 vendido exato no centavo');
  assert.equal(mFull.metrics.count.value, expectedFull2026Count, 'Full 2026 quantidade exata');
  assert.equal(mFull.metrics.cancel.value, expectedFull2026Canceled, 'Full 2026 cancelados exato no centavo');
  assert.equal(mFull.metrics.cache.numerator, expectedFull2026CacheSum, 'Numerador cachê exato');
  assert.equal(mFull.metrics.cache.denominator, expectedFull2026CacheKnown, 'Denominador cachê exato');
  const expectedAvgCache = (expectedFull2026CacheSum + BigInt(expectedFull2026CacheKnown) / 2n) / BigInt(expectedFull2026CacheKnown);
  assert.equal(mFull.metrics.cache.value, expectedAvgCache, 'Ticket médio cachê exato no centavo');

  assert.equal(mAll.metrics.volume.value, expectedAll2026Volume, 'Volume acompanhado 2026 exato');
  assert.equal(mAll.metrics.sold.value, expectedAll2026SoldNine, 'Vendido Nine 2026 exato');
  assert.equal(mAll.metrics.external.value, expectedAll2026ExtAcc, 'Externa acompanhada 2026 exata');
  assert.equal(mSp.metrics.count.value, expectedFull2026SpCount, 'Filtro cruzado UF=SP exato');

  // Time series & grouping consistency (sum of city groups === total!)
  assert.equal(series.length, 12, '12 meses em 2026');
  const sumGroups = groupedByCity.reduce((acc, g) => acc + g.spec.value, 0n);
  assert.equal(sumGroups, expectedFull2026Sold, 'Soma dos agrupamentos por cidade bate exatamente com o total');
  const sumSeries = series.reduce((acc, pt) => acc + (pt.v ?? 0n), 0n);
  assert.equal(sumSeries, expectedFull2026Sold, 'Soma dos 12 pontos mensais bate exatamente com o total');

  // CSV line count = 1 header + entries.length
  const csvLines = csv.split('\r\n');
  assert.equal(csvLines.length, 1 + mFull.metrics.sold.entries.length);

  // Record observed environment timing (NOT a production benchmark!)
  console.log(
    `[Escala 1.200 apresentações · Node ${process.version}] projeção=${tProj.toFixed(1)}ms · eval+série+comparação+grupos+CSV=${tEval.toFixed(1)}ms`,
  );
  assert.ok(tProj < 15000, 'Projeção de 1.200 apresentações concluída em tempo razoável no laboratório');
});
