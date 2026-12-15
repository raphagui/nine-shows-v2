import { acknowledgeImpact } from './commercial-impact-support.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARTISTS,
  DEMO_DAY,
  ROLES,
  addDeal,
  addEvidence,
  addUnavailability,
  blankShow,
  canManageUnavailability,
  changePhase,
  configureEnvironment,
  editAgreement,
  editSchedule,
  expirePastNegotiations,
  findShow,
  projectAgreementEdit,
  removeUnavailability,
} from '../src/domain.mjs';
import { seed as r1Seed } from '../src/seed.mjs';
import { saveReceipt, reviewSignal } from '../src/receipts.mjs';
import { saveVersion } from '../src/economics.mjs';
import { beginReview, position } from '../src/settlement.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { deliver } from '../src/production.mjs';
import { minimumComparison } from '../src/artist-profile.mjs';
import { confirmTeamFeePayment, declareTeamFeePayment, overrideShowTeamFee } from '../src/team-fees.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  registerOrLinkPerson,
  transferArtistTeam,
  updatePersonAccess,
} from '../src/teams.mjs';
import { agendaView } from '../src/views.mjs';
import { deriveNotifications, notificationsView, readNoticeKey } from '../src/ux03b-views.mjs';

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

test('C1 · HARM-C02-G1: projectAgreementEdit e editAgreement rejeitam payload contraditório { priceMode: individual, total } sem mutar estado', () => {
  const state = r1Seed();
  const deal = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    priceMode: 'individual',
    total: '',
    terms: '',
    shows: [
      { ...blankShow(), id: 'g1-a', artist: 'Luna Vale', title: 'G1 A', date: '2026-12-20', pricingMode: 'global', price: '5000' },
      { ...blankShow(), id: 'g1-b', artist: 'Duo Maré', title: 'G1 B', date: '2026-12-21', pricingMode: 'global', price: '4500' },
    ],
  });

  // Contraditório explícito: priceMode='individual' + total='8000' deve lançar!
  assert.throws(
    () => projectAgreementEdit(deal, deal.shows[0], { priceMode: 'individual', total: '8000' }),
    /preço por apresentação/i,
  );
  assert.throws(
    () => editAgreement(state, deal, deal.shows[0], 'ana', { priceMode: 'individual', total: '8000' }),
    /preço por apresentação/i,
  );
  assert.equal(deal.total, 950000);

  // Contraditório tentando migrar de package -> individual passando total não vazio também deve lançar!
  const pkg = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    priceMode: 'package',
    total: '12000',
    terms: '',
    shows: [
      { ...blankShow(), id: 'g1-c', artist: 'Luna Vale', title: 'G1 C', date: '2026-12-22' },
      { ...blankShow(), id: 'g1-d', artist: 'Duo Maré', title: 'G1 D', date: '2026-12-23' },
    ],
  });
  assert.throws(
    () => editAgreement(state, pkg, pkg.shows[0], 'ana', { priceMode: 'individual', total: '9000' }),
    /preço por apresentação/i,
  );
  assert.equal(pkg.priceMode, 'package');
  assert.equal(pkg.total, 1200000);

  // Válido: priceMode='individual' com total vazio '' ou sem total funciona normalmente
  const ok = projectAgreementEdit(pkg, pkg.shows[0], {
    priceMode: 'individual',
    total: '',
    showQuotes: {
      'g1-c': { pricingMode: 'global', price: '6000' },
      'g1-d': { pricingMode: 'global', price: '6000' },
    },
  });
  assert.equal(ok.total, 1200000);
});

