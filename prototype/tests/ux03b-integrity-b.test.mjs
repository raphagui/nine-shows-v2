import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  canEditShowLocal,
  canManageAgreement,
  canRead,
  canReadShow,
  canSee,
  configureEnvironment,
  editAgreement,
  editSchedule,
  findShow,
} from '../src/domain.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  canOpenArtistProfile,
  canOpenShowFinance,
  canOpenShowProduction,
  canReadCommercial,
  canReadShowCommercial,
  canSeeShow,
  canViewStatement,
  createTeam,
  editShowOperational,
  registerOrLinkPerson,
  resolveActor,
  showFinanceTeamId,
  transferArtistTeam,
  updatePersonAccess,
  updatePersonArtists,
  updateTeam,
} from '../src/teams.mjs';
import { financeList, productionList, saveEntry } from '../src/production.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { saveVersion } from '../src/economics.mjs';
import { dealTeamPosition, financialContextMetrics, position, statement } from '../src/settlement.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { financeShow } from '../src/r1-finance.mjs';
import { artistIndex } from '../src/r1-artists.mjs';
import { deriveNotifications, personDetailView, teamDetailView } from '../src/ux03b-views.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';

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

function setupMultiArtistTeam(state) {
  // Transferir Jhow para team-alexia via transferência autorizada para compor equipe multiartista limpa
  transferArtistTeam(state, 'admin', 'Jhow', 'team-alexia', {
    reason: 'Setup equipe multiartista Alexia + Jhow',
  });
  // Criar um Show da equipe team-alexia para Jhow (confirmado)
  const dealJhowExt = addDeal(state, 'samyr', {
    clientId: state.clients[0].id,
    terms: 'Show Jhow na equipe multiartista',
    shows: [
      {
        ...blankShow(),
        artist: 'Jhow',
        title: 'Show Jhow Equipe Multi',
        date: '2026-12-26',
        time: '22:00',
        pricingMode: 'fee',
        price: '6000,00',
        fee: '6000,00',
      },
    ],
  });
  addEvidence(state, dealJhowExt, 'samyr', {
    type: 'contract',
    scope: [dealJhowExt.shows[0].id],
    signed: true,
    file: 'contrato-jhow-ext.pdf',
  });
  return { dealJhowExt, showJhowExt: dealJhowExt.shows[0] };
}

