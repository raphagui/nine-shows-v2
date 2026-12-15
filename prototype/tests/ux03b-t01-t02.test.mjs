import { acknowledgeImpact } from './commercial-impact-support.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  canRead,
  changePhase,
  clientsFor,
  configureEnvironment,
  createClient,
  findShow,
  summary,
} from '../src/domain.mjs';
import {
  NINE_TEAM_ID,
  activeLoginAccounts,
  actorWithContext,
  canAccessTeam,
  canGrantAccess,
  canOpenShowFinance,
  canOpenShowProduction,
  canSeeShow,
  createTeam,
  editPersonIdentity,
  editShowOperational,
  registerOrLinkPerson,
  resolveActor,
  showFinanceTeamId,
  transferArtistTeam,
  updatePersonAccess,
  updatePersonArtists,
} from '../src/teams.mjs';
import {
  deliver,
  markPaid,
  productionRecord,
  saveEntry,
  directPaymentQuote,
  activeEntries,
} from '../src/production.mjs';
import { saveReceipt, saveSplitReceipt } from '../src/receipts.mjs';
import { classify, savePrices, saveTerms, saveVersion, termsOf } from '../src/economics.mjs';
import {
  closeAccount,
  dealTeamPosition,
  distributeDealReceipts,
  financialContextMetrics,
  position,
  saveTeamTransfer,
  statement,
  undoTeamTransfer,
} from '../src/settlement.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { changeScopes, saveProfile } from '../src/artist-profile.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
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

function makeFreshState() {
  const s = r1Seed();
  // Garantir perfis padrão para os 4 artistas sintéticos de teste
  saveProfile(s, 'Luna Vale', 'admin', 'responsibility', {
    production: 'internal',
    finance: 'internal',
    teamId: NINE_TEAM_ID,
    defaultFee: '10',
    defaultCommission: '10',
    defaultHolder: 'nine-organization',
    defaultPayer: 'nine-organization',
  });
  saveVersion(s, 'Duo Maré', 'admin', {
    effective: '2026-01-01',
    artistPayee: 'r1-horizonte',
    shares: [
      { personId: 'r1-horizonte', percent: '70' },
      { personId: 'r1-vereda', percent: '30' },
    ],
  });
  return s;
}

