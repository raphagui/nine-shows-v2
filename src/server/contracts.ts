import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import type { Command } from '@/domain/input';
import {
  formatCivilDate,
  resolveDealTotal,
  resolveShowValue,
  serializeBigInt,
} from '@/domain/commercial';
import {
  CONTRACT_CLAUSE_LIBRARY,
  CONTRACT_TOPICS,
  DEFAULT_CONTRACT_TEMPLATES,
  EVENT_KIND_META,
  enrichClausesWithShowConditions,
  makeClause,
  normalizeClauseKey,
  sortClauses,
  suggestEventKind,
  validateClauses,
  type CommercialContractSnapshot,
  type ContractClause,
  type ContractEventKind,
} from '@/domain/contracts';
import {
  canAct,
  canManageContractForDeal,
  canManageContractTemplates,
  canReadDeal,
  canReadShowCommercial,
  type DealAuthSubject,
} from '@/domain/policy';
import type { Session } from './access';
import { participant } from './catalog';
import { buildContractPdf } from './contract-pdf';
import { changed, forbidden, missing, Problem } from './problems';
import { removePrivateFile, savePrivateFile } from './storage';

type Tx = Prisma.TransactionClient;

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function slugify(name: string): string {
  return (
    normalizeClauseKey(name)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'modelo'
  );
}

function formatAddress(parts: {
  street?: string | null;
  addressNumber?: string | null;
  complement?: string | null;
  city?: string | null;
  region?: string | null;
  postalCode?: string | null;
  country?: string | null;
}): string | null {
  const line1 = [parts.street, parts.addressNumber, parts.complement].filter(Boolean).join(', ');
  const line2 = [parts.city, parts.region].filter(Boolean).join(' / ');
  const line3 = [parts.postalCode, parts.country].filter(Boolean).join(' · ');
  const full = [line1, line2, line3].filter(Boolean).join(' — ');
  return full || null;
}

function parseStoredClauses(raw: unknown): ContractClause[] {
  if (!Array.isArray(raw)) return [];
  return sortClauses(
    raw
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(item =>
        makeClause(
          String(item.group ?? 'FINAL') as ContractClause['group'],
          String(item.title ?? ''),
          String(item.body ?? ''),
          typeof item.key === 'string' ? item.key : undefined,
        ),
      )
      .filter(c => c.title && c.body),
  );
}

function sanitizeIncomingClauses(
  raw: ReadonlyArray<{ key?: string; group: ContractClause['group']; title: string; body: string }>,
): ContractClause[] {
  const normalized = sortClauses(raw.map(c => makeClause(c.group, c.title, c.body, c.key)));
  const err = validateClauses(normalized);
  if (err) throw new Problem(422, err);
  return normalized;
}

async function auditLog(
  tx: Tx,
  session: Session,
  event: {
    teamId?: string | null;
    action: string;
    entity: string;
    entityId: string;
    before?: Prisma.InputJsonObject;
    after?: Prisma.InputJsonObject;
    label?: string;
  },
) {
  const { label, after, ...fields } = event;
  await tx.auditEvent.create({
    data: {
      teamId: session.teamId,
      actorId: session.accountId,
      ...fields,
      after: label ? { ...after, label } : after,
    },
  });
}

