// Regras puras do módulo E7.3 Financeiro (D04, D05, PF-C05..C11, ADV17, RF-04, V55, UX-03B T03).
// Toda aritmética monetária usa BigInt em centavos e taxas em milionésimos (100% = 1_000_000n).
// Sem efeitos colaterais, sem banco e sem inventar rateios, retenções ou lembretes entre Shows.

import {
  computeEntryBalance,
  hasPaymentDivergence,
  isExternalDue,
  sumActivePayments,
  sumSettledPayments,
  type EntryCalculationInput,
  type ProductionMode,
} from './production';
import { todaySaoPaulo, isCivilDate, type PricingComposition } from './commercial';
export type FinanceShowPhase = 'ACTIVE' | 'POSTPONED' | 'CANCELED' | 'EXPIRED' | 'HISTORICAL';

export const RATE_SCALE = 1_000_000n;
export const RATE_ONE_PERCENT = 10_000n;

export type ExternalTeamFeeMode = 'EXEMPT' | 'FIXED' | 'PERCENT';
export type DealReceiptKind = 'RECEIPT' | 'REFUND' | 'FINE_RECEIVED' | 'FINE_PAID';
export type ReceiptBook = 'UNKNOWN' | 'INTERNAL' | 'EXTERNAL';
export type ObligationKind = 'FEE' | 'COMMISSION' | 'CAREER_SHARE';
export type ObligationSettlementType = 'EXTERNAL_PAYMENT' | 'OWN_FEE_SETTLEMENT';
export type ObligationCoverageKind = 'NONE' | 'COMPANY_ABSORPTION' | 'THIRD_PARTY_ADVANCE';
export type TeamFeeEntryStatus = 'DECLARED' | 'CONFIRMED';
export type TeamFeeConferenceStatus = 'PENDING' | 'CONFIRMED' | 'NOT_LOCATED';

export function parseRateUnits(raw: string | number | null | undefined, label = 'Percentual'): bigint | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim().replace(/%/g, '').replace(/\s+/g, '');
  if (!cleaned) return null;
  const normalized = cleaned.includes(',') ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned;
  if (!/^\d+(?:\.\d{1,4})?$/.test(normalized)) {
    throw new RangeError(`${label}: informe um percentual válido entre 0 e 100.`);
  }
  const [intPart, decPart = ''] = normalized.split('.');
  const units = BigInt(intPart) * RATE_ONE_PERCENT + BigInt(decPart.padEnd(4, '0'));
  if (units < 0n || units > RATE_SCALE) {
    throw new RangeError(`${label}: informe um percentual entre 0% e 100%.`);
  }
  return units;
}

export function formatRateUnits(units: bigint | number | null | undefined): string {
  if (units === null || units === undefined) return '—';
  const v = typeof units === 'bigint' ? units : BigInt(units);
  const whole = v / RATE_ONE_PERCENT;
  const frac = (v % RATE_ONE_PERCENT).toString().padStart(4, '0').replace(/0+$/, '');
  return frac ? `${whole},${frac}` : `${whole}`;
}

export function percentOfCents(baseCents: bigint, units: bigint): bigint {
  if (baseCents <= 0n || units <= 0n) return 0n;
  return (baseCents * units + RATE_SCALE / 2n) / RATE_SCALE;
}

export type CareerShareRuleItem = Readonly<{
  personId: string;
  name: string;
  units: bigint;
}>;

export type CareerShareResult = Readonly<{
  personId: string;
  name: string;
  units: bigint;
  amountCents: bigint;
}>;

// S50 · Divisão determinística por maior resto, desempate por personId canônico (invariante à permutação).
// RF-04 / D04: resultado <= 0 nunca gera repasse negativo.
export function exactShares(
  totalCents: bigint,
  shares: readonly CareerShareRuleItem[],
): CareerShareResult[] {
  if (shares.length === 0) return [];
  const totalUnits = shares.reduce((acc, s) => acc + s.units, 0n);
  if (totalUnits !== RATE_SCALE) {
    throw new RangeError('As participações da carreira devem somar exatamente 100%.');
  }
  for (const s of shares) {
    if (s.units < 0n) throw new RangeError('Participação de carreira não pode ser negativa.');
  }
  if (totalCents <= 0n) {
    return shares.map(s => ({
      personId: s.personId,
      name: s.name,
      units: s.units,
      amountCents: 0n,
    }));
  }

  const base = shares.map((s, idx) => {
    const product = totalCents * s.units;
    const quotient = product / RATE_SCALE;
    const remainder = product % RATE_SCALE;
    return { idx, personId: s.personId, name: s.name, units: s.units, amountCents: quotient, remainder };
  });

  let leftover = totalCents - base.reduce((acc, item) => acc + item.amountCents, 0n);
  const ranked = [...base].sort((a, b) => {
    if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
    return a.personId.localeCompare(b.personId, 'en');
  });

  const bonus = new Map<number, bigint>();
  for (let i = 0; i < ranked.length && leftover > 0n; i++) {
    bonus.set(ranked[i].idx, (bonus.get(ranked[i].idx) ?? 0n) + 1n);
    leftover -= 1n;
  }

  return base.map(item => ({
    personId: item.personId,
    name: item.name,
    units: item.units,
    amountCents: item.amountCents + (bonus.get(item.idx) ?? 0n),
  }));
}

export type CareerRuleSnapshot = Readonly<{
  id: string;
  version: number;
  effectiveDate: string;
  artistPayeePersonId: string | null;
  defaultFeeUnits: bigint | null;
  defaultFeePersonId: string | null;
  defaultCommissionUnits: bigint | null;
  defaultPayerPersonId: string | null;
  defaultHolderPersonId: string | null;
  defaultExternalFeeMode: ExternalTeamFeeMode;
  defaultExternalFeeAmountCents: bigint | null;
  defaultExternalFeePercentUnits: bigint | null;
  shares: readonly CareerShareRuleItem[];
}>;

// S45 · Regra de carreira vigente na data da venda/confirmação (não retroage em alterações futuras).
export function resolveActiveCareerRule(
  rules: readonly CareerRuleSnapshot[],
  soldDate: string | null,
  explicitRuleId: string | null = null,
): CareerRuleSnapshot | null {
  if (!rules.length) return null;
  if (explicitRuleId) {
    const found = rules.find(r => r.id === explicitRuleId);
    if (found) return found;
  }
  const ordered = [...rules].sort((a, b) => {
    if (a.effectiveDate !== b.effectiveDate) return a.effectiveDate.localeCompare(b.effectiveDate);
    return a.version - b.version;
  });
  if (!soldDate) return ordered[ordered.length - 1] ?? null;
  const eligible = ordered.filter(r => r.effectiveDate <= soldDate);
  return eligible.length ? eligible[eligible.length - 1] : null;
}

export type TeamFeeRuleInput = Readonly<{
  mode: ExternalTeamFeeMode;
  fixedAmountCents: bigint | null;
  percentUnits: bigint | null;
  debtorTeamId: string | null;
  source: 'SHOW_OVERRIDE' | 'ARTIST_DEFAULT' | 'EXEMPT';
}>;

export type TeamFeeEntryInput = Readonly<{
  id: string;
  amountCents: bigint;
  status: TeamFeeEntryStatus;
  conferenceStatus: TeamFeeConferenceStatus;
  holderIsNineOrg: boolean;
  holderPersonId: string | null;
  holderDivergent: boolean;
  voided: boolean;
}>;

export type TeamFeeSummary = Readonly<{
  applicable: boolean;
  mode: ExternalTeamFeeMode;
  source: 'SHOW_OVERRIDE' | 'ARTIST_DEFAULT' | 'EXEMPT';
  ruleLabel: string;
  debtorTeamId: string | null;
  dueCents: bigint | null;
  declaredPaidCents: bigint;
  confirmedPaidCents: bigint;
  declaredPendingCents: bigint;
  notLocatedPendingCents: bigint;
  divergentConfirmedCents: bigint;
  remainingToInformCents: bigint | null;
  remainingToConfirmCents: bigint | null;
  excessDeclaredCents: bigint;
  excessConfirmedCents: bigint;
  status: 'EXEMPT' | 'PENDING' | 'PARTIAL' | 'DECLARED' | 'CONFIRMED' | 'NOT_LOCATED' | 'DIVERGENT' | 'UNKNOWN_BASE';
}>;

