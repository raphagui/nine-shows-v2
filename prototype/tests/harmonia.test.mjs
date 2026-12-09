import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDeal, addEvidence, agreementValue, commercialValue, editAgreement,
  editPactedShowValues, editPartialComposition, extendSignal,
} from '../src/domain.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import { detailView, newView, shell, showScopeLine } from '../src/views.mjs';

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
  editAgreement(state, deal, deal.shows[0], 'ana', {
    adaptivePricing: true,
    pricingMode: 'breakdown',
    fee: '6500',
    logistics: '1500',
    terms: 'Revisado',
    installments: [{ id: 'p1', source: 'amount', amount: '4000', date: '2026-12-10' }, { id: 'p2', source: 'amount', amount: '4000', date: '2026-12-15' }],
  });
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
