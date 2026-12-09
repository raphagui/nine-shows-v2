import { amountInput, cents, findShow, installmentBase, isDate, uid } from './domain.mjs';
import { canEditFinance, person } from './production.mjs';
import { originConflicts, receiptLink, showSignals } from './signals.mjs';

const text = value => String(value ?? '').trim();
const stamp = by => ({ by, at: new Date().toISOString() });
const sum = entries => entries.reduce((total, entry) => total + BigInt(entry.amount ?? 0), 0n);
const fail = (message, field) => { throw Object.assign(new Error(message), { field }); };
export const receiptKey = entry => entry.legacyKey ?? entry.id;
const all = deal => deal.receipts ?? [];
const active = deal => all(deal).filter(entry => !entry.voided);
const installmentIds = deal => (deal.installments ?? []).map((item, index) => ({ ...item, id: item.id || 'anterior-' + (index + 1) }));

export function importLegacyReceipts(state) {
  for (const [showId, record] of Object.entries(state.production ?? {})) {
    const deal = findShow(state, showId)?.deal;
    if (!deal || !record.receipts?.length) continue;
    deal.receipts ??= [];
    for (const entry of record.receipts) {
      const legacyKey = JSON.stringify([showId, entry.id]);
      if (!deal.receipts.some(item => item.legacyKey === legacyKey)) {
        deal.receipts.push({ originShow: showId, installmentId: null, ...entry, legacyKey });
      }
    }
  }
  return state;
}

export function receiptHolder(deal, state = null) {
  const holders = deal.shows.map(s => {
    const terms = s.economicTerms?.at(-1);
    if (terms) return terms.scope === 'internal' ? terms.holder : null;
    if (state && s.confirmedWith) {
      const profile = state.artistProfiles?.[s.artist]?.at(-1);
      const scope = s.financeScope || 'unknown';
      if (scope === 'internal' && profile?.defaultHolder && person(state, profile.defaultHolder)) {
        return profile.defaultHolder;
      }
    }
    return null;
  });
  return holders[0] && holders.every(id => id === holders[0]) ? holders[0] : null;
}

export function accountReceipts(deal, show, state = null) {
  const plan = installmentIds(deal);
  const entries = active(deal);
  const total = installmentBase(deal, show);
  const received = sum(entries);
  const links = entries.filter(entry => !plan.some(item => item.id === entry.installmentId));
  const signals = showSignals(deal);
  const pending = signals.some(item => item.status === 'pending');
  const shared = deal.shows.length > 1;
  const planSum = sum(plan);
  const accountRemaining = total == null ? null : BigInt(total) - received;
  // PF-C07: depósitos confirmados sem vínculo explícito a parcela (ex.: sinal criado no Comercial)
  // abatem parcelas elegíveis quando fazem parte do plano negociado, sem criar fatos duplicados
  // e sem abater duas vezes quando o plano representa apenas o saldo posterior ao sinal.
  const unlinkedTotal = sum(links);
  const unplanned = total != null && planSum < BigInt(total) ? BigInt(total) - planSum : 0n;
  let creditPool = unlinkedTotal > unplanned ? unlinkedTotal - unplanned : 0n;
  const holder = receiptHolder(deal, state);
  const rawInstallments = plan.map((item, index) => {
    const explicit = sum(entries.filter(entry => entry.installmentId === item.id));
    let credited = 0n;
    if (item.amount != null && creditPool > 0n) {
      const need = BigInt(item.amount) - explicit;
      if (need > 0n) {
        credited = creditPool < need ? creditPool : need;
        creditPool -= credited;
      }
    }
    const allocated = explicit + credited;
    const remaining = item.amount == null ? null : BigInt(item.amount) - allocated;
    return { ...item, index, explicit, credited, allocated, remaining };
  });
  const installments = rawInstallments.map(item => {
    const allowed =
      item.remaining > 0n &&
      !pending &&
      creditPool === 0n &&
      (accountRemaining == null || accountRemaining > 0n);
    const quote = allowed
      ? JSON.stringify([item.id, item.amount, String(item.remaining), item.date, item.percent, total, holder])
      : '';
    return { ...item, quote };
  });
  return {
    total, received, remaining: accountRemaining,
    entries: all(deal), links, signals, pending,
    installments,
    shared,
  };
}

export function suggestSignalInstallment(deal, account, evidence) {
  if (evidence.installmentId) return evidence.installmentId;
  const open = (account.installments ?? []).filter(i => i.remaining != null && i.remaining > 0n);
  if (!open.length) return '';
  const planSum = sum(account.installments ?? []);
  const total = account.total;
  const amt = BigInt(evidence.amount ?? 0);
  // Se o plano representa apenas o saldo além do sinal, não pré-vincular automaticamente
  if (total != null && planSum + amt <= BigInt(total)) return '';
  const exact = open.find(i => i.remaining === amt);
  return (exact ?? open[0]).id;
}

function accountFor(state, showId, role) {
  const found = findShow(state, showId);
  if (!canEditFinance(role, found?.show)) fail('Recebimentos fora do seu escopo de edição.');
  return found;
}