// T03 / D05.5 · Taxa Nine Shows em operações externas:
// - Padrão EXEMPT: zero obrigação e zero pendência R$ 0.
// - PERCENT calcula estritamente sobre o cachê original (nunca logística!).
// - Obrigação compartilhada única: declaração externa + conferência Nine (sem duplicação).
export function computeTeamFeeSummary(
  rule: TeamFeeRuleInput | null,
  baseFeeCents: bigint | null,
  entries: readonly TeamFeeEntryInput[],
  isExternalManaged: boolean,
): TeamFeeSummary {
  const activeEntries = entries.filter(e => !e.voided);
  const declaredPaidCents = activeEntries.reduce((acc, e) => acc + e.amountCents, 0n);
  const confirmedValid = activeEntries.filter(
    e => e.status === 'CONFIRMED' && e.conferenceStatus === 'CONFIRMED' && !e.holderDivergent,
  );
  const confirmedPaidCents = confirmedValid.reduce((acc, e) => acc + e.amountCents, 0n);
  const notLocatedPendingCents = activeEntries
    .filter(e => e.status === 'DECLARED' && e.conferenceStatus === 'NOT_LOCATED')
    .reduce((acc, e) => acc + e.amountCents, 0n);
  const declaredPendingCents = activeEntries
    .filter(e => e.status === 'DECLARED' && e.conferenceStatus === 'PENDING')
    .reduce((acc, e) => acc + e.amountCents, 0n);
  const divergentConfirmedCents = activeEntries
    .filter(e => e.status === 'CONFIRMED' && e.holderDivergent)
    .reduce((acc, e) => acc + e.amountCents, 0n);

  const effectiveRule: TeamFeeRuleInput = rule ?? {
    mode: 'EXEMPT',
    fixedAmountCents: null,
    percentUnits: null,
    debtorTeamId: null,
    source: 'EXEMPT',
  };

  if (!isExternalManaged && activeEntries.length === 0) {
    return {
      applicable: false,
      mode: 'EXEMPT',
      source: 'EXEMPT',
      ruleLabel: 'Não aplicável',
      debtorTeamId: null,
      dueCents: 0n,
      declaredPaidCents: 0n,
      confirmedPaidCents: 0n,
      declaredPendingCents: 0n,
      notLocatedPendingCents: 0n,
      divergentConfirmedCents: 0n,
      remainingToInformCents: 0n,
      remainingToConfirmCents: 0n,
      excessDeclaredCents: 0n,
      excessConfirmedCents: 0n,
      status: 'EXEMPT',
    };
  }

  let dueCents: bigint | null = 0n;
  let ruleLabel = 'Isenta';
  if (effectiveRule.mode === 'FIXED') {
    dueCents = effectiveRule.fixedAmountCents ?? 0n;
    ruleLabel = 'Valor fixo';
  } else if (effectiveRule.mode === 'PERCENT') {
    const units = effectiveRule.percentUnits ?? 0n;
    ruleLabel = `${formatRateUnits(units)}% sobre o cachê original`;
    dueCents = baseFeeCents === null ? null : percentOfCents(baseFeeCents, units);
  }

  const applicable =
    (isExternalManaged &&
      (effectiveRule.mode === 'FIXED'
        ? (effectiveRule.fixedAmountCents ?? 0n) > 0n
        : effectiveRule.mode === 'PERCENT'
          ? (effectiveRule.percentUnits ?? 0n) > 0n
          : false)) ||
    activeEntries.length > 0;

  if (!applicable) {
    return {
      applicable: false,
      mode: 'EXEMPT',
      source: effectiveRule.source,
      ruleLabel: 'Isenta',
      debtorTeamId: effectiveRule.debtorTeamId,
      dueCents: 0n,
      declaredPaidCents: 0n,
      confirmedPaidCents: 0n,
      declaredPendingCents: 0n,
      notLocatedPendingCents: 0n,
      divergentConfirmedCents: 0n,
      remainingToInformCents: 0n,
      remainingToConfirmCents: 0n,
      excessDeclaredCents: 0n,
      excessConfirmedCents: 0n,
      status: 'EXEMPT',
    };
  }

  const remainingToInformCents = dueCents === null ? null : dueCents > declaredPaidCents ? dueCents - declaredPaidCents : 0n;
  const remainingToConfirmCents = dueCents === null ? null : dueCents > confirmedPaidCents ? dueCents - confirmedPaidCents : 0n;
  const excessDeclaredCents = dueCents !== null && declaredPaidCents > dueCents ? declaredPaidCents - dueCents : 0n;
  const excessConfirmedCents = dueCents !== null && confirmedPaidCents > dueCents ? confirmedPaidCents - dueCents : 0n;

  let status: TeamFeeSummary['status'] = 'PENDING';
  if (dueCents === null) status = 'UNKNOWN_BASE';
  else if (divergentConfirmedCents > 0n || excessConfirmedCents > 0n || excessDeclaredCents > 0n) status = 'DIVERGENT';
  else if (notLocatedPendingCents > 0n) status = 'NOT_LOCATED';
  else if (dueCents === 0n && confirmedPaidCents === 0n && declaredPaidCents === 0n) status = 'EXEMPT';
  else if (confirmedPaidCents >= dueCents && dueCents > 0n) status = 'CONFIRMED';
  else if (declaredPaidCents >= dueCents && dueCents > 0n) status = 'DECLARED';
  else if (declaredPaidCents > 0n || confirmedPaidCents > 0n) status = 'PARTIAL';

  return {
    applicable,
    mode: effectiveRule.mode,
    source: effectiveRule.source,
    ruleLabel,
    debtorTeamId: effectiveRule.debtorTeamId,
    dueCents,
    declaredPaidCents,
    confirmedPaidCents,
    declaredPendingCents,
    notLocatedPendingCents,
    divergentConfirmedCents,
    remainingToInformCents,
    remainingToConfirmCents,
    excessDeclaredCents,
    excessConfirmedCents,
    status,
  };
}

// ============================================================================
// Recebimentos, Conferência de Sinal e Parcelas (PF-C07 / D05.2 / ADV17)
// ============================================================================

export type InstallmentInput = Readonly<{
  id: string;
  position: number;
  amountCents: bigint | null;
  percentUnits: bigint | null;
  dueDate: string | null;
}>;

export type SignalInput = Readonly<{
  id: string;
  amountCents: bigint;
  paidAt: string;
  scopeShowIds: readonly string[];
  latestConferenceStatus: 'PENDING' | 'CONFIRMED' | 'MISSING' | null;
  latestConferenceNote: string | null;
}>;

export type ReceiptInput = Readonly<{
  id: string;
  kind: DealReceiptKind;
  signalEvidenceId: string | null;
  installmentId: string | null;
  amountCents: bigint;
  receivedAt: string;
  book: ReceiptBook;
  holderIsNineOrg: boolean;
  holderPersonId: string | null;
  holderName: string | null;
  holderTeamId: string | null;
  originShowId: string | null;
  splitGroupId: string | null;
  note: string | null;
  voided: boolean;
  attributions: Readonly<Record<string, bigint>> | null;
}>;

export type ComputedInstallment = Readonly<{
  id: string;
  position: number;
  scheduledCents: bigint | null;
  dueDate: string | null;
  directPaidCents: bigint;
  absorbedPaidCents: bigint;
  paidCents: bigint;
  refundedCents: bigint;
  netPaidCents: bigint;
  remainingCents: bigint | null;
  payableCents: bigint | null;
  status: 'PAID' | 'PARTIAL' | 'REFUNDED' | 'OPEN' | 'UNKNOWN';
  directQuote: string | null;
}>;

export type ComputedSignal = Readonly<{
  evidenceId: string;
  amountCents: bigint;
  paidAt: string;
  scopeShowIds: readonly string[];
  status: 'PENDING' | 'CONFIRMED' | 'MISSING';
  linkedReceiptIds: readonly string[];
  incoherent: boolean;
  incoherentReason: string | null;
  note: string | null;
}>;

