'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { roleLabels, roles, type Role } from '@/domain/policy';
import { formatDateBr, formatTimestampBr, postCommand } from './format';

export type FeedbackRow = {
  id: string;
  category: string;
  title: string;
  description: string;
  routePath: string | null;
  appVersion: string | null;
  status: string;
  adminNote: string | null;
  authorName: string;
  teamName: string | null;
  createdAt: string;
};

export type AdminAnnouncementRow = {
  id: string;
  title: string;
  body: string;
  targetTeamId: string | null;
  targetTeamName: string | null;
  targetRoles: Role[];
  active: boolean;
  authorName: string;
  createdAt: string;
  withdrawnAt: string | null;
  withdrawnReason: string | null;
};

export type CalendarQueueData = {
  connected: boolean;
  mode: string;
  syntheticEnabled: boolean;
  counts: Record<string, number>;
  items: Array<{
    id: string;
    sourceType: string;
    artistName: string;
    teamName: string | null;
    operation: string;
    status: string;
    summary: string;
    eventDate: string | null;
    clockTime: string | null;
    overnight: boolean;
    attempts: number;
    lastError: string | null;
    updatedAt: string;
  }>;
};

const CAT_LABELS: Record<string, string> = {
  BUG: 'Problema',
  SUGGESTION: 'Sugestão',
  DOUBT: 'Dúvida',
};

const STATUS_LABELS: Record<string, string> = {
  OPEN: 'Aberto',
  REVIEWING: 'Em análise',
  RESOLVED: 'Resolvido',
  DISMISSED: 'Arquivado',
};

const CAL_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendente (offline)',
  SIMULATED_SYNCED: 'Simulado com sucesso',
  FAILED_SIMULATED: 'Falha simulada',
  SKIPPED_REVOKED: 'Ignorado (vínculo revogado)',
  SUPERSEDED: 'Substituído (obsoleto)',
};