test('R10 · separa vínculo profissional de escopo de acesso ativo: gestor restrito mantém autonomia sem ampliar escopo próprio ou alheio', () => {
  withHo05((state) => {
    setupMultiArtistTeam(state);

    // Ativar Matheus com múltiplas funções (gestor + financeiro + produção), restrito APENAS a DJ Alexia
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'selected',
      artists: ['DJ Alexia'],
    });
    // Criar segundo usuário ativo restrito apenas a DJ Alexia
    const colFin = registerOrLinkPerson(state, 'admin', {
      name: 'Camila Fin Alexia',
      teamId: 'team-alexia',
      artists: ['DJ Alexia'],
    });
    updatePersonAccess(state, 'admin', colFin.id, 'team-alexia', {
      active: true,
      roles: ['finance'],
      artistScopeMode: 'selected',
      artists: ['DJ Alexia'],
    });

    const matheusActor = actorWithContext('matheus', 'team-alexia');

    // 1. Bloqueio de autoampliação via updatePersonArtists e registerOrLinkPerson
    assert.throws(
      () => updatePersonArtists(state, matheusActor, 'matheus', 'team-alexia', ['DJ Alexia', 'Jhow']),
      /ADMIN Nine/,
    );
    assert.throws(
      () =>
        registerOrLinkPerson(state, matheusActor, {
          teamId: 'team-alexia',
          personId: 'matheus',
          artists: ['Jhow'],
        }),
      /escopo|ADMIN Nine/i,
    );
    assert.deepEqual(resolveActor(state, matheusActor).scopedArtists, ['DJ Alexia']);

    // 2. Bloqueio de ampliação de terceiro usuário ativo
    assert.throws(
      () => updatePersonArtists(state, matheusActor, colFin.id, 'team-alexia', ['DJ Alexia', 'Jhow']),
      /ADMIN Nine/,
    );
    assert.throws(
      () =>
        registerOrLinkPerson(state, matheusActor, {
          teamId: 'team-alexia',
          personId: colFin.id,
          artists: ['DJ Alexia'],
        }),
      /ADMIN Nine/,
    );

    // 3. Bloqueio de cadastrar profissional sem login para artista FORA do escopo do gestor (Jhow)
    assert.throws(
      () =>
        registerOrLinkPerson(state, matheusActor, {
          name: 'Roadie Fora Escopo',
          teamId: 'team-alexia',
          artists: ['Jhow'],
        }),
      /próprio escopo autorizado/,
    );

    // 4. Autonomia legítima preservada: cadastrar e editar profissional SEM login DENTRO do próprio escopo (DJ Alexia)
    const roadie = registerOrLinkPerson(state, matheusActor, {
      name: 'Lucas Técnico Alexia',
      teamId: 'team-alexia',
      artists: ['DJ Alexia'],
    });
    assert.equal(roadie.links[0].active, false);
    assert.deepEqual(roadie.links[0].roles, []);
    assert.deepEqual(roadie.links[0].artists, ['DJ Alexia']);
    // Gestor pode atualizar vínculo profissional de pessoa sem login dentro do seu escopo (inclusive esvaziar e recolocar)
    updatePersonArtists(state, matheusActor, roadie.id, 'team-alexia', []);
    assert.deepEqual(roadie.links[0].artists, []);
    updatePersonArtists(state, matheusActor, roadie.id, 'team-alexia', ['DJ Alexia']);
    assert.deepEqual(roadie.links[0].artists, ['DJ Alexia']);
    // Mas NÃO pode conceder login nem ampliar para Jhow
    assert.throws(
      () => updatePersonAccess(state, matheusActor, roadie.id, 'team-alexia', { active: true, roles: ['producer'] }),
      /ADMIN Nine/,
    );
    assert.throws(
      () => updatePersonArtists(state, matheusActor, roadie.id, 'team-alexia', ['Jhow']),
      /próprio escopo autorizado/,
    );

    // 5. UI personDetailView: oculta "Editar vínculos" para gestor em usuário ativo, mantém em profissional sem login
    const selfHtml = personDetailView(state, {}, matheusActor, 'matheus');
    assert.doesNotMatch(selfHtml, /data-kind="edit-links"/, 'Gestor não vê Editar vínculos no próprio acesso ativo');
    assert.match(selfHtml, /Escopo gerido por ADMIN Nine/);
    const roadieHtml = personDetailView(state, {}, matheusActor, roadie.id);
    assert.match(roadieHtml, /data-kind="edit-links"/, 'Gestor mantém Editar vínculos em profissional sem login');

    // 6. Acesso concedido original permanece intacto
    const { deal, show: alexiaShow } = findShow(state, 'ho05-alexia-externa');
    assert.equal(canSeeShow(state, matheusActor, alexiaShow, deal), true);
    assert.equal(canOpenShowFinance(state, matheusActor, alexiaShow), true);
  });
});

