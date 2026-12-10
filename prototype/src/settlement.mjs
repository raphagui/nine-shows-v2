import { receiptLink, signalScope } from './signals.mjs';
import { amountInput, cents, findShow, isDate, money, priceGroups, ROLES, status, uid } from './domain.mjs';
import { activePayments, balance, financeAccess, knownPreviouslyPaid, paid, paymentDivergence, person, receiver } from './production.mjs';
import { accountReceipts, receiptAssignments, receiptKey } from './receipts.mjs';
import {
  closed,
  economic,
  individual,
  label,
  last,
  openAccount,
  requireValue,
  stamp,
  sum,
  termsOf,
} from './economics.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function receiptAllocation(entry, deal) {
  const values = receiptAssignments(entry,deal);
  const assigned = sum(Object.values(values).map(v => v ?? 0));
  const difference = BigInt(entry.amount) - assigned;
  return { values, difference };
}

function assignedCredit(deal, show, entry, allocation) {
  const link = receiptLink(deal,entry);
  if (allocation.difference < 0n || link.issue || !link.scope.includes(show.id)) return 0;
  return allocation.values[show.id] ?? 0;
}

export function attributeReceipt(state, id, role, input) {
  const { deal, show } = findShow(state, id) ?? {};
  const entry = deal?.receipts?.find((e) => !e.voided && receiptKey(e) === input.receiptId);
  const isFirst = !entry?.attributions?.length;
  const reason = input.reason?.trim() || (isFirst ? 'Distribuição do recebimento entre apresentações do acordo' : '');
  requireValue(
    show?.confirmedWith &&
      show.phase !== 'canceled' &&
      financeAccess(role) &&
      deal.shows.length > 1 &&
      reason,
    'Informe o fundamento da atribuição deste recebimento.',
  );
  requireValue(entry, 'Recebimento indisponível.');
  const {scope,issue} = receiptLink(deal,entry);
  requireValue(!issue,issue);
  const values = Object.fromEntries(deal.shows.map((s) => [s.id, cents(input.values[s.id])]));
  requireValue(
    deal.shows.every((s) => !values[s.id] || scope.includes(s.id)),
    'Respeite o escopo confirmado do sinal.',
  );
  requireValue(
    sum(Object.values(values).map((n) => n ?? 0)) <= BigInt(entry.amount),
    'Atribuições excedem o depósito efetivo.',
  );
  const others = deal.receipts.filter((e) => e !== entry && !e.voided);
  const byShow = deal.shows.map(
    (s) => sum(others.map(e => assignedCredit(deal, s, e, receiptAllocation(e,deal)))) + BigInt(values[s.id] ?? 0),
  );
  for (const group of priceGroups(deal)) {
    const assigned = sum(group.shows.map(s=>byShow[deal.shows.indexOf(s)]));
    requireValue(group.total == null ? assigned === 0n : assigned <= BigInt(group.total),'Atribuições excedem o total válido do acordo.');
  }
  requireValue(
    deal.shows.every((s, i) => individual(deal, s) == null || byShow[i] <= BigInt(individual(deal, s))),
    'Atribuição excede o valor individual conhecido.',
  );
  const before = deal.shows.map((s) => receiptPosition(deal, s, state));
  entry.attributions = [...(entry.attributions ?? []), { id: uid(), values, reason, ...stamp(role) }];
  deal.shows.forEach((s, i) => {
    if (!closed(s)) return;
    const current = receiptPosition(deal, s, state);
    if (!same(current.receipts, before[i].receipts) || !same(current.issues, before[i].issues)) {
      s.financialReview = { version: last(s.closures).version, ...stamp(role), reason };
    }
  });
}

export function suggestReceiptDistribution(state, deal, entry) {
  const { scope, issue } = receiptLink(deal, entry);
  const existing = { ...receiptAssignments(entry, deal) };
  if (issue) return existing;
  const alreadyAssigned = sum(Object.values(existing).map((v) => v ?? 0));
  let unassigned = BigInt(entry.amount) - alreadyAssigned;
  if (unassigned <= 0n) return existing;

  const activeReceipts = (deal.receipts ?? []).filter((e) => !e.voided);
  const remainingByShow = new Map();
  for (const s of deal.shows) {
    const gross = individual(deal, s);
    if (gross == null || !scope.includes(s.id) || s.phase === 'canceled') continue;
    const prior = sum(activeReceipts.map((e) => assignedCredit(deal, s, e, receiptAllocation(e, deal))));
    const need = BigInt(gross) - prior;
    if (need > 0n) remainingByShow.set(s.id, need);
  }
  const showScope = (s) => termsOf(s, state, deal).scope;
  const openShows = deal.shows.filter((s) => remainingByShow.has(s.id));
  const matching = openShows.filter((s) => {
    if (entry.book === 'external') return ['external', 'none'].includes(showScope(s));
    if (entry.book === 'internal') return showScope(s) === 'internal';
    return true;
  });
  // PF-I02 + PF-I11: completar SOMENTE saldo não atribuído e apenas quando inequívoco,
  // primeiro nas apresentações da mesma gestão e, se esgotadas e houver saldo restante inequívoco
  // na outra equipe do acordo misto, atribuir sem presumir prioridade/proporção nem sobrescrever atribuições anteriores.
  const values = { ...existing };
  let matchingExhausted = matching.length === 0;
  if (matching.length === 1) {
    const s = matching[0];
    const need = remainingByShow.get(s.id);
    const take = unassigned < need ? unassigned : need;
    if (take > 0n) {
      values[s.id] = Number(BigInt(values[s.id] ?? 0) + take);
      remainingByShow.set(s.id, need - take);
      unassigned -= take;
    }
    matchingExhausted = remainingByShow.get(s.id) === 0n;
  } else if (matching.length > 0) {
    const totalMatchingNeed = sum(matching.map((s) => remainingByShow.get(s.id)));
    if (unassigned >= totalMatchingNeed) {
      for (const s of matching) {
        const need = remainingByShow.get(s.id);
        values[s.id] = Number(BigInt(values[s.id] ?? 0) + need);
        remainingByShow.set(s.id, 0n);
        unassigned -= need;
      }
      matchingExhausted = true;
    }
  }
  if (unassigned > 0n && matchingExhausted && (entry.book === 'internal' || entry.book === 'external')) {
    const opposite = openShows.filter((s) => !matching.includes(s) && (remainingByShow.get(s.id) ?? 0n) > 0n);
    if (opposite.length === 1) {
      const s = opposite[0];
      const need = remainingByShow.get(s.id);
      const take = unassigned < need ? unassigned : need;
      if (take > 0n) {
        values[s.id] = Number(BigInt(values[s.id] ?? 0) + take);
        unassigned -= take;
      }
    } else if (opposite.length > 0) {
      const totalOppNeed = sum(opposite.map((s) => remainingByShow.get(s.id)));
      if (unassigned >= totalOppNeed) {
        for (const s of opposite) {
          const need = remainingByShow.get(s.id);
          values[s.id] = Number(BigInt(values[s.id] ?? 0) + need);
          unassigned -= need;
        }
      }
    }
  }
  return values;
}

