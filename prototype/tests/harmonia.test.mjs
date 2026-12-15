import { acknowledgeImpact } from './commercial-impact-support.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDeal, addEvidence, agreementValue, commercialValue, editAgreement,
  editPactedShowValues, editPartialComposition, extendSignal,
  installmentsJointMode, projectAgreementEdit,
} from '../src/domain.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { auditClosedChanges, closeAccount, position } from '../src/settlement.mjs';
import { mixedReceipt } from './receipt-edit-fixture.mjs';
import { detailView, installmentsDialog, newView, shell, showScopeLine } from '../src/views.mjs';

test('HARM-01 · shell sem áreas futuras inertes e links estritamente conforme permissão', () => {
  const adminNav = shell('<p>ok</p>', 'producao', 'admin', '').match(/<nav class="top-nav"[\s\S]*?<\/nav>/)[0];
  assert.doesNotMatch(adminNav, /future-area|Gestão/);
  for (const label of ['Agenda', 'Comercial', 'Produção', 'Financeiro', 'Artistas']) {
    assert.match(adminNav, new RegExp('>' + label + '</a>'));
  }
  const anaNav = shell('<p>ok</p>', 'agenda', 'ana', '').match(/<nav class="top-nav"[\s\S]*?<\/nav>/)[0];
  assert.doesNotMatch(anaNav, /future-area|Gestão|Produção|Financeiro|Artistas/);
  assert.match(anaNav, />Agenda<\/a>/);
  assert.match(anaNav, />Comercial<\/a>/);
});

const showInput = overrides => ({
  id: 'h-' + Math.random().toString(36).slice(2, 8),
  artist: 'Luna Vale',
  title: 'Evento Harmonia',
  date: '2026-12-17',
  time: '',
  duration: '',
  overnight: false,
  venueId: '',
  city: '',
  address: '',
  contact: '',
  pricingMode: 'global',
  price: '',
  fee: '',
  logistics: '',
  ...overrides,
});

test('HARM-02 · Novo Show sem atalhos redundantes; complementação parcial (pacote e solo) e valores pactuados preservam total sem rateio', () => {
  const state = r1Seed();
  const draft = {
    owner: 'ana',
    clientId: 'cliente-norte',
    common: { title: 'Festival Harmonia', date: '2026-12-17', venueId: '', city: 'São Paulo', address: '' },
    priceMode: 'package',
    packageMode: 'global',
    total: '9500',
    terms: '',
    installments: [],
    shows: [
      showInput({ id: 'h-s1', artist: 'Luna Vale', title: 'Festival Harmonia', time: '22:00' }),
      showInput({ id: 'h-s2', artist: 'Duo Maré', title: 'Festival Harmonia', time: '01:00', overnight: true }),
    ],
  };
  const newHtml = newView(state, { role: 'ana', draft }, []);
  assert.doesNotMatch(newHtml, /Componentes já conhecidos|Detalhar valores por artista/);

  const deal = addDeal(state, 'ana', draft);
  assert.equal(deal.total, 950000);
  assert.equal(deal.shows[0].price, null);
  assert.equal(deal.shows[1].price, null);

  // Complementar composição parcial do pacote global: não infere restante nem altera total
  editPartialComposition(state, deal, deal.shows[0], 'ana', { target: 'package', fee: '6000', logistics: '' });
  assert.equal(deal.total, 950000);
  assert.equal(deal.packageComposition.fee, 600000);
  assert.equal(deal.packageComposition.logistics, null);
  assert.throws(() => editPartialComposition(state, deal, deal.shows[0], 'ana', { target: 'package', fee: '6000', logistics: '3500,01' }), /excedem/);

  // Registrar valor individual pactuado apenas para Luna Vale: não rateia nem atribui saldo a Duo Maré
  editPactedShowValues(state, deal, 'ana', { values: { 'h-s1': '5000', 'h-s2': '' } });
  assert.equal(deal.total, 950000);
  assert.equal(deal.shows[0].price, 500000);
  assert.equal(deal.shows[1].price, null);
  assert.throws(() => editPactedShowValues(state, deal, 'ana', { values: { 'h-s1': '5000', 'h-s2': '4500,01' } }), /excedem/);

  // Solo global: complementação parcial preserva show.price e não presume restante
  const solo = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    terms: '',
    shows: [showInput({ id: 'h-solo', artist: 'Caio Nuvem', title: 'Solo Global', date: '2026-12-19', pricingMode: 'global', price: '4000' })],
  });
  editPartialComposition(state, solo, solo.shows[0], 'ana', { target: 'show', fee: '3200', logistics: '' });
  assert.equal(solo.shows[0].price, 400000);
  assert.equal(solo.shows[0].composition.fee, 320000);
  assert.equal(solo.shows[0].composition.logistics, null);
  assert.throws(() => editPartialComposition(state, solo, solo.shows[0], 'ana', { target: 'show', fee: '3200', logistics: '800,01' }), /excedem/);
});

