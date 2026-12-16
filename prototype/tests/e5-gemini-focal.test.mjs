import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artistPdf } from '../src/artist-pdf.mjs';
import {
  addEvidence, editAgreement, editIdentity, editPartialComposition,
  editSchedule, extendSignal, includePresentation, replaceClient,
} from '../src/domain.mjs';
import { saveTerms, saveVersion } from '../src/economics.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { buildReportProjection } from '../src/reports.mjs';
import { closeAgreed } from '../src/r1-agreement.mjs';
import {
  attributeReceipt, auditClosedChanges,
  reviewImportedClosures, statement,
} from '../src/settlement.mjs';
import { isClosedForTeam, updatePersonAccess } from '../src/teams.mjs';
import { external, extTeam, fee, packageFixture, scope } from './e5-gemini-focal-support.mjs';
import { impactFixture, payAvailable, withHo05 } from './commercial-impact-support.mjs';

function externalClosure(state) {
  const { deal, a, b } = packageFixture(state);
  updatePersonAccess(state, 'admin', 'matheus', extTeam, {
    active: true, roles: ['manager', 'finance'], artists: ['DJ Alexia'],
  });
  addEvidence(state, deal, 'samyr', { type: 'contract', signed: true, file: 'ensaio.pdf', scope: [a.id, b.id] });
  saveVersion(state, b.artist, external, {
    effective: '2026-01-01', shares: [{ personId: 'ho05-alexia', percent: '100' }], artistPayee: 'ho05-alexia',
  });
  saveTerms(state, b.id, external, {
    scope: 'internal', sold: '2026-11-15', fee: '0', commission: '0',
    holder: 'org-team-alexia', payer: 'org-team-alexia', agreed: true, reason: 'Condições do ensaio externo',
  });
  saveReceipt(state, b.id, external, {
    requestId: 'focal-externo', amount: '10000', date: '2026-11-20',
    book: 'external', holder: 'org-team-alexia', holderTeamId: extTeam,
  });
  attributeReceipt(state, b.id, external, {
    receiptId: 'focal-externo', values: { [b.id]: '10000' }, reason: 'Depósito exclusivo do ensaio externo',
  });
  payAvailable(state, b.id, external, extTeam);
  closeAgreed(state, b.id, external);
  return { deal, a, b };
}

{
  const operations = {
    total: (s, d, a) => editAgreement(s, d, a, 'samyr', { total: '23000' }),
    composition: (s, d, a) => editPartialComposition(s, d, a, 'samyr', { target: 'package', fee: '18000' }),
    client: (s, d) => replaceClient(s, d, 'samyr', s.clients.find(c => c.owner === d.owner && c.id !== d.clientId).id),
    installments: (s, d, a) => editAgreement(s, d, a, 'samyr', { installments: [{ id: 'focal-plan', amount: '100', date: '2026-12-10' }] }),
    terms: (s, d, a) => editAgreement(s, d, a, 'samyr', { terms: 'Condição do acordo inteiro' }),
    specialConditions: (s, d, a) => editAgreement(s, d, a, 'samyr', { dealConditions: true, specialConditions: { rider: 'Rider comum' } }),
    signal: (s, d, a, b) => addEvidence(s, d, 'samyr', { type: 'signal', scope: [a.id, b.id], amount: '100', paidAt: '2026-11-20' }),
    contract: (s, d, a, b) => addEvidence(s, d, 'samyr', { type: 'contract', scope: [a.id, b.id], signed: true, file: 'ensaio.pdf' }),
    inclusion: (s, d, a, b) => includePresentation(s, d, 'samyr', { ...b, id: 'focal-c', title: 'Inclusão de ensaio' }),
    localOutside: (s, d, a, b) => editIdentity(d, b, 'samyr', 'Alteração fora do escopo', s),
  };
  for (const [name, operation] of Object.entries(operations)) {
    test('G01 · ' + name, () => withHo05(state => {
      const { deal, a, b } = packageFixture(state);
      scope(state, a.artist);
      const before = JSON.stringify(state);
      assert.throws(() => operation(state, deal, a, b), /escopo/, name);
      assert.equal(JSON.stringify(state), before, name);
    }));
  }
}

test('G02 · ciência contextual para edição material local com irmão revogado; token revalidado ao gravar', () => withHo05(state => {
  const { deal, a, b } = packageFixture(state, { individual: true });
  addEvidence(state, deal, 'samyr', { type: 'contract', scope: [a.id], signed: true, file: 'ensaio.pdf' });
  saveReceipt(state, a.id, 'admin', { amount: '1000', date: '2026-11-20', book: 'internal', holder: 'nine-organization' });
  scope(state, a.artist);
  const before = JSON.stringify(state);
  let awareness;
  const change = (amount, token) => editAgreement(state, deal, a, 'samyr', { ...fee(amount), price: '' }, token);
  assert.throws(() => change('9000'), error => Boolean((awareness = error.commercialImpact)?.token));
  assert.match(awareness.lines.join(' '), /10\.000,00.*9\.000,00/);
  assert.doesNotMatch(awareness.lines.join(' '), /DJ Alexia|Apresentação de ensaio B|21\.000|saldo confirmado/);
  assert.equal(JSON.stringify(state), before);
  assert.throws(() => change('12000', awareness.token), /Confira o impacto/);
  editIdentity(deal, a, 'samyr', 'Nome corrigido no ensaio', state);
  assert.throws(() => change('9000', awareness.token), /Confira o impacto/);
  let fresh;
  assert.throws(() => change('9000'), error => Boolean((fresh = error.commercialImpact)?.token));
  change('9000', fresh.token);
  assert.equal(a.composition.fee, 900000);
  assert.equal(b.composition.fee, 1000000);
  assert.equal(deal.receipts[0].amount, 100000);
}));

