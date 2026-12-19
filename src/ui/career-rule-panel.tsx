'use client';

import { todaySaoPaulo } from '@/domain/commercial';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatDateBr, formatMoney, sendCommand } from './format';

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
  shares: Array<{ personId: string; name: string; units: string; percent: string }>;
  reason: string | null;
  createdByName: string;
  createdAt: string;
};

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
  people: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const latest = rules[0] ?? null;
  const [editing, setEditing] = useState(false);
  const [effectiveDate, setEffectiveDate] = useState(todaySaoPaulo());
  const [artistPayeePersonId, setArtistPayeePersonId] = useState(latest?.artistPayeePersonId ?? '');
  const [defaultFeePercent, setDefaultFeePercent] = useState(latest?.defaultFeePercent === '—' ? '' : (latest?.defaultFeePercent ?? ''));
  const [defaultCommissionPercent, setDefaultCommissionPercent] = useState(
    latest?.defaultCommissionPercent === '—' ? '' : (latest?.defaultCommissionPercent ?? ''),
  );
  const [extMode, setExtMode] = useState<'EXEMPT' | 'FIXED' | 'PERCENT'>(latest?.defaultExternalFeeMode ?? 'EXEMPT');
  const [extAmount, setExtAmount] = useState('');
  const [extPercent, setExtPercent] = useState('');
  const [shares, setShares] = useState<Array<{ personId: string; percent: string }>>(
    latest?.shares.length
      ? latest.shares.map(s => ({ personId: s.personId, percent: s.percent }))
      : [{ personId: people[0]?.id ?? '', percent: '100' }],
  );
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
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
      shares,
      reason: reason.trim() || null,
    });
    setSaving(false);
    if (!res.ok) {
      setMessage({ kind: 'error', text: res.message });
      return;
    }
    setEditing(false);
    setReason('');
    setMessage({ kind: 'ok', text: 'Nova versão da regra de participação de carreira salva (não retroage em Shows fechados).' });
    router.refresh();
  }

  return (
    <section className="panel inset stack" aria-label="Participação de carreira e parâmetros financeiros">
      <div className="section-head">
        <div>
          <h2>Regra de participação de carreira (100%)</h2>
          <p className="muted">Versões vigentes por data de venda. Alterações nunca retroagem em Shows já fechados.</p>
        </div>
        {canEdit && !editing && (
          <button type="button" className="button quiet small" onClick={() => setEditing(true)}>
            Nova versão
          </button>
        )}
      </div>

      {message && (
        <p className={`notice ${message.kind === 'ok' ? 'success' : 'error'}`} role="status">
          {message.text}
        </p>
      )}

      {latest ? (
        <div className="sub-card stack">
          <div className="show-row-top">
            <strong>Versão v{latest.version} · vigente a partir de {formatDateBr(latest.effectiveDate)}</strong>
            <span className="pill confirmed">
              {latest.defaultExternalFeeMode === 'EXEMPT'
                ? 'Taxa externa: Isenta'
                : latest.defaultExternalFeeMode === 'FIXED'
                  ? `Taxa externa: ${formatMoney(latest.defaultExternalFeeAmountCents)}`
                  : `Taxa externa: % sobre cachê`}
            </span>
          </div>
          <div className="fin-kv-row">
            <span>Fee padrão: <strong>{latest.defaultFeeUnits ? `${latest.defaultFeePercent}%` : 'Definir por Show'}</strong></span>
            <span>Comissão padrão: <strong>{latest.defaultCommissionUnits ? `${latest.defaultCommissionPercent}%` : 'Definir por Show'}</strong></span>
            <span>Participação própria do artista: <strong>{latest.artistPayeeName ?? 'Não indicada'}</strong></span>
          </div>
          <ul className="fin-share-list">
            {latest.shares.map(s => (
              <li key={s.personId}>
                <span>{s.name}</span>
                <strong>{s.percent}%</strong>
              </li>
            ))}
          </ul>
          {rules.length > 1 && (
            <small className="muted">Histórico preservado: {rules.length} versões cadastradas.</small>
          )}
        </div>
      ) : (
        <p className="muted">Nenhuma regra de participação de carreira configurada ainda para este artista.</p>
      )}

      {editing && canEdit && (
        <form onSubmit={save} className="sub-card stack">
          <h3>Nova versão da regra de carreira</h3>
          <div className="grid-2">
            <label>
              Vigente a partir de
              <input type="date" value={effectiveDate} onChange={e => setEffectiveDate(e.target.value)} required />
            </label>
            <label>
              Beneficiário próprio do Artista (para PDF)
              <select value={artistPayeePersonId} onChange={e => setArtistPayeePersonId(e.target.value)}>
                <option value="">Selecionar</option>
                {people.map(p => (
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
                Taxa Nine Shows para operações externas (ADMIN Nine)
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

          <div className="stack">
            <div className="section-head">
              <strong>Beneficiários (devem somar exatamente 100%)</strong>
              <button
                type="button"
                className="button quiet small"
                onClick={() => setShares([...shares, { personId: people[0]?.id ?? '', percent: '' }])}
              >
                + Adicionar beneficiário
              </button>
            </div>
            {shares.map((s, idx) => (
              <div className="grid-2" key={idx}>
                <label>
                  Participante
                  <select
                    value={s.personId}
                    onChange={e => setShares(shares.map((item, i) => (i === idx ? { ...item, personId: e.target.value } : item)))}
                    required
                  >
                    <option value="" disabled>Escolha</option>
                    {people.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
                <div className="row-actions" style={{ alignItems: 'end' }}>
                  <label style={{ flex: 1 }}>
                    Percentual (%)
                    <input
                      value={s.percent}
                      onChange={e => setShares(shares.map((item, i) => (i === idx ? { ...item, percent: e.target.value } : item)))}
                      placeholder="50"
                      required
                    />
                  </label>
                  {shares.length > 1 && (
                    <button
                      type="button"
                      className="button quiet small"
                      onClick={() => setShares(shares.filter((_, i) => i !== idx))}
                    >
                      Remover
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <label>
            Motivo da versão (opcional)
            <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: Acordo de carreira 2027" />
          </label>

          <div className="row-actions">
            <button type="submit" className="button" disabled={saving}>
              {saving ? 'Salvando...' : 'Salvar nova versão'}
            </button>
            <button type="button" className="button quiet" onClick={() => setEditing(false)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
