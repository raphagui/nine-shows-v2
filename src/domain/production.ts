// Regras puras de Produção (D06.1-D06.5, S56-S59, S35/S53/S46, PF01-PF04, G07, UX-02B R2/R2.1).
// Sem persistência, efeitos colaterais ou cálculos financeiros de carreira/fechamento.

export type ProductionMode = 'UNASSIGNED' | 'INTERNAL' | 'EXTERNAL' | 'NONE';
export type ProductionKind = 'TEAM' | 'EXPENSE';
export type ProductionFunding = 'DUE' | 'NINE_PAID' | 'REFUND' | 'OTHER_PAID';
export type ProductionCategory = 'UNCLASSIFIED' | 'OWN' | 'LOGISTICS' | 'EXTERNAL_CLIENT';
export type PaymentDestinationType = 'PIX' | 'OTHER';

export const PRODUCTION_MODE_LABELS: Record<ProductionMode, string> = {
  UNASSIGNED: 'A definir',
  INTERNAL: 'Produção interna',
  EXTERNAL: 'Produção externa',
  NONE: 'Não aplicável',
};

export function normalizeSearchText(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
}

export function isNineOrgName(value: string | null | undefined): boolean {
  return normalizeSearchText(value) === 'nine shows';
}

export type CatalogPersonCandidate = Readonly<{
  id: string;
  name: string;
  reference: string | null;
  paymentDestination: string | null;
  paymentDestinationType: string | null;
}>;

export type PersonSearchState = 'empty' | 'selected' | 'exact' | 'matches' | 'new';

// UX-02B R2 B-H06: estados claros de busca de profissional (sem mensagens contraditórias).
export function searchCatalogPeople(
  pool: readonly CatalogPersonCandidate[],
  query: string,
): { exact: CatalogPersonCandidate[]; matches: CatalogPersonCandidate[]; ordered: CatalogPersonCandidate[] } {
  const n = normalizeSearchText(query);
  if (!n) return { exact: [], matches: [], ordered: [] };
  const exact = pool.filter(p => normalizeSearchText(p.name) === n);
  const fragments = n.split(/\s+/).filter(Boolean);
  const matches = pool
    .filter(p => {
      const normalizedName = normalizeSearchText(p.name);
      const words = normalizedName.split(/\s+/);
      return (
        fragments.every(fragment => words.some(word => word.startsWith(fragment))) ||
        normalizedName.startsWith(n)
      );
    })
    .sort((a, b) => {
      const startsDiff =
        Number(normalizeSearchText(b.name).startsWith(n)) - Number(normalizeSearchText(a.name).startsWith(n));
      if (startsDiff !== 0) return startsDiff;
      return a.name.localeCompare(b.name, 'pt-BR');
    })
    .slice(0, 6);
  const ordered = [...new Map([...exact, ...matches].map(p => [p.id, p])).values()];
  return { exact, matches, ordered };
}

export function classifyPersonSearch(
  pool: readonly CatalogPersonCandidate[],
  input: { selectedPersonId: string | null; query: string; confirmNewPerson: boolean },
): PersonSearchState {
  if (input.selectedPersonId && pool.some(p => p.id === input.selectedPersonId)) return 'selected';
  const trimmed = input.query.trim();
  if (!trimmed) return 'empty';
  if (input.confirmNewPerson) return 'new';
  const found = searchCatalogPeople(pool, trimmed);
  if (found.exact.length > 0) return 'exact';
  if (found.matches.length > 0) return 'matches';
  return 'new';
}

export function personSearchHint(
  state: PersonSearchState,
  selectedName?: string | null,
): string {
  switch (state) {
    case 'selected':
      return `Cadastro selecionado: ${selectedName ?? ''}`.trim();
    case 'empty':
      return '';
    case 'exact':
      return 'Selecione o cadastro correto. Se for outra pessoa, use a opção abaixo.';
    case 'matches':
      return 'Selecione um profissional da lista ou continue digitando o nome.';
    case 'new':
      return 'Novo profissional: o cadastro será criado ao salvar.';
  }
}

export type PaymentRecordInput = Readonly<{
  amountCents: bigint;
  divergence: boolean;
  voided: boolean;
  alreadyPaid?: boolean;
}>;

