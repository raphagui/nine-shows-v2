import 'server-only';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import type { Command } from '@/domain/input';
import {
  allowed,
  artistsForAction,
  canAct,
  roleLabels,
  type Area,
  type CommercialAction,
  type Identity,
  type Role,
} from '@/domain/policy';
import { normalizeSearchText } from '@/domain/production';
import { loadReadOnlyPersonSession, requireArea, type Session } from './access';
import { passwordHash, tokenHash, verifyPassword } from './auth';
import { changed, forbidden, missing, Problem } from './problems';

type Tx = Prisma.TransactionClient;

const INVITE_TTL_MS = 48 * 60 * 60 * 1000;
const RESET_TTL_MS = 24 * 60 * 60 * 1000;

async function auditAccount(
  tx: Tx,
  session: Session,
  event: {
    action: string;
    entity: string;
    entityId: string;
    teamId?: string | null;
    label?: string;
    before?: Prisma.InputJsonObject;
    after?: Prisma.InputJsonObject;
    reason?: string | null;
  },
) {
  const { label, after, ...rest } = event;
  await tx.auditEvent.create({
    data: {
      actorId: session.accountId,
      teamId: rest.teamId ?? session.teamId,
      action: rest.action,
      entity: rest.entity,
      entityId: rest.entityId,
      before: rest.before,
      after: label ? { ...after, label } : after,
      reason: rest.reason ?? null,
    },
  });
}

export async function createOrganization(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'organization.create' }>,
) {
  requireArea(session, 'teams');
  if (!session.identity.nineAdmin || session.teamId !== null) throw forbidden();

  const normalizedName = normalizeSearchText(cmd.name);
  if (!normalizedName) {
    throw new Problem(422, 'Informe um nome válido para a organização.');
  }
  const activeOrgs = await tx.organization.findMany({
    where: { participates: true },
    select: { id: true, name: true },
  });
  if (activeOrgs.some(org => normalizeSearchText(org.name) === normalizedName)) {
    throw new Problem(409, 'Já existe uma organização ativa com este nome.');
  }

  // V98 R01: novas organizações externas nunca recebem systemKey = 'NINE'.
  const created = await tx.organization.create({
    data: {
      name: cmd.name,
      systemKey: null,
      participates: true,
      legalName: cmd.legalName ?? null,
      tradeName: cmd.tradeName ?? null,
      documentType: cmd.documentType ?? null,
      documentNumber: cmd.documentNumber ?? null,
      email: cmd.email ?? null,
      phone: cmd.phone ?? null,
      country: cmd.country ?? null,
      region: cmd.region ?? null,
      city: cmd.city ?? null,
      postalCode: cmd.postalCode ?? null,
      street: cmd.street ?? null,
      addressNumber: cmd.addressNumber ?? null,
      complement: cmd.complement ?? null,
    },
    select: { id: true, name: true, systemKey: true, issuerRevision: true },
  });

  await auditAccount(tx, session, {
    action: 'organization.create',
    entity: 'organization',
    entityId: created.id,
    label: created.name,
    after: {
      name: created.name,
      legalName: cmd.legalName ?? null,
      tradeName: cmd.tradeName ?? null,
      documentNumber: cmd.documentNumber ?? null,
      city: cmd.city ?? null,
      region: cmd.region ?? null,
    },
  });

  return created;
}

export async function updateOrganization(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'organization.update' }>,
) {
  requireArea(session, 'teams');
  if (!session.identity.nineAdmin || session.teamId !== null) throw forbidden();

  const current = await tx.organization.findFirst({
    where: { id: cmd.id, participates: true },
  });
  if (!current) throw missing();
  if (current.issuerRevision !== cmd.issuerRevision) throw changed();

  const normalizedName = normalizeSearchText(cmd.name);
  if (!normalizedName) {
    throw new Problem(422, 'Informe um nome válido para a organização.');
  }
  const otherOrgs = await tx.organization.findMany({
    where: { participates: true, id: { not: current.id } },
    select: { id: true, name: true },
  });
  if (otherOrgs.some(org => normalizeSearchText(org.name) === normalizedName)) {
    throw new Problem(409, 'Já existe outra organização ativa com este nome.');
  }

  // V98 R01: systemKey institucional jamais é alterado pelo comando de edição.
  const data = {
    name: cmd.name,
    legalName: cmd.legalName ?? null,
    tradeName: cmd.tradeName ?? null,
    documentType: cmd.documentType ?? null,
    documentNumber: cmd.documentNumber ?? null,
    email: cmd.email ?? null,
    phone: cmd.phone ?? null,
    country: cmd.country ?? null,
    region: cmd.region ?? null,
    city: cmd.city ?? null,
    postalCode: cmd.postalCode ?? null,
    street: cmd.street ?? null,
    addressNumber: cmd.addressNumber ?? null,
    complement: cmd.complement ?? null,
  };

  const result = await tx.organization.updateMany({
    where: { id: current.id, issuerRevision: cmd.issuerRevision },
    data: { ...data, issuerRevision: { increment: 1 } },
  });
  if (result.count !== 1) throw changed();

  await auditAccount(tx, session, {
    action: 'organization.update',
    entity: 'organization',
    entityId: current.id,
    label: cmd.name,
    before: {
      name: current.name,
      legalName: current.legalName,
      tradeName: current.tradeName,
      documentNumber: current.documentNumber,
      city: current.city,
      region: current.region,
    },
    after: {
      name: data.name,
      legalName: data.legalName,
      tradeName: data.tradeName,
      documentNumber: data.documentNumber,
      city: data.city,
      region: data.region,
    },
  });

  return { id: current.id, issuerRevision: current.issuerRevision + 1, systemKey: current.systemKey };
}

