import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { participant } from '@/server/catalog';
import { listCalendarSyncQueue } from '@/server/calendar-sync';
import { listAnnouncementsForAdmin, listFeedbackReports } from '@/server/local-ops';
import { forbidden } from '@/server/problems';
import { OpsCenterPanel } from './ops-center-panel';
import { Heading } from './shared';

export async function OpsCenterPage({
  tx,
  session,
  tab,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  tab?: string;
}) {
  if (!session.identity.nineAdmin) throw forbidden();

  const [reports, announcements, teams, calendarQueue] = await Promise.all([
    listFeedbackReports(tx, session),
    listAnnouncementsForAdmin(tx, session),
    tx.team.findMany({ where: participant, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    listCalendarSyncQueue(tx, session),
  ]);

  const initialTab = tab === 'comunicados' || tab === 'agenda' ? tab : 'relatos';

  return (
    <div className="stack">
      <Heading
        title="Relatos, comunicados e fila local"
        detail="Gestão de sugestões/problemas do piloto, comunicados internos e simulação offline da projeção Google Agenda."
        category="Gestão"
      />
      <OpsCenterPanel
        context={session.teamId}
        initialTab={initialTab}
        reports={reports}
        announcements={announcements}
        teams={teams}
        calendarQueue={calendarQueue}
      />
    </div>
  );
}
