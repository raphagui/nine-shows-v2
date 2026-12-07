import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDeal, findShow, blankShow } from '../src/domain.mjs';
import { saveParty, saveVersion, termsOf, saveTerms } from '../src/economics.mjs';
import {
  position,
  closeAccount,
  recordRights,
  recordEconomicPayment,
  attributeReceipt,
  statement,
} from '../src/settlement.mjs';
import {
  reviewSignal,
  saveReceipt,
  accountReceipts,
  markReceived,
  eligibleForSignal,
} from '../src/receipts.mjs';
import { activePayments, saveEntry, removeEntry, savePayment, productionRecord } from '../src/production.mjs';
import { payAgreed, agreedQuote, reviseRate } from '../src/r1-agreement.mjs';
import { saveProfile, changeScopes, adaptRider, saveShares } from '../src/artist-profile.mjs';
import { economicCommand } from '../src/settlement-commands.mjs';
import { financeIndex } from '../src/r1-finance.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import { example, concert as id, day, finance, terms, payCosts, settle } from './settlement-fixtures.mjs';

test('C1 · vínculo inverso rejeitado antes de gravar; importado inválido não credita nem fecha o irmão', () => {
  const s = example(),
    a = 'p03-a',
    b = 'p03-b',
    { deal } = findShow(s, a);
  const signal = { id: 'sinal', type: 'signal', scope: [a], amount: 500000, paidAt: day };
  deal.evidence.push(signal);
  saveReceipt(s, a, finance, { requestId: 'dep', amount: '5000', date: day });
  const values = { [a]: '3500', [b]: '1500' };
  attributeReceipt(s, a, finance, { receiptId: 'dep', values, reason: 'Acordo' });
  const e = deal.receipts[0];
  assert.equal(eligibleForSignal(e, signal), false);
  assert.throws(
    () => reviewSignal(s, a, finance, { status: 'confirmed', existingId: 'dep', signalId: 'sinal' }),
    /escopo/,
  );
  assert.equal(e.signalId, undefined);
  assert.equal(position(s, b).received, 150000n);
  e.signalId = 'sinal';
  assert.equal(position(s, b).received, 0n);
  assert.equal(position(s, a).received, 350000n);
  assert.throws(() => closeAccount(s, b, finance), /fora do escopo/);
  assert.deepEqual(e.attributions[0].values, { [a]: 350000, [b]: 150000 });
  assert.equal(deal.receipts.length, 1);
});
test('C2 · taxas e participações alteradas com o mesmo centavo; versão neutra, titular próprio e PDF anterior', () => {
  const s = example(),
    { show } = findShow(s, id);
  show.price = 10000;
  show.composition = { mode: 'fee', fee: 10000 };
  s.production[id].entries = [];
  settle(s, id, false);
  saveReceipt(s, id, finance, { amount: '100', date: day,book:'internal',holder:termsOf(show).holder });
  const snapshot = closeAccount(s, id, finance),
    old = statement(s, id, 'artist', 1);
  show.financialReview = { version: 1, reason: 'Alteração acordada' };
  const original = position(s, id).version;
  const rule = (percentages, own) =>
    saveVersion(s, show.artist, finance, {
      effective: original.effective,
      artistPayee: own,
      shares: original.shares.map((v, i) => ({ personId: v.personId, percent: percentages[i] })),
    });
  const equivalent = rule(['60', '25', '15'], original.artistPayee);
  terms(s, id, { versionId: equivalent.id });
  assert.ok(position(s, id).rows.every((r) => !r.difference));
  const changed = rule(['60,0001', '24,9999', '15'], original.artistPayee);
  terms(s, id, { versionId: changed.id });
  let p = position(s, id);
  assert.ok(p.rows.every((r) => r.right.amount === r.forecast.amount));
  assert.ok(p.rows.some((r) => r.difference));
  assert.throws(() => closeAccount(s, id, finance), /Conferir/);
  const own = rule(['60', '25', '15'], original.shares[1].personId);
  terms(s, id, { versionId: own.id });
  assert.throws(() => closeAccount(s, id, finance), /condições alteradas/);
  terms(s, id, { versionId: equivalent.id, fee: '10,0001' });
  assert.ok(position(s, id).rows[0].difference);
  assert.deepEqual(statement(s, id, 'artist', 1), old);
  assert.equal(snapshot.version, 1);
});
test('C3 · retirada específica antes do direito e com fato divergente real em paralelo', () => {
  const s = example(),
    r = position(s, id).rows[0],
    base = { line: r.line, amount: '150', date: day, occurred: true, destination: 'TESTE' };
  recordEconomicPayment(s, id, finance, { ...base, recipient: 'Destinatário divergente', requestId: 'real' });
  recordEconomicPayment(s, id, finance, { ...base, recipient: r.payee.name, requestId: 'erro' });
  const undo = (paymentId, onlyWrongRecord) =>
    recordEconomicPayment(s, id, finance, {
      line: r.line,
      paymentId,
      undo: true,
      onlyWrongRecord,
      reason: 'Duplicata comprovada',
    });
  assert.throws(() => undo('erro', false));
  undo('erro', true);
  assert.throws(() => undo('real', true));
  assert.equal(position(s, id).rows[0].paid, 15000n);
  assert.ok(position(s, id).rows[0].divergence);
});
test('U2 · UX-01-A e S49, acordo expresso no ato natural, sinal, saldo, fechamento e revisão', () => {
  const s = r1Seed(),
    { deal, show } = findShow(s, id);
  let p = position(s, id);
  assert.deepEqual([p.base, p.budget, p.cost, p.result], [700000, 300000, 503550n, 356450n]);
  assert.deepEqual(
    p.lines
      .filter((l) => l.kind === 'share')
      .map((l) => Number(l.amount))
      .sort((a, b) => a - b),
    [53467, 89113, 213870],
  );
  assert.equal(p.rights, undefined);
  let row = p.rows[0],
    old = agreedQuote(p, row);
  reviseRate(s, id, finance, { kind: 'fee', percent: '8', termsId: p.terms.id });
  assert.equal(position(s, id).result, 370450n);
  assert.throws(() => payAgreed(s, id, finance, { line: row.line, quote: old, date: day }));
  reviseRate(s, id, finance, { kind: 'fee', percent: '10', termsId: termsOf(show).id });
  for (const initial of position(s, id).rows) {
    p = position(s, id);
    row = p.rows.find((r) => r.line === initial.line);
    const input = { line: row.line, quote: agreedQuote(p, row), date: day, requestId: 'r-' + row.line };
    payAgreed(s, id, finance, input);
    payAgreed(s, id, finance, input);
  }
  assert.equal(show.rights.length, 1);
  assert.equal(show.economicPayments.length, 5);
  payCosts(s, id);
  reviewSignal(s, id, finance, {
    status: 'confirmed',
    signalId: 'entrada-veredas',
    installmentId: 'sinal-veredas',
  });
  let a = accountReceipts(deal, show);
  assert.equal(a.installments[0].remaining, 0n);
  markReceived(s, id, finance, {
    date: day,
    installmentId: a.installments[1].id,
    quote: a.installments[1].quote,book:'internal',holder:termsOf(show).holder,
  });
  const snap = closeAccount(s, id, finance);
  assert.equal(snap.result, '356450');
  assert.equal(snap.receipts.length, 2);
  assert.equal(statement(s, id, 'artist', 1).own, '213870');
});
test('U3 · despesa 150→105, remover duplicata, corrigir 1500→150 e preservar transferência real', () => {
  const s = r1Seed(),
    input = {
      kind: 'expense',
      requestId: 'nova',
      description: 'Materiais',
      receiverId: 'rui',
      amount: '150',
      costCategory: 'own',
    };
  saveEntry(s, id, finance, 'financeiro', input);
  saveEntry(s, id, finance, 'financeiro', { ...input, id: 'nova', amount: '105' });
  assert.equal(position(s, id).result, 345950n);
  removeEntry(s, id, finance, 'financeiro', 'nova', 'Duplicada');
  assert.equal(position(s, id).result, 356450n);
  assert.equal(productionRecord(s, id).entries.at(-1).revisions.length, 1);
  const entryId = 'van',
    payment = { entryId, date: day, amount: '1500', destination: 'errado', requestId: 'anotacao' };
  savePayment(s, id, finance, payment);
  assert.throws(() => removeEntry(s, id, finance, 'financeiro', entryId, 'indevido'));
  savePayment(s, id, finance, {
    ...payment,
    paymentId: 'anotacao',
    amount: '150',
    date: '2026-11-28',
    destination: 'certo',
    note: 'Conferido com comprovante',
  });
  const e = productionRecord(s, id).entries.find((e) => e.id === entryId);
  assert.deepEqual(
    [e.payments[0].amount, e.payments[0].destination, e.payments[0].previous.amount],
    [15000, 'certo', 150000],
  );
  savePayment(s, id, finance, { ...payment, requestId: 'real' });
  saveEntry(s, id, finance, 'financeiro', {
    ...input,
    id: entryId,
    receiverId: '',
    receiverIdQuery: 'Fornecedor avulso',
    description: 'Van corrigida',
    amount: '105',
  });
  assert.equal(
    activePayments(productionRecord(s, id).entries.find((e) => e.id === entryId))[1].amount,
    150000,
  );
});
test('U4/U5 · perfil versionado, rider adaptado, mínimo e quatro combinações, N/A e alçada por Show', () => {
  const s = r1Seed(),
    artist = 'Luna Vale',
    show = findShow(s, id).show;
  for (const production of ['internal', 'external', 'none'])
    for (const financial of ['internal', 'external', 'none']) {
      saveProfile(s, artist, 'admin', 'responsibility', { production, finance: financial });
      const input = { ...blankShow(), artist, title: 'Apresentação sintética', date: '2027-01-10' };
      const d = addDeal(s, 'ana', { clientId: 'cliente-norte', shows: [input], terms: '' }),
        a = d.shows[0];
      assert.equal(a.financeScope, financial);
      assert.equal(a.productionAssignment, production === 'internal' ? 'lia' : production);
      assert.equal(a.minimumAgreedReference, 500000);
      assert.equal(a.riderOriginal.name, 'Rider técnico padrão');
      adaptRider(s, a.id, 'ana', 'Palco menor', null);
      assert.equal(a.riderChanges.length, 1);
      assert.throws(() => changeScopes(s, a.id, 'ana', { assignment: 'lia', finance: 'internal' }));
      changeScopes(s, a.id, 'manager', { assignment: 'lia', finance: 'internal' });
      assert.equal(a.financeScope, 'internal');
    }
  assert.equal(show.economicTerms.at(-1).scope, 'internal');
  const v = position(s, id).version;
  saveShares(
    s,
    artist,
    'admin',
    [{ name: 'Luna Vale', percent: '100', pix: 'NOVA', own: true }],
    '2027-01-01',
  );
  assert.equal(position(s, id).version.id, v.id);
});
test('U5 · operação externa, depósito efetivo externo, custo pontual e Fee específico', () => {
  const s = r1Seed(),
    { show, deal } = findShow(s, id);
  terms(s, id, { scope: 'external', agreed: true, feeDue: true }, 'admin');
  const p = position(s, id),
    row = p.rows.find((r) => r.kind === 'fee');
  assert.equal(p.result, null);
  const selection = { role: finance, operationQuery: 'Noite de Veredas', financeMode: 'external' };
  const list = financeIndex(s, selection)
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll(/\s+/g, ' ');
  assert.match(list, /Valor contratado R\$ 0,00/);
  assert.match(list, /Falta pagar R\$ 2.435,50/); // Fee expresso e dois custos próprios em aberto.
  assert.deepEqual(
    p.rows.map((r) => r.kind),
    ['fee'],
  );
  const partial = structuredClone(s);
  const data = new FormData();
  for (const [key, value] of Object.entries({
    target: id,
    item: row.line,
    paidDate: '01/12/2026',
    amount: '100',
    recipient: row.payee.name,
    destination: row.payee.destination,
    destinationType: 'pix',
    occurred: 'on',
  }))
    data.set(key, value);
  economicCommand(partial, finance, 'payment', data);
  const afterPartial = position(partial, id).rows.find((r) => r.line === row.line);
  assert.equal(afterPartial.paid, 10000n);
  assert.equal(afterPartial.remaining, 60000n);
  assert.ok(afterPartial.quote);
  payAgreed(s, id, finance, {
    line: row.line,
    date: day,
    quote: agreedQuote(p, row),
    requestId: 'fee-externo',
  });
  assert.equal(show.economicPayments[0].amount, 70000);
  assert.equal(show.specificRights.length, 1);
  saveReceipt(s, id, finance, { date: day, amount: '3000',book:'external' });
  assert.equal(deal.receipts[0].book, 'external');
  assert.equal(accountReceipts(deal, show).remaining, 700000n);
  const cost = { kind: 'expense', description: 'Custo pontual', amount: '15', receiverId: 'ivo' };
  assert.throws(() => saveEntry(s, id, finance, 'financeiro', cost));
  saveEntry(s, id, finance, 'financeiro', { ...cost, nineCost: true });
  assert.throws(() => closeAccount(s, id, finance));
  assert.deepEqual(show.closures, undefined);
});