export type EntryCalculationInput = Readonly<{
  kind: ProductionKind;
  amountCents: bigint | null;
  funding: ProductionFunding;
  costCategory: ProductionCategory;
  hasPayee: boolean;
  removed: boolean;
  payments: readonly PaymentRecordInput[];
}>;

export function isExternalDue(entry: Pick<EntryCalculationInput, 'funding' | 'costCategory'>): boolean {
  return (
    entry.funding !== 'NINE_PAID' &&
    entry.funding !== 'OTHER_PAID' &&
    entry.costCategory !== 'EXTERNAL_CLIENT'
  );
}

export function sumActivePayments(payments: readonly PaymentRecordInput[]): bigint {
  return payments
    .filter(p => !p.voided)
    .reduce((acc, p) => acc + p.amountCents, 0n);
}

export function sumSettledPayments(payments: readonly PaymentRecordInput[]): bigint {
  return payments
    .filter(p => !p.voided && !p.divergence)
    .reduce((acc, p) => acc + p.amountCents, 0n);
}

export function computeEntryBalance(entry: EntryCalculationInput): bigint | null {
  if (entry.amountCents === null || !isExternalDue(entry)) return null;
  return entry.amountCents - sumSettledPayments(entry.payments);
}

export function hasPaymentDivergence(entry: EntryCalculationInput): boolean {
  const bal = computeEntryBalance(entry);
  return entry.payments.some(p => !p.voided && p.divergence) || (bal !== null && bal < 0n);
}

// D06.2/D06.4/S56-S59: custo efetivo único, pagamentos reais e saldo externo a desembolsar distintos.
// Recursos disponibilizados (ProductionResource) NUNCA entram no custo efetivo.
export function computeProductionTotals(
  entries: readonly EntryCalculationInput[],
  resourcesCents: readonly bigint[] = [],
) {
  const active = entries.filter(e => !e.removed && e.costCategory !== 'EXTERNAL_CLIENT');
  const teamCents = active
    .filter(e => e.kind === 'TEAM' && e.amountCents !== null)
    .reduce((acc, e) => acc + e.amountCents!, 0n);
  const expensesCents = active
    .filter(e => e.kind === 'EXPENSE' && e.amountCents !== null)
    .reduce((acc, e) => acc + e.amountCents!, 0n);
  const costCents = teamCents + expensesCents;
  const paidCents = active.reduce((acc, e) => acc + sumActivePayments(e.payments), 0n);
  const previouslyPaidCents = active
    .filter(e => !isExternalDue(e) && e.amountCents !== null)
    .reduce((acc, e) => acc + e.amountCents!, 0n);
  const dueCents = active
    .filter(e => e.hasPayee)
    .map(computeEntryBalance)
    .filter((b): b is bigint => b !== null && b > 0n)
    .reduce((acc, b) => acc + b, 0n);
  const resourcesTotalCents = resourcesCents.reduce((acc, r) => acc + r, 0n);
  const unknownCount = active.filter(e => e.amountCents === null).length;
  const pendingCount = active.filter(
    e => isExternalDue(e) && (!e.hasPayee || e.amountCents === null || hasPaymentDivergence(e)),
  ).length;

  return {
    teamCents,
    expensesCents,
    costCents,
    paidCents,
    previouslyPaidCents,
    dueCents,
    resourcesTotalCents,
    unknownCount,
    pendingCount,
    entryCount: active.length,
    teamCount: active.filter(e => e.kind === 'TEAM').length,
    expenseCount: active.filter(e => e.kind === 'EXPENSE').length,
  };
}

export type EntryDestinationSnapshotInput = Readonly<{
  payeeIsNineOrg: boolean;
  linkedPersonName: string | null;
  linkedPersonDestination: string | null;
  linkedPersonDestinationType: string | null;
  payeeNameFree: string | null;
  destinationOverride: boolean;
  destinationValue: string | null;
  destinationType: string | null;
  payeeNameSnapshot: string | null;
  payeeDestinationSnapshot: string | null;
  payeeDestinationTypeSnapshot: string | null;
}>;

export type EntryPaymentDetails = Readonly<{
  recipientName: string;
  recorded: { destination: string; destinationType: PaymentDestinationType | '' };
  current: { destination: string; destinationType: PaymentDestinationType | '' };
  divergent: boolean;
  version: string;
}>;

