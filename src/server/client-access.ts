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

/**
 * S66/S68: solicitação cega de acesso a cliente já cadastrado na mesma equipe.
 * NUNCA revela nome, e-mail, telefone, ID ou vendedor titular do cadastro existente.
 */
export async function requestClientAccess(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'client.access.request' }>,
) {
  requireArea(session, 'clients');
  const team = await tx.team.findFirst({
    where: {
      ...participant,
      id: cmd.teamId,
      ...(session.teamId ? { id: session.teamId } : {}),
    },
    select: { id: true },
  });
  if (!team) throw forbidden();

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
    throw new Problem(409, 'Esta solicitação já foi decidida anteriormente.');
  }

  const now = new Date();
  await tx.clientAccessRequest.update({
    where: { id: reqRow.id },
    data: {
      status: cmd.decision,
      reviewNote: cmd.note ?? null,
      reviewedByAccountId: session.accountId,
      reviewedByPersonId: session.identity.personId,
      reviewedAt: now,
    },
  });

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

  return { ok: true, id: reqRow.id, status: cmd.decision };
}

export async function listPendingClientAccessRequests(tx: Tx, session: Session) {
  if (!session.identity.nineAdmin) return [];
  const rows = await tx.clientAccessRequest.findMany({
    where: {
      status: 'PENDING',
      team: participant,
      ...(session.teamId ? { teamId: session.teamId } : {}),
    },
    include: {
      client: { select: { id: true, name: true, documentType: true, documentNumber: true } },
      requesterPerson: { select: { id: true, name: true } },
      team: { select: { id: true, name: true } },
    },
    orderBy: [{ createdAt: 'desc' }],
    take: 50,
  });
  return rows.map(r => ({
    id: r.id,
    teamName: r.team.name,
    clientId: r.client.id,
    clientName: r.client.name,
    clientDocument: [r.client.documentType, r.client.documentNumber].filter(Boolean).join(' '),
    requesterName: r.requesterPerson.name,
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
  }));
}
