import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDeal, addEvidence, allShows, attachDraft, blankShow, cents, changePhase, clientsFor,
  editLocation, editSchedule, effectiveDate, findShow, markSignal, radar, status, suggestsOvernight, summary,
} from '../src/domain.mjs';
import { seed } from '../src/seed.mjs';

const fixture = (state, id) => findShow(state, id);
const signed = scope => ({ type: 'contract', scope, file: 'contrato-assinado-sintetico.txt', signed: true });
const signal = scope => ({ type: 'signal', scope, amount: '500,99', paidAt: '2026-11-29' });
const testShow = fields => ({ ...blankShow(), title: 'Mostra de Teste', artist: 'Luna Vale', ...fields });
const input = shows => ({ owner: 'ana', clientId: 'cliente-norte', terms: '', total: '', shows });

test('S20/S23: sinal exige valor e data, sem caixa ou segunda confirmação', () => {
  const state = seed();
  const deal = addDeal(state, 'ana', input([testShow({ date: '2026-12-05' })]));
  const [show] = deal.shows;
  assert.equal(status(show), 'negotiation');
  assert.throws(() => addEvidence(deal, 'ana', { ...signal([show.id]), paidAt: '' }), /data do pagamento/);
  assert.throws(() => addEvidence(deal, 'ana', { ...signal([show.id]), amount: 0 }), /valor positivo/);
  assert.throws(() => addEvidence(deal, 'ana', { ...signal([show.id]), amount: '0,003' }), /duas casas/);
  const entry = addEvidence(deal, 'ana', signal([show.id]));
  assert.equal(entry.by, 'ana');
  assert.ok(entry.at && entry.scope[0] === show.id);
  assert.equal(entry.amount, 50099);
  assert.equal(entry.check, 'pending');
  assert.equal(status(show), 'confirmed');
  assert.equal(show.time, '');
  assert.throws(() => addEvidence(deal, 'ana', signal([show.id])), /ao menos uma/);
  assert.equal(deal.evidence.length, 1);
});

test('S24: mero relato e rascunho falham, anexo assinado confirma, anexo posterior conserva confirmação', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'sessao');
  const { deal: second, show: already } = fixture(state, 'virada');
  assert.throws(() => addEvidence(deal, 'ana', { ...signed([show.id]), file: '' }), /Anexe/);
  assert.throws(() => addEvidence(deal, 'ana', { ...signed([show.id]), signed: false }), /Anexe/);
  attachDraft(deal, 'ana', 'rascunho-p01-sessao.txt');
  assert.throws(() => addEvidence(deal, 'ana', { ...signed([show.id]), file: 'rascunho-p01-sessao.txt' }), /rascunho/);
  assert.equal(status(show), 'negotiation');
  const entry = addEvidence(deal, 'ana', signed([show.id]));
  assert.equal(show.confirmedWith, entry.id);
  assert.equal(entry.amount, undefined);
  const original = already.confirmedWith;
  addEvidence(second, 'ana', signed([already.id]));
  assert.equal(already.confirmedWith, original);
  assert.equal(already.history.filter(item => item.label === 'Confirmação comercial registrada').length, 1);
});

test('S05/S26: sinal não localizado preserva compromisso, evidência e horário indefinido', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'virada');
  editSchedule(deal, show, 'ana', { date: show.date, time: '', duration: '', overnight: true });
  markSignal(deal, 'ana', 'sinal-virada', 'missing');
  assert.equal(deal.evidence[0].check, 'missing');
  assert.equal(status(show), 'confirmed');
  assert.equal(show.confirmedWith, 'sinal-virada');
  assert.equal(show.time, '');
  assert.equal(show.overnight, false);
  markSignal(deal, 'ana', 'sinal-virada', 'pending');
  assert.ok(show.history.some(item => /não localizado/.test(item.label)));
});

test('S80: limites da sugestão, opção explícita, virada civil de mês e ano', () => {
  assert.equal(suggestsOvernight('00:00'), true);
  assert.equal(suggestsOvernight('06:59'), true);
  assert.equal(suggestsOvernight('07:00'), false);
  const show = testShow({ date: '2026-12-31', time: '00:00' });
  assert.equal(effectiveDate(show), '2026-12-31');
  assert.equal(effectiveDate({ ...show, overnight: true }), '2027-01-01');
  assert.equal(effectiveDate({ date: '2028-02-29', time: '06:59', overnight: true }), '2028-03-01');
  assert.equal(effectiveDate({ ...show, time: '', overnight: true }), '2026-12-31');
});

