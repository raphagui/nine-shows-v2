import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildSafeMockEmailPayload,
  dedupAndRankCandidates,
  filterNotifications,
  deliveryForReview,
  financeNotificationTeam,
  type NotificationCandidate,
  type NotificationItem,
} from '../src/domain/notifications';
import { buildSyntheticLegacyExport, validateD08Package } from '../scripts/d08-prep.mjs';

test('NT01-NT04 · deduplicação multipapel, ordenação por urgência/pendência e sanitização EMAIL_MOCK', () => {
  const base: NotificationCandidate = {
    eventKey: 'show.confirmed:s1',
    category: 'COMMERCIAL',
    urgency: 'info',
    title: 'Show confirmado',
    contextLabel: 'Artista A · Festival',
    reason: 'Apresentação confirmada.',
    actorName: 'Renato',
    occurredAt: '2026-12-10',
    dueDate: '2027-01-20',
    href: null,
    resolved: true,
    safeEmailSubject: 'Sinal R$ 15.000,00 enviado via Pix joao@nine.example',
    safeEmailSummary: 'Chave CPF 12345678900 e R$ 500,00 aguardando',
  };
  const better: NotificationCandidate = {
    ...base,
    category: 'FINANCE',
    urgency: 'urgent',
    resolved: false,
    href: '/financeiro/s1',
  };
  const otherInfo: NotificationCandidate = {
    ...base,
    eventKey: 'statement:cl-1',
    category: 'ARTIST',
    href: '/api/foundation/documents/doc-1',
  };

  const ranked = dedupAndRankCandidates([base, otherInfo, better]);
  assert.equal(ranked.length, 2, 'Deduplica mesmo eventKey entre papéis distintos');
  assert.equal(ranked[0].eventKey, 'show.confirmed:s1');
  assert.equal(ranked[0].urgency, 'urgent', 'Mantém variante mais acionável');
  assert.equal(ranked[0].href, '/financeiro/s1');

  const safe = buildSafeMockEmailPayload(better);
  assert(!safe.subject.includes('15.000'), 'Remove valor monetário do e-mail mock');
  assert(!safe.subject.includes('joao@nine.example'), 'Remove e-mail do assunto');
  assert(!safe.summary.toLowerCase().includes('cpf'), 'Remove menção sensível/documento');
  assert.equal(safe.linkPath, '/financeiro/s1');
  assert.equal(safe.redacted, true);

  const items: NotificationItem[] = ranked.map((r, idx) => ({
    ...r,
    read: idx === 1,
    deliveryStatus: null,
    deliveryAttempts: 0,
    deliveryError: null,
  }));
  assert.equal(filterNotifications(items, { filter: 'unread' }).length, 1);
  assert.equal(filterNotifications(items, { filter: 'pending' }).length, 1);
  assert.equal(filterNotifications(items, { filter: 'urgent' }).length, 1);
  assert.equal(filterNotifications(items, { category: 'ARTIST' }).length, 1);
  assert.equal(filterNotifications(items, { q: 'festival' }).length, 2);
});

test('D08 · pacote sintético versionado, dry-run não mutante, idempotência, homônimos e zero segredos', () => {
  const pkg = buildSyntheticLegacyExport('2026-12-18T20:00:00.000Z');
  const r1 = validateD08Package(pkg);
  const r2 = validateD08Package(pkg);
  assert.deepEqual(r1, r2, 'Validação D08 é estritamente idempotente');
  assert.equal(r1.schemaVersion, 'd08-prep-v2');
  assert.equal(r1.counts.documentsVerified, 2);
  assert.equal(r1.counts.signalsValidated, 1);
  assert.equal(r1.counts.ledgerReconciled, 1);
  assert.equal(r1.counts.legacyContractsReadOnly, 1);
  assert.equal(r1.checksumValid, true);
  assert.equal(r1.dbWritesPerformed, 0);
  assert.equal(r1.forbiddenHits.length, 0);
  assert.equal(r1.readyForAutomatedActivation, false);
  assert(r1.blockers.some((b: string) => b.startsWith('DUPLICATE_EMAIL')));
  assert.equal(r1.homonyms.length, 1, 'Homônimos sinalizados sem mescla automática');
  assert(r1.missingLinks.length >= 2, 'Detecta cliente órfão e local ausente');
  assert.equal(r1.blockedAccountsPreserved.length, 1, 'Preserva conta bloqueada inativa');
  const dupUsers = r1.roleMappingReview.filter((u: { sourceId: string }) => u.sourceId === 'leg-u-1' || u.sourceId === 'leg-u-4');
  assert(dupUsers.every((u: { inviteAllowedAfterAdminApproval: boolean }) => u.inviteAllowedAfterAdminApproval === false), 'Duplicidade bloqueia convite para ambos registros');

  // Adulteração de checksum ou segredo proibido deve bloquear imediatamente
  const tampered = { ...pkg, data: { ...pkg.data, users: [{ ...pkg.data.users[0], pixKey: '123' }] } };
  const rt = validateD08Package(tampered);
  assert.equal(rt.checksumValid, false);
  assert(rt.blockers.some((b: string) => b.startsWith('FORBIDDEN_SECRETS_FOUND')));
});

test('A10 · aviso de prestação respeita a equipe financeira e não assume a primeira entrega', () => {
  const show = { financeMode: 'EXTERNAL', financeTeamId: 'ext', artistTeamId: 'nine' } as const;
  const nine = { teamId: 'nine', id: 'primeira' };
  const ext = { teamId: 'ext', id: 'segunda' };
  assert.equal(deliveryForReview(show, [nine]), null);
  assert.equal(deliveryForReview(show, [nine, ext]), ext);
  assert.equal(deliveryForReview({ ...show, financeMode: 'NONE' }, [nine, ext]), null);
  assert.equal(financeNotificationTeam({ ...show, financeTeamId: null }), null);
  assert.equal(financeNotificationTeam({ ...show, financeMode: 'NONE', financeTeamId: null }), null);
  assert.equal(deliveryForReview({ ...show, financeMode: 'UNASSIGNED', financeTeamId: null }, [nine]), null);
});
