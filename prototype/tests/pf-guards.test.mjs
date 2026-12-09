import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  configureEnvironment,
  findShow,
  blankShow,
} from '../src/domain.mjs';
import {
  ho05Seed,
  HO05_ARTISTS,
  HO05_ROLES,
  HO05_SCHEMA_VERSION,
  upgradeHo05State,
} from '../src/ho05-demo.mjs';
import {
  accountReceipts,
  confirmReceiptOriginsBatch,
  markReceived,
  receiptKey,
  saveReceipt,
  saveSplitReceipt,
  reviewSignal,
} from '../src/receipts.mjs';
import {
  distributeDealReceipts,
  receiptPosition,
  suggestReceiptDistribution,
} from '../src/settlement.mjs';
import { termsOf, saveVersion } from '../src/economics.mjs';
import { saveProfile } from '../src/artist-profile.mjs';
import { financeShow } from '../src/r1-finance.mjs';
import { artistIndex, minimumNoticeHtml } from '../src/r1-artists.mjs';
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

const showInput = (overrides) => ({
  ...blankShow(),
  title: 'Show Ensaio',
  date: '2026-10-15',
  time: '23:00',
  duration: '60',
  city: 'São Paulo',
  pricingMode: 'fee',
  fee: '2000,00',
  ...overrides,
});

// =========================================================================
// PF-I04 · Upgrade seguro e idempotente de armazenamento preservado HO05
// =========================================================================
test('PF-I04 · upgradeHo05State migra estado legado (PF-ordinary e PF-integrated) sem sobrescrever escolhas explícitas ou retroagir taxas em shows anteriores', () => withHo05((fresh) => {
  // Simular armazenamento real da versão PF-ordinary (0d30cef):
  // - Sem ho05SchemaVersion
  // - Perfis internos sem defaultHolder/defaultPayer/defaultFee/defaultCommission
  // - Um perfil interno com escolha explícita defaultFee = '0' (isento) que NÃO pode ser sobrescrita
  // - Um Show já confirmado anteriormente SEM economicTerms (não deve herdar 10% retroativamente)
  const legacy = structuredClone(fresh);
  delete legacy.ho05SchemaVersion;
  delete legacy.artistProfiles['DJ Aimi'][0].defaultHolder;
  delete legacy.artistProfiles['DJ Aimi'][0].defaultPayer;
  delete legacy.artistProfiles['DJ Aimi'][0].defaultFee;
  delete legacy.artistProfiles['DJ Aimi'][0].defaultCommission;
  delete legacy.artistProfiles.Jhow[0].defaultHolder;
  delete legacy.artistProfiles.Jhow[0].defaultPayer;
  delete legacy.artistProfiles.Jhow[0].defaultFee;
  delete legacy.artistProfiles.Jhow[0].defaultCommission;
  // Escolha explícita do operador em DJ Keevin: Fee 0% (isento) e comissão 5%
  legacy.artistProfiles['DJ Keevin'][0].defaultFee = '0';
  legacy.artistProfiles['DJ Keevin'][0].defaultCommission = '5';
  delete legacy.artistProfiles['DJ Keevin'][0].defaultHolder;

  // Show legado confirmado antes do upgrade (sem economicTerms nem snapshot)
  const legacyDeal = addDeal(legacy, 'samyr', {
    owner: 'samyr',
    terms: 'Show criado na PF-ordinary',
    clientId: legacy.clients[0].id,
    priceMode: 'individual',
    total: '2000,00',
    installments: [{ id: 'leg-p1', source: 'amount', amount: '2000,00', date: '2026-08-01' }],
    shows: [showInput({ id: 'leg-jhow', artist: 'Jhow', title: 'Show Legado Jhow', date: '2026-08-10', fee: '2000,00' })],
  });
  addEvidence(legacy, legacyDeal, 'samyr', {
    type: 'signal',
    scope: ['leg-jhow'],
    amount: '1000,00',
    paidAt: '2026-07-20',
  });
  // Remover snapshot para simular exatamente o estado gravado antes da PF-I03/I04
  delete legacyDeal.shows[0].confirmedEconomicSnapshot;

  const first = upgradeHo05State(legacy);
  assert.equal(first.upgraded, true);
  assert.equal(first.state.ho05SchemaVersion, HO05_SCHEMA_VERSION);

  // Defaults legítimos recuperados nos perfis sem sobrescrever escolhas explícitas
  assert.equal(first.state.artistProfiles['DJ Aimi'].at(-1).defaultHolder, 'nine-organization');
  assert.equal(first.state.artistProfiles['DJ Aimi'].at(-1).defaultFee, '10');
  assert.equal(first.state.artistProfiles.Jhow.at(-1).defaultHolder, 'nine-organization');
  assert.equal(first.state.artistProfiles.Jhow.at(-1).defaultFee, '10');
  // Escolha explícita '0' e '5' em DJ Keevin PRESERVADA
  assert.equal(first.state.artistProfiles['DJ Keevin'].at(-1).defaultFee, '0');
  assert.equal(first.state.artistProfiles['DJ Keevin'].at(-1).defaultCommission, '5');
  assert.equal(first.state.artistProfiles['DJ Keevin'].at(-1).defaultHolder, 'nine-organization');
  // DJ Alexia (externa) NÃO ganha defaults Nine
  assert.equal(first.state.artistProfiles['DJ Alexia'].at(-1).defaultFee, undefined);
  assert.equal(first.state.artistProfiles['DJ Alexia'].at(-1).defaultHolder, undefined);

  // Show legado confirmado antes do upgrade recebeu snapshot contemporâneo SEM retroagir 10% inventado
  const legShow = findShow(first.state, 'leg-jhow').show;
  assert.ok(legShow.confirmedEconomicSnapshot);
  assert.equal(legShow.confirmedEconomicSnapshot.fee.units, null);
  assert.equal(legShow.confirmedEconomicSnapshot.commission.units, null);

  // Idempotência: 2ª chamada não altera nada
  const second = upgradeHo05State(first.state);
  assert.equal(second.upgraded, false);
  assert.deepEqual(second.state, first.state);
}));