export function canAutoDistributeDeal(state, deal) {
  if (!deal || deal.shows.length <= 1) return false;
  const pending = (deal.receipts ?? []).filter((e) => !e.voided && receiptAllocation(e, deal).difference > 0n);
  if (!pending.length) return false;
  const anyDirect = pending.some((entry) => {
    const existing = receiptAssignments(entry, deal);
    const suggested = suggestReceiptDistribution(state, deal, entry);
    return sum(Object.values(suggested).map((v) => v ?? 0)) > sum(Object.values(existing).map((v) => v ?? 0));
  });
  if (anyDirect) return true;
  const activeReceipts = (deal.receipts ?? []).filter((e) => !e.voided);
  for (const book of ['internal', 'external']) {
    const bookPending = pending.filter((e) => e.book === book && !receiptLink(deal, e).issue);
    if (!bookPending.length) continue;
    const bookShows = deal.shows.filter((s) => {
      if (s.phase === 'canceled' || individual(deal, s) == null) return false;
      const sc = termsOf(s, state, deal).scope;
      return book === 'external' ? ['external', 'none'].includes(sc) : sc === 'internal';
    });
    if (!bookShows.length) continue;
    const totalNeed = sum(
      bookShows.map((s) => {
        const prior = sum(activeReceipts.map((e) => assignedCredit(deal, s, e, receiptAllocation(e, deal))));
        const left = BigInt(individual(deal, s)) - prior;
        return left > 0n ? left : 0n;
      }),
    );
    const totalUnassigned = sum(bookPending.map((e) => receiptAllocation(e, deal).difference));
    const allCoverScope = bookPending.every((e) => {
      const { scope } = receiptLink(deal, e);
      return bookShows.every((s) => scope.includes(s.id));
    });
    if (totalNeed > 0n && totalUnassigned === totalNeed && allCoverScope) return true;
  }
  // PF-I11: cobertura integral inequívoca do acordo (ex.: pacote global quitado antes ou depois dos preços individuais)
  const validPending = pending.filter(
    (e) =>
      !receiptLink(deal, e).issue &&
      (e.book === 'external' || (e.book === 'internal' && Boolean(e.holder))),
  );
  const allActive = deal.shows.filter((s) => s.phase !== 'canceled');
  if (validPending.length === pending.length && allActive.every((s) => individual(deal, s) != null)) {
    const allNeeds = allActive
      .map((s) => {
        const prior = sum(activeReceipts.map((e) => assignedCredit(deal, s, e, receiptAllocation(e, deal))));
        const left = BigInt(individual(deal, s)) - prior;
        return [s.id, left > 0n ? left : 0n];
      })
      .filter(([, n]) => n > 0n);
    const totalAllNeed = sum(allNeeds.map(([, n]) => n));
    const totalAllUnassigned = sum(validPending.map((e) => receiptAllocation(e, deal).difference));
    const allCover = validPending.every((e) => {
      const { scope } = receiptLink(deal, e);
      return allNeeds.every(([sid]) => scope.includes(sid));
    });
    if (totalAllNeed > 0n && totalAllUnassigned === totalAllNeed && allCover) return true;
  }
  return false;
}

export function distributeDealReceipts(state, id, role) {
  const { deal, show } = findShow(state, id) ?? {};
  requireValue(show?.confirmedWith && financeAccess(role) && deal.shows.length > 1, 'Distribuição indisponível neste acordo.');
  const pending = (deal.receipts ?? []).filter((e) => !e.voided && receiptAllocation(e, deal).difference > 0n);
  requireValue(pending.length > 0, 'Todos os recebimentos deste acordo já estão distribuídos.');

  // Executa sobre clone primeiro para garantir atomicidade completa (PF-I02)
  const working = structuredClone(state);
  const wDeal = findShow(working, id).deal;
  let applied = 0;

  // 1) Resolve entradas inequivocamente distribuíveis em rodadas (cada rodada pode liberar o saldo da seguinte)
  for (let pass = 0; pass < 4; pass++) {
    let passApplied = 0;
    for (const entry of (wDeal.receipts ?? []).filter((e) => !e.voided && receiptAllocation(e, wDeal).difference > 0n)) {
      const existing = receiptAssignments(entry, wDeal);
      const beforeSum = sum(Object.values(existing).map((v) => v ?? 0));
      const suggested = suggestReceiptDistribution(working, wDeal, entry);
      const afterSum = sum(Object.values(suggested).map((v) => v ?? 0));
      if (afterSum <= beforeSum) continue;
      const values = Object.fromEntries(wDeal.shows.map((s) => [s.id, suggested[s.id] ? amountInput(suggested[s.id]) : '']));
      attributeReceipt(working, id, role, {
        receiptId: receiptKey(entry),
        values,
        reason: 'Distribuição complementar conforme valores individuais e titularidade do acordo',
      });
      passApplied++;
      applied++;
    }
    if (!passApplied) break;
  }

  // 2) Se ainda restam entradas em um livro cujo total não atribuído fecha EXATAMENTE o saldo
  //    restante de todas as apresentações ativas daquele livro, completa sem alterar atribuições anteriores.
  for (const book of ['internal', 'external']) {
    const activeReceipts = (wDeal.receipts ?? []).filter((e) => !e.voided);
    const bookPending = activeReceipts.filter((e) => e.book === book && receiptAllocation(e, wDeal).difference > 0n && !receiptLink(wDeal, e).issue);
    if (!bookPending.length) continue;
    const bookShows = wDeal.shows.filter((s) => {
      if (s.phase === 'canceled' || individual(wDeal, s) == null) return false;
      const sc = termsOf(s, working, wDeal).scope;
      return book === 'external' ? ['external', 'none'].includes(sc) : sc === 'internal';
    });
    if (!bookShows.length) continue;
    const needs = new Map();
    for (const s of bookShows) {
      const prior = sum(activeReceipts.map((e) => assignedCredit(wDeal, s, e, receiptAllocation(e, wDeal))));
      const left = BigInt(individual(wDeal, s)) - prior;
      if (left > 0n) needs.set(s.id, left);
    }
    const totalNeed = sum([...needs.values()]);
    const totalUnassigned = sum(bookPending.map((e) => receiptAllocation(e, wDeal).difference));
    const allCoverScope = bookPending.every((e) => {
      const { scope } = receiptLink(wDeal, e);
      return [...needs.keys()].every((sid) => scope.includes(sid));
    });
    if (totalNeed > 0n && totalUnassigned === totalNeed && allCoverScope) {
      for (const entry of bookPending) {
        const existing = { ...receiptAssignments(entry, wDeal) };
        let pool = receiptAllocation(entry, wDeal).difference;
        const merged = { ...existing };
        for (const [sid, need] of needs.entries()) {
          if (pool <= 0n) break;
          if (need <= 0n) continue;
          const take = pool < need ? pool : need;
          merged[sid] = Number(BigInt(merged[sid] ?? 0) + take);
          needs.set(sid, need - take);
          pool -= take;
        }
        const values = Object.fromEntries(wDeal.shows.map((s) => [s.id, merged[s.id] ? amountInput(merged[s.id]) : '']));
        attributeReceipt(working, id, role, {
          receiptId: receiptKey(entry),
          values,
          reason: 'Quitação integral do livro distribuída conforme valores individuais acordados',
        });
        applied++;
      }
    }
  }

  // 3) Cobertura integral inequívoca do acordo (ex.: pacote misto quitado integralmente com preços definidos)
  {
    const activeReceipts = (wDeal.receipts ?? []).filter((e) => !e.voided);
    const remPending = activeReceipts.filter(
      (e) =>
        receiptAllocation(e, wDeal).difference > 0n &&
        !receiptLink(wDeal, e).issue &&
        (e.book === 'external' || (e.book === 'internal' && Boolean(e.holder))),
    );
    const allActive = wDeal.shows.filter((s) => s.phase !== 'canceled');
    if (remPending.length && allActive.every((s) => individual(wDeal, s) != null)) {
      const needs = new Map();
      for (const s of allActive) {
        const prior = sum(activeReceipts.map((e) => assignedCredit(wDeal, s, e, receiptAllocation(e, wDeal))));
        const left = BigInt(individual(wDeal, s)) - prior;
        if (left > 0n) needs.set(s.id, left);
      }
      const totalNeed = sum([...needs.values()]);
      const totalUnassigned = sum(remPending.map((e) => receiptAllocation(e, wDeal).difference));
      const allCover = remPending.every((e) => {
        const { scope } = receiptLink(wDeal, e);
        return [...needs.keys()].every((sid) => scope.includes(sid));
      });
      if (totalNeed > 0n && totalUnassigned === totalNeed && allCover) {
        for (const entry of remPending) {
          const existing = { ...receiptAssignments(entry, wDeal) };
          let pool = receiptAllocation(entry, wDeal).difference;
          const merged = { ...existing };
          const orderedIds = [...needs.keys()].sort((aId, bId) => {
            const sa = wDeal.shows.find((s) => s.id === aId);
            const sb = wDeal.shows.find((s) => s.id === bId);
            const ma = entry.book === 'external' ? ['external', 'none'].includes(termsOf(sa, working, wDeal).scope) : termsOf(sa, working, wDeal).scope === 'internal';
            const mb = entry.book === 'external' ? ['external', 'none'].includes(termsOf(sb, working, wDeal).scope) : termsOf(sb, working, wDeal).scope === 'internal';
            return Number(mb) - Number(ma);
          });
          for (const sid of orderedIds) {
            const need = needs.get(sid);
            if (pool <= 0n || need <= 0n) continue;
            const take = pool < need ? pool : need;
            merged[sid] = Number(BigInt(merged[sid] ?? 0) + take);
            needs.set(sid, need - take);
            pool -= take;
          }
          const values = Object.fromEntries(wDeal.shows.map((s) => [s.id, merged[s.id] ? amountInput(merged[s.id]) : '']));
          attributeReceipt(working, id, role, {
            receiptId: receiptKey(entry),
            values,
            reason: 'Quitação integral do acordo distribuída conforme valores individuais acordados',
          });
          applied++;
        }
      }
    }
  }

  requireValue(
    applied > 0,
    'Há mais de uma apresentação em aberto para este recebimento parcial. Distribua manualmente indicando quanto pertence a cada Show.',
  );
  // Commit atômico no estado original
  deal.receipts = wDeal.receipts;
  deal.shows.forEach((s, i) => {
    s.financialReview = wDeal.shows[i].financialReview;
  });
}

