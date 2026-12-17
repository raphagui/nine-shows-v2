'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { centsToInput, formatMoney, postCommand, validateNumericTyping } from './format';

type Props = {
  artistId: string;
  context: string | null;
  minimumFeeCents: string | null;
  defaultRiderTitle: string | null;
  defaultRiderText: string | null;
  defaultRiderRevision: number;
  canEdit: boolean;
};

export function ArtistCommercialSection({
  artistId,
  context,
  minimumFeeCents,
  defaultRiderTitle,
  defaultRiderText,
  defaultRiderRevision,
  canEdit,
}: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [fee, setFee] = useState(centsToInput(minimumFeeCents));
  const [riderTitle, setRiderTitle] = useState(defaultRiderTitle ?? '');
  const [riderText, setRiderText] = useState(defaultRiderText ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const numErr = validateNumericTyping(fee, 'Valor mínimo de referência');
    if (numErr) {
      setError(numErr);
      return;
    }
    setError('');
    setPending(true);
    try {
      await postCommand({
        action: 'artist.commercial.update',
        context,
        id: artistId,
        minimumFee: fee.trim() || null,
        defaultRiderTitle: riderTitle.trim() || null,
        defaultRiderText: riderText.trim() || null,
      });
      setEditing(false);
      setSavedNotice('Parâmetros comerciais do artista atualizados.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar os parâmetros do artista.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel inset stack" aria-label="Parâmetros comerciais e rider padrão">
      <div className="section-head">
        <div>
          <h2>Referência comercial e rider padrão</h2>
          <p className="muted"><small>O valor mínimo alerta durante a negociação sem bloquear a venda. O rider padrão é herdado por novas apresentações.</small></p>
        </div>
        {canEdit && !editing && (
          <button type="button" className="button" onClick={() => { setEditing(true); setSavedNotice(''); }}>
            Editar parâmetros
          </button>
        )}
      </div>

      {savedNotice && <p className="notice success" role="status">{savedNotice}</p>}

      {editing && canEdit ? (
        <form className="form-body" onSubmit={onSubmit}>
          <label>
            Valor mínimo de referência (R$)
            <input
              type="text"
              inputMode="decimal"
              value={fee}
              placeholder="Ex.: 45.000,00"
              onChange={e => setFee(e.target.value)}
            />
          </label>
          <label>
            Título do rider padrão
            <input
              type="text"
              value={riderTitle}
              maxLength={160}
              placeholder="Ex.: Rider Técnico e Camarim 2026"
              onChange={e => setRiderTitle(e.target.value)}
            />
          </label>
          <label>
            Conteúdo do rider padrão
            <textarea
              value={riderText}
              maxLength={4000}
              rows={5}
              placeholder="Ex.: Palco 12x10m, mesa digital 32 canais, camarim climatizado..."
              onChange={e => setRiderText(e.target.value)}
            />
          </label>
          {error && <p className="notice error" role="alert">{error}</p>}
          <div className="actions">
            <button type="submit" className="button primary" disabled={pending}>
              {pending ? 'Salvando…' : 'Salvar parâmetros'}
            </button>
            <button type="button" className="button" onClick={() => { setEditing(false); setError(''); }}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <dl className="info-grid">
          <div>
            <dt>Valor mínimo de referência</dt>
            <dd><strong>{formatMoney(minimumFeeCents)}</strong></dd>
          </div>
          <div>
            <dt>Rider padrão</dt>
            <dd>{defaultRiderTitle ? `${defaultRiderTitle} (rev. ${defaultRiderRevision})` : 'Não cadastrado'}</dd>
          </div>
          {defaultRiderText && (
            <div style={{ gridColumn: '1 / -1' }}>
              <dt>Resumo do rider padrão</dt>
              <dd><pre className="rider-pre">{defaultRiderText}</pre></dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}