test('G03 · auditoria por equipe mantém o fechamento neutro e rejeita alteração material sem alçada', () => withHo05(state => {
  const { deal, b } = externalClosure(state);
  const neutral = structuredClone(state);
  neutral.deals.find(d => d.id === deal.id).shows[1].title = 'Nome operacional corrigido';
  auditClosedChanges(state, neutral, 'samyr');
  assert.equal(isClosedForTeam(neutral.deals.find(d => d.id === deal.id).shows[1], extTeam), true);
  const changed = structuredClone(neutral);
  const revised = changed.deals.find(d => d.id === deal.id).shows[1];
  revised.composition.fee = 1100000;
  assert.throws(() => auditClosedChanges(state, changed, 'samyr'), /revisão do fechamento/);
  const snapshots = JSON.stringify(b.teamClosures);
  const imported = reviewImportedClosures(changed);
  assert.equal(isClosedForTeam(revised, extTeam), false);
  assert.match(revised.teamFinancialReviews[extTeam].reason, /Preço|composição/);
  assert.equal(JSON.stringify(imported.deals.find(d => d.id === deal.id).shows[1].teamClosures), snapshots);
}));

test('G04 · correção de agenda cruza mês com PDF v1 e data de venda preservados', () => withHo05(state => {
  const { deal, show, id } = impactFixture(state, { closure: true });
  const original = structuredClone(state);
  const snapshot = JSON.stringify(show.closures);
  const pdf = artistPdf(statement(state, id, 'admin', 1));
  const projection = () => buildReportProjection(state, 'admin', { viewMode: 'institutional' }).shows.find(r => r.id === id);
  const saleDate = projection().saleDate;
  editSchedule(state, deal, show, 'samyr', { ...show, date: '2027-01-01' });
  auditClosedChanges(original, state, 'samyr');
  assert.equal(isClosedForTeam(show), true);
  assert.equal(JSON.stringify(show.closures), snapshot);
  assert.deepEqual(artistPdf(statement(state, id, 'admin', 1)), pdf);
  assert.equal(projection().showDate, '2027-01-01');
  assert.equal(projection().saleDate, saleDate);
}));

test('G01 · evidência e inclusão no escopo; reutilização exige permissão na origem e no destino', () => withHo05(state => {
  const { deal, a, b } = packageFixture(state, { secondArtist: 'Jhow' });
  scope(state, a.artist);
  editIdentity(deal, a, 'samyr', 'Nome local atualizado', state);
  const signal = addEvidence(state, deal, 'samyr', {
    type: 'signal', scope: [a.id], amount: '100', paidAt: '2026-11-20', requestId: 'sinal-focal',
  });
  const before = JSON.stringify(state);
  assert.throws(() => extendSignal(state, deal, 'samyr', {
    signalId: signal.id, showId: b.id, requestId: 'tentativa-alheia',
  }), /escopo/);
  assert.equal(JSON.stringify(state), before);
  const member = includePresentation(state, deal, 'samyr', {
    id: 'focal-a2', title: 'Outra apresentação permitida', artist: a.artist, date: '2026-12-22',
  });
  assert.equal(member.confirmedWith, null);
  assert.deepEqual(signal.scope, [a.id]);
  assert.equal(deal.priceBasis.amount, 2000000);
  assert.deepEqual(deal.priceBasis.scope, [a.id, b.id]);

  scope(state, b.artist);
  const revoked = JSON.stringify(state);
  assert.throws(() => extendSignal(state, deal, 'samyr', {
    signalId: signal.id, showId: b.id, requestId: 'tentativa-origem-revogada',
  }), /escopo/);
  assert.equal(JSON.stringify(state), revoked);
  addEvidence(state, deal, 'samyr', { type: 'contract', scope: [b.id], signed: true, file: 'local.pdf' });
  assert.equal(b.confirmedWith, deal.evidence.at(-1).id);
}));

test('G01/G02 · revogação entre ciência e gravação impede alteração compartilhada, ADMIN preserva alçada', () => withHo05(state => {
  const { deal, a, b } = packageFixture(state);
  addEvidence(state, deal, 'samyr', { type: 'signal', amount: '100', paidAt: '2026-11-20', scope: [a.id] });
  const command = (actor, token) => editAgreement(state, deal, a, actor, { total: '22000' }, token);
  let preview;
  assert.throws(() => command('samyr'), error => Boolean((preview = error.commercialImpact)?.token));
  scope(state, a.artist);
  const before = JSON.stringify(state);
  assert.throws(() => command('samyr', preview.token), /escopo/);
  assert.equal(JSON.stringify(state), before);
  assert.throws(() => command('admin', preview.token), error => Boolean((preview = error.commercialImpact)?.token));
  command('admin', preview.token);
  assert.equal(deal.total, 2200000);
  assert.equal(b.composition.fee, 1000000);
  assert.equal(deal.evidence.length, 1);
}));
