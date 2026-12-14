import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  attachDraft,
  blankShow,
  canAccessCommercial,
  canEditShowLocal,
  canManageAgreement,
  canRead,
  canReadShow,
  changePhase,
  clientsFor,
  configureEnvironment,
  editAgreement,
  editIdentity,
  editLocation,
  editPactedShowValues,
  editSchedule,
  findShow,
  includePresentation,
  replaceClient,
} from '../src/domain.mjs';
import { saveProfile } from '../src/artist-profile.mjs';
import { savePrices } from '../src/economics.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';
import { deliver, saveEntry } from '../src/production.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { financeIndex, financeShow } from '../src/r1-finance.mjs';
import {
  position,
  saveTeamTransfer,
  undoTeamTransfer,
} from '../src/settlement.mjs';
import {
  confirmTeamFeePayment,
  declareTeamFeePayment,
  listTeamFees,
  overrideShowTeamFee,
  recordDirectTeamFeeReceipt,
  teamFeeSummary,
} from '../src/team-fees.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  canAccessCommercialArea,
  canReadShowCommercial,
  canSellInContext,
  createTeam,
  ensureTeamsModel,
  registerOrLinkPerson,
  updatePersonAccess,
} from '../src/teams.mjs';
import { deriveNotifications, notificationsView, readNoticeKey } from '../src/ux03b-views.mjs';
import { commercialView, detailView, summaryView } from '../src/views.mjs';

const ORIG_ARTISTS = [...ARTISTS];
const ORIG_ROLES = structuredClone(ROLES);
before(() => configureEnvironment({ artists: HO05_ARTISTS, roles: HO05_ROLES }));
after(() => configureEnvironment({ artists: ORIG_ARTISTS, roles: ORIG_ROLES }));

function makeHo05() {
  return ensureTeamsModel(ho05Seed());
}

