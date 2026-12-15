import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artistPdf } from '../src/artist-pdf.mjs';
import { changeScopes } from '../src/artist-profile.mjs';
import {
  addDeal, addEvidence, blankShow, changePhase, editAgreement, editIdentity, editLocation,
  editPactedShowValues, editPartialComposition, replaceClient,
} from '../src/domain.mjs';
import { savePrices, saveTerms, saveVersion } from '../src/economics.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { closeAgreed } from '../src/r1-agreement.mjs';
import { attributeReceipt, auditClosedChanges, beginReview, position, recordRights, reviewImportedClosures, statement } from '../src/settlement.mjs';
import { actorWithContext, isClosedForTeam, NINE_TEAM_ID, updatePersonAccess } from '../src/teams.mjs';
import { deriveNotifications } from '../src/ux03b-views.mjs';
import { acknowledgeImpact, impactFixture, payAvailable, withHo05 } from './commercial-impact-support.mjs';

const fee = amount => ({ pricingMode: 'fee', fee: amount });
const plan = [{ id: 'parcela-original', amount: '10000,00', date: '2026-11-20' }];
const notice = heading => heading.title === 'Acordo alterado com impacto financeiro';

function preview(command) {
  let impact;
  assert.throws(command, error => {
    impact = error.commercialImpact;
    return Boolean(impact?.token);
  });
  return impact;
}

test('COM-FIN-01 · edição livre, no-op e ciência vinculada à revisão exata', () => withHo05(state => {
  const { deal, show } = impactFixture(state);
  editAgreement(state, deal, show, 'samyr', fee('11000'));
  assert.equal(show.composition.fee, 1100000);
  const before = JSON.stringify(state);
  editAgreement(state, deal, show, 'samyr', fee('11000'));
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(show.commercialFinanceNotices, undefined);
}));

test('COM-FIN-01 · 10k→12k, excedente, alçada do aviso, preservação e token vencido', () => withHo05(state => {
  const { deal, show, id } = impactFixture(state, { payment: true });
  const update = (amount, actor, confirmation) => editAgreement(state, deal, show, actor, fee(amount), confirmation);
  const before = JSON.stringify(state);
  const seller = preview(() => update('12000', 'samyr'));
  assert.match(seller.lines.join(' '), /10\.000,00.*12\.000,00/);
  assert.doesNotMatch(seller.lines.join(' '), /saldo|excedente|titular/i);
  assert.equal(JSON.stringify(state), before);
  assert.throws(() => update('13000', 'samyr', seller.token), /Confira o impacto/);
  assert.throws(() => update('12000', 'admin', seller.token), /Confira o impacto/);
  const admin = preview(() => update('8000', 'admin'));
  assert.match(admin.lines.join(' '), /Excedente confirmado.*2\.000,00/i);
  const receipts = JSON.stringify(deal.receipts);
  update('12000', 'samyr', seller.token);
  assert.equal(position(state, id).received, 1000000n);
  assert.equal(JSON.stringify(deal.receipts), receipts);
  const finance = 'gertrudes';
  assert.equal(deriveNotifications(state, finance).filter(notice).length, 1);
  assert.equal(deriveNotifications(state, 'samyr').filter(notice).length, 0);
  assert.equal(deriveNotifications(state, actorWithContext(finance, 'team-alexia')).filter(notice).length, 0);
  const stale = preview(() => update('8000', 'admin'));
  acknowledgeImpact(token => update('13000', 'samyr', token));
  assert.throws(() => update('8000', 'admin', stale.token), /Confira o impacto/);
  acknowledgeImpact(token => update('8000', 'admin', token));
  assert.equal(deriveNotifications(state, finance).filter(notice).length, 1);
  assert.match(position(state, id).issues.join(' '), /excedente/i);
}));

