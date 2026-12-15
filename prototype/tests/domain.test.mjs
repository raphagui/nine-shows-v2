import { acknowledgeImpact } from './commercial-impact-support.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDeal, addEvidence, allShows, amountInput, calculateInstallments, attachDraft, availability, blankShow, cents, changePhase, clientsFor, commercialValue, componentTotal, correctHistoricalSchedule, createClient, createVenue,
  editAgreement, editIdentity, editLocation, editSchedule, effectiveDate, findShow, isDate, parseLocalDate, radar, readQuote, replaceClient, status, suggestsOvernight, summary,
} from '../src/domain.mjs';
import { seed } from '../src/seed.mjs';
import { reviewSignal } from '../src/receipts.mjs';
import { signalConference } from '../src/signals.mjs';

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
  assert.throws(() => addEvidence(state, deal, 'ana', { ...signal([show.id]), paidAt: '' }), /data do pagamento/);
  assert.throws(() => addEvidence(state, deal, 'ana', { ...signal([show.id]), amount: 0 }), /valor positivo/);
  assert.throws(() => addEvidence(state, deal, 'ana', { ...signal([show.id]), amount: '0,003' }), /duas casas/);
  const entry = addEvidence(state, deal, 'ana', signal([show.id]));
  assert.equal(entry.by, 'ana');
  assert.ok(entry.at && entry.scope[0] === show.id);
  assert.equal(entry.amount, 50099);
  assert.equal(entry.check, 'pending');
  assert.equal(status(show), 'confirmed');
  assert.equal(show.time, '');
  assert.throws(() => addEvidence(state, deal, 'ana', signal([show.id])), /ao menos uma/);
  assert.equal(deal.evidence.length, 1);
});

test('S24: mero relato e rascunho falham, anexo assinado confirma, anexo posterior conserva confirmação', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'sessao');
  const { deal: second, show: already } = fixture(state, 'virada');
  assert.throws(() => addEvidence(state, deal, 'ana', { ...signed([show.id]), file: '' }), /Anexe/);
  assert.throws(() => addEvidence(state, deal, 'ana', { ...signed([show.id]), signed: false }), /Anexe/);
  attachDraft(deal, 'ana', 'rascunho-p01-sessao.txt');
  assert.throws(() => addEvidence(state, deal, 'ana', { ...signed([show.id]), file: 'rascunho-p01-sessao.txt' }), /rascunho/);
  assert.equal(status(show), 'negotiation');
  const entry = addEvidence(state, deal, 'ana', signed([show.id]));
  assert.equal(show.confirmedWith, entry.id);
  assert.equal(entry.amount, undefined);
  const original = already.confirmedWith;
  addEvidence(state, second, 'ana', signed([already.id]));
  assert.equal(already.confirmedWith, original);
  assert.equal(already.history.filter(item => item.label === 'Confirmação comercial registrada').length, 1);
});

test('S05/S26: sinal não localizado preserva compromisso, evidência e horário indefinido', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'virada');
  editSchedule(state, deal, show, 'ana', { date: show.date, time: '', duration: '', overnight: true });
  const evidence = structuredClone(deal.evidence[0]);
  reviewSignal(state, show.id, 'finance', { signalId: evidence.id, status: 'missing' });
  assert.equal(signalConference(deal, evidence).status, 'missing');
  assert.deepEqual(deal.evidence[0], evidence);
  assert.equal(status(show), 'confirmed');
  assert.equal(show.confirmedWith, 'sinal-virada');
  assert.equal(show.time, '');
  assert.equal(show.overnight, false);
  reviewSignal(state, show.id, 'finance', { signalId: evidence.id, status: 'pending' });
  assert.equal(signalConference(deal, evidence).status, 'pending');
  assert.ok(deal.receiptReviews.some(item => item.status === 'missing' && item.by === 'finance'));
  assert.equal(deal.receipts, undefined);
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
  editSchedule(state, deal, show, 'ana', { date: show.date, time: '05:00', duration: 60, overnight: true });
  assert.ok(!radar(show, allShows(state)).some(alert => alert.kind === 'overlap'));
  assert.equal(show.confirmedWith, confirmedWith);
  acknowledgeImpact(token => changePhase(state, deal, show, 'ana', 'postponed', 'Horário incompatível', null, token));
  assert.equal(radar(aurora, allShows(state)).some(alert => alert.other.id === show.id), false);
  assert.equal(deal.evidence.length, 1);
  assert.match(show.history.at(-1).detail, /Horário incompatível/);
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
  addEvidence(state, deal, 'ana', { ...signal([a.id]), amount: '3000' });
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'negotiation', 'negotiation']);
  const entry = addEvidence(state, deal, 'ana', signed([a.id, b.id, c.id]));
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'confirmed', 'confirmed']);
  assert.notEqual(a.confirmedWith, entry.id);
  assert.equal(b.confirmedWith, entry.id);
  changePhase(state, deal, b, 'ana', 'canceled');
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'canceled', 'confirmed']);
  assert.equal(deal.total, 2100000);
  assert.ok(deal.shows.every(show => show.price === null));
  assert.equal(deal.evidence[0].amount, 300000);
});

