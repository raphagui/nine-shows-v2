import 'server-only';
import { isBrazilCountry, normalizeGeoText } from '@/domain/geo';
import type { Command } from '@/domain/input';
import type { Prisma } from '@/generated/prisma/client';
import { requireArea, type Session } from './access';
import { participant } from './catalog';
import { forbidden, missing, Problem } from './problems';

type Tx = Prisma.TransactionClient;

/**
 * V97.1 R12 (S66/S68): normalização canônica de documento fiscal/identificação de cliente.
 * Clientes sem documento retornam null (homônimos e cadastros sem documento nunca são bloqueados).
 */
export function normalizeClientDocumentKey(
  documentType?: string | null,
  documentNumber?: string | null,
  documentCountry?: string | null,
): string | null {
  const cleanedNum = String(documentNumber ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!cleanedNum) return null;
  const br = isBrazilCountry(documentCountry);
  const countryCode = br ? 'BR' : normalizeGeoText(documentCountry).replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 16) || 'INTL';
  const rawType = normalizeGeoText(documentType).replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 16);
  const resolvedType =
    rawType ||
    (br && cleanedNum.length === 11 && /^\d+$/.test(cleanedNum)
      ? 'CPF'
      : br && cleanedNum.length === 14 && /^\d+$/.test(cleanedNum)
        ? 'CNPJ'
        : 'DOC');
  return `${countryCode}:${resolvedType}:${cleanedNum}`.slice(0, 100);
}

/**
 * Busca cliente duplicado na MESMA equipe por documento normalizado (incluindo fallback seguro para registros pré-0014).
 */
export async function findDuplicateClientInTeam(
  tx: Tx,
  teamId: string,
  docKey: string,
  excludeClientId?: string,
) {
  const direct = await tx.client.findFirst({
    where: {
      teamId,
      normalizedDocKey: docKey,
      ...(excludeClientId ? { id: { not: excludeClientId } } : {}),
    },
    select: {
      id: true,
      wallet: { where: { active: true }, select: { personId: true } },
    },
  });
  if (direct) return direct;

  // Fallback para registros legados ainda sem normalizedDocKey preenchido (backfill automático sob AuthorityGate)
  const legacyCandidates = await tx.client.findMany({
    where: {
      teamId,
      normalizedDocKey: null,
      documentNumber: { not: null },
      ...(excludeClientId ? { id: { not: excludeClientId } } : {}),
    },
    select: {
      id: true,
      documentType: true,
      documentNumber: true,
      documentCountry: true,
      wallet: { where: { active: true }, select: { personId: true } },
    },
  });

  for (const row of legacyCandidates) {
    const computed = normalizeClientDocumentKey(row.documentType, row.documentNumber, row.documentCountry);
    if (!computed) continue;
    await tx.client.update({ where: { id: row.id }, data: { normalizedDocKey: computed } });
    if (computed === docKey) {
      return { id: row.id, wallet: row.wallet };
    }
  }
  return null;
}

export type RequesterEligibility =
  | { eligible: true }
  | { eligible: false; reason: string };

/**
 * V98 R04: revalida no ato da decisão (ou listagem) se o solicitante continua elegível
 * para receber carteira na equipe do cliente (organização participante, cliente na mesma equipe,
 * pessoa no ambiente, conta ativa em lifecycleStatus ACTIVE e vínculo SELLER ativo na equipe).
 */
export async function checkClientAccessRequesterEligibility(
  tx: Tx,
  input: { teamId: string; clientId: string; requesterPersonId: string },
): Promise<RequesterEligibility> {
  const [team, client, person, sellerLink] = await Promise.all([
    tx.team.findFirst({
      where: { id: input.teamId, ...participant },
      select: { id: true },
    }),
    tx.client.findUnique({
      where: { id: input.clientId },
      select: { id: true, teamId: true },
    }),
    tx.person.findUnique({
      where: { id: input.requesterPersonId },
      select: {
        id: true,
        inEnvironment: true,
        account: { select: { active: true, lifecycleStatus: true } },
      },
    }),
    tx.membership.findFirst({
      where: {
        personId: input.requesterPersonId,
        teamId: input.teamId,
        role: 'SELLER',
        active: true,
        team: participant,
      },
      select: { personId: true },
    }),
  ]);

  if (!team) {
    return { eligible: false, reason: 'A equipe ou organização não participa mais deste ambiente.' };
  }
  if (!client || client.teamId !== input.teamId) {
    return { eligible: false, reason: 'O cliente não pertence mais à equipe desta solicitação.' };
  }
  if (!person || !person.inEnvironment || !person.account || !person.account.active || person.account.lifecycleStatus !== 'ACTIVE') {
    return { eligible: false, reason: 'A conta do solicitante não está mais ativa neste ambiente.' };
  }
  if (!sellerLink) {
    return { eligible: false, reason: 'O solicitante não possui mais vínculo Comercial (Vendedor) ativo nesta equipe.' };
  }
  return { eligible: true };
}