async function resolveAdminOrgId(tx: Tx, session: Session): Promise<string> {
  if (session.teamId) {
    const team = await tx.team.findFirst({
      where: { id: session.teamId, ...participant },
      select: { organizationId: true },
    });
    if (team) return team.organizationId;
  }
  const nineOrg = await tx.organization.findFirst({
    where: { participates: true, name: 'Nine' },
    select: { id: true },
  });
  if (nineOrg) return nineOrg.id;
  const anyOrg = await tx.organization.findFirst({
    where: { participates: true },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  if (!anyOrg) throw new Problem(404, 'Organização participante indisponível.');
  return anyOrg.id;
}

async function loadDealForContract(tx: Tx, dealId: string) {
  return tx.deal.findFirst({
    where: { id: dealId, team: participant },
    include: {
      team: {
        select: {
          id: true,
          name: true,
          organizationId: true,
          organization: {
            select: {
              id: true,
              name: true,
              legalName: true,
              tradeName: true,
              documentType: true,
              documentNumber: true,
              email: true,
              phone: true,
              country: true,
              region: true,
              city: true,
              postalCode: true,
              street: true,
              addressNumber: true,
              complement: true,
            },
          },
        },
      },
      client: true,
      owner: { select: { id: true, name: true } },
      shows: {
        orderBy: [{ commercialDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        include: {
          artist: { select: { id: true, name: true } },
          venue: true,
        },
      },
      installments: { orderBy: { position: 'asc' } },
      contractDraft: {
        include: {
          template: {
            select: {
              id: true,
              name: true,
              eventKind: true,
              active: true,
              currentVersion: true,
              versions: { orderBy: { version: 'desc' }, take: 1, select: { id: true, version: true } },
            },
          },
          templateVersion: {
            select: { id: true, version: true, clauses: true },
          },
          updatedByPerson: { select: { name: true } },
        },
      },
      contractVersions: {
        orderBy: { version: 'desc' },
        include: {
          document: {
            select: { id: true, originalName: true, mimeType: true, byteSize: true, sha256: true },
          },
          issuedByPerson: { select: { name: true } },
          sentDeclaredByAccount: { select: { person: { select: { name: true } } } },
        },
      },
    },
  });
}

type LoadedContractDeal = NonNullable<Awaited<ReturnType<typeof loadDealForContract>>>;

function toAuthDeal(deal: LoadedContractDeal): DealAuthSubject {
  return {
    teamId: deal.teamId,
    commercialOrigin: deal.commercialOrigin,
    ownerPersonId: deal.ownerPersonId,
    createdByPersonId: deal.createdByPersonId,
    shows: deal.shows.map(s => ({ id: s.id, artistId: s.artistId, artistTeamId: s.artistTeamId })),
  };
}

export function buildCommercialSnapshot(deal: LoadedContractDeal): CommercialContractSnapshot {
  const totals = resolveDealTotal(deal);
  const org = deal.team.organization;
  const companyName =
    org.tradeName?.trim() ||
    org.legalName?.trim() ||
    (org.name === 'Nine' ? 'Nine Shows' : org.name);
  const issuerDoc = [org.documentType, org.documentNumber].filter(Boolean).join(' ') || null;
  const issuerAddr = formatAddress(org);
  const hasCustomIssuer = Boolean(org.legalName || org.tradeName || issuerDoc || org.email || org.phone || issuerAddr);

  return {
    companyName,
    ...(hasCustomIssuer
      ? {
          issuer: {
            legalName: org.legalName,
            tradeName: org.tradeName,
            documentLabel: issuerDoc,
            email: org.email,
            phone: org.phone,
            address: issuerAddr,
          },
        }
      : {}),
    dealId: deal.id,
    priceMode: deal.priceMode,
    totalCents: serializeBigInt(totals.total),
    terms: deal.terms,
    client: {
      id: deal.client.id,
      name: deal.client.name,
      documentType: deal.client.documentType,
      documentNumber: deal.client.documentNumber,
      email: deal.client.email,
      phone: deal.client.phone,
      address: formatAddress(deal.client),
    },
    shows: deal.shows.map(s => {
      const venueParts = [
        s.venue?.name,
        s.addressOverride?.trim() || null,
        [s.city ?? s.venue?.city, s.region ?? s.venue?.region].filter(Boolean).join('/'),
      ].filter(Boolean);
      const exclusivitySummary = s.exclusivityActive
        ? [
            s.exclusivityScope,
            s.exclusivityStart && s.exclusivityEnd
              ? `${formatCivilDate(s.exclusivityStart)} a ${formatCivilDate(s.exclusivityEnd)}`
              : s.exclusivityStart
                ? `a partir de ${formatCivilDate(s.exclusivityStart)}`
                : null,
            s.exclusivityNote,
          ]
            .filter(Boolean)
            .join(' · ') || 'Exclusividade ativa'
        : null;
      const soundcheckSummary = s.soundcheckActive
        ? [s.soundcheckDate ? formatCivilDate(s.soundcheckDate) : null, s.soundcheckTime, s.soundcheckNote]
            .filter(Boolean)
            .join(' · ') || 'Passagem de som prevista'
        : null;
      const rehearsalSummary = s.rehearsalActive
        ? [s.rehearsalDate ? formatCivilDate(s.rehearsalDate) : null, s.rehearsalTime, s.rehearsalNote]
            .filter(Boolean)
            .join(' · ') || 'Ensaio previsto'
        : null;

      return {
        id: s.id,
        artistName: s.artist.name,
        title: s.title,
        commercialDate: s.commercialDate,
        clockTime: s.clockTime,
        overnight: s.overnight,
        effectiveDate: s.effectiveDate,
        durationMinutes: s.durationMinutes,
        venueLabel: venueParts.join(' — ') || 'Local a definir',
        valueCents: serializeBigInt(resolveShowValue(s)),
        riderTitle: s.riderTitle,
        riderText: s.riderText,
        ...(s.hospitalityRiderTitle || s.hospitalityRiderText
          ? { hospitalityRiderTitle: s.hospitalityRiderTitle, hospitalityRiderText: s.hospitalityRiderText }
          : {}),
        exclusivitySummary,
        soundcheckSummary,
        rehearsalSummary,
      };
    }),
    installments: deal.installments.map(i => ({
      position: i.position,
      amountCents: serializeBigInt(i.amountCents),
      percentUnits: serializeBigInt(i.percentUnits),
      dueDate: i.dueDate,
    })),
  };
}

export function computeCommercialFingerprint(snapshot: CommercialContractSnapshot): string {
  return sha256Hex(JSON.stringify(snapshot));
}

function assertFullDealReadScope(session: Session, deal: LoadedContractDeal) {
  const authDeal = toAuthDeal(deal);
  if (!canReadDeal(session.identity, session.teamId, authDeal)) return false;
  if (session.identity.nineAdmin) return true;
  return deal.shows.length > 0 && deal.shows.every(s => canReadShowCommercial(session.identity, session.teamId, authDeal, s));
}

async function listOrgTemplatesInternal(tx: Tx, organizationId: string, includeInactive: boolean) {
  const rows = await tx.contractTemplate.findMany({
    where: {
      organizationId,
      ...(includeInactive ? {} : { active: true }),
    },
    include: {
      versions: {
        orderBy: { version: 'desc' },
        take: 1,
      },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });

  return rows.map(row => {
    const latest = row.versions[0] ?? null;
    const clauses = latest ? parseStoredClauses(latest.clauses) : [];
    const meta = EVENT_KIND_META[row.eventKind];
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      eventKind: row.eventKind,
      hint: row.hint ?? meta.hint,
      extras: meta.extras,
      active: row.active,
      revision: row.revision,
      currentVersionId: latest?.id ?? null,
      versionNumber: latest?.version ?? row.currentVersion,
      clauseCount: clauses.length,
      clauses,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

// ============================================================================
// Leitores de Contratos R4 e Biblioteca de Modelos
// ============================================================================

export async function getDealContractWorkspace(tx: Tx, session: Session, dealId: string) {
  if (!canAct(session.identity, session.teamId, 'commercial.read')) throw forbidden();
  const deal = await loadDealForContract(tx, dealId);
  if (!deal) return null;
  if (!assertFullDealReadScope(session, deal)) return null;

  const canEdit = canManageContractForDeal(session.identity, session.teamId, toAuthDeal(deal));
  const canManageTemplates = canManageContractTemplates(session.identity);
  const snapshot = buildCommercialSnapshot(deal);
  const currentFingerprint = computeCommercialFingerprint(snapshot);
  const suggestedKind = suggestEventKind(deal.shows);

  const templates = await listOrgTemplatesInternal(tx, deal.team.organizationId, false);
  const suggestedTemplate = templates.find(t => t.eventKind === suggestedKind) ?? templates[0] ?? null;

  const draft = deal.contractDraft;
  const draftClauses = draft ? parseStoredClauses(draft.clauses) : null;
  const draftStale = Boolean(draft && draft.commercialFingerprint !== currentFingerprint);
  const latestTemplateVersion = draft?.template?.versions[0] ?? null;
  const templateUpdated = Boolean(
    draft?.templateVersion && latestTemplateVersion && latestTemplateVersion.id !== draft.templateVersion.id,
  );

  const initialBaseClauses = suggestedTemplate
    ? suggestedTemplate.clauses
    : DEFAULT_CONTRACT_TEMPLATES.find(t => t.eventKind === suggestedKind)?.clauses ??
      DEFAULT_CONTRACT_TEMPLATES[0].clauses;
  const previewInitialClauses = enrichClausesWithShowConditions(initialBaseClauses, snapshot.shows);

  return {
    dealId: deal.id,
    canEdit,
    canManageTemplates,
    suggestedEventKind: suggestedKind,
    suggestedTemplateId: suggestedTemplate?.id ?? null,
    // Avisos editoriais não alteram a impressão digital de minutas anteriores.
    sourceReview: {
      partialAddress: !deal.client.street?.trim() || !deal.client.city?.trim(),
      missingDocumentCountry: !deal.client.documentCountry?.trim(),
    },
    commercialSnapshot: snapshot,
    commercialFingerprint: currentFingerprint,
    draft: draft
      ? {
          id: draft.id,
          revision: draft.revision,
          templateId: draft.templateId,
          templateName: draft.template?.name ?? draft.templateNameSnapshot,
          templateEventKind: draft.template?.eventKind ?? draft.eventKind,
          templateVersionId: draft.templateVersionId,
          templateVersionNumber: draft.templateVersion?.version ?? draft.templateVersionNumber,
          latestTemplateVersionId: latestTemplateVersion?.id ?? null,
          latestTemplateVersionNumber: latestTemplateVersion?.version ?? null,
          templateUpdated,
          clauses: draftClauses ?? [],
          commercialFingerprint: draft.commercialFingerprint,
          stale: draftStale,
          updatedByName: draft.updatedByPerson.name,
          updatedAt: draft.updatedAt.toISOString(),
        }
      : null,
    previewInitialClauses,
    templates,
    topics: CONTRACT_TOPICS.map(([key, label]) => ({ key, label })),
    library: CONTRACT_CLAUSE_LIBRARY,
    versions: deal.contractVersions.map(v => {
      const snapObj = (v.snapshot && typeof v.snapshot === 'object' ? v.snapshot : {}) as {
        commercialSnapshot?: CommercialContractSnapshot;
        clauses?: unknown;
      };
      return {
        id: v.id,
        versionNumber: v.version,
        templateNameSnapshot: v.templateNameSnapshot,
        templateVersionNumberSnapshot: v.templateVersionNumber,
        commercialFingerprint: v.commercialFingerprint,
        commercialChangedSinceIssue: v.commercialFingerprint !== currentFingerprint,
        commercialSnapshot: snapObj.commercialSnapshot ?? snapshot,
        clauses: parseStoredClauses(snapObj.clauses),
        contentHash: v.contentHash,
        document: v.document,
        issuedByName: v.issuedByPerson.name,
        issuedAt: v.issuedAt.toISOString(),
        sentAt: v.sentDeclaredAt?.toISOString() ?? null,
        sentByName: v.sentDeclaredByAccount?.person.name ?? null,
        sentNote: v.sentDeclaredChannel,
      };
    }),
  };
}

export async function listContractTemplates(tx: Tx, session: Session, requestedOrgId?: string) {
  const isAdmin = canManageContractTemplates(session.identity);
  if (!isAdmin && !canAct(session.identity, session.teamId, 'commercial.read')) throw forbidden();
  let orgId = await resolveAdminOrgId(tx, session);
  const organizations = isAdmin
    ? await tx.organization.findMany({
        where: { participates: true },
        select: { id: true, name: true, tradeName: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      })
    : [];
  if (isAdmin && requestedOrgId && organizations.some(o => o.id === requestedOrgId)) {
    orgId = requestedOrgId;
  }
  const items = await listOrgTemplatesInternal(tx, orgId, isAdmin);
  return {
    organizationId: orgId,
    organizations: organizations.map(o => ({
      id: o.id,
      name: o.tradeName ? `${o.name} (${o.tradeName})` : o.name,
    })),
    canManage: isAdmin,
    topics: CONTRACT_TOPICS.map(([key, label]) => ({ key, label })),
    library: CONTRACT_CLAUSE_LIBRARY,
    items,
  };
}

export async function getContractTemplateDetail(tx: Tx, session: Session, templateId: string) {
  if (!canManageContractTemplates(session.identity)) throw forbidden();
  const row = await tx.contractTemplate.findFirst({
    where: { id: templateId, organization: { participates: true } },
    include: {
      versions: {
        orderBy: { version: 'desc' },
        include: { createdByPerson: { select: { name: true } } },
      },
    },
  });
  if (!row) return null;
  const latest = row.versions[0] ?? null;
  return {
    id: row.id,
    organizationId: row.organizationId,
    slug: row.slug,
    name: row.name,
    eventKind: row.eventKind,
    hint: row.hint,
    active: row.active,
    revision: row.revision,
    currentVersionId: latest?.id ?? null,
    versionNumber: latest?.version ?? row.currentVersion,
    clauses: latest ? parseStoredClauses(latest.clauses) : [],
    versions: row.versions.map(v => ({
      id: v.id,
      versionNumber: v.version,
      clauseCount: parseStoredClauses(v.clauses).length,
      createdByName: v.createdByPerson.name,
      createdAt: v.createdAt.toISOString(),
    })),
  };
}

// ============================================================================
// Mutações de Rascunho e Emissão Imutável de Contratos R4
// ============================================================================

export async function initDealContractDraft(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'contract.draft.init' }>,
) {
  const deal = await loadDealForContract(tx, cmd.dealId);
  if (!deal) throw missing();
  if (!canManageContractForDeal(session.identity, session.teamId, toAuthDeal(deal))) throw forbidden();

  const snapshot = buildCommercialSnapshot(deal);
  const fingerprint = computeCommercialFingerprint(snapshot);

  if (deal.contractDraft && !cmd.templateId) {
    return { id: deal.contractDraft.id, revision: deal.contractDraft.revision };
  }

  let selectedTemplate = cmd.templateId
    ? await tx.contractTemplate.findFirst({
        where: { id: cmd.templateId, organizationId: deal.team.organizationId, active: true },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
      })
    : null;
  if (cmd.templateId && !selectedTemplate) {
    throw new Problem(404, 'Modelo de contrato indisponível neste ambiente.');
  }
  if (!selectedTemplate) {
    const suggestedKind = suggestEventKind(deal.shows);
    selectedTemplate =
      (await tx.contractTemplate.findFirst({
        where: { organizationId: deal.team.organizationId, active: true, eventKind: suggestedKind },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
      })) ??
      (await tx.contractTemplate.findFirst({
        where: { organizationId: deal.team.organizationId, active: true },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
        orderBy: [{ name: 'asc' }],
      }));
  }

  const latestVersion = selectedTemplate?.versions[0] ?? null;
  const fallbackKind = suggestEventKind(deal.shows);
  const baseClauses = latestVersion
    ? parseStoredClauses(latestVersion.clauses)
    : DEFAULT_CONTRACT_TEMPLATES.find(t => t.eventKind === fallbackKind)?.clauses ??
      DEFAULT_CONTRACT_TEMPLATES[0].clauses;
  const enriched = enrichClausesWithShowConditions(baseClauses, snapshot.shows);
  const templateNameSnapshot = selectedTemplate?.name ?? EVENT_KIND_META[fallbackKind].name;
  const templateVersionNumber = latestVersion?.version ?? 1;
  const eventKind = selectedTemplate?.eventKind ?? fallbackKind;

  if (deal.contractDraft) {
    const updated = await tx.dealContractDraft.update({
      where: { id: deal.contractDraft.id },
      data: {
        templateId: selectedTemplate?.id ?? null,
        templateVersionId: latestVersion?.id ?? null,
        templateNameSnapshot,
        templateVersionNumber,
        eventKind,
        commercialFingerprint: fingerprint,
        commercialSnapshot: snapshot as unknown as Prisma.InputJsonValue,
        clauses: enriched as unknown as Prisma.InputJsonValue,
        revision: { increment: 1 },
        updatedByAccountId: session.accountId,
        updatedByPersonId: session.identity.personId,
      },
      select: { id: true, revision: true },
    });
    await auditLog(tx, session, {
      teamId: deal.teamId,
      action: 'contract.draft.init',
      entity: 'contract-draft',
      entityId: updated.id,
      label: templateNameSnapshot,
      after: { dealId: deal.id, templateId: selectedTemplate?.id ?? null, revision: updated.revision },
    });
    return updated;
  }

  const created = await tx.dealContractDraft.create({
    data: {
      dealId: deal.id,
      templateId: selectedTemplate?.id ?? null,
      templateVersionId: latestVersion?.id ?? null,
      templateNameSnapshot,
      templateVersionNumber,
      eventKind,
      commercialFingerprint: fingerprint,
      commercialSnapshot: snapshot as unknown as Prisma.InputJsonValue,
      clauses: enriched as unknown as Prisma.InputJsonValue,
      updatedByAccountId: session.accountId,
      updatedByPersonId: session.identity.personId,
    },
    select: { id: true, revision: true },
  });
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: 'contract.draft.init',
    entity: 'contract-draft',
    entityId: created.id,
    label: templateNameSnapshot,
    after: { dealId: deal.id, templateId: selectedTemplate?.id ?? null },
  });
  return created;
}

export async function saveDealContractDraft(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'contract.draft.save' }>,
) {
  const deal = await loadDealForContract(tx, cmd.dealId);
  if (!deal) throw missing();
  if (!canManageContractForDeal(session.identity, session.teamId, toAuthDeal(deal))) throw forbidden();
  if (!deal.contractDraft) {
    throw new Problem(404, 'Inicie o rascunho contratual antes de salvar alterações.');
  }
  if (deal.contractDraft.revision !== cmd.revision) throw changed();

  let nextTemplateId = deal.contractDraft.templateId;
  let nextTemplateVersionId = deal.contractDraft.templateVersionId;
  let nextTemplateName = deal.contractDraft.templateNameSnapshot;
  let nextTemplateVerNum = deal.contractDraft.templateVersionNumber;
  let nextEventKind = deal.contractDraft.eventKind;
  let clausesToSave = sanitizeIncomingClauses(cmd.clauses);

  const currentSnapshot = buildCommercialSnapshot(deal);
  const currentFingerprint = computeCommercialFingerprint(currentSnapshot);

  if (cmd.templateId !== undefined && cmd.templateId !== deal.contractDraft.templateId) {
    if (cmd.templateId === null) {
      nextTemplateId = null;
      nextTemplateVersionId = null;
    } else {
      const tpl = await tx.contractTemplate.findFirst({
        where: { id: cmd.templateId, organizationId: deal.team.organizationId, active: true },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
      });
      if (!tpl) throw new Problem(404, 'Modelo de contrato indisponível.');
      nextTemplateId = tpl.id;
      nextTemplateVersionId = tpl.versions[0]?.id ?? null;
      nextTemplateName = tpl.name;
      nextTemplateVerNum = tpl.versions[0]?.version ?? tpl.currentVersion;
      nextEventKind = tpl.eventKind;
      if (cmd.applyTemplateClauses && tpl.versions[0]) {
        clausesToSave = enrichClausesWithShowConditions(
          parseStoredClauses(tpl.versions[0].clauses),
          currentSnapshot.shows,
        );
      }
    }
  } else if (cmd.templateVersionId !== undefined && cmd.templateVersionId !== deal.contractDraft.templateVersionId) {
    if (cmd.templateVersionId && nextTemplateId) {
      const ver = await tx.contractTemplateVersion.findFirst({
        where: { id: cmd.templateVersionId, templateId: nextTemplateId },
      });
      if (!ver) throw new Problem(404, 'Versão do modelo indisponível.');
      nextTemplateVersionId = ver.id;
      nextTemplateName = ver.nameSnapshot;
      nextTemplateVerNum = ver.version;
      nextEventKind = ver.eventKind;
      if (cmd.applyTemplateClauses) {
        clausesToSave = enrichClausesWithShowConditions(parseStoredClauses(ver.clauses), currentSnapshot.shows);
      }
    }
  }

  const nextFingerprint = cmd.syncCommercial ? currentFingerprint : deal.contractDraft.commercialFingerprint;
  const nextSnapshot = cmd.syncCommercial
    ? (currentSnapshot as unknown as Prisma.InputJsonValue)
    : (deal.contractDraft.commercialSnapshot as Prisma.InputJsonValue);

  const updated = await tx.dealContractDraft.update({
    where: { id: deal.contractDraft.id },
    data: {
      templateId: nextTemplateId,
      templateVersionId: nextTemplateVersionId,
      templateNameSnapshot: nextTemplateName,
      templateVersionNumber: nextTemplateVerNum,
      eventKind: nextEventKind,
      commercialFingerprint: nextFingerprint,
      commercialSnapshot: nextSnapshot,
      clauses: clausesToSave as unknown as Prisma.InputJsonValue,
      revision: { increment: 1 },
      updatedByAccountId: session.accountId,
      updatedByPersonId: session.identity.personId,
    },
    select: { id: true, revision: true },
  });

  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: 'contract.draft.save',
    entity: 'contract-draft',
    entityId: updated.id,
    label: deal.client.name,
    after: {
      dealId: deal.id,
      clauseCount: clausesToSave.length,
      syncedCommercial: Boolean(cmd.syncCommercial),
      revision: updated.revision,
    },
  });

  return updated;
}

export async function issueContractDocumentVersion(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'contract.version.issue' }>,
) {
  const deal = await loadDealForContract(tx, cmd.dealId);
  if (!deal) throw missing();
  if (!canManageContractForDeal(session.identity, session.teamId, toAuthDeal(deal))) throw forbidden();
  if (!deal.contractDraft) {
    throw new Problem(422, 'Prepare o rascunho do contrato antes de emitir uma versão.');
  }
  if (deal.contractDraft.revision !== cmd.revision) throw changed();

  if (cmd.requestId) {
    const existingByReq = await tx.contractDocumentVersion.findUnique({
      where: { requestId: cmd.requestId },
      select: { id: true, dealId: true, version: true, documentId: true },
    });
    if (existingByReq) {
      if (existingByReq.dealId !== deal.id) throw forbidden();
      return { id: existingByReq.id, versionNumber: existingByReq.version, documentId: existingByReq.documentId, deduplicated: true };
    }
  }

  if (!deal.client.name.trim()) {
    throw new Problem(422, 'Preencha o nome do contratante na Ficha Comercial antes de emitir o contrato.');
  }

  const snapshot = buildCommercialSnapshot(deal);
  const currentFingerprint = computeCommercialFingerprint(snapshot);

  if (deal.contractDraft.commercialFingerprint !== currentFingerprint) {
    throw new Problem(
      409,
      'Os dados comerciais foram alterados desde a preparação do rascunho. Atualize o rascunho para conferir o novo quadro antes de emitir.',
    );
  }

  const clauses = sanitizeIncomingClauses(parseStoredClauses(deal.contractDraft.clauses));
  const contentHash = sha256Hex(
    JSON.stringify({
      commercialFingerprint: currentFingerprint,
      clauses,
    }),
  );

  const latest = deal.contractVersions[0] ?? null;
  if (latest && latest.contentHash === contentHash) {
    return {
      id: latest.id,
      versionNumber: latest.version,
      documentId: latest.documentId,
      deduplicated: true,
    };
  }

  const versionNumber = (latest?.version ?? 0) + 1;
  const issuedAt = new Date();
  const pdfBytes = buildContractPdf(snapshot, clauses, {
    versionNumber,
    templateName: deal.contractDraft.templateNameSnapshot,
    templateVersionNumber: deal.contractDraft.templateVersionNumber,
    issuedAtIso: issuedAt.toISOString(),
  });

  const slugName = slugify(snapshot.shows[0]?.title || deal.client.name);
  const stored = await savePrivateFile({
    originalName: `minuta-contrato-${slugName}-v${versionNumber}.pdf`,
    mimeType: 'application/pdf',
    bytes: pdfBytes,
  });

  try {
    const priorDoc = await tx.privateDocument.findFirst({
      where: { dealId: deal.id, kind: 'CONTRACT_DRAFT_PDF' },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const doc = await tx.privateDocument.create({
      data: {
        dealId: deal.id,
        ownerTeamId: deal.teamId,
        kind: 'CONTRACT_DRAFT_PDF',
        version: (priorDoc?.version ?? 0) + 1,
        originalName: stored.originalName,
        mimeType: stored.mimeType,
        byteSize: stored.byteSize,
        sha256: stored.sha256,
        storageKey: stored.storageKey,
        uploadedByAccountId: session.accountId,
        uploadedByPersonId: session.identity.personId,
      },
      select: { id: true, sha256: true, byteSize: true, originalName: true },
    });

    // REGRA INVIOLÁVEL (D01-CON-01): emitir versão/PDF NUNCA confirma Show nem cria CommercialEvidence.
    const createdVersion = await tx.contractDocumentVersion.create({
      data: {
        dealId: deal.id,
        version: versionNumber,
        requestId: cmd.requestId ?? randomUUID(),
        templateId: deal.contractDraft.templateId,
        templateVersionId: deal.contractDraft.templateVersionId,
        templateNameSnapshot: deal.contractDraft.templateNameSnapshot,
        templateVersionNumber: deal.contractDraft.templateVersionNumber,
        eventKind: deal.contractDraft.eventKind,
        commercialFingerprint: currentFingerprint,
        snapshot: { commercialSnapshot: snapshot, clauses } as unknown as Prisma.InputJsonValue,
        contentHash,
        documentId: doc.id,
        issuedByAccountId: session.accountId,
        issuedByPersonId: session.identity.personId,
        issuedAt,
      },
      select: { id: true, version: true, documentId: true },
    });

    await auditLog(tx, session, {
      teamId: deal.teamId,
      action: 'contract.version.issue',
      entity: 'contract-version',
      entityId: createdVersion.id,
      label: `${deal.client.name} · v${versionNumber}`,
      after: {
        dealId: deal.id,
        versionNumber,
        documentId: doc.id,
        sha256: doc.sha256,
        byteSize: doc.byteSize,
      },
    });

    return {
      id: createdVersion.id,
      versionNumber: createdVersion.version,
      documentId: createdVersion.documentId,
      sha256: doc.sha256,
      deduplicated: false,
    };
  } catch (error) {
    await removePrivateFile(stored.storageKey);
    throw error;
  }
}

export async function markContractVersionSent(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'contract.version.markSent' }>,
) {
  const deal = await loadDealForContract(tx, cmd.dealId);
  if (!deal) throw missing();
  if (!canManageContractForDeal(session.identity, session.teamId, toAuthDeal(deal))) throw forbidden();

  const version = deal.contractVersions.find(v => v.id === cmd.versionId);
  if (!version) throw new Problem(404, 'Versão emitida indisponível para este acordo.');

  // Envio manual é meramente informativo e NUNCA confirma o Show!
  await tx.contractDocumentVersion.update({
    where: { id: version.id },
    data: {
      sentDeclaredAt: new Date(),
      sentDeclaredByAccountId: session.accountId,
      sentDeclaredChannel: (cmd.note ?? 'Envio manual registrado').slice(0, 80),
    },
  });

  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: 'contract.version.markSent',
    entity: 'contract-version',
    entityId: version.id,
    label: `${deal.client.name} · v${version.version}`,
    after: { dealId: deal.id, versionNumber: version.version, note: cmd.note ?? null },
  });

  return { id: version.id, versionNumber: version.version };
}

// ============================================================================
// Biblioteca de Modelos de Contrato (estritamente ADMIN Nine — D01-CON-01 V57–59)
// ============================================================================

async function ensureUniqueTemplateName(
  tx: Tx,
  organizationId: string,
  name: string,
  excludeTemplateId?: string,
) {
  const existing = await tx.contractTemplate.findMany({
    where: {
      organizationId,
      ...(excludeTemplateId ? { id: { not: excludeTemplateId } } : {}),
    },
    select: { id: true, name: true },
  });
  const norm = normalizeClauseKey(name);
  if (existing.some(t => normalizeClauseKey(t.name) === norm)) {
    throw new Problem(409, 'Já existe um modelo de contrato com esse nome nesta organização.');
  }
}

async function generateUniqueSlug(tx: Tx, organizationId: string, name: string): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  for (let i = 1; i <= 50; i++) {
    const clash = await tx.contractTemplate.findUnique({
      where: { organizationId_slug: { organizationId, slug: candidate } },
      select: { id: true },
    });
    if (!clash) return candidate;
    candidate = `${base.slice(0, 56)}-${i + 1}`;
  }
  return `${base.slice(0, 48)}-${Date.now().toString(36)}`;
}