test('S75/S27: fixture expirada recuperável e compromissos irmãos preservados', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'pacote-b');
  assert.deepEqual(deal.shows.map(status), ['confirmed', 'expired', 'negotiation']);
  assert.throws(() => addEvidence(state, deal, 'ana', signed([show.id])), /ativas/);
  changePhase(state, deal, show, 'ana', 'active', '', { date: '' });
  editSchedule(state, deal, show, 'ana', { date: '2026-12-13', time: '', duration: null });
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

test('R01: recuperação exige decisão nova, e sinal tardio pode ficar no histórico', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'pacote-b');
  const oldDate = show.date;
  assert.throws(() => changePhase(state, deal, show, 'ana', 'active'), /explicitamente/);
  assert.throws(() => changePhase(state, deal, show, 'ana', 'active', '', { date: oldDate }), /fechamento histórico/);
  assert.throws(() => changePhase(state, deal, show, 'ana', 'active', '', { date: '2026-12-01' }), /dia de teste/);
  const evidence = addEvidence(state, deal, 'ana', { ...signal([show.id]), historical: true });
  assert.equal(evidence.historical, true);
  assert.equal(show.phase, 'historical');
  assert.equal(show.date, oldDate);
  assert.equal(show.confirmedWith, evidence.id);
  assert.equal(status(deal.shows[0]), 'confirmed');
  assert.equal(status(deal.shows[2]), 'negotiation');

  const standalone = fixture(state, 'expirada');
  changePhase(state, standalone.deal, standalone.show, 'ana', 'active', '', { date: '' });
  assert.equal(standalone.show.id, 'expirada');
  assert.equal(standalone.show.date, '');
  assert.equal(standalone.show.priorSchedule.date, '2026-11-28');
  assert.throws(() => editSchedule(state, standalone.deal, standalone.show, 'ana', { date: '2026-11-28' }), /dia de teste/);
  assert.throws(() => addEvidence(state, standalone.deal, 'ana', signed([standalone.show.id])), /data do evento/);
});

test('R02: adiar libera Agenda, reagendar requer fato novo e preserva confirmação', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'virada');
  const evidence = show.confirmedWith;
  acknowledgeImpact(token => changePhase(state, deal, show, 'ana', 'postponed', '', null, token));
  assert.equal(show.date, '');
  assert.equal(show.priorSchedule.date, '2026-12-02');
  assert.equal(show.priorSchedule.overnight, true);
  assert.throws(() => changePhase(state, deal, show, 'ana', 'active', '', { date: '' }), /data acordada/);
  assert.throws(() => changePhase(state, deal, show, 'ana', 'active', '', { date: '2026-12-02' }), /novamente acordada/);
  acknowledgeImpact(token => changePhase(state, deal, show, 'ana', 'active', '', { date: '2026-12-02', time: '05:30', retainDate: true, overnight: true }, token));
  assert.equal(status(show), 'confirmed');
  assert.equal(show.id, 'virada');
  assert.equal(show.confirmedWith, evidence);
  assert.equal(deal.evidence.length, 1);
  assert.equal(show.history.filter(entry => entry.label === 'Confirmação comercial registrada').length, 1);
});

test('R03: intervalo do fim ao próximo início, incluindo D+1 e fim desconhecido', () => {
  const a = testShow({ date: '2026-12-02', time: '18:00', duration: 240, city: 'São Paulo' });
  const b = testShow({ date: a.date, time: '22:10', duration: 60, city: 'Campinas' });
  const [close] = radar(b, [a]);
  assert.equal(close.kind, 'near');
  assert.equal(close.available, 10);
  assert.equal(close.differentCity, true);
  const earlier = { ...a, time: '23:00', duration: 240 };
  const later = { ...b, date: '2026-12-03', time: '03:10' };
  assert.equal(radar(later, [earlier])[0].available, 10);
  assert.equal(radar({ ...later, time: '01:10' }, [{ ...earlier, duration: null }])[0].kind, 'unknown');
});

test('R05: DD/MM/AAAA e data impossível permanecem distintas', () => {
  assert.equal(parseLocalDate('02/12/2026'), '2026-12-02');
  assert.equal(parseLocalDate('01/01/2027'), '2027-01-01');
  assert.equal(isDate(parseLocalDate('31/02/2026')), false);
  assert.equal(isDate(parseLocalDate('29/02/2028')), true);
});

