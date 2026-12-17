import { roleLabels } from '@/domain/policy';
import { can, type Session } from '@/server/access';
import { ActionForm } from './action-form';
import { AccountMenu } from './account-menu';
import { DraftLink } from './draft-link';
import { Brand, Monogram } from './shared';

const nav = [
  ['inicio', 'Início'],
  ['clientes', 'Comercial'],
  ['artistas', 'Artistas'],
  ['equipes', 'Equipes'],
  ['pessoas', 'Pessoas'],
  ['historico', 'Histórico'],
] as const;

export function Shell({ session, section, children }: { session: Session; section: string; children: React.ReactNode }) {
  const matrix = {
    inicio: true, clientes: can(session, 'clients'), artistas: can(session, 'artists'),
    equipes: can(session, 'teams'), pessoas: can(session, 'people'), historico: can(session, 'audit'),
  };
  const current = section === 'locais' ? 'clientes' : section;
  const roles = session.identity.nineAdmin ? 'ADMIN' : session.roles.map(role => roleLabels[role]).join(' · ');
  const context = session.team?.name ?? (session.identity.nineAdmin ? 'Nine Shows' : 'Sem equipe ativa');
  return <>
    <a className="skip" href="#conteudo">Ir para o conteúdo</a>
    <div className="topbar">
      <div className="topbar-inner">
        <DraftLink href="/inicio" className="brand-link"><Brand /></DraftLink>
        <nav aria-label="Navegação principal">
          {nav.filter(([slug]) => matrix[slug]).map(([slug, name]) => <a href={'/' + slug} aria-current={current === slug ? 'page' : undefined} key={slug}>{name}</a>)}
        </nav>
        <AccountMenu>
          <summary><Monogram name={session.name} /><span><strong>{session.name}</strong><small>{roles || 'Minha conta'}</small></span></summary>
          <div className="account-content stack">
            <h2>Minha conta</h2>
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
    <main className="wrap" id="conteudo" tabIndex={-1}>
      <div className="context-strip"><span>Ambiente de teste</span><strong>{context}</strong></div>
      {session.contextChanged && <p className="notice" role="status">Seu acesso à equipe anterior mudou. Confira o ambiente atual.</p>}
      {children}
    </main>
  </>;
}
