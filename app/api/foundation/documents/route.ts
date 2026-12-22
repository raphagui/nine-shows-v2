import { NextRequest, NextResponse } from 'next/server';
import { todaySaoPaulo } from '@/domain/commercial';
import { id } from '@/domain/input';
import {
  canEditShowFinanceHandoff,
  canEditShowProduction,
  canManageAgreementScope,
} from '@/domain/policy';
import { cookieName, readAs, requireSession } from '@/server/access';
import { withAuthority } from '@/server/authority';
import { participant } from '@/server/catalog';
import { listAuthorizedDocuments } from '@/server/documents';
import { forbidden, missing, Problem } from '@/server/problems';
import { resolveOperatingTeamId, toProductionAuthShow } from '@/server/production';
import { removePrivateFile, savePrivateFile } from '@/server/storage';

export const dynamic = 'force-dynamic';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get(cookieName)?.value;
    const sp = req.nextUrl.searchParams;
    const result = await readAs(token, (tx, session) =>
      listAuthorizedDocuments(tx, session, {
        q: sp.get('q') ?? undefined,
        kind: sp.get('kind') ?? undefined,
        artistId: sp.get('artistId') ?? undefined,
        showId: sp.get('showId') ?? undefined,
        dealId: sp.get('dealId') ?? undefined,
        from: sp.get('from') ?? undefined,
        to: sp.get('to') ?? undefined,
        page: sp.get('page') ? Number(sp.get('page')) : undefined,
        limit: sp.get('limit') ? Number(sp.get('limit')) : undefined,
      }),
    );
    return json(result, 200);
  } catch (error) {
    if (error instanceof Problem) return json({ message: error.message }, error.status);
    return json({ message: 'Documentos indisponíveis no momento.' }, 500);
  }
}