test('PF-I04 · edição técnica (r1Seed) permanece isolada do upgrade HO05', () => {
  const tech = r1Seed();
  assert.equal(tech.ho05SchemaVersion, undefined);
});

// =========================================================================
// PF-I03 · Condições congeladas na confirmação (mudança posterior não retroage)
// =========================================================================
test('PF-I03 · confirmação congela snapshot econômico; alterar taxas ou carreira depois não modifica Show anterior e novos Shows herdam vigente', () => withHo05((state) => {
  // Show 1 confirmado com defaults vigentes (10% Fee / 10% Comissão / carreira v1 40-50-10)
  const d1 = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '2000,00',
    installments: [{ id: 'i03-p1', source: 'amount', amount: '2000,00', date: '2026-09-01' }],
    shows: [showInput({ id: 'i03-s1', artist: 'Jhow', title: 'Jhow Antes da Mudança', date: '2026-09-10', fee: '2000,00' })],
  });
  addEvidence(state, d1, 'samyr', { type: 'signal', scope: ['i03-s1'], amount: '1000,00', paidAt: '2026-09-01' });
  const s1 = d1.shows[0];
  assert.ok(s1.confirmedEconomicSnapshot, 'Snapshot congelado na confirmação');
  assert.equal(termsOf(s1, state, d1).fee.units, 100000);
  assert.equal(termsOf(s1, state, d1).commission.units, 100000);
  const v1Id = termsOf(s1, state, d1).versionId;

  // Alterar default do artista Jhow (Fee 10% -> 20%, Comissão 10% -> 15%) e criar carreira v2 vigente em 2026-09-05
  saveProfile(state, 'Jhow', 'admin', 'responsibility', {
    production: 'internal',
    defaultProducer: 'ph',
    finance: 'internal',
    defaultHolder: 'nine-organization',
    defaultPayer: 'nine-organization',
    defaultFee: '20',
    defaultCommission: '15',
  });
  saveVersion(state, 'Jhow', 'admin', {
    effective: '2026-09-05',
    artistPayee: 'ho05-jhow',
    shares: [
      { personId: 'ho05-jhow', percent: '50' },
      { personId: 'ho05-nine-music', percent: '50' },
    ],
  });

  // Show 1 PERMANECE intacto (10% / 10% / versão v1)
  const t1After = termsOf(s1, state, d1);
  assert.equal(t1After.fee.units, 100000);
  assert.equal(t1After.commission.units, 100000);
  assert.equal(t1After.versionId, v1Id);

  // Show 2 confirmado depois da mudança herda 20% / 15% e a nova versão v2
  const d2 = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '2000,00',
    installments: [{ id: 'i03-p2', source: 'amount', amount: '2000,00', date: '2026-09-15' }],
    shows: [showInput({ id: 'i03-s2', artist: 'Jhow', title: 'Jhow Depois da Mudança', date: '2026-09-20', fee: '2000,00' })],
  });
  addEvidence(state, d2, 'samyr', { type: 'signal', scope: ['i03-s2'], amount: '1000,00', paidAt: '2026-09-12' });
  const s2 = d2.shows[0];
  const t2 = termsOf(s2, state, d2);
  assert.equal(t2.fee.units, 200000);
  assert.equal(t2.commission.units, 150000);
  assert.notEqual(t2.versionId, v1Id);
}));

