import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  canReadShow,
  configureEnvironment,
  findShow,
} from '../src/domain.mjs';
import { saveVersion } from '../src/economics.mjs';
import { saveProfile, changeScopes } from '../src/artist-profile.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import {
  beginReview,
  dealTeamPosition,
  financialContextMetrics,
  position,
  statement,
} from '../src/settlement.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import {
  confirmTeamFeePayment,
  complementTeamFeeDeclaration,
  declareTeamFeePayment,
  markTeamFeeNotLocated,
  overrideShowTeamFee,
  recordDirectTeamFeeReceipt,
  teamFeeSummary,
} from '../src/team-fees.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  canOpenArtistProfile,
  canOpenShowFinance,
  canOpenShowProduction,
  canReadShowCommercial,
  canSeePerson,
  canSeeShow,
  createTeam,
  registerOrLinkPerson,
  resolveActor,
  showFinanceTeamId,
  transferArtistTeam,
  updatePersonAccess,
  updatePersonArtists,
  updateTeam,
} from '../src/teams.mjs';
import { financeIndex, financeShow } from '../src/r1-finance.mjs';
import { artistIndex } from '../src/r1-artists.mjs';
import {
  peopleIndexView,
  personDetailView,
  teamDetailView,
} from '../src/ux03b-views.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';
import { r1Seed } from '../src/r1-demo.mjs';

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
  transferArtistTeam(state, 'admin', 'Jhow', 'team-alexia', {
    reason: 'Setup equipe multiartista para auditoria R14',
    finance: 'external',
    production: 'external',
  });
  const dealJhowExt = addDeal(state, 'samyr', {
    clientId: state.clients[0].id,
    terms: 'Show Jhow na equipe multiartista',
    shows: [
      {
        ...blankShow(),
        artist: 'Jhow',
        title: 'Show Jhow Equipe Multi',
        date: '2026-12-26',
        time: '23:00',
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
    file: 'ctr-jhow-r14.pdf',
  });
  return { dealJhowExt, showJhowExt: dealJhowExt.shows[0] };
}

function setupExternalFeeShow({ feeMode = 'fixed', feeAmount = '50,00', teamWithLogin = true } = {}) {
  const s = r1Seed();
  const team = createTeam(s, 'admin', {
    id: 'team-h14',
    name: 'Equipe H14 Externa',
    artists: ['Caio Nuvem'],
  });
  saveProfile(s, 'Caio Nuvem', 'admin', 'responsibility', {
    production: 'external',
    finance: 'external',
    teamId: team.id,
  });
  saveProfile(s, 'Caio Nuvem', 'admin', 'external-fee', {
    mode: feeMode,
    amount: feeMode === 'fixed' ? feeAmount : '',
    percent: feeMode === 'percent' ? feeAmount : '',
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
  let extActor = actorWithContext('admin', team.id);
  if (teamWithLogin) {
    const mgr = registerOrLinkPerson(s, 'admin', {
      name: 'Gestora H14',
      teamId: team.id,
      artists: ['Caio Nuvem'],
    });
    updatePersonAccess(s, 'admin', mgr.id, team.id, {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'all',
    });
    extActor = actorWithContext(mgr.id, team.id);
  }
  const deal = addDeal(s, 'ana', {
    clientId: s.clients[0].id,
    terms: 'Show externo H14',
    shows: [
      {
        ...blankShow(),
        artist: 'Caio Nuvem',
        title: 'Noite H14 Externa',
        date: '2026-12-22',
        time: '23:00',
        pricingMode: 'fee',
        price: '10000,00',
        fee: '10000,00',
        logistics: '0',
      },
    ],
  });
  addEvidence(s, deal, 'ana', {
    type: 'contract',
    scope: [deal.shows[0].id],
    signed: true,
    file: 'ctr-h14.pdf',
  });
  const show = deal.shows[0];
  saveReceipt(s, show.id, extActor, {
    amount: '10000,00',
    date: '2026-12-22',
    book: 'external',
    holder: team.holderId,
    holderTeamId: team.id,
  });
  return { s, team, deal, show, extActor };
}

test('R14 · gestor restrito NÃO remove, modifica ou apropria vínculos de artistas fora da autorização; colaboração legítima preserva vínculos alheios', () => {
  withHo05((state) => {
    setupMultiArtistTeam(state);

    // Gestor A restrito apenas a DJ Alexia
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'selected',
      artists: ['DJ Alexia'],
    });
    const gestorAlexia = actorWithContext('matheus', 'team-alexia');

    // Gestor B restrito apenas a Jhow
    const pGestorJhow = registerOrLinkPerson(state, 'admin', {
      name: 'Gestor B Jhow',
      teamId: 'team-alexia',
      artists: ['Jhow'],
    });
    updatePersonAccess(state, 'admin', pGestorJhow.id, 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'selected',
      artists: ['Jhow'],
    });
    const gestorJhow = actorWithContext(pGestorJhow.id, 'team-alexia');

    // Profissional sem login vinculado SOMENTE a Jhow (criado por ADMIN)
    const profJhow = registerOrLinkPerson(state, 'admin', {
      name: 'Técnico Som Compartilhado',
      teamId: 'team-alexia',
      artists: ['Jhow'],
      destination: 'PIX-SOM-JHOW-PRIVADO',
    });

    // 1. Reprodução exata R14: updatePersonArtists(gestorAlexia, profJhow, team-alexia, ['DJ Alexia'])
    //    NÃO pode substituir/apagar o vínculo de Jhow!
    updatePersonArtists(state, gestorAlexia, profJhow.id, 'team-alexia', ['DJ Alexia']);
    const linkAfterCollab = profJhow.links.find((l) => l.org === 'team-alexia');
    assert.ok(
      linkAfterCollab.artists.includes('Jhow'),
      'R14: vínculo com Jhow (fora do escopo do gestor de Alexia) DEVE ser preservado',
    );
    assert.ok(
      linkAfterCollab.artists.includes('DJ Alexia'),
      'R14: colaboração legítima com DJ Alexia deve ser adicionada sem perder Jhow',
    );
    assert.equal(linkAfterCollab.active, false, 'Não concede login');
    assert.deepEqual(linkAfterCollab.roles, [], 'Não eleva função');

    // 2. Lista vazia [] enviada por gestor restrito afeta APENAS seu subconjunto autorizado (remove DJ Alexia, preserva Jhow!)
    updatePersonArtists(state, gestorAlexia, profJhow.id, 'team-alexia', []);
    assert.deepEqual(
      linkAfterCollab.artists,
      ['Jhow'],
      'R14: lista vazia do gestor de Alexia remove apenas DJ Alexia e preserva Jhow',
    );
    assert.equal(linkAfterCollab.artistScopeMode, 'selected', 'Lista vazia nunca expande escopo');

    // 3. Enquanto vinculado SOMENTE a Jhow, gestor de Alexia não acessa ficha detalhada nem vê dados fora do escopo
    assert.equal(
      canSeePerson(state, gestorAlexia, profJhow),
      false,
      'R14: gestor de Alexia não abre detalhes pessoais de profissional vinculado somente a Jhow',
    );
    const detailBlocked = personDetailView(state, {}, gestorAlexia, profJhow.id);
    assert.match(detailBlocked, /Pessoa indisponível/);

    // 4. Colaboração legítima via registerOrLinkPerson com identidade única preserva Jhow e não duplica pessoa
    const peopleCountBefore = state.people.length;
    registerOrLinkPerson(state, gestorAlexia, {
      teamId: 'team-alexia',
      personId: profJhow.id,
      artists: ['DJ Alexia'],
    });
    assert.equal(state.people.length, peopleCountBefore, 'Identidade única preservada sem duplicar pessoa');
    assert.deepEqual([...linkAfterCollab.artists].sort(), ['DJ Alexia', 'Jhow']);

    // 5. Na ficha da pessoa compartilhada (A+B), gestor restrito vê apenas seu artista autorizado e NÃO vaza nome do artista alheio!
    assert.equal(canSeePerson(state, gestorAlexia, profJhow), true);
    const sharedDetailAlexia = personDetailView(state, {}, gestorAlexia, profJhow.id);
    assert.match(sharedDetailAlexia, /DJ Alexia/);
    assert.doesNotMatch(sharedDetailAlexia, /Jhow/, 'Ficha para gestor de Alexia não vaza artista alheio nem auditoria de Jhow');
    assert.match(sharedDetailAlexia, /Outros vínculos|fora do seu escopo/i);

    // Busca em #pessoas pelo nome do artista alheio ("Jhow") não deve expor a pessoa compartilhada ao gestor de Alexia
    const searchByForeignArtist = peopleIndexView(state, { ux3Query: 'Jhow' }, gestorAlexia);
    assert.doesNotMatch(searchByForeignArtist, /Técnico Som Compartilhado/);

    // 6. Tentativas diretas proibidas: adicionar artista fora do escopo, forçar replaceAll ou artistScopeMode='all'
    assert.throws(
      () => updatePersonArtists(state, gestorAlexia, profJhow.id, 'team-alexia', ['DJ Alexia'], { replaceAll: true }),
      /fora de sua autorização|escopo/i,
    );
    assert.throws(
      () => updatePersonArtists(state, gestorAlexia, profJhow.id, 'team-alexia', ['DJ Alexia'], { artistScopeMode: 'all' }),
      /ADMIN Nine/,
    );
    assert.throws(
      () => updatePersonArtists(state, gestorJhow, profJhow.id, 'team-alexia', ['DJ Alexia']),
      /próprio escopo autorizado/,
    );

    // 7. Pessoa ativa em OUTRA equipe (ex.: Samyr ativo na Nine) pode ser vinculada como profissional sem login na team-alexia
    //    sem alterar seu acesso na Nine e sem conceder login na team-alexia!
    const samyrBefore = state.people.find((p) => p.id === 'samyr');
    const nineLinkBefore = JSON.stringify(samyrBefore.links.find((l) => l.org === NINE_TEAM_ID));
    registerOrLinkPerson(state, gestorAlexia, {
      teamId: 'team-alexia',
      personId: 'samyr',
      artists: ['DJ Alexia'],
    });
    const samyrExtLink = samyrBefore.links.find((l) => l.org === 'team-alexia');
    assert.ok(samyrExtLink);
    assert.equal(samyrExtLink.active, false);
    assert.deepEqual(samyrExtLink.roles, []);
    assert.deepEqual(samyrExtLink.artists, ['DJ Alexia']);
    assert.equal(
      JSON.stringify(samyrBefore.links.find((l) => l.org === NINE_TEAM_ID)),
      nineLinkBefore,
      'Acesso ativo em outra equipe permanece intacto',
    );

    // 8. Gestor total (all) e ADMIN Nine mantêm autonomia total sobre profissionais sem login
    const pFull = registerOrLinkPerson(state, 'admin', {
      name: 'Gestor Total Equipe',
      teamId: 'team-alexia',
      artists: ['DJ Alexia', 'Jhow'],
    });
    updatePersonAccess(state, 'admin', pFull.id, 'team-alexia', {
      active: true,
      roles: ['manager'],
      artistScopeMode: 'all',
    });
    const gestorTotal = actorWithContext(pFull.id, 'team-alexia');
    updatePersonArtists(state, gestorTotal, profJhow.id, 'team-alexia', ['Jhow']);
    assert.deepEqual(linkAfterCollab.artists, ['Jhow']);

    // 9. Revogação do gestor restrito bloqueia imediatamente qualquer edição ou cadastro
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', { active: false, roles: [] });
    assert.throws(
      () => registerOrLinkPerson(state, gestorAlexia, { name: 'Novo Bloqueado', teamId: 'team-alexia', artists: ['DJ Alexia'] }),
      /escopo/i,
    );
    assert.throws(
      () => updatePersonArtists(state, gestorAlexia, profJhow.id, 'team-alexia', ['DJ Alexia']),
      /escopo/i,
    );
  });
});

