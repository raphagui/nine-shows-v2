import assert from 'node:assert/strict';
import test from 'node:test';
import { ARTISTS, ROLES, configureEnvironment, findShow, percentUnits } from '../src/domain.mjs';
import { seed } from '../src/seed.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import {
  canDeliverProduction, canEditProduction, canOpenProduction, canonicalCreditor, deliver, entryPaymentDetails,
  importTeam, peopleCatalog, person, productionRecord, receiver, saveEntry, savePayment, searchPeople,
} from '../src/production.mjs';
import { categoryOf, classify, economic, saveTerms, termsOf } from '../src/economics.mjs';
import { reviseSection } from '../src/r1-agreement.mjs';
import { position, recordEconomicPayment, recordRights } from '../src/settlement.mjs';
import { minimumComparison, profileOf } from '../src/artist-profile.mjs';
import { HO05_ARTISTS, HO05_ROLES, HO05_STORAGE, ho05Seed } from '../src/ho05-demo.mjs';

test('TPF01 · acesso de Produção (ADMIN, produtor responsável, artista, produtor alheio e externo)', () => {
  const state = seed();
  const aurora = findShow(state, 'aurora').show;
  const serra = findShow(state, 'serra').show;
  assert.equal(canOpenProduction('admin', aurora), true);
  assert.equal(canOpenProduction('lia', aurora), true);
  assert.equal(canOpenProduction('artist', aurora), true);
  assert.equal(canOpenProduction('ivo', aurora), false);
  assert.equal(canEditProduction(state, aurora, 'artist'), false);
  assert.equal(canDeliverProduction(state, aurora, 'lia'), true);
  assert.equal(canDeliverProduction(state, serra, 'admin'), false);
});

test('TPF02 · busca, criação atômica sem órfão, idempotência e fornecedor avulso vs salvo', () => {
  const state = seed();
  const matches = searchPeople(state, 'lia', { includeNine: false });
  assert.ok(matches.ordered.some((p) => p.id === 'lia'));
  assert.equal(searchPeople(state, 'nine', { includeNine: false }).ordered.some((p) => p.id === 'nine-organization'), false);
  assert.equal(searchPeople(state, 'nine', { includeNine: true }).ordered.some((p) => p.id === 'nine-organization'), true);

  const beforeReceivers = Object.keys(state.receivers ?? {}).length;
  // Erro de validação não cria cadastro órfão
  assert.throws(() => saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'team',
    requestId: 'atomic-fail',
    personIdQuery: 'Carlos Órfão',
    createPerson: true,
    amount: '-50',
    costDestination: 'PIX-ORFAO',
  }));
  assert.equal(Object.keys(state.receivers ?? {}).length, beforeReceivers);
  assert.equal(productionRecord(state, 'aurora').entries.length, 0);

  // Salvar com sucesso cria cadastro + vínculo atomicamente e retry com mesmo requestId é idempotente
  const payload = {
    kind: 'team',
    requestId: 'atomic-ok',
    personIdQuery: 'Carla Luz',
    createPerson: true,
    role: 'Iluminação',
    amount: '320,50',
    costDestination: 'PIX-CARLA',
    costDestinationType: 'pix',
  };
  saveEntry(state, 'aurora', 'lia', 'producao', payload);
  saveEntry(state, 'aurora', 'lia', 'producao', payload);
  assert.equal(productionRecord(state, 'aurora').entries.length, 1);
  assert.equal(productionRecord(state, 'aurora').entries[0].id, 'atomic-ok');
  const matchingProfiles = peopleCatalog(state).filter((p) => p.name === 'Carla Luz');
  assert.equal(matchingProfiles.length, 1);
  assert.equal(matchingProfiles[0].destination, 'PIX-CARLA');

  // Despesa avulsa sem cadastro vs salvar fornecedor
  const countBeforeAvulsa = Object.keys(state.receivers ?? {}).length;
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'expense',
    requestId: 'exp-avulsa',
    description: 'Estacionamento',
    amount: '45',
    receiverIdQuery: 'Estacionamento Central',
    costDestination: 'ESTAC-PIX',
    saveReceiver: false,
  });
  assert.equal(Object.keys(state.receivers ?? {}).length, countBeforeAvulsa);

  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'expense',
    requestId: 'exp-saved',
    description: 'Locação de gerador',
    amount: '800',
    receiverIdQuery: 'Geradores Alfa',
    costDestination: 'GERA-PIX',
    saveReceiver: true,
  });
  assert.equal(Object.keys(state.receivers ?? {}).length, countBeforeAvulsa + 1);
  assert.ok(peopleCatalog(state).some((p) => p.name === 'Geradores Alfa' && p.destination === 'GERA-PIX'));
});

