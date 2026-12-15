import { acknowledgeImpact } from './commercial-impact-support.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDeal, addEvidence, blankShow } from '../src/domain.mjs';
import { changeScopes } from '../src/artist-profile.mjs';
import { accountReceipts, reviewSignal, saveReceipt } from '../src/receipts.mjs';
import { receiptPosition } from '../src/settlement.mjs';
import { r1Seed } from '../src/r1-demo.mjs';

function mixedAgreement(reversed = false, both = false) {
  const state = r1Seed();
  const shows = [['A', 'Duo Maré'], ['B', 'Luna Vale']].map(([id, artist]) => ({
    ...blankShow(), id, title: 'Show ' + id, artist, date: '2026-12-20', time: '18:00',
  }));
  const deal = addDeal(state, 'ana', { clientId: state.clients.find(c => c.owner === 'ana').id,
    terms: '', installments: [], total: '9000', shows: reversed ? shows.reverse() : shows });
  const scope = both ? ['A', 'B'] : ['A'];
  const evidence = addEvidence(state, deal, 'ana', { type: 'signal', scope, amount: '3000', paidAt: '2026-12-01' });
  if (!both) addEvidence(state, deal, 'ana', { type: 'contract', scope: ['B'], signed: true, file: 'B.txt' });
  return { state, deal, evidence };
}

for (const reversed of [false, true]) {
  for (const both of [false, true]) {
    test('G0-1 · ordem invertida ' + reversed + ', escopo misto ' + both, () => {
      for (const book of ['external', 'internal', 'unknown']) {
        for (const holder of [null, 'r1-vereda']) {
          for (const route of ['A', 'B']) {
            const { state, deal, evidence } = mixedAgreement(reversed, both);
            const scope = [...evidence.scope];
            const request = { status: 'confirmed', signalId: evidence.id };
            const originShow = book === 'unknown' ? null : 'A';
            if (book === 'external') evidence.receiptOrigin = { book, holder, originShow, reference: 'Extrato sintético' };
            else Object.assign(request, { book, holder, originShow });
            const a = deal.shows.find(s => s.id === 'A');
            acknowledgeImpact(token => changeScopes(state, 'A', 'admin', { assignment: a.productionAssignment, finance: 'internal' }, token));
            reviewSignal(state, route, 'finance', { signalId: evidence.id, status: 'missing' });
            assert.equal(deal.receipts?.length ?? 0, 0);
            for (const role of ['ana', 'bruno', 'artist', 'manager', 'lia']) {
              assert.throws(() => reviewSignal(state, route, role, request), /escopo/);
            }
            reviewSignal(state, route, 'finance', request);
            reviewSignal(state, route === 'A' ? 'B' : 'A', 'admin', request);
            const [entry] = deal.receipts;
            assert.equal(deal.receipts.length, 1);
            assert.deepEqual([entry.book, entry.holder, entry.originShow, entry.date, entry.amount, entry.signalId],
              [book, holder, originShow, '2026-12-01', 300000, evidence.id]);
            assert.deepEqual(evidence.scope, scope);
            assert.equal(entry.attributions, undefined);
            assert.deepEqual(deal.receiptReviews.map(r => r.status), ['missing', 'confirmed']);
            assert.equal(deal.receiptReviews[1].receiptId, entry.id);
            assert.equal(accountReceipts(deal, a).remaining, 600000n);
            for (const show of deal.shows) assert.equal(receiptPosition(deal, show).received, 0n);
          }
        }
      }
    });
  }
}

test('G0-1 · vínculo confirma o fato original e conserva autoria, data, titular e abrangência', () => {
  const { state, deal, evidence } = mixedAgreement();
  saveReceipt(state, 'A', 'admin', { requestId: 'extrato', amount: '2900', date: '2026-12-02', holder: 'r1-vereda' });
  const prior = structuredClone(deal.receipts[0]);
  reviewSignal(state, 'B', 'finance', { signalId: evidence.id, status: 'confirmed', existingId: prior.id });
  const [entry] = deal.receipts;
  assert.deepEqual(entry.previous, prior);
  for (const key of ['id', 'date', 'amount', 'originShow', 'by', 'at', 'book', 'holder']) assert.equal(entry[key], prior[key]);
  assert.deepEqual(deal.receiptReviews.map(r => [r.by, r.receiptId]), [['finance', prior.id]]);
  assert.equal(evidence.amount, 300000);
  assert.equal(accountReceipts(deal, deal.shows[0]).remaining, 610000n);
  assert.deepEqual(evidence.scope, ['A']);
});

test('G0-1 · complemento factual posterior autorizado, auditado e sem alteração do sinal', () => {
  const { state, deal, evidence } = mixedAgreement();
  const request = { status: 'confirmed', signalId: evidence.id };
  for (const invalid of [{ book: 'other' }, { holder: 'desconhecido' }, { originShow: 'p03-palco' }]) {
    assert.throws(() => reviewSignal(state, 'B', 'admin', { ...request, ...invalid }));
  }
  reviewSignal(state, 'B', 'finance', request);
  const prior = structuredClone(deal.receipts[0]);
  assert.deepEqual([prior.book, prior.holder, prior.originShow], ['unknown', null, null]);
  const fields = { receiptId: prior.id, date: prior.date, amount: '3000', reason: 'Extrato identificado',
    holder: 'r1-vereda', originShow: 'A', book: 'external' };
  assert.throws(() => saveReceipt(state, 'A', 'ana', fields));
  saveReceipt(state, 'A', 'admin', fields);
  const [entry] = deal.receipts;
  assert.deepEqual(entry.previous, prior);
  assert.deepEqual([entry.id, entry.by, entry.book, entry.holder, entry.originShow, entry.signalId],
    [prior.id, 'admin', 'external', 'r1-vereda', 'A', evidence.id]);
  assert.equal(entry.attributions, undefined);
});
