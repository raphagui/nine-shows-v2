import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(root, path === '/' ? 'index.html' : '.' + path);
    const relative = file.slice(root.length);
    const publicFile = file.startsWith(root) && (
      relative === 'index.html' || ['src', 'fixtures'].some(folder => relative.startsWith(folder + sep))
    );
    if (!publicFile || !types[extname(file)]) {
      response.writeHead(404).end('Arquivo indisponível.');
      return;
    }
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': 'no-store' });
    response.end(body);
  } catch {
    response.writeHead(404).end('Arquivo indisponível.');
  }
}).listen(Number(process.env.PORT ?? 4173), process.env.HOST ?? '127.0.0.1', function () {
  console.log('Nine Shows P01 em http://' + this.address().address + ':' + this.address().port);
});
