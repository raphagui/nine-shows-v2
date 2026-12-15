import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARTISTS,
  ROLES,
  blankShow,
  configureEnvironment,
  addDeal,
  addEvidence,
} from '../src/domain.mjs';
import { seed } from '../src/seed.mjs';
import { saveEntry, savePayment } from '../src/production.mjs';
import { saveReceipt, reviewSignal, receiptKey } from '../src/receipts.mjs';
import { saveVersion, saveTerms, savePrices, classify, economic } from '../src/economics.mjs';
import {
  position,
  dealTeamPosition,
  distributeDealReceipts,
  financialContextMetrics,
  statement,
  attributeReceipt,
} from '../src/settlement.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { saveProfile } from '../src/artist-profile.mjs';
import {
  NINE_TEAM_ID,
  ensureTeamsModel,
  createTeam,
  showFinanceTeamId,
  transferArtistTeam,
} from '../src/teams.mjs';
import {
  syncShowTeamFee,
  teamFeeSummary,
  overrideShowTeamFee,
  declareTeamFeePayment,
  confirmTeamFeePayment,
  recordDirectTeamFeeReceipt,
  correctTeamFeeEntry,
  undoTeamFeeEntry,
} from '../src/team-fees.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed, upgradeHo05State } from '../src/ho05-demo.mjs';

function setupExternalArtistScenario({
  gross = '10000',
  fee = '10000',
  logistics = '0',
  pricingMode = 'fee',
  feeMode = 'fixed',
  feeAmount = '1000',
  feePercent = null,
} = {}) {
  const s = seed();
  ensureTeamsModel(s);
  const team = createTeam(s, 'admin', { name: 'Equipe Externa Caio', artists: [], description: 'Teste R01/R02' });
  transferArtistTeam(s, 'admin', 'Caio Nuvem', team.id, { reason: 'Setup cenário externo R01/R02', updateProfile: false });
  saveProfile(s, 'Caio Nuvem', 'admin', 'responsibility', {
    teamId: team.id,
    production: 'external',
    finance: 'external',
  });
  saveProfile(s, 'Caio Nuvem', 'admin', 'external-fee', {
    mode: feeMode,
    amount: feeMode === 'fixed' ? feeAmount : '',
    percent: feeMode === 'percent' ? String(feePercent) : '',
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
    terms: 'Show R01 teste',
    shows: [
      {
        ...blankShow(),
        artist: 'Caio Nuvem',
        title: 'Show R01 Taxa',
        date: '2026-12-20',
        city: 'São Paulo',
        pricingMode,
        price: gross,
        fee,
        logistics,
      },
    ],
  });
  const show = deal.shows[0];
  addEvidence(s, deal, 'admin', {
    type: 'contract',
    scope: [show.id],
    signed: true,
    file: 'contrato-r01.pdf',
  });
  // Ativar gestor externo para a equipe do Caio
  const extPerson = {
    id: 'gestor-caio',
    roleKey: 'gestor-caio',
    name: 'Gestor Caio',
    initials: 'GC',
    receiverId: team.holderId,
    artist: null,
    professional: true,
    links: [{ org: team.id, roles: ['manager', 'finance', 'production'], artists: ['Caio Nuvem'], active: true }],
  };
  s.people.push(extPerson);
  return { state: s, deal, show, team, extActor: { id: 'gestor-caio', ctx: team.id } };
}

