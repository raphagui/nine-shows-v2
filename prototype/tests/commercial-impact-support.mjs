import { ARTISTS, ROLES, addDeal, addEvidence, blankShow, configureEnvironment } from '../src/domain.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';
import { deliver } from '../src/production.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { position } from '../src/settlement.mjs';
import { NINE_TEAM_ID } from '../src/teams.mjs';

export function acknowledgeImpact(command) {
  try {
    return command();
  } catch (error) {
    if (!error.commercialImpact?.token) throw error;
    return command(error.commercialImpact.token);
  }
}

export function withHo05(run) {
  const roles = { ...ROLES };
  const artists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    return run(ho05Seed());
  } finally {
    configureEnvironment({ roles, artists });
  }
}

export function impactFixture(state, { payment = false, closure = false, signal = false, installments = [], quote = {} } = {}) {
  const id = 'com-fin-01';
  const deal = addDeal(state, 'samyr', {
    clientId: state.clients[0].id, terms: '', installments, shows: [{
      ...blankShow(), id, artist: 'DJ Aimi', title: 'Show de ensaio COM-FIN-01', date: '2026-12-10',
      pricingMode: 'fee', fee: '10000,00', ...quote,
    }],
  });
  const [show] = deal.shows;
  if (signal) addEvidence(state, deal, 'samyr', { type: 'signal', amount: '10000,00', paidAt: '2026-11-20', scope: [id] });
  if (payment || closure) {
    addEvidence(state, deal, 'samyr', { type: 'contract', file: 'com-fin-01.pdf', signed: true, scope: [id] });
    saveReceipt(state, id, 'admin', { amount: '10000,00', date: '2026-11-20', book: 'internal', holder: 'nine-organization',
      ...(installments.length ? { installmentId: installments[0].id } : {}),
    });
  }
  if (closure) {
    deliver(state, id, 'admin');
    payAvailable(state, id, 'admin');
    closeAgreed(state, id, 'admin');
  }
  return { id, deal, show };
}

export function payAvailable(state, id, actor, viewTeamId = NINE_TEAM_ID) {
  for (const { line } of position(state, id, { viewTeamId }).rows) {
    const p = position(state, id, { viewTeamId });
    const quote = agreedQuote(p, p.rows.find(row => row.line === line));
    if (quote) payAgreed(state, id, actor, { line, quote, date: '2026-11-21' });
  }
}
