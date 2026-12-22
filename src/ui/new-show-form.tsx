'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  addCivilDays,
  calculateInstallmentPlan,
  formatCentsInput,
  formatPercentUnits,
  parseCents,
  parsePercentUnits,
  resolveShowValue,
  type PricingComposition,
} from '@/domain/commercial';
import {
  compositionOptions,
  formatDateBr,
  formatMoney,
  makeRequestId,
  normalizeSmartTime,
  postCommand,
  validateNumericTyping,
  type CompositionValue,
} from './format';
import { AddressFields, EMPTY_ADDRESS, type AddressValue } from './address-fields';
import { DatePickerInput } from './date-picker';
import { ModalDialog } from './modal-dialog';
import { DraftLink } from './draft-link';

export type FormOptions = {
  teams: Array<{ id: string; name: string; organization: { name: string; systemKey?: string | null } }>;
  artists: Array<{
    id: string;
    name: string;
    minimumFeeCents: string | null;
    defaultRiderTitle: string | null;
    defaultRiderText: string | null;
    defaultHospitalityRiderTitle?: string | null;
    defaultHospitalityRiderText?: string | null;
    managementTeamName?: string | null;
    teamIds: string[];
  }>;
  clients: Array<{
    id: string;
    teamId: string;
    name: string;
    city: string | null;
    region: string | null;
    country: string | null;
    walletPersonIds: string[];
  }>;
  venues: Array<{
    id: string;
    name: string;
    city: string | null;
    region: string | null;
    country: string | null;
  }>;
  sellers: Array<{ teamId: string; personId: string; name: string }>;
};

type ShowDraft = {
  key: string;
  artistId: string;
  titleOverride: string;
  commercialDate: string;
  clockTime: string;
  overnight: boolean;
  durationMinutes: string;
  pricingComposition: CompositionValue;
  price: string;
  fee: string;
  logistics: string;
  riderTitle: string;
  riderText: string;
  riderCustomized: boolean;
  hospitalityRiderTitle: string;
  hospitalityRiderText: string;
  hospitalityRiderCustomized: boolean;
  exclusivityActive: boolean;
  exclusivityScope: string;
  exclusivityStart: string;
  exclusivityEnd: string;
  exclusivityNote: string;
  soundcheckActive: boolean;
  soundcheckDate: string;
  soundcheckTime: string;
  soundcheckNote: string;
  rehearsalActive: boolean;
  rehearsalDate: string;
  rehearsalTime: string;
  rehearsalNote: string;
};

type InstallmentDraft = {
  key: string;
  source: 'amount' | 'percent';
  amount: string;
  percent: string;
  dueDate: string;
};

type Props = {
  options: FormOptions;
  context: string | null;
  isAdmin: boolean;
  currentPersonId: string;
  currentPersonName: string;
};

function tryParseCents(raw: string): bigint | null {
  try {
    return parseCents(raw || null, 'Valor');
  } catch {
    return null;
  }
}

