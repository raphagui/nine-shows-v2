import assert from 'node:assert/strict';
import test from 'node:test';
import { addDeal, addEvidence, blankShow } from '../src/domain.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  createTeam,
  registerOrLinkPerson,
  updatePersonAccess,
} from '../src/teams.mjs';
import { saveProfile } from '../src/artist-profile.mjs';
import {
  confirmTeamFeePayment,
  correctTeamFeeEntry,
  declareTeamFeePayment,
  listTeamFees,
  overrideShowTeamFee,
  recordDirectTeamFeeReceipt,
  syncShowTeamFee,
  teamFeeSummary,
  undoTeamFeeEntry,
} from '../src/team-fees.mjs';
import { economicCommand } from '../src/settlement-commands.mjs';
import { r1Seed } from '../src/r1-demo.mjs';

function setupExternalEnv() {
  const state = r1Seed();
  const team = createTeam(state, 'admin', {
    id: 'team-ext-fee',
    name: 'Equipe Taxa Teste',
    artists: ['Caio Nuvem'],
  });
  saveProfile(state, 'Caio Nuvem', 'admin', 'responsibility', {
    production: 'external',
    finance: 'external',
    teamId: team.id,
  });
  return { state, team };
}

test('T03 · isenção inicial não cria obrigação R$ 0; alteração futura não retroage; percentual só sobre cachê original (nunca logística)', () => {
  const { state, team } = setupExternalEnv();

  // 1. Show 1 confirmado enquanto padrão é ISENTO
  const d1 = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show 1 isento',
    shows: [
      { ...blankShow(), artist: 'Caio Nuvem', title: 'Show Isento', date: '2026-12-10', time: '22:00', pricingMode: 'fee', fee: '10000,00' },
    ],
  });
  addEvidence(state, d1, 'ana', { type: 'contract', scope: [d1.shows[0].id], signed: true, file: 'c1.txt' });
  const s1 = d1.shows[0];
  assert.equal(s1.teamFeeObligation, undefined);
  assert.equal(teamFeeSummary(state, d1, s1).applicable, false);
  assert.equal(teamFeeSummary(state, d1, s1).status, 'exempt');
  // B2 H09: Central Taxas de equipes lista Shows externos isentos (sem criar cobrança/pendência) e filtro 'open' segue vazio!
  const list1 = listTeamFees(state, 'admin');
  const s1Row = list1.items.find((i) => i.show.id === s1.id);
  assert.ok(s1Row, 'H09: Show externo isento deve aparecer na central Taxas de equipes');
  assert.equal(s1Row.fee.status, 'exempt');
  assert.equal(list1.totals.openCount, 0);
  assert.equal(list1.totals.due, 0n);
  assert.equal(listTeamFees(state, 'admin', { status: 'open' }).items.length, 0);

  // 2. ADMIN configura padrão futuro: 5% sobre cachê original a partir de 2026-12-01
  saveProfile(state, 'Caio Nuvem', 'admin', 'external-fee', {
    mode: 'percent',
    percent: '5',
    effective: '2026-12-01',
  });
  // Show 1 passado NÃO é afetado retroativamente!
  assert.equal(s1.teamFeeObligation, undefined);
  assert.equal(teamFeeSummary(state, d1, s1).status, 'exempt');

  // 3. Novo Show 2 com cachê R$ 8.000 + logística protegida R$ 2.000 (total 10.000) -> 5% APENAS sobre R$ 8.000 = R$ 400 (NUNCA R$ 500!)
  const d2 = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show 2 percentual',
    shows: [
      {
        ...blankShow(),
        artist: 'Caio Nuvem',
        title: 'Show Percentual',
        date: '2026-12-15',
        time: '22:00',
        pricingMode: 'breakdown',
        fee: '8000,00',
        logistics: '2000,00',
      },
    ],
  });
  addEvidence(state, d2, 'ana', { type: 'contract', scope: [d2.shows[0].id], signed: true, file: 'c2.txt' });
  const s2 = d2.shows[0];
  const f2 = teamFeeSummary(state, d2, s2);
  assert.equal(f2.applicable, true);
  assert.equal(f2.due, 40000n); // 5% de 8.000 = 400,00 (logística de 2.000 protegida!)
  assert.equal(f2.status, 'due');
  assert.equal(listTeamFees(state, 'admin', { status: 'open' }).items.length, 1);
  assert.equal(listTeamFees(state, 'admin').totals.count, 1);
  assert.ok(listTeamFees(state, 'admin').totals.exemptCount >= 1);

  // 4. Novo Show 3 global sem base definida -> status awaiting_base sem bloquear venda; ao definir cachê via termos calcula automaticamente!
  const d3 = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show 3 global',
    shows: [
      {
        ...blankShow(),
        artist: 'Caio Nuvem',
        title: 'Show Global Base Pendente',
        date: '2026-12-18',
        time: '22:00',
        pricingMode: 'global',
        price: '12000,00',
      },
    ],
  });
  addEvidence(state, d3, 'ana', { type: 'contract', scope: [d3.shows[0].id], signed: true, file: 'c3.txt' });
  const s3 = d3.shows[0];
  let f3 = teamFeeSummary(state, d3, s3);
  assert.equal(f3.applicable, true);
  assert.equal(f3.due, null);
  assert.equal(f3.status, 'awaiting_base');

  // Definir cachê original de R$ 10.000 + logística 2.000 -> sincroniza para R$ 500 automaticamente sem duplicar obrigação!
  s3.composition = { mode: 'breakdown', fee: 1000000, logistics: 200000 };
  syncShowTeamFee(state, d3, s3);
  f3 = teamFeeSummary(state, d3, s3);
  assert.equal(f3.due, 50000n);
  assert.equal(f3.status, 'due');
  assert.equal(s3.teamFeeObligation.id, 'team-fee:' + s3.id);

  // 5. Padrão fixo para futuro Show 4 (R$ 350 fixo)
  saveProfile(state, 'Caio Nuvem', 'admin', 'external-fee', {
    mode: 'fixed',
    amount: '350,00',
    effective: '2026-12-01',
  });
  const d4 = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show 4 fixo',
    shows: [
      { ...blankShow(), artist: 'Caio Nuvem', title: 'Show Fixo', date: '2026-12-20', time: '22:00', pricingMode: 'fee', fee: '5000,00' },
    ],
  });
  addEvidence(state, d4, 'ana', { type: 'contract', scope: [d4.shows[0].id], signed: true, file: 'c4.txt' });
  assert.equal(teamFeeSummary(state, d4, d4.shows[0]).due, 35000n);

  // Show 2 anterior preservou 5% (R$ 400)!
  assert.equal(teamFeeSummary(state, d2, s2).due, 40000n);
});

