import assert from 'node:assert/strict';
import test from 'node:test';
import { addEvidence, findShow, money } from '../src/domain.mjs';
import { person, saveEntry, productionRecord, directPaymentQuote, markPaid, savePayment, removeEntry, balance } from '../src/production.mjs';
import { accountReceipts, reviewSignal, saveReceipt, undoReceipt, importLegacyReceipts } from '../src/receipts.mjs';
import { classify, economic, exactShares, saveParty, savePrices, saveVersion, versions } from '../src/economics.mjs';
import {
  attributeReceipt,
  auditClosedChanges,
  beginReview,
  closeAccount,
  position,
  recordEconomicPayment,
  recordRights,
  statement,
} from '../src/settlement.mjs';
import { artistPdf } from '../src/artist-pdf.mjs';
import { example, concert, finance, day, payRights, payCosts, settle, terms } from './settlement-fixtures.mjs';

const show = (s, id = concert) => findShow(s, id).show;
const record = (s, id = concert) => recordRights(s, id, finance, { reason: 'Acordo específico' });
const revision = (s, changes) => terms(s, concert, changes);
const expenses = (s) => productionRecord(s, concert).entries;
function costs(s, travel, team) {
  expenses(s)[0].amount = travel;
  expenses(s)[1].amount = team;
}
const sumRows = (rows) => rows.reduce((a, l) => a + l.amount, 0n);
test('A · identidades reutilizadas, cinco participantes, fração de 100%, vigência e registro tardio S45', () => {
  const s = example(),
    artist = show(s).artist,
    v1 = versions(s, artist)[0];
  const id = saveParty(s, finance, { name: 'Associação Sol', destination: '' });
  const list = [...v1.shares.map((x) => x.personId), id, 'teo'];
  const v2 = saveVersion(s, artist, finance, {
    effective: '2026-02-01',
    shares: list.map((personId) => ({ personId, percent: '20' })),
    artistPayee: v1.artistPayee,
  });
  assert.equal(economic(s, concert).version.id, v1.id);
  revision(s, { sold: '2026-01-10', versionId: '' });
  assert.equal(economic(s, concert).version.id, v1.id);
  revision(s, { sold: '2026-02-07', versionId: '' });
  assert.equal(economic(s, concert).version.id, v2.id);
  assert.equal(economic(s, concert).lines.filter((l) => l.kind === 'share').length, 5);
  revision(s, { sold: '2026-01-10', versionId: v2.id });
  assert.equal(economic(s, concert).version.id, v2.id);
  const v3 = saveVersion(s, artist, 'admin', {
    effective: '2026-03-01',
    shares: [{ personId: id, percent: '17,1234' }],
  });
  revision(s, { versionId: v3.id });
  assert.throws(() => record(s), /100%/);
  assert.throws(() =>
    saveVersion(s, artist, finance, { effective: '2026-04-01', shares: [{ personId: id, percent: '101' }] }),
  );
  for (const role of ['manager', 'ana', 'artist', 'lia']) {
    assert.throws(() => saveParty(s, role, { name: 'X' }));
    assert.throws(() => saveVersion(s, artist, role, { effective: day, shares: [] }));
    assert.throws(() => recordRights(s, concert, role, { reason: 'x' }));
  }
  assert.equal(person(s, id).destination, '');
});
test('B · S42, S41, S44, base original, sobra, déficit e pagamento sem dupla dedução', () => {
  const s = example();
  let p = economic(s, concert);
  assert.deepEqual(
    [p.gross, p.base, p.budget, p.travel, p.deductions.fee, p.deductions.commission, p.result],
    [1000000, 700000, 300000, 250000n, 70000n, 70000n, 530000n],
  );
  assert.deepEqual(
    p.lines
      .filter((l) => l.kind === 'share')
      .map((l) => l.amount)
      .sort((a, b) => Number(b - a)),
    [318000n, 132500n, 79500n],
  );
  assert.equal(sumRows(p.lines) + p.cost, 1000000n);
  costs(s, 350000, 0);
  assert.equal(economic(s, concert).result, 510000n);
  revision(s, { commission: '8' });
  p = economic(s, concert);
  assert.deepEqual([p.result, p.deductions.fee, p.deductions.commission], [524000n, 70000n, 56000n]);
  revision(s, { commission: '10' });
  costs(s, 250000, 30000);
  assert.equal(economic(s, concert).result, 580000n);
  costs(s, 250000, 50000);
  payCosts(s);
  assert.equal(economic(s, concert).result, 560000n);
});
test('B · S43 cachê integral, logística do cliente, global desconhecido, histórico pago e dados incompletos', () => {
  const s = example();
  show(s).price = 150000;
  costs(s, 10000, 20000);
  revision(s, { mode: 'fee', base: '1500' });
  assert.equal(economic(s, concert).result, 90000n);
  assert.equal(economic(s, concert).budget, null);
  expenses(s)[1].funding = 'nine';
  assert.equal(economic(s, concert).cost, 30000n);
  classify(s, concert, finance, {
    entryId: 'p03-transporte',
    category: 'external',
    reason: 'Cliente contratou e pagou diretamente',
  });
  assert.equal(directPaymentQuote(s, expenses(s)[0]), null);
  assert.equal(economic(s, concert).result, 100000n);
  revision(s, { mode: 'global', base: '' });
  assert.equal(economic(s, concert).result, null);
  assert.throws(() => record(s));
  revision(s, { mode: 'fee', base: '1500', fee: '' });
  assert.equal(economic(s, concert).deductions.fee, null);
  expenses(s)[1].amount = null;
  assert.ok(economic(s, concert).issues.some((i) => i.includes('valor a definir')));
});
test('B · S50 maior resto, empate por identidade, 1 centavo e estabilidade de permutação', () => {
  const shares = [333300, 333300, 333400].map((units, i) => ({ personId: 'p' + i, units }));
  assert.deepEqual(
    exactShares(10000n, shares).map((l) => l.amount),
    [3333n, 3333n, 3334n],
  );
  for (let n = 0n; n < 300n; n++) {
    assert.deepEqual(exactShares(n, shares), exactShares(n, [...shares].reverse()));
    assert.equal(sumRows(exactShares(n, shares)), n);
  }
  const five = ['e', 'd', 'c', 'b', 'a'].map((personId) => ({ personId, units: 200000 }));
  assert.equal(exactShares(1n, five).find((l) => l.amount === 1n).personId, 'a');
  for (const invalid of [[{ personId: 'x', units: 10 }], [], [...five, five[0]]])
    assert.throws(() => exactShares(1n, invalid));
  assert.throws(() => exactShares(-1n, five));
  assert.match(money(-1n), /−.*0,01/);
});
test('C · RF-04 −400, zero e custo tardio, direitos e fatos independentes da prévia', () => {
  const s = example();
  costs(s, 900000, 0);
  assert.equal(economic(s, concert).result, -40000n);
  assert.equal(economic(s, concert).lines.filter((l) => l.kind === 'share').length, 0);
  assert.throws(() => closeAccount(s, concert, finance));
  costs(s, 860000, 0);
  assert.equal(economic(s, concert).result, 0n);
  assert.throws(() => closeAccount(s, concert, finance));
  costs(s, 360000, 0);
  record(s);
  const own = position(s, concert).rows.find((r) => r.personId === economic(s, concert).version.artistPayee);
  recordEconomicPayment(s, concert, finance, {
    line: own.line,
    direct: true,
    quote: own.quote,
    date: day,
    requestId: 'paid-once',
  });
  costs(s, 410000, 0);
  const row = position(s, concert).rows.find((r) => r.line === own.line);
  assert.deepEqual([row.paid, row.right.amount, row.forecast.amount, row.quote], [300000n, '300000', '270000', null]);
  assert.throws(() => record(s), /acordo explícito/);
  assert.throws(() => closeAccount(s, concert, finance));
  assert.equal(show(s).economicPayments.length, 1);
});
test('C · Pix alterado, ação obsoleta, fato pré-constituição, parcial, correção e retirada específicas', () => {
  const s = example();
  let row = position(s, concert).rows[0];
  assert.throws(() =>
    recordEconomicPayment(s, concert, finance, { line: row.line, direct: true, date: day, quote: null }),
  );
  const data = {
    line: row.line,
    amount: '100',
    date: '2026-01-09',
    recipient: row.payee.name,
    destination: 'CONTA-ANTERIOR',
    destinationType: 'other',
    occurred: true,
    requestId: 'primeiro',
  };
  recordEconomicPayment(s, concert, finance, data);
  recordEconomicPayment(s, concert, finance, data);
  assert.equal(show(s).economicPayments[0].rightsId, null);
  record(s);
  row = position(s, concert).rows.find((r) => r.line === data.line);
  assert.equal(row.remaining, 60000n);
  saveParty(s, finance, { personId: row.personId, destination: 'NOVA-CHAVE', destinationType: 'pix' });
  assert.throws(() =>
    recordEconomicPayment(s, concert, finance, { line: row.line, direct: true, date: day, quote: row.quote }),
  );
  recordEconomicPayment(s, concert, finance, {
    ...data,
    requestId: 'corrigir',
    paymentId: 'primeiro',
    amount: '90',
    reason: 'Valor digitado errado',
  });
  assert.equal(show(s).economicPayments[0].previous.amount, 10000);
  assert.equal(show(s).economicPayments[0].previous.destination, 'CONTA-ANTERIOR');
  recordEconomicPayment(s, concert, finance, {
    line: data.line,
    paymentId: 'primeiro',
    undo: true,
    onlyWrongRecord: true,
    reason: 'Anotação não ocorreu',
  });
  assert.ok(show(s).economicPayments[0].voided);
  assert.equal(position(s, concert).rows.find((r) => r.line === data.line).paid, 0n);
});
test('D · fechamento, excesso, bloqueios, PDF próprio e revisão material versionada', () => {
  const s = example();
  assert.throws(() => closeAccount(s, concert, finance));
  settle(s);
  saveReceipt(s, concert, finance, { amount: '0,01', date: day, requestId: 'erro' });
  assert.throws(() => closeAccount(s, concert, finance), /excedente/);
  undoReceipt(s, concert, finance, { receiptId: 'erro', onlyWrongRecord: true, reason: 'Digitação duplicada' });
  const snap = closeAccount(s, concert, finance),
    original = JSON.stringify(snap);
  const bytes = artistPdf(statement(s, concert, 'artist', 1));
  assert.equal(Buffer.from(bytes).subarray(0, 8).toString(), '%PDF-1.4');
  assert.equal(closeAccount(s, concert, finance).id, snap.id);
  for (const role of ['manager', 'ana', 'lia']) {
    assert.throws(() => closeAccount(s, concert, role));
    assert.throws(() => statement(s, concert, role, 1));
  }
  assert.throws(() => revision(s, { fee: '9' }));
  saveParty(s, 'admin', { personId: snap.artistPayee, destination: 'TROCA-POSTERIOR', destinationType: 'pix' });
  assert.deepEqual(artistPdf(statement(s, concert, 'artist', 1)), bytes);
  beginReview(s, concert, finance, 'Custo tardio');
  saveEntry(s, concert, 'admin', 'financeiro', { kind: 'team', requestId: 'tardio', personId: 'ivo', amount: '100' });
  assert.throws(() => closeAccount(s, concert, finance));
  assert.equal(JSON.stringify(show(s).closures[0]), original);
  assert.deepEqual(artistPdf(statement(s, concert, 'artist', 1)), bytes);
  // Correção legítima do custo informado, sem alterar os pagamentos efetivos.
  saveEntry(s, concert, finance, 'financeiro', { kind: 'team', id: 'tardio', personId: 'ivo', amount: '0' });
  assert.equal(closeAccount(s, concert, finance).version, 2);
  assert.equal(JSON.stringify(show(s).closures[0]), original);
});
test('D · sinal pendente, pagador/credor idênticos, externo e cancelado sem fechamento inferido', () => {
  const s = example();
  settle(s);
  const d = findShow(s, concert).deal;
  d.evidence.push({ id: 's', scope: [concert], type: 'signal', amount: 100, date: day, check: 'pending' });
  assert.throws(() => closeAccount(s, concert, finance), /sinal/);
  reviewSignal(s, concert, finance, { signalId: 's', status: 'missing' });
  revision(s, { payer: 'nine-organization' });
  const fee = position(s, concert).rows.find((r) => r.kind === 'fee');
  assert.equal(fee.quote, null);
  assert.throws(() =>
    recordEconomicPayment(s, concert, finance, {
      line: fee.line,
      date: day,
      amount: '1',
      recipient: 'Nine Shows',
      destination: 'x',
      occurred: true,
    }),
  );
  assert.throws(()=>revision(s,{scope:'external'}),/ADMIN/);
  terms(s,concert,{scope:'external'},'admin');
  assert.equal(economic(s, concert).result, null);
  assert.throws(() => closeAccount(s, concert, finance));
  show(s).phase = 'canceled';
  assert.throws(() => record(s));
  assert.throws(() => closeAccount(s, concert, finance));
});
test('E · S49 preço e depósito independentes, pacote parcial e fechamento individual', () => {
  const s = example(),
    a = 'p03-a',
    b = 'p03-b',
    d = findShow(s, a).deal;
  const before = structuredClone(d);
  saveReceipt(s, a, finance, { book:'internal',holder:show(s,a).economicTerms.at(-1).holder, amount: '5000', date: day, requestId: 'deposito' });
  assert.equal(economic(s, a).result, null);
  const agreement = { values: { [a]: '3500', [b]: '1500' }, reason: 'Valores individualizados pactuados' };
  assert.throws(() => savePrices(s, a, 'ana', agreement));
  savePrices(s, a, 'manager', agreement);
  assert.equal(d.total, before.total);
  assert.equal(show(s, a).price, null);
  for (const [id, n] of [
    [a, '3500'],
    [b, '1500'],
  ])
    terms(s, id, { mode: 'fee', base: n });
  record(s, a);
  payRights(s, a);
  assert.throws(() => closeAccount(s, a, finance), /atribuição/);
  assert.throws(() =>
    attributeReceipt(s, a, finance, { ...agreement, receiptId: 'deposito', values: { [a]: '3500', [b]: '1500,01' } }),
  );
  attributeReceipt(s, a, finance, { ...agreement, receiptId: 'deposito' });
  assert.equal(accountReceipts(d, show(s, a)).received, 500000n);
  assert.equal(d.receipts.length, 1);
  const snap = closeAccount(s, a, finance);
  assert.equal(snap.received, '350000');
  assert.throws(() => closeAccount(s, b, finance));
  const doc = statement(s, a, 'artist', 1);
  assert.doesNotMatch(JSON.stringify(doc), /encerramento|500000|150000|PIX|destination|NINE-SHOWS-TESTE/i);
  const prior = structuredClone(s);
  saveEntry(s, b, finance, 'financeiro', { kind: 'team', personId: 'ivo', amount: '12' });
  auditClosedChanges(prior, s, finance);
  assert.equal(show(s, a).financialReview, null);
  const original = structuredClone(s);
  attributeReceipt(s, a, finance, { ...agreement, receiptId: 'deposito', values: { [a]: '3400', [b]: '1500' } });
  auditClosedChanges(original, s, finance);
  assert.equal(show(s, a).financialReview.version, 1);
  assert.deepEqual(statement(s, a, 'artist', 1), doc);
  settle(s, b, false);
  assert.throws(() => statement(s, b, 'artist', 1));
});
test('E · sinal parcial B11 e migração idempotente preservam origem e escopo', () => {
  const s = example(),
    id = 'pacote-a',
    d = findShow(s, id).deal;
  reviewSignal(s, id, finance, { signalId: 'sinal-pacote', status: 'confirmed' });
  const receipt = d.receipts[0];
  assert.throws(
    () => attributeReceipt(s, id, finance, { receiptId: receipt.id, values: { 'pacote-b': '1' }, reason: 'x' }),
    /escopo/,
  );
  attributeReceipt(s, id, finance, { receiptId: receipt.id, values: { [id]: '3000' }, reason: 'Sinal da abertura' });
  importLegacyReceipts(s);
  const original = structuredClone(s);
  importLegacyReceipts(s);
  assert.deepEqual(s, original);
  assert.equal(d.receipts.length, 1);
});
test('C/D · titular efetivo ausente ou externo bloqueia conclusão sem apagar o depósito', () => {
  const s = example();
  settle(s);
  const { deal } = findShow(s, concert);
  const entry = deal.receipts[0];
  delete entry.holder;
  assert.throws(() => closeAccount(s, concert, finance), /titular efetivo/);
  const correct = (holder) =>
    saveReceipt(s, concert, finance, {
      receiptId: entry.id,
      date: entry.date,
      amount: '10000',
      holder,
      reason: 'Titular conferido no documento',
    });
  correct('bia');
  assert.throws(() => closeAccount(s, concert, finance), /titular efetivo/);
  correct(economic(s, concert).terms.payer);
  assert.equal(deal.receipts.length, 1);
  assert.equal(deal.receipts[0].previous.holder, 'bia');
  assert.equal(closeAccount(s, concert, finance).version, 1);
});
test('C/D · fato econômico anterior à composição, pagamento sem vínculo e beneficiário substituído', () => {
  const s = example(),
    base = economic(s, concert);
  revision(s, { mode: 'global', base: '' });
  recordEconomicPayment(s, concert, finance, {
    kind: 'commission',
    personId: 'teo',
    amount: '100',
    date: day,
    recipient: 'Teo Lima',
    destination: 'RECIBO-TESTE',
    occurred: true,
    reason: 'Comissão paga antes da composição',
  });
  assert.equal(position(s, concert).rows[0].paid, 10000n);
  assert.equal(position(s, concert).rows[0].quote, null);
  revision(s, { mode: 'breakdown', base: '7000', logistics: '3000', commissionPerson: 'teo' });
  record(s);
  assert.equal(position(s, concert).rows.find((r) => r.kind === 'commission').remaining, 60000n);
  revision(s, { commissionPerson: base.terms.commission.personId });
  recordRights(s, concert, finance, { reason: 'Titulares acordaram a mudança', reagreed: true });
  payRights(s);
  payCosts(s);
  saveReceipt(s, concert, finance, { date: day, amount: '10000' });
  assert.throws(() => closeAccount(s, concert, finance), /Teo Lima/);
});
test('D/E · alteração comum reabre só o Show afetado e PDFs de artista alheio ficam inacessíveis', () => {
  const s = example(),
    a = 'p03-a',
    b = 'p03-b';
  const input = { values: { [a]: '3500', [b]: '1500' }, reason: 'Acordo individualizado' };
  savePrices(s, a, 'admin', input);
  saveReceipt(s, a, finance, { date: day, amount: '5000', requestId: 'entrada', book:'internal',holder:show(s,a).economicTerms.at(-1).holder });
  for (const [id, base] of [
    [a, '3500'],
    [b, '1500'],
  ])
    terms(s, id, { mode: 'fee', base });
  attributeReceipt(s, a, finance, { ...input, receiptId: 'entrada' });
  for (const id of [a, b]) {
    settle(s, id, false);
    closeAccount(s, id, finance);
  }
  assert.throws(() => statement(s, b, 'artist', 1));
  const bytes = artistPdf(statement(s, a, 'artist', 1));
  attributeReceipt(s, a, finance, { ...input, receiptId: 'entrada', values: { [a]: '3500', [b]: '1400' } });
  assert.ok(show(s, b).financialReview);
  assert.equal(show(s, a).financialReview, null);
  assert.deepEqual(artistPdf(statement(s, a, 'artist', 1)), bytes);
});