test('S49 · um depósito, dois artistas e dois fechamentos com configurações e PDFs individuais', async () => {
  const { savePrices } = await import('../src/economics.mjs');
  const { artistPdf } = await import('../src/artist-pdf.mjs');
  const s = example(),
    a = 'p03-a',
    b = 'p03-b',
    values = { [a]: '3500', [b]: '1500' };
  const { deal } = findShow(s, a);
  savePrices(s, a, 'manager', { values, reason: 'Acordo individual por apresentação' });
  terms(s, a, { mode: 'fee', base: '3500' });
  terms(s, b, { mode: 'fee', base: '1500' });
  saveReceipt(s, a, finance, { requestId: 'unico',book:'internal',holder:termsOf(deal.shows[0]).holder, date: day, amount: '5000' });
  attributeReceipt(s, a, finance, { receiptId: 'unico', values, reason: 'Depósito identificado' });
  settle(s, a, false);
  const first = closeAccount(s, a, finance);
  const original = artistPdf(statement(s, a, 'artist', 1));
  assert.throws(() => statement(s, b, 'artist', 1));
  assert.equal(findShow(s, b).show.closures, undefined);
  settle(s, b, false);
  const second = closeAccount(s, b, finance);
  assert.deepEqual([first.received, second.received], ['350000', '150000']);
  assert.notEqual(first.artist, second.artist);
  assert.notEqual(first.career.id, second.career.id);
  assert.equal(first.receipts[0].id, second.receipts[0].id);
  assert.equal(deal.receipts.length, 1);
  assert.deepEqual(artistPdf(statement(s, a, 'artist', 1)), original);
  assert.equal(statement(s, b, finance, 1).artist, 'Banda Horizonte');
});