export function computeDealReceiptAccount(input: {
  dealTotalCents: bigint | null;
  showIds: readonly string[];
  installments: readonly InstallmentInput[];
  signals: readonly SignalInput[];
  receipts: readonly ReceiptInput[];
  allCanceled?: boolean;
}) {
  const activeReceipts = input.receipts.filter(r => !r.voided);
  const cashReceipts = activeReceipts.filter(r => r.kind === 'RECEIPT');
  const refunds = activeReceipts.filter(r => r.kind === 'REFUND');
  const finesReceived = activeReceipts.filter(r => r.kind === 'FINE_RECEIVED');
  const finesPaid = activeReceipts.filter(r => r.kind === 'FINE_PAID');

  const grossReceivedCents = cashReceipts.reduce((acc, r) => acc + r.amountCents, 0n);
  const refundedCents = refunds.reduce((acc, r) => acc + r.amountCents, 0n);
  const finesReceivedCents = finesReceived.reduce((acc, r) => acc + r.amountCents, 0n);
  const finesPaidCents = finesPaid.reduce((acc, r) => acc + r.amountCents, 0n);
  const netReceivedCents = grossReceivedCents - refundedCents;

  // Conferência de sinais: cada sinal pode ter um único vínculo canônico (ou grupo split de 1 depósito dividido).
  const computedSignals: ComputedSignal[] = input.signals.map(sig => {
    const linked = cashReceipts.filter(r => r.signalEvidenceId === sig.id);
    const nonSplitGroups = new Set(linked.map(r => r.splitGroupId ?? r.id));
    let incoherent = false;
    let incoherentReason: string | null = null;
    if (nonSplitGroups.size > 1) {
      incoherent = true;
      incoherentReason = 'Mais de um recebimento distinto está vinculado ao mesmo sinal.';
    } else if (linked.length > 0) {
      // Verifica se alguma atribuição do recebimento vinculado foge do escopo do sinal
      for (const r of linked) {
        if (r.attributions) {
          for (const [sid, amt] of Object.entries(r.attributions)) {
            if (amt > 0n && !sig.scopeShowIds.includes(sid)) {
              incoherent = true;
              incoherentReason = 'Recebimento vinculado ao sinal possui atribuição fora do escopo confirmado do sinal.';
            }
          }
        }
      }
    }
    const status: 'PENDING' | 'CONFIRMED' | 'MISSING' =
      linked.length > 0
        ? 'CONFIRMED'
        : sig.latestConferenceStatus === 'MISSING'
          ? 'MISSING'
          : 'PENDING';
    return {
      evidenceId: sig.id,
      amountCents: sig.amountCents,
      paidAt: sig.paidAt,
      scopeShowIds: sig.scopeShowIds,
      status,
      linkedReceiptIds: linked.map(r => r.id),
      incoherent,
      incoherentReason,
      note: sig.latestConferenceNote,
    };
  });

  const hasPendingSignal = computedSignals.some(s => s.status === 'PENDING');
  const hasIncoherentSignal = computedSignals.some(s => s.incoherent);

  // PF-C07: cálculo das parcelas com abatimento direto + absorção de sinal/excedente sem duplicar recebimentos!
  const sortedInsts = [...input.installments].sort((a, b) => a.position - b.position);
  const scheduledList = sortedInsts.map(inst => {
    let scheduled: bigint | null = inst.amountCents;
    if (scheduled === null && inst.percentUnits !== null && input.dealTotalCents !== null) {
      scheduled = percentOfCents(input.dealTotalCents, inst.percentUnits);
    }
    return { inst, scheduled };
  });

  const instIds = new Set(sortedInsts.map(i => i.id));
  const directByInst = new Map<string, bigint>(sortedInsts.map(i => [i.id, 0n]));
  const refundedByInst = new Map<string, bigint>(sortedInsts.map(i => [i.id, 0n]));
  let unlinkedRefundedCents = 0n;
  let overflowPool = 0n;

  for (const r of cashReceipts) {
    if (r.installmentId && instIds.has(r.installmentId)) {
      directByInst.set(r.installmentId, (directByInst.get(r.installmentId) ?? 0n) + r.amountCents);
    } else {
      overflowPool += r.amountCents;
    }
  }
  // CF02: devolução vinculada explicitamente abate a parcela correspondente; devolução sem vínculo nunca é rateada por hipótese.
  for (const rf of refunds) {
    if (rf.installmentId && instIds.has(rf.installmentId)) {
      refundedByInst.set(rf.installmentId, (refundedByInst.get(rf.installmentId) ?? 0n) + rf.amountCents);
    } else {
      unlinkedRefundedCents += rf.amountCents;
    }
  }

  // Primeiro recolhe excessos sobre parcelas específicas no pool de absorção
  const effectiveDirect = new Map<string, bigint>();
  for (const { inst, scheduled } of scheduledList) {
    const dir = directByInst.get(inst.id) ?? 0n;
    if (scheduled !== null && dir > scheduled) {
      effectiveDirect.set(inst.id, scheduled);
      overflowPool += dir - scheduled;
    } else {
      effectiveDirect.set(inst.id, dir);
    }
  }

  // Cascata PF-C07: pool não vinculado (como sinal confirmado sem installmentId) + excedentes abatem parcelas abertas em ordem!
  const absorbedByInst = new Map<string, bigint>();
  for (const { inst, scheduled } of scheduledList) {
    if (scheduled === null || overflowPool <= 0n) {
      absorbedByInst.set(inst.id, 0n);
      continue;
    }
    const dir = effectiveDirect.get(inst.id) ?? 0n;
    const gap = scheduled > dir ? scheduled - dir : 0n;
    const take = overflowPool < gap ? overflowPool : gap;
    absorbedByInst.set(inst.id, take);
    overflowPool -= take;
  }

  const dealRemainingCents =
    input.allCanceled || input.dealTotalCents === null
      ? input.allCanceled ? 0n : null
      : input.dealTotalCents > netReceivedCents
        ? input.dealTotalCents - netReceivedCents
        : 0n;
  const dealExcessCents =
    !input.allCanceled && input.dealTotalCents !== null && netReceivedCents > input.dealTotalCents
      ? netReceivedCents - input.dealTotalCents
      : 0n;

  const computedInstallments: ComputedInstallment[] = scheduledList.map(({ inst, scheduled }) => {
    const directPaid = effectiveDirect.get(inst.id) ?? 0n;
    const absorbedPaid = absorbedByInst.get(inst.id) ?? 0n;
    const paid = directPaid + absorbedPaid;
    const refundedOnInst = refundedByInst.get(inst.id) ?? 0n;
    const netPaid = paid > refundedOnInst ? paid - refundedOnInst : 0n;
    if (scheduled === null) {
      return {
        id: inst.id,
        position: inst.position,
        scheduledCents: null,
        dueDate: inst.dueDate,
        directPaidCents: directPaid,
        absorbedPaidCents: absorbedPaid,
        paidCents: paid,
        refundedCents: refundedOnInst,
        netPaidCents: netPaid,
        remainingCents: null,
        payableCents: null,
        status: refundedOnInst > 0n && netPaid === 0n ? 'REFUNDED' : 'UNKNOWN',
        directQuote: null,
      };
    }
    const remaining = input.allCanceled
      ? 0n
      : scheduled > netPaid
        ? scheduled - netPaid
        : 0n;
    const payable =
      input.allCanceled
        ? 0n
        : dealRemainingCents !== null && remaining > dealRemainingCents
          ? dealRemainingCents
          : remaining;
    const status: ComputedInstallment['status'] =
      refundedOnInst > 0n && netPaid === 0n
        ? 'REFUNDED'
        : input.allCanceled
          ? netPaid > 0n ? 'PARTIAL' : 'OPEN'
          : remaining === 0n
            ? 'PAID'
            : netPaid > 0n
              ? 'PARTIAL'
              : 'OPEN';
    const directQuote =
      !input.allCanceled && !hasPendingSignal && !hasIncoherentSignal && unlinkedRefundedCents === 0n && payable > 0n
        ? JSON.stringify({
            installmentId: inst.id,
            amountCents: payable.toString(),
            netReceivedCents: netReceivedCents.toString(),
          })
        : null;
    return {
      id: inst.id,
      position: inst.position,
      scheduledCents: scheduled,
      dueDate: inst.dueDate,
      directPaidCents: directPaid,
      absorbedPaidCents: absorbedPaid,
      paidCents: paid,
      refundedCents: refundedOnInst,
      netPaidCents: netPaid,
      remainingCents: remaining,
      payableCents: payable,
      status,
      directQuote,
    };
  });

  return {
    grossReceivedCents,
    refundedCents,
    unlinkedRefundedCents,
    netReceivedCents,
    finesReceivedCents,
    finesPaidCents,
    dealRemainingCents,
    dealExcessCents,
    signals: computedSignals,
    installments: computedInstallments,
    hasPendingSignal,
    hasIncoherentSignal,
  };
}

// ============================================================================
// Apuração Econômica e Posição de Fechamento do Show (D04/D05/PF-C05/H12)
// ============================================================================

export type ObligationPaymentInput = Readonly<{
  id: string;
  obligationKind: ObligationKind;
  obligationKey: string;
  settlementType: ObligationSettlementType;
  amountCents: bigint;
  coverageKind?: ObligationCoverageKind;
  coverageCents?: bigint;
  coveragePayerName?: string | null;
  paidAt: string;
  recipientPersonId: string | null;
  recipientName: string;
  destinationSnapshot: string | null;
  destinationTypeSnapshot: string | null;
  divergence: boolean;
  voided: boolean;
}>;

// S37. A troca de gestão muda a cobrança, mas não reabre a venda.
// Só fatos econômicos fixam a origem. Receber um sinal ou pagar um custo
// por conta do Show, isoladamente, não cria comissão ou participação.
export function economicScope(show: {
  economicTerms: readonly { teamId: string; createdAt: Date; feeUnits?: bigint | null; commissionUnits?: bigint | null }[];
  obligationPayments: readonly { teamId: string; recordedAt: Date }[];
  financialClosures: readonly { teamId: string; closedAt: Date; snapshot: unknown }[];
  productionEntries: readonly { ownerTeamId: string; amountCents: bigint | null; costCategory: string; removedAt?: Date | null }[];
}, current: string | null, team: string | null) {
  const facts = [
    ...show.economicTerms.map(t => ({ team: t.teamId, date: t.createdAt })),
    ...show.obligationPayments.map(t => ({ team: t.teamId, date: t.recordedAt })),
    ...show.financialClosures.map(t => {
      const saved = (t.snapshot as { economicTeamId?: string } | null)?.economicTeamId;
      return { team: saved ?? t.teamId, date: t.closedAt };
    }),
  ].sort((a,b) => a.date.getTime() - b.date.getTime());
  const economicTeamId = facts[0]?.team ?? current;
  const ownsEconomics = team !== null && team === economicTeamId;
  // Termos em ordem de versão decrescente. Não liquidar automaticamente
  // remunerações concorrentes do legado sem uma contrapartida definida.
  const latest = new Map([...show.economicTerms].reverse().map(t => [t.teamId, t]));
  const conflictingTerms = [...latest.values()].some(t =>
    t.teamId !== economicTeamId && (t.feeUnits || t.commissionUnits));
  const others = ownsEconomics ? show.productionEntries.filter(e =>
    e.ownerTeamId !== team && !e.removedAt && e.costCategory !== 'EXTERNAL_CLIENT') : [];
  return {
    economicTeamId, ownsEconomics, conflictingTerms,
    otherCostsCents: others.reduce((sum, e) => sum + (e.amountCents ?? 0n), 0n),
    otherCostUnknown: others.some(e => e.amountCents === null),
  };
}

