import { ARTISTS, blankShow } from './domain.mjs';

const [luna, horizonte, mare, caio] = ARTISTS;
const ANCHOR = '2026-11-26T15:00:00Z';
const venues = [
  { id: 'aurora', name: 'Pavilhão Aurora', city: 'São Paulo · SP', address: 'Alameda Cenário, 10 (fictício)' },
  { id: 'estacao', name: 'Estação Mirante', city: 'Campinas · SP', address: 'Praça Inventada, 20 (fictício)' },
  { id: 'casa', name: 'Casa Vértice', city: 'São Paulo · SP', address: 'Rua Palco Azul, 30 (fictício)' },
  { id: 'solar', name: 'Solar do Vale', city: 'São Roque · SP', address: 'Via do Ensaio, 40 (fictício)' },
];

const clients = [
      { id: 'cliente-norte', owner: 'ana', name: 'Coletivo Prisma', contact: 'agenda-prisma@example.test' },
      { id: 'cliente-jardim', owner: 'ana', name: 'Projeto Jardim Sonoro', contact: 'jardim@example.test' },
      { id: 'cliente-leste', owner: 'bruno', name: 'Estúdio Leste', contact: 'leste@example.test' },
];

const clientAtRecord = id => ({ id, name: clients.find(client => client.id === id).name });

function fixture(id, title, artist, date, time, venueId, options = {}) {
  const venue = venues.find(item => item.id === venueId);
  const { phase = 'active', confirmedWith = null, ...values } = options;
  return {
    ...blankShow(), id, title, artist, date, time, venueId, phase, confirmedWith,
    city: venue?.city || '', address: venue?.address || '', price: null,
    artistValue: null, duration: time ? 60 : null, ...values,
  };
}

function unit(show, owner = 'ana', type = 'contract') {
  const id = 'acordo-' + show.id;
  const clientId = owner === 'ana' ? 'cliente-norte' : 'cliente-leste';
  const evidence = show.confirmedWith ? [{
    id: show.confirmedWith, by: owner, at: ANCHOR, clientAtRecord: clientAtRecord(clientId), scope: [show.id], note: '',
    ...(type === 'signal' ? { type, amount: 50000, paidAt: '2026-11-25', file: '', check: 'pending' }
      : { type, file: 'contrato-assinado-sintetico.txt' }),
  }] : [];
  show.history = [{ by: owner, at: '2026-11-20T14:00:00Z', label: 'Negociação criada', detail: 'Cenário sintético' }];
  if (show.confirmedWith) show.history.push({ by: owner, at: ANCHOR, label: 'Confirmação comercial registrada', detail: type === 'signal' ? 'Sinal informado' : 'Contrato sintético anexado' });
  if (show.phase === 'expired') show.history.push({ by: 'lab', at: '2026-11-30T12:00:00Z', label: 'Negociação expirada', detail: 'Fixture de oportunidade cuja data passou' });
  return { id, owner, clientId, total: null, terms: '', shows: [show], evidence, history: [] };
}

export function seed() {
  const packageA = fixture('pacote-a', 'Circuito Brisa · abertura', mare, '2026-12-12', '', 'aurora', { confirmedWith: 'sinal-pacote' });
  const packageB = fixture('pacote-b', 'Circuito Brisa · segunda noite', mare, '2026-11-29', '', 'estacao', { phase: 'expired' });
  const packageC = fixture('pacote-c', 'Circuito Brisa · encerramento', mare, '2026-12-19', '21:00', 'solar');
  for (const show of [packageA, packageB, packageC]) {
    show.history = [{ by: 'ana', at: ANCHOR, label: 'Negociação criada', detail: 'Pacote sintético' }];
  }
  packageA.history.push({ by: 'ana', at: ANCHOR, label: 'Confirmação comercial registrada', detail: 'Sinal abrange somente a abertura' });
  packageB.history.push({ by: 'lab', at: '2026-11-30T12:00:00Z', label: 'Negociação expirada', detail: 'Fixture de expiração parcial' });
  const state = {
    clients: structuredClone(clients),
    venues: structuredClone(venues),
    unavailability: [{ artist: luna, date: '2026-12-06', note: 'Indisponibilidade informada pela artista (cenário de teste).' }],
    deals: [
      unit(fixture('aurora', 'Festival Aurora', luna, '2026-12-02', '22:00', 'aurora', { confirmedWith: 'contrato-aurora', price: 1250000, artistValue: 740000, contact: 'palco-aurora@example.test' })),
      unit(fixture('virada', 'Virada no Mirante', luna, '2026-12-02', '03:00', 'estacao', { overnight: true, confirmedWith: 'sinal-virada', price: 960000, artistValue: 620000 }), 'ana', 'signal'),
      unit(fixture('sessao', 'Sessão Horizonte', horizonte, '2026-12-02', '18:00', 'casa')),
      unit(fixture('amanhecer', 'Palco Amanhecer', luna, '2026-12-03', '03:30', 'casa', { confirmedWith: 'contrato-amanhecer', price: 810000, artistValue: 490000 }), 'bruno'),
      unit(fixture('jardim', 'Som no Jardim', luna, '2026-12-02', '16:00', 'casa', { confirmedWith: 'sinal-jardim' }), 'bruno', 'signal'),
      unit(fixture('serra', 'Encontro da Serra', horizonte, '2026-12-05', '20:00', 'solar', { confirmedWith: 'c-serra' })),
      unit(fixture('pista', 'Pista Aberta', caio, '2026-12-08', '', 'casa'), 'bruno'),
      unit(fixture('lua', 'Noites de Lua', luna, '2026-12-09', '', 'aurora', { confirmedWith: 'c-lua' })),
      unit(fixture('terraco', 'Terraço Aberto', caio, '2026-12-15', '20:00', 'casa')),
      unit(fixture('mares', 'Encontro das Marés', mare, '2026-12-18', '19:00', 'estacao', { confirmedWith: 'c-mares' }), 'bruno'),
      unit(fixture('ano', 'Contagem da Virada', luna, '2026-12-31', '01:00', 'aurora', { overnight: true, confirmedWith: 'c-ano' })),
      unit(fixture('sem-data', 'Proposta Sala Aberta', caio, '', '', 'casa')),
      unit(fixture('expirada', 'Mostra de Novembro', horizonte, '2026-11-28', '', 'estacao', { phase: 'expired' })),
      {
        id: 'acordo-brisa', owner: 'ana', clientId: 'cliente-jardim', total: 2100000,
        terms: 'Preço global acordado, atribuição individual pendente.',
        shows: [packageA, packageB, packageC], history: [],
        evidence: [{ id: 'sinal-pacote', type: 'signal', by: 'ana', at: ANCHOR, clientAtRecord: clientAtRecord('cliente-jardim'), scope: [packageA.id], amount: 300000, paidAt: '2026-11-25', note: '', file: '', check: 'pending' }],
      },
    ],
  };
  const assignments = {
    aurora: 'lia', virada: 'lia', sessao: 'lia', amanhecer: 'ivo', jardim: 'lia',
    serra: 'external', lua: 'none', mares: 'ivo', ano: 'lia', 'pacote-a': 'lia', 'pacote-c': 'lia',
  };
  for (const deal of state.deals) {
    for (const show of deal.shows) show.productionAssignment = assignments[show.id] ?? 'unassigned';
  }
  return state;
}
