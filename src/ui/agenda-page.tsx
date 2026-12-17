import { todaySaoPaulo } from '@/domain/commercial';
import { canAct } from '@/domain/policy';
import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { listAgenda } from '@/server/commercial';
import { AgendaWorkspace } from './agenda-workspace';

export async function AgendaPage({
  tx,
  session,
  date,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  date?: string;
}) {
  const data = await listAgenda(tx, session);
  const canSell = canAct(session.identity, session.teamId, 'commercial.sell');
  return (
    <AgendaWorkspace
      initialItems={data.items}
      initialUnavailabilities={data.unavailabilities}
      artists={data.artists}
      today={todaySaoPaulo()}
      initialDate={date}
      context={session.teamId}
      canSell={canSell}
    />
  );
}