export type ShowEconomicInput = Readonly<{
  scope?: ReturnType<typeof economicScope>;
  settlement?: {
    contractNet: bigint; fines: bigint; outgoing: bigint; custody: bigint;
    localAdjustments: bigint; commonPending: boolean; pendingTeams: string[];
  };
  showId: string;
  phase: FinanceShowPhase;
  confirmed: boolean;
  grossCents: bigint | null;
  commercialComposition: PricingComposition;
  commercialFeeCents: bigint | null;
  commercialLogisticsCents: bigint | null;
  terms: {
    scope: ProductionMode;
    payerIsNineOrg: boolean;
    payerPersonId: string | null;
    payerName: string;
    holderIsNineOrg: boolean;
    holderPersonId: string | null;
    holderName: string;
    feeUnits: bigint | null;
    feeIsNineOrg: boolean;
    feePersonId: string | null;
    feeCreditorName: string;
    feeCreditorDestination: string | null;
    feeCreditorDestinationType: string | null;
    feeSpecific: boolean;
    commissionUnits: bigint | null;
    commissionPersonId: string | null;
    commissionCreditorName: string;
    commissionCreditorDestination: string | null;
    commissionCreditorDestinationType: string | null;
    commissionSpecific: boolean;
    compositionMode: PricingComposition | null;
    baseFeeCents: bigint | null;
    logisticsBudgetCents: bigint | null;
    canceledTermsConfirmed?: boolean;
    canceledFeeCents?: bigint | null;
    canceledCommissionCents?: bigint | null;
  };
  careerRule: CareerRuleSnapshot | null;
  careerPayeeMeta: ReadonlyMap<string, { name: string; destination: string | null; destinationType: string | null }>;
  costs: readonly (EntryCalculationInput & { id: string; name: string })[];
  obligationPayments: readonly ObligationPaymentInput[];
  attributedReceipts: readonly {
    receiptId: string;
    amountCents: bigint;
    book: ReceiptBook;
    holderIsNineOrg: boolean;
    holderPersonId: string | null;
    holderTeamId: string | null;
    receivedAt: string;
  }[];
  refundedForShowCents: bigint;
  finesReceivedForShowCents: bigint;
  finesPaidForShowCents: bigint;
  receiptIssues: readonly string[];
  inboundTransferToShowCents: bigint;
  pendingInboundTransferCents: bigint;
  divergentInboundTransferCents: bigint;
  teamFeeSummary: TeamFeeSummary;
  operatingTeamId: string | null;
  isNineContext: boolean;
}>;

export type ObligationLineSummary = Readonly<{
  key: string;
  kind: ObligationKind;
  label: string;
  creditorPersonId: string | null;
  creditorIsNineOrg: boolean;
  creditorName: string;
  destination: string | null;
  destinationType: string | null;
  units: bigint | null;
  dueCents: bigint;
  paidCents: bigint;
  externalPaidCents: bigint;
  ownSettledCents: bigint;
  coveredCents: bigint;
  remainingCents: bigint;
  ownFee: boolean;
  ownFeeOverdrawn: boolean;
  hasDivergence: boolean;
  directQuote: string | null;
}>;

// Gestão atual e titularidade de um lançamento histórico são informações distintas.
export function resolveShowFinanceTeamId(show: {
  financeMode: ProductionMode;
  financeTeamId: string | null;
}): string | null {
  return show.financeMode === 'EXTERNAL' || show.financeMode === 'INTERNAL'
    ? show.financeTeamId : null;
}

function economicDay(value: Date | string) {
  if (typeof value === 'string' && isCivilDate(value)) return value;
  return todaySaoPaulo(typeof value === 'string' ? new Date(value) : value);
}

// S45: termos versionados e fechamento do próprio livro precedem a referência
// da confirmação. Um sinal posterior nunca desloca uma confirmação já registrada.
export function resolveShowEconomicRuleDate(input: {
  latestTermsSoldDate: string | null | undefined;
  closureSnapshot?: unknown;
  confirmedCivilDate?: string | null;
  confirmedAt: Date | string | null | undefined;
  firstSignalPaidAt: string | null | undefined;
  createdAt: Date | string;
}): string {
  if (input.latestTermsSoldDate) return input.latestTermsSoldDate;
  const snapshot = input.closureSnapshot;
  if (snapshot && typeof snapshot === 'object' && 'soldDate' in snapshot &&
      typeof snapshot.soldDate === 'string' && isCivilDate(snapshot.soldDate)) return snapshot.soldDate;
  if (input.confirmedCivilDate) return input.confirmedCivilDate;
  if (input.confirmedAt) return economicDay(input.confirmedAt);
  return input.firstSignalPaidAt || economicDay(input.createdAt);
}

export type ShowAttributedReceiptInput = {
  receiptId: string;
  amountCents: bigint;
  book: ReceiptBook;
  holderIsNineOrg: boolean;
  holderPersonId: string | null;
  holderTeamId: string | null;
  receivedAt: string;
};

/**
 * Resolve recebimentos atribuídos, devoluções, multas, pendências e repasses canônicos
 * para um par (Show, equipe/livro). Fonte única compartilhada por Financeiro e Relatórios (E74-R01).
 */
