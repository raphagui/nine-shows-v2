import { acknowledgeImpact } from './commercial-impact-support.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { addEvidence, changePhase, editIdentity, editLocation, editSchedule, findShow, summary } from '../src/domain.mjs';
import { seed } from '../src/seed.mjs';
import {
  activeEntries, activePayments, assignProduction, balance, canEditProduction,
  canOpenFinance, canOpenProduction, deliver, financeList, importTeam, person, productionList,
  legacyShared, directPaymentQuote, entryPaymentDetails, markPaid, paid, paymentDivergence, peopleFor, productionRecord, receiver, registerPerson, removeEntry, sampleProof, saveDestination, saveEntry, savePayment, totals, undoPayment,
} from '../src/production.mjs';

import { accountReceipts, importLegacyReceipts, markReceived, reviewSignal, saveReceipt, undoReceipt } from '../src/receipts.mjs';
import { signalConference } from '../src/signals.mjs';

const entries = (state, id) => activeEntries(productionRecord(state, id));
const expenses = (state, id, input, role = 'lia', area = 'producao') =>
  saveEntry(state, id, role, area, { kind: 'expense', ...input });
const team = (state, id, input) => saveEntry(state, id, 'lia', 'producao', { kind: 'team', ...input });

test('S67/S96 · ambos os caminhos liberam os mesmos Shows; mudanças aparecem no ID original', () => {
  for (const type of ['signal', 'contract']) {
    const state = seed();
    const id = 'sessao';
    const { deal, show } = findShow(state, id);
    assert.equal(productionList(state, 'lia').some(item => item.id === id), false);
    const evidence = addEvidence(state, deal, 'ana', {
      type, scope: [id], paidAt: '2026-12-01', amount: '500', signed: true, file: 'amostra.txt',
    });
    assert.equal(productionList(state, 'lia').find(item => item.id === id).confirmedWith, evidence.id);
    assert.equal(financeList(state, 'finance').find(item => item.id === id).dealId, deal.id);
    if (type === 'signal') {
      reviewSignal(state, id, 'finance', { signalId: evidence.id, status: 'missing' });
      assert.equal(productionRecord(state, id).receipts.length, 0);
    }
    expenses(state, id, { requestId: 'ops', description: 'Táxi', amount: '15', funding: 'unknown' });
    editSchedule(state, deal, show, 'ana', { date: '2026-12-04', time: '02:30', overnight: true });
    editLocation(state, deal, show, 'ana', { venueId: 'solar', city: 'São Roque', address: 'Via do Ensaio', contact: '' });
    const actual = productionList(state, 'lia').find(item => item.id === id);
    assert.equal(actual.venueId, 'solar');
    assert.equal(actual.date, '2026-12-04');
    assert.equal(actual.overnight, true);
    assert.ok(actual.history.some(item => item.label === 'Horário e data ajustados'));
    assert.ok(actual.history.some(item => /local/i.test(item.label)));
    assert.equal(entries(state, id)[0].id, 'ops');
  }
});

test('S56/S57 · equipe 1.050 + despesas 150, comprovante opcional e ressarcimentos sem duplicação', () => {
  const state = seed();
  for (const [personId, amount] of [['lia', '300'], ['ivo', '200'], ['bia', '150'], ['rui', '150'], ['noa', '250']]) {
    team(state, 'aurora', { personId, amount, funding: 'due' });
  }
  expenses(state, 'aurora', { description: 'Uber', receiverId: 'lia', amount: '60', funding: 'refund', proof: sampleProof });
  expenses(state, 'aurora', { description: 'Efeitos', receiverId: 'bia', amount: '90', funding: 'refund' });
  const before = productionRecord(state, 'aurora');
  assert.deepEqual(totals(before), { team: 105000n, expenses: 15000n, cost: 120000n, paid: 0n, previouslyPaid: 0n, due: 120000n, unknown: 0, pending: 0 });
  deliver(state, 'aurora', 'lia');
  deliver(state, 'aurora', 'lia');
  const record = productionRecord(state, 'aurora');
  assert.equal(record.delivery.entries.length, 7);
  assert.equal(record.delivery.entries.find(entry => entry.description === 'Uber').proof.name, sampleProof.name);
  assert.equal(record.delivery.entries.find(entry => entry.description === 'Efeitos').proof, '');
  assert.deepEqual(record.entries.map(item => item.id), record.delivery.entries.map(item => item.id));
  assert.equal(record.history.filter(item => item.label === 'Prestação entregue ao Financeiro').length, 1);
  assert.throws(() => expenses(state, 'aurora', { description: 'Tardia' }), /entregue/);
});

