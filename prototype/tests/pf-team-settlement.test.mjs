import { acknowledgeImpact } from './commercial-impact-support.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  configureEnvironment,
  findShow,
} from '../src/domain.mjs';
import {
  HO05_ARTISTS,
  HO05_ROLES,
  HO05_SCHEMA_VERSION,
  ho05Seed,
  upgradeHo05State,
} from '../src/ho05-demo.mjs';
import { changeScopes, saveProfile } from '../src/artist-profile.mjs';
import { savePrices, termsOf } from '../src/economics.mjs';
import { peopleCatalog, person, saveEntry, savePayment } from '../src/production.mjs';
import { accountReceipts, reviewSignal, saveReceipt } from '../src/receipts.mjs';
import {
  closeAccount,
  dealTeamPosition,
  distributeDealReceipts,
  position,
  recordEconomicPayment,
  recordRights,
  saveTeamTransfer,
  statement,
  undoTeamTransfer,
} from '../src/settlement.mjs';
import { economicCommand } from '../src/settlement-commands.mjs';
import { agreedQuote, payAgreed, reviseSection } from '../src/r1-agreement.mjs';
import { financeIndex, financeShow } from '../src/r1-finance.mjs';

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

const showInput = (overrides) => ({
  ...blankShow(),
  title: 'Show Ensaio',
  date: '2026-12-20',
  time: '23:00',
  duration: '60',
  city: 'São Paulo',
  pricingMode: 'fee',
  fee: '5000,00',
  ...overrides,
});

// =========================================================================
// PF-I08 · Upgrade histórico não retroage perfil posterior nem infere pagador de recebedor
// =========================================================================
test('PF-I08 · upgradeHo05State usa somente perfil contemporâneo à confirmação e nunca infere pagador do recebedor', () => withHo05((fresh) => {
  const legacy = structuredClone(fresh);
  delete legacy.ho05SchemaVersion;
  // Perfil inicial de Jhow em 2026-01-01 sem defaults econômicos (como na PF-ordinary)
  legacy.artistProfiles.Jhow = [{
    minimum: 120000,
    duration: 60,
    production: 'internal',
    defaultProducer: 'ph',
    finance: 'internal',
    by: 'admin',
    at: '2026-01-01T12:00:00Z',
    version: 1,
  }];
  // Show confirmado em 2026-11-01 com evidência de sinal indicando conta Nine Shows (recebedor)
  const d = addDeal(legacy, 'samyr', {
    owner: 'samyr',
    terms: 'Venda antiga sem taxas registradas',
    clientId: legacy.clients[0].id,
    priceMode: 'individual',
    total: '2000,00',
    installments: [],
    shows: [showInput({ id: 'i08-old', artist: 'Jhow', title: 'Jhow Histórico', date: '2026-11-15', fee: '2000,00' })],
  });
  const ev = addEvidence(legacy, d, 'samyr', {
    type: 'signal',
    scope: ['i08-old'],
    amount: '1000,00',
    paidAt: '2026-11-01',
  });
  ev.at = '2026-11-01T10:00:00Z';
  ev.receiptOrigin = { book: 'internal', holder: 'nine-organization' };
  delete d.shows[0].confirmedEconomicSnapshot;

  // Usuário editou o perfil do Jhow DEPOIS da confirmação (em 2026-12-01) colocando Fee 20% e payer Nine
  legacy.artistProfiles.Jhow.push({
    ...legacy.artistProfiles.Jhow[0],
    defaultFee: '20',
    defaultCommission: '10',
    defaultHolder: 'nine-organization',
    defaultPayer: 'nine-organization',
    by: 'admin',
    at: '2026-12-01T10:00:00Z',
    version: 2,
  });

  const { state: upgraded, upgraded: didUpgrade } = upgradeHo05State(legacy);
  assert.equal(didUpgrade, true);
  assert.equal(upgraded.ho05SchemaVersion, HO05_SCHEMA_VERSION);
  const snap = findShow(upgraded, 'i08-old').show.confirmedEconomicSnapshot;
  assert.ok(snap);
  // NÃO deve ter puxado Fee 20% nem payer da versão v2 posterior (2026-12-01)!
  assert.equal(snap.fee.units, null, 'Taxa posterior não pode retroagir para Show antigo');
  assert.equal(snap.payer, null, 'Pagador nunca deve ser inferido a partir de quem recebeu o sinal');
  assert.equal(snap.holder, 'nine-organization', 'Titular explícito da evidência contemporânea pode ser preservado');
  assert.equal(snap.agreed, false);
  assert.equal(snap.legacyGap, true);
}));

