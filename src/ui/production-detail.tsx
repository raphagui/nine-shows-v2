'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import {
  type CatalogPersonCandidate,
  type PaymentDestinationType,
  type ProductionMode,
} from '@/domain/production';
import {
  centsToInput,
  copyTextSafe,
  formatDateBr,
  formatFileSize,
  formatMoney,
  formatShowTiming,
  formatTimestampBr,
  makeRequestId,
  postCommand,
  uploadProductionProof,
  validateNumericTyping,
} from './format';
import { ContextMenu } from './context-menu';
import { DatePickerInput } from './date-picker';
import { ModalDialog } from './modal-dialog';
import { PersonSearchPicker } from './person-search-picker';
import { Monogram } from './shared';
import { responsibilityModeForTeam, canChangeResponsibilityTeam, type ResponsibilityChoice } from '@/domain/responsibilities';

type PaymentItem = {
  id: string;
  amountCents: string;
  paidAt: string;
  recipientName: string;
  destination: string | null;
  destinationType: string | null;
  alreadyPaid: boolean;
  divergence: boolean;
  note: string | null;
  voided: boolean;
  voidedNote: string | null;
  recordedByName: string;
  createdAt: string;
};

type ProductionEntryItem = {
  id: string;
  revision: number;
  kind: 'TEAM' | 'EXPENSE';
  displayName: string;
  personId?: string | null;
  personName?: string | null;
  personReference?: string | null;
  receiverId?: string | null;
  receiverName?: string | null;
  payeeIsNineOrg?: boolean;
  payeeNameFree?: string | null;
  description: string | null;
  amountCents?: string | null;
  funding?: 'DUE' | 'NINE_PAID' | 'REFUND' | 'OTHER_PAID';
  costCategory?: 'UNCLASSIFIED' | 'OWN' | 'LOGISTICS' | 'EXTERNAL_CLIENT';
  nineCost?: boolean;
  note?: string | null;
  proofDocument?: {
    id: string;
    originalName: string;
    mimeType: string;
    byteSize: number;
    sha256: string;
  } | null;
  destinationOverride?: boolean;
  paymentDetails?: {
    recipientName: string;
    recorded: { destination: string; destinationType: PaymentDestinationType | '' };
    current: { destination: string; destinationType: PaymentDestinationType | '' };
    divergent: boolean;
    version: string;
  };
  balanceCents?: string | null;
  hasDivergence?: boolean;
  lockedPayee?: boolean;
  canRemove?: boolean;
  directPaymentQuote?: {
    amountCents: string;
    recipientName: string;
    destination: string;
    destinationType: PaymentDestinationType;
    serialized: string;
  } | null;
  payments?: PaymentItem[];
};

export type ProductionDetailData = {
  id: string;
  revision: number;
  dealId: string;
  artistId: string;
  artistName: string;
  title: string;
  commercialDate: string | null;
  clockTime: string | null;
  overnight: boolean;
  effectiveDate: string | null;
  durationMinutes: number | null;
  venue: {
    id: string;
    name: string;
    city: string | null;
    region: string | null;
    street: string | null;
    addressNumber: string | null;
    contactName: string | null;
    contactPhone: string | null;
  } | null;
  city: string | null;
  region: string | null;
  country: string | null;
  riderTitle?: string | null;
  riderText?: string | null;
  hospitalityRiderTitle?: string | null;
  hospitalityRiderText?: string | null;
  phase: string;
  confirmed: boolean;
  productionMode: ProductionMode;
  productionTeamId: string | null;
  productionTeamName: string | null;
  productionResponsiblePersonId: string | null;
  productionResponsibleName: string;
  financeMode: ProductionMode;
  financeTeamId: string | null;
  financeTeamName: string | null;
  statusKey: string;
  statusLabel: string;
  statusTone: string;
  isArtistOnly: boolean;
  canAssign: boolean;
  canEditProduction: boolean;
  canDeliver: boolean;
  canOpenFinance: boolean;
  canEditFinance: boolean;
  hasFinancialClosure?: boolean;
  financialClosedLocked?: boolean;
  lateAdjustmentsCount?: number;
  lateRemovedCount?: number;
  lateLatestActorName?: string | null;
  requiresNineCostAck: boolean;
  operatingTeamId: string;
  totals: {
    teamCount: number;
    expenseCount: number;
    costCents: string | null;
    teamCents: string | null;
    expensesCents: string | null;
    paidCents: string | null;
    previouslyPaidCents: string | null;
    dueCents: string | null;
    resourcesTotalCents: string | null;
    unknownCount: number;
    pendingCount: number;
  };
  delivery: {
    id: string;
    teamId: string;
    deliveredByName: string;
    deliveredAt: string;
    costCents: string;
    unknownCount: number;
    entryCount: number;
    snapshot: {
      costCents?: string;
      teamCents?: string;
      expensesCents?: string;
      entries?: Array<{
        id: string;
        kind: string;
        nameAtDelivery: string;
        receiverAtDelivery: string | null;
        destinationAtDelivery: string | null;
        description: string;
        amountCents: string | null;
        proofName: string | null;
      }>;
    };
  } | null;
  deliveryReview: {
    missingPaymentCount: number;
    missingProofCount: number;
    summaryText: string;
  } | null;
  entries: ProductionEntryItem[];
  resources: Array<{
    id: string;
    amountCents: string;
    occurredAt: string;
    recipientName: string | null;
    note: string | null;
    recordedByName: string;
    createdAt: string;
  }>;
  history: Array<{
    id: string;
    label: string;
    detail: string | null;
    actorName: string;
    at: string;
  }>;
  peopleCatalog: CatalogPersonCandidate[];
  priorShows: Array<{
    id: string;
    title: string;
    commercialDate: string | null;
    effectiveDate: string | null;
    clockTime: string | null;
    teamEntries: Array<{
      id: string;
      personId: string | null;
      name: string;
      description: string | null;
      amountCents: string | null;
      alreadyInShow: boolean;
    }>;
  }>;
  assignableProducers: Array<{ personId: string; name: string; teamId: string; teamName: string }>;
  assignableTeams: Array<{ id: string; name: string; organizationName: string; isNineOrg: boolean }>;
};

type ModalState =
  | null
  | { kind: 'team'; entry?: ProductionEntryItem }
  | { kind: 'expense'; entry?: ProductionEntryItem }
  | { kind: 'remove'; entry: ProductionEntryItem }
  | { kind: 'importTeam' }
  | { kind: 'deliver' }
  | { kind: 'deliverySnapshot' }
  | { kind: 'assign' }
  | { kind: 'history' }
  | { kind: 'payment'; entry: ProductionEntryItem; payment?: PaymentItem }
  | { kind: 'voidPayment'; entry: ProductionEntryItem; payment: PaymentItem }
  | { kind: 'resource' }
  | { kind: 'rider'; kindType: 'tech' | 'hosp' };

type Props = {
  initialDetail: ProductionDetailData;
  context: string | null;
  isAdmin: boolean;
  today: string;
};

