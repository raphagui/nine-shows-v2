import assert from 'node:assert/strict';
import test from 'node:test';
import { addEvidence, editLocation, editSchedule, findShow, markSignal, summary } from '../src/domain.mjs';
import { seed } from '../src/seed.mjs';
import {
  activeEntries, activePayments, assignProduction, balance, canEditProduction,
  canOpenFinance, canOpenProduction, deliver, financeList, importTeam, person, productionList,
  legacyShared, paid, paymentDivergence, peopleFor, productionRecord, receiver, registerPerson, removeEntry, sampleProof, saveCashNote, saveDestination, saveEntry, savePayment, totals, undoPayment,
} from '../src/production.mjs';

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
      markSignal(deal, 'ana', evidence.id, 'missing');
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
  assert.throws(() => saveCashNote(state, 'aurora', 'finance', { kind: 'resources' }), /Somente recebimentos/);
});

test('S35/S53/S18/S46 · entrega 2.000, custo tardio uma vez, parcial, destino e correção histórica', () => {
  const state = seed();
  team(state, 'aurora', { requestId: 't1', personId: 'ivo', amount: '500', funding: 'due' });
  expenses(state, 'aurora', { description: 'Passagem', amount: '1500', funding: 'nine' });
  savePayment(state, 'aurora', 'finance', { requestId: 'p1', entryId: 't1', amount: '200', date: '2026-12-02', destination: person(state, 'ivo').destination });
  saveCashNote(state, 'aurora', 'finance', { kind: 'receipts', date: '2026-12-02', amount: '500', note: 'Recebimento de teste' });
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