test('T01 · equipe nasce sem usuários externos, opera venda confirmada sem pendência artificial e ativa acesso depois sem duplicar', () => {
  const state = makeFreshState();

  // 1. Criar equipe externa Nova Costa com ZERO usuários externos
  const team = createTeam(state, 'admin', {
    id: 'team-costa',
    name: 'Equipe Nova Costa',
    artists: ['Caio Nuvem'],
    description: 'Equipe sem login inicial',
  });
  assert.equal(team.id, 'team-costa');
  assert.ok(state.receivers[team.holderId]);
  // Nenhum usuário ativo nessa equipe ainda
  const activeInCosta = activeLoginAccounts(state).filter((p) =>
    p.links.some((l) => l.org === 'team-costa' && l.active),
  );
  assert.equal(activeInCosta.length, 0);

  // Configurar perfil do artista para a nova equipe externa
  saveProfile(state, 'Caio Nuvem', 'admin', 'responsibility', {
    production: 'external',
    finance: 'external',
    teamId: 'team-costa',
  });
  saveVersion(state, 'Caio Nuvem', 'admin', {
    effective: '2026-01-01',
    artistPayee: 'r1-luna',
    shares: [
      { personId: 'r1-luna', percent: '60' },
      { personId: 'r1-vereda', percent: '40' },
    ],
  });

  // 2. Venda confirmada na Nine para Caio Nuvem (equipe externa sem usuários)
  const deal = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show externo sem login inicial',
    shows: [
      {
        ...blankShow(),
        artist: 'Caio Nuvem',
        title: 'Noite da Costa',
        date: '2026-12-26',
        time: '22:00',
        pricingMode: 'fee',
        fee: '10000,00',
      },
    ],
  });
  const show = deal.shows[0];
  assert.equal(show.financeScope, 'external');
  assert.equal(show.financeTeamId, 'team-costa');
  assert.equal(show.productionTeamId, 'team-costa');

  addEvidence(state, deal, 'ana', {
    type: 'contract',
    scope: [show.id],
    signed: true,
    file: 'contrato-costa.txt',
  });

  // Na Nine, equipe externa sem operação registrada NÃO gera pendência artificial de fechamento interno
  const posNine = position(state, show.id);
  assert.equal(posNine.terms.scope, 'external');
  assert.equal(posNine.rows.length, 0);
  assert.equal(dealTeamPosition(state, deal).hasMultiTeam, false);

  // 3. Posteriormente, cadastrar pessoa única sem duplicar e conceder acesso à Equipe Nova Costa
  const person = registerOrLinkPerson(state, 'admin', {
    name: 'Marcelo Costa',
    teamId: 'team-costa',
    artists: ['Caio Nuvem'],
    destination: 'MARCELO-COSTA-PIX',
  });
  // Tentativa de cadastrar outro com o mesmo nome falha (identidade única!)
  assert.throws(
    () => registerOrLinkPerson(state, 'admin', { name: 'marcelo costa', teamId: 'team-costa', artists: ['Caio Nuvem'] }),
    /Já existe uma pessoa/,
  );
  // Antes da concessão, ainda não aparece em login ativo
  assert.equal(activeLoginAccounts(state).some((p) => p.id === person.id), false);

  // ADMIN Nine concede acesso (Gestor + Produção + Financeiro) na Equipe Nova Costa
  updatePersonAccess(state, 'admin', person.id, 'team-costa', {
    active: true,
    roles: ['manager', 'producer', 'finance'],
  });
  assert.equal(activeLoginAccounts(state).some((p) => p.id === person.id), true);

  const extActor = actorWithContext(person.id, 'team-costa');
  // Vê EXATAMENTE o mesmo Show já criado (sem duplicar!)
  assert.equal(canSeeShow(state, extActor, show, deal), true);
  assert.equal(canOpenShowProduction(state, extActor, show), true);
  assert.equal(canOpenShowFinance(state, extActor, show), true);
  // NÃO vê Show de outro artista / outra equipe (ex.: Luna Vale) nem carteira geral de clientes Nine
  const lunaShow = findShow(state, 'p03-palco').show;
  assert.equal(canSeeShow(state, extActor, lunaShow), false);
  assert.equal(canOpenShowFinance(state, extActor, lunaShow), false);
  assert.equal(clientsFor(extActor, state).length, 0);
  // Gestor externo NÃO pode conceder acesso de login nem alterar outro time
  assert.throws(
    () => updatePersonAccess(state, extActor, person.id, 'team-costa', { active: true, roles: ['manager'] }),
    /ADMIN Nine/,
  );
  assert.equal(canGrantAccess(state, extActor, 'team-costa'), false);
  assert.equal(canAccessTeam(state, extActor, 'team-nine'), false);

  // 4. Equipe externa opera Produção + Financeiro + fechamento + PDF no mesmo Show
  saveEntry(state, show.id, extActor, 'producao', {
    kind: 'expense',
    requestId: 'costa-som',
    description: 'Som local equipe',
    amount: '1000',
    receiverIdQuery: 'Som Costa Ltda',
    costDestination: 'SOM-COSTA-PIX',
    costDestinationType: 'pix',
    costCategory: 'own',
  });
  // Custo externo fica isolado da visão de custos da Nine!
  assert.equal(activeEntries(productionRecord(state, show.id), NINE_TEAM_ID).length, 0);
  assert.equal(activeEntries(productionRecord(state, show.id), 'team-costa').length, 1);
  deliver(state, show.id, extActor);
  assert.ok(productionRecord(state, show.id).teamDeliveries['team-costa']);
  assert.equal(productionRecord(state, show.id).delivery, null);

  // Financeiro externo recebe R$ 10.000, paga custo e quita carreira -> fecha e gera demonstrativo
  saveReceipt(state, show.id, extActor, {
    requestId: 'rec-costa-full',
    amount: '10000',
    date: '2026-12-26',
    book: 'external',
    holder: team.holderId,
    holderTeamId: 'team-costa',
  });
  const extEntry = activeEntries(productionRecord(state, show.id), 'team-costa')[0];
  markPaid(state, show.id, extActor, {
    entryId: extEntry.id,
    quote: JSON.stringify(directPaymentQuote(state, extEntry)),
    date: '2026-12-27',
  });
  classify(state, show.id, extActor, { entryId: extEntry.id, category: 'own', reason: 'Custo da equipe' });

  const posExt = position(state, show.id, { viewTeamId: 'team-costa' });
  assert.equal(BigInt(posExt.gross), 1000000n);
  assert.equal(posExt.result, 900000n);
  for (const rowMeta of posExt.rows) {
    const cur = position(state, show.id, { viewTeamId: 'team-costa' });
    const row = cur.rows.find((r) => r.line === rowMeta.line);
    payAgreed(state, show.id, extActor, {
      line: row.line,
      quote: agreedQuote(cur, row),
      date: '2026-12-27',
      requestId: 'pay-' + row.line,
    });
  }
  const snap = closeAgreed(state, show.id, extActor);
  assert.equal(snap.teamId, 'team-costa');
  assert.equal(snap.result, '900000');
  const stmt = statement(state, show.id, extActor, 1);
  assert.equal(stmt.own, '540000');
  assert.equal(stmt.teamId, 'team-costa');

  // 5. Revogação corta acesso IMEDIATAMENTE (comandos, consulta, PDF), preservando todo histórico!
  updatePersonAccess(state, 'admin', person.id, 'team-costa', { active: false, roles: [] });
  assert.equal(resolveActor(state, extActor).active, false);
  assert.equal(canSeeShow(state, extActor, show, deal), false);
  assert.equal(canOpenShowFinance(state, extActor, show), false);
  assert.equal(summary(state, extActor), null);
  assert.throws(() => statement(state, show.id, extActor, 1), /escopo/);
  assert.throws(
    () => editShowOperational(state, extActor, show.id, { time: '23:00' }),
    /escopo/,
  );
  // Fatos históricos (fechamento, custo, recebimento, log de acesso) permanecem 100% íntegros!
  assert.equal(show.teamClosures['team-costa'].length, 1);
  assert.equal(activeEntries(productionRecord(state, show.id), 'team-costa').length, 1);
  assert.ok(state.accessLog.some((e) => e.action === 'Acesso revogado' && e.personId === person.id));
});

