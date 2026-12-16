import { actorFrom, changePrice, close, LabError, pay, preview, read } from '../../../lib/domain.ts';
import { attach, documentKind, documentPreview, html, issue, objectFor } from '../../../lib/documents.ts';
import { privateEnvironmentReady } from '../../../lib/private-env.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', Vary: 'X-Lab-Actor' };

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers });
}

function text(value: unknown, length = 130): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > length) {
    throw new LabError(422, 'entrada_invalida');
  }
  return value;
}

function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new LabError(422, 'entrada_invalida');
  return value;
}

function errorResponse(error: unknown) {
  if (error instanceof LabError) return json({ error: error.code }, error.status);
  if (error instanceof SyntaxError) return json({ error: 'entrada_invalida' }, 400);
  // Do not record SQL, Prisma messages, URLs, request bodies or identity.
  console.error(JSON.stringify({ event: 'lab_request_failed', type: 'unexpected' }));
  return json({ error: 'falha_interna' }, 500);
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const view = params.get('view') ?? 'detail';
    if (view === 'health') {
      return json({ ready: privateEnvironmentReady(), release: process.env.NEXT_PUBLIC_LAB_RELEASE ?? 'r1' },
        privateEnvironmentReady() ? 200 : 503);
    }
    if (!privateEnvironmentReady()) throw new LabError(503, 'ambiente_privado_ausente');
    const actor = actorFrom(request.headers.get('X-Lab-Actor'));
    const id = params.get('id') ?? undefined;
    if (view === 'object') {
      const version = Number(params.get('version'));
      if (!id || !Number.isSafeInteger(version) || version < 1) throw new LabError(422, 'entrada_invalida');
      const data = await objectFor(actor, id, text(params.get('kind'), 20), version);
      return new Response(new Uint8Array(data), { headers: { ...headers, 'Content-Type': 'application/pdf' } });
    }
    if (view !== 'detail' && view !== 'list' && view !== 'report' && view !== 'export' && view !== 'm26') {
      throw new LabError(404, 'rota_inexistente');
    }
    const result = await read(actor, view, {
      id, team: params.get('team') ?? undefined, state: params.get('state') ?? undefined,
      after: params.get('after') ?? undefined,
    });
    if (view === 'export' && Array.isArray(result)) {
      const rows = result.filter(row => 'label' in row).map(row =>
        [row.id, row.label, row.team, row.state, row.priceCents]
          .map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(','),
      );
      return new Response(['id,show,equipe,estado,centavos', ...rows].join('\r\n'), {
        headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8' },
      });
    }
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    if (!privateEnvironmentReady()) throw new LabError(503, 'ambiente_privado_ausente');
    const actor = actorFrom(request.headers.get('X-Lab-Actor'));
    const body = await request.json();
    if (!body || typeof body !== 'object') throw new LabError(422, 'entrada_invalida');
    const showId = text(body.showId, 40);
    switch (body.action) {
      case 'preview':
      case 'change': {
        if (body.scope !== 'local' && body.scope !== 'bundle') throw new LabError(422, 'entrada_invalida');
        const change = { showId, scope: body.scope as 'local' | 'bundle', cents: number(body.cents), revise: body.revise === true };
        return json(body.action === 'preview' ? await preview(actor, change) :
          await changePrice(actor, change, text(body.token, 100)));
      }
      case 'pay':
        return json(await pay(actor, {
          showId, obligationId: text(body.obligationId, 40), intent: text(body.intent, 50),
          cents: number(body.cents), recipientId: body.recipientId == null ? null : text(body.recipientId, 30),
          freeName: body.freeName == null ? null : text(body.freeName, 80),
        }));
      case 'close':
        return json(await close(actor, showId, number(body.revision)));
      case 'document-preview':
      case 'document-issue': {
        const kind = documentKind(text(body.kind, 20));
        const draft = { title: text(body.title), note: text(body.note) };
        if (body.action === 'document-preview') {
          const data = await documentPreview(actor, showId, kind, draft);
          return json({ revision: data.revision, html: html(data.content) });
        }
        const { version, hash, bytes } = await issue(actor, showId, kind, draft, number(body.revision));
        return json({ version, hash, bytes }, 201);
      }
      case 'document-attach': {
        const data = Buffer.from(text(body.base64, 1_333_336), 'base64');
        const { version, hash, bytes } = await attach(actor, showId, number(body.revision), data);
        return json({ version, hash, bytes }, 201);
      }
      default:
        throw new LabError(422, 'entrada_invalida');
    }
  } catch (error) {
    return errorResponse(error);
  }
}
