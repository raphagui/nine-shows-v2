import { pathToFileURL } from 'node:url';
import { createDb, db } from './db.ts';
import { actorFrom, assertAccess, LabError, lockBundle } from './domain.ts';

type Simulation = 'uncertain' | 'fail-once' | 'always-fail' | 'ok';

export async function job(simulation: Simulation = 'ok', limit = 16) {
  const provider = createDb();
  const outcomes: Array<{ id: string; status: string; attempts: number }> = [];
  try {
    for (let index = 0; index < limit; index++) {
      const outcome = await db.$transaction(async tx => {
        const [next] = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM Outbox WHERE status = 'READY' AND retryAt <= UTC_TIMESTAMP(3)
          ORDER BY retryAt, id LIMIT 1 FOR UPDATE SKIP LOCKED
        `;
        if (!next) return null;
        const event = await tx.outbox.findUniqueOrThrow({ where: next });
        const { show } = await lockBundle(tx, event.showId);
        let authorized = true;
        try {
          await assertAccess(tx, actorFrom(event.actor), [show]);
        } catch (error) {
          if (!(error instanceof LabError)) throw error;
          authorized = false;
        }

        let status = 'SKIPPED';
        let attempts = event.attempts;
        let retryAt = event.retryAt;
        if (authorized && show.revision === event.revision) {
          attempts += 1;
          const reject = simulation === 'always-fail'
            || (simulation === 'fail-once' && event.channel === 'smtp' && attempts === 1);
          if (!reject) {
            // Separate committed receiver. A reply can be lost after the effect.
            await provider.mockReceipt.upsert({
              where: { id: event.id }, create: { id: event.id, channel: event.channel }, update: {},
            });
          }
          const uncertain = simulation === 'uncertain' && event.channel === 'calendar' && attempts === 1;
          if (reject || uncertain) {
            status = attempts >= 3 ? 'FAILED' : 'READY';
            retryAt = new Date(Date.now() + 250);
          } else {
            status = 'SENT';
          }
        }
        await tx.outbox.update({ where: next, data: { status, attempts, retryAt } });
        return { ...next, status, attempts };
      });
      if (!outcome) break;
      outcomes.push(outcome);
    }
    return outcomes;
  } finally {
    await provider.$disconnect();
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.TZ !== 'UTC') throw new Error('Job local requer TZ=UTC');
  const simulation = process.argv[2] ?? 'ok';
  if (simulation !== 'ok' && simulation !== 'uncertain'
      && simulation !== 'fail-once' && simulation !== 'always-fail') throw new Error('Modo inválido');
  console.log(JSON.stringify({ atUtc: new Date().toISOString(), outcomes: await job(simulation) }));
}
