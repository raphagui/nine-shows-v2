import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artistPdf } from '../src/artist-pdf.mjs';
import {
  addEvidence, changePhase, editAgreement, editIdentity, editPartialComposition,
  editSchedule, extendSignal, includePresentation, replaceClient,
} from '../src/domain.mjs';
import { saveTerms, saveVersion } from '../src/economics.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { buildMetricCompositionCsv, buildReportProjection, evaluateReportModel } from '../src/reports.mjs';
import { closeAgreed } from '../src/r1-agreement.mjs';
import {
  attributeReceipt, auditClosedChanges, position, recordEconomicPayment,
  reviewImportedClosures, statement,
} from '../src/settlement.mjs';
import { economicCommand } from '../src/settlement-commands.mjs';
import { complementTeamFeeDeclaration, confirmTeamFeePayment, declareTeamFeePayment, markTeamFeeNotLocated, overrideShowTeamFee } from '../src/team-fees.mjs';
import { isClosedForTeam, NINE_TEAM_ID, updatePersonAccess } from '../src/teams.mjs';
import { external, externalCommission, extTeam, fee, packageFixture, scope } from './e5-gemini-focal-support.mjs';
import { acknowledgeImpact, impactFixture, payAvailable, withHo05 } from './commercial-impact-support.mjs';