test('B1 H06/H08 · Abas segmentadas unificadas, setas ↗/↘ com rótulos explícitos, anotação desfeita discreta e nota limpa sem repasse', () => {
  const state = makeHo05();
  const idxHtml = financeIndex(state, { role: 'admin', ctx: NINE_TEAM_ID, financeIndexTab: 'fechamentos' });
  assert.match(idxHtml, /r-segmented-tabs/, 'Abas Fechamentos/Taxas usam componente segmentado');
  assert.match(idxHtml, /Fechamentos/);
  assert.match(idxHtml, /Taxas de equipes/);

  // Criar pacote misto 20k (Jhow 5k Nine / DJ Alexia 15k Externa)
  const d = addDeal(state, 'admin', {
    clientId: state.clients[0].id,
    terms: 'Pacote B1 20k',
    total: '20000,00',
    shows: [
      { ...blankShow(), artist: 'Jhow', title: 'Festival B1', date: '2026-12-26', time: '22:00' },
      { ...blankShow(), artist: 'DJ Alexia', title: 'Festival B1', date: '2026-12-26', time: '23:30' },
    ],
  });
  const [jhow, alexia] = d.shows;
  addEvidence(state, d, 'admin', { type: 'contract', scope: [jhow.id, alexia.id], signed: true, file: 'b1.txt' });
  savePrices(state, jhow.id, 'admin', { values: { [jhow.id]: '5000,00', [alexia.id]: '15000,00' }, reason: 'Preços B1' });

  // Cenário 1: Nine recebe 20k -> saída vermelha ↗ para Equipe DJ Alexia de 15k
  const r20 = saveReceipt(state, jhow.id, 'admin', {
    amount: '20000,00',
    date: '2026-12-05',
    book: 'internal',
    holder: 'nine-organization',
    holderTeamId: NINE_TEAM_ID,
    autoAttribute: true,
  });
  let html = financeShow(state, { role: 'admin', ctx: NINE_TEAM_ID, financeTab: 'receipts' }, jhow);
  assert.match(html, /r-segmented-tabs/, 'Abas Recebimentos/Pagamentos usam mesmo componente segmentado');
  assert.match(html, /r-dir-arrow is-out[^>]*>↗</, 'Saída usa seta diagonal ascendente vermelha ↗');
  assert.match(html, /Saída para Equipe DJ Alexia/);
  assert.match(html, /Devido: R\$\s*15\.000,00/);
  assert.match(html, /Registrar saída realizada/);

  // Registrar repasse parcial de 5k e depois desfazer anotação -> anotação desfeita discreta (.is-voided)
  const tr = saveTeamTransfer(state, jhow.id, 'admin', {
    direction: 'internal_to_external',
    fromTeamId: NINE_TEAM_ID,
    toTeamId: 'team-alexia',
    amount: '5000,00',
    date: '2026-12-06',
    note: 'Parcial teste',
  });
  undoTeamTransfer(state, jhow.id, 'admin', { transferId: tr.id, reason: 'Lançado por engano', onlyWrongRecord: true });
  html = financeShow(state, { role: 'admin', ctx: NINE_TEAM_ID, financeTab: 'receipts' }, jhow);
  assert.match(html, /r-transfer-row is-voided/, 'Anotação desfeita exibida discretamente com classe is-voided');
  assert.match(html, /Anotação desfeita \(Lançado por engano\)/);

  // Cenário 2: Equipe externa recebe 20k -> entrada verde ↘ da Equipe DJ Alexia de 5k
  const d2 = addDeal(state, 'admin', {
    clientId: state.clients[0].id,
    terms: 'Pacote B1 Inbound',
    total: '20000,00',
    shows: [
      { ...blankShow(), artist: 'Jhow', title: 'Festival Inbound', date: '2026-12-27', time: '22:00' },
      { ...blankShow(), artist: 'DJ Alexia', title: 'Festival Inbound', date: '2026-12-27', time: '23:30' },
    ],
  });
  const [j2, a2] = d2.shows;
  addEvidence(state, d2, 'admin', { type: 'contract', scope: [j2.id, a2.id], signed: true, file: 'b1b.txt' });
  savePrices(state, j2.id, 'admin', { values: { [j2.id]: '5000,00', [a2.id]: '15000,00' }, reason: 'Preços B1b' });
  saveReceipt(state, j2.id, 'admin', {
    amount: '20000,00',
    date: '2026-12-05',
    book: 'external',
    holderTeamId: 'team-alexia',
    autoAttribute: true,
  });
  const htmlIn = financeShow(state, { role: 'admin', ctx: NINE_TEAM_ID, financeTab: 'receipts' }, j2);
  assert.match(htmlIn, /r-dir-arrow is-in[^>]*>↘</, 'Entrada usa seta diagonal descendente verde ↘');
  assert.match(htmlIn, /Entrada de Equipe DJ Alexia/);
  assert.match(htmlIn, /Registrar entrada recebida/);

  // Cenário 3: Recebimentos limpos (Nine 5k / Externa 15k) -> indicação discreta sem rito e ZERO card de repasse!
  const d3 = addDeal(state, 'admin', {
    clientId: state.clients[0].id,
    terms: 'Pacote B1 Limpo',
    total: '20000,00',
    shows: [
      { ...blankShow(), artist: 'Jhow', title: 'Festival Limpo', date: '2026-12-28', time: '22:00' },
      { ...blankShow(), artist: 'DJ Alexia', title: 'Festival Limpo', date: '2026-12-28', time: '23:30' },
    ],
  });
  const [j3, a3] = d3.shows;
  addEvidence(state, d3, 'admin', { type: 'contract', scope: [j3.id, a3.id], signed: true, file: 'b1c.txt' });
  savePrices(state, j3.id, 'admin', { values: { [j3.id]: '5000,00', [a3.id]: '15000,00' }, reason: 'Preços B1c' });
  saveReceipt(state, j3.id, 'admin', { amount: '5000,00', date: '2026-12-05', book: 'internal', holder: 'nine-organization', holderTeamId: NINE_TEAM_ID, autoAttribute: true });
  saveReceipt(state, j3.id, 'admin', { amount: '15000,00', date: '2026-12-06', book: 'external', holderTeamId: 'team-alexia', autoAttribute: true });
  const htmlClean = financeShow(state, { role: 'admin', ctx: NINE_TEAM_ID, financeTab: 'receipts' }, j3);
  assert.doesNotMatch(htmlClean, /data-team-transfers/, 'Sem pendência de repasse não abre bloco de repasses');
  assert.match(htmlClean, /data-team-distributed-note/, 'Exibe indicação discreta de distribuição limpa sem rito');
});

