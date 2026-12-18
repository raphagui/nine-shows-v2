import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classifyPersonSearch,
  computeDeliveryReview,
  computeEntryBalance,
  computeProductionTotals,
  directPaymentQuoteForEntry,
  personSearchHint,
  resolveEntryPaymentDetails,
  resolveProductionStatus,
  searchCatalogPeople,
  type CatalogPersonCandidate,
  type EntryCalculationInput,
  type EntryDestinationSnapshotInput,
} from '../src/domain/production';

const pool: CatalogPersonCandidate[] = [
  { id: 'p1', name: 'Alex Monte', reference: 'Equipe de palco', paymentDestination: 'alex.palco@pix.example', paymentDestinationType: 'PIX' },
  { id: 'p2', name: 'Alex Monte', reference: 'Equipe de estrada', paymentDestination: null, paymentDestinationType: null },
  { id: 'p3', name: 'Bianca Pires', reference: null, paymentDestination: 'bia@pix.example', paymentDestinationType: 'PIX' },
];

test('UX-02B R2 B-H06: estados de busca de profissional sem mensagens contraditórias', () => {
  assert.equal(classifyPersonSearch(pool, { selectedPersonId: null, query: '', confirmNewPerson: false }), 'empty');
  assert.equal(classifyPersonSearch(pool, { selectedPersonId: 'p1', query: 'Alex Monte', confirmNewPerson: false }), 'selected');
  assert.equal(classifyPersonSearch(pool, { selectedPersonId: null, query: 'Alex Monte', confirmNewPerson: false }), 'exact');
  assert.equal(classifyPersonSearch(pool, { selectedPersonId: null, query: 'Alex', confirmNewPerson: false }), 'matches');
  assert.equal(classifyPersonSearch(pool, { selectedPersonId: null, query: 'Alex Monte', confirmNewPerson: true }), 'new');
  assert.equal(classifyPersonSearch(pool, { selectedPersonId: null, query: 'Carla Nova', confirmNewPerson: false }), 'new');

  const found = searchCatalogPeople(pool, 'alex monte');
  assert.equal(found.exact.length, 2);
  assert.match(personSearchHint('exact'), /Selecione o cadastro correto/);
  assert.match(personSearchHint('new'), /será criado ao salvar/);
});

test('S56/S57 · equipe 1.050 + despesas 150 = custo 1.200 sem duplicação', () => {
  const entries: EntryCalculationInput[] = [
    { kind: 'TEAM', amountCents: 30000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [] },
    { kind: 'TEAM', amountCents: 20000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [] },
    { kind: 'TEAM', amountCents: 15000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [] },
    { kind: 'TEAM', amountCents: 15000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [] },
    { kind: 'TEAM', amountCents: 25000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [] },
    { kind: 'EXPENSE', amountCents: 6000n, funding: 'REFUND', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [] },
    { kind: 'EXPENSE', amountCents: 9000n, funding: 'REFUND', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [] },
  ];
  const tot = computeProductionTotals(entries);
  assert.equal(tot.teamCents, 105000n);
  assert.equal(tot.expensesCents, 15000n);
  assert.equal(tot.costCents, 120000n);
  assert.equal(tot.dueCents, 120000n);
  assert.equal(tot.paidCents, 0n);
  assert.equal(tot.unknownCount, 0);
  assert.equal(tot.pendingCount, 0);
});

test('S59 · custo 2.380, pendência 380 e recurso disponibilizado (100) nunca infla o custo', () => {
  const entries: EntryCalculationInput[] = [
    {
      kind: 'EXPENSE', amountCents: 200000n, funding: 'DUE', costCategory: 'LOGISTICS',
      hasPayee: true, removed: false,
      payments: [{ amountCents: 200000n, divergence: false, voided: false }],
    },
    { kind: 'EXPENSE', amountCents: 8000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [] },
    { kind: 'TEAM', amountCents: 30000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [] },
  ];
  const tot = computeProductionTotals(entries, [10000n]);
  assert.equal(tot.costCents, 238000n);
  assert.equal(tot.paidCents, 200000n);
  assert.equal(tot.dueCents, 38000n);
  assert.equal(tot.resourcesTotalCents, 10000n);
  assert.equal(computeEntryBalance(entries[0]), 0n);
});

test('PF-C01 / G07 · divergência entre Pix do lançamento e cadastro atual bloqueia baixa direta', () => {
  const base: EntryCalculationInput & EntryDestinationSnapshotInput = {
    kind: 'TEAM',
    amountCents: 50000n,
    funding: 'DUE',
    costCategory: 'UNCLASSIFIED',
    hasPayee: true,
    removed: false,
    payments: [],
    payeeIsNineOrg: false,
    linkedPersonName: 'Alex Monte',
    linkedPersonDestination: 'alex.novo@pix.example',
    linkedPersonDestinationType: 'PIX',
    payeeNameFree: null,
    destinationOverride: false,
    destinationValue: null,
    destinationType: null,
    payeeNameSnapshot: 'Alex Monte',
    payeeDestinationSnapshot: 'alex.palco@pix.example',
    payeeDestinationTypeSnapshot: 'PIX',
  };
  const details = resolveEntryPaymentDetails(base);
  assert.equal(details.divergent, true);
  assert.equal(details.recorded.destination, 'alex.palco@pix.example');
  assert.equal(details.current.destination, 'alex.novo@pix.example');
  assert.equal(directPaymentQuoteForEntry(base), null);

  // Sem divergência, baixa direta libera cotação exata
  const aligned = { ...base, linkedPersonDestination: 'alex.palco@pix.example' };
  const quote = directPaymentQuoteForEntry(aligned);
  assert.ok(quote);
  assert.equal(quote.amountCents, 50000n);
  assert.equal(quote.destination, 'alex.palco@pix.example');
});

test('UX-02B R2.1 B-H09 · conferência pré-entrega informativa e resolução de status', () => {
  const review = computeDeliveryReview([
    { kind: 'TEAM', removed: false, recipientName: 'Alex', destination: '', hasProof: false },
    { kind: 'EXPENSE', removed: false, recipientName: 'Elisa', destination: 'elisa@pix', hasProof: false },
    { kind: 'EXPENSE', removed: true, recipientName: '', destination: '', hasProof: false },
  ]);
  assert.equal(review.missingPaymentCount, 1);
  assert.equal(review.missingProofCount, 1);
  assert.match(review.summaryText, /1 lançamento\(s\)/);
  assert.match(review.summaryText, /1 despesa\(s\)/);

  assert.equal(resolveProductionStatus('INTERNAL', false).label, 'Em produção');
  assert.equal(resolveProductionStatus('INTERNAL', true).label, 'Entregue');
  assert.equal(resolveProductionStatus('EXTERNAL', false).label, 'Produção externa');
  assert.equal(resolveProductionStatus('UNASSIGNED', false).label, 'A definir');
});