function externalClosure(state, { feeDue = false } = {}) {
  const { deal, a, b } = packageFixture(state);
  updatePersonAccess(state, 'admin', 'matheus', extTeam, {
    active: true, roles: ['manager', 'finance'], artists: ['DJ Alexia'],
  });
  const contract = addEvidence(state, deal, 'samyr', { type: 'contract', signed: true, file: 'ensaio.pdf', scope: [a.id, b.id] });
  contract.at = '2026-11-15T12:00:00.000Z';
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
  if (feeDue) {
    overrideShowTeamFee(state, b.id, 'admin', { mode: 'fixed', amount: '200', reason: 'Condição sintética' });
    declareTeamFeePayment(state, b.id, external, { amount: '200', date: '2026-12-01', requestId: 'taxa-focal' });
  }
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
  const authorized = structuredClone(changed);
  auditClosedChanges(state, authorized, external);
  const reviewed = authorized.deals.find(d => d.id === deal.id).shows[1];
  assert.equal(isClosedForTeam(reviewed, extTeam), false);
  assert.equal(reviewed.teamFinancialReviews[extTeam].by, 'matheus');
  assert.match(reviewed.teamFinancialReviews[extTeam].reason, /Condições econômicas/);
  assert.equal(JSON.stringify(reviewed.teamClosures), snapshots);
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
test('G06 · previsão e saldo de comissão Nine numa operação externa pertencem ao credor', () => withHo05(state => {
  const { id } = externalCommission(state);
  assert.equal(BigInt(position(state, id).rows.find(r => r.kind === 'commission').forecast.amount), 100000n);
  for (const [actor, mode] of [['peterson', 'seller'], ['admin', 'institutional'], ['gertrudes', 'finance']]) {
    const projection = buildReportProjection(state, actor, { viewMode: mode });
    for (const metric of ['commEstimated', 'commDue']) {
      assert.deepEqual(projection[metric].filter(r => r.show.id === id).map(r => [r.amount, r.beneficiaryId]), [[100000n, 'person:peterson']], actor + ':' + metric);
    }
  }
  assert.equal(buildReportProjection(state, 'samyr', { viewMode: 'seller' }).commEstimated.some(r => r.show.id === id), false);
}));

test('G07 · destinatário efetivo cadastrado é identificado pelo ID, separado da obrigação', () => withHo05(state => {
  const { show, id } = externalCommission(state);
  recordEconomicPayment(state, id, 'admin', {
    line: 'commission:ho05-peterson', amount: '300', occurred: true, date: '2026-12-20',
    receiverId: 'ho05-samyr', recipient: 'Pessoa homônima de ensaio', destination: 'destino de teste', reason: 'Destinatário efetivo diferente',
  });
  assert.equal(show.economicPayments[0].personId, 'ho05-peterson');
  assert.equal(show.economicPayments[0].receiverId, 'ho05-samyr');
  const projection = buildReportProjection(state, 'admin', { viewMode: 'institutional' });
  assert.deepEqual(projection.commPaid.filter(r => r.show.id === id).map(r => [r.amount, r.beneficiaryId]), [[30000n, 'person:samyr']]);
}));


test('G06/G08 · titularidade, parcial e quitação, datas de coorte e de pagamento, CSV, cancelamento e revogação', () => withHo05(state => {
  const { deal, show, id } = externalCommission(state);
  const select = (actor, viewMode = 'seller') => buildReportProjection(state, actor, { viewMode });
  const onlyShow = rows => rows.filter(row => row.show.id === id);
  const paid = (amount, date, requestId) => recordEconomicPayment(state, id, 'admin', {
    line: 'commission:ho05-peterson', amount, occurred: true, date, requestId,
    receiverId: 'ho05-peterson', destination: 'destino sintético',
  });

  paid('300', '2026-12-20', 'focal-parcial');
  paid('300', '2026-12-20', 'focal-parcial');
  const seller = select('peterson');
  assert.deepEqual(onlyShow(seller.commDue).map(row => [row.amount, row.date]), [[70000n, '2026-11-15']]);
  assert.deepEqual(onlyShow(seller.commPaid).map(row => [row.amount, row.date]), [[30000n, '2026-12-20']]);
  const nov = evaluateReportModel(seller, { period: '2026-11', artist: show.artist, scope: 'external' });
  const dec = evaluateReportModel(seller, { period: '2026-12', artist: show.artist, scope: 'external' });
  assert.equal(nov.metrics.commEstimated.value, 100000n);
  assert.equal(nov.metrics.commDue.value, 70000n);
  assert.equal(nov.metrics.commPaid.value ?? 0n, 0n);
  assert.equal(dec.metrics.commPaid.value, 30000n);
  const csv = buildMetricCompositionCsv(dec.metrics.commPaid, 'Dezembro', false);
  assert.match(csv, /DJ Alexia.*20\/12\/2026.*Peterson.*300,00/);
  assert.doesNotMatch(csv, /Samyr|org-team|Contratante|focal-external-commission/);
  assert.equal(onlyShow(seller.commPaid)[0].show.routeHash, '');
  assert.equal(onlyShow(seller.commPaid)[0].show.clientId, '');
  assert.equal(onlyShow(select('samyr').commPaid).length, 0);

  updatePersonAccess(state, 'admin', 'matheus', extTeam, {
    active: true, roles: ['manager', 'finance'], artists: ['DJ Alexia'],
  });
  const team = select(external, 'team');
  assert.equal(onlyShow(team.commPaid).length, 0);
  assert.equal(onlyShow(team.commEstimated).some(row => row.amount === 100000n), false);
  const institution = select('admin', 'institutional');
  for (const ledger of ['receipts', 'feesPaid', 'expensesPaid', 'sharesPaid']) {
    assert.equal(onlyShow(institution[ledger]).length, 0, ledger);
  }
  paid('700', '2027-01-02', 'focal-quitacao');
  assert.equal(onlyShow(select('peterson').commDue).length, 0);
  assert.equal(onlyShow(select('peterson').commPaid).reduce((sum, row) => sum + row.amount, 0n), 100000n);

  acknowledgeImpact(token => changePhase(state, deal, show, 'samyr', 'canceled', 'Exceção sintética', null, token));
  assert.equal(onlyShow(select('peterson').commEstimated).length, 0);
  assert.equal(onlyShow(select('peterson').commPaid).length, 2);
  updatePersonAccess(state, 'admin', 'peterson', NINE_TEAM_ID, {
    active: true, roles: ['seller'], artists: ['DJ Aimi'], artistScopeMode: 'selected',
  });
  assert.equal(onlyShow(select('peterson').commPaid).length, 0);
  assert.equal(onlyShow(select('admin', 'institutional').commPaid).length, 2);
  assert.equal(show.economicPayments.length, 2);
}));

test('G07 · M26/M29 distinguem homônimos, nome livre e legado ambíguo, com trilha e escopo', () => withHo05(state => {
  const { show, id } = externalCommission(state);
  state.receivers['focal-homonimo'] = { id: 'focal-homonimo', name: 'Peterson' };
  state.receivers['focal-fora'] = { id: 'focal-fora', name: 'Cadastro de outra equipe', teamId: extTeam };
  const input = {
    line: 'commission:ho05-peterson', amount: '300', occurred: true, date: '2026-12-20', destination: 'Chave sintética',
  };
  const snapshot = JSON.stringify(state);
  assert.throws(() => recordEconomicPayment(state, id, 'admin', { ...input, receiverId: 'focal-fora' }), /destinatário disponível/);
  assert.equal(JSON.stringify(state), snapshot);
  const form = new FormData();
  for (const [key, value] of Object.entries({
    ...input, target: id, item: input.line, paidDate: input.date, receiverId: 'focal-fora',
  })) form.set(key, value);
  assert.throws(() => economicCommand(state, 'admin', 'payment', form), /destinatário disponível/);
  assert.equal(JSON.stringify(state), snapshot, 'recusa não constitui direito nem registra pagamento');
  recordEconomicPayment(state, id, 'admin', { ...input, receiverId: 'focal-homonimo', requestId: 'p-homonimo' });
  recordEconomicPayment(state, id, 'admin', { ...input, receiverId: '', recipient: 'Peterson', requestId: 'p-eventual' });
  recordEconomicPayment(state, id, 'admin', { ...input, recipient: 'Peterson', requestId: 'p-legado' });
  const report = () => buildReportProjection(state, 'admin', { viewMode: 'institutional' });
  const paid = report().commPaid.filter(row => row.show.id === id);
  assert.equal(new Set(paid.map(row => row.beneficiaryId)).size, 3);
  assert.equal(paid[0].beneficiaryId, 'receiver:focal-homonimo');
  assert.match(paid[0].extra, /Direito de Peterson/);
  assert.match(paid[1].beneficiaryName, /nome informado/);
  assert.match(paid[2].beneficiaryName, /identificação a conferir/);
  assert.equal(buildReportProjection(state, 'peterson', { viewMode: 'seller' }).commPaid.some(row => row.show.id === id), false);

  const old = structuredClone(show.economicPayments[2]);
  recordEconomicPayment(state, id, 'admin', {
    ...input, receiverId: '', recipient: 'Peterson', paymentId: old.id, reason: 'Data registrada incorretamente',
  });
  assert.equal(show.economicPayments[2].recipientIdentification, undefined);
  assert.deepEqual(show.economicPayments[2].previous, old);
  const model = evaluateReportModel(report(), { period: '2026-12', artist: 'DJ Alexia', scope: 'external' });
  const ids = new Set(paid.map(row => row.beneficiaryId));
  assert.equal(model.beneficiaryRows.filter(row => ids.has(row.id) && row.commissionsPaid === 30000n).length, 3);

  const career = impactFixture(state, { payment: true });
  const share = position(state, career.id).rows.find(row => row.kind === 'share');
  recordEconomicPayment(state, career.id, 'admin', {
    ...input, line: share.line, receiverId: 'focal-homonimo', requestId: 'p-carreira',
  });
  assert.equal(report().sharesPaid.find(row => row.show.id === career.id).beneficiaryId, 'receiver:focal-homonimo');
}));

test('G03/G04 · taxa declarada e fechamento externo mantêm v1; ciência Nine exata e agenda são neutras', () => withHo05(state => {
  const { deal, b } = externalClosure(state, { feeDue: true });
  const snapshot = JSON.stringify(b.teamClosures);
  const pdf = artistPdf(statement(state, b.id, external, 1));
  const feeFacts = () => buildReportProjection(state, 'admin', { viewMode: 'institutional' });
  const due = () => feeFacts().taxesDue.find(row => row.show.id === b.id);
  const obligation = b.teamFeeObligation;
  assert.deepEqual([due().amount, due().date], [20000n, '2026-11-15']);
  const beforeNotice = structuredClone(state);
  const entryId = obligation.entries[0].id;
  markTeamFeeNotLocated(state, b.id, 'admin', { entryId, note: 'Conferência sintética pendente' });
  auditClosedChanges(beforeNotice, state, 'admin');
  assert.equal(isClosedForTeam(b, extTeam), true);
  assert.equal(feeFacts().taxesNotLocated.find(r => r.show.id === b.id).amount, 20000n);

  const beforeProof = structuredClone(state);
  complementTeamFeeDeclaration(state, b.id, external, { entryId, note: 'Comprovante de ensaio conferido na equipe' });
  auditClosedChanges(beforeProof, state, external);
  assert.equal(isClosedForTeam(b, extTeam), true);

  const beforeConfirmation = structuredClone(state);
  confirmTeamFeePayment(state, b.id, 'admin', { entryId: obligation.entries[0].id, requestId: 'conferencia-focal' });
  auditClosedChanges(beforeConfirmation, state, 'admin');
  assert.equal(isClosedForTeam(b, extTeam), true);

  const beforeSchedule = structuredClone(state);
  editSchedule(state, deal, b, external, { ...b, date: '2027-01-04' });
  auditClosedChanges(beforeSchedule, state, external);
  assert.equal(isClosedForTeam(b, extTeam), true);
  assert.equal(JSON.stringify(b.teamClosures), snapshot);
  assert.deepEqual(artistPdf(statement(state, b.id, external, 1)), pdf);
  assert.deepEqual([due().amount, due().date, due().show.showDate], [20000n, '2026-11-15', '2027-01-04']);
  const paid = feeFacts().taxesPaid.find(row => row.show.id === b.id);
  assert.deepEqual([paid.amount, paid.date], [20000n, '2026-12-01']);
  assert.equal(b.teamFeeObligation.entries.length, 1);
}));