export function resolveShowReceiptAndTransferInputs(input: {
  showId: string;
  dealShowIds: readonly string[];
  showFinanceTeams: ReadonlyMap<string, string | null>;
  receiptInputs: readonly ReceiptInput[];
  signals: readonly ComputedSignal[];
  activeTransfers: readonly {
    fromTeamId: string;
    toTeamId: string;
    showId: string | null;
    amountCents: bigint;
    holderDivergent: boolean;
  }[];
  operatingTeamId: string | null;
  nineTeamId: string;
  effectiveScope: ProductionMode;
  payerIsNineOrg: boolean;
  payerPersonId: string | null;
}): {
  settlement: NonNullable<ShowEconomicInput['settlement']>;
  attributedReceipts: ShowAttributedReceiptInput[];
  refundedForShowCents: bigint;
  finesReceivedForShowCents: bigint;
  finesPaidForShowCents: bigint;
  externalHeldForThisShowCents: bigint;
  inboundTransferToShowCents: bigint;
  pendingInboundTransferCents: bigint;
  divergentInboundTransferCents: bigint;
  receiptIssues: string[];
} {
  const isNineContext = input.operatingTeamId === input.nineTeamId;
  const isSharedDeal = input.dealShowIds.length > 1;
  const managing = input.showFinanceTeams.get(input.showId) === input.operatingTeamId;

  let localAdjustments = 0n;
  const receiptIssues: string[] = [];
  const attributedReceipts: ShowAttributedReceiptInput[] = [];
  let refundedForShowCents = 0n;
  let finesReceivedForShowCents = 0n;
  let finesPaidForShowCents = 0n;
  const custody = new Map<string, bigint>();

  for (const r of input.receiptInputs) {
    if (r.voided) continue;
    // A gestão concilia o saldo do cliente. A equipe anterior só conserva sua custódia.
    const custodianTeam = r.holderTeamId ?? (r.book === 'INTERNAL' ? input.nineTeamId : null);
    if (!managing && custodianTeam !== input.operatingTeamId) continue;
    // CF02: devoluções e multas em pacotes usam atribuição explícita ou originShowId; nunca são imputadas 100% em cada irmão!
    if (r.kind === 'REFUND' || r.kind === 'FINE_RECEIVED' || r.kind === 'FINE_PAID') {
      let amountForShow = 0n;
      if (!isSharedDeal) {
        amountForShow = r.amountCents;
      } else if (r.attributions && Object.keys(r.attributions).length > 0) {
        const sumAttr = Object.values(r.attributions).reduce((a, b) => a + b, 0n);
        if (sumAttr > r.amountCents) {
          receiptIssues.push('Atribuições da devolução/multa excedem o valor efetivo.');
          continue;
        }
        amountForShow = r.attributions[input.showId] ?? 0n;
        if (sumAttr < r.amountCents && (isNineContext || amountForShow > 0n)) {
          receiptIssues.push('Há devolução ou multa do pacote com saldo ainda não atribuído entre apresentações.');
        }
      } else if (r.originShowId) {
        amountForShow = r.originShowId === input.showId ? r.amountCents : 0n;
      } else {
        receiptIssues.push('Há devolução ou multa do pacote com atribuição pendente entre as apresentações.');
      }
      if (custodianTeam === input.operatingTeamId) {
        localAdjustments += r.kind === 'FINE_RECEIVED' ? amountForShow : -amountForShow;
      }
      if (r.kind === 'REFUND') {
        refundedForShowCents += amountForShow;
        if (custodianTeam && custodianTeam !== input.operatingTeamId) {
          custody.set(custodianTeam, (custody.get(custodianTeam) ?? 0n) - amountForShow);
        }
      }
      else if (r.kind === 'FINE_RECEIVED') finesReceivedForShowCents += amountForShow;
      else finesPaidForShowCents += amountForShow;
      continue;
    }

    const linkedSignal = r.signalEvidenceId
      ? input.signals.find(s => s.evidenceId === r.signalEvidenceId) ?? null
      : null;
    const scopeIds = linkedSignal ? linkedSignal.scopeShowIds : input.dealShowIds;
    const appliesToShow = scopeIds.includes(input.showId);

    if (linkedSignal?.incoherent && appliesToShow) {
      receiptIssues.push(linkedSignal.incoherentReason ?? 'Vínculo do sinal incoerente.');
      continue;
    }

    let credit = 0n;
    if (!isSharedDeal) {
      credit = appliesToShow ? r.amountCents : 0n;
    } else if (r.attributions && Object.keys(r.attributions).length > 0) {
      const sumAttr = Object.values(r.attributions).reduce((a, b) => a + b, 0n);
      if (sumAttr > r.amountCents) {
        receiptIssues.push('Atribuições do depósito excedem o recebimento efetivo.');
        continue;
      }
      credit = r.attributions[input.showId] ?? 0n;
      if (credit > 0n && !appliesToShow) {
        receiptIssues.push('Atribuição histórica fora do escopo confirmado do sinal.');
      }
      if (sumAttr < r.amountCents && appliesToShow) {
        receiptIssues.push('Depósito do pacote com saldo ainda não atribuído entre apresentações.');
      }
    } else if (scopeIds.length === 1 && scopeIds[0] === input.showId) {
      credit = r.amountCents;
    } else if (r.originShowId === input.showId) {
      credit = r.amountCents;
    } else if (appliesToShow) {
      receiptIssues.push('Depósito do pacote com atribuição a conferir entre as apresentações.');
    }

    if (credit > 0n) {
      const isCrossCustody = Boolean(custodianTeam && custodianTeam !== input.operatingTeamId);
      if (r.book === 'UNKNOWN') {
        receiptIssues.push('Confira onde o recebimento foi recebido (caixa interno ou externo).');
      } else if (isNineContext && input.effectiveScope === 'INTERNAL' && !isCrossCustody) {
        const holderMatches = input.payerIsNineOrg
          ? r.holderIsNineOrg
          : Boolean(input.payerPersonId && r.holderPersonId === input.payerPersonId);
        if (!holderMatches) {
          receiptIssues.push('Confira o titular efetivo do recebimento em relação ao pagador do Show.');
        }
      }
      if (isCrossCustody && custodianTeam) {
        custody.set(custodianTeam, (custody.get(custodianTeam) ?? 0n) + credit);
      }
      attributedReceipts.push({
        receiptId: r.id,
        amountCents: credit,
        book: r.book,
        holderIsNineOrg: r.holderIsNineOrg,
        holderPersonId: r.holderPersonId,
        holderTeamId: custodianTeam,
        receivedAt: r.receivedAt,
      });
    }
  }

  for (const sig of input.signals) {
    if (!managing) continue;
    if (sig.scopeShowIds.includes(input.showId) && sig.status === 'PENDING') {
      receiptIssues.push('Confira o sinal informado antes do fechamento.');
    }
    if (sig.scopeShowIds.includes(input.showId) && sig.incoherent) {
      receiptIssues.push(sig.incoherentReason ?? 'Confira o vínculo do sinal.');
    }
  }

  const inboundToOperating = input.activeTransfers.filter(
    t => t.toTeamId === input.operatingTeamId && (t.showId === input.showId || (!t.showId && !isSharedDeal)),
  );
  const inboundTransferToShowCents = inboundToOperating
    .filter(t => !t.holderDivergent)
    .reduce((acc, t) => acc + t.amountCents, 0n);
  const divergentInboundTransferCents = inboundToOperating
    .filter(t => t.holderDivergent)
    .reduce((acc, t) => acc + t.amountCents, 0n);
  // O repasse de uma equipe não quita a custódia de outra.
  let externalHeldForThisShowCents = 0n;
  let pendingInboundTransferCents = 0n;
  const pendingTeams: string[] = [];
  if (managing) {
    // Uma segunda troca de gestão não desfaz o repasse anterior.
    for (const t of input.activeTransfers) {
      if (t.holderDivergent || (t.showId ? t.showId !== input.showId : isSharedDeal)) continue;
      if (t.toTeamId !== input.operatingTeamId) {
        custody.set(t.toTeamId, (custody.get(t.toTeamId) ?? 0n) + t.amountCents);
      }
    }
    for (const [teamId, held] of custody) {
      if (held <= 0n) continue;
      externalHeldForThisShowCents += held;
      const repassed = input.activeTransfers.reduce((sum, t) =>
        !t.holderDivergent && t.fromTeamId === teamId &&
        (t.showId === input.showId || (!t.showId && !isSharedDeal)) ? sum + t.amountCents : sum, 0n);
      if (held > repassed) {
        pendingInboundTransferCents += held - repassed;
        pendingTeams.push(teamId);
      }
    }
  }

  const outgoing = input.activeTransfers.reduce((sum, t) =>
    t.fromTeamId === input.operatingTeamId && (t.showId === input.showId || (!t.showId && !isSharedDeal))
      ? sum + t.amountCents : sum, 0n);
  const custodyNet = attributedReceipts.reduce((sum, r) =>
    r.holderTeamId === input.operatingTeamId ? sum + r.amountCents : sum, localAdjustments);
  const current = input.showFinanceTeams.get(input.showId);
  // A consulta histórica conserva só as próprias linhas, compartilhando
  // a condição de quitação da apresentação, sem copiar recibos de terceiros.
  const shared = !managing && current ? resolveShowReceiptAndTransferInputs({
    ...input, operatingTeamId: current,
  }).settlement : null;
  const settlement = {
    contractNet: shared?.contractNet ?? attributedReceipts.reduce((sum,r) => sum + r.amountCents, -refundedForShowCents),
    fines: shared?.fines ?? (finesReceivedForShowCents - finesPaidForShowCents),
    pendingTeams, outgoing, localAdjustments, custody: custodyNet + inboundTransferToShowCents - outgoing,
    commonPending: shared?.commonPending ?? (pendingInboundTransferCents > 0n || divergentInboundTransferCents > 0n ||
      input.signals.some(s => s.scopeShowIds.includes(input.showId) && (s.status === 'PENDING' || s.incoherent))),
  };

  return {
    settlement, attributedReceipts,
    refundedForShowCents,
    finesReceivedForShowCents,
    finesPaidForShowCents,
    externalHeldForThisShowCents,
    inboundTransferToShowCents,
    pendingInboundTransferCents,
    divergentInboundTransferCents,
    receiptIssues,
  };
}