test('HARM-03 · revisão conjunta de preço e parcelas e edição de composição do pacote preservam evidências e teto', () => {
  const state = r1Seed();
  const deal = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    terms: '',
    installments: [{ id: 'p1', source: 'amount', amount: '6000', date: '2026-12-10' }, { id: 'p2', source: 'amount', amount: '4000', date: '2026-12-15' }],
    shows: [showInput({ id: 'h-j1', artist: 'Luna Vale', title: 'Revisão Conjunta', date: '2026-12-18', pricingMode: 'fee', fee: '10000' })],
  });
  addEvidence(state, deal, 'ana', { type: 'signal', requestId: 'req-j1', scope: ['h-j1'], amount: '2000', paidAt: '2026-12-02' });

  // Redução isolada de preço abaixo das parcelas falha com field: 'installments'
  assert.throws(
    () => editAgreement(state, deal, deal.shows[0], 'ana', { adaptivePricing: true, pricingMode: 'fee', fee: '8000', terms: '' }),
    err => err.field === 'installments',
  );
  // Revisão conjunta válida (preço + parcelas) salva atomicamente e preserva evidência
  acknowledgeImpact(token => editAgreement(state, deal, deal.shows[0], 'ana', {
    adaptivePricing: true,
    pricingMode: 'breakdown',
    fee: '6500',
    logistics: '1500',
    terms: 'Revisado',
    installments: [{ id: 'p1', source: 'amount', amount: '4000', date: '2026-12-10' }, { id: 'p2', source: 'amount', amount: '4000', date: '2026-12-15' }],
  }, token));
  assert.equal(commercialValue(deal.shows[0]), 800000);
  assert.equal(deal.installments.reduce((s, p) => s + p.amount, 0), 800000);
  assert.equal(deal.evidence.length, 1);
  assert.equal(deal.shows[0].confirmedWith, deal.evidence[0].id);
});

test('HARM-05 / PAR-C01 · desambiguação de apresentações com mesmo evento/data (artistas distintos e D+1) e reuso sem duplicar recebimento', () => {
  const state = r1Seed();
  const deal = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    terms: '',
    priceMode: 'package',
    packageMode: 'global',
    total: '8000',
    shows: [
      showInput({ id: 'c01-a', artist: 'Luna Vale', title: 'Noite Igual', date: '2026-12-20', time: '22:00', overnight: false }),
      showInput({ id: 'c01-b', artist: 'Duo Maré', title: 'Noite Igual', date: '2026-12-20', time: '01:00', overnight: true }),
    ],
  });
  const lineA = showScopeLine(deal.shows[0]);
  const lineB = showScopeLine(deal.shows[1]);
  assert.match(lineA, /Noite Igual · 20\/12\/2026 · 22:00/);
  assert.match(lineB, /Noite Igual · 20\/12\/2026 · 01:00 · D\+1 \(efetiva 21\/12\/2026\)/);
  assert.notEqual(lineA, lineB);

  const sig = addEvidence(state, deal, 'ana', { type: 'signal', requestId: 'req-c01-1', scope: ['c01-a'], amount: '3000', paidAt: '2026-12-02' });
  assert.equal(deal.shows[0].confirmedWith, sig.id);
  assert.equal(deal.shows[1].confirmedWith, null);

  // Reuso explícito amplia abrangência sem criar segundo sinal ou recebimento
  extendSignal(state, deal, 'ana', { signalId: sig.id, showId: 'c01-b', requestId: 'req-c01-ext' });
  assert.equal(deal.evidence.length, 1);
  assert.equal(deal.shows[1].confirmedWith, sig.id);
  assert.equal((deal.receipts ?? []).length, 0);

  // Ficha estática não contém formulários inline .evidence-form
  const html = detailView(state, deal, deal.shows[0], deal.shows, 'ana');
  assert.doesNotMatch(html, /class="context-form evidence-form"/);
  assert.match(html, /Luna Vale · Noite Igual · 20\/12\/2026 · 22:00/);
  assert.match(html, /Duo Maré · Noite Igual · 20\/12\/2026 · 01:00 · D\+1 \(efetiva 21\/12\/2026\)/);
});