test('TPF03 · terceiro recebedor, ajuste pontual vs cadastro, divergência e preservação do histórico pago', () => {
  const state = seed();
  // Terceiro recebedor não altera o Pix do profissional
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'team',
    requestId: 'team-other',
    personId: 'ivo',
    role: 'Técnico',
    amount: '400',
    otherReceiver: true,
    receiverIdQuery: 'Produtora Terceira',
    costDestination: 'PIX-TERCEIRA',
    costDestinationType: 'pix',
  });
  const teamOther = productionRecord(state, 'aurora').entries.find((e) => e.id === 'team-other');
  assert.equal(person(state, 'ivo').destination, 'IVO-TESTE');
  assert.equal(receiver(state, teamOther).name, 'Produtora Terceira');
  assert.equal(receiver(state, teamOther).destination, 'PIX-TERCEIRA');

  // Ajuste pontual (updatePix: false) preserva cadastro e marca divergência
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'team',
    requestId: 'team-pontual',
    personId: 'lia',
    role: 'Produção',
    amount: '500',
    costDestination: 'PIX-PONTUAL-SHOW',
    costDestinationType: 'pix',
    updatePix: false,
  });
  const pontual = productionRecord(state, 'aurora').entries.find((e) => e.id === 'team-pontual');
  assert.equal(person(state, 'lia').destination, 'LIA-TESTE');
  const details = entryPaymentDetails(state, pontual);
  assert.equal(details.divergent, true);
  assert.equal(details.recorded.destination, 'PIX-PONTUAL-SHOW');
  assert.equal(details.current.destination, 'LIA-TESTE');

  // Pagamento parcial registra destino usado (PF-C01a: escolha explícita em item divergente); atualização posterior de cadastro preserva destino pago
  savePayment(state, 'aurora', 'finance', {
    entryId: pontual.id,
    requestId: 'pay-1',
    amount: '200',
    date: '2026-12-02',
    destinationChoice: 'recorded',
    destinationVersion: details.version,
    destination: 'PIX-PONTUAL-SHOW',
  });
  saveEntry(state, 'aurora', 'finance', 'financeiro', {
    kind: 'team',
    id: pontual.id,
    personId: 'lia',
    role: 'Produção',
    amount: '500',
    costDestination: 'PIX-LIA-ATUALIZADO',
    costDestinationType: 'pix',
    updatePix: true,
  });
  assert.equal(person(state, 'lia').destination, 'PIX-LIA-ATUALIZADO');
  assert.equal(productionRecord(state, 'aurora').entries.find((e) => e.id === pontual.id).payments[0].destination, 'PIX-PONTUAL-SHOW');

  // Lançamento sem Pix e sem comprovante é permitido
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'expense',
    requestId: 'exp-nopix',
    description: 'Água camarim',
    amount: '',
  });
  const noPix = productionRecord(state, 'aurora').entries.find((e) => e.id === 'exp-nopix');
  assert.equal(noPix.amount, null);
  assert.ok(!noPix.proof);
});