test('S58 · equipe parcial, valores só por escolha, histórico e zero preservados', () => {
  const state = seed();
  for (const [personId, amount] of [['lia', '300'], ['ivo', '200'], ['bia', '150'], ['rui', '0']]) {
    team(state, 'jardim', { personId, amount, funding: 'due', description: 'Função de teste' });
  }
  expenses(state, 'jardim', { description: 'Uber', amount: '40', proof: sampleProof });
  savePayment(state, 'jardim', 'finance', { entryId: entries(state, 'jardim')[1].id, amount: '50', date: '2026-12-02' });
  const before = structuredClone(productionRecord(state, 'jardim'));
  const [lia, ivo, , rui, uber] = before.entries;
  assert.throws(() => importTeam(state, 'aurora', 'lia', { source: 'jardim', entries: [] }), /pelo menos/);
  assert.throws(() => importTeam(state, 'aurora', 'lia', { source: 'jardim', entries: [uber.id] }), /indisponível/);
  importTeam(state, 'aurora', 'lia', { source: 'jardim', entries: [lia.id, ivo.id] });
  importTeam(state, 'aurora', 'lia', { source: 'jardim', entries: [rui.id], copyAmounts: true });
  const after = entries(state, 'aurora');
  assert.deepEqual(after.map(item => [item.personId, item.amount, item.payments.length, item.proof, item.funding]),
    [['lia', null, 0, '', 'due'], ['ivo', null, 0, '', 'due'], ['rui', 0, 0, '', 'due']]);
  team(state, 'aurora', { id: after[1].id, personId: 'teo', amount: '200', funding: 'due' });
  assert.equal(entries(state, 'aurora')[1].personId, 'teo');
  assert.deepEqual(productionRecord(state, 'jardim'), before);
});

test('S59 · custo 2.380, pendência 380, recurso disponibilizado fora do custo', () => {
  const state = seed();
  expenses(state, 'aurora', { requestId: 'trip', description: 'Passagem', amount: '2000', receiverId: 'nine-organization' });
  expenses(state, 'aurora', { description: 'Uber', amount: '80', receiverId: 'lia' });
  team(state, 'aurora', { personId: 'ivo', description: 'Técnico', amount: '300' });
  assert.throws(() => savePayment(state, 'aurora', 'finance', { entryId: 'trip', amount: '2000', date: '2026-12-01' }), /não paga a si mesma/);
  assert.throws(() => savePayment(state, 'aurora', 'finance', { entryId: 'trip', amount: '2000', date: '2026-12-01', recipient: 'Companhia Fictícia' }), /já realizado/);
  savePayment(state, 'aurora', 'finance', { requestId: 'p1', entryId: 'trip', amount: '2000', date: '2026-12-01',
    recipient: 'Companhia Fictícia', already: true });
  const record = productionRecord(state, 'aurora');
  record.resources.push({ id: 'old-resource', amount: 10000, date: '2026-12-01' });
  assert.equal(totals(record).cost, 238000n);
  assert.equal(totals(record).due, 38000n);
  assert.equal(totals(record).paid, 200000n);
  assert.equal(record.entries[0].payments.length, 1);
  assert.equal(balance(record.entries[0]), 0n);
  assert.equal(record.resources[0].amount, 10000);
});

test('S35/S53/S18/S46 · entrega 2.000, custo tardio uma vez, parcial, destino e correção histórica', () => {
  const state = seed();
  team(state, 'aurora', { requestId: 't1', personId: 'ivo', amount: '500', funding: 'due' });
  expenses(state, 'aurora', { description: 'Passagem', amount: '1500', funding: 'nine' });
  savePayment(state, 'aurora', 'finance', { requestId: 'p1', entryId: 't1', amount: '200', date: '2026-12-02', destination: person(state, 'ivo').destination });
  saveReceipt(state, 'aurora', 'finance', { date: '2026-12-02', amount: '500', note: 'Recebimento de teste' });
  assert.equal(balance(entries(state, 'aurora')[0]), 30000n);
  deliver(state, 'aurora', 'lia');
  const delivery = structuredClone(productionRecord(state, 'aurora').delivery);
  for (let attempt = 0; attempt < 2; attempt++) expenses(state, 'aurora', { requestId: 'late', description: 'Tardia', amount: '150' }, 'finance', 'financeiro');
  assert.equal(totals(productionRecord(state, 'aurora')).cost, 215000n);
  expenses(state, 'aurora', { requestId: 'error', description: 'Duplicada por engano', amount: '200' }, 'finance', 'financeiro');
  removeEntry(state, 'aurora', 'finance', 'financeiro', 'error', 'Identificado equívoco');
  assert.equal(totals(productionRecord(state, 'aurora')).cost, 215000n);
  const historicalDestination = entries(state, 'aurora')[0].payments[0].destination;
  saveDestination(state, 'aurora', 'finance', 'financeiro', 'ivo', 'IVO-NOVO-TESTE');
  assert.equal(person(state, 'ivo').destination, 'IVO-NOVO-TESTE');
  assert.equal(entries(state, 'aurora')[0].payments[0].destination, historicalDestination);
  savePayment(state, 'aurora', 'finance', { entryId: 't1', paymentId: 'p1', date: '2026-12-02', amount: '190', note: 'Valor conferido' });
  const entry = entries(state, 'aurora')[0];
  assert.equal(entry.payments.length, 1);
  assert.equal(entry.payments[0].previous.amount, 20000);
  assert.equal(entry.payments[0].destination, historicalDestination);
  assert.equal(balance(entry), 31000n);
  assert.equal(delivery.cost, '200000');
  assert.deepEqual(productionRecord(state, 'aurora').delivery, delivery);
});

