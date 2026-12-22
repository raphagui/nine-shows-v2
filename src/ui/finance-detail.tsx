'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition } from 'react';
import { formatCentsInput, todaySaoPaulo } from '@/domain/commercial';
import { formatRateUnits } from '@/domain/finance';
import type { getShowFinanceDetail } from '@/server/finance';
import { ContextMenu } from './context-menu';
import { DatePickerInput } from './date-picker';
import { formatDateBr, formatMoney, sendCommand } from './format';
import { ModalDialog } from './modal-dialog';
import { PersonSearchPicker } from './person-search-picker';

type ShowFinanceDetailData = NonNullable<Awaited<ReturnType<typeof getShowFinanceDetail>>>;
type CostRow = ShowFinanceDetailData['costs'][number];
type ObligationRow = ShowFinanceDetailData['obligations'][number];

type ActiveModal =
  | null
  | { kind: 'receipt'; mode: 'RECEIPT' | 'REFUND' | 'FINE_RECEIVED' | 'FINE_PAID' }
  | { kind: 'editReceipt'; receipt: ShowFinanceDetailData['receipts'][number] }
  | { kind: 'attribute'; receipt: ShowFinanceDetailData['receipts'][number] }
  | { kind: 'prices' }
  | { kind: 'terms'; focusField?: 'fee' | 'commission' }
  | { kind: 'costPay'; cost: CostRow }
  | { kind: 'addTeam' }
  | { kind: 'addCost' }
  | { kind: 'editCost'; cost: CostRow }
  | { kind: 'removeCost'; cost: CostRow }
  | { kind: 'voidCostPayment'; cost: CostRow; paymentId: string; label: string }
  | { kind: 'obligationPay'; line: ObligationRow }
  | { kind: 'voidPayment'; paymentId: string; label: string }
  | { kind: 'history'; title: string; subtitle: string; items: Array<{ id: string; paidAt: string; amountCents: string; recipientName: string; destination: string | null; note: string | null; voided: boolean; voidedReason: string | null; recordedByName: string; canVoid: boolean; voidKind: 'obligation' | 'cost'; cost?: CostRow }> }
  | { kind: 'transfer' }
  | { kind: 'teamFeeRule' }
  | { kind: 'teamFeeEntry' }
  | { kind: 'openReview' };

const COST_CAT_LABELS: Record<string, string> = {
  UNCLASSIFIED: 'Ordinário',
  OWN: 'Próprio',
  LOGISTICS: 'Logística',
  EXTERNAL_CLIENT: 'Contratante',
};

const RECEIPT_KIND_LABELS: Record<string, string> = {
  RECEIPT: 'Recebimento',
  REFUND: 'Devolução',
  FINE_RECEIVED: 'Multa recebida',
  FINE_PAID: 'Multa paga',
};

function centsToInput(raw: string | null | undefined): string {
  if (!raw) return '';
  try {
    const v = BigInt(raw);
    if (v < 0n) return '';
    return formatCentsInput(v).replaceAll('.', '');
  } catch {
    return '';
  }
}

function formatUnitsPct(units: string | null | undefined): string {
  if (!units) return '';
  try {
    const out = formatRateUnits(BigInt(units));
    return out === '—' ? '' : out;
  } catch {
    return '';
  }
}

function todayIso(): string {
  return todaySaoPaulo();
}

