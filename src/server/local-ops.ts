import 'server-only';
import { roles, type Role } from '@/domain/policy';
import type { Command } from '@/domain/input';
import type { Prisma } from '@/generated/prisma/client';
import type { Session } from './access';
import { participant } from './catalog';
import { forbidden, missing, Problem } from './problems';

type Tx = Prisma.TransactionClient;

const APP_VERSION_LABEL = 'v97.1-local';
const VALID_STATUSES = new Set(['OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED']);
const VALID_ROLES = new Set<string>(roles);

/**
 * Sanitiza rota de tela removendo query string, hash e substituindo UUIDs por /:id
 * para nunca capturar identificadores ou parâmetros sensíveis automaticamente (LA04).
 */
export function sanitizeRoutePath(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return null;
  const pathOnly = trimmed.split(/[?#]/)[0] ?? '';
  const cleaned = pathOnly
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/{2,}/g, '/')
    .slice(0, 200);
  return cleaned || '/';
}

export async function createFeedbackReport(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'feedback.create' }>,
) {
  if (!session.identity.active) throw forbidden();

  const routePath = sanitizeRoutePath(cmd.routePath);
  const created = await tx.feedbackReport.create({
    data: {
      authorAccountId: session.accountId,
      authorPersonId: session.identity.personId,
      teamId: session.teamId,
      category: cmd.category,
      title: cmd.title,
      description: cmd.description,
      routePath,
      appVersion: APP_VERSION_LABEL,
      status: 'OPEN',
    },
    select: { id: true, status: true, routePath: true, createdAt: true },
  });

  await tx.auditEvent.create({
    data: {
      actorId: session.accountId,
      teamId: session.teamId,
      action: 'feedback.create',
      entity: 'feedback',
      entityId: created.id,
      after: {
        label: cmd.title,
        category: cmd.category,
        routePath,
        appVersion: APP_VERSION_LABEL,
      },
    },
  });

  return {
    id: created.id,
    status: created.status,
    routePath: created.routePath,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateFeedbackReportStatus(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'feedback.updateStatus' }>,
) {
  if (!session.identity.nineAdmin) throw forbidden();

  const current = await tx.feedbackReport.findUnique({
    where: { id: cmd.reportId },
    select: { id: true, title: true, status: true, teamId: true },
  });
  if (!current) throw missing();

  const updated = await tx.feedbackReport.update({
    where: { id: current.id },
    data: {
      status: cmd.status,
      adminNote: cmd.adminNote ?? null,
      reviewedByAccountId: session.accountId,
    },
    select: { id: true, status: true, adminNote: true, updatedAt: true },
  });

  await tx.auditEvent.create({
    data: {
      actorId: session.accountId,
      teamId: current.teamId,
      action: 'feedback.updateStatus',
      entity: 'feedback',
      entityId: current.id,
      before: { status: current.status },
      after: { label: current.title, status: updated.status },
      reason: cmd.adminNote ?? null,
    },
  });

  return {
    id: updated.id,
    status: updated.status,
    adminNote: updated.adminNote,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function listFeedbackReports(
  tx: Tx,
  session: Session,
  filters: { status?: string } = {},
) {
  if (!session.identity.active) throw forbidden();

  const statusFilter = filters.status && VALID_STATUSES.has(filters.status) ? filters.status : undefined;
  const where: Prisma.FeedbackReportWhereInput = session.identity.nineAdmin
    ? { ...(statusFilter ? { status: statusFilter } : {}) }
    : { authorPersonId: session.identity.personId, ...(statusFilter ? { status: statusFilter } : {}) };

  const rows = await tx.feedbackReport.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100,
    include: {
      authorPerson: { select: { name: true } },
      team: { select: { name: true } },
    },
  });

  return rows.map(r => ({
    id: r.id,
    category: r.category,
    title: r.title,
    description: r.description,
    routePath: r.routePath,
    appVersion: r.appVersion,
    status: r.status,
    adminNote: r.adminNote,
    authorName: r.authorPerson.name,
    teamName: r.team?.name ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function publishAnnouncement(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'announcement.publish' }>,
) {
  if (!session.identity.nineAdmin) throw forbidden();

  let targetTeamId: string | null = null;
  let targetTeamName: string | null = null;
  if (cmd.targetTeamId) {
    const team = await tx.team.findFirst({
      where: { id: cmd.targetTeamId, ...participant },
      select: { id: true, name: true },
    });
    if (!team) throw new Problem(404, 'Equipe destinatária indisponível.');
    targetTeamId = team.id;
    targetTeamName = team.name;
  }

  const normalizedRoles =
    cmd.targetRoles && cmd.targetRoles.length > 0
      ? [...new Set(cmd.targetRoles.filter(r => VALID_ROLES.has(r)))].sort()
      : [];
  const targetRolesCsv = normalizedRoles.length > 0 ? normalizedRoles.join(',') : null;

  const created = await tx.announcement.create({
    data: {
      title: cmd.title,
      body: cmd.body,
      targetTeamId,
      targetRoles: targetRolesCsv,
      active: true,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, createdAt: true },
  });

  await tx.auditEvent.create({
    data: {
      actorId: session.accountId,
      teamId: targetTeamId,
      action: 'announcement.publish',
      entity: 'announcement',
      entityId: created.id,
      after: {
        label: cmd.title,
        targetTeamName: targetTeamName ?? 'Todas as equipes',
        targetRoles: targetRolesCsv ?? 'Todos os perfis',
      },
    },
  });

  return { id: created.id, createdAt: created.createdAt.toISOString() };
}

export async function withdrawAnnouncement(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'announcement.withdraw' }>,
) {
  if (!session.identity.nineAdmin) throw forbidden();

  const current = await tx.announcement.findUnique({
    where: { id: cmd.announcementId },
    select: { id: true, title: true, active: true, targetTeamId: true },
  });
  if (!current) throw missing();
  if (!current.active) return { id: current.id, active: false };

  await tx.announcement.update({
    where: { id: current.id },
    data: {
      active: false,
      withdrawnAt: new Date(),
      withdrawnByAccountId: session.accountId,
      withdrawnReason: cmd.reason ?? null,
    },
  });

  await tx.auditEvent.create({
    data: {
      actorId: session.accountId,
      teamId: current.targetTeamId,
      action: 'announcement.withdraw',
      entity: 'announcement',
      entityId: current.id,
      before: { active: true },
      after: { label: current.title, active: false },
      reason: cmd.reason ?? null,
    },
  });

  return { id: current.id, active: false };
}

export async function listAnnouncementsForAdmin(tx: Tx, session: Session) {
  if (!session.identity.nineAdmin) throw forbidden();

  const rows = await tx.announcement.findMany({
    orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
    take: 100,
    include: {
      targetTeam: { select: { id: true, name: true } },
      createdByPerson: { select: { name: true } },
    },
  });

  return rows.map(r => ({
    id: r.id,
    title: r.title,
    body: r.body,
    targetTeamId: r.targetTeamId,
    targetTeamName: r.targetTeam?.name ?? null,
    targetRoles: r.targetRoles ? (r.targetRoles.split(',').filter(Boolean) as Role[]) : [],
    active: r.active,
    authorName: r.createdByPerson.name,
    createdAt: r.createdAt.toISOString(),
    withdrawnAt: r.withdrawnAt?.toISOString() ?? null,
    withdrawnReason: r.withdrawnReason,
  }));
}

/**
 * LA06: comunicados ativos estritamente filtrados para o escopo da sessão atual.
 * Nunca misturados com ações derivadas nem capazes de gerar tarefa, e-mail real ou baixa financeira.
 */
export async function listActiveAnnouncementsForSession(tx: Tx, session: Session) {
  if (!session.identity.active) return [];

  const rows = await tx.announcement.findMany({
    where: { active: true },
    orderBy: [{ createdAt: 'desc' }],
    take: 50,
    include: {
      targetTeam: { select: { id: true, name: true } },
      createdByPerson: { select: { name: true } },
    },
  });

  const userTeamIds = new Set(session.teams.map(t => t.id));
  const activeRolesInContext = new Set<string>(session.roles);
  const allUserRoles = new Set<string>(
    session.identity.memberships.map(m => m.role),
  );

  const visible = rows.filter(r => {
    if (session.identity.nineAdmin) {
      if (session.teamId && r.targetTeamId && r.targetTeamId !== session.teamId) return false;
      return true;
    }
    // Usuário sem equipe ativa não recebe comunicados operacionais de equipes alheias
    if (userTeamIds.size === 0) return false;
    if (r.targetTeamId) {
      if (!userTeamIds.has(r.targetTeamId)) return false;
      if (session.teamId && r.targetTeamId !== session.teamId) return false;
    }
    if (r.targetRoles) {
      const allowedRoles = r.targetRoles.split(',').filter(Boolean);
      const rolePool = r.targetTeamId
        ? new Set(
            session.identity.memberships
              .filter(m => m.teamId === r.targetTeamId)
              .map(m => m.role),
          )
        : session.teamId
          ? activeRolesInContext
          : allUserRoles;
      if (!allowedRoles.some(role => rolePool.has(role))) return false;
    }
    return true;
  });

  return visible.map(r => ({
    id: r.id,
    title: r.title,
    body: r.body,
    targetTeamName: r.targetTeam?.name ?? 'Todas as equipes',
    targetRoles: r.targetRoles ? (r.targetRoles.split(',').filter(Boolean) as Role[]) : [],
    authorName: r.createdByPerson.name,
    createdAt: r.createdAt.toISOString(),
  }));
}
