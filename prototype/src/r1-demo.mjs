import { ARTISTS, ROLES, findShow, blankShow } from './domain.mjs';
import { seed } from './seed.mjs';
import { installExamples } from './settlement-demo.mjs';
import { saveEntry, directPaymentQuote, markPaid } from './production.mjs';

export function r1Seed() {
  const state = seed();
  // Identidades sintéticas estáveis também estabilizam o desempate do maior resto no reset.
  state.receivers = Object.fromEntries(
    [
      ['r1-palco', 'Operadora Palco · laboratório', 'PALCO-EXEMPLO'],
      ['r1-music', 'Nine Music', 'MUSIC-EXEMPLO'],
      ['r1-vereda', 'Coletivo Vereda', 'VEREDA-EXEMPLO'],
      ['r1-luna', 'Luna Vale', 'LUNA-EXEMPLO'],
      ['r1-horizonte', 'Banda Horizonte', 'HORIZONTE-EXEMPLO'],
      ['org-team-mare', 'Equipe Duo Maré', 'MARE-EXEMPLO'],
    ].map(([id, name, destination]) => [
      id,
      { id, name, destination, destinationType: 'pix', ...(id === 'org-team-mare' ? { teamId: 'team-mare' } : {}) },
    ]),
  );
  state.teams = [
    {
      id: 'team-nine',
      name: 'Nine Shows',
      kind: 'institutional',
      participating: true,
      holderId: 'nine-organization',
      description: 'Operação institucional · laboratório',
      artists: ['Luna Vale', 'Banda Horizonte'],
    },
    {
      id: 'team-mare',
      name: 'Equipe Duo Maré',
      kind: 'external',
      participating: true,
      holderId: 'org-team-mare',
      description: 'Equipe externa participante · inicialmente sem usuários externos ativos',
      artists: ['Duo Maré'],
    },
    {
      id: 'team-cedro',
      name: 'Equipe Cedro (controle)',
      kind: 'external',
      participating: false,
      holderId: 'org-team-cedro',
      description: 'Equipe externa fora do ecossistema Nine · controle de isolamento',
      artists: [],
    },
  ];
  state.people = [
    ...Object.entries(ROLES).map(([key, entry]) => {
      const roles = [];
      if (entry.admin || key === 'admin') roles.push('admin');
      if (entry.seller) roles.push('seller');
      if (entry.producer) roles.push('producer');
      if (entry.finance) roles.push('finance');
      if (entry.manager || key === 'manager') roles.push('manager');
      if (entry.artist) roles.push('artist');
      return {
        id: key,
        roleKey: key,
        name: entry.name,
        initials: entry.initials,
        receiverId: entry.beneficiaryId || (entry.producer ? key : null),
        artist: entry.artist || null,
        professional: false,
        links: [
          {
            org: 'team-nine',
            roles,
            artists: entry.artist ? [entry.artist] : [...ARTISTS],
            artistScopeMode: entry.artist ? 'selected' : 'all',
            ...(roles.includes('admin') ? { canReceiveNineFees: true } : {}),
            active: roles.length > 0,
          },
        ],
      };
    }),
    {
      id: 'prof-mare',
      roleKey: 'prof-mare',
      name: 'Renata Costa',
      initials: 'RC',
      receiverId: 'org-team-mare',
      artist: null,
      professional: true,
      links: [{ org: 'team-mare', roles: [], artists: ['Duo Maré'], artistScopeMode: 'selected', active: false }],
    },
  ];
  state.accessLog = [];
  installExamples(state, 'finance');
  const { deal, show } = findShow(state, 'p03-palco');
  show.economicTerms.at(-1).agreed = true;
  deal.installments = [
    { id: 'sinal-veredas', amount: 300000, percent: 300000, date: '2026-01-10' },
    { id: 'final-veredas', amount: 700000, percent: 700000, date: '2026-11-28' },
  ];
  deal.evidence.push({
    id: 'entrada-veredas',
    // Extrato sintético deste ensaio, independente das configurações atuais do artista.
    receiptOrigin: { book: 'internal', holder: 'r1-palco', originShow: show.id, reference: 'Extrato sintético Veredas 10/01' },
    type: 'signal',
    scope: [show.id],
    amount: 300000,
    paidAt: '2026-01-10',
    by: 'ana',
    at: '2026-01-10T15:00:00Z',
    installmentId: 'sinal-veredas',
  });
  for (const entry of state.production[show.id].entries)
    markPaid(state, show.id, 'finance', {
      entryId: entry.id,
      quote: JSON.stringify(directPaymentQuote(state, entry)),
      date: '2026-11-29',
    });
  for (const [id, name, description, pix, amount, costCategory] of [
    ['van', 'Fornecedor avulso', 'Van da equipe', 'VAN-EXEMPLO', '1500', 'logistics'],
    ['materiais', 'Loja de efeitos', 'Materiais', 'LOJA-EXEMPLO', '235,50', 'own'],
  ])
    saveEntry(state, show.id, 'finance', 'financeiro', {
      kind: 'expense',
      requestId: id,
      description,
      amount,
      receiverIdQuery: name,
      costDestination: pix,
      costDestinationType: 'pix',
      costCategory,
    });
  const external = {
    ...blankShow(),
    id: 'r1-mares',
    title: 'Encontro das Marés',
    artist: 'Duo Maré',
    date: '2026-12-18',
    time: '20:00',
    city: 'São Paulo',
    phase: 'active',
    productionAssignment: 'external',
    productionTeamId: 'team-mare',
    financeScope: 'external',
    financeTeamId: 'team-mare',
    confirmedWith: 'contrato-mares',
    history: [],
  };
  state.deals.push({
    id: 'r1-acordo-mares',
    shows: [external],
    owner: 'ana',
    clientId: deal.clientId,
    history: [],
    terms: 'Operação externa acordada',
    installments: [],
    evidence: [
      {
        id: external.confirmedWith,
        type: 'contract',
        scope: [external.id],
        by: 'ana',
        at: '2026-01-10T15:00:00Z',
        file: 'contrato-sintetico.txt',
      },
    ],
  });
  state.artistProfiles = Object.fromEntries(
    [
      ['Luna Vale', 500000, 'internal', 'internal', 'Rider técnico padrão', 'Camarim padrão sintético · água e frutas', 'team-nine', null],
      ['Banda Horizonte', 400000, 'internal', 'external', '', '', 'team-nine', 'exempt'],
      ['Duo Maré', 350000, 'external', 'external', 'Rider de palco', 'Camarim Duo Maré · água gelada e toalhas', 'team-mare', 'exempt'],
    ].map(([artist, minimum, production, finance, rider, camarimRider, teamId, externalFeeMode]) => [
      artist,
      [{
        minimum,
        production,
        finance,
        teamId,
        ...(externalFeeMode ? { externalFeeMode, externalFeeEffective: '2026-01-01' } : {}),
        rider,
        camarimRider,
        by: 'admin',
        at: '2026-01-01T12:00:00Z',
        version: 1,
      }],
    ]),
  );
  return state;
}