function receiptFields(deal, input, prior) {
  const amount = cents(prior && !Object.hasOwn(input, 'amount') ? amountInput(prior.amount) : input.amount);
  if (!(amount > 0)) fail('Informe um valor recebido maior que zero.', 'amount');
  const date = prior && !Object.hasOwn(input, 'date') ? prior.date : input.date;
  if (!isDate(date)) fail('Informe a data em que o dinheiro foi recebido.', 'date');
  const installmentId = text(Object.hasOwn(input, 'installmentId') ? input.installmentId : prior?.installmentId);
  if (installmentId && !installmentIds(deal).some(item => item.id === installmentId) && installmentId !== prior?.installmentId) {
    fail('A parcela mudou. Confira o acordo antes de salvar.');
  }
  return { amount, date, note: text(Object.hasOwn(input, 'note') ? input.note : prior?.note), installmentId: installmentId || null };
}

export const receiptBooks = {
  unknown: 'Origem a conferir',
  internal: 'Recebido internamente',
  external: 'Recebido externamente',
};

// Só os campos explicitamente identificados alteram o registro. Omissão preserva inclusive o legado.
function originPatch(state, deal, input, prior = {}) {
  const patch = {};
  if (input.book && input.book !== prior.book) {
    if (!Object.hasOwn(receiptBooks,input.book)) fail('Confira a origem do recebimento.', 'book');
    patch.book = input.book;
  }
  if (Object.hasOwn(input,'holder') && text(input.holder) !== text(prior.holder)) {
    const holder = text(input.holder) || null;
    if (holder && !person(state,holder)) fail('Titular de recebimento indisponível.', 'holder');
    patch.holder = holder;
  }
  if (Object.hasOwn(input,'originShow') && text(input.originShow) !== text(prior.originShow)) {
    const originShow = text(input.originShow) || null;
    if (originShow && !deal.shows.some(s => s.id === originShow)) fail('Apresentação de origem fora do acordo.', 'originShow');
    patch.originShow = originShow;
  }
  return patch;
}

export function saveReceipt(state, showId, role, input) {
  const { deal } = accountFor(state, showId, role);
  const prior = input.receiptId ? active(deal).find(entry => receiptKey(entry) === input.receiptId) : undefined;
  if (input.receiptId && !prior) fail('Registro de recebimento indisponível.');
  const originOnly = Boolean(prior && input.originOnly);
  const id = prior?.id ?? (text(input.requestId) || uid());
  if (!prior && all(deal).some(entry => entry.id === id)) return;
  const fields = originOnly
    ? { amount: prior.amount, date: prior.date, note: text(prior.note), installmentId: prior.installmentId ?? null }
    : receiptFields(deal, input, prior);
  const origin = originPatch(state,deal,input,prior);
  const knownBook = Boolean(prior?.book && prior.book !== 'unknown');
  const knownHolder = Boolean(prior?.holder);
  const knownOriginShow = Boolean(prior?.originShow);
  const mutatesKnownOrigin = Boolean(
    prior &&
    (('book' in origin && knownBook && origin.book !== prior.book) ||
      ('holder' in origin && knownHolder && origin.holder !== prior.holder) ||
      ('originShow' in origin && knownOriginShow && origin.originShow !== prior.originShow)),
  );
  const fillsMissingOrigin = Boolean(
    prior &&
    ((!knownBook && origin.book && origin.book !== 'unknown') ||
      (!knownHolder && origin.holder) ||
      (!knownOriginShow && origin.originShow)),
  );
  const simpleComplement = Boolean(originOnly && fillsMissingOrigin && !mutatesKnownOrigin);
  if (prior && !simpleComplement && !text(input.reason)) fail('Informe o motivo da correção.', 'reason');
  if (prior && !Object.keys(origin).length && fields.amount === prior.amount && fields.date === prior.date &&
    fields.note === text(prior.note) && fields.installmentId === (prior.installmentId ?? null)) return;
  const reason = text(input.reason) || (simpleComplement ? 'Origem e titular conferidos' : '');
  const entry = { ...prior, id, ...fields, ...origin, ...stamp(role),
    ...(prior ? { previous: prior, reason } : {}) };
  deal.receipts = prior ? all(deal).map(item => item === prior ? entry : item) : [...all(deal), entry];
}

export function markReceived(state, showId, role, input) {
  const { deal, show } = accountFor(state, showId, role);
  if (input.requestId && all(deal).some(entry => entry.id === input.requestId)) return;
  const installment = accountReceipts(deal, show, state).installments.find(item => item.id === input.installmentId);
  if (!installment?.quote || installment.quote !== input.quote) {
    fail('Confira o saldo da parcela e os sinais ou vínculos pendentes antes de registrar.');
  }
  saveReceipt(state, showId, role, { ...input, amount: amountInput(installment.remaining) });
}