test('R07: corrige o registro e o acordo sem alterar carteira, identidade ou evidência', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'pacote-a');
  const snapshot = structuredClone({ clients: state.clients, evidence: deal.evidence, sibling: deal.shows[2] });
  const changes = { clientId: 'cliente-norte', total: '22000', price: '', artistValue: '4710,25', terms: 'Termos corrigidos' };
  assert.throws(() => editAgreement(state, deal, show, 'bruno', changes), /vendedor responsável/);
  assert.throws(() => editAgreement(state, deal, show, 'ana', { ...changes, clientId: 'cliente-leste' }), /carteira/);
  assert.throws(() => editAgreement(state, deal, show, 'ana', { ...changes, artistValue: '2,001' }), /casas decimais/);
  assert.equal(deal.total, 2100000);
  acknowledgeImpact(token => editAgreement(state, deal, show, 'admin', changes, token));
  editIdentity(deal, show, 'ana', 'Circuito Brisa corrigido');
  assert.equal(show.id, 'pacote-a');
  assert.equal(show.title, 'Circuito Brisa corrigido');
  assert.equal(show.price, null);
  assert.equal(show.artistValue, 471025);
  assert.equal(deal.total, 2200000);
  assert.match(deal.history[0].detail, /Projeto Jardim Sonoro.*Coletivo Prisma/);
  assert.deepEqual({ clients: state.clients, evidence: deal.evidence, sibling: deal.shows[2] }, snapshot);
});

test('S82: restrição inequívoca somente na nova confirmação; bordas ficam explícitas', () => {
  const state = seed();
  const deal = addDeal(state, 'ana', { ...input([
    testShow({ date: '2026-12-06', time: '18:00', duration: 60 }),
    testShow({ date: '2026-12-06', time: '18:00', duration: 60, artist: 'Duo Maré' }),
  ]) });
  const [a, b] = deal.shows;
  assert.equal(availability(state, a).definite, true);
  assert.equal(availability(state, { ...a, time: '' }).definite, false);
  assert.equal(availability(state, { ...a, overnight: true }).definite, false);
  assert.equal(availability(state, { ...a, time: '23:30' }).definite, false);
  assert.throws(() => addEvidence(state, deal, 'ana', signal([a.id])), /indisponível/);
  assert.throws(() => addEvidence(state, deal, 'ana', signed([a.id, b.id])), /indisponível/);
  assert.equal(deal.evidence.length, 0);
  assert.deepEqual(deal.shows.map(status), ['negotiation', 'negotiation']);
  addEvidence(state, deal, 'ana', signed([b.id]));
  assert.equal(status(b), 'confirmed');
  const original = fixture(state, 'aurora');
  state.unavailability.push({ artist: original.show.artist, date: original.show.date });
  addEvidence(state, original.deal, 'ana', signed([original.show.id]));
  assert.equal(status(original.show), 'confirmed');
  assert.equal(original.show.confirmedWith, 'contrato-aurora');
});

test('R1-A: impede edição retroativa como nova alocação e permite correção factual auditável', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'virada');
  const before = structuredClone(deal.evidence);
  acknowledgeImpact(token => changePhase(state, deal, show, 'ana', 'postponed', '', null, token));
  acknowledgeImpact(token => changePhase(state, deal, show, 'ana', 'active', '', { date: '2026-12-07', time: '18:00' }, token));
  const past = { date: '2026-11-28', time: '18:00', duration: '60' };
  assert.throws(() => editSchedule(state, deal, show, 'ana', past), /correção histórica/);
  assert.equal(show.date, '2026-12-07');
  correctHistoricalSchedule(deal, show, 'ana', past, 'Data de ocorrência corrigida');
  const history = show.history.length;
  correctHistoricalSchedule(deal, show, 'ana', past);
  assert.equal(show.history.length, history);
  assert.equal(show.phase, 'historical');
  assert.equal(show.date, past.date);
  assert.equal(show.priorSchedule.date, '2026-12-07');
  assert.equal(show.id, 'virada');
  assert.equal(show.confirmedWith, 'sinal-virada');
  assert.deepEqual(deal.evidence, before);
});

test('R1-B: edição e reagendamento não criam compromisso inequívoco em 06/12', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'virada');
  const unavailable = { date: '2026-12-06', time: '18:00', duration: '60' };
  assert.throws(() => editSchedule(state, deal, show, 'ana', unavailable), /indisponível/);
  assert.equal(show.date, '2026-12-02');
  editLocation(state, deal, show, 'ana', { ...show, contact: 'producao@example.test' });
  assert.equal(show.contact, 'producao@example.test');
  acknowledgeImpact(token => changePhase(state, deal, show, 'ana', 'postponed', '', null, token));
  assert.throws(() => changePhase(state, deal, show, 'ana', 'active', '', unavailable), /indisponível/);
  assert.equal(show.phase, 'postponed');
  assert.equal(show.priorSchedule.date, '2026-12-02');
  acknowledgeImpact(token => changePhase(state, deal, show, 'ana', 'active', '', { ...unavailable, date: '2026-12-07' }, token));
  assert.equal(show.confirmedWith, 'sinal-virada');
  assert.equal(deal.evidence.length, 1);
  state.unavailability.push({ artist: show.artist, date: show.date });
  editSchedule(state, deal, show, 'ana', { ...show, duration: '90' });
  assert.equal(show.duration, 90);
  assert.equal(status(show), 'confirmed');
});