test('T03 · obrigação única compartilhada: declaração externa + conferência Nine (sem duplicar), registro direto sem usuário externo, parcial, correção e bloqueio de autoisenção', () => {
  const { state, team } = setupExternalEnv();
  saveProfile(state, 'Caio Nuvem', 'admin', 'external-fee', {
    mode: 'fixed',
    amount: '1000,00',
    effective: '2026-12-01',
  });

  // Show A: equipe AINDA SEM USUÁRIO EXTERNO -> Nine registra recebimento direto!
  const dA = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show sem login externo',
    shows: [
      { ...blankShow(), artist: 'Caio Nuvem', title: 'Show Direto Sem Login', date: '2026-12-21', time: '21:00', pricingMode: 'fee', fee: '8000,00' },
    ],
  });
  addEvidence(state, dA, 'ana', { type: 'contract', scope: [dA.shows[0].id], signed: true, file: 'ca.txt' });
  const sA = dA.shows[0];

  const direct = recordDirectTeamFeeReceipt(state, sA.id, 'finance', {
    requestId: 'direct-a-1',
    amount: '1000',
    date: '2026-12-21',
    note: 'Pix direto sem usuário externo',
  });
  // Idempotência (retry com mesmo requestId não duplica!)
  recordDirectTeamFeeReceipt(state, sA.id, 'finance', {
    requestId: 'direct-a-1',
    amount: '1000',
    date: '2026-12-21',
  });
  assert.equal(sA.teamFeeObligation.entries.length, 1);
  assert.equal(direct.status, 'confirmed');
  assert.equal(teamFeeSummary(state, dA, sA).status, 'paid');

  // Show B: ativar gestor/financeiro externo -> informar parcial 400 -> Nine confere MESMO lançamento -> informar 600 -> Nine confere!
  const person = registerOrLinkPerson(state, 'admin', {
    name: 'Clara Externa',
    teamId: team.id,
    artists: ['Caio Nuvem'],
  });
  updatePersonAccess(state, 'admin', person.id, team.id, { active: true, roles: ['manager', 'finance'] });
  const extActor = actorWithContext(person.id, team.id);

  // Ao ativar acesso, Show A já aparece como Pago/confirmado na visão externa sem pedir nova declaração!
  assert.equal(teamFeeSummary(state, dA, sA).externalStatusLabel, 'Pago · confirmado pela Nine');

  // Equipe externa NÃO pode acessar painel Taxas de equipes da Nine nem alterar padrão ou se autoisentar!
  assert.equal(listTeamFees(state, extActor).authorized, false);
  assert.throws(
    () => saveProfile(state, 'Caio Nuvem', extActor, 'external-fee', { mode: 'exempt', effective: '2026-12-01' }),
    /escopo/i,
  );
  assert.throws(
    () => overrideShowTeamFee(state, sA.id, extActor, { mode: 'exempt', reason: 'Autoisenção proibida' }),
    /ADMIN Nine/,
  );

  const dB = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show B declaração + conferência',
    shows: [
      { ...blankShow(), artist: 'Caio Nuvem', title: 'Show Conferência', date: '2026-12-22', time: '22:00', pricingMode: 'fee', fee: '8000,00' },
    ],
  });
  addEvidence(state, dB, 'ana', { type: 'contract', scope: [dB.shows[0].id], signed: true, file: 'cb.txt' });
  const sB = dB.shows[0];

  // Externa informa pagamento parcial de R$ 400 -> NÃO conta como receita confirmada Nine ainda!
  const decl1 = declareTeamFeePayment(state, sB.id, extActor, {
    requestId: 'decl-b-1',
    amount: '400',
    date: '2026-12-22',
    note: 'Parte 1 via Pix',
  });
  let fB = teamFeeSummary(state, dB, sB);
  assert.equal(fB.status, 'declared');
  assert.equal(fB.declaredPending, 40000n);
  assert.equal(fB.confirmedPaid, 0n);
  assert.equal(fB.balance, 100000n); // Saldo a receber na Nine só abate na confirmação!

  // Nine confere EXATAMENTE O MESMO fato (zero duplicação!)
  confirmTeamFeePayment(state, sB.id, 'finance', {
    entryId: decl1.id,
    requestId: 'conf-b-1',
    amount: '400',
    date: '2026-12-22',
  });
  assert.equal(sB.teamFeeObligation.entries.length, 1); // UM único fato!
  fB = teamFeeSummary(state, dB, sB);
  assert.equal(fB.status, 'partial');
  assert.equal(fB.declaredPending, 0n);
  assert.equal(fB.confirmedPaid, 40000n);
  assert.equal(fB.balance, 60000n);

  // Equipe externa NÃO pode desfazer lançamento já confirmado pela Nine!
  assert.throws(
    () => undoTeamFeeEntry(state, sB.id, extActor, { entryId: decl1.id, onlyWrongRecord: true, reason: 'Tentativa externa' }),
    /já confirmado pela Nine/,
  );

  // Corrigir valor na Nine com motivo auditado (400 -> 450) + quitar restante 550 diretamente
  correctTeamFeeEntry(state, sB.id, 'finance', {
    entryId: decl1.id,
    amount: '450',
    date: '2026-12-22',
    reason: 'Conferência extrato bancário',
  });
  assert.equal(decl1.previous.amount, 40000);
  recordDirectTeamFeeReceipt(state, sB.id, 'finance', {
    requestId: 'direct-b-2',
    amount: '550',
    date: '2026-12-23',
  });
  fB = teamFeeSummary(state, dB, sB);
  assert.equal(fB.status, 'paid');
  assert.equal(fB.confirmedPaid, 100000n);
  assert.equal(fB.balance, 0n);

  // Exceção autorizada de isenção por ADMIN Nine em Show JÁ PAGO preserva o histórico e aponta diferença (excedente)!
  overrideShowTeamFee(state, sB.id, 'admin', {
    mode: 'exempt',
    reason: 'Cortesia comercial posterior',
  });
  fB = teamFeeSummary(state, dB, sB);
  assert.equal(fB.status, 'excess');
  assert.equal(fB.confirmedPaid, 100000n);
  assert.equal(fB.excess, 100000n);

  // Exceção de isenção em Show SEM pagamentos remove a obrigação (sem R$ 0 residual!)
  const dC = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show C exceção isenta',
    shows: [
      { ...blankShow(), artist: 'Caio Nuvem', title: 'Show Exceção Isenta', date: '2026-12-24', time: '22:00', pricingMode: 'fee', fee: '5000,00' },
    ],
  });
  addEvidence(state, dC, 'ana', { type: 'contract', scope: [dC.shows[0].id], signed: true, file: 'cc.txt' });
  const sC = dC.shows[0];
  assert.ok(sC.teamFeeObligation);
  overrideShowTeamFee(state, sC.id, 'admin', { mode: 'exempt', reason: 'Isento por acordo especial' });
  assert.equal(sC.teamFeeObligation, undefined);
  assert.equal(teamFeeSummary(state, dC, sC).status, 'exempt');

  // Via economicCommand (UI command path)
  const fd = new FormData();
  fd.set('target', sC.id);
  fd.set('mode', 'fixed');
  fd.set('amount', '250,00');
  fd.set('reason', 'Reativação via comando');
  economicCommand(state, 'admin', 'team-fee-override', fd);
  assert.equal(teamFeeSummary(state, dC, sC).due, 25000n);
});
