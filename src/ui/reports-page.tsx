import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { canAccessReports, getReportsPayload, type ReportQueryParams } from '@/server/reports';
import { ReportsWorkspace } from './reports-workspace';
import { Heading } from './shared';

export async function ReportsPage({
  tx,
  session,
  params,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  params: ReportQueryParams;
}) {
  const allowed = await canAccessReports(tx, session);
  if (!allowed) {
    return (
      <>
        <Heading title="Relatórios indisponíveis" />
        <p className="notice" role="status">
          Este ambiente não permite abrir relatórios ou ainda não há registros vinculados à sua conta.
        </p>
      </>
    );
  }
  const initialPayload = await getReportsPayload(tx, session, params);
  return <ReportsWorkspace initialPayload={initialPayload} />;
}