// PF-I11 · Posição de custódia e repasses entre equipes dentro do mesmo acordo (sem duplicar recebimento comercial)
export function dealTeamPosition(state, deal) {
  const empty = {
    isMixed: false,
    internalShows: [],
    externalShows: [],
    externalTeamLabel: '',
    externalHeldByShow: new Map(),
    nineTransitByShow: new Map(),
    inboundByShow: new Map(),
    pendingInboundByShow: new Map(),
    externalHeldTotal: 0n,
    nineTransitTotal: 0n,
    transfersIn: 0n,
    transfersOut: 0n,
    pendingInbound: 0n,
    pendingOutbound: 0n,
    excessInbound: 0n,
    excessOutbound: 0n,
    transfers: [],
  };
  if (!state || !deal || deal.shows.length <= 1) return empty;
  const activeShows = deal.shows.filter((s) => s.phase !== 'canceled');
  const internalShows = activeShows.filter((s) => termsOf(s, state, deal).scope === 'internal');
  const externalShows = activeShows.filter((s) => ['external', 'none'].includes(termsOf(s, state, deal).scope));
  if (!internalShows.length || !externalShows.length) return empty;

  const externalHeldByShow = new Map(internalShows.map((s) => [s.id, 0n]));
  const nineTransitByShow = new Map(externalShows.map((s) => [s.id, 0n]));
  const activeReceipts = (deal.receipts ?? []).filter((e) => !e.voided);

  for (const e of activeReceipts) {
    const link = receiptLink(deal, e);
    if (link.issue) continue;
    const alloc = receiptAllocation(e, deal);
    if (alloc.difference < 0n) continue;
    if (e.book === 'external') {
      for (const s of internalShows) {
        const credit = BigInt(assignedCredit(deal, s, e, alloc));
        if (credit > 0n) externalHeldByShow.set(s.id, (externalHeldByShow.get(s.id) ?? 0n) + credit);
      }
    } else if (e.book === 'internal' && e.holder === 'nine-organization') {
      for (const s of externalShows) {
        const credit = BigInt(assignedCredit(deal, s, e, alloc));
        if (credit > 0n) nineTransitByShow.set(s.id, (nineTransitByShow.get(s.id) ?? 0n) + credit);
      }
    }
  }

  const transfers = deal.teamTransfers ?? [];
  const activeTransfers = transfers.filter((t) => !t.voided);
  const inboundByShow = new Map(internalShows.map((s) => [s.id, 0n]));
  const externalHeldShows = internalShows.filter((s) => (externalHeldByShow.get(s.id) ?? 0n) > 0n);

  for (const t of activeTransfers) {
    if (t.direction !== 'external_to_internal') continue;
    const targetId =
      t.showId && inboundByShow.has(t.showId)
        ? t.showId
        : externalHeldShows.length === 1
          ? externalHeldShows[0].id
          : internalShows.length === 1
            ? internalShows[0].id
            : null;
    if (targetId) inboundByShow.set(targetId, (inboundByShow.get(targetId) ?? 0n) + BigInt(t.amount));
  }

  const pendingInboundByShow = new Map();
  let pendingInbound = 0n;
  let excessInbound = 0n;
  for (const s of internalShows) {
    const held = externalHeldByShow.get(s.id) ?? 0n;
    const rec = inboundByShow.get(s.id) ?? 0n;
    const pend = held > rec ? held - rec : 0n;
    pendingInboundByShow.set(s.id, pend);
    pendingInbound += pend;
    if (rec > held) excessInbound += rec - held;
  }

  const externalHeldTotal = sum([...externalHeldByShow.values()]);
  const nineTransitTotal = sum([...nineTransitByShow.values()]);
  const transfersIn = sum(activeTransfers.filter((t) => t.direction === 'external_to_internal').map((t) => t.amount));
  const transfersOut = sum(activeTransfers.filter((t) => t.direction === 'internal_to_external').map((t) => t.amount));
  const pendingOutbound = nineTransitTotal > transfersOut ? nineTransitTotal - transfersOut : 0n;
  const excessOutbound = transfersOut > nineTransitTotal ? transfersOut - nineTransitTotal : 0n;

  return {
    isMixed: true,
    internalShows,
    externalShows,
    externalTeamLabel: externalShows.map((s) => s.artist).join(' · '),
    externalHeldByShow,
    nineTransitByShow,
    inboundByShow,
    pendingInboundByShow,
    externalHeldTotal,
    nineTransitTotal,
    transfersIn,
    transfersOut,
    pendingInbound,
    pendingOutbound,
    excessInbound,
    excessOutbound,
    transfers,
  };
}