test('C2 · D01-DISPONIBILIDADE / S82: Artista e ADMIN declaram/removem indisponibilidade com auditoria, bloqueiam conflito com Show confirmado e minimizam motivo na Agenda pública', () => {
  withHo05((state) => {
    updatePersonAccess(state, 'admin', 'artist-aimi', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['DJ Aimi'],
    });
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance'],
      artists: ['DJ Alexia'],
    });

    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const aimi = actorWithContext('artist-aimi', NINE_TEAM_ID);
    const samyr = actorWithContext('samyr', NINE_TEAM_ID);
    const pizza = actorWithContext('pizza', NINE_TEAM_ID);
    const matheusExt = actorWithContext('matheus', 'team-alexia');

    // Alçada: apenas próprio Artista e ADMIN Nine
    assert.equal(canManageUnavailability(state, adminNine, 'DJ Aimi'), true);
    assert.equal(canManageUnavailability(state, aimi, 'DJ Aimi'), true);
    assert.equal(canManageUnavailability(state, aimi, 'Jhow'), false);
    assert.equal(canManageUnavailability(state, samyr, 'DJ Aimi'), false);
    assert.equal(canManageUnavailability(state, pizza, 'DJ Aimi'), false);
    assert.equal(canManageUnavailability(state, matheusExt, 'DJ Alexia'), false);

    assert.throws(
      () => addUnavailability(state, samyr, { artist: 'DJ Aimi', date: '2026-12-27', note: 'Tentativa vendedor' }),
      /Artista ou ADMIN Nine/i,
    );
    assert.throws(
      () => addUnavailability(state, aimi, { artist: 'Jhow', date: '2026-12-27', note: 'Outro artista' }),
      /Artista ou ADMIN Nine/i,
    );
    assert.throws(
      () => addUnavailability(state, aimi, { artist: 'DJ Aimi', date: '2026-12-27', note: '' }),
      /motivo/i,
    );

    // Conflito com Show já confirmado (Baile Horizonte em 2026-12-05): RECUSA sem cancelar nem adiar!
    const baile = findShow(state, 'ho05-aimi-noite').show;
    assert.throws(
      () => addUnavailability(state, aimi, { artist: 'DJ Aimi', date: baile.date, note: 'Viagem pessoal' }),
      /já existe Show confirmado/i,
    );
    assert.equal(baile.phase, 'active');
    assert.ok(baile.confirmedWith);

    // Artista declara indisponibilidade em data livre (2026-12-27) com motivo pessoal
    const block = addUnavailability(state, aimi, {
      artist: 'DJ Aimi',
      date: '2026-12-27',
      note: 'Consulta médica privada SIGILOSA-C2',
    });
    assert.ok(block.id);
    assert.equal(state.unavailabilityHistory.length, 1);
    assert.equal(state.unavailabilityHistory[0].action, 'created');

    // Nova confirmação incompatível nessa data é bloqueada!
    const negDeal = addDeal(state, samyr, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'Teste S82',
      shows: [{ ...blankShow(), artist: 'DJ Aimi', title: 'Conflito S82', date: '2026-12-27', time: '21:00', duration: 60, price: '3000' }],
    });
    assert.throws(
      () => addEvidence(state, negDeal, samyr, { type: 'signal', amount: '1000', paidAt: '2026-12-02', scope: [negDeal.shows[0].id] }),
      /indispon/i,
    );

    // Minimização de privacidade na Agenda pública: vendedor vê "Indisponível", NUNCA o motivo pessoal!
    const sellerAgendaHtml = agendaView(
      state,
      { role: 'samyr', day: '2026-12-27', month: '2026-12', view: 'day', agendaArtist: '', agendaStatus: '', agendaFiltersOpen: false },
      [],
      samyr,
    );
    assert.match(sellerAgendaHtml, /DJ Aimi · Indisponível/);
    assert.doesNotMatch(sellerAgendaHtml, /SIGILOSA-C2/, 'Agenda de vendedor não pode expor motivo pessoal do Artista');
    assert.doesNotMatch(sellerAgendaHtml, /Remover indisponibilidade/);

    // Artista e ADMIN veem motivo e botão Remover
    const artistAgendaHtml = agendaView(
      state,
      { role: 'artist-aimi', day: '2026-12-27', month: '2026-12', view: 'day', agendaArtist: '', agendaStatus: '', agendaFiltersOpen: false },
      [],
      aimi,
    );
    assert.match(artistAgendaHtml, /SIGILOSA-C2/);
    assert.match(artistAgendaHtml, /Remover indisponibilidade/);

    // Remoção auditável libera a data e preserva histórico
    removeUnavailability(state, adminNine, block.id, 'Compromisso remarcado');
    assert.equal(state.unavailability.some((b) => b.id === block.id), false);
    assert.equal(state.unavailabilityHistory.length, 2);
    assert.equal(state.unavailabilityHistory[1].action, 'removed');
    assert.equal(state.unavailabilityHistory[1].reason, 'Compromisso remarcado');

    // Após remoção, confirmação volta a ser aceita normalmente
    addEvidence(state, negDeal, samyr, { type: 'signal', amount: '1000', paidAt: '2026-12-02', scope: [negDeal.shows[0].id] });
    assert.ok(negDeal.shows[0].confirmedWith);
  });
});

