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
for (const [file, long] of [
  ['demonstrativo-artista', false],
  ['demonstrativo-longo', true],
  ['veredas-r1', false],
]) {
  const path = join(output, file + '.pdf'),
    bytes = await readFile(path);
  const info = execFileSync('pdfinfo', [path], { encoding: 'utf8' });
  const pages = Number(info.match(/^Pages:\s+(\d+)/m)[1]);
  assert.ok(long ? pages > 1 : pages === 1);
  const txt = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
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
  const bbox = execFileSync('pdftotext', ['-bbox', path, '-'], { encoding: 'utf8' });
  const boxes = [...bbox.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g)];
  assert.ok(boxes.length > 50);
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
  console.log(
    file,
    pages + ' página(s)',
    bytes.length + ' bytes',
    boxes.length + ' palavras dentro das margens; texto, valores, acentos e privacidade verificados.',
  );
}