test('T01 · identidade única em múltiplas equipes, funções combináveis, alternância de contexto e controle não-participante', () => {
  const state = makeFreshState();
  // Equipe controle não-participante (team-cedro) fica inacessível até para ADMIN Nine!
  assert.equal(canAccessTeam(state, 'admin', 'team-cedro'), false);
  assert.equal(resolveActor(state, actorWithContext('admin', 'team-cedro')).active, false);

  // Mesmo cadastro humano ('ana') vinculado a team-nine (Comercial) E team-mare (Produção)
  registerOrLinkPerson(state, 'admin', {
    personId: 'ana',
    teamId: 'team-mare',
    artists: ['Duo Maré'],
  });
  updatePersonAccess(state, 'admin', 'ana', 'team-mare', {
    active: true,
    roles: ['producer', 'finance'],
  });
  const anaNine = resolveActor(state, actorWithContext('ana', NINE_TEAM_ID));
  const anaMare = resolveActor(state, actorWithContext('ana', 'team-mare'));
  assert.equal(anaNine.availableContexts.length, 2);
  assert.equal(anaNine.isSeller, true);
  assert.equal(anaNine.isFinance, false);
  assert.equal(anaMare.isSeller, false);
  assert.equal(anaMare.isProducer, true);
  assert.equal(anaMare.isFinance, true);

  // No contexto Nine, Ana vê seus acordos comerciais; no contexto team-mare, Ana NÃO vende nem lê carteira comercial Nine!
  const mareShow = findShow(state, 'r1-mares').show;
  const mareDeal = findShow(state, 'r1-mares').deal;
  assert.equal(canRead(actorWithContext('ana', NINE_TEAM_ID), mareDeal, state), true);
  assert.equal(canRead(actorWithContext('ana', 'team-mare'), mareDeal, state), false);
  assert.equal(canOpenShowFinance(state, actorWithContext('ana', 'team-mare'), mareShow), true);
  assert.equal(canOpenShowFinance(state, actorWithContext('ana', NINE_TEAM_ID), mareShow), false);

  // Vendedor colega ('bruno') não lê acordo comercial da Ana
  assert.equal(canRead(actorWithContext('bruno', NINE_TEAM_ID), mareDeal, state), false);

  // Editar identidade só ADMIN
  assert.throws(() => editPersonIdentity(state, 'ana', 'ana', { name: 'Outro Nome' }), /ADMIN Nine/);
  editPersonIdentity(state, 'admin', 'prof-mare', { name: 'Renata Costa Silva' });
  assert.equal(state.people.find((p) => p.id === 'prof-mare').name, 'Renata Costa Silva');
  assert.equal(state.receivers['org-team-mare'].name, 'Renata Costa Silva');

  // Impede revogar último ADMIN Nine ativo
  assert.throws(
    () => updatePersonAccess(state, 'admin', 'admin', NINE_TEAM_ID, { active: false, roles: [] }),
    /ao menos um ADMIN Nine/,
  );
});

