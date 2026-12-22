import Link from 'next/link';
import { canAct } from '@/domain/policy';
import type { Prisma } from '@/generated/prisma/client';
import { can, type Session } from '@/server/access';
import { readers, walletOptions } from '@/server/catalog';
import { listPendingClientAccessRequests } from '@/server/client-access';
import { missing } from '@/server/problems';
import { ActionForm } from './action-form';
import { AddressFields } from './address-fields';
import { AdminClientAccessRequestsPanel, BlindClientAccessRequestPanel } from './client-access-panel';
import { AddLink, Back, Empty, Heading, Panel, Row, TextField } from './shared';
import { Search, CatalogPages } from './search';

type Area = 'clients' | 'venues';
const labels = {
  clients: { slug: '/clientes', list: 'Clientes', single: 'cliente', new: 'Novo cliente', desc: 'Encontre e reutilize os contatos da sua carteira.' },
  venues: { slug: '/locais', list: 'Locais', single: 'local', new: 'Novo local', desc: 'Encontre o endereço e o contato de um local já cadastrado.' },
};

export function CommercialTabs({ session, active }: { session: Session; active: 'deals' | 'clients' | 'venues' }) {
  const items = [
    { key: 'deals', href: '/comercial', label: 'Negociações', show: canAct(session.identity, session.teamId, 'commercial.read') },
    { key: 'clients', href: '/clientes', label: 'Clientes', show: can(session, 'clients') },
    { key: 'venues', href: '/locais', label: 'Locais', show: can(session, 'venues') },
  ].filter(item => item.show);
  return <nav className="tabs" aria-label="Área comercial">
    {items.map(item => <Link key={item.key} href={item.href} prefetch={false} aria-current={active === item.key ? 'page' : undefined}>{item.label}</Link>)}
  </nav>;
}

type CatalogRecord = { id: string; name: string; revision: number } & Partial<Record<
  'country' | 'region' | 'city' | 'postalCode' | 'street' | 'addressNumber' | 'complement' |
  'email' | 'phone' | 'documentType' | 'documentNumber' | 'documentCountry' | 'contactName' | 'contactPhone', string | null