test('S68 · catálogo contextual autoriza carteira própria e local comum', () => {
  const state = seed();
  const client = createClient(state, 'ana', 'ana', { name: 'Cliente Sintético', contact: 'carteira@example.test' });
  assert.equal(clientsFor(state, 'ana').at(-1), client);
  assert.ok(!clientsFor(state, 'bruno').includes(client));
  assert.throws(() => createClient(state, 'bruno', 'ana', { name: 'Outro', contact: '' }), /carteira/);
  assert.equal(createClient(state, 'admin', 'bruno', { name: 'Cliente de teste ADMIN', contact: '' }).owner, 'bruno');
  const local = createVenue(state, 'ana', { name: 'Sala comum', city: 'Campinas', address: 'Praça Cenário' });
  const draft = { ...input([testShow({ venueId: local.id })]), clientId: 'cliente-leste' };
  const deal = addDeal(state, 'bruno', draft);
  assert.equal(deal.shows[0].venueId, local.id);
  assert.equal(state.venues.find(item => item.id === local.id).name, 'Sala comum');
  assert.throws(() => createVenue(state, 'artist', { name: 'Outro', city: '', address: '' }), /Comercial/);
});

test('D04/S12 · composição comercial e centavos preservam fatos independentes', () => {
  const state = seed();
  const global = addDeal(state, 'ana', input([testShow({ price: '10.000,00', pricingMode: 'global' })])).shows[0];
  const split = addDeal(state, 'ana', input([testShow({ price: '', pricingMode: 'breakdown', fee: '7.000,00', logistics: '3.000,00' })]));
  const show = split.shows[0];
  assert.equal(commercialValue(global), 1000000);
  assert.equal(show.price, null);
  assert.equal(commercialValue(show), 1000000);
  editAgreement(state, split, show, 'ana', { price: '9.999,99', pricingMode: 'breakdown',
    fee: '7.000,00', logistics: '3.000,00', artistValue: '', terms: 'Total divergente informado' });
  assert.equal(commercialValue(show), 999999);
  assert.equal(componentTotal(show.composition), 1000000);
  assert.match(show.history.at(-1).detail, /9\.999,99/);
  const [incomplete, client, fee] = [
    { price: '', pricingMode: 'breakdown', fee: '7.000,00', logistics: '' },
    { price: '', pricingMode: 'client', fee: '7.000,01', logistics: '9.999' },
    { price: '', pricingMode: 'fee', fee: '7.000,01' },
  ].map(fields => addDeal(state, 'ana', input([testShow(fields)])).shows[0]);
  assert.equal(commercialValue(incomplete), null);
  assert.equal(client.composition.logistics, 999900);
  assert.equal(commercialValue(client), 700001);
  assert.equal(commercialValue(fee), 700001);
  assert.equal(cents('90.071.992.547.409,91'), Number.MAX_SAFE_INTEGER);
  assert.throws(() => cents('90.071.992.547.409,92'), /limite/);
});

test('S23 · parcelas pactuadas independentes do sinal e reenvio do mesmo ato', () => {
  const state = seed();
  const draft = { ...input([testShow({ date: '2026-12-12', price: '5.000,00' })]),
    installments: [{ amount: '2.000,00', date: '2026-12-02' }, { amount: '3.000,00', date: '' }, { amount: '', date: '' }] };
  const deal = addDeal(state, 'ana', draft);
  assert.equal(addDeal(state, 'ana', draft), deal);
  const [show] = deal.shows;
  const payload = { ...signal([show.id]), requestId: 'teste-mesmo-ato', amount: '500,00' };
  const entry = addEvidence(state, deal, 'ana', payload);
  assert.equal(addEvidence(state, deal, 'ana', payload), entry);
  assert.equal(entry.amount, 50000);
  assert.equal(entry.check, 'pending');
  assert.equal(deal.evidence.length, 1);
  assert.deepEqual(deal.installments.map(item => item.amount), [200000, 300000]);
  const revision = { price: '5.000,00', artistValue: '', terms: 'Parcela com data a confirmar',
    installments: [{ amount: '', date: '2026-12-10' }] };
  acknowledgeImpact(token => editAgreement(state, deal, show, 'ana', revision, token));
  assert.deepEqual(deal.installments, [{ amount: null, date: '2026-12-10' }]);
  assert.match(deal.history.findLast(entry => entry.label === 'Dados do acordo corrigidos').detail, /Parcelas acordadas/);
  assert.equal(show.confirmedWith, entry.id);
  assert.equal(deal.evidence[0].amount, 50000);
});