export async function createContractTemplate(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'contract.template.create' }>,
) {
  if (!canManageContractTemplates(session.identity)) throw forbidden();
  let organizationId = await resolveAdminOrgId(tx, session);
  if (cmd.organizationId) {
    const chosenOrg = await tx.organization.findFirst({
      where: { id: cmd.organizationId, participates: true },
      select: { id: true },
    });
    if (!chosenOrg) throw new Problem(404, 'Organização selecionada indisponível.');
    organizationId = chosenOrg.id;
  }
  const cleanName = cmd.name.slice(0, 120);
  const clauses = sanitizeIncomingClauses(cmd.clauses);
  await ensureUniqueTemplateName(tx, organizationId, cleanName);
  const slug = await generateUniqueSlug(tx, organizationId, cleanName);

  const created = await tx.contractTemplate.create({
    data: {
      organizationId,
      slug,
      name: cleanName,
      eventKind: cmd.eventKind,
      hint: (cmd.hint ?? EVENT_KIND_META[cmd.eventKind].hint).slice(0, 240),
      active: true,
      currentVersion: 1,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, revision: true },
  });

  const version = await tx.contractTemplateVersion.create({
    data: {
      templateId: created.id,
      version: 1,
      nameSnapshot: cleanName,
      eventKind: cmd.eventKind,
      clauses: clauses as unknown as Prisma.InputJsonValue,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, version: true },
  });

  await auditLog(tx, session, {
    action: 'contract.template.create',
    entity: 'contract-template',
    entityId: created.id,
    label: cleanName,
    after: { eventKind: cmd.eventKind, versionNumber: 1, clauseCount: clauses.length },
  });

  return { id: created.id, versionId: version.id, versionNumber: version.version, revision: created.revision };
}

