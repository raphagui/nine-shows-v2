import Link from 'next/link';
import { canAct } from '@/domain/policy';
import type { Prisma } from '@/generated/prisma/client';
import { can, type Session } from '@/server/access';
import { getHomeDashboard, getOwnCommercialHistory } from '@/server/commercial';
import { Archive } from './archive';
import { getOwnCommissionHistory } from '@/server/finance';
import { listNotifications } from '@/server/notifications';
import { formatDateBr, formatMoney, formatShowTiming, statusMeta } from './format';
import { AddLink, Empty, Heading } from './shared';

export async function Home({ tx, session }: { tx: Prisma.TransactionClient; session: Session }) {
  const canAgenda = canAct(session.identity, session.teamId, 'agenda.read');
  const canCommercial = canAct(session.identity, session.teamId, 'commercial.read');
  const canProduction = canAct(session.identity, session.teamId, 'production.read');
  const canFinance = canAct(session.identity, session.teamId, 'finance.read');
  const canSell = canAct(session.identity, session.teamId, 'commercial.sell');
  const [dashboard, ownHistory, ownCommissions, notifSummary] = await Promise.all([
    canAgenda || canCommercial || canProduction || canFinance ? getHomeDashboard(tx, session) : Promise.resolve(null),
    !session.teams.length && session.identity.active ? getOwnCommercialHistory(tx, session) : Promise.resolve([]),
    !session.teams.length && session.identity.active ? getOwnCommissionHistory(tx, session) : Promise.resolve([]),
    session.identity.active ? listNotifications(tx, session, { filter: 'pending' }).catch(() => null) : Promise.resolve(null),
  ]);

  const isArtistOnly = !session.identity.nineAdmin && session.roles.length === 1 && session.roles[0] === 'ARTIST';
  const hasNoActiveTeam = !session.identity.nineAdmin && session.teams.length === 0;
  const shortcuts = [
    { show: canAgenda, href: '/agenda', title: 'Agenda', detail: isArtistOnly ? 'Consulte seus shows confirmados e registre indisponibilidades.' : 'Veja shows confirmados, negociações e indisponibilidades por data.' },
    { show: canCommercial, href: '/comercial', title: 'Comercial', detail: 'Acompanhe negociações, sinal, contrato assinado e parcelas.' },
    { show: canProduction, href: '/producao', title: 'Produção', detail: isArtistOnly ? 'Consulte a equipe confirmada e os dados de palco dos seus shows.' : 'Organize equipe, despesas e prestação de contas dos shows confirmados.' },
    { show: canFinance, href: '/financeiro', title: 'Financeiro', detail: 'Recebimentos, conferência de sinal, pagamentos, taxas e fechamento por Show.' },
    { show: session.identity.active && !hasNoActiveTeam, href: '/relatorios', title: 'Relatórios', detail: isArtistOnly ? 'Acompanhe seus shows e participações nos relatórios disponíveis.' : 'Consulte indicadores e registros disponíveis para o seu perfil.' },
    { show: canSell && !canFinance && !hasNoActiveTeam, href: '/relatorios?tab=commissions', title: 'Minhas comissões', detail: 'Acompanhe comissões previstas, devidas, pagas e saldo em aberto.' },
    { show: can(session, 'contractTemplates'), href: '/modelos-contrato', title: 'Modelos de contrato', detail: 'Gerencie os modelos reutilizáveis de contrato da organização.' },
    { show: session.identity.active && !hasNoActiveTeam, href: '/documentos', title: 'Documentos', detail: 'Consulte minutas, contratos assinados, comprovantes e demonstrativos autorizados.' },
    { show: can(session, 'clients'), href: '/clientes', title: 'Clientes', detail: 'Encontre um cadastro na sua carteira.' },
    { show: can(session, 'venues'), href: '/locais', title: 'Locais', detail: 'Consulte endereços e contatos dos locais de shows.' },
    { show: can(session, 'artists'), href: '/artistas', title: 'Artistas', detail: isArtistOnly ? 'Consulte seu perfil artístico, mínimo e riders.' : 'Consulte artistas, valores mínimos de referência e riders padrão.' },
    { show: can(session, 'teams'), href: '/equipes', title: 'Equipes', detail: 'Cadastre equipes e vincule artistas.' },
    { show: can(session, 'people'), href: '/pessoas', title: 'Pessoas e vínculos', detail: 'Cadastre pessoas e ajuste os acessos da equipe.' },
    { show: can(session, 'audit'), href: '/historico', title: 'Histórico', detail: 'Consulte as alterações comerciais, de cadastro e acesso.' },
  ].filter(item => item.show);

  const hasCustodyDiff = Boolean(
    dashboard?.counts.financeCustodyCents !== null &&
      dashboard?.counts.financeCustodyCents !== undefined &&
      ((dashboard.counts.financeTransfersInCents && dashboard.counts.financeTransfersInCents !== '0') ||
        (dashboard.counts.financeTransfersOutCents && dashboard.counts.financeTransfersOutCents !== '0') ||
        dashboard.counts.financeCustodyCents !== dashboard.counts.financeReceivedCents),
  );

  return <>
    <Heading
      title={`Olá, ${session.name.split(' ')[0]}.`}
      detail={
        hasNoActiveTeam
          ? 'Conta ativa sem equipe vinculada'
          : session.identity.nineAdmin && !session.team
            ? 'Visão consolidada de todas as equipes'
            : undefined
      }
    >
      {canSell && <AddLink href="/comercial/novo">+ Novo Show</AddLink>}
    </Heading>

    {dashboard && (
      <section
        className="summary-metrics home-kpis"
        data-count={3 + (canCommercial ? 1 : 0) + (canProduction ? 1 : 0) + (canFinance ? 1 : 0)}
        aria-label="Resumo operacional"
      >
        <div className="metric">
          <small>Shows confirmados</small>
          <strong>{dashboard.counts.confirmedShows}</strong>
        </div>
        <div className="metric">
          <small>Apresentações em negociação</small>
          <strong>{dashboard.counts.negotiatingShows}</strong>
        </div>
        {canCommercial && (
          <div className="metric">
            <small>Volume confirmado ativo</small>
            <strong>{formatMoney(dashboard.counts.dealsConfirmedValueCents)}</strong>
            {dashboard.counts.dealsConfirmedValueIncomplete && <small>Parcial: há valores a definir ou restritos.</small>}
          </div>
        )}
        {canProduction && (
          <div className="metric">
            <small>Shows em Produção</small>
            <strong>{dashboard.counts.productionOpen}</strong>
            <small>
              {dashboard.counts.productionDelivered} {dashboard.counts.productionDelivered === 1 ? 'entregue' : 'entregues'} · {dashboard.counts.productionTotal} no escopo
            </small>
          </div>
        )}
        {canFinance && (
          <div className="metric">
            <small>Financeiro · Falta pagar</small>
            <strong>{formatMoney(dashboard.counts.financeToPayCents)}</strong>
            <small>
              Recebido: {formatMoney(dashboard.counts.financeReceivedCents)}
              {hasCustodyDiff ? ` · Custódia: ${formatMoney(dashboard.counts.financeCustodyCents)}` : ''}
            </small>
          </div>
        )}
        <div className="metric">
          <small>Indisponibilidades ativas</small>
          <strong>{dashboard.counts.unavailabilities}</strong>
        </div>
      </section>
    )}

    <div className={notifSummary?.items.length ? 'home-actions' : undefined}>
    {notifSummary && notifSummary.items.length > 0 && (
      <section className="panel inset stack" aria-label="Ações pendentes contextuais">
        <div className="section-head">
          <h2>Ações pendentes ({notifSummary.counts.pending})</h2>
          <Link href="/notificacoes" prefetch={false}>Ver notificações ›</Link>
        </div>
        <div className="stack">
          {notifSummary.items.slice(0, 3).map(item => (
            <Link
              key={item.eventKey}
              href={item.href ?? '/notificacoes'}
              prefetch={false}
              className="show-row"
              style={{ textDecoration: 'none' }}
            >
              <div className="show-row-top">
                <strong>{item.title}</strong>
                <span className={`pill ${item.urgency === 'urgent' ? 'bad' : 'negotiation'}`}>
                  {item.urgency === 'urgent' ? 'Urgente' : 'Pendente'}
                </span>
              </div>
              <span>{item.contextLabel}</span>
              <small className="muted">{item.reason}</small>
            </Link>
          ))}
        </div>
      </section>
    )}

    {shortcuts.length > 0 && (
      <section className="panel inset stack" aria-label="Acessos do ambiente">
        <h2>Acessos rápidos</h2>
        <div className="shortcut-grid">
        {shortcuts.map(item => (
          <Link className="shortcut panel" title={item.detail} href={item.href} prefetch={false} key={item.href}>
            <span><strong>{item.title}</strong><small className="sr-only">{item.detail}</small></span>
            <span aria-hidden="true">›</span>
          </Link>
        ))}
        </div>
      </section>
    )}
    </div>

    {dashboard && (canAgenda || canCommercial) && (
      <div className="home-grid">
        {canAgenda && (
          <section className="panel inset stack" aria-label="Próximas apresentações">
            <div className="section-head">
              <h2>Próximas apresentações</h2>
              <Link href="/agenda" prefetch={false}>Abrir agenda ›</Link>
            </div>
            {dashboard.upcoming.length ? (
              <div className="stack">
                {dashboard.upcoming.map(item => {
                  const meta = statusMeta(item.statusKey);
                  const card = (
                    <>
                      <div className="show-row-top">
                        <strong>{item.artistName} · {item.title}</strong>
                        <span className={`pill ${meta.tone}`}>{meta.label}</span>
                      </div>
                      <small className="muted">
                        {formatShowTiming(item.commercialDate, item.clockTime, item.overnight, item.effectiveDate)}
                        {item.city ? ` · ${item.city}${item.region ? '/' + item.region : ''}` : ''}
                      </small>
                    </>
                  );
                  return item.canOpenCommercial ? (
                    <Link key={item.id} href={`/comercial/${item.dealId}`} prefetch={false} className="show-row" style={{ textDecoration: 'none' }}>
                      {card}
                    </Link>
                  ) : (
                    <Link key={item.id} href={`/agenda${item.commercialDate ? '?data=' + item.commercialDate : ''}`} prefetch={false} className="show-row" style={{ textDecoration: 'none' }}>
                      {card}
                    </Link>
                  );
                })}
              </div>
            ) : (
              <Empty>Nenhuma apresentação futura prevista neste ambiente.</Empty>
            )}
          </section>
        )}

        {canCommercial && (
          <section className="panel inset stack" aria-label="Negociações aguardando confirmação">
            <div className="section-head">
              <h2>Negociações em andamento</h2>
              <Link href="/comercial" prefetch={false}>Ver todas ›</Link>
            </div>
            {dashboard.pendingConfirmations.length ? (
              <div className="stack">
                {dashboard.pendingConfirmations.map(deal => {
                  const meta = statusMeta(deal.statusKey);
                  return (
                    <Link key={deal.id} href={`/comercial/${deal.id}`} prefetch={false} className="show-row" style={{ textDecoration: 'none' }}>
                      <div className="show-row-top">
                        <strong>{deal.title}</strong>
                        <span className={`pill ${meta.tone}`}>{meta.label}</span>
                      </div>
                      <small className="muted">
                        {deal.shows.map(s => s.artistName).join(' + ')} · {deal.clientName} · {formatMoney(deal.totalCents)}
                      </small>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <Empty>Nenhuma negociação aberta aguardando sinal ou contrato.</Empty>
            )}
          </section>
        )}
        {ownCommissions.length > 0 && (
          <section className="panel inset stack" aria-label="Suas comissões preservadas">
            <h2>Suas comissões preservadas</h2>
            <p className="muted">Seus direitos e pagamentos próprios de comissão permanecem disponíveis para consulta.</p>
            <Archive rows={ownCommissions.map(r => ({ label: [r.title, r.artistName, formatDateBr(r.commercialDate)].join(" "), due: r.dueCents, paid: r.paidCents }))}>{ownCommissions.map(item => (
              <div className="sub-card" key={item.teamId + item.showId}>
                <strong>{item.artistName} · {item.title}</strong>
                <small className="muted">
                  {formatDateBr(item.commercialDate)} · Devido: {formatMoney(item.dueCents)} · Pago: {formatMoney(item.paidCents)}
                </small>
              </div>
            ))}</Archive>
          </section>
        )}
      </div>
    )}

    {dashboard && !canFinance && (isArtistOnly || (dashboard.artistStatements && dashboard.artistStatements.length > 0)) && (
      <section className="panel inset stack" aria-label="Demonstrativos fechados do Artista">
        <h2>Meus demonstrativos fechados</h2>
        <p className="muted">Acesse o PDF individual de cada apresentação já concluída no Financeiro.</p>
        {dashboard.artistStatements && dashboard.artistStatements.length > 0 ? (
          <div className="stack">
            <Archive rows={dashboard.artistStatements.map(r => ({ label: [r.showTitle, r.artistName, r.teamName, formatDateBr(r.commercialDate)].join(" ") }))}>{dashboard.artistStatements.map(st => (
              <div className="sub-card fin-line-row" key={st.closureId}>
                <div>
                  <strong>{st.showTitle} · {st.teamName} · Fechamento v{st.version}</strong>
                  <small className="muted">
                    {st.artistName} · {formatDateBr(st.commercialDate)} · Sua participação: {formatMoney(st.ownShareCents)}
                  </small>
                </div>
                {st.document && (
                  <a href={`/api/foundation/documents/${st.document.id}`} className="button small">
                    Baixar PDF v{st.version}
                  </a>
                )}
              </div>
            ))}</Archive>
          </div>
        ) : (
          <Empty>Nenhum demonstrativo fechado disponível ainda. Assim que o Financeiro concluir o fechamento de um show, o PDF aparecerá aqui automaticamente.</Empty>
        )}
      </section>
    )}

    {hasNoActiveTeam && (
      <div className="stack">
        <section className="panel inset stack" aria-label="Orientação de acesso">
          <h2>Acesso aguardando vinculação</h2>
          <p className="notice" role="status">
            Sua conta está ativa, mas ainda não tem equipe ou função operacional vinculada. Fale com o administrador da Nine Shows para configurar sua equipe, seu papel e os artistas do seu escopo.
          </p>
          <div className="actions">
            <Link href="/relatorios" prefetch={false} className="button quiet small">Consultar histórico próprio em Relatórios ›</Link>
          </div>
        </section>
        {ownHistory.length > 0 && (
          <section className="panel inset stack" aria-label="Seu histórico comercial próprio">
            <h2>Seu histórico comercial preservado</h2>
            <p className="muted">Mesmo sem equipe ativa no momento, suas negociações próprias permanecem registradas para consulta.</p>
            <Archive rows={ownHistory.map(item => ({ label: item.shows.map(s => [s.artistName, s.title, formatDateBr(s.commercialDate)].join(' ')).join(' ') }))}>{ownHistory.map(item => (
              <div className="sub-card" key={item.id}>
                <strong>{item.shows.map(s => `${s.artistName} · ${s.title}`).join(' / ')}</strong>
                <small className="muted">
                  {item.shows.map(s => `${formatDateBr(s.commercialDate)} (${s.confirmed ? 'Confirmado' : 'Em negociação'})`).join(' · ')}
                </small>
              </div>
            ))}</Archive>
          </section>
        )}
        {ownCommissions.length > 0 && (
          <section className="panel inset stack" aria-label="Suas comissões preservadas">
            <h2>Suas comissões preservadas</h2>
            <p className="muted">Seus direitos e pagamentos próprios de comissão permanecem disponíveis para consulta.</p>
            <Archive rows={ownCommissions.map(r => ({ label: [r.title, r.artistName, formatDateBr(r.commercialDate)].join(" "), due: r.dueCents, paid: r.paidCents }))}>{ownCommissions.map(item => (
              <div className="sub-card" key={item.teamId + item.showId}>
                <strong>{item.artistName} · {item.title}</strong>
                <small className="muted">
                  {formatDateBr(item.commercialDate)} · Devido: {formatMoney(item.dueCents)} · Pago: {formatMoney(item.paidCents)}
                </small>
              </div>
            ))}</Archive>
          </section>
        )}
      </div>
    )}
  </>;
}