test('S86: rascunho sem cliente não vira Show nem confirmação em nenhuma via', () => {
  const state = seed();
  const draft = { ...input([testShow({ date: '2026-12-10' })]), clientId: '' };
  const count = state.deals.length;
  assert.throws(() => addDeal(state, 'ana', draft), { field: 'clientId' });
  assert.throws(() => addDeal(state, 'ana', { ...draft, clientId: 'cliente-leste' }), /carteira/);
  assert.throws(() => addDeal(state, 'admin', { ...draft, clientId: 'cliente-leste' }), /carteira/);
  assert.equal(state.deals.length, count);
  assert.equal(draft.shows[0].date, '2026-12-10');

  const legacy = fixture(state, 'sessao');
  legacy.deal.clientId = '';
  const scope = [legacy.show.id];
  assert.throws(() => addDeal(state, 'ana', input([legacy.show])), /Abra a ficha/);
  assert.throws(() => addEvidence(state, legacy.deal, 'ana', signal(scope)), { field: 'clientId' });
  assert.throws(() => addEvidence(state, legacy.deal, 'ana', signed(scope)), { field: 'clientId' });
  assert.equal(status(legacy.show), 'negotiation');
  assert.deepEqual(legacy.deal.evidence, []);
  replaceClient(state, legacy.deal, 'ana', 'cliente-norte');
  addEvidence(state, legacy.deal, 'ana', signed(scope));
  assert.equal(status(legacy.show), 'confirmed');
});

test('S87: troca antes e depois de sinal ou contrato conserva identidade, fatos e contatos', () => {
  for (const proof of [signal, signed]) {
    const state = seed();
    const owner = 'ana';
    const deal = addDeal(state, owner, input([testShow({ date: '2026-12-12', price: '5000' })]));
    const [show] = deal.shows;
    const id = show.id;
    acknowledgeImpact(token => replaceClient(state, deal, owner, 'cliente-jardim', token));
    const entry = addEvidence(state, deal, owner, proof([id]));
    Object.assign(show, { contact: 'jardim@example.test', contactSourceClientId: 'cliente-jardim' });
    const saved = structuredClone(entry);
    assert.throws(() => replaceClient(state, deal, owner, ''), { field: 'clientId' });
    assert.throws(() => replaceClient(state, deal, owner, 'cliente-leste'), /carteira/);
    assert.throws(() => replaceClient(state, deal, 'bruno', 'cliente-leste'), /responsável/);
    const change = acknowledgeImpact(token => replaceClient(state, deal, owner, 'cliente-norte', token));
    assert.equal(change.previous.id, 'cliente-jardim');
    assert.equal(change.next.id, 'cliente-norte');
    assert.equal(show.contact, 'agenda-prisma@example.test');
    assert.equal(show.id, id);
    assert.equal(show.confirmedWith, saved.id);
    assert.equal(show.price, 500000);
    assert.equal(show.date, '2026-12-12');
    assert.equal(status(show), 'confirmed');
    assert.deepEqual(deal.evidence, [saved]);
    assert.equal(saved.clientAtRecord.id, 'cliente-jardim');
    assert.equal(deal.history.at(-1).by, owner);
    assert.ok(deal.history.at(-1).at);
    const total = deal.history.length;
    assert.equal(replaceClient(state, deal, owner, 'cliente-norte'), null);
    assert.equal(deal.history.length, total);
    editLocation(state, deal, show, owner, { ...show, contact: 'contato-producao@example.test' });
    acknowledgeImpact(token => replaceClient(state, deal, owner, 'cliente-jardim', token));
    assert.equal(show.contact, 'contato-producao@example.test');
    assert.equal(show.contactSourceClientId, null);
  }
});

test('S87 pacote: troca de cliente comum conserva irmãos, escopo do sinal e outros acordos', () => {
  const state = seed();
  const { deal } = fixture(state, 'pacote-a');
  const old = structuredClone(deal.shows);
  const evidence = structuredClone(deal.evidence);
  const unrelated = fixture(state, 'virada').deal.clientId;
  const contacts = structuredClone(state.clients);
  acknowledgeImpact(token => replaceClient(state, deal, 'ana', 'cliente-norte', token));
  assert.equal(deal.clientId, 'cliente-norte');
  assert.equal(deal.total, 2100000);
  assert.deepEqual(deal.shows.map(({ commercialFinanceNotices, ...member }) => member), old);
  assert.deepEqual(deal.evidence, evidence);
  assert.equal(fixture(state, 'virada').deal.clientId, unrelated);
  assert.deepEqual(state.clients, contacts);
  const notMyDeal = fixture(state, 'amanhecer').deal;
  assert.throws(() => replaceClient(state, notMyDeal, 'admin', 'cliente-norte'), /carteira/);
});