test('T02 · venda conjunta de R$ 30.000 entre 3 equipes (5k Nine / 10k B / 15k C) nos 3 modos de custódia e travas PF-R03', () => {
  function setupThreeTeamDeal() {
    const state = makeFreshState();
    const teamB = createTeam(state, 'admin', { id: 'team-b', name: 'Equipe Beta', artists: [] });
    transferArtistTeam(state, 'admin', 'Duo Maré', teamB.id, { reason: 'Setup 3 equipes T02', updateProfile: false });
    const teamC = createTeam(state, 'admin', { id: 'team-c', name: 'Equipe Gama', artists: ['Caio Nuvem'] });
    saveProfile(state, 'Duo Maré', 'admin', 'responsibility', { production: 'external', finance: 'external', teamId: teamB.id });
    saveProfile(state, 'Caio Nuvem', 'admin', 'responsibility', { production: 'external', finance: 'external', teamId: teamC.id });

    const deal = addDeal(state, 'ana', {
      clientId: state.clients[0].id,
      priceMode: 'individual',
      total: '30000,00',
      terms: 'Venda conjunta 3 equipes · R$ 30.000',
      shows: [
        { ...blankShow(), artist: 'Luna Vale', title: 'Festival Triplo', date: '2026-12-27', time: '20:00', pricingMode: 'fee', fee: '5000,00' },
        { ...blankShow(), artist: 'Duo Maré', title: 'Festival Triplo', date: '2026-12-27', time: '21:30', pricingMode: 'fee', fee: '10000,00' },
        { ...blankShow(), artist: 'Caio Nuvem', title: 'Festival Triplo', date: '2026-12-27', time: '23:00', pricingMode: 'fee', fee: '15000,00' },
      ],
    });
    addEvidence(state, deal, 'ana', {
      type: 'contract',
      scope: deal.shows.map((s) => s.id),
      signed: true,
      file: 'contrato-triplo.txt',
    });
    return { state, deal, teamB, teamC, sNine: deal.shows[0], sB: deal.shows[1], sC: deal.shows[2] };
  }

  // MODO 1: Nine recebe integralmente R$ 30.000 -> gera duas obrigações distintas: Nine->B (10k) e Nine->C (15k)
  {
    const { state, deal, teamB, teamC, sNine } = setupThreeTeamDeal();
    saveReceipt(state, sNine.id, 'admin', {
      requestId: 'rec-30k-nine',
      amount: '30000',
      date: '2026-12-27',
      book: 'internal',
      holder: 'nine-organization',
      autoAttribute: true,
    });
    let tp = dealTeamPosition(state, deal);
    assert.equal(tp.hasMultiTeam, true);
    assert.equal(tp.teamCount, 3);
    assert.equal(tp.obligations.length, 2);
    const oblB = tp.obligations.find((o) => o.fromTeamId === NINE_TEAM_ID && o.toTeamId === teamB.id);
    const oblC = tp.obligations.find((o) => o.fromTeamId === NINE_TEAM_ID && o.toTeamId === teamC.id);
    assert.equal(oblB.pending, 1000000n);
    assert.equal(oblC.pending, 1500000n);
    assert.equal(tp.internalNetCash, 500000n);

    // PF-R03: tentar repassar R$ 15.000 para Equipe B (que só tem direito a R$ 10.000) DEVE falhar!
    assert.throws(
      () =>
        saveTeamTransfer(state, sNine.id, 'admin', {
          requestId: 'rep-b-excesso',
          direction: 'internal_to_external',
          fromTeamId: NINE_TEAM_ID,
          toTeamId: teamB.id,
          amount: '15000',
          date: '2026-12-28',
          holder: teamB.holderId,
        }),
      /excede o saldo pendente/i,
    );

    // Repasses parciais corretos: 4k + 6k para B, 15k para C
    saveTeamTransfer(state, sNine.id, 'admin', {
      requestId: 'rep-b-1',
      fromTeamId: NINE_TEAM_ID,
      toTeamId: teamB.id,
      amount: '4000',
      date: '2026-12-28',
      holder: teamB.holderId,
    });
    saveTeamTransfer(state, sNine.id, 'admin', {
      requestId: 'rep-b-2',
      fromTeamId: NINE_TEAM_ID,
      toTeamId: teamB.id,
      amount: '6000',
      date: '2026-12-28',
      holder: teamB.holderId,
    });
    saveTeamTransfer(state, sNine.id, 'admin', {
      requestId: 'rep-c-1',
      fromTeamId: NINE_TEAM_ID,
      toTeamId: teamC.id,
      amount: '15000',
      date: '2026-12-28',
      holder: teamC.holderId,
    });
    tp = dealTeamPosition(state, deal);
    assert.equal(tp.pendingOutbound, 0n);
    assert.equal(tp.obligations.every((o) => o.pending === 0n), true);
    assert.equal(tp.internalNetCash, 500000n);

    // Indicadores de contexto (D07/T02): volume comercial = 30k, recebido cliente = 30k, gerido Nine = 5k (sem duplicação!)
    const metrics = financialContextMetrics(state, 'admin');
    assert.ok(metrics.commercialVolume >= 3000000n);
    assert.equal(metrics.thirdPartyTransit, 0n);
  }

  // MODO 2: Equipe C recebe integralmente R$ 30.000 -> gera C->Nine (5k) e C->B (10k); Nine fecha ao receber seus 5k sem depender de C->B!
  {
    const { state, deal, teamB, teamC, sNine } = setupThreeTeamDeal();
    saveReceipt(state, sNine.id, 'admin', {
      requestId: 'rec-30k-c',
      amount: '30000',
      date: '2026-12-27',
      book: 'external',
      holder: teamC.holderId,
      holderTeamId: teamC.id,
      autoAttribute: true,
    });
    let tp = dealTeamPosition(state, deal);
    const oblCNine = tp.obligations.find((o) => o.fromTeamId === teamC.id && o.toTeamId === NINE_TEAM_ID);
    const oblCB = tp.obligations.find((o) => o.fromTeamId === teamC.id && o.toTeamId === teamB.id);
    assert.equal(oblCNine.pending, 500000n);
    assert.equal(oblCB.pending, 1000000n);
    assert.equal(tp.pendingInbound, 500000n);

    // Nine ainda NÃO tem caixa (0), pois C ainda não repassou 5k
    assert.equal(tp.internalNetCash, 0n);

    // Equipe C repassa 5k à Nine (mas ainda NÃO repassou 10k para B!)
    saveTeamTransfer(state, sNine.id, 'admin', {
      requestId: 'rep-c-nine',
      fromTeamId: teamC.id,
      toTeamId: NINE_TEAM_ID,
      amount: '5000',
      date: '2026-12-28',
      holder: 'nine-organization',
    });
    tp = dealTeamPosition(state, deal);
    assert.equal(tp.pendingInbound, 0n);
    assert.equal(tp.internalNetCash, 500000n);
    // Obrigação externa->externa C->B continua visível (10k), mas NÃO bloqueia a Nine!
    const posNine = position(state, sNine.id);
    assert.equal(
      posNine.issues.some((i) => i.includes('Repasse')),
      false,
    );

    // Registrar também o repasse externo->externo C->B (10k)
    saveTeamTransfer(state, sNine.id, 'admin', {
      requestId: 'rep-c-b',
      fromTeamId: teamC.id,
      toTeamId: teamB.id,
      amount: '10000',
      date: '2026-12-28',
      holder: teamB.holderId,
    });
    tp = dealTeamPosition(state, deal);
    assert.equal(tp.obligations.find((o) => o.fromTeamId === teamC.id && o.toTeamId === teamB.id).pending, 0n);
  }

  // MODO 3: Recebimentos separados (5k Nine, 10k B, 15k C) -> ZERO repasses entre equipes!
  {
    const { state, deal, teamB, teamC, sNine } = setupThreeTeamDeal();
    saveSplitReceipt(state, sNine.id, 'admin', {
      requestId: 'split-3-teams',
      amount: '30000',
      date: '2026-12-27',
      splitParts: [
        { amount: '5000', book: 'internal', holder: 'nine-organization', holderTeamId: NINE_TEAM_ID },
        { amount: '10000', book: 'external', holder: teamB.holderId, holderTeamId: teamB.id },
        { amount: '15000', book: 'external', holder: teamC.holderId, holderTeamId: teamC.id },
      ],
    });
    const tp = dealTeamPosition(state, deal);
    assert.equal(tp.obligations.length, 0);
    assert.equal(tp.pendingInbound, 0n);
    assert.equal(tp.pendingOutbound, 0n);
    assert.equal(tp.internalNetCash, 500000n);
  }
});