function cleanDestType(raw: string | null | undefined, hasDest: boolean): PaymentDestinationType | '' {
  if (!hasDest) return '';
  const up = String(raw ?? '').trim().toUpperCase();
  return up === 'OTHER' ? 'OTHER' : 'PIX';
}

// PF-C01 / G07 / PF03: separa snapshot registrado no lançamento do cadastro vigente da pessoa.
export function resolveEntryPaymentDetails(entry: EntryDestinationSnapshotInput): EntryPaymentDetails {
  const recipientName = entry.payeeIsNineOrg
    ? 'Nine Shows'
    : (entry.linkedPersonName ?? entry.payeeNameFree ?? entry.payeeNameSnapshot ?? '').trim();
  const hasOverride = entry.destinationOverride || Boolean((entry.destinationValue ?? '').trim());
  const recordedDest = hasOverride
    ? (entry.destinationValue ?? '').trim()
    : (entry.payeeDestinationSnapshot ?? entry.linkedPersonDestination ?? '').trim();
  const recordedType = hasOverride
    ? cleanDestType(entry.destinationType, Boolean(recordedDest))
    : cleanDestType(entry.payeeDestinationTypeSnapshot ?? entry.linkedPersonDestinationType, Boolean(recordedDest));

  const linkedMatches = !entry.payeeIsNineOrg && Boolean(entry.linkedPersonName) && entry.linkedPersonName === recipientName;
  const currentDest = linkedMatches ? (entry.linkedPersonDestination ?? '').trim() : recordedDest;
  const currentType = linkedMatches
    ? cleanDestType(entry.linkedPersonDestinationType, Boolean(currentDest))
    : recordedType;

  const divergent = Boolean(
    linkedMatches &&
      (recordedDest !== currentDest || (recordedDest && currentDest && recordedType !== currentType)),
  );
  const version = JSON.stringify([recordedDest, recordedType, currentDest, currentType]);
  return {
    recipientName,
    recorded: { destination: recordedDest, destinationType: recordedType },
    current: { destination: currentDest, destinationType: currentType },
    divergent,
    version,
  };
}

// PF-C01: baixa direta indisponível se faltar destino, houver divergência de Pix, for Nine Shows ou saldo <= 0.
export function directPaymentQuoteForEntry(
  entry: EntryCalculationInput & EntryDestinationSnapshotInput,
): { amountCents: bigint; recipientName: string; destination: string; destinationType: PaymentDestinationType } | null {
  const details = resolveEntryPaymentDetails(entry);
  const remaining = computeEntryBalance(entry);
  if (
    !details.recipientName ||
    entry.payeeIsNineOrg ||
    isNineOrgName(details.recipientName) ||
    !details.recorded.destination ||
    details.divergent ||
    remaining === null ||
    remaining <= 0n ||
    hasPaymentDivergence(entry)
  ) {
    return null;
  }
  return {
    amountCents: remaining,
    recipientName: details.recipientName,
    destination: details.recorded.destination,
    destinationType: details.recorded.destinationType || 'PIX',
  };
}

// UX-02B R2.1 B-H09: conferência informativa antes da entrega (nunca bloqueia entrega).
export function computeDeliveryReview(
  entries: readonly {
    kind: ProductionKind;
    removed: boolean;
    recipientName: string;
    destination: string;
    hasProof: boolean;
  }[],
) {
  const active = entries.filter(e => !e.removed);
  const missingPaymentCount = active.filter(e => !e.recipientName || !e.destination).length;
  const missingProofCount = active.filter(e => e.kind === 'EXPENSE' && !e.hasProof).length;
  const parts: string[] = [];
  if (missingPaymentCount > 0) {
    parts.push(
      missingPaymentCount === 1
        ? '1 lançamento com dados de pagamento a completar'
        : `${missingPaymentCount} lançamentos com dados de pagamento a completar`,
    );
  }
  if (missingProofCount > 0) {
    parts.push(
      missingProofCount === 1
        ? '1 despesa sem comprovante anexado'
        : `${missingProofCount} despesas sem comprovante anexado`,
    );
  }
  return {
    missingPaymentCount,
    missingProofCount,
    summaryText: parts.join(' · '),
  };
}

