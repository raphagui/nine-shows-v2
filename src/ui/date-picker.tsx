'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { isCivilDate, todaySaoPaulo } from '@/domain/commercial';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;
const MONTHS_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
] as const;
const MONTHS_SHORT_PT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
] as const;

function isoToBr(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function parseDateInputToIso(raw: string): string | null {
  const s = raw.trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return isCivilDate(s) ? s : null;
  }
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (br) {
    const iso = `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
    return isCivilDate(iso) ? iso : null;
  }
  const digits = s.replace(/\D/g, '');
  if (digits.length === 8) {
    const asIso = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
    if (Number(digits.slice(0, 4)) >= 1900 && Number(digits.slice(0, 4)) <= 2200 && isCivilDate(asIso)) {
      return asIso;
    }
    const asBr = `${digits.slice(4, 8)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`;
    if (isCivilDate(asBr)) return asBr;
  }
  return null;
}

function buildCalendarDays(year: number, monthIndex: number) {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const startDow = first.getUTCDay();
  const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(Date.UTC(year, monthIndex, 1 - startDow + i));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const day = d.getUTCDate();
    cells.push({
      iso: `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      day,
      inMonth: m === monthIndex,
    });
  }
  return cells;
}

export function DatePickerInput({
  label,
  value,
  onChange,
  id,
  name,
  placeholder = 'DD/MM/AAAA',
  required = false,
  disabled = false,
  ariaLabel,
  ariaDescribedBy,
}: {
  label?: string;
  value: string;
  onChange: (nextIso: string) => void;
  id?: string;
  name?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  ariaDescribedBy?: string;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [draftText, setDraftText] = useState<string | null>(null);
  const [invalidMsg, setInvalidMsg] = useState('');

  const today = useMemo(() => todaySaoPaulo(), []);
  const anchorIso = isCivilDate(value) ? value : today;
  const [viewYear, setViewYear] = useState(() => Number(anchorIso.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(anchorIso.slice(5, 7)) - 1);

  const displayedText = draftText !== null ? draftText : isoToBr(value);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (wrapRef.current && !e.composedPath().includes(wrapRef.current)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        inputRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  function openCalendar() {
    if (disabled) return;
    const base = isCivilDate(value) ? value : today;
    setViewYear(Number(base.slice(0, 4)));
    setViewMonth(Number(base.slice(5, 7)) - 1);
    setOpen(prev => !prev);
  }

  function shiftMonth(delta: number) {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
  }

  function handleTextChange(raw: string) {
    setDraftText(raw);
    if (!raw.trim()) {
      setInvalidMsg('');
      onChange('');
      return;
    }
    const parsed = parseDateInputToIso(raw);
    if (parsed !== null) {
      setInvalidMsg('');
      onChange(parsed);
      if (parsed) {
        setViewYear(Number(parsed.slice(0, 4)));
        setViewMonth(Number(parsed.slice(5, 7)) - 1);
      }
    }
  }

  function handleBlur() {
    if (draftText === null) return;
    if (!draftText.trim()) {
      setDraftText(null);
      setInvalidMsg('');
      onChange('');
      return;
    }
    const parsed = parseDateInputToIso(draftText);
    if (parsed !== null) {
      setInvalidMsg('');
      setDraftText(null);
      onChange(parsed);
    } else {
      setInvalidMsg('Informe uma data válida no formato DD/MM/AAAA.');
    }
  }

  function selectDay(iso: string) {
    setDraftText(null);
    setInvalidMsg('');
    onChange(iso);
    setOpen(false);
    inputRef.current?.focus();
  }

  const cells = useMemo(() => buildCalendarDays(viewYear, viewMonth), [viewYear, viewMonth]);

  return (
    <div className={label ? 'dp-field dp-wrap' : 'dp-wrap'} ref={wrapRef}>
      {label && <label htmlFor={inputId} className="dp-label">{label}</label>}
      {name && <input type="hidden" name={name} value={value} />}
      <div className="dp-input-row">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className="dp-input"
          value={displayedText}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy}
          aria-invalid={invalidMsg ? 'true' : undefined}
          data-iso-value={value}
          onChange={e => handleTextChange(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={e => {
            if (e.key === 'ArrowDown' && !open && !disabled) {
              e.preventDefault();
              openCalendar();
            }
          }}
        />
        <button
          type="button"
          className="dp-trigger"
          disabled={disabled}
          aria-label="Abrir calendário"
          aria-expanded={open}
          onClick={openCalendar}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="3" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
        </button>
      </div>
      {invalidMsg && <small className="error-text" role="alert">{invalidMsg}</small>}
      {open && (
        <div className="dp-popover" role="dialog" aria-label="Escolher data">
          <div className="dp-head">
            <button type="button" className="dp-nav" aria-label="Mês anterior" onClick={() => shiftMonth(-1)}>
              ‹
            </button>
            <strong className="dp-title">
              {MONTHS_PT[viewMonth]} {viewYear}
            </strong>
            <button type="button" className="dp-nav" aria-label="Próximo mês" onClick={() => shiftMonth(1)}>
              ›
            </button>
          </div>
          <div className="dp-weekdays" aria-hidden="true">
            {WEEKDAYS.map((w, i) => (
              <span key={i}>{w}</span>
            ))}
          </div>
          <div className="dp-grid">
            {cells.map(cell => {
              const isSelected = value === cell.iso;
              const isToday = today === cell.iso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  className={`dp-day${cell.inMonth ? '' : ' outside'}${isSelected ? ' selected' : ''}${isToday ? ' today' : ''}`}
                  aria-label={isoToBr(cell.iso)}
                  aria-pressed={isSelected}
                  onClick={() => selectDay(cell.iso)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
          <div className="dp-foot">
            <button type="button" className="dp-foot-btn" onClick={() => selectDay(today)}>
              Hoje
            </button>
            {value && !required && (
              <button
                type="button"
                className="dp-foot-btn"
                onClick={() => {
                  setDraftText(null);
                  setInvalidMsg('');
                  onChange('');
                  setOpen(false);
                }}
              >
                Limpar
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function MonthPickerInput({
  label,
  value,
  onChange,
  id,
  ariaLabel = 'Mês',
}: {
  label?: string;
  value: string; // YYYY-MM or ''
  onChange: (nextMonth: string) => void;
  id?: string;
  ariaLabel?: string;
}) {
  const autoId = useId();
  const btnId = id ?? autoId;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const today = useMemo(() => todaySaoPaulo(), []);
  const [year, setYear] = useState(() => (value && /^\d{4}-\d{2}$/.test(value) ? Number(value.slice(0, 4)) : Number(today.slice(0, 4))));

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (wrapRef.current && !e.composedPath().includes(wrapRef.current)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const labelText = useMemo(() => {
    if (!value || !/^\d{4}-\d{2}$/.test(value)) return 'Todos os meses';
    const [y, m] = value.split('-').map(Number);
    return `${MONTHS_SHORT_PT[(m || 1) - 1]}/${y}`;
  }, [value]);

  return (
    <div className={label ? 'dp-field dp-wrap' : 'dp-wrap'} ref={wrapRef}>
      {label && <label htmlFor={btnId} className="dp-label">{label}</label>}
      <button
        id={btnId}
        type="button"
        className={`dp-month-btn${value ? ' active' : ''}`}
        aria-label={label ? undefined : ariaLabel}
        aria-expanded={open}
        onClick={() => {
          if (value && /^\d{4}-\d{2}$/.test(value)) setYear(Number(value.slice(0, 4)));
          setOpen(prev => !prev);
        }}
      >
        <span>{labelText}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="dp-popover dp-month-pop" role="dialog" aria-label="Escolher mês">
          <div className="dp-head">
            <button type="button" className="dp-nav" aria-label="Ano anterior" onClick={() => setYear(y => y - 1)}>
              ‹
            </button>
            <strong className="dp-title">{year}</strong>
            <button type="button" className="dp-nav" aria-label="Próximo ano" onClick={() => setYear(y => y + 1)}>
              ›
            </button>
          </div>
          <div className="dp-month-grid">
            {MONTHS_SHORT_PT.map((label, idx) => {
              const ym = `${year}-${String(idx + 1).padStart(2, '0')}`;
              const selected = value === ym;
              return (
                <button
                  key={ym}
                  type="button"
                  className={`dp-month-cell${selected ? ' selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => {
                    onChange(ym);
                    setOpen(false);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className="dp-foot">
            <button
              type="button"
              className="dp-foot-btn"
              onClick={() => {
                onChange(today.slice(0, 7));
                setOpen(false);
              }}
            >
              Este mês
            </button>
            {value && (
              <button
                type="button"
                className="dp-foot-btn"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
              >
                Todos os meses
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
