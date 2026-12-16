import { createHash, timingSafeEqual } from 'node:crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function respond(body: string, status: number) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store, max-age=0',
    'Vary': 'Authorization',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Type': 'text/plain; charset=utf-8',
  });
  if (status === 401) headers.set('WWW-Authenticate', 'Basic realm="Nine V17-A", charset="UTF-8"');
  return new Response(body, { status, headers });
}

function digest(value: string) {
  return createHash('sha256').update(value).digest();
}

export function GET(request: Request) {
  const username = process.env.V17_HTTP_USER ?? '';
  const password = process.env.V17_HTTP_SECRET ?? '';
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(username) || !/^[a-f0-9]{64}$/.test(password)
      || /^(.)\1{63}$/.test(password)) {
    return respond('Prova indisponível.', 503);
  }
  const auth = request.headers.get('authorization') ?? '';
  const expected = Buffer.from(username + ':' + password, 'utf8').toString('base64');
  if (!/^Basic [A-Za-z0-9+/]+={0,2}$/i.test(auth) || auth.length > 160
      || !timingSafeEqual(digest(auth.slice(6)), digest(expected))) {
    return respond('Acesso restrito.', 401);
  }
  return respond('Acesso autorizado. Versão ' + process.env.V17_COMPILED_RELEASE + '.', 200);
}

export function HEAD(request: Request) {
  const response = GET(request);
  return new Response(null, { status: response.status, headers: response.headers });
}
