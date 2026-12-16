import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import PDFDocument from 'pdfkit';
import { db } from './db.ts';
import { assertAccess, LabError, lockBundle, type Actor } from './domain.ts';

const execute = promisify(execFile);
const kinds = ['contract', 'statement'] as const;
type Kind = typeof kinds[number];
export type Draft = { title: string; note: string };
type Sheet = { heading: string; columns: string[]; rows: string[][] };
export type Content = { title: string; label: string; note: string; sheets: Sheet[] };
export const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
function runtimeDirectory() {
  const folder = process.env.LAB_RUNTIME_DIR;
  if (!folder) throw new LabError(503, 'diretorio_local_ausente');
  return resolve(folder);
}

export const storePath = (destination = false) =>
  join(runtimeDirectory(), destination ? 'restored-objects' : 'objects');

export function documentKind(value: string): Kind {
  const kind = kinds.find(item => item === value);
  if (!kind) throw new LabError(422, 'tipo_de_documento');
  return kind;
}

function draftText(value: string) {
  if (!value.trim() || value.length > 130 || /[\u0000-\u001f]/.test(value)) {
    throw new LabError(422, 'texto_ficticio_invalido');
  }
  return value;
}

export async function documentPreview(actor: Actor, showId: string, kind: Kind, draft: Draft) {
  const title = draftText(draft.title);
  const note = draftText(draft.note);
  return db.$transaction(async tx => {
    const { show } = await lockBundle(tx, showId);
    await assertAccess(tx, actor, [show]);
    const rows = kind === 'contract'
      ? Array.from({ length: 44 }, (_, index) => [
        `Item ${String(index + 1).padStart(2, '0')}`, 'Passagem de som e iluminação de ensaio',
      ])
      : Array.from({ length: 44 }, (_, index) => [
        `Linha ${String(index + 1).padStart(2, '0')}`, 'Posição sintética de conferência',
      ]);
    const heading = kind === 'contract' ? 'Rider técnico' : 'Tabela de conferência';
    const columns = ['Referência', 'Descrição'];
    const content: Content = {
      title, note, label: show.label,
      sheets: [
        { heading: 'Resumo da apresentação', columns, rows: [
          ['Apresentação', show.label],
          ['Valor sintético', show.priceCents === null ? 'Desconhecido' :
            (show.priceCents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })],
        ] },
        { heading, columns, rows: rows.slice(0, 22) },
        { heading: `${heading} · continuação`, columns, rows: rows.slice(22) },
      ],
    };
    return { revision: show.revision, content };
  });
}

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const notice = 'AMOSTRA FICTÍCIA · SEM VALOR JURÍDICO';
const footer = (index: number, total: number) => `Página ${index + 1} de ${total} · Recorte sintético E6.5`;