test('COM-FIN-01 · sinal informado, parcelas, teto e composição sem mudança no bruto', () => withHo05(state => {
  const { deal, show, id } = impactFixture(state, { signal: true, installments: plan });
  const before = JSON.stringify(state);
  const parcel = { installments: [{ ...plan[0], amount: '9000' }] };
  const disclosed = preview(() => editAgreement(state, deal, show, 'samyr', parcel));
  assert.match(disclosed.lines.join(' '), /Parcelas.*10\.000,00.*9\.000,00/);
  assert.match(disclosed.lines.join(' '), /Sinal informado.*fora do saldo confirmado/);
  assert.equal(position(state, id).received, 0n);
  assert.equal(JSON.stringify(state), before);
  assert.throws(() => editAgreement(state, deal, show, 'samyr', {
    installments: [{ ...plan[0], amount: '10000,01' }],
  }, disclosed.token), /ultrapassam/);
  editAgreement(state, deal, show, 'samyr', parcel, disclosed.token);
  const composition = { pricingMode: 'breakdown', fee: '8000', logistics: '2000' };
  const impact = preview(() => editAgreement(state, deal, show, 'samyr', composition));
  assert.match(impact.lines.join(' '), /Cachê.*10\.000,00.*8\.000,00/);
  editAgreement(state, deal, show, 'samyr', composition, impact.token);
  assert.equal(position(state, id).gross, 1000000);
  assert.equal(position(state, id).base, 800000);
  assert.equal(deal.evidence[0].amount, 1000000);
  assert.equal(position(state, id).received, 0n);
}));

test('COM-FIN-01 · fechado só muda após revisão competente. Pagamentos, direitos e PDF v1 preservados', () => withHo05(state => {
  const { deal, show, id } = impactFixture(state, { closure: true, installments: plan });
  const before = JSON.stringify(state);
  const pdf = artistPdf(statement(state, id, 'admin', 1));
  const snapshot = JSON.stringify(show.closures);
  const facts = JSON.stringify([deal.receipts, show.economicPayments, show.rights]);
  const changed = { pricingMode: 'breakdown', fee: '8000', logistics: '2000' };
  for (const role of ['samyr', 'admin']) {
    assert.throws(() => editAgreement(state, deal, show, role, changed), /revisão do fechamento/);
  }
  assert.throws(() => editAgreement(state, deal, show, 'samyr', {
    installments: [{ ...plan[0], amount: '9000' }],
  }), /revisão do fechamento/);
  assert.throws(() => changePhase(state, deal, show, 'samyr', 'canceled'), /revisão do fechamento/);
  assert.throws(() => changeScopes(state, id, 'admin', { assignment: 'external', finance: 'external' }), /revisão do fechamento/);
  assert.throws(() => beginReview(state, id, 'samyr', 'Fato novo'), /motivo|motivou/);
  assert.throws(() => beginReview(state, id, actorWithContext('admin', 'team-alexia'), 'Fato novo'), /motivou/);
  assert.throws(() => editAgreement(state, deal, show, 'gertrudes', fee('12000')), /vendedor responsável/);
  assert.equal(JSON.stringify(state), before);

  editAgreement(state, deal, show, 'samyr', { terms: 'Correção de texto' });
  editIdentity(deal, show, 'samyr', 'Nome corrigido', state);
  editLocation(state, deal, show, 'samyr', { ...show, venueTelephone: '11900000000' });
  auditClosedChanges(JSON.parse(before), state, 'samyr');
  assert.equal(isClosedForTeam(show), true);
  assert.deepEqual(artistPdf(statement(state, id, 'admin', 1)), pdf);

  beginReview(state, id, 'gertrudes', 'Renegociação real de cachê');
  assert.equal(show.financialReview.by, 'gertrudes');
  acknowledgeImpact(token => editAgreement(state, deal, show, 'samyr', fee('12000'), token));
  assert.equal(isClosedForTeam(show), false);
  const review = deriveNotifications(state, 'gertrudes');
  assert.equal(review.filter(item => item.id.startsWith('fin-review:') && item.showId === id).length, 1);
  assert.equal(review.filter(notice).length, 0);
  assert.equal(JSON.stringify([deal.receipts, show.economicPayments, show.rights]), facts);
  assert.equal(JSON.stringify(show.closures), snapshot);
  assert.deepEqual(artistPdf(statement(state, id, 'admin', 1)), pdf);
  assert.throws(() => closeAgreed(state, id, 'samyr'), /escopo|Confira|antes de fechar/);
  assert.throws(() => closeAgreed(state, id, 'gertrudes'), /recebimento|Concilie|Confira/i);
  assert.equal(show.closures.length, 1);

  saveReceipt(state, id, 'gertrudes', { amount: '2000', date: '2026-12-01', book: 'internal', holder: 'nine-organization' });
  recordRights(state, id, 'gertrudes', { reagreed: true, reason: 'Repasses renegociados conforme acordo' });
  payAvailable(state, id, 'gertrudes');
  assert.equal(closeAgreed(state, id, 'gertrudes').version, 2);
  assert.equal(deriveNotifications(state, 'gertrudes').filter(notice).length, 0);
  assert.deepEqual(artistPdf(statement(state, id, 'admin', 1)), pdf);
}));