test('T02 · generalização real para 5 equipes distintas num mesmo acordo (sem código hardcoded para 2 ou 3)', () => {
  const state = makeFreshState();
  // Criar 4 equipes externas adicionais + team-nine = 5 equipes distintas!
  const extTeams = ['Equipe Norte', 'Equipe Sul', 'Equipe Leste', 'Equipe Oeste'].map((name, i) =>
    createTeam(state, 'admin', { id: `team-5-${i + 1}`, name, artists: [] }),
  );
  const shows = [
    {
      ...blankShow(),
      artist: 'Luna Vale',
      title: 'Mega Festival 5 Equipes',
      date: '2026-12-28',
      time: '19:00',
      pricingMode: 'fee',
      fee: '2000,00',
    },
    ...extTeams.map((t, idx) => ({
      ...blankShow(),
      artist: ARTISTS[(idx + 1) % ARTISTS.length],
      title: 'Mega Festival 5 Equipes',
      date: '2026-12-28',
      time: `${20 + idx}:00`,
      pricingMode: 'fee',
      fee: `${(idx + 2) * 1000},00`, // 2k, 3k, 4k, 5k -> total 2+2+3+4+5 = 16k
    })),
  ];
  const deal = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '16000,00',
    terms: 'Acordo com 5 equipes distintas',
    shows,
  });
  // Assegurar financeTeamId explícito para cada apresentação das 5 equipes
  deal.shows[0].financeScope = 'internal';
  deal.shows[0].financeTeamId = NINE_TEAM_ID;
  extTeams.forEach((t, idx) => {
    deal.shows[idx + 1].financeScope = 'external';
    deal.shows[idx + 1].financeTeamId = t.id;
    deal.shows[idx + 1].productionAssignment = 'external';
    deal.shows[idx + 1].productionTeamId = t.id;
  });
  addEvidence(state, deal, 'ana', {
    type: 'contract',
    scope: deal.shows.map((s) => s.id),
    signed: true,
    file: 'contrato-5-equipes.txt',
  });

  // Nine recebe os R$ 16.000 integrais
  saveReceipt(state, deal.shows[0].id, 'admin', {
    requestId: 'rec-5-teams',
    amount: '16000',
    date: '2026-12-28',
    book: 'internal',
    holder: 'nine-organization',
    autoAttribute: true,
  });
  let tp = dealTeamPosition(state, deal);
  assert.equal(tp.teamCount, 5);
  assert.equal(tp.obligations.length, 4);
  assert.equal(tp.pendingOutbound, 1400000n);
  assert.equal(tp.internalNetCash, 200000n);

  // Quitar todos os 4 repasses individualmente
  extTeams.forEach((t, idx) => {
    saveTeamTransfer(state, deal.shows[0].id, 'admin', {
      requestId: `rep-5-${idx}`,
      fromTeamId: NINE_TEAM_ID,
      toTeamId: t.id,
      amount: String((idx + 2) * 1000),
      date: '2026-12-29',
      holder: t.holderId,
    });
  });
  tp = dealTeamPosition(state, deal);
  assert.equal(tp.pendingOutbound, 0n);
  assert.equal(tp.internalNetCash, 200000n);
});