test('S47/D06.5 · custo comum anterior preservado, sem criar nova alocação', () => {
  const state = seed();
  expenses(state, 'aurora', { requestId: 'common', description: 'Transporte comum', receiverId: 'lia', amount: '100' });
  const original = entries(state, 'aurora')[0];
  original.shared = { target: 'virada', own: 6000, other: 4000 };
  original.allocations = [{ by: 'finance', at: '2026-12-02T00:00:00Z', previous: { target: 'virada', own: null, other: null } }];
  const snapshot = structuredClone(original);
  assert.throws(() => expenses(state, 'aurora', { id: 'common', description: 'Transporte comum', amount: '60' }, 'finance', 'financeiro'), /histórica/);
  assert.throws(() => removeEntry(state, 'aurora', 'finance', 'financeiro', 'common', 'Ignorar'), /correção/);
  assert.deepEqual(legacyShared(state, 'aurora')[0], { origin: 'aurora', entry: snapshot });
  assert.deepEqual(legacyShared(state, 'virada')[0], { origin: 'aurora', entry: snapshot });
  assert.equal(totals(productionRecord(state, 'aurora')).cost + totals(productionRecord(state, 'virada')).cost, 10000n);
  expenses(state, 'virada', { description: 'Despesa nova', amount: '10', shared: { target: 'aurora', own: 1000 } });
  assert.equal(entries(state, 'virada')[0].shared, undefined);
  deliver(state, 'aurora', 'lia');
  assert.deepEqual(legacyShared(state, 'virada')[0].entry, snapshot);
});

test('S32/S33/S70 · perfis, vínculos, papéis acumulados e modos sem pendência interna', () => {
  const state = seed();
  const show = findShow(state, 'aurora').show;
  assert.equal(canOpenProduction('lia', show), true);
  assert.equal(canOpenProduction('ivo', show), false);
  assert.equal(canOpenProduction('artist', show), true);
  assert.equal(canEditProduction(state, show, 'artist'), false);
  assert.equal(canOpenFinance('artist', show), false);
  assert.equal(canOpenFinance('manager', show), false);
  assert.equal(canEditProduction(state, show, 'admin'), true);
  assert.equal(canOpenFinance('admin', show), true);
  assert.equal(canOpenProduction('lia', findShow(state, 'serra').show), false);
  assert.equal(canOpenProduction('lia', findShow(state, 'lua').show), false);
  assert.equal(summary(state, 'amanhecer', 'lia'), null);
  assert.throws(() => assignProduction(state, 'aurora', 'ana', 'ivo'), /escopo/);
  assert.throws(() => saveDestination(state, 'aurora', 'ivo', 'producao', 'teo', 'INVÁLIDO'), /fora/);
  assignProduction(state, 'aurora', 'manager', 'dupla');
  assert.equal(canEditProduction(state, show, 'dupla'), true);
  assert.equal(canOpenFinance('dupla', show), false);
  assert.equal(canEditProduction(state, show, 'lia'), false);
  assert.throws(() => expenses(state, 'aurora', { description: 'Bloqueada' }), /escopo/);
});