/**
 * V98 R04: invalida solicitações PENDING abertas quando o solicitante perde vínculo SELLER ou conta ativa,
 * evitando concessões latentes em revogados/reingressos.
 */
export async function invalidateStaleClientAccessRequests(
  tx: Tx,
  session: Session,
  filter: { personId: string; teamId?: string; reason: string },
): Promise<number> {
  const now = new Date();
  const updated = await tx.clientAccessRequest.updateMany({
    where: {
      requesterPersonId: filter.personId,
      ...(filter.teamId ? { teamId: filter.teamId } : {}),
      status: 'PENDING',
    },
    data: {
      status: 'INVALIDATED',
      reviewNote: filter.reason.slice(0, 300),
      reviewedByAccountId: session.accountId,
      reviewedByPersonId: session.identity.personId,
      reviewedAt: now,
    },
  });
  return updated.count;
}

/**
 * S66/S68 + V98 R04: solicitação cega de acesso a cliente já cadastrado na mesma equipe.
 * NUNCA revela nome, e-mail, telefone, ID ou vendedor titular do cadastro existente.
 */
export async function requestClientAccess(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'client.access.request' }>,
) {
  requireArea(session, 'clients');
  if (session.teamId && cmd.teamId !== session.teamId) throw forbidden();
  const team = await tx.team.findFirst({
    where: {
      ...participant,
      id: cmd.teamId,
    },
    select: { id: true },
  });
  if (!team) throw forbidden();

  // V98 R04: somente vendedor ativo na equipe (ou ADMIN Nine) pode solicitar liberação de carteira
  if (!session.identity.nineAdmin) {
    const sellerLink = await tx.membership.findFirst({
      where: {
        personId: session.identity.personId,
        teamId: team.id,
        role: 'SELLER',
        active: true,
        team: participant,
      },
      select: { personId: true },
    });
    if (!sellerLink) {
      throw new Problem(403, 'Somente vendedores ativos nesta equipe podem solicitar liberação de carteira.');
    }
  }

  const docKey = normalizeClientDocumentKey(cmd.documentType, cmd.documentNumber, cmd.documentCountry);
  if (!docKey) {
    throw new Problem(422, 'Informe o número do documento para solicitar acesso.');
  }

  const existing = await findDuplicateClientInTeam(tx, team.id, docKey);
  if (!existing) {
    throw new Problem(404, 'Nenhum cliente com este documento foi localizado nesta equipe. Você pode cadastrá-lo normalmente.');
  }

  const alreadyGranted =
    session.identity.nineAdmin ||
    existing.wallet.some(w => w.personId === session.identity.personId);
  if (alreadyGranted) {
    return { ok: true, alreadyGranted: true, status: 'APPROVED' as const };
  }

  const openReq = await tx.clientAccessRequest.findFirst({
    where: {
      teamId: team.id,
      clientId: existing.id,
      requesterPersonId: session.identity.personId,
      status: 'PENDING',
    },
    select: { id: true },
  });
  if (openReq) {
    return { ok: true, requestId: openReq.id, status: 'PENDING' as const, idempotent: true };
  }

  const created = await tx.clientAccessRequest.create({
    data: {
      teamId: team.id,
      clientId: existing.id,
      requesterPersonId: session.identity.personId,
      requesterAccountId: session.accountId,
      status: 'PENDING',
      reason: cmd.reason ?? null,
    },
    select: { id: true },
  });

  await tx.auditEvent.create({
    data: {
      actorId: session.accountId,
      teamId: team.id,
      action: 'client.access.request',
      entity: 'client',
      entityId: existing.id,
      after: { label: session.name, status: 'PENDING' },
      reason: cmd.reason ?? null,
    },
  });

  // Resposta estritamente cega: sem nome, ID ou dono do cliente existente!
  return { ok: true, requestId: created.id, status: 'PENDING' as const, idempotent: false };
}