export type PostDeliveryEntryInput = Readonly<{
  id: string;
  ownerTeamId: string;
  createdAt: Date;
  updatedAt: Date;
  removedAt: Date | null;
}>;

export type PostDeliveryHistoryInput = Readonly<{
  at: Date;
  teamId: string | null;
  entryId: string | null;
  label: string;
  actorName: string | null;
}>;

export type PostDeliverySummary = Readonly<{
  totalCount: number;
  addedCount: number;
  editedCount: number;
  removedCount: number;
  latestAt: Date | null;
  latestActorName: string | null;
  latestLabel: string | null;
}>;

// V97 R03: fonte única para ajustes pós-entrega (adição, edição e remoção) com autoria real.
export function summarizePostDeliveryChanges(
  deliveredAt: Date,
  teamId: string,
  entries: readonly PostDeliveryEntryInput[],
  history: readonly PostDeliveryHistoryInput[] = [],
): PostDeliverySummary {
  let addedCount = 0;
  let editedCount = 0;
  let removedCount = 0;
  let latestAt: Date | null = null;
  const affectedEntryIds = new Set<string>();

  const bump = (dt: Date) => {
    if (!latestAt || dt > latestAt) latestAt = dt;
  };

  for (const e of entries) {
    if (e.ownerTeamId !== teamId) continue;
    if (e.removedAt !== null) {
      if (e.removedAt > deliveredAt) {
        removedCount += 1;
        affectedEntryIds.add(e.id);
        bump(e.removedAt);
      }
      continue;
    }
    if (e.createdAt > deliveredAt) {
      addedCount += 1;
      affectedEntryIds.add(e.id);
      bump(e.updatedAt > e.createdAt ? e.updatedAt : e.createdAt);
    } else if (e.updatedAt > deliveredAt) {
      editedCount += 1;
      affectedEntryIds.add(e.id);
      bump(e.updatedAt);
    }
  }

  const totalCount = addedCount + editedCount + removedCount;
  let latestActorName: string | null = null;
  let latestLabel: string | null = null;

  if (totalCount > 0) {
    const postHistory = history
      .filter(
        h =>
          h.at > deliveredAt &&
          (h.teamId === teamId || h.teamId === null) &&
          (h.entryId !== null && (affectedEntryIds.size === 0 || affectedEntryIds.has(h.entryId))),
      )
      .sort((a, b) => b.at.getTime() - a.at.getTime());

    const latestEvent = postHistory[0] ?? null;
    if (latestEvent) {
      latestActorName = latestEvent.actorName ?? null;
      latestLabel = latestEvent.label;
      bump(latestEvent.at);
    }
  }

  return {
    totalCount,
    addedCount,
    editedCount,
    removedCount,
    latestAt,
    latestActorName,
    latestLabel,
  };
}

export function describePostDeliveryChanges(summary: PostDeliverySummary): string {
  const parts: string[] = [];
  if (summary.addedCount > 0) {
    parts.push(summary.addedCount === 1 ? '1 lançamento adicionado' : `${summary.addedCount} lançamentos adicionados`);
  }
  if (summary.editedCount > 0) {
    parts.push(summary.editedCount === 1 ? '1 lançamento editado' : `${summary.editedCount} lançamentos editados`);
  }
  if (summary.removedCount > 0) {
    parts.push(summary.removedCount === 1 ? '1 lançamento retirado' : `${summary.removedCount} lançamentos retirados`);
  }
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

export type ProductionStatusKey = 'DELIVERED' | 'OPEN' | 'EXTERNAL' | 'UNASSIGNED' | 'NONE';

export function resolveProductionStatus(
  mode: ProductionMode,
  hasDelivery: boolean,
): { key: ProductionStatusKey; label: string; tone: 'confirmed' | 'negotiation' | 'canceled' } {
  if (hasDelivery) return { key: 'DELIVERED', label: 'Entregue', tone: 'confirmed' };
  if (mode === 'INTERNAL') return { key: 'OPEN', label: 'Em produção', tone: 'negotiation' };
  if (mode === 'EXTERNAL') return { key: 'EXTERNAL', label: 'Produção externa', tone: 'canceled' };
  if (mode === 'NONE') return { key: 'NONE', label: 'Não aplicável', tone: 'canceled' };
  return { key: 'UNASSIGNED', label: 'A definir', tone: 'canceled' };
}