test('A2/A4 · cadastro contextual, mesma identidade em Shows diferentes e sem mescla de homônimos', () => {
  const state = seed();
  const first = registerPerson(state, 'aurora', 'lia', 'producao', { name: 'Nome Inventado', destination: 'PIX-FICTICIO-A', destinationType: 'pix' });
  const second = registerPerson(state, 'aurora', 'lia', 'producao', { name: 'Nome Inventado', destination: 'OUTRO-TESTE', destinationType: 'other' });
  const without = registerPerson(state, 'aurora', 'lia', 'producao', { name: 'Fornecedor Fictício' });
  assert.notEqual(first.id, second.id);
  assert.equal(without.destination, '');
  team(state, 'aurora', { personId: first.id, receiverId: second.id, amount: '150', note: 'Recebedor acordado' });
  expenses(state, 'virada', { receiverId: first.id, description: 'Uber', amount: '44' });
  assert.equal(receiver(state, entries(state, 'virada')[0]).id, first.id);
  assert.equal(receiver(state, entries(state, 'aurora')[0]).id, second.id);
  assert.equal(receiver(state, entries(state, 'aurora')[0]).destinationType, 'other');
  assert.ok(peopleFor(state, 'aurora', 'lia', 'producao').some(profile => profile.id === without.id));
  assert.deepEqual(peopleFor(state, 'aurora', 'artist', 'producao'), []);
  assert.deepEqual(peopleFor(state, 'aurora', 'ivo', 'producao'), []);
  assert.throws(() => registerPerson(state, 'aurora', 'ana', 'producao', { name: 'Fora do escopo' }), /escopo/);
});

test('S53 · corrigir anotação Lia/Rui, preservar pagamento errado real e impedir baixa pela Produção', () => {
  const state = seed();
  team(state, 'aurora', { requestId: 'lia-cost', personId: 'lia', amount: '150' });
  team(state, 'aurora', { requestId: 'rui-cost', personId: 'rui', amount: '150' });
  const date = '2026-12-02';
  const draft = { requestId: 'error', entryId: 'rui-cost', amount: '150', date };
  assert.throws(() => savePayment(state, 'aurora', 'lia', draft), /escopo/);
  savePayment(state, 'aurora', 'finance', draft);
  assert.throws(() => undoPayment(state, 'aurora', 'finance', { entryId: 'rui-cost', paymentId: 'error', note: 'Erro' }), /Confirme/);
  undoPayment(state, 'aurora', 'finance', { entryId: 'rui-cost', paymentId: 'error', onlyWrongRecord: true, note: 'Anotado na pessoa errada' });
  savePayment(state, 'aurora', 'finance', { requestId: 'actual', entryId: 'lia-cost', amount: '150', date });
  const [lia, rui] = entries(state, 'aurora');
  assert.equal(balance(lia), 0n);
  assert.equal(balance(rui), 15000n);
  assert.equal(rui.payments.length, 1);
  assert.equal(activePayments(rui).length, 0);
  assert.equal(rui.payments[0].voided.by, 'finance');
  assert.equal(totals(productionRecord(state, 'aurora')).paid, 15000n);
  assert.equal(totals(productionRecord(state, 'aurora')).cost, 30000n);
  savePayment(state, 'aurora', 'finance', { requestId: 'never', entryId: 'rui-cost', amount: '35', date });
  undoPayment(state, 'aurora', 'finance', { entryId: 'rui-cost', paymentId: 'never', onlyWrongRecord: true, note: 'Transferência não ocorreu' });
  assert.equal(balance(entries(state, 'aurora')[1]), 15000n);
  savePayment(state, 'aurora', 'finance', { requestId: 'real-wrong', entryId: 'rui-cost', amount: '150', date, recipient: 'Outra Pessoa Fictícia' });
  const current = entries(state, 'aurora')[1];
  assert.equal(paid(current), 15000n);
  assert.equal(balance(current), 15000n);
  assert.equal(paymentDivergence(current), true);
  assert.throws(() => undoPayment(state, 'aurora', 'finance', { entryId: 'rui-cost', paymentId: 'real-wrong', onlyWrongRecord: true, note: 'Incompatível' }), /Preserve/);
  savePayment(state, 'aurora', 'finance', { requestId: 'real-excess', entryId: 'lia-cost', amount: '10', date });
  assert.equal(paid(entries(state, 'aurora')[0]), 16000n);
  assert.equal(balance(entries(state, 'aurora')[0]), -1000n);
  assert.equal(paymentDivergence(entries(state, 'aurora')[0]), true);
});