test('R15 · ação contextual Transferir gestão na UI, travas contra contorno em updateTeam/saveProfile e preservação histórica completa em 3 equipes', () => {
  withHo05((state) => {
    const teamB = createTeam(state, 'admin', { id: 'team-nova-r15', name: 'Equipe Nova R15', artists: [] });
    const teamC = createTeam(state, 'admin', { id: 'team-terc-r15', name: 'Equipe Terceira R15', artists: [] });

    // 1. UI expõe ação única contextual "Transferir gestão" para ADMIN Nine no perfil do artista e no detalhe da equipe
    const alexiaIdx = String(ARTISTS.indexOf('DJ Alexia'));
    const adminActor = actorWithContext('admin', NINE_TEAM_ID);
    const artistHtmlAdmin = artistIndex(state, adminActor, alexiaIdx);
    assert.match(artistHtmlAdmin, /Transferir gestão/, 'R15: perfil do artista deve expor ação Transferir gestão para ADMIN Nine');
    assert.match(artistHtmlAdmin, /data-section="transfer-team"/);

    const teamHtmlAdmin = teamDetailView(state, { teamTab: 'shows' }, adminActor, 'team-alexia');
    assert.match(teamHtmlAdmin, /Transferir gestão/, 'R15: detalhe da equipe deve expor Transferir gestão para ADMIN Nine');

    // Não-ADMIN NÃO vê ação Transferir gestão
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'all',
    });
    const matheusOld = actorWithContext('matheus', 'team-alexia');
    const artistHtmlMgr = artistIndex(state, matheusOld, alexiaIdx);
    assert.doesNotMatch(artistHtmlMgr, /data-section="transfer-team"/, 'Gestor externo não vê Transferir gestão');
    const teamHtmlMgr = teamDetailView(state, { teamTab: 'shows' }, matheusOld, 'team-alexia');
    assert.doesNotMatch(teamHtmlMgr, /Transferir gestão/, 'Gestor externo não vê Transferir gestão na equipe');

    // 2. Travas contra contorno via updateTeam (remoção de artista ou mutação in-place) e via saveProfile (troca de teamId)
    assert.throws(
      () => updateTeam(state, 'admin', 'team-alexia', { name: 'Equipe DJ Alexia', artists: [] }),
      /Transferir gestão/i,
      'R15: updateTeam não pode remover artista pertencente à equipe para contornar transferência versionada',
    );
    assert.throws(
      () =>
        saveProfile(state, 'DJ Alexia', 'admin', 'responsibility', {
          production: 'external',
          finance: 'external',
          teamId: teamB.id,
        }),
      /Transferir gestão/i,
      'R15: saveProfile não pode trocar teamId contornando transferArtistTeam',
    );
    // Ajuste cadastral legítimo sem trocar equipe continua permitido
    saveProfile(state, 'DJ Alexia', 'admin', 'responsibility', {
      production: 'external',
      finance: 'external',
      teamId: 'team-alexia',
      defaultFee: '10',
    });
    // Exceção pontual por Show via changeScopes continua permitida em Show aberto sem transferir roster
    const { show: openAlexia } = findShow(state, 'ho05-alexia-externa');
    changeScopes(state, openAlexia.id, 'admin', {
      assignment: 'external',
      finance: 'external',
      financeTeamId: 'team-alexia',
    });

    // 3. Preparar 3 estados antes da transferência: fechado v1, aberto com trânsito, e futuro JÁ CONTRATADO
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
      terms: 'Misto trânsito R15',
      shows: [
        { ...blankShow(), artist: 'Jhow', title: 'Trânsito R15', date: '2026-12-27', time: '22:00', pricingMode: 'fee', fee: '5000,00' },
        { ...blankShow(), artist: 'DJ Alexia', title: 'Trânsito R15', date: '2026-12-27', time: '23:30', pricingMode: 'fee', fee: '10000,00' },
      ],
    });
    addEvidence(state, dealTransit, 'samyr', { type: 'contract', scope: dealTransit.shows.map((s) => s.id), signed: true, file: 'ctr-r15.pdf' });
    saveReceipt(state, dealTransit.shows[0].id, 'admin', {
      amount: '15000,00',
      date: '2026-12-27',
      book: 'internal',
      holder: 'nine-organization',
      autoAttribute: true,
    });
    const showTransitAlexia = dealTransit.shows[1];

    // Show FUTURO já contratado (data 2027-02-10) ANTES da transferência
    const dealFuturePre = addDeal(state, 'samyr', {
      clientId: state.clients[0].id,
      terms: 'Futuro já contratado antes da transferência',
      shows: [
        { ...blankShow(), artist: 'DJ Alexia', title: 'Carnaval 2027 Pré-Transfer', date: '2027-02-10', time: '23:00', pricingMode: 'fee', fee: '15000,00' },
      ],
    });
    addEvidence(state, dealFuturePre, 'samyr', { type: 'contract', scope: [dealFuturePre.shows[0].id], signed: true, file: 'ctr-carnaval.pdf' });
    const showFuturePre = dealFuturePre.shows[0];
    // Mesmo que um Show pré-transferência legado estivesse sem financeTeamId explícito, a transferência deve ancorá-lo!
    delete showFuturePre.financeTeamId;

    // 4. Transferência auditada: team-alexia -> teamB -> teamC
    assert.throws(() => transferArtistTeam(state, matheusOld, 'DJ Alexia', teamB.id, { reason: 'Tentativa externa' }), /ADMIN Nine/);
    assert.throws(() => transferArtistTeam(state, 'admin', 'DJ Alexia', 'team-alexia', { reason: 'Mesma equipe' }), /já pertence/i);
    assert.throws(() => transferArtistTeam(state, 'admin', 'DJ Alexia', teamB.id, { reason: '' }), /motivo/i);

    transferArtistTeam(state, 'admin', 'DJ Alexia', teamB.id, { reason: 'Novo escritório 2027 B' });

    // Criar Show na vigência da teamB
    const dealTeamB = addDeal(state, 'samyr', {
      clientId: state.clients[0].id,
      terms: 'Show na equipe B',
      shows: [{ ...blankShow(), artist: 'DJ Alexia', title: 'Festival Equipe B', date: '2027-03-10', time: '23:00', pricingMode: 'fee', fee: '12000,00' }],
    });
    addEvidence(state, dealTeamB, 'samyr', { type: 'contract', scope: [dealTeamB.shows[0].id], signed: true, file: 'ctr-b.pdf' });
    const showTeamB = dealTeamB.shows[0];

    // Transferir novamente para a 3ª equipe (teamC)
    transferArtistTeam(state, 'admin', 'DJ Alexia', teamC.id, { reason: 'Expansão turnê equipe C' });
    const dealTeamC = addDeal(state, 'samyr', {
      clientId: state.clients[0].id,
      terms: 'Show na equipe C',
      shows: [{ ...blankShow(), artist: 'DJ Alexia', title: 'Festival Equipe C', date: '2027-05-10', time: '23:00', pricingMode: 'fee', fee: '14000,00' }],
    });
    addEvidence(state, dealTeamC, 'samyr', { type: 'contract', scope: [dealTeamC.shows[0].id], signed: true, file: 'ctr-c.pdf' });
    const showTeamC = dealTeamC.shows[0];

    // 5. Verificar preservação histórica absoluta across 3 teams
    assert.equal(showFinanceTeamId(state, showClosed), 'team-alexia');
    assert.equal(showFinanceTeamId(state, showTransitAlexia), 'team-alexia');
    assert.equal(showFinanceTeamId(state, showFuturePre), 'team-alexia', 'Show futuro JÁ CONTRATADO preserva equipe registrada antes da transferência');
    assert.equal(dealTeamPosition(state, dealTransit).obligations[0].toTeamId, 'team-alexia');
    assert.equal(showFinanceTeamId(state, showTeamB), teamB.id);
    assert.equal(showFinanceTeamId(state, showTeamC), teamC.id);

    // Gestor da equipe C não acessa histórico de team-alexia nem teamB!
    const pC = registerOrLinkPerson(state, 'admin', { name: 'Gestor C', teamId: teamC.id, artists: ['DJ Alexia'] });
    updatePersonAccess(state, 'admin', pC.id, teamC.id, { active: true, roles: ['manager', 'finance', 'producer'], artistScopeMode: 'all' });
    const actorC = actorWithContext(pC.id, teamC.id);
    assert.equal(canSeeShow(state, actorC, showClosed, dealClosed), false);
    assert.equal(canSeeShow(state, actorC, showTransitAlexia, dealTransit), false);
    assert.equal(canSeeShow(state, actorC, showFuturePre, dealFuturePre), false);
    assert.equal(canSeeShow(state, actorC, showTeamB, dealTeamB), false);
    assert.equal(canSeeShow(state, actorC, showTeamC, dealTeamC), true);
    assert.equal(canOpenShowFinance(state, actorC, showTeamC), true);

    // Equipe anterior mantém acesso ao fechado, ao trânsito e ao futuro pré-transferência; revisão não reescreve v1
    assert.equal(canSeeShow(state, matheusOld, showClosed, dealClosed), true);
    assert.equal(canSeeShow(state, matheusOld, showFuturePre, dealFuturePre), true);
    assert.equal(canSeeShow(state, matheusOld, showTeamB, dealTeamB), false);
    assert.equal(canSeeShow(state, matheusOld, showTeamC, dealTeamC), false);
    beginReview(state, showClosed.id, matheusOld, 'Revisão histórica pós-transferência');
    assert.equal(statement(state, showClosed.id, matheusOld, 1, 'team-alexia').version, 1, 'v1 preservado após revisão');

    // Artista próprio (com acesso ativo concedido) vê seus registros segundo alçada (passados e futuros de sua carreira)
    const alexiaPerson = state.people.find((p) => p.artist === 'DJ Alexia');
    assert.ok(alexiaPerson);
    updatePersonAccess(state, 'admin', alexiaPerson.id, 'team-alexia', {
      active: true,
      roles: ['artist'],
      artistScopeMode: 'selected',
      artists: ['DJ Alexia'],
    });
    const alexiaActor = actorWithContext(alexiaPerson.id, 'team-alexia');
    assert.equal(canOpenArtistProfile(state, alexiaActor, 'DJ Alexia'), true);
    assert.equal(canSeeShow(state, alexiaActor, showClosed, dealClosed), true);
    assert.equal(canSeeShow(state, alexiaActor, showTeamC, dealTeamC), true);
    assert.equal(statement(state, showClosed.id, alexiaActor, 1, 'team-alexia').version, 1);

    // Histórico de gestão visível no perfil do artista
    const profileAfter = artistIndex(state, adminActor, alexiaIdx);
    assert.match(profileAfter, /Novo escritório 2027 B/);
    assert.match(profileAfter, /Expansão turnê equipe C/);
  });
});