// =========================================================================
// PF-I10 · changeScopes alinha snapshot congelado sem transferir fatos e protege Show fechado
// =========================================================================
test('PF-I10 · changeScopes atualiza escopo em Show com confirmedEconomicSnapshot e bloqueia alteração em Show fechado', () => withHo05((state) => {
  const d = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '2000,00',
    installments: [],
    shows: [showInput({ id: 'i10-s1', artist: 'Jhow', title: 'Jhow Escopo', date: '2026-12-12', fee: '2000,00' })],
  });
  addEvidence(state, d, 'samyr', { type: 'signal', scope: ['i10-s1'], amount: '1000,00', paidAt: '2026-12-01' });
  const show = d.shows[0];
  assert.ok(show.confirmedEconomicSnapshot);
  assert.equal(show.economicTerms?.length ?? 0, 0);
  assert.equal(termsOf(show, state, d).scope, 'internal');

  // Mudança autorizada de responsabilidade: internal -> external
  acknowledgeImpact(token => changeScopes(state, 'i10-s1', 'admin', { assignment: 'external', finance: 'external' }, token));
  assert.equal(termsOf(show, state, d).scope, 'external', 'termsOf deve refletir imediatamente o novo escopo');
  assert.equal(termsOf(show, state, d).holder, null, 'Escopo externo não mantém holder Nine');

  // Reverter para internal preserva fatos e exige revisão explícita (agreed: false)
  acknowledgeImpact(token => changeScopes(state, 'i10-s1', 'admin', { assignment: 'ph', finance: 'internal' }, token));
  assert.equal(termsOf(show, state, d).scope, 'internal');
  assert.equal(termsOf(show, state, d).agreed, false);

  // Show fechado não aceita mudança silenciosa de responsabilidade
  const closedShow = findShow(state, 'ho05-aimi-noite').show;
  closedShow.closures = [{ version: 1, at: '2026-12-09T12:00:00Z', by: 'bruno' }];
  assert.throws(
    () => changeScopes(state, 'ho05-aimi-noite', 'admin', { assignment: 'external', finance: 'external' }),
    /revisão do fechamento/i,
  );
}));