test('R11 · lista vazia ([]) significa ZERO artistas (nunca todos), modo explícito all vs selected e UI natural', () => {
  withHo05((state) => {
    const { dealJhowExt, showJhowExt } = setupMultiArtistTeam(state);
    const { deal: dealAlexia, show: showAlexia } = findShow(state, 'ho05-alexia-externa');

    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'selected',
      artists: ['DJ Alexia'],
    });
    const matheusActor = actorWithContext('matheus', 'team-alexia');

    // 1. Remover todos os artistas via updatePersonArtists(..., []) -> ZERO acesso (nunca expansão para equipe toda!)
    updatePersonArtists(state, 'admin', 'matheus', 'team-alexia', []);
    const resolvedEmpty = resolveActor(state, matheusActor);
    assert.equal(resolvedEmpty.artistScopeMode, 'selected');
    assert.deepEqual(resolvedEmpty.scopedArtists, []);
    assert.equal(canSeeShow(state, matheusActor, showAlexia, dealAlexia), false);
    assert.equal(canSeeShow(state, matheusActor, showJhowExt, dealJhowExt), false);
    assert.equal(canReadShow(matheusActor, dealAlexia, showAlexia, state), false);
    assert.equal(canOpenShowFinance(state, matheusActor, showAlexia), false);
    assert.equal(canOpenShowProduction(state, matheusActor, showAlexia), false);
    const htmlEmpty = personDetailView(state, {}, actorWithContext('admin', NINE_TEAM_ID), 'matheus');
    assert.match(htmlEmpty, /Nenhum artista vinculado/);
    assert.doesNotMatch(htmlEmpty, /Todos os artistas da equipe/);

    // 2. Modo explícito 'all' autorizado por ADMIN Nine -> vê TODOS os artistas da equipe!
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'all',
    });
    const resolvedAll = resolveActor(state, matheusActor);
    assert.equal(resolvedAll.artistScopeMode, 'all');
    assert.equal(canSeeShow(state, matheusActor, showAlexia, dealAlexia), true);
    assert.equal(canSeeShow(state, matheusActor, showJhowExt, dealJhowExt), true);
    assert.equal(canReadShow(matheusActor, dealAlexia, showAlexia, state), true);
    assert.equal(canReadShow(matheusActor, dealJhowExt, showJhowExt, state), true);
    const htmlAll = personDetailView(state, {}, actorWithContext('admin', NINE_TEAM_ID), 'matheus');
    assert.match(htmlAll, /Todos os artistas da equipe/);

    // 3. Vínculo legado ambíguo sem artistScopeMode e com artists: [] NÃO se autoeleva!
    const legacyAmb = {
      id: 'leg-amb-ext',
      roleKey: 'leg-amb-ext',
      name: 'Legado Ambíguo',
      initials: 'LA',
      links: [{ org: 'team-alexia', roles: ['manager'], artists: [], active: true }],
    };
    state.people.push(legacyAmb);
    const ambActor = actorWithContext('leg-amb-ext', 'team-alexia');
    assert.deepEqual(resolveActor(state, ambActor).scopedArtists, []);
    assert.equal(canSeeShow(state, ambActor, showAlexia, dealAlexia), false);
    assert.equal(canReadShow(ambActor, dealAlexia, showAlexia, state), false);

    // 4. Vínculo legado com evidência explícita (artists: ['DJ Alexia'], sem artistScopeMode) preserva exatamente DJ Alexia
    const legacyValid = {
      id: 'leg-val-ext',
      roleKey: 'leg-val-ext',
      name: 'Legado Válido',
      initials: 'LV',
      links: [{ org: 'team-alexia', roles: ['manager'], artists: ['DJ Alexia'], active: true }],
    };
    state.people.push(legacyValid);
    const valActor = actorWithContext('leg-val-ext', 'team-alexia');
    assert.equal(canSeeShow(state, valActor, showAlexia, dealAlexia), true);
    assert.equal(canSeeShow(state, valActor, showJhowExt, dealJhowExt), false);
  });
});

