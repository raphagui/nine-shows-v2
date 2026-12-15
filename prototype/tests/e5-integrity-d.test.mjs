import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARTISTS,
  DEMO_DAY,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  configureEnvironment,
  createClient,
} from '../src/domain.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import { artistPdf } from '../src/artist-pdf.mjs';
import { deliver, productionRecord, saveEntry, savePayment } from '../src/production.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { beginReview, position, recordRights, statement } from '../src/settlement.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  updatePersonAccess,
} from '../src/teams.mjs';
import {
  buildMetricCompositionCsv,
  buildReportProjection,
  computeComparisonDelta,
  evaluateReportModel,
  groupMetricSpec,
  recomputeSpecFromEntries,
  resolveActiveMetricKey,
  sanitizeCsvCell,
  tabMetricKeys,
} from '../src/reports.mjs';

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

function decodePdfAsciiText(bytes) {
  const ascii = Buffer.from(bytes).toString('latin1');
  const winAnsiRev = { 128: '€', 133: '…', 146: '’', 147: '“', 148: '”', 150: '–', 151: '—' };
  const ops = [...ascii.matchAll(/BT\s+\/[BR]\s+[\d.]+\s+Tf[\s\S]*?Tm\s+\(((?:\\.|[^\\)])*)\)\s+Tj\s+ET/g)];
  return ops
    .map(([, raw]) => {
      let out = '';
      for (let i = 0; i < raw.length; i++) {
        if (raw[i] === '\\' && i + 1 < raw.length) {
          const next = raw[i + 1];
          if (/[0-7]/.test(next)) {
            const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)[0];
            const code = parseInt(oct, 8);
            out += winAnsiRev[code] ?? String.fromCodePoint(code);
            i += oct.length;
          } else {
            out += next;
            i += 1;
          }
        } else {
          out += raw[i];
        }
      }
      return out;
    })
    .join(' ')
    .replace(/\s+/g, ' ');
}