export async function provisionAccount(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'account.provision' }>,
) {
  requireArea(session, 'access');
  if (!session.identity.nineAdmin) throw forbidden();

  const person = await tx.person.findFirst({
    where: { id: cmd.personId, inEnvironment: true },
    select: { id: true, name: true, account: { select: { id: true } } },
  });
  if (!person) throw missing();
  if (person.account) {
    throw new Problem(409, 'Esta pessoa já possui uma conta cadastrada.');
  }
  const emailTaken = await tx.account.findUnique({ where: { email: cmd.email }, select: { id: true } });
  if (emailTaken) {
    throw new Problem(409, 'Já existe uma conta cadastrada com este e-mail.');
  }

  const now = new Date();
  // Senha aleatória inutilizável até que a pessoa defina a própria senha pelo link descartável (jamais promove ADMIN).
  const placeholderHash = await passwordHash(randomBytes(32).toString('hex'));
  const account = await tx.account.create({
    data: {
      personId: person.id,
      email: cmd.email,
      passwordHash: placeholderHash,
      active: false,
      lifecycleStatus: 'PENDING_INVITE',
      nineAdmin: false,
      provisionedAt: now,
      passwordSetAt: null,
    },
    select: { id: true, email: true },
  });

  const rawToken = randomBytes(32).toString('hex');
  const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
  await tx.accountToken.create({
    data: {
      accountId: account.id,
      purpose: 'INVITE',
      tokenHash: tokenHash(rawToken),
      expiresAt,
      createdByAccountId: session.accountId,
    },
  });

  await auditAccount(tx, session, {
    action: 'account.provision',
    entity: 'account',
    entityId: person.id,
    label: person.name,
    after: { email: account.email, active: false, purpose: 'INVITE' },
  });

  return {
    id: account.id,
    personId: person.id,
    email: account.email,
    purpose: 'INVITE' as const,
    setupPath: `/definir-senha?token=${rawToken}`,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function createResetToken(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'account.resetToken.create' }>,
) {
  requireArea(session, 'access');
  if (!session.identity.nineAdmin) throw forbidden();

  const account = await tx.account.findUnique({
    where: { id: cmd.accountId },
    select: {
      id: true,
      email: true,
      active: true,
      lifecycleStatus: true,
      nineAdmin: true,
      passwordSetAt: true,
      person: { select: { id: true, name: true, inEnvironment: true } },
    },
  });
  if (!account || !account.person.inEnvironment) throw missing();
  // V98 R02: bloqueio/desativação explícito (inclusive legado pré-0014 com passwordSetAt null) NUNCA recebe link até reativação deliberada.
  if (
    account.lifecycleStatus === 'DISABLED' ||
    (!account.active && account.lifecycleStatus !== 'PENDING_INVITE')
  ) {
    throw new Problem(
      409,
      'Esta conta está desativada. Reative-a explicitamente antes de emitir um link de acesso ou redefinição de senha.',
    );
  }
  if (account.lifecycleStatus === 'PENDING_INVITE' && (account.active || account.passwordSetAt !== null)) {
    throw new Problem(409, 'Estado inconsistente de convite. Revise a situação da conta antes de emitir um novo link.');
  }

  const now = new Date();
  const purpose = account.lifecycleStatus === 'PENDING_INVITE' ? 'INVITE' : 'RESET';
  await tx.accountToken.updateMany({
    where: { accountId: account.id, usedAt: null, revokedAt: null },
    data: { revokedAt: now },
  });

  const rawToken = randomBytes(32).toString('hex');
  const expiresAt = new Date(now.getTime() + (purpose === 'INVITE' ? INVITE_TTL_MS : RESET_TTL_MS));
  const row = await tx.accountToken.create({
    data: {
      accountId: account.id,
      purpose,
      tokenHash: tokenHash(rawToken),
      expiresAt,
      createdByAccountId: session.accountId,
    },
    select: { id: true },
  });

  await auditAccount(tx, session, {
    action: 'account.resetToken.create',
    entity: 'account',
    entityId: account.person.id,
    label: account.person.name,
    after: { email: account.email, purpose },
  });

  return {
    id: row.id,
    accountId: account.id,
    purpose,
    setupPath: `/definir-senha?token=${rawToken}`,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function revokeAccountSessions(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'account.sessions.revoke' }>,
) {
  if (!session.identity.active) throw forbidden();
  const targetAccountId = cmd.accountId ?? session.accountId;
  const isSelf = targetAccountId === session.accountId;

  if (!isSelf) {
    requireArea(session, 'access');
    if (!session.identity.nineAdmin) throw forbidden();
  }

  const target = await tx.account.findUnique({
    where: { id: targetAccountId },
    select: { id: true, email: true, person: { select: { id: true, name: true, inEnvironment: true } } },
  });
  if (!target || !target.person.inEnvironment) throw missing();

  const includeCurrent = isSelf ? Boolean(cmd.includeCurrent) : true;
  const deleted = await tx.session.deleteMany({
    where: {
      accountId: target.id,
      ...(!includeCurrent && session.key ? { tokenHash: { not: session.key } } : {}),
    },
  });

  await auditAccount(tx, session, {
    action: 'account.sessions.revoke',
    entity: 'account',
    entityId: target.person.id,
    label: target.person.name,
    after: { revokedCount: deleted.count, scope: isSelf ? 'self' : 'admin' },
  });

  return { ok: true, revokedCount: deleted.count };
}

export async function changeOwnPassword(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'account.password.change' }>,
) {
  if (!session.identity.active) throw forbidden();
  const account = await tx.account.findUnique({
    where: { id: session.accountId },
    select: {
      id: true,
      passwordHash: true,
      active: true,
      lifecycleStatus: true,
      revision: true,
      personId: true,
      person: { select: { name: true } },
    },
  });
  if (!account || !account.active || account.lifecycleStatus !== 'ACTIVE') throw forbidden();

  const valid = await verifyPassword(cmd.currentPassword, account.passwordHash);
  if (!valid) {
    throw new Problem(403, 'A senha atual informada está incorreta.');
  }

  const now = new Date();
  const nextHash = await passwordHash(cmd.newPassword);
  const updated = await tx.account.updateMany({
    where: { id: account.id, active: true, lifecycleStatus: 'ACTIVE', revision: account.revision },
    data: { passwordHash: nextHash, passwordSetAt: now, revision: { increment: 1 } },
  });
  if (updated.count !== 1) throw changed();

  // V98 R02: troca de senha própria revoga TODOS os links pendentes (RESET/INVITE) além das demais sessões.
  const revokedTokens = await tx.accountToken.updateMany({
    where: { accountId: account.id, usedAt: null, revokedAt: null },
    data: { revokedAt: now },
  });

  // Encerra demais sessões abertas mantendo apenas a sessão atual
  const revoked = await tx.session.deleteMany({
    where: {
      accountId: account.id,
      ...(session.key ? { tokenHash: { not: session.key } } : {}),
    },
  });

  await auditAccount(tx, session, {
    action: 'account.password.change',
    entity: 'account',
    entityId: account.personId,
    label: account.person.name,
    after: { otherSessionsRevoked: revoked.count, revokedTokens: revokedTokens.count },
  });

  return { ok: true, otherSessionsRevoked: revoked.count, revokedTokens: revokedTokens.count };
}

export type EffectiveTeamAccessSummary = Readonly<{
  teamId: string | null;
  teamName: string;
  organizationName: string;
  roles: Array<{
    role: Role;
    roleLabel: string;
    artistNames: string[];
    emptyScope: boolean;
  }>;
  areas: string[];
  capabilities: string[];
}>;

export type EffectiveAccessPreview = Readonly<{
  hasAccount: boolean;
  accountActive: boolean;
  nineAdmin: boolean;
  alerts: string[];
  teams: EffectiveTeamAccessSummary[];
}>;

const AREA_LABELS: ReadonlyArray<readonly [Area, string]> = [
  ['agenda', 'Agenda'],
  ['commercial', 'Comercial'],
  ['clients', 'Clientes'],
  ['venues', 'Locais'],
  ['production', 'Produção'],
  ['finance', 'Financeiro'],
  ['artists', 'Artistas'],
  ['contractTemplates', 'Modelos de contrato'],
  ['people', 'Pessoas'],
  ['teams', 'Equipes'],
  ['audit', 'Histórico'],
];

const CAPABILITY_LABELS: ReadonlyArray<readonly [CommercialAction, string]> = [
  ['agenda.read', 'Consultar agenda'],
  ['commercial.read', 'Consultar negociações'],
  ['commercial.sell', 'Criar negociações'],
  ['commercial.edit', 'Editar negociações'],
  ['production.read', 'Consultar Produção'],
  ['production.assign', 'Atribuir Produção/Financeiro'],
  ['production.operate', 'Operar ficha de Produção'],
  ['finance.read', 'Consultar Financeiro'],
  ['finance.operate', 'Operar Financeiro'],
  ['career.rule.manage', 'Gerir regra de carreira'],
  ['unavailability.manage', 'Gerir indisponibilidade própria'],
];

function summarizeForContext(
  identity: Identity,
  teamId: string | null,
  teamName: string,
  organizationName: string,
  artistNameById: Map<string, string>,
): EffectiveTeamAccessSummary {
  const links = identity.memberships.filter(m => m.active && m.teamId === teamId);
  const roles = links.map(m => ({
    role: m.role,
    roleLabel: roleLabels[m.role],
    artistNames: m.artists
      .map(a => artistNameById.get(a.artistId) ?? 'Artista')
      .sort((a, b) => a.localeCompare(b, 'pt-BR')),
    emptyScope: m.artists.length === 0,
  }));
  const areas = AREA_LABELS.filter(([area]) => allowed(identity, teamId, area)).map(([, label]) => label);
  const capabilities = CAPABILITY_LABELS
    .filter(([action]) => {
      if (!canAct(identity, teamId, action)) return false;
      if (identity.nineAdmin) return true;
      return artistsForAction(identity, teamId, action).length > 0;
    })
    .map(([, label]) => label);

  return { teamId, teamName, organizationName, roles, areas, capabilities };
}

/**
 * V97.1 R10: prévia somente leitura de acessos efetivos calculada exclusivamente via src/domain/policy.ts.
 * Zero impersonation, zero leitura de carteira, valores financeiros ou Pix.
 */
export async function buildEffectiveAccessPreview(
  tx: Tx,
  personId: string,
): Promise<EffectiveAccessPreview> {
  const person = await tx.person.findUnique({
    where: { id: personId },
    select: {
      id: true,
      inEnvironment: true,
      account: { select: { active: true, lifecycleStatus: true, nineAdmin: true } },
      memberships: {
        where: { active: true, team: { organization: { participates: true } } },
        select: {
          teamId: true,
          role: true,
          active: true,
          team: { select: { id: true, name: true, organization: { select: { name: true } } } },
          artists: {
            select: {
              artistId: true,
              teamArtist: { select: { artist: { select: { name: true } } } },
            },
          },
        },
        orderBy: [{ team: { name: 'asc' } }, { role: 'asc' }],
      },
    },
  });

  if (!person || !person.inEnvironment) {
    return { hasAccount: false, accountActive: false, nineAdmin: false, alerts: ['Pessoa fora do ambiente.'], teams: [] };
  }

  const alerts: string[] = [];
  const accountTrulyActive = Boolean(person.account?.active && person.account.lifecycleStatus === 'ACTIVE');
  if (!person.account) {
    alerts.push('Pessoa sem conta de acesso cadastrada.');
  } else if (person.account.lifecycleStatus === 'PENDING_INVITE') {
    alerts.push('Convite inicial pendente: conta aguarda definição de senha pelo link descartável.');
  } else if (!accountTrulyActive) {
    alerts.push('Conta bloqueada/desativada: nenhum módulo pode ser acessado até reativação administrativa.');
  }

  const identity: Identity = {
    personId: person.id,
    active: accountTrulyActive,
    nineAdmin: Boolean(person.account?.nineAdmin),
    memberships: person.memberships.map(m => ({
      teamId: m.teamId,
      role: m.role,
      active: m.active,
      artists: m.artists.map(a => ({ artistId: a.artistId })),
    })),
  };

  const artistNameById = new Map<string, string>();
  for (const m of person.memberships) {
    for (const a of m.artists) {
      artistNameById.set(a.artistId, a.teamArtist.artist.name);
    }
    if (m.artists.length === 0) {
      alerts.push(`Vínculo ativo ${roleLabels[m.role]} em ${m.team.name} sem artistas vinculados (escopo operacional vazio).`);
    }
  }

  const teams: EffectiveTeamAccessSummary[] = [];
  if (identity.nineAdmin && identity.active) {
    const nineOrg = await tx.organization.findFirst({
      where: { systemKey: 'NINE', participates: true },
      select: { name: true },
    });
    teams.push(
      summarizeForContext(
        identity,
        null,
        'Nine Shows · todas as equipes',
        nineOrg?.name ?? 'Nine Shows',
        artistNameById,
      ),
    );
  }

  const seenTeams = new Set<string>();
  for (const m of person.memberships) {
    if (seenTeams.has(m.teamId)) continue;
    seenTeams.add(m.teamId);
    teams.push(
      summarizeForContext(
        identity,
        m.teamId,
        m.team.name,
        m.team.organization.name,
        artistNameById,
      ),
    );
  }

  if (person.account?.active && !person.account.nineAdmin && teams.length === 0) {
    alerts.push('Conta ativa sem vínculos de equipe participantes (apenas Início, Perfil, Notificações e histórico próprio se houver).');
  }

  return {
    hasAccount: Boolean(person.account),
    accountActive: accountTrulyActive,
    nineAdmin: Boolean(person.account?.nineAdmin),
    alerts,
    teams,
  };
}

export async function getOwnProfileData(tx: Tx, session: Session) {
  if (!session.identity.active) throw forbidden();
  const [account, activeSessions, accessPreview, ownReports, calendarCounts] = await Promise.all([
    tx.account.findUnique({
      where: { id: session.accountId },
      select: {
        id: true,
        email: true,
        active: true,
        nineAdmin: true,
        lastLoginAt: true,
        lastSeenAt: true,
        lastLogoutAt: true,
        provisionedAt: true,
        passwordSetAt: true,
        person: { select: { id: true, name: true, reference: true } },
      },
    }),
    tx.session.findMany({
      where: { accountId: session.accountId, expiresAt: { gt: new Date() } },
      select: { tokenHash: true, createdAt: true, lastSeenAt: true, expiresAt: true, team: { select: { name: true } } },
      orderBy: [{ createdAt: 'desc' }],
    }),
    buildEffectiveAccessPreview(tx, session.identity.personId),
    tx.feedbackReport.findMany({
      where: { authorPersonId: session.identity.personId },
      select: { id: true, category: true, title: true, status: true, adminNote: true, createdAt: true, routePath: true },
      orderBy: [{ createdAt: 'desc' }],
      take: 20,
    }),
    tx.calendarSyncItem.groupBy({
      by: ['status'],
      where: session.identity.nineAdmin
        ? {}
        : {
            artistId: {
              in: session.identity.memberships
                .filter(m => m.active)
                .flatMap(m => m.artists.map(a => a.artistId)),
            },
          },
      _count: true,
    }),
  ]);
  if (!account) throw missing();

  // Garante compatibilidade com loadReadOnlyPersonSession para auditoria sem efeitos colaterais
  void loadReadOnlyPersonSession;

  return {
    personId: account.person.id,
    name: account.person.name,
    reference: account.person.reference,
    email: account.email,
    active: account.active,
    nineAdmin: account.nineAdmin,
    lastLoginAt: account.lastLoginAt?.toISOString() ?? null,
    lastSeenAt: account.lastSeenAt?.toISOString() ?? null,
    lastLogoutAt: account.lastLogoutAt?.toISOString() ?? null,
    provisionedAt: account.provisionedAt?.toISOString() ?? null,
    passwordSetAt: account.passwordSetAt?.toISOString() ?? null,
    activeSessionsCount: activeSessions.length,
    otherSessionsCount: activeSessions.filter(s => s.tokenHash !== session.key).length,
    sessions: activeSessions.map(s => ({
      current: s.tokenHash === session.key,
      teamName: s.team?.name ?? (account.nineAdmin ? 'Nine Shows · todas as equipes' : 'Sem equipe ativa'),
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt?.toISOString() ?? null,
      expiresAt: s.expiresAt.toISOString(),
    })),
    accessPreview,
    ownReports: ownReports.map(r => ({
      id: r.id,
      category: r.category,
      title: r.title,
      status: r.status,
      adminNote: r.adminNote,
      routePath: r.routePath,
      createdAt: r.createdAt.toISOString(),
    })),
    calendarSync: {
      connected: false,
      mode: 'SIMULATED_LOCAL' as const,
      counts: Object.fromEntries(calendarCounts.map(c => [c.status, c._count])),
    },
  };
}