function tryParsePercent(raw: string): bigint | null {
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

const addressDirty = (a: AddressValue) =>
  a.country !== 'Brasil' || Boolean(a.region || a.city || a.postalCode || a.street || a.addressNumber || a.complement);

function PickerSearch<T extends FormOptions['venues'][number]>({ kind, teamId = '', owner = '', choose }: {
  kind: 'client' | 'venue'; teamId?: string; owner?: string; choose: (item: T) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [q, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<T[]>([]);
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({ kind, q, teamId, owner, page: String(page) });
      try {
        const response = await fetch('/api/foundation/picker?' + params, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const matches: T[] = await response.json();
        if (controller.signal.aborted) return;
        setRows(matches);
        setStatus(matches.length ? '' : 'Nenhum resultado nesta página.');
      } catch {
        if (!controller.signal.aborted) setStatus('Não foi possível buscar. Tente novamente.');
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [kind, teamId, owner, q, page, expanded]);
  function search(value: string, next: number) {
    setRows([]);
    setStatus('Buscando…');
    setQuery(value);
    setPage(next);
  }
  return <details className="picker-search" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>Buscar {kind === 'client' ? 'na carteira' : 'em todos os locais'}</summary>
    <div className="stack">
    <label>Buscar {kind === 'client' ? 'cliente' : 'local'} por nome
      <input type="search" maxLength={160} value={q} onChange={e => search(e.target.value, 0)}
        onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />
    </label>
    <small role="status">{status}</small>
    {!!rows.length && <label>Resultados · página {page + 1}
      <select value="" onChange={e => {
        const item = rows.find(row => row.id === e.target.value);
        if (item) {
          choose(item);
          setExpanded(false);
          search('', 0);
        }
      }}>
        <option value="">Selecionar</option>
        {rows.map(r => <option key={r.id} value={r.id}>{[r.name, r.city, r.region].filter(Boolean).join(' · ')}</option>)}
      </select>
    </label>}
    <div className="actions">
      {page > 0 && <button type="button" className="button small" onClick={() => search(q, page - 1)}>Anterior</button>}
      {rows.length === 200 && <button type="button" className="button small" onClick={() => search(q, page + 1)}>Próxima</button>}
    </div>
  </div></details>;
}

export function NewShowForm({ options, context, isAdmin, currentPersonId, currentPersonName }: Props) {
  const router = useRouter();
  const requestIdRef = useRef<string>(makeRequestId('deal'));

  const nineTeams = options.teams.filter(t => t.organization.systemKey === 'NINE');
  const initialTeamId = context ?? (nineTeams.length === 1 ? nineTeams[0].id : '');
  const [teamId, setTeamId] = useState(initialTeamId);
  const teamOrigin = (id: string) => options.teams.find(t => t.id === id)?.organization.systemKey === 'NINE' ? 'NINE' : 'EXTERNAL_TEAM';
  const [ownerPersonId, setOwnerPersonId] = useState(currentPersonId);
  const [commercialOrigin, setCommercialOrigin] = useState<'NINE' | 'EXTERNAL_TEAM'>(() => teamOrigin(initialTeamId));

  // Dynamic lists updated immediately by inline "+ Novo cliente" and "+ Novo local" modals
  const [clients, setClients] = useState(options.clients);
  const [venues, setVenues] = useState(options.venues);
  const [clientId, setClientId] = useState('');

  // Artists start empty (no forced pre-selection — R5.2)
  const [shows, setShows] = useState<ShowDraft[]>([]);

  // Shared Event & Venue
  const [eventTitle, setEventTitle] = useState('');
  const [venueId, setVenueId] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [country, setCountry] = useState('Brasil');

  // Pricing
  const [priceMode, setPriceMode] = useState<'PACKAGE' | 'INDIVIDUAL'>('PACKAGE');
  const [packageComposition, setPackageComposition] = useState<CompositionValue>('GLOBAL');
  const [packageTotal, setPackageTotal] = useState('');
  const [packageFee, setPackageFee] = useState('');
  const [packageLogistics, setPackageLogistics] = useState('');
  const [terms, setTerms] = useState('');
  const [installments, setInstallments] = useState<InstallmentDraft[]>([]);

  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [inputWarn, setInputWarn] = useState('');

  // Inline "+ Novo cliente" modal
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [ncName, setNcName] = useState('');
  const [ncPhone, setNcPhone] = useState('');
  const [ncEmail, setNcEmail] = useState('');
  const [clientAddress, setClientAddress] = useState<AddressValue>(() => ({ ...EMPTY_ADDRESS }));
  const [ncDocumentType, setNcDocumentType] = useState('');
  const [ncDocumentNumber, setNcDocumentNumber] = useState('');
  const [ncDocumentCountry, setNcDocumentCountry] = useState('');
  const [ncPending, setNcPending] = useState(false);
  const [ncError, setNcError] = useState('');

  // Inline "+ Novo local" modal
  const [venueModalOpen, setVenueModalOpen] = useState(false);
  const [nvName, setNvName] = useState('');
  const [venueAddress, setVenueAddress] = useState<AddressValue>(() => ({ ...EMPTY_ADDRESS }));
  const [nvPending, setNvPending] = useState(false);
  const [nvError, setNvError] = useState('');

  useEffect(() => {
    if (!dirty || leaving) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty, leaving]);

  const artistMap = useMemo(() => new Map(options.artists.map(a => [a.id, a])), [options.artists]);

  const availableArtists = useMemo(() => {
    return options.artists.filter(a => !shows.some(s => s.artistId === a.id));
  }, [options.artists, shows]);

  const teamSellers = useMemo(
    () => options.sellers.filter(s => !teamId || s.teamId === teamId),
    [options.sellers, teamId],
  );

  // Filter clients compatible with selected team & seller
  const filteredClients = useMemo(() => {
    return clients.filter(c => {
      if (teamId && c.teamId !== teamId) return false;
      if (isAdmin && ownerPersonId !== currentPersonId) {
        return c.walletPersonIds.includes(ownerPersonId);
      }
      return true;
    });
  }, [clients, teamId, isAdmin, ownerPersonId, currentPersonId]);

  const isMulti = shows.length > 1;
  const effectivePriceMode: 'PACKAGE' | 'INDIVIDUAL' = isMulti ? priceMode : 'INDIVIDUAL';

  // Compute live active total in cents
  const resolvedTotalCents = useMemo<bigint | null>(() => {
    if (shows.length === 0) return null;
    if (isMulti && priceMode === 'PACKAGE') {
      if (packageComposition === 'GLOBAL') return tryParseCents(packageTotal);
      if (packageComposition === 'FEE' || packageComposition === 'CLIENT_LOGISTICS') return tryParseCents(packageFee);
      const f = tryParseCents(packageFee);
      const l = tryParseCents(packageLogistics);
      if (f === null && l === null) return null;
      return (f ?? 0n) + (l ?? 0n);
    }
    let sum = 0n;
    let allKnown = true;
    for (const s of shows) {
      const val = resolveShowValue({
        pricingComposition: s.pricingComposition as PricingComposition,
        priceCents: tryParseCents(s.price),
        feeCents: tryParseCents(s.fee),
        logisticsCents: tryParseCents(s.logistics),
      });
      if (val === null) allKnown = false;
      else sum += val;
    }
    return allKnown ? sum : null;
  }, [shows, isMulti, priceMode, packageComposition, packageTotal, packageFee, packageLogistics]);

  // Compute live installment preview (S97)
  const installmentPreview = useMemo(() => {
    const parsedRows = installments.map((row, idx) => ({
      position: idx + 1,
      source: row.source,
      amountCents: row.source === 'amount' ? tryParseCents(row.amount) : null,
      percentUnits: row.source === 'percent' ? tryParsePercent(row.percent) : null,
      dueDate: row.dueDate || null,
    }));
    try {
      return {
        plan: calculateInstallmentPlan(parsedRows, resolvedTotalCents),
        error: null as string | null,
      };
    } catch (err) {
      return {
        plan: null,
        error: err instanceof Error ? err.message : 'Verifique os valores das parcelas.',
      };
    }
  }, [installments, resolvedTotalCents]);

  // S92: Live below-minimum fee alerts (non-blocking)
  const minimumAlerts = useMemo(() => {
    const alerts: Array<{ artistName: string; minCents: string; currentCents: bigint }> = [];
    for (const s of shows) {
      const a = artistMap.get(s.artistId);
      if (!a?.minimumFeeCents) continue;
      const min = BigInt(a.minimumFeeCents);
      if (effectivePriceMode === 'INDIVIDUAL') {
        const fee = s.pricingComposition === 'GLOBAL' ? tryParseCents(s.price) : tryParseCents(s.fee);
        if (fee !== null && fee < min) {
          alerts.push({ artistName: a.name, minCents: a.minimumFeeCents, currentCents: fee });
        }
      }
    }
    return alerts;
  }, [shows, artistMap, effectivePriceMode]);

  function addArtist(idToAdd: string) {
    if (!idToAdd || shows.some(s => s.artistId === idToAdd)) return;
    const artist = artistMap.get(idToAdd);
    if (!artist) return;
    setShows(prev => [
      ...prev,
      {
        key: `${artist.id}-${Date.now()}`,
        artistId: artist.id,
        titleOverride: '',
        commercialDate: prev[0]?.commercialDate ?? '',
        clockTime: '',
        overnight: false,
        durationMinutes: '',
        pricingComposition: 'GLOBAL',
        price: '',
        fee: '',
        logistics: '',
        riderTitle: artist.defaultRiderTitle ?? '',
        riderText: artist.defaultRiderText ?? '',
        riderCustomized: false,
        hospitalityRiderTitle: artist.defaultHospitalityRiderTitle ?? '',
        hospitalityRiderText: artist.defaultHospitalityRiderText ?? '',
        hospitalityRiderCustomized: false,
        exclusivityActive: false,
        exclusivityScope: '',
        exclusivityStart: '',
        exclusivityEnd: '',
        exclusivityNote: '',
        soundcheckActive: false,
        soundcheckDate: '',
        soundcheckTime: '',
        soundcheckNote: '',
        rehearsalActive: false,
        rehearsalDate: '',
        rehearsalTime: '',
        rehearsalNote: '',
      },
    ]);
    setDirty(true);
  }

  function removeArtist(artistId: string) {
    setShows(prev => prev.filter(s => s.artistId !== artistId));
    setDirty(true);
  }

  function updateShow(artistId: string, patch: Partial<ShowDraft>) {
    setShows(prev => prev.map(s => (s.artistId === artistId ? { ...s, ...patch } : s)));
    setDirty(true);
  }

  function handleVenueChange(nextVenueId: string, selected?: FormOptions['venues'][number]) {
    setVenueId(nextVenueId);
    setDirty(true);
    const v = selected ?? venues.find(item => item.id === nextVenueId);
    if (v) {
      setCity(v.city ?? '');
      setRegion(v.region ?? '');
      setCountry(v.country ?? 'Brasil');
    }
  }

  function handleMoneyChange(raw: string, label: string, setter: (v: string) => void) {
    const warn = validateNumericTyping(raw, label);
    setInputWarn(warn ?? '');
    if (warn) return;
    setter(raw);
    setDirty(true);
  }

  function addInstallment() {
    setInstallments(prev => [
      ...prev,
      { key: `inst-${Date.now()}-${prev.length}`, source: 'amount', amount: '', percent: '', dueDate: '' },
    ]);
    setDirty(true);
  }

  function updateInstallmentAmount(key: string, raw: string) {
    const warn = validateNumericTyping(raw, 'Valor da parcela');
    setInputWarn(warn ?? '');
    if (warn) return;
    setInstallments(prev =>
      prev.map(row => {
        if (row.key !== key) return row;
        const cents = tryParseCents(raw);
        let nextPct = '';
        if (cents !== null && resolvedTotalCents !== null && resolvedTotalCents > 0n) {
          const pctUnits = (cents * 1_000_000n) / resolvedTotalCents;
          nextPct = formatPercentUnits(pctUnits);
        }
        return { ...row, source: 'amount', amount: raw, percent: nextPct };
      }),
    );
    setDirty(true);
  }

  function updateInstallmentPercent(key: string, raw: string) {
    const warn = validateNumericTyping(raw, 'Percentual da parcela');
    setInputWarn(warn ?? '');
    if (warn) return;
    setInstallments(prev =>
      prev.map(row => {
        if (row.key !== key) return row;
        const pct = tryParsePercent(raw);
        let nextAmt = '';
        if (pct !== null && resolvedTotalCents !== null && resolvedTotalCents > 0n) {
          const cents = (resolvedTotalCents * pct + 500_000n) / 1_000_000n;
          nextAmt = formatCentsInput(cents);
        }
        return { ...row, source: 'percent', percent: raw, amount: nextAmt };
      }),
    );
    setDirty(true);
  }

  function resetClientModal() {
    setClientModalOpen(false);
    setNcName('');
    setNcPhone('');
    setNcEmail('');
    setClientAddress({ ...EMPTY_ADDRESS });
    setNcDocumentType(''); setNcDocumentNumber(''); setNcDocumentCountry('');
  }

  async function createInlineClient(event: FormEvent) {
    event.preventDefault();
    if (!teamId) { setNcError('Selecione a equipe responsável antes de cadastrar o cliente.'); return; }
    if (!ncName.trim()) {
      setNcError('Informe o nome ou razão social do cliente.');
      return;
    }
    setNcError('');
    setNcPending(true);
    try {
      const res = await postCommand<{ id: string }>({
        action: 'client.create',
        context,
        teamId,
        data: {
          name: ncName.trim(),
          phone: ncPhone.trim() || undefined,
          email: ncEmail.trim() || undefined,
          country: clientAddress.country.trim() || undefined,
          region: clientAddress.region.trim() || undefined,
          city: clientAddress.city.trim() || undefined,
          postalCode: clientAddress.postalCode.trim() || undefined,
          street: clientAddress.street.trim() || undefined,
          addressNumber: clientAddress.addressNumber.trim() || undefined,
          complement: clientAddress.complement.trim() || undefined,
          documentType: ncDocumentType.trim() || undefined,
          documentNumber: ncDocumentNumber.trim() || undefined,
          documentCountry: ncDocumentCountry.trim() || undefined,
        },
      });
      // If ADMIN is assigning sale to another seller, grant wallet access so the deal can use this client
      if (isAdmin && ownerPersonId !== currentPersonId) {
        await postCommand({
          action: 'wallet.set',
          context,
          clientId: res.id,
          personId: ownerPersonId,
          active: true,
          expectedRevision: null,
          reason: 'Cliente cadastrado durante Novo Show',
        });
      }
      const created = {
        id: res.id,
        teamId,
        name: ncName.trim(),
        phone: ncPhone.trim() || null,
        email: ncEmail.trim() || null,
        city: clientAddress.city.trim() || null,
        region: clientAddress.region.trim() || null,
        country: clientAddress.country.trim() || null,
        walletPersonIds: [currentPersonId, ownerPersonId],
      };
      setClients(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      setClientId(created.id);
      setDirty(true);
      resetClientModal();
    } catch (err) {
      setNcError(err instanceof Error ? err.message : 'Não foi possível cadastrar o cliente.');
    } finally {
      setNcPending(false);
    }
  }

  function resetVenueModal() {
    setVenueModalOpen(false);
    setNvName('');
    setVenueAddress({ ...EMPTY_ADDRESS });
  }

  async function createInlineVenue(event: FormEvent) {
    event.preventDefault();
    if (!teamId) { setNvError('Selecione a equipe responsável antes de cadastrar o local.'); return; }
    if (!nvName.trim()) {
      setNvError('Informe o nome do local.');
      return;
    }
    setNvError('');
    setNvPending(true);
    try {
      const res = await postCommand<{ id: string }>({
        action: 'venue.create',
        context,
        teamId,
        data: {
          name: nvName.trim(),
          country: venueAddress.country.trim() || undefined,
          region: venueAddress.region.trim() || undefined,
          city: venueAddress.city.trim() || undefined,
          postalCode: venueAddress.postalCode.trim() || undefined,
          street: venueAddress.street.trim() || undefined,
          addressNumber: venueAddress.addressNumber.trim() || undefined,
          complement: venueAddress.complement.trim() || undefined,
        },
      });
      const created = {
        id: res.id,
        name: nvName.trim(),
        city: venueAddress.city.trim() || null,
        region: venueAddress.region.trim() || null,
        country: venueAddress.country.trim() || null,
      };
      setVenues(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      setVenueId(created.id);
      setCity(created.city ?? '');
      setRegion(created.region ?? '');
      setCountry(created.country ?? 'Brasil');
      setDirty(true);
      resetVenueModal();
    } catch (err) {
      setNvError(err instanceof Error ? err.message : 'Não foi possível cadastrar o local.');
    } finally {
      setNvPending(false);
    }
  }

  async function submitDeal(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!teamId) {
      setError('Escolha a equipe responsável por esta negociação.');
      return;
    }
    if (shows.length === 0) {
      setError('Adicione pelo menos um artista à negociação.');
      return;
    }
    if (!clientId) {
      setError('Selecione ou cadastre o cliente contratante.');
      return;
    }
    if (!eventTitle.trim() && shows.some(s => !s.titleOverride.trim())) {
      setError('Informe o nome do evento.');
      return;
    }
    if (installmentPreview.error) {
      setError(installmentPreview.error);
      return;
    }

    setError('');
    setPending(true);
    try {
      const payload: Record<string, unknown> = {
        action: 'deal.create',
        context,
        requestId: requestIdRef.current,
        teamId,
        clientId,
        priceMode: effectivePriceMode,
        packageComposition: effectivePriceMode === 'PACKAGE' ? packageComposition : 'GLOBAL',
        packageTotal: effectivePriceMode === 'PACKAGE' && packageComposition === 'GLOBAL' ? packageTotal.trim() || null : null,
        packageFee:
          effectivePriceMode === 'PACKAGE' && packageComposition !== 'GLOBAL' ? packageFee.trim() || null : null,
        packageLogistics:
          effectivePriceMode === 'PACKAGE' && packageComposition === 'BREAKDOWN' ? packageLogistics.trim() || null : null,
        terms: terms.trim() || null,
        installments: installments
          .filter(i => i.amount.trim() || i.percent.trim() || i.dueDate.trim())
          .map(i => ({
            source: i.source,
            amount: i.source === 'amount' ? i.amount.trim() || null : null,
            percent: i.source === 'percent' ? i.percent.trim() || null : null,
            dueDate: i.dueDate.trim() || null,
          })),
        shows: shows.map(s => ({
          artistId: s.artistId,
          title: (s.titleOverride.trim() || eventTitle.trim()),
          venueId: venueId || null,
          city: city.trim() || null,
          region: region.trim() || null,
          country: country.trim() || null,
          commercialDate: s.commercialDate.trim() || null,
          clockTime: s.clockTime.trim() ? normalizeSmartTime(s.clockTime) : null,
          overnight: s.overnight,
          durationMinutes: s.durationMinutes.trim() ? Number(s.durationMinutes) : null,
          pricingComposition: effectivePriceMode === 'INDIVIDUAL' ? s.pricingComposition : 'GLOBAL',
          price: effectivePriceMode === 'INDIVIDUAL' && s.pricingComposition === 'GLOBAL' ? s.price.trim() || null : null,
          fee: effectivePriceMode === 'INDIVIDUAL' && s.pricingComposition !== 'GLOBAL' ? s.fee.trim() || null : null,
          logistics:
            effectivePriceMode === 'INDIVIDUAL' && s.pricingComposition === 'BREAKDOWN'
              ? s.logistics.trim() || null
              : null,
          conditions: {
            riderTitle: s.riderTitle.trim() || null,
            riderText: s.riderText.trim() || null,
            riderCustomized: s.riderCustomized,
            hospitalityRiderTitle: s.hospitalityRiderTitle.trim() || null,
            hospitalityRiderText: s.hospitalityRiderText.trim() || null,
            hospitalityRiderCustomized: s.hospitalityRiderCustomized,
            exclusivityActive: s.exclusivityActive,
            exclusivityScope: s.exclusivityActive ? s.exclusivityScope.trim() || null : null,
            exclusivityStart: s.exclusivityActive ? s.exclusivityStart.trim() || null : null,
            exclusivityEnd: s.exclusivityActive ? s.exclusivityEnd.trim() || null : null,
            exclusivityNote: s.exclusivityActive ? s.exclusivityNote.trim() || null : null,
            soundcheckActive: s.soundcheckActive,
            soundcheckDate: s.soundcheckActive ? s.soundcheckDate.trim() || null : null,
            soundcheckTime: s.soundcheckActive && s.soundcheckTime.trim() ? normalizeSmartTime(s.soundcheckTime) : null,
            soundcheckNote: s.soundcheckActive ? s.soundcheckNote.trim() || null : null,
            rehearsalActive: s.rehearsalActive,
            rehearsalDate: s.rehearsalActive ? s.rehearsalDate.trim() || null : null,
            rehearsalTime: s.rehearsalActive && s.rehearsalTime.trim() ? normalizeSmartTime(s.rehearsalTime) : null,
            rehearsalNote: s.rehearsalActive ? s.rehearsalNote.trim() || null : null,
          },
        })),
      };
      if (isAdmin) {
        payload.ownerPersonId = ownerPersonId;
        payload.commercialOrigin = commercialOrigin;
      }

      const created = await postCommand<{ id: string }>(payload);
      setLeaving(true);
      setDirty(false);
      document.dispatchEvent(new Event('nine:draft-discarded'));
      router.push(`/comercial/${created.id}?salvo=negociacao`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar a negociação.');
    } finally {
      setPending(false);
    }
  }

  const pctFilled = useMemo(() => {
    if (!installmentPreview.plan || resolvedTotalCents === null || resolvedTotalCents <= 0n) return 0;
    const raw = Number((installmentPreview.plan.sum * 100n) / resolvedTotalCents);
    return Math.min(100, Math.max(0, raw));
  }, [installmentPreview.plan, resolvedTotalCents]);

  return (
    <>
      <form data-draft={dirty && !leaving} onSubmit={submitDeal} noValidate>
        <div className="form-layout">
          <div className="form-cards">
            {/* 01 · Identificação */}
            <section className="form-card" aria-labelledby="card-01">
              <div className="card-head">
                <div>
                  <span className="card-num">01 · Identificação</span>
                  <h2 id="card-01">Artistas e contratante</h2>
                </div>

              </div>


              <div className="stack">
                {shows.length > 0 && (
                  <div className="stack" aria-label="Artistas selecionados">
                    {shows.map(show => {
                      const artist = artistMap.get(show.artistId);
                      return <div key={show.key} className="sub-card selected-artist">
                        <span className="avatar" aria-hidden="true">{artist?.name.split(' ').slice(0, 2).map(s => s[0]).join('').toUpperCase()}</span>
                        <div>
                          <strong>{artist?.name ?? 'Artista'}</strong>
                          <small className="muted" style={{ display: 'block' }}>
                            {[
                              artist?.managementTeamName ? `Gestão: ${artist.managementTeamName}` : null,
                              artist?.minimumFeeCents ? `Mínimo: ${formatMoney(artist.minimumFeeCents)}` : null,
                            ].filter(Boolean).join(' · ') || 'Disponível no seu escopo comercial'}
                          </small>
                        </div>
                        <button type="button" className="button small" aria-label={`Remover ${artist?.name ?? 'artista'}`} onClick={() => removeArtist(show.artistId)}>Remover</button>
                      </div>;
                    })}
                  </div>
                )}
                <div className="sub-card">
                  <label>
                    {shows.length ? 'Adicionar outro artista' : 'Artista da negociação'}
                    <select value="" onChange={e => addArtist(e.target.value)}>
                      <option value="">{shows.length ? 'Selecionar outro artista' : 'Selecionar artista'}</option>
                      {availableArtists.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </label>
                  {!isAdmin && options.artists.length === 1 && (
                    <small className="muted">Artistas exibidos conforme os vínculos da sua conta neste ambiente.</small>
                  )}
                </div>
              </div>

              <div className="sub-card field-inline show-picker">
                <label>
                  Cliente contratante *
                  <select
                    value={clientId}
                    required
                    onChange={e => { setClientId(e.target.value); setDirty(true); }}
                  >
                    <option value="">Selecionar</option>
                    {filteredClients.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}{c.city ? ` · ${c.city}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="button" onClick={() => { setNcError(''); setClientModalOpen(true); }}>
                  + Novo cliente
                </button>
                {clientId && filteredClients.some(c => c.id === clientId && c.name.length > 20) && <small>{filteredClients.find(c => c.id === clientId)?.name}</small>}
              </div>
              {options.clients.length >= 200 && <PickerSearch<FormOptions['clients'][number]>
                key={teamId + ownerPersonId} kind="client" teamId={teamId} owner={ownerPersonId}
                choose={item => {
                  setClients(prev => [item, ...prev.filter(c => c.id !== item.id)]);
                  setClientId(item.id);
                  setDirty(true);
                }} />}
              {isAdmin && (
                <details className="sub-card" open={!teamId ? true : undefined}>
                  <summary>Responsabilidade comercial · {options.teams.find(t => t.id === teamId)?.name ?? 'A definir'}</summary>
                <div className="fields grid">
                  {!context && (
                    <label>
                      Equipe do acordo
                      <select
                        value={teamId}
                        onChange={e => { setTeamId(e.target.value); setCommercialOrigin(teamOrigin(e.target.value)); setOwnerPersonId(currentPersonId); setClientId(''); setDirty(true); }}
                      >
                        <option value="">Selecione uma equipe</option>
                        {options.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </label>
                  )}
                  <label>
                    Responsável pela venda
                    <select
                      value={ownerPersonId}
                      onChange={e => { setOwnerPersonId(e.target.value); setClientId(''); setDirty(true); }}
                    >
                      <option value={currentPersonId}>{currentPersonName} (venda própria)</option>
                      {teamSellers
                        .filter(s => s.personId !== currentPersonId)
                        .map(s => <option key={s.personId} value={s.personId}>{s.name} (vendedor atribuído)</option>)}
                    </select>
                  </label>
                  <label>
                    Origem comercial
                    <select
                      value={commercialOrigin}
                      onChange={e => { setCommercialOrigin(e.target.value as 'NINE' | 'EXTERNAL_TEAM'); setDirty(true); }}
                    >
                      <option value="NINE">Venda Nine Shows</option>
                      <option value="EXTERNAL_TEAM">Equipe externa acompanhada</option>
                    </select>
                  </label>
                </div>
                </details>
              )}
            </section>

            {/* 02 · Evento */}
            <section className="form-card" aria-labelledby="card-02">
              <div className="card-head">
                <div>
                  <span className="card-num">02 · Evento</span>
                  <h2 id="card-02">Evento e local</h2>
                </div>
              </div>

              <div className="event-fields">
              <label className="sub-card">
                Nome do evento *
                <input
                  type="text"
                  value={eventTitle}
                  required
                  maxLength={160}
                  placeholder="Ex.: Festival de Verão, Festa Junina Municipal, Corporativo..."
                  onChange={e => { setEventTitle(e.target.value); setDirty(true); }}
                />
              </label>

              <div className="sub-card field-inline show-picker">
                <label>
                  Local do show (opcional)
                  <select value={venueId} onChange={e => handleVenueChange(e.target.value)}>
                    <option value="">Local a definir</option>
                    {venues.map(v => (
                      <option key={v.id} value={v.id}>
                        {v.name}{v.city ? ` · ${v.city}${v.region ? '/' + v.region : ''}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="button" onClick={() => { setNvError(''); setVenueModalOpen(true); }}>
                  + Novo local
                </button>
              </div>
              {options.venues.length >= 200 && <PickerSearch<FormOptions['venues'][number]> kind="venue"
                choose={item => {
                  setVenues(prev => [item, ...prev.filter(v => v.id !== item.id)]);
                  handleVenueChange(item.id, item);
                }} />}
              </div>

              <AddressFields
                compactLocationOnly
                regionLabel="Estado / região"
                value={{ country, region, city }}
                onChange={next => {
                  setCountry(next.country);
                  setRegion(next.region);
                  setCity(next.city);
                  setDirty(true);
                }}
              />
            </section>

            {/* 03 · Agenda */}
            <section className="form-card" aria-labelledby="card-03">
              <div className="card-head">
                <div>
                  <span className="card-num">03 · Agenda</span>
                  <h2 id="card-03">Data comercial, horário e madrugada (D+1)</h2>
                </div>
                <small className="muted">Deixe o horário em branco quando ainda estiver a definir</small>
              </div>

              {shows.length === 0 ? (
                <p className="muted">Adicione pelo menos um artista na etapa 01 para definir data e horário.</p>
              ) : (
                shows.map(s => {
                  const a = artistMap.get(s.artistId);
                  const effDate = s.overnight && s.commercialDate ? addCivilDays(s.commercialDate, 1) : s.commercialDate;
                  const normalizedTime = normalizeSmartTime(s.clockTime);
                  const nightRelevant = isMadrugadaClock(s.clockTime);
                  return (
                    <div key={s.key} className="sub-card">
                      <div className="section-head">
                        <strong>{a?.name}</strong>
                        {!s.clockTime && <span className="pill">Horário a definir</span>}
                      </div>
                      {isMulti && (
                        <label>
                          Título específico desta apresentação (opcional)
                          <input
                            type="text"
                            value={s.titleOverride}
                            maxLength={160}
                            placeholder={`Usa "${eventTitle || 'Nome do evento'}" se ficar em branco`}
                            onChange={e => updateShow(s.artistId, { titleOverride: e.target.value })}
                          />
                        </label>
                      )}
                      <div className="fields grid">
                        <DatePickerInput
                          label="Data comercial"
                          value={s.commercialDate}
                          onChange={nextIso => updateShow(s.artistId, { commercialDate: nextIso })}
                        />
                        <label>
                          Horário do show (ex.: 22:30 ou 01:30)
                          <input
                            type="text"
                            inputMode="numeric"
                            value={s.clockTime}
                            placeholder="A definir"
                            onChange={e => updateShow(s.artistId, { clockTime: e.target.value })}
                            onBlur={e => {
                              const norm = normalizeSmartTime(e.target.value);
                              updateShow(s.artistId, {
                                clockTime: norm,
                                overnight: norm ? s.overnight : false,
                              });
                            }}
                          />
                        </label>
                        <label>
                          Duração (minutos, opcional)
                          <input
                            type="text"
                            inputMode="numeric"
                            value={s.durationMinutes}
                            placeholder="Ex.: 90"
                            onChange={e => {
                              const digits = e.target.value.replace(/\D/g, '');
                              updateShow(s.artistId, { durationMinutes: digits });
                            }}
                          />
                        </label>
                        {!nightRelevant && !s.overnight && (
                          <div style={{ alignSelf: 'end' }}>
                            <label className="check-inline">
                              <input
                                type="checkbox"
                                checked={s.overnight}
                                disabled={!s.commercialDate || !s.clockTime.trim()}
                                onChange={e => updateShow(s.artistId, { overnight: e.target.checked })}
                              />
                              Madrugada seguinte (D+1)
                            </label>
                          </div>
                        )}
                      </div>
                      {(nightRelevant || s.overnight) && (
                        <div
                          className={s.overnight ? 'r52-night' : 'r52-night night-relevant'}
                          role="status"
                        >
                          <label className="check-inline">
                            <input
                              type="checkbox"
                              checked={s.overnight}
                              disabled={!s.commercialDate || !s.clockTime.trim()}
                              onChange={e => updateShow(s.artistId, { overnight: e.target.checked })}
                            />
                            <span>
                              <strong>Madrugada seguinte (D+1)</strong>
                              {!s.overnight && s.commercialDate
                                ? ` · Horário de madrugada (${normalizedTime}). Marque apenas se o show acontecer na madrugada de ${formatDateBr(addCivilDays(s.commercialDate, 1))} mantendo a noite comercial de ${formatDateBr(s.commercialDate)}.`
                                : !s.overnight
                                  ? ` · Horário de madrugada (${normalizedTime}). Informe a data comercial se o show acontecer na madrugada seguinte.`
                                  : null}
                            </span>
                          </label>
                          {s.overnight && s.commercialDate && s.clockTime && (
                            <p style={{ margin: '6px 0 0' }}>
                              Noite comercial de <strong>{formatDateBr(s.commercialDate)}</strong> · apresentação na madrugada seguinte:{' '}
                              <strong>{formatDateBr(effDate)}</strong> às <strong>{normalizedTime}</strong>.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </section>

            {/* 04 · Valores e Parcelas */}
            <section className="form-card" aria-labelledby="card-04">
              <div className="card-head">
                <div>
                  <span className="card-num">04 · Valores</span>
                  <h2 id="card-04">Composição comercial e parcelas combinadas</h2>
                </div>
              </div>

              {inputWarn && <p className="notice error" role="alert">{inputWarn}</p>}

              {isMulti && (
                <div className="actions" role="group" aria-label="Modo de precificação do pacote">
                  <label className="quote-choice" style={{ flex: '1 1 220px' }}>
                    <input
                      type="radio"
                      name="priceMode"
                      checked={priceMode === 'PACKAGE'}
                      onChange={() => { setPriceMode('PACKAGE'); setDirty(true); }}
                    />
                    <span>
                      Valor em pacote
                      <small>Um total único para o conjunto de artistas (sem rateio automático).</small>
                    </span>
                  </label>
                  <label className="quote-choice" style={{ flex: '1 1 220px' }}>
                    <input
                      type="radio"
                      name="priceMode"
                      checked={priceMode === 'INDIVIDUAL'}
                      onChange={() => { setPriceMode('INDIVIDUAL'); setDirty(true); }}
                    />
                    <span>
                      Valor individual por artista
                      <small>Cada artista com sua própria composição e valor.</small>
                    </span>
                  </label>
                </div>
              )}

              {effectivePriceMode === 'PACKAGE' && isMulti ? (
                <div className="stack">
                  <div className="quote-grid" role="radiogroup" aria-label="Composição do valor do pacote">
                    {compositionOptions.map(opt => (
                      <label key={opt.value} className="quote-choice">
                        <input
                          type="radio"
                          name="packageComposition"
                          checked={packageComposition === opt.value}
                          onChange={() => { setPackageComposition(opt.value); setDirty(true); }}
                        />
                        <span>{opt.label}<small>{opt.hint}</small></span>
                      </label>
                    ))}
                  </div>
                  <div className="fields grid">
                    {packageComposition === 'GLOBAL' && (
                      <label>
                        Valor total do pacote (R$)
                        <input
                          type="text"
                          inputMode="decimal"
                          value={packageTotal}
                          placeholder="Ex.: 95.000,00"
                          onChange={e => handleMoneyChange(e.target.value, 'Valor total do pacote', setPackageTotal)}
                        />
                      </label>
                    )}
                    {packageComposition !== 'GLOBAL' && (
                      <label>
                        Cachê do pacote (R$)
                        <input
                          type="text"
                          inputMode="decimal"
                          value={packageFee}
                          placeholder="Ex.: 80.000,00"
                          onChange={e => handleMoneyChange(e.target.value, 'Cachê do pacote', setPackageFee)}
                        />
                      </label>
                    )}
                    {packageComposition === 'BREAKDOWN' && (
                      <label>
                        Logística do pacote (R$)
                        <input
                          type="text"
                          inputMode="decimal"
                          value={packageLogistics}
                          placeholder="Ex.: 15.000,00"
                          onChange={e => handleMoneyChange(e.target.value, 'Logística do pacote', setPackageLogistics)}
                        />
                      </label>
                    )}
                  </div>
                </div>
              ) : (
                <div className="stack">
                  {shows.map(s => {
                    const a = artistMap.get(s.artistId);
                    return (
                      <div key={s.key} className="sub-card">
                        <strong>{a?.name}</strong>
                        <div className="quote-grid" role="radiogroup" aria-label={`Composição comercial de ${a?.name ?? 'artista'}`}>
                          {compositionOptions.map(opt => (
                            <label key={opt.value} className="quote-choice">
                              <input
                                type="radio"
                                name={`comp-${s.artistId}`}
                                checked={s.pricingComposition === opt.value}
                                onChange={() => updateShow(s.artistId, { pricingComposition: opt.value })}
                              />
                              <span>{opt.label}<small>{opt.hint}</small></span>
                            </label>
                          ))}
                        </div>
                        <div className="fields grid">
                          {s.pricingComposition === 'GLOBAL' && (
                            <label>
                              Valor total (R$)
                              <input
                                type="text"
                                inputMode="decimal"
                                value={s.price}
                                placeholder="Ex.: 48.000,00"
                                onChange={e => handleMoneyChange(e.target.value, 'Valor total', v => updateShow(s.artistId, { price: v }))}
                              />
                            </label>
                          )}
                          {s.pricingComposition !== 'GLOBAL' && (
                            <label>
                              Cachê (R$)
                              <input
                                type="text"
                                inputMode="decimal"
                                value={s.fee}
                                placeholder="Ex.: 40.000,00"
                                onChange={e => handleMoneyChange(e.target.value, 'Cachê', v => updateShow(s.artistId, { fee: v }))}
                              />
                            </label>
                          )}
                          {s.pricingComposition === 'BREAKDOWN' && (
                            <label>
                              Logística (R$)
                              <input
                                type="text"
                                inputMode="decimal"
                                value={s.logistics}
                                placeholder="Ex.: 8.000,00"
                                onChange={e => handleMoneyChange(e.target.value, 'Logística', v => updateShow(s.artistId, { logistics: v }))}
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {minimumAlerts.map(alert => (
                <div key={alert.artistName} className="h-alert-banner" role="status">
                  <strong>Aviso de valor mínimo ({alert.artistName}):</strong> o valor informado ({formatMoney(alert.currentCents)}) está abaixo da referência cadastrada ({formatMoney(alert.minCents)}). O alerta não bloqueia o registro.
                </div>
              ))}

              <div className="r52-price-total">
                <span>Total da negociação</span>
                <strong>{formatMoney(resolvedTotalCents)}</strong>
              </div>

              {/* Numbered installments (S97) */}
              <div className="separated stack">
                <div className="section-head">
                  <div>
                    <h3>Parcelas combinadas</h3>
                    <small className="muted">Preencha em R$ ou % — o somatório não pode ultrapassar o total negociado.</small>
                  </div>
                  <button type="button" className="button small" onClick={addInstallment}>
                    + Adicionar parcela
                  </button>
                </div>

                {installments.length > 0 && (
                  <>
                    <div className={`part-bar${installmentPreview.error ? ' over' : ''}`} aria-hidden="true">
                      <span style={{ width: `${pctFilled}%` }} />
                    </div>
                    {installmentPreview.plan && (
                      <small className="muted">
                        Planejado: <strong>{formatMoney(installmentPreview.plan.sum)}</strong>
                        {installmentPreview.plan.unplanned !== null && (
                          <> · Saldo ainda sem parcela: <strong>{formatMoney(installmentPreview.plan.unplanned)}</strong></>
                        )}
                      </small>
                    )}
                    {installmentPreview.error && (
                      <p className="notice error" role="alert">{installmentPreview.error}</p>
                    )}
                  </>
                )}

                {installments.map((inst, idx) => (
                  <div key={inst.key} className="inst-row">
                    <span className="inst-num">Parcela {idx + 1}</span>
                    <label>
                      Valor (R$)
                      <input
                        type="text"
                        inputMode="decimal"
                        value={inst.amount}
                        placeholder="0,00"
                        onChange={e => updateInstallmentAmount(inst.key, e.target.value)}
                      />
                    </label>
                    <label>
                      Percentual (%)
                      <input
                        type="text"
                        inputMode="decimal"
                        value={inst.percent}
                        placeholder="Ex.: 50"
                        onChange={e => updateInstallmentPercent(inst.key, e.target.value)}
                      />
                    </label>
                    <DatePickerInput
                      label="Vencimento (opcional)"
                      value={inst.dueDate}
                      onChange={nextIso => {
                        setInstallments(prev => prev.map(r => (r.key === inst.key ? { ...r, dueDate: nextIso } : r)));
                        setDirty(true);
                      }}
                    />
                    <button
                      type="button"
                      className="button small danger"
                      aria-label={`Remover parcela ${idx + 1}`}
                      onClick={() => {
                        setInstallments(prev => prev.filter(r => r.key !== inst.key));
                        setDirty(true);
                      }}
                    >
                      Remover
                    </button>
                  </div>
                ))}
              </div>

              <label>
                Condições comerciais e observações (opcional)
                <textarea
                  value={terms}
                  maxLength={4000}
                  rows={3}
                  placeholder="Ex.: 50% na assinatura como sinal e 50% até 5 dias antes do evento."
                  onChange={e => { setTerms(e.target.value); setDirty(true); }}
                />
              </label>
            </section>

            {/* 05 · Complementos (Condições Especiais por Artista) */}
            <section className="form-card" aria-labelledby="card-05">
              <div className="card-head">
                <div>
                  <span className="card-num">05 · Complementos</span>
                  <h2 id="card-05">Condições especiais por artista</h2>
                </div>
                <small className="muted">Riders padrão herdados (técnico e camarim), exclusividade, passagem de som e ensaio</small>
              </div>

              {shows.length === 0 ? (
                <p className="muted">Adicione um artista para ajustar riders e condições especiais.</p>
              ) : (
                shows.map(s => {
                  const a = artistMap.get(s.artistId);
                  const hasTechDefault = Boolean(a?.defaultRiderTitle || a?.defaultRiderText);
                  const hasHospDefault = Boolean(a?.defaultHospitalityRiderTitle || a?.defaultHospitalityRiderText);
                  const techCleared = s.riderCustomized && !s.riderTitle.trim() && !s.riderText.trim();
                  const hospCleared = s.hospitalityRiderCustomized && !s.hospitalityRiderTitle.trim() && !s.hospitalityRiderText.trim();
                  const riderSummary = [
                    techCleared
                      ? 'Sem rider técnico neste show'
                      : s.riderTitle.trim() || s.riderText.trim()
                        ? (s.riderCustomized ? 'Rider técnico personalizado' : `Técnico: ${s.riderTitle}`)
                        : null,
                    hospCleared
                      ? 'Sem rider de camarim neste show'
                      : s.hospitalityRiderTitle.trim() || s.hospitalityRiderText.trim()
                        ? (s.hospitalityRiderCustomized ? 'Camarim personalizado' : `Camarim: ${s.hospitalityRiderTitle}`)
                        : null,
                  ].filter(Boolean).join(' · ') || 'Sem riders cadastrados';
                  return (
                    <details key={s.key} className="sub-card" open={shows.length === 1}>
                      <summary style={{ fontWeight: 700 }}>
                        {a?.name} · {riderSummary}
                      </summary>
                      <div className="stack" style={{ marginTop: 10 }}>
                        <div className="section-head">
                          <strong>Rider técnico</strong>
                          <div className="actions">
                            {(s.riderTitle.trim() || s.riderText.trim()) && (
                              <button
                                type="button"
                                className="button small quiet"
                                onClick={() =>
                                  updateShow(s.artistId, {
                                    riderTitle: '',
                                    riderText: '',
                                    riderCustomized: true,
                                  })
                                }
                              >
                                Sem rider técnico neste show
                              </button>
                            )}
                            {hasTechDefault && s.riderCustomized && (
                              <button
                                type="button"
                                className="button small quiet"
                                onClick={() =>
                                  updateShow(s.artistId, {
                                    riderTitle: a?.defaultRiderTitle ?? '',
                                    riderText: a?.defaultRiderText ?? '',
                                    riderCustomized: false,
                                  })
                                }
                              >
                                Restaurar padrão do artista
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="fields grid">
                          <label>
                            Título do rider técnico
                            <input
                              type="text"
                              value={s.riderTitle}
                              maxLength={160}
                              placeholder={techCleared ? 'Sem rider técnico neste show' : 'Ex.: Rider Técnico 2026'}
                              onChange={e => updateShow(s.artistId, { riderTitle: e.target.value, riderCustomized: true })}
                            />
                          </label>
                        </div>
                        <label>
                          Texto do rider técnico para este show
                          <textarea
                            value={s.riderText}
                            rows={3}
                            maxLength={4000}
                            placeholder="Som, iluminação, palco e equipamentos técnicos."
                            onChange={e => updateShow(s.artistId, { riderText: e.target.value, riderCustomized: true })}
                          />
                        </label>

                        <div className="separated stack">
                          <div className="section-head">
                            <strong>Rider de camarim</strong>
                            <div className="actions">
                              {(s.hospitalityRiderTitle.trim() || s.hospitalityRiderText.trim()) && (
                                <button
                                  type="button"
                                  className="button small quiet"
                                  onClick={() =>
                                    updateShow(s.artistId, {
                                      hospitalityRiderTitle: '',
                                      hospitalityRiderText: '',
                                      hospitalityRiderCustomized: true,
                                    })
                                  }
                                >
                                  Sem rider de camarim neste show
                                </button>
                              )}
                              {hasHospDefault && s.hospitalityRiderCustomized && (
                                <button
                                  type="button"
                                  className="button small quiet"
                                  onClick={() =>
                                    updateShow(s.artistId, {
                                      hospitalityRiderTitle: a?.defaultHospitalityRiderTitle ?? '',
                                      hospitalityRiderText: a?.defaultHospitalityRiderText ?? '',
                                      hospitalityRiderCustomized: false,
                                    })
                                  }
                                >
                                  Restaurar padrão do artista
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="fields grid">
                            <label>
                              Título do rider de camarim (opcional)
                              <input
                                type="text"
                                value={s.hospitalityRiderTitle}
                                maxLength={160}
                                placeholder={hospCleared ? 'Sem rider de camarim neste show' : 'Ex.: Rider de Camarim 2026'}
                                onChange={e =>
                                  updateShow(s.artistId, {
                                    hospitalityRiderTitle: e.target.value,
                                    hospitalityRiderCustomized: true,
                                  })
                                }
                              />
                            </label>
                          </div>
                          <label>
                            Texto do rider de camarim para este show
                            <textarea
                              value={s.hospitalityRiderText}
                              rows={3}
                              maxLength={4000}
                              placeholder="Hospitalidade, alimentação, bebidas e estrutura de camarim."
                              onChange={e =>
                                updateShow(s.artistId, {
                                  hospitalityRiderText: e.target.value,
                                  hospitalityRiderCustomized: true,
                                })
                              }
                            />
                          </label>
                        </div>

                        <label className="check-inline">
                          <input
                            type="checkbox"
                            checked={s.exclusivityActive}
                            onChange={e => updateShow(s.artistId, { exclusivityActive: e.target.checked })}
                          />
                          Registrar cláusula de exclusividade
                        </label>
                        {s.exclusivityActive && (
                          <div className="fields grid">
                            <label>
                              Raio / abrangência
                              <input type="text" value={s.exclusivityScope} maxLength={160} placeholder="Ex.: Raio de 100 km" onChange={e => updateShow(s.artistId, { exclusivityScope: e.target.value })} />
                            </label>
                            <DatePickerInput
                              label="Início da exclusividade"
                              value={s.exclusivityStart}
                              onChange={nextIso => updateShow(s.artistId, { exclusivityStart: nextIso })}
                            />
                            <DatePickerInput
                              label="Fim da exclusividade"
                              value={s.exclusivityEnd}
                              onChange={nextIso => updateShow(s.artistId, { exclusivityEnd: nextIso })}
                            />
                            <label>
                              Observação de exclusividade
                              <input type="text" value={s.exclusivityNote} maxLength={1000} onChange={e => updateShow(s.artistId, { exclusivityNote: e.target.value })} />
                            </label>
                          </div>
                        )}

                        <label className="check-inline">
                          <input
                            type="checkbox"
                            checked={s.soundcheckActive}
                            onChange={e => updateShow(s.artistId, { soundcheckActive: e.target.checked })}
                          />
                          Passagem de som prevista
                        </label>
                        {s.soundcheckActive && (
                          <div className="fields grid">
                            <DatePickerInput
                              label="Data da passagem de som"
                              value={s.soundcheckDate}
                              onChange={nextIso => updateShow(s.artistId, { soundcheckDate: nextIso })}
                            />
                            <label>
                              Horário
                              <input
                                type="text"
                                inputMode="numeric"
                                value={s.soundcheckTime}
                                placeholder="Ex.: 16:00"
                                onChange={e => updateShow(s.artistId, { soundcheckTime: e.target.value })}
                                onBlur={e => updateShow(s.artistId, { soundcheckTime: normalizeSmartTime(e.target.value) })}
                              />
                            </label>
                            <label>
                              Observação
                              <input type="text" value={s.soundcheckNote} maxLength={1000} onChange={e => updateShow(s.artistId, { soundcheckNote: e.target.value })} />
                            </label>
                          </div>
                        )}

                        <label className="check-inline">
                          <input
                            type="checkbox"
                            checked={s.rehearsalActive}
                            onChange={e => updateShow(s.artistId, { rehearsalActive: e.target.checked })}
                          />
                          Ensaio previsto
                        </label>
                        {s.rehearsalActive && (
                          <div className="fields grid">
                            <DatePickerInput
                              label="Data do ensaio"
                              value={s.rehearsalDate}
                              onChange={nextIso => updateShow(s.artistId, { rehearsalDate: nextIso })}
                            />
                            <label>
                              Horário
                              <input
                                type="text"
                                inputMode="numeric"
                                value={s.rehearsalTime}
                                placeholder="Ex.: 14:00"
                                onChange={e => updateShow(s.artistId, { rehearsalTime: e.target.value })}
                                onBlur={e => updateShow(s.artistId, { rehearsalTime: normalizeSmartTime(e.target.value) })}
                              />
                            </label>
                            <label>
                              Observação
                              <input type="text" value={s.rehearsalNote} maxLength={1000} onChange={e => updateShow(s.artistId, { rehearsalNote: e.target.value })} />
                            </label>
                          </div>
                        )}
                      </div>
                    </details>
                  );
                })
              )}
            </section>
          </div>

          {/* Sticky Summary Rail */}
          <aside className="summary-rail" aria-label="Resumo da negociação">
            <section className="panel inset stack">
              <h2>Resumo do acordo</h2>
              <div className="deal-total">
                <small>Valor comercial</small>
                <strong>{formatMoney(resolvedTotalCents)}</strong>
              </div>
              <dl className="info-grid deal-overview">
                <div>
                  <dt>Artistas</dt>
                  <dd>{shows.length ? shows.map(s => artistMap.get(s.artistId)?.name).join(' + ') : 'Nenhum escolhido'}</dd>
                </div>
                <div>
                  <dt>Cliente</dt>
                  <dd>{clients.find(c => c.id === clientId)?.name ?? 'Não selecionado'}</dd>
                </div>
                <div>
                  <dt>Evento</dt>
                  <dd>{eventTitle.trim() || 'Em branco'}</dd>
                </div>
                <div>
                  <dt>Data comercial</dt>
                  <dd>{[...new Set(shows.map(s => s.commercialDate ? formatDateBr(s.commercialDate) : 'A definir'))].join(' · ') || 'A definir'}</dd>
                </div>
                <div>
                  <dt>Local</dt>
                  <dd>{venues.find(v => v.id === venueId)?.name || city || 'A definir'}</dd>
                </div>
                <div>
                  <dt>Parcelas</dt>
                  <dd>
                    {installments.length
                      ? `${installments.length} parcela(s) · ${formatMoney(installmentPreview.plan?.sum ?? null)}`
                      : 'Nenhuma informada'}
                  </dd>
                </div>
              </dl>

              {shows.some(s => s.overnight) && (
                <div className="r52-night">
                  Inclui apresentação em <strong>madrugada seguinte (D+1)</strong>.
                </div>
              )}



              {error && <p className="notice error" role="alert">{error}</p>}

              <div className="stack">
                <button type="submit" className="button primary" disabled={pending || leaving}>
                  {pending ? 'Salvando negociação…' : 'Salvar negociação'}
                </button>
                <DraftLink href="/comercial" className="button">Cancelar</DraftLink>
              </div>
            </section>
          </aside>
        </div>
      </form>

      {/* Contextual Modal: + Novo cliente (preserves draft!) */}
      <ModalDialog
        open={clientModalOpen}
        onClose={() => { if (!ncPending) resetClientModal(); }}
        title="Novo cliente"
        subtitle="O cliente será salvo na sua carteira e selecionado automaticamente nesta negociação."
        editable
        dirty={Boolean(ncName || ncPhone || ncEmail || ncDocumentType || ncDocumentNumber || ncDocumentCountry || addressDirty(clientAddress))}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="inline-client-form" className="button primary" disabled={ncPending}>
              {ncPending ? 'Salvando…' : 'Salvar e selecionar cliente'}
            </button>
          </>
        }
      >
        <form id="inline-client-form" className="form-body" onSubmit={createInlineClient}>
          <label>
            Nome ou razão social *
            <input type="text" value={ncName} required maxLength={160} onChange={e => setNcName(e.target.value)} />
          </label>
          <div className="fields grid">
            <label>
              Telefone
              <input type="tel" value={ncPhone} maxLength={60} onChange={e => setNcPhone(e.target.value)} />
            </label>
            <label>
              E-mail
              <input type="email" value={ncEmail} maxLength={254} onChange={e => setNcEmail(e.target.value)} />
            </label>
          </div>
          <div className="fields grid">
            <label>Tipo de documento<input value={ncDocumentType} maxLength={60} placeholder="CPF, CNPJ, passaporte..." onChange={e => setNcDocumentType(e.target.value)} /></label>
            <label>Número do documento<input value={ncDocumentNumber} maxLength={80} onChange={e => setNcDocumentNumber(e.target.value)} /></label>
            <label>País do documento<input value={ncDocumentCountry} maxLength={80} onChange={e => setNcDocumentCountry(e.target.value)} /></label>
          </div>
          <AddressFields value={clientAddress} onChange={setClientAddress} regionLabel="Estado / região" />
          {ncError && <p className="notice error" role="alert">{ncError}</p>}
        </form>
      </ModalDialog>

      {/* Contextual Modal: + Novo local (preserves draft!) */}
      <ModalDialog
        open={venueModalOpen}
        onClose={() => { if (!nvPending) resetVenueModal(); }}
        title="Novo local"
        subtitle="O local será salvo no cadastro compartilhado e vinculado automaticamente a este show."
        editable
        dirty={Boolean(nvName || addressDirty(venueAddress))}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="inline-venue-form" className="button primary" disabled={nvPending}>
              {nvPending ? 'Salvando…' : 'Salvar e selecionar local'}
            </button>
          </>
        }
      >
        <form id="inline-venue-form" className="form-body" onSubmit={createInlineVenue}>
          <label>
            Nome do local *
            <input type="text" value={nvName} required maxLength={160} onChange={e => setNvName(e.target.value)} />
          </label>
          <AddressFields value={venueAddress} onChange={setVenueAddress} regionLabel="Estado / região" />
          {nvError && <p className="notice error" role="alert">{nvError}</p>}
        </form>
      </ModalDialog>
    </>
  );
}
