import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  addDeal, addEvidence, agreementValue, blankShow, editAgreement, findShow,
  includePresentation, projectAgreementEdit,
} from '../src/domain.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import { agendaView, detailView } from '../src/views.mjs';
import { accountReceipts, markReceived, receiptKey, reviewSignal, saveReceipt, undoReceipt } from '../src/receipts.mjs';
import { position, receiptAllocation } from '../src/settlement.mjs';
import { readyToClose } from '../src/r1-agreement.mjs';
import { financeShow } from '../src/r1-finance.mjs';
import { example, concert as PALCO, day, finance, settle } from './settlement-fixtures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const OFFLINE = join(ROOT, 'offline', 'nine-shows-p03-r1.html');
const BUILD = join(ROOT, 'scripts', 'build-offline.mjs');

test('A-02 · build-offline produz saída LF idêntica em duas execuções e sem referências externas', () => {
  execFileSync(process.execPath, [BUILD], { cwd: ROOT });
  const first = readFileSync(OFFLINE);
  execFileSync(process.execPath, [BUILD], { cwd: ROOT });
  const second = readFileSync(OFFLINE);
  const sha1 = crypto.createHash('sha256').update(first).digest('hex');
  const sha2 = crypto.createHash('sha256').update(second).digest('hex');
  assert.equal(sha1, sha2);
  assert.equal(first.includes(Buffer.from('\r\n')), false, 'HTML offline não deve conter CRLF');
  const html = first.toString('utf8');
  assert.doesNotMatch(html, /<link\b[^>]*rel=["']stylesheet["']/i);
  assert.doesNotMatch(html, /<script\b[^>]*type=["']module["']/i);
});

test('M-04 · includePresentation herda local comum editável sem presumir em multi-local nem vazar fatos particulares', () => {
  const s = r1Seed();
  const baseDeal = s.deals.find(d => d.id === 'acordo-aurora');
  const baseShow = baseDeal.shows[0];
  const owner = baseDeal.owner;
  baseShow.specialConditions = { exclusivity: 'Exclusividade 30 dias', rider: 'Rider próprio', rehearsal: '2026-12-10' };

  const added = includePresentation(s, baseDeal, owner, {
    id: 'm04-common',
    artist: 'Banda Horizonte',
    title: 'Festival Aurora · dia 2',
    date: '2026-12-19',
  });
  assert.equal(added.venueId, baseShow.venueId);
  assert.equal(added.city, baseShow.city);
  assert.equal(added.address, baseShow.address);
  assert.equal(added.price, null);
  assert.equal(added.time, '');
  assert.equal(added.confirmedWith, null);
  assert.equal(Object.keys(added.specialConditions ?? {}).length, 0);
  assert.equal(added.contactSourceClientId, baseDeal.clientId);

  const altVenue = s.venues.find(v => v.id !== baseShow.venueId);
  const otherVenue = includePresentation(s, baseDeal, owner, {
    id: 'm04-override',
    artist: 'Duo Maré',
    title: 'Festival Aurora · anexo',
    date: '2026-12-20',
    venueId: altVenue.id,
    city: 'Recife · PE',
    address: 'Av. Litoral, 200',
  });
  assert.equal(otherVenue.venueId, altVenue.id);
  assert.equal(otherVenue.city, 'Recife · PE');
  assert.equal(otherVenue.address, 'Av. Litoral, 200');

  // Agora o acordo tem múltiplos locais: próxima inclusão sem local explícito NÃO deve presumir local.
  const multi = includePresentation(s, baseDeal, owner, {
    id: 'm04-multi-no-guess',
    artist: 'Luna Vale',
    title: 'Festival Aurora · extra',
    date: '2026-12-21',
  });
  assert.equal(multi.venueId, '');
  assert.equal(multi.city, '');
  assert.equal(multi.address, '');
});

test('M-05 · projectAgreementEdit e editAgreement usam a mesma projeção para pacote individual ampliado (3500+1500 -> 4000+1500 = 5500)', () => {
  const s = r1Seed();
  const deal = addDeal(s, 'ana', {
    clientId: 'cliente-norte',
    priceMode: 'individual',
    total: '',
    terms: '',
    installments: [{ date: '2026-12-15', amount: '5000', percent: '' }],
    shows: [
      { ...blankShow(), artist: 'Luna Vale', title: 'Noite A', date: '2026-12-18', pricingMode: 'fee', fee: '3500' },
      { ...blankShow(), artist: 'Banda Horizonte', title: 'Noite B', date: '2026-12-19', pricingMode: 'fee', fee: '1500' },
    ],
  });
  assert.equal(deal.explicitTotal, null);
  assert.equal(deal.total, 500000);

  const showA = deal.shows[0];
  const projected = projectAgreementEdit(deal, showA, {
    total: '',
    pricingMode: 'fee',
    fee: '4000',
  });
  assert.equal(projected.base, 550000);
  assert.equal(projected.total, 550000);

  // Excesso de 1 centavo (5500,01) rejeitado
  assert.throws(() => editAgreement(s, deal, showA, 'ana', {
    total: '',
    pricingMode: 'fee',
    fee: '4000',
    terms: '',
    installments: [{ date: '2026-12-15', amount: '5500,01', percent: '' }],
  }), /ultrapassa/);

  // 5500,00 exato aceito na projeção e na persistência
  editAgreement(s, deal, showA, 'ana', {
    total: '',
    pricingMode: 'fee',
    fee: '4000',
    terms: '',
    installments: [{ date: '2026-12-15', amount: '5500', percent: '' }],
  });
  assert.equal(deal.total, 550000);
  assert.equal(deal.installments[0].amount, 550000);

  // Teto de pacote explícito continua protegido
  const explicitDeal = addDeal(s, 'ana', {
    clientId: 'cliente-norte',
    priceMode: 'package',
    total: '3000',
    terms: '',
    installments: [],
    shows: [
      { ...blankShow(), artist: 'Luna Vale', title: 'Pkg A', date: '2026-12-22', pricingMode: 'fee', fee: '1500' },
      { ...blankShow(), artist: 'Duo Maré', title: 'Pkg B', date: '2026-12-23', pricingMode: 'fee', fee: '1500' },
    ],
  });
  assert.equal(explicitDeal.explicitTotal, 300000);
  assert.throws(() => editAgreement(s, explicitDeal, explicitDeal.shows[0], 'ana', {
    total: '3000',
    pricingMode: 'fee',
    fee: '2000',
    terms: '',
    installments: [],
  }), /excedem o total acordado/);
  assert.throws(() => editAgreement(s, explicitDeal, explicitDeal.shows[0], 'ana', {
    total: '3000',
    pricingMode: 'fee',
    fee: '1500',
    terms: '',
    installments: [{ date: '2026-12-20', amount: '3000,01', percent: '' }],
  }), /ultrapassa/);
});

test('B-03 · receiptAllocation aceita deal em acordo unitário ampliado sem ReferenceError', () => {
  const s = r1Seed();
  const { deal, show } = findShow(s, PALCO);
  saveReceipt(s, PALCO, finance, { requestId: 'b03-orig', amount: '3000', date: day, book: 'internal', holder: 'r1-palco' });
  includePresentation(s, deal, 'admin', {
    id: 'b03-add',
    artist: 'Banda Horizonte',
    title: 'Noite de Veredas · extra',
    date: '2026-12-20',
  });
  const entry = deal.receipts[0];
  const alloc = receiptAllocation(entry, deal);
  assert.equal(alloc.values[PALCO], 300000);
  assert.equal(alloc.difference, 0n);
  const html = financeShow(s, { role: finance, financeTab: 'receipts' }, show);
  assert.match(html, /Recebimentos do acordo/);
});

test('B-01 e B-02 · datas em show.specialConditions em pt-BR, sem ponto órfão e singular/plural na semana', () => {
  const s = r1Seed();
  const deal = s.deals.find(d => d.id === 'acordo-aurora');
  const show = deal.shows[0];
  show.specialConditions = { rehearsal: '2026-12-17', rider: 'Rider revisado' };
  const detailHtml = detailView(s, deal, show, [show], deal.owner);
  assert.match(detailHtml, /17\/12\/2026/);
  assert.doesNotMatch(detailHtml, /2026-12-17/);

  const noCityShow = { ...show, city: '' };
  const dayHtml = agendaView(s, { role: deal.owner, view: 'day', month: '2026-12', day: show.date, artist: '', status: '', query: '' }, [noCityShow]);
  assert.doesNotMatch(dayHtml, /<span>\s*·/);

  const oneWeekHtml = agendaView(s, { role: deal.owner, view: 'week', month: '2026-12', day: show.date, artist: '', status: '', query: '' }, [show]);
  assert.match(oneWeekHtml, /1 apresentação\b/);
  const twoWeekHtml = agendaView(s, { role: deal.owner, view: 'week', month: '2026-12', day: show.date, artist: '', status: '', query: '' }, [show, { ...show, id: 'dup2', artist: 'Duo Maré' }]);
  assert.match(twoWeekHtml, /2 apresentações\b/);
});

test('H04/H06 · parcela quitada, excesso positivo, bloqueio por titular/origem e liberação após regularização', () => {
  const s = r1Seed();
  const { deal, show } = findShow(s, PALCO);
  settle(s, PALCO, false);

  // Confirmar sinal (3000 com origem interna)
  const signal = deal.evidence.find(e => e.type === 'signal');
  reviewSignal(s, PALCO, finance, {
    signalId: signal.id,
    status: 'confirmed',
    installmentId: signal.installmentId,
    book: 'internal',
    holder: 'r1-palco',
  });

  // Baixa direta na parcela final (7000) sem identificar origem/titular (G0-3)
  const accBefore = accountReceipts(deal, show);
  const finalInst = accBefore.installments.find(i => i.remaining > 0n);
  markReceived(s, PALCO, finance, { requestId: 'h04-final', installmentId: finalInst.id, quote: finalInst.quote, date: day });

  const htmlPaid = financeShow(s, { role: finance, financeTab: 'receipts' }, show);
  // H04: parcela quitada não convida "Registrar depósito"
  assert.doesNotMatch(htmlPaid, /Registrar depósito/);
  assert.match(htmlPaid, /Recebido integralmente/);
  // H06 / PF-C04: readyToClose ainda bloqueado por origem/titular, e painel de fechamento oferece atalho direto
  assert.equal(readyToClose(s, PALCO, finance, position(s, PALCO)), false);
  assert.match(htmlPaid, /Conferir onde foi recebido · R\$\s*7\.000,00/);

  // Depósito extra (excedente real) -> exibido como Excedente positivo, nunca negativo
  saveReceipt(s, PALCO, finance, { requestId: 'h04-extra', amount: '7000', date: day, installmentId: finalInst.id });
  const htmlExcess = financeShow(s, { role: finance, financeTab: 'receipts' }, show);
  assert.match(htmlExcess, /Excedente/);
  assert.doesNotMatch(htmlExcess, /Falta receber\s*[−-]R\$/);
  assert.doesNotMatch(htmlExcess, /Saldo a receber[^<]*<\/span><b[^>]*>[−-]R\$/);

  // Desfazer anotação errada restaura saldo 0
  const extraEntry = deal.receipts.find(e => e.id === 'h04-extra');
  undoReceipt(s, PALCO, finance, { receiptId: receiptKey(extraEntry), reason: 'Duplicidade de teste', onlyWrongRecord: true });
  assert.equal(accountReceipts(deal, show).remaining, 0n);

  // Regularizar origem/titular da parcela final libera o fechamento
  const finalEntry = deal.receipts.find(e => e.id === 'h04-final');
  saveReceipt(s, PALCO, finance, {
    receiptId: receiptKey(finalEntry),
    amount: '7000',
    date: finalEntry.date,
    installmentId: finalInst.id,
    book: 'internal',
    holder: 'r1-palco',
    reason: 'Extrato conferido',
  });
  assert.equal(readyToClose(s, PALCO, finance, position(s, PALCO)), true);
  assert.equal(position(s, PALCO).issues.length, 0);
});
