'use client';

import { useId, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { todaySaoPaulo } from '@/domain/commercial';
import { formatRateUnits } from '@/domain/finance';
import type { CatalogPersonCandidate } from '@/domain/production';
import { DatePickerInput } from './date-picker';
import { formatDateBr, formatMoney, sendCommand } from './format';
import { ModalDialog } from './modal-dialog';
import { PersonSearchPicker } from './person-search-picker';

type CareerShareView = {
  personId: string;
  name: string;
  reference?: string | null;
  paymentDestination?: string | null;
  paymentDestinationType?: string | null;
  units: string;
  percent: string;
};

type CareerRuleView = {
  id: string;
  version: number;
  effectiveDate: string;
  artistPayeePersonId: string | null;
  artistPayeeName: string | null;
  defaultFeeUnits: string | null;
  defaultFeePercent: string;
  defaultCommissionUnits: string | null;
  defaultCommissionPercent: string;
  defaultExternalFeeMode: 'EXEMPT' | 'FIXED' | 'PERCENT';
  defaultExternalFeeAmountCents: string | null;
  defaultExternalFeePercentUnits: string | null;
  shares: CareerShareView[];
  reason: string | null;
  createdByName: string;
  createdAt: string;
};

type ShareDraft = {
  key: string;
  personId: string;
  query: string;
  percent: string;
  pixHint: string | null;
};

const SHARE_COLORS = ['#a4ce50', '#879789', '#9886bc', '#d1ad52', '#6d9aa8', '#bf7556'];

function parsePercentNumber(raw: string): number {
  const clean = raw.trim().replace('%', '').replace(',', '.');
  if (!clean) return 0;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function CareerRulePanel({
  artistId,
  context,
  canEdit,
  canManageExternalFeeDefault,
  rules,
  people,
}: {
  artistId: string;
  context: string | null;
  canEdit: boolean;
  canManageExternalFeeDefault: boolean;
  rules: CareerRuleView[];
  people: CatalogPersonCandidate[];
}) {
  const router = useRouter();
  const formId = useId();
  const latest = rules[0] ?? null;

  const [modalOpen, setModalOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [effectiveDate, setEffectiveDate] = useState(todaySaoPaulo());
  const [artistPayeePersonId, setArtistPayeePersonId] = useState(latest?.artistPayeePersonId ?? '');
  const [defaultFeePercent, setDefaultFeePercent] = useState('');
  const [defaultCommissionPercent, setDefaultCommissionPercent] = useState('');
  const [extMode, setExtMode] = useState<'EXEMPT' | 'FIXED' | 'PERCENT'>('EXEMPT');
  const [extAmount, setExtAmount] = useState('');
  const [extPercent, setExtPercent] = useState('');
  const [shares, setShares] = useState<ShareDraft[]>([]);
  const [reason, setReason] = useState('');

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [modalError, setModalError] = useState('');

  function openEditor() {
    setEffectiveDate(todaySaoPaulo());
    setArtistPayeePersonId(latest?.artistPayeePersonId ?? '');
    setDefaultFeePercent(latest?.defaultFeePercent === '—' ? '' : (latest?.defaultFeePercent ?? ''));
    setDefaultCommissionPercent(
      latest?.defaultCommissionPercent === '—' ? '' : (latest?.defaultCommissionPercent ?? ''),
    );
    setExtMode(latest?.defaultExternalFeeMode ?? 'EXEMPT');
    setExtAmount(
      latest?.defaultExternalFeeAmountCents
        ? (Number(latest.defaultExternalFeeAmountCents) / 100).toFixed(2).replace('.', ',')
        : '',
    );
    setExtPercent(
      latest?.defaultExternalFeePercentUnits
        ? formatRateUnits(BigInt(latest.defaultExternalFeePercentUnits))
        : '',
    );
    setShares(
      latest?.shares.length
        ? latest.shares.map((s, idx) => ({
            key: `s-${idx}-${s.personId}`,
            personId: s.personId,
            query: s.name,
            percent: s.percent,
            pixHint: s.paymentDestination ?? null,
          }))
        : [
            {
              key: 's-0',
              personId: people[0]?.id ?? '',
              query: people[0]?.name ?? '',
              percent: '100',
              pixHint: people[0]?.paymentDestination ?? null,
            },
          ],
    );
    setReason('');
    setModalError('');
    setMessage(null);
    setDirty(false);
    setModalOpen(true);
  }

  const totalPct = useMemo(
    () => Math.round(shares.reduce((acc, s) => acc + parsePercentNumber(s.percent), 0) * 100) / 100,
    [shares],
  );
  const isExact100 = Math.abs(totalPct - 100) < 0.005;
  const isOver100 = totalPct > 100.005;

  const selectedSharePeople = useMemo(
    () =>
      shares
        .filter(s => Boolean(s.personId))
        .map(s => ({ id: s.personId, name: s.query || people.find(p => p.id === s.personId)?.name || 'Participante' })),
    [shares, people],
  );

  async function save(e: FormEvent) {
    e.preventDefault();
    if (shares.some(s => !s.personId)) {
      setModalError('Selecione um cadastro válido para cada participante da divisão.');
      return;
    }
    if (!isExact100) {
      setModalError(`As participações devem somar exatamente 100% (soma atual: ${totalPct.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%).`);
      return;
    }
    setSaving(true);
    setModalError('');
    const res = await sendCommand('finance.careerRule.save', {
      context,
      artistId,
      effectiveDate,
      artistPayeePersonId: artistPayeePersonId || null,
      defaultFeePercent: defaultFeePercent.trim() || null,
      defaultCommissionPercent: defaultCommissionPercent.trim() || null,
      ...(canManageExternalFeeDefault
        ? {
            defaultExternalFeeMode: extMode,
            defaultExternalFeeAmount: extMode === 'FIXED' ? extAmount : null,
            defaultExternalFeePercent: extMode === 'PERCENT' ? extPercent : null,
          }
        : {}),
      shares: shares.map(s => ({ personId: s.personId, percent: s.percent.trim() })),
      reason: reason.trim() || null,
    });
    setSaving(false);
    if (!res.ok) {
      setModalError(res.message);
      return;
    }
    setModalOpen(false);
    setDirty(false);
    setMessage({
      kind: 'ok',
      text: 'Nova versão da divisão de carreira salva. Válida para novas vendas sem alterar Shows já fechados.',
    });
    router.refresh();
  }

  return (
    <section className="panel inset stack artist-career-panel" aria-label="Divisão da carreira e parâmetros financeiros">
      <div className="section-head">
        <div>
          <h2>Divisão da carreira</h2>
          <p className="muted">
            <small>
              {latest
                ? `Beneficiários e participações em novas vendas · v${latest.version} · vigente desde ${formatDateBr(latest.effectiveDate)}`
                : 'Beneficiários e participações em novas vendas (soma obrigatória de 100%)'}
            </small>
          </p>
        </div>
        {canEdit && (
          <button type="button" className="button quiet small" onClick={openEditor}>
            {latest ? 'Editar participações' : 'Configurar participações'}
          </button>
        )}
      </div>

      {message && (
        <p className={`notice ${message.kind === 'ok' ? 'success' : 'error'}`} role="status">
          {message.text}
        </p>
      )}

      {latest ? (
        <div className="stack" style={{ gap: 12 }}>
          {/* Barra proporcional colorida (padrão UX-01-A) */}
          <div className="career-bar" aria-hidden="true">
            {latest.shares.map((s, idx) => (
              <span
                key={s.personId}
                style={{
                  flex: Math.max(1, Number(s.units)),
                  background: SHARE_COLORS[idx % SHARE_COLORS.length],
                }}
              />
            ))}
          </div>

          <div className="career-rows">
            {latest.shares.map((s, idx) => {
              const isArtistOwn = latest.artistPayeePersonId === s.personId;
              return (
                <div key={s.personId} className="career-share-row">
                  <div className="career-share-left">
                    <span className="career-dot" style={{ background: SHARE_COLORS[idx % SHARE_COLORS.length] }} aria-hidden="true" />
                    <div>
                      <div className="row-actions" style={{ gap: 6 }}>
                        <strong>{s.name}</strong>
                        {isArtistOwn && <span className="fin-chip">Artista (PDF)</span>}
                      </div>
                      <small className="muted">
                        {s.paymentDestination
                          ? s.paymentDestination
                          : s.reference || 'Pix ainda não informado no cadastro'}
                      </small>
                    </div>
                  </div>
                  <strong className="career-share-pct">{s.percent}%</strong>
                </div>
              );
            })}
          </div>

          <div className="career-foot">
            <span>
              100% configurado · alterações valem para novas vendas
            </span>
            <div className="fin-kv-row">
              <span>Fee padrão: <strong>{latest.defaultFeeUnits ? `${latest.defaultFeePercent}%` : 'Por Show'}</strong></span>
              <span>Comissão padrão: <strong>{latest.defaultCommissionUnits ? `${latest.defaultCommissionPercent}%` : 'Por Show'}</strong></span>
              {latest.defaultExternalFeeMode !== 'EXEMPT' && (
                <span>
                  Taxa externa:{' '}
                  <strong>
                    {latest.defaultExternalFeeMode === 'FIXED'
                      ? formatMoney(latest.defaultExternalFeeAmountCents)
                      : `${Number(latest.defaultExternalFeePercentUnits ?? 0) / 100}%`}
                  </strong>
                </span>
              )}
            </div>
          </div>

          {rules.length > 1 && (
            <details className="prod-opt-details">
              <summary>Histórico preservado ({rules.length} versões)</summary>
              <div className="stack" style={{ gap: 8 }}>
                {rules.map(r => (
                  <div key={r.id} className="rev-item">
                    <strong>
                      v{r.version} · vigente a partir de {formatDateBr(r.effectiveDate)}
                    </strong>
                    <small className="muted">
                      {r.shares.map(s => `${s.name} (${s.percent}%)`).join(' · ')}
                      {r.reason ? ` — ${r.reason}` : ''} · por {r.createdByName}
                    </small>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      ) : (
        <p className="empty">Nenhuma divisão de carreira configurada ainda para este artista.</p>
      )}

      {/* Modal UX-01-A: Editar participações */}
      <ModalDialog
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setDirty(false);
        }}
        title="Editar participações"
        subtitle="Configuração para vendas futuras. O histórico anterior e Shows já fechados permanecem preservados."
        editable
        dirty={dirty}
        wide
        footer={requestClose => (
          <>
            <button type="button" className="button quiet" onClick={requestClose} disabled={saving}>
              Cancelar
            </button>
            <button type="submit" form={formId} className="button primary" disabled={saving || !isExact100}>
              {saving ? 'Salvando…' : 'Salvar nova versão'}
            </button>
          </>
        )}
      >
        <form id={formId} onSubmit={save} onChangeCapture={() => setDirty(true)} className="stack">
          {modalError && <p className="notice error" role="alert">{modalError}</p>}

          <div className="stack" style={{ gap: 10 }}>
            {shares.map((s, idx) => (
              <div key={s.key} className="career-edit-row">
                <div className="career-edit-person">
                  <PersonSearchPicker
                    label={`Participante ${idx + 1}`}
                    placeholder="Buscar beneficiário no cadastro"
                    query={s.query}
                    selectedPersonId={s.personId || null}
                    required
                    initialCandidates={people}
                    remoteSearch={{ artistId }}
                    onQueryChange={q => {
                      setShares(prev =>
                        prev.map((item, i) => (i === idx ? { ...item, query: q, personId: '', pixHint: null } : item)),
                      );
                      setDirty(true);
                    }}
                    onSelectPerson={p => {
                      setShares(prev =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, personId: p.id, query: p.name, pixHint: p.paymentDestination ?? null }
                            : item,
                        ),
                      );
                      setDirty(true);
                    }}
                    onClear={() => {
                      setShares(prev =>
                        prev.map((item, i) => (i === idx ? { ...item, personId: '', query: '', pixHint: null } : item)),
                      );
                      setDirty(true);
                    }}
                  />
                  {s.pixHint && <small className="muted">Pix cadastrado: <code>{s.pixHint}</code></small>}
                </div>
                <div className="career-edit-pct">
                  <label>
                    %
                    <input
                      type="text"
                      inputMode="decimal"
                      value={s.percent}
                      placeholder="50"
                      required
                      onChange={e => {
                        setShares(prev =>
                          prev.map((item, i) => (i === idx ? { ...item, percent: e.target.value } : item)),
                        );
                        setDirty(true);
                      }}
                    />
                  </label>
                  {shares.length > 1 && (
                    <button
                      type="button"
                      className="button quiet small"
                      aria-label={`Remover participante ${idx + 1}`}
                      onClick={() => {
                        setShares(prev => prev.filter((_, i) => i !== idx));
                        setDirty(true);
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            ))}

            <div>
              <button
                type="button"
                className="button quiet small"
                onClick={() => {
                  const remaining = Math.max(0, Math.round((100 - totalPct) * 100) / 100);
                  setShares(prev => [
                    ...prev,
                    {
                      key: `s-${Date.now()}-${prev.length}`,
                      personId: '',
                      query: '',
                      percent: remaining > 0 ? String(remaining).replace('.', ',') : '',
                      pixHint: null,
                    },
                  ]);
                  setDirty(true);
                }}
              >
                + Adicionar participante
              </button>
            </div>
          </div>

          {/* Medidor vivo de 100% */}
          <div className={`career-meter ${isExact100 ? 'ok' : isOver100 ? 'over' : 'under'}`} role="status">
            <div className="career-meter-head">
              <strong>
                Total: {totalPct.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%
              </strong>
              <small>
                {isExact100
                  ? 'Pronto para salvar'
                  : isOver100
                    ? `Excede em ${(totalPct - 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
                    : `Faltam ${(100 - totalPct).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% para completar 100%`}
              </small>
            </div>
            <div className={`part-bar${isOver100 ? ' over' : ''}`} aria-hidden="true">
              <span style={{ width: `${Math.min(100, totalPct)}%` }} />
            </div>
          </div>

          <div className="grid-2">
            <DatePickerInput
              label="Vigente a partir de"
              value={effectiveDate}
              onChange={iso => {
                setEffectiveDate(iso);
                setDirty(true);
              }}
              required
            />
            <label>
              Participação própria do Artista (para PDF)
              <select value={artistPayeePersonId} onChange={e => setArtistPayeePersonId(e.target.value)}>
                <option value="">Selecionar (opcional)</option>
                {selectedSharePeople.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid-2">
            <label>
              Fee Nine padrão % (opcional)
              <input value={defaultFeePercent} onChange={e => setDefaultFeePercent(e.target.value)} placeholder="Ex.: 10" />
            </label>
            <label>
              Comissão padrão % (opcional)
              <input value={defaultCommissionPercent} onChange={e => setDefaultCommissionPercent(e.target.value)} placeholder="Ex.: 5" />
            </label>
          </div>

          {canManageExternalFeeDefault && (
            <div className="grid-2">
              <label>
                Taxa Nine Shows para operações externas
                <select value={extMode} onChange={e => setExtMode(e.target.value as 'EXEMPT' | 'FIXED' | 'PERCENT')}>
                  <option value="EXEMPT">Isenta (padrão)</option>
                  <option value="FIXED">Valor fixo</option>
                  <option value="PERCENT">Percentual sobre cachê original</option>
                </select>
              </label>
              {extMode === 'FIXED' && (
                <label>
                  Valor fixo (R$)
                  <input value={extAmount} onChange={e => setExtAmount(e.target.value)} placeholder="500,00" required />
                </label>
              )}
              {extMode === 'PERCENT' && (
                <label>
                  Percentual sobre cachê (%)
                  <input value={extPercent} onChange={e => setExtPercent(e.target.value)} placeholder="5" required />
                </label>
              )}
            </div>
          )}

          <label>
            Motivo da versão (opcional)
            <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: Acordo de carreira 2027" />
          </label>
        </form>
      </ModalDialog>
    </section>
  );
}
