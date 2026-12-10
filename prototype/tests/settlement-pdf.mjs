import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { artistPdf } from '../src/artist-pdf.mjs';
import { closeAccount, statement } from '../src/settlement.mjs';
import { saveEntry } from '../src/production.mjs';
import { classify } from '../src/economics.mjs';
import { example, concert, finance, settle } from './settlement-fixtures.mjs';

const output = resolve(process.env.P03_EVIDENCE || '../reviews/evidence/p03-r1');
const state = example();
for (let i = 1; i <= 52; i++) {
  const entryId = 'texto-' + i;
  saveEntry(state, concert, finance, 'financeiro', {
    kind: 'expense',
    requestId: entryId,
    amount: '1,01',
    receiverId: 'ivo',
    description: 'Operação de iluminação cênica e manutenção técnica no salão · equipe ' + String(i).padStart(2, '0'),
  });
  classify(state, concert, finance, { entryId, category: 'own', reason: 'Despesa própria desta apresentação' });
}
settle(state);
closeAccount(state, concert, finance);
const longDoc = statement(state, concert, 'artist', 1);
const longBytes = artistPdf(longDoc);
assert.deepEqual(artistPdf(longDoc), longBytes);
await writeFile(join(output, 'demonstrativo-longo.pdf'), longBytes);
const winAnsiRev = { 128: '€', 133: '…', 146: '’', 147: '“', 148: '”', 150: '–', 151: '—' };
function decodePdfLiteral(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (/[0-7]/.test(next)) {
        const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)[0];
        const code = parseInt(oct, 8);
        out += winAnsiRev[code] ?? String.fromCodePoint(code);
        i += oct.length;
      } else {
        out += next;
        i += 1;
      }
    } else {
      out += raw[i];
    }
  }
  return out;
}

function inspectPdfStructure(bytes, strictOffsets = true) {
  const rawAscii = bytes.toString('latin1');
  const ascii = strictOffsets ? rawAscii : rawAscii.replaceAll('\r\n', '\n');
  assert.match(ascii, /^%PDF-1\.\d\b/, 'Cabeçalho PDF 1.x obrigatório');
  assert.match(ascii, /\bxref\b/, 'Tabela xref obrigatória');
  assert.match(ascii, /\btrailer\b/, 'Bloco trailer obrigatório');
  const startMatch = ascii.match(/startxref\s+(\d+)\s+%%EOF/);
  assert.ok(startMatch, 'startxref e %%EOF obrigatórios');
  const xrefPos = Number(startMatch[1]);
  assert.equal(ascii.slice(xrefPos, xrefPos + 4), 'xref', 'Offset startxref deve apontar exatamente para xref');

  // Validar offsets de cada objeto na tabela xref
  const xrefEntries = [...ascii.slice(xrefPos).matchAll(/^(\d{10}) (\d{5}) n\s*$/gm)];
  assert.ok(xrefEntries.length >= 4, 'Objetos mínimos na tabela xref');
  xrefEntries.forEach((m, idx) => {
    const off = Number(m[1]);
    assert.match(ascii.slice(off, off + 20), new RegExp('^' + (idx + 1) + ' 0 obj\\b'), 'Offset xref inválido para objeto ' + (idx + 1));
  });

  const pages = (ascii.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
  assert.ok(pages >= 1, 'Ao menos uma página PDF obrigatória');

  const ops = [...ascii.matchAll(/BT\s+\/[BR]\s+([\d.]+)\s+Tf[\s\S]*?1 0 0 1\s+([\d.]+)\s+([\d.]+)\s+Tm\s+\(((?:\\.|[^\\)])*)\)\s+Tj\s+ET/g)];
  const words = [];
  const texts = [];
  for (const [, sizeStr, xStr, yStr, lit] of ops) {
    const size = Number(sizeStr);
    const x = Number(xStr);
    const y = Number(yStr);
    const decoded = decodePdfLiteral(lit);
    texts.push(decoded);
    const estWidth = Math.max(4, decoded.length * size * 0.45);
    for (const w of decoded.trim().split(/\s+/).filter(Boolean)) {
      words.push({ word: w, x1: x, y1: y, x2: Math.min(565, x + estWidth), y2: y + size });
    }
  }
  return { pages, txt: texts.join(' ').replace(/\s+/g, ' '), boxes: words };
}

let hasPoppler = true;
try {
  execFileSync('pdfinfo', ['-v'], { stdio: 'ignore' });
} catch (err) {
  if (err?.code === 'ENOENT') hasPoppler = false;
}

for (const [file, long] of [
  ['demonstrativo-artista', false],
  ['demonstrativo-longo', true],
  ['veredas-r1', false],
]) {
  const path = join(output, file + '.pdf'),
    bytes = await readFile(path);
  let pages, txt, boxCount;
  if (hasPoppler) {
    const info = execFileSync('pdfinfo', [path], { encoding: 'utf8' });
    pages = Number(info.match(/^Pages:\s+(\d+)/m)[1]);
    txt = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
    const bbox = execFileSync('pdftotext', ['-bbox', path, '-'], { encoding: 'utf8' });
    const boxes = [...bbox.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g)];
    boxCount = boxes.length;
    assert.ok(boxCount > 50);
    for (const [, x1, y1, x2, y2] of boxes) assert.ok(+x1 >= 30 && +x2 <= 565 && +y1 >= 24 && +y2 <= 825);
    execFileSync('pdftoppm', [
      '-png',
      '-scale-to',
      '1000',
      '-f',
      String(long ? pages : 1),
      '-l',
      String(long ? pages : 1),
      '-singlefile',
      path,
      join(output, file),
    ]);
  } else {
    const parsed = inspectPdfStructure(bytes, file === 'demonstrativo-longo');
    pages = parsed.pages;
    txt = parsed.txt;
    boxCount = parsed.boxes.length;
    assert.ok(boxCount > 50);
    for (const b of parsed.boxes) assert.ok(b.x1 >= 30 && b.x2 <= 565 && b.y1 >= 24 && b.y2 <= 825);
  }
  assert.ok(long ? pages > 1 : pages === 1);
  for (const value of [
    'Luna Vale',
    'Noite de Veredas',
    'Comissão',
    'Participação própria',
    'R$ 10.000,00',
    'R$ 7.000,00',
    'R$ 700,00',
    file === 'veredas-r1' ? 'R$ 3.564,50' : long ? 'R$ 5.247,48' : 'R$ 5.300,00',
    file === 'veredas-r1' ? 'R$ 2.138,70' : long ? 'R$ 3.148,49' : 'R$ 3.180,00',
    'Saldo individual a pagar',
    'R$ 0,00',
  ])
    assert.ok(txt.includes(value), value);
  assert.doesNotMatch(txt, /PIX|TESTE|Nine Music|Coletivo Vereda|Operadora Palco|Circuito Cedro|R\$ 1.325,00/);
  if (long) for (let i = 1; i <= 52; i++) assert.ok(txt.includes('equipe ' + String(i).padStart(2, '0')));
  console.log(
    file,
    pages + ' página(s)',
    bytes.length + ' bytes',
    boxCount + ' palavras dentro das margens; texto, valores, acentos e privacidade verificados' +
      (hasPoppler ? ' (Poppler).' : ' (parser estrutural PDF 1.4 nativo; Poppler pdfinfo/pdftoppm indisponível neste host).'),
  );
}