test('S22/S81: sobreposição entre datas comerciais adjacentes, logística e coexistência', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'virada');
  const baseline = radar(show, allShows(state));
  assert.equal(baseline.find(alert => alert.other.id === 'amanhecer').kind, 'overlap');
  assert.ok(baseline.some(alert => alert.differentCity));
  const aurora = fixture(state, 'aurora').show;
  assert.equal(radar(aurora, allShows(state)).find(alert => alert.other.id === 'jardim').kind, 'same');
  const confirmedWith = show.confirmedWith;
  const typedEdit = { ...show, time: '05:00', duration: '60' };
  assert.ok(!radar(typedEdit, allShows(state)).some(alert => alert.kind === 'overlap'));
  editSchedule(deal, show, 'ana', { date: show.date, time: '05:00', duration: 60, overnight: true });
  assert.ok(!radar(show, allShows(state)).some(alert => alert.kind === 'overlap'));
  assert.equal(show.confirmedWith, confirmedWith);
  changePhase(deal, show, 'ana', 'postponed', 'Horário incompatível');
  assert.equal(radar(aurora, allShows(state)).some(alert => alert.other.id === show.id), false);
  assert.equal(deal.evidence.length, 1);
  assert.equal(show.history.at(-1).detail, 'Horário incompatível');
});

test('S81: horários indefinidos e duração desconhecida exigem verificar, artistas distintos isolados', () => {
  const show = testShow({ date: '2026-12-06', time: '18:00', duration: null });
  const noTime = testShow({ date: show.date, time: '', duration: 60 });
  const anotherArtist = testShow({ date: show.date, artist: 'Duo Maré' });
  assert.deepEqual(radar(show, [show, noTime, anotherArtist]).map(item => item.kind), ['unknown']);
});

test('S29/S30: escopo parcial e total, preço global sem rateio, impacto individual', () => {
  const state = seed();
  const deal = addDeal(state, 'ana', { ...input([
    testShow({ date: '2026-12-05' }), testShow({ date: '2026-12-06' }), testShow({ date: '2026-12-07' }),
  ]), total: '21000' });
  const [a, b, c] = deal.shows;
  addEvidence(deal, 'ana', { ...signal([a.id]), amount: '3000' });
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'negotiation', 'negotiation']);
  const entry = addEvidence(deal, 'ana', signed([a.id, b.id, c.id]));
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'confirmed', 'confirmed']);
  assert.notEqual(a.confirmedWith, entry.id);
  assert.equal(b.confirmedWith, entry.id);
  changePhase(deal, b, 'ana', 'canceled');
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'canceled', 'confirmed']);
  assert.equal(deal.total, 2100000);
  assert.ok(deal.shows.every(show => show.price === null));
  assert.equal(deal.evidence[0].amount, 300000);
});

test('S75/S27: fixture expirada recuperável e compromissos irmãos preservados', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'pacote-b');
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'expired', 'negotiation']);
  assert.throws(() => addEvidence(deal, 'ana', signed([show.id])), /ativas/);
  changePhase(deal, show, 'ana', 'active');
  editSchedule(deal, show, 'ana', { date: '2026-12-13', time: '', duration: null });
  assert.equal(show.id, 'pacote-b');
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'negotiation', 'negotiation']);
  assert.ok(show.history.find(item => item.label === 'Negociação expirada'));
});

test('S66/S70/S71: carteira, tentativas diretas, detalhe do artista e edição sem propagação', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'aurora');
  const common = summary(state, 'aurora', 'bruno');
  assert.equal(common.title, show.title);
  for (const key of ['clientId', 'price', 'artistValue', 'address', 'contact', 'evidence']) assert.ok(!(key in common));
  assert.equal(summary(state, 'aurora', 'artist').artistValue, 740000);
  assert.equal(summary(state, 'jardim', 'artist').artistValue, null);
  assert.equal(summary(state, 'sessao', 'artist'), null);
  assert.ok(clientsFor(state, 'bruno').every(client => client.owner === 'bruno'));
  assert.throws(() => addDeal(state, 'bruno', input([testShow({})])), /carteira/);
  const address = state.venues[0].address;
  assert.throws(() => editLocation(state, deal, show, 'bruno', show), /vendedor responsável/);
  assert.throws(() => editLocation(state, deal, show, 'manager', show), /vendedor responsável/);
  editLocation(state, deal, show, 'admin', { ...show, address: 'Endereço novo de teste' });
  assert.equal(state.venues[0].address, address);
  assert.equal(show.address, 'Endereço novo de teste');
  assert.equal(deal.evidence.length, 1);
  assert.equal(cents('9,99'), 999);
  assert.equal(cents(''), null);
});