test('R12 · 3 equipes, conflito de pertencimento impedido e transferência auditada preserva Shows fechados, abertos com dinheiro em trânsito e futuros', () => {
  withHo05((state) => {
    // 1. Impede criar ou editar equipe duplicando artista já pertencente a outra equipe
    assert.throws(
      () => createTeam(state, 'admin', { id: 'team-dup', name: 'Equipe Duplicada', artists: ['DJ Alexia'] }),
      /já pertence à equipe Equipe DJ Alexia/,
    );
    const teamNova = createTeam(state, 'admin', { id: 'team-nova', name: 'Equipe Nova Gestão', artists: [] });
    assert.throws(
      () => updateTeam(state, 'admin', teamNova.id, { artists: ['DJ Alexia'] }),
      /já pertence à equipe Equipe DJ Alexia/,
    );

    // 2. Preparar histórico ANTES da transferência na team-alexia:
    //    (a) Show fechado v1 (ho05-alexia-externa)
    //    (b) Show aberto em pacote misto 3 equipes / dinheiro em trânsito (Nine recebeu 15k -> 10k a repassar para team-alexia)
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'all',
    });
    const matheusOld = actorWithContext('matheus', 'team-alexia');
    const { deal: dealClosed, show: showClosed } = findShow(state, 'ho05-alexia-externa');
    saveVersion(state, 'DJ Alexia', 'admin', {
      effective: '2026-01-01',
      artistPayee: 'ho05-alexia',
      shares: [{ personId: 'ho05-alexia', percent: '100' }],
    });
    saveReceipt(state, showClosed.id, matheusOld, {
      amount: '8500,00',
      date: '2026-12-15',
      book: 'external',
      holder: 'org-team-alexia',
      holderTeamId: 'team-alexia',
    });
    const pClose = position(state, showClosed.id, { viewTeamId: 'team-alexia' });
    payAgreed(state, showClosed.id, matheusOld, {
      line: pClose.rows[0].line,
      quote: agreedQuote(pClose, pClose.rows[0]),
      date: '2026-12-16',
    });
    const snapV1 = closeAgreed(state, showClosed.id, matheusOld);
    assert.equal(snapV1.version, 1);

    const dealTransit = addDeal(state, 'samyr', {
      clientId: state.clients[0].id,
      terms: 'Pacote misto pré-transferência com trânsito',
      shows: [
        { ...blankShow(), artist: 'Jhow', title: 'Misto Trânsito R12', date: '2026-12-27', time: '22:00', pricingMode: 'fee', price: '5000,00', fee: '5000,00' },
        { ...blankShow(), artist: 'DJ Alexia', title: 'Misto Trânsito R12', date: '2026-12-27', time: '23:30', pricingMode: 'fee', price: '10000,00', fee: '10000,00' },
      ],
    });
    addEvidence(state, dealTransit, 'samyr', {
      type: 'contract',
      scope: dealTransit.shows.map((s) => s.id),
      signed: true,
      file: 'ctr-transito.pdf',
    });
    const [showNineOpen, showAlexiaOpen] = dealTransit.shows;
    saveReceipt(state, showNineOpen.id, 'admin', {
      amount: '15000,00',
      date: '2026-12-27',
      book: 'internal',
      holder: 'nine-organization',
      autoAttribute: true,
    });
    assert.equal(dealTeamPosition(state, dealTransit).obligations[0].toTeamId, 'team-alexia');

    // 3. Executar transferência auditada de DJ Alexia -> team-nova (ADMIN Nine)
    const tr = transferArtistTeam(state, 'admin', 'DJ Alexia', teamNova.id, {
      reason: 'Mudança contratual de escritório para 2027',
    });
    assert.equal(tr.toTeamId, teamNova.id);
    assert.deepEqual(tr.fromTeamIds, ['team-alexia']);
    assert.ok(state.teams.find((t) => t.id === teamNova.id).artists.includes('DJ Alexia'));
    assert.equal(state.teams.find((t) => t.id === 'team-alexia').artists.includes('DJ Alexia'), false);

    // 4. Criar gestor na team-nova com acesso total
    const pNova = registerOrLinkPerson(state, 'admin', {
      name: 'Gestor Nova Equipe',
      teamId: teamNova.id,
      artists: ['DJ Alexia'],
    });
    updatePersonAccess(state, 'admin', pNova.id, teamNova.id, {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'all',
    });
    const novaActor = actorWithContext(pNova.id, teamNova.id);

    // Histórico NÃO transferido nem exposto à team-nova!
    assert.equal(showFinanceTeamId(state, showClosed), 'team-alexia');
    assert.equal(showFinanceTeamId(state, showAlexiaOpen), 'team-alexia');
    assert.equal(dealTeamPosition(state, dealTransit).obligations[0].toTeamId, 'team-alexia', 'Dinheiro em trânsito permanece devido à equipe histórica');
    assert.equal(canSeeShow(state, novaActor, showClosed, dealClosed), false);
    assert.equal(canReadShow(novaActor, dealClosed, showClosed, state), false);
    assert.equal(canEditShowLocal(novaActor, dealClosed, showClosed, state), false);
    assert.equal(canOpenShowFinance(state, novaActor, showClosed), false);
    assert.equal(canOpenShowProduction(state, novaActor, showClosed), false);
    assert.equal(canSeeShow(state, novaActor, showAlexiaOpen, dealTransit), false);
    assert.equal(canReadShow(novaActor, dealTransit, showAlexiaOpen, state), false);
    assert.throws(() => statement(state, showClosed.id, novaActor, 1, 'team-alexia'), /fora do seu escopo/);

    // Antiga equipe team-alexia PRESERVA acesso legítimo ao fechado (PDF v1) e ao aberto com dinheiro em trânsito!
    assert.equal(canSeeShow(state, matheusOld, showClosed, dealClosed), true);
    assert.equal(statement(state, showClosed.id, matheusOld, 1, 'team-alexia').version, 1);
    assert.equal(canSeeShow(state, matheusOld, showAlexiaOpen, dealTransit), true);
    assert.equal(canOpenShowFinance(state, matheusOld, showAlexiaOpen), true);

    // 5. Show FUTURO criado após a transferência nasce na team-nova (isolado da team-alexia!)
    const dealFuture = addDeal(state, 'samyr', {
      clientId: state.clients[0].id,
      terms: 'Show futuro nova gestão',
      shows: [
        { ...blankShow(), artist: 'DJ Alexia', title: 'Turnê 2027 Nova', date: '2027-01-15', time: '23:00', pricingMode: 'fee', price: '12000,00', fee: '12000,00' },
      ],
    });
    addEvidence(state, dealFuture, 'samyr', { type: 'contract', scope: [dealFuture.shows[0].id], signed: true, file: 'ctr-fut.pdf' });
    const showFuture = dealFuture.shows[0];
    assert.equal(showFinanceTeamId(state, showFuture), teamNova.id);
    assert.equal(canSeeShow(state, novaActor, showFuture, dealFuture), true);
    assert.equal(canOpenShowFinance(state, novaActor, showFuture), true);
    assert.equal(canReadShow(novaActor, dealFuture, showFuture, state), true);
    assert.equal(canSeeShow(state, matheusOld, showFuture, dealFuture), false, 'Antiga equipe não vê Show futuro da nova equipe');
    assert.equal(canReadShow(matheusOld, dealFuture, showFuture, state), false);

    // 6. ADMIN Nine transversal e Artista continuam funcionando corretamente
    const adminInAlexia = actorWithContext('admin', 'team-alexia');
    const adminInNova = actorWithContext('admin', teamNova.id);
    assert.equal(canSeeShow(state, adminInAlexia, showClosed, dealClosed), true);
    assert.equal(canSeeShow(state, adminInAlexia, showFuture, dealFuture), false);
    assert.equal(canSeeShow(state, adminInNova, showFuture, dealFuture), true);
    assert.equal(canSeeShow(state, adminInNova, showClosed, dealClosed), false);

    // Perfil do artista em team-nova NÃO lista Show histórico de team-alexia!
    const alexiaIdx = String(ARTISTS.indexOf('DJ Alexia'));
    const profileHtmlNova = artistIndex(state, novaActor, alexiaIdx);
    assert.match(profileHtmlNova, /Turnê 2027 Nova/);
    assert.doesNotMatch(profileHtmlNova, /Festival Costa Fictícia/);
  });
});