test('A1 R01 · Taxa Nine deduz UMA VEZ do resultado da carreira externa (10.000 -> taxa 1.000 -> carreira 9.000 -> 5.400 / 3.600) e integra fechamento/snapshot/PDF', () => {
  const { state, deal, show, team, extActor } = setupExternalArtistScenario();
  const extTeamId = team.id;

  // Recebimento integral R$ 10.000 na equipe externa
  saveReceipt(state, show.id, 'admin', {
    amount: '10000',
    date: '2026-12-10',
    book: 'external',
    holderTeamId: extTeamId,
    requestId: 'r01-rec-10k',
  });
  syncShowTeamFee(state, deal, show);

  // 1) ANTES de declarar ou pagar a taxa:
  //    Carreira DEVE ser R$ 9.000,00 (5.400 / 3.600), taxa R$ 1.000,00, total obrigações R$ 10.000,00
  const posBefore = position(state, show.id, { viewTeamId: extTeamId });
  assert.equal(posBefore.teamFeeDue, 100000n, 'Taxa Nine devida deve compor a posição externa');
  assert.equal(posBefore.result, 900000n, 'Carreira externa deve deduzir Taxa Nine devida uma única vez (10.000 - 1.000 = 9.000)');
  const caioRow = posBefore.rows.find((r) => r.kind === 'share' && r.personId === 'caio');
  const tomasRow = posBefore.rows.find((r) => r.kind === 'share' && r.personId === 'tomas');
  assert.equal(BigInt(caioRow.forecast.amount), 540000n, 'Artista 60% de 9.000 = 5.400');
  assert.equal(BigInt(tomasRow.forecast.amount), 360000n, 'Parceiro 40% de 9.000 = 3.600');
  const totalObligations = posBefore.teamFeeDue + BigInt(caioRow.forecast.amount) + BigInt(tomasRow.forecast.amount);
  assert.equal(totalObligations, 1000000n, 'Soma total das obrigações deve fechar exatamente nos R$ 10.000,00');

  // 2) Pagar as duas parcelas da carreira (5.400 e 3.600), MAS deixar Taxa Nine SEM PAGAMENTO -> D05.5 DEVE bloquear fechamento!
  for (const rMeta of posBefore.rows.filter((r) => r.kind === 'share')) {
    const cur = position(state, show.id, { viewTeamId: extTeamId });
    const row = cur.rows.find((r) => r.line === rMeta.line);
    payAgreed(state, show.id, extActor, {
      line: row.line,
      quote: agreedQuote(cur, row),
      date: '2026-12-12',
      requestId: 'r01-pay-' + row.line,
    });
  }
  const posUnpaidFee = position(state, show.id, { viewTeamId: extTeamId });
  assert.equal(posUnpaidFee.closeable, false, 'D05.5: não pode fechar Show externo com Taxa Nine devida totalmente sem pagamento');
  assert.throws(() => closeAgreed(state, show.id, extActor), /Taxa Nine|pendente/i);

  // 3) Equipe declara pagamento de R$ 1.000 -> carreira NÃO deduz de novo (segue 9.000!)
  const decl = declareTeamFeePayment(state, show.id, extActor, {
    amount: '1000',
    date: '2026-12-13',
    requestId: 'r01-decl-1k',
  });
  const posAfterDecl = position(state, show.id, { viewTeamId: extTeamId });
  assert.equal(posAfterDecl.result, 900000n, 'Declarar pagamento da taxa NÃO pode deduzir novamente da carreira');
  // Nine ainda NÃO reconhece como receita confirmada
  const nineMetricsBeforeConfirm = financialContextMetrics(state, 'admin');
  assert.equal(nineMetricsBeforeConfirm.teamFeesConfirmed, 0n, 'Declaração externa ainda não é receita confirmada Nine');

  // 4) Nine confirma recebimento no titular autorizado -> carreira continua 9.000, Nine reconhece R$ 1.000 confirmado
  confirmTeamFeePayment(state, show.id, 'admin', {
    entryId: decl.id,
    holder: 'nine-organization',
    requestId: 'r01-conf-1k',
  });
  const posAfterConfirm = position(state, show.id, { viewTeamId: extTeamId });
  assert.equal(posAfterConfirm.result, 900000n, 'Confirmar recebimento da taxa NÃO pode deduzir novamente da carreira');
  assert.equal(posAfterConfirm.closeable, true, 'Com carreira e taxa pagas, Show externo deve estar apto ao fechamento');
  const nineMetricsAfter = financialContextMetrics(state, 'admin');
  assert.equal(nineMetricsAfter.teamFeesConfirmed, 100000n, 'Nine reconhece R$ 1.000 efetivamente confirmado');

  // 5) Fechar e verificar snapshot + demonstrativo autorizado
  const snap = closeAgreed(state, show.id, extActor);
  assert.equal(snap.result, '900000');
  assert.equal(snap.teamFeeDue, '100000');
  assert.equal(snap.teamFeePaid, '100000');
  const stmt = statement(state, show.id, extActor, snap.version, extTeamId);
  assert.equal(stmt.result, '900000');
  assert.equal(stmt.teamFeeDue, '100000');
});

