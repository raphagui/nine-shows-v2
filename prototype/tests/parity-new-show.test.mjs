import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addDeal, addEvidence, blankShow, canRead, clientsFor, commercialValue, createClient,
  effectiveDate, findShow, normalizeTime, projectPackageQuote, replaceClient, status,
} from '../src/domain.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import { effectiveHint, nightHint, nightRelevant, scheduleFields } from '../src/views.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const BUILD = join(ROOT, 'scripts', 'build-offline.mjs');
const OFFLINE = join(ROOT, 'offline', 'nine-shows-p03-r1.html');

test('P11 / T08 · ADMIN cria próprio cliente/venda, usa cliente de Ana sem transferir, atribui para Ana com autoria distinta e bloqueia terceiros', () => {
  const s = r1Seed();
  // ADMIN cria cliente próprio na carteira 'admin'
  const ownClient = createClient(s, 'admin', 'admin', { name: 'Produtora Institucional', email: 'inst@example.test' });
  assert.equal(ownClient.owner, 'admin');
  assert.ok(clientsFor(s, 'admin').some(c => c.id === ownClient.id));
  assert.equal(clientsFor(s, 'ana').some(c => c.id === ownClient.id), false);
  assert.equal(clientsFor(s, 'bruno').some(c => c.id === ownClient.id), false);
  // Gestor, Artista, Produtor e Financeiro não possuem catálogo global
  for (const denied of ['manager', 'artist', 'lia', 'ivo', 'finance']) {
    assert.deepEqual(clientsFor(s, denied), []);
    assert.throws(() => createClient(s, denied, denied, { name: 'Invasor' }));
    assert.throws(() => addDeal(s, denied, { clientId: 'cliente-norte', terms: '', shows: [{ ...blankShow(), artist: 'Luna Vale', title: 'Proibido' }] }));
  }

  // ADMIN vende em nome próprio (default owner === 'admin') usando cliente próprio
  const ownDraft = {
    clientId: ownClient.id,
    terms: '',
    total: '',
    shows: [{ ...blankShow(), artist: 'Luna Vale', title: 'Noite Institucional', date: '2026-12-20', pricingMode: 'fee', fee: '9000' }],
  };
  const ownDeal = addDeal(s, 'admin', ownDraft);
  assert.equal(ownDeal.owner, 'admin');
  assert.equal(ownDeal.shows[0].history[0].by, 'admin');
  assert.equal(canRead('admin', ownDeal), true);
  for (const denied of ['ana', 'bruno', 'manager', 'artist', 'lia', 'finance']) {
    assert.equal(canRead(denied, ownDeal), false, `${denied} não pode ler venda própria de ADMIN`);
  }
  // Idempotência na retentativa por ADMIN
  assert.equal(addDeal(s, 'admin', ownDraft), ownDeal);

  // ADMIN usa cliente de Ana em venda própria SEM transferir carteira de Ana
  const anaClientBefore = s.clients.find(c => c.id === 'cliente-norte');
  assert.equal(anaClientBefore.owner, 'ana');
  const instDraft = {
    owner: 'admin',
    clientId: 'cliente-norte',
    terms: '',
    total: '',
    shows: [{ ...blankShow(), artist: 'Duo Maré', title: 'Venda Institucional Cliente Ana', date: '2026-12-21', pricingMode: 'fee', fee: '6000' }],
  };
  const instDeal = addDeal(s, 'admin', instDraft);
  assert.equal(instDeal.owner, 'admin');
  assert.equal(instDeal.clientId, 'cliente-norte');
  assert.equal(s.clients.find(c => c.id === 'cliente-norte').owner, 'ana', 'Carteira de Ana não pode ser transferida');
  assert.equal(canRead('ana', instDeal), false, 'Ana não passa a ver venda privada de ADMIN');
  assert.equal(addDeal(s, 'admin', instDraft), instDeal, 'Retentativa idempotente com cliente institucional');

  // ADMIN atribui legitimamente venda a Ana -> owner 'ana', autoria efetiva 'admin'
  const delegatedDraft = {
    owner: 'ana',
    clientId: 'cliente-norte',
    terms: '',
    total: '',
    shows: [{ ...blankShow(), artist: 'Banda Horizonte', title: 'Venda Atribuída Ana', date: '2026-12-22', pricingMode: 'fee', fee: '5500' }],
  };
  const delegatedDeal = addDeal(s, 'admin', delegatedDraft);
  assert.equal(delegatedDeal.owner, 'ana');
  assert.equal(delegatedDeal.shows[0].history[0].by, 'admin', 'Autoria efetiva distinta do responsável comercial');
  assert.equal(canRead('ana', delegatedDeal), true);
  assert.equal(canRead('bruno', delegatedDeal), false);
  assert.equal(addDeal(s, 'admin', delegatedDraft), delegatedDeal);

  // ADMIN NÃO pode atribuir venda a Ana usando cliente de Bruno (não inventa compartilhamento)
  assert.throws(() => addDeal(s, 'admin', {
    owner: 'ana',
    clientId: 'cliente-leste',
    terms: '',
    total: '',
    shows: [{ ...blankShow(), artist: 'Luna Vale', title: 'Bloqueado', date: '2026-12-23' }],
  }), /carteira/);

  // ADMIN NÃO pode atribuir venda a Gestor
  assert.throws(() => addDeal(s, 'admin', {
    owner: 'manager',
    clientId: ownClient.id,
    terms: '',
    total: '',
    shows: [{ ...blankShow(), artist: 'Luna Vale', title: 'Sem vendedor', date: '2026-12-23' }],
  }), /responsável/);

  // replaceClient em venda própria de ADMIN aceita troca institucional sem transferir carteira
  const change = replaceClient(s, ownDeal, 'admin', 'cliente-norte');
  assert.equal(change.next.id, 'cliente-norte');
  assert.equal(s.clients.find(c => c.id === 'cliente-norte').owner, 'ana');
});