test('R13 · política de escopo unificada em todos os módulos (lista, ficha, agenda, produção, financeiro, artistas, notificações, PDF, agregados, comandos e revogação)', () => {
  withHo05((state) => {
    const { dealJhowExt, showJhowExt } = setupMultiArtistTeam(state);
    const { deal: dealAlexia, show: showAlexia } = findShow(state, 'ho05-alexia-externa');
    const { deal: dealAimi, show: showAimi } = findShow(state, 'ho05-aimi-noite');

    // Criar gestor restrito APENAS a Jhow dentro de team-alexia (que tem DJ Alexia + Jhow)
    const pJhow = registerOrLinkPerson(state, 'admin', {
      name: 'Gestor Restrito Jhow',
      teamId: 'team-alexia',
      artists: ['Jhow'],
    });
    updatePersonAccess(state, 'admin', pJhow.id, 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'selected',
      artists: ['Jhow'],
    });
    const jhowActor = actorWithContext(pJhow.id, 'team-alexia');

    // Gestor total autorizado na mesma equipe
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'all',
    });
    const fullActor = actorWithContext('matheus', 'team-alexia');

    // 1. Gestor restrito a Jhow: NENHUM vazamento de DJ Alexia (mesma equipe) nem DJ Aimi (Nine)!
    for (const [label, deal, show] of [
      ['DJ Alexia (mesma equipe)', dealAlexia, showAlexia],
      ['DJ Aimi (Nine)', dealAimi, showAimi],
    ]) {
      assert.equal(canSeeShow(state, jhowActor, show, deal), false, `canSeeShow bloqueia ${label}`);
      assert.equal(canSee(jhowActor, show, state), false, `domain.canSee bloqueia ${label}`);
      assert.equal(canRead(jhowActor, deal, state), false, `domain.canRead bloqueia ${label}`);
      assert.equal(canReadShow(jhowActor, deal, show, state), false, `domain.canReadShow bloqueia ${label}`);
      assert.equal(canReadCommercial(state, jhowActor, deal), false, `canReadCommercial bloqueia ${label}`);
      assert.equal(canReadShowCommercial(state, jhowActor, show, deal), false, `canReadShowCommercial bloqueia ${label}`);
      assert.equal(canEditShowLocal(jhowActor, deal, show, state), false, `canEditShowLocal bloqueia ${label}`);
      assert.equal(canManageAgreement(jhowActor, deal, state), false, `canManageAgreement bloqueia ${label}`);
      assert.equal(canOpenShowProduction(state, jhowActor, show), false, `canOpenShowProduction bloqueia ${label}`);
      assert.equal(canOpenShowFinance(state, jhowActor, show), false, `canOpenShowFinance bloqueia ${label}`);
    }
    assert.equal(canOpenArtistProfile(state, jhowActor, 'DJ Alexia'), false);
    assert.equal(canOpenArtistProfile(state, jhowActor, 'Jhow'), true);

    // Comandos diretos sobre DJ Alexia bloqueados!
    assert.throws(() => editSchedule(state, dealAlexia, showAlexia, jhowActor, { date: '2026-12-16', time: '22:00', duration: '60', overnight: false }), /escopo|vendedor/i);
    assert.throws(() => editAgreement(state, dealAlexia, showAlexia, jhowActor, { conditionsOnly: true, showConditions: {} }), /escopo|vendedor/i);
    assert.throws(() => editShowOperational(state, jhowActor, showAlexia.id, { time: '23:00' }), /escopo/i);
    assert.throws(() => saveEntry(state, showAlexia.id, jhowActor, 'producao', { kind: 'expense', description: 'Invasão', amount: '100' }), /escopo/i);

    // 2. Gestor restrito a Jhow NÃO tem seu próprio módulo autorizado escondido!
    assert.equal(canSeeShow(state, jhowActor, showJhowExt, dealJhowExt), true);
    assert.equal(canSee(jhowActor, showJhowExt, state), true);
    assert.equal(canReadShow(jhowActor, dealJhowExt, showJhowExt, state), true);
    assert.equal(canReadShowCommercial(state, jhowActor, showJhowExt, dealJhowExt), true);
    assert.equal(canEditShowLocal(jhowActor, dealJhowExt, showJhowExt, state), true);
    assert.equal(canOpenShowProduction(state, jhowActor, showJhowExt), true);
    assert.equal(canOpenShowFinance(state, jhowActor, showJhowExt), true);
    assert.deepEqual(financeList(state, jhowActor).map((s) => s.id), [showJhowExt.id]);
    assert.deepEqual(productionList(state, jhowActor).map((s) => s.id), [showJhowExt.id]);

    // Agregados financeiros, notificações e detalhe da equipe filtram estritamente para Jhow (6.000, sem 8.500 da Alexia!)
    const metricsJhow = financialContextMetrics(state, jhowActor);
    assert.equal(metricsJhow.managedByContext, 600000n);
    assert.equal(metricsJhow.showsCount, 1);
    const noticesJhow = deriveNotifications(state, jhowActor);
    assert.equal(noticesJhow.some((n) => n.showId === showAlexia.id), false);
    assert.ok(noticesJhow.some((n) => n.showId === showJhowExt.id));
    const teamHtmlJhow = teamDetailView(state, { teamTab: 'shows' }, jhowActor, 'team-alexia');
    assert.match(teamHtmlJhow, /Show Jhow Equipe Multi/);
    assert.doesNotMatch(teamHtmlJhow, /Festival Costa Fictícia/);

    // 3. Gestor total autorizado e ADMIN Nine transversal continuam vendo ambos Shows da equipe (14.500)!
    assert.equal(financeList(state, fullActor).length, 2);
    assert.equal(financialContextMetrics(state, fullActor).managedByContext, 1450000n);
    const adminTransv = actorWithContext('admin', 'team-alexia');
    assert.equal(financeList(state, adminTransv).length, 2);
    assert.equal(canReadShow(adminTransv, dealAlexia, showAlexia, state), true);
    assert.equal(canReadShow(adminTransv, dealJhowExt, showJhowExt, state), true);

    // 4. Carteira comercial Nine: vendedor Samyr não acessa venda do Peterson
    const samyrActor = actorWithContext('samyr', NINE_TEAM_ID);
    const { deal: petersonDeal } = findShow(state, 'ho05-jhow-show');
    assert.equal(canRead(samyrActor, petersonDeal, state), false);
    assert.equal(canReadCommercial(state, samyrActor, petersonDeal), false);

    // 5. Revogação imediata corta tudo em todos os setores e agregados
    updatePersonAccess(state, 'admin', pJhow.id, 'team-alexia', { active: false, roles: [] });
    assert.equal(canSeeShow(state, jhowActor, showJhowExt, dealJhowExt), false);
    assert.equal(canReadShow(jhowActor, dealJhowExt, showJhowExt, state), false);
    assert.equal(financeList(state, jhowActor).length, 0);
    assert.equal(productionList(state, jhowActor).length, 0);
    assert.equal(deriveNotifications(state, jhowActor).length, 0);
    assert.equal(financialContextMetrics(state, jhowActor).managedByContext, 0n);
  });
});