test('S88 · cadastro sintético mantém zeros, caracteres e canais separados', () => {
  const state = seed();
  const intl = { name: 'Collectif Étude', telephone: '+1 202 555 0142', email: 'atelier@example.test',
    documentType: 'Registro', documentNumber: '00-SINT-CA', documentCountry: 'Canadá',
    country: 'Canadá', postalCode: 'H0H 0H0', street: 'Rue Synthétique', number: '003B' };
  assert.throws(() => createClient(state, 'bruno', 'ana', intl), /carteira/);
  const client = createClient(state, 'ana', 'ana', intl);
  const venue = createVenue(state, 'ana', { ...intl, city: 'Montréal', region: 'Québec' });
  const domestic = createClient(state, 'admin', 'bruno', { name: 'Companhia Sintética',
    country: 'Brasil', documentType: 'CPF de teste', documentNumber: 'CPF-SINT-002', postalCode: '01234-000' });
  const sparse = createVenue(state, 'ana', { name: 'Local a detalhar' });
  assert.equal(client.document.documentNumber, '00-SINT-CA');
  assert.equal(client.telephone, '+1 202 555 0142');
  assert.equal(client.email, 'atelier@example.test');
  assert.equal(domestic.postalAddress.postalCode, '01234-000');
  assert.equal(domestic.postalAddress.region, '');
  assert.equal(venue.postalAddress.number, '003B');
  assert.equal(venue.city, 'Montréal · Québec');
  assert.equal(venue.document, undefined);
  assert.equal(sparse.postalAddress.postalCode, '');
  assert.ok(!clientsFor(state, 'bruno').includes(client));

  const [show] = addDeal(state, 'ana', { ...input([testShow({ venueId: venue.id,
    venueTelephone: '+1 202 555 0143', venueEmail: venue.email })]), clientId: client.id }).shows;
  const deal = findShow(state, show.id).deal;
  const snapshot = structuredClone(venue);
  editLocation(state, deal, show, 'ana', { ...show, venueTelephone: '+1 202 555 0144' });
  assert.deepEqual(venue, snapshot);
  assert.equal(show.venueTelephone, '+1 202 555 0144');
  assert.equal(summary(state, show.id, 'bruno').venueTelephone, undefined);
});

test('S89 · domínio normaliza hora completa e preserva desconhecido e entrada inválida', () => {
  for (const [raw, expected] of [['', ''], ['1', '01:00'], ['01', '01:00'], ['0130', '01:30'], ['05:30', '05:30'], ['00:00', '00:00']]) {
    const state = seed();
    const [show] = addDeal(state, 'ana', input([testShow({ date: '2026-12-31', time: raw })])).shows;
    assert.equal(show.time, expected);
    assert.equal(show.overnight, false);
    assert.equal(effectiveDate(show), '2026-12-31');
  }
  for (const invalid of ['25:70', '130', '01:', '00:8']) {
    const state = seed();
    const draft = input([testShow({ date: '2026-12-31', time: invalid })]);
    assert.throws(() => addDeal(state, 'ana', draft), /horário válido/);
    assert.equal(draft.shows[0].time, invalid);
  }
});

test('S83–85 · condições opcionais comuns ao acordo e preservação da nota anterior', () => {
  const state = seed();
  const draft = { ...input([testShow({ date: '2026-12-10' }), testShow({ date: '2026-12-11' })]),
    specialConditions: { exclusivityScope: 'Somente primeira apresentação', exclusivityStart: '10/12/2026',
      riderMode: 'Personalizado neste acordo', soundcheckTime: '1', rehearsal: 'Nota sintética anterior\nSegunda linha' } };
  const deal = addDeal(state, 'ana', draft);
  assert.equal(deal.specialConditions.exclusivityStart, '2026-12-10');
  assert.equal(deal.specialConditions.soundcheckTime, '01:00');
  assert.ok(deal.shows.every(show => !show.specialConditions));
  const entry = addEvidence(state, deal, 'ana', signal([deal.shows[0].id]));
  const proof = structuredClone(entry);
  editAgreement(state, deal, deal.shows[0], 'ana', { price: '', artistValue: '', terms: '',
    specialConditions: { ...deal.specialConditions, rehearsalContext: 'Ensaio de teste', rehearsalTime: '1530' } });
  assert.equal(deal.specialConditions.rehearsal, 'Nota sintética anterior\nSegunda linha');
  assert.equal(deal.specialConditions.rehearsalTime, '15:30');
  assert.deepEqual(entry, proof);
});

test('S94 · edição sem artistValue conserva o valor e a projeção autorizada', () => {
  const state = seed();
  const { deal, show } = findShow(state, 'aurora');
  const history = structuredClone(show.history);
  const evidence = structuredClone(deal.evidence);
  editAgreement(state, deal, show, 'ana', { price: '12.401,12', terms: deal.terms });
  assert.equal(show.artistValue, 740000);
  assert.equal(show.price, 1240112);
  assert.deepEqual(show.history.slice(0, history.length), history);
  assert.doesNotMatch(show.history.at(-1).detail, /Valor do artista/);
  assert.deepEqual(deal.evidence, evidence);
  assert.equal(summary(state, 'aurora', 'artist').artistValue, 740000);
  assert.equal(Object.hasOwn(summary(state, 'aurora', 'bruno'), 'artistValue'), false);

  const [newShow] = addDeal(state, 'ana', input([testShow({})])).shows;
  assert.equal(newShow.artistValue, null);
});