test('B2 H09 · Central compacta Taxas de equipes: isentos, sem login, não aplicável, desconhecido, negociação, edição direta, parcial e excedente após redução', () => {
  const state = makeHo05();
  // Criar equipe externa SEM login para testar listagem e edição direta
  const noLoginTeam = createTeam(state, 'admin', { name: 'Equipe Sem Login H09', artists: [] });
  // Criar negociação NÃO confirmada para DJ Alexia (não pode gerar cobrança!)
  const dNeg = addDeal(state, 'admin', {
    clientId: state.clients[0].id,
    terms: 'Negociação Aberta H09',
    shows: [{ ...blankShow(), artist: 'DJ Alexia', title: 'Negociação H09', date: '2026-12-29', time: '22:00', pricingMode: 'fee', fee: '6000,00' }],
  });
  // Criar Show externo com vínculo de equipe desconhecido (R04: NÃO pode virar isento!)
  const dUnk = addDeal(state, 'admin', {
    clientId: state.clients[0].id,
    terms: 'Externo Sem Equipe',
    shows: [{ ...blankShow(), artist: 'Jhow', title: 'Show Externo Desconhecido', date: '2026-12-18', time: '21:00', pricingMode: 'fee', fee: '5000,00' }],
  });
  addEvidence(state, dUnk, 'admin', { type: 'contract', scope: [dUnk.shows[0].id], signed: true, file: 'unk.txt' });
  dUnk.shows[0].financeScope = 'external';
  dUnk.shows[0].financeTeamId = null;
  dUnk.shows[0].confirmedEconomicSnapshot = { ...(dUnk.shows[0].confirmedEconomicSnapshot ?? {}), scope: 'external' };

  // Criar Show de artista externo gerido financeiramente pela Nine -> deve constar como "not_applicable" (sem duplicar Fee!)
  const dNineFin = addDeal(state, 'admin', {
    clientId: state.clients[0].id,
    terms: 'Alexia sob Financeiro Nine',
    shows: [{ ...blankShow(), artist: 'DJ Alexia', title: 'Alexia Financeiro Nine', date: '2026-12-19', time: '21:00', pricingMode: 'fee', fee: '7000,00' }],
  });
  addEvidence(state, dNineFin, 'admin', { type: 'contract', scope: [dNineFin.shows[0].id], signed: true, file: 'nf.txt' });
  dNineFin.shows[0].financeScope = 'internal';
  dNineFin.shows[0].financeTeamId = NINE_TEAM_ID;
  dNineFin.shows[0].confirmedEconomicSnapshot = { ...(dNineFin.shows[0].confirmedEconomicSnapshot ?? {}), scope: 'internal' };

  // Criar Show externo sob gestão da equipe SEM login
  const dNoLogin = addDeal(state, 'admin', {
    clientId: state.clients[0].id,
    terms: 'Show Equipe Sem Login',
    shows: [{ ...blankShow(), artist: 'DJ Alexia', title: 'Show Sem Login H09', date: '2026-12-20', time: '22:00', pricingMode: 'breakdown', fee: '8000,00', logistics: '2000,00' }],
  });
  addEvidence(state, dNoLogin, 'admin', { type: 'contract', scope: [dNoLogin.shows[0].id], signed: true, file: 'nl.txt' });
  dNoLogin.shows[0].financeScope = 'external';
  dNoLogin.shows[0].financeTeamId = noLoginTeam.id;

  const listAll = listTeamFees(state, 'admin');
  assert.equal(listAll.authorized, true);
  assert.equal(listAll.totals.openCount, 0, 'Isentos, não aplicáveis e desconhecidos NUNCA contam como pendência aberta');
  assert.ok(listAll.totals.exemptCount >= 2, 'Shows externos isentos (incl. equipe sem login) constam como isentos');

  // Conferir classificação de cada caso especial
  const unkRow = listAll.items.find((i) => i.show.id === dUnk.shows[0].id);
  assert.equal(unkRow.fee.status, 'unknown_team', 'Desconhecido NÃO é rotulado isento');
  assert.equal(unkRow.fee.exempt, false);

  const nfRow = listAll.items.find((i) => i.show.id === dNineFin.shows[0].id);
  assert.equal(nfRow.fee.status, 'not_applicable', 'Externo sob financeiro Nine é Não aplicável');
  assert.equal(nfRow.fee.applicable, false);

  const nlRow = listAll.items.find((i) => i.show.id === dNoLogin.shows[0].id);
  assert.equal(nlRow.fee.status, 'exempt');
  assert.equal(nlRow.fee.editableRule, true, 'ADMIN Nine pode editar taxa diretamente na equipe sem login');

  // Negociação aberta NÃO aparece no padrão nem cria cobrança, mas É localizável no filtro 'history' ou por busca q!
  assert.equal(listAll.items.some((i) => i.show.id === dNeg.shows[0].id), false);
  const histList = listTeamFees(state, 'admin', { status: 'history' });
  const negRow = histList.items.find((i) => i.show.id === dNeg.shows[0].id);
  assert.ok(negRow && negRow.fee.status === 'unconfirmed' && negRow.fee.due === null);

  // 1) Alterar isento -> R$ 100,00 fixo na equipe sem login
  const fFix = overrideShowTeamFee(state, dNoLogin.shows[0].id, 'admin', { mode: 'fixed', amount: '100,00', reason: 'Acordo fixo H09' });
  assert.equal(fFix.due, 10000n);
  assert.equal(fFix.status, 'due');

  // 2) Alterar para 5% sobre cachê original (8.000 -> 400,00, logística 2.000 protegida!) + recebimento parcial 200,00
  const fPct = overrideShowTeamFee(state, dNoLogin.shows[0].id, 'admin', { mode: 'percent', percent: '5', reason: 'Ajuste para 5%' });
  assert.equal(fPct.due, 40000n);
  recordDirectTeamFeeReceipt(state, dNoLogin.shows[0].id, 'admin', { amount: '200,00', date: '2026-12-06', holder: 'nine-organization' });
  assert.equal(teamFeeSummary(state, dNoLogin, dNoLogin.shows[0]).status, 'partial');
  assert.equal(teamFeeSummary(state, dNoLogin, dNoLogin.shows[0]).balance, 20000n);

  // 3) Registrar mais R$ 400,00 (total confirmado R$ 600,00) e depois REDUZIR/ISENTAR -> excedente de R$ 600,00 preservado e EXPLÍCITO!
  recordDirectTeamFeeReceipt(state, dNoLogin.shows[0].id, 'admin', { amount: '400,00', date: '2026-12-07', holder: 'nine-organization' });
  const afterExempt = overrideShowTeamFee(state, dNoLogin.shows[0].id, 'admin', { mode: 'exempt', reason: 'Cortesia posterior' });
  assert.equal(afterExempt.confirmedPaid, 60000n, 'Pagamento confirmado de R$ 600 preservado intacto');
  assert.equal(afterExempt.excess, 60000n, 'Excedente de R$ 600 explícito após isentar');
  assert.equal(afterExempt.status, 'excess', 'NÃO pode ser rotulado exempt ou paid quando há R$ 600 já confirmados!');
  assert.equal(listTeamFees(state, 'admin', { status: 'excess' }).items.some((i) => i.show.id === dNoLogin.shows[0].id), true);

  // 4) Financeiro Nine sem papel ADMIN (Gertrudes) pode listar e confirmar/registrar, mas NÃO pode editar/isentar taxa (só ADMIN Nine!)
  assert.equal(listTeamFees(state, 'gertrudes').authorized, true);
  assert.throws(() => overrideShowTeamFee(state, dNoLogin.shows[0].id, 'gertrudes', { mode: 'fixed', amount: '50,00', reason: 'Tentativa financeiro' }), /ADMIN Nine/);

  // 5) Padrão futuro no perfil do artista NÃO retroage em Shows passados
  const existingAlexiaShow = state.deals.flatMap((d) => d.shows).find((s) => s.artist === 'DJ Alexia' && s.confirmedWith && s.financeTeamId === 'team-alexia');
  saveProfile(state, 'DJ Alexia', 'admin', 'external-fee', { mode: 'fixed', amount: '250,00', effective: '2027-01-01' });
  assert.equal(teamFeeSummary(state, findShow(state, existingAlexiaShow.id).deal, existingAlexiaShow).status, 'exempt');
});

