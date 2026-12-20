'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { formatCentsInput, todaySaoPaulo } from '@/domain/commercial';
import type { getShowFinanceDetail } from '@/server/finance';
import { formatDateBr, formatMoney, sendCommand } from './format';

type ShowFinanceDetailData = NonNullable<Awaited<ReturnType<typeof getShowFinanceDetail>>>;

type ActiveModal =
  | null
  | { kind: 'receipt'; mode: 'RECEIPT' | 'REFUND' | 'FINE_RECEIVED' | 'FINE_PAID' }
  | { kind: 'editReceipt'; receipt: ShowFinanceDetailData['receipts'][number] }
  | { kind: 'attribute'; receipt: ShowFinanceDetailData['receipts'][number] }
  | { kind: 'prices' }
  | { kind: 'terms' }
  | { kind: 'costPay'; cost: ShowFinanceDetailData['costs'][number] }
  | { kind: 'addCost' }
  | { kind: 'obligationPay'; line: ShowFinanceDetailData['obligations'][number] }
  | { kind: 'transfer' }
  | { kind: 'teamFeeRule' }
  | { kind: 'teamFeeEntry' }
  | { kind: 'voidPayment'; paymentId: string; label: string }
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
  const dialogId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [modal, setModal] = useState<ActiveModal>(null);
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

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (modal) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [modal]);

  const [modalDirty, setModalDirty] = useState(false);
  useEffect(() => {
    if (!modal || !modalDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [modal, modalDirty]);

  function requestClose() {
    if (busy || (modalDirty && !window.confirm('Descartar as alterações desta janela?'))) return;
    setModal(null);
  }

  function openModal(next: ActiveModal) {
    setModalDirty(false);
    setFeedback(null);
    setFNote('');
    setFReason('');
    setFDate(todayIso());
    if (next?.kind === 'transfer') {
      const [source] = detail.custodianTeams;
      const single = detail.custodianTeams.length === 1;
      setTrFromTeam(single ? source : '');
      setTrToTeam(detail.operatingTeamId);
      setFAmount(single && detail.receiptsSummary.pendingInboundTransferCents !== '0'
        ? centsToInput(detail.receiptsSummary.pendingInboundTransferCents) : '');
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
    } else if (next?.kind === 'addCost') {
      setFDesc('');
      setFAmount('');
      setFRecipientName('');
      setFDestination('');
      setFDestType('PIX');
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

  async function changeCostCategory(cost: ShowFinanceDetailData['costs'][number], nextCategory: string) {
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
      'Classificação econômica do custo atualizada.',
    );
  }

  async function markObligationDirect(line: ShowFinanceDetailData['obligations'][number]) {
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
    if (!modal) return;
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
          receiverQuery: fRecipientName || null,
          destination: fDestination || null,
          destinationType: fDestType,
          destinationProvided: Boolean(fDestination),
          nineCost: detail.isNineContext,
          note: fNote || null,
        },
        'Complemento de custo registrado no Financeiro.',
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
      await runAction('finance.obligation.payment.void', {
        showId: detail.id, paymentId: modal.paymentId, reason: fReason, onlyWrongRecord: true,
      }, 'Registro desfeito. Confira o saldo antes de registrar a correção.');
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
                      Configurar taxa (ADMIN)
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

  return (
    <div className="stack fin-actions">
      <div className="fin-breadcrumbs">
        <Link href="/financeiro" prefetch={false} className="back">
          ‹ Voltar ao Financeiro
        </Link>
        <div className="row-actions">
          <Link href={`/producao/${detail.id}`} prefetch={false} className="button quiet small">
            Ver Produção
          </Link>
          <Link href={`/comercial/${detail.dealId}`} prefetch={false} className="button quiet small">
            Ver acordo comercial
          </Link>
        </div>
      </div>

      <header className="fin-head">
        <div>
          <p className="eyebrow">
            {detail.artistName} · {detail.clientName}
            {detail.showOperatingTeam && ' · ' + (detail.participatingTeams.find(t => t.id === detail.operatingTeamId)?.name ?? 'Financeiro')}
            {detail.isSharedDeal ? ` · Pacote (${detail.siblingShows.length} Shows)` : ''}
          </p>
          <h1>{detail.title}</h1>
          <p className="muted">
            {formatDateBr(detail.commercialDate)}
            {detail.clockTime ? ` às ${detail.clockTime}` : ''}
            {detail.city ? ` · ${detail.city}${detail.region ? '/' + detail.region : ''}` : ''}
            {detail.venueName ? ` · ${detail.venueName}` : ''}
          </p>
        </div>
        <div className="row-actions">
          {detail.phase === 'CANCELED' ? (
            <span className="pill canceled">Cancelado</span>
          ) : detail.isClosed && latestClosure ? (
            <span className="pill confirmed">Fechado v{latestClosure.version}</span>
          ) : latestClosure?.reviewOpen ? (
            <span className="pill negotiation">Revisão aberta (v{latestClosure.version})</span>
          ) : (
            <span className="pill negotiation">Em andamento</span>
          )}
          {detail.canReconcile && detail.isClosed && (
            <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'openReview' })}>
              Abrir revisão
            </button>
          )}
          {detail.canSettle && !detail.isClosed && detail.economics.closeable && (
            <button type="button" className="button small" disabled={busy} onClick={closeShowNow}>
              Fechar apresentação (v{(latestClosure?.version ?? 0) + 1})
            </button>
          )}
        </div>
      </header>

      {!detail.canEdit && detail.canReconcile && (
        <p className="notice">Histórico da sua equipe. Você pode conferir e corrigir os lançamentos anteriores. Novos lançamentos ficam com o Financeiro responsável.</p>
      )}
      {feedback && (
        <p className={`notice ${feedback.kind === 'ok' ? 'success' : 'error'}`} role="status">
          {feedback.text}
        </p>
      )}

      {detail.isClosed && latestClosure && (
        <div className="notice success fin-banner" role="status">
          <div>
            <strong>Fechamento v{latestClosure.version} concluído</strong> em {formatDateBr(todaySaoPaulo(new Date(latestClosure.closedAt)))} por {latestClosure.closedByName}.
            Registros financeiros ficam preservados até abertura explícita de revisão.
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

      {/* 4 métricas principais do Show */}
      <section className="fin-metrics" aria-label="Resumo financeiro desta apresentação">
        <div className="fin-metric">
          <small>Valor do Show</small>
          <strong>{detail.economics.grossCents === null ? 'A definir' : formatMoney(detail.economics.grossCents)}</strong>
          <span className="fin-metric-sub">
            {detail.economics.baseFeeCents !== null
              ? `Cachê: ${formatMoney(detail.economics.baseFeeCents)}`
              : 'Composição a definir'}
          </span>
        </div>
        <div className="fin-metric">
          <small>Recebido no Show</small>
          <strong>{formatMoney(detail.receiptsSummary.attributedToShowCents)}</strong>
          <span className="fin-metric-sub">
            {detail.receiptsSummary.netReceivedCents !== null ? `Acordo: ${formatMoney(detail.receiptsSummary.netReceivedCents)}` : 'Valor global restrito'}
            {detail.receiptsSummary.refundedCents && detail.receiptsSummary.refundedCents !== '0' ? ` · Dev. ${formatMoney(detail.receiptsSummary.refundedCents)}` : ''}
          </span>
          {(detail.transfers.length > 0 || detail.custodianTeams.length > 0) && (
            <span className="fin-metric-sub">Custódia após repasses: {formatMoney(detail.receiptsSummary.custodyCents)}</span>
          )}
          {detail.receiptsSummary.dealRemainingCents !== null && <span className="fin-metric-sub"><strong className="fin-restante-label">Falta receber (acordo):</strong> {formatMoney(detail.receiptsSummary.dealRemainingCents)}</span>}
        </div>
        <div className="fin-metric">
          <small>Pago a terceiros</small>
          <strong>{formatMoney(detail.economics.externalPaidTotalCents)}</strong>
          <span className="fin-metric-sub">{detail.economics.ownSettledTotalCents !== '0' ? `Fee próprio acertado: ${formatMoney(detail.economics.ownSettledTotalCents)}` : 'Pagamentos registrados'}</span>
        </div>
        <div className="fin-metric fin-metric-accent">
          <small>Falta pagar</small>
          <strong>{formatMoney(detail.economics.totalToPayCents)}</strong>
          <span className="fin-metric-sub">Obrigações e custos em aberto</span>
        </div>
      </section>

      {!detail.ownsEconomics ? <p className="notice">Comissão, Fee e resultado permanecem na equipe de origem. Confira aqui o caixa e os pagamentos da sua equipe.</p> :
      <section className="panel inset fin-result-summary" aria-label="Resultado da carreira e composição financeira">
        <div className="fin-result-main">
          <small>Resultado da carreira</small>
          <strong className={detail.economics.negativeResult ? 'fin-result-negative' : ''}>{detail.economics.resultCents === null ? 'A apurar' : formatMoney(detail.economics.resultCents)}</strong>
          {detail.economics.negativeResult && <small className="muted">Resultado negativo neste Show</small>}
        </div>
        <div className="fin-composition">
          <strong>Composição financeira</strong>
          {!detail.economics.negativeResult && detail.economics.resultCents !== null && parts.length > 0 && (
            <div className="fin-strip" aria-hidden="true">
              {parts.map(([label, amount, color]) => <span key={label} style={{ flex: Number(amount), background: color }} />)}
            </div>
          )}
          <dl className="fin-result-breakdown">
            {parts.map(([label, amount, color]) => <div key={label}>
              <dt><span className="fin-dot" style={{ background: color }} />{label}</dt>
              <dd>{formatMoney(amount)}</dd>
            </div>)}
          </dl>
        </div>
      </section>}

      <div className="fin-desk-grid">
        {/* COLUNA PRINCIPAL */}
        <div className="stack">
          <div className="fin-tablist fin-detail-tabs" role="tablist" aria-label="Movimentações financeiras" onKeyDown={e => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault();
            const next = e.key === 'Home' ? 'receipts' : e.key === 'End' ? 'payments' : financeTab === 'receipts' ? 'payments' : 'receipts';
            setFinanceTab(next);
            (next === 'receipts' ? receiptTabRef : paymentTabRef).current?.focus();
          }}>
            <button ref={receiptTabRef} type="button" role="tab" id={financeTabId + '-receipts-tab'} aria-controls={financeTabId + '-receipts-panel'} aria-selected={financeTab === 'receipts'} tabIndex={financeTab === 'receipts' ? 0 : -1} className="fin-tab" onClick={() => setFinanceTab('receipts')}>
              Recebimentos{detail.signals.some(s => s.status !== 'CONFIRMED') && <span className="fin-tab-note"> · sinal a conferir</span>}
            </button>
            <button ref={paymentTabRef} type="button" role="tab" id={financeTabId + '-payments-tab'} aria-controls={financeTabId + '-payments-panel'} aria-selected={financeTab === 'payments'} tabIndex={financeTab === 'payments' ? 0 : -1} className="fin-tab" onClick={() => setFinanceTab('payments')}>Pagamentos</button>
          </div>
          <div className="stack" role="tabpanel" id={financeTabId + '-receipts-panel'} aria-labelledby={financeTabId + '-receipts-tab'} hidden={financeTab !== 'receipts'}>
          {/* 1. RECEBIMENTOS & CONFERÊNCIA DE SINAL */}
          <section className="panel inset stack" aria-label="Recebimentos do contratante e conferência de sinal">
            <div className="section-head">
              <div>
                <h2>Recebimentos e conferência de sinal</h2>
                <p className="muted">Se o sinal já entrou, confirme aqui. Não precisa lançar de novo.</p>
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

            {/* Sinais comerciais */}
            {detail.signals.length > 0 && (
              <div className="stack">
                <h3>Sinais informados pelo Comercial</h3>
                {detail.signals.map(sig => (
                  <div key={sig.evidenceId} className="sub-card fin-line-row">
                    <div>
                      <strong>Sinal · {formatMoney(sig.amountCents)}</strong>
                      <small className="muted">Informado em {formatDateBr(sig.paidAt)}</small>
                      {sig.incoherentReason && <small className="error-text">{sig.incoherentReason}</small>}
                    </div>
                    <div className="row-actions">
                      <span
                        className={`pill ${
                          sig.status === 'CONFIRMED' ? 'confirmed' : sig.status === 'MISSING' ? 'canceled' : 'negotiation'
                        }`}
                      >
                        {sig.status === 'CONFIRMED' ? 'Conferido' : sig.status === 'MISSING' ? 'Não localizado' : 'A conferir'}
                      </span>
                      {editableOpen && sig.status !== 'CONFIRMED' && (
                        <>
                          <button type="button" className="button small" disabled={busy} onClick={() => confirmSignal(sig.evidenceId)}>
                            Confirmar sinal
                          </button>
                          {sig.status !== 'MISSING' && (
                            <button type="button" className="button quiet small" disabled={busy} onClick={() => markSignalMissing(sig.evidenceId)}>
                              Não localizado
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Parcelas combinadas (PF-C07) */}
            {detail.installments.length > 0 && (
              <div className="stack">
                <h3>Parcelas do acordo</h3>
                {detail.installments.map(inst => (
                  <div key={inst.id} className="sub-card fin-line-row">
                    <div>
                      <strong>
                        Parcela {inst.position} · {formatMoney(inst.scheduledCents)}
                      </strong>
                      <small className="muted">
                        {inst.dueDate ? `Venc. ${formatDateBr(inst.dueDate)}` : 'Sem vencimento fixado'} · Pago/abatido:{' '}
                        {formatMoney(inst.paidCents)}
                        {inst.absorbedPaidCents !== '0' ? ` (inclui ${formatMoney(inst.absorbedPaidCents)} de sinal/excedente)` : ''}
                      </small>
                    </div>
                    <div className="row-actions">
                      <span className={`pill ${inst.status === 'PAID' ? 'confirmed' : inst.status === 'PARTIAL' ? 'negotiation' : 'canceled'}`}>
                        {inst.status === 'PAID'
                          ? 'Recebida'
                          : inst.status === 'REFUNDED'
                            ? 'Devolvida'
                            : inst.status === 'PARTIAL'
                              ? `Falta ${formatMoney(inst.remainingCents)}`
                              : 'Em aberto'}
                      </span>
                      {editableOpen && inst.directQuote && (
                        <button type="button" className="button small" disabled={busy} onClick={() => markInstallmentDirect(inst)}>
                          Marcar recebido
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Lista de recebimentos/devoluções */}
            <div className="stack">
              <h3>Movimentos registrados ({detail.receipts.filter(r => !r.voided).length})</h3>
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
                      <div className="row-actions">
                        {editableOpen && detail.isSharedDeal && (
                          <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'attribute', receipt: r })}>
                            Atribuir
                          </button>
                        )}
                        <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'editReceipt', receipt: r })}>
                          Corrigir
                        </button>
                        <button
                          type="button"
                          className="button quiet small"
                          disabled={busy}
                          onClick={() =>
                            runAction(
                              'finance.receipt.void',
                              { showId: detail.id, receiptId: r.id, onlyWrongRecord: true, reason: 'Anotação desfeita no Financeiro' },
                              'Anotação de recebimento desfeita.',
                            )
                          }
                        >
                          Desfazer
                        </button>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="muted">Nenhum recebimento conferido ainda.</p>
              )}
            </div>

            {/* Repasses entre equipes (pacote misto) */}
            {(detail.isMixedMultiTeamDeal || detail.custodianTeams.length > 0 || detail.transfers.length > 0) && (
              <div className="stack">
                <div className="section-head">
                  <h3>Repasses reais entre equipes</h3>
                  {editableOpen && (
                    <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'transfer' })}>
                      + Registrar repasse
                    </button>
                  )}
                </div>
                <p className="muted">
                  Em custódia externa para este Show: <strong>{formatMoney(detail.receiptsSummary.externalHeldForShowCents)}</strong> · Repassado:{' '}
                  <strong>{formatMoney(detail.receiptsSummary.inboundTransferCents)}</strong> · Pendente:{' '}
                  <strong>{formatMoney(detail.receiptsSummary.pendingInboundTransferCents)}</strong>
                </p>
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
              </div>
            )}
          </section>

          {detail.isNineContext && teamFeeSection}
          </div>
          <div className="stack" role="tabpanel" id={financeTabId + '-payments-panel'} aria-labelledby={financeTabId + '-payments-tab'} hidden={financeTab !== 'payments'}>
          {/* 2. CUSTOS DA PRODUÇÃO (FONTE ÚNICA) */}
          <section className="panel inset stack" aria-label="Custos e pagamentos da Produção">
            <div className="section-head">
              <div>
                <h2>Custos da Produção</h2>
                <p className="muted">
                  Mesmos lançamentos da Produção, sem duplicar despesas.
                  {detail.delivery ? ` Prestação entregue em ${formatDateBr(todaySaoPaulo(new Date(detail.delivery.deliveredAt)))} (${formatMoney(detail.delivery.costCents)}).` : ' Prestação ainda em aberto.'}
                </p>
              </div>
              {editableOpen && (
                <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'addCost' })}>
                  + Complementar custo
                </button>
              )}
            </div>

            {detail.resources.length > 0 && (
              <div className="sub-card">
                <strong>Recursos disponibilizados (fora do custo efetivo):</strong>{' '}
                {detail.resources.map(r => `${formatMoney(r.amountCents)} em ${formatDateBr(r.providedAt)}${r.recipientName ? ` (${r.recipientName})` : ''}`).join(' · ')}
              </div>
            )}

            {detail.costs.length > 0 ? (
              <div className="stack">
                {detail.costs.map(cost => {
                  const pix = cost.paymentDetails.recorded.destination;
                  const bal = cost.balanceCents ? BigInt(cost.balanceCents) : 0n;
                  return (
                    <div key={cost.id} className="sub-card fin-line-row">
                      <div className="stack" style={{ gap: 4 }}>
                        <div className="row-actions">
                          <strong>{cost.name}</strong>
                          <span className="fin-chip">{COST_CAT_LABELS[cost.costCategory] ?? cost.costCategory}</span>
                          {cost.paymentDetails.divergent && <span className="fin-chip fin-chip-warn">Pix alterado no cadastro</span>}
                        </div>
                        <small className="muted">
                          Valor: <strong>{formatMoney(cost.amountCents)}</strong> · Saldo:{' '}
                          <strong>{cost.balanceCents === null ? 'Quitado/prévio' : formatMoney(cost.balanceCents)}</strong>
                          {cost.paymentDetails.recipientName ? ` · Destinatário: ${cost.paymentDetails.recipientName}` : ''}
                        </small>
                        {pix && (
                          <div className="row-actions">
                            <code className="pix-code">{pix}</code>
                            <button
                              type="button"
                              className="button quiet small"
                              onClick={() => copyPix(`cost-${cost.id}`, pix)}
                            >
                              {copiedKey === `cost-${cost.id}` ? 'Pix copiado!' : 'Copiar Pix'}
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="row-actions">
                        {editableOpen && (
                          <label>
                            <span className="sr-only">Classificação de {cost.name}</span>
                            <select
                              value={cost.costCategory}
                              onChange={e => changeCostCategory(cost, e.target.value)}
                              disabled={busy}
                            >
                              <option value="UNCLASSIFIED">Ordinário</option>
                              <option value="OWN">Próprio</option>
                              <option value="LOGISTICS">Logística</option>
                            </select>
                          </label>
                        )}
                        {reconcileOpen && bal > 0n && (
                          <button type="button" className="button small" onClick={() => openModal({ kind: 'costPay', cost })}>
                            Pagar
                          </button>
                        )}
                        {bal === 0n && cost.balanceCents !== null && <span className="pill confirmed">Pago</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="muted">Nenhum custo de Produção registrado para este Show.</p>
            )}
          </section>

          {/* 3. MESA ÚNICA DE OBRIGAÇÕES: FEE, COMISSÃO E CARREIRA */}
          <section className="panel inset stack" aria-label="Pagamentos de Fee, comissão e carreira">
            <div className="section-head">
              <div>
                <h2>Fee, comissão e divisão da carreira</h2>
                <p className="muted">Registre os valores já pagos ou acertados.</p>
              </div>
              {detail.ownsEconomics && detail.canSettle && !detail.isClosed && (
                <button type="button" className="button quiet small" onClick={() => openModal({ kind: 'terms' })}>
                  Editar condições econômicas
                </button>
              )}
            </div>

            <div className="fin-summary-bar">
              <span>Cachê original: <strong>{formatMoney(detail.economics.baseFeeCents)}</strong></span>
              <span>Verba logística: <strong>{detail.economics.logisticsBudgetCents === null ? 'A definir' : formatMoney(detail.economics.logisticsBudgetCents)}</strong></span>
              {detail.economics.logisticsDeltaCents !== null && detail.economics.logisticsBudgetCents !== '0' && (
                <span>
                  Diferença logística: <strong>{formatMoney(detail.economics.logisticsDeltaCents)}</strong>
                </span>
              )}
              <span>Fee Nine ({detail.terms.feePercentFormatted}%): <strong>{formatMoney(detail.economics.feeCents)}</strong></span>
              <span>Comissão ({detail.terms.commissionPercentFormatted}%): <strong>{formatMoney(detail.economics.commissionCents)}</strong></span>
            </div>

            {detail.obligations.length > 0 ? (
              <div className="stack">
                {detail.obligations.map(line => {
                  const rem = BigInt(line.remainingCents);
                  return (
                    <div key={line.key} className="sub-card fin-line-row">
                      <div className="stack" style={{ gap: 4 }}>
                        <div className="row-actions">
                          <strong>{line.label}</strong>
                          {line.ownFee && <span className="fin-chip">Fee próprio (mesmo titular)</span>}
                          {line.hasDivergence && <span className="fin-chip fin-chip-warn">Divergência</span>}
                        </div>
                        <small className="muted">
                          Credor: <strong>{line.creditorName}</strong> · Devido: <strong>{formatMoney(line.dueCents)}</strong> ·{' '}
                          {line.ownFee ? 'Acertado' : 'Pago'}: <strong>{formatMoney(line.paidCents)}</strong> · Falta:{' '}
                          <strong>{formatMoney(line.remainingCents)}</strong>
                        </small>
                        {line.payments.length > 0 && <details>
                          <summary>Histórico de pagamentos</summary>
                          {line.payments.map(payment => <div className="row-actions" key={payment.id}>
                            <small>{formatDateBr(payment.paidAt)} · {formatMoney(payment.amountCents)}
                              {payment.voided && ' · Desfeito · ' + payment.voidedReason}
                            </small>
                            {detail.canSettle && !detail.isClosed && !payment.voided && !payment.divergence &&
                              <button type="button" className="button quiet small" onClick={() => openModal({
                                kind: 'voidPayment', paymentId: payment.id,
                                label: line.label + ' · ' + formatMoney(payment.amountCents),
                              })}>Desfazer registro</button>}
                          </div>)}
                        </details>}
                        {line.destination && (
                          <div className="row-actions">
                            <code className="pix-code">{line.destination}</code>
                            <button
                              type="button"
                              className="button quiet small"
                              onClick={() => copyPix(`ob-${line.key}`, line.destination!)}
                            >
                              {copiedKey === `ob-${line.key}` ? 'Pix copiado!' : 'Copiar Pix'}
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="row-actions">
                        {rem <= 0n && !line.hasDivergence ? (
                          <span className="pill confirmed">{line.ownFee ? 'Acertado' : 'Pago'}</span>
                        ) : (
                          detail.canSettle && !detail.isClosed && (
                            <>
                              {line.directQuote && (
                                <button
                                  type="button"
                                  className="button small"
                                  disabled={busy}
                                  onClick={() => markObligationDirect(line)}
                                >
                                  {line.ownFee ? 'Acertar Fee próprio' : 'Marcar como pago'}
                                </button>
                              )}
                              <button
                                type="button"
                                className="button quiet small"
                                onClick={() => openModal({ kind: 'obligationPay', line })}
                              >
                                {line.ownFee ? 'Acertar parcial' : 'Registrar pagamento'}
                              </button>
                            </>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="muted">
                {detail.ownsEconomics ? 'Configure cachê original, percentuais aplicáveis ou regra de carreira do artista para calcular as obrigações.' : 'Nenhuma obrigação de carreira nesta equipe.'}
              </p>
            )}
          </section>

          {!detail.isNineContext && teamFeeSection}
          </div>

        </div>

        {/* COLUNA LATERAL: FECHAMENTO & HISTÓRICO DE VERSÕES */}
        <aside className="stack">
          <section className="panel inset stack" aria-label="Fechamento individual e demonstrativo">
            <h2>Fechamento individual</h2>
            {detail.economics.closeable ? (
              <div className="stack">
                <p className="notice success">
                  Todas as dependências aplicáveis deste Show estão quitadas.
                    {detail.economics.teamFeeAwaitingNineConfirmation
                    ? ' A Taxa Nine Shows informada aguarda apenas conferência da Nine e não impede o fechamento autônomo.'
                    : ''}
                  {detail.economics.teamFeeNotLocatedNotice
                    ? ' Atenção: há pagamento de Taxa Nine Shows marcado como não localizado pela Nine.'
                    : ''}
                </p>
                {editableOpen && (
                  <button type="button" className="button" disabled={busy} onClick={closeShowNow}>
                    Fechar apresentação e gerar PDF (v{(latestClosure?.version ?? 0) + 1})
                  </button>
                )}
              </div>
            ) : (
              <div className="stack">
                <p className="muted">Pendências para concluir o fechamento deste Show:</p>
                <ul className="fin-issues-list">
                  {detail.economics.issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            {detail.closures.length > 0 && (
              <div className="stack">
                <h3>Versões fechadas (PDF privado do Artista)</h3>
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
        </aside>
      </div>

      {/* NATIVE <dialog> MODAL — PF-H07 proteção contra clique acidental fora (closedby="closerequest") */}
      <dialog
        ref={dialogRef}
        id={dialogId}
        className="fin-dialog"
        aria-labelledby={`${dialogId}-title`}
        onCancel={e => {
          e.preventDefault();
          requestClose();
        }}
        {...({ closedby: 'closerequest' } as Record<string, string>)}
      >
        {modal && (
          <form onChangeCapture={() => setModalDirty(true)} onSubmit={handleModalSubmit} className="stack">
            <div className="section-head">
              <h2 id={`${dialogId}-title`}>
                {modal.kind === 'receipt' && `Registrar ${RECEIPT_KIND_LABELS[modal.mode]}`}
                {modal.kind === 'editReceipt' && 'Corrigir recebimento / confirmar origem'}
                {modal.kind === 'attribute' && 'Distribuir recebimento entre apresentações'}
                {modal.kind === 'prices' && 'Definir valores individuais do pacote'}
                {modal.kind === 'terms' && 'Editar condições econômicas do Show'}
                {modal.kind === 'costPay' && `Registrar pagamento · ${modal.cost.name}`}
                {modal.kind === 'addCost' && 'Complementar custo no Financeiro'}
                {modal.kind === 'obligationPay' && `${modal.line.ownFee ? 'Acertar' : 'Pagar'} · ${modal.line.label}`}
                {modal.kind === 'transfer' && 'Registrar repasse real entre equipes'}
                {modal.kind === 'teamFeeRule' && 'Configurar Taxa Nine Shows (ADMIN Nine)'}
                {modal.kind === 'teamFeeEntry' && 'Registrar pagamento da Taxa Nine Shows'}
                {modal.kind === 'voidPayment' && 'Desfazer registro incorreto'}
                {modal.kind === 'openReview' && 'Abrir revisão contextual pós-fechamento'}
              </h2>
              <button type="button" className="button quiet small" onClick={requestClose}>
                Fechar
              </button>
            </div>

            {(modal.kind === 'receipt' || modal.kind === 'editReceipt') && (
              <>
                <div className="grid-2">
                  <label>
                    Valor (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} placeholder="1500,00" required autoFocus />
                  </label>
                  <label>
                    Data efetiva
                    <input type="date" value={fDate} onChange={e => setFDate(e.target.value)} required />
                  </label>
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
                    Motivo da correção (obrigatório ao alterar valor/data ou origem conhecida)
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
                    <input value={tFeePct} onChange={e => setTFeePct(e.target.value)} placeholder="5" />
                  </label>
                  <label>
                    Comissão (%)
                    <input value={tCommPct} onChange={e => setTCommPct(e.target.value)} placeholder="5" />
                  </label>
                </div>
                {detail.phase === 'CANCELED' && (
                  <div className="sub-card stack">
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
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
                          v{r.version} · vigente {formatDateBr(r.effectiveDate)} ({r.sharesCount} beneficiário(s))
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
                  <label>
                    Data do pagamento
                    <input type="date" value={fDate} onChange={e => setFDate(e.target.value)} required />
                  </label>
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

            {modal.kind === 'addCost' && (
              <>
                <label>
                  Descrição da despesa
                  <input value={fDesc} onChange={e => setFDesc(e.target.value)} required autoFocus />
                </label>
                <div className="grid-2">
                  <label>
                    Valor (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} placeholder="150,00" />
                  </label>
                  <label>
                    Destinatário
                    <input value={fRecipientName} onChange={e => setFRecipientName(e.target.value)} placeholder="Nome do fornecedor" />
                  </label>
                </div>
                <label>
                  Pix / destino (opcional)
                  <input value={fDestination} onChange={e => setFDestination(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'obligationPay' && (
              <>
                <div className="grid-2">
                  <label>
                    Valor (R$)
                    <input value={fAmount} onChange={e => setFAmount(e.target.value)} required autoFocus />
                  </label>
                  <label>
                    Data efetiva
                    <input type="date" value={fDate} onChange={e => setFDate(e.target.value)} required />
                  </label>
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
                      Cobertura da diferença (RF-04)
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
                  <label>
                    Data do repasse
                    <input type="date" value={fDate} onChange={e => setFDate(e.target.value)} required />
                  </label>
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
                  <label>
                    Data efetiva
                    <input type="date" value={fDate} onChange={e => setFDate(e.target.value)} required />
                  </label>
                </div>
                <label>
                  Observação (opcional)
                  <input value={fNote} onChange={e => setFNote(e.target.value)} />
                </label>
              </>
            )}

            {modal.kind === 'voidPayment' && <>
              <p>{modal.label}</p>
              <label>Motivo da correção
                <textarea value={fReason} onChange={e => setFReason(e.target.value)} required maxLength={240} autoFocus />
              </label>
              <label><input type="checkbox" required /> Só o registro está incorreto. O dinheiro não foi devolvido.</label>
            </>}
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

            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="button quiet" onClick={requestClose}>
                Cancelar
              </button>
              <button type="submit" className="button" disabled={busy}>
                {busy ? 'Salvando...' : 'Confirmar'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