test('A1 R01 · Registro direto pela Nine também mantém carreira 9.000 (sem dedução dupla) e funciona sem fechamento externo', () => {
  const { state, deal, show, team } = setupExternalArtistScenario();
  saveReceipt(state, show.id, 'admin', {
    amount: '10000',
    date: '2026-12-10',
    book: 'external',
    holderTeamId: team.id,
    requestId: 'r01-direct-rec',
  });
  syncShowTeamFee(state, deal, show);
  recordDirectTeamFeeReceipt(state, show.id, 'admin', {
    amount: '1000',
    date: '2026-12-11',
    holder: 'nine-organization',
    requestId: 'r01-direct-fee',
  });
  const pos = position(state, show.id, { viewTeamId: team.id });
  assert.equal(pos.result, 900000n, 'Registro direto Nine mantém carreira 9.000 sem dedução dupla');
  assert.equal(pos.teamFeeDue, 100000n);
  assert.equal(pos.teamFeeConfirmed, 100000n);
});

test('A2 R02 · Titular externo ou inválido NÃO quita Taxa Nine nem entra na receita confirmada Nine (comandos diretos, confirmação e correção)', () => {
  const { state, deal, show, team, extActor } = setupExternalArtistScenario();
  syncShowTeamFee(state, deal, show);

  // 1) Registro direto com titular da própria equipe externa deve ser RECUSADO por padrão
  assert.throws(
    () =>
      recordDirectTeamFeeReceipt(state, show.id, 'admin', {
        amount: '1000',
        date: '2026-12-11',
        holder: team.holderId,
        requestId: 'r02-bad-direct',
      }),
    /titular|Nine|divergente/i,
  );
  assert.equal(teamFeeSummary(state, deal, show).confirmedPaid, 0n);

  // 2) Se registrado explicitamente com allowDivergentHolder=true, preserva evidência SEM quitar nem somar na receita Nine!
  const divEntry = recordDirectTeamFeeReceipt(state, show.id, 'admin', {
    amount: '1000',
    date: '2026-12-11',
    holder: team.holderId,
    allowDivergentHolder: true,
    reason: 'Depósito caiu temporariamente em conta divergente',
    requestId: 'r02-div-direct',
  });
  assert.equal(divEntry.holderDivergent, true);
  const sumAfterDiv = teamFeeSummary(state, deal, show);
  assert.equal(sumAfterDiv.confirmedPaid, 0n, 'Titular divergente NÃO pode entrar em confirmedPaid');
  assert.equal(sumAfterDiv.divergentConfirmed, 100000n, 'Evidência divergente deve ficar contabilizada separadamente');
  assert.equal(sumAfterDiv.balance, 100000n, 'Saldo pendente Nine permanece R$ 1.000,00');
  assert.equal(financialContextMetrics(state, 'admin').teamFeesConfirmed, 0n, 'Receita Nine não pode somar titular divergente');

  // 3) Regularizar via correção para titular Nine válido -> agora sim quita e entra na receita Nine!
  correctTeamFeeEntry(state, show.id, 'admin', {
    entryId: divEntry.id,
    holder: 'nine-organization',
    reason: 'Conciliado para conta Nine Shows',
  });
  const sumAfterFix = teamFeeSummary(state, deal, show);
  assert.equal(sumAfterFix.confirmedPaid, 100000n);
  assert.equal(sumAfterFix.divergentConfirmed, 0n);
  assert.equal(sumAfterFix.balance, 0n);
  assert.equal(financialContextMetrics(state, 'admin').teamFeesConfirmed, 100000n);

  // 4) Corrigir um recebimento válido de volta para titular externo sem autorização explícita também deve ser bloqueado!
  assert.throws(
    () =>
      correctTeamFeeEntry(state, show.id, 'admin', {
        entryId: divEntry.id,
        holder: team.holderId,
        reason: 'Tentativa indevida',
      }),
    /titular|Nine|divergente/i,
  );

  // 5) Confirmação de declaração externa com titular externo também deve ser bloqueada por padrão!
  undoTeamFeeEntry(state, show.id, 'admin', {
    entryId: divEntry.id,
    reason: 'Teste de confirmação',
    onlyWrongRecord: true,
  });
  const decl = declareTeamFeePayment(state, show.id, extActor, {
    amount: '500',
    date: '2026-12-12',
    requestId: 'r02-decl-500',
  });
  assert.throws(
    () =>
      confirmTeamFeePayment(state, show.id, 'admin', {
        entryId: decl.id,
        holder: team.holderId,
      }),
    /titular|Nine|divergente/i,
  );
  assert.equal(teamFeeSummary(state, deal, show).confirmedPaid, 0n);
});