test('TPF04 · branco vs zero, centavos, preservação de classificação e entrega imutável', () => {
  const state = seed();
  saveEntry(state, 'aurora', 'lia', 'producao', { kind: 'expense', requestId: 'e-blank', description: 'A definir', amount: '' });
  saveEntry(state, 'aurora', 'lia', 'producao', { kind: 'expense', requestId: 'e-zero', description: 'Cortesia', amount: '0' });
  saveEntry(state, 'aurora', 'lia', 'producao', { kind: 'expense', requestId: 'e-exact', description: 'Pedágio', amount: '123,45' });
  const blank = productionRecord(state, 'aurora').entries.find((e) => e.id === 'e-blank');
  const zero = productionRecord(state, 'aurora').entries.find((e) => e.id === 'e-zero');
  const exact = productionRecord(state, 'aurora').entries.find((e) => e.id === 'e-exact');
  assert.equal(blank.amount, null);
  assert.equal(zero.amount, 0);
  assert.equal(exact.amount, 12345);
  // H07: despesa nova em Produção não recebe categoria especulativa 'unknown'
  assert.equal(categoryOf(exact), null);

  // Financeiro classifica como logistics; edição posterior em Produção preserva classificação
  classify(state, 'aurora', 'finance', { entryId: exact.id, category: 'logistics', reason: 'Definido pelo Financeiro' });
  assert.equal(categoryOf(productionRecord(state, 'aurora').entries.find((e) => e.id === exact.id)), 'logistics');
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'expense',
    id: exact.id,
    description: 'Pedágio ida e volta',
    amount: '123,45',
  });
  const afterProdEdit = productionRecord(state, 'aurora').entries.find((e) => e.id === exact.id);
  assert.equal(categoryOf(afterProdEdit), 'logistics');

  // Reaproveitamento parcial de equipe e entrega imutável
  saveEntry(state, 'aurora', 'lia', 'producao', { kind: 'team', requestId: 't-ivo', personId: 'ivo', role: 'Som', amount: '300' });
  deliver(state, 'aurora', 'lia');
  const deliverySnap = structuredClone(productionRecord(state, 'aurora').delivery);
  assert.equal(canEditProduction(state, findShow(state, 'aurora').show, 'lia'), false);
  // Complemento do Financeiro não reabre Produção nem altera snapshot
  saveEntry(state, 'aurora', 'finance', 'financeiro', { kind: 'expense', requestId: 'fin-late', description: 'Taxa extra', amount: '90' });
  assert.deepEqual(productionRecord(state, 'aurora').delivery, deliverySnap);
  assert.equal(canEditProduction(state, findShow(state, 'aurora').show, 'lia'), false);

  // Reaproveitar de aurora para virada (mesma artista Luna Vale, produtor lia)
  importTeam(state, 'virada', 'lia', { source: 'aurora', entries: ['t-ivo'], copyAmounts: false });
  const viradaEntries = productionRecord(state, 'virada').entries;
  assert.equal(viradaEntries.length, 1);
  assert.equal(viradaEntries[0].amount, null);
  assert.throws(() => importTeam(state, 'virada', 'lia', { source: 'aurora', entries: ['t-ivo'], copyAmounts: true }), /já|Selecione/i);
});