// =========================================================================
// PF-I01 · Sinal maior que a 1ª parcela abate excedente e trava saldo ordinário
// =========================================================================
test('PF-I01 · sinal R$ 700 em plano 500 + 1.000 abate 200 da 2ª parcela, impede baixa ordinária de 1.000 e preserva excedente explícito', () => withHo05((state) => {
  const deal = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '1500,00',
    installments: [
      { id: 'i01-p1', source: 'amount', amount: '500,00', date: '2026-10-01' },
      { id: 'i01-p2', source: 'amount', amount: '1000,00', date: '2026-10-10' },
    ],
    shows: [showInput({ id: 'i01-s1', artist: 'Jhow', title: 'Jhow Overflow', date: '2026-10-15', fee: '1500,00' })],
  });
  const ev = addEvidence(state, deal, 'samyr', {
    type: 'signal',
    scope: ['i01-s1'],
    amount: '700,00',
    paidAt: '2026-10-01',
  });
  reviewSignal(state, 'i01-s1', 'bruno', {
    signalId: ev.id,
    status: 'confirmed',
    book: 'internal',
    holder: 'nine-organization',
    installmentId: 'i01-p1',
  });

  const acc = accountReceipts(deal, deal.shows[0], state);
  assert.equal(acc.received, 70000n);
  assert.equal(acc.remaining, 80000n);
  assert.equal(acc.installments[0].remaining, 0n);
  assert.equal(acc.installments[0].payable, 0n);
  assert.equal(acc.installments[1].remaining, 80000n, 'Excedente de R$ 200 do sinal abate a 2ª parcela');
  assert.equal(acc.installments[1].payable, 80000n, 'Baixa ordinária respeita teto de R$ 800');

  // Baixa ordinária registra exatamente R$ 800,00 (nunca R$ 1.000,00)
  markReceived(state, 'i01-s1', 'bruno', {
    installmentId: 'i01-p2',
    quote: acc.installments[1].quote,
    date: '2026-10-10',
    book: 'internal',
    holder: 'nine-organization',
    requestId: 'i01-m2',
  });
  const after = accountReceipts(deal, deal.shows[0], state);
  assert.equal(after.received, 150000n);
  assert.equal(after.remaining, 0n);

  // Nova tentativa ordinária bloqueada (parcela já quitada / quote inexistente)
  assert.throws(
    () => markReceived(state, 'i01-s1', 'bruno', {
      installmentId: 'i01-p2',
      quote: acc.installments[1].quote,
      date: '2026-10-10',
      requestId: 'i01-m3',
    }),
    /Confira o saldo da parcela/i,
  );

  // Excedente real explícito via Outro depósito continua permitido
  saveReceipt(state, 'i01-s1', 'bruno', {
    requestId: 'i01-excess',
    amount: '50,00',
    date: '2026-10-12',
    book: 'internal',
    holder: 'nine-organization',
  });
  const withExcess = accountReceipts(deal, deal.shows[0], state);
  assert.equal(withExcess.received, 155000n);
  assert.equal(withExcess.remaining, -5000n);
}));