export function computeShowFinancePosition(input: ShowEconomicInput) {
  const { terms, grossCents, phase } = input;
  const isCanceled = phase === 'CANCELED';

  // Recebimentos atribuídos líquidos
  const rawAttributedReceived = input.attributedReceipts.reduce((acc, r) => acc + r.amountCents, 0n);
  const netAttributedReceived = rawAttributedReceived - input.refundedForShowCents;
  const ownsEconomics = input.scope?.ownsEconomics ?? true;
  const contractNet = input.settlement?.contractNet ?? netAttributedReceived;
  const activeCosts = input.costs.filter(c => !c.removed && c.costCategory !== 'EXTERNAL_CLIENT');
  const activeObPays = input.obligationPayments.filter(p => !p.voided);
  const isCanceledFullyRefunded =
    isCanceled &&
    contractNet <= 0n &&
    input.finesReceivedForShowCents === 0n;
  const canceledNoMovement =
    isCanceled &&
    rawAttributedReceived === 0n &&
    input.refundedForShowCents === 0n &&
    input.finesReceivedForShowCents === 0n &&
    input.finesPaidForShowCents === 0n &&
    activeCosts.length === 0 &&
    activeObPays.length === 0;
  const canceledNeedsResolution =
    ownsEconomics && isCanceled &&
    !canceledNoMovement &&
    !isCanceledFullyRefunded &&
    !terms.canceledTermsConfirmed;
  const effectiveGrossForResult = isCanceled
    ? contractNet + (input.settlement?.fines ?? (input.finesReceivedForShowCents - input.finesPaidForShowCents))
    : grossCents;

  // 1) Cachê original & Verba logística protegida (D04 / PF-H12 / S42-S44 / ADV17)
  let effectiveComposition: PricingComposition = terms.compositionMode ?? input.commercialComposition;
  let baseFeeCents: bigint | null = null;
  let logisticsBudgetCents: bigint | null = null;

  if (isCanceled) {
    // ADV17: cancelado nunca aplica base/logística original presumida.
    baseFeeCents = isCanceledFullyRefunded
      ? 0n
      : effectiveGrossForResult !== null && effectiveGrossForResult > 0n
        ? effectiveGrossForResult
        : 0n;
    logisticsBudgetCents = 0n;
  } else if (terms.compositionMode) {
    effectiveComposition = terms.compositionMode;
    if (terms.compositionMode === 'FEE' || terms.compositionMode === 'CLIENT_LOGISTICS') {
      baseFeeCents = grossCents;
      logisticsBudgetCents = 0n;
    } else if (terms.compositionMode === 'BREAKDOWN') {
      baseFeeCents = terms.baseFeeCents;
      logisticsBudgetCents = terms.logisticsBudgetCents ?? 0n;
    } else {
      baseFeeCents = terms.baseFeeCents;
      logisticsBudgetCents = terms.logisticsBudgetCents;
    }
  } else if (input.commercialComposition === 'FEE' || input.commercialComposition === 'CLIENT_LOGISTICS') {
    baseFeeCents = grossCents;
    logisticsBudgetCents = 0n;
  } else if (input.commercialComposition === 'BREAKDOWN') {
    baseFeeCents = input.commercialFeeCents;
    logisticsBudgetCents = input.commercialLogisticsCents ?? 0n;
  } else {
    // GLOBAL: respeita complementação parcial explícita, mas NUNCA supõe que todo valor global é cachê sem definição!
    if (input.commercialFeeCents !== null && grossCents !== null) {
      baseFeeCents = input.commercialFeeCents;
      logisticsBudgetCents = input.commercialLogisticsCents ?? (grossCents - input.commercialFeeCents);
    } else {
      baseFeeCents = null;
      logisticsBudgetCents = null;
    }
  }

  // 2) Custos efetivos (fonte única de Produção; sem classificação obrigatória quando não há verba separada — H07/PF-H12)
  const unknownCostCount = activeCosts.filter(c => c.amountCents === null).length;
  const totalCostCents = activeCosts.reduce((acc, c) => acc + (c.amountCents ?? 0n), 0n);
  const logisticsCostCents = activeCosts
    .filter(c => c.costCategory === 'LOGISTICS')
    .reduce((acc, c) => acc + (c.amountCents ?? 0n), 0n);
  const ordinaryCostCents = totalCostCents - logisticsCostCents;
  const logisticsDeltaCents =
    logisticsBudgetCents !== null ? logisticsBudgetCents - logisticsCostCents : null;

  const costsExternalPaidCents = activeCosts.reduce(
    (acc, c) => acc + sumActivePayments(c.payments) + (!isExternalDue(c) && c.amountCents !== null ? c.amountCents : 0n),
    0n,
  );
  // CF03/RF-04: distingue custo econômico de caixa efetivamente consumido pelo titular (OTHER_PAID e divergentes não consomem caixa do titular automaticamente!)
  const otherPaidCostsCents = activeCosts
    .filter(c => c.funding === 'OTHER_PAID' && c.amountCents !== null)
    .reduce((acc, c) => acc + c.amountCents!, 0n);
  const holderCashCostsCents = activeCosts.reduce((acc, c) => {
    if (c.funding === 'OTHER_PAID') return acc;
    const activeNonDivergentCash = c.payments
      .filter(p => !p.voided && !p.divergence && !p.alreadyPaid)
      .reduce((sum, p) => sum + p.amountCents, 0n);
    if (c.funding === 'NINE_PAID' && activeNonDivergentCash === 0n && c.amountCents !== null) {
      return acc + c.amountCents;
    }
    return acc + activeNonDivergentCash;
  }, 0n);
  const costsDueCents = activeCosts
    .map(c => computeEntryBalance(c))
    .filter((b): b is bigint => b !== null && b > 0n)
    .reduce((acc, b) => acc + b, 0n);

  // 3) Fee Nine & Comissão sobre cachê original (D04: nunca inclui verba logística; ADV17: devolução integral = 0 comissão; retenção parcial exige confirmação explícita!)
  let feeUnits: bigint = 0n;
  let commissionUnits: bigint = 0n;
  let feeCents: bigint = 0n;
  let commissionCents: bigint = 0n;

  if (isCanceledFullyRefunded) {
    feeUnits = 0n;
    commissionUnits = 0n;
    feeCents = 0n;
    commissionCents = 0n;
  } else if (isCanceled) {
    feeUnits = 0n;
    commissionUnits = 0n;
    if (terms.canceledTermsConfirmed) {
      feeCents = terms.canceledFeeCents ?? 0n;
      commissionCents = terms.canceledCommissionCents ?? 0n;
    }
  } else {
    feeUnits = terms.feeUnits ?? 0n;
    commissionUnits = terms.commissionUnits ?? 0n;
    feeCents = baseFeeCents !== null ? percentOfCents(baseFeeCents, feeUnits) : 0n;
    commissionCents = baseFeeCents !== null ? percentOfCents(baseFeeCents, commissionUnits) : 0n;
  }

  if (!ownsEconomics) {
    feeUnits = 0n;
    commissionUnits = 0n;
    feeCents = 0n;
    commissionCents = 0n;
  }

  // Taxa Nine Shows devida pela equipe externa quando operando seu próprio financeiro
  const externalTeamFeeDeducted =
    !input.isNineContext &&
    input.teamFeeSummary.applicable &&
    input.operatingTeamId !== null && input.teamFeeSummary.debtorTeamId === input.operatingTeamId &&
    input.teamFeeSummary.dueCents !== null
      ? input.teamFeeSummary.dueCents
      : 0n;

  // 4) Resultado da carreira (D04/PF-H12/RF-04/ADV17): diferença logística entra EXATAMENTE UMA VEZ!
  const resultCents = !ownsEconomics ? 0n :
    effectiveGrossForResult !== null && baseFeeCents !== null
      ? effectiveGrossForResult - totalCostCents - (input.scope?.otherCostsCents ?? 0n) - feeCents - commissionCents - (input.teamFeeSummary.dueCents ?? 0n)
      : null;

  const negativeResult = resultCents !== null && resultCents < 0n;

  // 5) Divisão da carreira (100% determinística por maior resto; zero se resultado <= 0 ou cancelado sem resolução!)
  const careerShares: CareerShareResult[] =
    ownsEconomics && resultCents !== null && !canceledNeedsResolution && input.careerRule && input.careerRule.shares.length > 0
      ? exactShares(resultCents, input.careerRule.shares)
      : [];

  // 6) Caixa disponível para acerto de Fee próprio (PF-C05 / RF-04: nunca inventa transferência bancária nem baixa sem cobertura!)
  const obligationsExternalPaidCents = activeObPays
    .filter(p => p.settlementType !== 'OWN_FEE_SETTLEMENT')
    .reduce((acc, p) => acc + p.amountCents, 0n);
  const obligationsExternalCashConsumedCents = activeObPays
    .filter(p => p.settlementType !== 'OWN_FEE_SETTLEMENT' && !p.divergence)
    .reduce((acc, p) => acc + p.amountCents, 0n);
  const ownSettledTotalCents = activeObPays
    .filter(p => p.settlementType === 'OWN_FEE_SETTLEMENT')
    .reduce((acc, p) => acc + p.amountCents, 0n);
  const coveredTotalCents = activeObPays
    .filter(p => p.settlementType === 'OWN_FEE_SETTLEMENT')
    .reduce((acc, p) => acc + (p.coverageCents ?? 0n), 0n);
  const ownCashSettledCents =
    ownSettledTotalCents > coveredTotalCents ? ownSettledTotalCents - coveredTotalCents : 0n;

  const directHolderReceivedCents = input.attributedReceipts
    .filter(r => {
      if (!input.isNineContext) {
        return r.book === 'EXTERNAL' && (!r.holderTeamId || r.holderTeamId === input.operatingTeamId);
      }
      if (r.book !== 'INTERNAL') return false;
      if (terms.payerIsNineOrg) return r.holderIsNineOrg;
      return Boolean(terms.payerPersonId && r.holderPersonId === terms.payerPersonId);
    })
    .reduce((acc, r) => acc + r.amountCents, 0n);

  const sameHolderAndPayer =
    (terms.holderIsNineOrg && terms.payerIsNineOrg) ||
    (!terms.holderIsNineOrg && !terms.payerIsNineOrg && Boolean(terms.holderPersonId && terms.holderPersonId === terms.payerPersonId));

  const internalHolderReceivedCents =
    terms.scope === 'INTERNAL' && sameHolderAndPayer
      ? directHolderReceivedCents + input.inboundTransferToShowCents - (input.settlement?.outgoing ?? 0n) + (input.settlement?.localAdjustments ?? (-input.refundedForShowCents - input.finesPaidForShowCents + input.finesReceivedForShowCents))
      : 0n;

  const availableCashBeforeOwnFee =
    internalHolderReceivedCents - holderCashCostsCents - obligationsExternalCashConsumedCents;
  const availableForNextOwnFee = availableCashBeforeOwnFee - ownCashSettledCents;

  // 7) Linhas de obrigação (Fee, Comissão, Carreira) — mesa única de pagamentos!
  const lines: ObligationLineSummary[] = [];

  const buildLine = (spec: {
    key: string;
    kind: ObligationKind;
    label: string;
    creditorPersonId: string | null;
    creditorIsNineOrg: boolean;
    creditorName: string;
    destination: string | null;
    destinationType: string | null;
    units: bigint | null;
    dueCents: bigint;
  }) => {
    const pays = activeObPays.filter(p => p.obligationKey === spec.key);
    const paidCents = pays.reduce((acc, p) => acc + p.amountCents, 0n);
    const externalPaidCents = pays
      .filter(p => p.settlementType !== 'OWN_FEE_SETTLEMENT')
      .reduce((acc, p) => acc + p.amountCents, 0n);
    const ownSettledCents = pays
      .filter(p => p.settlementType === 'OWN_FEE_SETTLEMENT')
      .reduce((acc, p) => acc + p.amountCents, 0n);
    const coveredCents = pays
      .filter(p => p.settlementType === 'OWN_FEE_SETTLEMENT')
      .reduce((acc, p) => acc + (p.coverageCents ?? 0n), 0n);
    const ownCashUsedOnLine = ownSettledCents > coveredCents ? ownSettledCents - coveredCents : 0n;
    const settledValidCents = pays.filter(p => !p.divergence).reduce((acc, p) => acc + p.amountCents, 0n);
    const remainingCents = spec.dueCents - settledValidCents;

    const ownFee = Boolean(
      spec.kind === 'FEE' &&
        terms.scope === 'INTERNAL' &&
        sameHolderAndPayer &&
        ((spec.creditorIsNineOrg && terms.payerIsNineOrg) ||
          (!spec.creditorIsNineOrg && !terms.payerIsNineOrg && spec.creditorPersonId === terms.payerPersonId)),
    );
    const ownFeeOverdrawn = Boolean(ownFee && ownCashUsedOnLine > 0n && availableCashBeforeOwnFee < ownCashSettledCents);
    const hasDivergence = pays.some(p => p.divergence) || remainingCents < 0n || ownFeeOverdrawn;

    let directQuote: string | null = null;
    if (remainingCents > 0n && !hasDivergence) {
      if (ownFee) {
        // RF-04: em resultado negativo, nunca baixar Fee próprio por clique direto — exigir revisão/cobertura explícita!
        if ((resultCents === null || resultCents >= 0n) && availableForNextOwnFee >= remainingCents) {
          directQuote = JSON.stringify({
            mode: 'OWN_FEE',
            key: spec.key,
            amountCents: remainingCents.toString(),
            recipientName: spec.creditorName,
          });
        }
      } else if (spec.destination) {
        directQuote = JSON.stringify({
          mode: 'EXTERNAL',
          key: spec.key,
          amountCents: remainingCents.toString(),
          recipientName: spec.creditorName,
          destination: spec.destination,
          destinationType: spec.destinationType || 'PIX',
        });
      }
    }

    lines.push({
      ...spec,
      paidCents,
      externalPaidCents,
      ownSettledCents,
      coveredCents,
      remainingCents,
      ownFee,
      ownFeeOverdrawn,
      hasDivergence,
      directQuote,
    });
  };

  if (feeCents > 0n || activeObPays.some(p => p.obligationKind === 'FEE')) {
    const feeKey = terms.feeIsNineOrg ? 'FEE:nine' : `FEE:${terms.feePersonId ?? 'unknown'}`;
    buildLine({
      key: feeKey,
      kind: 'FEE',
      label: isCanceled ? 'Fee (resolução cancelamento)' : `Fee Nine (${formatRateUnits(feeUnits)}%)`,
      creditorPersonId: terms.feeIsNineOrg ? null : terms.feePersonId,
      creditorIsNineOrg: terms.feeIsNineOrg,
      creditorName: terms.feeCreditorName || 'Nine Shows',
      destination: terms.feeIsNineOrg ? null : terms.feeCreditorDestination,
      destinationType: terms.feeIsNineOrg ? null : terms.feeCreditorDestinationType,
      units: isCanceled ? null : feeUnits,
      dueCents: feeCents,
    });
  }

  if (commissionCents > 0n || activeObPays.some(p => p.obligationKind === 'COMMISSION')) {
    const commKey = `COMMISSION:${terms.commissionPersonId ?? 'unknown'}`;
    buildLine({
      key: commKey,
      kind: 'COMMISSION',
      label: isCanceled ? 'Comissão (resolução cancelamento)' : `Comissão (${formatRateUnits(commissionUnits)}%)`,
      creditorPersonId: terms.commissionPersonId,
      creditorIsNineOrg: false,
      creditorName: terms.commissionCreditorName || 'Vendedor responsável',
      destination: terms.commissionCreditorDestination,
      destinationType: terms.commissionCreditorDestinationType,
      units: isCanceled ? null : commissionUnits,
      dueCents: commissionCents,
    });
  }

  for (const share of careerShares) {
    const meta = input.careerPayeeMeta.get(share.personId);
    buildLine({
      key: `CAREER_SHARE:${share.personId}`,
      kind: 'CAREER_SHARE',
      label: `Carreira · ${share.name} (${formatRateUnits(share.units)}%)`,
      creditorPersonId: share.personId,
      creditorIsNineOrg: false,
      creditorName: meta?.name ?? share.name,
      destination: meta?.destination ?? null,
      destinationType: meta?.destinationType ?? null,
      units: share.units,
      dueCents: share.amountCents,
    });
  }

  // Também incluir qualquer pagamento histórico órfão de obrigação que não está nas linhas atuais
  const coveredKeys = new Set(lines.map(l => l.key));
  for (const p of activeObPays) {
    if (coveredKeys.has(p.obligationKey)) continue;
    coveredKeys.add(p.obligationKey);
    buildLine({
      key: p.obligationKey,
      kind: p.obligationKind,
      label: p.obligationKind === 'CAREER_SHARE' ? `Carreira (histórico) · ${p.recipientName}` : `${p.obligationKind} (histórico)`,
      creditorPersonId: null,
      creditorIsNineOrg: false,
      creditorName: p.recipientName,
      destination: p.destinationSnapshot,
      destinationType: p.destinationTypeSnapshot,
      units: null,
      dueCents: 0n,
    });
  }

  // 8) Pendências bloqueadoras de fechamento individual (D05.5 — nunca bloqueia por campos neutros nem fecha irmãos!)
  const issues: string[] = [...input.receiptIssues];

  if (!input.confirmed) {
    issues.push('Show ainda não confirmado comercialmente.');
  }
  if (phase !== 'ACTIVE' && phase !== 'HISTORICAL' && phase !== 'CANCELED') {
    issues.push('Apresentação adiada ou expirada não entra em fechamento financeiro até definição de situação.');
  }
  if (canceledNoMovement) {
    issues.push('Cancelado sem movimentação ou obrigação financeira — fechamento não necessário.');
  }
  if (canceledNeedsResolution) {
    issues.push('Defina o tratamento econômico do cancelamento (Fee, comissão e destino da retenção/multa, inclusive R$ 0,00 explícito se não aplicável).');
  }
  if (terms.scope === 'NONE' || terms.scope === 'UNASSIGNED') {
    issues.push('Defina o escopo financeiro da apresentação antes de fechar.');
  }
  if (!isCanceled) {
    if (grossCents === null) {
      issues.push('Defina o valor individual desta apresentação antes de fechar.');
    } else if (contractNet !== grossCents) {
      issues.push(
        contractNet > grossCents
          ? 'Recebimento atribuído excede o valor individual do Show.'
          : 'Recebimento individual ainda incompleto.',
      );
    }
    if (ownsEconomics && grossCents !== null && baseFeeCents === null) {
      issues.push('Defina cachê original e verba logística antes do fechamento.');
    }
    if (
      effectiveComposition === 'BREAKDOWN' &&
      grossCents !== null &&
      baseFeeCents !== null &&
      logisticsBudgetCents !== null &&
      baseFeeCents + logisticsBudgetCents !== grossCents
    ) {
      issues.push('A soma de cachê original e verba logística deve corresponder ao valor do Show.');
    }
  } else if (netAttributedReceived < 0n) {
    issues.push('Devolução atribuída excede o recebimento atribuído a esta apresentação.');
  }
  if (unknownCostCount > 0) {
    issues.push('Há custos de Produção com valor a definir.');
  }
  for (const c of activeCosts) {
    const bal = computeEntryBalance(c);
    if (hasPaymentDivergence(c) || (bal !== null && bal > 0n) || (isExternalDue(c) && !c.hasPayee)) {
      issues.push(`Custo pendente · ${c.name}`);
    }
  }
  if (input.scope?.conflictingTerms) {
    issues.push('Existem condições de remuneração registradas em mais de uma equipe. Confira a origem antes de fechar.');
  }
  if (input.scope?.otherCostUnknown) issues.push('Há custos da apresentação ainda sem valor.');
  if (input.settlement?.commonPending && !input.pendingInboundTransferCents && !input.divergentInboundTransferCents) {
    issues.push('Há sinal ou repasse da apresentação a conferir.');
  }
  if (ownsEconomics && !isCanceledFullyRefunded && (!isCanceled || (resultCents !== null && resultCents > 0n))) {
    if (!input.careerRule) {
      issues.push('Configure a regra de participação de carreira (100%) do artista.');
    } else if (!input.careerRule.artistPayeePersonId) {
      issues.push('Identifique a participação própria do artista para o demonstrativo PDF.');
    }
  }
  if (input.pendingInboundTransferCents > 0n) {
    issues.push('Há repasse pendente de outra equipe para esta apresentação.');
  }
  if (input.divergentInboundTransferCents > 0n) {
    issues.push('Há repasse em titular divergente aguardando conciliação.');
  }
  for (const l of lines) {
    if (l.ownFeeOverdrawn) {
      issues.push('Recebimento disponível no titular insuficiente para o Fee próprio acertado.');
    } else if (l.hasDivergence) {
      issues.push(`Conferir divergência ou excedente em ${l.label}.`);
    } else if (l.remainingCents > 0n) {
      issues.push(`${l.ownFee ? 'Falta acertar' : 'Falta pagar'} · ${l.creditorName} (${l.label})`);
    }
  }
  // Taxa Nine Shows aplicável a equipe externa (D05.5: autonomia externa ao informar 100% sem divergência!)
  if (!input.isNineContext && input.teamFeeSummary.applicable && input.operatingTeamId !== null && input.teamFeeSummary.debtorTeamId === input.operatingTeamId) {
    const tf = input.teamFeeSummary;
    if (tf.dueCents === null) issues.push('Base da Taxa Nine Shows ainda não definida.');
    if (tf.excessConfirmedCents > 0n || tf.excessDeclaredCents > 0n) {
      issues.push('Conferir excedente na Taxa Nine Shows.');
    }
    if (tf.divergentConfirmedCents > 0n) {
      issues.push('Conferir titular divergente no recebimento da Taxa Nine Shows.');
    }
    if (tf.notLocatedPendingCents > 0n) {
      issues.push('Conferir pagamento da Taxa Nine Shows não localizado pela Nine.');
    }
    if (tf.remainingToInformCents !== null && tf.remainingToInformCents > 0n) {
      issues.push('Falta informar o pagamento integral da Taxa Nine Shows.');
    }
  }

  const obligationsDueCents = lines.reduce(
    (acc, l) => acc + (l.remainingCents > 0n ? l.remainingCents : 0n),
    0n,
  );
  const totalToPayCents =
    costsDueCents +
    obligationsDueCents +
    (!input.isNineContext &&
    input.teamFeeSummary.applicable &&
    input.operatingTeamId !== null && input.teamFeeSummary.debtorTeamId === input.operatingTeamId &&
    input.teamFeeSummary.remainingToInformCents !== null
      ? input.teamFeeSummary.remainingToInformCents
      : 0n);

  const externalPaidTotalCents = costsExternalPaidCents + obligationsExternalPaidCents;
  const dedupedIssues = [...new Set(issues)];

  return {
    effectiveComposition,
    isCanceled,
    isCanceledFullyRefunded,
    canceledNoMovement,
    ownsEconomics, contractNet,
    canceledNeedsResolution,
    effectiveGrossForResult,
    grossCents,
    baseFeeCents,
    logisticsBudgetCents,
    ordinaryCostCents,
    logisticsCostCents,
    logisticsDeltaCents,
    totalCostCents,
    otherPaidCostsCents,
    holderCashCostsCents,
    unknownCostCount,
    feeUnits,
    feeCents,
    commissionUnits,
    commissionCents,
    externalTeamFeeDeducted,
    resultCents,
    negativeResult,
    careerShares,
    rawAttributedReceived,
    netAttributedReceived,
    costsExternalPaidCents,
    costsDueCents,
    obligationsExternalPaidCents,
    obligationsDueCents,
    ownSettledTotalCents,
    coveredTotalCents,
    ownCashSettledCents,
    externalPaidTotalCents,
    availableCashBeforeOwnFee,
    availableOwnFeeCash: availableForNextOwnFee,
    totalToPayCents,
    lines,
    teamFeeAwaitingNineConfirmation: Boolean(
      !input.isNineContext &&
        input.teamFeeSummary.applicable &&
        input.operatingTeamId !== null && input.teamFeeSummary.debtorTeamId === input.operatingTeamId &&
        input.teamFeeSummary.declaredPendingCents > 0n &&
        (input.teamFeeSummary.remainingToConfirmCents ?? 0n) > 0n,
    ),
    teamFeeNotLocatedNotice: Boolean(
      input.teamFeeSummary.applicable && input.teamFeeSummary.notLocatedPendingCents > 0n,
    ),
    issues: dedupedIssues,
    closeable: dedupedIssues.length === 0,
  };
}