test('B3 H10 · Comercial externo: separação ler vs criar/editar, pacote misto isolado, paridade de papéis e bloqueio de comandos/URLs alheias', () => {
  const state = makeHo05();
  // Ativar Matheus como GESTOR na Equipe DJ Alexia
  updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', { active: true, roles: ['manager'] });
  const matheusExt = actorWithContext('matheus', 'team-alexia');
  const adminExt = actorWithContext('admin', 'team-alexia');
  const adminNine = actorWithContext('admin', NINE_TEAM_ID);

  // Criar pacote misto 20k: Jhow (Nine 5k) + DJ Alexia (Externa 15k) com evidência privativa apenas para Jhow e evidência compartilhada
  const mixed = addDeal(state, 'admin', {
    clientId: state.clients[0].id,
    terms: 'Condição comum do pacote H10',
    total: '20000,00',
    shows: [
      { ...blankShow(), artist: 'Jhow', title: 'Evento Misto H10', date: '2026-12-27', time: '22:00' },
      { ...blankShow(), artist: 'DJ Alexia', title: 'Evento Misto H10', date: '2026-12-27', time: '23:30' },
    ],
  });
  const [jhow, alexia] = mixed.shows;
  addEvidence(state, mixed, 'admin', { type: 'contract', scope: [jhow.id], signed: true, file: 'contrato-privado-jhow.txt' });
  addEvidence(state, mixed, 'admin', { type: 'contract', scope: [jhow.id, alexia.id], signed: true, file: 'contrato-comum-alexia.txt' });
  savePrices(state, jhow.id, 'admin', { values: { [jhow.id]: '5000,00', [alexia.id]: '15000,00' }, reason: 'Preços B1' });

  // 1) Separação: Comercial visível para ADMIN Nine em contexto externo e Gestor externo, SEM liberar criação de nova venda nem carteira geral!
  assert.equal(canAccessCommercialArea(state, matheusExt), true);
  assert.equal(canAccessCommercialArea(state, adminExt), true);
  assert.equal(canSellInContext(state, matheusExt), false);
  assert.equal(canSellInContext(state, adminExt), false);
  assert.deepEqual(clientsFor(state, matheusExt), [], 'Carteira geral da Nine NUNCA exposta em contexto externo');
  assert.deepEqual(clientsFor(state, adminExt), [], 'Carteira geral da Nine NUNCA exposta em contexto externo');

  // 2) Leitura por apresentação em pacote misto: lê DJ Alexia, BLOQUEIA Jhow!
  assert.equal(canReadShow(matheusExt, mixed, alexia, state), true);
  assert.equal(canReadShow(matheusExt, mixed, jhow, state), false, 'URL direta #show/<jhowId> BLOQUEADA para Equipe DJ Alexia');
  assert.equal(canReadShow(adminExt, mixed, alexia, state), true);
  assert.equal(canReadShow(adminExt, mixed, jhow, state), false, 'Contexto externo isola irmão de outra equipe');

  // 3) Lista Comercial e Ficha Comercial externa NÃO vazam Jhow, R$ 5.000, R$ 20.000 nem contrato privativo de Jhow!
  const visibleExt = state.deals.flatMap((d) => d.shows.map((s) => ({ ...s, dealId: d.id, owner: d.owner })));
  const commHtml = commercialView(state, { role: 'matheus', ctx: 'team-alexia', query: '', commercialGroup: 'active', commercialStatus: '', commercialArtist: '', commercialOwner: '', commercialDate: '', commercialFiltersOpen: false }, visibleExt, matheusExt);
  assert.match(commHtml, /DJ Alexia/);
  assert.match(commHtml, /15\.000,00/);
  assert.doesNotMatch(commHtml, /Jhow/, 'Lista externa NÃO vaza nome de irmão Nine');
  assert.doesNotMatch(commHtml, /R\$\s*5\.000,00/, 'Lista externa NÃO vaza preço privado de irmão Nine');
  assert.doesNotMatch(commHtml, /20\.000,00/, 'Lista externa NÃO vaza total global contendo parte de outra equipe');
  assert.doesNotMatch(commHtml, /Novo Show/, 'Sem botão + Novo Show quando não pode vender');

  const detHtml = detailView(state, mixed, alexia, visibleExt, 'matheus', '', matheusExt);
  assert.match(detHtml, /DJ Alexia/);
  assert.match(detHtml, /15\.000,00/);
  assert.match(detHtml, /contrato-comum-alexia\.txt/, 'Documento que abrange DJ Alexia é visível');
  assert.doesNotMatch(detHtml, /contrato-privado-jhow\.txt/, 'Documento privativo de Jhow NÃO vaza para equipe externa');
  assert.doesNotMatch(detHtml, new RegExp('#show/' + jhow.id), 'Link para ficha irmã Nine NÃO aparece');
  assert.doesNotMatch(detHtml, /R\$\s*5\.000,00/);
  assert.doesNotMatch(detHtml, /20\.000,00/);

  // 4) Autonomia local legítima permitida vs alterações contratuais/acordo bloqueadas no DOMÍNIO!
  assert.equal(canEditShowLocal(matheusExt, mixed, alexia, state), true);
  assert.equal(canManageAgreement(matheusExt, mixed, state), false);
  editSchedule(state, mixed, alexia, matheusExt, { date: '2026-12-27', time: '23:45', duration: '90', overnight: false });
  assert.equal(alexia.time, '23:45');
  editAgreement(state, mixed, alexia, matheusExt, {
    conditionsOnly: true,
    showConditions: { riderMode: 'Personalizado neste acordo', rider: 'CDJ 3000 x4', camarimRiderMode: 'Padrão do artista (referência futura)', camarimRider: 'Camarim padrão' },
  });
  assert.equal(alexia.specialConditions.rider, 'CDJ 3000 x4');
  // Tentativa de burlar conditionsOnly enviando price -> BLOQUEADA!
  assert.throws(() => editAgreement(state, mixed, alexia, matheusExt, { conditionsOnly: true, price: '99999,00', showConditions: {} }), /vendedor responsável/);
  assert.throws(() => editAgreement(state, mixed, alexia, matheusExt, { price: '99999,00' }), /vendedor responsável/);
  assert.throws(() => replaceClient(state, mixed, matheusExt, state.clients[1]?.id || 'other'), /vendedor responsável/);
  assert.throws(() => includePresentation(state, mixed, matheusExt, { artist: 'DJ Alexia', title: 'Extra' }), /vendedor responsável/);
  assert.throws(() => changePhase(state, mixed, alexia, matheusExt, 'canceled', 'Tentativa'), /vendedor responsável/);
  assert.throws(() => addEvidence(state, mixed, matheusExt, { type: 'contract', scope: [alexia.id], signed: true, file: 'x.txt' }), /vendedor responsável/);
  assert.throws(() => attachDraft(mixed, matheusExt, 'x.txt', state.clients[0], state), /vendedor responsável/);
  // Tentativa no irmão Jhow -> BLOQUEADA mesmo para edição local!
  assert.throws(() => editSchedule(state, mixed, jhow, matheusExt, { date: '2026-12-27', time: '21:00', duration: '60', overnight: false }), /vendedor responsável/);

  // 5) Negativos por papel: produtor-only, financeiro-only, artista externo, revogação, não participante
  const pProd = registerOrLinkPerson(state, 'admin', { name: 'Produtor Ext H10', teamId: 'team-alexia' });
  updatePersonAccess(state, 'admin', pProd.id, 'team-alexia', { active: true, roles: ['producer'] });
  const pFin = registerOrLinkPerson(state, 'admin', { name: 'Financeiro Ext H10', teamId: 'team-alexia' });
  updatePersonAccess(state, 'admin', pFin.id, 'team-alexia', { active: true, roles: ['finance'] });
  const pArt = registerOrLinkPerson(state, 'admin', { name: 'DJ Alexia Login', teamId: 'team-alexia', artist: 'DJ Alexia' });
  updatePersonAccess(state, 'admin', pArt.id, 'team-alexia', { active: true, roles: ['artist'] });
  assert.equal(canAccessCommercialArea(state, actorWithContext(pProd.id, 'team-alexia')), false);
  assert.equal(canAccessCommercialArea(state, actorWithContext(pFin.id, 'team-alexia')), false);
  assert.equal(canAccessCommercialArea(state, actorWithContext(pArt.id, 'team-alexia')), false);
  // Artista externo na Agenda/Resumo NÃO quebra (sem TypeError em ROLES[ui.role])!
  const sumHtml = summaryView(state, { role: pArt.id, ctx: 'team-alexia' }, { id: alexia.id, title: alexia.title, artist: alexia.artist, date: alexia.date, time: alexia.time, status: 'confirmed', owner: mixed.owner, artistValue: 500000 }, mixed, visibleExt, actorWithContext(pArt.id, 'team-alexia'));
  assert.match(sumHtml, /Meu valor autorizado/);
  assert.match(sumHtml, /5\.000,00/);

  // Revogação imediata corta Comercial externo
  updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', { active: false, roles: [] });
  assert.equal(canAccessCommercialArea(state, matheusExt), false);
  assert.equal(canReadShowCommercial(state, matheusExt, alexia, mixed), false);

  // Equipe não participante invisível até para ADMIN Nine
  const nonPart = createTeam(state, 'admin', { name: 'Externa Fora', participating: false, artists: ['Artista Fora'] });
  const dNonPart = { id: 'deal-np', owner: 'admin', clientId: state.clients[0].id, evidence: [], history: [], shows: [{ id: 's-np', artist: 'Artista Fora', title: 'Fora', phase: 'active', financeTeamId: nonPart.id }] };
  assert.equal(canRead(adminNine, dNonPart, state), false);
});