test('P06 / P07 / T03 / T04 · quatro caminhos solo, pacote split completo/incompleto, componentes parciais e compatibilidade mixed', () => {
  const s = r1Seed();
  const solo = (title, pricing) => addDeal(s, 'ana', {
    clientId: 'cliente-norte',
    terms: '',
    total: '',
    shows: [{ ...blankShow(), artist: 'Luna Vale', title, date: '2026-12-17', adaptivePricing: true, ...pricing }],
  }).shows[0];

  // Desconhecido / vazio -> null (não zero)
  const unknown = solo('Solo Vazio', { pricingMode: 'fee', fee: '', logistics: '', price: '' });
  assert.equal(commercialValue(unknown), null);
  // Zero legítimo -> 0
  const zero = solo('Solo Zero', { pricingMode: 'fee', fee: '0,00', logistics: '', price: '' });
  assert.equal(commercialValue(zero), 0);
  // Split 7000 + 3000 = 10000
  const split = solo('Solo Split', { pricingMode: 'breakdown', fee: '7000', logistics: '3000', price: '' });
  assert.equal(commercialValue(split), 1000000);
  assert.equal(split.composition.fee, 700000);
  assert.equal(split.composition.logistics, 300000);
  // Split incompleto 7000 + vazio -> null (não inventa total)
  const splitPartial = solo('Solo Split Parcial', { pricingMode: 'breakdown', fee: '7000', logistics: '', price: '' });
  assert.equal(commercialValue(splitPartial), null);
  // Logística por conta do contratante
  const clientLog = solo('Solo Cliente Log', { pricingMode: 'client', fee: '6500', logistics: '', price: '' });
  assert.equal(commercialValue(clientLog), 650000);
  assert.equal(clientLog.composition.mode, 'client');
  // Global conhecido com componente parcial real sem inventar logística
  const globalPartial = solo('Solo Global Parcial', { pricingMode: 'global', price: '10000', globalFee: '7000', globalLogistics: '' });
  assert.equal(commercialValue(globalPartial), 1000000);
  assert.equal(globalPartial.composition.fee, 700000);
  assert.equal(globalPartial.composition.logistics, null);

  // Projeção e persistência de pacote com composição conhecida (breakdown 7000 + 3000 = 10000)
  assert.deepEqual(projectPackageQuote({ packageMode: 'breakdown', packageFee: '7000', packageLogistics: '3000' }), {
    mode: 'breakdown', total: 1000000, fee: 700000, logistics: 300000,
  });
  // Pacote breakdown incompleto -> total null, nunca inventa total ou zero
  assert.deepEqual(projectPackageQuote({ packageMode: 'breakdown', packageFee: '7000', packageLogistics: '' }), {
    mode: 'breakdown', total: null, fee: 700000, logistics: null,
  });
  // Pacote global com parcial -> parcial NÃO substitui total
  assert.deepEqual(projectPackageQuote({ packageMode: 'global', total: '', packageFee: '7000', packageLogistics: '' }), {
    mode: 'global', total: null, fee: 700000, logistics: null,
  });
  // Pacote global com excesso de 1 centavo rejeitado
  assert.throws(() => projectPackageQuote({ packageMode: 'global', total: '5000', packageFee: '4000', packageLogistics: '1000,01' }), /excedem/);

  const pkgBreakdown = addDeal(s, 'ana', {
    clientId: 'cliente-norte',
    terms: '',
    priceMode: 'package',
    packageMode: 'breakdown',
    packageFee: '7000',
    packageLogistics: '3000',
    total: '',
    shows: [
      { ...blankShow(), artist: 'Luna Vale', title: 'Pacote Split', date: '2026-12-17' },
      { ...blankShow(), artist: 'Banda Horizonte', title: 'Pacote Split', date: '2026-12-17' },
    ],
  });
  assert.equal(pkgBreakdown.total, 1000000);
  assert.equal(pkgBreakdown.explicitTotal, 1000000);
  assert.deepEqual(pkgBreakdown.packageComposition, {
    scope: pkgBreakdown.shows.map(x => x.id),
    mode: 'breakdown',
    fee: 700000,
    logistics: 300000,
  });

  // Pacote breakdown incompleto persiste total null sem inventar zero
  const pkgIncomplete = addDeal(s, 'ana', {
    clientId: 'cliente-norte',
    terms: '',
    priceMode: 'package',
    packageMode: 'breakdown',
    packageFee: '7000',
    packageLogistics: '',
    total: '',
    shows: [
      { ...blankShow(), artist: 'Luna Vale', title: 'Pacote Parcial', date: '2026-12-18' },
      { ...blankShow(), artist: 'Duo Maré', title: 'Pacote Parcial', date: '2026-12-18' },
    ],
  });
  assert.equal(pkgIncomplete.total, null);
  assert.equal(pkgIncomplete.explicitTotal, null);
  assert.equal(pkgIncomplete.packageComposition.fee, 700000);
  assert.equal(pkgIncomplete.packageComposition.logistics, null);
});

