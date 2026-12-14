import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  configureEnvironment,
  findShow,
} from '../src/domain.mjs';
import { seed } from '../src/seed.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { closed, saveVersion } from '../src/economics.mjs';
import { dealTeamPosition, financialContextMetrics, position, saveTeamTransfer, statement } from '../src/settlement.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { saveProfile } from '../src/artist-profile.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  createTeam,
  ensureTeamsModel,
  registerOrLinkPerson,
  showFinanceTeamId,
  updatePersonAccess,
} from '../src/teams.mjs';
import * as teamFees from '../src/team-fees.mjs';
import { economicDialog } from '../src/settlement-views.mjs';
import { economicCommand } from '../src/settlement-commands.mjs';
import { deriveNotifications } from '../src/ux03b-views.mjs';
import {
  HO05_ARTISTS,
  HO05_ROLES,
  HO05_SCHEMA_VERSION,
  ho05Seed,
  upgradeHo05State,
} from '../src/ho05-demo.mjs';

function withHo05(fn) {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    return fn(ho05Seed());
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

function setupExternalShowForIntegrity({ feeMode = 'fixed', feeAmount = '1000', gross = '10000' } = {}) {
  const s = seed();
  ensureTeamsModel(s);
  const team = createTeam(s, 'admin', { name: 'Equipe Externa Integridade', artists: [], description: 'Teste A' });
  const nineTeam = s.teams.find((t) => t.id === NINE_TEAM_ID);
  if (nineTeam) nineTeam.artists = (nineTeam.artists ?? []).filter((a) => a !== 'Caio Nuvem');
  team.artists = ['Caio Nuvem'];
  saveProfile(s, 'Caio Nuvem', 'admin', 'responsibility', {
    teamId: team.id,
    production: 'external',
    finance: 'external',
  });
  saveProfile(s, 'Caio Nuvem', 'admin', 'external-fee', {
    mode: feeMode,
    amount: feeMode === 'fixed' ? feeAmount : '',
    percent: '',
    effective: '2026-01-01',
  });
  s.receivers.caio = { id: 'caio', name: 'Caio Nuvem', destination: 'CAIO-PIX', destinationType: 'pix' };
  s.receivers.tomas = { id: 'tomas', name: 'Tomás Parceiro', destination: 'TOMAS-PIX', destinationType: 'pix' };
  s.receivers['nine-organization'] = { id: 'nine-organization', name: 'Nine Shows', destination: 'NINE-PIX', destinationType: 'pix' };
  saveVersion(s, 'Caio Nuvem', 'admin', {
    effective: '2026-01-01',
    artistPayee: 'caio',
    shares: [
      { personId: 'caio', percent: '60' },
      { personId: 'tomas', percent: '40' },
    ],
  });
  const deal = addDeal(s, 'admin', {
    clientId: s.clients[0].id,
    terms: 'Show Integridade A',
    shows: [
      {
        ...blankShow(),
        artist: 'Caio Nuvem',
        title: 'Show Integridade A',
        date: '2026-12-20',
        city: 'São Paulo',
        pricingMode: 'fee',
        price: gross,
        fee: gross,
        logistics: '0',
      },
    ],
  });
  const show = deal.shows[0];
  addEvidence(s, deal, 'admin', {
    type: 'contract',
    scope: [show.id],
    signed: true,
    file: 'contrato-a.pdf',
  });
  s.people.push({
    id: 'gestor-ext-a',
    roleKey: 'gestor-ext-a',
    name: 'Gestor Ext A',
    initials: 'GA',
    receiverId: team.holderId,
    artist: null,
    professional: false,
    links: [{ org: team.id, roles: ['manager', 'finance', 'producer'], artists: ['Caio Nuvem'], active: true }],
  });
  const extActor = actorWithContext('gestor-ext-a', team.id);
  return { state: s, deal, show, team, extActor };
}

function payAllCareerRows(state, showId, extActor, teamId, date = '2026-12-21') {
  const pInit = position(state, showId, { viewTeamId: teamId });
  for (const lineId of pInit.rows.map((r) => r.line)) {
    const cur = position(state, showId, { viewTeamId: teamId });
    const row = cur.rows.find((x) => x.line === lineId);
    payAgreed(state, showId, extActor, { line: row.line, quote: agreedQuote(cur, row), date });
  }
}

test('R05 · titular autorizado para Taxa Nine exige evidência explícita (rejeita fornecedor ho05-forn-luz e funções isoladas; aceita múltiplas contas Nine legítimas)', () => {
  withHo05((state) => {
    const { deal, show } = findShow(state, 'ho05-alexia-externa');
    teamFees.overrideShowTeamFee(state, show.id, 'admin', {
      mode: 'fixed',
      amount: '1000,00',
      reason: 'Teste R05',
    });

    // Rejeições: fornecedores, terceiros, externos e funções isoladas sem autorização de recebimento Nine
    for (const invalidId of [
      'ho05-forn-luz',
      'ho05-forn-van',
      'ho05-operadora',
      'ho05-nine-music',
      'ho05-samyr',
      'ho05-pizza',
      'ho05-gertrudes',
      'ho05-aimi',
      'ho05-matheus',
      'org-team-alexia',
      'nao-existe',
    ]) {
      assert.equal(
        teamFees.isAuthorizedNineFeeHolder(state, invalidId),
        false,
        `${invalidId} não deve ser aceito como titular autorizado da Nine`,
      );
    }

    // Pessoa nova com papel isolado (mesmo admin ou finance) SEM autorização explícita de recebimento Nine -> rejeitada!
    const isolated = registerOrLinkPerson(state, 'admin', { name: 'Operador Isolado R05', teamId: NINE_TEAM_ID, artists: ['DJ Aimi'] });
    updatePersonAccess(state, 'admin', isolated.id, NINE_TEAM_ID, { active: true, roles: ['finance'] });
    assert.equal(teamFees.isAuthorizedNineFeeHolder(state, isolated.receiverId), false);

    // Aceita múltiplas contas legítimas Nine (não limita a uma única conta!)
    assert.equal(teamFees.isAuthorizedNineFeeHolder(state, 'nine-organization'), true);
    assert.equal(teamFees.isAuthorizedNineFeeHolder(state, 'ho05-guilherme'), true);
    assert.equal(teamFees.isAuthorizedNineFeeHolder(state, 'ho05-bruno'), true);
    state.receivers['nine-conta-2'] = { id: 'nine-conta-2', name: 'Nine Conta 2', destination: 'NINE2-PIX', destinationType: 'pix', authorizedNineFeeReceiver: true };
    assert.equal(teamFees.isAuthorizedNineFeeHolder(state, 'nine-conta-2'), true);

    // Seletor UI agrupa contas autorizadas Nine separadas de outros titulares
    const [, directHtml] = economicDialog(state, actorWithContext('admin', NINE_TEAM_ID), 'team-fee-direct', show.id, '');
    assert.match(directHtml, /optgroup label="Contas autorizadas Nine Shows"/);
    assert.match(directHtml, /optgroup label="Outros titulares \(exige marcar titular divergente\)"/);
    const authIds = teamFees.authorizedNineFeeHolders(state).map((h) => h.id);
    assert.ok(authIds.includes('nine-organization'));
    assert.ok(authIds.includes('ho05-guilherme'));
    assert.ok(authIds.includes('ho05-bruno'));
    assert.ok(authIds.includes('nine-conta-2'));
    assert.ok(!authIds.includes('ho05-forn-luz'));

    // Bloqueio em registro direto para ho05-forn-luz sem allowDivergentHolder
    assert.throws(
      () =>
        teamFees.recordDirectTeamFeeReceipt(state, show.id, 'admin', {
          amount: '1000,00',
          date: '2026-12-16',
          holder: 'ho05-forn-luz',
        }),
      /divergente|autorizado/i,
    );
    assert.equal(financialContextMetrics(state, actorWithContext('admin', NINE_TEAM_ID)).teamFeesConfirmed, 0n);

    // Registro explícito de titular divergente preserva fato, mantém saldo aberto e NÃO soma em receita Nine!
    const divEntry = teamFees.recordDirectTeamFeeReceipt(state, show.id, 'admin', {
      amount: '1000,00',
      date: '2026-12-16',
      holder: 'ho05-forn-luz',
      allowDivergentHolder: true,
      reason: 'Depósito caiu por engano em fornecedor',
    });
    assert.equal(divEntry.holderDivergent, true);
    assert.equal(divEntry.holderAuthorization.validated, false);
    const sumDiv = teamFees.teamFeeSummary(state, deal, show);
    assert.equal(sumDiv.confirmedPaid, 0n);
    assert.equal(sumDiv.divergentConfirmed, 100000n);
    assert.equal(sumDiv.balance, 100000n);
    assert.equal(sumDiv.status, 'divergent');
    assert.equal(financialContextMetrics(state, actorWithContext('admin', NINE_TEAM_ID)).teamFeesConfirmed, 0n);

    // Bloqueio também em confirmação de declaração externa para fornecedor sem flag explícita
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', { active: true, roles: ['manager', 'finance'] });
    const decl = teamFees.declareTeamFeePayment(state, show.id, actorWithContext('matheus', 'team-alexia'), {
      amount: '1000,00',
      date: '2026-12-17',
    });
    assert.throws(
      () =>
        teamFees.confirmTeamFeePayment(state, show.id, 'admin', {
          entryId: decl.id,
          holder: 'ho05-forn-luz',
        }),
      /divergente|autorizado/i,
    );
  });
});

test('R06 · evidência histórica de titularidade gravada na confirmação (alteração cadastral/revogação posterior preserva R$ 1.000 e legado ambíguo não auto-confirma)', () => {
  withHo05((state) => {
    const { deal, show } = findShow(state, 'ho05-alexia-externa');
    teamFees.overrideShowTeamFee(state, show.id, 'admin', {
      mode: 'fixed',
      amount: '1000,00',
      reason: 'Teste R06',
    });

    const entry = teamFees.recordDirectTeamFeeReceipt(state, show.id, 'admin', {
      amount: '1000,00',
      date: '2026-12-16',
      holder: 'ho05-guilherme',
    });
    assert.equal(entry.holderAuthorization.validated, true);
    assert.equal(entry.holderAuthorization.holderId, 'ho05-guilherme');
    assert.equal(teamFees.teamFeeSummary(state, deal, show).confirmedPaid, 100000n);

    // Revogação / mudança de equipe / alteração cadastral do Guilherme posterior
    const guilherme = state.people.find((p) => p.id === 'admin');
    guilherme.links = [{ org: 'team-alexia', roles: ['manager'], artists: ['DJ Alexia'], active: true }];
    if (state.receivers['ho05-guilherme']) {
      state.receivers['ho05-guilherme'].teamId = 'team-alexia';
    }

    // Novo recebimento em ho05-guilherme agora é rejeitado, MAS o fato histórico permanece 1.000 confirmado!
    assert.equal(teamFees.isAuthorizedNineFeeHolder(state, 'ho05-guilherme'), false);
    const after = teamFees.teamFeeSummary(state, deal, show);
    assert.equal(after.confirmedPaid, 100000n);
    assert.equal(after.divergentConfirmed, 0n);
    assert.equal(after.status, 'paid');

    // Correção explícita auditável (mantendo mesmo holder quando só corrige observação não invalida histórico)
    teamFees.correctTeamFeeEntry(state, show.id, 'bruno', {
      entryId: entry.id,
      note: 'Comprovante arquivado',
      reason: 'Complemento de observação histórica',
    });
    assert.equal(teamFees.teamFeeSummary(state, deal, show).confirmedPaid, 100000n);

    // Dados legados antigos sem holderAuthorization:
    // (a) conta institucional nine-organization permanece válida
    // (b) titular ambíguo sem evidência NÃO é auto-confirmado (requer conciliação explícita)
    show.teamFeeObligation.entries = [
      { id: 'leg-org', status: 'confirmed', amount: 40000, date: '2026-11-01', holder: 'nine-organization', by: 'admin', at: '2026-11-01T10:00:00Z' },
      { id: 'leg-amb', status: 'confirmed', amount: 60000, date: '2026-11-02', holder: 'ho05-bruno', by: 'admin', at: '2026-11-02T10:00:00Z' },
    ];
    const legSummary = teamFees.teamFeeSummary(state, deal, show);
    assert.equal(legSummary.confirmedPaid, 40000n, 'Legado nine-organization preservado');
    assert.equal(legSummary.divergentConfirmed, 60000n, 'Legado sem evidência não auto-confirma pelo vínculo atual');
    assert.equal(legSummary.unverifiedLegacyEntries.length, 1);

    // Conciliação explícita pelo operador Nine valida e grava evidência histórica
    teamFees.correctTeamFeeEntry(state, show.id, 'bruno', {
      entryId: 'leg-amb',
      holder: 'ho05-bruno',
      reason: 'Conferência documental do recebimento legado em Bruno Cardoso',
    });
    const reconciled = teamFees.teamFeeSummary(state, deal, show);
    assert.equal(reconciled.confirmedPaid, 100000n);
    assert.equal(reconciled.divergentConfirmed, 0n);
    assert.equal(reconciled.unverifiedLegacyEntries.length, 0);
  });
});

test('R07 · excedente informado (1.200 vs 1.000) preserva fato real, diferencia confirmedExcess/declaredExcess, bloqueia fechamento e isenção pós-fatos mantém diferença explícita', () => {
  const { state, deal, show, team, extActor } = setupExternalShowForIntegrity({ feeAmount: '1000', gross: '10000' });
  saveReceipt(state, show.id, extActor, {
    amount: '10000',
    date: '2026-12-20',
    book: 'external',
    holder: team.holderId,
    holderTeamId: team.id,
  });
  payAllCareerRows(state, show.id, extActor, team.id);

  // Declaração efetiva de 1.200 contra 1.000 devido: NÃO recusada como fato, MAS bloqueia fechamento!
  const entry = teamFees.declareTeamFeePayment(state, show.id, extActor, {
    amount: '1200,00',
    date: '2026-12-21',
    note: 'Transferido 1200 por engano',
  });
  assert.equal(entry.amount, 120000);

  const s1 = teamFees.teamFeeSummary(state, deal, show);
  assert.equal(s1.due, 100000n);
  assert.equal(s1.declaredPending, 120000n);
  assert.equal(s1.confirmedPaid, 0n);
  assert.equal(s1.confirmedExcess, 0n);
  assert.equal(s1.declaredExcess, 20000n);
  assert.equal(s1.excess, 20000n);
  assert.equal(s1.status, 'declared_excess');

  const p1 = position(state, show.id, { viewTeamId: team.id });
  assert.equal(p1.closeable, false);
  assert.ok(p1.issues.some((i) => i.includes('excedente informado') && i.includes('200,00')));
  assert.throws(() => closeAgreed(state, show.id, extActor), /excedente informado/);

  // Regularizar via mecanismo existente (correção para 1.000) libera fechamento sem estorno fictício
  teamFees.correctTeamFeeEntry(state, show.id, extActor, {
    entryId: entry.id,
    amount: '1000,00',
    reason: 'Correção de lançamento de 1200 para 1000',
  });
  const s2 = teamFees.teamFeeSummary(state, deal, show);
  assert.equal(s2.declaredExcess, 0n);
  assert.equal(s2.status, 'declared');
  assert.equal(position(state, show.id, { viewTeamId: team.id }).closeable, true);

  // Isenção após declaração preserva registro e apura declaredExcess integral (nunca excess=0!)
  teamFees.overrideShowTeamFee(state, show.id, 'admin', { mode: 'exempt', reason: 'Isenção posterior' });
  const afterExempt = teamFees.teamFeeSummary(state, deal, show);
  assert.equal(afterExempt.declaredPending, 100000n);
  assert.equal(afterExempt.declaredExcess, 100000n);
  assert.equal(afterExempt.confirmedExcess, 0n);
  assert.equal(afterExempt.excess, 100000n);
  assert.equal(afterExempt.status, 'declared_excess');
  assert.equal(position(state, show.id, { viewTeamId: team.id }).closeable, false);
});

test('R08 / D05.5 · fluxo 50 exato (fechamento autônomo -> Não localizado -> complementação -> localizado/confirmado sem novo fechamento)', () => {
  const { state, deal, show, team, extActor } = setupExternalShowForIntegrity({ feeAmount: '50', gross: '10000' });
  saveReceipt(state, show.id, extActor, {
    amount: '10000',
    date: '2026-12-20',
    book: 'external',
    holder: team.holderId,
    holderTeamId: team.id,
  });
  payAllCareerRows(state, show.id, extActor, team.id);

  // 1. Equipe declara R$ 50 exato e fecha v1 autonomamente SEM aguardar conferência Nine (D05.5)
  const decl = teamFees.declareTeamFeePayment(state, show.id, extActor, {
    requestId: 'req-50-decl',
    amount: '50,00',
    date: '2026-12-21',
    note: 'Pix taxa R$ 50',
  });
  // Idempotência da declaração
  assert.equal(
    teamFees.declareTeamFeePayment(state, show.id, extActor, { requestId: 'req-50-decl', amount: '50,00', date: '2026-12-21' }).id,
    decl.id,
  );
  assert.equal(financialContextMetrics(state, actorWithContext('admin', NINE_TEAM_ID)).teamFeesConfirmed, 0n, 'Nine não reconhece receita antes de conferir');
  const v1 = closeAgreed(state, show.id, extActor);
  assert.equal(v1.version, 1);
  assert.equal(closed(show, team.id), true);

  // 2. Nine sinaliza "Não localizado" na mesma obrigação (sem novo débito, sem apagar v1, sem reabrir fechamento!)
  const nl1 = teamFees.markTeamFeeNotLocated(state, show.id, 'admin', {
    entryId: decl.id,
    requestId: 'req-nl-1',
    note: 'Pix de R$ 50 ainda não apareceu no extrato da Nine',
  });
  // Idempotência da sinalização Não localizado
  const histLenAfterNl = show.teamFeeObligation.history.length;
  teamFees.markTeamFeeNotLocated(state, show.id, 'admin', {
    entryId: decl.id,
    requestId: 'req-nl-1',
    note: 'Pix de R$ 50 ainda não apareceu no extrato da Nine',
  });
  assert.equal(show.teamFeeObligation.history.length, histLenAfterNl, 'Dupla tentativa Não localizado é idempotente');
  assert.equal(show.teamFeeObligation.entries.length, 1, 'Sem cobrança ou pagamento duplicado');
  assert.equal(nl1.conferenceStatus, 'not_located');
  assert.equal(closed(show, team.id), true, 'Não reabre fechamento automaticamente nem apaga PDF v1');
  assert.equal(show.teamFinancialReviews?.[team.id] ?? null, null);
  assert.equal(statement(state, show.id, extActor, 1, team.id).version, 1, 'PDF/snapshot v1 preservado');

  // Avisos derivados em AMBOS os lados (Nine e equipe externa autorizada)
  const nineNotices = deriveNotifications(state, actorWithContext('admin', NINE_TEAM_ID));
  const extNotices = deriveNotifications(state, extActor);
  assert.ok(nineNotices.some((n) => n.id === 'fee-not-located-nine:' + show.id && n.kind === 'task'));
  assert.ok(extNotices.some((n) => n.id === 'fee-not-located-ext:' + show.id && n.kind === 'task'));

  // 3. Equipe externa complementa dados / evidência opcional (sem alterar valor nem forçar revisão!)
  teamFees.complementTeamFeeDeclaration(state, show.id, extActor, {
    entryId: decl.id,
    requestId: 'req-comp-1',
    destination: 'NINE-PIX',
    proofName: 'comprovante-pix-50.pdf',
    note: 'Enviado às 14h20 pelo titular da equipe',
  });
  // Idempotência da complementação
  const evCount = decl.evidenceNotes.length;
  teamFees.complementTeamFeeDeclaration(state, show.id, extActor, {
    entryId: decl.id,
    requestId: 'req-comp-1',
    note: 'Repetido',
  });
  assert.equal(decl.evidenceNotes.length, evCount);
  assert.equal(closed(show, team.id), true);

  // 4. Nine localiza e confirma R$ 50 exato em titular Nine válido -> resolve pendência SEM exigir novo fechamento!
  teamFees.confirmTeamFeePayment(state, show.id, 'admin', {
    entryId: decl.id,
    requestId: 'req-conf-50',
    amount: '50,00',
    date: '2026-12-21',
    holder: 'nine-organization',
  });
  // Idempotência da confirmação
  teamFees.confirmTeamFeePayment(state, show.id, 'admin', {
    entryId: decl.id,
    requestId: 'req-conf-50',
    amount: '50,00',
    date: '2026-12-21',
    holder: 'nine-organization',
  });

  const finalSum = teamFees.teamFeeSummary(state, deal, show);
  assert.equal(finalSum.status, 'paid');
  assert.equal(finalSum.confirmedPaid, 5000n);
  assert.equal(finalSum.notLocatedPending, 0n);
  assert.equal(show.teamFinancialReviews?.[team.id] ?? null, null, 'Confirmação exata não força novo fechamento');
  assert.equal(closed(show, team.id), true);
  assert.equal(show.teamClosures[team.id].length, 1);
  assert.equal(financialContextMetrics(state, actorWithContext('admin', NINE_TEAM_ID)).teamFeesConfirmed, 5000n);
  assert.equal(deriveNotifications(state, extActor).some((n) => n.id.startsWith('fee-not-located')), false);
});

test('R08 / D05.5 · 1000 declarado -> fechado v1 -> Nine confirma 800 (revisão material + v1 preservado -> regulariza 200 -> fecha v2), bloqueio pré-fechamento, titular errado, erro desfeito e equipe sem login', () => {
  // Cenário A: 1000 declarado -> fechado v1 -> Nine confirma 800 -> revisão material -> regulariza 200 -> v2
  {
    const { state, deal, show, team, extActor } = setupExternalShowForIntegrity({ feeAmount: '1000', gross: '10000' });
    saveReceipt(state, show.id, extActor, { amount: '10000', date: '2026-12-20', book: 'external', holder: team.holderId, holderTeamId: team.id });
    payAllCareerRows(state, show.id, extActor, team.id);
    const decl = teamFees.declareTeamFeePayment(state, show.id, extActor, { amount: '1000,00', date: '2026-12-21' });
    const v1 = closeAgreed(state, show.id, extActor);
    assert.equal(v1.version, 1);

    teamFees.confirmTeamFeePayment(state, show.id, 'admin', {
      entryId: decl.id,
      amount: '800,00',
      date: '2026-12-22',
      holder: 'nine-organization',
      reason: 'Extrato Nine recebeu 800,00',
    });

    assert.ok(show.teamFinancialReviews?.[team.id], 'Diferença 1000->800 sinaliza revisão material');
    assert.equal(closed(show, team.id), false);
    assert.equal(statement(state, show.id, extActor, 1, team.id).version, 1, 'PDF v1 preservado');
    assert.equal(position(state, show.id, { viewTeamId: team.id }).closeable, false);

    // Equipe declara os R$ 200 faltantes -> regulariza e emite v2 sem aprovação genérica!
    teamFees.declareTeamFeePayment(state, show.id, extActor, { amount: '200,00', date: '2026-12-23', note: 'Complemento R$ 200' });
    assert.equal(position(state, show.id, { viewTeamId: team.id }).closeable, true);
    const v2 = closeAgreed(state, show.id, extActor);
    assert.equal(v2.version, 2);
    assert.equal(show.teamClosures[team.id].length, 2);
    assert.equal(statement(state, show.id, extActor, 1, team.id).version, 1);
    assert.equal(statement(state, show.id, extActor, 2, team.id).version, 2);
  }

  // Cenário B: Não localizado já conhecido ANTES de fechar bloqueia fechamento definitivo falso
  {
    const { state, show, team, extActor } = setupExternalShowForIntegrity({ feeAmount: '1000', gross: '10000' });
    saveReceipt(state, show.id, extActor, { amount: '10000', date: '2026-12-20', book: 'external', holder: team.holderId, holderTeamId: team.id });
    payAllCareerRows(state, show.id, extActor, team.id);
    const decl = teamFees.declareTeamFeePayment(state, show.id, extActor, { amount: '1000,00', date: '2026-12-21' });
    teamFees.markTeamFeeNotLocated(state, show.id, 'admin', { entryId: decl.id, note: 'Não consta ainda' });
    const pos = position(state, show.id, { viewTeamId: team.id });
    assert.equal(pos.closeable, false, 'Não localizado conhecido antes de fechar impede emissão definitiva falsa');
    assert.ok(pos.issues.some((i) => i.includes('não localizado pela Nine')));
  }

  // Cenário C: Titular errado pós-fechamento + Erro desfeito pós-fechamento sinalizam revisão preservando v1
  {
    const { state, show, team, extActor } = setupExternalShowForIntegrity({ feeAmount: '1000', gross: '10000' });
    saveReceipt(state, show.id, extActor, { amount: '10000', date: '2026-12-20', book: 'external', holder: team.holderId, holderTeamId: team.id });
    payAllCareerRows(state, show.id, extActor, team.id);
    const decl = teamFees.declareTeamFeePayment(state, show.id, extActor, { amount: '1000,00', date: '2026-12-21' });
    closeAgreed(state, show.id, extActor);

    // Erro desfeito pela própria equipe sinaliza revisão sem apagar v1
    teamFees.undoTeamFeeEntry(state, show.id, extActor, {
      entryId: decl.id,
      onlyWrongRecord: true,
      reason: 'Pix agendado falhou no banco',
    });
    assert.ok(show.teamFinancialReviews?.[team.id], 'Desfazer lançamento após fechamento sinaliza revisão');
    assert.equal(show.teamClosures[team.id].length, 1);

    // Nova declaração e fechamento v2 -> Nine confirma em titular divergente -> sinaliza revisão novamente!
    const decl2 = teamFees.declareTeamFeePayment(state, show.id, extActor, { amount: '1000,00', date: '2026-12-22' });
    closeAgreed(state, show.id, extActor);
    assert.equal(show.teamClosures[team.id].length, 2);
    teamFees.confirmTeamFeePayment(state, show.id, 'admin', {
      entryId: decl2.id,
      holder: 'lia',
      allowDivergentHolder: true,
      reason: 'Transferido para conta de terceiro por engano',
    });
    assert.ok(show.teamFinancialReviews?.[team.id], 'Confirmação em titular divergente pós-fechamento sinaliza revisão');
  }

  // Cenário D: Equipe sem login ativo + comando econômico team-fee-not-located + repasses mistos intactos
  withHo05((state) => {
    const { deal, show } = findShow(state, 'ho05-alexia-externa');
    teamFees.overrideShowTeamFee(state, show.id, 'admin', { mode: 'fixed', amount: '500,00', reason: 'Taxa sem login' });
    // Nenhum usuário externo ativo na team-alexia
    assert.equal(state.people.some((p) => p.links.some((l) => l.org === 'team-alexia' && l.active)), false);
    const rec = teamFees.recordDirectTeamFeeReceipt(state, show.id, 'admin', {
      requestId: 'no-login-500',
      amount: '500,00',
      date: '2026-12-16',
      holder: 'ho05-bruno',
    });
    assert.equal(rec.holderAuthorization.validated, true);
    assert.equal(teamFees.teamFeeSummary(state, deal, show).status, 'paid');
    assert.equal(financialContextMetrics(state, actorWithContext('admin', NINE_TEAM_ID)).teamFeesConfirmed, 50000n);

    // Verificar também comando de formulário team-fee-not-located / team-fee-complement
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', { active: true, roles: ['manager', 'finance'] });
    const d2 = addDeal(state, 'samyr', {
      clientId: state.clients[0].id,
      terms: 'Pacote misto + taxa sem retenção automática',
      shows: [
        { ...blankShow(), artist: 'Jhow', title: 'Misto R08', date: '2026-12-28', time: '22:00', pricingMode: 'fee', price: '5000,00', fee: '5000,00' },
        { ...blankShow(), artist: 'DJ Alexia', title: 'Misto R08', date: '2026-12-28', time: '23:30', pricingMode: 'fee', price: '10000,00', fee: '10000,00' },
      ],
    });
    addEvidence(state, d2, 'samyr', { type: 'contract', scope: d2.shows.map((s) => s.id), signed: true, file: 'c-misto.pdf' });
    const [sJhow, sAlexia] = d2.shows;
    teamFees.overrideShowTeamFee(state, sAlexia.id, 'admin', { mode: 'fixed', amount: '500,00', reason: 'Taxa separada de repasse' });
    saveReceipt(state, sJhow.id, 'admin', { amount: '15000,00', date: '2026-12-28', book: 'internal', holder: 'nine-organization', autoAttribute: true });
    // Repasse para equipe externa continua integral R$ 10.000 (ZERO retenção automática de taxa no repasse!)
    const tp = dealTeamPosition(state, d2);
    assert.equal(tp.pendingOutbound, 1000000n);
    saveTeamTransfer(state, sJhow.id, 'admin', { direction: 'internal_to_external', toTeamId: 'team-alexia', amount: '10000,00', date: '2026-12-29' });
    assert.equal(dealTeamPosition(state, d2).pendingOutbound, 0n);

    const extDecl = teamFees.declareTeamFeePayment(state, sAlexia.id, actorWithContext('matheus', 'team-alexia'), { amount: '500,00', date: '2026-12-29' });
    const fdNl = new FormData();
    fdNl.set('target', sAlexia.id);
    fdNl.set('entryId', extDecl.id);
    fdNl.set('note', 'Via comando UI');
    economicCommand(state, actorWithContext('admin', NINE_TEAM_ID), 'team-fee-not-located', fdNl);
    assert.equal(teamFees.teamFeeSummary(state, d2, sAlexia).status, 'not_located');

    const fdComp = new FormData();
    fdComp.set('target', sAlexia.id);
    fdComp.set('entryId', extDecl.id);
    fdComp.set('proofName', 'pix-misto.pdf');
    fdComp.set('note', 'Comprovante anexado');
    economicCommand(state, actorWithContext('matheus', 'team-alexia'), 'team-fee-complement', fdComp);
    assert.equal(extDecl.evidenceNotes.length, 1);
  });
});

test('R09 · upgrade real v3 -> v4 e reparo idempotente de v4 contaminado pelo HTML antigo e5e88de preservam IDs, fatos, vínculos e PDFs sem reset', () => {
  withHo05((base) => {
    // 1. Upgrade real v3 (sem teams/people, com Show externo não-Alexia sem financeTeamId)
    const v3 = structuredClone(base);
    v3.ho05SchemaVersion = 3;
    delete v3.teams;
    delete v3.people;
    delete v3.receivers['org-team-alexia'];
    const { show: v3Jhow } = findShow(v3, 'ho05-jhow-show');
    v3Jhow.financeScope = 'external';
    delete v3Jhow.financeTeamId;
    v3Jhow.economicTerms = [];
    delete v3Jhow.confirmedEconomicSnapshot;

    const up3 = upgradeHo05State(v3);
    assert.equal(up3.upgraded, true);
    assert.equal(up3.state.ho05SchemaVersion, HO05_SCHEMA_VERSION);
    const up3Jhow = findShow(up3.state, 'ho05-jhow-show').show;
    const up3Alexia = findShow(up3.state, 'ho05-alexia-externa').show;
    assert.equal(up3Jhow.financeTeamId ?? null, null, 'v3 externo desconhecido não recebe team-nine');
    assert.equal(showFinanceTeamId(up3.state, up3Jhow), null);
    assert.equal(up3Alexia.financeTeamId, 'team-alexia', 'v3 Alexia com evidência recebe team-alexia');

    // 2. Estado v4 contaminado pelo HTML antigo e5e88de (raw financeTeamId: 'team-nine' em Show/snapshot/terms externos)
    const contaminatedV4 = structuredClone(base);
    contaminatedV4.ho05SchemaVersion = 4;
    const { show: cJhow } = findShow(contaminatedV4, 'ho05-jhow-show');
    cJhow.financeScope = 'external';
    cJhow.financeTeamId = 'team-nine';
    cJhow.economicTerms = [
      { id: 'ext-term-legacy', artist: 'Jhow', scope: 'external', financeTeamId: 'team-nine', sold: '2026-11-29', agreed: false, reason: 'Legado' },
    ];
    cJhow.confirmedEconomicSnapshot = {
      scope: 'external',
      financeTeamId: 'team-nine',
      sold: '2026-11-29',
      versionId: null,
      explicitVersion: false,
      agreed: false,
      payer: null,
      holder: null,
      fee: { units: null, personId: null, specific: false },
      commission: { units: null, personId: null, specific: false },
      capturedAt: '2026-11-29T11:00:00Z',
    };
    // Preservar fatos, fechamentos e cadastros explícitos do operador no v4 contaminado!
    cJhow.teamClosures = { 'team-custom': [{ id: 'snap-1', version: 1, title: cJhow.title, artist: 'Jhow' }] };
    const { show: cAlexia } = findShow(contaminatedV4, 'ho05-alexia-externa');
    cAlexia.teamFeeObligation = {
      id: 'team-fee:' + cAlexia.id,
      showId: cAlexia.id,
      debtorTeamId: 'team-alexia',
      mode: 'fixed',
      fixedAmount: 50000,
      dueAmount: 50000,
      entries: [],
      history: [],
    };
    contaminatedV4.teams.push({ id: 'team-custom', name: 'Equipe Preservada', kind: 'external', participating: true, artists: [] });

    const repaired = upgradeHo05State(contaminatedV4);
    assert.equal(repaired.upgraded, true, 'v4 contaminado dispara reparo cirúrgico');
    const rJhow = findShow(repaired.state, 'ho05-jhow-show').show;
    const rAlexia = findShow(repaired.state, 'ho05-alexia-externa').show;
    assert.equal(rJhow.financeTeamId, null, 'raw team-nine reparado para null sem presumir equipe');
    assert.equal(rJhow.confirmedEconomicSnapshot.financeTeamId, null);
    assert.equal(rJhow.economicTerms[0].financeTeamId, null);
    assert.equal(showFinanceTeamId(repaired.state, rJhow), null);
    assert.equal(rJhow.teamClosures['team-custom'][0].id, 'snap-1', 'Fechamentos/PDFs preservados');
    assert.equal(rAlexia.financeTeamId, 'team-alexia', 'Vínculo explícito Alexia preservado');
    assert.equal(rAlexia.teamFeeObligation.id, 'team-fee:' + cAlexia.id, 'Obrigações preservadas');
    assert.ok(repaired.state.teams.some((t) => t.id === 'team-custom'), 'Equipes explícitas preservadas');

    // Reabertura estritamente idempotente
    const secondPass = upgradeHo05State(repaired.state);
    assert.equal(secondPass.upgraded, false, 'Reabertura pós-reparo deve ser idempotente (upgraded: false)');
  });
});