test('COM-FIN-01 · composição de mesmo bruto após quitação exige conciliar os repasses afetados', () => withHo05(state => {
  const { deal, show, id } = impactFixture(state, { closure: true });
  const oldPayments = JSON.stringify(show.economicPayments);
  const original = position(state, id);
  const change = { pricingMode: 'breakdown', fee: '8000', logistics: '2000' };
  updatePersonAccess(state, 'admin', 'gertrudes', NINE_TEAM_ID, {
    active: true, roles: ['finance'], artists: ['DJ Keevin'], artistScopeMode: 'selected',
  });
  assert.throws(() => beginReview(state, id, 'gertrudes', 'Fora da carteira'), /motivou/);
  beginReview(state, id, 'admin', 'Mudou o cachê, preservado o bruto');
  acknowledgeImpact(token => editAgreement(state, deal, show, 'samyr', change, token));
  const current = position(state, id);
  assert.equal(current.gross, original.gross);
  assert.notEqual(current.deductions.commission, original.deductions.commission);
  assert.notEqual(current.result, original.result);
  assert.equal(JSON.stringify(show.economicPayments), oldPayments);
  assert.throws(() => closeAgreed(state, id, 'admin'), /Concilie|Confira|Conferir/i);
}));

test('COM-FIN-01 · pacote misto com irmão externo fechado, alçadas acumuladas e edição local independente', () => withHo05(state => {
  const admin = 'admin';
  const team = 'team-alexia';
  updatePersonAccess(state, admin, 'matheus', team, { active: true, roles: ['manager', 'finance'], artists: ['DJ Alexia'] });
  updatePersonAccess(state, admin, 'samyr', NINE_TEAM_ID, { active: true, roles: ['seller', 'producer'], artists: ['DJ Aimi', 'DJ Alexia'], artistScopeMode: 'all' });
  const external = actorWithContext('matheus', team);
  const a = 'mixed-nine', b = 'mixed-external';
  const deal = addDeal(state, 'samyr', {
    clientId: state.clients[0].id, terms: '', priceMode: 'package', total: '20000', shows: [
      { ...blankShow(), id: a, artist: 'DJ Aimi', title: 'Parte Nine', date: '2026-12-10', pricingMode: 'fee', fee: '10000' },
      { ...blankShow(), id: b, artist: 'DJ Alexia', title: 'Parte externa', date: '2026-12-12', pricingMode: 'fee', fee: '10000' },
    ],
  });
  const [nine, ext] = deal.shows;
  addEvidence(state, deal, 'samyr', { type: 'contract', file: 'pacote.pdf', signed: true, scope: [a, b] });
  saveVersion(state, 'DJ Alexia', external, {
    effective: '2026-01-01', shares: [{ personId: 'ho05-alexia', percent: '100' }], artistPayee: 'ho05-alexia',
  });
  saveTerms(state, b, external, { scope: 'internal', sold: '2026-11-15', fee: '0', commission: '0',
    holder: 'org-team-alexia', payer: 'org-team-alexia', agreed: true, reason: 'Condições externas de ensaio' });
  saveReceipt(state, b, external, { requestId: 'extrato-externo', amount: '10000', date: '2026-11-20', book: 'external', holder: 'org-team-alexia', holderTeamId: team });
  attributeReceipt(state, b, external, { receiptId: 'extrato-externo', values: { [b]: '10000' }, reason: 'Depósito exclusivo da apresentação externa' });
  payAvailable(state, b, external, team);
  const v1 = closeAgreed(state, b, external);
  assert.equal(v1.teamId, team);
  const before = JSON.stringify(state);

  const blocked = error => {
    assert.match(error.message, /revisão do fechamento/);
    assert.doesNotMatch(JSON.stringify(error), /Parte externa|10\.000|team-alexia|mixed-external/);
    return true;
  };
  assert.throws(() => editAgreement(state, deal, nine, 'samyr', { total: '22000' }), blocked);
  assert.throws(() => editPactedShowValues(state, deal, 'samyr', { values: { [b]: '9000' } }), blocked);
  assert.throws(() => editPartialComposition(state, deal, nine, 'samyr', { target: 'package', fee: '19500', logistics: '500' }), blocked);
  assert.throws(() => savePrices(state, a, 'admin', { values: { [b]: '9000' } }), /revisão do fechamento/);
  assert.throws(() => saveTerms(state, b, admin, {
    scope: 'internal', sold: '2026-11-15', fee: '0', commission: '0',
    holder: 'nine-organization', payer: 'nine-organization', agreed: true, reason: 'Troca de equipe',
  }), /revisão do fechamento/);
  assert.throws(() => beginReview(state, b, 'admin', 'Outro contexto'), /motivou/);
  assert.throws(() => beginReview(state, a, external, 'Fora da equipe'), /motivou/);
  assert.throws(() => editAgreement(state, deal, ext, external, { total: '21000' }), /vendedor responsável/);
  assert.throws(() => editAgreement(state, deal, ext, external, {
    conditionsOnly: true, showQuotes: { [a]: fee('9000') },
  }), /vendedor responsável/);
  assert.equal(JSON.stringify(state), before);

  editIdentity(deal, nine, 'samyr', 'Nome da parte Nine', state);
  editAgreement(state, deal, nine, 'samyr', { terms: 'Texto comum sem efeito econômico' });
  assert.equal(isClosedForTeam(ext, team), true);
  editAgreement(state, deal, ext, external, { conditionsOnly: true, showConditions: { rider: 'Nota da equipe' } });
  assert.equal(ext.specialConditions.rider, 'Nota da equipe');
  assert.equal(isClosedForTeam(ext, team), true);
  beginReview(state, b, external, 'Revisão da apresentação externa');
  const locked = JSON.stringify(ext.teamClosures);
  acknowledgeImpact(token => editAgreement(state, deal, nine, 'samyr', { total: '22000' }, token));
  assert.equal(isClosedForTeam(ext, team), false);
  assert.equal(JSON.stringify(ext.teamClosures), locked);
  assert.equal(deriveNotifications(state, external).filter(item => item.id.startsWith('fin-review:') && item.showId === b).length, 1);
  updatePersonAccess(state, admin, 'samyr', NINE_TEAM_ID, {
    active: true, roles: ['seller', 'producer'], artists: ['DJ Aimi'], artistScopeMode: 'selected',
  });
  assert.throws(() => editAgreement(state, deal, nine, 'samyr', { showQuotes: { [b]: fee('9000') } }), /fora do seu escopo/);
  assert.throws(() => editPactedShowValues(state, deal, 'samyr', { values: { [b]: '9000' } }), /fora do seu escopo/);
}));

test('COM-FIN-01 · substituição do contratante e leitura de estado anterior divergente', () => withHo05(state => {
  const { id, deal, show } = impactFixture(state, { closure: true });
  const client = state.clients.find(item => item.owner === deal.owner && item.id !== deal.clientId);
  assert.ok(client);
  assert.throws(() => replaceClient(state, deal, 'samyr', client.id), /revisão do fechamento/);
  const pristine = reviewImportedClosures(JSON.parse(JSON.stringify(state)));
  assert.equal(isClosedForTeam(pristine.deals.find(item => item.id === deal.id).shows[0]), true);
  const original = JSON.stringify([deal.receipts, show.closures]);
  show.composition.fee = 1200000;
  const fromDisk = reviewImportedClosures(JSON.parse(JSON.stringify(state)));
  const upgraded = fromDisk.deals.find(item => item.id === deal.id);
  assert.equal(isClosedForTeam(upgraded.shows[0]), false);
  assert.equal(upgraded.shows[0].financialReview.by, 'lab');
  assert.equal(JSON.stringify([upgraded.receipts, upgraded.shows[0].closures]), original);
  assert.equal(position(fromDisk, id).gross, 1200000);
  assert.deepEqual(reviewImportedClosures(fromDisk), fromDisk);
}));