test('C3 · S27: expirePastNegotiations expira somente negociações ativas não confirmadas vencidas, preserva confirmadas/sem data/irmãs e permite recuperação', () => {
  const state = r1Seed();
  const pastNeg = addDeal(state, 'ana', {
    owner: 'ana',
    clientId: 'cliente-norte',
    terms: 'S27 teste',
    shows: [
      { ...blankShow(), id: 's27-past', artist: 'Luna Vale', title: 'Passada S27', date: '2026-11-25', price: '4000' },
      { ...blankShow(), id: 's27-future', artist: 'Duo Maré', title: 'Futura S27', date: '2026-12-20', price: '5000' },
      { ...blankShow(), id: 's27-nodate', artist: ARTISTS[3], title: 'Sem Data S27', date: '', price: '3000' },
    ],
  });
  const expiredIds = expirePastNegotiations(state, DEMO_DAY);
  assert.deepEqual(expiredIds, ['s27-past']);
  assert.equal(pastNeg.shows[0].phase, 'expired');
  assert.equal(pastNeg.shows[0].price, 400000, 'Valor preservado sem perda');
  assert.equal(pastNeg.shows[1].phase, 'active', 'Irmã futura preservada ativa');
  assert.equal(pastNeg.shows[2].phase, 'active', 'Negociação sem data preservada ativa');

  // Idempotente!
  assert.deepEqual(expirePastNegotiations(state, DEMO_DAY), []);

  // Recuperável explicitamente para nova data
  changePhase(state, pastNeg, pastNeg.shows[0], 'ana', 'active', 'Nova data negociada', { date: '2026-12-28', time: '22:00' });
  assert.equal(pastNeg.shows[0].phase, 'active');
  assert.equal(pastNeg.shows[0].date, '2026-12-28');
});

