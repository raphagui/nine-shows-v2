'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  addCivilDays,
  calculateInstallmentPlan,
  classifyDealProgress,
  evaluateInstallmentDelta,
  formatCentsInput,
  formatPercentUnits,
  parseCents,
  parsePercentUnits,
  resolveShowValue,
  resolveScopedShowValues,
  type PricingComposition,
} from '@/domain/commercial';
import {
  checkStatusLabels,
  compositionLabels,
  compositionOptions,
  formatDateBr,
  formatFileSize,
  formatMoney,
  formatShowTiming,
  formatTimestampBr,
  makeRequestId,
  normalizeSmartTime,
  postCommand,
  statusMeta,
  uploadPrivateDocument,
  validateNumericTyping,
  type CompositionValue,
} from './format';
import { AddressFields } from './address-fields';
import { ContextMenu } from './context-menu';
import { DatePickerInput } from './date-picker';
import { ModalDialog } from './modal-dialog';

export type DealDetailData = {
  id: string;
  revision: number;
  teamId: string;
  teamName: string;
  commercialOrigin: 'NINE' | 'EXTERNAL_TEAM';
  ownerPersonId: string;
  ownerName: string;
  createdByPersonId: string;
  createdByName: string;
  fullDealVisible: boolean;
  canEditAgreement: boolean;
  canManageContract?: boolean;
  contractSummary?: {
    hasDraft: boolean;
    draftUpdatedAt: string | null;
    versionCount: number;
    latestVersion: {
      id: string;
      versionNumber: number;
      issuedAt: string;
      sentAt: string | null;
      document: { id: string; originalName: string; byteSize: number; sha256: string };
    } | null;
  } | null;
  priceMode: 'PACKAGE' | 'INDIVIDUAL';
  packageComposition: CompositionValue;
  packageTotalCents: string | null;
  packageFeeCents: string | null;
  packageLogisticsCents: string | null;
  totalCents: string | null;
  knownSubtotalCents: string | null;
  terms: string | null;
  client: {
    id: string | null;
    name: string;
    phone: string | null;
    email: string | null;
    documentType: string | null;
    documentNumber: string | null;
    city: string | null;
    region: string | null;
    country: string | null;
    contactNameOverride?: string | null;
    contactPhoneOverride?: string | null;
    addressOverride?: string | null;
    effectiveContactName?: string | null;
    effectiveContactPhone?: string | null;
    street: string | null;
    addressNumber: string | null;
    postalCode: string | null;
  };
  shows: Array<{
    id: string;
    revision: number;
    artistId: string;
    artistName: string;
    artistTeamId: string | null;
    artistTeamName: string;
    title: string;
    commercialDate: string | null;
    clockTime: string | null;
    overnight: boolean;
    effectiveDate: string | null;
    durationMinutes: number | null;
    priorCommercialDate: string | null;
    canOpenProduction?: boolean;
    canAssignProduction?: boolean;
    productionMode?: string;
    financeMode?: string;
    productionStatusLabel?: string;
    venue: {
      id: string;
      name: string;
      city: string | null;
      region: string | null;
      country: string | null;
      contactName: string | null;
      contactPhone: string | null;
    } | null;
    city: string | null;
    region: string | null;
    country: string | null;
    contactNameOverride?: string | null;
    contactPhoneOverride?: string | null;
    addressOverride?: string | null;
    effectiveContactName?: string | null;
    effectiveContactPhone?: string | null;
    phase: string;
    confirmed: boolean;
    confirmedEvidenceId: string | null;
    confirmedAt: string | null;
    pricingComposition: CompositionValue;
    priceCents: string | null;
    feeCents: string | null;
    logisticsCents: string | null;
    resolvedValueCents: string | null;
    belowMinimum: boolean;
    minimumFeeCents: string | null;
    canEditLocal: boolean;
    radar: Array<{
      otherTitle: string;
      otherCommercialDate: string | null;
      otherEffectiveDate: string | null;
      otherClockTime: string | null;
      otherOvernight: boolean;
      otherConfirmed: boolean;
      kind: string;
      differentCity: boolean;
    }>;
    unavailableWarning: boolean;
    unavailableDefinite: boolean;
    unavailableLogisticsNotice?: boolean;
    conditions: {
      riderTitle: string | null;
      riderText: string | null;
      riderCustomized: boolean;
      hospitalityRiderTitle?: string | null;
      hospitalityRiderText?: string | null;
      hospitalityRiderCustomized?: boolean;
      exclusivityActive: boolean;
      exclusivityScope: string | null;
      exclusivityStart: string | null;
      exclusivityEnd: string | null;
      exclusivityNote: string | null;
      soundcheckActive: boolean;
      soundcheckDate: string | null;
      soundcheckTime: string | null;
      soundcheckNote: string | null;
      rehearsalActive: boolean;
      rehearsalDate: string | null;
      rehearsalTime: string | null;
      rehearsalNote: string | null;
    };
    artistDefaults?: {
      riderTitle: string | null;
      riderText: string | null;
      hospitalityRiderTitle: string | null;
      hospitalityRiderText: string | null;
    };
  }>;
  installments: Array<{
    id: string;
    position: number;
    amountCents: string | null;
    percentUnits: string | null;
    dueDate: string | null;
  }>;
  installmentSummary: {
    sumCents: string;
    unplannedCents: string | null;
    excessCents: string | null;
    percentSum: string;
    overLimit: boolean;
  } | null;
  evidences: Array<{
    id: string;
    type: 'SIGNAL' | 'CONTRACT';
    amountCents: string | null;
    paidAt: string | null;
    checkStatus: 'PENDING' | 'CONFIRMED' | 'MISSING' | null;
    signedDeclared: boolean;
    clientNameAtRecord: string | null;
    note: string | null;
    historical: boolean;
    recordedByName: string | null;
    recordedAt: string;
    document: {
      id: string;
      originalName: string;
      mimeType: string;
      byteSize: number;
      version: number;
      sha256: string;
    } | null;
    showIds: string[];
    originalShowIds: string[];
    canExtend: boolean;
    restrictedScope?: boolean;
  }>;
  revisions: Array<{
    id: string;
    version: number;
    kind: string;
    summary: string;
    actorName: string;
    at: string;
  }>;
};

export type DealAuxOptions = {
  artists: Array<{ id: string; name: string }>;
  clients: Array<{ id: string; name: string; city: string | null }>;
  venues: Array<{ id: string; name: string; city: string | null; region: string | null; country: string | null }>;
};

type InstRow = {
  key: string;
  source: 'amount' | 'percent' | 'saved';
  amount: string;
  percent: string;
  dueDate: string;
};

type ShowRow = DealDetailData['shows'][number];

function tryCents(raw: string): bigint | null {
  try {
    return parseCents(raw || null, 'Valor');
  } catch {
    return null;
  }
}

function tryPercent(raw: string): bigint | null {
  try {
    return parsePercentUnits(raw || null);
  } catch {
    return null;
  }
}

function isMadrugadaClock(raw: string): boolean {
  const norm = normalizeSmartTime(raw.trim());
  const m = /^(\d{2}):(\d{2})$/.exec(norm);
  if (!m) return false;
  const hour = Number(m[1]);
  return hour >= 0 && hour < 7;
}

function showStatusKey(show: ShowRow): string {
  if (show.phase !== 'ACTIVE') return show.phase;
  return show.confirmed ? 'CONFIRMED' : 'NEGOTIATION';
}

// PAR-H04 / PAR-C01: disambiguação completa na seleção de apresentações em modais de confirmação
function disambiguatedShowLabel(show: ShowRow): string {
  const timing = formatShowTiming(show.commercialDate, show.clockTime, show.overnight, show.effectiveDate);
  const loc = show.city ? ` · ${show.city}${show.region ? '/' + show.region : ''}` : '';
  return `${show.artistName} · ${show.title} · ${timing}${loc}`;
}

