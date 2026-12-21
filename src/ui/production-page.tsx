import { todaySaoPaulo } from '@/domain/commercial';
import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { getProductionShowDetail, listProductionShows } from '@/server/production';
import { missing } from '@/server/problems';
import { ProductionDetail, type ProductionDetailData } from './production-detail';
import { ProductionList, type ProductionListItem } from './production-list';
import { Back, Heading } from './shared';

export async function ProductionPage({
  tx,
  session,
  record, filters,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  record?: string;
  filters: { q: string; artistId?: string; status?: string; after?: string; focus?: string };
}) {
  if (!record) {
    const data = await listProductionShows(tx, session, filters);
    const hasPreProduction = data.items.some(i => !i.confirmed);
    return (
      <>
        <Heading
          title="Produção"
          detail={
            hasPreProduction
              ? 'Organize equipe, despesas e prestação de contas dos shows confirmados e pré-produções autorizadas no seu escopo.'
              : 'Organize equipe, despesas e prestação de contas dos shows no seu escopo.'
          }
          category="Produção"
        />
        <ProductionList
          filters={filters}
          next={data.next}
          previous={data.previous}
          available={data.available}
          context={session.teamId}
          summary={data.summary}
          artists={data.artists}
          hasEmptyRoleScope={data.hasEmptyRoleScope}
          pendingAssignmentCount={data.pendingAssignmentCount}
          items={data.items as ProductionListItem[]}
        />
      </>
    );
  }

  const detail = await getProductionShowDetail(tx, session, record);
  if (!detail) throw missing();

  return (
    <>
      <Back href="/producao">Produção</Back>
      <ProductionDetail
        initialDetail={detail as ProductionDetailData}
        context={session.teamId}
        isAdmin={session.identity.nineAdmin}
        today={todaySaoPaulo()}
      />
    </>
  );
}
