import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { getDealContractWorkspace } from '@/server/contracts';
import { missing } from '@/server/problems';
import { ContractEditor, type ContractWorkspaceData } from './contract-editor';
import { Back } from './shared';

export async function ContractPage({
  tx,
  session,
  dealId,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  dealId: string;
}) {
  const workspace = await getDealContractWorkspace(tx, session, dealId);
  if (!workspace) throw missing();

  return (
    <>
      <Back href={`/comercial/${dealId}`}>Ficha Comercial</Back>
      <ContractEditor initialData={workspace as ContractWorkspaceData} context={session.teamId} />
    </>
  );
}