test('TPF05 · Fee Nine Shows, Comissão vendedor responsável, base original, bloqueio de credor arbitrário e casos de borda', () => {
  const state = r1Seed();
  const { deal, show } = findShow(state, 'p03-palco');
  // Base original R$ 10.000 (cachê 7.000 / logística 3.000)
  assert.equal(show.price, 1000000);
  assert.equal(show.composition.fee, 700000);
  assert.equal(show.composition.logistics, 300000);

  // Recusa credor arbitrário injetado em reviseSection('rate')
  const t0 = termsOf(show);
  assert.throws(() => reviseSection(state, 'p03-palco', 'finance', 'rate', {
    termsId: t0.id,
    kind: 'fee',
    percent: '10',
    creditor: 'ivo',
  }), /credor/i);

  // Ajustar Fee 10% (R$ 700) e Comissão 8% (R$ 560) sobre base de cachê original
  reviseSection(state, 'p03-palco', 'finance', 'rate', { termsId: termsOf(show).id, kind: 'fee', percent: '10' });
  reviseSection(state, 'p03-palco', 'finance', 'rate', { termsId: termsOf(show).id, kind: 'commission', percent: '8' });
  const t1 = termsOf(show);
  assert.equal(t1.fee.units, percentUnits('10'));
  assert.equal(t1.commission.units, percentUnits('8'));
  assert.equal(canonicalCreditor(state, deal, 'fee'), 'nine-organization');
  assert.equal(canonicalCreditor(state, deal, 'commission'), 'seller-ana');

  // Adicionar logística real de R$ 3.500 NÃO altera a base de cachê original (7.000)
  saveEntry(state, 'p03-palco', 'finance', 'financeiro', {
    kind: 'expense',
    requestId: 'log-real-3500',
    description: 'Logística adicional real',
    amount: '3500',
    costCategory: 'logistics',
  });
  const st = economic(state, 'p03-palco');
  assert.equal(BigInt(st.base), 700000n);
  assert.equal(BigInt(st.deductions.fee), 70000n);
  assert.equal(BigInt(st.deductions.commission), 56000n);

  // 0% vs vazio/a definir
  reviseSection(state, 'p03-palco', 'finance', 'rate', { termsId: termsOf(show).id, kind: 'fee', percent: '0' });
  assert.equal(termsOf(show).fee.units, 0);
  assert.equal(BigInt(economic(state, 'p03-palco').deductions.fee), 0n);
  reviseSection(state, 'p03-palco', 'finance', 'rate', { termsId: termsOf(show).id, kind: 'commission', percent: '' });
  assert.equal(termsOf(show).commission.units, null);

  // ADMIN venda própria vs ADMIN lançando em nome de vendedor vs vendedor sem cadastro
  assert.equal(canonicalCreditor(state, { owner: 'admin' }, 'commission'), 'seller-admin');
  assert.equal(canonicalCreditor(state, { owner: 'bruno' }, 'commission'), 'seller-bruno');
  state.roleBeneficiaries = { ana: null };
  assert.equal(canonicalCreditor(state, { owner: 'ana' }, 'commission'), null);
  delete state.roleBeneficiaries;

  // Externo não inventa obrigação automática; condição específica explícita funciona
  const extShow = findShow(state, 'r1-mares').show;
  assert.equal(termsOf(extShow).scope, 'external');
  assert.equal(economic(state, 'r1-mares').deductions.fee, null);

  // Preservação de direitos e fatos pagos após nova revisão de percentual
  reviseSection(state, 'p03-palco', 'finance', 'rate', { termsId: termsOf(show).id, kind: 'fee', percent: '10' });
  reviseSection(state, 'p03-palco', 'finance', 'rate', { termsId: termsOf(show).id, kind: 'commission', percent: '8' });
  const termsBeforePay = termsOf(show).id;
  recordRights(state, 'p03-palco', 'finance', { requestId: 'r-rights-1', termsId: termsBeforePay, reason: 'Acordo TPF05' });
  const pos = position(state, 'p03-palco');
  const feeLine = pos.rows.find((l) => l.kind === 'fee');
  recordEconomicPayment(state, 'p03-palco', 'finance', {
    requestId: 'r-pay-fee',
    line: feeLine.line,
    direct: true,
    quote: feeLine.quote,
    date: '2026-11-30',
  });
  reviseSection(state, 'p03-palco', 'finance', 'rate', { termsId: termsOf(show).id, kind: 'fee', percent: '12' });
  const posAfter = position(state, 'p03-palco');
  assert.equal(posAfter.rows.find((l) => l.kind === 'fee').paid, 70000n);
});

