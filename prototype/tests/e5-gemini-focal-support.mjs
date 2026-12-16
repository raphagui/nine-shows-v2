import { addDeal, blankShow } from '../src/domain.mjs';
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