// Helper reutilizável para validar pagamentos de custos (já usados em Production)
export function settledCostAmount(entry: EntryCalculationInput): bigint {
  return sumSettledPayments(entry.payments);
}

// S37: ter fatos próprios preserva a consulta do livro, não transfere a gestão.
export function historicalBooks(show: {
  id?: string;
  productionResources?: readonly { teamId: string }[];
  teamFeeRules?: readonly { debtorTeamId: string | null }[];
  teamFeeEntries?: readonly { debtorTeamId: string | null }[];
  economicTerms?: readonly { teamId: string }[];
  financialClosures?: readonly { teamId: string }[];
  obligationPayments?: readonly { teamId: string }[];
  productionEntries?: readonly { ownerTeamId: string }[];
}, deal?: {
  shows: readonly unknown[];
  receipts: readonly { originShowId: string | null; holderTeamId: string | null; attributions: readonly { values: unknown }[] }[];
  teamTransfers: readonly { showId: string | null; fromTeamId: string; toTeamId: string }[];
}) {
  const books = new Set([
    ...(show.economicTerms ?? []).map(t => t.teamId),
    ...(show.financialClosures ?? []).map(c => c.teamId),
    ...(show.obligationPayments ?? []).map(p => p.teamId),
    ...(show.productionEntries ?? []).map(e => e.ownerTeamId),
    ...(show.productionResources ?? []).map(r => r.teamId),
  ]);
  for (const row of [...show.teamFeeRules ?? [], ...show.teamFeeEntries ?? []]) {
    if (row.debtorTeamId) books.add(row.debtorTeamId);
  }
  if (deal && show.id) {
    for (const receipt of deal.receipts) {
      const values = receipt.attributions[0]?.values;
      const assigned = values && typeof values === 'object' && Object.hasOwn(values, show.id) &&
        Number((values as Record<string, unknown>)[show.id]) > 0;
      if (receipt.holderTeamId && (deal.shows.length === 1 || receipt.originShowId === show.id || assigned)) {
        books.add(receipt.holderTeamId);
      }
    }
    for (const transfer of deal.teamTransfers) {
      if (transfer.showId !== show.id && (transfer.showId || deal.shows.length !== 1)) continue;
      books.add(transfer.fromTeamId);
      books.add(transfer.toTeamId);
    }
  }
  return books;
}