test('B3/B8 · eventual, snapshot exibido, saldo restante, idempotência, destino alterado e ausência de Pix', () => {
  const state = seed();
  expenses(state, 'aurora', { requestId: 'effects', description: 'Efeitos', recipient: '', receiverIdQuery: 'Efeitos de Teste',
    costDestination: 'PIX-LAB-001', costDestinationType: 'pix', amount: '500' });
  let entry = entries(state, 'aurora')[0];
  assert.equal(receiver(state, entry).name, 'Efeitos de Teste');
  assert.equal(entry.receiverId, '');
  assert.equal(state.receivers, undefined);
  savePayment(state, 'aurora', 'finance', { requestId: 'partial', entryId: 'effects', amount: '200', date: '2026-12-01', destination: 'PIX-LAB-001' });
  entry = entries(state, 'aurora')[0];
  const quote = JSON.stringify(directPaymentQuote(state, entry));
  expenses(state, 'aurora', { id: 'effects', description: 'Efeitos', receiverIdQuery: 'Efeitos de Teste',
    costDestination: 'PIX-LAB-NOVO', costDestinationType: 'pix', amount: '500' });
  const operation = { requestId: 'now', entryId: 'effects', quote, date: '2026-12-04' };
  assert.throws(() => markPaid(state, 'aurora', 'finance', operation), /destino atual/);
  assert.throws(() => markPaid(state, 'aurora', 'lia', operation), /escopo/);
  operation.quote = JSON.stringify(directPaymentQuote(state, entries(state, 'aurora')[0]));
  markPaid(state, 'aurora', 'finance', operation);
  markPaid(state, 'aurora', 'finance', operation);
  entry = entries(state, 'aurora')[0];
  assert.deepEqual(entry.payments.map(p => [p.amount, p.date, p.by, p.destination]),
    [[20000, '2026-12-01', 'finance', 'PIX-LAB-001'], [30000, '2026-12-04', 'finance', 'PIX-LAB-NOVO']]);
  assert.equal(entry.revisions[0].previous.receiverAtEntry.destination, 'PIX-LAB-001');
  assert.equal(balance(entry), 0n);
  assert.equal(directPaymentQuote(state, entry), null);
  undoPayment(state, 'aurora', 'finance', { ...operation, paymentId: 'now', note: 'Baixa em linha errada', onlyWrongRecord: true });
  assert.equal(balance(entries(state, 'aurora')[0]), 30000n);
  expenses(state, 'aurora', { requestId: 'no-pix', description: 'Sem Pix', receiverIdQuery: 'Fornecedor de teste', amount: '150' });
  assert.equal(directPaymentQuote(state, entries(state, 'aurora')[1]), null);
  savePayment(state, 'aurora', 'finance', { entryId: 'no-pix', date: '2026-12-03', amount: '150', recipient: 'Outro destinatário' });
  assert.equal(paymentDivergence(entries(state, 'aurora')[1]), true);
  assert.equal(balance(entries(state, 'aurora')[1]), 15000n);
  expenses(state, 'aurora', { requestId: 'linked', description: 'Reuso', receiverId: 'ivo', amount: '80' });
  const linked = entries(state, 'aurora')[2];
  const original = receiver(state, linked).destination;
  saveDestination(state, 'aurora', 'lia', 'producao', 'ivo', 'PIX-FICTICIO-ALTERADO');
  assert.equal(linked.receiverAtEntry.destination, original);
  // PF-C01: divergência entre snapshot e cadastro exige conferência contextual do destino efetivo (sem baixa direta)
  assert.equal(directPaymentQuote(state, linked), null);
  assert.throws(() => markPaid(state, 'aurora', 'finance', { requestId: 'stale-div', entryId: linked.id, quote: 'forged' }));
  savePayment(state, 'aurora', 'finance', {
    requestId: 'explicit-div',
    entryId: linked.id,
    date: '2026-12-03',
    amount: '80',
    destinationChoice: 'current',
    destinationVersion: entryPaymentDetails(state, linked).version,
    destination: 'PIX-FICTICIO-ALTERADO',
    destinationType: 'pix',
  });
  assert.equal(entries(state, 'aurora')[2].payments.at(-1).destination, 'PIX-FICTICIO-ALTERADO');
});

