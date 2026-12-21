import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { getShowFinanceDetail, listFinanceShows, listTeamFees } from '@/server/finance';
import { FinanceDetail } from './finance-detail';
import { FinanceList } from './finance-list';
import { Back, Heading } from './shared';

export async function FinancePage({
  tx,
  session,
  record,
  pendingPage,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  record?: string;
  pendingPage?: number;
}) {
  if (record) {
    const detail = await getShowFinanceDetail(tx, session, record);
    if (!detail) {
      return (
        <>
          <Back href="/financeiro">Financeiro</Back>
          <Heading title="Show indisponível no Financeiro" />
          <p className="notice" role="status">
            Esta apresentação não foi localizada ou está fora do seu escopo financeiro.
          </p>
        </>
      );
    }
    return <FinanceDetail context={session.teamId} detail={detail} />;
  }

  const list = await listFinanceShows(tx, session, { pendingPage });
  const teamFees = list.canAccessTeamFees ? await listTeamFees(tx, session) : null;
  return (
    <FinanceList
      context={session.teamId}
      metrics={list.metrics}
      canAccessTeamFees={list.canAccessTeamFees}
      hasEmptyRoleScope={list.hasEmptyRoleScope}
      pendingResponsibility={list.pendingResponsibility}
      pendingResponsibilityTotal={list.pendingResponsibilityTotal}
      pendingResponsibilityPage={list.pendingResponsibilityPage}
      pendingResponsibilityPages={list.pendingResponsibilityPages}
      artists={list.artists}
      items={list.items}
      teamFees={teamFees}
    />
  );
}