export function onlyBook(books: ReadonlySet<string>): string | null {
  return books.size === 1 ? [...books][0] : null;
}

// O devedor registrado sobrevive a uma troca de gestão financeira. Sem regra,
// somente uma equipe inequívoca nos lançamentos ativos pode identificar a dívida.
export function teamFeeDebtor(show: {
  financeMode: ProductionMode;
  financeTeamId: string | null;
  teamFeeRules: readonly { debtorTeamId: string | null }[];
  teamFeeEntries: readonly { debtorTeamId: string | null; voidedAt?: Date | null }[];
}): string | null {
  const recorded = show.teamFeeRules[0]?.debtorTeamId;
  if (recorded) return recorded;
  const entries = show.teamFeeEntries.filter(e => !e.voidedAt);
  if (entries.length) return onlyBook(new Set(entries.flatMap(e => e.debtorTeamId ? [e.debtorTeamId] : [])));
  return show.financeMode === 'EXTERNAL' ? show.financeTeamId : null;
}


// Termos chegam em ordem decrescente de versão. Uma mudança administrativa
// não cria uma segunda comissão implícita para a mesma venda.
export function commissionBooks(
  terms: readonly { teamId: string; commissionPersonId: string | null }[],
  payments: readonly { teamId: string }[],
  personId: string,
  ownerId: string | null,
  current: string | null,
) {
  const books = new Set(payments.map(p => p.teamId));
  const seen = new Set<string>();
  for (const term of terms) {
    if (seen.has(term.teamId)) continue;
    seen.add(term.teamId);
    if ((term.commissionPersonId ?? ownerId) === personId) books.add(term.teamId);
  }
  if (!books.size && !terms.length && current && ownerId === personId) books.add(current);
  return books;
}