export function html(content: Content) {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<style>
@page { size: A4; margin: 0 }
body { margin: 0; color: #142239; font: 12pt Arial,sans-serif }
section { box-sizing: border-box; position: relative; padding: 15mm; width: 210mm; height: 296mm; break-after: page }
section:last-child { break-after: auto }
header { color: #495973; border-bottom: 1px solid; padding-bottom: 4mm; font-size: 10pt }
h1 { font-size: 18pt; margin: 8mm 0 4mm }
h2 { font-size: 14pt }
table { width: 100%; border-collapse: collapse; text-align: left }
th,td { border-bottom: 1px solid #cad2de; padding: 1.8mm 2mm }
th:first-child { width: 35mm }
footer { position: absolute; bottom: 15mm; color: #495973; font-size: 10pt }
</style><body>${content.sheets.map((sheet, index) => `<section>
<header>${notice}</header><h1>${escape(content.title)}</h1>
${index === 0 ? `<p>${escape(content.note)}</p>` : ''}
<h2>${escape(sheet.heading)}</h2><table><thead><tr>${sheet.columns.map(value => `<th>${escape(value)}</th>`).join('')}</tr></thead>
<tbody>${sheet.rows.map(row => `<tr>${row.map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join('')}</tbody>
</table><footer>${footer(index, content.sheets.length)}</footer></section>`).join('')}</body></html>`;
}

export async function renderPdfkit(content: Content) {
  const font = await readFile(
    /* turbopackIgnore: true */ process.env.LAB_PDF_FONT ?? '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  );
  return new Promise<Buffer>((resolvePdf, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, autoFirstPage: false });
    doc.font(font);
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolvePdf(Buffer.concat(chunks)));
    for (const [index, sheet] of content.sheets.entries()) {
      doc.addPage();
      doc.fontSize(10).fillColor('#495973').text(notice, 40, 42);
      doc.moveTo(40, 62).lineTo(555, 62).stroke('#cad2de');
      doc.fontSize(18).fillColor('#142239').text(content.title, 40, 80, { width: 515 });
      if (index === 0) doc.fontSize(12).text(content.note, { width: 515 });
      doc.moveDown().fontSize(14).text(sheet.heading).moveDown();
      let y = doc.y;
      for (const [first, second] of [sheet.columns, ...sheet.rows]) {
        doc.fontSize(11).text(first, 40, y, { width: 124 });
        doc.text(second, 170, y, { width: 385 });
        doc.moveTo(40, y + 16).lineTo(555, y + 16).stroke('#cad2de');
        y += 23;
      }
      doc.fontSize(10).fillColor('#495973').text(footer(index, content.sheets.length), 40, 790);
    }
    doc.end();
  });
}

async function writeObject(data: Buffer) {
  const hash = sha256(data);
  const folder = storePath();
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const temporary = join(folder, randomUUID());
  try {
    await writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
    await rename(temporary, join(folder, hash));
  } finally {
    await rm(temporary, { force: true });
  }
  return hash;
}

async function validatePdf(data: Buffer) {
  if (data.length > 1_000_000 || !data.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw new LabError(422, 'pdf_invalido');
  }
  const folder = runtimeDirectory();
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const input = join(folder, `pdf-check-${randomUUID()}`);
  try {
    await writeFile(input, data, { flag: 'wx', mode: 0o600 });
    const { stdout } = await execute('pdfinfo', [input], { timeout: 5000 });
    if (!/^Pages:\s+[1-9]/m.test(stdout)) throw new LabError(422, 'pdf_invalido');
  } catch (error) {
    if (typeof (error as NodeJS.ErrnoException).code === 'number') throw new LabError(422, 'pdf_invalido');
    throw error;
  } finally {
    await rm(input, { force: true });
  }
}

async function publish(
  actor: Actor, showId: string, kind: Kind | 'external', revision: number, draft: Draft, data: Buffer,
) {
  return db.$transaction(async tx => {
    const { show } = await lockBundle(tx, showId);
    await assertAccess(tx, actor, [show]);
    if (show.revision !== revision) throw new LabError(409, 'previa_obsoleta');
    const last = await tx.document.aggregate({ where: { showId, kind }, _max: { version: true } });
    const hash = await writeObject(data);
    return tx.document.create({ data: {
      showId, kind, version: (last._max.version ?? 0) + 1, hash, bytes: data.length, draft,
    } });
  });
}

export async function issue(
  actor: Actor, showId: string, kind: Kind, draft: Draft, revision: number,
  render = renderPdfkit,
) {
  const preview = await documentPreview(actor, showId, kind, draft);
  if (preview.revision !== revision) throw new LabError(409, 'previa_obsoleta');
  const data = await render(preview.content);
  return publish(actor, showId, kind, revision, draft, data);
}

export async function attach(actor: Actor, showId: string, revision: number, data: Buffer) {
  const draft = { title: 'Anexo externo de ensaio', note: 'Anexo sintético' };
  await documentPreview(actor, showId, 'contract', draft);
  await validatePdf(data);
  return publish(actor, showId, 'external', revision, draft, data);
}

export async function objectFor(actor: Actor, showId: string, kind: string, version: number) {
  return db.$transaction(async tx => {
    const { show } = await lockBundle(tx, showId);
    await assertAccess(tx, actor, [show]);
    const row = await tx.document.findUnique({ where: { showId_kind_version: { showId, kind, version } } });
    if (!row) throw new LabError(404, 'objeto_indisponivel');
    const data = await readFile(join(storePath(), row.hash));
    if (data.length !== row.bytes || sha256(data) !== row.hash) throw new LabError(500, 'integridade_arquivo');
    return data;
  });
}

// Maintenance proof with all issuers stopped.
export async function removeOrphans() {
  const active = new Set((await db.document.findMany({ select: { hash: true } })).map(row => row.hash));
  const folder = storePath();
  const orphans = (await readdir(folder)).filter(name => /^[0-9a-f]{64}$/.test(name) && !active.has(name));
  for (const name of orphans) await rm(join(folder, name));
  return orphans;
}