// =========================================================================
// PF-I11 · Repasses entre equipes (Cenários A, B, C, parcial, escopo restrito, revisão e permissões)
// =========================================================================
test('PF-I11 Cenário A · Pacote global R$ 20k (externa recebe 5k+15k -> define Jhow 5k/Alexia 15k -> repasse 5k -> fecha Jhow sem duplicar comercial)', () => withHo05((state) => {
  // 1) Venda global R$ 20.000 sem discriminação individual nem parcelas (ordem exata do teste humano H15)
  const deal = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: 'Réveillon Central SP',
    clientId: state.clients[0].id,
    priceMode: 'package',
    packageMode: 'global',
    total: '20000,00',
    installments: [],
    shows: [
      showInput({ id: 'h15-jhow', artist: 'Jhow', title: 'Réveillon Central SP', pricingMode: 'global', fee: '', price: '' }),
      showInput({ id: 'h15-alexia', artist: 'DJ Alexia', title: 'Réveillon Central SP', pricingMode: 'global', fee: '', price: '' }),
    ],
  });
  const ev = addEvidence(state, deal, 'samyr', {
    type: 'signal',
    scope: ['h15-jhow', 'h15-alexia'],
    amount: '5000,00',
    paidAt: '2026-12-01',
  });

  // 2) Recebimentos ANTES de definir valores individuais: 5.000 externo + 15.000 externo = 20.000
  reviewSignal(state, 'h15-jhow', 'bruno', {
    signalId: ev.id,
    status: 'confirmed',
    book: 'external',
    autoAttribute: true,
  });
  saveReceipt(state, 'h15-jhow', 'bruno', {
    requestId: 'h15-dep-2',
    amount: '15000,00',
    date: '2026-12-05',
    book: 'external',
    autoAttribute: true,
  });
  assert.equal(accountReceipts(deal, deal.shows[0], state).received, 2000000n);

  // 3) Definir preços individuais via economicCommand('prices') -> aproveita depósitos automaticamente!
  const fdPrices = new FormData();
  fdPrices.set('target', 'h15-jhow');
  fdPrices.set('value-h15-jhow', '5000,00');
  fdPrices.set('value-h15-alexia', '15000,00');
  fdPrices.set('reason', 'Valores pactuados');
  economicCommand(state, 'bruno', 'prices', fdPrices);

  // Confirmar composição "Tudo é cachê" (R$ 5.000) em 1 ação
  const fdFee = new FormData();
  fdFee.set('target', 'h15-jhow');
  economicCommand(state, 'bruno', 'composition-all-fee', fdFee);

  // Custos de ensaio: R$ 1.073,29 (300+300+300+68,92+71,37+33)
  for (const [idx, [desc, val, recId]] of [
    ['Produção', '300,00', 'ho05-ph'],
    ['Foto/Vídeo', '300,00', 'ho05-lourenco'],
    ['Apoio', '300,00', 'ho05-pizza'],
    ['Combustível', '68,92', 'ho05-forn-van'],
    ['Pedágio', '71,37', 'ho05-forn-luz'],
    ['Alimentação', '33,00', 'ho05-ph'],
  ].entries()) {
    saveEntry(state, 'h15-jhow', 'bruno', 'financeiro', {
      kind: 'expense',
      requestId: 'h15-cost-' + idx,
      description: desc,
      amount: val,
      receiverId: recId,
    });
    const entry = state.production['h15-jhow'].entries.at(-1);
    savePayment(state, 'h15-jhow', 'bruno', {
      entryId: entry.id,
      requestId: 'h15-cpay-' + idx,
      amount: val,
      date: '2026-12-06',
      recipient: person(state, recId).name,
      destination: person(state, recId).destination,
      destinationType: 'pix',
    });
  }

  // Antes do repasse: contratante quitado (20k), Nine tem 5k a receber da equipe externa,
  // Fee próprio ainda indisponível (0n) e fechamento legitimamente bloqueado
  const tpBefore = dealTeamPosition(state, deal);
  assert.equal(tpBefore.externalHeldTotal, 500000n);
  assert.equal(tpBefore.pendingInbound, 500000n);
  const posBefore = position(state, 'h15-jhow');
  assert.equal(posBefore.result, 292671n, 'Carreira exata: 5000 - 1073,29 - 500 - 500 = 2.926,71');
  assert.equal(posBefore.rows.find((r) => r.ownFee).quote, null, 'Fee próprio bloqueado antes da chegada do repasse');
  assert.throws(() => closeAccount(state, 'h15-jhow', 'bruno'), /Repasse pendente da equipe externa/i);

  // Permissão: vendedor/produtor não podem registrar repasse
  assert.throws(() => saveTeamTransfer(state, 'h15-jhow', 'samyr', { direction: 'external_to_internal', amount: '5000,00', date: '2026-12-07' }));
  assert.throws(() => saveTeamTransfer(state, 'h15-jhow', 'ph', { direction: 'external_to_internal', amount: '5000,00', date: '2026-12-07' }));

  // Repasse parcial R$ 2.000 + retry idempotente + complemento R$ 3.000
  saveTeamTransfer(state, 'h15-jhow', 'bruno', {
    requestId: 'rep-1',
    direction: 'external_to_internal',
    amount: '2000,00',
    date: '2026-12-07',
  });
  saveTeamTransfer(state, 'h15-jhow', 'bruno', {
    requestId: 'rep-1',
    direction: 'external_to_internal',
    amount: '2000,00',
    date: '2026-12-07',
  });
  assert.equal(deal.teamTransfers.length, 1, 'Retry com mesmo requestId é idempotente');
  assert.equal(dealTeamPosition(state, deal).pendingInbound, 300000n);
  // Tentar exceder o saldo pendente de 3.000 falha
  assert.throws(
    () => saveTeamTransfer(state, 'h15-jhow', 'bruno', { direction: 'external_to_internal', amount: '3500,00', date: '2026-12-08' }),
    /excede o saldo pendente/i,
  );
  saveTeamTransfer(state, 'h15-jhow', 'bruno', {
    requestId: 'rep-2',
    direction: 'external_to_internal',
    amount: '3000,00',
    date: '2026-12-08',
  });

  // Total comercial recebido PERMANECE R$ 20.000,00 (nunca R$ 25.000,00!)
  assert.equal(accountReceipts(deal, deal.shows[0], state).received, 2000000n);
  assert.equal(dealTeamPosition(state, deal).pendingInbound, 0n);

  // Agora Fee, Comissão e Carreira estão aptos! Verificar centavos da carreira: 1463,36 + 1170,68 + 292,67 = 2926,71
  const posReady = position(state, 'h15-jhow');
  const shareMap = Object.fromEntries(posReady.rows.filter((r) => r.kind === 'share').map((r) => [r.personId, BigInt(r.forecast.amount)]));
  assert.equal(shareMap['ho05-nine-music'], 146336n);
  assert.equal(shareMap['ho05-jhow'], 117068n);
  assert.equal(shareMap['ho05-gp-zl'], 29267n);
  assert.equal(shareMap['ho05-nine-music'] + shareMap['ho05-jhow'] + shareMap['ho05-gp-zl'], 292671n);

  for (const row of posReady.rows) {
    const fresh = position(state, 'h15-jhow').rows.find((r) => r.line === row.line);
    const q = agreedQuote(position(state, 'h15-jhow'), fresh);
    assert.ok(q, 'Linha ' + row.line + ' deve estar apta à baixa direta após repasse');
    payAgreed(state, 'h15-jhow', 'bruno', { line: row.line, quote: q, date: '2026-12-08', requestId: 'pay-' + row.line });
  }

  // Fechamento + demonstrativo PDF de Jhow com exatos R$ 5.000,00
  const snap = closeAccount(state, 'h15-jhow', 'bruno');
  assert.equal(snap.received, '500000');
  assert.equal(snap.gross, 500000);
  const doc = statement(state, 'h15-jhow', 'bruno', 1);
  assert.equal(doc.received, '500000');

  // Estornar repasse após fechamento dispara financialReview automaticamente (integridade auditada)
  undoTeamTransfer(state, 'h15-jhow', 'bruno', {
    transferId: deal.teamTransfers[1].id,
    onlyWrongRecord: true,
    reason: 'Comprovante cancelado no teste',
  });
  assert.equal(deal.shows[0].financialReview?.version, 1);
}));