test('PF-D01 · demonstração interna HO05 preserva parâmetros, riders separados, pacote R$ 13.000 D+1 e isolamento', () => {
  const prevArtists = [...ARTISTS];
  const prevRoles = structuredClone(ROLES);
  try {
    configureEnvironment({ artists: HO05_ARTISTS, roles: HO05_ROLES });
    const state = ho05Seed();
    assert.notEqual(HO05_STORAGE.stateKey, 'nine-shows-p03-r1-state-v1');
    assert.notEqual(HO05_STORAGE.roleKey, 'nine-shows-p03-r1-role-v1');
    assert.deepEqual([...ARTISTS], ['DJ Aimi', 'DJ Alexia', 'Jhow', 'DJ Keevin']);
    assert.equal(Object.hasOwn(HO05_ROLES, 'matheus'), false);
    assert.equal(state.excludeDemoPeople, true);
    assert.equal(peopleCatalog(state).some((p) => p.name === 'Lia Nascimento' || p.name === 'Ivo Luz'), false);

    // Nine Music distinta de Nine Shows
    const nineShows = person(state, 'nine-organization');
    const nineMusic = person(state, 'ho05-nine-music');
    assert.equal(nineShows.name, 'Nine Shows');
    assert.equal(nineMusic.name, 'Nine Music');
    assert.notEqual(nineShows.id, nineMusic.id);

    // Mínimos e riders estritamente separados (técnico vs camarim)
    assert.equal(profileOf(state, 'DJ Aimi').minimum, 250000);
    assert.equal(profileOf(state, 'DJ Alexia').minimum, 800000);
    assert.equal(profileOf(state, 'Jhow').minimum, 120000);
    assert.equal(profileOf(state, 'DJ Keevin').minimum, 100000);
    for (const artist of HO05_ARTISTS) {
      const p = profileOf(state, artist);
      assert.ok(p.rider && p.camarimRider);
      assert.doesNotMatch(p.rider, /whisky|hambúrgueres|pizzas|Red Bull/i);
      assert.doesNotMatch(p.camarimRider, /XLR|Direct Box|SB850/i);
    }

    // Negociação DJ Aimi abaixo do mínimo recomendado (2.200 < 2.500)
    const aimiNeg = findShow(state, 'ho05-aimi-negociacao').show;
    assert.equal(minimumComparison(state, aimiNeg).below, true);

    // DJ Alexia externa sem Fee/comissão presumidos
    const alexia = findShow(state, 'ho05-alexia-externa').show;
    assert.equal(alexia.productionAssignment, 'external');
    assert.equal(alexia.financeScope, 'external');
    assert.equal(alexia.economicTerms?.length ?? 0, 0);

    // DJ Keevin 1.000,01 divisão 50/50 centavos exatos
    const keevinSt = economic(state, 'ho05-keevin-centavos');
    const keevinShares = keevinSt.lines.filter((l) => l.kind === 'share');
    assert.equal(BigInt(keevinSt.result), 100001n);
    assert.equal(keevinShares.reduce((s, r) => s + BigInt(r.amount), 0n), 100001n);
    assert.deepEqual(keevinShares.map((r) => BigInt(r.amount)).sort((a, b) => Number(b - a)), [50001n, 50000n]);

    // Pacote HO05 Jhow + DJ Aimi R$ 13.000 global em 18/12/2026 (02:00 e 03:00 D+1, sem rateio presumido)
    const pacoteDeal = state.deals.find((d) => d.id === 'ho05-deal-pacote');
    assert.equal(pacoteDeal.total, 1300000);
    assert.equal(pacoteDeal.shows.length, 2);
    assert.deepEqual(
      pacoteDeal.shows.map((s) => [s.artist, s.date, s.time, s.overnight, s.price]),
      [
        ['DJ Aimi', '2026-12-18', '02:00', true, null],
        ['Jhow', '2026-12-18', '03:00', true, null],
      ],
    );
  } finally {
    configureEnvironment({ artists: prevArtists, roles: prevRoles });
  }
});
