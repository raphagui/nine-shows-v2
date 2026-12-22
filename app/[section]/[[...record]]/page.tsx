import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { id } from '@/domain/input';
import { roles, type Role, type Area } from '@/domain/policy';
import { can, cookieName, readAs } from '@/server/access';
import { Problem } from '@/server/problems';
import { AgendaPage } from '@/ui/agenda-page';
import { CatalogPage } from '@/ui/catalog-page';
import { CommercialPage } from '@/ui/commercial-page';
import { ContractPage } from '@/ui/contract-page';
import { ContractTemplatesPage } from '@/ui/contract-templates-page';
import { DocumentsPage } from '@/ui/documents-page';
import { FinancePage } from '@/ui/finance-page';
import { Home } from '@/ui/home';
import { NotificationsPage } from '@/ui/notifications-page';
import { OpsCenterPage } from '@/ui/ops-center-page';
import { ArtistsPage, AuditPage, PeoplePage, TeamsPage } from '@/ui/people-page';
import { ProfilePage } from '@/ui/profile-page';
import { ProductionPage } from '@/ui/production-page';
import { ReportsPage } from '@/ui/reports-page';
import { Shell } from '@/ui/shell';
import { getUnreadNotificationBadge } from '@/server/notifications';
import { Heading } from '@/ui/shared';

const pages = {
  inicio: null,
  agenda: 'agenda',
  comercial: 'commercial',
  producao: 'production',
  financeiro: 'finance',
  relatorios: null,
  notificacoes: null,
  perfil: null,
  documentos: null,
  relatos: null,
  'modelos-contrato': 'contractTemplates',
  clientes: 'clients',
  locais: 'venues',
  pessoas: 'people',
  equipes: 'teams',
  artistas: 'artists',
  historico: 'audit',
} as const satisfies Record<string, Area | null>;
const messages: Record<string, string> = {
  cadastro: 'Cadastro salvo.', vinculo: 'Vínculo salvo.', acesso: 'Acesso atualizado.',
  negociacao: 'Negociação comercial registrada.', sinal: 'Sinal comercial registrado.',
  contrato: 'Contrato assinado registrado.',
};
type Query = Partial<Record<
  'q' | 'pagina' | 'pendPage' | 'reqPage' | 'after' | 'focus' | 'editar' | 'equipe' | 'funcao' | 'salvo' | 'data' | 'contexto' |
  'filter' | 'category' | 'status' | 'role' | 'actorId' | 'entity' | 'kind' | 'showId' | 'dealId' | 'orgId' |
  'view' | 'scope' | 'period' | 'from' | 'to' | 'compare' | 'tab' | 'metric' |
  'artistId' | 'sellerId' | 'teamId' | 'uf' | 'city' | 'venueId' | 'groupBy' | 'rankMetric',
  string | string[]
>>;

