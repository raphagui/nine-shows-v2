import { saveTerms } from '../src/economics.mjs';
import { addDeal, addEvidence, blankShow } from '../src/domain.mjs';
import { actorWithContext, NINE_TEAM_ID, updatePersonAccess } from '../src/teams.mjs';

export const fee = amount => ({ pricingMode: 'fee', fee: amount });
export const extTeam = 'team-alexia';
export const external = actorWithContext('matheus', extTeam);
export const scope = (state, artist) => updatePersonAccess(state, 'admin', 'samyr', NINE_TEAM_ID, {
  active: true, roles: ['seller'], artists: [artist], artistScopeMode: 'selected',
});

export function packageFixture(state, { individual = false, secondArtist = 'DJ Alexia' } = {}) {
  const deal = addDeal(state, 'samyr', {
    clientId: state.clients[0].id, terms: '',
    priceMode: individual ? 'individual' : 'package', ...(individual ? {} : { total: '20000' }),
    shows: [
      { ...blankShow(), id: 'focal-a', artist: 'DJ Aimi', title: 'Apresentação de ensaio A', date: '2026-12-10', ...fee('10000') },
      { ...blankShow(), id: 'focal-b', artist: secondArtist, title: 'Apresentação de ensaio B', date: '2026-12-12', ...fee('10000') },
    ],
  });
  const [a, b] = deal.shows;
  return { deal, a, b };
}

export function externalCommission(state) {
  const id = 'focal-external-commission';
  const deal = addDeal(state, 'samyr', {
    clientId: state.clients[0].id, terms: '',
    shows: [{ ...blankShow(), id, artist: 'DJ Alexia', title: 'Comissão em ensaio externo', date: '2026-12-18', ...fee('10000') }],
  });
  const contract = addEvidence(state, deal, 'samyr', { type: 'contract', scope: [id], signed: true, file: 'ensaio.pdf' });
  contract.at = '2026-11-15T12:00:00.000Z';
  saveTerms(state, id, 'admin', {
    scope: 'external', sold: '2026-11-15', fee: '0', commission: '10', commissionDue: true,
    commissionPerson: 'ho05-peterson', holder: 'org-team-alexia', payer: 'org-team-alexia',
    agreed: true, reason: 'Comissão específica do vendedor credor no ensaio',
  });
  return { deal, show: deal.shows[0], id };
}