export function DealDetail({
  initialDeal,
  aux,
  context,
  today,
}: {
  initialDeal: DealDetailData;
  aux: DealAuxOptions;
  context: string | null;
  today: string;
}) {
  const router = useRouter();
  const [deal, setDeal] = useState<DealDetailData>(initialDeal);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  // Active modal discriminator
  type ActiveModal =
    | null
    | { kind: 'schedule'; show: ShowRow }
    | { kind: 'location'; show: ShowRow }
    | { kind: 'identity'; show: ShowRow }
    | { kind: 'phase'; show: ShowRow; target: 'POSTPONED' | 'ACTIVE' | 'CANCELED' }
    | { kind: 'conditions'; show: ShowRow }
    | { kind: 'riderView'; show: ShowRow; riderKind: 'tech' | 'hosp' }
    | { kind: 'includeShow' }
    | { kind: 'negotiation' }
    | { kind: 'partial'; showId: string | null }
    | { kind: 'pacts' }
    | { kind: 'installments' }
    | { kind: 'replaceClient' }
    | { kind: 'signal'; historical?: boolean }
    | { kind: 'extendSignal'; evidenceId: string }
    | { kind: 'contract'; historical?: boolean };

  const [modal, setModal] = useState<ActiveModal>(null);
  const [dirty, setDirty] = useState(false);

  // Schedule / Phase state
  const [fDate, setFDate] = useState('');
  const [fTime, setFTime] = useState('');
  const [fOvernight, setFOvernight] = useState(false);
  const [fDuration, setFDuration] = useState('');
  const [fNote, setFNote] = useState('');
  const [fRetainPriorDate, setFRetainPriorDate] = useState(true);

  // Location / Identity state
  const [fVenueId, setFVenueId] = useState('');
  const [fCity, setFCity] = useState('');
  const [fRegion, setFRegion] = useState('');
  const [fCountry, setFCountry] = useState('Brasil');
  const [fContactNameOverride, setFContactNameOverride] = useState('');
  const [fContactPhoneOverride, setFContactPhoneOverride] = useState('');
  const [fAddressOverride, setFAddressOverride] = useState('');
  const [fTitle, setFTitle] = useState('');

  // Include Show state
  const [incArtistId, setIncArtistId] = useState('');
  const [incTitle, setIncTitle] = useState('');
  const [incDate, setIncDate] = useState('');
  const [incTime, setIncTime] = useState('');
  const [incOvernight, setIncOvernight] = useState(false);

  // Conditions state
  const [cRiderTitle, setCRiderTitle] = useState('');
  const [cRiderText, setCRiderText] = useState('');
  const [cRiderTouched, setCRiderTouched] = useState(false);
  const [cHospTitle, setCHospTitle] = useState('');
  const [cHospText, setCHospText] = useState('');
  const [cHospTouched, setCHospTouched] = useState(false);
  const [cExclActive, setCExclActive] = useState(false);
  const [cExclScope, setCExclScope] = useState('');
  const [cExclStart, setCExclStart] = useState('');
  const [cExclEnd, setCExclEnd] = useState('');
  const [cExclNote, setCExclNote] = useState('');
  const [cSoundActive, setCSoundActive] = useState(false);
  const [cSoundDate, setCSoundDate] = useState('');
  const [cSoundTime, setCSoundTime] = useState('');
  const [cSoundNote, setCSoundNote] = useState('');
  const [cRehActive, setCRehActive] = useState(false);
  const [cRehDate, setCRehDate] = useState('');
  const [cRehTime, setCRehTime] = useState('');
  const [cRehNote, setCRehNote] = useState('');

  // Negotiation edit state (HARM-H01)
  const [negPriceMode, setNegPriceMode] = useState<'PACKAGE' | 'INDIVIDUAL'>('PACKAGE');
  const [negPkgComp, setNegPkgComp] = useState<CompositionValue>('GLOBAL');
  const [negPkgTotal, setNegPkgTotal] = useState('');
  const [negPkgFee, setNegPkgFee] = useState('');
  const [negPkgLog, setNegPkgLog] = useState('');
  const [negTerms, setNegTerms] = useState('');
  const [negQuotes, setNegQuotes] = useState<
    Record<string, { composition: CompositionValue; price: string; fee: string; logistics: string }>
  >({});
  const [negIncludeInst, setNegIncludeInst] = useState(false);
  const [instDraft, setInstDraft] = useState<InstRow[]>([]);
  const [jointScalar, setJointScalar] = useState('');

  // Partial composition & pacts
  const [partFee, setPartFee] = useState('');
  const [partLog, setPartLog] = useState('');
  const [pactValues, setPactValues] = useState<Record<string, string>>({});

  // Replace client
  const [nextClientId, setNextClientId] = useState('');

  // Signal / Contract / Extend confirmation modals
  const [evShowIds, setEvShowIds] = useState<string[]>([]);
  const [sigAmount, setSigAmount] = useState('');
  const [sigPaidAt, setSigPaidAt] = useState(today);
  const [evNote, setEvNote] = useState('');
  const [evFile, setEvFile] = useState<File | null>(null);
  const [contractSigned, setContractSigned] = useState(false);
  const [evRequestId, setEvRequestId] = useState('');

  async function reloadDeal(successMsg?: string) {
    const res = await fetch(`/api/foundation/deals/${deal.id}`, { cache: 'no-store' });
    if (res.ok) {
      const fresh = (await res.json()) as DealDetailData;
      setDeal(fresh);
    }
    if (successMsg) setNotice(successMsg);
    setModal(null);
    setDirty(false);
    setModalError('');
    router.refresh();
  }

  function buildInstDraftFromDeal(d: DealDetailData): InstRow[] {
    return d.installments.map(i => ({
      key: i.id,
      source: i.amountCents !== null ? 'amount' : i.percentUnits !== null ? 'percent' : 'saved',
      amount: i.amountCents !== null ? formatCentsInput(BigInt(i.amountCents)) : '',
      percent: i.percentUnits !== null ? formatPercentUnits(BigInt(i.percentUnits)) : '',
      dueDate: i.dueDate ?? '',
    }));
  }

  function openSchedule(show: ShowRow) {
    setFDate(show.commercialDate ?? '');
    setFTime(show.clockTime ?? '');
    setFOvernight(show.overnight);
    setFDuration(show.durationMinutes ? String(show.durationMinutes) : '');
    setModalError('');
    setDirty(false);
    setModal({ kind: 'schedule', show });
  }

  function openLocation(show: ShowRow) {
    setFVenueId(show.venue?.id ?? '');
    setFCity(show.city ?? show.venue?.city ?? '');
    setFRegion(show.region ?? show.venue?.region ?? '');
    setFCountry(show.country ?? show.venue?.country ?? 'Brasil');
    setFContactNameOverride(show.contactNameOverride ?? '');
    setFContactPhoneOverride(show.contactPhoneOverride ?? '');
    setFAddressOverride(show.addressOverride ?? '');
    setModalError('');
    setDirty(false);
    setModal({ kind: 'location', show });
  }

  function openIdentity(show: ShowRow) {
    setFTitle(show.title);
    setModalError('');
    setDirty(false);
    setModal({ kind: 'identity', show });
  }

  function openPhase(show: ShowRow, target: 'POSTPONED' | 'ACTIVE' | 'CANCELED') {
    setFDate(show.commercialDate ?? show.priorCommercialDate ?? '');
    setFTime(show.clockTime ?? '');
    setFOvernight(show.commercialDate ? show.overnight : false);
    setFDuration(show.durationMinutes ? String(show.durationMinutes) : '');
    setFNote('');
    setFRetainPriorDate(true);
    setModalError('');
    setDirty(false);
    setModal({ kind: 'phase', show, target });
  }

  function openConditions(show: ShowRow) {
    const c = show.conditions;
    setCRiderTitle(c.riderTitle ?? '');
    setCRiderText(c.riderText ?? '');
    setCRiderTouched(false);
    setCHospTitle(c.hospitalityRiderTitle ?? '');
    setCHospText(c.hospitalityRiderText ?? '');
    setCHospTouched(false);
    setCExclActive(c.exclusivityActive);
    setCExclScope(c.exclusivityScope ?? '');
    setCExclStart(c.exclusivityStart ?? '');
    setCExclEnd(c.exclusivityEnd ?? '');
    setCExclNote(c.exclusivityNote ?? '');
    setCSoundActive(c.soundcheckActive);
    setCSoundDate(c.soundcheckDate ?? '');
    setCSoundTime(c.soundcheckTime ?? '');
    setCSoundNote(c.soundcheckNote ?? '');
    setCRehActive(c.rehearsalActive);
    setCRehDate(c.rehearsalDate ?? '');
    setCRehTime(c.rehearsalTime ?? '');
    setCRehNote(c.rehearsalNote ?? '');
    setModalError('');
    setDirty(false);
    setModal({ kind: 'conditions', show });
  }

  function openNegotiation(preserveInstallmentsDraft = false) {
    setNegPriceMode(deal.shows.length > 1 ? deal.priceMode : 'INDIVIDUAL');
    setNegPkgComp(deal.packageComposition);
    setNegPkgTotal(deal.packageTotalCents ? formatCentsInput(BigInt(deal.packageTotalCents)) : '');
    setNegPkgFee(deal.packageFeeCents ? formatCentsInput(BigInt(deal.packageFeeCents)) : '');
    setNegPkgLog(deal.packageLogisticsCents ? formatCentsInput(BigInt(deal.packageLogisticsCents)) : '');
    setNegTerms(deal.terms ?? '');
    const quotes: Record<string, { composition: CompositionValue; price: string; fee: string; logistics: string }> = {};
    for (const s of deal.shows) {
      quotes[s.id] = {
        composition: s.pricingComposition,
        price: s.priceCents ? formatCentsInput(BigInt(s.priceCents)) : '',
        fee: s.feeCents ? formatCentsInput(BigInt(s.feeCents)) : '',
        logistics: s.logisticsCents ? formatCentsInput(BigInt(s.logisticsCents)) : '',
      };
    }
    setNegQuotes(quotes);
    if (!preserveInstallmentsDraft) {
      setInstDraft(buildInstDraftFromDeal(deal));
      setNegIncludeInst(false);
    } else {
      setNegIncludeInst(true);
    }
    setModalError('');
    setDirty(preserveInstallmentsDraft);
    setModal({ kind: 'negotiation' });
  }

  function openInstallments() {
    setInstDraft(buildInstDraftFromDeal(deal));
    setJointScalar('');
    setModalError('');
    setDirty(false);
    setModal({ kind: 'installments' });
  }

  function openPartial(showId: string | null) {
    if (!showId && deal.shows.length > 1) {
      setPartFee(deal.packageFeeCents ? formatCentsInput(BigInt(deal.packageFeeCents)) : '');
      setPartLog(deal.packageLogisticsCents ? formatCentsInput(BigInt(deal.packageLogisticsCents)) : '');
    } else {
      const s = deal.shows.find(x => x.id === showId) ?? deal.shows[0];
      setPartFee(s?.feeCents ? formatCentsInput(BigInt(s.feeCents)) : '');
      setPartLog(s?.logisticsCents ? formatCentsInput(BigInt(s.logisticsCents)) : '');
    }
    setModalError('');
    setDirty(false);
    setModal({ kind: 'partial', showId });
  }

  function openPacts() {
    const vals: Record<string, string> = {};
    for (const s of deal.shows) {
      vals[s.id] = s.priceCents ? formatCentsInput(BigInt(s.priceCents)) : '';
    }
    setPactValues(vals);
    setModalError('');
    setDirty(false);
    setModal({ kind: 'pacts' });
  }

  function openSignalModal(historical = false, preselectShowId?: string) {
    const eligible = historical
      ? deal.shows.filter(s => s.phase === 'EXPIRED' && !s.confirmed)
      : deal.shows.filter(s => s.phase === 'ACTIVE');
    setEvShowIds(preselectShowId ? [preselectShowId] : eligible.length === 1 ? [eligible[0].id] : []);
    setSigAmount('');
    setSigPaidAt(today);
    setEvNote('');
    setEvFile(null);
    setEvRequestId(makeRequestId('sig'));
    setModalError('');
    setDirty(false);
    setModal({ kind: 'signal', historical });
  }

  function openContractModal(historical = false, preselectShowId?: string) {
    const eligible = historical
      ? deal.shows.filter(s => s.phase === 'EXPIRED' && !s.confirmed)
      : deal.shows.filter(s => s.phase === 'ACTIVE');
    setEvShowIds(preselectShowId ? [preselectShowId] : eligible.length === 1 ? [eligible[0].id] : []);
    setEvNote('');
    setEvFile(null);
    setContractSigned(false);
    setEvRequestId(makeRequestId('ctr'));
    setModalError('');
    setDirty(false);
    setModal({ kind: 'contract', historical });
  }

  function openExtendSignal(evidenceId: string) {
    setEvShowIds([]);
    setEvRequestId(makeRequestId('ext'));
    setModalError('');
    setDirty(false);
    setModal({ kind: 'extendSignal', evidenceId });
  }

  // Live resolved total inside Negotiation modal (for HARM-H01 delta check)
  const negDraftTotal = useMemo<bigint | null>(() => {
    if (deal.shows.length > 1 && negPriceMode === 'PACKAGE') {
      if (negPkgComp === 'GLOBAL') return tryCents(negPkgTotal);
      if (negPkgComp === 'FEE' || negPkgComp === 'CLIENT_LOGISTICS') return tryCents(negPkgFee);
      const f = tryCents(negPkgFee);
      const l = tryCents(negPkgLog);
      return f === null && l === null ? null : (f ?? 0n) + (l ?? 0n);
    }
    let sum = 0n;
    let complete = true;
    for (const s of deal.shows) {
      const q = negQuotes[s.id];
      if (!q) { complete = false; continue; }
      const v = resolveShowValue({
        pricingComposition: q.composition as PricingComposition,
        priceCents: tryCents(q.price),
        feeCents: tryCents(q.fee),
        logisticsCents: tryCents(q.logistics),
      });
      if (v === null) complete = false;
      else sum += v;
    }
    return complete ? sum : null;
  }, [deal.shows, negPriceMode, negPkgComp, negPkgTotal, negPkgFee, negPkgLog, negQuotes]);

  // HARM-H01 contextual delta evaluation
  const harmH01Delta = useMemo(() => {
    if (modal?.kind !== 'negotiation' || deal.installments.length === 0) return null;
    const savedTotal = deal.totalCents !== null ? BigInt(deal.totalCents) : null;
    const savedInst = deal.installments.map(i => ({
      amount: i.amountCents !== null ? BigInt(i.amountCents) : null,
      percent: i.percentUnits !== null ? BigInt(i.percentUnits) : null,
    }));
    const delta = evaluateInstallmentDelta(savedTotal, negDraftTotal, savedInst);
    return delta.needsAttention ? delta : null;
  }, [modal, deal.totalCents, deal.installments, negDraftTotal]);

  // HARM-C02 safe inline scalar check for Installments modal
  const canInlineScalarTotal = useMemo(() => {
    if (deal.shows.length > 1) {
      return deal.priceMode === 'PACKAGE' && deal.packageComposition !== 'BREAKDOWN';
    }
    return deal.shows[0]?.pricingComposition !== 'BREAKDOWN';
  }, [deal.shows, deal.priceMode, deal.packageComposition]);

  const effectiveInstallmentTotal = useMemo<bigint | null>(() => {
    if (modal?.kind === 'negotiation') return negDraftTotal;
    if (modal?.kind === 'installments' && jointScalar.trim()) {
      return tryCents(jointScalar);
    }
    return deal.totalCents !== null ? BigInt(deal.totalCents) : null;
  }, [modal, negDraftTotal, jointScalar, deal.totalCents]);

  const instModalPreview = useMemo(() => {
    const rows = instDraft.map((row, idx) => ({
      position: idx + 1,
      source: row.source === 'saved' ? ('amount' as const) : row.source,
      amountCents: row.source !== 'percent' ? tryCents(row.amount) : null,
      percentUnits: row.source === 'percent' ? tryPercent(row.percent) : null,
      dueDate: row.dueDate || null,
    }));
    try {
      return {
        plan: calculateInstallmentPlan(rows, effectiveInstallmentTotal),
        error: null as string | null,
      };
    } catch (err) {
      return {
        plan: null,
        error: err instanceof Error ? err.message : 'Verifique os valores das parcelas.',
      };
    }
  }, [instDraft, effectiveInstallmentTotal]);

  function updateInstRowAmount(key: string, raw: string) {
    const warn = validateNumericTyping(raw, 'Valor da parcela');
    if (warn) { setModalError(warn); return; }
    setModalError('');
    setInstDraft(prev =>
      prev.map(r => {
        if (r.key !== key) return r;
        const c = tryCents(raw);
        let pct = '';
        if (c !== null && effectiveInstallmentTotal && effectiveInstallmentTotal > 0n) {
          pct = formatPercentUnits((c * 1_000_000n) / effectiveInstallmentTotal);
        }
        return { ...r, source: 'amount', amount: raw, percent: pct };
      }),
    );
    setDirty(true);
  }

  function updateInstRowPercent(key: string, raw: string) {
    const warn = validateNumericTyping(raw, 'Percentual da parcela');
    if (warn) { setModalError(warn); return; }
    setModalError('');
    setInstDraft(prev =>
      prev.map(r => {
        if (r.key !== key) return r;
        const p = tryPercent(raw);
        let amt = '';
        if (p !== null && effectiveInstallmentTotal && effectiveInstallmentTotal > 0n) {
          amt = formatCentsInput((effectiveInstallmentTotal * p + 500_000n) / 1_000_000n);
        }
        return { ...r, source: 'percent', percent: raw, amount: amt };
      }),
    );
    setDirty(true);
  }

  // Modal Submit Handlers
  async function runAction(fn: () => Promise<string>) {
    setModalError('');
    setBusy(true);
    try {
      const msg = await fn();
      await reloadDeal(msg);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Não foi possível concluir a alteração.');
    } finally {
      setBusy(false);
    }
  }

  function submitSchedule(event: FormEvent) {
    event.preventDefault();
    if (modal?.kind !== 'schedule') return;
    runAction(async () => {
      await postCommand({
        action: 'show.schedule.update',
        context,
        id: modal.show.id,
        revision: modal.show.revision,
        commercialDate: fDate.trim() || null,
        clockTime: fTime.trim() ? normalizeSmartTime(fTime) : null,
        overnight: fOvernight,
        durationMinutes: fDuration.trim() ? Number(fDuration) : null,
      });
      return `Data e horário de ${modal.show.artistName} atualizados.`;
    });
  }

  function submitLocation(event: FormEvent) {
    event.preventDefault();
    if (modal?.kind !== 'location') return;
    runAction(async () => {
      await postCommand({
        action: 'show.location.update',
        context,
        id: modal.show.id,
        revision: modal.show.revision,
        venueId: fVenueId || null,
        city: fCity.trim() || null,
        region: fRegion.trim() || null,
        country: fCountry.trim() || null,
        contactNameOverride: fContactNameOverride.trim() || null,
        contactPhoneOverride: fContactPhoneOverride.trim() || null,
        addressOverride: fAddressOverride.trim() || null,
      });
      return `Local de ${modal.show.artistName} atualizado.`;
    });
  }

  function submitIdentity(event: FormEvent) {
    event.preventDefault();
    if (modal?.kind !== 'identity') return;
    runAction(async () => {
      await postCommand({
        action: 'show.identity.update',
        context,
        id: modal.show.id,
        revision: modal.show.revision,
        title: fTitle.trim(),
      });
      return 'Nome do evento atualizado.';
    });
  }

  function submitPhase(event: FormEvent) {
    event.preventDefault();
    if (modal?.kind !== 'phase') return;
    runAction(async () => {
      await postCommand({
        action: 'show.phase.set',
        context,
        id: modal.show.id,
        revision: modal.show.revision,
        phase: modal.target,
        note: fNote.trim() || null,
        ...(modal.target === 'ACTIVE'
          ? {
              commercialDate: fDate.trim() || null,
              clockTime: fTime.trim() ? normalizeSmartTime(fTime) : null,
              overnight: fOvernight,
              durationMinutes: fDuration.trim() ? Number(fDuration) : null,
            }
          : {}),
        ...(modal.target === 'POSTPONED' ? { retainPriorDate: fRetainPriorDate } : {}),
      });
      return modal.target === 'POSTPONED'
        ? `Apresentação de ${modal.show.artistName} adiada.`
        : modal.target === 'CANCELED'
          ? `Apresentação de ${modal.show.artistName} cancelada.`
          : `Apresentação de ${modal.show.artistName} remarcada e ativa novamente.`;
    });
  }

  function submitConditions(event: FormEvent) {
    event.preventDefault();
    if (modal?.kind !== 'conditions') return;
    runAction(async () => {
      await postCommand({
        action: 'show.conditions.update',
        context,
        id: modal.show.id,
        revision: modal.show.revision,
        conditions: {
          riderTitle: cRiderTitle.trim() || null,
          riderText: cRiderText.trim() || null,
          riderCustomized: cRiderTouched ? true : modal.show.conditions.riderCustomized,
          hospitalityRiderTitle: cHospTitle.trim() || null,
          hospitalityRiderText: cHospText.trim() || null,
          hospitalityRiderCustomized: cHospTouched ? true : Boolean(modal.show.conditions.hospitalityRiderCustomized),
          exclusivityActive: cExclActive,
          exclusivityScope: cExclActive ? cExclScope.trim() || null : null,
          exclusivityStart: cExclActive ? cExclStart.trim() || null : null,
          exclusivityEnd: cExclActive ? cExclEnd.trim() || null : null,
          exclusivityNote: cExclActive ? cExclNote.trim() || null : null,
          soundcheckActive: cSoundActive,
          soundcheckDate: cSoundActive ? cSoundDate.trim() || null : null,
          soundcheckTime: cSoundActive && cSoundTime.trim() ? normalizeSmartTime(cSoundTime) : null,
          soundcheckNote: cSoundActive ? cSoundNote.trim() || null : null,
          rehearsalActive: cRehActive,
          rehearsalDate: cRehActive ? cRehDate.trim() || null : null,
          rehearsalTime: cRehActive && cRehTime.trim() ? normalizeSmartTime(cRehTime) : null,
          rehearsalNote: cRehActive ? cRehNote.trim() || null : null,
        },
      });
      return `Condições especiais de ${modal.show.artistName} salvas.`;
    });
  }

  function submitIncludeShow(event: FormEvent) {
    event.preventDefault();
    if (!incArtistId || !incTitle.trim()) {
      setModalError('Escolha o artista e informe o nome do evento.');
      return;
    }
    runAction(async () => {
      await postCommand({
        action: 'show.include',
        context,
        dealId: deal.id,
        dealRevision: deal.revision,
        show: {
          artistId: incArtistId,
          title: incTitle.trim(),
          commercialDate: incDate.trim() || null,
          clockTime: incTime.trim() ? normalizeSmartTime(incTime) : null,
          overnight: incOvernight,
        },
      });
      return 'Nova apresentação incluída no acordo.';
    });
  }

  function submitNegotiation(event: FormEvent) {
    event.preventDefault();
    if (negIncludeInst && instModalPreview.error) {
      setModalError(instModalPreview.error);
      return;
    }
    const isMulti = deal.shows.length > 1;
    const activeMode: 'PACKAGE' | 'INDIVIDUAL' = isMulti ? negPriceMode : 'INDIVIDUAL';
    runAction(async () => {
      const showQuotes: Record<string, { pricingComposition: CompositionValue; price: string | null; fee: string | null; logistics: string | null }> = {};
      if (activeMode === 'INDIVIDUAL') {
        for (const s of deal.shows) {
          const q = negQuotes[s.id];
          if (!q) continue;
          showQuotes[s.id] = {
            pricingComposition: q.composition,
            price: q.composition === 'GLOBAL' ? q.price.trim() || null : null,
            fee: q.composition !== 'GLOBAL' ? q.fee.trim() || null : null,
            logistics: q.composition === 'BREAKDOWN' ? q.logistics.trim() || null : null,
          };
        }
      }
      await postCommand({
        action: 'deal.pricing.update',
        context,
        id: deal.id,
        revision: deal.revision,
        priceMode: activeMode,
        packageComposition: activeMode === 'PACKAGE' ? negPkgComp : 'GLOBAL',
        packageTotal: activeMode === 'PACKAGE' && negPkgComp === 'GLOBAL' ? negPkgTotal.trim() || null : null,
        packageFee: activeMode === 'PACKAGE' && negPkgComp !== 'GLOBAL' ? negPkgFee.trim() || null : null,
        packageLogistics: activeMode === 'PACKAGE' && negPkgComp === 'BREAKDOWN' ? negPkgLog.trim() || null : null,
        terms: negTerms.trim() || null,
        ...(activeMode === 'INDIVIDUAL' ? { showQuotes } : {}),
        ...(negIncludeInst
          ? {
              installments: instDraft
                .filter(r => r.amount.trim() || r.percent.trim() || r.dueDate.trim())
                .map(r => ({
                  source: r.source === 'saved' ? 'amount' : r.source,
                  amount: r.source !== 'percent' ? r.amount.trim() || null : null,
                  percent: r.source === 'percent' ? r.percent.trim() || null : null,
                  dueDate: r.dueDate.trim() || null,
                })),
            }
          : {}),
      });
      return 'Negociação comercial atualizada.';
    });
  }

  function submitPartial(event: FormEvent) {
    event.preventDefault();
    if (modal?.kind !== 'partial') return;
    runAction(async () => {
      await postCommand({
        action: 'deal.partial.update',
        context,
        id: deal.id,
        revision: deal.revision,
        showId: modal.showId,
        fee: partFee.trim() || null,
        logistics: partLog.trim() || null,
      });
      return 'Composição conhecida complementada (total preservado).';
    });
  }

  function submitPacts(event: FormEvent) {
    event.preventDefault();
    runAction(async () => {
      const cleaned: Record<string, string | null> = {};
      for (const [sid, val] of Object.entries(pactValues)) {
        cleaned[sid] = val.trim() || null;
      }
      await postCommand({
        action: 'deal.pacts.update',
        context,
        id: deal.id,
        revision: deal.revision,
        values: cleaned,
      });
      return 'Valores individuais pactuados salvos (sem rateio automático).';
    });
  }

  function submitInstallments(event: FormEvent) {
    event.preventDefault();
    if (instModalPreview.error) {
      setModalError(instModalPreview.error);
      return;
    }
    const isMulti = deal.shows.length > 1;
    const scalar = jointScalar.trim() || null;
    runAction(async () => {
      await postCommand({
        action: 'deal.installments.update',
        context,
        id: deal.id,
        revision: deal.revision,
        installments: instDraft
          .filter(r => r.amount.trim() || r.percent.trim() || r.dueDate.trim())
          .map(r => ({
            source: r.source === 'saved' ? 'amount' : r.source,
            amount: r.source !== 'percent' ? r.amount.trim() || null : null,
            percent: r.source === 'percent' ? r.percent.trim() || null : null,
            dueDate: r.dueDate.trim() || null,
          })),
        ...(scalar && isMulti && deal.priceMode === 'PACKAGE' ? { jointPackageTotal: scalar } : {}),
        ...(scalar && !isMulti && deal.shows[0]?.pricingComposition === 'GLOBAL' ? { jointShowPrice: scalar } : {}),
        ...(scalar && !isMulti && ['FEE', 'CLIENT_LOGISTICS'].includes(deal.shows[0]?.pricingComposition)
          ? { jointShowFee: scalar }
          : {}),
      });
      return 'Parcelas combinadas atualizadas.';
    });
  }

  function submitReplaceClient(event: FormEvent) {
    event.preventDefault();
    if (!nextClientId) {
      setModalError('Selecione o novo cliente.');
      return;
    }
    runAction(async () => {
      await postCommand({
        action: 'deal.client.replace',
        context,
        id: deal.id,
        revision: deal.revision,
        clientId: nextClientId,
      });
      return 'Cliente substituído com preservação do acordo e do histórico anterior.';
    });
  }

  function submitSignal(event: FormEvent) {
    event.preventDefault();
    if (!evShowIds.length) {
      setModalError('Selecione pelo menos uma apresentação coberta por este sinal.');
      return;
    }
    const numErr = validateNumericTyping(sigAmount, 'Valor do sinal');
    if (numErr || !sigAmount.trim()) {
      setModalError(numErr ?? 'Informe o valor positivo do sinal.');
      return;
    }
    runAction(async () => {
      let documentId: string | null = null;
      if (evFile) {
        const uploaded = await uploadPrivateDocument(deal.id, 'SIGNAL_PROOF', evFile, context);
        documentId = uploaded.id;
      }
      const historical = modal?.kind === 'signal' && Boolean(modal.historical);
      await postCommand({
        action: 'evidence.signal.record',
        context,
        dealId: deal.id,
        dealRevision: deal.revision,
        requestId: evRequestId,
        showIds: evShowIds,
        amount: sigAmount.trim(),
        paidAt: sigPaidAt,
        documentId,
        note: evNote.trim() || null,
        ...(historical ? { historical: true } : {}),
      });
      return historical
        ? 'Fato tardio (sinal) preservado no histórico da negociação.'
        : evShowIds.length === 1
          ? 'Sinal comercial informado e apresentação confirmada.'
          : 'Sinal comercial informado e apresentações confirmadas.';
    });
  }

  function submitExtendSignal(event: FormEvent) {
    event.preventDefault();
    if (modal?.kind !== 'extendSignal') return;
    if (!evShowIds.length) {
      setModalError('Selecione ao menos uma apresentação ainda em negociação.');
      return;
    }
    runAction(async () => {
      await postCommand({
        action: 'evidence.signal.extend',
        context,
        dealId: deal.id,
        dealRevision: deal.revision,
        evidenceId: modal.evidenceId,
        requestId: evRequestId,
        showIds: evShowIds,
      });
      return 'Sinal estendido para a(s) apresentação(ões) selecionada(s).';
    });
  }

  function submitContract(event: FormEvent) {
    event.preventDefault();
    if (!evShowIds.length) {
      setModalError('Selecione pelo menos uma apresentação coberta pelo contrato.');
      return;
    }
    if (!evFile) {
      setModalError('Envie o arquivo real do contrato assinado (PDF ou imagem).');
      return;
    }
    if (!contractSigned) {
      setModalError('Confirme a declaração de contrato assinado pelas partes.');
      return;
    }
    runAction(async () => {
      const uploaded = await uploadPrivateDocument(deal.id, 'CONTRACT_SIGNED', evFile, context);
      const historical = modal?.kind === 'contract' && Boolean(modal.historical);
      await postCommand({
        action: 'evidence.contract.record',
        context,
        dealId: deal.id,
        dealRevision: deal.revision,
        requestId: evRequestId,
        showIds: evShowIds,
        documentId: uploaded.id,
        signedDeclared: true,
        note: evNote.trim() || null,
        ...(historical ? { historical: true } : {}),
      });
      return historical
        ? 'Fato tardio (contrato assinado) armazenado em arquivo privado e preservado no histórico.'
        : 'Contrato assinado armazenado em arquivo privado e vinculado ao acordo.';
    });
  }

  const activeShows = deal.shows.filter(s => s.phase === 'ACTIVE');
  const expiredUnconfirmedShows = deal.shows.filter(s => s.phase === 'EXPIRED' && !s.confirmed);
  const { statusKey: overallStatus } = classifyDealProgress(deal.shows);
  const overallMeta = statusMeta(overallStatus);

  const canPartialPackage = deal.shows.length > 1 && deal.priceMode === 'PACKAGE' && deal.packageComposition === 'GLOBAL';
  const canPartialSingle = deal.shows.length === 1 && deal.shows[0].pricingComposition === 'GLOBAL';
  const canPacts = deal.shows.length > 1 && deal.priceMode === 'PACKAGE';

  const instBarPct = useMemo(() => {
    if (!deal.installmentSummary || !deal.totalCents) return 0;
    const total = BigInt(deal.totalCents);
    if (total <= 0n) return 0;
    return Math.min(100, Math.max(0, Number((BigInt(deal.installmentSummary.sumCents) * 100n) / total)));
  }, [deal.installmentSummary, deal.totalCents]);

  function toggleShowSelection(id: string) {
    setEvShowIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    setDirty(true);
  }

  const showNameById = useMemo(() => new Map(deal.shows.map(s => [s.id, `${s.artistName} · ${s.title}`])), [deal.shows]);

  return (
    <>
      <header className="heading">
        <div>
          <p className="eyebrow">
            Ficha Comercial · {deal.teamName}
            {deal.commercialOrigin === 'EXTERNAL_TEAM' ? ' · Equipe externa acompanhada' : ''}
          </p>
          <h1>{deal.shows[0]?.title ?? 'Negociação comercial'}</h1>
          <p className="subtitle">
            {deal.shows.map(s => s.artistName).join(' + ')} · Cliente: <strong>{deal.client.name}</strong> · Responsável: {deal.ownerName}
            {deal.createdByPersonId !== deal.ownerPersonId ? ` (registrada por ${deal.createdByName})` : ''}
          </p>
        </div>
        <div className="actions">
          <span className={`pill ${overallMeta.tone}`}>{overallMeta.label}</span>
        </div>
      </header>

      {notice && <p className="notice success" role="status">{notice}</p>}
      {!deal.fullDealVisible && (
        <p className="notice" role="status">
          Visão parcial do pacote: exibindo apenas as apresentações sob seu escopo. Valores globais, contratante completo e documentos comuns permanecem protegidos.
        </p>
      )}

      <div className="deal-layout">
        <div className="deal-main">
          {/* 1 · Apresentações (layout enxuto R04 · fiel à Harmonia) */}
          <section className="panel inset stack" aria-label="Apresentações do acordo">
            <div className="section-head">
              <h2>Apresentações ({deal.shows.length})</h2>
              {deal.canEditAgreement && aux.artists.length > 0 && (
                <button
                  type="button"
                  className="button small"
                  onClick={() => {
                    setIncArtistId('');
                    setIncTitle(deal.shows[0]?.title ?? '');
                    setIncDate(deal.shows[0]?.commercialDate ?? '');
                    setIncTime('');
                    setIncOvernight(false);
                    setModalError('');
                    setDirty(false);
                    setModal({ kind: 'includeShow' });
                  }}
                >
                  + Incluir apresentação
                </button>
              )}
            </div>

            {deal.shows.map(show => {
              const sm = statusMeta(showStatusKey(show));
              const locationLine = [show.venue?.name, show.city ?? show.venue?.city, show.region ?? show.venue?.region]
                .filter(Boolean)
                .join(' · ') || 'Local a definir';
              const showValueVisible = deal.priceMode === 'INDIVIDUAL' || deal.shows.length === 1 || Boolean(show.resolvedValueCents);
              return (
                <article key={show.id} className="show-card">
                  <div className="show-card-head">
                    <div>
                      <h3>{show.artistName} · {show.title}</h3>
                      <div className="show-card-meta">
                        <span>
                          {formatShowTiming(show.commercialDate, show.clockTime, show.overnight, show.effectiveDate)}
                          {show.durationMinutes ? ` · ${show.durationMinutes} min` : ''}
                        </span>
                        <span>· {locationLine}</span>
                        {show.addressOverride && <span>· Endereço do show: {show.addressOverride}</span>}
                        {(show.contactNameOverride || show.contactPhoneOverride) && (
                          <span>
                            · Contato do show:{' '}
                            {[show.contactNameOverride, show.contactPhoneOverride].filter(Boolean).join(' · ')}
                          </span>
                        )}
                        {show.priorCommercialDate && (
                          <span>· Data anterior: {formatDateBr(show.priorCommercialDate)}</span>
                        )}
                      </div>
                    </div>
                    <div className="actions">
                      <span className={`pill ${sm.tone}`}>{sm.label}</span>
                      {show.overnight && <span className="pill night">D+1 · {formatDateBr(show.effectiveDate)}</span>}
                    </div>
                  </div>

                  {show.confirmed && show.phase === 'ACTIVE' && show.canAssignProduction &&
                    (show.productionMode === 'UNASSIGNED' || show.financeMode === 'UNASSIGNED') && (
                    <div className="h-alert-banner" role="status">
                      <strong>Responsabilidade pendente após confirmação:</strong>{' '}
                      {[
                        show.productionMode === 'UNASSIGNED' ? 'Produção a definir' : null,
                        show.financeMode === 'UNASSIGNED' ? 'Financeiro a definir' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      .{' '}
                      <Link href={`/producao/${show.id}`} prefetch={false} className="link">
                        Definir responsáveis ›
                      </Link>
                    </div>
                  )}

                  {show.belowMinimum && show.minimumFeeCents && (
                    <div className="h-alert-banner" role="status">
                      <strong>Valor abaixo do mínimo de referência:</strong> referência do artista é {formatMoney(show.minimumFeeCents)}.
                    </div>
                  )}

                  {show.unavailableDefinite && (
                    <div className="h-alert-banner danger" role="status">
                      <strong>Indisponibilidade ativa na data comercial:</strong> novas confirmações ficam bloqueadas enquanto o bloqueio estiver ativo.
                    </div>
                  )}
                  {!show.unavailableDefinite && show.unavailableLogisticsNotice && (
                    <div className="h-alert-banner" role="status">
                      <strong>Aviso informativo de logística (D+1):</strong> o artista possui indisponibilidade no dia civil seguinte. A data comercial permanece liberada para confirmação.
                    </div>
                  )}

                  {show.radar.length > 0 && (
                    <div className="h-alert-banner" role="status">
                      <strong>Radar de proximidade (não bloqueante):</strong>
                      {show.radar.map((r, idx) => (
                        <span key={idx}>
                          • {r.otherTitle} ({formatDateBr(r.otherCommercialDate)}
                          {r.otherClockTime ? ` às ${r.otherClockTime}` : ' · horário a definir'})
                          {r.otherConfirmed ? ' · confirmado' : ' · em negociação'}
                          {r.differentCity ? ' · cidade diferente' : ''}
                        </span>
                      ))}
                    </div>
                  )}

                  {(showValueVisible || show.canEditLocal || show.canOpenProduction) && (
                    <div className="show-card-foot">
                      <div>
                        {showValueVisible && (
                          <small className="muted">
                            {deal.shows.length > 1 && deal.priceMode === 'PACKAGE' ? 'Pactuado: ' : ''}
                            <strong style={{ color: 'var(--ink)' }}>{formatMoney(show.resolvedValueCents)}</strong>{' '}
                            ({compositionLabels[show.pricingComposition]})
                          </small>
                        )}
                      </div>
                      <div className="actions">
                        {show.confirmed && show.canOpenProduction && (
                          <Link href={`/producao/${show.id}`} prefetch={false} className="button small">
                            Abrir Produção ›
                          </Link>
                        )}
                        {show.canEditLocal && (
                          <>
                          {show.phase === 'ACTIVE' && (
                            <button type="button" className="button small" onClick={() => openSchedule(show)}>
                              Editar data e horário
                            </button>
                          )}
                          {show.phase === 'POSTPONED' && (
                            <button type="button" className="button small primary" onClick={() => openPhase(show, 'ACTIVE')}>
                              Remarcar
                            </button>
                          )}
                          {show.phase === 'EXPIRED' && (
                            <button type="button" className="button small primary" onClick={() => openPhase(show, 'ACTIVE')}>
                              Recuperar negociação
                            </button>
                          )}
                          <ContextMenu label="Mais ações" ariaLabel={`Mais ações de ${show.artistName}`}>
                            <button type="button" className="row-menu-item" onClick={() => openLocation(show)}>
                              Editar local
                            </button>
                            <button type="button" className="row-menu-item" onClick={() => openIdentity(show)}>
                              Editar evento
                            </button>
                            <button type="button" className="row-menu-item" onClick={() => openConditions(show)}>
                              Editar condições especiais
                            </button>
                            {show.phase === 'EXPIRED' && !show.confirmed && deal.canEditAgreement && (
                              <>
                                <hr className="row-menu-sep" />
                                <button type="button" className="row-menu-item" onClick={() => openSignalModal(true, show.id)}>
                                  Registrar fato tardio (sinal)
                                </button>
                                <button type="button" className="row-menu-item" onClick={() => openContractModal(true, show.id)}>
                                  Registrar fato tardio (contrato)
                                </button>
                              </>
                            )}
                            {(show.phase === 'ACTIVE' || show.phase === 'POSTPONED' || show.phase === 'EXPIRED') && (
                              <>
                                <hr className="row-menu-sep" />
                                {show.phase === 'ACTIVE' && (
                                  <button type="button" className="row-menu-item" onClick={() => openPhase(show, 'POSTPONED')}>
                                    Adiar apresentação
                                  </button>
                                )}
                                <button type="button" className="row-menu-item danger" onClick={() => openPhase(show, 'CANCELED')}>
                                  Cancelar apresentação
                                </button>
                              </>
                            )}
                          </ContextMenu>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </section>

          {/* 2 · Negociação e Valores */}
          {deal.fullDealVisible && (
            <section className="panel inset stack" aria-label="Negociação e valores">
              <div className="section-head">
                <div>
                  <h2>Negociação e valores</h2>
                  <small className="muted">
                    {deal.shows.length > 1
                      ? deal.priceMode === 'PACKAGE'
                        ? `Pacote · ${compositionLabels[deal.packageComposition]}`
                        : 'Valores individuais por apresentação'
                      : compositionLabels[deal.shows[0]?.pricingComposition ?? 'GLOBAL']}
                  </small>
                </div>
                {deal.canEditAgreement && (
                  <div className="actions">
                    <button type="button" className="button small" onClick={() => openNegotiation(false)}>
                      Editar negociação
                    </button>
                    {(canPartialPackage || canPartialSingle || canPacts) && (
                      <ContextMenu label="Mais opções" ariaLabel="Mais opções da negociação">
                        {(canPartialPackage || canPartialSingle) && (
                          <button
                            type="button"
                            className="row-menu-item"
                            onClick={() => openPartial(canPartialPackage ? null : deal.shows[0].id)}
                          >
                            Complementar composição
                          </button>
                        )}
                        {canPacts && (
                          <button type="button" className="row-menu-item" onClick={openPacts}>
                            Valores individuais pactuados
                          </button>
                        )}
                      </ContextMenu>
                    )}
                  </div>
                )}
              </div>

              <div className="r52-price-total">
                <span>{deal.shows.some(s => s.phase === 'CANCELED') ? 'Total original da negociação' : 'Total da negociação'}</span>
                <strong>{formatMoney(deal.totalCents)}</strong>
              </div>
              {deal.shows.some(s => s.phase === 'CANCELED') && (() => {
                const asPrices = (rows: ShowRow[]) => resolveScopedShowValues(rows.map(s => ({
                  pricingComposition: s.pricingComposition,
                  priceCents: s.priceCents === null ? null : BigInt(s.priceCents),
                  feeCents: s.feeCents === null ? null : BigInt(s.feeCents),
                  logisticsCents: s.logisticsCents === null ? null : BigInt(s.logisticsCents),
                })));
                const current = asPrices(deal.shows.filter(s => s.phase !== 'CANCELED'));
                const canceled = asPrices(deal.shows.filter(s => s.phase === 'CANCELED'));
                return <dl className="info-grid">
                  <div><dt>Valor das apresentações não canceladas</dt><dd>{formatMoney(current.total)}{!current.complete && current.knownSubtotal !== null ? ` · conhecido: ${formatMoney(current.knownSubtotal)}` : ''}</dd></div>
                  <div><dt>Valor original das canceladas</dt><dd>{formatMoney(canceled.total)}</dd></div>
                </dl>;
              })()}

              <dl className="info-grid">
                {deal.shows.length > 1 && deal.priceMode === 'PACKAGE' ? (
                  <>
                    {deal.packageFeeCents && <div><dt>Cachê do pacote</dt><dd>{formatMoney(deal.packageFeeCents)}</dd></div>}
                    {deal.packageLogisticsCents && <div><dt>Logística do pacote</dt><dd>{formatMoney(deal.packageLogisticsCents)}</dd></div>}
                  </>
                ) : deal.shows.length === 1 ? (
                  <>
                    {deal.shows[0].feeCents && <div><dt>Cachê</dt><dd>{formatMoney(deal.shows[0].feeCents)}</dd></div>}
                    {deal.shows[0].logisticsCents && <div><dt>Logística</dt><dd>{formatMoney(deal.shows[0].logisticsCents)}</dd></div>}
                  </>
                ) : (
                  deal.knownSubtotalCents && !deal.totalCents && (
                    <div><dt>Subtotal conhecido</dt><dd>{formatMoney(deal.knownSubtotalCents)}</dd></div>
                  )
                )}
              </dl>

              {deal.terms && (
                <div>
                  <h3>Condições comerciais</h3>
                  <p style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{deal.terms}</p>
                </div>
              )}
            </section>
          )}

          {/* 3 · Parcelas Combinadas */}
          {deal.fullDealVisible && (
            <section className="panel inset stack" aria-label="Parcelas combinadas">
              <div className="section-head">
                <div>
                  <h2>Parcelas combinadas</h2>
                  <small className="muted">Plano combinado com o contratante — não gera lançamentos de caixa ou recebimentos.</small>
                </div>
                {deal.canEditAgreement && (
                  <button type="button" className="button small" onClick={openInstallments}>
                    Editar parcelas
                  </button>
                )}
              </div>

              {deal.installmentSummary && deal.installments.length > 0 && (
                <>
                  <div className={`part-bar${deal.installmentSummary.overLimit ? ' over' : ''}`} aria-hidden="true">
                    <span style={{ width: `${instBarPct}%` }} />
                  </div>
                  <div className="actions" style={{ justifyContent: 'space-between' }}>
                    <small className="muted">
                      Total em parcelas: <strong>{formatMoney(deal.installmentSummary.sumCents)}</strong>
                      {deal.installmentSummary.unplannedCents !== null && (
                        <> · Saldo sem parcela: <strong>{formatMoney(deal.installmentSummary.unplannedCents)}</strong></>
                      )}
                    </small>
                    {deal.installmentSummary.overLimit && (
                      <span className="pill danger">
                        Excede total em {formatMoney(deal.installmentSummary.excessCents)}
                      </span>
                    )}
                  </div>
                </>
              )}

              {deal.installments.length > 0 ? (
                <div className="stack">
                  {deal.installments.map(inst => (
                    <div key={inst.id} className="setting-row">
                      <div>
                        <strong>Parcela {inst.position}</strong>
                        <small className="muted">
                          {inst.dueDate ? `Vencimento: ${formatDateBr(inst.dueDate)}` : 'Vencimento a definir'}
                        </small>
                      </div>
                      <div style={{ textAlign: 'end' }}>
                        <strong>{formatMoney(inst.amountCents)}</strong>
                        {inst.percentUnits !== null && (
                          <small className="muted" style={{ display: 'block' }}>
                            {formatPercentUnits(BigInt(inst.percentUnits))}%
                          </small>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">Nenhuma parcela combinada registrada ainda.</p>
              )}
            </section>
          )}

          {/* 4 · Condições Especiais */}
          <section className="panel inset stack" aria-label="Condições especiais por apresentação">
            <h2>Condições especiais</h2>
            {deal.shows.map(show => {
              const c = show.conditions;
              return (
                <div key={show.id} className="sub-card">
                  <div className="section-head">
                    <strong>{show.artistName}</strong>
                    <div className="actions">
                      {(c.riderTitle || c.riderText) && (
                        <button
                          type="button"
                          className="button small"
                          onClick={() => setModal({ kind: 'riderView', show, riderKind: 'tech' })}
                        >
                          Ver rider técnico
                        </button>
                      )}
                      {(c.hospitalityRiderTitle || c.hospitalityRiderText) && (
                        <button
                          type="button"
                          className="button small"
                          onClick={() => setModal({ kind: 'riderView', show, riderKind: 'hosp' })}
                        >
                          Ver rider de camarim
                        </button>
                      )}
                      {show.canEditLocal && (
                        <button type="button" className="button small" onClick={() => openConditions(show)}>
                          Editar condições
                        </button>
                      )}
                    </div>
                  </div>
                  <dl className="info-grid">
                    <div>
                      <dt>Rider técnico</dt>
                      <dd>
                        {c.riderTitle || (c.riderText ? 'Definido' : 'Não definido')}{' '}
                        {(c.riderTitle || c.riderText) && <span className="pill">{c.riderCustomized ? 'Personalizado' : 'Padrão do artista'}</span>}
                      </dd>
                    </div>
                    <div>
                      <dt>Rider de camarim</dt>
                      <dd>
                        {c.hospitalityRiderTitle || (c.hospitalityRiderText ? 'Definido' : 'Não definido')}{' '}
                        {(c.hospitalityRiderTitle || c.hospitalityRiderText) && (
                          <span className="pill">{c.hospitalityRiderCustomized ? 'Personalizado' : 'Padrão do artista'}</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Exclusividade</dt>
                      <dd>
                        {c.exclusivityActive
                          ? [c.exclusivityScope, c.exclusivityStart && `${formatDateBr(c.exclusivityStart)} a ${formatDateBr(c.exclusivityEnd)}`]
                              .filter(Boolean)
                              .join(' · ') || 'Ativa'
                          : 'Não prevista'}
                      </dd>
                    </div>
                    <div>
                      <dt>Passagem de som</dt>
                      <dd>
                        {c.soundcheckActive
                          ? [formatDateBr(c.soundcheckDate), c.soundcheckTime, c.soundcheckNote].filter(Boolean).join(' · ')
                          : 'Não prevista'}
                      </dd>
                    </div>
                    <div>
                      <dt>Ensaio</dt>
                      <dd>
                        {c.rehearsalActive
                          ? [formatDateBr(c.rehearsalDate), c.rehearsalTime, c.rehearsalNote].filter(Boolean).join(' · ')
                          : 'Não previsto'}
                      </dd>
                    </div>
                  </dl>
                </div>
              );
            })}
          </section>

          {/* 5 · Contratante */}
          <section className="panel inset stack" aria-label="Dados do contratante">
            <div className="section-head">
              <h2>Contratante</h2>
              {deal.canEditAgreement && aux.clients.length > 0 && (
                <button
                  type="button"
                  className="button small"
                  onClick={() => {
                    setNextClientId(deal.client.id ?? '');
                    setModalError('');
                    setDirty(false);
                    setModal({ kind: 'replaceClient' });
                  }}
                >
                  Substituir cliente
                </button>
              )}
            </div>
            <dl className="info-grid">
              <div><dt>Nome / razão social</dt><dd><strong>{deal.client.name}</strong></dd></div>
              {deal.client.phone && <div><dt>Telefone</dt><dd>{deal.client.phone}</dd></div>}
              {deal.client.email && <div><dt>E-mail</dt><dd>{deal.client.email}</dd></div>}
              {deal.client.documentNumber && (
                <div><dt>Documento</dt><dd>{[deal.client.documentType, deal.client.documentNumber].filter(Boolean).join(' · ')}</dd></div>
              )}
              {(deal.client.city || deal.client.street) && (
                <div>
                  <dt>Endereço</dt>
                  <dd>
                    {[deal.client.street, deal.client.addressNumber, deal.client.city, deal.client.region, deal.client.postalCode]
                      .filter(Boolean)
                      .join(', ')}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        </div>

        {/* Sidebar: Confirmação, Arquivos Privados e Histórico */}
        <aside className="deal-side" aria-label="Confirmação comercial e histórico">
          <section className="panel inset stack">
            <h2>Confirmação e documentos</h2>
            <p className="muted">
              <small>
                A confirmação comercial ocorre por sinal informado ou contrato assinado. Nenhum movimento de caixa ou recibo é criado nesta etapa.
              </small>
            </p>

            {deal.canEditAgreement && activeShows.length > 0 && (
              <div className="stack">
                <button type="button" className="button primary" onClick={() => openSignalModal(false)}>
                  Informar sinal
                </button>
                <button type="button" className="button" onClick={() => openContractModal(false)}>
                  Anexar contrato assinado
                </button>
              </div>
            )}

            {deal.canManageContract && (
              <div className="sub-card" style={{ padding: '11px 12px' }}>
                <div className="section-head">
                  <strong>Minuta de contrato (opcional)</strong>
                  {deal.contractSummary && deal.contractSummary.versionCount > 0 && (
                    <span className="pill">v{deal.contractSummary.latestVersion?.versionNumber}</span>
                  )}
                </div>
                <small className="muted">
                  Prepare uma minuta em PDF com os dados desta negociação. A emissão de um documento não confirma o show.
                </small>
                <div className="actions">
                  <Link href={`/comercial/${deal.id}/contrato`} prefetch={false} className="button small">
                    {deal.contractSummary?.hasDraft || (deal.contractSummary?.versionCount ?? 0) > 0
                      ? 'Continuar contrato'
                      : 'Gerar contrato'}
                  </Link>
                  {deal.contractSummary?.latestVersion && (
                    <a
                      href={`/api/foundation/documents/${deal.contractSummary.latestVersion.document.id}`}
                      className="button small"
                    >
                      Baixar PDF v{deal.contractSummary.latestVersion.versionNumber}
                    </a>
                  )}
                </div>
              </div>
            )}

            {deal.shows.some(s => s.confirmed) && (
              <div className="sub-card" style={{ padding: '10px 12px' }}>
                <div className="section-head">
                  <strong>Acompanhamento de comissões</strong>
                  <Link href="/relatorios?tab=commissions" prefetch={false} className="button small quiet">
                    Minhas comissões ›
                  </Link>
                </div>
                <small className="muted">
                  Consulte comissões previstas, devidas e pagas no seu extrato próprio em Relatórios.
                </small>
              </div>
            )}

            {deal.evidences.length > 0 ? (
              <div className="stack">
                {deal.evidences.map(ev => (
                  <article key={ev.id} className="evidence-card">
                    <div className="show-row-top">
                      <strong>
                        {ev.type === 'SIGNAL' ? 'Sinal informado' : 'Contrato assinado'}
                        {ev.historical ? ' (fato tardio)' : ''}
                      </strong>
                      <span className="pill confirmed">
                        {ev.restrictedScope
                          ? 'Confirmado'
                          : ev.type === 'SIGNAL'
                            ? formatMoney(ev.amountCents)
                            : 'Assinado'}
                      </span>
                    </div>
                    {ev.type === 'SIGNAL' && ev.paidAt && (
                      <small className="muted">
                        Data do sinal: {formatDateBr(ev.paidAt)}
                        {ev.checkStatus ? ` · ${checkStatusLabels[ev.checkStatus]}` : ''}
                      </small>
                    )}
                    {!ev.restrictedScope && ev.clientNameAtRecord && (
                      <small className="muted">
                        Cliente no registro: <strong>{ev.clientNameAtRecord}</strong>
                      </small>
                    )}
                    <small className="muted">
                      Abrangência: {ev.showIds.map(id => showNameById.get(id) ?? 'Apresentação').join(' · ')}
                    </small>
                    {!ev.restrictedScope && ev.note && <small>{ev.note}</small>}
                    {!ev.restrictedScope && ev.document && (
                      <div className="actions" style={{ marginTop: 4 }}>
                        <a
                          className="button small"
                          href={`/api/foundation/documents/${ev.document.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Baixar {ev.document.originalName} ({formatFileSize(ev.document.byteSize)})
                        </a>
                      </div>
                    )}
                    {ev.restrictedScope && (
                      <small className="muted">Documento e valores globais do pacote permanecem restritos ao escopo integral.</small>
                    )}
                    {ev.canExtend && (
                      <button
                        type="button"
                        className="button small"
                        onClick={() => openExtendSignal(ev.id)}
                      >
                        Utilizar sinal em outra apresentação
                      </button>
                    )}
                    <small className="muted">
                      {ev.recordedByName
                        ? `Registrado por ${ev.recordedByName} em ${formatTimestampBr(ev.recordedAt)}`
                        : `Registrado em ${formatTimestampBr(ev.recordedAt)}`}
                    </small>
                  </article>
                ))}
              </div>
            ) : (
              <p className="muted"><small>Nenhum sinal ou contrato registrado ainda.</small></p>
            )}
          </section>

          <section className="panel inset stack">
            <h2>Histórico de revisões</h2>
            {deal.revisions.length > 0 ? (
              <div className="stack">
                {deal.revisions.map(rev => (
                  <div key={rev.id} className="rev-item">
                    <strong>{rev.version > 0 ? `v${rev.version} · ` : 'Automático · '}{rev.summary}</strong>
                    <small className="muted">{rev.actorName} · {formatTimestampBr(rev.at)}</small>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted"><small>Nenhuma revisão registrada.</small></p>
            )}
          </section>
        </aside>
      </div>

      {/* ================== MODALS ================== */}

      {/* Schedule Modal */}
      <ModalDialog
        open={modal?.kind === 'schedule'}
        onClose={() => setModal(null)}
        title="Editar data e horário"
        subtitle={modal?.kind === 'schedule' ? modal.show.artistName : undefined}
        editable
        dirty={dirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-schedule" className="button primary" disabled={busy}>
              {busy ? 'Salvando…' : 'Salvar agenda'}
            </button>
          </>
        }
      >
        <form id="m-schedule" className="form-body" onSubmit={submitSchedule} onChange={() => setDirty(true)}>
          <div className="fields grid">
            <DatePickerInput
              label="Data comercial"
              value={fDate}
              onChange={nextIso => { setFDate(nextIso); setDirty(true); }}
            />
            <label>
              Horário (deixe vazio para a definir)
              <input
                type="text"
                inputMode="numeric"
                value={fTime}
                placeholder="Ex.: 22:00 ou 01:30"
                onChange={e => setFTime(e.target.value)}
                onBlur={e => {
                  const n = normalizeSmartTime(e.target.value);
                  setFTime(n);
                  if (!n) setFOvernight(false);
                }}
              />
            </label>
            <label>
              Duração (minutos)
              <input
                type="text"
                inputMode="numeric"
                value={fDuration}
                onChange={e => setFDuration(e.target.value.replace(/\D/g, ''))}
              />
            </label>
            {!isMadrugadaClock(fTime) && !fOvernight && (
              <div style={{ alignSelf: 'end' }}>
                <label className="check-inline">
                  <input
                    type="checkbox"
                    checked={fOvernight}
                    disabled={!fDate || !fTime.trim()}
                    onChange={e => setFOvernight(e.target.checked)}
                  />
                  Madrugada seguinte (D+1)
                </label>
              </div>
            )}
          </div>
          {(isMadrugadaClock(fTime) || fOvernight) && (
            <div className={fOvernight ? 'r52-night' : 'r52-night night-relevant'} role="status">
              <label className="check-inline">
                <input
                  type="checkbox"
                  checked={fOvernight}
                  disabled={!fDate || !fTime.trim()}
                  onChange={e => setFOvernight(e.target.checked)}
                />
                <span>
                  <strong>Madrugada seguinte (D+1)</strong>
                  {!fOvernight && fDate
                    ? ` · Horário de madrugada (${normalizeSmartTime(fTime)}). Marque se acontecer em ${formatDateBr(addCivilDays(fDate, 1))}.`
                    : null}
                </span>
              </label>
              {fOvernight && fDate && fTime && (
                <p style={{ margin: '6px 0 0' }}>
                  Data efetiva da madrugada seguinte: <strong>{formatDateBr(addCivilDays(fDate, 1))}</strong> às{' '}
                  <strong>{normalizeSmartTime(fTime)}</strong>.
                </p>
              )}
            </div>
          )}
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Location Modal */}
      <ModalDialog
        open={modal?.kind === 'location'}
        onClose={() => setModal(null)}
        title="Editar local"
        subtitle={modal?.kind === 'location' ? modal.show.artistName : undefined}
        editable
        dirty={dirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-location" className="button primary" disabled={busy}>
              {busy ? 'Salvando…' : 'Salvar local'}
            </button>
          </>
        }
      >
        <form id="m-location" className="form-body" onSubmit={submitLocation} onChange={() => setDirty(true)}>
          <label>
            Local cadastrado
            <select
              value={fVenueId}
              onChange={e => {
                const vId = e.target.value;
                setFVenueId(vId);
                const v = aux.venues.find(x => x.id === vId);
                if (v) {
                  setFCity(v.city ?? '');
                  setFRegion(v.region ?? '');
                  setFCountry(v.country ?? 'Brasil');
                }
              }}
            >
              <option value="">Sem local cadastrado / a definir</option>
              {aux.venues.map(v => <option key={v.id} value={v.id}>{v.name}{v.city ? ` · ${v.city}` : ''}</option>)}
            </select>
          </label>
          <AddressFields
            compactLocationOnly
            regionLabel="Estado / região"
            value={{ country: fCountry, region: fRegion, city: fCity }}
            onChange={next => {
              setFCountry(next.country);
              setFRegion(next.region);
              setFCity(next.city);
              setDirty(true);
            }}
          />
          <details className="field-group" open={Boolean(fContactNameOverride || fContactPhoneOverride || fAddressOverride)}>
            <summary>Contato e endereço específicos desta apresentação (opcional)</summary>
            <p className="muted" style={{ margin: '0 0 8px' }}>
              Estes dados valem apenas para esta apresentação e não alteram o cadastro compartilhado do local.
            </p>
            <div className="fields grid">
              <label>
                Contato local desta apresentação
                <input
                  type="text"
                  value={fContactNameOverride}
                  onChange={e => setFContactNameOverride(e.target.value)}
                  placeholder="Ex.: Produtor do festival neste dia"
                  maxLength={160}
                />
              </label>
              <label>
                Telefone do contato desta apresentação
                <input
                  type="tel"
                  value={fContactPhoneOverride}
                  onChange={e => setFContactPhoneOverride(e.target.value)}
                  placeholder="(11) 99999-0000"
                  maxLength={60}
                />
              </label>
            </div>
            <label>
              Endereço ou setor específico desta apresentação
              <input
                type="text"
                value={fAddressOverride}
                onChange={e => setFAddressOverride(e.target.value)}
                placeholder="Ex.: Palco Principal — Portão B"
                maxLength={240}
              />
            </label>
          </details>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Identity Modal */}
      <ModalDialog
        open={modal?.kind === 'identity'}
        onClose={() => setModal(null)}
        title="Editar nome do evento"
        editable
        dirty={dirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-identity" className="button primary" disabled={busy}>Salvar</button>
          </>
        }
      >
        <form id="m-identity" className="form-body" onSubmit={submitIdentity} onChange={() => setDirty(true)}>
          <label>
            Nome do evento *
            <input type="text" value={fTitle} required maxLength={160} onChange={e => setFTitle(e.target.value)} />
          </label>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Phase Transition Modal (Postpone / Reschedule / Recover / Cancel) */}
      <ModalDialog
        open={modal?.kind === 'phase'}
        onClose={() => setModal(null)}
        title={
          modal?.kind === 'phase'
            ? modal.target === 'POSTPONED'
              ? 'Adiar apresentação'
              : modal.target === 'CANCELED'
                ? 'Cancelar apresentação'
                : 'Remarcar / recuperar apresentação'
            : ''
        }
        subtitle={modal?.kind === 'phase' ? `${modal.show.artistName} · ${modal.show.title}` : undefined}
        editable
        dirty={dirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button
              type="submit"
              form="m-phase"
              className={modal?.kind === 'phase' && modal.target === 'CANCELED' ? 'button danger' : 'button primary'}
              disabled={busy}
            >
              {busy ? 'Salvando…' : 'Confirmar alteração'}
            </button>
          </>
        }
      >
        {modal?.kind === 'phase' && (
          <form id="m-phase" className="form-body" onSubmit={submitPhase} onChange={() => setDirty(true)}>
            {modal.target === 'POSTPONED' && (
              <label className="check-inline">
                <input type="checkbox" checked={fRetainPriorDate} onChange={e => setFRetainPriorDate(e.target.checked)} />
                Guardar data anterior como referência histórica
              </label>
            )}
            {modal.target === 'ACTIVE' && (
              <>
                <div className="fields grid">
                  <DatePickerInput
                    label="Nova data comercial"
                    value={fDate}
                    onChange={nextIso => { setFDate(nextIso); setDirty(true); }}
                  />
                  <label>
                    Novo horário
                    <input
                      type="text"
                      inputMode="numeric"
                      value={fTime}
                      onChange={e => setFTime(e.target.value)}
                      onBlur={e => setFTime(normalizeSmartTime(e.target.value))}
                    />
                  </label>
                  {!isMadrugadaClock(fTime) && !fOvernight && (
                    <label className="check-inline">
                      <input type="checkbox" checked={fOvernight} disabled={!fDate || !fTime.trim()} onChange={e => setFOvernight(e.target.checked)} />
                      Madrugada seguinte (D+1)
                    </label>
                  )}
                </div>
                {(isMadrugadaClock(fTime) || fOvernight) && (
                  <div className={fOvernight ? 'r52-night' : 'r52-night night-relevant'} role="status">
                    <label className="check-inline">
                      <input type="checkbox" checked={fOvernight} disabled={!fDate || !fTime.trim()} onChange={e => setFOvernight(e.target.checked)} />
                      <span>
                        <strong>Madrugada seguinte (D+1)</strong>
                        {!fOvernight && fDate ? ` · Horário de madrugada (${normalizeSmartTime(fTime)}). Marque se acontecer em ${formatDateBr(addCivilDays(fDate, 1))}.` : ''}
                      </span>
                    </label>
                  </div>
                )}
              </>
            )}
            <label>
              Motivo / observação (opcional)
              <textarea value={fNote} maxLength={400} rows={3} onChange={e => setFNote(e.target.value)} />
            </label>
            {modal.target === 'CANCELED' && (
              <p className="muted"><small>O cancelamento preserva este histórico, as evidências registradas e as demais apresentações irmãs do acordo.</small></p>
            )}
            {modalError && <p className="notice error" role="alert">{modalError}</p>}
          </form>
        )}
      </ModalDialog>

      {/* Include Show Modal */}
      <ModalDialog
        open={modal?.kind === 'includeShow'}
        onClose={() => setModal(null)}
        title="Incluir apresentação no acordo"
        editable
        dirty={dirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-include" className="button primary" disabled={busy}>Incluir</button>
          </>
        }
      >
        <form id="m-include" className="form-body" onSubmit={submitIncludeShow} onChange={() => setDirty(true)}>
          <label>
            Artista *
            <select value={incArtistId} required onChange={e => setIncArtistId(e.target.value)}>
              <option value="">Selecione o artista</option>
              {aux.artists.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label>
            Nome do evento *
            <input type="text" value={incTitle} required maxLength={160} onChange={e => setIncTitle(e.target.value)} />
          </label>
          <div className="fields grid">
            <DatePickerInput
              label="Data comercial"
              value={incDate}
              onChange={nextIso => { setIncDate(nextIso); setDirty(true); }}
            />
            <label>
              Horário
              <input type="text" inputMode="numeric" value={incTime} onChange={e => setIncTime(e.target.value)} onBlur={e => setIncTime(normalizeSmartTime(e.target.value))} />
            </label>
            {!isMadrugadaClock(incTime) && !incOvernight && (
              <label className="check-inline">
                <input type="checkbox" checked={incOvernight} disabled={!incDate || !incTime.trim()} onChange={e => setIncOvernight(e.target.checked)} />
                Madrugada seguinte (D+1)
              </label>
            )}
          </div>
          {(isMadrugadaClock(incTime) || incOvernight) && (
            <div className={incOvernight ? 'r52-night' : 'r52-night night-relevant'} role="status">
              <label className="check-inline">
                <input type="checkbox" checked={incOvernight} disabled={!incDate || !incTime.trim()} onChange={e => setIncOvernight(e.target.checked)} />
                <span>
                  <strong>Madrugada seguinte (D+1)</strong>
                  {!incOvernight && incDate ? ` · Horário de madrugada (${normalizeSmartTime(incTime)}).` : ''}
                </span>
              </label>
            </div>
          )}
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Negotiation Edit Modal (with HARM-H01 delta notice!) */}
      <ModalDialog
        open={modal?.kind === 'negotiation'}
        onClose={() => setModal(null)}
        title="Editar negociação"
        subtitle="Altere a composição, os valores e os termos preservando o histórico de revisões."
        editable
        dirty={dirty}
        wide
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-neg" className="button primary" disabled={busy}>
              {busy ? 'Salvando…' : 'Salvar negociação'}
            </button>
          </>
        }
      >
        <form id="m-neg" className="form-body" onSubmit={submitNegotiation}>
          {deal.shows.length > 1 && (
            <div className="actions">
              <label className="quote-choice" style={{ flex: '1 1 200px' }}>
                <input type="radio" name="negMode" checked={negPriceMode === 'PACKAGE'} onChange={() => { setNegPriceMode('PACKAGE'); setDirty(true); }} />
                <span>Valor em pacote</span>
              </label>
              <label className="quote-choice" style={{ flex: '1 1 200px' }}>
                <input type="radio" name="negMode" checked={negPriceMode === 'INDIVIDUAL'} onChange={() => { setNegPriceMode('INDIVIDUAL'); setDirty(true); }} />
                <span>Valor individual por artista</span>
              </label>
            </div>
          )}

          {deal.shows.length > 1 && negPriceMode === 'PACKAGE' ? (
            <div className="stack">
              <div className="quote-grid">
                {compositionOptions.map(opt => (
                  <label key={opt.value} className="quote-choice">
                    <input type="radio" name="negPkgComp" checked={negPkgComp === opt.value} onChange={() => { setNegPkgComp(opt.value); setDirty(true); }} />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
              <div className="fields grid">
                {negPkgComp === 'GLOBAL' && (
                  <label>
                    Valor total do pacote (R$)
                    <input type="text" inputMode="decimal" value={negPkgTotal} onChange={e => { setNegPkgTotal(e.target.value); setDirty(true); }} />
                  </label>
                )}
                {negPkgComp !== 'GLOBAL' && (
                  <label>
                    Cachê do pacote (R$)
                    <input type="text" inputMode="decimal" value={negPkgFee} onChange={e => { setNegPkgFee(e.target.value); setDirty(true); }} />
                  </label>
                )}
                {negPkgComp === 'BREAKDOWN' && (
                  <label>
                    Logística do pacote (R$)
                    <input type="text" inputMode="decimal" value={negPkgLog} onChange={e => { setNegPkgLog(e.target.value); setDirty(true); }} />
                  </label>
                )}
              </div>
            </div>
          ) : (
            <div className="stack">
              {deal.shows.map(s => {
                const q = negQuotes[s.id] ?? { composition: 'GLOBAL' as CompositionValue, price: '', fee: '', logistics: '' };
                const patchQuote = (p: Partial<typeof q>) => {
                  setNegQuotes(prev => ({ ...prev, [s.id]: { ...q, ...p } }));
                  setDirty(true);
                };
                return (
                  <div key={s.id} className="sub-card">
                    <strong>{s.artistName}</strong>
                    <div className="quote-grid">
                      {compositionOptions.map(opt => (
                        <label key={opt.value} className="quote-choice">
                          <input type="radio" name={`neg-c-${s.id}`} checked={q.composition === opt.value} onChange={() => patchQuote({ composition: opt.value })} />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                    <div className="fields grid">
                      {q.composition === 'GLOBAL' && (
                        <label>
                          Valor total (R$)
                          <input type="text" inputMode="decimal" value={q.price} onChange={e => patchQuote({ price: e.target.value })} />
                        </label>
                      )}
                      {q.composition !== 'GLOBAL' && (
                        <label>
                          Cachê (R$)
                          <input type="text" inputMode="decimal" value={q.fee} onChange={e => patchQuote({ fee: e.target.value })} />
                        </label>
                      )}
                      {q.composition === 'BREAKDOWN' && (
                        <label>
                          Logística (R$)
                          <input type="text" inputMode="decimal" value={q.logistics} onChange={e => patchQuote({ logistics: e.target.value })} />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="r52-price-total">
            <span>Novo total da negociação</span>
            <strong>{formatMoney(negDraftTotal)}</strong>
          </div>

          {/* HARM-H01 contextual installment delta alert */}
          {harmH01Delta && (
            <div className={`h-alert-banner${harmH01Delta.overLimit ? ' danger' : ''}`} role="status">
              <strong>
                Atenção às parcelas combinadas ({formatMoney(harmH01Delta.sum)}):
              </strong>
              <span>
                {harmH01Delta.overLimit
                  ? `Com o novo valor, as parcelas atuais ultrapassam o total em ${formatMoney(harmH01Delta.excess)}. Elas não serão alteradas silenciosamente.`
                  : harmH01Delta.unplanned !== null && harmH01Delta.unplanned > 0n
                    ? `Com o novo valor, restará saldo de ${formatMoney(harmH01Delta.unplanned)} ainda não distribuído em parcelas.`
                    : 'As parcelas atuais permanecem preservadas até que você decida revisá-las.'}
              </span>
              <label className="check-inline">
                <input
                  type="checkbox"
                  checked={negIncludeInst}
                  onChange={e => { setNegIncludeInst(e.target.checked); setDirty(true); }}
                />
                Revisar parcelas nesta edição
              </label>
            </div>
          )}

          {negIncludeInst && (
            <div className="sub-card">
              <div className="section-head">
                <strong>Revisão de parcelas nesta edição</strong>
                <button
                  type="button"
                  className="button small"
                  onClick={() => {
                    setInstDraft(prev => [...prev, { key: `ni-${Date.now()}`, source: 'amount', amount: '', percent: '', dueDate: '' }]);
                    setDirty(true);
                  }}
                >
                  + Parcela
                </button>
              </div>
              {instDraft.map((row, idx) => (
                <div key={row.key} className="inst-row">
                  <span className="inst-num">Parcela {idx + 1}</span>
                  <label>Valor (R$)<input type="text" inputMode="decimal" value={row.amount} onChange={e => updateInstRowAmount(row.key, e.target.value)} /></label>
                  <label>Percentual (%)<input type="text" inputMode="decimal" value={row.percent} onChange={e => updateInstRowPercent(row.key, e.target.value)} /></label>
                  <DatePickerInput
                    label="Vencimento"
                    value={row.dueDate}
                    onChange={nextIso => { setInstDraft(prev => prev.map(r => (r.key === row.key ? { ...r, dueDate: nextIso } : r))); setDirty(true); }}
                  />
                  <button type="button" className="button small danger" onClick={() => { setInstDraft(prev => prev.filter(r => r.key !== row.key)); setDirty(true); }}>Remover</button>
                </div>
              ))}
              {instModalPreview.error && <p className="notice error" role="alert">{instModalPreview.error}</p>}
            </div>
          )}

          <label>
            Condições comerciais / observações
            <textarea value={negTerms} maxLength={4000} rows={3} onChange={e => { setNegTerms(e.target.value); setDirty(true); }} />
          </label>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Partial Composition Modal */}
      <ModalDialog
        open={modal?.kind === 'partial'}
        onClose={() => setModal(null)}
        title="Complementar composição conhecida"
        subtitle="Detalhe cachê e/ou logística conhecidos sem alterar o valor total combinado."
        editable
        dirty={dirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-partial" className="button primary" disabled={busy}>Salvar composição</button>
          </>
        }
      >
        <form id="m-partial" className="form-body" onSubmit={submitPartial} onChange={() => setDirty(true)}>
          <div className="fields grid">
            <label>Cachê conhecido (R$)<input type="text" inputMode="decimal" value={partFee} onChange={e => setPartFee(e.target.value)} /></label>
            <label>Logística conhecida (R$)<input type="text" inputMode="decimal" value={partLog} onChange={e => setPartLog(e.target.value)} /></label>
          </div>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Pacts Modal (Package explicit individual values) */}
      <ModalDialog
        open={modal?.kind === 'pacts'}
        onClose={() => setModal(null)}
        title="Valores individuais pactuados"
        subtitle="Informe valores explicitamente combinados por artista sem criar rateio automático."
        editable
        dirty={dirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-pacts" className="button primary" disabled={busy}>Salvar pactos</button>
          </>
        }
      >
        <form id="m-pacts" className="form-body" onSubmit={submitPacts} onChange={() => setDirty(true)}>
          {deal.shows.map(s => (
            <label key={s.id}>
              {s.artistName} (R$)
              <input
                type="text"
                inputMode="decimal"
                value={pactValues[s.id] ?? ''}
                onChange={e => setPactValues(prev => ({ ...prev, [s.id]: e.target.value }))}
              />
            </label>
          ))}
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Installments Modal (HARM-C02) */}
      <ModalDialog
        open={modal?.kind === 'installments'}
        onClose={() => setModal(null)}
        title="Editar parcelas combinadas"
        subtitle={`Total atual do acordo: ${formatMoney(effectiveInstallmentTotal)}`}
        editable
        dirty={dirty}
        wide
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-inst" className="button primary" disabled={busy}>
              {busy ? 'Salvando…' : 'Salvar parcelas'}
            </button>
          </>
        }
      >
        <form id="m-inst" className="form-body" onSubmit={submitInstallments}>
          {canInlineScalarTotal ? (
            <label>
              Ajustar total comercial junto com as parcelas (opcional, R$)
              <input
                type="text"
                inputMode="decimal"
                value={jointScalar}
                placeholder={`Manter ${formatMoney(deal.totalCents)}`}
                onChange={e => { setJointScalar(e.target.value); setDirty(true); }}
              />
            </label>
          ) : (
            <div className="h-alert-banner">
              <span>
                Este acordo usa composição detalhada ou valores individuais por artista. Para alterar o valor junto com as parcelas sem perder a composição, transfira este rascunho para a edição completa da negociação.
              </span>
              <div>
                <button
                  type="button"
                  className="button small"
                  onClick={() => openNegotiation(true)}
                >
                  Ajustar valor na edição da negociação (preservar parcelas)
                </button>
              </div>
            </div>
          )}

          <div className="section-head">
            <strong>Parcelas ({instDraft.length})</strong>
            <button
              type="button"
              className="button small"
              onClick={() => {
                setInstDraft(prev => [...prev, { key: `row-${Date.now()}`, source: 'amount', amount: '', percent: '', dueDate: '' }]);
                setDirty(true);
              }}
            >
              + Adicionar parcela
            </button>
          </div>

          {instDraft.map((row, idx) => (
            <div key={row.key} className="inst-row">
              <span className="inst-num">Parcela {idx + 1}</span>
              <label>Valor (R$)<input type="text" inputMode="decimal" value={row.amount} onChange={e => updateInstRowAmount(row.key, e.target.value)} /></label>
              <label>Percentual (%)<input type="text" inputMode="decimal" value={row.percent} onChange={e => updateInstRowPercent(row.key, e.target.value)} /></label>
              <DatePickerInput
                label="Vencimento"
                value={row.dueDate}
                onChange={nextIso => {
                  setInstDraft(prev => prev.map(r => (r.key === row.key ? { ...r, dueDate: nextIso } : r)));
                  setDirty(true);
                }}
              />
              <button type="button" className="button small danger" onClick={() => { setInstDraft(prev => prev.filter(r => r.key !== row.key)); setDirty(true); }}>Remover</button>
            </div>
          ))}

          {instModalPreview.plan && (
            <small className="muted">
              Soma das parcelas: <strong>{formatMoney(instModalPreview.plan.sum)}</strong>
              {instModalPreview.plan.unplanned !== null && (
                <> · Saldo restante: <strong>{formatMoney(instModalPreview.plan.unplanned)}</strong></>
              )}
            </small>
          )}
          {(instModalPreview.error || modalError) && (
            <p className="notice error" role="alert">{modalError || instModalPreview.error}</p>
          )}
        </form>
      </ModalDialog>

      {/* Conditions Modal */}
      <ModalDialog
        open={modal?.kind === 'conditions'}
        onClose={() => setModal(null)}
        title="Editar condições especiais"
        subtitle={modal?.kind === 'conditions' ? modal.show.artistName : undefined}
        editable
        dirty={dirty}
        wide
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-cond" className="button primary" disabled={busy}>Salvar condições</button>
          </>
        }
      >
        <form id="m-cond" className="form-body" onSubmit={submitConditions} onChange={() => setDirty(true)}>
          <div className="stack">
            <div className="section-head">
              <strong>Rider técnico</strong>
              <div className="actions">
                {(cRiderTitle.trim() || cRiderText.trim()) && (
                  <button
                    type="button"
                    className="button small quiet"
                    onClick={() => {
                      setCRiderTitle('');
                      setCRiderText('');
                      setCRiderTouched(true);
                      setDirty(true);
                    }}
                  >
                    Sem rider técnico neste show
                  </button>
                )}
                {modal?.kind === 'conditions' &&
                  (modal.show.artistDefaults?.riderTitle || modal.show.artistDefaults?.riderText) &&
                  (cRiderTitle !== (modal.show.artistDefaults?.riderTitle ?? '') ||
                    cRiderText !== (modal.show.artistDefaults?.riderText ?? '')) && (
                    <button
                      type="button"
                      className="button small quiet"
                      onClick={() => {
                        setCRiderTitle(modal.show.artistDefaults?.riderTitle ?? '');
                        setCRiderText(modal.show.artistDefaults?.riderText ?? '');
                        setCRiderTouched(false);
                        setDirty(true);
                      }}
                    >
                      Restaurar padrão do artista
                    </button>
                  )}
              </div>
            </div>
            <label>Título do rider técnico<input type="text" value={cRiderTitle} maxLength={160} placeholder="Sem rider técnico neste show" onChange={e => { setCRiderTitle(e.target.value); setCRiderTouched(true); }} /></label>
            <label>Conteúdo do rider técnico<textarea value={cRiderText} rows={4} maxLength={4000} onChange={e => { setCRiderText(e.target.value); setCRiderTouched(true); }} /></label>
          </div>
          <div className="separated stack">
            <div className="section-head">
              <strong>Rider de camarim</strong>
              <div className="actions">
                {(cHospTitle.trim() || cHospText.trim()) && (
                  <button
                    type="button"
                    className="button small quiet"
                    onClick={() => {
                      setCHospTitle('');
                      setCHospText('');
                      setCHospTouched(true);
                      setDirty(true);
                    }}
                  >
                    Sem rider de camarim neste show
                  </button>
                )}
                {modal?.kind === 'conditions' &&
                  (modal.show.artistDefaults?.hospitalityRiderTitle || modal.show.artistDefaults?.hospitalityRiderText) &&
                  (cHospTitle !== (modal.show.artistDefaults?.hospitalityRiderTitle ?? '') ||
                    cHospText !== (modal.show.artistDefaults?.hospitalityRiderText ?? '')) && (
                    <button
                      type="button"
                      className="button small quiet"
                      onClick={() => {
                        setCHospTitle(modal.show.artistDefaults?.hospitalityRiderTitle ?? '');
                        setCHospText(modal.show.artistDefaults?.hospitalityRiderText ?? '');
                        setCHospTouched(false);
                        setDirty(true);
                      }}
                    >
                      Restaurar padrão do artista
                    </button>
                  )}
              </div>
            </div>
            <label>Título do rider de camarim<input type="text" value={cHospTitle} maxLength={160} placeholder="Sem rider de camarim neste show" onChange={e => { setCHospTitle(e.target.value); setCHospTouched(true); }} /></label>
            <label>Conteúdo do rider de camarim<textarea value={cHospText} rows={4} maxLength={4000} placeholder="Hospitalidade, alimentação, bebidas e estrutura de camarim." onChange={e => { setCHospText(e.target.value); setCHospTouched(true); }} /></label>
          </div>
          <label className="check-inline"><input type="checkbox" checked={cExclActive} onChange={e => setCExclActive(e.target.checked)} />Exclusividade</label>
          {cExclActive && (
            <div className="fields grid">
              <label>Abrangência<input type="text" value={cExclScope} maxLength={160} onChange={e => setCExclScope(e.target.value)} /></label>
              <DatePickerInput label="Início" value={cExclStart} onChange={nextIso => { setCExclStart(nextIso); setDirty(true); }} />
              <DatePickerInput label="Fim" value={cExclEnd} onChange={nextIso => { setCExclEnd(nextIso); setDirty(true); }} />
              <label>Nota<input type="text" value={cExclNote} maxLength={1000} onChange={e => setCExclNote(e.target.value)} /></label>
            </div>
          )}
          <label className="check-inline"><input type="checkbox" checked={cSoundActive} onChange={e => setCSoundActive(e.target.checked)} />Passagem de som</label>
          {cSoundActive && (
            <div className="fields grid">
              <DatePickerInput label="Data" value={cSoundDate} onChange={nextIso => { setCSoundDate(nextIso); setDirty(true); }} />
              <label>Horário<input type="text" inputMode="numeric" value={cSoundTime} onChange={e => setCSoundTime(e.target.value)} onBlur={e => setCSoundTime(normalizeSmartTime(e.target.value))} /></label>
              <label>Nota<input type="text" value={cSoundNote} maxLength={1000} onChange={e => setCSoundNote(e.target.value)} /></label>
            </div>
          )}
          <label className="check-inline"><input type="checkbox" checked={cRehActive} onChange={e => setCRehActive(e.target.checked)} />Ensaio</label>
          {cRehActive && (
            <div className="fields grid">
              <DatePickerInput label="Data" value={cRehDate} onChange={nextIso => { setCRehDate(nextIso); setDirty(true); }} />
              <label>Horário<input type="text" inputMode="numeric" value={cRehTime} onChange={e => setCRehTime(e.target.value)} onBlur={e => setCRehTime(normalizeSmartTime(e.target.value))} /></label>
              <label>Nota<input type="text" value={cRehNote} maxLength={1000} onChange={e => setCRehNote(e.target.value)} /></label>
            </div>
          )}
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Read-only Rider Modal (Técnico ou Camarim) */}
      <ModalDialog
        open={modal?.kind === 'riderView'}
        onClose={() => setModal(null)}
        title={
          modal?.kind === 'riderView'
            ? `${modal.riderKind === 'hosp' ? 'Rider de camarim' : 'Rider técnico'} · ${modal.show.artistName}`
            : ''
        }
        subtitle={
          modal?.kind === 'riderView'
            ? (modal.riderKind === 'hosp' ? modal.show.conditions.hospitalityRiderTitle : modal.show.conditions.riderTitle) ?? undefined
            : undefined
        }
        editable={false}
        footer={<button type="button" className="button" onClick={() => setModal(null)}>Fechar</button>}
      >
        {modal?.kind === 'riderView' && (
          <pre className="rider-pre">
            {modal.riderKind === 'hosp'
              ? modal.show.conditions.hospitalityRiderText || 'Sem texto de rider de camarim cadastrado.'
              : modal.show.conditions.riderText || 'Sem texto de rider técnico cadastrado.'}
          </pre>
        )}
      </ModalDialog>

      {/* Replace Client Modal (S86/S87) */}
      <ModalDialog
        open={modal?.kind === 'replaceClient'}
        onClose={() => setModal(null)}
        title="Substituir cliente do acordo"
        subtitle="Preserva o identificador da negociação e o cliente registrado em sinais e contratos anteriores."
        editable
        dirty={dirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-client" className="button primary" disabled={busy}>Substituir cliente</button>
          </>
        }
      >
        <form id="m-client" className="form-body" onSubmit={submitReplaceClient} onChange={() => setDirty(true)}>
          <label>
            Novo cliente contratante *
            <select value={nextClientId} required onChange={e => setNextClientId(e.target.value)}>
              {aux.clients.map(c => <option key={c.id} value={c.id}>{c.name}{c.city ? ` · ${c.city}` : ''}</option>)}
            </select>
          </label>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Confirm by Signal Modal (PAR-H04 / PAR-C01 / S27 fato tardio) */}
      <ModalDialog
        open={modal?.kind === 'signal'}
        onClose={() => setModal(null)}
        title={modal?.kind === 'signal' && modal.historical ? 'Registrar fato tardio (sinal)' : 'Informar sinal comercial'}
        subtitle={
          modal?.kind === 'signal' && modal.historical
            ? 'Preserva no histórico um sinal real ocorrido para negociação encerrada após D+7, sem criar caixa nem recibo.'
            : 'Confirma apenas as apresentações selecionadas. Não cria lançamento de caixa nem recibo.'
        }
        editable
        dirty={dirty}
        wide
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-signal" className="button primary" disabled={busy}>
              {busy ? 'Registrando sinal…' : 'Registrar sinal'}
            </button>
          </>
        }
      >
        <form id="m-signal" className="form-body" onSubmit={submitSignal}>
          <fieldset className="form-body">
            <legend style={{ fontWeight: 700, marginBottom: 6 }}>Selecione quais apresentações este sinal abrange *</legend>
            {(modal?.kind === 'signal' && modal.historical ? expiredUnconfirmedShows : activeShows).map(s => (
              <label key={s.id} className="h-checkcard">
                <input
                  type="checkbox"
                  checked={evShowIds.includes(s.id)}
                  onChange={() => toggleShowSelection(s.id)}
                />
                <span>
                  <strong>{disambiguatedShowLabel(s)}</strong>
                  {s.confirmed && <small className="muted" style={{ display: 'block' }}>Já possui confirmação anterior (será mantida).</small>}
                </span>
              </label>
            ))}
          </fieldset>

          <div className="fields grid">
            <label>
              Valor do sinal ocorrido (R$) *
              <input
                type="text"
                inputMode="decimal"
                value={sigAmount}
                required
                placeholder="Ex.: 15.000,00"
                onChange={e => { setSigAmount(e.target.value); setDirty(true); }}
              />
            </label>
            <DatePickerInput
              label="Data em que o sinal ocorreu *"
              value={sigPaidAt}
              required
              onChange={nextIso => { setSigPaidAt(nextIso); setDirty(true); }}
            />
          </div>

          <div className="h-upload">
            <label>
              Comprovante privado (opcional · PDF, PNG, JPEG ou WebP até 10 MB)
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                onChange={e => { setEvFile(e.target.files?.[0] ?? null); setDirty(true); }}
              />
            </label>
            {evFile && <small className="muted">Arquivo selecionado: {evFile.name} ({formatFileSize(evFile.size)})</small>}
          </div>

          <label>
            Observação (opcional)
            <textarea value={evNote} maxLength={500} rows={2} onChange={e => { setEvNote(e.target.value); setDirty(true); }} />
          </label>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>

      {/* Extend Existing Signal Modal (S29) */}
      <ModalDialog
        open={modal?.kind === 'extendSignal'}
        onClose={() => setModal(null)}
        title="Utilizar sinal existente em outra apresentação"
        subtitle="Estende o escopo do sinal já registrado sem duplicar valores nem criar novo pagamento."
        editable
        dirty={dirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-extend" className="button primary" disabled={busy}>
              {busy ? 'Estendendo…' : 'Confirmar extensão'}
            </button>
          </>
        }
      >
        {modal?.kind === 'extendSignal' && (
          <form id="m-extend" className="form-body" onSubmit={submitExtendSignal}>
            {activeShows
              .filter(s => !s.confirmed)
              .map(s => (
                <label key={s.id} className="h-checkcard">
                  <input type="checkbox" checked={evShowIds.includes(s.id)} onChange={() => toggleShowSelection(s.id)} />
                  <span><strong>{disambiguatedShowLabel(s)}</strong></span>
                </label>
              ))}
            {modalError && <p className="notice error" role="alert">{modalError}</p>}
          </form>
        )}
      </ModalDialog>

      {/* Attach Signed Contract Modal (S24/S25 / S27 fato tardio) */}
      <ModalDialog
        open={modal?.kind === 'contract'}
        onClose={() => setModal(null)}
        title={modal?.kind === 'contract' && modal.historical ? 'Registrar fato tardio (contrato assinado)' : 'Anexar contrato assinado'}
        subtitle={
          modal?.kind === 'contract' && modal.historical
            ? 'Armazena o contrato assinado em arquivo privado e preserva o histórico sem confirmar artificialmente show futuro.'
            : 'Exige envio real de arquivo privado (PDF ou imagem) e declaração de assinatura pelas partes.'
        }
        editable
        dirty={dirty}
        wide
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="m-contract" className="button primary" disabled={busy}>
              {busy ? 'Enviando contrato…' : 'Salvar contrato assinado'}
            </button>
          </>
        }
      >
        <form id="m-contract" className="form-body" onSubmit={submitContract}>
          <fieldset className="form-body">
            <legend style={{ fontWeight: 700, marginBottom: 6 }}>Apresentações abrangidas pelo contrato *</legend>
            {(modal?.kind === 'contract' && modal.historical ? expiredUnconfirmedShows : activeShows).map(s => (
              <label key={s.id} className="h-checkcard">
                <input type="checkbox" checked={evShowIds.includes(s.id)} onChange={() => toggleShowSelection(s.id)} />
                <span><strong>{disambiguatedShowLabel(s)}</strong></span>
              </label>
            ))}
          </fieldset>

          <div className="h-upload">
            <label>
              Arquivo do contrato assinado * (PDF, PNG, JPEG ou WebP até 10 MB)
              <input
                type="file"
                required
                accept="application/pdf,image/png,image/jpeg,image/webp"
                onChange={e => { setEvFile(e.target.files?.[0] ?? null); setDirty(true); }}
              />
            </label>
            {evFile && <small className="muted">Selecionado: {evFile.name} ({formatFileSize(evFile.size)})</small>}
          </div>

          <label className="check-inline">
            <input type="checkbox" checked={contractSigned} onChange={e => { setContractSigned(e.target.checked); setDirty(true); }} />
            Declaro que este arquivo corresponde ao contrato assinado pelas partes.
          </label>

          <label>
            Observação (opcional)
            <textarea value={evNote} maxLength={500} rows={2} onChange={e => { setEvNote(e.target.value); setDirty(true); }} />
          </label>
          {modalError && <p className="notice error" role="alert">{modalError}</p>}
        </form>
      </ModalDialog>
    </>
  );
}