export function undoReceipt(state, showId, role, input) {
  const { deal } = accountFor(state, showId, role);
  const entry = active(deal).find(item => receiptKey(item) === input.receiptId);
  if (!entry || !input.onlyWrongRecord || !text(input.reason)) {
    fail('Confirme que o recebimento anotado não ocorreu e informe o motivo.');
  }
  const event = stamp(role);
  deal.receipts = all(deal).map(item => item === entry ? { ...item, voided: { ...event, note: text(input.reason) } } : item);
  if (entry.signalId) {
    deal.receiptReviews = [...(deal.receiptReviews ?? []), { ...event, signalId: entry.signalId, status: 'pending' }];
  }
}

export function receiptAssignments(entry, deal) {
  const original=deal?.unitaryOrigin;
  const recorded=entry.attributions?.at(-1)?.values;
  if (recorded) return recorded;
  return original?.receipts?.includes(receiptKey(entry)) ? {[original.showId]:entry.amount} : {};
}

export function eligibleForSignal(entry, evidence, scope = evidence.scope, deal) {
  const values = receiptAssignments(entry,deal);
  return !entry.voided && !entry.signalId &&
    Object.entries(values).every(([id, amount]) => !amount || Array.isArray(scope) && scope.includes(id));
}

export function reviewSignal(state, showId, role, input) {
  const { deal, show } = accountFor(state, showId, role);
  const current = accountReceipts(deal, show, state).signals.find(item => item.evidence.id === input.signalId);
  if (!current) fail('Sinal fora do acordo.');
  if (current.confirmed) return;
  if (current.incoherent) fail('Confira os recebimentos vinculados a este sinal antes de registrar a conferência.');
  if (!['confirmed', 'missing', 'pending'].includes(input.status)) fail('Escolha o resultado da conferência.');
  if (input.status === 'confirmed') {
    const existing = input.existingId && active(deal).find(item => receiptKey(item) === input.existingId && !item.signalId);
    if (input.existingId && !existing) fail('Recebimento indisponível para vínculo.');
    const { evidence } = current;
    if (existing) {
      const check = receiptLink(deal,existing,evidence.id);
      if (check.issue) fail(check.issue);
      if (!eligibleForSignal(existing, evidence,check.scope,deal)) fail('O depósito já possui atribuição fora do escopo deste sinal.');
      const installmentId = text(input.installmentId) || existing.installmentId;
      if (installmentId && !installmentIds(deal).some(item => item.id === installmentId)) fail('Parcela indisponível.');
      const linked = { ...existing, installmentId, signalId: evidence.id,
        previous: existing, reason: 'Vínculo confirmado na conferência do sinal' };
      deal.receipts = all(deal).map(item => item === existing ? linked : item);
    } else {
      const fields = receiptFields(deal, {
        amount: amountInput(evidence.amount), date: evidence.paidAt, installmentId: input.installmentId,
      });
      const proof = evidence.receiptOrigin ?? {};
      const facts = {book:input.book || proof.book,holder:input.holder || proof.holder,originShow:input.originShow || proof.originShow};
      const origin = {book:'unknown',holder:null,originShow:null,...originPatch(state,deal,facts)};
      if (originConflicts(evidence,origin).length) fail('A origem diverge da referência documentada do sinal. Confira o depósito.');
      deal.receipts = [...all(deal), {
        id: uid(), ...fields, ...origin, sourceOfOrigin: 'signal-review', ...stamp(role), signalId: evidence.id,
      }];
    }
  } else if (current.status === input.status) {
    return;
  }
  deal.receiptReviews = [...(deal.receiptReviews ?? []),
    { ...stamp(role), signalId: input.signalId, status: input.status,
      ...(input.status === 'confirmed' ? { receiptId: receiptKey(active(deal).find(e => e.signalId === input.signalId)) } : {}) }];
}


export function reviseReceiptLink(state, showId, role, input) {
  const {deal} = accountFor(state,showId,role);
  const entry = active(deal).find(e => receiptKey(e) === input.receiptId);
  if (!entry || !text(input.reason)) fail('Identifique o recebimento e o motivo da correção do vínculo.');
  const target = text(input.signalId) || null;
  if ((entry.signalId ?? null) === target && !receiptLink(deal,entry).issue) return;
  if (target) {
    const check = receiptLink(deal,entry,target);
    if (check.issue) fail(check.issue);
    const assigned = receiptAssignments(entry,deal);
    if (Object.keys(assigned).some(id => assigned[id] && !check.scope.includes(id)))
      fail('O depósito possui atribuição fora do escopo deste sinal.');
  }
  const event = stamp(role);
  const changed = {...entry,signalId:target,previous:entry,reason:text(input.reason),linkRevision:event};
  deal.receipts = all(deal).map(e => e === entry ? changed : e);
  deal.receiptReviews = [...(deal.receiptReviews ?? []),
    ...[...new Set([entry.signalId,...(deal.receiptReviews ?? []).filter(r =>
      r.receiptId === receiptKey(entry) && r.status === 'confirmed' &&
      deal.receiptReviews.findLast(other => other.signalId === r.signalId) === r).map(r => r.signalId)])]
      .filter(id => id && id !== target).map(signalId => ({...event,signalId,receiptId:receiptKey(entry),status:'pending',reason:changed.reason})),
    ...(target ? [{...event,signalId:target,receiptId:receiptKey(entry),status:'confirmed',reason:changed.reason}] : [])];
}
