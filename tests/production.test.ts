import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classifyPersonSearch,
  computeDeliveryReview,
  computeEntryBalance,
  computeProductionTotals,
  describePostDeliveryChanges,
  directPaymentQuoteForEntry,
  personSearchHint,
  resolveEntryPaymentDetails,
  resolveProductionStatus,
  searchCatalogPeople,
  summarizePostDeliveryChanges,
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
  assert.match(review.summaryText, /1 lançamento com dados de pagamento/);
  assert.match(review.summaryText, /1 despesa sem comprovante/);

  assert.equal(resolveProductionStatus('INTERNAL', false).label, 'Em produção');
  assert.equal(resolveProductionStatus('INTERNAL', true).label, 'Entregue');
  assert.equal(resolveProductionStatus('EXTERNAL', false).label, 'Produção externa');
  assert.equal(resolveProductionStatus('UNASSIGNED', false).label, 'A definir');
});

test('V80 H77-01: padrões explícitos independentes por artista, sem atribuição alfabética ou ampliação de escopo', async () => {
  const { materializeArtistResponsibilities, canChangeResponsibilityTeam, isValidResponsibilityChoice, responsibilityModeForTeam } = await import('../src/domain/responsibilities');
  const teams = [
    { id: 'external', organizationName: 'Nine', isNineOrg: false },
    { id: 'nine', organizationName: 'Nine Shows Entretenimento (Renomeada)', isNineOrg: true },
  ];
  // V98 R01: identidade institucional independe do nome editável da organização
  assert.equal(responsibilityModeForTeam(teams[0]), 'EXTERNAL');
  assert.equal(responsibilityModeForTeam(teams[1]), 'INTERNAL');
  const defaults = { defaultProductionMode: 'INTERNAL' as const, defaultProductionTeamId: 'nine', defaultProducerPersonId: 'p1', defaultFinanceMode: 'EXTERNAL' as const, defaultFinanceTeamId: 'external', defaultResponsibilityRevision: 2 };
  const producers = [{ personId: 'p1', teamId: 'nine', artistId: 'a' }];
  assert.deepEqual(materializeArtistResponsibilities('a', defaults, teams, producers), {
    productionMode: 'INTERNAL', productionTeamId: 'nine', productionResponsiblePersonId: 'p1', financeMode: 'EXTERNAL', financeTeamId: 'external',
  });
  assert.equal(materializeArtistResponsibilities('b', defaults, teams, producers).productionResponsiblePersonId, null);
  assert.equal(materializeArtistResponsibilities('a', defaults, teams, []).productionTeamId, 'nine');
  assert.equal(materializeArtistResponsibilities('a', defaults, teams, []).productionResponsiblePersonId, null);
  const removed = materializeArtistResponsibilities('a', defaults, teams.slice(0, 1), producers);
  assert.equal(removed.productionMode, 'UNASSIGNED');
  assert.equal(removed.productionTeamId, null);
  assert.equal(removed.financeTeamId, 'external');
  assert.equal(isValidResponsibilityChoice({ mode: 'INTERNAL', teamId: 'external' }, teams), false);
  assert.equal(isValidResponsibilityChoice({ mode: 'EXTERNAL', teamId: null }, teams), false);
  assert.equal(isValidResponsibilityChoice({ mode: 'NONE', teamId: null }, teams), true);
  assert.equal(canChangeResponsibilityTeam(false, 'external', 'nine', 'external'), false);
  assert.equal(canChangeResponsibilityTeam(false, 'external', 'external', 'nine'), false);
  assert.equal(canChangeResponsibilityTeam(false, 'external', 'external', null), true);
  assert.equal(canChangeResponsibilityTeam(true, null, 'nine', 'external'), true);
});