test('P05 / R52-H04 / T06 · destaque de madrugada e data efetiva sem duplicação', () => {
  assert.equal(normalizeTime('1'), '01:00');
  assert.equal(normalizeTime('0130'), '01:30');
  assert.equal(normalizeTime('00:00'), '00:00');
  assert.equal(normalizeTime('06:59'), '06:59');
  assert.equal(normalizeTime('07:00'), '07:00');
  assert.equal(normalizeTime(''), '');

  const showNight = { date: '2026-12-17', time: '01:00', overnight: true };
  assert.equal(effectiveDate(showNight), '2026-12-18');
  assert.equal(nightRelevant(showNight), true);
  assert.equal(nightRelevant({ date: '2026-12-17', time: '07:00', overnight: false }), false);
  assert.equal(nightRelevant({ date: '2026-12-17', time: '07:00', overnight: true }), true);
  assert.equal(nightRelevant({ date: '2026-12-17', time: '', overnight: false }), false);

  // R52-H04: texto de data efetiva deve aparecer EXATAMENTE UMA VEZ no HTML renderizado
  const html = scheduleFields(showNight, 's0-', false);
  const matches = html.match(/Data efetiva/g) ?? [];
  assert.equal(matches.length, 1, 'Data efetiva não deve ser duplicada no bloco de madrugada');
  assert.doesNotMatch(nightHint(showNight), /Data efetiva/);
  assert.match(effectiveHint(showNight), /18\/12\/2026 às 01:00/);
});