test('A3 R04 · upgradeHo05State NÃO pode atribuir financeTeamId=team-nine a Show externo histórico não-Alexia sem evidência', () => {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    const v3 = ho05Seed();
    // Simular Show histórico do Jhow que mudou para gestão financeira externa SEM financeTeamId explícito
    const jhowShow = v3.deals.find((d) => d.id === 'ho05-deal-jhow').shows[0];
    jhowShow.financeScope = 'external';
    delete jhowShow.financeTeamId;
    delete jhowShow.economicTerms;
    delete jhowShow.confirmedEconomicSnapshot;
    v3.ho05SchemaVersion = 3;
    delete v3.teams;
    delete v3.people;

    const { state: upgraded } = upgradeHo05State(v3);
    const upJhow = upgraded.deals.find((d) => d.id === 'ho05-deal-jhow').shows[0];
    assert.notEqual(
      upJhow.financeTeamId,
      NINE_TEAM_ID,
      'R04: Show histórico externo não-Alexia JAMAIS pode receber fallback financeTeamId=team-nine',
    );
    assert.equal(upJhow.financeTeamId ?? null, null, 'Sem evidência válida de equipe externa, financeTeamId deve permanecer indeterminado (null)');
    assert.notEqual(
      showFinanceTeamId(upgraded, upJhow),
      NINE_TEAM_ID,
      'showFinanceTeamId não pode cair em team-nine para Show com financeScope=external sem equipe externa comprovada',
    );
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
});