test('C4 · NT01–NT05 completos no motor local: sinal não localizado, alteração operacional, parcelas suspensas ao pagar/cancelar, mínimo, revisão, deduplicação multipapel e revogação', () => {
  withHo05((state) => {
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const samyr = actorWithContext('samyr', NINE_TEAM_ID);
    const peterson = actorWithContext('peterson', NINE_TEAM_ID);
    const gertrudes = actorWithContext('gertrudes', NINE_TEAM_ID);
    const pizza = actorWithContext('pizza', NINE_TEAM_ID);
    const ph = actorWithContext('ph', NINE_TEAM_ID);

    updatePersonAccess(state, 'admin', 'artist-aimi', NINE_TEAM_ID, { active: true, roles: ['artist'], artists: ['DJ Aimi'] });
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', { active: true, roles: ['manager', 'finance', 'producer'], artists: ['DJ Alexia'] });
    const aimi = actorWithContext('artist-aimi', NINE_TEAM_ID);
    const matheusExt = actorWithContext('matheus', 'team-alexia');

    // (1) NT05(1): Sinal não localizado alerta vendedor responsável (Samyr) e Financeiro (Gertrudes), NUNCA colega (Peterson)!
    const baile = findShow(state, 'ho05-aimi-noite');
    reviewSignal(state, baile.show.id, gertrudes, {
      signalId: 'ho05-sig-aimi',
      status: 'missing',
      note: 'Não localizado no extrato do dia 28/11',
    });
    const samyrMissing = deriveNotifications(state, samyr).find((n) => n.id === 'signal-missing:ho05-sig-aimi');
    const finMissing = deriveNotifications(state, gertrudes).find((n) => n.id === 'signal-missing:ho05-sig-aimi');
    const peterMissing = deriveNotifications(state, peterson).find((n) => n.id === 'signal-missing:ho05-sig-aimi');
    assert.ok(samyrMissing && samyrMissing.urgency === 'urgent' && samyrMissing.hash === '#show/ho05-aimi-noite');
    assert.ok(finMissing && finMissing.urgency === 'urgent' && finMissing.hash === '#financeiro/ho05-aimi-noite');
    assert.equal(peterMissing, undefined, 'Colega vendedor NÃO vê divergência de carteira alheia');

    // (4) NT05(4): Usuário multipapel (ADMIN Guilherme = admin + seller + finance) recebe APENAS 1 aviso deduplicado por evento!
    const adminNotices = deriveNotifications(state, adminNine);
    const ids = adminNotices.map((n) => n.id);
    assert.equal(new Set(ids).size, ids.length, 'Deduplicação rigorosa: zero IDs duplicados para usuário multipapel');
    assert.equal(
      adminNotices.filter((n) => n.id === 'signal-missing:ho05-sig-aimi').length,
      1,
      'Guilherme multipapel recebe exatamente 1 aviso consolidado do sinal não localizado',
    );

    // (2) NT05(2): Confirmar recebimento do sinal elimina signal-missing e fin-signal sem duplicação
    reviewSignal(state, baile.show.id, gertrudes, {
      signalId: 'ho05-sig-aimi',
      status: 'confirmed',
      amount: '1200,00',
      date: '2026-11-28',
      holder: 'nine-organization',
    });
    assert.equal(deriveNotifications(state, samyr).some((n) => n.id === 'signal-missing:ho05-sig-aimi'), false);
    assert.equal(deriveNotifications(state, gertrudes).some((n) => n.id === 'fin-signal:ho05-sig-aimi'), false);

    // (7) NT05(7): Parcela vencida/próxima desaparece imediatamente ao receber pagamento OU cancelar Show!
    const priorDeal = findShow(state, 'ho05-aimi-anterior');
    assert.ok(
      deriveNotifications(state, gertrudes).some((n) => n.id === 'inst-due:ho05-deal-aimi-prior:ho05-inst-prior'),
      'Parcela vencida sem recebimento aparece para Financeiro',
    );
    saveReceipt(state, priorDeal.show.id, gertrudes, {
      amount: '3500,00',
      date: '2026-12-02',
      holder: 'nine-organization',
      book: 'internal',
    });
    assert.equal(
      deriveNotifications(state, gertrudes).some((n) => n.id === 'inst-due:ho05-deal-aimi-prior:ho05-inst-prior'),
      false,
      'NT05(7): parcela paga suspende lembrete atrasado imediatamente',
    );

    // Cancelar Show confirmado também suspende lembrete de parcela pendente e alerta papéis pertinentes
    assert.ok(
      deriveNotifications(state, gertrudes).some((n) => n.id === 'inst-due:ho05-deal-aimi-noite:ho05-inst-aimi-2'),
      'Parcela próxima (03/12) aparece enquanto não quitada',
    );
    acknowledgeImpact(token => changePhase(state, baile.deal, baile.show, adminNine, 'canceled', 'Cancelamento de teste NT04', null, token));
    assert.equal(
      deriveNotifications(state, gertrudes).some((n) => n.id === 'inst-due:ho05-deal-aimi-noite:ho05-inst-aimi-2'),
      false,
      'Cancelamento suspende automaticamente lembrete de parcela pendente',
    );
    assert.ok(
      deriveNotifications(state, aimi).some((n) => n.id === 'show-canceled:ho05-aimi-noite'),
      'Artista recebe aviso de cancelamento do próprio Show',
    );

    // (3) NT05(3): Alteração de horário em Show externo alerta produtor/gestor externo vinculado (Matheus) e NÃO vaza para Pizza/PH!
    const alexia = findShow(state, 'ho05-alexia-externa');
    editSchedule(state, alexia.deal, alexia.show, samyr, { date: '2026-12-16', time: '02:00', overnight: true, duration: 60 }, 'Novo horário do palco');
    assert.ok(
      deriveNotifications(state, matheusExt).some((n) => n.id.startsWith('show-change:ho05-alexia-externa:')),
      'Produtor/gestor externo vinculado recebe aviso de alteração de horário',
    );
    assert.equal(
      deriveNotifications(state, pizza).some((n) => n.showId === 'ho05-alexia-externa'),
      false,
      'Produtor sem vínculo com DJ Alexia não recebe aviso externo',
    );

    // (6) NT05(6): Taxa externa informada -> Nine confere -> pendência desaparece imediatamente
    overrideShowTeamFee(state, alexia.show.id, adminNine, { mode: 'fixed', amount: '500,00', reason: 'Teste NT05(6)' });
    declareTeamFeePayment(state, alexia.show.id, matheusExt, { amount: '500,00', date: '2026-12-02', note: 'Pix taxa' });
    assert.ok(deriveNotifications(state, adminNine).some((n) => n.id === 'fee-confirm:ho05-alexia-externa'));
    const entryId = alexia.show.teamFeeObligation.entries[0].id;
    confirmTeamFeePayment(state, alexia.show.id, adminNine, { entryId, holderId: 'nine-organization', date: '2026-12-02' });
    assert.equal(deriveNotifications(state, adminNine).some((n) => n.id === 'fee-confirm:ho05-alexia-externa'), false);

    // Cachê abaixo do mínimo (D01-VALOR-MINIMO-ARTISTA) gera aviso apenas para ADMIN Nine e some ao registrar ciência!
    const negBelow = findShow(state, 'ho05-aimi-negociacao');
    addEvidence(state, negBelow.deal, samyr, { type: 'contract', file: 'ctr-min.txt', signed: true, scope: [negBelow.show.id] });
    const minNotice = deriveNotifications(state, adminNine).find((n) => n.id === 'min-cache:ho05-aimi-negociacao');
    assert.ok(minNotice && /2\.200,00/.test(minNotice.body) && /2\.500,00/.test(minNotice.body));
    assert.equal(deriveNotifications(state, samyr).some((n) => n.id === 'min-cache:ho05-aimi-negociacao'), false);
    const cmp = minimumComparison(state, negBelow.show);
    negBelow.show.minimumSeen = { base: cmp.base, minimum: cmp.minimum, by: 'admin', at: '2026-12-02T12:00:00Z' };
    assert.equal(deriveNotifications(state, adminNine).some((n) => n.id === 'min-cache:ho05-aimi-negociacao'), false);

    // Revisão pós-fechamento gera aviso urgente para Financeiro/ADMIN
    const keevin = findShow(state, 'ho05-keevin-centavos');
    reviewSignal(state, keevin.show.id, gertrudes, {
      signalId: 'ho05-sig-keevin',
      status: 'confirmed',
      amount: '1000,01',
      date: '2026-11-30',
      holder: 'nine-organization',
    });
    deliver(state, keevin.show.id, adminNine);
    for (const line of position(state, keevin.show.id, { viewTeamId: NINE_TEAM_ID }).rows.map((r) => r.line)) {
      const p = position(state, keevin.show.id, { viewTeamId: NINE_TEAM_ID });
      const row = p.rows.find((r) => r.line === line);
      const q = row ? agreedQuote(p, row) : null;
      if (q) payAgreed(state, keevin.show.id, adminNine, { line, quote: q, date: '2026-12-01' });
    }
    closeAgreed(state, keevin.show.id, adminNine);
    beginReview(state, keevin.show.id, adminNine, 'Ajuste pós-fechamento NT');
    assert.ok(deriveNotifications(state, gertrudes).some((n) => n.id === 'fin-review:team-nine:ho05-keevin-centavos'));

    // Filtros de setor e tipo na UI da central preservam read !== resolved
    const htmlFinUrg = notificationsView(
      state,
      { role: 'gertrudes', ctx: NINE_TEAM_ID, noticeFilter: 'all', noticeSector: 'financeiro', noticeKind: 'urgent', ux3Query: '', readNotices: {} },
      gertrudes,
    );
    assert.match(htmlFinUrg, /fin-review:team-nine:ho05-keevin-centavos/);
    assert.doesNotMatch(htmlFinUrg, /prod-open:/);

    // (5) NT05(5): Revogação de acesso corta imediatamente todos os avisos preservando fatos históricos
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', { active: false });
    assert.deepEqual(deriveNotifications(state, matheusExt), []);
    assert.ok(alexia.show.teamFeeObligation.entries.length >= 1, 'Fatos históricos preservados após revogação');

    // Transferência de gestão de Jhow atualiza escopo dos avisos sem vazar
    assert.equal(deriveNotifications(state, ph).some((n) => n.showId === 'ho05-jhow-show'), true);
    transferArtistTeam(state, 'admin', 'Jhow', 'team-alexia', { reason: 'NT05(5) transferência', production: 'external', finance: 'external' });
    assert.ok(findShow(state, 'ho05-jhow-show').show.confirmedWith, 'Show pré-existente ancorado preservado');
  });
});