test('P10 / T09 · salvar negociação sem sinal não confirma; escopo parcial confirma somente abrangida sem duplicar recebimento', () => {
  const s = r1Seed();
  const deal = addDeal(s, 'ana', {
    clientId: 'cliente-norte',
    terms: '',
    priceMode: 'package',
    total: '8000',
    installments: [{ date: '2026-12-15', amount: '4000', percent: '' }],
    shows: [
      { ...blankShow(), artist: 'Luna Vale', title: 'Noite T09', date: '2026-12-20' },
      { ...blankShow(), artist: 'Banda Horizonte', title: 'Noite T09', date: '2026-12-20' },
    ],
  });
  assert.deepEqual(deal.shows.map(status), ['negotiation', 'negotiation']);
  assert.equal((deal.receipts ?? []).length, 0, 'Parcela não cria recebimento');
  assert.equal(deal.evidence.length, 0);

  // Confirma somente primeira apresentação por sinal
  addEvidence(s, deal, 'ana', {
    type: 'signal',
    requestId: 't09-sig-1',
    scope: [deal.shows[0].id],
    amount: '2000',
    paidAt: '2026-12-08',
  });
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'negotiation']);
  assert.equal(deal.evidence.length, 1);
  // Retentativa idempotente do mesmo requestId não duplica evidência
  addEvidence(s, deal, 'ana', {
    type: 'signal',
    requestId: 't09-sig-1',
    scope: [deal.shows[0].id],
    amount: '2000',
    paidAt: '2026-12-08',
  });
  assert.equal(deal.evidence.length, 1);
});

test('A-02 reforçado · build-offline produz SHA-256 idêntico entre fontes LF e cópia com fontes CRLF', () => {
  execFileSync(process.execPath, [BUILD], { cwd: ROOT });
  const lfBytes = readFileSync(OFFLINE);
  const lfSha = crypto.createHash('sha256').update(lfBytes).digest('hex');

  const tmp = mkdtempSync(join(tmpdir(), 'nine-crlf-check-'));
  try {
    cpSync(join(ROOT, 'index.html'), join(tmp, 'index.html'));
    cpSync(join(ROOT, 'src'), join(tmp, 'src'), { recursive: true });
    cpSync(join(ROOT, 'scripts'), join(tmp, 'scripts'), { recursive: true });
    cpSync(join(ROOT, 'package.json'), join(tmp, 'package.json'));
    symlinkSync(join(ROOT, 'node_modules'), join(tmp, 'node_modules'), 'junction');
    // Converte arquivos de texto para CRLF na cópia descartável
    for (const rel of ['index.html', 'src/styles.css', 'src/ux01.css', 'src/inter-license.txt', 'src/app.mjs', 'src/views.mjs', 'src/domain.mjs']) {
      const p = join(tmp, rel);
      const raw = readFileSync(p, 'utf8').replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
      writeFileSync(p, raw, 'utf8');
    }
    const outCrlf = join(tmp, 'offline.html');
    execFileSync(process.execPath, [join(tmp, 'scripts', 'build-offline.mjs'), outCrlf], {
      cwd: tmp,
      env: { ...process.env, NODE_PATH: join(ROOT, 'node_modules') },
    });
    const crlfBytes = readFileSync(outCrlf);
    const crlfSha = crypto.createHash('sha256').update(crlfBytes).digest('hex');
    assert.equal(crlfSha, lfSha, 'Build a partir de fontes CRLF deve ser byte-a-byte idêntico ao build LF');
    assert.equal(crlfBytes.includes(Buffer.from('\r\n')), false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
