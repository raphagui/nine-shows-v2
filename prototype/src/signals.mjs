import { isDate } from './domain.mjs';

export function signalScope(deal, evidence) {
  if (!evidence?.id || evidence.type !== 'signal' ||
      deal.evidence.filter(e => e.id === evidence.id).length !== 1) return [];
  let scope = evidence.scope;
  if (!Array.isArray(scope) || !scope.length || new Set(scope).size !== scope.length ||
      !scope.every(id => deal.shows.some(s => s.id === id))) return [];
  if (evidence.scopeHistory != null && !Array.isArray(evidence.scopeHistory)) return [];
  for (const revision of evidence.scopeHistory ?? []) {
    if (!revision || revision.signalId !== evidence.id || !revision.requestId || !revision.at ||
        ![deal.owner,'admin'].includes(revision.by) || !Array.isArray(revision.before) ||
        !Array.isArray(revision.after) || revision.before.length !== scope.length ||
        !scope.every((id,i) => revision.before[i] === id && revision.after[i] === id) ||
        revision.after.length !== scope.length + 1 || scope.includes(revision.after.at(-1)) ||
        !deal.shows.some(s => s.id === revision.after.at(-1))) return [];
    scope = revision.after;
  }
  return scope;
}

const originNames = {book:'classificação da origem', holder:'titular efetivo', originShow:'apresentação de origem'};
export function originConflicts(evidence, entry) {
  const proof = evidence.receiptOrigin ?? {};
  return Object.keys(originNames).filter(key => proof[key] && proof[key] !== 'unknown' &&
    entry[key] && entry[key] !== 'unknown' && entry[key] !== proof[key]).map(key => originNames[key]);
}

// A conta contratual usa o extrato. Esta projeção decide se o vínculo pode sustentar crédito individual.
export function receiptLink(deal, entry, signalId = entry.signalId) {
  if (signalId == null) {
    const reviews = deal.receiptReviews ?? [];
    const claimed = reviews.some(r => r.receiptId === (entry.legacyKey ?? entry.id) && r.status === 'confirmed' &&
      reviews.findLast(other => other.signalId === r.signalId) === r);
    const lost = claimed || (entry.sourceOfOrigin === 'signal-review' && !entry.linkRevision);
    return {scope:deal.shows.map(s => s.id), issue:lost ? 'Vínculo a conferir: falta o ID do sinal que originou o depósito.' : ''};
  }
  const evidence = deal.evidence.find(e => e.id === signalId);
  const scope = signalScope(deal,evidence);
  if (!scope.length) return {scope:[], issue:'Vínculo a conferir: o sinal ou sua abrangência não é válido neste acordo.'};
  if ((deal.receipts ?? []).some(other => other !== entry && !other.voided && other.signalId === signalId))
    return {scope,issue:'Vínculo a conferir: há mais de um depósito para o mesmo sinal.'};
  if (!entry.id || !Number.isSafeInteger(entry.amount) || entry.amount <= 0 || !isDate(entry.date))
    return {scope,issue:'Vínculo a conferir: confira a identidade, o valor e a data do extrato.'};
  const conflicts = originConflicts(evidence,entry);
  return {scope,issue:conflicts.length ? 'Vínculo a conferir: extrato e sinal divergem em ' + conflicts.join(' e ') + '.' : ''};
}

export function signalConference(deal, evidence) {
  const linked = (deal.receipts ?? []).filter(entry => evidence.id && entry.signalId === evidence.id);
  const active = linked.filter(entry => !entry.voided);
  const history = (deal.receiptReviews ?? []).filter(item => item.signalId === evidence.id);
  const review = history.at(-1);
  const receipt = active[0];
  const issue = !signalScope(deal,evidence).length ? 'Vínculo a conferir: abrangência ou identidade do sinal inválida.' :
    receipt ? receiptLink(deal,receipt).issue : '';
  const confirmed = !issue && receipt || null;
  const incoherent = Boolean(issue);
  const prior = review?.status ?? evidence.check;
  const status = confirmed ? 'confirmed' : !incoherent && prior === 'missing' ? 'missing' : 'pending';
  const returned = status === 'pending' && !incoherent && linked.some(entry => entry.voided &&
    (entry.voided.at === review?.at || review?.status === 'confirmed'));
  return { evidence, status, confirmed, incoherent, issue, returned, review, history };
}

export const showSignals = (deal, showId) => deal.evidence.filter(entry => entry.type === 'signal' &&
  (showId == null || signalScope(deal,entry).includes(showId))).map(entry => signalConference(deal, entry));

export function signalLabel({ status, returned, incoherent }) {
  if (incoherent) return 'Vínculo do sinal a conferir';
  if (returned) return 'Devolvido à conferência';
  return { confirmed: 'Recebimento confirmado', missing: 'Sinal não localizado', pending: 'Aguardando conferência' }[status];
}

export function reusableSignal(deal, evidence, show) {
  return show?.phase === 'active' && !show.confirmedWith && evidence.type === 'signal' &&
    Number.isSafeInteger(evidence.amount) && evidence.amount > 0 && isDate(evidence.paidAt) &&
    !evidence.historical && evidence.clientAtRecord?.id === deal.clientId &&
    signalScope(deal,evidence).length > 0 && !signalScope(deal,evidence).includes(show.id) &&
    !signalConference(deal,evidence).incoherent;
}
