import { canAct, roleLabels } from '@/domain/policy';
import { can, type Session } from '@/server/access';
import { ActionForm } from './action-form';
import { AccountMenu } from './account-menu';
import { DraftLink, MainNavigation } from './draft-link';
import { FeedbackDialogTrigger } from './feedback-dialog';
import { AdminDropdown, ContextSwitcher, type AdminNavItem } from './nav-menus';
import { Brand, Monogram } from './shared';

export function Shell({
  session,
  section,
  unreadNotifications = 0,
  children,
}: {
  session: Session;
  section: string;
  unreadNotifications?: number;
  children: React.ReactNode;
}) {
  const canAgenda = canAct(session.identity, session.teamId, 'agenda.read');
  const canCommercial = canAct(session.identity, session.teamId, 'commercial.read');
  const canProduction = canAct(session.identity, session.teamId, 'production.read');
  const canFinance = canAct(session.identity, session.teamId, 'finance.read');
  const canClients = can(session, 'clients');
  const nav: Array<{ slug: string; href: string; name: string; show: boolean }> = [
    { slug: 'inicio', href: '/inicio', name: 'Início', show: true },
    { slug: 'agenda', href: '/agenda', name: 'Agenda', show: canAgenda },
    {
      slug: 'comercial',
      href: canCommercial ? '/comercial' : '/clientes',
      name: 'Comercial',
      show: canCommercial || canClients,
    },
    { slug: 'producao', href: '/producao', name: 'Produção', show: canProduction },
    { slug: 'financeiro', href: '/financeiro', name: 'Financeiro', show: canFinance },
    { slug: 'relatorios', href: '/relatorios', name: 'Relatórios', show: session.identity.active },
    { slug: 'artistas', href: '/artistas', name: 'Artistas', show: can(session, 'artists') },
  ];
  const adminNav: AdminNavItem[] = [
    { slug: 'modelos-contrato', href: '/modelos-contrato', name: 'Modelos de contrato', detail: 'Biblioteca institucional de minutas', show: can(session, 'contractTemplates') },
    { slug: 'documentos', href: '/documentos', name: 'Documentos', detail: 'Biblioteca de PDFs e comprovantes', show: session.identity.nineAdmin },
    { slug: 'equipes', href: '/equipes', name: 'Equipes', detail: 'Organizações e artistas vinculados', show: can(session, 'teams') },
    { slug: 'pessoas', href: '/pessoas', name: 'Pessoas', detail: 'Cadastros, contas e acessos', show: can(session, 'people') },
    { slug: 'historico', href: '/historico', name: 'Histórico', detail: 'Registro de alterações e auditoria', show: can(session, 'audit') },
    { slug: 'relatos', href: '/relatos', name: 'Relatos e comunicados', detail: 'Feedback, avisos e fila local', show: session.identity.nineAdmin },
  ]
    .filter(item => item.show)
    .map(({ slug, href, name, detail }) => ({ slug, href, name, detail }));

  const current = section === 'locais' || section === 'clientes' ? 'comercial' : section;
  const roles = session.identity.nineAdmin ? 'ADMIN' : session.roles.map(role => roleLabels[role]).join(' · ');
  const context = session.team?.name ?? (session.identity.nineAdmin ? 'Nine Shows' : 'Sem equipe ativa');
  return <>
    <a className="skip" href="#conteudo">Ir para o conteúdo</a>
    <div className="topbar" data-account={session.accountId}>
      <div className="topbar-inner">
        <DraftLink href="/inicio" className="brand-link"><Brand /></DraftLink>
        <MainNavigation current={current}>
          {nav.filter(item => item.show).map(item => (
            <DraftLink href={item.href} aria-current={current === item.slug ? 'page' : undefined} key={item.slug}>
              {item.name}
            </DraftLink>
          ))}
          <AdminDropdown items={adminNav} current={current} />
        </MainNavigation>
        <div className="topbar-right">
          {session.identity.active && (
            <DraftLink
              href="/notificacoes"
              className="notif-bell"
              aria-label={unreadNotifications > 0 ? `Notificações (${unreadNotifications} não lidas)` : 'Notificações'}
              aria-current={current === 'notificacoes' ? 'page' : undefined}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {unreadNotifications > 0 && (
                <span className="notif-badge">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </DraftLink>
          )}
          <AccountMenu>
            <summary><Monogram name={session.name} /><span><strong>{session.name}</strong><small>{roles || 'Minha conta'}</small></span></summary>
            <div className="account-content stack">
              <h2>Minha conta</h2>
              <DraftLink href="/perfil" className="button small quiet">Meu perfil e acessos</DraftLink>
              {session.identity.active && <FeedbackDialogTrigger context={session.teamId} />}
              {session.teams.length > 1 || (session.identity.nineAdmin && session.teams.length > 0) ?
                <ActionForm action="context" label="Abrir ambiente" next="/inicio" protect={false}>
                  <label>Ambiente de trabalho
                    <select name="teamId" defaultValue={session.teamId ?? ''}>
                      {session.identity.nineAdmin && <option value="">Nine Shows · todas as equipes</option>}
                      {session.teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
                    </select>
                  </label>
                </ActionForm> : <p>{context}</p>}
              <ActionForm endpoint="logout" label="Sair" next="/login" quiet protect={false} />
            </div>
          </AccountMenu>
        </div>
      </div>
    </div>
    <main className="wrap" id="conteudo" tabIndex={-1}>
      <ContextSwitcher
        currentTeamId={session.teamId}
        currentLabel={context}
        isAdmin={session.identity.nineAdmin}
        teams={session.teams.map(t => ({ id: t.id, name: t.name }))}
      />
      {session.contextChanged && <p className="notice" role="status">Seu acesso à equipe anterior mudou. Confira o ambiente atual.</p>}
      {children}
    </main>
  </>;
}