test('B7 · sinal confirmado uma vez, duas parcelas, complemento, excesso e correção sem alterar o acordo', () => {
  const state = seed();
  const { deal, show } = findShow(state, 'aurora');
  deal.installments = [{ id: 'p1', amount: 500000, date: '2026-12-02' }, { id: 'p2', amount: 750000 }];
  deal.evidence.push({ id: 'signal', type: 'signal', check: 'pending', scope: [show.id], amount: 200000, paidAt: '2026-12-01' });
  const terms = JSON.stringify({ installments: deal.installments, evidence: deal.evidence, price: show.price });
  let account = accountReceipts(deal, show);
  assert.equal(account.received, 0n);
  assert.equal(account.installments[0].quote, '');
  const input = { signalId: 'signal', status: 'confirmed', installmentId: 'p1' };
  reviewSignal(state, show.id, 'finance', input);
  reviewSignal(state, show.id, 'finance', input);
  account = accountReceipts(deal, show);
  assert.equal(account.entries.length, 1);
  assert.equal(account.received, 200000n);
  assert.equal(account.installments[0].remaining, 300000n);
  for (const installment of account.installments) {
    const mark = { installmentId: installment.id, quote: installment.quote, requestId: 'r-' + installment.id, date: '2026-12-04' };
    markReceived(state, show.id, 'finance', mark);
    markReceived(state, show.id, 'finance', mark);
  }
  account = accountReceipts(deal, show);
  assert.equal(account.received, 1250000n);
  assert.equal(account.remaining, 0n);
  assert.equal(account.entries.length, 3);
  saveReceipt(state, show.id, 'finance', { requestId: 'extra', amount: '20', date: '2026-12-02' });
  assert.equal(accountReceipts(deal, show).remaining, -2000n);
  assert.equal(accountReceipts(deal, show).links.length, 1);
  saveReceipt(state, show.id, 'finance', { receiptId: 'extra', amount: '25', date: '2026-12-03', reason: 'Digitação corrigida' });
  assert.equal(accountReceipts(deal, show).entries.at(-1).previous.amount, 2000);
  undoReceipt(state, show.id, 'finance', { receiptId: 'extra', onlyWrongRecord: true, reason: 'Sem crédito na conta' });
  assert.equal(accountReceipts(deal, show).remaining, 0n);
  assert.equal(JSON.stringify({ installments: deal.installments, evidence: deal.evidence, price: show.price }), terms);
  assert.throws(() => saveReceipt(state, show.id, 'ana', { amount: '20', date: '2026-12-02' }), /escopo/);
});

test('B7 · dois Shows, sinal parcial de escopo, vínculo sem duplicar e migração repetível', () => {
  const state = seed();
  const { deal, show } = findShow(state, 'pacote-a');
  const other = deal.shows.at(-1);
  const signal = deal.evidence.find(entry => entry.type === 'signal');
  other.confirmedWith = 'confirmação-separada';
  deal.installments = [{ id: 'global', amount: deal.total }];
  state.production = { [show.id]: { receipts: [{ id: 'mesmo', amount: signal.amount, date: signal.paidAt, by: 'finance' }] },
    [other.id]: { receipts: [{ id: 'mesmo', amount: 2500, date: '2026-12-04', by: 'finance' }] } };
  importLegacyReceipts(state);
  importLegacyReceipts(state);
  let account = accountReceipts(deal, other);
  assert.equal(account.entries.length, 2);
  assert.equal(account.links.length, 2);
  const migrated = account.entries[0];
  reviewSignal(state, other.id, 'finance', { signalId: signal.id, status: 'confirmed', installmentId: 'global', existingId: migrated.legacyKey });
  account = accountReceipts(deal, show);
  assert.deepEqual(accountReceipts(deal, other), account);
  assert.equal(account.received, BigInt(signal.amount + 2500));
  assert.equal(account.links.length, 1);
  assert.equal(account.entries[0].originShow, show.id);
  assert.deepEqual(signal.scope, [show.id]);
  assert.equal(show.price, null);
  assert.equal(other.confirmedWith, 'confirmação-separada');
  assert.equal(state.production[show.id].receipts.length, 1);
  undoReceipt(state, other.id, 'finance', { receiptId: migrated.legacyKey, onlyWrongRecord: true, reason: 'Crédito informado ainda não ocorreu' });
  const pending = accountReceipts(deal, show);
  assert.equal(pending.signals[0].status, 'pending');
  assert.equal(pending.received, 2500n);
  assert.equal(pending.installments[0].quote, '');
  reviewSignal(state, show.id, 'finance', { signalId: signal.id, status: 'confirmed', installmentId: 'global' });
  assert.equal(accountReceipts(deal, show).received, BigInt(signal.amount + 2500));
  deal.total = null;
  deal.installments = [{ id: 'global', percent: 300000 }];
  saveReceipt(state, other.id, 'finance', { amount: '100', date: '2026-12-04' });
  assert.equal(accountReceipts(deal, show).remaining, null);
  assert.equal(accountReceipts(deal, show).installments[0].quote, '');
});