test('Checkpoint D · PDF v1 permanece idêntico byte a byte durante revisão pós-fechamento aberta, preserva privacidade e só gera v2 após novo fechamento', () => {
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    updatePersonAccess(state, 'admin', 'artist-aimi', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['DJ Aimi'],
    });
    updatePersonAccess(state, 'admin', 'artist-jhow', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['Jhow'],
    });
    const aimiActor = actorWithContext('artist-aimi', NINE_TEAM_ID);
    const jhowActor = actorWithContext('artist-jhow', NINE_TEAM_ID);

    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'PDF v1 congelado em revisão',
      shows: [
        {
          ...blankShow(),
          id: 'd-pdf-v1',
          artist: 'DJ Aimi',
          title: 'Show PDF Imutável',
          date: '2026-12-10',
          pricingMode: 'fee',
          fee: '10000,00',
        },
      ],
    });
    addEvidence(state, deal, adminNine, { type: 'contract', file: 'd-pdf.pdf', signed: true, scope: ['d-pdf-v1'] });
    saveReceipt(state, 'd-pdf-v1', adminNine, {
      amount: '10000,00',
      date: '2026-11-20',
      book: 'internal',
      holder: 'nine-organization',
    });
    deliver(state, 'd-pdf-v1', adminNine);
    for (const line of position(state, 'd-pdf-v1', { viewTeamId: NINE_TEAM_ID }).rows.map((r) => r.line)) {
      const p = position(state, 'd-pdf-v1', { viewTeamId: NINE_TEAM_ID });
      const row = p.rows.find((r) => r.line === line);
      const q = row ? agreedQuote(p, row) : null;
      if (q) payAgreed(state, 'd-pdf-v1', adminNine, { line, quote: q, date: '2026-11-21' });
    }
    const snapV1 = closeAgreed(state, 'd-pdf-v1', adminNine);
    // Controle negativo de acesso ao PDF: artista alheio (Jhow) é bloqueado!
    assert.throws(() => statement(state, 'd-pdf-v1', jhowActor, 1), /fora do seu escopo/i);

    const docV1Before = statement(state, 'd-pdf-v1', aimiActor, 1);
    const pdfV1Before = artistPdf(docV1Before);
    const txtV1Before = decodePdfAsciiText(pdfV1Before);

    const rawV1Before = Buffer.from(pdfV1Before).toString('latin1');
    assert.match(rawV1Before, /^%PDF-1\.4\b/);
    assert.match(rawV1Before, /startxref\s+\d+\s+%%EOF/);
    assert.match(txtV1Before, /DJ Aimi/);
    assert.match(txtV1Before, /Show PDF Imutável/);
    assert.match(txtV1Before, /Fechamento v1/);
    assert.doesNotMatch(txtV1Before, /PIX-SECRETO|Samyr|Nine Shows PIX/i);

    // Abrir revisão, adicionar despesa sigilosa de R$ 700 e constituir novos direitos SEM fechar v2
    beginReview(state, 'd-pdf-v1', adminNine, 'Revisão auditada D');
    saveEntry(state, 'd-pdf-v1', adminNine, 'financeiro', {
      requestId: 'd-pdf-rev-cost',
      kind: 'expense',
      description: 'Despesa tardia revisão D',
      amount: '700,00',
      receiverIdQuery: 'Fornecedor Privado D',
      costDestination: 'PIX-SECRETO-REV-700',
      costDestinationType: 'pix',
    });
    recordRights(state, 'd-pdf-v1', adminNine, { reagreed: true, reason: 'Recálculo em revisão antes de v2' });

    // v1 permanece 100% idêntico byte a byte; closeAgreed bloqueado enquanto pendente; v2 ainda não existe!
    const docV1During = statement(state, 'd-pdf-v1', aimiActor, 1);
    const pdfV1During = artistPdf(docV1During);
    assert.deepEqual(pdfV1During, pdfV1Before, 'PDF v1 não muda um único byte durante revisão aberta');
    assert.equal(BigInt(docV1During.result), BigInt(snapV1.result));
    assert.throws(() => closeAgreed(state, 'd-pdf-v1', adminNine), /insuficiente|Conferir/i, 'v2 não fecha com divergência pendente');
    assert.throws(() => statement(state, 'd-pdf-v1', aimiActor, 2), /escopo|Fechamento|versão/i, 'Versão v2 não existe antes de novo fechamento');

    // Regularizar a revisão (correção legítima da despesa para R$ 0,00 sem apagar histórico) e concluir fechamento v2 -> v1 segue preservado e v2 nasce!
    saveEntry(state, 'd-pdf-v1', adminNine, 'financeiro', {
      id: 'd-pdf-rev-cost',
      kind: 'expense',
      description: 'Despesa tardia revisão D (regularizada)',
      amount: '0,00',
      receiverIdQuery: 'Fornecedor Privado D',
      costDestination: 'PIX-SECRETO-REV-700',
      costDestinationType: 'pix',
    });
    recordRights(state, 'd-pdf-v1', adminNine, { reagreed: true, reason: 'Regularização para fechamento v2' });
    const snapV2 = closeAgreed(state, 'd-pdf-v1', adminNine);
    const docV1AfterV2 = statement(state, 'd-pdf-v1', aimiActor, 1);
    const docV2 = statement(state, 'd-pdf-v1', aimiActor, 2);
    const pdfV2 = artistPdf(docV2);
    const txtV2 = decodePdfAsciiText(pdfV2);

    assert.deepEqual(artistPdf(docV1AfterV2), pdfV1Before, 'PDF v1 permanece imutável mesmo após emissão de v2');
    assert.equal(snapV2.version, 2);
    assert.match(txtV2, /Fechamento v2/);
    assert.doesNotMatch(txtV2, /PIX-SECRETO-REV-700|Fornecedor Privado D/, 'PDF v2 preserva privacidade sem vazar PIX/destinatários');
  });
});