test('S97 · parcelas em centavos, resíduo na última calculada e casos parciais', () => {
  const percentages = (...values) => values.map(percent => ({ source: 'percent', percent }));
  const calc = (total, ...values) => calculateInstallments(percentages(...values), total);
  assert.deepEqual(calc(800000, '30', '30', '40').items.map(item => item.amount), [240000, 240000, 320000]);
  const thirds = calc(10000, '33,3333', '33,3333', '33,3334');
  assert.deepEqual(thirds.items.map(item => item.amount), [3333, 3333, 3334]);
  assert.equal(thirds.adjustment, 1n);
  assert.deepEqual(calc(1, '50', '50').items.map(item => item.amount), [1, 0]);
  assert.equal(calc(1, '50', '50', '0').sum, 2n);
  assert.equal(calc(1, '50', '50', '0').adjustment, 0n);
  assert.equal(calc(0, '100').items[0].amount, 0);
  assert.equal(calc(null, '100').items[0].amount, null);
  assert.equal(calc(null, '100').items[0].percent, 1000000);
  assert.equal(calc(Number.MAX_SAFE_INTEGER, '100').items[0].amount, Number.MAX_SAFE_INTEGER);
  const mixed = calculateInstallments([{ amount: '8,11' }, ...percentages('50', '10,5')], 10000);
  assert.deepEqual(mixed.items.map(item => item.amount), [811, 5000, 1050]);
  assert.equal(mixed.adjustment, 0n);
  assert.throws(() => calc(10000, '5a10'), /percentual/);
  assert.throws(() => calc(Number.MAX_SAFE_INTEGER, '120'), /limite/);
});

test('S97 · salvar parcelas antigas e alterar total não recalcula fatos pactuados', () => {
  const state = seed();
  const base = { ...input([testShow({ price: '8000' })]), installments: [
    { id: 'parcela-a', source: 'percent', percent: '30', date: '2026-12-10' }, { amount: '4000', date: '' },
  ] };
  const deal = addDeal(state, 'ana', base);
  assert.deepEqual(deal.installments.map(item => item.amount), [240000, 400000]);
  const saved = structuredClone(deal.installments);
  editAgreement(state, deal, deal.shows[0], 'ana', { price: '9000', terms: '', installments: [
    { id: 'parcela-a', source: 'saved', amount: '2400', date: '2026-12-10' },
    { id: 'anterior-2', source: 'saved', amount: '4000' },
  ] });
  assert.deepEqual(deal.installments.map(item => item.amount), [240000, 400000]);
  assert.equal(deal.installments[0].percent, saved[0].percent);
  assert.ok(!deal.history.some(entry => entry.detail.includes('Parcelas acordadas')));
  const packageDraft = { ...base, total: '', shows: [testShow({ price: '8000' }), testShow({ price: '8000' })] };
  assert.equal(addDeal(state, 'ana', packageDraft).installments[0].amount, null);
  const withGlobal = addDeal(state, 'ana', { ...packageDraft, total: '8000', shows: [testShow({}), testShow({})] });
  assert.equal(withGlobal.installments[0].amount, 240000);
  assert.equal(withGlobal.shows.length, 2);
});

test('S98 · inteiros, formatos pt-BR, limites e telefone internacional', () => {
  for (const text of ['8000', '8000,00', '8.000', '8.000,00']) assert.equal(cents(text), 800000);
  assert.equal(amountInput(cents('1500,5')), '1.500,50');
  assert.equal(amountInput(Number.MAX_SAFE_INTEGER), '90.071.992.547.409,91');
  assert.equal(amountInput(cents('')), '');
  assert.equal(amountInput(cents('0')), '0,00');
  assert.throws(() => cents('8a000'), /casas decimais/);
  assert.throws(() => cents('90.071.992.547.409,92'), /limite/);
  const state = seed();
  assert.throws(() => createClient(state, 'ana', 'ana', { name: 'Teste', telephone: '+1 A 22' }), /telefone/);
  assert.equal(createVenue(state, 'ana', { name: 'Teste', telephone: '+351 (21) 000-0000', number: '12B' }).postalAddress.number, '12B');
});

