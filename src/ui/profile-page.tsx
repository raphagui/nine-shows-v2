import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { getOwnProfileData } from '@/server/accounts';
import { ProfileSecurityActions } from './profile-actions';
import { Empty, Heading, Panel } from './shared';

function fmtDateTime(iso: string | null, provisionedAt: string | null): string {
  if (iso) {
    return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  }
  return provisionedAt ? 'Nunca acessou' : 'Sem registro anterior';
}

const FEEDBACK_STATUS_LABELS: Record<string, string> = {
  OPEN: 'Aberto',
  REVIEWING: 'Em análise',
  RESOLVED: 'Resolvido',
  DISMISSED: 'Arquivado',
};

const FEEDBACK_CATEGORY_LABELS: Record<string, string> = {
  BUG: 'Problema',
  SUGGESTION: 'Sugestão',
  DOUBT: 'Dúvida',
};

export async function ProfilePage({
  tx,
  session,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
}) {
  const data = await getOwnProfileData(tx, session);

  return (
    <div className="stack">
      <Heading
        title="Meu perfil e acessos"
        detail="Identidade da conta, sessões ativas, senha e resumo de permissões no ambiente atual."
        category="Minha conta"
      />

      <Panel title="Identidade e sessões">
        <dl className="info-grid">
          <div>
            <dt>Nome</dt>
            <dd>{data.name}</dd>
          </div>
          <div>
            <dt>E-mail de acesso</dt>
            <dd>{data.email}</dd>
          </div>
          <div>
            <dt>Situação da conta</dt>
            <dd>{data.active ? (data.nineAdmin ? 'Ativa · ADMIN Nine' : 'Ativa') : 'Inativa'}</dd>
          </div>
          <div>
            <dt>Último acesso</dt>
            <dd>{fmtDateTime(data.lastLoginAt, data.provisionedAt)}</dd>
          </div>
          <div>
            <dt>Sessões ativas</dt>
            <dd>
              {data.activeSessionsCount} {data.activeSessionsCount === 1 ? 'sessão ativa' : 'sessões ativas'}
            </dd>
          </div>
          {data.lastLogoutAt && (
            <div>
              <dt>Última saída</dt>
              <dd>{new Date(data.lastLogoutAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</dd>
            </div>
          )}
        </dl>

        <ProfileSecurityActions
          context={session.teamId}
          otherSessionsCount={data.otherSessionsCount}
        />
      </Panel>

      <Panel title="Meus acessos efetivos (somente leitura)">
        {data.accessPreview.alerts.length > 0 && (
          <div className="stack">
            {data.accessPreview.alerts.map(alert => (
              <p key={alert} className="notice warn" role="status">{alert}</p>
            ))}
          </div>
        )}
        {data.accessPreview.teams.length > 0 ? (
          <div className="stack">
            {data.accessPreview.teams.map(team => (
              <article key={team.teamId ?? 'global'} className="sub-card stack">
                <div className="section-head">
                  <strong>{team.teamName}</strong>
                  <small className="muted">{team.organizationName}</small>
                </div>
                {team.roles.length > 0 && (
                  <div className="stack">
                    {team.roles.map(r => (
                      <div key={r.role}>
                        <span className="pill neutral">{r.roleLabel}</span>{' '}
                        <small className="muted">
                          {r.emptyScope
                            ? 'Nenhum artista vinculado'
                            : `Artistas: ${r.artistNames.join(', ')}`}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
                <div>
                  <small className="muted">
                    Módulos acessíveis: {team.areas.length ? team.areas.join(', ') : 'Início e Notificações'}
                  </small>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty>Nenhum vínculo operacional de equipe ativo no momento.</Empty>
        )}
      </Panel>

      <Panel title="Google Agenda (preparação offline)">
        <div className="setting-row">
          <div>
            <strong>Não conectada · simulação local</strong>
            <small className="muted">
              Nenhuma conta Google real está vinculada neste ambiente sintético. A fila local apenas valida a projeção de eventos autorizados sem chamadas externas.
            </small>
          </div>
          <span className="pill neutral">Offline · sintético</span>
        </div>
        {Object.keys(data.calendarSync.counts).length > 0 && (
          <small className="muted">
            Fila local no seu escopo: {data.calendarSync.counts.PENDING ?? 0} pendentes ·{' '}
            {data.calendarSync.counts.SIMULATED_SYNCED ?? 0} simulados ·{' '}
            {data.calendarSync.counts.FAILED_SIMULATED ?? 0} falhas simuladas
          </small>
        )}
      </Panel>

      <Panel title="Meus relatos enviados">
        {data.ownReports.length > 0 ? (
          <div className="stack">
            {data.ownReports.map(r => (
              <article key={r.id} className="sub-card stack">
                <div className="section-head">
                  <strong>{r.title}</strong>
                  <div className="actions">
                    <span className="pill neutral">{FEEDBACK_CATEGORY_LABELS[r.category] ?? r.category}</span>
                    <span className="pill ok">{FEEDBACK_STATUS_LABELS[r.status] ?? r.status}</span>
                  </div>
                </div>
                <small className="muted">
                  Enviado em {new Date(r.createdAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
                  {r.routePath ? ` · Tela: ${r.routePath}` : ''}
                </small>
                {r.adminNote && <p className="muted" style={{ margin: 0 }}>Retorno: {r.adminNote}</p>}
              </article>
            ))}
          </div>
        ) : (
          <Empty>Você ainda não enviou relatos de problema ou sugestão.</Empty>
        )}
      </Panel>
    </div>
  );
}
