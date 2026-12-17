import { todaySaoPaulo } from '@/domain/commercial';
import { canAct } from '@/domain/policy';
import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { participant } from '@/server/catalog';
import { getDealDetail, listCommercialFormOptions, listDeals } from '@/server/commercial';
import { forbidden, missing } from '@/server/problems';
import { CommercialTabs } from './catalog-page';
import { CommercialList } from './commercial-list';
import { DealDetail, type DealAuxOptions, type DealDetailData } from './deal-detail';
import { NewShowForm } from './new-show-form';
import { AddLink, Back, Heading } from './shared';

export async function CommercialPage({
  tx,
  session,
  record,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  record?: string;
}) {
  const canSell = canAct(session.identity, session.teamId, 'commercial.sell');

  if (!record) {
    const data = await listDeals(tx, session);
    return (
      <>
        <Heading
          title="Comercial"
          detail="Acompanhe negociações, sinal, contrato assinado e parcelas combinadas."
          category="Comercial"
        >
          {canSell && <AddLink href="/comercial/novo">+ Novo Show</AddLink>}
        </Heading>
        <CommercialTabs session={session} active="deals" />
        <CommercialList
          summary={data.summary}
          items={data.items}
          context={session.teamId}
          canSell={canSell}
        />
      </>
    );
  }

  if (record === 'novo') {
    if (!canSell) throw forbidden();
    const options = await listCommercialFormOptions(tx, session);
    return (
      <>
        <Back href="/comercial">Comercial</Back>
        <Heading
          title="Novo Show"
          detail="Monte a negociação em 5 etapas claras. A confirmação acontece depois, por sinal ou contrato assinado."
          category="Comercial"
        />
        <NewShowForm
          options={options}
          context={session.teamId}
          isAdmin={session.identity.nineAdmin}
          currentPersonId={session.identity.personId}
          currentPersonName={session.name}
        />
      </>
    );
  }

  const detail = await getDealDetail(tx, session, record);
  if (!detail) throw missing();

  let aux: DealAuxOptions = { artists: [], clients: [], venues: [] };
  if (canSell) {
    const opts = await listCommercialFormOptions(tx, session);
    const dealTeamClients = opts.clients.filter(c => c.teamId === detail.teamId);
    aux = {
      artists: opts.artists.map(a => ({ id: a.id, name: a.name })),
      clients: dealTeamClients.map(c => ({ id: c.id, name: c.name, city: c.city })),
      venues: opts.venues.map(v => ({ id: v.id, name: v.name, city: v.city, region: v.region, country: v.country })),
    };
  } else if (detail.shows.some(s => s.canEditLocal)) {
    const venues = await tx.venue.findMany({
      where: { team: participant },
      select: { id: true, name: true, city: true, region: true, country: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 200,
    });
    aux = { artists: [], clients: [], venues };
  }

  return (
    <>
      <Back href="/comercial">Comercial</Back>
      <DealDetail
        initialDeal={detail as DealDetailData}
        aux={aux}
        context={session.teamId}
        today={todaySaoPaulo()}
      />
    </>
  );
}
