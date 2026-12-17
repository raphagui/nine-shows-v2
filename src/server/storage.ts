import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { Problem } from './problems';

const MAX_BYTES = 10 * 1024 * 1024; // 10 MiB

const ALLOWED_MIMES: Record<string, readonly string[]> = {
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
};

export function storageRoot(): string {
  const configured = process.env.E7_STORAGE_DIR?.trim();
  const root = configured ? resolve(configured) : resolve(process.cwd(), '.private-storage');
  return root;
}

function safePath(storageKey: string): string {
  if (!/^[a-f0-9]{2}\/[a-f0-9-]{36}\.[a-z0-9]+$/.test(storageKey)) {
    throw new Problem(400, 'Chave de documento inválida.');
  }
  const root = storageRoot();
  const full = resolve(root, storageKey);
  if (!full.startsWith(root + sep)) {
    throw new Problem(400, 'Caminho de documento inválido.');
  }
  return full;
}

function matchesMagic(mimeType: string, bytes: Buffer): boolean {
  if (bytes.length < 4) return false;
  if (mimeType === 'application/pdf') return bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  if (mimeType === 'image/png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\r\n\t\\/"<>|:*?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return cleaned || 'documento';
}

export async function savePrivateFile(input: {
  originalName: string;
  mimeType: string;
  bytes: Buffer;
}) {
  const originalName = sanitizeFilename(input.originalName);
  const mimeType = input.mimeType.split(';')[0].trim().toLowerCase();
  const allowedExts = ALLOWED_MIMES[mimeType];
  if (!allowedExts) {
    throw new Problem(415, 'Envie um arquivo PDF, PNG, JPEG ou WebP.');
  }
  if (input.bytes.length === 0) {
    throw new Problem(422, 'O arquivo enviado está vazio.');
  }
  if (input.bytes.length > MAX_BYTES) {
    throw new Problem(413, 'O arquivo excede o limite de 10 MB.');
  }
  const ext = extname(originalName).toLowerCase();
  const safeExt = allowedExts.includes(ext) ? ext : allowedExts[0];
  if (!matchesMagic(mimeType, input.bytes)) {
    throw new Problem(422, 'O conteúdo do arquivo não corresponde ao formato declarado.');
  }
  const sha256 = createHash('sha256').update(input.bytes).digest('hex');
  const fileId = randomUUID();
  const shard = sha256.slice(0, 2);
  const storageKey = `${shard}/${fileId}${safeExt}`;
  const full = safePath(storageKey);
  await mkdir(join(storageRoot(), shard), { recursive: true, mode: 0o700 });
  await writeFile(full, input.bytes, { flag: 'wx', mode: 0o600 });
  return {
    originalName,
    mimeType,
    byteSize: input.bytes.length,
    sha256,
    storageKey,
  };
}

export async function removePrivateFile(storageKey: string) {
  try {
    await unlink(safePath(storageKey));
  } catch {
    // Cleanup best-effort if DB transaction rolls back.
  }
}

export async function readPrivateFile(storageKey: string): Promise<Buffer> {
  const full = safePath(storageKey);
  try {
    return await readFile(full);
  } catch {
    throw new Problem(404, 'Arquivo privado indisponível no armazenamento.');
  }
}
