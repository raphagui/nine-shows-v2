'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  classifyPersonSearch,
  normalizeSearchText,
  personSearchHint,
  searchCatalogPeople,
  type CatalogPersonCandidate,
} from '@/domain/production';

export type PersonSearchPickerProps = {
  label: string;
  placeholder?: string;
  query: string;
  selectedPersonId: string | null;
  selectedIsNineOrg?: boolean;
  confirmNewPerson?: boolean;
  allowNineOrg?: boolean;
  allowFreeText?: boolean;
  allowCreateNew?: boolean;
  showTeamHint?: boolean;
  disabled?: boolean;
  required?: boolean;
  initialCandidates: readonly CatalogPersonCandidate[];
  remoteSearch?: { showId?: string; artistId?: string; teamId?: string };
  onQueryChange: (nextQuery: string) => void;
  onSelectPerson: (person: CatalogPersonCandidate) => void;
  onSelectNineOrg?: () => void;
  onConfirmNew?: () => void;
  onClear?: () => void;
};

export function PersonSearchPicker({
  label,
  placeholder = 'Digite para buscar no cadastro ou informar nome',
  query,
  selectedPersonId,
  selectedIsNineOrg = false,
  confirmNewPerson = false,
  allowNineOrg = false,
  allowFreeText = false,
  allowCreateNew = false,
  showTeamHint = false,
  disabled = false,
  required = false,
  initialCandidates,
  remoteSearch,
  onQueryChange,
  onSelectPerson,
  onSelectNineOrg,
  onConfirmNew,
  onClear,
}: PersonSearchPickerProps) {
  const inputId = useId();
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);

  const [focused, setFocused] = useState(false);
  const [remoteItems, setRemoteItems] = useState<CatalogPersonCandidate[]>([]);
  const [remoteTotal, setRemoteTotal] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const showId = remoteSearch?.showId;
  const artistId = remoteSearch?.artistId;
  const teamId = remoteSearch?.teamId;
  const hasRemote = Boolean(showId || artistId || teamId);

  useEffect(() => {
    if (!hasRemote || !focused || disabled || selectedPersonId || selectedIsNineOrg) return;
    const trimmed = query.trim();
    const controller = new AbortController();
    const delay = trimmed ? 160 : 0;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const sp = new URLSearchParams({ kind: 'person', q: trimmed, limit: '20' });
        if (showId) sp.set('showId', showId);
        if (artistId) sp.set('artistId', artistId);
        if (teamId) sp.set('teamId', teamId);
        const res = await fetch('/api/foundation/picker?' + sp.toString(), { signal: controller.signal, cache: 'no-store' });
        if (!res.ok) return;
        const body = (await res.json()) as { items?: CatalogPersonCandidate[]; totalCount?: number };
        if (controller.signal.aborted) return;
        if (Array.isArray(body.items)) {
          setRemoteItems(body.items);
          setRemoteTotal(typeof body.totalCount === 'number' ? body.totalCount : body.items.length);
        }
      } catch {
        // Fallback silencioso para initialCandidates
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
      setSearching(false);
    };
  }, [hasRemote, showId, artistId, teamId, focused, disabled, selectedPersonId, selectedIsNineOrg, query]);

  useEffect(() => {
    if (!focused) return;
    function onPointerDown(e: PointerEvent) {
      if (wrapRef.current && !e.composedPath().includes(wrapRef.current)) {
        setFocused(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [focused]);

  const mergedPool = useMemo(() => {
    const byId = new Map<string, CatalogPersonCandidate>();
    for (const p of initialCandidates) byId.set(p.id, p);
    for (const p of remoteItems) byId.set(p.id, p);
    return [...byId.values()];
  }, [initialCandidates, remoteItems]);

  const selectedObj = useMemo(
    () => (selectedPersonId ? mergedPool.find(p => p.id === selectedPersonId) ?? null : null),
    [mergedPool, selectedPersonId],
  );

  const localResult = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return { exact: [] as CatalogPersonCandidate[], ordered: mergedPool.slice(0, 8) };
    }
    const found = searchCatalogPeople(mergedPool, trimmed);
    const n = normalizeSearchText(trimmed);
    const refMatches = mergedPool.filter(
      p => !found.ordered.some(x => x.id === p.id) && p.reference && normalizeSearchText(p.reference).includes(n),
    );
    return {
      exact: found.exact,
      ordered: [...found.ordered, ...refMatches].slice(0, 8),
    };
  }, [mergedPool, query]);

  const searchState = useMemo(
    () =>
      classifyPersonSearch(mergedPool, {
        selectedPersonId,
        query,
        confirmNewPerson,
      }),
    [mergedPool, selectedPersonId, query, confirmNewPerson],
  );

  const showDropdown =
    focused &&
    !disabled &&
    !selectedPersonId &&
    !selectedIsNineOrg &&
    !confirmNewPerson &&
    (localResult.ordered.length > 0 || (allowNineOrg && (!query.trim() || 'nine shows'.includes(normalizeSearchText(query)))) || searching);

  const totalCatalogHint =
    remoteTotal !== null && remoteTotal > localResult.ordered.length
      ? `Mostrando ${localResult.ordered.length} de ${remoteTotal} cadastros · digite para refinar`
      : null;

  function choosePerson(p: CatalogPersonCandidate) {
    onSelectPerson(p);
    setFocused(false);
    setActiveIndex(-1);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      if (focused) {
        e.preventDefault();
        e.stopPropagation();
        setFocused(false);
      }
      return;
    }
    if (!showDropdown) {
      if (e.key === 'Enter') e.preventDefault();
      return;
    }
    const count = localResult.ordered.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(prev => (count === 0 ? -1 : (prev + 1) % count));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(prev => (count === 0 ? -1 : prev <= 0 ? count - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && localResult.ordered[activeIndex]) {
        choosePerson(localResult.ordered[activeIndex]);
      }
    }
  }

  const hintText = showTeamHint ? personSearchHint(searchState, selectedObj?.name) : '';

  return (
    <div
      className="psp-wrap"
      ref={wrapRef}
      onBlur={e => {
        if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) {
          setFocused(false);
          setSearching(false);
        }
      }}
    >
      <label htmlFor={inputId} className="psp-label">{label}</label>
      <div className="psp-input-row">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? listId : undefined}
          autoComplete="off"
          value={selectedIsNineOrg ? 'Nine Shows' : query}
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          onFocus={() => setFocused(true)}
          onKeyDown={handleKeyDown}
          onChange={e => {
            onQueryChange(e.target.value);
            setFocused(true);
            setActiveIndex(-1);
          }}
        />
        {(selectedPersonId || selectedIsNineOrg) && !disabled && onClear && (
          <button
            type="button"
            className="button quiet small psp-clear"
            aria-label={`Limpar seleção de ${label}`}
            onClick={() => {
              onClear();
              setFocused(true);
            }}
          >
            Alterar
          </button>
        )}
      </div>

      {selectedIsNineOrg && (
        <small className="psp-selected-pill">
          Recebedor institucional selecionado: <strong>Nine Shows</strong> (custo bancado pela Nine).
        </small>
      )}
      {selectedObj && !selectedIsNineOrg && (
        <small className="psp-selected-pill">
          Cadastro selecionado: <strong>{selectedObj.name}</strong>
          {selectedObj.reference ? ` · ${selectedObj.reference}` : ''}
          {selectedObj.paymentDestination ? ' · Pix preenchido do cadastro' : ''}
        </small>
      )}
      {!selectedObj && !selectedIsNineOrg && hintText && <small className="muted">{hintText}</small>}

      {showDropdown && (
        <div id={listId} className="prod-search-box psp-dropdown" role="listbox" aria-label={`Sugestões para ${label}`}>
          <div className="prod-search-head">
            <span>{searching ? 'Buscando cadastros…' : 'Cadastros encontrados'}</span>
            {totalCatalogHint && <small>{totalCatalogHint}</small>}
          </div>

          {allowNineOrg && onSelectNineOrg && (!query.trim() || 'nine shows'.includes(normalizeSearchText(query))) && (
            <button
              type="button"
              role="option"
              aria-selected={false}
              className="prod-search-opt"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                onSelectNineOrg();
                setFocused(false);
              }}
            >
              <span>
                <strong>Nine Shows</strong>
                <small className="muted"> · Custo bancado pela Nine</small>
              </span>
              <span className="link">Selecionar ›</span>
            </button>
          )}

          {localResult.ordered.map((cand, idx) => (
            <button
              key={cand.id}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              className={`prod-search-opt${idx === activeIndex ? ' active' : ''}`}
              onMouseDown={e => e.preventDefault()}
              onClick={() => choosePerson(cand)}
            >
              <span>
                <strong>{cand.name}</strong>
                {cand.reference ? <small className="muted"> · {cand.reference}</small> : null}
                {cand.paymentDestination ? <small className="psp-pix-tag">Pix cadastrado</small> : null}
              </span>
              <span className="link">Selecionar ›</span>
            </button>
          ))}

          {allowCreateNew && onConfirmNew && query.trim() && (
            <button
              type="button"
              role="option"
              aria-selected={false}
              className="prod-search-opt psp-new-opt"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                onConfirmNew();
                setFocused(false);
              }}
            >
              <span>
                {localResult.exact.length > 0
                  ? 'É outra pessoa com esse nome (criar novo cadastro)'
                  : `Usar "${query.trim()}" como novo cadastro`}
              </span>
              <span>+</span>
            </button>
          )}

          {allowFreeText && !allowCreateNew && query.trim() && (
            <div className="psp-foot-hint">
              Ou continue com <strong>&ldquo;{query.trim()}&rdquo;</strong> como destinatário eventual.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