function scalar(value: string | string[] | undefined) {
  return typeof value === 'string' ? value : undefined;
}
export const dynamic = 'force-dynamic';
export default async function Workspace({ params, searchParams }: {
  params: Promise<{ section: string; record?: string[] }>; searchParams: Promise<Query>;
}) {
  const [{ section, record: parts = [] }, search, jar] = await Promise.all([params, searchParams, cookies()]);
  const record = parts[0];
  const subRecord = parts[1];
  const isDealContractRoute =
    section === 'comercial' && parts.length === 2 && Boolean(record && id.safeParse(record).success) && subRecord === 'contrato';
  if (
    !Object.hasOwn(pages, section) ||
    (!isDealContractRoute && parts.length > 1) ||
    (record && record !== 'novo' && !id.safeParse(record).success) ||
    (record && (section === 'inicio' || section === 'historico' || section === 'agenda' || section === 'modelos-contrato' || section === 'relatorios' || section === 'notificacoes' || section === 'perfil' || section === 'documentos' || section === 'relatos')) ||
    (record === 'novo' && (section === 'producao' || section === 'financeiro'))
  ) {
    notFound();
  }
  const token = jar.get(cookieName)?.value;
  if (!token) redirect('/login');
  try {
    return await readAs(token, async (tx, session) => {
      const area = pages[section as keyof typeof pages];
      let content;
      if (area && !can(session, area)) {
        content = <><Heading title="Acesso indisponível" /><p className="notice" role="status">Este ambiente não permite abrir esta página.</p></>;
      } else {
        const q = (scalar(search.q) ?? '').trim().slice(0, 160);
        const editing = scalar(search.editar) === '1';
        const chosenRole = scalar(search.funcao) as Role | undefined;
        const props = {
          tx, session, record, q, page: Math.max(1, Math.min(1000000, Math.floor(Number(scalar(search.pagina))) || 1)), editing, team: scalar(search.equipe),
          role: chosenRole && roles.includes(chosenRole) ? chosenRole : undefined,
        };
        try {
          switch (section) {
            case 'agenda': content = await AgendaPage({ tx, session, date: scalar(search.data) }); break;
            case 'comercial':
              content = isDealContractRoute && record
                ? await ContractPage({ tx, session, dealId: record })
                : await CommercialPage({ tx, session, record });
              break;
            case 'producao': content = await ProductionPage({ tx, session, record, filters: {
              q, artistId: scalar(search.artistId), status: scalar(search.filter),
              after: scalar(search.after), focus: scalar(search.focus),
            } }); break;
            case 'financeiro':
              content = await FinancePage({
                tx,
                session,
                record,
                pendingPage: Math.max(1, Math.min(100000, Math.floor(Number(scalar(search.pendPage))) || 1)),
              });
              break;
            case 'relatorios':
              content = await ReportsPage({
                tx,
                session,
                params: {
                  view: scalar(search.view),
                  scope: scalar(search.scope),
                  period: scalar(search.period),
                  from: scalar(search.from),
                  to: scalar(search.to),
                  compare: scalar(search.compare),
                  tab: scalar(search.tab),
                  metric: scalar(search.metric),
                  artistId: scalar(search.artistId),
                  sellerId: scalar(search.sellerId),
                  teamId: scalar(search.teamId),
                  uf: scalar(search.uf),
                  city: scalar(search.city),
                  venueId: scalar(search.venueId),
                  q,
                  groupBy: scalar(search.groupBy),
                  rankMetric: scalar(search.rankMetric),
                },
              });
              break;
            case 'notificacoes':
              content = await NotificationsPage({
                tx,
                session,
                filter: scalar(search.filter),
                category: scalar(search.category),
                q,
              });
              break;
            case 'perfil':
              content = await ProfilePage({ tx, session });
              break;
            case 'documentos':
              content = await DocumentsPage({
                tx,
                session,
                filters: {
                  q,
                  kind: scalar(search.kind),
                  artistId: scalar(search.artistId),
                  showId: scalar(search.showId),
                  dealId: scalar(search.dealId),
                  from: scalar(search.from),
                  to: scalar(search.to),
                  page: props.page,
                },
              });
              break;
            case 'relatos':
              content = await OpsCenterPage({ tx, session, tab: scalar(search.tab) });
              break;
            case 'modelos-contrato':
              content = await ContractTemplatesPage({ tx, session, organizationId: scalar(search.orgId) });
              break;
            case 'clientes':
              content = await CatalogPage({
                ...props,
                area: 'clients',
                reqPage: Math.max(1, Math.min(100000, Math.floor(Number(scalar(search.reqPage))) || 1)),
              });
              break;
            case 'locais': content = await CatalogPage({ ...props, area: 'venues' }); break;
            case 'pessoas':
              content = await PeoplePage({
                ...props,
                peopleFilters: {
                  status: scalar(search.status),
                  role: scalar(search.role),
                  teamId: scalar(search.teamId),
                  artistId: scalar(search.artistId),
                },
              });
              break;
            case 'equipes': content = await TeamsPage(props); break;
            case 'artistas': content = await ArtistsPage(props); break;
            case 'historico':
              content = await AuditPage({
                ...props,
                auditFilters: {
                  actorId: scalar(search.actorId),
                  from: scalar(search.from),
                  to: scalar(search.to),
                  entity: scalar(search.entity),
                  teamId: scalar(search.teamId),
                },
              });
              break;
            default: content = await Home({ tx, session });
          }
        } catch (error) {
          if (error instanceof Problem && error.status === 403) {
            content = <><Heading title="Acesso indisponível" /><p className="notice" role="status">{error.message}</p></>;
          } else if (error instanceof Problem && error.status === 404) {
            content = <><Heading title="Cadastro indisponível" /><p className="notice" role="status">{error.message}</p></>;
          } else {
            throw error;
          }
        }
      }
      const saved = scalar(search.salvo);
      const contextAdjusted = scalar(search.contexto) === 'ajustado';
      const badge = session.identity.active
        ? await getUnreadNotificationBadge(tx, session).catch(() => ({ unread: 0, pending: 0 }))
        : { unread: 0, pending: 0 };
      return <Shell session={session} section={section} unreadNotifications={badge.unread}>
        {contextAdjusted && (
          <p className="notice" role="status">
            O registro anterior não está disponível no ambiente selecionado. A navegação foi ajustada para o escopo atual.
          </p>
        )}
        {saved && Object.hasOwn(messages, saved) && <p className="notice success" role="status">{messages[saved]}</p>}
        {content}
      </Shell>;
    });
  } catch (error) {
    if (error instanceof Problem && error.status === 401) redirect('/login?expired=1');
    throw error;
  }
}