test('B5 H12 · Hierarquia visual de avisos (não lida / lida pendente com ação / lida resolvida discreta), leitura sem baixa e resolução por fato real', () => {
  const state = makeHo05();
  const actor = actorWithContext('admin', NINE_TEAM_ID);
  const initialNotices = deriveNotifications(state, actor);
  const initialPending = initialNotices.filter((n) => n.kind === 'task' && !n.done).length;
  assert.ok(initialPending >= 2, 'HO05 possui pendências reais iniciais');

  // Snapshot do estado ANTES de marcar todas como lidas
  const stateJsonBefore = JSON.stringify(state);
  const readMap = {};
  for (const n of initialNotices) readMap[readNoticeKey(actor, n.id)] = true;

  // Marcar todas como lidas NÃO altera nenhum objeto de domínio nem reduz pendências!
  assert.equal(JSON.stringify(state), stateJsonBefore, 'Marcar lidas não muta domínio');
  const htmlAfterReadAll = notificationsView(state, { role: 'admin', ctx: NINE_TEAM_ID, readNotices: readMap, noticeFilter: 'all', ux3Query: '' }, actor);
  assert.match(htmlAfterReadAll, new RegExp('0 não lidas · ' + initialPending + ' pendências'), 'Unread=0 mas pendências preservadas 100%');
  assert.match(htmlAfterReadAll, /ux3-notice is-read is-pending/, 'Lidas pendentes recebem classe is-read is-pending');
  assert.match(htmlAfterReadAll, /ux3-notice-cta/, 'Lidas pendentes mantêm ação contextual evidente');
  assert.match(htmlAfterReadAll, /ux3-notice is-read is-quiet/, 'Lidas informativas/resolvidas recebem superfície discreta is-quiet');

  // Resolver um fato real (entregar prestação de produção de um Show interno pendente) reduz pendências automaticamente!
  const prodTask = initialNotices.find((n) => n.id.startsWith('prod-open:') && !n.done && findShow(state, n.showId)?.show?.productionAssignment !== 'external');
  assert.ok(prodTask);
  saveEntry(state, prodTask.showId, actor, 'producao', { kind: 'expense', description: 'Som', amount: '100,00', recipient: 'Fornecedor B5', destination: 'PIX-B5', destinationType: 'pix' });
  deliver(state, prodTask.showId, actor);
  const afterResolveNotices = deriveNotifications(state, actor);
  const afterPending = afterResolveNotices.filter((n) => n.kind === 'task' && !n.done).length;
  assert.equal(afterPending, initialPending - 1, 'Resolver fato real decrementa pendência automaticamente');
});