export async function updateContractTemplate(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'contract.template.update' }>,
) {
  if (!canManageContractTemplates(session.identity)) throw forbidden();
  const tpl = await tx.contractTemplate.findFirst({
    where: { id: cmd.templateId, organization: { participates: true } },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  });
  if (!tpl) throw missing();
  if (tpl.revision !== cmd.revision) throw changed();

  const cleanName = cmd.name.slice(0, 120);
  const clauses = sanitizeIncomingClauses(cmd.clauses);
  await ensureUniqueTemplateName(tx, tpl.organizationId, cleanName, tpl.id);

  // Versões de modelo são imutáveis: toda edição cria nova versão (vN+1) sem alterar rascunhos/PDFs antigos!
  const nextVersionNumber = (tpl.versions[0]?.version ?? tpl.currentVersion) + 1;
  const newVersion = await tx.contractTemplateVersion.create({
    data: {
      templateId: tpl.id,
      version: nextVersionNumber,
      nameSnapshot: cleanName,
      eventKind: cmd.eventKind,
      clauses: clauses as unknown as Prisma.InputJsonValue,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, version: true },
  });

  const updated = await tx.contractTemplate.update({
    where: { id: tpl.id },
    data: {
      name: cleanName,
      eventKind: cmd.eventKind,
      hint: cmd.hint ? cmd.hint.slice(0, 240) : tpl.hint,
      currentVersion: nextVersionNumber,
      revision: { increment: 1 },
    },
    select: { id: true, revision: true },
  });

  await auditLog(tx, session, {
    action: 'contract.template.update',
    entity: 'contract-template',
    entityId: tpl.id,
    label: cleanName,
    before: { name: tpl.name, eventKind: tpl.eventKind, versionNumber: tpl.currentVersion },
    after: { name: cleanName, eventKind: cmd.eventKind, versionNumber: nextVersionNumber, clauseCount: clauses.length },
  });

  return { id: updated.id, versionId: newVersion.id, versionNumber: newVersion.version, revision: updated.revision };
}