export function OpsCenterPanel({
  context,
  initialTab,
  reports,
  announcements,
  teams,
  calendarQueue,
}: {
  context: string | null;
  initialTab: 'relatos' | 'comunicados' | 'agenda';
  reports: FeedbackRow[];
  announcements: AdminAnnouncementRow[];
  teams: Array<{ id: string; name: string }>;
  calendarQueue: CalendarQueueData;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<'relatos' | 'comunicados' | 'agenda'>(initialTab);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Feedback status inline notes
  const [notes, setNotes] = useState<Record<string, string>>({});

  // Announcement form state
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annTeamId, setAnnTeamId] = useState('');
  const [annRoles, setAnnRoles] = useState<Role[]>([]);

  async function updateReport(reportId: string, status: 'OPEN' | 'REVIEWING' | 'RESOLVED' | 'DISMISSED') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await postCommand({
        action: 'feedback.updateStatus',
        context,
        reportId,
        status,
        adminNote: (notes[reportId] ?? '').trim() || null,
      });
      setNotice(`Relato atualizado para "${STATUS_LABELS[status]}".`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível atualizar o relato.');
    } finally {
      setBusy(false);
    }
  }

  async function submitAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) {
      setError('Informe título e texto do comunicado.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await postCommand({
        action: 'announcement.publish',
        context,
        title: annTitle.trim(),
        body: annBody.trim(),
        targetTeamId: annTeamId || null,
        targetRoles: annRoles.length > 0 ? annRoles : null,
      });
      setAnnTitle('');
      setAnnBody('');
      setAnnTeamId('');
      setAnnRoles([]);
      setNotice('Comunicado local publicado na central de Notificações dos destinatários autorizados.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível publicar o comunicado.');
    } finally {
      setBusy(false);
    }
  }

  async function withdrawAnn(announcementId: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await postCommand({
        action: 'announcement.withdraw',
        context,
        announcementId,
        reason: 'Retirado pela administração',
      });
      setNotice('Comunicado retirado (preservado no histórico de auditoria).');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível retirar o comunicado.');
    } finally {
      setBusy(false);
    }
  }

  async function simulateQueue() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await postCommand<{
        processed: number;
        synced: number;
        failed: number;
        skippedRevoked: number;
        superseded?: number;
      }>({
        action: 'calendar.sync.simulate',
        context,
      });
      setNotice(
        `Simulação local executada (offline): ${res.processed} processados (${res.synced} simulados, ${res.failed} falhas, ${res.skippedRevoked} revogados, ${res.superseded ?? 0} substituídos).`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível executar a simulação local.');
    } finally {
      setBusy(false);
    }
  }

  async function retryItem(itemId: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await postCommand({
        action: 'calendar.sync.retry',
        context,
        itemId,
      });
      setNotice('Reprocessamento simulado concluído.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível reprocessar o item.');
    } finally {
      setBusy(false);
    }
  }

  function toggleRole(r: Role) {
    setAnnRoles(prev => (prev.includes(r) ? prev.filter(x => x !== r) : [...prev, r]));
  }

  return (
    <div className="stack">
      <nav className="tabs" aria-label="Abas de relatos, comunicados e simulação">
        <button
          type="button"
          className={tab === 'relatos' ? 'button small primary' : 'button small quiet'}
          aria-pressed={tab === 'relatos'}
          onClick={() => setTab('relatos')}
        >
          Relatos de usuários ({reports.length})
        </button>
        <button
          type="button"
          className={tab === 'comunicados' ? 'button small primary' : 'button small quiet'}
          aria-pressed={tab === 'comunicados'}
          onClick={() => setTab('comunicados')}
        >
          Comunicados locais ({announcements.filter(a => a.active).length} ativos)
        </button>
        <button
          type="button"
          className={tab === 'agenda' ? 'button small primary' : 'button small quiet'}
          aria-pressed={tab === 'agenda'}
          onClick={() => setTab('agenda')}
        >
          Google Agenda · simulação ({calendarQueue.items.length})
        </button>
      </nav>

      {notice && <p className="notice success" role="status">{notice}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}

      {tab === 'relatos' && (
        <section className="panel inset stack" aria-label="Fila de relatos">
          <h2>Fila de relatos recebidos</h2>
          {reports.length === 0 ? (
            <p className="empty">Nenhum relato enviado até o momento.</p>
          ) : (
            <div className="stack">
              {reports.map(r => (
                <article key={r.id} className="sub-card stack">
                  <div className="section-head">
                    <div>
                      <strong>{r.title}</strong>{' '}
                      <span className="pill neutral">{CAT_LABELS[r.category] ?? r.category}</span>{' '}
                      <span className="pill ok">{STATUS_LABELS[r.status] ?? r.status}</span>
                    </div>
                    <small className="muted">
                      {r.authorName}
                      {r.teamName ? ` · ${r.teamName}` : ''} · {formatTimestampBr(r.createdAt)}
                    </small>
                  </div>
                  <p style={{ margin: 0 }}>{r.description}</p>
                  <small className="muted">
                    Tela: <code>{r.routePath ?? '/'}</code> · Versão: {r.appVersion ?? 'local'}
                  </small>
                  <div className="fields grid">
                    <label>
                      Nota de retorno ao usuário (opcional)
                      <input
                        type="text"
                        value={notes[r.id] ?? r.adminNote ?? ''}
                        onChange={e => setNotes(prev => ({ ...prev, [r.id]: e.target.value }))}
                        maxLength={400}
                        placeholder="Ex.: Corrigido para a próxima atualização"
                      />
                    </label>
                  </div>
                  <div className="actions">
                    {(['REVIEWING', 'RESOLVED', 'DISMISSED'] as const).map(st => (
                      <button
                        key={st}
                        type="button"
                        className="button small quiet"
                        disabled={busy || r.status === st}
                        onClick={() => updateReport(r.id, st)}
                      >
                        Marcar {STATUS_LABELS[st].toLowerCase()}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'comunicados' && (
        <div className="stack">
          <section className="panel inset stack" aria-label="Publicar comunicado local">
            <h2>Publicar comunicado interno</h2>
            <p className="muted">
              Comunicados aparecem em seção informativa própria dentro de Notificações. Não disparam e-mails reais, não criam tarefas e não baixam pendências financeiras.
            </p>
            <form className="stack" onSubmit={submitAnnouncement}>
              <label>
                Título do comunicado *
                <input
                  type="text"
                  value={annTitle}
                  onChange={e => setAnnTitle(e.target.value)}
                  maxLength={160}
                  required
                  placeholder="Ex.: Orientação para conferência de prestação no piloto"
                />
              </label>
              <label>
                Mensagem *
                <textarea
                  rows={3}
                  value={annBody}
                  onChange={e => setAnnBody(e.target.value)}
                  maxLength={2000}
                  required
                  placeholder="Escreva o comunicado interno..."
                />
              </label>
              <div className="fields grid">
                <label>
                  Equipe destinatária
                  <select value={annTeamId} onChange={e => setAnnTeamId(e.target.value)}>
                    <option value="">Todas as equipes participantes</option>
                    {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
              </div>
              <fieldset style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 12px' }}>
                <legend><small className="muted">Perfis destinatários (nenhum marcado = todos os perfis)</small></legend>
                <div className="actions" style={{ flexWrap: 'wrap' }}>
                  {roles.map(r => (
                    <label key={r} className="check-inline">
                      <input
                        type="checkbox"
                        checked={annRoles.includes(r)}
                        onChange={() => toggleRole(r)}
                      />
                      {roleLabels[r]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="actions">
                <button type="submit" className="button small primary" disabled={busy}>
                  Publicar comunicado local
                </button>
              </div>
            </form>
          </section>

          <section className="panel inset stack" aria-label="Comunicados publicados">
            <h2>Histórico de comunicados</h2>
            {announcements.length === 0 ? (
              <p className="empty">Nenhum comunicado publicado ainda.</p>
            ) : (
              <div className="stack">
                {announcements.map(a => (
                  <article key={a.id} className="sub-card stack">
                    <div className="section-head">
                      <div>
                        <strong>{a.title}</strong>{' '}
                        <span className={`pill ${a.active ? 'ok' : 'neutral'}`}>
                          {a.active ? 'Ativo' : 'Retirado'}
                        </span>
                      </div>
                      {a.active && (
                        <button
                          type="button"
                          className="button small quiet"
                          disabled={busy}
                          onClick={() => withdrawAnn(a.id)}
                        >
                          Retirar comunicado
                        </button>
                      )}
                    </div>
                    <p style={{ margin: 0 }}>{a.body}</p>
                    <small className="muted">
                      Escopo: {a.targetTeamName ?? 'Todas as equipes'} ·{' '}
                      {a.targetRoles.length > 0
                        ? a.targetRoles.map(r => roleLabels[r]).join(', ')
                        : 'Todos os perfis'}{' '}
                      · Publicado por {a.authorName} em {formatTimestampBr(a.createdAt)}
                      {a.withdrawnAt ? ` · Retirado em ${formatTimestampBr(a.withdrawnAt)}` : ''}
                    </small>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'agenda' && (
        <section className="panel inset stack" aria-label="Fila simulada do Google Agenda">
          <div className="section-head">
            <div>
              <h2>Google Agenda · Não conectada · simulação local</h2>
              <small className="muted">
                Adaptador 100% offline para validação de projeção, deduplicação e retry. Nenhuma conta Google real está vinculada e nenhuma chamada externa é feita.
              </small>
            </div>
            {calendarQueue.syntheticEnabled && (
              <button
                type="button"
                className="button small primary"
                disabled={busy}
                onClick={simulateQueue}
              >
                Simular processamento da fila
              </button>
            )}
          </div>

          <div className="summary-metrics">
            <div className="metric">
              <small>Pendentes (offline)</small>
              <strong>{calendarQueue.counts.PENDING ?? 0}</strong>
            </div>
            <div className="metric">
              <small>Simulados com sucesso</small>
              <strong>{calendarQueue.counts.SIMULATED_SYNCED ?? 0}</strong>
            </div>
            <div className="metric">
              <small>Falhas simuladas</small>
              <strong>{calendarQueue.counts.FAILED_SIMULATED ?? 0}</strong>
            </div>
            <div className="metric">
              <small>Ignorados (revogados)</small>
              <strong>{calendarQueue.counts.SKIPPED_REVOKED ?? 0}</strong>
            </div>
          </div>

          {calendarQueue.items.length === 0 ? (
            <p className="empty">
              Nenhum evento enfileirado ainda. Confirmações, alterações de data, cancelamentos e indisponibilidades alimentam esta fila simulada automaticamente sem bloquear a operação.
            </p>
          ) : (
            <div className="stack">
              {calendarQueue.items.map(item => (
                <article key={item.id} className="sub-card fin-line-row">
                  <div>
                    <strong>{item.summary}</strong>{' '}
                    <span className="pill neutral">{item.operation === 'CANCEL' ? 'Cancelamento' : 'Atualização'}</span>{' '}
                    <span className={`pill ${item.status === 'SIMULATED_SYNCED' ? 'ok' : item.status === 'FAILED_SIMULATED' ? 'warn' : 'neutral'}`}>
                      {CAL_STATUS_LABELS[item.status] ?? item.status}
                    </span>
                    <small className="muted" style={{ display: 'block' }}>
                      {item.artistName}
                      {item.teamName ? ` · ${item.teamName}` : ''} ·{' '}
                      {item.eventDate ? formatDateBr(item.eventDate) : 'Data a definir'}
                      {item.clockTime ? ` às ${item.clockTime}` : ''}
                      {item.overnight ? ' (D+1)' : ''} · Tentativas: {item.attempts}
                      {item.lastError ? ` · ${item.lastError}` : ''}
                    </small>
                  </div>
                  {calendarQueue.syntheticEnabled && item.status === 'FAILED_SIMULATED' && (
                    <button
                      type="button"
                      className="button small"
                      disabled={busy}
                      onClick={() => retryItem(item.id)}
                    >
                      Retentar simulação
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
