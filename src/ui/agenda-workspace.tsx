'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { DatePickerInput } from './date-picker';
import { formatDateBr, formatMoney, formatShowTiming, postCommand, statusMeta } from './format';
import { ModalDialog } from './modal-dialog';

export type AgendaShowItem = {
  id: string;
  dealId: string;
  artistId: string;
  artistName: string;
  title: string;
  commercialDate: string | null;
  clockTime: string | null;
  overnight: boolean;
  effectiveDate: string | null;
  durationMinutes: number | null;
  venueName: string | null;
  city: string | null;
  region: string | null;
  phase: string;
  confirmed: boolean;
  statusKey: string;
  ownerName: string;
  canOpenCommercial: boolean;
  canOpenProduction?: boolean;
  ownFeeCents: string | null;
  radarCount: number;
  radarAlerts: Array<{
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
  isArtistOnly: boolean;
};

export type AgendaUnavailability = {
  id: string;
  artistId: string;
  artistName: string;
  date: string;
  reason: string | null;
  canRemove: boolean;
  revision: number;
};

export type AgendaArtistOption = {
  id: string;
  name: string;
  canDeclareUnavailability: boolean;
};

type Props = {
  initialItems: AgendaShowItem[];
  initialUnavailabilities: AgendaUnavailability[];
  artists: AgendaArtistOption[];
  today: string;
  initialDate?: string;
  context: string | null;
  canSell: boolean;
};

type ViewMode = 'month' | 'week' | 'day' | 'list';

const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIndex, day));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function parseIso(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: m - 1, day: d };
}

function addDays(iso: string, delta: number): string {
  const { year, month, day } = parseIso(iso);
  return toIsoDate(year, month, day + delta);
}

function buildMonthGrid(year: number, month: number): Array<{ iso: string; day: number; inMonth: boolean }> {
  const first = new Date(Date.UTC(year, month, 1));
  const startDow = first.getUTCDay();
  const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(Date.UTC(year, month, 1 - startDow + i));
    cells.push({
      iso: toIsoDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === month,
    });
  }
  return cells;
}