test('S92 · cachê comparável abaixo, igual, acima, desconhecido e mínimo ausente', async () => {
  const { minimumComparison } = await import('../src/artist-profile.mjs');
  const s = r1Seed(),
    artist = 'Luna Vale';
  for (const [fee, below] of [
    [450000, true],
    [500000, false],
    [550000, false],
    [null, false],
  ]) {
    const show = {
      artist,
      composition: { mode: fee == null ? 'global' : 'breakdown', fee, logistics: 150000 },
      price: 600000,
    };
    assert.equal(minimumComparison(s, show).below, below);
    assert.equal(minimumComparison(s, { ...show, minimumAgreedReference: null }).below, false);
  }
});

test('U2 · acordo zerado pode fechar no ato natural sem reaprovação de repasses', async () => {
  const { readyToClose, closeAgreed } = await import('../src/r1-agreement.mjs');
  const s = example(),
    { show } = findShow(s, id);
  s.production[id].entries = [];
  show.price = 0;
  show.composition = { mode: 'fee', fee: 0 };
  terms(s, id, { agreed: true });
  assert.equal(show.rights, undefined);
  assert.equal(readyToClose(s, id, finance, position(s, id)), true);
  const snapshot = closeAgreed(s, id, finance);
  assert.equal(snapshot.received, '0');
  assert.equal(snapshot.result, '0');
  assert.equal(show.rights.length, 1);
});