>>;
function Fields({ area, record, session }: { area: Area; record?: CatalogRecord; session: Session }) {
  return <>
    {!record && !session.teamId && <label>Equipe
      <select name="teamId" required defaultValue=""><option value="" disabled>Escolha a equipe</option>
        {session.teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select>
    </label>}
    <TextField name="name" label={area === 'clients' ? 'Nome ou razão social' : 'Nome do local'} value={record?.name} required />
    {area === 'clients' ? <div className="fields grid">
      <TextField name="phone" label="Telefone" type="tel" value={record?.phone} limit={60} />
      <TextField name="email" label="E-mail" type="email" value={record?.email} limit={254} />
    </div> : <div className="fields grid">
      <TextField name="contactName" label="Contato do local" value={record?.contactName} />
      <TextField name="contactPhone" label="Telefone do local" type="tel" value={record?.contactPhone} limit={60} />
    </div>}
    <details className="field-group" open={area === 'venues' || (!!record?.city || !!record?.street)}>
      <summary>Endereço</summary>
      <AddressFields
        emitNames
        defaultValue={{
          country: record?.country ?? (!record ? 'Brasil' : ''),
          region: record?.region ?? '',
          city: record?.city ?? '',
          postalCode: record?.postalCode ?? '',
          street: record?.street ?? '',
          addressNumber: record?.addressNumber ?? '',
          complement: record?.complement ?? '',
        }}
      />
    </details>
    {area === 'clients' && <details className="field-group" open={!!record?.documentNumber}>
      <summary>Documento</summary>
      <div className="fields grid">
        <TextField name="documentType" label="Tipo de documento" value={record?.documentType} limit={60} />
        <TextField name="documentNumber" label="Número do documento" value={record?.documentNumber} limit={80} />
        <TextField name="documentCountry" label="País emissor" value={record?.documentCountry} limit={80} />
      </div>
    </details>}
  </>;
}

function Display({ record }: { record: CatalogRecord }) {
  const pairs = [
    ['Telefone', record.phone], ['E-mail', record.email], ['Contato do local', record.contactName],
    ['Telefone do local', record.contactPhone], ['Documento', [record.documentType, record.documentNumber, record.documentCountry].filter(Boolean).join(' · ')],
    ['Endereço', [record.street, record.addressNumber, record.complement, record.city, record.region, record.postalCode, record.country].filter(Boolean).join(', ')],
  ].filter(([, value]) => value);
  return pairs.length > 0 ? <dl className="info-grid">{pairs.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    : <Empty>Este cadastro ainda não tem dados complementares.</Empty>;
}

export async function CatalogPage({ tx, session, area, record, q, page, editing, reqPage = 1 }: {
  tx: Prisma.TransactionClient; session: Session; area: Area; record?: string; q: string; page: number; editing: boolean; reqPage?: number;
}) {
  const ui = labels[area];
  if (!record) {
    const [result, pendingRequests] = await Promise.all([
      readers[area].list(tx, session, q, page),
      area === 'clients' && session.identity.nineAdmin
        ? listPendingClientAccessRequests(tx, session, { page: reqPage, limit: 25 })
        : Promise.resolve({ items: [], totalCount: 0, page: 1, pageSize: 25, totalPages: 1 }),
    ]);
    const rows = result.slice(0, 50);
    return <>
      <Heading title={ui.list} detail={ui.desc} category="Comercial">
        {session.teams.length > 0 && <AddLink href={ui.slug + '/novo'}>{ui.new}</AddLink>}
      </Heading>
      <CommercialTabs session={session} active={area} />
      {area === 'clients' && pendingRequests.totalCount > 0 && (
        <AdminClientAccessRequestsPanel
          context={session.teamId}
          items={pendingRequests.items}
          totalCount={pendingRequests.totalCount}
          page={pendingRequests.page}
          totalPages={pendingRequests.totalPages}
        />
      )}
      <Search href={ui.slug} endpoint={area} label={'Buscar ' + ui.single} value={q} />
      <section className="panel listing" aria-label={'Lista de ' + ui.list.toLowerCase()}>
        {rows.length ? rows.map(row => <Row key={row.id} href={ui.slug + '/' + row.id} name={row.name} sub={[row.city, row.country].filter(Boolean).join(' · ')} />)
          : <Empty>{q ? 'Nenhum resultado para esta busca.' : 'Nenhum cadastro disponível neste ambiente.'}</Empty>}
      </section>
      <CatalogPages href={ui.slug} query={q} page={page} more={result.length > 50} />
    </>;
  }
  if (record === 'novo') {
    await readers[area].list(tx, session, '');
    if (!session.teams.length) throw missing();
    return <>
      <Back href={ui.slug}>{ui.list}</Back>
      <Heading title={ui.new} category="Comercial" />
      <Panel title="Dados do cadastro">
        <ActionForm action={area === 'clients' ? 'client.create' : 'venue.create'} fixed={{
          context: session.teamId, ...(session.teamId ? { teamId: session.teamId } : {}),
        }} dataFields next={ui.slug + '/{id}'} label="Salvar cadastro" cancel={ui.slug} success="cadastro">
          <Fields area={area} session={session} />
        </ActionForm>
      </Panel>
      {area === 'clients' && (
        <BlindClientAccessRequestPanel
          context={session.teamId}
          teams={session.teams.map(t => ({ id: t.id, name: t.name }))}
        />
      )}
    </>;
  }
  const item = await readers[area].detail(tx, session, record);
  if (!item) throw missing();
  const canEdit = area === 'clients' || session.identity.nineAdmin || ('addedByTeamId' in item && item.addedByTeamId === session.teamId);
  const link = ui.slug + '/' + item.id;
  const wallet = 'teamId' in item && can(session, 'access') ? await walletOptions(tx, session, item.id, item.teamId) : null;
  return <>
    <Back href={ui.slug}>{ui.list}</Back>
    <Heading title={item.name} category="Comercial">
      {canEdit && !editing && <AddLink href={link + '?editar=1'}>Editar cadastro</AddLink>}
    </Heading>
    <div className="stack">
      <Panel title={editing && canEdit ? 'Editar dados' : 'Dados do cadastro'}>
        {editing && canEdit ?
          <ActionForm action={area === 'clients' ? 'client.update' : 'venue.update'} fixed={{ id: item.id, revision: item.revision, context: session.teamId }}
            dataFields next={link} label="Salvar alterações" cancel={link} success="cadastro">
            <Fields area={area} session={session} record={item} />
            {area === 'venues' && <p className="muted">As alterações atualizam o cadastro compartilhado deste local.</p>}
          </ActionForm> : <Display record={item} />}
      </Panel>
      {wallet && <Panel title="Carteira do cliente">
        {wallet.length ? wallet.map(person => <div className="setting-row" key={person.id}>
          <div><strong>{person.name}</strong><small>{person.reference}</small></div>
          <ActionForm key={String(person.wallet[0]?.revision)} action="wallet.set" fixed={{
            context: session.teamId, clientId: item.id, personId: person.id, active: !person.wallet[0]?.active, expectedRevision: person.wallet[0]?.revision ?? null,
          }} label={person.wallet[0]?.active ? 'Retirar acesso' : 'Liberar acesso'} next={link} success="acesso" quiet />
        </div>) : <Empty>Vincule um vendedor ao Comercial da equipe para liberar a carteira.</Empty>}
      </Panel>}
    </div>
  </>;
}