function buildWeekDays(anchorIso: string): string[] {
  const { year, month, day } = parseIso(anchorIso);
  const d = new Date(Date.UTC(year, month, day));
  const dow = d.getUTCDay();
  const start = addDays(anchorIso, -dow);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

function monthTitle(year: number, month: number): string {
  const raw = new Date(Date.UTC(year, month, 15)).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function chipTone(statusKey: string): string {
  if (statusKey === 'CONFIRMED') return 'confirmed';
  if (statusKey === 'NEGOTIATION') return 'negotiation';
  return 'other';
}

export function AgendaWorkspace({
  initialItems,
  initialUnavailabilities,
  artists,
  today,
  initialDate,
  context,
  canSell,
}: Props) {
  const searchParams = useSearchParams();
  const [initialAnchor] = useState(() => {
    const paramDate = searchParams.get('data');
    if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) return paramDate;
    if (initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)) return initialDate;
    const nextUpcoming = initialItems.find(i => i.commercialDate && i.commercialDate >= today)?.commercialDate;
    return nextUpcoming ?? today;
  });
  const [initialYm] = useState(() => initialAnchor.slice(0, 7));

  const parsedAnchor = parseIso(initialAnchor);
  const [items, setItems] = useState<AgendaShowItem[]>(initialItems);
  const [unavailabilities, setUnavailabilities] = useState<AgendaUnavailability[]>(initialUnavailabilities);
  const [view, setView] = useState<ViewMode>(() => {
    const v = searchParams.get('visao');
    return v === 'month' || v === 'week' || v === 'day' || v === 'list' ? v : 'month';
  });
  const [cursorYear, setCursorYear] = useState(() => {
    const m = searchParams.get('mes');
    return m && /^\d{4}-\d{2}$/.test(m) ? Number(m.slice(0, 4)) : parsedAnchor.year;
  });
  const [cursorMonth, setCursorMonth] = useState(() => {
    const m = searchParams.get('mes');
    return m && /^\d{4}-\d{2}$/.test(m) ? Number(m.slice(5, 7)) - 1 : parsedAnchor.month;
  });
  const [selectedDate, setSelectedDate] = useState(initialAnchor);
  const [artistFilter, setArtistFilter] = useState(() => searchParams.get('artista') ?? '');
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || 'ACTIVE_DEFAULT');
  const [listScope, setListScope] = useState<'all' | 'month'>(() => (searchParams.get('recorte') === 'mes' ? 'month' : 'all'));
  const [activeShow, setActiveShow] = useState<AgendaShowItem | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const sp = new URLSearchParams();
    if (view !== 'month') sp.set('visao', view);
    if (artistFilter) sp.set('artista', artistFilter);
    if (statusFilter && statusFilter !== 'ACTIVE_DEFAULT') sp.set('status', statusFilter);
    if (selectedDate !== initialAnchor) sp.set('data', selectedDate);
    const ym = `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`;
    if (ym !== initialYm) sp.set('mes', ym);
    if (view === 'list' && listScope === 'month') sp.set('recorte', 'mes');
    const nextUrl = sp.toString() ? `${window.location.pathname}?${sp.toString()}` : window.location.pathname;
    if (nextUrl !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [view, artistFilter, statusFilter, selectedDate, cursorYear, cursorMonth, listScope, initialAnchor, initialYm]);

  // Unavailability modal state (S82)
  const manageableArtists = useMemo(() => artists.filter(a => a.canDeclareUnavailability), [artists]);
  const [unavailOpen, setUnavailOpen] = useState(false);
  const [unavailArtistId, setUnavailArtistId] = useState(manageableArtists[0]?.id ?? '');
  const [unavailDate, setUnavailDate] = useState(initialAnchor);
  const [unavailReason, setUnavailReason] = useState('');
  const [unavailDirty, setUnavailDirty] = useState(false);
  const [unavailError, setUnavailError] = useState('');
  const [unavailPending, setUnavailPending] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function reloadAgenda() {
    const res = await fetch('/api/foundation/agenda', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        items: AgendaShowItem[];
        unavailabilities: AgendaUnavailability[];
      };
      setItems(data.items);
      setUnavailabilities(data.unavailabilities);
    }
  }

  const filteredShows = useMemo(
    () =>
      items.filter(item => {
        if (artistFilter && item.artistId !== artistFilter) return false;
        if (statusFilter === 'ACTIVE_DEFAULT') {
          if (item.statusKey === 'CANCELED' || item.statusKey === 'EXPIRED' || item.statusKey === 'HISTORICAL') {
            return false;
          }
        } else if (statusFilter !== 'ALL' && item.statusKey !== statusFilter) {
          return false;
        }
        return true;
      }),
    [items, artistFilter, statusFilter],
  );

  const filteredBlocks = useMemo(
    () => unavailabilities.filter(b => !artistFilter || b.artistId === artistFilter),
    [unavailabilities, artistFilter],
  );

  const showsByDate = useMemo(() => {
    const map = new Map<string, AgendaShowItem[]>();
    for (const s of filteredShows) {
      const key = s.commercialDate ?? 'TBD';
      const arr = map.get(key) ?? [];
      arr.push(s);
      map.set(key, arr);
    }
    return map;
  }, [filteredShows]);

  const blocksByDate = useMemo(() => {
    const map = new Map<string, AgendaUnavailability[]>();
    for (const b of filteredBlocks) {
      const arr = map.get(b.date) ?? [];
      arr.push(b);
      map.set(b.date, arr);
    }
    return map;
  }, [filteredBlocks]);

  const cells = useMemo(() => buildMonthGrid(cursorYear, cursorMonth), [cursorYear, cursorMonth]);
  const weekDays = useMemo(() => buildWeekDays(selectedDate), [selectedDate]);
  const selectedDayShows = showsByDate.get(selectedDate) ?? [];
  const selectedDayBlocks = blocksByDate.get(selectedDate) ?? [];
  // E71-R04: apenas compromissos ativos ou adiados sem data entram em "Sem data comercial definida" (nunca cancelados ou encerrados).
  const tbdShows = (showsByDate.get('TBD') ?? []).filter(
    s => s.phase === 'ACTIVE' || s.phase === 'POSTPONED',
  );

  const currentMonthKey = `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`;
  const monthScopedShows = useMemo(
    () => filteredShows.filter(s => s.commercialDate?.startsWith(currentMonthKey)),
    [filteredShows, currentMonthKey],
  );
  const monthScopedBlocks = useMemo(
    () => filteredBlocks.filter(b => b.date.startsWith(currentMonthKey)),
    [filteredBlocks, currentMonthKey],
  );
  const visibleListShows = listScope === 'month' ? monthScopedShows : filteredShows;
  const visibleListBlocks = listScope === 'month' ? monthScopedBlocks : filteredBlocks;

  function shiftMonth(delta: number) {
    const d = new Date(Date.UTC(cursorYear, cursorMonth + delta, 1));
    setCursorYear(d.getUTCFullYear());
    setCursorMonth(d.getUTCMonth());
    if (view === 'list') setListScope('month');
  }

  function jumpToday() {
    const p = parseIso(today);
    setCursorYear(p.year);
    setCursorMonth(p.month);
    setSelectedDate(today);
  }

  function selectDate(iso: string) {
    setSelectedDate(iso);
    const p = parseIso(iso);
    setCursorYear(p.year);
    setCursorMonth(p.month);
  }

  function openUnavailabilityModal(dateIso?: string) {
    setUnavailArtistId(manageableArtists[0]?.id ?? '');
    setUnavailDate(dateIso ?? selectedDate);
    setUnavailReason('');
    setUnavailError('');
    setUnavailDirty(false);
    setUnavailOpen(true);
  }

  async function submitUnavailability(event: FormEvent) {
    event.preventDefault();
    if (!unavailArtistId || !unavailDate || !unavailReason.trim()) {
      setUnavailError('Informe o artista, a data e o motivo da indisponibilidade.');
      return;
    }
    setUnavailError('');
    setUnavailPending(true);
    try {
      await postCommand({
        action: 'unavailability.create',
        context,
        artistId: unavailArtistId,
        date: unavailDate,
        reason: unavailReason.trim(),
      });
      await reloadAgenda();
      selectDate(unavailDate);
      setUnavailOpen(false);
      setUnavailDirty(false);
      setNotice(`Indisponibilidade registrada para ${formatDateBr(unavailDate)}.`);
    } catch (err) {
      setUnavailError(err instanceof Error ? err.message : 'Não foi possível registrar a indisponibilidade.');
    } finally {
      setUnavailPending(false);
    }
  }

  async function removeUnavailability(block: AgendaUnavailability) {
    if (!window.confirm(`Remover a indisponibilidade de ${block.artistName} em ${formatDateBr(block.date)}?`)) return;
    setRemovingId(block.id);
    setNotice('');
    try {
      await postCommand({
        action: 'unavailability.remove',
        context,
        id: block.id,
        revision: block.revision,
        reason: 'Data liberada pela agenda',
      });
      await reloadAgenda();
      setNotice(`Indisponibilidade de ${block.artistName} em ${formatDateBr(block.date)} removida.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Não foi possível remover a indisponibilidade.');
    } finally {
      setRemovingId(null);
    }
  }

  function renderShowButton(show: AgendaShowItem) {
    const meta = statusMeta(show.statusKey);
    return (
      <button
        key={show.id}
        type="button"
        className="show-row"
        onClick={() => setActiveShow(show)}
      >
        <div className="show-row-top">
          <strong>{show.artistName} · {show.title}</strong>
          <span className={`pill ${meta.tone}`}>{meta.label}</span>
        </div>
        <small className="muted">
          {formatShowTiming(show.commercialDate, show.clockTime, show.overnight, show.effectiveDate)}
          {show.city ? ` · ${show.city}${show.region ? '/' + show.region : ''}` : ''}
        </small>
        {(show.overnight || show.radarCount > 0 || show.unavailableWarning) && (
          <div className="actions" style={{ marginTop: 2 }}>
            {show.overnight && (
              <span className="pill night">Madrugada seguinte · {formatDateBr(show.effectiveDate)}</span>
            )}
            {show.radarCount > 0 && (
              <span className="pill negotiation">
                Radar: {show.radarCount} {show.radarCount === 1 ? 'agenda próxima' : 'agendas próximas'}
              </span>
            )}
            {show.unavailableDefinite && (
              <span className="pill danger">Indisponibilidade na data comercial</span>
            )}
            {!show.unavailableDefinite && show.unavailableLogisticsNotice && (
              <span className="pill negotiation">Aviso logístico D+1</span>
            )}
          </div>
        )}
      </button>
    );
  }

  return (
    <>
      <header className="heading">
        <div>
          <p className="eyebrow">Operação</p>
          <h1>Agenda</h1>
          <p className="subtitle">Acompanhe shows confirmados, negociações em aberto e datas indisponíveis por artista.</p>
        </div>
        <div className="actions">
          {manageableArtists.length > 0 && (
            <button type="button" className="button" onClick={() => openUnavailabilityModal(selectedDate)}>
              Informar indisponibilidade
            </button>
          )}
          {canSell && (
            <Link href="/comercial/novo" prefetch={false} className="button primary">
              + Novo Show
            </Link>
          )}
        </div>
      </header>

      {notice && <p className="notice success" role="status">{notice}</p>}

      <search className="filter-panel" aria-label="Filtros da agenda">
        <div className="filter-grid">
          <label>
            Artista
            <select value={artistFilter} onChange={e => setArtistFilter(e.target.value)}>
              <option value="">Todos os artistas</option>
              {artists.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label>
            Situação
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="ACTIVE_DEFAULT">Ativos (padrão)</option>
              <option value="ALL">Todas (inclui cancelados/encerradas)</option>
              <option value="CONFIRMED">Confirmado</option>
              <option value="NEGOTIATION">Em negociação</option>
              <option value="POSTPONED">Adiado</option>
              <option value="CANCELED">Cancelado</option>
              <option value="EXPIRED">Encerrada</option>
              <option value="HISTORICAL">Histórico tardio</option>
            </select>
          </label>
          <div className="filter-actions">
            {(artistFilter || statusFilter !== 'ACTIVE_DEFAULT') && (
              <button
                type="button"
                className="button"
                onClick={() => { setArtistFilter(''); setStatusFilter('ACTIVE_DEFAULT'); }}
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>
      </search>

      <div className="agenda-toolbar">
        <div className="month-nav">
          <button
            type="button"
            className="button small"
            aria-label={view === 'week' ? 'Semana anterior' : view === 'day' ? 'Dia anterior' : 'Mês anterior'}
            onClick={() => {
              if (view === 'week') selectDate(addDays(selectedDate, -7));
              else if (view === 'day') selectDate(addDays(selectedDate, -1));
              else shiftMonth(-1);
            }}
          >
            ‹
          </button>
          <span className="month-label">
            {view === 'day'
              ? formatDateBr(selectedDate)
              : view === 'list' && listScope === 'all'
                ? 'Todos os períodos'
                : monthTitle(cursorYear, cursorMonth)}
          </span>
          <button
            type="button"
            className="button small"
            aria-label={view === 'week' ? 'Próxima semana' : view === 'day' ? 'Próximo dia' : 'Próximo mês'}
            onClick={() => {
              if (view === 'week') selectDate(addDays(selectedDate, 7));
              else if (view === 'day') selectDate(addDays(selectedDate, 1));
              else shiftMonth(1);
            }}
          >
            ›
          </button>
          <button type="button" className="button small" onClick={jumpToday}>Hoje</button>
        </div>

        <div className="view-switch" role="group" aria-label="Visualização da agenda">
          {(
            [
              ['month', 'Mês'],
              ['week', 'Semana'],
              ['day', 'Dia'],
              ['list', 'Lista'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === 'month' && (
        <div className="agenda-layout">
          <section className="calendar-shell" aria-label="Calendário mensal">
            <div className="weekdays">
              {weekdays.map(w => <span key={w}>{w}</span>)}
            </div>
            <div className="calendar-grid">
              {cells.map(cell => {
                const dayShows = showsByDate.get(cell.iso) ?? [];
                const dayBlocks = blocksByDate.get(cell.iso) ?? [];
                const entries = [
                  ...dayShows.map(s => ({
                    key: `s-${s.id}`,
                    tone: chipTone(s.statusKey),
                    text: `${s.clockTime ?? 'A def.'} ${s.artistName}`,
                  })),
                  ...dayBlocks.map(b => ({
                    key: `b-${b.id}`,
                    tone: 'blocked',
                    text: `Indisp. · ${b.artistName}`,
                  })),
                ];
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    className={`day-cell${cell.inMonth ? '' : ' outside'}${selectedDate === cell.iso ? ' selected' : ''}`}
                    aria-label={`${formatDateBr(cell.iso)}, ${entries.length} ${entries.length === 1 ? 'registro' : 'registros'}`}
                    aria-pressed={selectedDate === cell.iso}
                    onClick={() => setSelectedDate(cell.iso)}
                  >
                    <span className="day-num">
                      <span className={cell.iso === today ? 'day-today' : undefined}>{cell.day}</span>
                      {entries.length > 0 && <small className="muted">{entries.length}</small>}
                    </span>
                    {entries.slice(0, 2).map(e => (
                      <span key={e.key} className={`day-chip ${e.tone}`} title={e.text}>{e.text}</span>
                    ))}
                    {entries.length > 2 && <span className="day-more">+{entries.length - 2}</span>}
                  </button>
                );
              })}
            </div>
            <div className="legend-row">
              <span><i className="legend-dot confirmed" aria-hidden="true" />Confirmado</span>
              <span><i className="legend-dot negotiation" aria-hidden="true" />Em negociação</span>
              <span><i className="legend-dot blocked" aria-hidden="true" />Indisponibilidade</span>
              <span><i className="legend-dot other" aria-hidden="true" />Adiado / Cancelado / Encerrada</span>
            </div>
          </section>

          <aside className="panel inset stack" aria-label={`Compromissos de ${formatDateBr(selectedDate)}`}>
            <div className="section-head">
              <div>
                <h2>{formatDateBr(selectedDate)}</h2>
                <small className="muted">
                  {selectedDayShows.length} {selectedDayShows.length === 1 ? 'apresentação' : 'apresentações'} · {selectedDayBlocks.length} {selectedDayBlocks.length === 1 ? 'indisponibilidade' : 'indisponibilidades'}
                </small>
              </div>
              {manageableArtists.length > 0 && (
                <button type="button" className="button small" onClick={() => openUnavailabilityModal(selectedDate)}>
                  + Indisponível
                </button>
              )}
            </div>

            {selectedDayBlocks.map(block => (
              <div key={block.id} className="unavail-row">
                <div>
                  <strong>Indisponibilidade · {block.artistName}</strong>
                  <small className="muted" style={{ display: 'block' }}>
                    {block.reason ?? 'Data marcada como indisponível pelo artista.'}
                  </small>
                </div>
                {block.canRemove && (
                  <button
                    type="button"
                    className="button small danger"
                    disabled={removingId === block.id}
                    onClick={() => removeUnavailability(block)}
                  >
                    {removingId === block.id ? 'Removendo…' : 'Remover'}
                  </button>
                )}
              </div>
            ))}

            {selectedDayShows.length > 0 ? (
              <div className="stack">{selectedDayShows.map(renderShowButton)}</div>
            ) : (
              selectedDayBlocks.length === 0 && (
                <p className="muted">Nenhuma apresentação ou indisponibilidade registrada nesta data comercial.</p>
              )
            )}

            {tbdShows.length > 0 && (
              <div className="separated stack">
                <h3>Sem data comercial definida ({tbdShows.length})</h3>
                {tbdShows.map(renderShowButton)}
              </div>
            )}
          </aside>
        </div>
      )}

      {view === 'week' && (
        <section className="week-grid" aria-label="Visualização semanal">
          {weekDays.map((iso, idx) => {
            const dShows = showsByDate.get(iso) ?? [];
            const dBlocks = blocksByDate.get(iso) ?? [];
            return (
              <div key={iso} className={`week-col${iso === selectedDate ? ' selected' : ''}`}>
                <button
                  type="button"
                  className="button small ghost"
                  onClick={() => setSelectedDate(iso)}
                  style={{ justifyContent: 'space-between', width: '100%' }}
                >
                  <span>{weekdays[idx]}</span>
                  <span>{formatDateBr(iso).slice(0, 5)}</span>
                </button>
                {dBlocks.map(block => (
                  <div key={block.id} className="unavail-row" style={{ padding: '8px 10px' }}>
                    <small><strong>Indisp.</strong> · {block.artistName}</small>
                  </div>
                ))}
                {dShows.length > 0 ? (
                  dShows.map(renderShowButton)
                ) : (
                  dBlocks.length === 0 && <small className="muted">Livre</small>
                )}
              </div>
            );
          })}
        </section>
      )}

      {view === 'day' && (
        <section className="panel inset stack" aria-label={`Dia ${formatDateBr(selectedDate)}`}>
          <h2>Compromissos de {formatDateBr(selectedDate)}</h2>
          {selectedDayBlocks.map(block => (
            <div key={block.id} className="unavail-row">
              <div>
                <strong>Indisponibilidade · {block.artistName}</strong>
                <small className="muted" style={{ display: 'block' }}>
                  {block.reason ?? 'Data marcada como indisponível pelo artista.'}
                </small>
              </div>
              {block.canRemove && (
                <button
                  type="button"
                  className="button small danger"
                  disabled={removingId === block.id}
                  onClick={() => removeUnavailability(block)}
                >
                  Remover
                </button>
              )}
            </div>
          ))}
          {selectedDayShows.length ? (
            selectedDayShows.map(renderShowButton)
          ) : (
            <p className="muted">Nenhuma apresentação nesta data.</p>
          )}
        </section>
      )}

      {view === 'list' && (
        <section className="panel inset stack" aria-label="Lista cronológica da agenda">
          <div className="section-head">
            <div>
              <h2>
                {listScope === 'month'
                  ? `Apresentações em ${monthTitle(cursorYear, cursorMonth)} (${visibleListShows.length})`
                  : `Todas as apresentações filtradas (${visibleListShows.length})`}
              </h2>
              <small className="muted">
                {listScope === 'month'
                  ? 'Mostrando somente o mês selecionado acima.'
                  : 'Mostrando todos os períodos nos filtros atuais.'}
              </small>
            </div>
            <div className="view-switch" role="group" aria-label="Recorte da lista">
              <button
                type="button"
                aria-pressed={listScope === 'all'}
                onClick={() => setListScope('all')}
              >
                Todos ({filteredShows.length})
              </button>
              <button
                type="button"
                aria-pressed={listScope === 'month'}
                onClick={() => setListScope('month')}
              >
                Mês ({monthScopedShows.length})
              </button>
            </div>
          </div>
          {visibleListShows.length ? (
            visibleListShows.map(renderShowButton)
          ) : (
            <p className="muted">
              {listScope === 'month'
                ? `Nenhuma apresentação em ${monthTitle(cursorYear, cursorMonth)}.`
                : 'Nenhuma apresentação corresponde aos filtros selecionados.'}
            </p>
          )}
          {visibleListBlocks.length > 0 && (
            <div className="separated stack">
              <h3>Indisponibilidades ativas ({visibleListBlocks.length})</h3>
              {visibleListBlocks.map(block => (
                <div key={block.id} className="unavail-row">
                  <div>
                    <strong>{formatDateBr(block.date)} · {block.artistName}</strong>
                    <small className="muted" style={{ display: 'block' }}>
                      {block.reason ?? 'Data marcada como indisponível pelo artista.'}
                    </small>
                  </div>
                  {block.canRemove && (
                    <button
                      type="button"
                      className="button small danger"
                      disabled={removingId === block.id}
                      onClick={() => removeUnavailability(block)}
                    >
                      Remover
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Read-only Show Summary Modal (S90) */}
      <ModalDialog
        open={activeShow !== null}
        onClose={() => setActiveShow(null)}
        title={activeShow ? `${activeShow.artistName} · ${activeShow.title}` : ''}
        subtitle={activeShow ? statusMeta(activeShow.statusKey).label : undefined}
        editable={false}
        footer={
          activeShow && (
            <>
              <button type="button" className="button" onClick={() => setActiveShow(null)}>
                Fechar
              </button>
              {activeShow.confirmed && activeShow.canOpenProduction && (
                <Link href={`/producao/${activeShow.id}`} prefetch={false} className="button">
                  Abrir Produção ›
                </Link>
              )}
              {activeShow.canOpenCommercial && (
                <Link href={`/comercial/${activeShow.dealId}`} prefetch={false} className="button primary">
                  Abrir ficha comercial
                </Link>
              )}
            </>
          )
        }
      >
        {activeShow && (
          <div className="stack">
            <dl className="info-grid">
              <div>
                <dt>Data e horário</dt>
                <dd>{formatShowTiming(activeShow.commercialDate, activeShow.clockTime, activeShow.overnight, activeShow.effectiveDate)}</dd>
              </div>
              <div>
                <dt>Situação</dt>
                <dd><span className={`pill ${statusMeta(activeShow.statusKey).tone}`}>{statusMeta(activeShow.statusKey).label}</span></dd>
              </div>
              <div>
                <dt>Local / Cidade</dt>
                <dd>{[activeShow.venueName, activeShow.city, activeShow.region].filter(Boolean).join(' · ') || 'A definir'}</dd>
              </div>
              <div>
                <dt>Responsável comercial</dt>
                <dd>{activeShow.ownerName}</dd>
              </div>
              {activeShow.durationMinutes && (
                <div>
                  <dt>Duração prevista</dt>
                  <dd>{activeShow.durationMinutes} min</dd>
                </div>
              )}
              {activeShow.ownFeeCents && (
                <div>
                  <dt>Cachê / valor da apresentação</dt>
                  <dd><strong>{formatMoney(activeShow.ownFeeCents)}</strong></dd>
                </div>
              )}
            </dl>

            {activeShow.overnight && (
              <div className="r52-night">
                <strong>Madrugada seguinte (D+1):</strong> pertence à noite comercial de{' '}
                {formatDateBr(activeShow.commercialDate)} e acontece na data efetiva{' '}
                <strong>{formatDateBr(activeShow.effectiveDate)}</strong> às {activeShow.clockTime}.
              </div>
            )}

            {activeShow.unavailableDefinite && (
              <div className="h-alert-banner danger" role="status">
                <strong>Bloqueio na data comercial:</strong> há indisponibilidade ativa do artista nesta data comercial. Novas confirmações ficam impedidas enquanto o bloqueio estiver ativo.
              </div>
            )}
            {!activeShow.unavailableDefinite && activeShow.unavailableLogisticsNotice && (
              <div className="h-alert-banner" role="status">
                <strong>Aviso informativo de logística (D+1):</strong> o artista possui indisponibilidade no dia civil seguinte. A data comercial permanece liberada para confirmação.
              </div>
            )}

            {activeShow.radarAlerts.length > 0 && (
              <div className="h-alert-banner" role="status">
                <strong>Radar de proximidade (aviso não bloqueante):</strong>
                {activeShow.radarAlerts.map((alert, i) => (
                  <span key={i}>
                    • {alert.otherTitle} em {formatDateBr(alert.otherCommercialDate)}
                    {alert.otherClockTime ? ` às ${alert.otherClockTime}` : ' (horário a definir)'}
                    {alert.otherConfirmed ? ' · confirmado' : ' · em negociação'}
                    {alert.differentCity ? ' · cidade diferente' : ''}
                  </span>
                ))}
              </div>
            )}

            {!activeShow.canOpenCommercial && (
              <p className="muted"><small>Resumo operacional de agenda. A ficha comercial permanece restrita ao escopo comercial autorizado.</small></p>
            )}
          </div>
        )}
      </ModalDialog>

      {/* Unavailability Create Modal (S82) */}
      <ModalDialog
        open={unavailOpen}
        onClose={() => setUnavailOpen(false)}
        title="Informar indisponibilidade"
        subtitle="Bloqueia novas confirmações na data e exibe aviso para o comercial sem expor o motivo."
        editable
        dirty={unavailDirty}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>Cancelar</button>
            <button type="submit" form="unavail-form" className="button primary" disabled={unavailPending}>
              {unavailPending ? 'Salvando…' : 'Registrar indisponibilidade'}
            </button>
          </>
        }
      >
        <form id="unavail-form" className="form-body" onSubmit={submitUnavailability} onChange={() => setUnavailDirty(true)}>
          <label>
            Artista
            <select
              value={unavailArtistId}
              required
              onChange={e => setUnavailArtistId(e.target.value)}
            >
              {manageableArtists.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <DatePickerInput
            label="Data indisponível"
            value={unavailDate}
            required
            onChange={nextIso => {
              setUnavailDate(nextIso);
              setUnavailDirty(true);
            }}
          />
          <label>
            Motivo (visível apenas para o artista e administração Nine)
            <textarea
              value={unavailReason}
              required
              maxLength={240}
              rows={3}
              placeholder="Ex.: Compromisso familiar, descanso de turnê ou gravação fechada."
              onChange={e => setUnavailReason(e.target.value)}
            />
          </label>
          {unavailError && <p className="notice error" role="alert">{unavailError}</p>}
        </form>
      </ModalDialog>
    </>
  );
}
