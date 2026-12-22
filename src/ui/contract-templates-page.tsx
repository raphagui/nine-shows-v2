import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { listContractTemplates } from '@/server/contracts';
import { forbidden } from '@/server/problems';
import { ContractTemplatesWorkspace, type ContractTemplatesData } from './contract-templates-workspace';
import { Heading } from './shared';

export async function ContractTemplatesPage({
  tx,
  session,
  organizationId,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  organizationId?: string;
}) {
  if (!session.identity.nineAdmin) throw forbidden();
  const data = await listContractTemplates(tx, session, organizationId);
  return (
    <>
      <Heading
        title="Modelos de contrato"
        detail="Manutenção institucional exclusiva de ADMIN Nine. Cada edição cria uma nova versão sem alterar contratos já emitidos."
        category="Contratos"
      />
      <ContractTemplatesWorkspace initialData={data as ContractTemplatesData} context={session.teamId} />
    </>
  );
}
