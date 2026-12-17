import { NextRequest, NextResponse } from 'next/server';
import { id } from '@/domain/input';
import { cookieName, readAs } from '@/server/access';
import { authorizeDocumentDownload } from '@/server/commercial';
import { missing, Problem } from '@/server/problems';
import { readPrivateFile } from '@/server/storage';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  try {
    const { id: docId } = await context.params;
    if (!id.safeParse(docId).success) throw missing();
    const token = req.cookies.get(cookieName)?.value;
    const authorized = await readAs(token, async (tx, session) => authorizeDocumentDownload(tx, session, docId));
    if (!authorized) throw missing();

    const bytes = await readPrivateFile(authorized.storageKey);
    const asciiName = authorized.originalName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': authorized.mimeType,
        'Content-Length': String(bytes.byteLength),
        'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(authorized.originalName)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Document-SHA256': authorized.sha256,
      },
    });
  } catch (error) {
    const status = error instanceof Problem ? error.status : 500;
    const message = error instanceof Problem ? error.message : 'Documento indisponível no momento.';
    return NextResponse.json({ message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