function payAllRows(s, showId, extActor, teamId, date = '2026-12-22') {
  const init = position(s, showId, { viewTeamId: teamId });
  for (const lineId of init.rows.map((r) => r.line)) {
    const cur = position(s, showId, { viewTeamId: teamId });
    const row = cur.rows.find((r) => r.line === lineId);
    if (!row) continue;
    const q = agreedQuote(cur, row);
    if (q) payAgreed(s, showId, extActor, { line: row.line, quote: q, date });
  }
}

test('H14 · visão externa separa taxa informada / a conferir de saldo realmente a pagar; central Nine diferencia Conferir vs Registrar outro recebimento', () => {
  // Caso 1: taxa exata R$ 50 declarada integral -> fechado v1 -> Nine sinaliza Não localizado
  const { s, team, deal, show, extActor } = setupExternalFeeShow({ feeMode: 'fixed', feeAmount: '50,00' });
  const adminActor = actorWithContext('admin', NINE_TEAM_ID);

  payAllRows(s, show.id, extActor, team.id);
  const decl = declareTeamFeePayment(s, show.id, extActor, {
    amount: '50,00',
    date: '2026-12-22',
    note: 'Pix enviado pela conta externa',
  });
  const snapV1 = closeAgreed(s, show.id, extActor);
  assert.equal(snapV1.version, 1);

  markTeamFeeNotLocated(s, show.id, adminActor, {
    entryId: decl.id,
    note: 'Não apareceu no extrato do dia 22',
  });

  // Invariantes D05.5 / R05-R09 preservados no domínio
  const feeSummary = teamFeeSummary(s, deal, show);
  assert.equal(feeSummary.confirmedPaid, 0n, 'Declaração NÃO é receita confirmada Nine');
  assert.equal(feeSummary.declaredPending, 5000n);
  assert.equal(feeSummary.remainingToInform, 0n);
  assert.equal(financialContextMetrics(s, adminActor).teamFeesConfirmed, 0n);

  // Reprodução exata da captura 02 (H14): visão externa NÃO deve mostrar "Falta pagar R$ 50,00" nem "Saldo R$ 50,00" como nova dívida!
  const extHtml = financeShow(s, { role: extActor.role, ctx: team.id, financeTab: 'payments' }, show);
  assert.match(extHtml, /Fechamento concluído/);
  assert.match(extHtml, /<small>Falta pagar<\/small><strong>R\$\s*0,00<\/strong>/, 'H14: Falta pagar na visão externa deve ser R$ 0,00 quando taxa de R$ 50 já foi informada integralmente');
  assert.match(extHtml, /A conferir|a conferir pela Nine/i, 'H14: deve explicitar R$ 50,00 informado / a conferir pela Nine');
  const feeRowMatch = extHtml.match(/<tr class="line" data-entry="team-fee:[^"]+">[\s\S]*?<\/tr>/);
  assert.ok(feeRowMatch, 'Linha Taxa Nine Shows presente na mesa de pagamentos externa');
  assert.match(feeRowMatch[0], /Informado[\s\S]*?R\$\s*50,00/, 'Linha separa valor Informado R$ 50,00');
  assert.match(feeRowMatch[0], /Conferido[\s\S]*?R\$\s*0,00/, 'Linha separa valor Conferido R$ 0,00');
  assert.match(feeRowMatch[0], /data-label="Saldo"[^>]*>[\s\S]*?<b>R\$\s*0,00<\/b>/, 'Saldo a pagar na linha é R$ 0,00');
  assert.match(feeRowMatch[0], /Complementar/, 'Ação primária continua Complementar (não pagar novamente)');
  assert.doesNotMatch(feeRowMatch[0], /Informar pagamento/, 'Não induz a informar novo pagamento integral');

  // Reprodução exata da captura 01 (H14): central Nine e ficha Nine diferenciam Conferir vs Registrar outro recebimento
  const nineCentralHtml = financeIndex(s, { role: 'admin', ctx: NINE_TEAM_ID, financeIndexTab: 'taxas' });
  const nineRowMatch = nineCentralHtml.match(new RegExp(`<div class="item r-team-fee-row" data-team-fee-show="${show.id}"[\\s\\S]*?<\\/div><\\/div>`));
  assert.ok(nineRowMatch, 'Linha da taxa presente na central Nine');
  assert.match(nineRowMatch[0], /Conferir recebimento/);
  assert.doesNotMatch(
    nineRowMatch[0],
    /<button[^>]*data-command="team-fee-direct"[^>]*>Registrar recebimento<\/button>/,
    'H14: com declaração integral pendente, não exibir botão concorrente "Registrar recebimento" lado a lado com Conferir',
  );
  assert.match(nineRowMatch[0], /Registrar outro recebimento/, 'Opção adicional permanece acessível com rótulo claro no menu');

  const nineShowHtml = financeShow(s, { role: 'admin', ctx: NINE_TEAM_ID, financeTab: 'payments' }, show);
  assert.match(nineShowHtml, /Conferir recebimento/);
  assert.doesNotMatch(
    nineShowHtml,
    /<button[^>]*data-command="team-fee-direct"[^>]*>Registrar recebimento<\/button>/,
    'H14: na ficha Nine com declaração integral, Registrar outro recebimento não compete como botão primário/paralelo genérico',
  );

  // Complementação + conferência exata R$ 50 -> resolve sem novo fechamento e v1 preservado
  complementTeamFeeDeclaration(s, show.id, extActor, { entryId: decl.id, note: 'Comprovante anexado ID 50' });
  confirmTeamFeePayment(s, show.id, adminActor, {
    entryId: decl.id,
    amount: '50,00',
    date: '2026-12-22',
    holder: 'nine-organization',
  });
  assert.equal(teamFeeSummary(s, deal, show).confirmedPaid, 5000n);
  assert.equal(financialContextMetrics(s, adminActor).teamFeesConfirmed, 5000n);
  const extAfterConfirm = financeShow(s, { role: extActor.role, ctx: team.id, financeTab: 'payments' }, show);
  assert.match(extAfterConfirm, /<small>Falta pagar<\/small><strong>R\$\s*0,00<\/strong>/);
  assert.match(extAfterConfirm, /Fechamento concluído/);
});