// =========================================================================
// PF-I02 · Distribuição não-destrutiva e atômica preserva atribuições parciais
// =========================================================================
test('PF-I02 · suggestReceiptDistribution e distributeDealReceipts preservam atribuição parcial 1.000/2.000 de 4.000 e recusam adivinhar saldo ambíguo', () => withHo05((state) => {
  const deal = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '13000,00',
    installments: [
      { id: 'i02-p1', source: 'amount', amount: '4000,00', date: '2026-11-01' },
      { id: 'i02-p2', source: 'amount', amount: '9000,00', date: '2026-11-10' },
    ],
    shows: [
      showInput({ id: 'i02-aimi', artist: 'DJ Aimi', title: 'Pacote Aimi', date: '2026-11-15', fee: '5000,00' }),
      showInput({ id: 'i02-jhow', artist: 'Jhow', title: 'Pacote Jhow', date: '2026-11-15', fee: '8000,00' }),
    ],
  });
  addEvidence(state, deal, 'samyr', {
    type: 'contract',
    scope: ['i02-aimi', 'i02-jhow'],
    signed: true,
    file: 'contrato-i02.pdf',
  });

  // Depósito de R$ 4.000 parcialmente atribuído pelo operador: 1.000 Aimi / 2.000 Jhow (restam 1.000 em aberto)
  saveReceipt(state, 'i02-aimi', 'bruno', {
    requestId: 'i02-r1',
    amount: '4000,00',
    date: '2026-11-01',
    book: 'internal',
    holder: 'nine-organization',
    installmentId: 'i02-p1',
  });
  const r1 = deal.receipts.at(-1);
  r1.attributions = [
    {
      values: { 'i02-aimi': 100000, 'i02-jhow': 200000 },
      reason: 'Atribuição parcial anterior do operador',
      by: 'bruno',
      at: '2026-11-01T12:00:00Z',
    },
  ];

  // 1. Saldo restante de R$ 1.000 é ambíguo entre 2 artistas Nine -> NÃO adivinha nem sobrescreve!
  const sugAmbig = suggestReceiptDistribution(state, deal, r1);
  assert.equal(sugAmbig['i02-aimi'], 100000);
  assert.equal(sugAmbig['i02-jhow'], 200000);
  assert.throws(() => distributeDealReceipts(state, 'i02-aimi', 'bruno'), /distribua manualmente/i);
  // Atribuição anterior permanece 100% intacta (atomicidade)
  assert.equal(r1.attributions.at(-1).values['i02-aimi'], 100000);
  assert.equal(r1.attributions.at(-1).values['i02-jhow'], 200000);

  // 2. Quando chega o saldo exato de R$ 9.000 (total 13.000 cobre exatamente 5.000 Aimi + 8.000 Jhow),
  //    a distribuição preserva 1.000/2.000 já atribuídos e completa apenas o restante sem sobrescrever!
  saveReceipt(state, 'i02-aimi', 'bruno', {
    requestId: 'i02-r2',
    amount: '9000,00',
    date: '2026-11-10',
    book: 'internal',
    holder: 'nine-organization',
    installmentId: 'i02-p2',
  });
  distributeDealReceipts(state, 'i02-aimi', 'bruno');
  assert.equal(receiptPosition(deal, deal.shows[0], state).received, 500000n);
  assert.equal(receiptPosition(deal, deal.shows[1], state).received, 800000n);
}));