export function saveTeamTransfer(state, id, role, input) {
  const { deal, show } = findShow(state, id) ?? {};
  requireValue(show?.confirmedWith && financeAccess(role), 'Repasse fora do seu escopo financeiro.');
  const pos = dealTeamPosition(state, deal);
  requireValue(pos.isMixed, 'Repasses entre equipes aplicam-se somente a acordos mistos.');
  const list = deal.teamTransfers ?? [];
  const prior = input.transferId ? list.find((t) => !t.voided && t.id === input.transferId) : null;
  if (input.transferId) requireValue(prior, 'Repasse indisponível para edição.');
  if (!prior && input.requestId && list.some((t) => t.requestId === input.requestId)) return;

  const direction = prior?.direction ?? input.direction;
  requireValue(
    ['external_to_internal', 'internal_to_external'].includes(direction),
    'Informe a direção do repasse entre equipes.',
  );
  const amount = cents(input.amount);
  requireValue(amount != null && amount > 0, 'Informe um valor de repasse maior que zero.');
  requireValue(isDate(input.date), 'Informe a data real do repasse.');
  const holder = input.holder?.trim() || prior?.holder || termsOf(show, state, deal).holder || 'nine-organization';
  requireValue(person(state, holder), 'Informe o titular interno do repasse.');
  const note = String(input.note ?? '').trim();
  const counterparty = String(input.counterparty ?? prior?.counterparty ?? pos.externalTeamLabel).trim();

  let targetShowId = input.showId?.trim() || prior?.showId || null;
  if (direction === 'external_to_internal') {
    const heldShows = pos.internalShows.filter((s) => (pos.externalHeldByShow.get(s.id) ?? 0n) > 0n);
    if (!targetShowId) {
      if (heldShows.length === 1) targetShowId = heldShows[0].id;
      else if (pos.internalShows.length === 1) targetShowId = pos.internalShows[0].id;
    }
    requireValue(
      targetShowId && pos.internalShows.some((s) => s.id === targetShowId),
      'Selecione a apresentação Nine referente ao repasse recebido.',
    );
    const held = pos.externalHeldByShow.get(targetShowId) ?? 0n;
    const alreadyIn = (pos.inboundByShow.get(targetShowId) ?? 0n) - BigInt(prior?.amount ?? 0);
    const maxAllowed = held > alreadyIn ? held - alreadyIn : 0n;
    requireValue(
      BigInt(amount) <= maxAllowed,
      maxAllowed > 0n
        ? 'O valor informado excede o saldo pendente de repasse (' + money(maxAllowed) + ').'
        : 'Não há saldo pendente de repasse a receber da equipe externa para esta apresentação.',
    );
  } else {
    const alreadyOut = pos.transfersOut - BigInt(prior?.amount ?? 0);
    const maxAllowed = pos.nineTransitTotal > alreadyOut ? pos.nineTransitTotal - alreadyOut : 0n;
    requireValue(
      BigInt(amount) <= maxAllowed,
      maxAllowed > 0n
        ? 'O valor informado excede o saldo pendente a repassar à equipe externa (' + money(maxAllowed) + ').'
        : 'Não há saldo de terceiros pendente para repassar à equipe externa.',
    );
  }

  // No-op em edição não exige motivo
  if (
    prior &&
    amount === prior.amount &&
    input.date === prior.date &&
    holder === prior.holder &&
    counterparty === (prior.counterparty || '') &&
    note === (prior.note || '') &&
    targetShowId === (prior.showId ?? null)
  ) {
    return;
  }
  const reason = String(input.reason ?? '').trim();
  if (prior) requireValue(reason, 'Informe o motivo da correção do repasse.');

  const before = deal.shows.map((s) => receiptPosition(deal, s, state));
  const entry = {
    id: prior?.id ?? uid(),
    requestId: prior?.requestId ?? (input.requestId || uid()),
    direction,
    amount,
    date: input.date,
    holder,
    counterparty,
    showId: direction === 'external_to_internal' ? targetShowId : null,
    note,
    ...stamp(role),
    ...(prior ? { previous: prior, reason } : {}),
  };
  deal.teamTransfers = prior ? list.map((t) => (t === prior ? entry : t)) : [...list, entry];
  deal.shows.forEach((s, i) => {
    if (!closed(s)) return;
    const current = receiptPosition(deal, s, state);
    if (!same(current.receipts, before[i].receipts) || !same(current.issues, before[i].issues)) {
      s.financialReview = {
        version: last(s.closures).version,
        ...stamp(role),
        reason: reason || 'Repasse entre equipes alterado após fechamento',
      };
    }
  });
}

export function undoTeamTransfer(state, id, role, input) {
  const { deal, show } = findShow(state, id) ?? {};
  requireValue(show?.confirmedWith && financeAccess(role), 'Repasse fora do seu escopo financeiro.');
  const list = deal.teamTransfers ?? [];
  const entry = list.find((t) => !t.voided && t.id === input.transferId);
  const reason = String(input.reason ?? '').trim();
  requireValue(
    entry && input.onlyWrongRecord && reason,
    'Confirme que o repasse anotado não ocorreu e informe o motivo.',
  );
  const before = deal.shows.map((s) => receiptPosition(deal, s, state));
  const ev = stamp(role);
  deal.teamTransfers = list.map((t) => (t === entry ? { ...t, voided: { ...ev, note: reason } } : t));
  deal.shows.forEach((s, i) => {
    if (!closed(s)) return;
    const current = receiptPosition(deal, s, state);
    if (!same(current.receipts, before[i].receipts) || !same(current.issues, before[i].issues)) {
      s.financialReview = { version: last(s.closures).version, ...ev, reason };
    }
  });
}
const legacyOriginIssue = 'Origem do recebimento não registrada. Confira o extrato antes do fechamento interno.';