test('PF-R01 e PF-R02 · mudança de gestão/cancelamento preserva repasses históricos e titular divergente não quita pendência', () => {
  const state = makeFreshState();
  const teamB = createTeam(state, 'admin', { id: 'team-r02', name: 'Equipe R02', artists: [] });
  transferArtistTeam(state, 'admin', 'Duo Maré', teamB.id, { reason: 'Setup PF-R01/R02', updateProfile: false });
  saveProfile(state, 'Duo Maré', 'admin', 'responsibility', { production: 'external', finance: 'external', teamId: teamB.id });

  const deal = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '20000,00',
    terms: 'PF-R01 e PF-R02',
    shows: [
      { ...blankShow(), artist: 'Luna Vale', title: 'Evento R01/R02', date: '2026-12-29', time: '22:00', pricingMode: 'fee', fee: '5000,00' },
      { ...blankShow(), artist: 'Duo Maré', title: 'Evento R01/R02', date: '2026-12-29', time: '23:30', pricingMode: 'fee', fee: '15000,00' },
    ],
  });
  addEvidence(state, deal, 'ana', {
    type: 'contract',
    scope: deal.shows.map((s) => s.id),
    signed: true,
    file: 'contrato-r01.txt',
  });
  const [sNine, sExt] = deal.shows;

  // Equipe externa recebe R$ 20.000
  saveReceipt(state, sNine.id, 'admin', {
    requestId: 'rec-r02-ext',
    amount: '20000',
    date: '2026-12-29',
    book: 'external',
    holder: teamB.holderId,
    holderTeamId: teamB.id,
    autoAttribute: true,
  });

  // PF-R02: tentar repasse para titular DIVERGENTE ('r1-palco' em vez de 'nine-organization') sem flag explícita é REJEITADO!
  assert.throws(
    () =>
      saveTeamTransfer(state, sNine.id, 'admin', {
        requestId: 'rep-div-blocked',
        fromTeamId: teamB.id,
        toTeamId: NINE_TEAM_ID,
        amount: '5000',
        date: '2026-12-30',
        holder: 'r1-palco',
      }),
    /difere do titular pagador/i,
  );

  // PF-R02: com confirmação explícita (allowDivergentHolder: true), registra como divergente mas NÃO quita o saldo pendente nem libera caixa do titular esperado!
  const divTr = saveTeamTransfer(state, sNine.id, 'admin', {
    requestId: 'rep-div-explicit',
    fromTeamId: teamB.id,
    toTeamId: NINE_TEAM_ID,
    amount: '5000',
    date: '2026-12-30',
    holder: 'r1-palco',
    allowDivergentHolder: true,
    reason: 'Repasse caiu em conta terceira divergente',
  });
  assert.equal(divTr.holderDivergent, true);
  let tp = dealTeamPosition(state, deal);
  assert.equal(tp.divergentTransfers.length, 1);
  assert.equal(tp.pendingInbound, 500000n); // NÃO quitou!
  assert.equal(tp.internalNetCash, 0n); // NÃO creditou caixa do titular esperado!

  // Estornar divergente e registrar no titular correto ('nine-organization')
  undoTeamTransfer(state, sNine.id, 'admin', {
    transferId: divTr.id,
    onlyWrongRecord: true,
    reason: 'Estorno de destino divergente',
  });
  saveTeamTransfer(state, sNine.id, 'admin', {
    requestId: 'rep-ok-nine',
    fromTeamId: teamB.id,
    toTeamId: NINE_TEAM_ID,
    amount: '5000',
    date: '2026-12-30',
    holder: 'nine-organization',
  });
  tp = dealTeamPosition(state, deal);
  assert.equal(tp.pendingInbound, 0n);
  assert.equal(tp.internalNetCash, 500000n);

  // PF-R01: alterar gestão financeira do Show externo para interna OU cancelar o Show externo NÃO apaga o repasse histórico!
  acknowledgeImpact(token => changeScopes(state, sExt.id, 'admin', { assignment: 'lia', finance: 'internal' }, token));
  tp = dealTeamPosition(state, deal);
  assert.equal(tp.transfers.filter((t) => !t.voided).length, 1);
  assert.equal(tp.hasHistoricalTransfers, true);
  assert.equal(tp.hasMultiTeam, true);
  assert.equal(tp.internalNetCash, 500000n);

  // Cancelar o Show irmão também preserva o histórico
  acknowledgeImpact(token => changePhase(state, deal, sExt, 'admin', 'canceled', 'Cancelamento parcial pós-repasse', null, token));
  tp = dealTeamPosition(state, deal);
  assert.equal(tp.transfers.filter((t) => !t.voided).length, 1);
  assert.equal(tp.hasHistoricalTransfers, true);
});