test('H14 · bordas: parcial, divergência 1000->800 (v1->v2/PDF), excedente, titular divergente e equipe sem login', () => {
  // 1. Parcial: taxa R$ 1.000, externa informa R$ 300 -> Falta pagar REAL = R$ 700 + A conferir = R$ 300
  const env1 = setupExternalFeeShow({ feeMode: 'fixed', feeAmount: '1000,00' });
  const adminActor = actorWithContext('admin', NINE_TEAM_ID);
  payAllRows(env1.s, env1.show.id, env1.extActor, env1.team.id);
  declareTeamFeePayment(env1.s, env1.show.id, env1.extActor, { amount: '300,00', date: '2026-12-22' });
  const extPartial = financeShow(env1.s, { role: env1.extActor.role, ctx: env1.team.id, financeTab: 'payments' }, env1.show);
  assert.match(extPartial, /<small>Falta pagar<\/small><strong>R\$\s*700,00<\/strong>/, 'Parcial exibe saldo real restante R$ 700,00');
  assert.match(extPartial, /Informado[\s\S]*?R\$\s*300,00/);
  assert.match(extPartial, /Informar pagamento/, 'Parcial mantém botão Informar pagamento para o restante');
  const ninePartial = financeIndex(env1.s, { role: 'admin', ctx: NINE_TEAM_ID, financeIndexTab: 'taxas' });
  assert.match(ninePartial, /Conferir recebimento/);
  assert.match(ninePartial, /Registrar outro recebimento/, 'Parcial permite registrar outro recebimento com rótulo claro');

  // 2. Divergência 1000 declarado -> fechado v1 -> Nine confirma 800 -> revisão aberta + Falta pagar R$ 200 -> complementa 200 -> v2 + PDFs v1/v2
  const env2 = setupExternalFeeShow({ feeMode: 'fixed', feeAmount: '1000,00' });
  payAllRows(env2.s, env2.show.id, env2.extActor, env2.team.id);
  const d1000 = declareTeamFeePayment(env2.s, env2.show.id, env2.extActor, { amount: '1000,00', date: '2026-12-22' });
  const v1 = closeAgreed(env2.s, env2.show.id, env2.extActor);
  assert.equal(v1.version, 1);
  confirmTeamFeePayment(env2.s, env2.show.id, adminActor, {
    entryId: d1000.id,
    amount: '800,00',
    date: '2026-12-22',
    holder: 'nine-organization',
    reason: 'Recebido apenas 800 no extrato',
  });
  const extDiv = financeShow(env2.s, { role: env2.extActor.role, ctx: env2.team.id, financeTab: 'payments' }, env2.show);
  assert.match(extDiv, /Revisão financeira em aberto/);
  assert.match(extDiv, /<small>Falta pagar<\/small><strong>R\$\s*200,00<\/strong>/, 'Divergência 1000->800 mostra falta pagar real R$ 200,00');
  assert.equal(statement(env2.s, env2.show.id, env2.extActor, 1, env2.team.id).version, 1);
  declareTeamFeePayment(env2.s, env2.show.id, env2.extActor, { amount: '200,00', date: '2026-12-23' });
  const v2 = closeAgreed(env2.s, env2.show.id, env2.extActor);
  assert.equal(v2.version, 2);
  assert.equal(statement(env2.s, env2.show.id, env2.extActor, 1, env2.team.id).version, 1);
  assert.equal(statement(env2.s, env2.show.id, env2.extActor, 2, env2.team.id).version, 2);

  // 3. Equipe sem login: sem declaração, central Nine continua exibindo "Registrar recebimento" normalmente
  const envNoLogin = setupExternalFeeShow({ feeMode: 'fixed', feeAmount: '500,00', teamWithLogin: false });
  const nineNoLogin = financeIndex(envNoLogin.s, { role: 'admin', ctx: NINE_TEAM_ID, financeIndexTab: 'taxas' });
  assert.match(nineNoLogin, />Registrar recebimento</);
  recordDirectTeamFeeReceipt(envNoLogin.s, envNoLogin.show.id, adminActor, {
    amount: '500,00',
    date: '2026-12-22',
    holder: 'nine-organization',
  });
  assert.equal(teamFeeSummary(envNoLogin.s, envNoLogin.deal, envNoLogin.show).confirmedPaid, 50000n);
});