test('HARM-C01 · projeção e persistência idênticas em edição por apresentação (fichas A/B, composições, pacote↔individual, histórico, recebimento e fechamento)', () => {
  const mkPair = (priceMode = 'individual') => {
    const state = r1Seed();
    const deal = addDeal(state, 'ana', {
      owner: 'ana',
      clientId: 'cliente-norte',
      priceMode,
      ...(priceMode === 'package' ? { packageMode: 'global', total: '9500' } : { total: '' }),
      terms: 'Original',
      installments: [{ id: 'p1', source: 'amount', amount: '9500', date: '2026-12-10' }],
      shows: [
        showInput({ id: 'c01-a', artist: 'Luna Vale', title: 'Fest C01', date: '2026-12-18', pricingMode: 'global', price: '5000', artistValue: '2000' }),
        showInput({ id: 'c01-b', artist: 'Duo Maré', title: 'Fest C01', date: '2026-12-19', pricingMode: 'global', price: '4500', artistValue: '1800' }),
      ],
    });
    const baseHist = deal.shows.map(s => s.history.length);
    return { state, deal, baseHist };
  };

  // Caso 1: Ficha A edita A=6000, B=4500
  {
    const { state, deal, baseHist } = mkPair('individual');
    const [sA, sB] = deal.shows;
    const input = {
      priceMode: 'individual',
      showQuotes: {
        'c01-a': { adaptivePricing: true, pricingMode: 'global', price: '6000' },
        'c01-b': { adaptivePricing: true, pricingMode: 'global', price: '4500' },
      },
    };
    const proj = projectAgreementEdit(deal, sA, input);
    assert.equal(proj.price, 600000);
    assert.equal(proj.total, 1050000);
    assert.equal(proj.base, 1050000);
    editAgreement(state, deal, sA, 'ana', input);
    assert.equal(deal.total, 1050000);
    assert.equal(agreementValue(deal).total, 1050000);
    assert.deepEqual(deal.shows.map(commercialValue), [600000, 450000]);
    assert.deepEqual(deal.shows.map(s => s.artistValue), [200000, 180000]);
    assert.deepEqual(deal.shows.map(s => s.id), ['c01-a', 'c01-b']);
    assert.deepEqual(deal.shows.map((s, i) => s.history.length - baseHist[i]), [1, 0]);
    assert.equal(position(state, 'c01-a').gross, 600000);
    assert.equal(position(state, 'c01-b').gross, 450000);
  }

  // Caso 2: Ficha A edita apenas B=5500 (controle)
  {
    const { state, deal, baseHist } = mkPair('individual');
    const [sA] = deal.shows;
    const input = {
      priceMode: 'individual',
      showQuotes: {
        'c01-a': { adaptivePricing: true, pricingMode: 'global', price: '5000' },
        'c01-b': { adaptivePricing: true, pricingMode: 'global', price: '5500' },
      },
    };
    const proj = projectAgreementEdit(deal, sA, input);
    assert.equal(proj.total, 1050000);
    editAgreement(state, deal, sA, 'ana', input);
    assert.equal(deal.total, 1050000);
    assert.equal(agreementValue(deal).total, 1050000);
    assert.deepEqual(deal.shows.map(commercialValue), [500000, 550000]);
    assert.deepEqual(deal.shows.map((s, i) => s.history.length - baseHist[i]), [0, 1]);
  }

  // Caso 3: Pacote 9500 -> individual pela ficha B, A=4000 B=4000 + parcelas conjuntas (teto 0,01)
  {
    const { state, deal, baseHist } = mkPair('package');
    const [, sB] = deal.shows;
    const baseInput = {
      priceMode: 'individual',
      showQuotes: {
        'c01-a': { adaptivePricing: true, pricingMode: 'global', price: '4000' },
        'c01-b': { adaptivePricing: true, pricingMode: 'global', price: '4000' },
      },
    };
    const proj = projectAgreementEdit(deal, sB, baseInput);
    assert.equal(proj.price, 400000);
    assert.equal(proj.total, 800000);
    assert.throws(() => editAgreement(state, deal, sB, 'ana', {
      ...baseInput,
      installments: [{ id: 'p1', source: 'amount', amount: '8000,01', date: '2026-12-10' }],
    }), /ultrapassam/);
    editAgreement(state, deal, sB, 'ana', {
      ...baseInput,
      installments: [{ id: 'p1', source: 'amount', amount: '8000', date: '2026-12-10' }],
    });
    assert.equal(deal.priceMode, 'individual');
    assert.equal(deal.explicitTotal, null);
    assert.equal(deal.total, 800000);
    assert.equal(agreementValue(deal).total, 800000);
    assert.deepEqual(deal.shows.map(commercialValue), [400000, 400000]);
    assert.deepEqual(deal.shows.map((s, i) => s.history.length - baseHist[i]), [1, 1]);
    assert.equal(deal.installments[0].amount, 800000);
    // Guarda de editPactedShowValues: rejeita acordo puramente individual
    assert.throws(() => editPactedShowValues(state, deal, 'ana', { values: { 'c01-a': '3000' } }), /pacotes com total definido/);
  }

  // Caso 4: Ficha B edita B com breakdown/fee/client + confirmação, recebimento e fechamento auditado
  {
    const { state, deal, baseHist } = mkPair('individual');
    const [sA, sB] = deal.shows;
    const sig = addEvidence(state, deal, 'ana', { type: 'signal', requestId: 'req-c01-sig', scope: ['c01-a', 'c01-b'], amount: '3000', paidAt: '2026-12-02' });
    saveReceipt(state, 'c01-b', 'finance', { requestId: 'rec-c01-b', amount: '4500', date: '2026-12-02', book: 'internal', holder: 'nine-organization' });

    const input = {
      priceMode: 'individual',
      showQuotes: {
        'c01-a': { adaptivePricing: true, pricingMode: 'client', fee: '5200' },
        'c01-b': { adaptivePricing: true, pricingMode: 'breakdown', fee: '4000', logistics: '2000' },
      },
    };
    const proj = projectAgreementEdit(deal, sB, input);
    assert.equal(proj.total, 1120000);
    assert.deepEqual(proj.composition, { mode: 'breakdown', fee: 400000, logistics: 200000 });
    acknowledgeImpact(token => editAgreement(state, deal, sB, 'ana', input, token));

    assert.equal(deal.total, 1120000);
    assert.equal(agreementValue(deal).total, 1120000);
    assert.equal(sA.composition.mode, 'client');
    assert.equal(commercialValue(sA), 520000);
    assert.equal(sB.composition.mode, 'breakdown');
    assert.equal(sB.composition.fee, 400000);
    assert.equal(sB.composition.logistics, 200000);
    assert.equal(commercialValue(sB), 600000);
    assert.deepEqual(deal.shows.map((s, i) => s.history.length - baseHist[i]), [2, 2]); // 1 confirmação + 1 revisão
    assert.equal(sA.confirmedWith, sig.id);
    assert.equal(sB.confirmedWith, sig.id);
    assert.equal(deal.receipts.length, 1);
    assert.equal(position(state, 'c01-a').gross, 520000);
    assert.equal(position(state, 'c01-b').gross, 600000);

    // Fechamento emitido: corrigir texto do acordo preserva o fechamento e a versão emitida
    const closedFixture = mixedReceipt(false);
    saveReceipt(closedFixture.state, 'A', 'finance', { receiptId: 'extrato', book: 'internal', reason: 'Extrato identificado' });
    closeAccount(closedFixture.state, 'A', 'finance');
    const closedShow = closedFixture.deal.shows[0];
    const closedSnapshot = structuredClone(closedShow.closures);
    const beforeClosed = structuredClone(closedFixture.state);
    editAgreement(closedFixture.state, closedFixture.deal, closedShow, 'admin', { terms: 'Revisão auditada pós-fechamento' });
    auditClosedChanges(beforeClosed, closedFixture.state, 'admin');
    assert.deepEqual(closedShow.closures, closedSnapshot);
    assert.equal(closedShow.financialReview, null);

    // Troca individual -> pacote preserva guarda de teto (sem ajuste silencioso)
    assert.throws(() => editAgreement(state, deal, sA, 'ana', {
      priceMode: 'package', packageMode: 'global', total: '10000',
    }), /excedem o total acordado/);
    acknowledgeImpact(token => editAgreement(state, deal, sA, 'ana', {
      priceMode: 'package', packageMode: 'global', total: '12000',
    }, token));
    assert.equal(deal.priceMode, 'package');
    assert.equal(deal.total, 1200000);
    assert.equal(deal.explicitTotal, 1200000);
  }
});

