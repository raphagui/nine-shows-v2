import Link from 'next/link';
import {
  NOTIFICATION_CATEGORY_LABELS,
  NOTIFICATION_URGENCY_LABELS,
  type NotificationCategory,
} from '@/domain/notifications';
import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { listNotifications } from '@/server/notifications';
import { listActiveAnnouncementsForSession } from '@/server/local-ops';
import { formatDateBr, formatTimestampBr } from './format';
import {
  NotificationReadButton,
  NotificationRetryButton,
  NotificationToolbarActions,
} from './notification-actions';
import { Empty, Heading } from './shared';

const CATEGORY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Todos os setores' },
  ...(Object.entries(NOTIFICATION_CATEGORY_LABELS) as Array<[NotificationCategory, string]>).map(
    ([value, label]) => ({ value, label }),
  ),
];

const DELIVERY_LABELS: Record<string, string> = {
  SENT_MOCK: 'Mock enviado',
  FAILED: 'Mock falhou (retentar)',
  PENDING: 'Mock pendente',
  SKIPPED_REVOKED: 'Bloqueado (revogado)',
};

export async function NotificationsPage({
  tx,
  session,
  filter,
  category,
  q,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  filter?: string;
  category?: string;
  q?: string;
}) {
  const activeFilter = filter && ['all', 'unread', 'pending', 'urgent'].includes(filter) ? filter : 'all';
  const activeCategory = category && (category === 'all' || Object.hasOwn(NOTIFICATION_CATEGORY_LABELS, category))
    ? category
    : 'all';
  const searchQuery = (q ?? '').trim().slice(0, 160);

  const [data, announcements] = await Promise.all([
    listNotifications(tx, session, {
      filter: activeFilter,
      category: activeCategory,
      q: searchQuery,
    }),
    listActiveAnnouncementsForSession(tx, session),
  ]);

  const makeHref = (next: { filter?: string; category?: string; q?: string }) => {
    const sp = new URLSearchParams();
    const nf = next.filter ?? activeFilter;
    const nc = next.category ?? activeCategory;
    const nq = next.q !== undefined ? next.q : searchQuery;
    if (nf && nf !== 'all') sp.set('filter', nf);
    if (nc && nc !== 'all') sp.set('category', nc);
    if (nq) sp.set('q', nq);
    const qs = sp.toString();
    return qs ? `/notificacoes?${qs}` : '/notificacoes';
  };

  return (
    <div className="stack">
      <Heading
        title="Notificações e ações"
        detail="Central contextual derivada do estado atual do sistema. Marcar como lida não conclui pendências operacionais."
      />

      <section className="summary-metrics" aria-label="Resumo de notificações">
        <div className="metric">
          <small>Total no seu escopo</small>
          <strong>{data.counts.total}</strong>
        </div>
        <div className="metric">
          <small>Não lidas</small>
          <strong>{data.counts.unread}</strong>
        </div>
        <div className="metric">
          <small>Pendentes acionáveis</small>
          <strong>{data.counts.pending}</strong>
        </div>
        <div className="metric">
          <small>Urgentes</small>
          <strong>{data.counts.urgent}</strong>
        </div>
      </section>

      {announcements.length > 0 && (
        <section className="panel inset stack" aria-label="Comunicados da equipe e da Nine Shows">
          <div className="section-head">
            <h2>Comunicados da equipe / Nine Shows ({announcements.length})</h2>
            <small className="muted">Informativos internos · não geram tarefas nem baixam pendências operacionais</small>
          </div>
          <div className="stack">
            {announcements.map(ann => (
              <article key={ann.id} className="sub-card stack" style={{ borderLeft: '4px solid #6b7280', gap: 4 }}>
                <div className="show-row-top" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <strong>{ann.title}</strong>
                  <span className="pill neutral">Comunicado · {ann.targetTeamName}</span>
                </div>
                <p style={{ margin: 0 }}>{ann.body}</p>
                <small className="muted">
                  Publicado por {ann.authorName} em {formatTimestampBr(ann.createdAt)}
                </small>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="panel inset stack" aria-label="Filtros de notificações">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }} role="navigation" aria-label="Filtrar estado">
            {[
              { id: 'all', label: `Todas (${data.counts.total})` },
              { id: 'pending', label: `Pendentes (${data.counts.pending})` },
              { id: 'unread', label: `Não lidas (${data.counts.unread})` },
              { id: 'urgent', label: `Urgentes (${data.counts.urgent})` },
            ].map(tab => (
              <Link
                key={tab.id}
                href={makeHref({ filter: tab.id })}
                prefetch={false}
                className={activeFilter === tab.id ? 'button small' : 'button small quiet'}
                aria-current={activeFilter === tab.id ? 'true' : undefined}
              >
                {tab.label}
              </Link>
            ))}
          </div>
          <NotificationToolbarActions
            context={session.teamId}
            hasUnread={data.counts.unread > 0}
            isAdmin={session.identity.nineAdmin}
          />
        </div>

        <form method="get" action="/notificacoes" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'end' }}>
          {activeFilter !== 'all' && <input type="hidden" name="filter" value={activeFilter} />}
          <label style={{ minWidth: '180px' }}>
            Setor
            <select name="category" defaultValue={activeCategory}>
              {CATEGORY_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label style={{ flex: '1 1 200px' }}>
            Buscar aviso
            <input type="search" name="q" defaultValue={searchQuery} placeholder="Artista, Show, motivo ou autor" />
          </label>
          <button type="submit" className="button small">Filtrar</button>
          {(activeCategory !== 'all' || searchQuery) && (
            <Link href={makeHref({ category: 'all', q: '' })} prefetch={false} className="button small quiet">
              Limpar
            </Link>
          )}
        </form>
      </section>

      <section className="panel inset stack" aria-label="Lista de notificações">
        {session.identity.nineAdmin && (
          <p className="notice" role="note">
            Modo de ensaio local (ADMIN): envios de e-mail permanecem simulados localmente sem disparos reais nem exposição de Pix ou valores de terceiros.
          </p>
        )}

        {data.items.length === 0 ? (
          <Empty>Nenhuma notificação encontrada neste filtro para o seu escopo atual.</Empty>
        ) : (
          <div className="stack">
            {data.items.map(item => {
              const badgeTone = item.resolved
                ? 'neutral'
                : item.urgency === 'urgent'
                  ? 'warn'
                  : 'ok';
              return (
                <article
                  key={item.eventKey}
                  className="sub-card stack"
                  style={{
                    borderLeft: item.read ? undefined : '4px solid #315c40',
                    background: item.read ? undefined : '#eaf2e6',
                    gap: '6px',
                  }}
                >
                  <div className="show-row-top" style={{ gap: '8px', flexWrap: 'wrap' }}>
                    <div>
                      <strong>{item.title}</strong>{' '}
                      {!item.read && <span className="pill ok">Não lida</span>}{' '}
                      <span className={`pill ${badgeTone}`}>
                        {item.resolved ? 'Ciência' : NOTIFICATION_URGENCY_LABELS[item.urgency]}
                      </span>{' '}
                      <span className="pill neutral">{NOTIFICATION_CATEGORY_LABELS[item.category]}</span>
                    </div>
                    {session.identity.nineAdmin && item.deliveryStatus && (
                      <small className="muted">{DELIVERY_LABELS[item.deliveryStatus] ?? item.deliveryStatus}</small>
                    )}
                  </div>

                  <p style={{ margin: 0 }}>
                    <strong>{item.contextLabel}</strong> — {item.reason}
                  </p>

                  <small className="muted">
                    {item.dueDate ? `Data/prazo: ${formatDateBr(item.dueDate)}` : ''}
                    {item.dueDate && item.occurredAt ? ' · ' : ''}
                    {item.occurredAt ? `Registrado em: ${formatDateBr(item.occurredAt)}` : ''}
                    {item.actorName ? ` · Por: ${item.actorName}` : ''}
                    {session.identity.nineAdmin && item.deliveryAttempts > 0 ? ` · Tentativas mock: ${item.deliveryAttempts}` : ''}
                  </small>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                    {item.href && (
                      <Link href={item.href} prefetch={false} className="button small">
                        Abrir registro ›
                      </Link>
                    )}
                    <NotificationReadButton
                      context={session.teamId}
                      eventKey={item.eventKey}
                      read={item.read}
                    />
                    {session.identity.nineAdmin && item.deliveryStatus === 'FAILED' && (
                      <NotificationRetryButton
                        context={session.teamId}
                        eventKey={item.eventKey}
                      />
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