// O teto anterior acompanha os fatos do extrato que já existiam quando o pacote foi ampliado.
function exceedsOriginalPrice(deal, show, entries) {
  const basis = deal.priceBasis;
  if (basis?.amount == null || !basis.scope.includes(show.id)) return false;
  const original = new Set(basis.receiptIds ?? []);
  const members = new Set(basis.scope);
  let received = 0n;
  for (const entry of entries.filter(e => !e.voided)) {
    const allocation = receiptAllocation(entry,deal);
    const earlier = original.has(receiptKey(entry));
    if (earlier) received += BigInt(entry.amount);
    for (const s of deal.shows) {
      const amount = BigInt(assignedCredit(deal,s,entry,allocation));
      if (earlier && !members.has(s.id)) received -= amount;
      if (!earlier && members.has(s.id)) received += amount;
    }
  }
  return received > BigInt(basis.amount);
}

export function receiptPosition(deal, show, state = null) {
  const account = accountReceipts(deal, show, state);
  const showTerms = termsOf(show, state, deal);
  const teamPos = state ? dealTeamPosition(state, deal) : null;
  const isMixedInternal = Boolean(teamPos?.isMixed && showTerms.scope === 'internal');
  const showExternalHeld = isMixedInternal ? (teamPos.externalHeldByShow.get(show.id) ?? 0n) : 0n;
  const showInboundConfirmed = isMixedInternal ? (teamPos.inboundByShow.get(show.id) ?? 0n) : 0n;
  const showPendingInbound = showExternalHeld > showInboundConfirmed ? showExternalHeld - showInboundConfirmed : 0n;
  const issues = [];
  const receipts = [];
  let unassigned = false;
  let disputed = false;
  for (const e of account.entries.filter((e) => !e.voided)) {
    const allocation = receiptAllocation(e,deal);
    const link = receiptLink(deal,e);
    const applies = link.scope.includes(show.id);
    const previousAmount = allocation.values[show.id];
    if (link.issue) {
      if (!account.shared || previousAmount || (!Object.values(allocation.values).some(Boolean) && (applies || e.originShow === show.id))) {
        disputed = true;
        issues.push(link.issue);
      }
      continue;
    }
    if (!applies && previousAmount) issues.push('Atribuição histórica fora do escopo confirmado do sinal.');
    const amount = account.shared ? assignedCredit(deal, show, e, allocation) : applies ? e.amount : 0;
    if (account.shared && applies && previousAmount && allocation.difference < 0n) {
      disputed = true;
      issues.push('Atribuições do depósito excedem o recebimento efetivo em ' + money(-allocation.difference) + '.');
    }
    if (account.shared && allocation.difference > 0n && applies) unassigned = true;
    const isLegitimateExternalCustody = Boolean(amount && e.book === 'external' && isMixedInternal);
    if (amount && e.book === 'external' && showTerms.scope === 'internal' && !isMixedInternal)
      issues.push('Entrada comprovada fora do caixa interno. Concilie o titular antes do fechamento.');
    // Em um acordo com gestão externa na abrangência da entrada, a quitação interna
    // depende de identificar o livro. O titular sozinho não discrimina esse depósito.
    if (amount && e.book == null && showTerms.scope === 'internal') {
      const scope = e.signalId ? link.scope :
        [show.id, ...Object.keys(allocation.values).filter(id => allocation.values[id] > 0)];
      const externalContext = deal.shows.some(s => (scope.includes(s.id) || s.id === e.originShow) &&
        ([s.financeScope, ...(s.economicTerms ?? []).map(t => t.scope)].some(v => v === 'external' || v === 'none')));
      if (externalContext) issues.push(legacyOriginIssue);
    }
    if (amount && !isLegitimateExternalCustody && (e.book === 'unknown' || !e.holder || e.holder !== showTerms.holder || e.holder !== showTerms.payer)) {
      issues.push('Confira o titular efetivo do recebimento e a origem dos pagamentos.');
    }
    if (amount)
      receipts.push({ id: receiptKey(e), holder: e.holder ?? null, ...(e.book?{book:e.book}:{}), amount, date: e.date, by: e.by, at: e.at });
  }
  if (isMixedInternal && showPendingInbound > 0n) {
    issues.push(
      'Repasse pendente da equipe externa (' +
        money(showPendingInbound) +
        '): valor fora do caixa interno aguarda repasse ao titular efetivo.',
    );
  }
  if (isMixedInternal && showInboundConfirmed > showExternalHeld) {
    issues.push(
      'Repasse recebido da equipe externa excede a parte retida em ' +
        money(showInboundConfirmed - showExternalHeld) +
        '.',
    );
  }
  if (account.signals.some((s) => signalScope(deal,s.evidence).includes(show.id) && s.status === 'pending' && (!s.incoherent || disputed)))
    issues.push('Confira o sinal informado neste escopo.');
  if (account.shared && ((deal.total != null && account.received > BigInt(deal.total)) || exceedsOriginalPrice(deal,show,account.entries)))
    issues.push('RF-04 · entrada excedente no acordo.');
  const validReceived = sum(receipts.map(e => e.amount));
  const gross = individual(deal, show);
  const pendingAssignment = unassigned && (gross == null || validReceived < BigInt(gross));
  if (pendingAssignment)
    issues.push('Depósito do pacote com atribuição a conferir.');
  return {
    receipts,
    received: disputed ? null : validReceived,
    validReceived,
    pendingAssignment,
    disputed,
    teamTransfer: teamPos
      ? {
          ...teamPos,
          showExternalHeld,
          showInboundConfirmed,
          showPendingInbound,
        }
      : null,
    issues,
  };
}
export const isOwnFeeFact = (payment) => payment?.settlementType === 'own_fee_settlement';
const lineId = (line) => line.kind + ':' + line.personId;
export function position(state, id) {
  const calc = economic(state, id);
  const { show, deal, terms } = calc;
  const intake = receiptPosition(deal, show, state);
  const rights = last(show.rights);
  const ledger = show.economicPayments ?? [];
  const costsExternalPaid = sum(
    calc.costs
      .filter((c) => c.category !== 'external')
      .map((c) => paid(c.entry) + BigInt(knownPreviouslyPaid(c.entry) ?? 0)),
  );
  const activeLedger = ledger.filter((p) => !p.voided);
  const ledgerExternalPaid = sum(activeLedger.filter((p) => !isOwnFeeFact(p)).map((p) => p.amount));
  const ledgerOwnSettled = sum(activeLedger.filter((p) => isOwnFeeFact(p)).map((p) => p.amount));
  const directHolderReceived = sum(
    intake.receipts
      .filter((r) => r.book === 'internal' && r.holder === terms.payer)
      .map((r) => r.amount),
  );
  const inboundToPayer =
    intake.teamTransfer?.isMixed && terms.payer
      ? sum(
          (deal.teamTransfers ?? [])
            .filter(
              (t) =>
                !t.voided &&
                t.direction === 'external_to_internal' &&
                t.holder === terms.payer &&
                (!t.showId || t.showId === show.id),
            )
            .map((t) => t.amount),
        )
      : 0n;
  const effectiveInbound =
    intake.teamTransfer?.showExternalHeld != null && inboundToPayer > intake.teamTransfer.showExternalHeld
      ? intake.teamTransfer.showExternalHeld
      : inboundToPayer;
  const internalHolderReceived =
    terms.scope === 'internal' &&
    terms.holder &&
    terms.holder === terms.payer &&
    !intake.disputed &&
    !intake.pendingAssignment
      ? directHolderReceived + effectiveInbound
      : 0n;
  const availableCashBeforeOwnFee = internalHolderReceived - costsExternalPaid - ledgerExternalPaid;
  const availableForNextOwnFee = availableCashBeforeOwnFee - ledgerOwnSettled;
  const projections = calc.lines.map((l) => ({
    id: lineId(l),
    kind: l.kind,
    personId: l.personId,
    amount: String(l.amount),
    units: l.units,
  }));
  const original = [...(rights?.items ?? []), ...(show.specificRights ?? [])];
  const priorTerms = show.economicTerms?.find(t => t.id === rights?.termsId);
  const priorVersion = state.artistRules?.[show.artist]?.find(v => v.id === rights?.versionId);
  const signature = t => [t?.scope, t?.holder, t?.payer, t?.fee?.units, t?.fee?.personId,
    t?.commission?.units, t?.commission?.personId];
  const changedAgreement = !!rights && (!same(signature(terms), signature(priorTerms)) ||
    priorVersion?.artistPayee !== calc.version?.artistPayee ||
    (rights.base !== undefined && rights.base !== calc.base));
  const ids = new Set([...projections, ...original, ...ledger].map((row) => row.lineId ?? row.id));
  const rows = [...ids].map((line) => {
    const forecast = projections.find((l) => l.id === line);
    const right = original.findLast((l) => l.id === line);
    const payer = right?.payer ?? rights?.payer;
    const effectivePayer = payer ?? terms.payer;
    const facts = ledger.filter((p) => p.lineId === line);
    const who = right ?? forecast ?? facts[0];
    const payee = person(state, who.personId);
    const active = facts.filter((p) => !p.voided);
    const ownFee = Boolean(
      who.kind === 'fee' &&
        terms.scope === 'internal' &&
        effectivePayer &&
        effectivePayer === who.personId &&
        terms.holder === effectivePayer,
    );
    const paidTotal = sum(active.map((p) => p.amount));
    const externalPaid = sum(active.filter((p) => !isOwnFeeFact(p)).map((p) => p.amount));
    const ownSettled = sum(active.filter((p) => isOwnFeeFact(p)).map((p) => p.amount));
    const matched = active.filter((p) =>
      ownFee
        ? isOwnFeeFact(p) && p.payer === payer && p.personId === who.personId && p.recipient === payee?.name
        : !isOwnFeeFact(p) && p.recipient === payee?.name && p.payer === payer,
    );
    const specificChanged = right?.termsId && (right.payer!==terms.payer || right.base!==calc.base);
    const difference = !!specificChanged || changedAgreement || !same(forecast?.amount, right?.amount) || forecast?.units !== right?.units;
    const remaining = right ? BigInt(right.amount) - sum(matched.map((p) => p.amount)) : null;
    const divergence = active.length > 0 && (!right || matched.length !== active.length);
    const ownFeeOverdrawn = Boolean(ownFee && ownSettled > 0n && availableCashBeforeOwnFee < ownSettled);
    const destinationChanged =
      !ownFee &&
      !!right &&
      Boolean(right.destination) &&
      !same([right.destination, right.destinationType], [payee?.destination || '', payee?.destinationType || 'pix']);
    const quote = ownFee
      ? right &&
        remaining > 0n &&
        !difference &&
        !divergence &&
        !ownFeeOverdrawn &&
        (calc.result == null || calc.result >= 0n) &&
        availableForNextOwnFee >= remaining
        ? JSON.stringify([
            'own-fee',
            right.id,
            right.termsId ?? rights?.id,
            terms.id,
            remaining.toString(),
            payee.name,
          ])
        : null
      : right &&
          remaining > 0n &&
          !difference &&
          !divergence &&
          !destinationChanged &&
          payee?.destination &&
          payer !== who.personId &&
          (terms.scope === 'internal' || terms.scope === 'external' && terms[who.kind]?.specific)
        ? JSON.stringify([
            right.id,
            right.termsId ?? rights?.id,
            terms.id,
            remaining.toString(),
            payee.name,
            payee.destination,
            payee.destinationType || 'pix',
          ])
        : null;
    return {
      line,
      kind: who.kind,
      personId: who.personId,
      forecast,
      right,
      payee,
      facts,
      paid: paidTotal,
      externalPaid,
      ownSettled,
      ownFee,
      ownFeeAvailable: ownFee ? availableForNextOwnFee : null,
      ownFeeOverdrawn,
      remaining,
      difference,
      divergence,
      quote,
    };
  });
  const issues = [...calc.issues, ...intake.issues];
  if (!['confirmed', 'historical'].includes(status(show)))
    issues.push('Situação comercial fora do fechamento experimental.');
  if (!intake.disputed && !intake.pendingAssignment && (calc.gross == null || intake.received !== BigInt(calc.gross)))
    issues.push(
      intake.received > BigInt(calc.gross ?? 0)
        ? 'Entrada excedente ou valor individual a conferir.'
        : 'Recebimento individual ainda incompleto.',
    );
  for (const c of calc.costs.filter((c) => c.category !== 'external')) {
    if (
      c.amount == null ||
      paymentDivergence(c.entry) ||
      balance(c.entry) > 0n ||
      (balance(c.entry) != null && !receiver(state, c.entry)?.name)
    )
      issues.push('Custo pendente · ' + c.name);
  }
  if (calc.version && !calc.version.artistPayee)
    issues.push('Identifique a participação própria do artista para o demonstrativo.');
  if (terms.scope==='internal' && show.specificRights?.length) issues.push('Concilie os compromissos externos anteriores antes de fechar.');
  if (!rights) issues.push('Confira as condições acordadas para os repasses.');
  if (changedAgreement) issues.push('Concilie as condições alteradas com os repasses acordados.');
  for (const row of rows) {
    const effectivePayer = row.right?.payer ?? rights?.payer ?? terms.payer;
    const effectiveAmount = row.right ? BigInt(row.right.amount) : row.forecast ? BigInt(row.forecast.amount) : 0n;
    const isSelfPayBlocked = Boolean(effectivePayer && row.personId === effectivePayer && effectiveAmount > 0n && !row.ownFee);
    if (isSelfPayBlocked)
      issues.push('Credor e pagador são o mesmo titular em ' + label[row.kind] + '.');
    if (row.ownFee && row.ownFeeOverdrawn)
      issues.push('Recebimento disponível no titular insuficiente para o Fee já acertado.');
    if (row.difference || row.divergence || row.remaining < 0n)
      issues.push('Conferir prévia, direito e fatos · ' + row.payee.name);
    else if (row.remaining > 0n && !isSelfPayBlocked)
      issues.push((row.ownFee ? 'Falta acertar · ' : 'Falta pagar · ') + row.payee.name);
  }
  return {
    ...calc,
    agreementIssues: calc.issues,
    projections,
    rights,
    rows,
    costsExternalPaid,
    externalPaidTotal: costsExternalPaid + ledgerExternalPaid,
    ownSettledTotal: ledgerOwnSettled,
    availableOwnFeeCash: availableForNextOwnFee,
    ...intake,
    issues: [...new Set(issues)],
  };
}
export function recordRights(state, id, role, input) {
  openAccount(state, id, role);
  const calc = economic(state, id);
  requireValue(calc.issues.length === 0, calc.issues.join(' '));
  requireValue(input.reason?.trim(), 'Identifique o acordo que constitui estes direitos.');
  const { show, terms } = calc;
  if (!show.economicTerms?.length && terms?.inherited) {
    (show.economicTerms ??= []).push({ ...terms, inherited: false });
  }
  const items = calc.lines.map((l) => {
    const p = person(state, l.personId);
    return {
      id: lineId(l),
      personId: l.personId,
      kind: l.kind,
      amount: String(l.amount),
      units: l.units,
      destination: p.destination || '',
      destinationType: p.destinationType || 'pix',
    };
  });
  const prior = last(show.rights);
  if (prior && same(items, prior.items) && terms.payer === prior.payer && terms.id === prior.termsId) return;
  requireValue(!prior || input.reagreed === true, 'Identifique o novo acordo explícito dos titulares.');
  (show.rights ??= []).push({
    id: uid(),
    termsId: terms.id,
    base: calc.base,
    versionId: calc.version.id,
    payer: terms.payer,
    items,
    ...stamp(role),
    reason: input.reason.trim(),
  });
}
export function recordEconomicPayment(state, id, role, input) {
  const { show } = openAccount(state, id, role);
  const list = show.economicPayments ?? [];
  if (input.requestId && list.some((p) => p.id === input.requestId || p.requestId === input.requestId)) return;
  const pos = position(state, id);
  const { rows, terms, rights } = pos;
  let row = rows.find((r) => r.line === input.line);
  if (!row && !input.direct && !input.paymentId && input.occurred && Object.hasOwn(label, input.kind)) {
    const payee = person(state, input.personId);
    requireValue(payee && input.reason?.trim(), 'Identifique o titular e a origem do fato independente.');
    const line = input.kind + ':' + payee.id;
    row = rows.find((r) => r.line === line) ?? { line, kind: input.kind, personId: payee.id, payee, facts: [] };
  }
  requireValue(
    row && (terms.scope === 'internal' || terms.scope === 'external' && (terms[row.kind]?.specific || row.right || input.paymentId)) && terms.payer,
    'Identifique o direito ou a previsão e o titular pagador.',
  );
  const prior = input.paymentId && row.facts.find((p) => p.id === input.paymentId && !p.voided);
  requireValue(!input.paymentId || (prior && input.reason?.trim()), 'Confira o fato e informe o motivo da correção.');
  if (input.undo) {
    requireValue(
      prior && input.onlyWrongRecord && prior.recipient === row.payee?.name,
      'Confirme que este registro específico não aconteceu.',
    );
    prior.voided = { ...stamp(role), reason: input.reason.trim() };
    return;
  }
  const ownFeeMode = Boolean(
    (input.direct && row.ownFee) ||
      (!input.direct && (input.ownFeeSettlement === true || (prior && isOwnFeeFact(prior)))),
  );
  let amount, destination, recipient, destinationType;
  if (input.direct) {
    requireValue(row.quote && row.quote === input.quote, 'Confira o saldo, a versão e o destino atual.');
    amount = cents(amountInput(row.remaining));
    if (ownFeeMode) {
      recipient = row.payee.name;
      destination = '';
      destinationType = 'internal_settlement';
    } else {
      ({ destination, name: recipient, destinationType = 'pix' } = row.payee);
    }
  } else if (ownFeeMode) {
    requireValue(row.ownFee, 'Acerto interno de Fee próprio só se aplica quando o titular do caixa é o mesmo do Fee.');
    requireValue(pos.result == null || pos.result >= 0n, 'Confira o resultado negativo do Show antes de acertar o Fee próprio.');
    amount = cents(input.amount);
    requireValue(input.occurred && amount > 0, 'Informe o valor acertado e confirme o registro.');
    const refundablePrior = prior && isOwnFeeFact(prior) ? BigInt(prior.amount) : 0n;
    const availableLimit = (row.ownFeeAvailable ?? 0n) + refundablePrior;
    requireValue(
      BigInt(amount) <= availableLimit,
      'Recebimento disponível no titular insuficiente para acertar este valor de Fee.',
    );
    recipient = row.payee.name;
    destination = '';
    destinationType = 'internal_settlement';
  } else {
    amount = cents(input.amount);
    destination = input.destination?.trim();
    recipient = input.recipient?.trim();
    destinationType = input.destinationType || 'other';
    requireValue(
      input.occurred && amount > 0 && recipient && destination,
      'Informe os dados efetivos e confirme o pagamento ocorrido.',
    );
  }
  requireValue(isDate(input.date), 'Informe a data real do pagamento.');
  const payer = prior?.payer ?? (terms.scope === 'external' ? row.right?.payer ?? rights?.payer : null) ?? terms.payer;
  if (!ownFeeMode) {
    requireValue(
      person(state, payer)?.name.toLocaleLowerCase() !== recipient.toLocaleLowerCase(),
      'Quitação entre contas do mesmo titular exige definição financeira.',
    );
  }
  const payment = {
    id: prior?.id || input.requestId || uid(),
    requestId: input.requestId,
    lineId: row.line,
    kind: row.kind,
    personId: row.personId,
    ...(ownFeeMode ? { settlementType: 'own_fee_settlement' } : {}),
    amount,
    recipient,
    destination,
    destinationType,
    date: input.date,
    payer,
    termsId: prior?.termsId ?? terms.id,
    rightsId: prior ? prior.rightsId : (row.right?.termsId ?? rights?.id ?? null),
    ...stamp(role),
    reason: input.reason?.trim() || (ownFeeMode ? 'Acerto operacional de Fee próprio' : ''),
    previous: prior || null,
  };
  show.economicPayments = prior ? list.map((p) => (p === prior ? payment : p)) : [...list, payment];
}
export function beginReview(state, id, role, reason) {
  const show = findShow(state, id)?.show;
  requireValue(
    financeAccess(role) && closed(show) && reason?.trim(),
    'Identifique o fechamento e o fato que motivou a revisão.',
  );
  show.financialReview = { version: last(show.closures).version, ...stamp(role), reason: reason.trim() };
}
export function closeAccount(state, id, role) {
  const found = findShow(state, id);
  requireValue(found && financeAccess(role), 'Fechamento fora do seu escopo.');
  if (closed(found.show)) return last(found.show.closures);
  const p = position(state, id);
  requireValue(!p.issues.length, p.issues.join(' '));
  const { show, terms, version, rights } = p;
  const costs = p.costs
    .filter((c) => c.category !== 'external')
    .map((c) => ({
      id: c.id,
      name: c.name,
      amount: c.amount,
      category: c.category,
      funding: c.entry.funding,
      receiverId: c.entry.receiverId || c.entry.personId || null,
      receiverAtEntry: c.entry.receiverAtEntry,
      payments: structuredClone(activePayments(c.entry)),
    }));
  const rows = p.rows.filter(r => r.right).map((r) => ({
    personId: r.personId,
    name: r.payee.name,
    kind: r.kind,
    units: r.right.units,
    amount: r.right.amount,
    payments: structuredClone(r.facts.filter((f) => !f.voided)),
  }));
  const snapshot = {
    id: uid(),
    showId: id,
    version: (show.closures?.length ?? 0) + 1,
    ...stamp(role),
    title: show.title,
    artist: show.artist,
    date: show.date,
    sold: terms.sold,
    payer: terms.payer,
    artistPayee: version.artistPayee,
    terms: structuredClone(terms),
    career: structuredClone(version),
    rights: structuredClone(rights),
    review: show.financialReview || null,
    clientId: p.deal.clientId,
    commercialTerms: p.deal.terms,
    gross: p.gross,
    base: p.base,
    budget: p.budget,
    travel: String(p.travel),
    cost: String(p.cost),
    fee: String(p.deductions.fee),
    commission: String(p.deductions.commission),
    result: String(p.result),
    received: String(p.received),
    externalPaid: String(p.externalPaidTotal),
    ownSettled: String(p.ownSettledTotal),
    priceAttributionId: last(p.deal.showPrices)?.id ?? null,
    receipts: p.receipts.map(r => {
      const entry = p.deal.receipts.find(e => receiptKey(e) === r.id);
      return {...r, attributionId:last(entry.attributions)?.id ?? null, signalId:entry.signalId ?? null};
    }),
    costs,
    rows,
  };
  (show.closures ??= []).push(snapshot);
  show.financialReview = null;
  return snapshot;
}
// Only facts and terms that affect this individual settlement can start a review.
export function financialInputs(state, id) {
  const { show, deal } = findShow(state, id);
  const p = economic(state, id);
  const intake = receiptPosition(deal, show, state);
  return JSON.stringify([
    show.title,
    show.artist,
    show.date,
    status(show),
    show.composition,
    p.gross,
    termsOf(show, state, deal).id,
    p.issues,
    deal.clientId,
    deal.terms,
    show.artistValue,
    // Uma mudança de gestão do irmão pode motivar conferência numa conclusão futura.
    // Só os fatos do depósito ou as condições deste Show alteram sua versão já fechada.
    intake.issues.filter(issue => issue !== legacyOriginIssue),
    intake.receipts.map(r => {
      const entry = deal.receipts.find(e => receiptKey(e) === r.id);
      return [r.id, r.amount, r.date, r.holder, r.book, entry.originShow, entry.signalId ?? null];
    }),
    p.costs.map((c) => [
      c.id,
      c.amount,
      c.name,
      c.category,
      c.entry.payments,
      c.entry.funding,
      c.entry.receiverId,
      c.entry.personId,
      c.entry.recipient,
    ]),
    show.rights,
    show.economicPayments,
  ]);
}
export function auditClosedChanges(before, after, role) {
  for (const deal of before.deals)
    for (const show of deal.shows) {
      if (!closed(show)) continue;
      const next = findShow(after, show.id)?.show;
      requireValue(next, 'Preserve o Show com fechamento registrado.');
      if (closed(next) && financialInputs(before, show.id) !== financialInputs(after, show.id)) {
        next.financialReview = {
          version: last(show.closures).version,
          ...stamp(role),
          reason: 'Alteração material dos fatos ou termos deste Show',
        };
      }
    }
}
// A migração não reescreve a fonte nem o demonstrativo já emitido.
export function reviewImportedClosures(state) {
  for (const deal of state.deals) for (const show of deal.shows) {
    if (!closed(show)) continue;
    const p = position(state,show.id);
    const snapshot = last(show.closures);
    const changedOrigin = snapshot.receipts?.some(prior => {
      const current = p.receipts.find(r => r.id === prior.id);
      return current && ((Object.hasOwn(prior, 'holder') && prior.holder !== current.holder) ||
        (prior.book ?? null) !== (current.book ?? null));
    });
    const invalidHistoricalLink = snapshot.receipts?.some(prior => {
      const entry = deal.receipts?.find(e => receiptKey(e) === prior.id && !e.voided);
      return entry && (receiptLink(deal,entry).issue || (Object.hasOwn(prior,'signalId') &&
        (entry.signalId ?? null) !== prior.signalId));
    });
    const priceChanged = snapshot.gross !== p.gross || p.issues.includes('Atribuição econômica do pacote incompleta.');
    const material = (priceChanged && 'Preço ou atribuição econômica do Show exige revisão.') || (invalidHistoricalLink && 'Vínculo de sinal do recebimento fechado exige conciliação.') || (changedOrigin && 'Titular ou classificação do recebimento difere da versão fechada.') || p.issues.find(issue=>issue.startsWith('Atribuições do depósito excedem') || issue.includes('fora do escopo confirmado') || issue.includes('condições alteradas')) ||
      (p.rows.some(r=>r.right && r.forecast && r.right.units!==r.forecast.units) && 'Participação acordada alterada.');
    if(material) show.financialReview={version:last(show.closures).version,...stamp('lab'),reason:material};
  }
  return state;
}
export function statement(state, id, role, version) {
  const show = findShow(state, id)?.show;
  const snap = show?.closures?.find((s) => s.version === Number(version));
  requireValue(
    snap && (financeAccess(role) || (ROLES[role]?.artist === snap.artist && show.artist === snap.artist)),
    'Demonstrativo fora do seu escopo.',
  );
  const own = snap.rows.filter((r) => r.kind === 'share' && r.personId === snap.artistPayee);
  return {
    id: snap.id,
    showId: id,
    version: snap.version,
    at: snap.at,
    title: snap.title,
    artist: snap.artist,
    date: snap.date,
    gross: snap.gross,
    base: snap.base,
    budget: snap.budget,
    fee: snap.fee,
    commission: snap.commission,
    result: snap.result,
    received: snap.received,
    externalPaid: snap.externalPaid ?? null,
    ownSettled: snap.ownSettled ?? '0',
    cost: snap.cost,
    own: String(sum(own.map((r) => r.amount))),
    share: own[0]?.units ?? null,
    receipts: snap.receipts.map(({ date, amount }) => ({ date, amount })),
    costs: snap.costs.map(({ name, amount }) => ({ name, amount })),
    payments: own.flatMap((r) => r.payments.map(({ date, amount }) => ({ date, amount }))),
  };
}