export async function duplicateContractTemplate(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'contract.template.duplicate' }>,
) {
  if (!canManageContractTemplates(session.identity)) throw forbidden();
  const source = await tx.contractTemplate.findFirst({
    where: { id: cmd.templateId, organization: { participates: true } },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  });
  if (!source || !source.versions[0]) throw missing();

  let candidateName = (cmd.name ?? `${source.name} (cópia)`).slice(0, 120);
  if (!cmd.name) {
    const existingNames = new Set(
      (
        await tx.contractTemplate.findMany({
          where: { organizationId: source.organizationId },
          select: { name: true },
        })
      ).map(t => normalizeClauseKey(t.name)),
    );
    let suffix = 2;
    while (existingNames.has(normalizeClauseKey(candidateName))) {
      candidateName = `${source.name} (cópia ${suffix++})`.slice(0, 120);
    }
  } else {
    await ensureUniqueTemplateName(tx, source.organizationId, candidateName);
  }

  const slug = await generateUniqueSlug(tx, source.organizationId, candidateName);
  const clauses = parseStoredClauses(source.versions[0].clauses);

  const created = await tx.contractTemplate.create({
    data: {
      organizationId: source.organizationId,
      slug,
      name: candidateName,
      eventKind: source.eventKind,
      hint: source.hint,
      active: true,
      currentVersion: 1,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, revision: true },
  });
  const version = await tx.contractTemplateVersion.create({
    data: {
      templateId: created.id,
      version: 1,
      nameSnapshot: candidateName,
      eventKind: source.eventKind,
      clauses: clauses as unknown as Prisma.InputJsonValue,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, version: true },
  });

  await auditLog(tx, session, {
    action: 'contract.template.duplicate',
    entity: 'contract-template',
    entityId: created.id,
    label: candidateName,
    after: { sourceTemplateId: source.id, versionNumber: 1 },
  });

  return { id: created.id, name: candidateName, versionId: version.id, versionNumber: version.version, revision: created.revision };
}