test('Checkpoint D · Revisão transversal dos 32 grupos de métricas (UX4-Q01/Q02, homônimos ADV08, sanitização CSV, reconciliação e guarda createClient)', () => {
  // 1) Guarda de regressão createClient: vendedor autorizado cria cliente; escopo vazio [] ou carteira alheia bloqueados
  withHo05((state) => {
    const samyr = actorWithContext('samyr', NINE_TEAM_ID);
    const cli = createClient(state, samyr, 'samyr', { name: 'Cliente Carteira Samyr D', telephone: '+55 11 98888-1234' });
    assert.equal(cli.owner, 'samyr');

    // Tentativa na carteira alheia (Peterson) deve falhar
    assert.throws(
      () => createClient(state, samyr, 'peterson', { name: 'Cliente Indevido' }),
      /carteira|responsável/,
    );

    // Vendedor com escopo de artistas explicitamente vazio [] não pode criar cliente
    updatePersonAccess(state, 'admin', 'peterson', NINE_TEAM_ID, {
      active: true,
      roles: ['seller'],
      artistScopeMode: 'selected',
      artists: [],
    });
    const petersonEmpty = actorWithContext('peterson', NINE_TEAM_ID);
    assert.throws(
      () => createClient(state, petersonEmpty, 'peterson', { name: 'Cliente Escopo Vazio' }),
      /carteira|responsável/,
    );
  });

  // 2) Homônimos no agrupamento por beneficiário (ADV08): dois fornecedores com mesmo nome e IDs distintos NÃO são fundidos
  withHo05((state) => {
    state.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(state, adminNine, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'Homônimos D',
      shows: [{ ...blankShow(), id: 'd-hom', artist: 'DJ Aimi', title: 'Show Homônimos', date: '2026-12-15', pricingMode: 'fee', fee: '5000,00' }],
    });
    addEvidence(state, deal, adminNine, { type: 'contract', file: 'hom.pdf', signed: true, scope: ['d-hom'] });
    state.receivers['rec-carlos-a'] = { id: 'rec-carlos-a', name: 'Carlos Silva', destination: 'PIX-CARLOS-A', destinationType: 'pix' };
    state.receivers['rec-carlos-b'] = { id: 'rec-carlos-b', name: 'Carlos Silva', destination: 'PIX-CARLOS-B', destinationType: 'pix' };

    saveEntry(state, 'd-hom', adminNine, 'financeiro', {
      requestId: 'hom-a',
      kind: 'expense',
      description: 'Som Carlos A',
      amount: '300,00',
      receiverId: 'rec-carlos-a',
    });
    savePayment(state, 'd-hom', adminNine, { entryId: 'hom-a', amount: '300,00', date: '2026-12-01' });

    saveEntry(state, 'd-hom', adminNine, 'financeiro', {
      requestId: 'hom-b',
      kind: 'expense',
      description: 'Luz Carlos B',
      amount: '450,00',
      receiverId: 'rec-carlos-b',
    });
    savePayment(state, 'd-hom', adminNine, { entryId: 'hom-b', amount: '450,00', date: '2026-12-01' });

    const m = evaluateReportModel(buildReportProjection(state, adminNine), { scope: 'full', period: 'all' });
    const carlosRows = m.beneficiaryRows.filter((b) => b.name === 'Carlos Silva');
    assert.equal(carlosRows.length, 2, 'Homônimos com IDs distintos permanecem separados na tabela de beneficiários');
    const groupedBen = groupMetricSpec(m.metrics.expensesPaid, 'beneficiary');
    assert.equal(groupedBen.length, 2, 'groupMetricSpec(..., beneficiary) também não funde homônimos com IDs distintos');
    assert.equal(
      groupedBen.reduce((acc, g) => acc + g.spec.value, 0n),
      75000n,
      'Soma dos grupos reconcilia exatamente R$ 750,00',
    );
  });

  // 3) Varredura das 32 chaves/grupos + UX4-Q01 (nunca manter métrica N/A ativa) + UX4-Q02 (delta sem % sobre base 0/desconhecida) + CSV OWASP
  withHo05((state) => {
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const samyr = actorWithContext('samyr', NINE_TEAM_ID);
    const gertrudes = actorWithContext('gertrudes', NINE_TEAM_ID);
    const pizza = actorWithContext('pizza', NINE_TEAM_ID);
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance'],
      artists: ['DJ Alexia'],
    });
    updatePersonAccess(state, 'admin', 'artist-aimi', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['DJ Aimi'],
    });
    const actors = [
      ['admin-full', adminNine, { scope: 'full', period: 'all' }],
      ['admin-ext', adminNine, { scope: 'external', period: 'all' }],
      ['admin-acc', adminNine, { scope: 'external_accompanied', period: 'all' }],
      ['admin-all', adminNine, { scope: 'all', period: 'all' }],
      ['seller', samyr, { period: 'all' }],
      ['finance', gertrudes, { period: 'all' }],
      ['producer', pizza, { period: 'all' }],
      ['team-ext', actorWithContext('matheus', 'team-alexia'), { period: 'all' }],
      ['artist', actorWithContext('artist-aimi', NINE_TEAM_ID), { period: 'all' }],
    ];

    const expectedMetricKeys = [
      'sold', 'soldOriginal', 'volume', 'external', 'count', 'countOwn', 'artists',
      'scheduled', 'closedShows', 'cache', 'bruto', 'cancel', 'cancelEvents',
      'conversion', 'openNegotiations', 'nineReceipts', 'extReceipts', 'unknownHolderReceipts',
      'clientReceipts', 'refunds', 'plan', 'planFuture', 'unknownPlan', 'rep', 'transitPending',
      'feeDue', 'feePaid', 'feeOpen', 'taxDue', 'taxDeclared', 'taxNotLocated', 'taxPaid',
      'taxExcess', 'taxOpen', 'commEstimated', 'commDue', 'commPaid', 'expensesPaid',
      'expensesDue', 'sharesPaid', 'sharesProvisional', 'sharesClosed', 'beneficiaries',
    ];

    for (const [label, actor, filters] of actors) {
      const proj = buildReportProjection(state, actor, { cutoff: DEMO_DAY });
      const model = evaluateReportModel(proj, filters);
      for (const mk of expectedMetricKeys) {
        assert.ok(Object.hasOwn(model.metrics, mk), `${label}: métrica ${mk} presente`);
      }
      for (const tab of ['overview', 'commercial', 'artists', 'finance', 'costs']) {
        const avail = tabMetricKeys(tab, model);
        for (const k of avail) {
          assert.equal(model.metrics[k].applicable, true, `${label}/${tab}: chave ativa ${k} deve ser aplicável`);
        }
        // Tentar solicitar uma métrica N/A (ex.: taxPaid no escopo full ou feePaid no externo) nunca mantém N/A ativa!
        const forced = resolveActiveMetricKey(tab, model, label === 'admin-full' ? 'taxPaid' : 'feePaid');
        if (avail.length > 0) {
          assert.equal(model.metrics[forced].applicable, true, `UX4-Q01 ${label}/${tab}: métrica resolvida é sempre aplicável`);
        }
      }
    }

    // UX4-Q02: comparação com base 0 ou desconhecida nunca gera percentual enganoso nem queda fictícia
    const zeroSpec = { applicable: true, value: 0n, type: 'sum', neutralDelta: false };
    const posSpec = { applicable: true, value: 10000n, type: 'sum', neutralDelta: false };
    const unkSpec = { applicable: true, value: null, type: 'sum', neutralDelta: false };
    assert.equal(computeComparisonDelta(posSpec, zeroSpec).text, 'Sem base percentual');
    assert.equal(computeComparisonDelta(posSpec, unkSpec).text, 'Sem base anterior');
    assert.equal(computeComparisonDelta(unkSpec, posSpec).text, 'Sem base');

    // Sanitização CSV contra injeção de fórmulas (OWASP) preservando números negativos legítimos
    assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), '"\'=SUM(A1:A2)"');
    assert.equal(sanitizeCsvCell('+cmd|calc'), '"\'+cmd|calc"');
    assert.equal(sanitizeCsvCell('@evil'), '"\'@evil"');
    assert.equal(sanitizeCsvCell('-cmd'), '"\'-cmd"');
    assert.equal(sanitizeCsvCell('-123,45'), '"-123,45"');
  });
});
