'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { formatTimestampBr, postCommand } from './format';

export function BlindClientAccessRequestPanel({
  context,
  teams,
}: {
  context: string | null;
  teams: Array<{ id: string; name: string }>;
}) {
  const [teamId, setTeamId] = useState(context ?? teams[0]?.id ?? '');
  const [documentType, setDocumentType] = useState('CNPJ');
  const [documentNumber, setDocumentNumber] = useState('');
  const [documentCountry, setDocumentCountry] = useState('Brasil');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!teamId || !documentNumber.trim()) {
      setError('Informe a equipe e o número do documento do cliente.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await postCommand<{ ok: boolean; status: string; alreadyGranted?: boolean; idempotent?: boolean }>({
        action: 'client.access.request',
        context,
        teamId,
        documentType: documentType.trim() || null,
        documentNumber: documentNumber.trim(),
        documentCountry: documentCountry.trim() || null,
        reason: reason.trim() || null,
      });
      if (res.alreadyGranted) {
        setNotice('Este cliente já está liberado na sua carteira. Você pode localizá-lo na lista de Clientes.');
      } else if (res.idempotent) {
        setNotice('Já existe uma solicitação pendente para este documento. O administrador da Nine Shows foi avisado.');
      } else {
        setNotice('Solicitação registrada com sucesso. O administrador da Nine Shows avaliará a liberação de carteira sem expor dados de terceiros.');
        setDocumentNumber('');
        setReason('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a solicitação.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel inset stack" aria-label="Solicitar acesso a cliente já cadastrado">
      <h2>Cliente já existe na equipe? Solicite acesso à carteira</h2>
      <p className="muted">
        Se o sistema informar que o CPF/CNPJ já está cadastrado nesta equipe, envie uma solicitação ao administrador da Nine Shows. Por segurança, nenhum dado do cadastro existente é exibido antes da aprovação.
      </p>
      {notice && <p className="notice success" role="status">{notice}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <form className="stack" onSubmit={submit}>
        <div className="fields grid">
          {!context && teams.length > 1 && (
            <label>
              Equipe
              <select value={teamId} onChange={e => setTeamId(e.target.value)} required>
                {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          )}
          <label>
            Tipo de documento
            <input
              type="text"
              value={documentType}
              onChange={e => setDocumentType(e.target.value)}
              placeholder="CPF, CNPJ, Passaporte..."
              maxLength={60}
            />
          </label>
          <label>
            Número do documento *
            <input
              type="text"
              value={documentNumber}
              onChange={e => setDocumentNumber(e.target.value)}
              placeholder="Informe apenas o documento"
              required
              maxLength={80}
            />
          </label>
          <label>
            País emissor
            <input
              type="text"
              value={documentCountry}
              onChange={e => setDocumentCountry(e.target.value)}
              maxLength={80}
            />
          </label>
        </div>
        <label>
          Justificativa breve (opcional)
          <input
            type="text"
            value={reason}
            onChange={e => setReason(e.target.value)}
            placeholder="Ex.: atendimento de novo show com este contratante"
            maxLength={400}
          />
        </label>
        <div className="actions">
          <button type="submit" className="button small" disabled={busy}>
            {busy ? 'Enviando…' : 'Solicitar acesso ao ADMIN Nine'}
          </button>
        </div>
      </form>
    </section>
  );
}

export type PendingClientAccessItem = {
  id: string;
  teamName: string;
  clientId: string;
  clientName: string;
  clientDocument: string;
  requesterName: string;
  reason: string | null;
  eligible?: boolean;
  ineligibleReason?: string | null;
  createdAt: string;
};

export function AdminClientAccessRequestsPanel({
  context,
  items,
  totalCount,
  page = 1,
  totalPages = 1,
}: {
  context: string | null;
  items: PendingClientAccessItem[];
  totalCount?: number;
  page?: number;
  totalPages?: number;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const displayTotal = totalCount ?? items.length;
  if (displayTotal === 0 && items.length === 0) return null;

  async function decide(requestId: string, decision: 'APPROVED' | 'DENIED') {
    setBusyId(requestId);
    setError('');
    setNotice('');
    try {
      const res = await postCommand<{ ok: boolean; status: string; granted?: boolean; message?: string }>({
        action: 'client.access.review',
        context,
        requestId,
        decision,
      });
      if (res.status === 'INVALIDATED') {
        setNotice(res.message ?? 'Solicitação invalidada automaticamente por mudança de vínculo ou conta do solicitante.');
      } else {
        setNotice(
          decision === 'APPROVED'
            ? 'Solicitação aprovada e carteira liberada.'
            : 'Solicitação recusada sem alterar a carteira.',
        );
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível processar a decisão.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="panel inset stack" aria-label="Solicitações de acesso a clientes">
      <div className="section-head">
        <div>
          <h2>Solicitações de acesso à carteira ({displayTotal})</h2>
          <p className="muted">
            Pedidos abertos por vendedores quando o documento do cliente já existia na mesma equipe. As permissões vigentes são revalidadas no ato da aprovação.
          </p>
        </div>
        {totalPages > 1 && <small className="muted">Página {page} de {totalPages}</small>}
      </div>
      {notice && <p className="notice success" role="status">{notice}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="stack">
        {items.map(req => (
          <div key={req.id} className="sub-card fin-line-row">
            <div>
              <strong>
                {req.requesterName} solicitou acesso a{' '}
                <Link href={`/clientes/${req.clientId}`} prefetch={false} className="link">
                  {req.clientName}
                </Link>
              </strong>{' '}
              {req.eligible === false && (
                <span className="pill warn">Permissão alterada · {req.ineligibleReason ?? 'obsoleta'}</span>
              )}
              <small className="muted">
                {req.teamName}
                {req.clientDocument ? ` · ${req.clientDocument}` : ''} · {formatTimestampBr(req.createdAt)}
                {req.reason ? ` · "${req.reason}"` : ''}
              </small>
            </div>
            <div className="actions">
              <button
                type="button"
                className="button small primary"
                disabled={busyId === req.id}
                onClick={() => decide(req.id, 'APPROVED')}
              >
                {req.eligible === false ? 'Revalidar e encerrar' : 'Aprovar e liberar carteira'}
              </button>
              <button
                type="button"
                className="button small quiet"
                disabled={busyId === req.id}
                onClick={() => decide(req.id, 'DENIED')}
              >
                Recusar
              </button>
            </div>
          </div>
        ))}
      </div>
      {totalPages > 1 && (
        <nav className="actions" aria-label="Paginação de solicitações de carteira">
          {page > 1 && (
            <Link href={page - 1 <= 1 ? '/clientes' : `/clientes?reqPage=${page - 1}`} prefetch={false} className="button small quiet">
              ‹ Solicitações anteriores
            </Link>
          )}
          {page < totalPages && (
            <Link href={`/clientes?reqPage=${page + 1}`} prefetch={false} className="button small quiet">
              Próximas solicitações ›
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}
