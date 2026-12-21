'use client';

import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { centsToInput, formatMoney, postCommand, validateNumericTyping } from './format';
import { ModalDialog } from './modal-dialog';

type Props = {
  artistId: string;
  context: string | null;
  minimumFeeCents: string | null;
  defaultRiderTitle: string | null;
  defaultRiderText: string | null;
  defaultRiderRevision: number;
  defaultHospitalityRiderTitle: string | null;
  defaultHospitalityRiderText: string | null;
  defaultHospitalityRiderRevision: number;
  canEdit: boolean;
};

type ActiveModal = null | 'minimum' | 'techRider' | 'hospRider' | 'viewTech' | 'viewHosp';

export function ArtistCommercialSection({
  artistId,
  context,
  minimumFeeCents,
  defaultRiderTitle,
  defaultRiderText,
  defaultRiderRevision,
  defaultHospitalityRiderTitle,
  defaultHospitalityRiderText,
  defaultHospitalityRiderRevision,
  canEdit,
}: Props) {
  const router = useRouter();
  const formId = useId();
  const [modal, setModal] = useState<ActiveModal>(null);
  const [dirty, setDirty] = useState(false);

  const [fee, setFee] = useState(centsToInput(minimumFeeCents));
  const [riderTitle, setRiderTitle] = useState(defaultRiderTitle ?? '');
  const [riderText, setRiderText] = useState(defaultRiderText ?? '');
  const [hospTitle, setHospTitle] = useState(defaultHospitalityRiderTitle ?? '');
  const [hospText, setHospText] = useState(defaultHospitalityRiderText ?? '');

  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  function openEdit(kind: 'minimum' | 'techRider' | 'hospRider') {
    setFee(centsToInput(minimumFeeCents));
    setRiderTitle(defaultRiderTitle ?? '');
    setRiderText(defaultRiderText ?? '');
    setHospTitle(defaultHospitalityRiderTitle ?? '');
    setHospText(defaultHospitalityRiderText ?? '');
    setError('');
    setSavedNotice('');
    setDirty(false);
    setModal(kind);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!modal || modal === 'viewTech' || modal === 'viewHosp') return;
    if (modal === 'minimum') {
      const numErr = validateNumericTyping(fee, 'Cachê mínimo de referência');
      if (numErr) {
        setError(numErr);
        return;
      }
    }
    setError('');
    setPending(true);
    try {
      const payload: Record<string, unknown> = {
        action: 'artist.commercial.update',
        context,
        id: artistId,
      };
      if (modal === 'minimum') {
        payload.minimumFee = fee.trim() || null;
      } else if (modal === 'techRider') {
        payload.defaultRiderTitle = riderTitle.trim() || null;
        payload.defaultRiderText = riderText.trim() || null;
      } else if (modal === 'hospRider') {
        payload.defaultHospitalityRiderTitle = hospTitle.trim() || null;
        payload.defaultHospitalityRiderText = hospText.trim() || null;
      }
      await postCommand(payload);
      setModal(null);
      setDirty(false);
      setSavedNotice(
        modal === 'minimum'
          ? 'Cachê mínimo de referência atualizado.'
          : modal === 'techRider'
            ? 'Rider técnico padrão atualizado.'
            : 'Rider de camarim padrão atualizado.',
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar os parâmetros do artista.');
    } finally {
      setPending(false);
    }
  }

  const hasTech = Boolean(defaultRiderTitle || defaultRiderText);
  const hasHosp = Boolean(defaultHospitalityRiderTitle || defaultHospitalityRiderText);

  return (
    <section className="panel inset stack artist-card-panel" aria-label="Comercial e riders padrão">
      <div className="section-head">
        <div>
          <h2>Comercial</h2>
          <p className="muted"><small>Referência comercial e rider padrão (técnico e camarim)</small></p>
        </div>
        {canEdit && (
          <button type="button" className="button quiet small" onClick={() => openEdit('minimum')}>
            Editar mínimo
          </button>
        )}
      </div>

      {savedNotice && <p className="notice success" role="status">{savedNotice}</p>}

      <div className="artist-kv-block">
        <div className="artist-kv-row">
          <div>
            <small className="muted">Cachê mínimo</small>
            <strong className="artist-big-money">
              {minimumFeeCents !== null ? formatMoney(minimumFeeCents) : 'Não definido'}
            </strong>
          </div>
          <span className="pill neutral">Aviso, não bloqueio</span>
        </div>

        <div className="artist-rider-row">
          <div className="artist-rider-info">
            <strong>Rider técnico padrão</strong>
            <small className="muted">
              {hasTech
                ? `${defaultRiderTitle || 'Rider técnico'}${defaultRiderRevision > 0 ? ` · rev. ${defaultRiderRevision}` : ''}`
                : 'Não cadastrado'}
            </small>
            {defaultRiderText && <p className="artist-rider-excerpt">{defaultRiderText}</p>}
          </div>
          <div className="row-actions">
            {hasTech && (
              <button type="button" className="button quiet small" onClick={() => setModal('viewTech')}>
                Ver
              </button>
            )}
            {canEdit && (
              <button type="button" className="button quiet small" onClick={() => openEdit('techRider')}>
                {hasTech ? 'Editar' : 'Cadastrar'}
              </button>
            )}
          </div>
        </div>

        <div className="artist-rider-row">
          <div className="artist-rider-info">
            <strong>Rider de camarim padrão</strong>
            <small className="muted">
              {hasHosp
                ? `${defaultHospitalityRiderTitle || 'Rider de camarim'}${defaultHospitalityRiderRevision > 0 ? ` · rev. ${defaultHospitalityRiderRevision}` : ''}`
                : 'Não cadastrado'}
            </small>
            {defaultHospitalityRiderText && <p className="artist-rider-excerpt">{defaultHospitalityRiderText}</p>}
          </div>
          <div className="row-actions">
            {hasHosp && (
              <button type="button" className="button quiet small" onClick={() => setModal('viewHosp')}>
                Ver
              </button>
            )}
            {canEdit && (
              <button type="button" className="button quiet small" onClick={() => openEdit('hospRider')}>
                {hasHosp ? 'Editar' : 'Cadastrar'}
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="artist-soft-note">
        Cada rider (técnico e camarim) é herdado independentemente em novas vendas e pode ser adaptado por Show sem substituir o padrão.
      </p>

      {/* Modais de visualização / edição */}
      <ModalDialog
        open={modal === 'viewTech' || modal === 'viewHosp'}
        onClose={() => setModal(null)}
        title={modal === 'viewTech' ? (defaultRiderTitle || 'Rider técnico padrão') : (defaultHospitalityRiderTitle || 'Rider de camarim padrão')}
        subtitle={
          modal === 'viewTech'
            ? `Rider técnico · revisão ${defaultRiderRevision}`
            : `Rider de camarim · revisão ${defaultHospitalityRiderRevision}`
        }
        wide
      >
        <pre className="rider-pre">
          {modal === 'viewTech'
            ? (defaultRiderText || 'Sem descrição detalhada informada.')
            : (defaultHospitalityRiderText || 'Sem descrição detalhada informada.')}
        </pre>
      </ModalDialog>

      <ModalDialog
        open={modal === 'minimum' || modal === 'techRider' || modal === 'hospRider'}
        onClose={() => {
          setModal(null);
          setDirty(false);
        }}
        title={
          modal === 'minimum'
            ? 'Editar cachê mínimo de referência'
            : modal === 'techRider'
              ? 'Rider técnico padrão'
              : 'Rider de camarim padrão'
        }
        subtitle={
          modal === 'minimum'
            ? 'Serve como alerta comercial durante a negociação, sem bloquear vendas.'
            : modal === 'techRider'
              ? 'Requisitos de som, luz e palco herdados em novas apresentações (Anexo A).'
              : 'Requisitos de camarim e hospitalidade herdados em novas apresentações (Anexo B).'
        }
        editable
        dirty={dirty}
        footer={requestClose => (
          <>
            <button type="button" className="button quiet" onClick={requestClose} disabled={pending}>
              Cancelar
            </button>
            <button type="submit" form={formId} className="button primary" disabled={pending}>
              {pending ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </>
        )}
      >
        <form
          id={formId}
          className="form-body"
          onChangeCapture={() => setDirty(true)}
          onSubmit={onSubmit}
        >
          {error && <p className="notice error" role="alert">{error}</p>}

          {modal === 'minimum' && (
            <label>
              Valor mínimo de referência (R$)
              <input
                type="text"
                inputMode="decimal"
                value={fee}
                placeholder="Ex.: 45.000,00"
                autoFocus
                onChange={e => setFee(e.target.value)}
              />
            </label>
          )}

          {modal === 'techRider' && (
            <>
              <label>
                Título do rider técnico padrão
                <input
                  type="text"
                  value={riderTitle}
                  maxLength={160}
                  placeholder="Ex.: Rider Técnico 2027"
                  autoFocus
                  onChange={e => setRiderTitle(e.target.value)}
                />
              </label>
              <label>
                Conteúdo do rider técnico padrão
                <textarea
                  value={riderText}
                  maxLength={4000}
                  rows={6}
                  placeholder="Ex.: Palco 12x10m, PA estéreo, mesa digital 32 canais, iluminação..."
                  onChange={e => setRiderText(e.target.value)}
                />
              </label>
            </>
          )}

          {modal === 'hospRider' && (
            <>
              <label>
                Título do rider de camarim padrão
                <input
                  type="text"
                  value={hospTitle}
                  maxLength={160}
                  placeholder="Ex.: Rider de Camarim 2027"
                  autoFocus
                  onChange={e => setHospTitle(e.target.value)}
                />
              </label>
              <label>
                Conteúdo do rider de camarim padrão
                <textarea
                  value={hospText}
                  maxLength={4000}
                  rows={6}
                  placeholder="Ex.: Camarim climatizado, água mineral sem gás, frutas frescas, toalhas..."
                  onChange={e => setHospText(e.target.value)}
                />
              </label>
            </>
          )}
        </form>
      </ModalDialog>
    </section>
  );
}
