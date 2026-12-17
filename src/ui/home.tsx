import { can, type Session } from '@/server/access';
import { Heading } from './shared';

export function Home({ session }: { session: Session }) {
  const shortcuts = [
    { show: can(session, 'clients'), href: '/clientes', title: 'Clientes', detail: 'Encontre um cadastro na sua carteira.' },
    { show: can(session, 'venues'), href: '/locais', title: 'Locais', detail: 'Consulte endereços e contatos dos locais de shows.' },
    { show: can(session, 'artists'), href: '/artistas', title: 'Artistas', detail: 'Veja os artistas disponíveis neste ambiente.' },
    { show: can(session, 'teams'), href: '/equipes', title: 'Equipes', detail: 'Cadastre equipes e vincule artistas.' },
    { show: can(session, 'people'), href: '/pessoas', title: 'Pessoas e vínculos', detail: 'Cadastre pessoas e ajuste os acessos da equipe.' },
    { show: can(session, 'audit'), href: '/historico', title: 'Histórico', detail: 'Consulte as alterações de cadastro e acesso.' },
  ].filter(item => item.show);
  return <>
    <Heading title={`Olá, ${session.name.split(' ')[0]}.`} detail={session.team?.name ?? (session.identity.nineAdmin ? 'Operação Nine Shows' : undefined)} />
    {shortcuts.length ? <section className="shortcut-grid" aria-label="Acessos do ambiente">
      {shortcuts.map(item => <a className="shortcut panel" href={item.href} key={item.href}><span><strong>{item.title}</strong><small>{item.detail}</small></span><span aria-hidden="true">›</span></a>)}
    </section> : <p className="notice" role="status">Sua conta está ativa e ainda não tem uma equipe disponível. Fale com quem administra seu acesso.</p>}
  </>;
}