export async function POST(req: NextRequest) {
  let savedKey: string | null = null;
  try {
    const origin = process.env.E7_ORIGIN;
    if (!origin || req.headers.get('origin') !== origin || req.headers.get('sec-fetch-site') === 'cross-site') {
      throw new Problem(403, 'Recarregue a página e tente novamente.');
    }
    const token = req.cookies.get(cookieName)?.value;
    const form = await req.formData();
    const dealId = String(form.get('dealId') ?? '').trim();
    const showId = String(form.get('showId') ?? '').trim();
    const kind = String(form.get('kind') ?? '').trim();
    const contextRaw = form.get('context');
    const expectedContext = contextRaw === null || String(contextRaw) === '' ? null : String(contextRaw);
    const file = form.get('file');

    const isProductionProof = kind === 'PRODUCTION_PROOF';
    const isCommercialDoc = kind === 'CONTRACT_SIGNED' || kind === 'SIGNAL_PROOF';

    if (!isProductionProof && !isCommercialDoc) {
      throw new Problem(422, 'Informe um tipo de documento válido.');
    }
    if (isCommercialDoc && !id.safeParse(dealId).success) {
      throw new Problem(422, 'Informe o acordo e o tipo de documento válidos.');
    }
    if (isProductionProof && !id.safeParse(showId).success) {
      throw new Problem(422, 'Informe o show válido para anexar o comprovante.');
    }
    if (!(file instanceof File)) {
      throw new Problem(422, 'Selecione um arquivo para enviar.');
    }

    // Pré-validação de sessão e escopo antes de gravar bytes no armazenamento privado.
    await readAs(token, async (tx, session) => {
      if (expectedContext !== session.teamId) {
        throw new Problem(409, 'Seu ambiente mudou. Abra a ficha novamente antes de anexar o documento.');
      }
      if (isCommercialDoc) {
        const deal = await tx.deal.findFirst({
          where: { id: dealId, team: participant },
          include: { shows: { select: { id: true, artistId: true, artistTeamId: true } } },
        });
        if (!deal) throw missing();
        if (
          !canManageAgreementScope(session.identity, session.teamId, {
            teamId: deal.teamId,
            commercialOrigin: deal.commercialOrigin,
            ownerPersonId: deal.ownerPersonId,
            createdByPersonId: deal.createdByPersonId,
            shows: deal.shows,
          })
        ) {
          throw forbidden();
        }
      } else {
        const show = await tx.show.findFirst({
          where: { id: showId, deal: { team: participant } },
          include: {
            artist: { select: { personId: true } },
            deal: { select: { teamId: true } },
            productionDeliveries: { select: { teamId: true } },
          },
        });
        if (!show) throw missing();
        const authShow = toProductionAuthShow(show, todaySaoPaulo());
        const operatingTeamId = resolveOperatingTeamId(session, show);
        const hasDelivery = show.productionDeliveries.some(d => d.teamId === operatingTeamId);
        const allowed =
          canEditShowProduction(session.identity, session.teamId, authShow, hasDelivery) ||
          canEditShowFinanceHandoff(session.identity, session.teamId, authShow);
        if (!allowed) throw forbidden();
      }
    });

    const bytes = Buffer.from(await file.arrayBuffer());
    const stored = await savePrivateFile({
      originalName: file.name || 'documento',
      mimeType: file.type || 'application/octet-stream',
      bytes,
    });
    savedKey = stored.storageKey;

    const created = await withAuthority(async tx => {
      const session = await requireSession(tx, token);
      if (expectedContext !== session.teamId) {
        throw new Problem(409, 'Seu ambiente mudou. Abra a ficha novamente antes de anexar o documento.');
      }

      if (isCommercialDoc) {
        const deal = await tx.deal.findFirst({
          where: { id: dealId, team: participant },
          include: { shows: { select: { id: true, artistId: true, artistTeamId: true } } },
        });
        if (!deal) throw missing();
        if (
          !canManageAgreementScope(session.identity, session.teamId, {
            teamId: deal.teamId,
            commercialOrigin: deal.commercialOrigin,
            ownerPersonId: deal.ownerPersonId,
            createdByPersonId: deal.createdByPersonId,
            shows: deal.shows,
          })
        ) {
          throw forbidden();
        }
        const prior = await tx.privateDocument.findFirst({
          where: { dealId: deal.id, kind },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        const version = (prior?.version ?? 0) + 1;
        const doc = await tx.privateDocument.create({
          data: {
            dealId: deal.id,
            ownerTeamId: deal.teamId,
            kind,
            version,
            originalName: stored.originalName,
            mimeType: stored.mimeType,
            byteSize: stored.byteSize,
            sha256: stored.sha256,
            storageKey: stored.storageKey,
            uploadedByAccountId: session.accountId,
            uploadedByPersonId: session.identity.personId,
          },
          select: {
            id: true,
            kind: true,
            version: true,
            originalName: true,
            mimeType: true,
            byteSize: true,
            sha256: true,
          },
        });
        await tx.auditEvent.create({
          data: {
            teamId: deal.teamId,
            actorId: session.accountId,
            action: 'document.upload',
            entity: 'document',
            entityId: doc.id,
            after: {
              label: doc.originalName,
              dealId: deal.id,
              kind: doc.kind,
              version: doc.version,
              sha256: doc.sha256,
              byteSize: doc.byteSize,
            },
          },
        });
        return doc;
      }

      // PRODUCTION_PROOF
      const show = await tx.show.findFirst({
        where: { id: showId, deal: { team: participant } },
        include: {
          artist: { select: { personId: true } },
          deal: { select: { teamId: true } },
          productionDeliveries: { select: { teamId: true } },
        },
      });
      if (!show) throw missing();
      const authShow = toProductionAuthShow(show, todaySaoPaulo());
      const operatingTeamId = resolveOperatingTeamId(session, show);
      const hasDelivery = show.productionDeliveries.some(d => d.teamId === operatingTeamId);
      const allowed =
        canEditShowProduction(session.identity, session.teamId, authShow, hasDelivery) ||
        canEditShowFinanceHandoff(session.identity, session.teamId, authShow);
      if (!allowed) throw forbidden();

      const prior = await tx.privateDocument.findFirst({
        where: { showId: show.id, kind: 'PRODUCTION_PROOF' },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const version = (prior?.version ?? 0) + 1;
      const doc = await tx.privateDocument.create({
        data: {
          dealId: show.dealId,
          showId: show.id,
          ownerTeamId: operatingTeamId,
          kind: 'PRODUCTION_PROOF',
          version,
          originalName: stored.originalName,
          mimeType: stored.mimeType,
          byteSize: stored.byteSize,
          sha256: stored.sha256,
          storageKey: stored.storageKey,
          uploadedByAccountId: session.accountId,
          uploadedByPersonId: session.identity.personId,
        },
        select: {
          id: true,
          kind: true,
          version: true,
          originalName: true,
          mimeType: true,
          byteSize: true,
          sha256: true,
        },
      });
      await tx.auditEvent.create({
        data: {
          teamId: operatingTeamId,
          actorId: session.accountId,
          action: 'document.upload',
          entity: 'document',
          entityId: doc.id,
          after: {
            label: doc.originalName,
            showId: show.id,
            ownerTeamId: operatingTeamId,
            kind: doc.kind,
            version: doc.version,
            sha256: doc.sha256,
            byteSize: doc.byteSize,
          },
        },
      });
      return doc;
    });

    savedKey = null;
    return json(created, 201);
  } catch (error) {
    if (savedKey) await removePrivateFile(savedKey);
    if (error instanceof Problem) return json({ message: error.message }, error.status);
    console.error('E7.2: falha no envio de documento privado', error instanceof Error ? error.name : 'Erro desconhecido');
    return json({ message: 'Não foi possível salvar o documento no momento.' }, 500);
  }
}