test('PF-I11 Cenário B e C + escopo restrito · Nine recebe 20k (repasse 15k sem inflar Jhow, D05.5 visível), separado sem etapa extra e sinal restrito', () => withHo05((state) => {
  // Cenário B: Nine recebe todos os R$ 20.000 (Jhow 5k / Alexia 15k)
  const dB = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '20000,00',
    installments: [],
    shows: [
      showInput({ id: 'b-jhow', artist: 'Jhow', title: 'Inverso B', fee: '5000,00' }),
      showInput({ id: 'b-alexia', artist: 'DJ Alexia', title: 'Inverso B', fee: '15000,00' }),
    ],
  });
  addEvidence(state, dB, 'samyr', { type: 'contract', scope: ['b-jhow', 'b-alexia'], signed: true, file: 'ctr.pdf' });
  saveReceipt(state, 'b-jhow', 'bruno', {
    requestId: 'b-r1',
    amount: '20000,00',
    date: '2026-12-05',
    book: 'internal',
    holder: 'nine-organization',
    autoAttribute: true,
  });

  const tpB = dealTeamPosition(state, dB);
  assert.equal(tpB.nineTransitTotal, 1500000n);
  assert.equal(tpB.pendingOutbound, 1500000n);
  // Receita do Jhow permanece R$ 5.000 (nunca 20.000) e carreira = 4.000 (5k - 500 - 500)
  const posB = position(state, 'b-jhow');
  assert.equal(posB.received, 500000n);
  assert.equal(posB.result, 400000n);
  for (const row of posB.rows) {
    const cur = position(state, 'b-jhow');
    const fr = cur.rows.find((r) => r.line === row.line);
    payAgreed(state, 'b-jhow', 'bruno', { line: row.line, quote: agreedQuote(cur, fr), date: '2026-12-06', requestId: 'bp-' + row.line });
  }
  closeAccount(state, 'b-jhow', 'bruno');
  // D05.5: mesmo após fechamento individual de Jhow, pendência de repasse de 15k do acordo continua visível!
  const htmlClosedWithPending = financeShow(state, { role: 'bruno', financeTab: 'receipts' }, dB.shows[0]);
  assert.match(htmlClosedWithPending, /data-deal-outbound-notice/);
  assert.match(htmlClosedWithPending, /15\.000,00/);

  // Registrar repasse realizado à equipe externa (10k + 5k) sem reabrir Jhow fechado nem criar custo!
  saveTeamTransfer(state, 'b-jhow', 'bruno', { requestId: 'out-1', direction: 'internal_to_external', amount: '10000,00', date: '2026-12-07' });
  saveTeamTransfer(state, 'b-jhow', 'bruno', { requestId: 'out-2', direction: 'internal_to_external', amount: '5000,00', date: '2026-12-08' });
  assert.equal(dealTeamPosition(state, dB).pendingOutbound, 0n);
  assert.equal(dB.shows[0].financialReview ?? null, null, 'Repasse de terceiros não altera fechamento próprio de Jhow');
  assert.equal(accountReceipts(dB, dB.shows[0], state).received, 2000000n);

  // Cenário C: cada equipe recebe diretamente sua parte (5k Nine + 15k Externa) -> ZERO card de repasse
  const dC = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '20000,00',
    installments: [],
    shows: [
      showInput({ id: 'c-jhow', artist: 'Jhow', title: 'Separado C', fee: '5000,00' }),
      showInput({ id: 'c-alexia', artist: 'DJ Alexia', title: 'Separado C', fee: '15000,00' }),
    ],
  });
  addEvidence(state, dC, 'samyr', { type: 'contract', scope: ['c-jhow', 'c-alexia'], signed: true, file: 'ctr.pdf' });
  saveReceipt(state, 'c-jhow', 'bruno', { requestId: 'c-r1', amount: '5000,00', date: '2026-12-05', book: 'internal', holder: 'nine-organization', autoAttribute: true });
  saveReceipt(state, 'c-jhow', 'bruno', { requestId: 'c-r2', amount: '15000,00', date: '2026-12-05', book: 'external', autoAttribute: true });
  assert.equal(dealTeamPosition(state, dC).pendingInbound, 0n);
  assert.equal(dealTeamPosition(state, dC).pendingOutbound, 0n);
  assert.doesNotMatch(financeShow(state, { role: 'bruno', financeTab: 'receipts' }, dC.shows[0]), /data-team-transfers/);

  // Escopo de sinal restrito apenas à Alexia não cria repasse devido ao Jhow
  const dRest = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '20000,00',
    installments: [],
    shows: [
      showInput({ id: 'r-jhow', artist: 'Jhow', title: 'Escopo Restrito', fee: '5000,00' }),
      showInput({ id: 'r-alexia', artist: 'DJ Alexia', title: 'Escopo Restrito', fee: '15000,00' }),
    ],
  });
  const evRest = addEvidence(state, dRest, 'samyr', { type: 'signal', scope: ['r-alexia'], amount: '5000,00', paidAt: '2026-12-01' });
  addEvidence(state, dRest, 'samyr', { type: 'contract', scope: ['r-jhow'], signed: true, file: 'jhow.pdf' });
  reviewSignal(state, 'r-alexia', 'bruno', { signalId: evRest.id, status: 'confirmed', book: 'external', autoAttribute: true });
  assert.equal(dealTeamPosition(state, dRest).externalHeldByShow.get('r-jhow'), 0n);
  assert.equal(dealTeamPosition(state, dRest).pendingInbound, 0n);
}));