// =========================================================================
// PF-I05 · Recebimento dividido, lote agrupado, no-op sem motivo e rigor de caixa Nine
// =========================================================================
test('PF-I05 · saveSplitReceipt não duplica comercial, confirmReceiptOriginsBatch confirma apenas pendentes e internal sem titular NÃO entra no caixa Nine', () => withHo05((state) => {
  const deal = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '12000,00',
    installments: [
      { id: 'i05-p1', source: 'amount', amount: '3000,00', date: '2026-10-01' },
      { id: 'i05-p2', source: 'amount', amount: '3000,00', date: '2026-10-05' },
      { id: 'i05-p3', source: 'amount', amount: '6000,00', date: '2026-10-10' },
    ],
    shows: [
      showInput({ id: 'i05-aimi', artist: 'DJ Aimi', title: 'Misto Aimi', date: '2026-10-20', fee: '5000,00' }),
      showInput({ id: 'i05-alexia', artist: 'DJ Alexia', title: 'Misto Alexia', date: '2026-10-20', fee: '7000,00' }),
    ],
  });
  const ev = addEvidence(state, deal, 'samyr', {
    type: 'signal',
    scope: ['i05-aimi', 'i05-alexia'],
    amount: '3000,00',
    paidAt: '2026-10-01',
  });

  // Parcela 1: sinal confirmado na Nine (3.000)
  reviewSignal(state, 'i05-aimi', 'bruno', {
    signalId: ev.id,
    status: 'confirmed',
    book: 'internal',
    holder: 'nine-organization',
    installmentId: 'i05-p1',
  });

  // Parcela 2: dividida (2.000 Nine + 1.000 externa) sem duplicar comercial
  saveSplitReceipt(state, 'i05-aimi', 'bruno', {
    requestId: 'i05-split-1',
    installmentId: 'i05-p2',
    amount: '3000,00',
    date: '2026-10-05',
    splitNine: '2000,00',
    splitExternal: '1000,00',
  });

  // Parcela 3: destino desconhecido primeiro (book: 'unknown') -> NÃO contabiliza no caixa Nine!
  saveReceipt(state, 'i05-aimi', 'bruno', {
    requestId: 'i05-r3',
    installmentId: 'i05-p3',
    amount: '6000,00',
    date: '2026-10-10',
    book: 'unknown',
    holder: null,
  });
  const rUnknown = deal.receipts.at(-1);

  const acc = accountReceipts(deal, deal.shows[0], state);
  assert.equal(acc.received, 1200000n, 'Comercial recebido exatamente R$ 12.000,00 sem duplicidade');
  assert.equal(acc.remaining, 0n);

  // Antes de confirmar a parcela 3: Recebido na Nine = 5.000, Externa = 1.000, A confirmar = 6.000
  const htmlPending = financeShow(state, { role: 'bruno', financeTab: 'receipts' }, deal.shows[0]);
  assert.match(htmlPending, /Recebido na Nine:.*5\.000,00/);
  assert.match(htmlPending, /Recebido pela equipe externa:.*1\.000,00/);
  assert.match(htmlPending, /A confirmar:.*6\.000,00/);

  // Testar explicitamente que book='internal' SEM holder NUNCA entra em Recebido na Nine
  rUnknown.book = 'internal';
  rUnknown.holder = null;
  const htmlInternalNoHolder = financeShow(state, { role: 'bruno', financeTab: 'receipts' }, deal.shows[0]);
  assert.match(htmlInternalNoHolder, /Recebido na Nine:.*5\.000,00/, 'Internal sem titular não infla Recebido na Nine');
  assert.match(htmlInternalNoHolder, /A confirmar:.*6\.000,00/);

  // Conferência agrupada confirma apenas o pendente (rUnknown) para equipe externa, sem exigir motivo
  confirmReceiptOriginsBatch(state, 'i05-aimi', 'bruno', {
    receiptIds: [receiptKey(rUnknown)],
    book: 'external',
    holder: null,
  });
  const htmlResolved = financeShow(state, { role: 'bruno', financeTab: 'receipts' }, deal.shows[0]);
  assert.match(htmlResolved, /Recebido na Nine:.*5\.000,00/);
  assert.match(htmlResolved, /Recebido pela equipe externa:.*7\.000,00/);
  assert.doesNotMatch(htmlResolved, /A confirmar:/);

  // Conferência agrupada RECUSA alterar recebimento que já tem destino confirmado
  assert.throws(
    () =>
      confirmReceiptOriginsBatch(state, 'i05-aimi', 'bruno', {
        receiptIds: [receiptKey(rUnknown)],
        book: 'internal',
        holder: 'nine-organization',
      }),
    /somente a recebimentos com destino ainda não confirmado/i,
  );

  // No-op em saveReceipt NÃO exige motivo
  assert.doesNotThrow(() =>
    saveReceipt(state, 'i05-aimi', 'bruno', {
      receiptId: receiptKey(rUnknown),
      amount: '6000,00',
      date: '2026-10-10',
      installmentId: 'i05-p3',
      book: 'external',
      holder: null,
      reason: '',
    }),
  );
}));

