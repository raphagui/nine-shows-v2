import assert from 'node:assert/strict';
import { createWriteStream, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { finished } from 'node:stream/promises';
import PDFDocument from 'pdfkit';
import { fileHash, privateDir, privateFile } from './config.mjs';

export const objectNames = ['contrato-v1.pdf', 'contrato-v2.pdf', 'demonstrativo-v1.pdf'];

async function render(path, kind, version, amount) {
  const pdf = new PDFDocument({
    size: 'A4', margin: 60, autoFirstPage: false,
    info: { Title: kind + ' sintético — ' + version },
  });
  const stream = createWriteStream(path, { mode: 0o600, flags: 'wx' });
  const completion = finished(stream);
  pdf.on('error', error => stream.destroy(error));
  pdf.pipe(stream);
  for (const [index, heading] of ['Condições da apresentação', 'Condições técnicas'].entries()) {
    pdf.addPage();
    pdf.font('Helvetica-Bold').fontSize(18).text(kind + ' — ' + version);
    pdf.moveDown().font('Helvetica').fontSize(11).text('DADOS SINTÉTICOS — SEM VALOR JURÍDICO');
    pdf.moveDown().font('Helvetica-Bold').text(heading);
    pdf.moveDown().font('Helvetica').text('Artista fictício · São João · Cachê: ' + amount);
    pdf.text(version === 'v2' ? 'Revisão: horário fictício às 21h.' : 'Horário fictício às 20h.');
    pdf.moveDown().text(index === 0 ? 'Descrição'.padEnd(45) + 'Valor sintético' : 'Som, iluminação e palco');
    pdf.text(index === 0 ? 'Obrigação de teste'.padEnd(38) + amount : 'Retorno de voz e passagem de som.');
    pdf.fontSize(9).text('Página ' + (index + 1) + ' de 2', 60, 750, { lineBreak: false });
  }
  pdf.end();
  await completion;
}

export function inventory(directory) {
  const root = privateDir(directory);
  assert.deepEqual(readdirSync(root).sort(), objectNames, 'inventario_de_pdfs_divergente');
  return objectNames.map(name => {
    const path = join(root, name);
    const { size } = privateFile(path);
    assert(size > 100 && size <= 2 * 1024 * 1024 && readFileSync(path, 'utf8').startsWith('%PDF-'),
      'arquivo_pdf_invalido');
    return { name, bytes: size, sha256: fileHash(path) };
  });
}

export async function pdfProof(root) {
  const dir = join(root, 'objects');
  mkdirSync(dir, { mode: 0o700 });
  const stage = mkdtempSync(join(root, '.pdf-'));
  const start = performance.now();
  try {
    await render(join(stage, objectNames[0]), 'Contrato fictício', 'v1', 'R$ 1.000,03');
    linkSync(join(stage, objectNames[0]), join(dir, objectNames[0]));
    const original = fileHash(join(dir, objectNames[0]));
    await render(join(stage, objectNames[1]), 'Contrato fictício', 'v2', 'R$ 1.200,03');
    await render(join(stage, objectNames[2]), 'Demonstrativo fictício', 'v1', 'R$ 1.000,03');
    for (const name of objectNames.slice(1)) linkSync(join(stage, name), join(dir, name));
    assert.equal(fileHash(join(dir, objectNames[0])), original, 'pdf_v1_alterado');
    assert.notEqual(fileHash(join(dir, objectNames[1])), original, 'pdf_v2_igual_a_v1');
    console.log(JSON.stringify({ milliseconds: Math.round(performance.now() - start), objects: inventory(dir) }));
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