// =========================================================================
// PF-I12 & PF-I13 · Pix contextual (salvar sem pagar / salvar+pagar / outro meio) e subtotais Financeiro
// =========================================================================
test('PF-I12 & PF-I13 · Cadastrar Pix visível sem submenu, salvar não baixa pagamento, reuso sem duplicar pessoa e subtotais legítimos em financeIndex', () => withHo05((state) => {
  // Remover Pix do vendedor Peterson e de um beneficiário para testar todos os tipos
  state.receivers['ho05-peterson'].destination = '';
  const peopleCountBefore = peopleCatalog(state).length;

  const petersonClient = state.clients.find((c) => c.owner === 'peterson') ?? state.clients[0];
  const deal = addDeal(state, 'peterson', {
    owner: 'peterson',
    terms: '',
    clientId: petersonClient.id,
    priceMode: 'individual',
    total: '2500,00',
    installments: [],
    shows: [showInput({ id: 'i12-aimi', artist: 'DJ Aimi', title: 'Prêmio Multishow', fee: '2500,00' })],
  });
  addEvidence(state, deal, 'peterson', { type: 'signal', scope: ['i12-aimi'], amount: '2500,00', paidAt: '2026-12-01' });
  reviewSignal(state, 'i12-aimi', 'bruno', {
    signalId: deal.evidence[0].id,
    status: 'confirmed',
    book: 'internal',
    holder: 'nine-organization',
  });

  // 1) Mesa de pagamentos mostra botão visível "Cadastrar Pix" para Peterson
  const htmlBefore = financeShow(state, { role: 'bruno', financeTab: 'payments' }, deal.shows[0]);
  assert.match(htmlBefore, /data-command="quick-pix"[^>]*data-item="commission:ho05-peterson"[^>]*>Cadastrar Pix</);

  // 2) Salvar Pix (intent = save-only) salva no cadastro sem duplicar pessoa e NÃO cria pagamento!
  const fdOnly = new FormData();
  fdOnly.set('target', 'i12-aimi');
  fdOnly.set('item', 'commission:ho05-peterson');
  fdOnly.set('destinationType', 'pix');
  fdOnly.set('destination', 'PETERSON-PIX-NOVO');
  fdOnly.set('intent', 'save-only');
  economicCommand(state, 'bruno', 'quick-pix', fdOnly);
  assert.equal(person(state, 'ho05-peterson').destination, 'PETERSON-PIX-NOVO');
  assert.equal(peopleCatalog(state).length, peopleCountBefore, 'Não pode duplicar cadastro de pessoa');
  assert.equal(deal.shows[0].economicPayments?.length ?? 0, 0, 'Salvar Pix sozinho NÃO pode registrar pagamento');

  // Após cadastrar Pix, botão Marcar pago aparece diretamente
  const htmlAfter = financeShow(state, { role: 'bruno', financeTab: 'payments' }, deal.shows[0]);
  assert.match(htmlAfter, /PETERSON-PIX-NOVO/);
  assert.match(htmlAfter, /data-action="p03-paid"[^>]*data-id="commission:ho05-peterson"/);

  // 3) Testar pagamento por outro meio sem Pix (ex.: custo sem Pix cadastrado)
  state.receivers['ho05-guilherme'].destination = '';
  saveEntry(state, 'i12-aimi', 'bruno', 'financeiro', {
    kind: 'expense',
    requestId: 'i12-cash-cost',
    description: 'Despesa em dinheiro',
    amount: '100,00',
    receiverId: 'ho05-guilherme',
  });
  const cashEntry = state.production['i12-aimi'].entries.at(-1);
  assert.match(
    financeShow(state, { role: 'bruno', financeTab: 'payments' }, deal.shows[0]),
    new RegExp('data-command="quick-pix"[^>]*data-item="cost:' + cashEntry.id + '"[^>]*>Cadastrar Pix<'),
  );
  // Pagar em dinheiro sem cadastrar Pix continua totalmente permitido
  savePayment(state, 'i12-aimi', 'bruno', {
    entryId: cashEntry.id,
    requestId: 'i12-cash-pay',
    amount: '100,00',
    date: '2026-12-05',
    recipient: 'Guilherme Duarte',
    destination: '',
    destinationType: 'other',
  });
  assert.equal(person(state, 'ho05-guilherme').destination, '', 'Pagamento por outro meio não inventa Pix');

  // 4) PF-I13: financeIndex exibe subtotais legítimos em vez de colapsar tudo para "A definir"
  const idxHtml = financeIndex(state, { role: 'bruno', operationQuery: '', financeMode: '' });
  assert.match(idxHtml, /Subtotal de \d+ Shows · \d+ sem valor individual/);
  assert.doesNotMatch(idxHtml, /Valor contratado<\/small><strong>A definir/);
}));
