import Link from 'next/link';
import { canActOnArtist, canManageArtistCareerRule, roleLabels, type Role } from '@/domain/policy';
import type { Prisma } from '@/generated/prisma/client';
import { can, type Session } from '@/server/access';
import { buildEffectiveAccessPreview } from '@/server/accounts';
import { participant, artistOptions, audit, auditFilterOptions, organizations, readers } from '@/server/catalog';
import { getArtistCareerRules } from '@/server/finance';
import { getArtistResponsibilitySettings } from '@/server/responsibilities';
import { missing } from '@/server/problems';
import { AccountAdminPanel } from './account-admin-panel';
import { ActionForm } from './action-form';
import { AuditFilterBar } from './audit-filters';
import { formatMoney } from './format';
import { ArtistCommercialSection } from './artist-commercial-form';
import { ArtistResponsibilitiesPanel } from './artist-responsibilities-panel';
import { CareerRulePanel } from './career-rule-panel';
import { MembershipForm } from './membership-form';
import { OrganizationAdminPanel } from './organization-admin-panel';
import { AddLink, Back, Empty, Heading, Monogram, Panel, Row, TextField } from './shared';
import { Search, CatalogPages } from './search';

type Props = {
  tx: Prisma.TransactionClient; session: Session; record?: string; q: string; page: number;
  editing: boolean; team?: string; role?: Role;
  peopleFilters?: { status?: string; role?: string; teamId?: string; artistId?: string };
  auditFilters?: { actorId?: string; from?: string; to?: string; action?: string; entity?: string; teamId?: string };
};

function formatLastAccess(lastLoginAt: Date | null | undefined, provisionedAt: Date | null | undefined): string {
  if (lastLoginAt) {
    return `Último acesso: ${lastLoginAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`;
  }
  return provisionedAt ? 'Nunca acessou' : 'Sem registro anterior';
}

const personStatus = (
  account: { active: boolean; lifecycleStatus?: string; nineAdmin: boolean } | null,
  hasActiveLink: boolean,
) => {
  if (!account) return 'Sem conta';
  if (account.lifecycleStatus === 'PENDING_INVITE') return 'Convite pendente';
  if (!account.active || account.lifecycleStatus === 'DISABLED') return 'Conta inativa';
  if (account.nineAdmin) return 'Conta ativa · ADMIN';
  return hasActiveLink ? 'Conta ativa · com vínculo' : 'Conta ativa · sem vínculo neste ambiente';
};