export async function reviewClientAccessRequest(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'client.access.review' }>,
) {
  requireArea(session, 'access');
  if (!session.identity.nineAdmin) throw forbidden();

  const reqRow = await tx.clientAccessRequest.findUnique({
    where: { id: cmd.requestId },
    include: {
      client: { select: { id: true, name: true, teamId: true } },
      requesterPerson: { select: { id: true, name: true } },
    },
  });
  if (!reqRow) throw missing();
  if (session.teamId && reqRow.teamId !== session.teamId) throw forbidden();
  if (reqRow.status !== 'PENDING') {
    throw new Problem(409, 'Esta solicitação já foi decidida ou invalidada anteriormente.');
  }

  const now = new Date();

  // V98 R04: antes de aprovar, revalida integralmente as permissões vigentes do solicitante, cliente e equipe/organização.
  if (cmd.decision === 'APPROVED') {
    const eligibility = await checkClientAccessRequesterEligibility(tx, {
      teamId: reqRow.teamId,
      clientId: reqRow.clientId,
      requesterPersonId: reqRow.requesterPersonId,
    });
    if (!eligibility.eligible) {
      const invalidated = await tx.clientAccessRequest.updateMany({
        where: { id: reqRow.id, status: 'PENDING' },
        data: {
          status: 'INVALIDATED',
          reviewNote: eligibility.reason.slice(0, 300),
          reviewedByAccountId: session.accountId,
          reviewedByPersonId: session.identity.personId,
          reviewedAt: now,
        },
      });
      if (invalidated.count !== 1) {
        throw new Problem(409, 'Esta solicitação já foi decidida ou invalidada por outra operação concorrente.');
      }
      await tx.auditEvent.create({
        data: {
          actorId: session.accountId,
          teamId: reqRow.teamId,
          action: 'client.access.review',
          entity: 'client',
          entityId: reqRow.clientId,
          after: {
            label: reqRow.client.name,
            seller: reqRow.requesterPerson.name,
            status: 'INVALIDATED',
          },
          reason: eligibility.reason,
        },
      });
      return {
        ok: true,
        id: reqRow.id,
        status: 'INVALIDATED' as const,
        granted: false,
        message: `Solicitação invalidada automaticamente: ${eligibility.reason}`,
      };
    }
  }

  // Transição atômica de estado contra aprovação/rejeição concorrente
  const claimed = await tx.clientAccessRequest.updateMany({
    where: { id: reqRow.id, status: 'PENDING' },
    data: {
      status: cmd.decision,
      reviewNote: cmd.note ?? null,
      reviewedByAccountId: session.accountId,
      reviewedByPersonId: session.identity.personId,
      reviewedAt: now,
    },
  });
  if (claimed.count !== 1) {
    throw new Problem(409, 'Esta solicitação já foi decidida por outra operação concorrente.');
  }

  if (cmd.decision === 'APPROVED') {
    const key = { clientId: reqRow.clientId, personId: reqRow.requesterPersonId };
    await tx.walletGrant.upsert({
      where: { clientId_personId: key },
      create: { ...key, active: true },
      update: { active: true, revision: { increment: 1 } },
    });
  }

  await tx.auditEvent.create({
    data: {
      actorId: session.accountId,
      teamId: reqRow.teamId,
      action: 'client.access.review',
      entity: 'client',
      entityId: reqRow.clientId,
      after: {
        label: reqRow.client.name,
        seller: reqRow.requesterPerson.name,
        status: cmd.decision,
      },
      reason: cmd.note ?? null,
    },
  });

  return {
    ok: true,
    id: reqRow.id,
    status: cmd.decision,
    granted: cmd.decision === 'APPROVED',
  };
}

export async function listPendingClientAccessRequests(
  tx: Tx,
  session: Session,
  opts: { page?: number; limit?: number } = {},
) {
  if (!session.identity.nineAdmin) {
    return { items: [], totalCount: 0, page: 1, pageSize: 25, totalPages: 1 };
  }
  const pageSize = Math.max(1, Math.min(50, Math.floor(Number(opts.limit)) || 25));
  const where: Prisma.ClientAccessRequestWhereInput = {
    status: 'PENDING',
    team: participant,
    ...(session.teamId ? { teamId: session.teamId } : {}),
  };

  const totalCount = await tx.clientAccessRequest.count({ where });
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const page = Math.max(1, Math.min(totalPages, Math.floor(Number(opts.page)) || 1));

  const rows = await tx.clientAccessRequest.findMany({
    where,
    include: {
      client: { select: { id: true, name: true, teamId: true, documentType: true, documentNumber: true } },
      requesterPerson: {
        select: {
          id: true,
          name: true,
          inEnvironment: true,
          account: { select: { active: true, lifecycleStatus: true } },
          memberships: {
            where: { role: 'SELLER', active: true, team: participant },
            select: { teamId: true },
          },
        },
      },
      team: { select: { id: true, name: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  return {
    totalCount,
    page,
    pageSize,
    totalPages,
    items: rows.map(r => {
      const accountOk = Boolean(
        r.requesterPerson.inEnvironment &&
          r.requesterPerson.account?.active &&
          r.requesterPerson.account.lifecycleStatus === 'ACTIVE',
      );
      const sellerOk = r.requesterPerson.memberships.some(m => m.teamId === r.teamId);
      const clientTeamOk = r.client.teamId === r.teamId;
      const eligible = accountOk && sellerOk && clientTeamOk;
      const ineligibleReason = !clientTeamOk
        ? 'Cliente movido de equipe'
        : !accountOk
          ? 'Conta do solicitante inativa'
          : !sellerOk
            ? 'Vínculo Comercial (Vendedor) revogado nesta equipe'
            : null;
      return {
        id: r.id,
        teamName: r.team.name,
        clientId: r.client.id,
        clientName: r.client.name,
        clientDocument: [r.client.documentType, r.client.documentNumber].filter(Boolean).join(' '),
        requesterName: r.requesterPerson.name,
        reason: r.reason,
        eligible,
        ineligibleReason,
        createdAt: r.createdAt.toISOString(),
      };
    }),
  };
}