test('HARM-C02 · ajuste conjunto em Editar parcelas preserva composição ativa, bloqueia total top-level em individual e oferece continuidade contextual', () => {
  const state = r1Seed();
  // 1. Multi-artista individual: inline=false, sem input concorrente no modal e domínio rejeita total top-level
  const ind = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    priceMode: 'individual',
    total: '',
    terms: '',
    installments: [{ id: 'p1', source: 'amount', amount: '9500', date: '2026-12-10' }],
    shows: [
      showInput({ id: 'c02-a', artist: 'Luna Vale', title: 'Ind C02', date: '2026-12-18', pricingMode: 'global', price: '5000' }),
      showInput({ id: 'c02-b', artist: 'Duo Maré', title: 'Ind C02', date: '2026-12-19', pricingMode: 'global', price: '4500' }),
    ],
  });
  assert.equal(installmentsJointMode(ind, ind.shows[0]).inline, false);
  const indDlgHtml = installmentsDialog(ind, ind.shows[0]);
  assert.doesNotMatch(indDlgHtml, /data-joint-total-input/);
  assert.match(indDlgHtml, /data-action="continue-joint-agreement"/);
  assert.throws(() => editAgreement(state, ind, ind.shows[0], 'ana', {
    total: '8000',
    installments: [{ id: 'p1', source: 'amount', amount: '8000', date: '2026-12-10' }],
  }), /preço por apresentação/);
  assert.equal(ind.priceHistory?.length ?? 0, 0);
  assert.equal(ind.total, 950000);
  assert.equal(ind.installments[0].amount, 950000);

  // 2. Solo breakdown: inline=false, sem input global destrutivo no modal
  const split = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    terms: '',
    installments: [{ id: 's1', source: 'amount', amount: '10000', date: '2026-12-10' }],
    shows: [showInput({ id: 'c02-split', artist: 'Luna Vale', title: 'Solo Split', date: '2026-12-20', pricingMode: 'breakdown', fee: '7000', logistics: '3000' })],
  });
  assert.equal(installmentsJointMode(split, split.shows[0]).inline, false);
  const splitDlgHtml = installmentsDialog(split, split.shows[0]);
  assert.doesNotMatch(splitDlgHtml, /data-joint-total-input/);
  assert.match(splitDlgHtml, /data-action="continue-joint-agreement"/);

  // 3. Pacote breakdown: inline=false (não deixa total divergir de fee+logistics)
  const pkgSplit = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    priceMode: 'package',
    packageMode: 'breakdown',
    packageFee: '7000',
    packageLogistics: '3000',
    terms: '',
    shows: [
      showInput({ id: 'c02-ps1', artist: 'Luna Vale', title: 'Pkg Split', date: '2026-12-21' }),
      showInput({ id: 'c02-ps2', artist: 'Duo Maré', title: 'Pkg Split', date: '2026-12-21' }),
    ],
  });
  assert.equal(installmentsJointMode(pkgSplit, pkgSplit.shows[0]).inline, false);

  // 4. Solo client com total anterior discrepante (show.price != null): inline=false (não aplica useCalculatedTotal silencioso)
  const legacyClient = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    terms: '',
    shows: [showInput({ id: 'c02-leg', artist: 'Caio Nuvem', title: 'Legacy Client', date: '2026-12-22', pricingMode: 'client', price: '5500', fee: '5000' })],
  });
  assert.equal(installmentsJointMode(legacyClient, legacyClient.shows[0]).inline, false);

  // 5. Modalidades single-field preservam composição ativa: solo global+parcial, solo client, pacote fee e pacote global+parcial
  const soloClient = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    terms: '',
    installments: [{ id: 'sc1', source: 'amount', amount: '5000', date: '2026-12-10' }],
    shows: [showInput({ id: 'c02-sc', artist: 'Caio Nuvem', title: 'Solo Client', date: '2026-12-23', pricingMode: 'client', fee: '5000' })],
  });
  const scMode = installmentsJointMode(soloClient, soloClient.shows[0]);
  assert.equal(scMode.inline, true);
  assert.equal(scMode.kind, 'show-fee');
  assert.equal(scMode.pricingMode, 'client');
  assert.match(installmentsDialog(soloClient, soloClient.shows[0]), /data-joint-total-input/);
  editAgreement(state, soloClient, soloClient.shows[0], 'ana', {
    adaptivePricing: true, pricingMode: scMode.pricingMode, fee: '5500',
    installments: [{ id: 'sc1', source: 'amount', amount: '5500', date: '2026-12-10' }],
  });
  assert.equal(soloClient.shows[0].composition.mode, 'client');
  assert.equal(soloClient.shows[0].composition.fee, 550000);
  assert.equal(soloClient.shows[0].price, null);
  assert.equal(soloClient.installments[0].amount, 550000);

  const pkgFee = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    priceMode: 'package',
    packageMode: 'fee',
    packageFee: '8000',
    terms: '',
    installments: [{ id: 'pf1', source: 'amount', amount: '8000', date: '2026-12-10' }],
    shows: [
      showInput({ id: 'c02-pf1', artist: 'Luna Vale', title: 'Pkg Fee', date: '2026-12-24' }),
      showInput({ id: 'c02-pf2', artist: 'Duo Maré', title: 'Pkg Fee', date: '2026-12-24' }),
    ],
  });
  const pfMode = installmentsJointMode(pkgFee, pkgFee.shows[0]);
  assert.equal(pfMode.inline, true);
  assert.equal(pfMode.kind, 'package-fee');
  editAgreement(state, pkgFee, pkgFee.shows[0], 'ana', {
    priceMode: 'package', packageMode: pfMode.packageMode, packageFee: '9000',
    installments: [{ id: 'pf1', source: 'amount', amount: '9000', date: '2026-12-10' }],
  });
  assert.equal(pkgFee.total, 900000);
  assert.equal(pkgFee.packageComposition.mode, 'fee');
  assert.equal(pkgFee.packageComposition.fee, 900000);
  assert.equal(pkgFee.installments[0].amount, 900000);

  const pkgGlobal = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    priceMode: 'package',
    packageMode: 'global',
    total: '9500',
    terms: '',
    installments: [{ id: 'pg1', source: 'amount', amount: '9500', date: '2026-12-10' }],
    shows: [
      showInput({ id: 'c02-pg1', artist: 'Luna Vale', title: 'Pkg Global', date: '2026-12-25' }),
      showInput({ id: 'c02-pg2', artist: 'Duo Maré', title: 'Pkg Global', date: '2026-12-25' }),
    ],
  });
  editPartialComposition(state, pkgGlobal, pkgGlobal.shows[0], 'ana', { target: 'package', fee: '6000', logistics: '' });
  const pgMode = installmentsJointMode(pkgGlobal, pkgGlobal.shows[0]);
  assert.equal(pgMode.inline, true);
  assert.equal(pgMode.kind, 'package-global');
  assert.throws(() => editAgreement(state, pkgGlobal, pkgGlobal.shows[0], 'ana', {
    priceMode: 'package', packageMode: pgMode.packageMode, total: '5999,99',
    installments: [{ id: 'pg1', source: 'amount', amount: '5999,99', date: '2026-12-10' }],
  }), /excedem/);
  editAgreement(state, pkgGlobal, pkgGlobal.shows[0], 'ana', {
    priceMode: 'package', packageMode: pgMode.packageMode, total: '10000',
    installments: [{ id: 'pg1', source: 'amount', amount: '10000', date: '2026-12-10' }],
  });
  assert.equal(pkgGlobal.total, 1000000);
  assert.equal(pkgGlobal.packageComposition.fee, 600000);
  assert.equal(pkgGlobal.installments[0].amount, 1000000);
});