test('B10 · ADMIN mantém titularidade, responsável e entrega, com autoria nas três áreas', () => {
  const state = seed();
  const { deal, show } = findShow(state, 'amanhecer');
  const confirmation = show.confirmedWith;
  const cost = { requestId: 'admin-tecnico', kind: 'team', personId: 'ivo', amount: '150', description: 'Luz' };
  editIdentity(deal, show, 'admin', 'Palco Amanhecer · ajuste');
  assert.equal(deal.owner, 'bruno');
  assert.equal(show.history.at(-1).by, 'admin');
  assert.equal(show.confirmedWith, confirmation);
  saveEntry(state, show.id, 'admin', 'producao', cost);
  assert.equal(show.productionAssignment, 'ivo');
  savePayment(state, show.id, 'admin', { requestId: 'admin-parcial', entryId: cost.requestId, date: '2026-12-02', amount: '50' });
  saveReceipt(state, show.id, 'admin', { requestId: 'admin-entrada', date: '2026-12-02', amount: '80' });
  assert.equal(deal.receipts[0].by, 'admin');
  deliver(state, show.id, 'admin');
  const original = structuredClone(productionRecord(state, show.id).delivery);
  assert.equal(original.by, 'admin');
  assert.equal(original.cost, '15000');
  assert.equal(original.entries[0].origin.by, 'admin');
  const late = { requestId: 'admin-despesa', description: 'Despesa eventual', amount: '40,50', receiverIdQuery: 'Fornecedor de teste',
    costDestination: 'CHAVE-TESTE', costDestinationType: 'pix' };
  for (const area of ['producao', 'financeiro']) {
    expenses(state, show.id, { ...late, requestId: late.requestId + area }, 'admin', area);
    assert.equal(productionRecord(state, show.id).history.at(-1).label, 'Complemento após a entrega');
  }
  expenses(state, show.id, { ...late, id: late.requestId + 'producao', amount: '41' }, 'admin');
  assert.equal(productionRecord(state, show.id).history.at(-1).label, 'Custo corrigido após a entrega');
  removeEntry(state, show.id, 'admin', 'financeiro', late.requestId + 'financeiro', 'Duplicata de teste');
  assert.equal(productionRecord(state, show.id).history.at(-1).label, 'Custo retirado após a entrega');
  assert.throws(() => removeEntry(state, show.id, 'admin', 'producao', cost.requestId, 'Não pode apagar fato'), /pagamento/);
  assert.throws(() => saveEntry(state, show.id, 'admin', 'producao', { ...cost, id: cost.requestId, personId: 'rui' }), /pagamento/);
  const quote = JSON.stringify(directPaymentQuote(state, entries(state, show.id)[0]));
  markPaid(state, show.id, 'admin', { requestId: 'admin-baixa', entryId: cost.requestId, quote, date: '2026-12-03' });
  savePayment(state, show.id, 'admin', { entryId: cost.requestId, paymentId: 'admin-parcial', amount: '50', date: '2026-12-01', note: 'Data corrigida' });
  assert.deepEqual(entries(state, show.id)[0].payments.map(p => [p.by, p.amount]), [['admin', 5000], ['admin', 10000]]);
  assert.equal(entries(state, show.id)[0].payments[0].previous.date, '2026-12-02');
  assert.equal(balance(entries(state, show.id)[0]), 0n);
  deliver(state, show.id, 'admin');
  deliver(state, show.id, 'ivo');
  assert.deepEqual(productionRecord(state, show.id).delivery, original);
  assert.equal(show.productionAssignment, 'ivo');
  for (const role of ['lia', 'ivo', 'manager', 'artist', 'ana', 'finance']) {
    assert.throws(() => saveEntry(state, show.id, role, 'producao', { ...cost, requestId: 'blocked' }), /escopo/);
  }
  for (const role of ['lia', 'ivo', 'manager', 'artist', 'ana']) {
    assert.throws(() => saveEntry(state, show.id, role, 'financeiro', cost), /escopo/);
  }
});

