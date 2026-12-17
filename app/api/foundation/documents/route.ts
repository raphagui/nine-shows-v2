import { NextRequest, NextResponse } from 'next/server';
import { id } from '@/domain/input';
import { canManageAgreementScope } from '@/domain/policy';
import { cookieName, readAs, requireSession } from '@/server/access';
import { withAuthority } from '@/server/authority';
import { participant } from '@/server/catalog';
import { forbidden, missing, Problem } from '@/server/problems';
import { removePrivateFile, savePrivateFile } from '@/server/storage';

export const dynamic = 'force-dynamic';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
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
    const kind = String(form.get('kind') ?? '').trim();
    const contextRaw = form.get('context');
    const expectedContext = contextRaw === null || String(contextRaw) === '' ? null : String(contextRaw);
    const file = form.get('file');

    if (!id.safeParse(dealId).success || (kind !== 'CONTRACT_SIGNED' && kind !== 'SIGNAL_PROOF')) {
      throw new Problem(422, 'Informe o acordo e o tipo de documento válidos.');
    }
    if (!(file instanceof File)) {
      throw new Problem(422, 'Selecione um arquivo para enviar.');
    }

    // Pré-validação de sessão e escopo antes de gravar bytes no armazenamento privado.
    await readAs(token, async (tx, session) => {
      if (expectedContext !== session.teamId) {
        throw new Problem(409, 'Seu ambiente mudou. Abra a ficha novamente antes de anexar o documento.');
      }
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
    });

    savedKey = null;
    return json(created, 201);
  } catch (error) {
    if (savedKey) await removePrivateFile(savedKey);
    if (error instanceof Problem) return json({ message: error.message }, error.status);
    console.error('E7.1: falha no envio de documento privado', error instanceof Error ? error.name : 'Erro desconhecido');
    return json({ message: 'Não foi possível salvar o documento no momento.' }, 500);
  }
}