export async function saveDraftAsContractTemplate(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'contract.template.saveFromDraft' }>,
) {
  if (!canManageContractTemplates(session.identity)) throw forbidden();
  const deal = await loadDealForContract(tx, cmd.dealId);
  if (!deal || !deal.contractDraft) {
    throw new Problem(404, 'Rascunho contratual indisponível para salvar como modelo.');
  }

  // R4: copia SOMENTE textos das cláusulas do rascunho; NUNCA copia dados estruturados do cliente/artista/show/valores.
  const cleanName = cmd.name.slice(0, 120);
  const clauses = sanitizeIncomingClauses(parseStoredClauses(deal.contractDraft.clauses));
  const organizationId = deal.team.organizationId;
  await ensureUniqueTemplateName(tx, organizationId, cleanName);
  const slug = await generateUniqueSlug(tx, organizationId, cleanName);

  const created = await tx.contractTemplate.create({
    data: {
      organizationId,
      slug,
      name: cleanName,
      eventKind: cmd.eventKind,
      hint: (cmd.hint ?? EVENT_KIND_META[cmd.eventKind].hint).slice(0, 240),
      active: true,
      currentVersion: 1,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, revision: true },
  });

  const version = await tx.contractTemplateVersion.create({
    data: {
      templateId: created.id,
      version: 1,
      nameSnapshot: cleanName,
      eventKind: cmd.eventKind,
      clauses: clauses as unknown as Prisma.InputJsonValue,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, version: true },
  });

  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: 'contract.template.saveFromDraft',
    entity: 'contract-template',
    entityId: created.id,
    label: cleanName,
    after: {
      sourceDealId: deal.id,
      eventKind: cmd.eventKind,
      clauseCount: clauses.length,
      versionNumber: 1,
    },
  });

  return { id: created.id, name: cleanName, versionId: version.id, versionNumber: version.version, revision: created.revision };
}

export async function archiveContractTemplate(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'contract.template.archive' }>,
) {
  if (!canManageContractTemplates(session.identity)) throw forbidden();
  const tpl = await tx.contractTemplate.findFirst({
    where: { id: cmd.templateId, organization: { participates: true } },
    select: { id: true, name: true, active: true, revision: true },
  });
  if (!tpl) throw missing();
  if (tpl.revision !== cmd.revision) throw changed();

  if (tpl.active === cmd.active) return { id: tpl.id, active: tpl.active, revision: tpl.revision };
  const updated = await tx.contractTemplate.update({
    where: { id: tpl.id },
    data: { active: cmd.active, revision: { increment: 1 } },
    select: { id: true, active: true, revision: true },
  });

  await auditLog(tx, session, {
    action: 'contract.template.archive',
    entity: 'contract-template',
    entityId: tpl.id,
    label: tpl.name,
    before: { active: tpl.active },
    after: { active: updated.active },
  });

  return updated;
}

export type { ContractEventKind };