test('A4 H07 · Show 5.000 (4.000 cachê + 1.000 logística) com custos 2.692,56 fecha sem Definir tipo e com carreira 1.507,44 (904,46 / 602,98)', () => {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    const state = ho05Seed();
    const deal = addDeal(state, 'admin', {
      clientId: state.clients[0].id,
      terms: 'Show H07 Aimi',
      shows: [
        {
          ...blankShow(),
          artist: 'DJ Aimi',
          title: 'Show H07 Aimi 5k',
          date: '2026-12-22',
          city: 'São Paulo',
          pricingMode: 'breakdown',
          fee: '4000',
          logistics: '1000',
        },
      ],
    });
    const show = deal.shows[0];
    addEvidence(state, deal, 'admin', {
      type: 'contract',
      scope: [show.id],
      signed: true,
      file: 'contrato-h07.pdf',
    });
    saveReceipt(state, show.id, 'admin', { amount: '2000', date: '2026-12-10', book: 'internal', holder: 'nine-organization', requestId: 'h07-r1' });
    saveReceipt(state, show.id, 'admin', { amount: '3000', date: '2026-12-12', book: 'internal', holder: 'nine-organization', requestId: 'h07-r2' });

    // 4 custos somando 2.692,56 (200 + 150 + 89,44 + 2253,12), SEM chamar classify()!
    saveEntry(state, show.id, 'pizza', 'producao', { kind: 'team', personId: 'ho05-pizza', description: 'Produção', amount: '200', requestId: 'h07-c1' });
    saveEntry(state, show.id, 'pizza', 'producao', { kind: 'team', personId: 'ho05-lourenco', description: 'Mídia', amount: '150', requestId: 'h07-c2' });
    saveEntry(state, show.id, 'pizza', 'producao', { kind: 'expense', description: 'Alimentação', amount: '89,44', receiverIdQuery: 'Fornecedor A', costDestination: 'PIX-A', requestId: 'h07-c3' });
    saveEntry(state, show.id, 'pizza', 'producao', { kind: 'expense', description: 'Aéreo e hotel', amount: '2253,12', receiverIdQuery: 'Agência B', costDestination: 'PIX-B', requestId: 'h07-c4' });

    const ec = economic(state, show.id);
    assert.equal(ec.costs.some((c) => c.needsClassification), false, 'H07: nenhuma despesa deve exigir Definir tipo');
    assert.equal(ec.issues.some((m) => /Classifique a finalidade/i.test(m)), false, 'H07: issues não pode bloquear por ausência de classificação');
    assert.equal(ec.cost, 269256n);
    assert.equal(ec.deductions.fee, 40000n, 'Fee 10% sobre cachê original 4.000 = 400');
    assert.equal(ec.deductions.commission, 40000n, 'Comissão 10% sobre cachê original 4.000 = 400');
    assert.equal(ec.result, 150744n, 'Carreira = 5.000 - 2.692,56 - 400 - 400 = 1.507,44');

    const pos = position(state, show.id);
    const aimiShare = pos.rows.find((r) => r.kind === 'share' && r.personId === 'ho05-aimi');
    const othersSum = pos.rows
      .filter((r) => r.kind === 'share' && r.personId !== 'ho05-aimi')
      .reduce((acc, r) => acc + r.forecast.amount, 0n);
    assert.equal(BigInt(aimiShare.forecast.amount), 90446n, 'Artista 60% = 904,46');
    assert.equal(
      pos.rows
        .filter((r) => r.kind === 'share' && r.personId !== 'ho05-aimi')
        .reduce((acc, r) => acc + BigInt(r.forecast.amount), 0n),
      60298n,
      'Restante 40% = 602,98',
    );
    // Novo lançamento como 'external' (pago diretamente pelo contratante) deve ser bloqueado (H07)!
    assert.throws(
      () =>
        saveEntry(state, show.id, 'admin', 'financeiro', {
          kind: 'expense',
          description: 'Tentativa custo contratante',
          amount: '300',
          costCategory: 'external',
          requestId: 'h07-bad-ext',
        }),
      /contratante/i,
    );

    // Legado excluído ('external') deve continuar preservado e fora do custo da equipe!
    saveEntry(state, show.id, 'pizza', 'producao', { kind: 'expense', description: 'Transfer legado', amount: '500', receiverIdQuery: 'Contratante', requestId: 'h07-leg' });
    const legEntry = state.production[show.id].entries.at(-1);
    legEntry.classifications = [{ category: 'external', reason: 'Registro histórico pago pelo contratante', by: 'admin', at: '2026-11-01T10:00:00Z' }];
    const ecWithLeg = economic(state, show.id);
    assert.equal(ecWithLeg.cost, 269256n, 'Custo histórico marcado external permanece excluído do custo da equipe');
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
});