test('PF-R04 · upgradeHo05State v2/v3 -> v4 limpa snapshot retroativo v2 não verificado, preserva fechados/explícitos e é idempotente', () => withHo05((base) => {
  // 1. Upgrade a partir de um estado v3 normal -> v4
  const v3 = structuredClone(base);
  delete v3.teams;
  delete v3.people;
  delete v3.receivers['org-team-alexia'];
  delete v3.artistProfiles['DJ Alexia'][0].teamId;
  delete v3.artistProfiles['DJ Alexia'][0].externalFeeMode;
  v3.ho05SchemaVersion = 3;

  const up1 = upgradeHo05State(v3);
  assert.equal(up1.upgraded, true);
  assert.equal(up1.state.ho05SchemaVersion, HO05_SCHEMA_VERSION);
  assert.ok(up1.state.teams.some((t) => t.id === 'team-alexia'));
  // Matheus permanece inativo após upgrade (equipe externa sem login inicial!)
  const matheus = up1.state.people.find((p) => p.id === 'matheus');
  assert.equal(matheus.links[0].active, false);
  assert.equal(up1.state.artistProfiles['DJ Alexia'].at(-1).externalFeeMode, 'exempt');
  // 2a execução é estritamente idempotente!
  const up2 = upgradeHo05State(up1.state);
  assert.equal(up2.upgraded, false);

  // 2. PF-R04: Estado v2 com snapshot retroativo sem profileVersion (perfil contemporâneo NÃO tinha taxas!)
  const v2 = structuredClone(base);
  v2.ho05SchemaVersion = 2;
  const { show } = findShow(v2, 'ho05-aimi-noite');
  show.economicTerms = []; // Aberto, sem termos explícitos gravados
  // Perfil v1 contemporâneo à venda NÃO tinha taxas; v2 posterior adicionou 10%
  v2.artistProfiles['DJ Aimi'] = [
    {
      minimum: 250000,
      production: 'internal',
      finance: 'internal',
      version: 1,
      at: '2026-01-01T12:00:00Z',
    },
    {
      minimum: 250000,
      production: 'internal',
      finance: 'internal',
      defaultFee: '10',
      defaultCommission: '10',
      defaultHolder: 'nine-organization',
      defaultPayer: 'nine-organization',
      version: 2,
      at: '2026-12-05T12:00:00Z', // posterior à venda (2026-11-28)!
    },
  ];
  show.confirmedEconomicSnapshot = {
    scope: 'internal',
    sold: '2026-11-28',
    versionId: v2.artistRules['DJ Aimi'][0].id,
    agreed: true,
    payer: 'nine-organization',
    holder: 'nine-organization',
    fee: { units: 100000, personId: 'nine-organization', specific: false },
    commission: { units: 100000, personId: 'ho05-samyr', specific: false },
    // sem profileVersion (assinatura de v2!)
    capturedAt: '2026-11-28T14:00:00Z',
  };

  const audited = upgradeHo05State(v2);
  assert.equal(audited.upgraded, true);
  const auditedShow = findShow(audited.state, 'ho05-aimi-noite').show;
  assert.equal(auditedShow.confirmedEconomicSnapshot.retroactiveAuditCleared, true);
  assert.equal(auditedShow.confirmedEconomicSnapshot.legacyGap, true);
  assert.equal(auditedShow.confirmedEconomicSnapshot.agreed, false);
  assert.equal(auditedShow.confirmedEconomicSnapshot.fee.units, null);
  assert.equal(auditedShow.confirmedEconomicSnapshot.commission.units, null);
  // Show explícito (Keevin com 0% explícito em economicTerms) fica 100% preservado!
  const keevinTerms = termsOf(findShow(audited.state, 'ho05-keevin-centavos').show);
  assert.equal(keevinTerms.fee.units, 0);
  // Idempotente após auditoria
  assert.equal(upgradeHo05State(audited.state).upgraded, false);
}));
