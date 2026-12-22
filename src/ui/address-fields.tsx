'use client';

import { useId, useMemo, useRef, useState } from 'react';
import {
  BRAZIL_STATES,
  COMMON_COUNTRIES,
  formatBrazilCep,
  getCitiesForBrazilUf,
  isBrazilCountry,
  lookupSyntheticCep,
  normalizeGeoText,
  resolveBrazilUfCode,
  type SyntheticCepMatch,
} from '@/domain/geo';

export type AddressValue = {
  country: string;
  region: string;
  city: string;
  postalCode: string;
  street: string;
  addressNumber: string;
  complement: string;
};

export const EMPTY_ADDRESS: AddressValue = {
  country: 'Brasil',
  region: '',
  city: '',
  postalCode: '',
  street: '',
  addressNumber: '',
  complement: '',
};

type SuggestionOption = { value: string; label: string; sub?: string };

function SearchableComboField({
  label,
  name,
  value,
  placeholder,
  maxLength,
  autoComplete,
  options,
  onChange,
}: {
  label: string;
  name?: string;
  value: string;
  placeholder?: string;
  maxLength?: number;
  autoComplete?: string;
  options: readonly SuggestionOption[];
  onChange: (next: string) => void;
}) {
  const inputId = useId();
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const filtered = useMemo(() => {
    if (!options.length) return [];
    const needle = normalizeGeoText(value);
    if (!needle) return options.slice(0, 12);
    return options
      .filter(opt => {
        const hay = normalizeGeoText(`${opt.value} ${opt.label} ${opt.sub ?? ''}`);
        return hay.includes(needle);
      })
      .slice(0, 12);
  }, [options, value]);

  const showList = open && filtered.length > 0;

  return (
    <div
      className="addr-combo"
      ref={wrapRef}
      onBlur={e => {
        if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label htmlFor={inputId}>{label}</label>
      <input
        id={inputId}
        name={name}
        type="text"
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
        role={options.length > 0 ? 'combobox' : undefined}
        aria-autocomplete={options.length > 0 ? 'list' : undefined}
        aria-expanded={options.length > 0 ? showList : undefined}
        aria-controls={showList ? listId : undefined}
        onFocus={() => {
          if (options.length > 0) setOpen(true);
        }}
        onKeyDown={e => {
          if (e.key === 'Escape' && open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
        onChange={e => {
          onChange(e.target.value);
          if (options.length > 0) setOpen(true);
        }}
      />
      {showList && (
        <div id={listId} className="addr-dropdown" role="listbox" aria-label={`Sugestões de ${label}`}>
          {filtered.map(opt => (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={normalizeGeoText(value) === normalizeGeoText(opt.value)}
              className="addr-opt"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
            >
              <span>{opt.label}</span>
              {opt.sub && <small className="muted">{opt.sub}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AddressFields({
  value,
  defaultValue,
  onChange,
  emitNames = false,
  compactLocationOnly = false,
  regionLabel = 'Estado ou região',
  postalLabel = 'CEP ou código postal',
  streetLabel = 'Logradouro',
}: {
  value?: Partial<AddressValue>;
  defaultValue?: Partial<AddressValue>;
  onChange?: (next: AddressValue) => void;
  emitNames?: boolean;
  compactLocationOnly?: boolean;
  regionLabel?: string;
  postalLabel?: string;
  streetLabel?: string;
}) {
  const isControlled = value !== undefined;
  const [internal, setInternal] = useState<AddressValue>(() => ({
    country: defaultValue?.country ?? 'Brasil',
    region: defaultValue?.region ?? '',
    city: defaultValue?.city ?? '',
    postalCode: defaultValue?.postalCode ?? '',
    street: defaultValue?.street ?? '',
    addressNumber: defaultValue?.addressNumber ?? '',
    complement: defaultValue?.complement ?? '',
  }));

  const current: AddressValue = isControlled
    ? {
        country: value.country ?? '',
        region: value.region ?? '',
        city: value.city ?? '',
        postalCode: value.postalCode ?? '',
        street: value.street ?? '',
        addressNumber: value.addressNumber ?? '',
        complement: value.complement ?? '',
      }
    : internal;

  const cepId = useId();
  const [cepFeedback, setCepFeedback] = useState('');
  const [geoNotice, setGeoNotice] = useState('');
  const [pendingCep, setPendingCep] = useState<SyntheticCepMatch | null>(null);
  const lastAutoCepRef = useRef<string>('');

  function update(patch: Partial<AddressValue>) {
    const next: AddressValue = { ...current, ...patch };
    if (!isControlled) setInternal(next);
    onChange?.(next);
  }

  function handleCountryChange(nextCountry: string) {
    const wasBrazil = isBrazilCountry(current.country);
    const willBeBrazil = isBrazilCountry(nextCountry);
    setPendingCep(null);
    setCepFeedback('');
    lastAutoCepRef.current = '';
    if (wasBrazil !== willBeBrazil && (current.region.trim() || current.city.trim() || current.postalCode.trim())) {
      setGeoNotice('País alterado: estado/região e cidade foram limpos para evitar combinação inconsistente.');
      update({
        country: nextCountry,
        region: '',
        city: '',
        postalCode: willBeBrazil ? '' : current.postalCode.replace(/^\d{5}-\d{3}$/, ''),
      });
      return;
    }
    setGeoNotice('');
    update({ country: nextCountry });
  }

  function handleRegionChange(nextRegion: string) {
    const resolved = inBrazil ? resolveBrazilUfCode(nextRegion) : null;
    const finalRegion = resolved ?? nextRegion;
    if (inBrazil) {
      const prevUf = resolveBrazilUfCode(current.region);
      if (prevUf && resolved && prevUf !== resolved && current.city.trim()) {
        setGeoNotice(`UF alterada para ${resolved}: cidade anterior limpa para seleção compatível.`);
        update({ region: finalRegion, city: '' });
        return;
      }
    }
    setGeoNotice('');
    update({ region: finalRegion });
  }

  const inBrazil = isBrazilCountry(current.country);
  const ufCode = inBrazil ? resolveBrazilUfCode(current.region) : null;

  const countryOptions = useMemo<SuggestionOption[]>(
    () => COMMON_COUNTRIES.map(c => ({ value: c, label: c })),
    [],
  );

  const stateOptions = useMemo<SuggestionOption[]>(
    () =>
      inBrazil
        ? BRAZIL_STATES.map(s => ({ value: s.code, label: `${s.code} · ${s.name}` }))
        : [],
    [inBrazil],
  );

  const cityOptions = useMemo<SuggestionOption[]>(() => {
    if (!inBrazil) return [];
    const list = getCitiesForBrazilUf(current.region);
    return list.map(city => ({ value: city, label: city, sub: ufCode ?? undefined }));
  }, [inBrazil, current.region, ufCode]);

  function applyCep(match: SyntheticCepMatch, forceOverwrite: boolean, formattedPostalCode?: string) {
    const hasConflict =
      !forceOverwrite &&
      Boolean(
        (current.street.trim() && normalizeGeoText(current.street) !== normalizeGeoText(match.street)) ||
          (current.city.trim() && normalizeGeoText(current.city) !== normalizeGeoText(match.city)) ||
          (current.region.trim() && normalizeGeoText(current.region) !== normalizeGeoText(match.region)),
      );

    if (hasConflict) {
      if (formattedPostalCode !== undefined && formattedPostalCode !== current.postalCode) {
        update({ postalCode: formattedPostalCode });
      }
      setPendingCep(match);
      setCepFeedback('');
      return;
    }

    setPendingCep(null);
    setGeoNotice('');
    update({
      country: 'Brasil',
      postalCode: match.postalCode,
      region: match.region,
      city: match.city,
      street: match.street,
    });
    setCepFeedback(`CEP preenchido pela base local: ${match.street}, ${match.city}/${match.region}. Informe número e complemento.`);
  }

  function handleCepLookup(explicitRaw?: string) {
    const raw = explicitRaw ?? current.postalCode;
    const digits = raw.replace(/\D/g, '');
    if (digits.length !== 8) {
      setPendingCep(null);
      setCepFeedback('Informe os 8 dígitos do CEP brasileiro para buscar, ou preencha o endereço manualmente.');
      return;
    }
    const found = lookupSyntheticCep(digits);
    if (!found) {
      setPendingCep(null);
      setCepFeedback('CEP não localizado na base local de ensaio. Você pode continuar preenchendo manualmente.');
      return;
    }
    applyCep(found, false, formatBrazilCep(digits));
  }

  if (compactLocationOnly) {
    return (
      <div className="stack">
        <div className="fields grid addr-compact-grid">
          <SearchableComboField
            label="País"
            name={emitNames ? 'country' : undefined}
            value={current.country}
            maxLength={80}
            placeholder="Brasil"
            autoComplete="country-name"
            options={countryOptions}
            onChange={handleCountryChange}
          />
          <SearchableComboField
            label={regionLabel}
            name={emitNames ? 'region' : undefined}
            value={current.region}
            maxLength={100}
            placeholder={inBrazil ? 'Ex.: MG, SP, BA' : 'Estado, província ou região'}
            autoComplete="address-level1"
            options={stateOptions}
            onChange={handleRegionChange}
          />
          <SearchableComboField
            label="Cidade"
            name={emitNames ? 'city' : undefined}
            value={current.city}
            maxLength={120}
            placeholder={inBrazil && ufCode ? `Cidades de ${ufCode} ou digite` : 'Ex.: Belo Horizonte'}
            autoComplete="address-level2"
            options={cityOptions}
            onChange={nextCity => {
              setGeoNotice('');
              update({ city: nextCity });
            }}
          />
        </div>
        {geoNotice && (
          <small className="muted addr-cep-msg" role="status">
            {geoNotice}
          </small>
        )}
      </div>
    );
  }

  return (
    <div className="stack addr-block">
      <div className="fields grid">
        <SearchableComboField
          label="País"
          name={emitNames ? 'country' : undefined}
          value={current.country}
          maxLength={80}
          placeholder="Brasil"
          autoComplete="country-name"
          options={countryOptions}
          onChange={handleCountryChange}
        />

        <div className="addr-cep-field">
          <label htmlFor={cepId}>{postalLabel}</label>
          <div className="addr-cep-row">
            <input
              id={cepId}
              type="text"
              name={emitNames ? 'postalCode' : undefined}
              value={current.postalCode}
              maxLength={30}
              inputMode={inBrazil ? 'numeric' : 'text'}
              autoComplete="postal-code"
              placeholder={inBrazil ? '00000-000' : 'Código postal'}
              onChange={e => {
                const raw = e.target.value;
                const formatted = inBrazil && /^[\d-\s]*$/.test(raw) ? formatBrazilCep(raw) : raw;
                setPendingCep(null);
                setCepFeedback('');
                if (inBrazil) {
                  const digits = formatted.replace(/\D/g, '');
                  if (digits.length === 8 && digits !== lastAutoCepRef.current) {
                    lastAutoCepRef.current = digits;
                    const found = lookupSyntheticCep(digits);
                    if (found) {
                      applyCep(found, false, formatted);
                      return;
                    }
                    update({ postalCode: formatted });
                    setCepFeedback('CEP não localizado na base local de ensaio. Você pode continuar preenchendo manualmente.');
                    return;
                  }
                  if (digits.length < 8) lastAutoCepRef.current = '';
                }
                update({ postalCode: formatted });
              }}
            />
            {inBrazil && (
              <button type="button" className="button small quiet" onClick={() => handleCepLookup()}>
                Buscar CEP
              </button>
            )}
          </div>
        </div>

        <SearchableComboField
          label={regionLabel}
          name={emitNames ? 'region' : undefined}
          value={current.region}
          maxLength={100}
          placeholder={inBrazil ? 'Selecione ou digite a UF (ex.: SP)' : 'Estado, província ou região'}
          autoComplete="address-level1"
          options={stateOptions}
          onChange={handleRegionChange}
        />

        <SearchableComboField
          label="Cidade"
          name={emitNames ? 'city' : undefined}
          value={current.city}
          maxLength={120}
          placeholder={inBrazil && ufCode ? `Digite ou escolha em ${ufCode}` : 'Cidade'}
          autoComplete="address-level2"
          options={cityOptions}
          onChange={nextCity => {
            setGeoNotice('');
            update({ city: nextCity });
          }}
        />

        <label>
          {streetLabel}
          <input
            type="text"
            name={emitNames ? 'street' : undefined}
            value={current.street}
            maxLength={180}
            autoComplete="street-address"
            placeholder="Rua, avenida, praça"
            onChange={e => update({ street: e.target.value })}
          />
        </label>

        <div className="addr-num-comp">
          <label>
            Número
            <input
              type="text"
              name={emitNames ? 'addressNumber' : undefined}
              value={current.addressNumber}
              maxLength={30}
              placeholder="Nº ou s/n"
              onChange={e => update({ addressNumber: e.target.value })}
            />
          </label>
          <label>
            Complemento
            <input
              type="text"
              name={emitNames ? 'complement' : undefined}
              value={current.complement}
              maxLength={100}
              placeholder="Sala, bloco, ref."
              onChange={e => update({ complement: e.target.value })}
            />
          </label>
        </div>
      </div>

      {(cepFeedback || geoNotice) && (
        <small className="muted addr-cep-msg" role="status">
          {cepFeedback || geoNotice}
        </small>
      )}

      {pendingCep && (
        <div className="h-alert-banner addr-cep-conflict" role="status">
          <div>
            <strong>Substituir endereço atual?</strong>{' '}
            <span>
              O CEP {pendingCep.postalCode} corresponde a {pendingCep.street}, {pendingCep.city}/{pendingCep.region}.
            </span>
          </div>
          <div className="actions">
            <button type="button" className="button small primary" onClick={() => applyCep(pendingCep, true)}>
              Substituir endereço
            </button>
            <button type="button" className="button small" onClick={() => setPendingCep(null)}>
              Manter atual
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