test('H13 · grupo vazio Equipe e despesas exibe R$ 0,00 e Sem despesas registradas; A definir preservado apenas para valor realmente indeterminado', () => {
  withHo05((state) => {
    const { show } = findShow(state, 'ho05-aimi-noite');
    state.production ??= {};
    state.production[show.id] = { entries: [], receipts: [], resources: [], history: [], delivery: null };

    // 1. Sem despesas: exibe R$ 0,00 + Sem despesas registradas (nunca A definir!) e não cria gate novo
    const htmlEmpty = financeShow(state, { role: 'admin', ctx: NINE_TEAM_ID, financeTab: 'payments' }, show);
    const emptyRow = htmlEmpty.match(/<tr class="group"><td colspan="7">Equipe e despesas[\s\S]*?<\/td><\/tr>/);
    assert.ok(emptyRow, 'Cabeçalho do grupo Equipe e despesas presente');
    assert.match(emptyRow[0], /Sem despesas registradas/);
    assert.match(emptyRow[0], /<b>R\$\s*0,00<\/b>/);
    assert.doesNotMatch(emptyRow[0], /A definir/);

    // 2. Com uma despesa de valor realmente indeterminado (amount: null): exibe A definir!
    state.production[show.id].entries = [
      {
        id: 'exp-indet',
        kind: 'expense',
        description: 'Transporte a orçar',
        amount: null,
        funding: 'due',
        teamId: NINE_TEAM_ID,
        payments: [],
        history: [],
      },
    ];
    const htmlIndet = financeShow(state, { role: 'admin', ctx: NINE_TEAM_ID, financeTab: 'payments' }, show);
    const indetRow = htmlIndet.match(/<tr class="group"><td colspan="7">Equipe e despesas[\s\S]*?<\/td><\/tr>/);
    assert.ok(indetRow);
    assert.match(indetRow[0], /<b>A definir<\/b>/);

    // 3. Pacote global sem base/resultado definido: Divisão da carreira continua exibindo A definir!
    const { show: showPkg } = findShow(state, 'ho05-pacote-aimi');
    const htmlPkg = financeShow(state, { role: 'admin', ctx: NINE_TEAM_ID, financeTab: 'payments' }, showPkg);
    const careerRow = htmlPkg.match(/<tr class="group"><td colspan="7">Divisão da carreira[\s\S]*?<\/td><\/tr>/);
    assert.ok(careerRow);
    assert.match(careerRow[0], /<b>A definir<\/b>/);
  });
});