export async function PeoplePage({ tx, session, record, q, page, editing, team, role, peopleFilters }: Props) {
  if (!record) {
    const pf = {
      status: peopleFilters?.status ?? '',
      role: peopleFilters?.role ?? '',
      teamId: peopleFilters?.teamId ?? '',
      artistId: peopleFilters?.artistId ?? '',
    };
    const [result, teamOpts, artistOpts] = await Promise.all([
      readers.people.list(tx, session, q, page, pf),
      readers.teams.list(tx, session, ''),
      readers.artists.list(tx, session, ''),
    ]);
    const rows = result.slice(0, 50);
    const emptyScopePeople = rows.filter(
      p => p.account?.active && !p.account.nineAdmin && p.memberships.some(m => m._count.artists === 0),
    );
    const hasFilter = Boolean(q || pf.status || pf.role || pf.teamId || pf.artistId);
    const pageHref = (nextPage: number) => {
      const sp = new URLSearchParams();
      if (q) sp.set('q', q);
      if (pf.status) sp.set('status', pf.status);
      if (pf.role) sp.set('role', pf.role);
      if (pf.teamId) sp.set('teamId', pf.teamId);
      if (pf.artistId) sp.set('artistId', pf.artistId);
      if (nextPage > 1) sp.set('pagina', String(nextPage));
      const qs = sp.toString();
      return qs ? `/pessoas?${qs}` : '/pessoas';
    };
    return <>
      <Heading title="Pessoas e vínculos" detail="Cadastre a pessoa uma vez e defina conta, acessos e vínculos por equipe." category="Administração">
        <AddLink href="/pessoas/novo">Nova pessoa</AddLink>
      </Heading>
      {emptyScopePeople.length > 0 && (
        <div className="notice warn" role="status">
          <strong>Vínculos ativos sem artistas selecionados ({emptyScopePeople.length}):</strong>{' '}
          {emptyScopePeople.map(p => p.name).join(', ')}. Abra o cadastro para selecionar os artistas correspondentes à função.
        </div>
      )}
      <form method="get" action="/pessoas" className="panel inset stack" aria-label="Filtros de pessoas e acessos">
        <div className="fields grid">
          <label>
            Buscar pessoa, e-mail, equipe ou artista
            <input type="search" name="q" defaultValue={q} maxLength={160} placeholder="Nome, e-mail, referência ou artista" />
          </label>
          <label>
            Situação da conta
            <select name="status" defaultValue={pf.status}>
              <option value="">Todas as situações</option>
              <option value="active">Conta ativa</option>
              <option value="pending_invite">Convite pendente</option>
              <option value="inactive">Conta inativa / bloqueada</option>
              <option value="no_account">Sem conta</option>
              <option value="empty_scope">Vínculo sem artistas</option>
            </select>
          </label>
          <label>
            Função
            <select name="role" defaultValue={pf.role}>
              <option value="">Todas as funções</option>
              <option value="ADMIN">ADMIN Nine</option>
              <option value="MANAGER">Gestão</option>
              <option value="SELLER">Comercial</option>
              <option value="PRODUCER">Produção</option>
              <option value="FINANCE">Financeiro</option>
              <option value="ARTIST">Artista</option>
            </select>
          </label>
          {!session.teamId && (
            <label>
              Equipe
              <select name="teamId" defaultValue={pf.teamId}>
                <option value="">Todas as equipes</option>
                {teamOpts.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Artista vinculado
            <select name="artistId" defaultValue={pf.artistId}>
              <option value="">Todos os artistas</option>
              {artistOpts.map(a => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="actions">
          <button type="submit" className="button primary small">Filtrar</button>
          {hasFilter && <Link href="/pessoas" prefetch={false} className="button small quiet">Limpar filtros</Link>}
        </div>
      </form>
      <section className="panel listing" aria-label="Pessoas cadastradas">
        {rows.length > 0 && <div className="list-heading"><h2>Pessoas</h2><p className="muted">{rows.length} {rows.length === 1 ? 'cadastro exibido' : 'cadastros exibidos'}</p></div>}
        {rows.length ? rows.map(person => {
          const emptyRoles = person.memberships.filter(m => m._count.artists === 0).map(m => `${roleLabels[m.role]} (${m.team.name})`);
          const subParts = [
            person.account?.email,
            person.reference,
            person.account ? formatLastAccess(person.account.lastLoginAt, person.account.provisionedAt) : null,
            emptyRoles.length ? `Sem artistas vinculados em: ${emptyRoles.join(', ')}` : null,
          ].filter(Boolean);
          return <Row key={person.id} href={'/pessoas/' + person.id} name={person.name} sub={subParts.join(' · ') || null} badge={personStatus(person.account, person.memberships.length > 0)} teams={[...new Set(person.memberships.map(link => link.team.name))]} />;
        })
          : <Empty>Nenhuma pessoa encontrada para os filtros selecionados.</Empty>}
      </section>
      {(page > 1 || result.length > 50) && (
        <div className="actions">
          {page > 1 && <Link className="button" href={pageHref(page - 1)} prefetch={false}>Anterior</Link>}
          {result.length > 50 && <Link className="button" href={pageHref(page + 1)} prefetch={false}>Próxima página</Link>}
        </div>
      )}
    </>;
  }
  if (record === 'novo') return <>
    <Back href="/pessoas">Pessoas</Back>
    <Heading title="Nova pessoa" category="Gestão" />
    <Panel title="Cadastro da pessoa">
      <ActionForm action="person.create" fixed={{ context: session.teamId }} next="/pessoas/{id}" label="Salvar pessoa" cancel="/pessoas" success="cadastro">
        <TextField name="name" label="Nome" required />
        <TextField name="reference" label="Referência para identificar a pessoa (opcional)" />
        <p className="muted">O cadastro da pessoa não cria uma conta de acesso.</p>
      </ActionForm>
    </Panel>
  </>;
  const person = await readers.people.detail(tx, session, record);
  if (!person) throw missing();
  const accessPreview = await buildEffectiveAccessPreview(tx, person.id);
  const link = '/pessoas/' + person.id;
  const teams = session.teamId ? session.teams.filter(item => item.id === session.teamId) : session.teams;
  const selected = teams.find(item => item.id === team) ?? teams[0];
  const selectedRole = role ?? 'SELLER';
  const options = selected ? await artistOptions(tx, session, person.id) : [];
  const activeRoleLabels = person.account?.nineAdmin
    ? ['ADMIN Nine']
    : [...new Set(person.memberships.filter(m => m.active).map(m => roleLabels[m.role]))];
  const personCategory = activeRoleLabels.length ? activeRoleLabels.join(' · ') : 'Cadastro de pessoa';
  return <>
    <Back href="/pessoas">Pessoas</Back>
    <Heading title={person.name} detail={person.reference ?? undefined} category={personCategory}>
      {!editing && <AddLink href={link + '?editar=1'}>Editar cadastro</AddLink>}
    </Heading>
    <div className="stack">
      {editing && <Panel title="Identificação">
        <ActionForm action="person.update" fixed={{ context: session.teamId, id: person.id }} next={link} label="Salvar alterações" cancel={link} success="cadastro">
          <div className="fields grid">
            <TextField name="name" label="Nome" value={person.name} required />
            <TextField name="reference" label="Referência para identificar a pessoa (opcional)" value={person.reference} />
          </div>
        </ActionForm>
      </Panel>}
      <Panel title="Conta e sessões">
        <div className="setting-row">
          <div>
            <strong>{personStatus(person.account, person.memberships.some(item => item.active))}</strong>
            <small>
              {person.account?.email ?? 'Você pode cadastrar os vínculos desta pessoa antes de ela ter uma conta.'}
              {person.account ? ` · ${formatLastAccess(person.account.lastLoginAt, person.account.provisionedAt)}` : ''}
              {person.account ? ` · ${person.activeSessionsCount} ${person.activeSessionsCount === 1 ? 'sessão ativa' : 'sessões ativas'}` : ''}
              {person.pendingToken
                ? ` · Link ${person.pendingToken.purpose === 'INVITE' ? 'de convite' : 'de redefinição'} ativo até ${person.pendingToken.expiresAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
                : ''}
            </small>
          </div>
        </div>
        {session.identity.nineAdmin && (
          <AccountAdminPanel
            context={session.teamId}
            personId={person.id}
            account={
              person.account
                ? {
                    id: person.account.id,
                    email: person.account.email,
                    active: person.account.active,
                    lifecycleStatus: person.account.lifecycleStatus,
                    nineAdmin: person.account.nineAdmin,
                    passwordSetAt: person.account.passwordSetAt?.toISOString() ?? null,
                  }
                : null
            }
            activeSessionsCount={person.activeSessionsCount}
          />
        )}
        {person.account && !person.account.nineAdmin && (
          <div className="actions">
            {person.account.lifecycleStatus === 'PENDING_INVITE' ? (
              <ActionForm
                action="account.active"
                fixed={{
                  id: person.account.id,
                  context: session.teamId,
                  revision: person.account.revision,
                  active: false,
                }}
                next={link}
                label="Bloquear convite"
                success="acesso"
                quiet
              >
                <p className="muted">Bloqueia a conta e revoga o link de convite pendente.</p>
                <TextField name="reason" label="Motivo (opcional)" limit={240} />
              </ActionForm>
            ) : (
              <ActionForm
                action="account.active"
                fixed={{
                  id: person.account.id,
                  context: session.teamId,
                  revision: person.account.revision,
                  active: !person.account.active,
                }}
                next={link}
                label={person.account.active ? 'Desativar conta' : 'Ativar conta'}
                success="acesso"
                quiet
              >
                {person.account.active && (
                  <>
                    <p className="muted">A desativação encerra as sessões abertas, revoga links pendentes e preserva o histórico.</p>
                    <TextField name="reason" label="Motivo (opcional)" limit={240} />
                  </>
                )}
              </ActionForm>
            )}
          </div>
        )}
      </Panel>
      <Panel title="Prévia de acessos efetivos (somente leitura)">
        <p className="muted" style={{ marginTop: 0 }}>
          Resumo calculado pela política canônica do sistema. Não executa troca de sessão e não exibe valores financeiros, carteiras ou dados Pix.
        </p>
        {accessPreview.alerts.length > 0 && (
          <div className="stack">
            {accessPreview.alerts.map(a => (
              <p key={a} className="notice warn" role="status">{a}</p>
            ))}
          </div>
        )}
        {accessPreview.teams.length > 0 ? (
          <div className="stack">
            {accessPreview.teams.map(t => (
              <article key={t.teamId ?? 'global'} className="sub-card stack">
                <div className="section-head">
                  <strong>{t.teamName}</strong>
                  <small className="muted">{t.organizationName}</small>
                </div>
                {t.roles.length > 0 && (
                  <div className="stack">
                    {t.roles.map(r => (
                      <div key={r.role}>
                        <span className="pill neutral">{r.roleLabel}</span>{' '}
                        <small className="muted">
                          {r.emptyScope ? 'Sem artistas vinculados' : `Artistas: ${r.artistNames.join(', ')}`}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
                <small className="muted">
                  Módulos autorizados: {t.areas.length ? t.areas.join(', ') : 'Início e Notificações'}
                </small>
                {t.capabilities.length > 0 && (
                  <small className="muted">
                    Capacidades efetivas: {t.capabilities.join(' · ')}
                  </small>
                )}
              </article>
            ))}
          </div>
        ) : (
          <Empty>Nenhum acesso operacional ativo para esta pessoa.</Empty>
        )}
      </Panel>
      <Panel title="Vínculos">
        {person.memberships.length ? person.memberships.map(item => {
          const artistNames = item.artists.map(a => a.teamArtist.artist.name);
          const noScope = item.active && artistNames.length === 0;
          return <div className="setting-row" key={item.teamId + item.role}>
            <div>
              <div className="row-actions" style={{ gap: 8 }}>
                <strong>{roleLabels[item.role]}</strong>
                {noScope && <span className="pill warn">Sem artistas vinculados</span>}
              </div>
              <small>
                {item.team.name} · {item.active ? 'Ativo' : 'Inativo'}
                {artistNames.length > 0 ? ` · Artistas: ${artistNames.join(', ')}` : ' · Nenhum artista vinculado'}
              </small>
            </div>
            <a className="button" href={link + '?equipe=' + item.teamId + '&funcao=' + item.role + '#vinculo'}>Editar vínculo</a>
          </div>;
        }) : <Empty>Nenhum vínculo neste ambiente.</Empty>}
        {selected && <MembershipForm teams={teams} initialTeam={selected.id} initialRole={selectedRole}
          memberships={person.memberships} options={options} personId={person.id} context={session.teamId} link={link}
          accountActive={person.account?.active ?? null} />}
      </Panel>
    </div>
  </>;
}

export async function TeamsPage({ tx, session, record, q, page, editing }: Props) {
  if (!record) {
    const [result, orgs] = await Promise.all([
      readers.teams.list(tx, session, q, page),
      session.identity.nineAdmin && !session.teamId ? organizations(tx, session) : Promise.resolve([]),
    ]);
    const rows = result.slice(0, 50);
    return <div className="stack">
      <Heading title="Equipes" detail="Acompanhe os artistas e a organização de cada equipe." category="Gestão">
        {!session.teamId && <AddLink href="/equipes/novo">Nova equipe</AddLink>}
      </Heading>
      <Search href="/equipes" endpoint="teams" label="Buscar equipe" value={q} />
      <section className="panel listing" aria-label="Equipes cadastradas">
        {rows.length ? rows.map(team => <Row key={team.id} href={'/equipes/' + team.id} name={team.name} sub={team.organization.name} />)
          : <Empty>Nenhuma equipe encontrada.</Empty>}
      </section>
      <CatalogPages href="/equipes" query={q} page={page} more={result.length > 50} />
      {session.identity.nineAdmin && !session.teamId && (
        <OrganizationAdminPanel organizations={orgs} />
      )}
    </div>;
  }
  if (record === 'novo') {
    const orgs = await organizations(tx, session);
    return <>
      <Back href="/equipes">Equipes</Back>
      <Heading title="Nova equipe" category="Gestão" />
      <Panel title="Dados da equipe">
        <ActionForm action="team.create" fixed={{ context: session.teamId }} next="/equipes/{id}" label="Salvar equipe" cancel="/equipes" success="cadastro">
          <TextField name="name" label="Nome da equipe" required />
          <label>Organização<select name="organizationId" required defaultValue=""><option value="" disabled>Escolha a organização</option>
            {orgs.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label>
        </ActionForm>
      </Panel>
    </>;
  }
  const team = await readers.teams.detail(tx, session, record);
  if (!team) throw missing();
  const link = '/equipes/' + team.id;
  const available = session.teamId ? [] : (await readers.artists.list(tx, session, '')).filter(artist => !team.artists.some(item => item.artist.id === artist.id));
  return <>
    <Back href="/equipes">Equipes</Back>
    <Heading title={team.name} detail={team.organization.name} category="Gestão">
      {!editing && <AddLink href={link + '?editar=1'}>Editar equipe</AddLink>}
    </Heading>
    <div className="stack">
      {editing && <Panel title="Editar equipe">
        <ActionForm action="team.update" fixed={{ context: session.teamId, id: team.id }} next={link} label="Salvar alterações" cancel={link} success="cadastro">
          <TextField name="name" label="Nome da equipe" value={team.name} required />
        </ActionForm>
      </Panel>}
      <Panel title="Artistas da equipe">
        {team.artists.length ? team.artists.map(({ artist }) => <Row key={artist.id} href={'/artistas/' + artist.id} name={artist.name} />)
          : <Empty>Esta equipe ainda não tem artistas vinculados.</Empty>}
        <div className="actions"><AddLink href={'/artistas/novo?equipe=' + team.id}>Novo artista nesta equipe</AddLink></div>
        {available.length > 0 && <details className="field-group"><summary>Vincular artista cadastrado</summary>
          <ActionForm action="artist.link" fixed={{ context: session.teamId, teamId: team.id }} label="Vincular artista" next={link} success="vinculo">
            <label>Artista<select name="artistId" required defaultValue=""><option value="" disabled>Escolha o artista</option>
              {available.map(artist => <option key={artist.id} value={artist.id}>{artist.name}</option>)}</select></label>
          </ActionForm>
        </details>}
      </Panel>
    </div>
  </>;
}

export async function ArtistsPage({ tx, session, record, q, page, team, editing }: Props) {
  if (!record) {
    const result = await readers.artists.list(tx, session, q, page);
    const rows = result.slice(0, 50);
    return <>
      <Heading title="Artistas" detail="Artistas disponíveis no seu ambiente.">
        {can(session, 'teams') && <AddLink href="/artistas/novo">Novo artista</AddLink>}
      </Heading>
      <Search href="/artistas" endpoint="artists" label="Buscar artista" value={q} />
      <section aria-label="Artistas cadastrados">
        {rows.length ? <div className="artist-grid">
          {rows.map(artist => {
            const metaParts = [
              artist.managementTeam?.name ? `Gestão: ${artist.managementTeam.name}` : null,
              artist.defaultRiderTitle ? 'Rider técnico' : null,
              artist.defaultHospitalityRiderTitle ? 'Camarim' : null,
              artist._count.careerRules > 0 ? 'Carreira 100%' : null,
            ].filter(Boolean);
            return <Link className="panel artist-card" key={artist.id} href={'/artistas/' + artist.id} prefetch={false}>
              <div className="artist-card-top">
                <Monogram name={artist.name} />
                <div className="artist-card-head">
                  <h2>{artist.name}</h2>
                  <small className="muted">{metaParts.join(' · ') || 'Configurações pendentes'}</small>
                </div>
              </div>
              <span className="artist-card-go" aria-hidden="true">Abrir perfil ›</span>
            </Link>;
          })}
        </div> : <div className="panel"><Empty>{q ? 'Nenhum artista encontrado.' : 'Nenhum artista disponível neste ambiente.'}</Empty></div>}
      </section>
      <CatalogPages href="/artistas" query={q} page={page} more={result.length > 50} />
    </>;
  }
  if (record === 'novo' && can(session, 'teams')) {
    const people = await readers.people.list(tx, session, '');
    const teams = session.teamId ? session.teams.filter(item => item.id === session.teamId) : session.teams;
    return <>
      <Back href="/artistas">Artistas</Back>
      <Heading title="Novo artista" category="Gestão" />
      <Panel title="Dados do artista">
        <ActionForm action="artist.create" fixed={{ context: session.teamId }} next="/artistas/{id}" label="Salvar artista" cancel="/artistas" success="cadastro">
          <TextField name="name" label="Nome artístico" required />
          <label>Equipe do artista<select name="teamId" defaultValue={teams.some(item => item.id === team) ? team : session.teamId ?? ''} required>
            <option value="" disabled>Escolha a equipe</option>{teams.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>Pessoa já cadastrada (opcional)<select name="personId">
            <option value="">Nenhuma pessoa selecionada</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}{person.reference ? ' · ' + person.reference : ''}</option>)}
          </select></label>
        </ActionForm>
      </Panel>
    </>;
  }
  const item = await readers.artists.detail(tx, session, record);
  if (!item) throw missing();
  const editable = can(session, 'teams');
  const canEditCommercial = canActOnArtist(session.identity, session.teamId, 'artist.commercial.edit', item.id);
  const canManageCareer = canManageArtistCareerRule(session.identity, session.teamId, item.id);
  const responsibilities = canEditCommercial ? await getArtistResponsibilitySettings(tx, session, item.id) : null;
  const [careerData, careerPeople] = canManageCareer
    ? await Promise.all([
        getArtistCareerRules(tx, session, item.id),
        tx.person.findMany({
          where: {
            inEnvironment: true,
            ...(session.teamId ? { OR: [{ ownerTeamId: null }, { ownerTeamId: session.teamId }] } : {}),
          },
          select: { id: true, name: true, reference: true, paymentDestination: true, paymentDestinationType: true },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: 200,
        }),
      ])
    : [null, []];
  const management = session.identity.nineAdmin && !session.teamId
    ? await tx.artist.findUnique({
        where: { id: item.id },
        select: { managementTeamId: true, managementRevision: true,
          teams: { where: { team: participant }, select: { team: { select: { id: true, name: true } } }, orderBy: { team: { name: 'asc' } } } },
      })
    : null;
  const link = '/artistas/' + item.id;
  return <>
    <Back href="/artistas">Artistas</Back>
    <header className="artist-hero">
      <div className="artist-hero-left">
        <Monogram name={item.name} />
        <div>
          <p className="eyebrow">Perfil do artista</p>
          <h1>{item.name}</h1>
          <p className="muted">
            Configurações reutilizáveis
            {item.managementTeam?.name ? ` · Gestão: ${item.managementTeam.name}` : ''}
          </p>
        </div>
      </div>
      {editable && !editing && <AddLink href={link + '?editar=1'}>Editar nome</AddLink>}
    </header>
    <div className="stack">
      {editing && editable && <Panel title="Dados do artista">
        <ActionForm action="artist.update" fixed={{ context: session.teamId, id: item.id }} next={link} label="Salvar alterações" cancel={link} success="cadastro">
          <TextField name="name" label="Nome artístico" value={item.name} required />
        </ActionForm>
      </Panel>}
      {management && (management.teams.length > 1 || !management.managementTeamId) && <Panel title="Gestão do artista">
        <div className="section-head">
          <strong>{management.teams.find(t => t.team.id === management.managementTeamId)?.team.name ?? 'Gestão a definir'}</strong>
          <small className="muted">Vincular outra equipe para vendas mantém a gestão atual.</small>
        </div>
        <details className="field-group">
          <summary>{management.managementTeamId ? 'Alterar gestão' : 'Definir gestão'}</summary>
          <ActionForm key={management.managementRevision} action="artist.management"
            fixed={{ context: null, artistId: item.id, revision: management.managementRevision }}
            next={link} label="Salvar gestão" success="cadastro">
            <label>Equipe gestora<select name="teamId" required defaultValue={management.managementTeamId ?? ''}>
              <option value="" disabled>Escolha uma equipe vinculada</option>
              {management.teams.map(({ team }) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select></label>
            <p className="muted">Vale para novas apresentações. Shows anteriores, Produção e Financeiro permanecem como estão.</p>
          </ActionForm>
        </details>
      </Panel>}
      <div className={responsibilities ? 'artist-top-grid' : undefined}>
        <ArtistCommercialSection
          artistId={item.id}
          context={session.teamId}
          minimumFeeCents={item.minimumFeeCents !== null ? item.minimumFeeCents.toString() : null}
          defaultRiderTitle={item.defaultRiderTitle}
          defaultRiderText={item.defaultRiderText}
          defaultRiderRevision={item.defaultRiderRevision}
          defaultHospitalityRiderTitle={item.defaultHospitalityRiderTitle}
          defaultHospitalityRiderText={item.defaultHospitalityRiderText}
          defaultHospitalityRiderRevision={item.defaultHospitalityRiderRevision}
          canEdit={canEditCommercial}
        />
        {responsibilities && <ArtistResponsibilitiesPanel artistId={item.id} context={session.teamId} settings={responsibilities} />}
      </div>
      {canManageCareer && careerData && (
        <CareerRulePanel
          artistId={item.id}
          context={session.teamId}
          canEdit={canManageCareer}
          canManageExternalFeeDefault={careerData.canManageExternalFeeDefault}
          rules={careerData.rules}
          people={careerPeople}
        />
      )}
    </div>
  </>;
}

const eventLabels: Record<string, string> = {
  'person.create': 'Pessoa cadastrada', 'person.update': 'Pessoa atualizada', 'team.create': 'Equipe cadastrada',
  'team.update': 'Equipe atualizada', 'artist.create': 'Artista cadastrado', 'artist.update': 'Artista atualizado',
  'artist.management': 'Gestão do artista alterada', 'artist.link': 'Artista vinculado', 'artist.responsibilities.update': 'Responsabilidades padrão do artista alteradas', 'membership.set': 'Vínculo ajustado', 'account.active': 'Situação da conta alterada',
  'client.create': 'Cliente cadastrado', 'client.update': 'Cliente atualizado', 'wallet.set': 'Carteira ajustada',
  'venue.create': 'Local cadastrado', 'venue.update': 'Local atualizado', context: 'Ambiente aberto',
  'deal.create': 'Negociação comercial criada', 'deal.pricing.update': 'Negociação atualizada',
  'deal.partial.update': 'Composição conhecida complementada', 'deal.pacts.update': 'Valores individuais pactuados',
  'deal.installments.update': 'Parcelas combinadas atualizadas', 'deal.client.replace': 'Cliente substituído na negociação',
  'show.include': 'Apresentação incluída no acordo', 'show.identity.update': 'Evento atualizado',
  'show.schedule.update': 'Data e horário atualizados', 'show.location.update': 'Local do show atualizado',
  'show.conditions.update': 'Condições especiais atualizadas', 'show.phase.set': 'Situação da apresentação alterada',
  'evidence.signal.record': 'Sinal comercial informado', 'evidence.signal.extend': 'Sinal estendido para apresentação',
  'evidence.contract.record': 'Contrato assinado anexado', 'document.upload': 'Arquivo privado enviado',
  'unavailability.create': 'Indisponibilidade registrada', 'unavailability.remove': 'Indisponibilidade removida',
  'artist.commercial.update': 'Parâmetros comerciais do artista atualizados',
  'negotiations.expire': 'Negociação encerrada por data passada',
  'finance.careerRule.save': 'Regra de carreira atualizada',
  'finance.prices.save': 'Valores individuais do pacote definidos',
  'finance.terms.save': 'Condições econômicas do Show atualizadas',
  'finance.receipt.save': 'Movimento financeiro registrado',
  'finance.receipt.void': 'Anotação de recebimento desfeita',
  'finance.receipt.attribute': 'Recebimento distribuído no pacote',
  'finance.signal.review': 'Sinal conferido no Financeiro',
  'finance.transfer.save': 'Repasse entre equipes registrado',
  'finance.transfer.void': 'Anotação de repasse desfeita',
  'finance.obligation.payment.record': 'Pagamento/acerto de obrigação registrado',
  'finance.obligation.payment.void': 'Anotação de pagamento desfeita',
  'finance.teamFee.override': 'Regra de Taxa Nine Shows configurada',
  'finance.teamFee.entry.record': 'Pagamento de Taxa Nine Shows registrado',
  'finance.teamFee.entry.review': 'Conferência de Taxa Nine Shows registrada',
  'finance.teamFee.entry.void': 'Registro de Taxa Nine Shows desfeito',
  'finance.show.close': 'Apresentação fechada no Financeiro',
  'finance.show.review.open': 'Revisão pós-fechamento aberta',
  'organization.create': 'Organização cadastrada',
  'organization.update': 'Identidade da organização atualizada',
  'account.provision': 'Conta provisionada (link de convite emitido)',
  'account.resetToken.create': 'Link descartável de redefinição emitido',
  'account.password.tokenSet': 'Senha definida via link descartável',
  'account.password.change': 'Senha própria alterada',
  'account.sessions.revoke': 'Sessões encerradas',
  'production.assign': 'Responsabilidade de Produção/Financeiro definida',
  'production.claim': 'Produção assumida',
  'production.entry.save': 'Custo de Produção registrado ou ajustado',
  'production.entry.remove': 'Custo de Produção retirado',
  'production.deliver': 'Prestação de contas entregue',
  'production.payment.record': 'Pagamento de custo registrado',
  'production.payment.void': 'Pagamento de custo estornado',
  'production.resource.record': 'Recurso disponibilizado registrado',
  'contract.draft.init': 'Minuta contratual iniciada',
  'contract.draft.save': 'Minuta contratual atualizada',
  'contract.version.issue': 'Versão contratual PDF emitida',
  'contract.version.markSent': 'Envio do contrato declarado',
  'contract.template.create': 'Modelo de contrato criado',
  'contract.template.update': 'Modelo de contrato atualizado',
  'contract.template.archive': 'Situação do modelo de contrato alterada',
  'client.access.request': 'Solicitação de acesso a cliente registrada',
  'client.access.review': 'Solicitação de acesso a cliente decidida',
  'feedback.create': 'Relato operacional registrado',
  'feedback.updateStatus': 'Situação do relato atualizada',
  'announcement.publish': 'Comunicado local publicado',
  'announcement.withdraw': 'Comunicado local retirado',
  'calendar.sync.simulate': 'Simulação local do Google Agenda',
  'calendar.sync.retry': 'Reprocessamento simulado do Google Agenda',
  'calendar.sync.revoke': 'Conexão simulada do Google Agenda revogada',
};
const detailLabels: Record<string, string> = {
  name: 'Nome', reference: 'Referência', active: 'Acesso', email: 'E-mail', phone: 'Telefone', city: 'Cidade',
  country: 'País', documentType: 'Tipo de documento', documentNumber: 'Documento', documentCountry: 'País emissor',
  region: 'Estado ou região', postalCode: 'CEP ou código postal', street: 'Logradouro', addressNumber: 'Número',
  complement: 'Complemento', contactName: 'Contato do local', contactPhone: 'Telefone do local', role: 'Função',
  artistNames: 'Artistas', seller: 'Vendedor', phase: 'Fase', commercialDate: 'Data comercial',
  clockTime: 'Horário', overnight: 'Madrugada seguinte (D+1)', totalCents: 'Total',
  amountCents: 'Valor', paidAt: 'Data do sinal', originalName: 'Arquivo', date: 'Data',
  minimumFeeCents: 'Valor mínimo', defaultRiderTitle: 'Rider técnico padrão', defaultHospitalityRiderTitle: 'Rider de camarim padrão',
  legalName: 'Razão social', tradeName: 'Nome fantasia', purpose: 'Finalidade', revokedCount: 'Sessões encerradas',
  otherSessionsRevoked: 'Outras sessões encerradas', status: 'Situação', category: 'Categoria',
};
const phaseLabels: Record<string, string> = {
  ACTIVE: 'Ativa', POSTPONED: 'Adiada', CANCELED: 'Cancelada', EXPIRED: 'Encerrada',
};
const entityLinkMap: Record<string, (entityId: string, after: Prisma.JsonValue) => string | null> = {
  person: id => `/pessoas/${id}`,
  account: (id, after) => {
    const pid = after && typeof after === 'object' && !Array.isArray(after) && typeof after.personId === 'string'
      ? after.personId
      : id;
    return `/pessoas/${pid}`;
  },
  membership: id => `/pessoas/${id}`,
  team: id => `/equipes/${id}`,
  organization: () => '/equipes',
  artist: id => `/artistas/${id}`,
  client: id => `/clientes/${id}`,
  venue: id => `/locais/${id}`,
  deal: id => `/comercial/${id}`,
  contract: id => `/comercial/${id}/contrato`,
  feedback: () => '/relatos',
  announcement: () => '/relatos?tab=comunicados',
  'calendar-sync': () => '/relatos?tab=agenda',
};
function formatAuditValue(key: string, value: Prisma.JsonValue | undefined): string {
  if (value === null || value === undefined || value === '') return 'Em branco';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (key === 'role' && typeof value === 'string' && Object.hasOwn(roleLabels, value)) return roleLabels[value as Role];
  if (key === 'phase' && typeof value === 'string' && Object.hasOwn(phaseLabels, value)) return phaseLabels[value];
  if ((key === 'totalCents' || key === 'amountCents' || key === 'minimumFeeCents') && (typeof value === 'string' || typeof value === 'number')) {
    return formatMoney(String(value));
  }
  if (Array.isArray(value)) return value.join(', ') || 'Nenhum';
  return String(value);
}
function HistoryValues({ title, values }: { title: string; values: Prisma.JsonValue }) {
  const entries = values && typeof values === 'object' && !Array.isArray(values)
    ? Object.entries(values).filter(([key]) => Object.hasOwn(detailLabels, key))
    : [];
  if (!entries.length) return null;
  return <div><h3>{title}</h3><dl className="info-grid">
    {entries.map(([key, value]) => <div key={key}><dt>{detailLabels[key]}</dt><dd>
      {formatAuditValue(key, value)}
    </dd></div>)}
  </dl></div>;
}
function auditLabel(value: Prisma.JsonValue) {
  if (value && typeof value === 'object' && !Array.isArray(value) && typeof value.label === 'string') return value.label;
  return null;
}

export async function AuditPage({ tx, session, q, page, auditFilters }: Props) {
  const af = {
    actorId: auditFilters?.actorId ?? '',
    from: auditFilters?.from ?? '',
    to: auditFilters?.to ?? '',
    action: auditFilters?.action ?? '',
    entity: auditFilters?.entity ?? '',
    teamId: auditFilters?.teamId ?? '',
  };
  const [rows, filterOpts] = await Promise.all([
    audit(tx, session, { page, q, ...af }),
    auditFilterOptions(tx, session),
  ]);
  const events = rows.slice(0, 50);
  const pageHref = (nextPage: number) => {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    if (af.actorId) sp.set('actorId', af.actorId);
    if (af.entity) sp.set('entity', af.entity);
    if (af.teamId) sp.set('teamId', af.teamId);
    if (af.from) sp.set('from', af.from);
    if (af.to) sp.set('to', af.to);
    if (nextPage > 1) sp.set('pagina', String(nextPage));
    const qs = sp.toString();
    return qs ? `/historico?${qs}` : '/historico';
  };
  return <div className="stack">
    <Heading title="Histórico de alterações" detail="Auditoria pesquisável de cadastros, acessos e eventos críticos (sem exposição de segredos ou chaves Pix)." category="Gestão" />
    <AuditFilterBar
      actors={filterOpts.actors}
      teams={filterOpts.teams}
      showTeamFilter={!session.teamId}
      initial={{ q, actorId: af.actorId, entity: af.entity, teamId: af.teamId, from: af.from, to: af.to }}
    />
    <section className="panel listing" aria-label="Alterações recentes">
      {events.length ? events.map(event => {
        const originHref = entityLinkMap[event.entity]?.(event.entityId, event.after) ?? null;
        return <details key={event.id} className="event">
          <summary><strong>{eventLabels[event.action] ?? 'Alteração registrada'}</strong><small>
            {event.actor.person.name} · {event.team?.name ?? 'Nine Shows'} · {event.at.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
          </small></summary>
          <div className="stack">
            {auditLabel(event.after) && <p><strong>{auditLabel(event.after)}</strong></p>}
            <HistoryValues title="Antes" values={event.before} />
            <HistoryValues title="Depois" values={event.after} />
            {event.reason && <p>{event.reason}</p>}
            {!event.before && !event.after && <p className="muted">Alteração registrada.</p>}
            {originHref && (
              <div className="actions">
                <Link href={originHref} prefetch={false} className="button small quiet">Abrir registro ›</Link>
              </div>
            )}
          </div>
        </details>;
      }) : <Empty>Nenhuma alteração encontrada para os filtros selecionados.</Empty>}
    </section>
    {(page > 1 || rows.length > 50) && (
      <div className="actions">
        {page > 1 && <Link className="button" href={pageHref(page - 1)} prefetch={false}>Anterior</Link>}
        {rows.length > 50 && <Link className="button" href={pageHref(page + 1)} prefetch={false}>Próxima página</Link>}
      </div>
    )}
  </div>;
}