test('S97 R4.3 · teto exato, zero, total em aberto, arredondamento e escopo do pacote', () => {
  const state = seed();
  const draft = (price, installments, fields = {}) => ({
    ...input([testShow({ price, ...fields })]), installments,
  });
  const fixed = (...values) => values.map(amount => ({ amount }));
  const ratio = (...values) => values.map(percent => ({ source: 'percent', percent }));
  for (const value of ['4999,99', '5000']) assert.equal(addDeal(state, 'ana', draft('5000', fixed(value))).installments[0].amount, cents(value));
  for (const [price, plan, error] of [
    ['5000', fixed('5000,01'), /0,01/], ['5000', fixed('1000', '2000', '3000'), /1\.000,00/],
    ['0', fixed('0,01'), /0,01/], ['', ratio('50,0001', '50'), /100,0001%/],
    ['5000', [...fixed('2500,01'), ...ratio('50')], /0,01/],
    ['0,01', ratio('50', '50', '0'), /0,01/],
  ]) assert.throws(() => addDeal(state, 'ana', draft(price, plan)), error);
  assert.equal(addDeal(state, 'ana', draft('0', fixed('0'))).installments[0].amount, 0);
  assert.equal(addDeal(state, 'ana', draft('', fixed('6000'), {
    adaptivePricing: true, pricingMode: 'breakdown', fee: '5000',
  })).installments[0].amount, 600000);
  assert.equal(addDeal(state, 'ana', draft('', ratio('50'))).installments[0].amount, null);
  assert.deepEqual(addDeal(state, 'ana', draft('100', ratio('33,3333', '33,3333', '33,3334')))
    .installments.map(item => item.amount), [3333, 3333, 3334]);
  const packet = { ...input([testShow({ price: '5000' }), testShow({ price: '5000' })]), installments: fixed('5000,01') };
  assert.throws(() => addDeal(state, 'ana', { ...packet, total: '5000' }), /0,01/);
  assert.equal(addDeal(state, 'ana', packet).installments[0].amount, 500001);
});

test('S97 R4.3 · divergência anterior admite reparo gradual e preserva fatos no acordo', () => {
  const state = seed();
  const { deal, show } = fixture(state, 'sessao');
  show.price = 500000;
  deal.installments = [{ id: 'original', amount: 600000, date: '2026-12-12' }];
  const previous = structuredClone(deal.installments);
  editAgreement(state, deal, show, 'ana', { terms: 'Condições revistas' });
  editIdentity(deal, show, 'ana', 'Evento corrigido');
  const payment = addEvidence(state, deal, 'ana', { ...signal([show.id]), amount: '7000' });
  const contract = addEvidence(state, deal, 'ana', signed([show.id]));
  assert.equal(payment.amount, 700000);
  assert.deepEqual(deal.installments, previous);
  const snapshot = structuredClone(deal);
  assert.throws(() => editAgreement(state, deal, show, 'ana', { price: '4999,99', terms: '', clientId: 'cliente-jardim' }), /1\.000,01/);
  assert.throws(() => editAgreement(state, deal, show, 'ana', { terms: '', installments: [{ amount: '6100' }] }), /1\.100,00/);
  assert.deepEqual(deal, snapshot);
  acknowledgeImpact(token => editAgreement(state, deal, show, 'ana', { terms: '', installments: [{ id: 'original', amount: '5500', date: '2026-12-12' }] }, token));
  assert.equal(deal.installments[0].amount, 550000);
  acknowledgeImpact(token => editAgreement(state, deal, show, 'ana', { price: '5500', terms: '' }, token));
  assert.deepEqual(deal.evidence, [payment, contract]);
  assert.equal(show.confirmedWith, payment.id);
  assert.match(deal.history.map(entry => entry.detail).join(' '), /6\.000,00.*5\.500,00/);
});

test('S99 · composição preserva divergência, parciais e valor global na ficha anterior', () => {
  const old = { price: 999999, composition: { mode: 'breakdown', fee: 700000, logistics: 300000 } };
  const quote = (pricingMode, changes = {}) => readQuote({
    adaptivePricing: true, pricingMode, price: '11000', fee: '7000', logistics: '3000', ...changes,
  }, old);
  assert.equal(commercialValue(quote('breakdown')), 999999);
  assert.equal(commercialValue(quote('breakdown', { useCalculatedTotal: true })), 1000000);
  assert.equal(commercialValue(quote('breakdown', { useCalculatedTotal: true, logistics: '' })), 999999);
  assert.equal(commercialValue(quote('mixed')), 1100000);
  assert.deepEqual(quote('mixed').composition, { mode: 'mixed', fee: null, logistics: null });
  assert.equal(commercialValue(quote('fee', { fee: '0' })), 0);
  assert.equal(quote('client').composition.logistics, null);
  const global = { price: 500000, composition: { mode: 'global', fee: 350000, logistics: null } };
  assert.equal(readQuote({ adaptivePricing: true, pricingMode: 'global', price: '5000' }, global).composition.fee, 350000);
  assert.equal(commercialValue(readQuote({ adaptivePricing: true, pricingMode: 'breakdown', fee: '3500' })), null);
});