test('V97 R03: summarizePostDeliveryChanges detecta inclusão, edição e retirada pós-entrega com autoria real', () => {
  const deliveredAt = new Date('2026-12-10T12:00:00.000Z');
  const before = new Date('2026-12-10T10:00:00.000Z');
  const after1 = new Date('2026-12-10T13:00:00.000Z');
  const after2 = new Date('2026-12-10T14:00:00.000Z');
  const after3 = new Date('2026-12-10T15:00:00.000Z');

  // Retirada anterior à entrega e itens de outra equipe são ignorados; apenas retirada pós-entrega conta
  const onlyRemoval = summarizePostDeliveryChanges(
    deliveredAt,
    'team-nine',
    [
      { id: 'e-pre-removed', ownerTeamId: 'team-nine', createdAt: before, updatedAt: before, removedAt: new Date('2026-12-10T11:00:00.000Z') },
      { id: 'e-other-team', ownerTeamId: 'team-ext', createdAt: before, updatedAt: after1, removedAt: after1 },
      { id: 'e-removed-after', ownerTeamId: 'team-nine', createdAt: before, updatedAt: after1, removedAt: after1 },
    ],
    [
      { at: after1, teamId: 'team-nine', entryId: 'e-removed-after', label: 'Custo retirado após a entrega', actorName: 'Elisa Produtora' },
    ],
  );
  assert.equal(onlyRemoval.totalCount, 1);
  assert.equal(onlyRemoval.removedCount, 1);
  assert.equal(onlyRemoval.addedCount, 0);
  assert.equal(onlyRemoval.editedCount, 0);
  assert.equal(onlyRemoval.latestActorName, 'Elisa Produtora');
  assert.equal(describePostDeliveryChanges(onlyRemoval), '1 lançamento retirado');

  // Cenário combinado: adição + edição + remoção com autoria distinta da pessoa que entregou
  const combined = summarizePostDeliveryChanges(
    deliveredAt,
    'team-nine',
    [
      { id: 'e-added', ownerTeamId: 'team-nine', createdAt: after1, updatedAt: after1, removedAt: null },
      { id: 'e-edited', ownerTeamId: 'team-nine', createdAt: before, updatedAt: after2, removedAt: null },
      { id: 'e-removed', ownerTeamId: 'team-nine', createdAt: before, updatedAt: after3, removedAt: after3 },
    ],
    [
      { at: after1, teamId: 'team-nine', entryId: 'e-added', label: 'Complemento tardio após a entrega', actorName: 'Elisa' },
      { at: after2, teamId: 'team-nine', entryId: 'e-edited', label: 'Correção tardia após a entrega', actorName: 'Ciro' },
      { at: after3, teamId: 'team-nine', entryId: 'e-removed', label: 'Custo retirado após a entrega', actorName: 'Admin Nine' },
    ],
  );
  assert.equal(combined.totalCount, 3);
  assert.equal(combined.addedCount, 1);
  assert.equal(combined.editedCount, 1);
  assert.equal(combined.removedCount, 1);
  assert.equal(combined.latestActorName, 'Admin Nine');
  assert.equal(describePostDeliveryChanges(combined), '1 lançamento adicionado, 1 lançamento editado e 1 lançamento retirado');

  // Sem histórico correspondente, latestActorName permanece null (nunca atribui falsamente a quem entregou)
  const noHistory = summarizePostDeliveryChanges(
    deliveredAt,
    'team-nine',
    [{ id: 'e-no-hist', ownerTeamId: 'team-nine', createdAt: before, updatedAt: after1, removedAt: after1 }],
    [],
  );
  assert.equal(noHistory.totalCount, 1);
  assert.equal(noHistory.latestActorName, null);
});

test('V98 R01: classificação de responsabilidade INTERNAL/EXTERNAL usa isNineOrg (systemKey), nunca nome editável', async () => {
  const { responsibilityModeForTeam, isValidResponsibilityChoice } = await import('../src/domain/responsibilities');
  const renamedNine = { id: 't-nine', organizationName: 'Nine Shows Entretenimento (Piloto)', isNineOrg: true };
  const spoofExt = { id: 't-spoof', organizationName: 'Nine', isNineOrg: false };
  assert.equal(responsibilityModeForTeam(renamedNine), 'INTERNAL');
  assert.equal(responsibilityModeForTeam(spoofExt), 'EXTERNAL');
  assert.equal(isValidResponsibilityChoice({ mode: 'INTERNAL', teamId: 't-nine' }, [renamedNine, spoofExt]), true);
  assert.equal(isValidResponsibilityChoice({ mode: 'INTERNAL', teamId: 't-spoof' }, [renamedNine, spoofExt]), false);
  assert.equal(isValidResponsibilityChoice({ mode: 'EXTERNAL', teamId: 't-spoof' }, [renamedNine, spoofExt]), true);
  assert.equal(isValidResponsibilityChoice({ mode: 'EXTERNAL', teamId: 't-nine' }, [renamedNine, spoofExt]), false);
});