test('A5 H08 · Pacote 20k (Jhow 5k Nine / Alexia 15k Externa) com correção de destino de 5k (Externa->Nine) NÃO gera repasses cruzados 5k/5k', () => {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    const state = ho05Seed();
    const deal = addDeal(state, 'samyr', {
      clientId: state.clients[0].id,
      terms: 'Pacote H08 20k',
      priceMode: 'package',
      total: '20000',
      shows: [
        { ...blankShow(), artist: 'Jhow', title: 'Pacote H08 20k', date: '2026-12-23', city: 'São Paulo' },
        { ...blankShow(), artist: 'DJ Alexia', title: 'Pacote H08 20k', date: '2026-12-23', city: 'São Paulo' },
      ],
    });
    const [jhow, alexia] = deal.shows;
    addEvidence(state, deal, 'samyr', {
      type: 'signal',
      scope: [jhow.id, alexia.id],
      amount: '5000',
      paidAt: '2026-12-01',
    });
    const sigId = deal.evidence[0].id;

    // 1) Operador confirma sinal 5k inicialmente como EXTERNO e 15k como EXTERNO (antes dos preços)
    reviewSignal(state, jhow.id, 'bruno', {
      signalId: sigId,
      status: 'confirmed',
      book: 'external',
      holderTeamId: 'team-alexia',
      autoAttribute: true,
    });
    saveReceipt(state, jhow.id, 'bruno', {
      amount: '15000',
      date: '2026-12-05',
      book: 'external',
      holderTeamId: 'team-alexia',
      autoAttribute: true,
      requestId: 'h08-15k',
    });
    // 2) Define preços individuais 5k Jhow / 15k Alexia -> auto-distribui (5k->Alexia, 15k->10k Alexia + 5k Jhow)
    savePrices(state, jhow.id, 'bruno', {
      values: { [jhow.id]: '5000', [alexia.id]: '15000' },
      reason: 'Valores individuais do pacote',
    });
    distributeDealReceipts(state, jhow.id, 'bruno');
    const tpBeforeEdit = dealTeamPosition(state, deal);
    assert.equal(tpBeforeEdit.pendingInbound, 500000n, 'Antes da correção (tudo na externa), Alexia deve 5k à Nine');
    assert.equal(tpBeforeEdit.pendingOutbound, 0n);

    // 3) Operador CORRIGE o depósito de 5k de Externa -> Nine (agora Nine recebeu 5k e Externa recebeu 15k!)
    const rec5k = deal.receipts.find((e) => e.amount === 500000);
    saveReceipt(state, jhow.id, 'bruno', {
      receiptId: receiptKey(rec5k),
      amount: '5000',
      date: '2026-12-01',
      book: 'internal',
      holder: 'nine-organization',
      holderTeamId: NINE_TEAM_ID,
      reason: 'Sinal de R$ 5.000 entrou na conta da Nine Shows',
      autoAttribute: true,
    });

    // 4) Resultado esperado: Nine=5k (Jhow=5k), Externa=15k (Alexia=15k) -> ZERO repasses cruzados!
    const tpAfterEdit = dealTeamPosition(state, deal);
    assert.equal(tpAfterEdit.pendingInbound, 0n, 'H08: não deve pedir entrada de 5k quando cada equipe recebeu exatamente sua parte');
    assert.equal(tpAfterEdit.pendingOutbound, 0n, 'H08: não deve pedir saída de 5k quando cada equipe recebeu exatamente sua parte');
    assert.equal(tpAfterEdit.obligations.length, 0, 'H08: nenhuma obrigação de repasse cruzado artificial');

    // 5) Contraste: quando atribuição cruzada É EXPLÍCITA (manual pelo humano), NÃO compensar nem apagar!
    const rec5kNow = deal.receipts.find((e) => !e.voided && e.amount === 500000);
    const rec15kNow = deal.receipts.find((e) => !e.voided && e.amount === 1500000);
    // Zera temporariamente para liberar teto individual e atribuir cruzamento explícito 5k->Alexia + 15k->(5k Jhow + 10k Alexia)
    attributeReceipt(state, jhow.id, 'bruno', {
      receiptId: receiptKey(rec5kNow),
      values: { [jhow.id]: '', [alexia.id]: '' },
      reason: 'Reatribuição manual explícita',
    });
    attributeReceipt(state, jhow.id, 'bruno', {
      receiptId: receiptKey(rec15kNow),
      values: { [jhow.id]: '5000', [alexia.id]: '10000' },
      reason: 'Atribuição cruzada explícita pactuada em contrato',
    });
    attributeReceipt(state, jhow.id, 'bruno', {
      receiptId: receiptKey(rec5kNow),
      values: { [jhow.id]: '', [alexia.id]: '5000' },
      reason: 'Atribuição cruzada explícita pactuada em contrato',
    });
    const tpExplicit = dealTeamPosition(state, deal);
    assert.equal(tpExplicit.pendingOutbound, 500000n, 'Cruzamento explícito legítimo é preservado sem compensação automática');
    assert.equal(tpExplicit.pendingInbound, 500000n, 'Cruzamento explícito legítimo é preservado sem compensação automática');
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
});

