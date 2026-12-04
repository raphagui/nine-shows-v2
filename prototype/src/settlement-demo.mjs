import { ARTISTS, blankShow } from './domain.mjs';
import { financeAccess, peopleCatalog, saveEntry } from './production.mjs';
import { classify, requireValue, saveParty, saveTerms, saveVersion, versions } from './economics.mjs';

export function installExamples(state, role) {
  requireValue(financeAccess(role), 'Exemplos disponíveis ao Financeiro e ADMIN.');
  if (state.deals.some((d) => d.id === 'p03-encontro')) return;
  const named = (name, destination) =>
    peopleCatalog(state).find((p) => p.name === name)?.id ??
    saveParty(state, role, { name, destination, destinationType: 'pix' });
  const payer = named('Operadora Palco · laboratório', 'PALCO-TESTE');
  const music = named('Nine Music', 'MUSIC-TESTE');
  const partner = named('Coletivo Vereda', 'VEREDA-TESTE');
  const feePerson = 'nine-organization';
  if (!peopleCatalog(state).find((p) => p.id === feePerson).destination)
    saveParty(state, role, { personId: feePerson, destination: 'NINE-SHOWS-TESTE', destinationType: 'pix' });
  for (const artist of ARTISTS.slice(0, 2)) {
    if (versions(state, artist).length) continue;
    const own = named(artist, artist.split(' ')[0] + '-TESTE');
    saveVersion(state, artist, role, {
      effective: '2026-01-01',
      artistPayee: own,
      shares: [
        { personId: own, percent: '60' },
        { personId: music, percent: '25' },
        { personId: partner, percent: '15' },
      ],
    });
  }
  function fixture(id, title, artist, price, composition) {
    return {
      ...blankShow(),
      id,
      title,
      artist,
      price,
      composition,
      date: '2026-11-29',
      time: '20:00',
      phase: 'active',
      city: 'Campinas · SP',
      confirmedWith: 'contrato-' + id,
      productionAssignment: 'lia',
      history: [],
    };
  }
  const concert = fixture('p03-palco', 'Noite de Veredas', ARTISTS[0], 1000000, {
    mode: 'breakdown',
    fee: 700000,
    logistics: 300000,
  });
  const a = fixture('p03-a', 'Circuito Cedro · abertura', ARTISTS[0], null, {
    mode: 'global',
    fee: null,
    logistics: null,
  });
  const b = fixture('p03-b', 'Circuito Cedro · encerramento', ARTISTS[1], null, {
    mode: 'global',
    fee: null,
    logistics: null,
  });
  b.date = '2026-11-30';
  for (const [id, shows, total] of [
    ['p03-encontro', [concert], null],
    ['p03-circuito', [a, b], 500000],
  ]) {
    state.deals.push({
      id,
      shows,
      total,
      owner: 'ana',
      clientId: state.clients[0]?.id,
      history: [],
      terms: 'Acordo sintético P03',
      installments: [{ id: 'parcela-' + id, amount: total ?? concert.price, date: '2026-11-28' }],
      evidence: shows.map((s) => ({
        id: s.confirmedWith,
        type: 'contract',
        scope: [s.id],
        by: 'ana',
        at: '2026-01-10T15:00:00Z',
        file: 'contrato-sintetico.txt',
      })),
    });
    for (const s of shows)
      saveTerms(state, s.id, role, {
        scope: 'internal',
        payer,
        holder: payer,
        sold: '2026-01-10',
        fee: '10',
        feePerson,
        commission: '10',
        commissionPerson: 'bia',
        reason: 'Condições fictícias do laboratório',
      });
  }
  saveEntry(state, concert.id, role, 'financeiro', {
    requestId: 'p03-transporte',
    kind: 'expense',
    description: 'Transporte da equipe',
    receiverId: 'rui',
    amount: '2500',
  });
  classify(state, concert.id, role, {
    entryId: 'p03-transporte',
    category: 'logistics',
    reason: 'Transporte contratado para este Show',
  });
  saveEntry(state, concert.id, role, 'financeiro', {
    requestId: 'p03-equipe',
    kind: 'team',
    personId: 'ivo',
    description: 'Operação de palco',
    amount: '800',
  });
}