// =========================================================================
// PF-I06 & PF-I07 · Fechamento agrupado por causa real, Atribuir preço oculto
// quando já definido e aviso de mínimo junto à negociação
// =========================================================================
test('PF-I06 & PF-I07 · fechamento agrupa pendências em linguagem operacional, Artistas oculta Atribuir preço já definido e aviso de mínimo renderiza na negociação', () => withHo05((state) => {
  // 1. Pacote misto com preços JÁ definidos (Aimi 5.000 / Alexia 7.000 < mínimo 8.000)
  const deal = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '12000,00',
    installments: [{ id: 'i07-p1', source: 'amount', amount: '12000,00', date: '2026-10-01' }],
    shows: [
      showInput({ id: 'i07-aimi', artist: 'DJ Aimi', title: 'Pacote Precificado', date: '2026-10-20', fee: '5000,00' }),
      showInput({ id: 'i07-alexia', artist: 'DJ Alexia', title: 'Pacote Precificado', date: '2026-10-20', fee: '7000,00' }),
    ],
  });
  addEvidence(state, deal, 'samyr', { type: 'contract', scope: ['i07-aimi', 'i07-alexia'], signed: true, file: 'ctr.pdf' });

  // I07: em Artistas -> DJ Aimi, "Pacote Precificado" já tem preços individuais definidos,
  // então NÃO deve exibir botão proeminente "Atribuir preço" para ele (apenas no pacote global "Noite Estação")
  const aimiProfileHtml = artistIndex(state, 'admin', '0');
  const pricedRow = aimiProfileHtml.match(/Pacote Precificado[\s\S]*?<\/div><\/div>/);
  assert.ok(pricedRow, 'Show aparece no perfil do artista');
  assert.doesNotMatch(pricedRow[0], />Atribuir preço</);
  assert.match(pricedRow[0], /Revisar valores do pacote/);
  // Já "Noite Estação" (global sem preços) continua oferecendo "Atribuir preço"
  assert.match(aimiProfileHtml, />Atribuir preço</);

  // I07: aviso de cachê abaixo do mínimo para DJ Alexia (7.000 < 8.000) pronto para renderização na Negociação
  const minHtml = minimumNoticeHtml(state, deal.shows[1], 'admin');
  assert.match(minHtml, /7\.000,00/);
  assert.match(minHtml, /8\.000,00/);
  assert.match(minHtml, /Registrar ciência/);

  // I06: pendências de fechamento agrupadas sem repetir "prévia, direito e fatos" por beneficiário
  saveReceipt(state, 'i07-aimi', 'bruno', {
    requestId: 'i07-r1',
    amount: '5000,00',
    date: '2026-10-01',
    book: 'internal',
    holder: 'nine-organization',
    installmentId: 'i07-p1',
  });
  const finHtml = financeShow(state, { role: 'bruno', financeTab: 'payments' }, deal.shows[0]);
  assert.match(finHtml, /Ainda existem \d+ pagamentos pendentes/);
  assert.doesNotMatch(finHtml, /prévia, direito e fatos/);
}));
