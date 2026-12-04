import { isDate } from './domain.mjs';

export function signalConference(deal, evidence) {
  const linked = (deal.receipts ?? []).filter(entry => entry.signalId === evidence.id);
  const active = linked.filter(entry => !entry.voided);
  const history = (deal.receiptReviews ?? []).filter(item => item.signalId === evidence.id);
  const review = history.at(-1);
  const receipt = active[0];
  const confirmed = active.length === 1 && receipt.id && Number.isSafeInteger(receipt.amount) && receipt.amount > 0 && isDate(receipt.date)
    ? receipt : null;
  const incoherent = active.length > 0 && !confirmed;
  const prior = review?.status ?? evidence.check;
  const status = confirmed ? 'confirmed' : !incoherent && prior === 'missing' ? 'missing' : 'pending';
  const returned = status === 'pending' && !incoherent && linked.some(entry => entry.voided &&
    (entry.voided.at === review?.at || review?.status === 'confirmed'));
  return { evidence, status, confirmed, incoherent, returned, review, history };
}

export const showSignals = (deal, showId) => deal.evidence.filter(entry => entry.type === 'signal' &&
  (showId == null || entry.scope.includes(showId))).map(entry => signalConference(deal, entry));

export function signalLabel({ status, returned, incoherent }) {
  if (incoherent) return 'Vínculo do sinal a conferir';
  if (returned) return 'Devolvido à conferência';
  return { confirmed: 'Recebimento confirmado', missing: 'Sinal não localizado', pending: 'Aguardando conferência' }[status];
}