test('S51–55 · R$ 20.000, sinal de 3.000 e complemento de 4.000, pagamento antecipado, correção e quitação', () => {
  const s=example();
  const {deal,show:unit}=findShow(s,concert);
  unit.price=2000000;
  revision(s,{mode:'fee',base:'20000'});
  deal.installments=[{id:'um',amount:1000000,date:day},{id:'dois',amount:1000000,date:'2026-12-15'}];
  unit.confirmedWith=null;
  deal.evidence=[];
  const signal=addEvidence(s,deal,'ana',{type:'signal',scope:[concert],paidAt:day,amount:'3000',requestId:'entrada-inicial'});
  costs(s,540000,100000);
  const p=expenses(s)[1];
  savePayment(s,concert,finance,{entryId:p.id,amount:'400',date:day,destination:'IVO-TESTE'});
  assert.equal(balance(expenses(s)[1]),60000n);
  payCosts(s);
  assert.equal(position(s,concert).received,0n);
  assert.equal(economic(s,concert).cost,640000n);
  const receiverId = Object.values(s.receivers).find(p => p.name === 'Operadora Palco · laboratório').id;
  reviewSignal(s,concert,finance,{signalId:signal.id,status:'confirmed',book:'internal',holder:receiverId});
  reviewSignal(s,concert,finance,{signalId:signal.id,status:'confirmed'});
  assert.equal(accountReceipts(deal,unit).remaining,1700000n);
  saveReceipt(s,concert,finance,{book:'internal',holder:receiverId,amount:'4000',date:day});
  assert.equal(accountReceipts(deal,unit).remaining,1300000n);
  saveReceipt(s,concert,finance,{book:'internal',holder:receiverId,amount:'5000',date:day});
  assert.equal(accountReceipts(deal,unit).remaining,800000n);
  assert.deepEqual(deal.installments.map(i=>i.amount),[1000000,1000000]);
  const forecast=economic(s,concert).result;
  saveEntry(s,concert,finance,'financeiro',{kind:'expense',requestId:'digitado',description:'Custo anotado em duplicidade',amount:'200'});
  assert.equal(economic(s,concert).result,forecast-20000n);
  removeEntry(s,concert,finance,'financeiro','digitado','Correção de anotação duplicada');
  assert.equal(economic(s,concert).result,forecast);
  record(s);payRights(s);assert.throws(()=>closeAccount(s,concert,finance),/Recebimento/);
  saveReceipt(s,concert,finance,{book:'internal',holder:receiverId,amount:'8000',date:day});
  assert.equal(closeAccount(s,concert,finance).gross,2000000);
  const before=structuredClone(s);
  saveEntry(s,'p03-b',finance,'financeiro',{kind:'expense',description:'Despesa ordinária conforme acordo externo',amount:'800'});
  auditClosedChanges(before,s,finance);assert.equal(unit.financialReview,null);
});
test('RF-04 · resultado zero admite quitação comprovada de todos os débitos da amostra', () => {
  const s=example();costs(s,860000,0);settle(s);
  const snap=closeAccount(s,concert,finance);
  assert.equal(snap.result,'0');
  assert.equal(snap.rows.filter(r=>r.kind==='share').flatMap(r=>r.payments).length,0);
  assert.equal(snap.received,'1000000');
});