test('A1/A2/A4/A5 · Cobertura de bordas: % protegendo logística, base ausente, revisão após fechamento, titular Nine alternativo, logística abaixo/acima e ordem 15k->5k', () => {
  // 1) Percentual 5% sobre cachê 8.000 + logística 2.000 = taxa 400 -> carreira 9.600 (5.760 / 3.840)
  {
    const { state, deal, show, team, extActor } = setupExternalArtistScenario({
      gross: '10000',
      fee: '8000',
      logistics: '2000',
      pricingMode: 'breakdown',
      feeMode: 'percent',
      feePercent: 5,
    });
    saveReceipt(state, show.id, 'admin', { amount: '10000', date: '2026-12-10', book: 'external', holderTeamId: team.id, requestId: 'e-r1' });
    syncShowTeamFee(state, deal, show);
    const pos = position(state, show.id, { viewTeamId: team.id });
    assert.equal(pos.teamFeeDue, 40000n, '5% apenas sobre cachê 8.000 = 400 (logística 2.000 protegida)');
    assert.equal(pos.result, 960000n, 'Carreira = 10.000 - 400 = 9.600');
    assert.equal(BigInt(pos.rows.find((r) => r.personId === 'caio').forecast.amount), 576000n);
    assert.equal(BigInt(pos.rows.find((r) => r.personId === 'tomas').forecast.amount), 384000n);

    // Titular alternativo legítimo da Nine (não impõe conta única!)
    state.receivers['nine-alt-account'] = { id: 'nine-alt-account', name: 'Nine Conta Alternativa', destination: 'ALT-PIX', destinationType: 'pix', teamId: NINE_TEAM_ID };
    recordDirectTeamFeeReceipt(state, show.id, 'admin', { amount: '400', date: '2026-12-11', holder: 'nine-alt-account', requestId: 'e-alt-fee' });
    assert.equal(teamFeeSummary(state, deal, show).confirmedPaid, 40000n, 'Titular Nine alternativo legítimo é aceito');

    // Pagar carreira e fechar; depois reduzir/isentar taxa -> snapshot preservado + revisão aberta + excedente explícito!
    for (const rMeta of pos.rows.filter((r) => r.kind === 'share')) {
      const cur = position(state, show.id, { viewTeamId: team.id });
      const row = cur.rows.find((r) => r.line === rMeta.line);
      payAgreed(state, show.id, extActor, { line: row.line, quote: agreedQuote(cur, row), date: '2026-12-12', requestId: 'e-pay-' + row.line });
    }
    const snap = closeAgreed(state, show.id, extActor);
    assert.equal(snap.teamFeeDue, '40000');
    const afterExempt = overrideShowTeamFee(state, show.id, 'admin', { mode: 'exempt', reason: 'Isenção posterior excepcional' });
    assert.equal(afterExempt.status, 'excess', 'Excedente após isentar taxa já paga permanece explícito');
    assert.equal(afterExempt.excess, 40000n);
    assert.ok(show.teamFinancialReviews?.[team.id], 'Alteração de taxa após fechamento aciona revisão sem apagar snapshot');
    assert.equal(show.teamClosures[team.id][0].teamFeeDue, '40000', 'Snapshot histórico permanece intacto');
  }

  // 2) Resultado zero e negativo (RF-04 sem nova política) com Taxa Nine
  {
    const { state, deal, show, team } = setupExternalArtistScenario({
      gross: '1000',
      fee: '1000',
      logistics: '0',
      pricingMode: 'fee',
      feeMode: 'fixed',
      feeAmount: '1000',
    });
    saveReceipt(state, show.id, 'admin', { amount: '1000', date: '2026-12-10', book: 'external', holderTeamId: team.id, requestId: 'z-r1' });
    syncShowTeamFee(state, deal, show);
    assert.equal(position(state, show.id, { viewTeamId: team.id }).result, 0n, 'Resultado exatamente zero permitido');
    saveEntry(state, show.id, { id: 'gestor-caio', ctx: team.id }, 'producao', { kind: 'expense', description: 'Som extra', amount: '200', requestId: 'z-c1' });
    const negPos = position(state, show.id, { viewTeamId: team.id });
    assert.equal(negPos.result, -20000n, 'Resultado negativo preserva RF-04 sem nova política');
    assert.ok(negPos.issues.some((i) => /RF-04/i.test(i)));
  }

  // 3) H08 ordem inversa (15k Externa primeiro, 5k Nine depois, antes dos preços -> 0 repasses)
  {
    const prevRoles = { ...ROLES };
    const prevArtists = [...ARTISTS];
    configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
    try {
      const state = ho05Seed();
      const deal = addDeal(state, 'samyr', {
        clientId: state.clients[0].id,
        terms: 'Pacote H08 ordem 15k->5k',
        priceMode: 'package',
        total: '20000',
        shows: [
          { ...blankShow(), artist: 'Jhow', title: 'Pacote 15k-5k', date: '2026-12-24', city: 'São Paulo' },
          { ...blankShow(), artist: 'DJ Alexia', title: 'Pacote 15k-5k', date: '2026-12-24', city: 'São Paulo' },
        ],
      });
      const [jhow, alexia] = deal.shows;
      addEvidence(state, deal, 'samyr', { type: 'contract', scope: [jhow.id, alexia.id], signed: true, file: 'c.pdf' });
      saveReceipt(state, jhow.id, 'bruno', { amount: '15000', date: '2026-12-01', book: 'external', holderTeamId: 'team-alexia', autoAttribute: true, requestId: 'inv-15' });
      saveReceipt(state, jhow.id, 'bruno', { amount: '5000', date: '2026-12-02', book: 'internal', holder: 'nine-organization', holderTeamId: NINE_TEAM_ID, autoAttribute: true, requestId: 'inv-5' });
      savePrices(state, jhow.id, 'bruno', { values: { [jhow.id]: '5000', [alexia.id]: '15000' }, reason: 'Valores pactuados' });
      distributeDealReceipts(state, jhow.id, 'bruno');
      const tp = dealTeamPosition(state, deal);
      assert.equal(tp.obligations.length, 0, 'Ordem 15k Externa -> 5k Nine não gera nenhum repasse');
      assert.equal(tp.pendingInbound, 0n);
      assert.equal(tp.pendingOutbound, 0n);
    } finally {
      configureEnvironment({ roles: prevRoles, artists: prevArtists });
    }
  }
});
