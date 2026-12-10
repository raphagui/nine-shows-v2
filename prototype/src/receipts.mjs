import { amountInput, cents, commercialValue, findShow, installmentBase, isDate, uid } from './domain.mjs';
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
    if (s.confirmedEconomicSnapshot) {
      return s.confirmedEconomicSnapshot.scope === 'internal' ? s.confirmedEconomicSnapshot.holder : null;
    }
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
  // PF-C07 / PF-I01:
  // 1) Depósitos confirmados sem vínculo explícito abatem parcelas elegíveis quando fazem parte do plano
  //    negociado (sem abater duas vezes planos que representam apenas o saldo posterior ao sinal).
  // 2) Excedente de parcela (ex.: sinal de R$ 700 vinculado à 1ª parcela de R$ 500 em plano 500+1000)
  //    flui de forma derivada para as próximas parcelas abertas, preservando o fato único e sem permitir
  //    que o comando ordinário ultrapasse o saldo restante do acordo.
  const explicitByInst = plan.map(item => sum(entries.filter(entry => entry.installmentId === item.id)));
  const openNeedTotal = plan.reduce((acc, item, idx) => {
    if (item.amount == null) return acc;
    const need = BigInt(item.amount) - explicitByInst[idx];
    return need > 0n ? acc + need : acc;
  }, 0n);
  let overflowAvailable = 0n;
  const overflowByInst = plan.map((item, idx) => {
    if (item.amount == null) return 0n;
    const over = explicitByInst[idx] - BigInt(item.amount);
    if (over > 0n) {
      overflowAvailable += over;
      return over;
    }
    return 0n;
  });
  const unlinkedTotal = sum(links);
  const unplanned = total != null && planSum < BigInt(total) ? BigInt(total) - planSum : 0n;
  const unlinkedCredit = unlinkedTotal > unplanned ? unlinkedTotal - unplanned : 0n;
  const overflowToAbsorb = overflowAvailable < openNeedTotal ? overflowAvailable : openNeedTotal;
  let overflowPool = overflowToAbsorb;
  let unlinkedPool = unlinkedCredit;
  // Desconta proporcionalmente/em ordem o excedente que realmente fluiu para parcelas posteriores
  let remainingAbsorbed = overflowToAbsorb;
  const absorbedFromInst = overflowByInst.map(over => {
    const take = over < remainingAbsorbed ? over : remainingAbsorbed;
    remainingAbsorbed -= take;
    return take;
  });
  const holder = receiptHolder(deal, state);
  const rawInstallments = plan.map((item, index) => {
    const explicit = explicitByInst[index];
    const effectiveExplicit = explicit - absorbedFromInst[index];
    let credited = 0n;
    if (item.amount != null) {
      let need = BigInt(item.amount) - effectiveExplicit;
      if (need > 0n && overflowPool > 0n) {
        const fromOverflow = overflowPool < need ? overflowPool : need;
        credited += fromOverflow;
        overflowPool -= fromOverflow;
        need -= fromOverflow;
      }
      if (need > 0n && unlinkedPool > 0n) {
        const fromUnlinked = unlinkedPool < need ? unlinkedPool : need;
        credited += fromUnlinked;
        unlinkedPool -= fromUnlinked;
      }
    }
    const allocated = effectiveExplicit + credited;
    const remaining = item.amount == null ? null : BigInt(item.amount) - allocated;
    const payable =
      remaining == null
        ? null
        : remaining <= 0n
          ? 0n
          : accountRemaining != null && remaining > accountRemaining
            ? (accountRemaining > 0n ? accountRemaining : 0n)
            : remaining;
    return { ...item, index, explicit, credited, allocated, remaining, payable };
  });
  const installments = rawInstallments.map(item => {
    const allowed =
      item.payable != null &&
      item.payable > 0n &&
      !pending &&
      unlinkedPool === 0n &&
      (accountRemaining == null || accountRemaining > 0n);
    const quote = allowed
      ? JSON.stringify([item.id, item.amount, String(item.payable), item.date, item.percent, total, holder])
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

function showIndividualPrice(deal, show) {
  const recorded = deal.showPrices?.at(-1)?.values?.[show.id];
  if (recorded != null) return recorded;
  return commercialValue(show);
}

function showEffectiveScope(show) {
  return show.economicTerms?.at(-1)?.scope ?? show.confirmedEconomicSnapshot?.scope ?? show.financeScope ?? 'unknown';
}

function autoAttributeEntry(deal, entry, role) {
  if (!deal || deal.shows.length <= 1 || !entry || entry.voided || entry.attributions?.length) return;
  const link = receiptLink(deal, entry);
  if (link.issue) return;
  const scope = link.scope;
  const activeOthers = active(deal).filter(e => e !== entry);
  const priorAssignedTo = showId => activeOthers.reduce((acc, e) => {
    const vals = receiptAssignments(e, deal);
    const totalVal = Object.values(vals).reduce((n, v) => n + BigInt(v ?? 0), 0n);
    if (totalVal > BigInt(e.amount)) return acc;
    return acc + BigInt(vals[showId] ?? 0);
  }, 0n);

  const internalShows = deal.shows.filter(s => s.phase !== 'canceled' && scope.includes(s.id) && showEffectiveScope(s) === 'internal');
  const externalShows = deal.shows.filter(s => s.phase !== 'canceled' && scope.includes(s.id) && ['external', 'none'].includes(showEffectiveScope(s)));

  if (entry.book === 'internal' && entry.holder === 'nine-organization' && internalShows.length === 1) {
    const sInt = internalShows[0];
    const grossInt = showIndividualPrice(deal, sInt);
    if (grossInt == null) return;
    const rawNeedInt = BigInt(grossInt) - priorAssignedTo(sInt.id);
    const needInt = rawNeedInt > 0n ? rawNeedInt : 0n;
    const amt = BigInt(entry.amount);
    if (amt <= needInt && amt > 0n) {
      entry.attributions = [{ id: uid(), values: { [sInt.id]: Number(amt) }, reason: 'Recebimento confirmado na Nine Shows', ...stamp(role) }];
      return;
    }
    if (externalShows.length === 1) {
      const sExt = externalShows[0];
      const grossExt = showIndividualPrice(deal, sExt);
      if (grossExt == null) return;
      const rawNeedExt = BigInt(grossExt) - priorAssignedTo(sExt.id);
      const needExt = rawNeedExt > 0n ? rawNeedExt : 0n;
      const remainder = amt - needInt;
      if (remainder > 0n && remainder <= needExt) {
        const values = {};
        if (needInt > 0n) values[sInt.id] = Number(needInt);
        values[sExt.id] = Number(remainder);
        entry.attributions = [{
          id: uid(),
          values,
          reason: needInt > 0n
            ? 'Recebimento na Nine com parcela de terceiros em trânsito'
            : 'Recebimento na Nine referente a terceiros em trânsito',
          ...stamp(role),
        }];
      }
    }
    return;
  }

  if (entry.book === 'external' && externalShows.length === 1) {
    const sExt = externalShows[0];
    const grossExt = showIndividualPrice(deal, sExt);
    if (grossExt == null) return;
    const rawNeedExt = BigInt(grossExt) - priorAssignedTo(sExt.id);
    const needExt = rawNeedExt > 0n ? rawNeedExt : 0n;
    const amt = BigInt(entry.amount);
    if (amt > 0n && amt <= needExt) {
      entry.attributions = [{ id: uid(), values: { [sExt.id]: Number(amt) }, reason: 'Recebimento confirmado na equipe externa', ...stamp(role) }];
      return;
    }
    // PF-I11: se o depósito externo ultrapassa a parte externa e há 1 única apresentação Nine no escopo,
    // atribui o excedente inequivocamente (sem presumir repasse ocorrido — o repasse será confirmado à parte).
    if (internalShows.length === 1) {
      const sInt = internalShows[0];
      const grossInt = showIndividualPrice(deal, sInt);
      if (grossInt == null) return;
      const rawNeedInt = BigInt(grossInt) - priorAssignedTo(sInt.id);
      const needInt = rawNeedInt > 0n ? rawNeedInt : 0n;
      const remainder = amt - needExt;
      if (remainder > 0n && remainder <= needInt) {
        const values = {};
        if (needExt > 0n) values[sExt.id] = Number(needExt);
        values[sInt.id] = Number(remainder);
        entry.attributions = [{
          id: uid(),
          values,
          reason: needExt > 0n
            ? 'Recebimento na equipe externa com parte pertencente à operação Nine'
            : 'Recebimento na equipe externa referente à operação Nine',
          ...stamp(role),
        }];
      }
    }
  }
}

export function saveReceipt(state, showId, role, input) {
  if (!input.receiptId && input.destChoice === 'split') {
    return saveSplitReceipt(state, showId, role, input);
  }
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
  // PF-I05: no-op (salvar sem alterar nenhum campo) nunca exige motivo
  if (prior && !Object.keys(origin).length && fields.amount === prior.amount && fields.date === prior.date &&
    fields.note === text(prior.note) && fields.installmentId === (prior.installmentId ?? null)) return;
  if (prior && !simpleComplement && !text(input.reason)) fail('Informe o motivo da correção.', 'reason');
  const reason = text(input.reason) || (simpleComplement ? 'Origem e titular conferidos' : '');
  const entry = { ...prior, id, ...fields, ...origin, ...stamp(role),
    ...(prior ? { previous: prior, reason } : {}) };
  if (input.autoAttribute) autoAttributeEntry(deal, entry, role);
  deal.receipts = prior ? all(deal).map(item => item === prior ? entry : item) : [...all(deal), entry];
}

export function saveSplitReceipt(state, showId, role, input) {
  const { deal } = accountFor(state, showId, role);
  const req = text(input.requestId) || uid();
  const idNine = req + ':nine';
  const idExt = req + ':ext';
  if (all(deal).some(e => e.id === idNine || e.id === idExt)) return;
  const fields = receiptFields(deal, input, null);
  const partNine = cents(input.splitNine);
  const partExt = cents(input.splitExternal);
  if (!(partNine > 0) || !(partExt > 0)) {
    fail('Informe valores positivos para a parte na Nine Shows e para a parte na equipe externa.', 'splitNine');
  }
  if (BigInt(partNine) + BigInt(partExt) !== BigInt(fields.amount)) {
    fail('A soma das partes (' + amountInput(BigInt(partNine) + BigInt(partExt)) + ') deve ser igual ao valor recebido (' + amountInput(fields.amount) + ').', 'splitNine');
  }
  const splitGroupId = uid();
  const ev = stamp(role);
  const eNine = {
    id: idNine,
    amount: partNine,
    date: fields.date,
    note: fields.note,
    installmentId: fields.installmentId,
    book: 'internal',
    holder: 'nine-organization',
    splitGroupId,
    ...ev,
  };
  const eExt = {
    id: idExt,
    amount: partExt,
    date: fields.date,
    note: fields.note,
    installmentId: fields.installmentId,
    book: 'external',
    holder: null,
    splitGroupId,
    ...ev,
  };
  deal.receipts = [...all(deal), eNine, eExt];
  if (input.autoAttribute !== false) {
    autoAttributeEntry(deal, eNine, role);
    autoAttributeEntry(deal, eExt, role);
  }
}

export function confirmReceiptOriginsBatch(state, showId, role, input) {
  const { deal } = accountFor(state, showId, role);
  const ids = Array.isArray(input.receiptIds) ? input.receiptIds.filter(Boolean) : [];
  if (!ids.length) fail('Selecione ao menos um recebimento para confirmar o destino.');
  const book = text(input.book);
  const holder = text(input.holder) || null;
  if (!['internal', 'external'].includes(book)) fail('Escolha onde os valores foram recebidos.');
  if (book === 'internal' && (!holder || !person(state, holder))) {
    fail('Informe a conta/titular que recebeu internamente.', 'holder');
  }
  const targets = ids.map(key => active(deal).find(e => receiptKey(e) === key));
  if (targets.some(t => !t)) fail('Um ou mais recebimentos selecionados não estão disponíveis.');
  // Nunca alterar origem já conhecida em lote sem revisão individual auditada (PF-I05)
  const alreadyKnown = targets.find(t => t.book === 'external' || (t.book === 'internal' && Boolean(t.holder)));
  if (alreadyKnown) fail('A conferência agrupada aplica-se somente a recebimentos com destino ainda não confirmado.');

  const working = structuredClone(state);
  const wDeal = findShow(working, showId).deal;
  const ev = stamp(role);
  for (const key of ids) {
    const prior = active(wDeal).find(e => receiptKey(e) === key);
    const updated = {
      ...prior,
      book,
      holder: book === 'internal' ? holder : null,
      previous: prior,
      reason: 'Destino confirmado em conferência agrupada',
      ...ev,
    };
    if (input.autoAttribute !== false) autoAttributeEntry(wDeal, updated, role);
    wDeal.receipts = all(wDeal).map(item => item === prior ? updated : item);
  }
  deal.receipts = wDeal.receipts;
}

export function markReceived(state, showId, role, input) {
  const { deal, show } = accountFor(state, showId, role);
  if (input.requestId && all(deal).some(entry => entry.id === input.requestId)) return;
  const account = accountReceipts(deal, show, state);
  const installment = account.installments.find(item => item.id === input.installmentId);
  if (!installment?.quote || installment.quote !== input.quote) {
    fail('Confira o saldo da parcela e os sinais ou vínculos pendentes antes de registrar.');
  }
  const amountToRecord = installment.payable ?? installment.remaining;
  if (amountToRecord <= 0n || (account.remaining != null && amountToRecord > account.remaining)) {
    fail('O valor excede o saldo a receber do acordo. Use "Outro depósito" para registrar excedente real.');
  }
  saveReceipt(state, showId, role, { ...input, amount: amountInput(amountToRecord) });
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
    } else if (input.destChoice === 'split') {
      const partNine = cents(input.splitNine);
      const partExt = cents(input.splitExternal);
      if (!(partNine > 0) || !(partExt > 0)) {
        fail('Informe valores positivos para a parte na Nine Shows e para a parte na equipe externa.', 'splitNine');
      }
      if (BigInt(partNine) + BigInt(partExt) !== BigInt(evidence.amount)) {
        fail('A soma das partes deve ser igual ao valor do sinal (' + amountInput(evidence.amount) + ').', 'splitNine');
      }
      const instId = text(input.installmentId) || null;
      if (instId && !installmentIds(deal).some(item => item.id === instId)) fail('Parcela indisponível.');
      const splitGroupId = uid();
      const ev = stamp(role);
      const eNine = {
        id: uid(),
        amount: partNine,
        date: evidence.paidAt,
        note: '',
        installmentId: instId,
        book: 'internal',
        holder: 'nine-organization',
        originShow: null,
        sourceOfOrigin: 'signal-review',
        signalId: evidence.id,
        splitGroupId,
        ...ev,
      };
      const eExt = {
        id: uid(),
        amount: partExt,
        date: evidence.paidAt,
        note: '',
        installmentId: instId,
        book: 'external',
        holder: null,
        originShow: null,
        sourceOfOrigin: 'signal-review',
        signalId: evidence.id,
        splitGroupId,
        ...ev,
      };
      deal.receipts = [...all(deal), eNine, eExt];
      if (input.autoAttribute !== false) {
        autoAttributeEntry(deal, eNine, role);
        autoAttributeEntry(deal, eExt, role);
      }
    } else {
      const fields = receiptFields(deal, {
        amount: amountInput(evidence.amount), date: evidence.paidAt, installmentId: input.installmentId,
      });
      const proof = evidence.receiptOrigin ?? {};
      const facts = {book:input.book || proof.book,holder:input.holder || proof.holder,originShow:input.originShow || proof.originShow};
      const origin = {book:'unknown',holder:null,originShow:null,...originPatch(state,deal,facts)};
      if (originConflicts(evidence,origin).length) fail('A origem diverge da referência documentada do sinal. Confira o depósito.');
      const created = {
        id: uid(), ...fields, ...origin, sourceOfOrigin: 'signal-review', ...stamp(role), signalId: evidence.id,
      };
      deal.receipts = [...all(deal), created];
      if (input.autoAttribute) autoAttributeEntry(deal, created, role);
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