test('B10 · sem responsável, histórico e custo Nine pontual em gestão externa; sem entrega artificial', () => {
  const state = seed();
  const { show } = findShow(state, 'aurora');
  delete show.productionAssignment;
  const profile = registerPerson(state, show.id, 'admin', 'producao', { name: 'Fornecedor B10', destination: 'PIX-B10', destinationType: 'pix' });
  assert.equal(profile.by, 'admin');
  const cost = { description: 'Custo pontual', amount: '50', receiverId: profile.id };
  expenses(state, show.id, cost, 'admin');
  assert.throws(() => deliver(state, show.id, 'admin'), /Produção interna/);
  assert.equal(show.productionAssignment, undefined);
  for (const id of ['serra', 'lua']) {
    const external = findShow(state, id).show;
    const assignment = external.productionAssignment;
    assert.throws(() => expenses(state, id, cost, 'admin'), /responsabilidade da Nine/);
    assert.throws(() => expenses(state, id, cost, 'admin', 'financeiro'), /responsabilidade da Nine/);
    expenses(state, id, { ...cost, nineCost: true }, 'admin', id === 'serra' ? 'producao' : 'financeiro');
    assert.equal(entries(state, id)[0].origin.nineCost, true);
    assert.equal(entries(state, id)[0].receiverAtEntry.destination, 'PIX-B10');
    assert.throws(() => deliver(state, id, 'admin'), /Produção interna/);
    assert.throws(() => importTeam(state, id, 'admin', { source: 'aurora', entries: [] }), /individualmente/);
    assert.equal(external.productionAssignment, assignment);
    assert.equal(productionRecord(state, id).delivery, null);
    assert.equal(entries(state, id)[0].payments.length, 0);
  }
  const historical = findShow(state, 'expirada');
  addEvidence(state, historical.deal, 'admin', { type: 'contract', scope: [historical.show.id], historical: true, signed: true, file: 'amostra.txt' });
  expenses(state, historical.show.id, cost, 'admin');
  const negotiation = findShow(state, 'sessao');
  assert.throws(() => expenses(state, negotiation.show.id, cost, 'admin'), /escopo/);
  assert.throws(() => addEvidence(state, negotiation.deal, 'admin', { type: 'contract', scope: [negotiation.show.id], signed: false }), /Anexe/);
  assert.equal(negotiation.show.confirmedWith, null);
  const canceled = findShow(state, 'virada');
  acknowledgeImpact(token => changePhase(state, canceled.deal, canceled.show, 'admin', 'canceled', 'Cancelamento fictício', null, token));
  assert.equal(canOpenFinance('admin', canceled.show), true);
  assert.throws(() => expenses(state, canceled.show.id, cost, 'admin'), /escopo/);
  assert.throws(() => expenses(state, canceled.show.id, cost, 'admin', 'financeiro'), /escopo/);
  assert.throws(() => saveReceipt(state, canceled.show.id, 'admin', { amount: '50', date: '2026-12-02' }), /escopo/);
});

test('B11 · precedência do vínculo ativo, revisões R2, legado e inconsistência sem duplicar entrada', () => {
  const state = seed();
  const { deal, show } = findShow(state, 'virada');
  const evidence = deal.evidence[0];
  evidence.check = 'missing';
  const original = structuredClone(evidence);
  const conference = () => signalConference(deal, evidence);
  const request = status => ({ signalId: evidence.id, status });
  assert.equal(conference().status, 'missing');
  assert.throws(() => reviewSignal(state, show.id, 'ana', request('pending')), /escopo/);
  reviewSignal(state, show.id, 'finance', request('pending'));
  assert.equal(conference().status, 'pending');
  assert.equal(deal.receipts, undefined);
  saveReceipt(state, show.id, 'finance', { requestId: 'real', amount: '490', date: '2026-11-27' });
  reviewSignal(state, show.id, 'admin', { ...request('confirmed'), existingId: 'real' });
  reviewSignal(state, show.id, 'finance', request('confirmed'));
  assert.equal(deal.receipts.length, 1);
  assert.equal(conference().confirmed.amount, 49000);
  assert.equal(conference().confirmed.date, '2026-11-27');
  const linked = structuredClone(deal.receipts[0]);
  deal.receipts.push({ ...linked, id: 'outro' });
  assert.equal(conference().incoherent, true);
  assert.equal(conference().status, 'pending');
  assert.throws(() => reviewSignal(state, show.id, 'finance', request('confirmed')), /vinculados/);
  assert.equal(deal.receipts.length, 2);
  deal.receipts.pop();
  undoReceipt(state, show.id, 'admin', { receiptId: 'real', reason: 'Crédito anotado por engano', onlyWrongRecord: true });
  assert.equal(conference().returned, true);
  assert.equal(accountReceipts(deal, show).received, 0n);
  reviewSignal(state, show.id, 'finance', request('confirmed'));
  assert.equal(conference().status, 'confirmed');
  const confirmed = conference().confirmed;
  saveReceipt(state, show.id, 'finance', { receiptId: confirmed.id, amount: '505', date: '2026-11-28', reason: 'Ajustar para o fato real' });
  assert.equal(conference().confirmed.previous.amount, original.amount);
  assert.equal(conference().confirmed.amount, 50500);
  assert.equal(accountReceipts(deal, show).received, 50500n);
  assert.deepEqual(deal.evidence[0], original);
  assert.equal(show.confirmedWith, evidence.id);
});