export function ProductionDetail({ initialDetail, context, isAdmin, today }: Props) {
  const [detail, setDetail] = useState<ProductionDetailData>(initialDetail);
  const [viewArea, setViewArea] = useState<'producao' | 'financeiro'>(
    !initialDetail.canEditProduction && initialDetail.canOpenFinance ? 'financeiro' : 'producao',
  );
  const [notice, setNotice] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [modalError, setModalError] = useState('');
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);

  function dismissDialog() {
    if (pending) return;
    setDirty(false);
    setModal(null);
  }

  function closeDialog() {
    if (pending || (dirty && !window.confirm('Descartar as alterações desta janela?'))) return;
    dismissDialog();
  }

  // Team modal states (R2 B-H06)
  const [tPersonId, setTPersonId] = useState<string | null>(null);
  const [tPersonQuery, setTPersonQuery] = useState('');
  const [tConfirmNew, setTConfirmNew] = useState(false);
  const [tDescription, setTDescription] = useState('');
  const [tAmount, setTAmount] = useState('');
  const [tOtherReceiver, setTOtherReceiver] = useState(false);
  const [tReceiverId, setTReceiverId] = useState<string | null>(null);
  const [tReceiverQuery, setTReceiverQuery] = useState('');
  const [tDest, setTDest] = useState('');
  const [tDestType, setTDestType] = useState<PaymentDestinationType>('PIX');
  const [tUpdatePix, setTUpdatePix] = useState(false);
  const [tNote, setTNote] = useState('');
  const [tNineCost, setTNineCost] = useState(false);

  // Expense modal states (R2 B-H04)
  const [eDescription, setEDescription] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eReceiverChoice, setEReceiverChoice] = useState<string>(''); // '' | 'NINE' | personId
  const [eReceiverQuery, setEReceiverQuery] = useState('');
  const [eSaveReceiver, setESaveReceiver] = useState(false);
  const [eDest, setEDest] = useState('');
  const [eDestType, setEDestType] = useState<PaymentDestinationType>('PIX');
  const [eUpdatePix, setEUpdatePix] = useState(false);
  const [eProofId, setEProofId] = useState<string | null>(null);
  const [eProofName, setEProofName] = useState<string | null>(null);
  const [eClearProof, setEClearProof] = useState(false);
  const [eUploading, setEUploading] = useState(false);
  const [eNote, setENote] = useState('');
  const [eNineCost, setENineCost] = useState(false);

  // Remove modal state
  const [removeNote, setRemoveNote] = useState('');

  // Import team modal state (S58 + R2.1 B-H08)
  const [impSourceId, setImpSourceId] = useState('');
  const [impSelected, setImpSelected] = useState<string[]>([]);
  const [impCopyAmounts, setImpCopyAmounts] = useState(false);

  // Atribuições independentes: um único seletor contextual por responsabilidade.
  const [assignArea, setAssignArea] = useState<'production' | 'finance'>('production');
  const [assignChoice, setAssignChoice] = useState('');

  // Payment / Void / Resource modal states (Financeiro handoff)
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(today);
  const [payRecipient, setPayRecipient] = useState('');
  const [payDestChoice, setPayDestChoice] = useState<'recorded' | 'current' | 'other'>('recorded');
  const [payDest, setPayDest] = useState('');
  const [payDestType, setPayDestType] = useState<PaymentDestinationType>('PIX');
  const [payAlready, setPayAlready] = useState(false);
  const [payNote, setPayNote] = useState('');
  const [voidNote, setVoidNote] = useState('');
  const [resAmount, setResAmount] = useState('');
  const [resDate, setResDate] = useState(today);
  const [resRecipient, setResRecipient] = useState('');
  const [resNote, setResNote] = useState('');

  const effectiveArea: 'producao' | 'financeiro' =
    detail.canOpenFinance && viewArea === 'financeiro' ? 'financeiro' : 'producao';
  const canEditCostsNow = effectiveArea === 'financeiro' ? detail.canEditFinance : detail.canEditProduction;

  const teamEntries = useMemo(() => detail.entries.filter(e => e.kind === 'TEAM'), [detail.entries]);
  const expenseEntries = useMemo(() => detail.entries.filter(e => e.kind === 'EXPENSE'), [detail.entries]);

  const [tSelectedPersonObj, setTSelectedPersonObj] = useState<CatalogPersonCandidate | null>(null);
  const [eSelectedReceiverObj, setESelectedReceiverObj] = useState<CatalogPersonCandidate | null>(null);

  const selectedPersonObj = useMemo(
    () => (tPersonId ? tSelectedPersonObj?.id === tPersonId ? tSelectedPersonObj : detail.peopleCatalog.find(p => p.id === tPersonId) ?? null : null),
    [detail.peopleCatalog, tPersonId, tSelectedPersonObj],
  );
  const selectedExpReceiverObj = useMemo(
    () =>
      eReceiverChoice && eReceiverChoice !== 'NINE'
        ? eSelectedReceiverObj?.id === eReceiverChoice
          ? eSelectedReceiverObj
          : detail.peopleCatalog.find(p => p.id === eReceiverChoice) ?? null
        : null,
    [detail.peopleCatalog, eReceiverChoice, eSelectedReceiverObj],
  );

  async function refresh() {
    const res = await fetch(`/api/foundation/production/${detail.id}`, { cache: 'no-store' });
    if (res.ok) {
      const fresh = (await res.json()) as ProductionDetailData;
      setDetail(fresh);
    }
  }

  async function runAction(fn: () => Promise<string>) {
    setPending(true);
    setModalError('');
    try {
      const msg = await fn();
      await refresh();
      setModal(null);
      setDirty(false);
      setNotice(msg);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Não foi possível concluir a ação.');
    } finally {
      setPending(false);
    }
  }

  function openTeamModal(entry?: ProductionEntryItem) {
    setTPersonId(entry?.personId ?? null);
    setTPersonQuery(entry?.personName ?? entry?.payeeNameFree ?? '');
    setTConfirmNew(false);
    setTDescription(entry?.description ?? '');
    setTAmount(entry?.amountCents ? centsToInput(entry.amountCents) : '');
    const isOther = Boolean(
      entry && (entry.receiverId || (entry.personId && entry.payeeNameFree)),
    );
    setTOtherReceiver(isOther);
    setTReceiverId(entry?.receiverId ?? null);
    setTReceiverQuery(isOther ? (entry?.receiverName ?? entry?.payeeNameFree ?? '') : '');
    setTDest(entry?.paymentDetails?.recorded.destination ?? '');
    setTDestType((entry?.paymentDetails?.recorded.destinationType as PaymentDestinationType) || 'PIX');
    setTUpdatePix(false);
    setTNote(entry?.note ?? '');
    setTNineCost(Boolean(entry?.nineCost));
    setModalError('');
    setDirty(false);
    setModal({ kind: 'team', entry });
  }

  function openExpenseModal(entry?: ProductionEntryItem) {
    setEDescription(entry?.description ?? '');
    setEAmount(entry?.amountCents ? centsToInput(entry.amountCents) : '');
    if (entry?.payeeIsNineOrg) {
      setEReceiverChoice('NINE');
      setEReceiverQuery('Nine Shows');
    } else if (entry?.receiverId) {
      setEReceiverChoice(entry.receiverId);
      setEReceiverQuery(entry.receiverName ?? '');
    } else {
      setEReceiverChoice('');
      setEReceiverQuery(entry?.payeeNameFree ?? '');
    }
    setESaveReceiver(false);
    setEDest(entry?.paymentDetails?.recorded.destination ?? '');
    setEDestType((entry?.paymentDetails?.recorded.destinationType as PaymentDestinationType) || 'PIX');
    setEUpdatePix(false);
    setEProofId(entry?.proofDocument?.id ?? null);
    setEProofName(entry?.proofDocument?.originalName ?? null);
    setEClearProof(false);
    setENote(entry?.note ?? '');
    setENineCost(Boolean(entry?.nineCost));
    setModalError('');
    setDirty(false);
    setModal({ kind: 'expense', entry });
  }

  function openImportTeamModal() {
    const first = detail.priorShows[0];
    setImpSourceId(first?.id ?? '');
    setImpSelected(first ? first.teamEntries.filter(t => !t.alreadyInShow).map(t => t.id) : []);
    setImpCopyAmounts(false);
    setModalError('');
    setDirty(false);
    setModal({ kind: 'importTeam' });
  }

  function assignOptions(area: 'production' | 'finance') {
    const choices: Array<ResponsibilityChoice & { key: string; label: string }> = [
      { key: 'UNASSIGNED', mode: 'UNASSIGNED', teamId: null, label: 'A definir' },
      { key: 'NONE', mode: 'NONE', teamId: null, label: 'Não se aplica' },
    ];
    // Externos podem operar fora do ambiente sem equipe participante; a escolha é explícita, só para ADMIN.
    if (isAdmin) choices.push({ key: 'EXTERNAL', mode: 'EXTERNAL', teamId: null, label: 'Externa · sem equipe cadastrada' });
    for (const team of detail.assignableTeams) {
      const mode = responsibilityModeForTeam(team);
      const label = team.name + (mode === 'EXTERNAL' ? ' · externa' : '');
      if (area === 'production') {
        for (const p of detail.assignableProducers.filter(p => p.teamId === team.id)) {
          choices.push({ key: 'producer:' + p.teamId + ':' + p.personId, mode, teamId: team.id, producerPersonId: p.personId, label: p.name + ' · ' + label });
        }
      }
      choices.push({ key: 'team:' + team.id, mode, teamId: team.id, label: label + (area === 'production' ? ' · sem produtor específico' : '') });
    }
    return choices;
  }

  function openAssignModal(area: 'production' | 'finance') {
    const current = area === 'production' ? {
      mode: detail.productionMode, teamId: detail.productionTeamId, producerPersonId: detail.productionResponsiblePersonId,
    } : { mode: detail.financeMode, teamId: detail.financeTeamId, producerPersonId: null };
    const choice = assignOptions(area).find(o => o.mode === current.mode && o.teamId === current.teamId && (o.producerPersonId ?? null) === current.producerPersonId);
    setAssignArea(area);
    setAssignChoice(choice?.key ?? '');
    setModalError('');
    setDirty(false);
    setModal({ kind: 'assign' });
  }

  function openPaymentModal(entry: ProductionEntryItem, payment?: PaymentItem) {
    const defaultCents = payment ? payment.amountCents : entry.balanceCents ?? entry.amountCents ?? '';
    setPayAmount(defaultCents ? centsToInput(defaultCents) : '');
    setPayDate(payment?.paidAt ?? today);
    setPayRecipient(payment?.recipientName ?? (entry.payeeIsNineOrg ? '' : entry.paymentDetails?.recipientName ?? ''));
    setPayDestChoice('recorded');
    setPayDest(payment?.destination ?? entry.paymentDetails?.recorded.destination ?? '');
    setPayDestType((payment?.destinationType as PaymentDestinationType) || (entry.paymentDetails?.recorded.destinationType as PaymentDestinationType) || 'PIX');
    setPayAlready(payment ? payment.alreadyPaid : Boolean(entry.payeeIsNineOrg));
    setPayNote(payment?.note ?? '');
    setModalError('');
    setDirty(false);
    setModal({ kind: 'payment', entry, payment });
  }

  function selectCatalogPerson(p: CatalogPersonCandidate) {
    setTPersonId(p.id);
    setTSelectedPersonObj(p);
    setTPersonQuery(p.name);
    setTConfirmNew(false);
    if (!tOtherReceiver) {
      setTDest(p.paymentDestination ?? '');
      setTDestType((p.paymentDestinationType as PaymentDestinationType) || 'PIX');
    }
    setDirty(true);
  }

  async function submitTeam(e: FormEvent) {
    e.preventDefault();
    if (modal?.kind !== 'team') return;
    const numErr = validateNumericTyping(tAmount, 'Remuneração');
    if (numErr) {
      setModalError(numErr);
      return;
    }
    await runAction(async () => {
      await postCommand({
        action: 'production.entry.save',
        context,
        showId: detail.id,
        area: effectiveArea,
        entryId: modal.entry?.id ?? null,
        entryRevision: modal.entry?.revision ?? null,
        requestId: modal.entry ? undefined : makeRequestId('team'),
        kind: 'TEAM',
        personId: tPersonId,
        personQuery: tPersonQuery.trim() || null,
        createPerson: !tPersonId && Boolean(tPersonQuery.trim()),
        confirmNewPerson: tConfirmNew,
        otherReceiver: tOtherReceiver,
        receiverId: tOtherReceiver ? tReceiverId : null,
        receiverQuery: tOtherReceiver ? tReceiverQuery.trim() || null : null,
        destination: tDest.trim() || null,
        destinationType: tDest.trim() ? tDestType : null,
        destinationProvided: true,
        updatePix: tUpdatePix,
        description: tDescription.trim() || null,
        amount: tAmount.trim() || null,
        note: tNote.trim() || null,
        nineCost: tNineCost,
      });
      return modal.entry ? 'Profissional atualizado.' : 'Profissional adicionado à equipe.';
    });
  }

  async function handleExpenseProofUpload(file: File | null) {
    if (!file) return;
    setEUploading(true);
    setModalError('');
    try {
      const uploaded = await uploadProductionProof(detail.id, file, context);
      setEProofId(uploaded.id);
      setEProofName(uploaded.originalName);
      setEClearProof(false);
      setDirty(true);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Falha no envio do comprovante.');
    } finally {
      setEUploading(false);
    }
  }

  async function submitExpense(e: FormEvent) {
    e.preventDefault();
    if (modal?.kind !== 'expense') return;
    if (!eDescription.trim()) {
      setModalError('Descreva a despesa.');
      return;
    }
    const numErr = validateNumericTyping(eAmount, 'Valor da despesa');
    if (numErr) {
      setModalError(numErr);
      return;
    }
    await runAction(async () => {
      await postCommand({
        action: 'production.entry.save',
        context,
        showId: detail.id,
        area: effectiveArea,
        entryId: modal.entry?.id ?? null,
        entryRevision: modal.entry?.revision ?? null,
        requestId: modal.entry ? undefined : makeRequestId('exp'),
        kind: 'EXPENSE',
        receiverIsNineOrg: eReceiverChoice === 'NINE',
        receiverId: eReceiverChoice && eReceiverChoice !== 'NINE' ? eReceiverChoice : null,
        receiverQuery: eReceiverChoice === 'NINE' ? null : eReceiverQuery.trim() || null,
        saveReceiver: eSaveReceiver,
        destination: eReceiverChoice === 'NINE' ? null : eDest.trim() || null,
        destinationType: eReceiverChoice !== 'NINE' && eDest.trim() ? eDestType : null,
        destinationProvided: true,
        updatePix: eUpdatePix,
        description: eDescription.trim(),
        amount: eAmount.trim() || null,
        note: eNote.trim() || null,
        proofDocumentId: eClearProof ? null : eProofId,
        clearProof: eClearProof,
        nineCost: eNineCost,
      });
      return modal.entry ? 'Despesa atualizada.' : 'Despesa registrada.';
    });
  }

  async function submitRemove(e: FormEvent) {
    e.preventDefault();
    if (modal?.kind !== 'remove') return;
    if (!removeNote.trim()) {
      setModalError('Informe o motivo da retirada.');
      return;
    }
    await runAction(async () => {
      await postCommand({
        action: 'production.entry.remove',
        context,
        showId: detail.id,
        area: effectiveArea,
        entryId: modal.entry.id,
        entryRevision: modal.entry.revision,
        note: removeNote.trim(),
      });
      return 'Lançamento retirado da apuração.';
    });
  }

  async function submitImportTeam(e: FormEvent) {
    e.preventDefault();
    if (!impSourceId || impSelected.length === 0) {
      setModalError('Selecione pelo menos uma pessoa da equipe anterior.');
      return;
    }
    await runAction(async () => {
      await postCommand({
        action: 'production.team.import',
        context,
        showId: detail.id,
        sourceShowId: impSourceId,
        entryIds: impSelected,
        copyAmounts: impCopyAmounts,
      });
      return 'Integrantes reaproveitados da equipe anterior.';
    });
  }

  async function submitDeliver() {
    await runAction(async () => {
      await postCommand({
        action: 'production.deliver',
        context,
        showId: detail.id,
      });
      return 'Prestação de Produção entregue ao Financeiro.';
    });
  }

  async function submitAssign(e: FormEvent) {
    e.preventDefault();
    const choice = assignOptions(assignArea).find(o => o.key === assignChoice);
    if (!choice) { setModalError('Selecione a responsabilidade.'); return; }
    await runAction(async () => {
      await postCommand({
        action: 'production.assign',
        context,
        showId: detail.id,
        showRevision: detail.revision,
        ...(assignArea === 'production' ? {
          productionMode: choice.mode,
          productionTeamId: choice.teamId,
          productionResponsiblePersonId: choice.producerPersonId ?? null,
        } : { financeMode: choice.mode, financeTeamId: choice.teamId }),
      });
      return assignArea === 'production' ? 'Responsabilidade de Produção atualizada.' : 'Responsabilidade financeira atualizada.';
    });
  }

  async function handleMarkPaid(entry: ProductionEntryItem) {
    if (!entry.directPaymentQuote) return;
    setPending(true);
    setNotice('');
    try {
      await postCommand({
        action: 'production.payment.markPaid',
        context,
        showId: detail.id,
        entryId: entry.id,
        requestId: makeRequestId('paid'),
        date: today,
        quote: entry.directPaymentQuote.serialized,
      });
      await refresh();
      setNotice(`Pagamento registrado para ${entry.directPaymentQuote.recipientName}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Não foi possível dar baixa.');
    } finally {
      setPending(false);
    }
  }

  async function submitPayment(e: FormEvent) {
    e.preventDefault();
    if (modal?.kind !== 'payment') return;
    const numErr = validateNumericTyping(payAmount, 'Valor pago');
    if (numErr || !payAmount.trim()) {
      setModalError(numErr ?? 'Informe um valor pago maior que zero.');
      return;
    }
    const divergent = Boolean(!modal.payment && modal.entry.paymentDetails?.divergent);
    await runAction(async () => {
      const pickedDest =
        divergent && payDestChoice === 'recorded'
          ? modal.entry.paymentDetails?.recorded.destination ?? ''
          : divergent && payDestChoice === 'current'
            ? modal.entry.paymentDetails?.current.destination ?? ''
            : payDest.trim();
      const pickedType =
        divergent && payDestChoice === 'recorded'
          ? (modal.entry.paymentDetails?.recorded.destinationType as PaymentDestinationType) || 'PIX'
          : divergent && payDestChoice === 'current'
            ? (modal.entry.paymentDetails?.current.destinationType as PaymentDestinationType) || 'PIX'
            : payDestType;

      await postCommand({
        action: 'production.payment.record',
        context,
        showId: detail.id,
        entryId: modal.entry.id,
        paymentId: modal.payment?.id ?? null,
        requestId: modal.payment ? undefined : makeRequestId('pay'),
        amount: payAmount.trim(),
        date: payDate,
        recipientName: payRecipient.trim() || null,
        destination: pickedDest || null,
        destinationType: pickedDest ? pickedType : null,
        destinationChoice: divergent ? payDestChoice : null,
        destinationVersion: divergent ? modal.entry.paymentDetails?.version ?? null : null,
        alreadyPaid: payAlready,
        note: payNote.trim() || null,
      });
      return modal.payment ? 'Registro de pagamento corrigido.' : 'Pagamento registrado.';
    });
  }

  async function submitVoidPayment(e: FormEvent) {
    e.preventDefault();
    if (modal?.kind !== 'voidPayment') return;
    if (!voidNote.trim()) {
      setModalError('Informe o motivo para desfazer esta anotação.');
      return;
    }
    await runAction(async () => {
      await postCommand({
        action: 'production.payment.void',
        context,
        showId: detail.id,
        entryId: modal.entry.id,
        paymentId: modal.payment.id,
        onlyWrongRecord: true,
        note: voidNote.trim(),
      });
      return 'Anotação de pagamento desfeita.';
    });
  }

  async function submitResource(e: FormEvent) {
    e.preventDefault();
    const numErr = validateNumericTyping(resAmount, 'Valor do recurso');
    if (numErr || !resAmount.trim()) {
      setModalError(numErr ?? 'Informe um valor positivo para o recurso.');
      return;
    }
    await runAction(async () => {
      await postCommand({
        action: 'production.resource.record',
        context,
        showId: detail.id,
        requestId: makeRequestId('res'),
        amount: resAmount.trim(),
        date: resDate,
        recipientName: resRecipient.trim() || null,
        note: resNote.trim() || null,
      });
      return 'Recurso disponibilizado registrado (mantido separado do custo efetivo).';
    });
  }

  async function handleCopyPix(entryId: string, value: string) {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedId(entryId);
      setNotice('Dados de recebimento copiados para a área de transferência.');
      setTimeout(() => setCopiedId(prev => (prev === entryId ? null : prev)), 2500);
    } else {
      setNotice('Não foi possível copiar automaticamente. Selecione o texto manualmente.');
    }
  }

  const activePriorShow = detail.priorShows.find(p => p.id === impSourceId) ?? detail.priorShows[0] ?? null;
  const availablePriorEntries = activePriorShow ? activePriorShow.teamEntries.filter(t => !t.alreadyInShow) : [];
  const showUpdateCatalogCheckbox = Boolean(
    tPersonId &&
      !tOtherReceiver &&
      selectedPersonObj &&
      (tDest.trim() !== (selectedPersonObj.paymentDestination ?? '').trim() ||
        (tDest.trim() && tDestType !== (selectedPersonObj.paymentDestinationType || 'PIX'))),
  );
  const showExpUpdateCatalogCheckbox = Boolean(
    selectedExpReceiverObj &&
      (eDest.trim() !== (selectedExpReceiverObj.paymentDestination ?? '').trim() ||
        (eDest.trim() && eDestType !== (selectedExpReceiverObj.paymentDestinationType || 'PIX'))),
  );

  return (
    <div className="stack">
      {/* Cabeçalho da Ficha de Produção */}
      <div className="page-head">
        <div>
          <p className="eyebrow">Ficha de Produção</p>
          <h1 aria-label={detail.artistName + ' · ' + detail.title}>{detail.title}</h1>
          <p className="muted">{[detail.artistName, detail.venue?.name, detail.city ?? detail.venue?.city,
            formatShowTiming(detail.commercialDate, detail.clockTime, detail.overnight, detail.effectiveDate)]
            .filter(Boolean).join(' · ')}</p>
          <div className="actions" style={{ marginTop: 6 }}>
            <span className={`pill ${detail.statusTone}`}>{detail.statusLabel}</span>
            {detail.overnight && <span className="pill night">D+1 · {formatDateBr(detail.effectiveDate)}</span>}
            {detail.phase === 'CANCELED' && <span className="pill canceled">Show cancelado</span>}
          </div>
        </div>
        <div className="actions">
          {detail.canOpenFinance && (detail.canEditProduction || isAdmin || detail.delivery) && (
            <div className="view-switch" role="group" aria-label="Alternar área da ficha">
              <button
                type="button"
                aria-pressed={effectiveArea === 'producao'}
                onClick={() => setViewArea('producao')}
              >
                Produção
              </button>
              <button
                type="button"
                aria-pressed={effectiveArea === 'financeiro'}
                onClick={() => setViewArea('financeiro')}
              >
                Passagem ao Financeiro
              </button>
            </div>
          )}
          {!detail.isArtistOnly && detail.delivery && (
            <button type="button" className="button quiet" onClick={() => setModal({ kind: 'deliverySnapshot' })}>
              Ver entrega original
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p className="notice success" role="status">
          {notice}
        </p>
      )}

      {detail.isArtistOnly && (
        <p className="notice" role="status">
          Visão restrita ao artista: apresenta somente a equipe confirmada e os dados do evento, sem despesas, valores ou dados bancários.
        </p>
      )}

      {effectiveArea === 'financeiro' && !detail.isArtistOnly && (
        <p className="notice" role="status">
          Confira os dados de pagamento e registre os complementos da prestação.{' '}
          <Link href={`/financeiro/${detail.id}`}>Abrir o Financeiro deste Show</Link>
        </p>
      )}

      {/* 3 Métricas (UX-02B R2) */}
      {!detail.isArtistOnly ? (
        <section className="summary-metrics production-totals" aria-label="Resumo financeiro de Produção">
          <div className="metric">
            <small>Equipe</small>
            <strong>{formatMoney(detail.totals.teamCents)}</strong>
            <small>{detail.totals.teamCount} {detail.totals.teamCount === 1 ? 'integrante' : 'integrantes'}</small>
          </div>
          <div className="metric">
            <small>Despesas</small>
            <strong>{formatMoney(detail.totals.expensesCents)}</strong>
            <small>{detail.totals.expenseCount} {detail.totals.expenseCount === 1 ? 'despesa' : 'despesas'}</small>
          </div>
          <div className="metric">
            <small>Custo conhecido</small>
            <strong>{formatMoney(detail.totals.costCents)}</strong>
            <small>
              {detail.totals.unknownCount > 0
                ? `${detail.totals.unknownCount} ${detail.totals.unknownCount === 1 ? 'item' : 'itens'} sem valor`
                : effectiveArea === 'financeiro'
                  ? `Pago: ${formatMoney(detail.totals.paidCents)} · A pagar: ${formatMoney(detail.totals.dueCents)}`
                  : 'Equipe + despesas'}
            </small>
          </div>
        </section>
      ) : (
        <section className="summary-metrics" aria-label="Resumo da equipe">
          <div className="metric">
            <small>Integrantes da equipe</small>
            <strong>{detail.totals.teamCount}</strong>
          </div>
        </section>
      )}

      {/* Layout 2 colunas (UX-02B R2) */}
      <div className="prod-layout">
        <div className="prod-main">
          {/* 1 · Equipe do Show */}
          <section className="panel inset stack" aria-label="Equipe do Show">
            <div className="section-head">
              <h2>Equipe do Show</h2>
              {canEditCostsNow && (
                <div className="actions">
                  {effectiveArea === 'producao' && detail.priorShows.length > 0 && (
                    <button type="button" className="button small" onClick={openImportTeamModal}>
                      Reaproveitar equipe
                    </button>
                  )}
                  <button type="button" className="button small primary" onClick={() => openTeamModal()}>
                    + Adicionar profissional
                  </button>
                </div>
              )}
            </div>

            {teamEntries.length > 0 ? (
              <div className="stack">
                {teamEntries.map(entry => (
                  <article key={entry.id} className={effectiveArea === 'producao' ? 'prod-entry crew-member r2-crew-row' : 'prod-entry'}>
                    <div className="prod-entry-head">
                      <div className="r2-crew-id">
                        <Monogram name={entry.displayName} />
                        <div>
                          <strong>{entry.displayName}</strong>
                          {entry.description && <small className="muted" style={{ display: 'block' }}>{entry.description}</small>}
                          {!detail.isArtistOnly && effectiveArea === 'producao' && entry.paymentDetails && (
                            <small className="r2-pay-line">
                              {entry.paymentDetails.recorded.destination ? (
                                <>
                                  Dados de pagamento:{' '}
                                  <code className="pix-code">{entry.paymentDetails.recorded.destination}</code>
                                </>
                              ) : (
                                <span className="muted">Dados de pagamento a completar</span>
                              )}
                              {entry.note ? ` · ${entry.note}` : ''}
                            </small>
                          )}
                        </div>
                      </div>
                      <div className="r2-crew-right">
                        {!detail.isArtistOnly && (
                          <strong className="num">{entry.amountCents !== null && entry.amountCents !== undefined ? formatMoney(entry.amountCents) : 'Valor a definir'}</strong>
                        )}
                        {canEditCostsNow && effectiveArea === 'producao' && (
                          <ContextMenu compact ariaLabel={`Ações de ${entry.displayName}`}>
                            <button type="button" className="row-menu-item" onClick={() => openTeamModal(entry)}>
                              Editar profissional
                            </button>
                            {entry.canRemove && (
                              <button
                                type="button"
                                className="row-menu-item danger"
                                onClick={() => {
                                  setRemoveNote('');
                                  setModalError('');
                                  setModal({ kind: 'remove', entry });
                                }}
                              >
                                Retirar da equipe
                              </button>
                            )}
                          </ContextMenu>
                        )}
                      </div>
                    </div>

                    {!detail.isArtistOnly && effectiveArea === 'financeiro' && entry.paymentDetails && (
                      <>
                        <div className="prod-entry-meta">
                          <span>Recebedor: {entry.paymentDetails.recipientName || 'A informar'}</span>
                          {entry.paymentDetails.recorded.destination ? (
                            <span>
                              · {entry.paymentDetails.recorded.destinationType === 'OTHER' ? 'Dados' : 'Pix'}:{' '}
                              {entry.paymentDetails.recorded.destination}
                            </span>
                          ) : (
                            <span>· Dados de recebimento pendentes</span>
                          )}
                          {entry.note && <span>· Obs.: {entry.note}</span>}
                        </div>

                        {entry.paymentDetails.recorded.destination && (
                          <div className="prod-pix-row">
                            <span>
                              {entry.paymentDetails.recorded.destinationType === 'OTHER' ? 'Conta/dados:' : 'Pix:'}{' '}
                              <code className="prod-pix-code">{entry.paymentDetails.recorded.destination}</code>
                            </span>
                            <button
                              type="button"
                              className="button small"
                              onClick={() => handleCopyPix(entry.id, entry.paymentDetails!.recorded.destination)}
                            >
                              {copiedId === entry.id ? 'Copiado' : 'Copiar'}
                            </button>
                          </div>
                        )}

                        {entry.paymentDetails.divergent && (
                          <div className="prod-diff-box" role="status">
                            <strong>Divergência de dados de recebimento:</strong>
                            <span>Dados informados no lançamento: {entry.paymentDetails.recorded.destination || 'Vazio'}</span>
                            <span>Cadastro atual da pessoa: {entry.paymentDetails.current.destination || 'Vazio'}</span>
                            <small>Baixa direta bloqueada até confirmar qual destino efetivo foi utilizado.</small>
                          </div>
                        )}

                        {entry.payments && entry.payments.length > 0 && (
                          <div className="stack">
                            {entry.payments.map(p => (
                              <div key={p.id} className="sub-card" style={{ padding: '8px 10px' }}>
                                <div className="section-head">
                                  <small>
                                    <strong>{formatMoney(p.amountCents)}</strong> em {formatDateBr(p.paidAt)} para {p.recipientName}
                                    {p.destination ? ` (${p.destination})` : ''}
                                    {p.divergence ? ' · DIVERGÊNCIA' : ''}
                                    {p.voided ? ` · ANOTAÇÃO DESFEITA (${p.voidedNote})` : ''}
                                  </small>
                                  {!p.voided && detail.canEditFinance && (
                                    <div className="actions">
                                      <button type="button" className="button small" onClick={() => openPaymentModal(entry, p)}>
                                        Corrigir
                                      </button>
                                      {!p.divergence && (
                                        <button
                                          type="button"
                                          className="button small"
                                          onClick={() => {
                                            setVoidNote('');
                                            setModalError('');
                                            setModal({ kind: 'voidPayment', entry, payment: p });
                                          }}
                                        >
                                          Desfazer
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {(canEditCostsNow || detail.canEditFinance) && (
                          <div className="prod-entry-foot">
                            <div className="actions">
                              {detail.canEditFinance && entry.directPaymentQuote && (
                                <button
                                  type="button"
                                  className="button small primary"
                                  disabled={pending}
                                  onClick={() => handleMarkPaid(entry)}
                                >
                                  Dar baixa ({formatMoney(entry.directPaymentQuote.amountCents)})
                                </button>
                              )}
                              {detail.canEditFinance && (
                                <button type="button" className="button small" onClick={() => openPaymentModal(entry)}>
                                  Registrar pagamento
                                </button>
                              )}
                            </div>
                            {canEditCostsNow && (
                              <ContextMenu compact ariaLabel={`Ações de ${entry.displayName}`}>
                                <button type="button" className="row-menu-item" onClick={() => openTeamModal(entry)}>
                                  Editar
                                </button>
                                {entry.canRemove && (
                                  <button
                                    type="button"
                                    className="row-menu-item danger"
                                    onClick={() => {
                                      setRemoveNote('');
                                      setModalError('');
                                      setModal({ kind: 'remove', entry });
                                    }}
                                  >
                                    Retirar
                                  </button>
                                )}
                              </ContextMenu>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p className="empty">Nenhum profissional lançado na equipe ainda.</p>
            )}
          </section>

          {/* 2 · Despesas do Show (nunca exibido na visão restrita do Artista) */}
          {!detail.isArtistOnly && (
            <section className="panel inset stack" aria-label="Despesas do Show">
              <div className="section-head">
                <h2>Despesas do Show</h2>
                {canEditCostsNow && (
                  <button type="button" className="button small primary" onClick={() => openExpenseModal()}>
                    + Adicionar despesa
                  </button>
                )}
              </div>

              {expenseEntries.length > 0 ? (
                <div className="stack">
                  {expenseEntries.map(entry => (
                    <article key={entry.id} className="prod-entry">
                      <div className="prod-entry-head">
                        <div>
                          <strong>{entry.displayName}</strong>
                          <small className="muted" style={{ display: 'block' }}>
                            Recebedor: {entry.paymentDetails?.recipientName || 'A informar'}
                            {entry.paymentDetails?.recorded.destination
                              ? ` · ${entry.paymentDetails.recorded.destinationType === 'OTHER' ? 'Dados' : 'Pix'}: ${entry.paymentDetails.recorded.destination}`
                              : ''}
                          </small>
                        </div>
                        <strong>{entry.amountCents !== null && entry.amountCents !== undefined ? formatMoney(entry.amountCents) : 'Valor a definir'}</strong>
                      </div>

                      <div className="prod-entry-meta">
                        {entry.proofDocument ? (
                          <a href={`/api/foundation/documents/${entry.proofDocument.id}`} className="link">
                            Comprovante: {entry.proofDocument.originalName} ({formatFileSize(entry.proofDocument.byteSize)})
                          </a>
                        ) : (
                          <span>Sem comprovante anexado</span>
                        )}
                        {entry.note && <span>· Obs.: {entry.note}</span>}
                      </div>

                      {effectiveArea === 'financeiro' && entry.paymentDetails?.recorded.destination && (
                        <div className="prod-pix-row">
                          <span>
                            {entry.paymentDetails.recorded.destinationType === 'OTHER' ? 'Conta/dados:' : 'Pix:'}{' '}
                            <code className="prod-pix-code">{entry.paymentDetails.recorded.destination}</code>
                          </span>
                          <button
                            type="button"
                            className="button small"
                            onClick={() => handleCopyPix(entry.id, entry.paymentDetails!.recorded.destination)}
                          >
                            {copiedId === entry.id ? 'Copiado' : 'Copiar'}
                          </button>
                        </div>
                      )}

                      {effectiveArea === 'financeiro' && entry.paymentDetails?.divergent && (
                        <div className="prod-diff-box" role="status">
                          <strong>Divergência de dados de recebimento:</strong>
                          <span>Dados informados no lançamento: {entry.paymentDetails.recorded.destination || 'Vazio'}</span>
                          <span>Cadastro atual da pessoa: {entry.paymentDetails.current.destination || 'Vazio'}</span>
                        </div>
                      )}

                      {effectiveArea === 'financeiro' && entry.payments && entry.payments.length > 0 && (
                        <div className="stack">
                          {entry.payments.map(p => (
                            <div key={p.id} className="sub-card" style={{ padding: '8px 10px' }}>
                              <div className="section-head">
                                <small>
                                  <strong>{formatMoney(p.amountCents)}</strong> em {formatDateBr(p.paidAt)} para {p.recipientName}
                                  {p.alreadyPaid ? ' · Já pago' : ''}
                                  {p.divergence ? ' · DIVERGÊNCIA' : ''}
                                  {p.voided ? ` · ANOTAÇÃO DESFEITA (${p.voidedNote})` : ''}
                                </small>
                                {!p.voided && detail.canEditFinance && (
                                  <div className="actions">
                                    <button type="button" className="button small" onClick={() => openPaymentModal(entry, p)}>
                                      Corrigir
                                    </button>
                                    {!p.divergence && (
                                      <button
                                        type="button"
                                        className="button small"
                                        onClick={() => {
                                          setVoidNote('');
                                          setModalError('');
                                          setModal({ kind: 'voidPayment', entry, payment: p });
                                        }}
                                      >
                                        Desfazer
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {(canEditCostsNow || (effectiveArea === 'financeiro' && detail.canEditFinance)) && (
                        <div className="prod-entry-foot">
                          <div className="actions">
                            {effectiveArea === 'financeiro' && detail.canEditFinance && entry.directPaymentQuote && (
                              <button
                                type="button"
                                className="button small primary"
                                disabled={pending}
                                onClick={() => handleMarkPaid(entry)}
                              >
                                Dar baixa ({formatMoney(entry.directPaymentQuote.amountCents)})
                              </button>
                            )}
                            {effectiveArea === 'financeiro' && detail.canEditFinance && (
                              <button type="button" className="button small" onClick={() => openPaymentModal(entry)}>
                                Registrar pagamento
                              </button>
                            )}
                          </div>
                          {canEditCostsNow && (
                            <ContextMenu compact ariaLabel={`Ações de ${entry.displayName}`}>
                              <button type="button" className="row-menu-item" onClick={() => openExpenseModal(entry)}>
                                Editar despesa
                              </button>
                              {entry.canRemove && (
                                <button
                                  type="button"
                                  className="row-menu-item danger"
                                  onClick={() => {
                                    setRemoveNote('');
                                    setModalError('');
                                    setModal({ kind: 'remove', entry });
                                  }}
                                >
                                  Retirar despesa
                                </button>
                              )}
                            </ContextMenu>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <p className="empty">Nenhuma despesa lançada neste show.</p>
              )}
            </section>
          )}

          {/* 3 · Recursos disponibilizados (S59 — separado do custo efetivo, somente Financeiro/ADMIN) */}
          {!detail.isArtistOnly && effectiveArea === 'financeiro' && (
            <section className="panel inset stack" aria-label="Recursos disponibilizados">
              <div className="section-head">
                <div>
                  <h2>Recursos disponibilizados (adiantamentos)</h2>
                  <small className="muted">
                    Total disponibilizado: <strong>{formatMoney(detail.totals.resourcesTotalCents)}</strong> · Nunca somado ao custo efetivo do show.
                  </small>
                </div>
                {detail.canEditFinance && (
                  <button
                    type="button"
                    className="button small"
                    onClick={() => {
                      setResAmount('');
                      setResDate(today);
                      setResRecipient('');
                      setResNote('');
                      setModalError('');
                      setDirty(false);
                      setModal({ kind: 'resource' });
                    }}
                  >
                    + Registrar recurso
                  </button>
                )}
              </div>
              {detail.resources.length > 0 ? (
                <div className="stack">
                  {detail.resources.map(r => (
                    <div key={r.id} className="sub-card" style={{ padding: '10px 12px' }}>
                      <strong>{formatMoney(r.amountCents)}</strong>
                      <small className="muted">
                        Em {formatDateBr(r.occurredAt)}
                        {r.recipientName ? ` · Para ${r.recipientName}` : ''}
                        {r.note ? ` · ${r.note}` : ''} · Registrado por {r.recordedByName}
                      </small>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted"><small>Nenhum recurso disponibilizado registrado.</small></p>
              )}
            </section>
          )}

          {/* 4 · Prestação de Produção */}
          {!detail.isArtistOnly && (
            <section className="panel inset stack" aria-label="Prestação de Produção">
              <div className="section-head">
                <h2>Prestação de Produção</h2>
                <span className={`pill ${detail.statusTone}`}>{detail.statusLabel}</span>
              </div>
              {detail.delivery ? (
                <div className="stack">
                  <p>
                    Entregue em <strong>{formatTimestampBr(detail.delivery.deliveredAt)}</strong> por{' '}
                    <strong>{detail.delivery.deliveredByName}</strong> · Custo conhecido na entrega:{' '}
                    <strong>{formatMoney(detail.delivery.costCents)}</strong> ({detail.delivery.entryCount}{' '}
                    {detail.delivery.entryCount === 1 ? 'lançamento' : 'lançamentos'}).
                  </p>
                  {(detail.lateAdjustmentsCount ?? 0) > 0 && (
                    <p className="notice" role="status">
                      <strong>
                        {detail.lateAdjustmentsCount}{' '}
                        {detail.lateAdjustmentsCount === 1
                          ? 'alteração tardia registrada'
                          : 'alterações tardias registradas'}{' '}
                        após a entrega
                        {(detail.lateRemovedCount ?? 0) > 0
                          ? ` (${detail.lateRemovedCount} ${detail.lateRemovedCount === 1 ? 'retirada' : 'retiradas'})`
                          : ''}
                        .
                      </strong>{' '}
                      {detail.lateLatestActorName ? `Última alteração por ${detail.lateLatestActorName}. ` : ''}
                      A prestação original permanece intacta em &ldquo;Ver entrega original&rdquo; e o Financeiro é avisado.
                    </p>
                  )}
                  {detail.canEditProduction && effectiveArea === 'producao' && (
                    <p className="muted">
                      <small>
                        Enquanto o fechamento financeiro não for concluído, você ainda pode lançar ou ajustar despesas tardias em itens não pagos.
                      </small>
                    </p>
                  )}
                  {detail.hasFinancialClosure && !detail.canEditProduction && effectiveArea === 'producao' && (
                    <p className="muted">
                      <small>
                        Este show já possui fechamento financeiro registrado. Novos ajustes após o fechamento devem ser tratados pelo Financeiro em revisão ou por um ADMIN Nine.
                      </small>
                    </p>
                  )}
                  <div className="actions">
                    <button type="button" className="button small" onClick={() => setModal({ kind: 'deliverySnapshot' })}>
                      Ver entrega original
                    </button>
                  </div>
                </div>
              ) : detail.canDeliver ? (
                <div className="stack">
                  <p className="muted">
                    Quando equipe e despesas estiverem organizadas, entregue a prestação ao Financeiro. O registro original fica preservado.
                  </p>
                  <div className="actions">
                    <button type="button" className="button primary" onClick={() => setModal({ kind: 'deliver' })}>
                      Entregar ao Financeiro
                    </button>
                  </div>
                </div>
              ) : (
                <p className="muted">
                  {detail.productionMode === 'EXTERNAL' || detail.productionMode === 'NONE'
                    ? 'A prestação interna de Produção não se aplica neste modo.'
                    : 'A entrega ao Financeiro é feita pelo produtor responsável quando o show está confirmado e com produção interna atribuída.'}
                </p>
              )}
            </section>
          )}
        </div>

        {/* Coluna lateral fixa: Evento herdado + Responsabilidade + Histórico */}
        <aside className="prod-side" aria-label="Dados da apresentação e responsabilidade">
          <section className="panel inset stack">
            <h2>Dados da apresentação</h2>
            <dl className="info-grid">
              <div>
                <dt>Artista</dt>
                <dd><strong>{detail.artistName}</strong></dd>
              </div>
              <div>
                <dt>Evento</dt>
                <dd>{detail.title}</dd>
              </div>
              <div>
                <dt>Data e horário</dt>
                <dd>{formatShowTiming(detail.commercialDate, detail.clockTime, detail.overnight, detail.effectiveDate)}</dd>
              </div>
              {detail.durationMinutes && (
                <div>
                  <dt>Duração</dt>
                  <dd>{detail.durationMinutes} min</dd>
                </div>
              )}
              <div>
                <dt>Local</dt>
                <dd>
                  {[detail.venue?.name, detail.city, detail.region].filter(Boolean).join(' · ') || 'A definir'}
                  {detail.venue?.contactName && (
                    <small className="muted" style={{ display: 'block' }}>
                      Contato: {detail.venue.contactName} {detail.venue.contactPhone ? `· ${detail.venue.contactPhone}` : ''}
                    </small>
                  )}
                </dd>
              </div>
              {(detail.riderTitle || detail.riderText || detail.hospitalityRiderTitle || detail.hospitalityRiderText) && (
                <div>
                  <dt>Riders da apresentação</dt>
                  <dd className="row-actions" style={{ marginTop: 4 }}>
                    {(detail.riderTitle || detail.riderText) && (
                      <button type="button" className="button quiet small" onClick={() => setModal({ kind: 'rider', kindType: 'tech' })}>
                        Rider técnico
                      </button>
                    )}
                    {(detail.hospitalityRiderTitle || detail.hospitalityRiderText) && (
                      <button type="button" className="button quiet small" onClick={() => setModal({ kind: 'rider', kindType: 'hosp' })}>
                        Rider de camarim
                      </button>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="panel inset stack">
            <div className="section-head"><h2>Responsabilidades</h2></div>
            <div className="setting-row">
              <div><strong>Produção</strong><small>{detail.productionResponsibleName}{detail.productionTeamName && ' · ' + detail.productionTeamName}</small></div>
              {detail.canAssign && canChangeResponsibilityTeam(isAdmin, context, detail.productionTeamId, detail.productionTeamId) && (
                <button type="button" className="button small" onClick={() => openAssignModal('production')}>Alterar produção</button>
              )}
            </div>
            {!detail.isArtistOnly && <div className="setting-row">
              <div><strong>Financeiro</strong><small>{detail.financeTeamName ?? (detail.financeMode === 'NONE' ? 'Não se aplica' : detail.financeMode === 'EXTERNAL' ? 'Externa · sem equipe cadastrada' : detail.financeMode === 'UNASSIGNED' ? 'A definir' : 'Equipe a definir')}</small></div>
              {detail.canAssign && canChangeResponsibilityTeam(isAdmin, context, detail.financeTeamId, detail.financeTeamId) && (
                <button type="button" className="button small" onClick={() => openAssignModal('finance')}>Alterar financeiro</button>
              )}
            </div>}
          </section>

          {!detail.isArtistOnly && (
            <section className="panel inset stack">
              <div className="section-head">
                <h2>Histórico</h2>
                <button type="button" className="button small" onClick={() => setModal({ kind: 'history' })}>
                  Ver histórico ({detail.history.length})
                </button>
              </div>
              {detail.history[0] ? (
                <small className="muted">
                  Última ação: <strong>{detail.history[0].label}</strong> por {detail.history[0].actorName} em{' '}
                  {formatTimestampBr(detail.history[0].at)}.
                </small>
              ) : (
                <small className="muted">Nenhum evento de Produção registrado ainda.</small>
              )}
            </section>
          )}
        </aside>
      </div>

      {/* Modal: Adicionar/Editar Profissional (UX-02B R2 B-H06) */}
      <ModalDialog
        open={modal?.kind === 'team'}
        onClose={dismissDialog}
        title={modal?.kind === 'team' && modal.entry ? 'Editar profissional' : 'Adicionar profissional'}
        subtitle="Cadastre ou selecione quem participa da equipe do show."
        editable
        dirty={dirty}
        footer={
          <>
            <button type="button" className="button" onClick={closeDialog}>
              Cancelar
            </button>
            <button type="submit" form="prod-team-form" className="button primary" disabled={pending}>
              {pending ? 'Salvando…' : 'Salvar profissional'}
            </button>
          </>
        }
      >
        <form id="prod-team-form" className="form-body" onSubmit={submitTeam}>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}

          <PersonSearchPicker
            label="Profissional"
            placeholder="Digite o nome para buscar ou cadastrar"
            query={tPersonQuery}
            selectedPersonId={tPersonId}
            confirmNewPerson={tConfirmNew}
            allowCreateNew
            showTeamHint
            required
            disabled={Boolean(modal?.kind === 'team' && modal.entry?.lockedPayee)}
            initialCandidates={detail.peopleCatalog}
            remoteSearch={{ showId: detail.id }}
            onQueryChange={q => {
              setTPersonQuery(q);
              setTPersonId(null);
              setTSelectedPersonObj(null);
              setTConfirmNew(false);
              setDirty(true);
            }}
            onSelectPerson={selectCatalogPerson}
            onConfirmNew={() => {
              setTPersonId(null);
              setTSelectedPersonObj(null);
              setTConfirmNew(true);
              setDirty(true);
            }}
            onClear={() => {
              setTPersonId(null);
              setTSelectedPersonObj(null);
              setTPersonQuery('');
              setTConfirmNew(false);
              setDirty(true);
            }}
          />

          <div className="field-inline">
            <label>
              Função na equipe
              <input
                type="text"
                value={tDescription}
                onChange={e => {
                  setTDescription(e.target.value);
                  setDirty(true);
                }}
                placeholder="Ex.: Técnico de som, Roadie, Iluminação"
                maxLength={160}
              />
            </label>
            <label>
              Remuneração (R$)
              <input
                type="text"
                inputMode="decimal"
                value={tAmount}
                onChange={e => {
                  setTAmount(e.target.value);
                  setDirty(true);
                }}
                placeholder="Ex.: 350,00"
              />
            </label>
          </div>

          <label className="check-inline">
            <input
              type="checkbox"
              checked={tOtherReceiver}
              disabled={Boolean(modal?.kind === 'team' && modal.entry?.lockedPayee)}
              onChange={e => {
                setTOtherReceiver(e.target.checked);
                if (!e.target.checked) {
                  setTReceiverId(null);
                  setTReceiverQuery('');
                }
                setDirty(true);
              }}
            />
            Outra pessoa recebe este pagamento
          </label>

          {tOtherReceiver && (
            <PersonSearchPicker
              label="Quem recebe este pagamento"
              placeholder="Buscar no cadastro ou digitar nome"
              query={tReceiverQuery}
              selectedPersonId={tReceiverId}
              allowFreeText
              disabled={Boolean(modal?.kind === 'team' && modal.entry?.lockedPayee)}
              initialCandidates={detail.peopleCatalog}
              remoteSearch={{ showId: detail.id }}
              onQueryChange={q => {
                setTReceiverQuery(q);
                setTReceiverId(null);
                setDirty(true);
              }}
              onSelectPerson={p => {
                setTReceiverId(p.id);
                setTReceiverQuery(p.name);
                if (p.paymentDestination) {
                  setTDest(p.paymentDestination);
                  setTDestType((p.paymentDestinationType as PaymentDestinationType) || 'PIX');
                }
                setDirty(true);
              }}
              onClear={() => {
                setTReceiverId(null);
                setTReceiverQuery('');
                setDirty(true);
              }}
            />
          )}

          <div className="field-inline">
            <label>
              Pix ou dados de recebimento
              <input
                type="text"
                value={tDest}
                onChange={e => {
                  setTDest(e.target.value);
                  setDirty(true);
                }}
                placeholder="Chave Pix, telefone, CPF/CNPJ ou dados bancários"
                maxLength={180}
              />
            </label>
            <label style={{ flex: '0 1 150px' }}>
              Meio
              <select
                value={tDestType}
                onChange={e => {
                  setTDestType(e.target.value as PaymentDestinationType);
                  setDirty(true);
                }}
              >
                <option value="PIX">Pix</option>
                <option value="OTHER">Outro meio</option>
              </select>
            </label>
          </div>
          <small className="muted">Informe o Pix ou conta para agilizar o pagamento no Financeiro.</small>

          {showUpdateCatalogCheckbox && (
            <label className="check-inline">
              <input
                type="checkbox"
                checked={tUpdatePix}
                onChange={e => {
                  setTUpdatePix(e.target.checked);
                  setDirty(true);
                }}
              />
              Atualizar também o cadastro para próximos Shows
            </label>
          )}

          <details className="prod-opt-details" open={Boolean(tNote)}>
            <summary>Observação (opcional)</summary>
            <textarea
              rows={2}
              value={tNote}
              onChange={e => {
                setTNote(e.target.value);
                setDirty(true);
              }}
              maxLength={500}
            />
          </details>

          {detail.requiresNineCostAck && !(modal?.kind === 'team' && modal.entry) && (
            <label className="h-checkcard">
              <input
                type="checkbox"
                checked={tNineCost}
                onChange={e => {
                  setTNineCost(e.target.checked);
                  setDirty(true);
                }}
                required
              />
              <span>Confirmo que este custo específico é de responsabilidade da Nine.</span>
            </label>
          )}
        </form>
      </ModalDialog>

      {/* Modal: Adicionar/Editar Despesa (UX-02B R2 B-H04) */}
      <ModalDialog
        open={modal?.kind === 'expense'}
        onClose={dismissDialog}
        title={modal?.kind === 'expense' && modal.entry ? 'Editar despesa' : 'Adicionar despesa'}
        subtitle="Registre a despesa do show e anexe o comprovante quando disponível."
        editable
        dirty={dirty}
        footer={
          <>
            <button type="button" className="button" onClick={closeDialog}>
              Cancelar
            </button>
            <button type="submit" form="prod-expense-form" className="button primary" disabled={pending || eUploading}>
              {pending ? 'Salvando…' : 'Salvar despesa'}
            </button>
          </>
        }
      >
        <form id="prod-expense-form" className="form-body" onSubmit={submitExpense}>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}

          <div className="field-inline">
            <label>
              Descrição da despesa
              <input
                type="text"
                value={eDescription}
                onChange={e => {
                  setEDescription(e.target.value);
                  setDirty(true);
                }}
                placeholder="Ex.: Uber, Passagem, Alimentação, Efeitos"
                maxLength={160}
                required
              />
            </label>
            <label style={{ flex: '0 1 180px' }}>
              Valor (R$)
              <input
                type="text"
                inputMode="decimal"
                value={eAmount}
                onChange={e => {
                  setEAmount(e.target.value);
                  setDirty(true);
                }}
                placeholder="Ex.: 150,00"
              />
            </label>
          </div>

          <PersonSearchPicker
            label="Quem deve receber ou ser ressarcido?"
            placeholder="Busque no cadastro, escolha Nine Shows ou digite o fornecedor"
            query={eReceiverQuery}
            selectedPersonId={eReceiverChoice && eReceiverChoice !== 'NINE' ? eReceiverChoice : null}
            selectedIsNineOrg={eReceiverChoice === 'NINE'}
            allowNineOrg
            allowFreeText
            disabled={Boolean(modal?.kind === 'expense' && modal.entry?.lockedPayee)}
            initialCandidates={detail.peopleCatalog}
            remoteSearch={{ showId: detail.id }}
            onQueryChange={q => {
              setEReceiverQuery(q);
              setEReceiverChoice('');
              setESelectedReceiverObj(null);
              setDirty(true);
            }}
            onSelectPerson={p => {
              setEReceiverChoice(p.id);
              setESelectedReceiverObj(p);
              setEReceiverQuery(p.name);
              setEDest(p.paymentDestination ?? '');
              setEDestType((p.paymentDestinationType as PaymentDestinationType) || 'PIX');
              setDirty(true);
            }}
            onSelectNineOrg={() => {
              setEReceiverChoice('NINE');
              setESelectedReceiverObj(null);
              setEReceiverQuery('Nine Shows');
              setEDest('');
              setDirty(true);
            }}
            onClear={() => {
              setEReceiverChoice('');
              setESelectedReceiverObj(null);
              setEReceiverQuery('');
              setDirty(true);
            }}
          />

          {eReceiverChoice !== 'NINE' && (
            <>
              {!eReceiverChoice && eReceiverQuery.trim() && (
                <label className="check-inline">
                  <input
                    type="checkbox"
                    checked={eSaveReceiver}
                    onChange={e => {
                      setESaveReceiver(e.target.checked);
                      setDirty(true);
                    }}
                  />
                  Salvar destinatário para reutilizar em próximos Shows
                </label>
              )}

              <div className="field-inline">
                <label>
                  Pix ou dados de recebimento
                  <input
                    type="text"
                    value={eDest}
                    onChange={e => {
                      setEDest(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Chave Pix ou conta para pagamento/reembolso"
                    maxLength={180}
                  />
                </label>
                <label style={{ flex: '0 1 150px' }}>
                  Meio
                  <select
                    value={eDestType}
                    onChange={e => {
                      setEDestType(e.target.value as PaymentDestinationType);
                      setDirty(true);
                    }}
                  >
                    <option value="PIX">Pix</option>
                    <option value="OTHER">Outro meio</option>
                  </select>
                </label>
              </div>
              <small className="muted">Informe o Pix ou dados bancários para agilizar o pagamento ou reembolso.</small>

              {showExpUpdateCatalogCheckbox && (
                <label className="check-inline">
                  <input
                    type="checkbox"
                    checked={eUpdatePix}
                    onChange={e => {
                      setEUpdatePix(e.target.checked);
                      setDirty(true);
                    }}
                  />
                  Atualizar também o cadastro para próximos Shows
                </label>
              )}
            </>
          )}

          {/* Comprovante visível no formulário principal (R2 B-H04) */}
          <div className="h-upload">
            <label>
              Comprovante da despesa (PDF, PNG, JPEG ou WebP)
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                disabled={eUploading}
                onChange={e => handleExpenseProofUpload(e.target.files?.[0] ?? null)}
              />
            </label>
            {eUploading && <small className="muted">Enviando comprovante privado…</small>}
            {eProofName && !eClearProof && (
              <div className="actions">
                <small>
                  Anexado: <strong>{eProofName}</strong>
                </small>
                <button
                  type="button"
                  className="button small"
                  onClick={() => {
                    setEProofId(null);
                    setEProofName(null);
                    setEClearProof(true);
                    setDirty(true);
                  }}
                >
                  Remover comprovante
                </button>
              </div>
            )}
          </div>

          <details className="prod-opt-details" open={Boolean(eNote)}>
            <summary>Observação (opcional)</summary>
            <textarea
              rows={2}
              value={eNote}
              onChange={e => {
                setENote(e.target.value);
                setDirty(true);
              }}
              maxLength={500}
            />
          </details>

          {detail.requiresNineCostAck && !(modal?.kind === 'expense' && modal.entry) && (
            <label className="h-checkcard">
              <input
                type="checkbox"
                checked={eNineCost}
                onChange={e => {
                  setENineCost(e.target.checked);
                  setDirty(true);
                }}
                required
              />
              <span>Confirmo que este custo específico é de responsabilidade da Nine.</span>
            </label>
          )}
        </form>
      </ModalDialog>

      {/* Modal: Retirar lançamento */}
      <ModalDialog
        open={modal?.kind === 'remove'}
        onClose={dismissDialog}
        title="Retirar lançamento da apuração"
        subtitle={modal?.kind === 'remove' ? modal.entry.displayName : undefined}
        editable
        dirty={dirty}
        footer={
          <>
            <button type="button" className="button" onClick={closeDialog}>
              Cancelar
            </button>
            <button type="submit" form="prod-remove-form" className="button primary" disabled={pending}>
              {pending ? 'Retirando…' : 'Confirmar retirada'}
            </button>
          </>
        }
      >
        <form id="prod-remove-form" className="form-body" onSubmit={submitRemove}>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
          <label>
            Motivo da retirada
            <textarea
              rows={3}
              value={removeNote}
              onChange={e => {
                setRemoveNote(e.target.value);
                setDirty(true);
              }}
              placeholder="Explique por que este custo está sendo retirado"
              required
            />
          </label>
        </form>
      </ModalDialog>

      {/* Modal: Reaproveitar equipe (S58 + R2.1 B-H08) */}
      <ModalDialog
        open={modal?.kind === 'importTeam'}
        onClose={dismissDialog}
        title="Reaproveitar equipe anterior"
        subtitle="Traz apenas os integrantes escolhidos. Despesas, comprovantes e pagamentos nunca são copiados."
        editable
        dirty={dirty}
        footer={
          <>
            <button type="button" className="button" onClick={closeDialog}>
              Cancelar
            </button>
            <button
              type="submit"
              form="prod-import-form"
              className="button primary"
              disabled={pending || impSelected.length === 0}
            >
              {pending ? 'Reaproveitando…' : 'Adicionar selecionados'}
            </button>
          </>
        }
      >
        <form id="prod-import-form" className="form-body" onSubmit={submitImportTeam}>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
          <label>
            Show anterior do mesmo artista
            <select
              value={impSourceId}
              onChange={e => {
                const nextId = e.target.value;
                setImpSourceId(nextId);
                const found = detail.priorShows.find(p => p.id === nextId);
                setImpSelected(found ? found.teamEntries.filter(t => !t.alreadyInShow).map(t => t.id) : []);
                setDirty(true);
              }}
            >
              {detail.priorShows.map(ps => (
                <option key={ps.id} value={ps.id}>
                  {formatDateBr(ps.commercialDate)} · {ps.title} ({ps.teamEntries.length} integrante(s))
                </option>
              ))}
            </select>
          </label>

          {activePriorShow && (
            <div className="stack">
              {availablePriorEntries.length === 0 ? (
                <p className="notice" role="status">
                  Todos os integrantes desse show anterior já estão lançados nesta equipe.
                </p>
              ) : (
                activePriorShow.teamEntries.map(item => (
                  <label key={item.id} className="h-checkcard" style={item.alreadyInShow ? { opacity: 0.6 } : undefined}>
                    <input
                      type="checkbox"
                      disabled={item.alreadyInShow}
                      checked={impSelected.includes(item.id)}
                      onChange={e => {
                        setImpSelected(prev =>
                          e.target.checked ? [...prev, item.id] : prev.filter(id => id !== item.id),
                        );
                        setDirty(true);
                      }}
                    />
                    <span>
                      <strong>{item.name}</strong>
                      {item.description ? ` · ${item.description}` : ''}
                      {item.alreadyInShow ? ' (já está nesta equipe)' : ''}
                    </span>
                  </label>
                ))
              )}
            </div>
          )}

          <label className="check-inline">
            <input
              type="checkbox"
              checked={impCopyAmounts}
              onChange={e => {
                setImpCopyAmounts(e.target.checked);
                setDirty(true);
              }}
            />
            Trazer também os valores anteriores para editar
          </label>
        </form>
      </ModalDialog>

      {/* Modal: Entregar ao Financeiro (R2.1 B-H09 — informativo, nunca bloqueante) */}
      <ModalDialog
        open={modal?.kind === 'deliver'}
        onClose={dismissDialog}
        title="Entregar prestação ao Financeiro"
        subtitle="O retrato entregue será preservado. Ajustes futuros ficam sob responsabilidade do Financeiro."
        footer={
          <>
            <button type="button" className="button" onClick={closeDialog}>
              Voltar
            </button>
            <button type="button" className="button primary" disabled={pending} onClick={submitDeliver}>
              {pending ? 'Entregando…' : 'Confirmar entrega'}
            </button>
          </>
        }
      >
        {modalError && <p className="notice error" role="alert">{modalError}</p>}
        <dl className="info-grid">
          <div>
            <dt>Equipe</dt>
            <dd><strong>{formatMoney(detail.totals.teamCents)}</strong> ({detail.totals.teamCount})</dd>
          </div>
          <div>
            <dt>Despesas</dt>
            <dd><strong>{formatMoney(detail.totals.expensesCents)}</strong> ({detail.totals.expenseCount})</dd>
          </div>
          <div>
            <dt>Custo conhecido total</dt>
            <dd><strong>{formatMoney(detail.totals.costCents)}</strong></dd>
          </div>
        </dl>
        {detail.deliveryReview?.summaryText && (
          <div className="prod-review-box" role="status">
            <strong>Vale conferir antes de entregar (não impede a entrega):</strong>
            <span>{detail.deliveryReview.summaryText}</span>
          </div>
        )}
      </ModalDialog>

      {/* Modal: Entrega original imutável */}
      <ModalDialog
        open={modal?.kind === 'deliverySnapshot'}
        onClose={dismissDialog}
        title="Entrega original da Produção"
        subtitle={
          detail.delivery
            ? `Entregue em ${formatTimestampBr(detail.delivery.deliveredAt)} por ${detail.delivery.deliveredByName}`
            : undefined
        }
        wide
      >
        {detail.delivery && (
          <div className="stack">
            <p>
              Custo conhecido no momento da entrega: <strong>{formatMoney(detail.delivery.costCents)}</strong> ·{' '}
              {detail.delivery.entryCount} lançamento(s).
            </p>
            {(detail.delivery.snapshot.entries ?? []).map(item => (
              <div key={item.id} className="sub-card" style={{ padding: '10px 12px' }}>
                <div className="section-head">
                  <strong>
                    {item.kind === 'TEAM' ? 'Equipe' : 'Despesa'} · {item.nameAtDelivery}
                  </strong>
                  <strong>{item.amountCents ? formatMoney(item.amountCents) : 'A definir'}</strong>
                </div>
                <small className="muted">
                  {item.description ? `${item.description} · ` : ''}
                  Recebedor: {item.receiverAtDelivery ?? 'A informar'}
                  {item.proofName ? ` · Comprovante: ${item.proofName}` : ''}
                </small>
              </div>
            ))}
          </div>
        )}
      </ModalDialog>

      {/* Modal: exceção independente de responsabilidade do show */}
      <ModalDialog
        open={modal?.kind === 'assign'}
        onClose={dismissDialog}
        title={assignArea === 'production' ? 'Responsabilidade de Produção' : 'Responsabilidade financeira'}
        editable
        dirty={dirty}
        footer={
          <>
            <button type="button" className="button" onClick={closeDialog}>Cancelar</button>
            <button type="submit" form="prod-assign-form" className="button primary" disabled={pending}>
              {pending ? 'Salvando…' : 'Salvar responsabilidade'}
            </button>
          </>
        }
      >
        <form id="prod-assign-form" className="form-body" onSubmit={submitAssign}>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
          <label>
            {assignArea === 'production' ? 'Produtor ou equipe responsável' : 'Equipe responsável pelo financeiro'}
            <select value={assignChoice} required onChange={e => { setAssignChoice(e.target.value); setDirty(true); }}>
              <option value="">Selecione a responsabilidade</option>
              {assignOptions(assignArea).map(o => <option value={o.key} key={o.key}>{o.label}</option>)}
            </select>
          </label>
          <p className="muted"><small>{assignArea === 'production' ? 'Esta alteração não muda a responsabilidade financeira.' : 'Esta alteração não muda a Produção nem transfere dinheiro automaticamente.'}</small></p>
        </form>
      </ModalDialog>

      {/* Modal: Histórico (R2.1 B-H07 — ordenado por timestamp real DESC) */}
      <ModalDialog open={modal?.kind === 'history'} onClose={dismissDialog} title="Histórico da Produção" wide>
        {detail.history.length > 0 ? (
          <div className="stack">
            {detail.history.map(item => (
              <div key={item.id} className="rev-item">
                <strong>{item.label}</strong>
                {item.detail && <span>{item.detail}</span>}
                <small className="muted">
                  {item.actorName} · {formatTimestampBr(item.at)}
                </small>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Nenhum evento registrado ainda.</p>
        )}
      </ModalDialog>

      {/* Modal: Registrar / Corrigir pagamento (Financeiro handoff) */}
      <ModalDialog
        open={modal?.kind === 'payment'}
        onClose={dismissDialog}
        title={modal?.kind === 'payment' && modal.payment ? 'Corrigir pagamento' : 'Registrar pagamento'}
        subtitle={modal?.kind === 'payment' ? modal.entry.displayName : undefined}
        editable
        dirty={dirty}
        footer={
          <>
            <button type="button" className="button" onClick={closeDialog}>
              Cancelar
            </button>
            <button type="submit" form="prod-pay-form" className="button primary" disabled={pending}>
              {pending ? 'Salvando…' : 'Salvar pagamento'}
            </button>
          </>
        }
      >
        <form id="prod-pay-form" className="form-body" onSubmit={submitPayment}>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
          <div className="field-inline">
            <label>
              Valor pago (R$)
              <input
                type="text"
                inputMode="decimal"
                value={payAmount}
                onChange={e => {
                  setPayAmount(e.target.value);
                  setDirty(true);
                }}
                required
              />
            </label>
            <DatePickerInput
              label="Data do pagamento"
              value={payDate}
              onChange={iso => {
                setPayDate(iso);
                setDirty(true);
              }}
              required
            />
          </div>
          <label>
            Quem recebeu efetivamente
            <input
              type="text"
              value={payRecipient}
              onChange={e => {
                setPayRecipient(e.target.value);
                setDirty(true);
              }}
              placeholder="Nome de quem recebeu o pagamento"
              required
            />
          </label>

          {modal?.kind === 'payment' && !modal.payment && modal.entry.paymentDetails?.divergent ? (
            <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ fontWeight: 700, fontSize: 13 }}>Escolha o destino efetivo utilizado</legend>
              <label className="h-checkcard">
                <input
                  type="radio"
                  name="destChoice"
                  checked={payDestChoice === 'recorded'}
                  onChange={() => {
                    setPayDestChoice('recorded');
                    setDirty(true);
                  }}
                />
                <span>Dados informados no lançamento: {modal.entry.paymentDetails.recorded.destination || 'Vazio'}</span>
              </label>
              <label className="h-checkcard">
                <input
                  type="radio"
                  name="destChoice"
                  checked={payDestChoice === 'current'}
                  onChange={() => {
                    setPayDestChoice('current');
                    setDirty(true);
                  }}
                />
                <span>Cadastro atual da pessoa: {modal.entry.paymentDetails.current.destination || 'Vazio'}</span>
              </label>
              <label className="h-checkcard">
                <input
                  type="radio"
                  name="destChoice"
                  checked={payDestChoice === 'other'}
                  onChange={() => {
                    setPayDestChoice('other');
                    setDirty(true);
                  }}
                />
                <span>Outro destino efetivo</span>
              </label>
              {payDestChoice === 'other' && (
                <input
                  type="text"
                  value={payDest}
                  onChange={e => {
                    setPayDest(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Informe o Pix ou conta efetivamente utilizada"
                />
              )}
            </fieldset>
          ) : (
            <div className="field-inline">
              <label>
                Destino utilizado (Pix/conta)
                <input
                  type="text"
                  value={payDest}
                  onChange={e => {
                    setPayDest(e.target.value);
                    setDirty(true);
                  }}
                />
              </label>
              <label style={{ flex: '0 1 140px' }}>
                Meio
                <select
                  value={payDestType}
                  onChange={e => {
                    setPayDestType(e.target.value as PaymentDestinationType);
                    setDirty(true);
                  }}
                >
                  <option value="PIX">Pix</option>
                  <option value="OTHER">Outro</option>
                </select>
              </label>
            </div>
          )}

          {modal?.kind === 'payment' && !modal.payment && (
            <label className="check-inline">
              <input
                type="checkbox"
                checked={payAlready}
                onChange={e => {
                  setPayAlready(e.target.checked);
                  setDirty(true);
                }}
              />
              Pagamento já realizado anteriormente ao destinatário externo
            </label>
          )}

          <label>
            {modal?.kind === 'payment' && modal.payment ? 'Motivo da correção (obrigatório)' : 'Observação (opcional)'}
            <textarea
              rows={2}
              value={payNote}
              onChange={e => {
                setPayNote(e.target.value);
                setDirty(true);
              }}
              required={Boolean(modal?.kind === 'payment' && modal.payment)}
            />
          </label>
        </form>
      </ModalDialog>

      {/* Modal: Desfazer anotação de pagamento */}
      <ModalDialog
        open={modal?.kind === 'voidPayment'}
        onClose={dismissDialog}
        title="Desfazer anotação de pagamento"
        subtitle="Use apenas quando o pagamento anotado neste item não ocorreu de fato."
        editable
        dirty={dirty}
        footer={
          <>
            <button type="button" className="button" onClick={closeDialog}>
              Cancelar
            </button>
            <button type="submit" form="prod-void-form" className="button primary" disabled={pending}>
              {pending ? 'Desfazendo…' : 'Confirmar desfazimento'}
            </button>
          </>
        }
      >
        <form id="prod-void-form" className="form-body" onSubmit={submitVoidPayment}>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
          <label>
            Motivo
            <textarea
              rows={3}
              value={voidNote}
              onChange={e => {
                setVoidNote(e.target.value);
                setDirty(true);
              }}
              required
            />
          </label>
        </form>
      </ModalDialog>

      {/* Modal: Recurso disponibilizado (S59) */}
      <ModalDialog
        open={modal?.kind === 'resource'}
        onClose={dismissDialog}
        title="Registrar recurso disponibilizado"
        subtitle="Adiantamentos são rastreados à parte e nunca entram na soma do custo efetivo."
        editable
        dirty={dirty}
        footer={
          <>
            <button type="button" className="button" onClick={closeDialog}>
              Cancelar
            </button>
            <button type="submit" form="prod-res-form" className="button primary" disabled={pending}>
              {pending ? 'Salvando…' : 'Salvar recurso'}
            </button>
          </>
        }
      >
        <form id="prod-res-form" className="form-body" onSubmit={submitResource}>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
          <div className="field-inline">
            <label>
              Valor (R$)
              <input
                type="text"
                inputMode="decimal"
                value={resAmount}
                onChange={e => {
                  setResAmount(e.target.value);
                  setDirty(true);
                }}
                required
              />
            </label>
            <DatePickerInput
              label="Data"
              value={resDate}
              onChange={iso => {
                setResDate(iso);
                setDirty(true);
              }}
              required
            />
          </div>
          <label>
            Para quem (opcional)
            <input
              type="text"
              value={resRecipient}
              onChange={e => {
                setResRecipient(e.target.value);
                setDirty(true);
              }}
            />
          </label>
          <label>
            Observação (opcional)
            <textarea
              rows={2}
              value={resNote}
              onChange={e => {
                setResNote(e.target.value);
                setDirty(true);
              }}
            />
          </label>
        </form>
      </ModalDialog>

      {/* Modal: Visualização de Riders (técnico e camarim independentes) */}
      <ModalDialog
        open={modal?.kind === 'rider'}
        onClose={dismissDialog}
        title={
          modal?.kind === 'rider' && modal.kindType === 'hosp'
            ? (detail.hospitalityRiderTitle || 'Rider de camarim')
            : (detail.riderTitle || 'Rider técnico')
        }
        subtitle={`${detail.artistName} · ${detail.title}`}
        wide
      >
        <pre className="rider-pre">
          {modal?.kind === 'rider' && modal.kindType === 'hosp'
            ? (detail.hospitalityRiderText || 'Sem descrição detalhada cadastrada.')
            : (detail.riderText || 'Sem descrição detalhada cadastrada.')}
        </pre>
      </ModalDialog>
    </div>
  );
}