function makeReqId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function FinanceDetail({
  context,
  detail,
}: {
  context: string | null;
  detail: ShowFinanceDetailData;
}) {
  const router = useRouter();
  const formId = useId();

  const [modal, setModal] = useState<ActiveModal>(null);
  const [modalDirty, setModalDirty] = useState(false);
  const [financeTab, setFinanceTab] = useState<'receipts' | 'payments'>('receipts');
  const financeTabId = useId();
  const receiptTabRef = useRef<HTMLButtonElement>(null);
  const paymentTabRef = useRef<HTMLButtonElement>(null);

  const [saving, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  // O próximo pagamento precisa da cotação atualizada após cada comando.
  const busy = saving || refreshing;
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Form states for modal actions
  const [fAmount, setFAmount] = useState('');
  const [fDate, setFDate] = useState(todayIso());
  const [fBook, setFBook] = useState<'INTERNAL' | 'EXTERNAL' | 'UNKNOWN'>(detail.isNineContext ? 'INTERNAL' : 'EXTERNAL');
  const [fHolderTeamId, setFHolderTeamId] = useState(detail.operatingTeamId);
  const [fNote, setFNote] = useState('');
  const [fReason, setFReason] = useState('');
  const [fDesc, setFDesc] = useState('');
  const [fRecipientName, setFRecipientName] = useState('');
  const [fSelectedPersonId, setFSelectedPersonId] = useState<string | null>(null);
  const [fSelectedIsNineOrg, setFSelectedIsNineOrg] = useState(false);
  const [fConfirmNewPerson, setFConfirmNewPerson] = useState(false);
  const [fCostCategory, setFCostCategory] = useState<'UNCLASSIFIED' | 'OWN' | 'LOGISTICS'>('UNCLASSIFIED');
  const [fDestination, setFDestination] = useState('');
  const [fDestType, setFDestType] = useState<'PIX' | 'OTHER'>('PIX');
  const [fDestChoice, setFDestChoice] = useState<'recorded' | 'current' | 'other'>('recorded');
  const [fMap, setFMap] = useState<Record<string, string>>({});

  // Terms form state
  const [tScope, setTScope] = useState(detail.terms.scope);
  const [tCompMode, setTCompMode] = useState(detail.terms.compositionMode);
  const [tBaseFee, setTBaseFee] = useState(centsToInput(detail.terms.baseFeeCents));
  const [tLogistics, setTLogistics] = useState(centsToInput(detail.terms.logisticsBudgetCents));
  const [tFeePct, setTFeePct] = useState(detail.terms.feePercentFormatted === '—' ? '' : detail.terms.feePercentFormatted);
  const [tCommPct, setTCommPct] = useState(detail.terms.commissionPercentFormatted === '—' ? '' : detail.terms.commissionPercentFormatted);
  const [tCareerRuleId, setTCareerRuleId] = useState(detail.terms.careerRuleId ?? '');
  const [tCanceledConfirmed, setTCanceledConfirmed] = useState(detail.terms.canceledTermsConfirmed);
  const [tCanceledFee, setTCanceledFee] = useState(centsToInput(detail.terms.canceledFeeCents));
  const [tCanceledComm, setTCanceledComm] = useState(centsToInput(detail.terms.canceledCommissionCents));

  // RF-04 explicit coverage state for own-fee settlement on negative result
  const [fCovKind, setFCovKind] = useState<'NONE' | 'COMPANY_ABSORPTION' | 'THIRD_PARTY_ADVANCE'>('NONE');
  const [fCovAmount, setFCovAmount] = useState('');
  const [fCovPayerName, setFCovPayerName] = useState('');

  // Transfer form state
  const [trFromTeam, setTrFromTeam] = useState(detail.participatingTeams.find(t => t.id !== detail.nineTeamId)?.id ?? detail.operatingTeamId);
  const [trToTeam, setTrToTeam] = useState(detail.nineTeamId || detail.operatingTeamId);

  // Team fee rule state
  const [tfMode, setTfMode] = useState<'EXEMPT' | 'FIXED' | 'PERCENT'>(detail.teamFee.mode);
  const [tfFixed, setTfFixed] = useState('');
  const [tfPercent, setTfPercent] = useState('');

  function openModal(next: ActiveModal) {
    setModalDirty(false);
    setFeedback(null);
    setFNote('');
    setFReason('');
    setFDate(todayIso());
    setFSelectedPersonId(null);
    setFSelectedIsNineOrg(false);
    setFConfirmNewPerson(false);
    setFCostCategory('UNCLASSIFIED');

    if (next?.kind === 'transfer') {
      const [source] = detail.custodianTeams;
      const single = detail.custodianTeams.length === 1;
      setTrFromTeam(single ? source : '');
      setTrToTeam(detail.operatingTeamId);
      setFAmount(
        single && detail.receiptsSummary.pendingInboundTransferCents !== '0'
          ? centsToInput(detail.receiptsSummary.pendingInboundTransferCents)
          : '',
      );
    } else if (next?.kind === 'receipt') {
      setFAmount('');
      setFBook(detail.isNineContext ? 'INTERNAL' : 'EXTERNAL');
      setFHolderTeamId(detail.operatingTeamId);
    } else if (next?.kind === 'editReceipt') {
      setFAmount(centsToInput(next.receipt.amountCents));
      setFDate(next.receipt.receivedAt);
      setFBook(next.receipt.book);
      setFHolderTeamId(next.receipt.holderTeamId ?? detail.operatingTeamId);
      setFNote(next.receipt.note ?? '');
    } else if (next?.kind === 'attribute') {
      const existing = next.receipt.attributions ?? {};
      const m: Record<string, string> = {};
      for (const s of detail.siblingShows) {
        m[s.id] = existing[s.id] ? centsToInput(existing[s.id]) : '';
      }
      setFMap(m);
    } else if (next?.kind === 'prices') {
      const m: Record<string, string> = {};
      for (const s of detail.siblingShows) {
        m[s.id] = centsToInput(s.individualPriceCents);
      }
      setFMap(m);
    } else if (next?.kind === 'terms') {
      setTScope(detail.terms.scope);
      setTCompMode(detail.terms.compositionMode);
      setTBaseFee(centsToInput(detail.terms.baseFeeCents));
      setTLogistics(centsToInput(detail.terms.logisticsBudgetCents));
      setTFeePct(detail.terms.feePercentFormatted === '—' ? '' : detail.terms.feePercentFormatted);
      setTCommPct(detail.terms.commissionPercentFormatted === '—' ? '' : detail.terms.commissionPercentFormatted);
      setTCareerRuleId(detail.terms.careerRuleId ?? '');
      setTCanceledConfirmed(detail.terms.canceledTermsConfirmed);
      setTCanceledFee(centsToInput(detail.terms.canceledFeeCents));
      setTCanceledComm(centsToInput(detail.terms.canceledCommissionCents));
    } else if (next?.kind === 'costPay') {
      setFAmount(centsToInput(next.cost.balanceCents));
      setFRecipientName(next.cost.paymentDetails.recipientName);
      setFDestination(next.cost.paymentDetails.recorded.destination);
      setFDestType(next.cost.paymentDetails.recorded.destinationType === 'OTHER' ? 'OTHER' : 'PIX');
      setFDestChoice('recorded');
    } else if (next?.kind === 'addTeam') {
      setFDesc('');
      setFAmount('');
      setFRecipientName('');
      setFDestination('');
      setFDestType('PIX');
    } else if (next?.kind === 'addCost') {
      setFDesc('');
      setFAmount('');
      setFRecipientName('');
      setFDestination('');
      setFDestType('PIX');
    } else if (next?.kind === 'editCost') {
      setFDesc(next.cost.description || next.cost.name);
      setFAmount(centsToInput(next.cost.amountCents));
      setFRecipientName(next.cost.paymentDetails.recipientName || '');
      setFDestination(next.cost.paymentDetails.recorded.destination || '');
      setFDestType(next.cost.paymentDetails.recorded.destinationType === 'OTHER' ? 'OTHER' : 'PIX');
      setFCostCategory(
        next.cost.costCategory === 'OWN' || next.cost.costCategory === 'LOGISTICS'
          ? next.cost.costCategory
          : 'UNCLASSIFIED',
      );
      setFNote(next.cost.note ?? '');
    } else if (next?.kind === 'obligationPay') {
      setFAmount(centsToInput(next.line.remainingCents));
      setFRecipientName(next.line.creditorName);
      setFDestination(next.line.destination ?? '');
      setFDestType(next.line.destinationType === 'OTHER' ? 'OTHER' : 'PIX');
      setFCovKind('NONE');
      setFCovAmount('');
      setFCovPayerName('');
    } else if (next?.kind === 'teamFeeRule') {
      setTfMode(detail.teamFee.mode);
      setTfFixed('');
      setTfPercent('');
    } else if (next?.kind === 'teamFeeEntry') {
      setFAmount(centsToInput(detail.teamFee.remainingToInformCents ?? detail.teamFee.dueCents));
    }
    setModal(next);
  }

  async function runAction(action: string, payload: Record<string, unknown>, okText: string) {
    setBusy(true);
    setFeedback(null);
    const res = await sendCommand(action, { context, ...payload });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.message });
      return false;
    }
    setModal(null);
    setModalDirty(false);
    setFeedback({ kind: 'ok', text: okText });
    startRefresh(() => router.refresh());
    return true;
  }

  async function copyPix(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(k => (k === key ? null : k)), 1800);
    } catch {
      setFeedback({ kind: 'error', text: 'Não foi possível copiar automaticamente. Selecione a chave manualmente.' });
    }
  }

  async function confirmSignal(evidenceId: string) {
    await runAction(
      'finance.signal.review',
      {
        showId: detail.id,
        evidenceId,
        status: 'CONFIRMED',
        book: detail.isNineContext ? 'INTERNAL' : 'EXTERNAL',
        holderIsNineOrg: detail.isNineContext,
        holderTeamId: detail.isNineContext ? detail.nineTeamId : detail.operatingTeamId,
      },
      'Sinal confirmado e consolidado nos recebimentos (sem duplicar caixa).',
    );
  }

  async function markSignalMissing(evidenceId: string) {
    await runAction(
      'finance.signal.review',
      {
        showId: detail.id,
        evidenceId,
        status: 'MISSING',
        note: 'Sinal informado não localizado no extrato até o momento',
      },
      'Sinal sinalizado como não localizado. O Show continua confirmado comercialmente.',
    );
  }

  async function markInstallmentDirect(inst: ShowFinanceDetailData['installments'][number]) {
    if (!inst.directQuote) return;
    await runAction(
      'finance.receipt.markReceived',
      {
        showId: detail.id,
        installmentId: inst.id,
        requestId: makeReqId(`inst-${inst.id.slice(0, 8)}`),
        date: todayIso(),
        quote: inst.directQuote,
        book: detail.isNineContext ? 'INTERNAL' : 'EXTERNAL',
        holderIsNineOrg: detail.isNineContext,
        holderTeamId: detail.isNineContext ? detail.nineTeamId : detail.operatingTeamId,
      },
      `Parcela ${inst.position} marcada como recebida.`,
    );
  }

  async function changeCostCategory(cost: CostRow, nextCategory: 'UNCLASSIFIED' | 'OWN' | 'LOGISTICS') {
    await runAction(
      'production.entry.save',
      {
        showId: detail.id,
        area: 'financeiro',
        entryId: cost.id,
        entryRevision: cost.revision,
        kind: cost.kind,
        description: cost.description || cost.name,
        amount: centsToInput(cost.amountCents),
        costCategory: nextCategory,
      },
      `Classificação atualizada para ${COST_CAT_LABELS[nextCategory]}.`,
    );
  }

  async function markCostDirect(cost: CostRow) {
    if (!cost.directPaymentQuote) return;
    await runAction(
      'production.payment.markPaid',
      {
        showId: detail.id,
        entryId: cost.id,
        requestId: makeReqId(`cp-${cost.id.slice(0, 8)}`),
        date: todayIso(),
        quote: cost.directPaymentQuote.serialized,
      },
      `Pagamento de ${cost.name} registrado.`,
    );
  }

  async function markObligationDirect(line: ObligationRow) {
    if (!line.directQuote) return;
    await runAction(
      'finance.obligation.payment.markPaid',
      {
        showId: detail.id,
        obligationKind: line.kind,
        obligationKey: line.key,
        requestId: makeReqId('ob'),
        date: todayIso(),
        quote: line.directQuote,
      },
      line.ownFee ? 'Fee próprio acertado com registro auditado.' : `Pagamento de ${line.creditorName} registrado.`,
    );
  }

  async function closeShowNow() {
    await runAction(
      'finance.show.close',
      {
        showId: detail.id,
        requestId: makeReqId(`close-${detail.id.slice(0, 8)}`),
      },
      'Apresentação fechada e demonstrativo PDF privado emitido para o Artista.',
    );
  }

  async function handleModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!modal || modal.kind === 'history') return;
    if (modal.kind === 'receipt') {
      await runAction(
        'finance.receipt.save',
        {
          showId: detail.id,
          requestId: makeReqId('rec'),
          kind: modal.mode,
          amount: fAmount,
          date: fDate,
          book: fBook,
          holderIsNineOrg: fBook === 'INTERNAL',
          holderTeamId: fBook === 'INTERNAL' ? detail.nineTeamId : fBook === 'EXTERNAL' ? fHolderTeamId : null,
          originShowId: detail.id,
          note: fNote || null,
        },
        `${RECEIPT_KIND_LABELS[modal.mode]} registrado.`,
      );
    } else if (modal.kind === 'editReceipt') {
      await runAction(
        'finance.receipt.save',
        {
          showId: detail.id,
          receiptId: modal.receipt.id,
          receiptRevision: modal.receipt.revision,
          kind: modal.receipt.kind,
          amount: fAmount,
          date: fDate,
          book: fBook,
          holderIsNineOrg: fBook === 'INTERNAL',
          holderTeamId: fBook === 'INTERNAL' ? detail.nineTeamId : fBook === 'EXTERNAL' ? fHolderTeamId : null,
          note: fNote || null,
          reason: fReason || null,
        },
        'Recebimento atualizado.',
      );
    } else if (modal.kind === 'attribute') {
      await runAction(
        'finance.receipt.attribute',
        {
          showId: detail.id,
          receiptId: modal.receipt.id,
          values: fMap,
          reason: fReason || 'Distribuição do recebimento entre apresentações do pacote',
        },
        'Atribuição do recebimento salva.',
      );
    } else if (modal.kind === 'prices') {
      await runAction(
        'finance.prices.save',
        {
          showId: detail.id,
          values: fMap,
          reason: fReason || 'Definição econômica de valores individuais do pacote',
        },
        'Valores individuais do pacote atualizados no Financeiro.',
      );
    } else if (modal.kind === 'terms') {
      const termsPayload: Record<string, unknown> = {
        showId: detail.id,
        scope: tScope,
        compositionMode: tCompMode,
        baseFee: tCompMode === 'BREAKDOWN' ? tBaseFee : null,
        logisticsBudget: tCompMode === 'BREAKDOWN' ? tLogistics : null,
        feePercent: tFeePct || '0',
        commissionPercent: tCommPct || '0',
        careerRuleId: tCareerRuleId || null,
        reason: fReason || null,
      };
      if (detail.phase === 'CANCELED') {
        termsPayload.canceledTermsConfirmed = tCanceledConfirmed;
        termsPayload.canceledFee = tCanceledFee || '0,00';
        termsPayload.canceledCommission = tCanceledComm || '0,00';
      }
      await runAction('finance.terms.save', termsPayload, 'Condições econômicas do Show atualizadas.');
    } else if (modal.kind === 'costPay') {
      const payload: Record<string, unknown> = {
        showId: detail.id,
        entryId: modal.cost.id,
        requestId: makeReqId('cp'),
        amount: fAmount,
        date: fDate,
        recipientName: fRecipientName,
        destination: fDestination || null,
        destinationType: fDestType,
        note: fNote || null,
      };
      if (modal.cost.paymentDetails.divergent) {
        payload.destinationChoice = fDestChoice;
        payload.destinationVersion = modal.cost.paymentDetails.version;
        if (fDestChoice === 'recorded') {
          payload.destination = modal.cost.paymentDetails.recorded.destination || null;
          payload.destinationType = modal.cost.paymentDetails.recorded.destinationType || 'PIX';
        } else if (fDestChoice === 'current') {
          payload.destination = modal.cost.paymentDetails.current.destination || null;
          payload.destinationType = modal.cost.paymentDetails.current.destinationType || 'PIX';
        }
      }
      if (modal.cost.paymentDetails.recipientName === 'Nine Shows') {
        payload.alreadyPaid = true;
      }
      await runAction('production.payment.record', payload, 'Pagamento de custo registrado.');
    } else if (modal.kind === 'addTeam') {
      await runAction(
        'production.entry.save',
        {
          showId: detail.id,
          area: 'financeiro',
          requestId: makeReqId('ft'),
          kind: 'TEAM',
          personId: fSelectedPersonId,
          personQuery: fSelectedPersonId ? null : (fRecipientName || null),
          createPerson: !fSelectedPersonId && Boolean(fRecipientName.trim()),
          confirmNewPerson: fConfirmNewPerson,
          description: fDesc,
          amount: fAmount || null,
          destination: fDestination || null,
          destinationType: fDestType,
          destinationProvided: Boolean(fDestination),
          costCategory: fCostCategory,
          note: fNote || null,
        },
        'Profissional adicionado à mesa financeira.',
      );
    } else if (modal.kind === 'addCost') {
      await runAction(
        'production.entry.save',
        {
          showId: detail.id,
          area: 'financeiro',
          requestId: makeReqId('fc'),
          kind: 'EXPENSE',
          description: fDesc,
          amount: fAmount || null,
          receiverId: fSelectedPersonId,
          receiverIsNineOrg: fSelectedIsNineOrg,
          receiverQuery: fSelectedPersonId || fSelectedIsNineOrg ? null : (fRecipientName || null),
          destination: fDestination || null,
          destinationType: fDestType,
          destinationProvided: Boolean(fDestination),
          costCategory: fCostCategory,
          nineCost: fSelectedIsNineOrg,
          note: fNote || null,
        },
        'Despesa registrada na mesa financeira.',
      );
    } else if (modal.kind === 'editCost') {
      await runAction(
        'production.entry.save',
        {
          showId: detail.id,
          area: 'financeiro',
          entryId: modal.cost.id,
          entryRevision: modal.cost.revision,
          kind: modal.cost.kind,
          description: fDesc,
          amount: fAmount || null,
          destination: fDestination || null,
          destinationType: fDestType,
          destinationProvided: Boolean(fDestination),
          costCategory: fCostCategory,
          note: fNote || null,
        },
        'Lançamento atualizado.',
      );
    } else if (modal.kind === 'removeCost') {
      await runAction(
        'production.entry.remove',
        {
          showId: detail.id,
          area: 'financeiro',
          entryId: modal.cost.id,
          entryRevision: modal.cost.revision,
          note: fReason,
        },
        'Custo retirado com registro auditado.',
      );
    } else if (modal.kind === 'voidCostPayment') {
      await runAction(
        'production.payment.void',
        {
          showId: detail.id,
          entryId: modal.cost.id,
          paymentId: modal.paymentId,
          onlyWrongRecord: true,
          note: fReason,
        },
        'Pagamento de custo desfeito. Confira o saldo antes de corrigir.',
      );
    } else if (modal.kind === 'obligationPay') {
      const obPayload: Record<string, unknown> = {
        showId: detail.id,
        requestId: makeReqId('obp'),
        obligationKind: modal.line.kind,
        obligationKey: modal.line.key,
        creditorPersonId: modal.line.creditorPersonId,
        creditorIsNineOrg: modal.line.creditorIsNineOrg,
        ownFeeSettlement: modal.line.ownFee,
        amount: fAmount,
        date: fDate,
        recipientName: fRecipientName || modal.line.creditorName,
        destination: modal.line.ownFee ? null : (fDestination || null),
        destinationType: modal.line.ownFee ? null : fDestType,
        note: fNote || null,
      };
      if (modal.line.ownFee && fCovKind !== 'NONE') {
        obPayload.coverageKind = fCovKind;
        obPayload.coverageAmount = fCovAmount || null;
        obPayload.coveragePayerName = fCovPayerName || null;
      }
      await runAction(
        'finance.obligation.payment.record',
        obPayload,
        modal.line.ownFee ? 'Acerto de Fee próprio registrado.' : 'Pagamento registrado.',
      );
    } else if (modal.kind === 'transfer') {
      await runAction(
        'finance.transfer.save',
        {
          showId: detail.id,
          requestId: makeReqId('trf'),
          fromTeamId: trFromTeam,
          toTeamId: trToTeam,
          targetShowId: detail.id,
          amount: fAmount,
          date: fDate,
          holderIsNineOrg: trToTeam === detail.nineTeamId,
          note: fNote || null,
        },
        'Repasse real entre equipes registrado.',
      );
    } else if (modal.kind === 'teamFeeRule') {
      await runAction(
        'finance.teamFee.override',
        {
          showId: detail.id,
          mode: tfMode,
          fixedAmount: tfMode === 'FIXED' ? tfFixed : null,
          percent: tfMode === 'PERCENT' ? tfPercent : null,
          reason: fReason || null,
        },
        'Regra de Taxa Nine Shows atualizada.',
      );
    } else if (modal.kind === 'teamFeeEntry') {
      await runAction(
        'finance.teamFee.entry.record',
        {
          showId: detail.id,
          requestId: makeReqId('tfe'),
          amount: fAmount,
          date: fDate,
          holderIsNineOrg: true,
          note: fNote || null,
        },
        detail.canReviewTeamFeeEntry
          ? 'Recebimento da Taxa Nine Shows registrado e confirmado.'
          : 'Pagamento da Taxa Nine Shows informado para conferência da Nine.',
      );
    } else if (modal.kind === 'voidPayment') {
      await runAction(
        'finance.obligation.payment.void',
        {
          showId: detail.id,
          paymentId: modal.paymentId,
          reason: fReason,
          onlyWrongRecord: true,
        },
        'Registro desfeito. Confira o saldo antes de registrar a correção.',
      );
    } else if (modal.kind === 'openReview') {
      await runAction(
        'finance.show.review.open',
        { showId: detail.id, reason: fReason },
        'Revisão contextual aberta. A versão anterior e seu PDF permanecem preservados.',
      );
    }
  }

  const parts = ([
    ['Custos', detail.economics.totalCostCents, '#89978a'],
    ['Fee', detail.economics.feeCents, '#9886bc'],
    ['Comissão', detail.economics.commissionCents, '#d1ad52'],
    ['Taxa Nine', detail.economics.externalTeamFeeDeductedCents, '#bf7556'],
    ['Carreira', detail.economics.resultCents, '#a4ce50'],
  ] as const).filter(([label, value]) => value !== null && (label !== 'Taxa Nine' || value !== '0'));

  const latestClosure = detail.closures[0] ?? null;
  const reconcileOpen = detail.canReconcile && !detail.isClosed;
  const editableOpen = detail.canEdit && !detail.isClosed;

  const feeCommLines = detail.obligations.filter(l => l.kind === 'FEE' || l.kind === 'COMMISSION');
  const careerLines = detail.obligations.filter(l => l.kind === 'CAREER_SHARE');
  const feeCommSubtotal = feeCommLines.reduce((acc, l) => acc + BigInt(l.dueCents), 0n).toString();
  const careerSubtotal =
    detail.economics.resultCents !== null
      ? detail.economics.resultCents
      : careerLines.reduce((acc, l) => acc + BigInt(l.dueCents), 0n).toString();

  const receivedProgressPct = (() => {
    if (!detail.dealTotalCents || !detail.receiptsSummary.netReceivedCents) return null;
    const total = BigInt(detail.dealTotalCents);
    if (total <= 0n) return null;
    const net = BigInt(detail.receiptsSummary.netReceivedCents);
    const pct = Number((net * 100n) / total);
    return Math.max(0, Math.min(100, pct));
  })();

  function openCostHistory(cost: CostRow) {
    openModal({
      kind: 'history',
      title: `Histórico de pagamentos · ${cost.name}`,
      subtitle: `${cost.payments.filter(p => !p.voided).length} lançamento(s) ativo(s)`,
      items: cost.payments.map(p => ({
        id: p.id,
        paidAt: p.paidAt,
        amountCents: p.amountCents,
        recipientName: p.recipientName,
        destination: p.destination,
        note: p.note,
        voided: p.voided,
        voidedReason: p.voidedReason,
        recordedByName: p.recordedByName,
        canVoid: reconcileOpen && !p.voided && !p.divergence,
        voidKind: 'cost' as const,
        cost,
      })),
    });
  }

  function openObligationHistory(line: ObligationRow) {
    openModal({
      kind: 'history',
      title: `Histórico · ${line.creditorName}`,
      subtitle: line.label,
      items: line.payments.map(p => ({
        id: p.id,
        paidAt: p.paidAt,
        amountCents: p.amountCents,
        recipientName: p.recipientName,
        destination: p.destination,
        note: p.note,
        voided: p.voided,
        voidedReason: p.voidedReason,
        recordedByName: p.recordedByName,
        canVoid: detail.canSettle && !detail.isClosed && !p.voided && !p.divergence,
        voidKind: 'obligation' as const,
      })),
    });
  }

  function renderPixCell(key: string, pix: string | null | undefined) {
    if (!pix) return <span className="muted">—</span>;
    return (
      <span className="fin-pix-inline">
        <code className="pix-code">{pix}</code>
        <button
          type="button"
          className="fin-copy-btn"
          aria-label={`Copiar chave ${pix}`}
          title={copiedKey === key ? 'Pix copiado!' : 'Copiar Pix'}
          onClick={() => copyPix(key, pix)}
        >
          {copiedKey === key ? '✓' : '⧉'}
        </button>
      </span>
    );
  }

  const teamFeeSection = (detail.isExternalManaged || detail.teamFee.applicable) && (
    <section className="panel inset stack" aria-label="Taxa Nine Shows de operação externa">
      <div className="section-head">
        <div>
          <h2>Taxa Nine Shows</h2>
          <p className="muted">
            Regra vigente: <strong>{detail.teamFee.ruleLabel}</strong>
            {detail.teamFee.applicable ? ` · Devido: ${formatMoney(detail.teamFee.dueCents)}` : ' · Sem obrigação'}
          </p>
        </div>
        <div className="row-actions">
          {detail.canManageTeamFeeRule && (
            <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'teamFeeRule' })}>
              Configurar taxa
            </button>
          )}
          {detail.teamFee.applicable && detail.canReconcile && (
            <button type="button" className="button small" onClick={() => openModal({ kind: 'teamFeeEntry' })}>
              {detail.canReviewTeamFeeEntry ? '+ Registrar recebimento' : 'Informar pagamento da taxa'}
            </button>
          )}
        </div>
      </div>
      {detail.teamFee.entries.filter(e => !e.voided).map(entry => (
        <div key={entry.id} className="sub-card fin-line-row">
          <div>
            <strong>{formatMoney(entry.amountCents)}</strong> em {formatDateBr(entry.paidAt)} · {entry.holderName}
            {entry.note && <small className="muted"> · {entry.note}</small>}
            {entry.conferenceNote && <small className="muted"> · {entry.conferenceNote}</small>}
          </div>
          <div className="row-actions">
            <span
              className={`pill ${
                entry.conferenceStatus === 'CONFIRMED'
                  ? 'confirmed'
                  : entry.conferenceStatus === 'NOT_LOCATED'
                    ? 'canceled'
                    : 'negotiation'
              }`}
            >
              {entry.conferenceStatus === 'CONFIRMED'
                ? 'Confirmado'
                : entry.conferenceStatus === 'NOT_LOCATED'
                  ? 'Não localizado'
                  : 'Informado · aguardando Nine'}
            </span>
            {detail.canReviewTeamFeeEntry && entry.status === 'DECLARED' && (
              <>
                <button
                  type="button"
                  className="button small"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      'finance.teamFee.entry.review',
                      { showId: detail.id, entryId: entry.id, decision: 'CONFIRMED', holderIsNineOrg: true },
                      'Taxa Nine Shows confirmada.',
                    )
                  }
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  className="button quiet small"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      'finance.teamFee.entry.review',
                      { showId: detail.id, entryId: entry.id, decision: 'NOT_LOCATED' },
                      'Pagamento sinalizado como não localizado.',
                    )
                  }
                >
                  Não localizado
                </button>
              </>
            )}
          </div>
        </div>
      ))}
    </section>
  );

  const modalTitle = !modal
    ? ''
    : modal.kind === 'receipt'
      ? `Registrar ${RECEIPT_KIND_LABELS[modal.mode]}`
      : modal.kind === 'editReceipt'
        ? 'Corrigir recebimento'
        : modal.kind === 'attribute'
          ? 'Distribuir recebimento entre apresentações'
          : modal.kind === 'prices'
            ? 'Definir valores individuais do pacote'
            : modal.kind === 'terms'
              ? 'Editar condições econômicas do Show'
              : modal.kind === 'costPay'
                ? `Registrar pagamento · ${modal.cost.name}`
                : modal.kind === 'addTeam'
                  ? 'Adicionar profissional'
                  : modal.kind === 'addCost'
                    ? 'Adicionar despesa'
                    : modal.kind === 'editCost'
                      ? `Editar lançamento · ${modal.cost.name}`
                      : modal.kind === 'removeCost'
                        ? `Retirar custo · ${modal.cost.name}`
                        : modal.kind === 'voidCostPayment'
                          ? 'Desfazer pagamento de custo'
                          : modal.kind === 'obligationPay'
                            ? `${modal.line.ownFee ? 'Acertar' : 'Registrar pagamento'} · ${modal.line.creditorName}`
                            : modal.kind === 'transfer'
                              ? 'Registrar repasse entre equipes'
                              : modal.kind === 'teamFeeRule'
                                ? 'Configurar Taxa Nine Shows'
                                : modal.kind === 'teamFeeEntry'
                                  ? 'Registrar pagamento da Taxa Nine Shows'
                                  : modal.kind === 'voidPayment'
                                    ? 'Desfazer registro incorreto'
                                    : modal.kind === 'history'
                                      ? modal.title
                                      : 'Abrir revisão pós-fechamento';

  return (
    <div className="stack fin-actions">
      <div className="fin-breadcrumbs">
        <Link href="/financeiro" prefetch={false} className="back">
          ‹ Financeiro
        </Link>
        <div className="row-actions">
          <Link href={`/producao/${detail.id}`} prefetch={false} className="button quiet small">
            Ver Produção
          </Link>
          <Link href={`/comercial/${detail.dealId}`} prefetch={false} className="button quiet small">
            Ver acordo comercial
          </Link>
          {detail.canManageCareerRule && (
            <Link href={`/artistas/${detail.artistId}`} prefetch={false} className="button quiet small">
              Perfil do artista ↗
            </Link>
          )}
        </div>
      </div>

      <header className="fin-head">
        <div>
          <p className="eyebrow">
            Ficha financeira · {detail.artistName} · {detail.clientName}
            {detail.showOperatingTeam ? ` · ${detail.participatingTeams.find(t => t.id === detail.operatingTeamId)?.name ?? 'Financeiro'}` : ''}
            {detail.isSharedDeal ? ` · Pacote (${detail.siblingShows.length} Shows)` : ''}
          </p>
          <div className="fin-title-row">
            <h1>{detail.title}</h1>
            {detail.phase === 'CANCELED' ? (
              <span className="pill canceled">Cancelado</span>
            ) : detail.isClosed && latestClosure ? (
              <span className="pill confirmed">Fechado v{latestClosure.version}</span>
            ) : latestClosure?.reviewOpen ? (
              <span className="pill negotiation">Revisão aberta (v{latestClosure.version})</span>
            ) : (
              <span className="pill confirmed">Confirmado</span>
            )}
          </div>
          <p className="muted">
            {formatDateBr(detail.commercialDate)}
            {detail.clockTime ? ` às ${detail.clockTime}` : ''}
            {detail.city ? ` · ${detail.city}${detail.region ? '/' + detail.region : ''}` : ''}
            {detail.venueName ? ` · ${detail.venueName}` : ''}
          </p>
        </div>
      </header>

      {!detail.canEdit && detail.canReconcile && (
        <p className="notice">
          Histórico da sua equipe. Você pode conferir e corrigir os lançamentos anteriores; novos lançamentos ficam com o Financeiro responsável.
        </p>
      )}
      {!modal && feedback && (
        <p className={`notice ${feedback.kind === 'ok' ? 'success' : 'error'}`} role="status">
          {feedback.text}
        </p>
      )}

      {detail.isClosed && latestClosure && (
        <div className="notice success fin-banner" role="status">
          <div>
            <strong>Fechamento v{latestClosure.version} concluído</strong> em {formatDateBr(todaySaoPaulo(new Date(latestClosure.closedAt)))} por {latestClosure.closedByName}.
            Os registros ficam preservados até abertura explícita de revisão.
          </div>
          {latestClosure.artistDocument && (
            <a href={`/api/foundation/documents/${latestClosure.artistDocument.id}`} className="button small">
              Baixar PDF do Artista (v{latestClosure.version})
            </a>
          )}
        </div>
      )}

      {latestClosure?.reviewOpen && (
        <div className="notice fin-banner" role="status">
          <div>
            <strong>Revisão contextual aberta sobre v{latestClosure.version}:</strong>{' '}
            {latestClosure.reviewReason ?? 'Alteração posterior ao fechamento'}. A versão v{latestClosure.version} e seu PDF seguem imutáveis.
          </div>
        </div>
      )}

      {detail.phase === 'CANCELED' && (
        <div className="notice fin-banner" role="status">
          <div>
            <strong>Show cancelado:</strong> concilie devoluções, eventuais multas efetivas e custos reais nesta mesma mesa.
            Nenhuma retenção, multa ou comissão é presumida automaticamente.
          </div>
        </div>
      )}

      {detail.delivery && detail.delivery.lateAdjustmentsCount > 0 && !detail.isClosed && (
        <div className="notice fin-banner" role="status">
          <div>
            <strong>Ajuste pós-entrega da Produção:</strong> {detail.delivery.lateAdjustmentsCount}{' '}
            {detail.delivery.lateAdjustmentsCount === 1
              ? 'alteração registrada (inclusão, ajuste ou retirada)'
              : 'alterações registradas (inclusões, ajustes ou retiradas)'}{' '}
            após a entrega original de{' '}
            {formatDateBr(todaySaoPaulo(new Date(detail.delivery.deliveredAt)))}
            {detail.delivery.lateRemovedCount > 0
              ? ` · ${detail.delivery.lateRemovedCount} ${detail.delivery.lateRemovedCount === 1 ? 'lançamento retirado' : 'lançamentos retirados'}`
              : ''}
            {detail.delivery.lateLatestActorName ? ` · Última alteração por ${detail.delivery.lateLatestActorName}` : ''}.
            Os totais abaixo já consideram os valores atualizados.
          </div>
        </div>
      )}

      {/* 4 métricas principais (UX-01-A) */}
      <section className="fin-metrics" aria-label="Resumo financeiro desta apresentação">
        <div className="fin-metric">
          <small>Contratado</small>
          <strong>{detail.economics.grossCents === null ? 'A definir' : formatMoney(detail.economics.grossCents)}</strong>
          <span className="fin-metric-sub">
            {detail.economics.baseFeeCents !== null
              ? detail.economics.logisticsBudgetCents && detail.economics.logisticsBudgetCents !== '0'
                ? `Cachê ${formatMoney(detail.economics.baseFeeCents)} · Logística ${formatMoney(detail.economics.logisticsBudgetCents)}`
                : `Cachê ${formatMoney(detail.economics.baseFeeCents)}`
              : 'Composição a definir'}
          </span>
        </div>
        <div className="fin-metric">
          <small>
            {detail.transfers.length > 0 || detail.receiptsSummary.outgoingCents !== '0' || detail.receiptsSummary.inboundTransferCents !== '0'
              ? 'Recebido (atribuído ao Show)'
              : 'Recebido'}
          </small>
          <strong>{formatMoney(detail.receiptsSummary.attributedToShowCents)}</strong>
          <span className="fin-metric-sub">
            {detail.receiptsSummary.dealRemainingCents !== null
              ? detail.receiptsSummary.dealRemainingCents === '0'
                ? 'Acordo totalmente recebido'
                : `${detail.isSharedDeal ? 'Falta receber no pacote' : 'Falta receber'} ${formatMoney(detail.receiptsSummary.dealRemainingCents)}`
              : 'Recebimentos atribuídos ao Show'}
            {detail.receiptsSummary.refundedCents && detail.receiptsSummary.refundedCents !== '0'
              ? ` · Dev. ${formatMoney(detail.receiptsSummary.refundedCents)}`
              : ''}
          </span>
          {(detail.transfers.length > 0 ||
            detail.custodianTeams.length > 0 ||
            detail.receiptsSummary.outgoingCents !== '0' ||
            detail.receiptsSummary.inboundTransferCents !== '0') && (
            <span className="fin-metric-sub">
              Caixa direto: {formatMoney(detail.receiptsSummary.clientReceivedInBookCents)}
              {detail.receiptsSummary.inboundTransferCents !== '0'
                ? ` · Repasse recebido: ${formatMoney(detail.receiptsSummary.inboundTransferCents)}`
                : ''}
              {detail.receiptsSummary.outgoingCents !== '0'
                ? ` · Repasse enviado: ${formatMoney(detail.receiptsSummary.outgoingCents)}`
                : ''}
              {' · '}Custódia na equipe: <strong>{formatMoney(detail.receiptsSummary.custodyCents)}</strong>
            </span>
          )}
        </div>
        <div className="fin-metric">
          <small>Pago registrado</small>
          <strong>{formatMoney(detail.economics.externalPaidTotalCents)}</strong>
          <span className="fin-metric-sub">
            {detail.economics.ownSettledTotalCents !== '0'
              ? `Fee próprio acertado: ${formatMoney(detail.economics.ownSettledTotalCents)}`
              : 'Pagamentos externos'}
          </span>
        </div>
        <div className="fin-metric fin-metric-accent">
          <small>Falta pagar</small>
          <strong>{formatMoney(detail.economics.totalToPayCents)}</strong>
          <span className="fin-metric-sub">Obrigações e custos em aberto</span>
        </div>
      </section>

      {/* Resultado da carreira + Composição financeira */}
      {!detail.ownsEconomics ? (
        <p className="notice">
          Comissão, Fee e resultado permanecem na equipe de origem. Confira aqui o caixa e os pagamentos da sua equipe.
        </p>
      ) : (
        <section className="panel inset fin-result-summary" aria-label="Resultado da carreira e composição financeira">
          <div className="fin-result-main">
            <small className="eyebrow" style={{ marginBottom: 0 }}>Resultado da carreira</small>
            <strong className={detail.economics.negativeResult ? 'fin-result-negative' : ''}>
              {detail.economics.resultCents === null ? 'A apurar' : formatMoney(detail.economics.resultCents)}
            </strong>
            <span className="fin-metric-sub">
              {detail.economics.negativeResult
                ? 'Resultado negativo neste Show'
                : detail.economics.baseFeeCents !== null
                  ? `Cachê ${formatMoney(detail.economics.baseFeeCents)}${
                      detail.economics.logisticsBudgetCents && detail.economics.logisticsBudgetCents !== '0'
                        ? ` · Logística ${formatMoney(detail.economics.logisticsBudgetCents)}`
                        : ''
                    }`
                  : 'Aguardando composição do valor'}
            </span>
          </div>
          <div className="fin-composition">
            <div className="fin-comp-head">
              <strong>Composição financeira</strong>
              <small className="muted">Calculada automaticamente</small>
            </div>
            {!detail.economics.negativeResult && detail.economics.resultCents !== null && parts.length > 0 && (
              <div className="fin-strip" aria-hidden="true">
                {parts.map(([label, amount, color]) => (
                  <span key={label} style={{ flex: Math.max(1, Number(amount)), background: color }} />
                ))}
              </div>
            )}
            <dl className="fin-result-breakdown">
              {parts.map(([label, amount, color]) => (
                <div key={label}>
                  <dt>
                    <span className="fin-dot" style={{ background: color }} />
                    {label}
                  </dt>
                  <dd>{formatMoney(amount)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {/* Abas sublinhadas (largura total, padrão UX-01-A) */}
      <div className="stack fin-desk-single">
        <div
          className="fin-tablist fin-detail-tabs"
          role="tablist"
          aria-label="Movimentações financeiras"
          onKeyDown={e => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault();
            const next = e.key === 'Home' ? 'receipts' : e.key === 'End' ? 'payments' : financeTab === 'receipts' ? 'payments' : 'receipts';
            setFinanceTab(next);
            (next === 'receipts' ? receiptTabRef : paymentTabRef).current?.focus();
          }}
        >
          <button
            ref={receiptTabRef}
            type="button"
            role="tab"
            id={financeTabId + '-receipts-tab'}
            aria-controls={financeTabId + '-receipts-panel'}
            aria-selected={financeTab === 'receipts'}
            tabIndex={financeTab === 'receipts' ? 0 : -1}
            className="fin-tab"
            onClick={() => setFinanceTab('receipts')}
          >
            Recebimentos
            {detail.signals.some(s => s.status !== 'CONFIRMED') && <span className="fin-tab-note"> · sinal a conferir</span>}
          </button>
          <button
            ref={paymentTabRef}
            type="button"
            role="tab"
            id={financeTabId + '-payments-tab'}
            aria-controls={financeTabId + '-payments-panel'}
            aria-selected={financeTab === 'payments'}
            tabIndex={financeTab === 'payments' ? 0 : -1}
            className="fin-tab"
            onClick={() => setFinanceTab('payments')}
          >
            Pagamentos
          </button>
        </div>

        {/* ABA 1: RECEBIMENTOS */}
        <div
          className="stack"
          role="tabpanel"
          id={financeTabId + '-receipts-panel'}
          aria-labelledby={financeTabId + '-receipts-tab'}
          hidden={financeTab !== 'receipts'}
        >
          <section className="panel fin-card-panel" aria-label="Recebimentos do contratante e conferência de sinal">
            <div className="fin-panel-head">
              <div>
                <h2>Recebimentos</h2>
                <p className="muted">Parcelas trazidas do Comercial. Confirme somente depósitos ocorridos.</p>
              </div>
              {editableOpen && (
                <div className="row-actions">
                  {detail.isSharedDeal && (
                    <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'prices' })}>
                      Definir valores dos Shows
                    </button>
                  )}
                  <button type="button" className="button small" onClick={() => openModal({ kind: 'receipt', mode: 'RECEIPT' })}>
                    + Recebimento
                  </button>
                  {detail.phase === 'CANCELED' && (
                    <>
                      <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'receipt', mode: 'REFUND' })}>
                        + Devolução
                      </button>
                      <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'receipt', mode: 'FINE_RECEIVED' })}>
                        + Multa recebida
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="fin-receipt-list">
              {/* Sinais informados pelo Comercial */}
              {detail.signals.map(sig => (
                <div key={sig.evidenceId} className="fin-receipt-row">
                  <div className="fin-receipt-info">
                    <strong>Sinal informado pelo Comercial</strong>
                    <small className="muted">Informado em {formatDateBr(sig.paidAt)}</small>
                    {sig.incoherentReason && <small className="error-text">{sig.incoherentReason}</small>}
                    <div className="fin-receipt-badges">
                      <span
                        className={`pill ${
                          sig.status === 'CONFIRMED' ? 'confirmed' : sig.status === 'MISSING' ? 'canceled' : 'negotiation'
                        }`}
                      >
                        {sig.status === 'CONFIRMED' ? 'Conferido' : sig.status === 'MISSING' ? 'Não localizado' : 'A conferir'}
                      </span>
                    </div>
                  </div>
                  <div className="fin-receipt-right">
                    <strong className="fin-receipt-amount">{formatMoney(sig.amountCents)}</strong>
                    {editableOpen && sig.status !== 'CONFIRMED' && (
                      <div className="row-actions">
                        <button type="button" className="button small" disabled={busy} onClick={() => confirmSignal(sig.evidenceId)}>
                          Confirmar sinal
                        </button>
                        {sig.status !== 'MISSING' && (
                          <button type="button" className="button quiet small" disabled={busy} onClick={() => markSignalMissing(sig.evidenceId)}>
                            Não localizado
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Parcelas do acordo */}
              {detail.installments.map(inst => (
                <div key={inst.id} className="fin-receipt-row">
                  <div className="fin-receipt-info">
                    <strong>Parcela {inst.position}</strong>
                    <small className="muted">
                      {inst.dueDate ? `Vencimento · ${formatDateBr(inst.dueDate)}` : 'Sem vencimento fixado'} · Pago/abatido:{' '}
                      {formatMoney(inst.paidCents)}
                      {inst.absorbedPaidCents !== '0' ? ` (inclui ${formatMoney(inst.absorbedPaidCents)} de sinal/excedente)` : ''}
                    </small>
                    <div className="fin-receipt-badges">
                      <span className={`pill ${inst.status === 'PAID' ? 'confirmed' : inst.status === 'PARTIAL' ? 'negotiation' : 'canceled'}`}>
                        {inst.status === 'PAID'
                          ? 'Recebida'
                          : inst.status === 'REFUNDED'
                            ? 'Devolvida'
                            : inst.status === 'PARTIAL'
                              ? `Falta ${formatMoney(inst.remainingCents)}`
                              : 'A receber'}
                      </span>
                    </div>
                  </div>
                  <div className="fin-receipt-right">
                    <strong className="fin-receipt-amount">{formatMoney(inst.scheduledCents)}</strong>
                    {editableOpen && inst.directQuote && (
                      <button type="button" className="button small" disabled={busy} onClick={() => markInstallmentDirect(inst)}>
                        Marcar recebido
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {/* Rodapé de saldo a receber */}
              {detail.receiptsSummary.dealRemainingCents !== null && (
                <div className="fin-receipt-foot">
                  <div className="fin-receipt-foot-top">
                    <span>Saldo a receber</span>
                    <strong>{formatMoney(detail.receiptsSummary.dealRemainingCents)}</strong>
                  </div>
                  {receivedProgressPct !== null && (
                    <div className="fin-progress-track" aria-hidden="true">
                      <span style={{ width: `${receivedProgressPct}%` }} />
                    </div>
                  )}
                  <small className="muted">
                    O sinal conferido abate a parcela correspondente sem gerar um segundo recebimento.
                  </small>
                </div>
              )}
            </div>
          </section>

          {/* Movimentos registrados */}
          <section className="panel inset stack" aria-label="Movimentos registrados no caixa">
            <div className="section-head">
              <h3>Movimentos registrados ({detail.receipts.filter(r => !r.voided).length})</h3>
            </div>
            {detail.receipts.length > 0 ? (
              detail.receipts.map(r => (
                <div key={r.id} className={`sub-card fin-line-row ${r.voided ? 'fin-voided' : ''}`}>
                  <div>
                    <strong>
                      {RECEIPT_KIND_LABELS[r.kind]} · {formatMoney(r.amountCents)}
                    </strong>
                    <small className="muted">
                      {formatDateBr(r.receivedAt)} · {r.book === 'INTERNAL' ? 'Caixa Nine' : r.book === 'EXTERNAL' ? 'Caixa externo' : 'Origem a conferir'} ({r.holderName})
                      {r.note ? ` · ${r.note}` : ''}
                    </small>
                    {r.voided && <small className="error-text">Desfeito: {r.voidedReason}</small>}
                  </div>
                  {!r.voided && reconcileOpen && (
                    <ContextMenu compact ariaLabel={`Ações do movimento de ${formatMoney(r.amountCents)}`}>
                      {editableOpen && detail.isSharedDeal && (
                        <button type="button" className="row-menu-item" onClick={() => openModal({ kind: 'attribute', receipt: r })}>
                          Atribuir entre Shows
                        </button>
                      )}
                      <button type="button" className="row-menu-item" onClick={() => openModal({ kind: 'editReceipt', receipt: r })}>
                        Corrigir lançamento
                      </button>
                      <button
                        type="button"
                        className="row-menu-item danger"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            'finance.receipt.void',
                            { showId: detail.id, receiptId: r.id, onlyWrongRecord: true, reason: 'Anotação desfeita no Financeiro' },
                            'Anotação de recebimento desfeita.',
                          )
                        }
                      >
                        Desfazer anotação
                      </button>
                    </ContextMenu>
                  )}
                </div>
              ))
            ) : (
              <p className="muted">Nenhum recebimento conferido ainda.</p>
            )}
          </section>

          {/* Repasses reais entre equipes */}
          {(detail.isMixedMultiTeamDeal || detail.custodianTeams.length > 0 || detail.transfers.length > 0) && (
            <section className="panel inset stack" aria-label="Repasses entre equipes">
              <div className="section-head">
                <div>
                  <h3>Repasses reais entre equipes</h3>
                  <p className="muted">
                    Em custódia externa: <strong>{formatMoney(detail.receiptsSummary.externalHeldForShowCents)}</strong> · Repassado:{' '}
                    <strong>{formatMoney(detail.receiptsSummary.inboundTransferCents)}</strong> · Pendente:{' '}
                    <strong>{formatMoney(detail.receiptsSummary.pendingInboundTransferCents)}</strong>
                  </p>
                </div>
                {editableOpen && (
                  <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'transfer' })}>
                    + Registrar repasse
                  </button>
                )}
              </div>
              {detail.transfers.map(t => (
                <div key={t.id} className={`sub-card fin-line-row ${t.voided ? 'fin-voided' : ''}`}>
                  <div>
                    <strong>
                      {t.fromTeamName} → {t.toTeamName} · {formatMoney(t.amountCents)}
                    </strong>
                    <small className="muted">
                      {formatDateBr(t.transferredAt)}
                      {t.holderDivergent ? ' · Titular divergente' : ''}
                      {t.note ? ` · ${t.note}` : ''}
                    </small>
                  </div>
                </div>
              ))}
            </section>
          )}

          {detail.isNineContext && teamFeeSection}
        </div>

        {/* ABA 2: PAGAMENTOS (MESA ÚNICA COMPACTA UX-01-A) */}
        <div
          className="stack"
          role="tabpanel"
          id={financeTabId + '-payments-panel'}
          aria-labelledby={financeTabId + '-payments-tab'}
          hidden={financeTab !== 'payments'}
        >
          <section className="panel fin-card-panel" aria-label="Pagamentos e repasses">
            <div className="fin-panel-head">
              <div>
                <h2>Pagamentos e repasses</h2>
                <p className="muted">
                  Marque como pago somente após o pagamento externo.
                  {detail.delivery
                    ? ` Produção entregue em ${formatDateBr(todaySaoPaulo(new Date(detail.delivery.deliveredAt)))}.`
                    : ''}
                </p>
              </div>
              <div className="row-actions">
                {detail.ownsEconomics && detail.canSettle && !detail.isClosed && (
                  <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'terms' })}>
                    Editar condições econômicas
                  </button>
                )}
                {editableOpen && (
                  <>
                    <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'addTeam' })}>
                      + Profissional
                    </button>
                    <button type="button" className="button small" onClick={() => openModal({ kind: 'addCost' })}>
                      + Despesa
                    </button>
                  </>
                )}
              </div>
            </div>

            {detail.resources.length > 0 && (
              <div className="fin-resources-bar">
                <strong>Recursos disponibilizados (fora do custo efetivo):</strong>{' '}
                {detail.resources
                  .map(r => `${formatMoney(r.amountCents)} em ${formatDateBr(r.providedAt)}${r.recipientName ? ` (${r.recipientName})` : ''}`)
                  .join(' · ')}
              </div>
            )}

            <div className="fin-table-wrap">
              <table className="fin-desk-table">
                <thead>
                  <tr>
                    <th scope="col">Beneficiário / motivo</th>
                    <th scope="col">Pix / destino</th>
                    <th scope="col" className="num">Valor</th>
                    <th scope="col" className="num">Pago</th>
                    <th scope="col" className="num">Saldo</th>
                    <th scope="col">Situação</th>
                    <th scope="col" className="col-act-head"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody>
                  {/* GRUPO 1: FEE E COMISSÃO */}
                  {detail.ownsEconomics && (
                    <>
                      <tr className="fin-group-row">
                        <td colSpan={5} className="fin-group-label">FEE E COMISSÃO</td>
                        <td colSpan={2} className="fin-group-total num">{formatMoney(feeCommSubtotal)}</td>
                      </tr>
                      {feeCommLines.length > 0 ? (
                        feeCommLines.map(line => {
                          const rem = BigInt(line.remainingCents);
                          const paid = BigInt(line.paidCents);
                          const isSettled = rem <= 0n && !line.hasDivergence;
                          const pctText = line.kind === 'FEE' ? detail.terms.feePercentFormatted : detail.terms.commissionPercentFormatted;
                          const canInlineEdit = detail.ownsEconomics && detail.canSettle && !detail.isClosed;
                          const activeVoidable = line.payments.filter(p => !p.voided && !p.divergence);
                          return (
                            <tr key={line.key} className="fin-desk-row fin-line-row">
                              <td className="col-name">
                                <strong className="fin-row-entity">{line.creditorName}</strong>
                                <div className="fin-row-sub">
                                  <span>
                                    {line.kind === 'FEE' ? 'Fee sobre cachê' : `Comissão (${pctText}%)`}
                                  </span>
                                  {canInlineEdit ? (
                                    <button
                                      type="button"
                                      className="fin-pct-pill"
                                      aria-label={line.kind === 'FEE' ? `Editar Fee (${pctText}%)` : `Editar Comissão (${pctText}%)`}
                                      onClick={() => openModal({ kind: 'terms', focusField: line.kind === 'FEE' ? 'fee' : 'commission' })}
                                    >
                                      {pctText}% ✎
                                    </button>
                                  ) : line.kind === 'FEE' ? (
                                    <span className="fin-chip">{pctText}%</span>
                                  ) : null}
                                  {line.ownFee && <span className="fin-chip">Fee próprio</span>}
                                  {line.hasDivergence && <span className="fin-chip fin-chip-warn">Divergência</span>}
                                </div>
                              </td>
                              <td className="col-pix">{renderPixCell(`ob-${line.key}`, line.destination)}</td>
                              <td className="col-val num" data-label="Valor">{formatMoney(line.dueCents)}</td>
                              <td className="col-paid num" data-label="Pago">{formatMoney(line.paidCents)}</td>
                              <td className="col-bal num" data-label="Saldo">
                                <strong>{formatMoney(line.remainingCents)}</strong>
                              </td>
                              <td className="col-status">
                                <span
                                  className={`pill ${
                                    line.hasDivergence
                                      ? 'canceled'
                                      : isSettled
                                        ? 'confirmed'
                                        : paid > 0n
                                          ? 'negotiation'
                                          : 'neutral'
                                  }`}
                                >
                                  {line.hasDivergence ? 'Divergência' : isSettled ? (line.ownFee ? 'Acertado' : 'Pago') : paid > 0n ? 'Parcial' : 'A pagar'}
                                </span>
                              </td>
                              <td className="col-act">
                                <div className="fin-act-wrap">
                                  {!isSettled && detail.canSettle && !detail.isClosed && line.directQuote && (
                                    <button
                                      type="button"
                                      className="button small fin-pay-btn"
                                      disabled={busy}
                                      onClick={() => markObligationDirect(line)}
                                    >
                                      {line.ownFee ? 'Acertar Fee próprio' : 'Marcar como pago'}
                                    </button>
                                  )}
                                  {(detail.canSettle || line.payments.length > 0) && (
                                    <ContextMenu compact ariaLabel={`Mais ações para ${line.creditorName}`}>
                                      {!isSettled && detail.canSettle && !detail.isClosed && (
                                        <button
                                          type="button"
                                          className="row-menu-item"
                                          onClick={() => openModal({ kind: 'obligationPay', line })}
                                        >
                                          {line.ownFee ? 'Acertar parcial / cobertura' : 'Registrar pagamento parcial'}
                                        </button>
                                      )}
                                      {canInlineEdit && (
                                        <button
                                          type="button"
                                          className="row-menu-item"
                                          onClick={() => openModal({ kind: 'terms', focusField: line.kind === 'FEE' ? 'fee' : 'commission' })}
                                        >
                                          Editar percentual
                                        </button>
                                      )}
                                      {line.payments.length > 0 && (
                                        <button
                                          type="button"
                                          className="row-menu-item"
                                          onClick={() => openObligationHistory(line)}
                                        >
                                          Ver histórico ({line.payments.length})
                                        </button>
                                      )}
                                      {detail.canSettle && !detail.isClosed && activeVoidable.map(payment => (
                                        <button
                                          key={payment.id}
                                          type="button"
                                          className="row-menu-item danger"
                                          onClick={() =>
                                            openModal({
                                              kind: 'voidPayment',
                                              paymentId: payment.id,
                                              label: `${line.label} · ${formatMoney(payment.amountCents)}`,
                                            })
                                          }
                                        >
                                          Desfazer registro
                                        </button>
                                      ))}
                                    </ContextMenu>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr className="fin-empty-row">
                          <td colSpan={7}>
                            <span className="muted">
                              Nenhuma obrigação de Fee ou comissão calculada ainda.
                            </span>
                            {detail.canSettle && !detail.isClosed && (
                              <>
                                {' '}
                                <button type="button" className="link-inline" onClick={() => openModal({ kind: 'terms' })}>
                                  Definir condições econômicas
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      )}
                    </>
                  )}

                  {/* GRUPO 2: EQUIPE E DESPESAS */}
                  <tr className="fin-group-row">
                    <td colSpan={5} className="fin-group-label">EQUIPE E DESPESAS</td>
                    <td colSpan={2} className="fin-group-total num">{formatMoney(detail.economics.totalCostCents)}</td>
                  </tr>
                  {detail.costs.length > 0 ? (
                    detail.costs.map(cost => {
                      const pix = cost.paymentDetails.recorded.destination;
                      const bal = cost.balanceCents !== null ? BigInt(cost.balanceCents) : 0n;
                      const paid = BigInt(cost.paidCents);
                      const isPaid = cost.balanceCents !== null && bal === 0n && !cost.hasDivergence;
                      const isPrior = cost.balanceCents === null;
                      const showCategoryTag = cost.costCategory === 'LOGISTICS' || cost.costCategory === 'OWN' || cost.costCategory === 'EXTERNAL_CLIENT';
                      const activeVoidable = cost.payments.filter(p => !p.voided && !p.divergence);
                      const subtitle =
                        cost.kind === 'TEAM'
                          ? cost.description || 'Equipe'
                          : cost.paymentDetails.recipientName && cost.paymentDetails.recipientName !== cost.name
                            ? cost.paymentDetails.recipientName
                            : 'Despesa';
                      return (
                        <tr key={cost.id} className="fin-desk-row fin-line-row">
                          <td className="col-name">
                            <strong className="fin-row-entity">{cost.name}</strong>
                            <div className="fin-row-sub">
                              <span>{subtitle}</span>
                              {showCategoryTag && (
                                <span className="fin-chip">{COST_CAT_LABELS[cost.costCategory] ?? cost.costCategory}</span>
                              )}
                              {cost.paymentDetails.divergent && (
                                <span className="fin-chip fin-chip-warn">Pix alterado no cadastro</span>
                              )}
                              {cost.proofDocument && (
                                <a
                                  href={`/api/foundation/documents/${cost.proofDocument.id}`}
                                  className="link"
                                  style={{ fontSize: 12 }}
                                >
                                  Comprovante
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="col-pix">{renderPixCell(`cost-${cost.id}`, pix)}</td>
                          <td className="col-val num" data-label="Valor">{formatMoney(cost.amountCents)}</td>
                          <td className="col-paid num" data-label="Pago">{formatMoney(cost.paidCents)}</td>
                          <td className="col-bal num" data-label="Saldo">
                            <strong>{isPrior ? 'Prévio' : formatMoney(cost.balanceCents)}</strong>
                          </td>
                          <td className="col-status">
                            <span
                              className={`pill ${
                                cost.hasDivergence
                                  ? 'canceled'
                                  : isPaid || isPrior
                                    ? 'confirmed'
                                    : paid > 0n
                                      ? 'negotiation'
                                      : 'neutral'
                              }`}
                            >
                              {cost.hasDivergence ? 'Divergência' : isPaid ? 'Pago' : isPrior ? 'Prévio' : paid > 0n ? 'Parcial' : 'A pagar'}
                            </span>
                          </td>
                          <td className="col-act">
                            <div className="fin-act-wrap">
                              {reconcileOpen && bal > 0n && (
                                <button
                                  type="button"
                                  className="button small fin-pay-btn"
                                  disabled={busy}
                                  onClick={() => openModal({ kind: 'costPay', cost })}
                                >
                                  Pagar
                                </button>
                              )}
                              {(reconcileOpen || editableOpen || cost.payments.length > 0) && (
                                <ContextMenu compact ariaLabel={`Mais ações para ${cost.name}`}>
                                  {reconcileOpen && bal > 0n && cost.directPaymentQuote && (
                                    <button
                                      type="button"
                                      className="row-menu-item"
                                      disabled={busy}
                                      onClick={() => markCostDirect(cost)}
                                    >
                                      Dar baixa direta
                                    </button>
                                  )}
                                  {editableOpen && (
                                    <button
                                      type="button"
                                      className="row-menu-item"
                                      onClick={() => openModal({ kind: 'editCost', cost })}
                                    >
                                      Editar lançamento
                                    </button>
                                  )}
                                  {cost.payments.length > 0 && (
                                    <button
                                      type="button"
                                      className="row-menu-item"
                                      onClick={() => openCostHistory(cost)}
                                    >
                                      Ver histórico ({cost.payments.length})
                                    </button>
                                  )}
                                  {reconcileOpen && activeVoidable.map(p => (
                                    <button
                                      key={p.id}
                                      type="button"
                                      className="row-menu-item danger"
                                      onClick={() =>
                                        openModal({
                                          kind: 'voidCostPayment',
                                          cost,
                                          paymentId: p.id,
                                          label: `${cost.name} · ${formatMoney(p.amountCents)}`,
                                        })
                                      }
                                    >
                                      Desfazer pagamento ({formatMoney(p.amountCents)})
                                    </button>
                                  ))}
                                  {editableOpen && (
                                    <>
                                      <hr className="row-menu-sep" />
                                      <button
                                        type="button"
                                        className="row-menu-item"
                                        disabled={busy || cost.costCategory === 'UNCLASSIFIED'}
                                        onClick={() => changeCostCategory(cost, 'UNCLASSIFIED')}
                                      >
                                        <span>Classificar: Ordinário</span>
                                        {cost.costCategory === 'UNCLASSIFIED' && <span>✓</span>}
                                      </button>
                                      <button
                                        type="button"
                                        className="row-menu-item"
                                        disabled={busy || cost.costCategory === 'LOGISTICS'}
                                        onClick={() => changeCostCategory(cost, 'LOGISTICS')}
                                      >
                                        <span>Classificar: Logística</span>
                                        {cost.costCategory === 'LOGISTICS' && <span>✓</span>}
                                      </button>
                                      <button
                                        type="button"
                                        className="row-menu-item"
                                        disabled={busy || cost.costCategory === 'OWN'}
                                        onClick={() => changeCostCategory(cost, 'OWN')}
                                      >
                                        <span>Classificar: Próprio</span>
                                        {cost.costCategory === 'OWN' && <span>✓</span>}
                                      </button>
                                    </>
                                  )}
                                  {editableOpen && cost.canRemove && (
                                    <>
                                      <hr className="row-menu-sep" />
                                      <button
                                        type="button"
                                        className="row-menu-item danger"
                                        onClick={() => openModal({ kind: 'removeCost', cost })}
                                      >
                                        Retirar custo
                                      </button>
                                    </>
                                  )}
                                </ContextMenu>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr className="fin-empty-row">
                      <td colSpan={7}>
                        <span className="muted">Nenhum profissional ou despesa registrado para este Show.</span>
                      </td>
                    </tr>
                  )}

                  {/* GRUPO 3: DIVISÃO DA CARREIRA */}
                  {detail.ownsEconomics && (
                    <>
                      <tr className="fin-group-row">
                        <td colSpan={5} className="fin-group-label">DIVISÃO DA CARREIRA</td>
                        <td colSpan={2} className="fin-group-total num">
                          {careerSubtotal === null ? 'A apurar' : formatMoney(careerSubtotal)}
                        </td>
                      </tr>
                      {careerLines.length > 0 ? (
                        careerLines.map(line => {
                          const rem = BigInt(line.remainingCents);
                          const paid = BigInt(line.paidCents);
                          const isSettled = rem <= 0n && !line.hasDivergence;
                          const pctText = formatUnitsPct(line.units);
                          const activeVoidable = line.payments.filter(p => !p.voided && !p.divergence);
                          return (
                            <tr key={line.key} className="fin-desk-row fin-line-row">
                              <td className="col-name">
                                <strong className="fin-row-entity">{line.creditorName}</strong>
                                <div className="fin-row-sub">
                                  <span>{pctText ? `Carreira · ${pctText}%` : line.label}</span>
                                  {line.hasDivergence && <span className="fin-chip fin-chip-warn">Divergência</span>}
                                </div>
                              </td>
                              <td className="col-pix">{renderPixCell(`ob-${line.key}`, line.destination)}</td>
                              <td className="col-val num" data-label="Valor">{formatMoney(line.dueCents)}</td>
                              <td className="col-paid num" data-label="Pago">{formatMoney(line.paidCents)}</td>
                              <td className="col-bal num" data-label="Saldo">
                                <strong>{formatMoney(line.remainingCents)}</strong>
                              </td>
                              <td className="col-status">
                                <span
                                  className={`pill ${
                                    line.hasDivergence
                                      ? 'canceled'
                                      : isSettled
                                        ? 'confirmed'
                                        : paid > 0n
                                          ? 'negotiation'
                                          : 'neutral'
                                  }`}
                                >
                                  {line.hasDivergence ? 'Divergência' : isSettled ? 'Pago' : paid > 0n ? 'Parcial' : 'A pagar'}
                                </span>
                              </td>
                              <td className="col-act">
                                <div className="fin-act-wrap">
                                  {!isSettled && detail.canSettle && !detail.isClosed && line.directQuote && (
                                    <button
                                      type="button"
                                      className="button small fin-pay-btn"
                                      disabled={busy}
                                      onClick={() => markObligationDirect(line)}
                                    >
                                      Marcar como pago
                                    </button>
                                  )}
                                  {(detail.canSettle || line.payments.length > 0) && (
                                    <ContextMenu compact ariaLabel={`Mais ações para ${line.creditorName}`}>
                                      {!isSettled && detail.canSettle && !detail.isClosed && (
                                        <button
                                          type="button"
                                          className="row-menu-item"
                                          onClick={() => openModal({ kind: 'obligationPay', line })}
                                        >
                                          Registrar pagamento parcial
                                        </button>
                                      )}
                                      {line.payments.length > 0 && (
                                        <button
                                          type="button"
                                          className="row-menu-item"
                                          onClick={() => openObligationHistory(line)}
                                        >
                                          Ver histórico ({line.payments.length})
                                        </button>
                                      )}
                                      {detail.canSettle && !detail.isClosed && activeVoidable.map(payment => (
                                        <button
                                          key={payment.id}
                                          type="button"
                                          className="row-menu-item danger"
                                          onClick={() =>
                                            openModal({
                                              kind: 'voidPayment',
                                              paymentId: payment.id,
                                              label: `${line.label} · ${formatMoney(payment.amountCents)}`,
                                            })
                                          }
                                        >
                                          Desfazer registro
                                        </button>
                                      ))}
                                    </ContextMenu>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr className="fin-empty-row">
                          <td colSpan={7}>
                            <span className="muted">
                              Nenhuma regra de divisão de carreira aplicável para esta data.
                            </span>
                            {detail.canManageCareerRule && (
                              <>
                                {' '}
                                <Link href={`/artistas/${detail.artistId}`} prefetch={false} className="link">
                                  Configurar divisão de carreira do artista
                                </Link>
                              </>
                            )}
                          </td>
                        </tr>
                      )}
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {!detail.isNineContext && teamFeeSection}
        </div>
      </div>

      {/* FECHAMENTO DO SHOW (painel inferior em largura total, padrão UX-01-A) */}
      <section className="panel inset stack fin-closing-panel" aria-label="Fechamento do Show e demonstrativo">
        <div className="fin-closing-top">
          <div className="stack" style={{ gap: 6 }}>
            <h2>Fechamento do Show</h2>
            {detail.isClosed && latestClosure ? (
              <p className="muted">
                Versão v{latestClosure.version} encerrada em {formatDateBr(todaySaoPaulo(new Date(latestClosure.closedAt)))} por {latestClosure.closedByName}. Os registros permanecem preservados até abertura de revisão.
              </p>
            ) : detail.economics.closeable ? (
              <p className="muted">
                Todas as dependências aplicáveis deste Show estão quitadas e prontas para fechamento.
                {detail.economics.teamFeeAwaitingNineConfirmation
                  ? ' A Taxa Nine Shows informada aguarda apenas conferência da Nine e não impede o fechamento autônomo.'
                  : ''}
                {detail.economics.teamFeeNotLocatedNotice
                  ? ' Atenção: há pagamento de Taxa Nine Shows marcado como não localizado pela Nine.'
                  : ''}
              </p>
            ) : (
              <div className="stack" style={{ gap: 6 }}>
                <p className="muted">Pendências para concluir o fechamento:</p>
                <ul className="fin-issues-list">
                  {detail.economics.issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="row-actions">
            {detail.canReconcile && detail.isClosed && (
              <button type="button" className="button quiet" onClick={() => openModal({ kind: 'openReview' })}>
                Abrir revisão
              </button>
            )}
            {detail.canSettle && !detail.isClosed && detail.economics.closeable && (
              <button type="button" className="button" disabled={busy} onClick={closeShowNow}>
                Fechar apresentação e gerar PDF (v{(latestClosure?.version ?? 0) + 1})
              </button>
            )}
            {!detail.isClosed && !detail.economics.closeable && (
              <button type="button" className="button quiet" disabled>
                Concluir fechamento
              </button>
            )}
          </div>
        </div>

        {detail.closures.length > 0 && (
          <div className="fin-closures-grid">
            {detail.closures.map(c => (
              <div key={c.id} className="sub-card stack" style={{ gap: 6 }}>
                <div className="show-row-top">
                  <strong>Fechamento v{c.version}</strong>
                  <span className={`pill ${c.reviewOpen ? 'negotiation' : 'confirmed'}`}>
                    {c.reviewOpen ? 'Revisão aberta' : 'Imutável'}
                  </span>
                </div>
                <small className="muted">
                  {formatDateBr(todaySaoPaulo(new Date(c.closedAt)))} · Resultado: {formatMoney(c.resultCents)}
                </small>
                {c.artistDocument && (
                  <a href={`/api/foundation/documents/${c.artistDocument.id}`} className="link">
                    Baixar PDF v{c.version} ({c.artistDocument.originalName})
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* MODAL NATIVO PADRONIZADO (<ModalDialog>) */}
      <ModalDialog
        open={modal !== null}
        onClose={() => {
          setModal(null);
          setModalDirty(false);
        }}
        title={modalTitle}
        subtitle={modal?.kind === 'history' ? modal.subtitle : undefined}
        editable={modal !== null && modal.kind !== 'history'}
        dirty={modalDirty}
        footer={requestClose =>
          modal?.kind === 'history' ? (
            <button type="button" className="button quiet" onClick={requestClose}>
              Fechar
            </button>
          ) : (
            <>
              <button type="button" className="button quiet" onClick={requestClose} disabled={busy}>
                Cancelar
              </button>
              <button type="submit" form={formId} className="button" disabled={busy}>
                {busy ? 'Salvando...' : 'Confirmar'}
              </button>
            </>
          )
        }
      >
        {modal && feedback?.kind === 'error' && (
          <p className="notice error" role="alert" style={{ marginBottom: 12 }}>
            {feedback.text}
          </p>
        )}

        {modal?.kind === 'history' ? (
          <div className="stack">
            {modal.items.length > 0 ? (
              modal.items.map(item => (
                <div key={item.id} className={`sub-card fin-line-row ${item.voided ? 'fin-voided' : ''}`}>
                  <div>
                    <strong>
                      {formatMoney(item.amountCents)} · {formatDateBr(item.paidAt)}
                    </strong>
                    <small className="muted">
                      {item.recipientName}
                      {item.destination ? ` · ${item.destination}` : ''}
                      {` · por ${item.recordedByName}`}
                    </small>
                    {item.note && <small className="muted">{item.note}</small>}
                    {item.voided && <small className="error-text">Desfeito: {item.voidedReason}</small>}
                  </div>
                  {item.canVoid && (
                    <button
                      type="button"
                      className="button quiet small"
                      onClick={() =>
                        item.voidKind === 'cost' && item.cost
                          ? openModal({
                              kind: 'voidCostPayment',
                              cost: item.cost,
                              paymentId: item.id,
                              label: `${item.cost.name} · ${formatMoney(item.amountCents)}`,
                            })
                          : openModal({
                              kind: 'voidPayment',
                              paymentId: item.id,
                              label: `${modal.subtitle} · ${formatMoney(item.amountCents)}`,
                            })
                      }
                    >
                      Desfazer registro
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p className="muted">Nenhum pagamento registrado ainda.</p>
            )}
          </div>
        ) : modal ? (
          <form
            id={formId}
            onChangeCapture={() => setModalDirty(true)}
            onSubmit={handleModalSubmit}
            className="stack"
          >
            {(modal.kind === 'receipt' || modal.kind === 'editReceipt') && (
              <>
                <div className="grid-2">
                  <label>
                    Valor (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} placeholder="1500,00" required autoFocus />
                  </label>
                  <DatePickerInput
                    label="Data efetiva"
                    value={fDate}
                    onChange={iso => {
                      setFDate(iso);
                      setModalDirty(true);
                    }}
                    required
                  />
                </div>
                <div className="grid-2">
                  <label>
                    Onde foi recebido / movimentado
                    <select value={fBook} onChange={e => setFBook(e.target.value as 'INTERNAL' | 'EXTERNAL' | 'UNKNOWN')}>
                      <option value="INTERNAL">Caixa Nine Shows</option>
                      <option value="EXTERNAL">Caixa de equipe externa</option>
                      <option value="UNKNOWN">A conferir</option>
                    </select>
                  </label>
                  {fBook === 'EXTERNAL' && (
                    <label>
                      Equipe recebedora
                      <select value={fHolderTeamId} onChange={e => setFHolderTeamId(e.target.value)}>
                        {detail.participatingTeams.map(t => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <label>
                  Observação (opcional)
                  <input value={fNote} onChange={e => setFNote(e.target.value)} />
                </label>
                {modal.kind === 'editReceipt' && (
                  <label>
                    Motivo da correção (obrigatório ao alterar valor, data ou origem conhecida)
                    <input value={fReason} onChange={e => setFReason(e.target.value)} />
                  </label>
                )}
              </>
            )}

            {(modal.kind === 'attribute' || modal.kind === 'prices') && (
              <>
                <p className="muted">
                  {modal.kind === 'attribute'
                    ? `Total do depósito: ${formatMoney(modal.receipt.amountCents)}. Informe quanto pertence a cada apresentação:`
                    : `Total negociado do pacote: ${formatMoney(detail.dealTotalCents)}. Informe o valor de cada apresentação:`}
                </p>
                {detail.siblingShows.map(s => (
                  <label key={s.id}>
                    {s.artistName} · {s.title} ({formatDateBr(s.commercialDate)})
                    <input
                      value={fMap[s.id] ?? ''}
                      onChange={e => setFMap({ ...fMap, [s.id]: e.target.value })}
                      placeholder="0,00"
                    />
                  </label>
                ))}
                <label>
                  Justificativa (opcional)
                  <input value={fReason} onChange={e => setFReason(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'terms' && (
              <>
                <div className="grid-2">
                  <label>
                    Escopo financeiro
                    <select value={tScope} onChange={e => setTScope(e.target.value as typeof tScope)}>
                      <option value="INTERNAL">Interno (Nine)</option>
                      <option value="EXTERNAL">Externo</option>
                      <option value="NONE">Não aplicável</option>
                    </select>
                  </label>
                  <label>
                    Composição (base de Fee e comissão)
                    <select value={tCompMode} onChange={e => setTCompMode(e.target.value as typeof tCompMode)}>
                      <option value="FEE">Somente cachê (100% base)</option>
                      <option value="BREAKDOWN">Cachê + Verba logística</option>
                      <option value="CLIENT_LOGISTICS">Cachê (logística pelo cliente)</option>
                      <option value="GLOBAL">Global indefinido</option>
                    </select>
                  </label>
                </div>
                {tCompMode === 'BREAKDOWN' && (
                  <div className="grid-2">
                    <label>
                      Cachê original (R$)
                      <input value={tBaseFee} onChange={e => setTBaseFee(e.target.value)} placeholder="7000,00" required />
                    </label>
                    <label>
                      Verba logística protegida (R$)
                      <input value={tLogistics} onChange={e => setTLogistics(e.target.value)} placeholder="3000,00" required />
                    </label>
                  </div>
                )}
                <div className="grid-2">
                  <label>
                    Fee Nine (%)
                    <input
                      value={tFeePct}
                      onChange={e => setTFeePct(e.target.value)}
                      placeholder="5"
                      autoFocus={modal.focusField === 'fee'}
                    />
                  </label>
                  <label>
                    Comissão (%)
                    <input
                      value={tCommPct}
                      onChange={e => setTCommPct(e.target.value)}
                      placeholder="5"
                      autoFocus={modal.focusField === 'commission'}
                    />
                  </label>
                </div>
                {detail.phase === 'CANCELED' && (
                  <div className="sub-card stack">
                    <label className="check-inline">
                      <input
                        type="checkbox"
                        checked={tCanceledConfirmed}
                        onChange={e => setTCanceledConfirmed(e.target.checked)}
                        style={{ width: 'auto' }}
                      />
                      Confirmar resolução econômica deste cancelamento
                    </label>
                    {tCanceledConfirmed && (
                      <div className="grid-2">
                        <label>
                          Fee definido (R$)
                          <input value={tCanceledFee} onChange={e => setTCanceledFee(e.target.value)} placeholder="0,00" required />
                        </label>
                        <label>
                          Comissão definida (R$)
                          <input value={tCanceledComm} onChange={e => setTCanceledComm(e.target.value)} placeholder="0,00" required />
                        </label>
                      </div>
                    )}
                  </div>
                )}
                {detail.availableCareerRules.length > 0 && (
                  <label>
                    Versão da regra de carreira
                    <select value={tCareerRuleId} onChange={e => setTCareerRuleId(e.target.value)}>
                      <option value="">Automática pela data da venda</option>
                      {detail.availableCareerRules.map(r => (
                        <option key={r.id} value={r.id}>
                          v{r.version} · vigente {formatDateBr(r.effectiveDate)} ({r.sharesCount}{' '}
                          {r.sharesCount === 1 ? 'beneficiário' : 'beneficiários'})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}

            {modal.kind === 'costPay' && (
              <>
                <div className="grid-2">
                  <label>
                    Valor pago (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} required autoFocus />
                  </label>
                  <DatePickerInput
                    label="Data do pagamento"
                    value={fDate}
                    onChange={iso => {
                      setFDate(iso);
                      setModalDirty(true);
                    }}
                    required
                  />
                </div>
                <label>
                  Destinatário efetivo
                  <input value={fRecipientName} onChange={e => setFRecipientName(e.target.value)} required />
                </label>
                {modal.cost.paymentDetails.divergent ? (
                  <label>
                    Pix divergiu do cadastro — escolha o destino efetivo usado
                    <select value={fDestChoice} onChange={e => setFDestChoice(e.target.value as 'recorded' | 'current' | 'other')}>
                      <option value="recorded">Pix do lançamento ({modal.cost.paymentDetails.recorded.destination || 'vazio'})</option>
                      <option value="current">Pix atual do cadastro ({modal.cost.paymentDetails.current.destination || 'vazio'})</option>
                      <option value="other">Outro destino efetivo</option>
                    </select>
                  </label>
                ) : null}
                {(!modal.cost.paymentDetails.divergent || fDestChoice === 'other') && (
                  <label>
                    Pix / destino utilizado
                    <input value={fDestination} onChange={e => setFDestination(e.target.value)} />
                  </label>
                )}
                <label>
                  Observação (opcional)
                  <input value={fNote} onChange={e => setFNote(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'addTeam' && (
              <>
                <PersonSearchPicker
                  label="Profissional"
                  placeholder="Digite o nome para buscar no cadastro"
                  query={fRecipientName}
                  selectedPersonId={fSelectedPersonId}
                  confirmNewPerson={fConfirmNewPerson}
                  allowCreateNew
                  showTeamHint
                  required
                  initialCandidates={detail.peopleOptions}
                  remoteSearch={{ showId: detail.id }}
                  onQueryChange={q => {
                    setFRecipientName(q);
                    setFSelectedPersonId(null);
                    setFConfirmNewPerson(false);
                    setModalDirty(true);
                  }}
                  onSelectPerson={p => {
                    setFSelectedPersonId(p.id);
                    setFRecipientName(p.name);
                    setFConfirmNewPerson(false);
                    if (p.paymentDestination) {
                      setFDestination(p.paymentDestination);
                      setFDestType(p.paymentDestinationType === 'OTHER' ? 'OTHER' : 'PIX');
                    }
                    setModalDirty(true);
                  }}
                  onConfirmNew={() => {
                    setFSelectedPersonId(null);
                    setFConfirmNewPerson(true);
                    setModalDirty(true);
                  }}
                  onClear={() => {
                    setFSelectedPersonId(null);
                    setFRecipientName('');
                    setFConfirmNewPerson(false);
                    setModalDirty(true);
                  }}
                />
                <div className="grid-2">
                  <label>
                    Função na equipe
                    <input value={fDesc} onChange={e => setFDesc(e.target.value)} placeholder="Ex.: Técnico de som" required />
                  </label>
                  <label>
                    Remuneração (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} placeholder="800,00" />
                  </label>
                </div>
                <div className="grid-2">
                  <label>
                    Pix / destino (opcional)
                    <input value={fDestination} onChange={e => setFDestination(e.target.value)} />
                  </label>
                  <label>
                    Classificação econômica
                    <select value={fCostCategory} onChange={e => setFCostCategory(e.target.value as 'UNCLASSIFIED' | 'OWN' | 'LOGISTICS')}>
                      <option value="UNCLASSIFIED">Ordinário</option>
                      <option value="LOGISTICS">Logística</option>
                      <option value="OWN">Próprio</option>
                    </select>
                  </label>
                </div>
                <label>
                  Observação (opcional)
                  <input value={fNote} onChange={e => setFNote(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'addCost' && (
              <>
                <label>
                  Descrição da despesa
                  <input value={fDesc} onChange={e => setFDesc(e.target.value)} placeholder="Ex.: Van da equipe" required autoFocus />
                </label>
                <div className="grid-2">
                  <label>
                    Valor (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} placeholder="150,00" />
                  </label>
                  <label>
                    Classificação econômica
                    <select value={fCostCategory} onChange={e => setFCostCategory(e.target.value as 'UNCLASSIFIED' | 'OWN' | 'LOGISTICS')}>
                      <option value="UNCLASSIFIED">Ordinário</option>
                      <option value="LOGISTICS">Logística</option>
                      <option value="OWN">Próprio</option>
                    </select>
                  </label>
                </div>
                <PersonSearchPicker
                  label="Destinatário"
                  placeholder="Busque no cadastro ou informe o fornecedor"
                  query={fRecipientName}
                  selectedPersonId={fSelectedPersonId}
                  selectedIsNineOrg={fSelectedIsNineOrg}
                  allowNineOrg={detail.isNineContext}
                  allowFreeText
                  initialCandidates={detail.peopleOptions}
                  remoteSearch={{ showId: detail.id }}
                  onQueryChange={q => {
                    setFRecipientName(q);
                    setFSelectedPersonId(null);
                    setFSelectedIsNineOrg(false);
                    setModalDirty(true);
                  }}
                  onSelectPerson={p => {
                    setFSelectedPersonId(p.id);
                    setFSelectedIsNineOrg(false);
                    setFRecipientName(p.name);
                    if (p.paymentDestination) {
                      setFDestination(p.paymentDestination);
                      setFDestType(p.paymentDestinationType === 'OTHER' ? 'OTHER' : 'PIX');
                    }
                    setModalDirty(true);
                  }}
                  onSelectNineOrg={() => {
                    setFSelectedPersonId(null);
                    setFSelectedIsNineOrg(true);
                    setFRecipientName('Nine Shows');
                    setFDestination('');
                    setModalDirty(true);
                  }}
                  onClear={() => {
                    setFSelectedPersonId(null);
                    setFSelectedIsNineOrg(false);
                    setFRecipientName('');
                    setModalDirty(true);
                  }}
                />
                {!fSelectedIsNineOrg && (
                  <label>
                    Pix / destino (opcional)
                    <input value={fDestination} onChange={e => setFDestination(e.target.value)} />
                  </label>
                )}
                <label>
                  Observação (opcional)
                  <input value={fNote} onChange={e => setFNote(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'editCost' && (
              <>
                <label>
                  {modal.cost.kind === 'TEAM' ? 'Função na equipe' : 'Descrição da despesa'}
                  <input value={fDesc} onChange={e => setFDesc(e.target.value)} required autoFocus />
                </label>
                <div className="grid-2">
                  <label>
                    Valor (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} placeholder="150,00" />
                  </label>
                  <label>
                    Classificação econômica
                    <select value={fCostCategory} onChange={e => setFCostCategory(e.target.value as 'UNCLASSIFIED' | 'OWN' | 'LOGISTICS')}>
                      <option value="UNCLASSIFIED">Ordinário</option>
                      <option value="LOGISTICS">Logística</option>
                      <option value="OWN">Próprio</option>
                    </select>
                  </label>
                </div>
                <label>
                  Pix / destino (opcional)
                  <input value={fDestination} onChange={e => setFDestination(e.target.value)} />
                </label>
                <label>
                  Observação (opcional)
                  <input value={fNote} onChange={e => setFNote(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'removeCost' && (
              <label>
                Motivo para retirar este custo
                <textarea
                  rows={3}
                  value={fReason}
                  onChange={e => setFReason(e.target.value)}
                  placeholder="Explique por que o lançamento não se aplica mais"
                  required
                  autoFocus
                />
              </label>
            )}

            {modal.kind === 'obligationPay' && (
              <>
                <div className="grid-2">
                  <label>
                    Valor (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} required autoFocus />
                  </label>
                  <DatePickerInput
                    label="Data efetiva"
                    value={fDate}
                    onChange={iso => {
                      setFDate(iso);
                      setModalDirty(true);
                    }}
                    required
                  />
                </div>
                {!modal.line.ownFee && (
                  <>
                    <label>
                      Destinatário efetivo
                      <input value={fRecipientName} onChange={e => setFRecipientName(e.target.value)} required />
                    </label>
                    <label>
                      Chave Pix / destino
                      <input value={fDestination} onChange={e => setFDestination(e.target.value)} />
                    </label>
                  </>
                )}
                {modal.line.ownFee && (detail.economics.negativeResult || detail.economics.availableOwnFeeCashCents.startsWith('-')) && (
                  <div className="sub-card stack">
                    <label>
                      Cobertura da diferença
                      <select value={fCovKind} onChange={e => setFCovKind(e.target.value as typeof fCovKind)}>
                        <option value="NONE">Selecione se houver diferença a cobrir</option>
                        <option value="COMPANY_ABSORPTION">Absorção pela Nine Shows</option>
                        <option value="THIRD_PARTY_ADVANCE">Adiantamento / cobertura de terceiro</option>
                      </select>
                    </label>
                    {fCovKind !== 'NONE' && (
                      <div className="grid-2">
                        <label>
                          Valor coberto (R$, opcional)
                          <input value={fCovAmount} onChange={e => setFCovAmount(e.target.value)} placeholder="Automático pela diferença" />
                        </label>
                        {fCovKind === 'THIRD_PARTY_ADVANCE' && (
                          <label>
                            Quem cobriu/adiantou
                            <input value={fCovPayerName} onChange={e => setFCovPayerName(e.target.value)} required />
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <label>
                  Observação (opcional)
                  <input value={fNote} onChange={e => setFNote(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'transfer' && (
              <>
                <div className="grid-2">
                  <label>
                    Equipe pagadora
                    <select required value={trFromTeam} onChange={e => setTrFromTeam(e.target.value)}>
                      <option value="">Selecione a equipe</option>
                      {detail.participatingTeams.map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Equipe destinatária
                    <select value={trToTeam} onChange={e => setTrToTeam(e.target.value)}>
                      {detail.participatingTeams.map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid-2">
                  <label>
                    Valor repassado (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} required autoFocus />
                  </label>
                  <DatePickerInput
                    label="Data do repasse"
                    value={fDate}
                    onChange={iso => {
                      setFDate(iso);
                      setModalDirty(true);
                    }}
                    required
                  />
                </div>
                <label>
                  Observação
                  <input value={fNote} onChange={e => setFNote(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'teamFeeRule' && (
              <>
                <label>
                  Modalidade da Taxa Nine Shows
                  <select value={tfMode} onChange={e => setTfMode(e.target.value as 'EXEMPT' | 'FIXED' | 'PERCENT')}>
                    <option value="EXEMPT">Isenta</option>
                    <option value="FIXED">Valor fixo</option>
                    <option value="PERCENT">Percentual sobre cachê original</option>
                  </select>
                </label>
                {tfMode === 'FIXED' && (
                  <label>
                    Valor fixo (R$)
                    <input value={tfFixed} onChange={e => setTfFixed(e.target.value)} placeholder="500,00" required />
                  </label>
                )}
                {tfMode === 'PERCENT' && (
                  <label>
                    Percentual sobre cachê original (%)
                    <input value={tfPercent} onChange={e => setTfPercent(e.target.value)} placeholder="5" required />
                  </label>
                )}
                <label>
                  Motivo (opcional)
                  <input value={fReason} onChange={e => setFReason(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'teamFeeEntry' && (
              <>
                <div className="grid-2">
                  <label>
                    Valor pago (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} required autoFocus />
                  </label>
                  <DatePickerInput
                    label="Data efetiva"
                    value={fDate}
                    onChange={iso => {
                      setFDate(iso);
                      setModalDirty(true);
                    }}
                    required
                  />
                </div>
                <label>
                  Observação (opcional)
                  <input value={fNote} onChange={e => setFNote(e.target.value)} />
                </label>
              </>
            )}

            {(modal.kind === 'voidPayment' || modal.kind === 'voidCostPayment') && (
              <>
                <p><strong>{modal.label}</strong></p>
                <label>
                  Motivo da correção
                  <textarea value={fReason} onChange={e => setFReason(e.target.value)} required maxLength={240} autoFocus />
                </label>
                <label className="check-inline">
                  <input type="checkbox" required style={{ width: 'auto' }} />
                  Só o registro está incorreto. O dinheiro não foi devolvido.
                </label>
              </>
            )}

            {modal.kind === 'openReview' && (
              <label>
                Motivo da revisão contextual pós-fechamento
                <textarea
                  rows={3}
                  value={fReason}
                  onChange={e => setFReason(e.target.value)}
                  placeholder="Descreva o fato ou ajuste que motivou a revisão"
                  required
                  autoFocus
                />
              </label>
            )}
          </form>
        ) : null}
      </ModalDialog>
    </div>
  );
}
