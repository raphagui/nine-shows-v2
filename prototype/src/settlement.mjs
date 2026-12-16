import { receiptLink, signalScope } from './signals.mjs';
import { allShows, amountInput, cents, findShow, isDate, money, priceGroups, ROLES, status, uid } from './domain.mjs';
import { activeEntries, activePayments, balance, canEditFinance, canOpenFinance, financeAccess, knownPreviouslyPaid, paid, paymentDivergence, peopleCatalog, person, productionRecord, receiver } from './production.mjs';
import { accountReceipts, receiptAssignments, receiptCustodianTeamId, receiptKey } from './receipts.mjs';
import {
  actorTeamId,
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
import {
  NINE_TEAM_ID,
  canViewStatement,
  resolveActor,
  showClosuresForTeam,
  showFinanceTeamId,
  showReviewForTeam,
  teamById,
  teamName,
} from './teams.mjs';
import { teamFeeSummary } from './team-fees.mjs';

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
      financeAccess(role, state) &&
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
  entry.attributions = [...(entry.attributions ?? []), { id: uid(), values, reason, auto: Boolean(input.auto), ...stamp(role) }];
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
  const custodianTeam = receiptCustodianTeamId(state, deal, entry);
  const showTeam = (s) => showFinanceTeamId(state, s);
  const openShows = deal.shows.filter((s) => remainingByShow.has(s.id));
  const matching = openShows.filter((s) => {
    if (custodianTeam) return showTeam(s) === custodianTeam;
    const sc = termsOf(s, state, deal).scope;
    if (entry.book === 'external') return ['external', 'none'].includes(sc);
    if (entry.book === 'internal') return sc === 'internal';
    return true;
  });
  // PF-I02 + PF-I11 + T02: completar SOMENTE saldo não atribuído e apenas quando inequívoco,
  // primeiro nas apresentações da mesma equipe custodiante e, se esgotadas e houver saldo restante inequívoco
  // nas demais equipes do acordo, atribuir sem presumir prioridade/proporção nem sobrescrever atribuições anteriores.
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
  if (unassigned > 0n && matchingExhausted && (custodianTeam || entry.book === 'internal' || entry.book === 'external')) {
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
  // T02: verificar fechamento exato por equipe custodiante (funciona para N equipes)
  const custodianTeams = [...new Set(pending.map((e) => receiptCustodianTeamId(state, deal, e)).filter(Boolean))];
  for (const teamId of custodianTeams) {
    const teamPending = pending.filter((e) => receiptCustodianTeamId(state, deal, e) === teamId && !receiptLink(deal, e).issue);
    if (!teamPending.length) continue;
    const teamShows = deal.shows.filter((s) => s.phase !== 'canceled' && individual(deal, s) != null && showFinanceTeamId(state, s) === teamId);
    if (!teamShows.length) continue;
    const totalNeed = sum(
      teamShows.map((s) => {
        const prior = sum(activeReceipts.map((e) => assignedCredit(deal, s, e, receiptAllocation(e, deal))));
        const left = BigInt(individual(deal, s)) - prior;
        return left > 0n ? left : 0n;
      }),
    );
    const totalUnassigned = sum(teamPending.map((e) => receiptAllocation(e, deal).difference));
    const allCoverScope = teamPending.every((e) => {
      const { scope } = receiptLink(deal, e);
      return teamShows.every((s) => scope.includes(s.id));
    });
    if (totalNeed > 0n && totalUnassigned === totalNeed && allCoverScope) return true;
  }
  // PF-I11 / T02: cobertura integral inequívoca do acordo (ex.: pacote global N equipes quitado)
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
  requireValue(show?.confirmedWith && financeAccess(role, state) && deal.shows.length > 1, 'Distribuição indisponível neste acordo.');
  const pending = (deal.receipts ?? []).filter((e) => !e.voided && receiptAllocation(e, deal).difference > 0n);
  requireValue(pending.length > 0, 'Todos os recebimentos deste acordo já estão distribuídos.');

  // Executa sobre clone primeiro para garantir atomicidade completa (PF-I02)
  const working = structuredClone(state);
  const wDeal = findShow(working, id).deal;
  let applied = 0;

  // 1) Fase própria por equipe custodiante ANTES de qualquer sobra cruzada (H08: impede cruzamento por ordem de depósitos)
  {
    const activeReceipts = (wDeal.receipts ?? []).filter((e) => !e.voided);
    const custodianTeams = [...new Set(activeReceipts.map((e) => receiptCustodianTeamId(working, wDeal, e)).filter(Boolean))];
    for (const teamId of custodianTeams) {
      const currActive = (wDeal.receipts ?? []).filter((e) => !e.voided);
      const teamPending = currActive.filter((e) => receiptCustodianTeamId(working, wDeal, e) === teamId && receiptAllocation(e, wDeal).difference > 0n && !receiptLink(wDeal, e).issue);
      if (!teamPending.length) continue;
      const teamShows = wDeal.shows.filter((s) => s.phase !== 'canceled' && individual(wDeal, s) != null && showFinanceTeamId(working, s) === teamId);
      if (!teamShows.length) continue;
      const needs = new Map();
      for (const s of teamShows) {
        const prior = sum(currActive.map((e) => assignedCredit(wDeal, s, e, receiptAllocation(e, wDeal))));
        const left = BigInt(individual(wDeal, s)) - prior;
        if (left > 0n) needs.set(s.id, left);
      }
      const totalNeed = sum([...needs.values()]);
      const totalUnassigned = sum(teamPending.map((e) => receiptAllocation(e, wDeal).difference));
      const allCoverScope = teamPending.every((e) => {
        const { scope } = receiptLink(wDeal, e);
        return [...needs.keys()].every((sid) => scope.includes(sid));
      });
      if (totalNeed > 0n && (teamShows.length === 1 || totalUnassigned >= totalNeed) && allCoverScope) {
        for (const entry of teamPending) {
          const existing = { ...receiptAssignments(entry, wDeal) };
          let pool = receiptAllocation(entry, wDeal).difference;
          const merged = { ...existing };
          let added = 0n;
          for (const [sid, need] of needs.entries()) {
            if (pool <= 0n) break;
            if (need <= 0n) continue;
            const take = pool < need ? pool : need;
            merged[sid] = Number(BigInt(merged[sid] ?? 0) + take);
            needs.set(sid, need - take);
            pool -= take;
            added += take;
          }
          if (added > 0n) {
            const values = Object.fromEntries(wDeal.shows.map((s) => [s.id, merged[s.id] ? amountInput(merged[s.id]) : '']));
            attributeReceipt(working, id, role, {
              receiptId: receiptKey(entry),
              values,
              reason: 'Quitação integral da equipe distribuída conforme valores individuais acordados',
              auto: true,
            });
            applied++;
          }
        }
      }
    }
  }

  // 2) Resolve sobras/entradas inequivocamente distribuíveis em rodadas
  for (let pass = 0; pass < 6; pass++) {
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
        auto: true,
      });
      passApplied++;
      applied++;
    }
    if (!passApplied) break;
  }

  // 3) Cobertura integral inequívoca do acordo (N equipes)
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
          const custTeam = receiptCustodianTeamId(working, wDeal, entry);
          const orderedIds = [...needs.keys()].sort((aId, bId) => {
            const sa = wDeal.shows.find((s) => s.id === aId);
            const sb = wDeal.shows.find((s) => s.id === bId);
            const ma = custTeam ? showFinanceTeamId(working, sa) === custTeam : false;
            const mb = custTeam ? showFinanceTeamId(working, sb) === custTeam : false;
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
            auto: true,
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

// =========================================================================
// T02 + PF-I11 + PF-R01/R02/R03 · Motor generalizado de custódia e repasses para N equipes
// =========================================================================

function historicalShowTeamId(state, show) {
  // PF-R01: se o Show já possui fechamento definitivo, preserva a equipe que geriu o fechamento;
  // caso contrário usa a equipe financeira atual (ou anterior se cancelado/alterado).
  if (closed(show, NINE_TEAM_ID)) {
    const snapScope = last(show.closures)?.terms?.scope;
    if (snapScope === 'internal') return NINE_TEAM_ID;
  }
  const current = showFinanceTeamId(state, show);
  if (current) return current;
  // Se foi alterado para none/unknown mas teve termos históricos com equipe, recupera referência
  const prevTerm = (show.economicTerms ?? []).findLast((t) => t.scope === 'internal' || t.financeTeamId);
  if (prevTerm) return prevTerm.scope === 'internal' ? NINE_TEAM_ID : prevTerm.financeTeamId;
  return null;
}

function resolveTransferEndpoints(state, deal, t, knownExternalTeams) {
  let fromTeamId = t.fromTeamId || null;
  let toTeamId = t.toTeamId || null;
  if (!fromTeamId || !toTeamId) {
    if (t.direction === 'external_to_internal') {
      toTeamId = toTeamId || NINE_TEAM_ID;
      fromTeamId = fromTeamId || (knownExternalTeams.length === 1 ? knownExternalTeams[0] : knownExternalTeams[0] || 'team-external-legacy');
    } else if (t.direction === 'internal_to_external') {
      fromTeamId = fromTeamId || NINE_TEAM_ID;
      toTeamId = toTeamId || (knownExternalTeams.length === 1 ? knownExternalTeams[0] : knownExternalTeams[0] || 'team-external-legacy');
    }
  }
  return { fromTeamId, toTeamId };
}

export function dealTeamPosition(state, deal) {
  const empty = {
    isMixed: false,
    hasMultiTeam: false,
    hasHistoricalActivity: false,
    internalShows: [],
    externalShows: [],
    teams: [],
    externalTeamLabel: '',
    externalHeldByShow: new Map(),
    nineTransitByShow: new Map(),
    inboundByShow: new Map(),
    divergentInboundByShow: new Map(),
    pendingInboundByShow: new Map(),
    externalHeldTotal: 0n,
    nineTransitTotal: 0n,
    transfersIn: 0n,
    transfersOut: 0n,
    pendingInbound: 0n,
    pendingOutbound: 0n,
    excessInbound: 0n,
    excessOutbound: 0n,
    externalToExternalPending: 0n,
    unidentifiedExternalHeld: 0n,
    obligations: [],
    byTeam: new Map(),
    transfers: [],
  };
  if (!state || !deal || deal.shows.length <= 1) return empty;

  const activeShows = deal.shows.filter((s) => s.phase !== 'canceled');
  const showTeamMap = new Map();
  const teamIdsSet = new Set();
  for (const s of deal.shows) {
    const tId = historicalShowTeamId(state, s);
    if (tId) {
      showTeamMap.set(s.id, tId);
      if (s.phase !== 'canceled') teamIdsSet.add(tId);
    }
  }

  const activeReceipts = (deal.receipts ?? []).filter((e) => !e.voided);
  const transfers = deal.teamTransfers ?? [];
  const activeTransfers = transfers.filter((t) => !t.voided);

  // PF-R01: coletar também equipes que participam em recebimentos ou repasses históricos!
  for (const e of activeReceipts) {
    const cust = receiptCustodianTeamId(state, deal, e);
    if (cust) teamIdsSet.add(cust);
  }
  for (const t of transfers) {
    if (t.fromTeamId) teamIdsSet.add(t.fromTeamId);
    if (t.toTeamId) teamIdsSet.add(t.toTeamId);
  }

  const internalShows = activeShows.filter((s) => showTeamMap.get(s.id) === NINE_TEAM_ID);
  const externalShows = activeShows.filter((s) => {
    const t = showTeamMap.get(s.id);
    return Boolean(t && t !== NINE_TEAM_ID);
  });
  const knownExternalTeams = [...teamIdsSet].filter((t) => t !== NINE_TEAM_ID);

  // Verificar se há qualquer custódia cruzada ou repasse histórico (PF-R01)
  let hasCrossCustody = false;
  let unidentifiedExternalHeld = 0n;
  // Map<pairKey, { fromTeamId, toTeamId, heldByShow: Map<showId, bigint> }>
  const pairHeld = new Map();
  const addPairHeld = (fromTeamId, toTeamId, showId, amount) => {
    const key = fromTeamId + '->' + toTeamId;
    if (!pairHeld.has(key)) pairHeld.set(key, { fromTeamId, toTeamId, heldByShow: new Map() });
    const entry = pairHeld.get(key);
    entry.heldByShow.set(showId, (entry.heldByShow.get(showId) ?? 0n) + amount);
    hasCrossCustody = true;
  };

  // Rastrear também quanto cada equipe recebeu diretamente do contratante
  const directReceivedByTeam = new Map();

  for (const e of activeReceipts) {
    const link = receiptLink(deal, e);
    if (link.issue) continue;
    const alloc = receiptAllocation(e, deal);
    if (alloc.difference < 0n) continue;
    const custodian = receiptCustodianTeamId(state, deal, e);
    if (custodian) {
      directReceivedByTeam.set(custodian, (directReceivedByTeam.get(custodian) ?? 0n) + BigInt(e.amount));
    }
    for (const s of deal.shows) {
      const credit = BigInt(assignedCredit(deal, s, e, alloc));
      if (credit <= 0n) continue;
      const ownerTeam = showTeamMap.get(s.id);
      if (!ownerTeam) continue;
      if (e.book === 'external' && !custodian) {
        // Múltiplas equipes externas no acordo e depósito externo sem equipe recebedora informada
        if (ownerTeam === NINE_TEAM_ID || knownExternalTeams.length > 1) {
          unidentifiedExternalHeld += credit;
          hasCrossCustody = true;
        }
        continue;
      }
      if (!custodian) continue;
      if (custodian !== ownerTeam) {
        addPairHeld(custodian, ownerTeam, s.id, credit);
      }
    }
  }

  const hasHistoricalActivity = transfers.length > 0 || hasCrossCustody;
  const hasMultiTeam = teamIdsSet.size >= 2 || hasHistoricalActivity;
  const isMixed =
    (internalShows.length > 0 && externalShows.length > 0) ||
    hasHistoricalActivity;

  if (!hasMultiTeam && !isMixed) return empty;

  // Garantir que todos os pares presentes em repasses históricos também apareçam nas obrigações (PF-R01!)
  for (const t of activeTransfers) {
    const { fromTeamId, toTeamId } = resolveTransferEndpoints(state, deal, t, knownExternalTeams);
    if (!fromTeamId || !toTeamId) continue;
    const key = fromTeamId + '->' + toTeamId;
    if (!pairHeld.has(key)) {
      pairHeld.set(key, { fromTeamId, toTeamId, heldByShow: new Map() });
    }
  }

  // Agregar repasses válidos vs divergentes por par e por apresentação (PF-R02 + PF-R03)
  const pairTransfers = new Map();
  const pairDivergent = new Map();
  const pairShowTransfers = new Map();
  const divergentInboundByShow = new Map(deal.shows.map((s) => [s.id, 0n]));

  for (const t of activeTransfers) {
    const { fromTeamId, toTeamId } = resolveTransferEndpoints(state, deal, t, knownExternalTeams);
    if (!fromTeamId || !toTeamId) continue;
    const key = fromTeamId + '->' + toTeamId;
    const amt = BigInt(t.amount);
    const pair = pairHeld.get(key);
    const heldShowIds = pair ? [...pair.heldByShow.keys()] : [];
    let targetShowId = t.showId || null;
    if (!targetShowId && heldShowIds.length === 1) targetShowId = heldShowIds[0];
    if (!targetShowId && toTeamId === NINE_TEAM_ID && internalShows.length === 1) targetShowId = internalShows[0].id;

    // PF-R02: conferir se o titular efetivo de um repasse para Nine coincide com o titular pagador do Show
    let isDivergent = Boolean(t.holderDivergent);
    if (!isDivergent && toTeamId === NINE_TEAM_ID && targetShowId && t.holder) {
      const targetShow = deal.shows.find((s) => s.id === targetShowId);
      const expectedPayer = targetShow ? termsOf(targetShow, state, deal, NINE_TEAM_ID).payer : null;
      if (expectedPayer && t.holder !== expectedPayer) {
        isDivergent = true;
      }
    }

    if (isDivergent) {
      pairDivergent.set(key, (pairDivergent.get(key) ?? 0n) + amt);
      if (targetShowId && toTeamId === NINE_TEAM_ID) {
        divergentInboundByShow.set(targetShowId, (divergentInboundByShow.get(targetShowId) ?? 0n) + amt);
      }
      continue;
    }

    pairTransfers.set(key, (pairTransfers.get(key) ?? 0n) + amt);
    if (targetShowId) {
      const sk = key + '::' + targetShowId;
      pairShowTransfers.set(sk, (pairShowTransfers.get(sk) ?? 0n) + amt);
    }
  }

  // Montar lista canônica de obrigações por par (fromTeamId -> toTeamId)
  const obligations = [];
  const externalHeldByShow = new Map(deal.shows.filter((s) => showTeamMap.get(s.id) === NINE_TEAM_ID).map((s) => [s.id, 0n]));
  const nineTransitByShow = new Map(deal.shows.filter((s) => showTeamMap.get(s.id) && showTeamMap.get(s.id) !== NINE_TEAM_ID).map((s) => [s.id, 0n]));
  const inboundByShow = new Map(deal.shows.filter((s) => showTeamMap.get(s.id) === NINE_TEAM_ID).map((s) => [s.id, 0n]));

  for (const [key, entry] of pairHeld.entries()) {
    const { fromTeamId, toTeamId, heldByShow } = entry;
    const direction =
      fromTeamId === NINE_TEAM_ID
        ? 'internal_to_external'
        : toTeamId === NINE_TEAM_ID
          ? 'external_to_internal'
          : 'external_to_external';
    const pairHeldTotal = sum([...heldByShow.values()]);
    const pairTransferredTotal = pairTransfers.get(key) ?? 0n;
    const pairDivergentTotal = pairDivergent.get(key) ?? 0n;

    // Se houver repasses no nível do par sem showId específico, distribuir proporcionalmente/por ordem apenas para exibição por Show quando inequívoco
    const showIds = [...new Set([...heldByShow.keys(), ...activeTransfers.filter((t) => {
      const ep = resolveTransferEndpoints(state, deal, t, knownExternalTeams);
      return ep.fromTeamId === fromTeamId && ep.toTeamId === toTeamId && t.showId;
    }).map((t) => t.showId)])];

    const showDetails = showIds.map((sid) => {
      const s = deal.shows.find((item) => item.id === sid);
      const held = heldByShow.get(sid) ?? 0n;
      const directToShow = pairShowTransfers.get(key + '::' + sid) ?? 0n;
      const transferred =
        directToShow > 0n
          ? directToShow
          : showIds.length === 1
            ? pairTransferredTotal
            : 0n;
      const pending = held > transferred ? held - transferred : 0n;
      const excess = transferred > held ? transferred - held : 0n;
      if (toTeamId === NINE_TEAM_ID) {
        externalHeldByShow.set(sid, (externalHeldByShow.get(sid) ?? 0n) + held);
        inboundByShow.set(sid, (inboundByShow.get(sid) ?? 0n) + transferred);
      } else if (fromTeamId === NINE_TEAM_ID) {
        nineTransitByShow.set(sid, (nineTransitByShow.get(sid) ?? 0n) + held);
      }
      return {
        showId: sid,
        artist: s?.artist || '',
        title: s?.title || '',
        canceled: s?.phase === 'canceled',
        held,
        transferred,
        pending,
        excess,
      };
    });

    // Para compatibilidade quando há apenas 1 Show Nine e um repasse histórico sem showId
    if (toTeamId === NINE_TEAM_ID && showIds.length === 0 && internalShows.length === 1 && pairTransferredTotal > 0n) {
      const sid = internalShows[0].id;
      inboundByShow.set(sid, (inboundByShow.get(sid) ?? 0n) + pairTransferredTotal);
    }

    const pending = pairHeldTotal > pairTransferredTotal ? pairHeldTotal - pairTransferredTotal : 0n;
    const excess = pairTransferredTotal > pairHeldTotal ? pairTransferredTotal - pairHeldTotal : 0n;

    obligations.push({
      key,
      fromTeamId,
      fromTeamName: teamName(state, fromTeamId),
      toTeamId,
      toTeamName: teamName(state, toTeamId),
      direction,
      shows: showDetails,
      held: pairHeldTotal,
      transferred: pairTransferredTotal,
      divergentTransferred: pairDivergentTotal,
      pending,
      excess,
    });
  }

  // Calcular totais Nine e por equipe (sem misturar saldos de equipes distintas!)
  const pendingInboundByShow = new Map();
  let pendingInbound = 0n;
  let excessInbound = 0n;
  for (const [sid, held] of externalHeldByShow.entries()) {
    const rec = inboundByShow.get(sid) ?? 0n;
    const pend = held > rec ? held - rec : 0n;
    pendingInboundByShow.set(sid, pend);
    pendingInbound += pend;
    if (rec > held) excessInbound += rec - held;
  }
  // Incluir também obrigações para Nine sem show mapeado (caso de alteração histórica total)
  const nineInboundObls = obligations.filter((o) => o.toTeamId === NINE_TEAM_ID);
  const nineOutboundObls = obligations.filter((o) => o.fromTeamId === NINE_TEAM_ID);
  const extToExtObls = obligations.filter((o) => o.fromTeamId !== NINE_TEAM_ID && o.toTeamId !== NINE_TEAM_ID);

  const externalHeldTotal = sum(nineInboundObls.map((o) => o.held));
  const nineTransitTotal = sum(nineOutboundObls.map((o) => o.held));
  const transfersIn = sum(nineInboundObls.map((o) => o.transferred));
  const transfersOut = sum(nineOutboundObls.map((o) => o.transferred));
  const pendingOutbound = sum(nineOutboundObls.map((o) => o.pending));
  const excessOutbound = sum(nineOutboundObls.map((o) => o.excess));
  const externalToExternalPending = sum(extToExtObls.map((o) => o.pending));

  // Posição agregada por equipe (para projeções contextuais T02!)
  const byTeam = new Map();
  for (const tId of teamIdsSet) {
    const teamShows = deal.shows.filter((s) => showTeamMap.get(s.id) === tId && s.phase !== 'canceled');
    const knownPrices = teamShows.map((s) => individual(deal, s)).filter((v) => v != null);
    const entitlement = knownPrices.length === teamShows.length ? sum(knownPrices) : null;
    const inboundObls = obligations.filter((o) => o.toTeamId === tId);
    const outboundObls = obligations.filter((o) => o.fromTeamId === tId);
    byTeam.set(tId, {
      teamId: tId,
      name: teamName(state, tId),
      shows: teamShows,
      entitlement,
      directReceived: directReceivedByTeam.get(tId) ?? 0n,
      inboundHeld: sum(inboundObls.map((o) => o.held)),
      inboundTransferred: sum(inboundObls.map((o) => o.transferred)),
      inboundPending: sum(inboundObls.map((o) => o.pending)),
      outboundTransit: sum(outboundObls.map((o) => o.held)),
      outboundTransferred: sum(outboundObls.map((o) => o.transferred)),
      outboundPending: sum(outboundObls.map((o) => o.pending)),
    });
  }

  const extTeamLabels = knownExternalTeams.map((tId) => teamName(state, tId));
  const nineTeamSummary = byTeam.get(NINE_TEAM_ID);
  const internalNetCash = nineTeamSummary
    ? nineTeamSummary.directReceived - nineTeamSummary.outboundTransit + nineTeamSummary.inboundTransferred
    : 0n;
  const divergentTransfers = activeTransfers.filter((t) => {
    if (t.holderDivergent) return true;
    const ep = resolveTransferEndpoints(state, deal, t, knownExternalTeams);
    if (ep.toTeamId !== NINE_TEAM_ID || !t.holder) return false;
    const sid = t.showId || (internalShows.length === 1 ? internalShows[0].id : null);
    const sh = sid ? deal.shows.find((s) => s.id === sid) : null;
    const exp = sh ? termsOf(sh, state, deal, NINE_TEAM_ID).payer : null;
    return Boolean(exp && t.holder !== exp);
  });

  return {
    isMixed: true,
    hasMultiTeam,
    hasHistoricalActivity,
    hasHistoricalTransfers: transfers.length > 0,
    teamCount: teamIdsSet.size,
    internalNetCash,
    divergentTransfers,
    internalShows,
    externalShows,
    teams: [...teamIdsSet].map((tId) => ({ id: tId, name: teamName(state, tId) })),
    externalTeamLabel:
      extTeamLabels.length === 1
        ? extTeamLabels[0]
        : extTeamLabels.length > 1
          ? extTeamLabels.join(' · ')
          : externalShows.map((s) => s.artist).join(' · '),
    externalHeldByShow,
    nineTransitByShow,
    inboundByShow,
    divergentInboundByShow,
    pendingInboundByShow,
    externalHeldTotal,
    nineTransitTotal,
    transfersIn,
    transfersOut,
    pendingInbound,
    pendingOutbound,
    excessInbound,
    excessOutbound,
    externalToExternalPending,
    unidentifiedExternalHeld,
    obligations,
    byTeam,
    transfers,
  };
}

export function saveTeamTransfer(state, id, role, input) {
  const { deal, show } = findShow(state, id) ?? {};
  requireValue(show?.confirmedWith && financeAccess(role, state), 'Repasse fora do seu escopo financeiro.');
  const pos = dealTeamPosition(state, deal);
  requireValue(pos.isMixed || pos.hasMultiTeam, 'Repasses entre equipes aplicam-se somente a acordos com múltiplas equipes.');
  const list = deal.teamTransfers ?? [];
  const prior = input.transferId ? list.find((t) => !t.voided && t.id === input.transferId) : null;
  if (input.transferId) requireValue(prior, 'Repasse indisponível para edição.');
  if (!prior && input.requestId && list.some((t) => t.requestId === input.requestId)) return;

  const knownExternalTeams = pos.teams.map((t) => t.id).filter((tId) => tId !== NINE_TEAM_ID);
  let fromTeamId = String(input.fromTeamId ?? prior?.fromTeamId ?? '').trim() || null;
  let toTeamId = String(input.toTeamId ?? prior?.toTeamId ?? '').trim() || null;
  let direction = prior?.direction ?? input.direction ?? '';

  if (fromTeamId && toTeamId) {
    requireValue(fromTeamId !== toTeamId, 'Origem e destino do repasse devem ser equipes distintas.');
    direction =
      fromTeamId === NINE_TEAM_ID
        ? 'internal_to_external'
        : toTeamId === NINE_TEAM_ID
          ? 'external_to_internal'
          : 'external_to_external';
  } else {
    requireValue(
      ['external_to_internal', 'internal_to_external', 'external_to_external'].includes(direction),
      'Informe a direção ou as equipes do repasse.',
    );
    if (direction === 'external_to_internal') {
      toTeamId = NINE_TEAM_ID;
      if (!fromTeamId) {
        const pendingFroms = pos.obligations.filter((o) => o.toTeamId === NINE_TEAM_ID && o.pending > 0n);
        if (pendingFroms.length === 1) fromTeamId = pendingFroms[0].fromTeamId;
        else if (knownExternalTeams.length === 1) fromTeamId = knownExternalTeams[0];
      }
      requireValue(fromTeamId && fromTeamId !== NINE_TEAM_ID, 'Selecione a equipe externa que realizou o repasse.');
    } else if (direction === 'internal_to_external') {
      fromTeamId = NINE_TEAM_ID;
      if (!toTeamId) {
        const pendingTos = pos.obligations.filter((o) => o.fromTeamId === NINE_TEAM_ID && o.pending > 0n);
        if (pendingTos.length === 1) toTeamId = pendingTos[0].toTeamId;
        else if (knownExternalTeams.length === 1) toTeamId = knownExternalTeams[0];
      }
      requireValue(toTeamId && toTeamId !== NINE_TEAM_ID, 'Selecione a equipe externa destinatária do repasse.');
    } else {
      requireValue(fromTeamId && toTeamId && fromTeamId !== toTeamId, 'Selecione a equipe pagadora e a destinatária do repasse externo.');
    }
  }

  // Autorização contextual: equipe externa só pode registrar repasse em que participa!
  const actorCtx = state?.people ? resolveActor(state, role) : null;
  if (actorCtx?.isExternalCtx && !actorCtx.isNineAdmin) {
    requireValue(
      actorCtx.ctx === fromTeamId || actorCtx.ctx === toTeamId,
      'Esta equipe não participa deste repasse.',
    );
  }

  const amount = cents(input.amount);
  requireValue(amount != null && amount > 0, 'Informe um valor de repasse maior que zero.');
  requireValue(isDate(input.date), 'Informe a data real do repasse.');

  const obl = pos.obligations.find((o) => o.fromTeamId === fromTeamId && o.toTeamId === toTeamId);
  requireValue(obl && obl.held > 0n, 'Não há saldo de repasse pendente entre ' + teamName(state, fromTeamId) + ' e ' + teamName(state, toTeamId) + '.');

  let targetShowId = input.showId?.trim() || prior?.showId || null;
  const oblShows = obl.shows ?? [];
  if (!targetShowId && oblShows.length === 1) {
    targetShowId = oblShows[0].showId;
  }
  if (toTeamId === NINE_TEAM_ID) {
    if (!targetShowId) {
      const heldShows = oblShows.filter((s) => s.held > 0n);
      if (heldShows.length === 1) targetShowId = heldShows[0].showId;
      else if (pos.internalShows.length === 1) targetShowId = pos.internalShows[0].id;
    }
    requireValue(
      targetShowId && (oblShows.some((s) => s.showId === targetShowId) || pos.internalShows.some((s) => s.id === targetShowId)),
      'Selecione a apresentação Nine referente ao repasse recebido.',
    );
  }

  // PF-R02: validar titular efetivo para a apresentação efetivamente selecionada!
  const targetShowObj = targetShowId ? deal.shows.find((s) => s.id === targetShowId) : show;
  const expectedHolder =
    toTeamId === NINE_TEAM_ID
      ? (targetShowObj ? termsOf(targetShowObj, state, deal, NINE_TEAM_ID).payer || termsOf(targetShowObj, state, deal, NINE_TEAM_ID).holder : null) || 'nine-organization'
      : teamById(state, toTeamId)?.holderId || null;

  const holder =
    input.holder?.trim() ||
    prior?.holder ||
    expectedHolder ||
    (toTeamId === NINE_TEAM_ID ? 'nine-organization' : null);
  if (toTeamId === NINE_TEAM_ID) {
    requireValue(holder && person(state, holder), 'Informe o titular interno do repasse.');
  } else if (holder) {
    requireValue(person(state, holder), 'Titular destinatário indisponível.');
  }

  let holderDivergent = false;
  if (toTeamId === NINE_TEAM_ID && targetShowObj) {
    const expectedPayer = termsOf(targetShowObj, state, deal, NINE_TEAM_ID).payer;
    if (expectedPayer && holder !== expectedPayer) {
      if (input.allowDivergentHolder !== true) {
        const gotName = person(state, holder)?.name || holder;
        const expName = person(state, expectedPayer)?.name || expectedPayer;
        throw new Error(
          'O titular informado (' +
            gotName +
            ') difere do titular pagador desta apresentação (' +
            expName +
            '). Confira o destino ou registre explicitamente como titular alternativo.',
        );
      }
      holderDivergent = true;
    }
  }

  // Validar teto ESTRITAMENTE no par (fromTeamId -> toTeamId) e no Show se especificado (PF-R03!)
  const priorSamePair = prior && resolveTransferEndpoints(state, deal, prior, knownExternalTeams);
  const priorRefund =
    prior && priorSamePair.fromTeamId === fromTeamId && priorSamePair.toTeamId === toTeamId && !prior.holderDivergent
      ? BigInt(prior.amount)
      : 0n;
  if (targetShowId && oblShows.some((s) => s.showId === targetShowId)) {
    const sh = oblShows.find((s) => s.showId === targetShowId);
    const shRefund = prior && prior.showId === targetShowId && !prior.holderDivergent ? BigInt(prior.amount) : 0n;
    const alreadyForShow = sh.transferred - shRefund;
    const maxShow = sh.held > alreadyForShow ? sh.held - alreadyForShow : 0n;
    if (!holderDivergent) {
      requireValue(
        BigInt(amount) <= maxShow,
        maxShow > 0n
          ? 'O valor informado excede o saldo pendente de repasse (' + money(maxShow) + ') para esta apresentação.'
          : 'Não há saldo pendente de repasse para esta apresentação.',
      );
    }
  } else if (!holderDivergent) {
    const alreadyPair = obl.transferred - priorRefund;
    const maxPair = obl.held > alreadyPair ? obl.held - alreadyPair : 0n;
    requireValue(
      BigInt(amount) <= maxPair,
      maxPair > 0n
        ? 'O valor informado excede o saldo pendente de repasse para ' + teamName(state, toTeamId) + ' (' + money(maxPair) + ').'
        : 'Não há saldo pendente de repasse entre ' + teamName(state, fromTeamId) + ' e ' + teamName(state, toTeamId) + '.',
    );
  }

  const note = String(input.note ?? '').trim();
  const defaultCounterparty =
    direction === 'external_to_internal'
      ? teamName(state, fromTeamId)
      : direction === 'internal_to_external'
        ? teamName(state, toTeamId)
        : teamName(state, fromTeamId) + ' → ' + teamName(state, toTeamId);
  const counterparty = String(input.counterparty ?? prior?.counterparty ?? defaultCounterparty).trim();

  // No-op em edição não exige motivo
  if (
    prior &&
    amount === prior.amount &&
    input.date === prior.date &&
    holder === prior.holder &&
    fromTeamId === (prior.fromTeamId ?? fromTeamId) &&
    toTeamId === (prior.toTeamId ?? toTeamId) &&
    counterparty === (prior.counterparty || '') &&
    note === (prior.note || '') &&
    targetShowId === (prior.showId ?? null) &&
    holderDivergent === Boolean(prior.holderDivergent)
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
    fromTeamId,
    toTeamId,
    amount,
    date: input.date,
    holder,
    ...(holderDivergent ? { holderDivergent: true, expectedHolder } : {}),
    counterparty,
    showId: targetShowId,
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
  return entry;
}

export function undoTeamTransfer(state, id, role, input) {
  const { deal, show } = findShow(state, id) ?? {};
  requireValue(show?.confirmedWith && financeAccess(role, state), 'Repasse fora do seu escopo financeiro.');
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
const teamFeeNotLocatedIssue = 'Conferir pagamento da Taxa Nine Shows não localizado pela Nine';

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

export function receiptPosition(deal, show, state = null, options = {}) {
  const viewTeamId = options?.viewTeamId || NINE_TEAM_ID;
  const isExternalTeamView = viewTeamId !== NINE_TEAM_ID;
  const account = accountReceipts(deal, show, state);
  const showTerms = termsOf(show, state, deal, viewTeamId);
  const teamPos = state ? dealTeamPosition(state, deal) : null;
  const isMixedInternal = Boolean(!isExternalTeamView && teamPos?.isMixed && showTerms.scope === 'internal');
  const isLocalTeamManaged = Boolean(isExternalTeamView && showFinanceTeamId(state, show) === viewTeamId);
  const showExternalHeld = isMixedInternal
    ? (teamPos.externalHeldByShow.get(show.id) ?? 0n)
    : isLocalTeamManaged && teamPos
      ? sum(teamPos.obligations.filter((o) => o.toTeamId === viewTeamId).flatMap((o) => o.shows.filter((s) => s.showId === show.id).map((s) => s.held)))
      : 0n;
  const showInboundConfirmed = isMixedInternal
    ? (teamPos.inboundByShow.get(show.id) ?? 0n)
    : isLocalTeamManaged && teamPos
      ? sum(teamPos.obligations.filter((o) => o.toTeamId === viewTeamId).flatMap((o) => o.shows.filter((s) => s.showId === show.id).map((s) => s.transferred)))
      : 0n;
  const showDivergentInbound = isMixedInternal ? (teamPos.divergentInboundByShow?.get(show.id) ?? 0n) : 0n;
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
    const custodianTeam = state ? receiptCustodianTeamId(state, deal, e) : null;
    const isLegitimateCrossCustody = Boolean(
      amount &&
        ((isMixedInternal && e.book === 'external') ||
          (isLocalTeamManaged && custodianTeam && custodianTeam !== viewTeamId)),
    );
    if (amount && !isExternalTeamView && e.book === 'external' && showTerms.scope === 'internal' && !isMixedInternal)
      issues.push('Entrada comprovada fora do caixa interno. Concilie o titular antes do fechamento.');
    // Em um acordo com gestão externa na abrangência da entrada, a quitação interna
    // depende de identificar o livro. O titular sozinho não discrimina esse depósito.
    if (amount && !isExternalTeamView && e.book == null && showTerms.scope === 'internal') {
      const scope = e.signalId ? link.scope :
        [show.id, ...Object.keys(allocation.values).filter(id => allocation.values[id] > 0)];
      const externalContext = deal.shows.some(s => (scope.includes(s.id) || s.id === e.originShow) &&
        ([s.financeScope, ...(s.economicTerms ?? []).map(t => t.scope)].some(v => v === 'external' || v === 'none')));
      if (externalContext) issues.push(legacyOriginIssue);
    }
    if (amount && !isExternalTeamView && !isLegitimateCrossCustody && (e.book === 'unknown' || !e.holder || e.holder !== showTerms.holder || e.holder !== showTerms.payer)) {
      issues.push('Confira o titular efetivo do recebimento e a origem dos pagamentos.');
    }
    if (amount && isLocalTeamManaged && !isLegitimateCrossCustody && (!custodianTeam || custodianTeam !== viewTeamId)) {
      issues.push('Confira em qual equipe este valor foi recebido.');
    }
    if (amount)
      receipts.push({ id: receiptKey(e), holder: e.holder ?? null, ...(e.holderTeamId ? { holderTeamId: e.holderTeamId } : {}), ...(e.book?{book:e.book}:{}), amount, date: e.date, by: e.by, at: e.at });
  }
  if ((isMixedInternal || isLocalTeamManaged) && showPendingInbound > 0n) {
    issues.push(
      (isMixedInternal ? 'Repasse pendente da equipe externa (' : 'Repasse pendente de outra equipe (') +
        money(showPendingInbound) +
        '): valor fora do caixa aguarda repasse ao titular efetivo.',
    );
  }
  if (isMixedInternal && showDivergentInbound > 0n) {
    issues.push(
      'Repasse registrado em titular divergente (' +
        money(showDivergentInbound) +
        '): o saldo devido ao titular pagador permanece aberto até conciliação.',
    );
  }
  if (isMixedInternal && teamPos?.unidentifiedExternalHeld > 0n && showExternalHeld === 0n) {
    issues.push('Identifique qual equipe externa recebeu o valor do pacote.');
  }
  if ((isMixedInternal || isLocalTeamManaged) && showInboundConfirmed > showExternalHeld) {
    issues.push(
      'Repasse recebido excede a parte retida em ' +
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
          showDivergentInbound,
          showPendingInbound,
        }
      : null,
    issues,
  };
}
export const isOwnFeeFact = (payment) => payment?.settlementType === 'own_fee_settlement';
const lineId = (line) => line.kind + ':' + line.personId;
function paymentMatchesCreditor(payment, creditorId, creditorName) {
  const recordedId = payment.receiverId || payment.payeeId;
  if (recordedId) return recordedId === creditorId;
  if (payment.recipientIdentification === 'free') return false;
  // Mantém a conciliação histórica. A identidade efetiva sem ID segue a conferir no relatório.
  return payment.recipient === creditorName;
}

export function position(state, id, options = {}) {
  const viewTeamId = options?.viewTeamId || NINE_TEAM_ID;
  const isLocalExternal = viewTeamId !== NINE_TEAM_ID;
  const calc = economic(state, id, { viewTeamId });
  const { show, deal, terms } = calc;
  const intake = receiptPosition(deal, show, state, { viewTeamId });
  const rightsList = isLocalExternal ? (show.teamRights?.[viewTeamId] ?? []) : (show.rights ?? []);
  const rights = last(rightsList);
  const ledger = isLocalExternal ? (show.teamEconomicPayments?.[viewTeamId] ?? []) : (show.economicPayments ?? []);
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
      .filter((r) =>
        isLocalExternal
          ? r.book === 'external' && (r.holderTeamId === viewTeamId || !r.holderTeamId)
          : r.book === 'internal' && r.holder === terms.payer,
      )
      .map((r) => r.amount),
  );
  const inboundToPayer =
    intake.teamTransfer?.isMixed && terms.payer
      ? sum(
          (deal.teamTransfers ?? [])
            .filter((t) => {
              if (t.voided || t.holderDivergent) return false;
              if (isLocalExternal) {
                return t.toTeamId === viewTeamId && (!t.showId || t.showId === show.id);
              }
              return (
                (t.toTeamId === NINE_TEAM_ID || t.direction === 'external_to_internal') &&
                t.holder === terms.payer &&
                (!t.showId || t.showId === show.id)
              );
            })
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
  const original = [...(rights?.items ?? []), ...(!isLocalExternal ? (show.specificRights ?? []) : [])];
  const termsHistory = isLocalExternal ? (show.teamEconomicTerms?.[viewTeamId] ?? []) : (show.economicTerms ?? []);
  const priorTerms = termsHistory.find(t => t.id === rights?.termsId);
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
        : !isOwnFeeFact(p) && paymentMatchesCreditor(p, who.personId, payee?.name) && p.payer === effectivePayer,
    );
    const specificChanged = right?.termsId && (right.payer!==terms.payer || right.base!==calc.base);
    const difference = !!specificChanged || changedAgreement || !same(forecast?.amount, right?.amount) || forecast?.units !== right?.units;
    const matchedPaid = sum(matched.map(p => p.amount));
    const remaining = right ? BigInt(right.amount) - matchedPaid : null;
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
      matchedPaid,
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
  // R01 / R07 / R08 / D05.5: obrigação compartilhada Taxa Nine Shows na apuração e fechamento da equipe externa
  if (viewTeamId !== NINE_TEAM_ID && calc.teamFee?.applicable && calc.teamFee.debtorTeamId === viewTeamId) {
    const tf = calc.teamFee;
    if (tf.confirmedExcess > 0n) {
      issues.push('Conferir excedente confirmado na Taxa Nine Shows (' + money(tf.confirmedExcess) + ').');
    }
    if (tf.declaredExcess > 0n) {
      issues.push('Conferir excedente informado na Taxa Nine Shows (' + money(tf.declaredExcess) + ').');
    }
    if (tf.divergentConfirmed > 0n) {
      issues.push('Conferir titular divergente no recebimento da Taxa Nine Shows (' + money(tf.divergentConfirmed) + ').');
    }
    if (tf.notLocatedPending > 0n) {
      issues.push(teamFeeNotLocatedIssue + ' (' + money(tf.notLocatedPending) + ').');
    }
    if (tf.due != null && tf.due > 0n && tf.remainingToInform != null && tf.remainingToInform > 0n) {
      issues.push('Falta pagar · Taxa Nine Shows (' + money(tf.remainingToInform) + ').');
    }
  }
  const dedupedIssues = [...new Set(issues)];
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
    teamFeeAwaitingNineConfirmation: Boolean(
      viewTeamId !== NINE_TEAM_ID &&
        calc.teamFee?.applicable &&
        calc.teamFee.debtorTeamId === viewTeamId &&
        calc.teamFee.declaredPending > 0n &&
        calc.teamFee.balance > 0n,
    ),
    closeable: dedupedIssues.length === 0,
    ...intake,
    issues: dedupedIssues,
  };
}
export function recordRights(state, id, role, input) {
  const { teamId } = openAccount(state, id, role);
  const isLocalExternal = teamId !== NINE_TEAM_ID;
  const calc = economic(state, id, { viewTeamId: teamId });
  requireValue(calc.issues.length === 0, calc.issues.join(' '));
  requireValue(input.reason?.trim(), 'Identifique o acordo que constitui estes direitos.');
  const { show, terms } = calc;
  if (isLocalExternal) {
    show.teamEconomicTerms ??= {};
    if (!show.teamEconomicTerms[teamId]?.length && terms?.inherited) {
      (show.teamEconomicTerms[teamId] ??= []).push({ ...terms, inherited: false });
    }
  } else if (!show.economicTerms?.length && terms?.inherited) {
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
  const currentList = isLocalExternal ? (show.teamRights?.[teamId] ?? []) : (show.rights ?? []);
  const prior = last(currentList);
  if (prior && same(items, prior.items) && terms.payer === prior.payer && terms.id === prior.termsId) return;
  requireValue(!prior || input.reagreed === true, 'Identifique o novo acordo explícito dos titulares.');
  const entry = {
    id: uid(),
    termsId: terms.id,
    base: calc.base,
    versionId: calc.version.id,
    payer: terms.payer,
    items,
    ...stamp(role),
    reason: input.reason.trim(),
  };
  if (isLocalExternal) {
    show.teamRights ??= {};
    (show.teamRights[teamId] ??= []).push(entry);
  } else {
    (show.rights ??= []).push(entry);
  }
}
export function economicPaymentRecipients(state, id, role, contextualIds = []) {
  const show = findShow(state, id)?.show;
  if (!canEditFinance(role, show, state)) return [];
  const teamId = actorTeamId(state, role);
  const people = new Map((state.people ?? []).filter(p => p.receiverId).map(p => [p.receiverId, p]));
  const onShow = new Set(contextualIds);
  for (const entry of activeEntries(productionRecord(state, id), teamId)) {
    onShow.add(entry.receiverId || entry.personId);
  }
  return peopleCatalog(state).filter(profile => {
    if (onShow.has(profile.id)) return true;
    if (profile.teamId && profile.teamId !== teamId) return false;
    const linked = people.get(profile.id);
    if (linked?.links?.length) return linked.links.some(link =>
      link.org === teamId && (link.artistScopeMode === 'all' || !link.artists?.length || link.artists.includes(show.artist)));
    return profile.teamId === teamId || teamId === NINE_TEAM_ID;
  });
}

export function recordEconomicPayment(state, id, role, input) {
  const { show, teamId } = openAccount(state, id, role);
  const isLocalExternal = teamId !== NINE_TEAM_ID;
  const list = isLocalExternal ? (show.teamEconomicPayments?.[teamId] ?? []) : (show.economicPayments ?? []);
  if (input.requestId && list.some((p) => p.id === input.requestId || p.requestId === input.requestId)) return;
  const pos = position(state, id, { viewTeamId: teamId });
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
      prior && input.onlyWrongRecord && paymentMatchesCreditor(prior, row.personId, row.payee?.name),
      'Confirme que este registro específico não aconteceu.',
    );
    prior.voided = { ...stamp(role), reason: input.reason.trim() };
    return;
  }
  const ownFeeMode = Boolean(
    (input.direct && row.ownFee) ||
      (!input.direct && (input.ownFeeSettlement === true || (prior && isOwnFeeFact(prior)))),
  );
  let amount, destination, recipient, destinationType, receiverId;
  const explicitRecipient = Object.hasOwn(input, 'receiverId');
  if (input.direct) {
    requireValue(row.quote && row.quote === input.quote, 'Confira o saldo, a versão e o destino atual.');
    amount = cents(amountInput(row.remaining));
    receiverId = row.personId;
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
    receiverId = row.personId;
    destination = '';
    destinationType = 'internal_settlement';
  } else {
    amount = cents(input.amount);
    destination = input.destination?.trim();
    recipient = input.recipient?.trim();
    if (input.receiverId) {
      const known = economicPaymentRecipients(state, id, role, [
        row.personId, prior?.receiverId, prior?.payeeId,
      ]).find(item => item.id === input.receiverId);
      requireValue(known, 'Selecione um destinatário disponível nesta ficha.');
      receiverId = known.id;
      recipient = known.name;
    } else if (!explicitRecipient && prior?.recipient === recipient) {
      receiverId = prior?.receiverId || prior?.payeeId;
    }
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
      receiverId ? payer !== receiverId : person(state, payer)?.name.toLocaleLowerCase() !== recipient.toLocaleLowerCase(),
      'Quitação entre contas do mesmo titular exige definição financeira.',
    );
  }
  const preserveLegacyIdentity = prior && !prior.receiverId && !prior.payeeId &&
    !prior.recipientIdentification && prior.recipient === recipient;
  const payment = {
    id: prior?.id || input.requestId || uid(),
    requestId: input.requestId,
    lineId: row.line,
    kind: row.kind,
    personId: row.personId,
    ...(ownFeeMode ? { settlementType: 'own_fee_settlement' } : {}),
    amount,
    recipient,
    ...(receiverId ? { receiverId } :
      (!preserveLegacyIdentity && explicitRecipient) || prior?.recipientIdentification === 'free'
        ? { recipientIdentification: 'free' } : {}),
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
  const nextList = prior ? list.map((p) => (p === prior ? payment : p)) : [...list, payment];
  if (isLocalExternal) {
    show.teamEconomicPayments ??= {};
    show.teamEconomicPayments[teamId] = nextList;
  } else {
    show.economicPayments = nextList;
  }
}
export function beginReview(state, id, role, reason) {
  const show = findShow(state, id)?.show;
  const teamId = actorTeamId(state, role);
  const closures = showClosuresForTeam(show, teamId);
  requireValue(
    financeAccess(role, state) && canOpenFinance(role, show, state) && closed(show, teamId) && reason?.trim(),
    'Identifique o fechamento e o fato que motivou a revisão.',
  );
  const reviewObj = { version: last(closures).version, ...stamp(role), reason: reason.trim() };
  if (teamId === NINE_TEAM_ID) show.financialReview = reviewObj;
  else {
    show.teamFinancialReviews ??= {};
    show.teamFinancialReviews[teamId] = reviewObj;
  }
}
export function closeAccount(state, id, role) {
  const found = findShow(state, id);
  const teamId = actorTeamId(state, role);
  const isLocalExternal = teamId !== NINE_TEAM_ID;
  requireValue(found && financeAccess(role, state) && canOpenFinance(role, found.show, state), 'Fechamento fora do seu escopo.');
  if (closed(found.show, teamId)) return last(showClosuresForTeam(found.show, teamId));
  const p = position(state, id, { viewTeamId: teamId });
  requireValue(!p.issues.length, p.issues.join(' '));
  const { show, terms, version, rights } = p;
  const priorClosures = showClosuresForTeam(show, teamId);
  const priorReview = showReviewForTeam(show, teamId);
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
    teamId,
    version: priorClosures.length + 1,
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
    review: priorReview || null,
    clientId: p.deal.clientId,
    commercialTerms: p.deal.terms,
    gross: p.gross,
    base: p.base,
    budget: p.budget,
    travel: String(p.travel),
    cost: String(p.cost),
    fee: String(p.deductions.fee),
    commission: String(p.deductions.commission),
    teamFeeDue: String(p.teamFeeDue ?? 0n),
    teamFeePaid: String(p.teamFeeConfirmed ?? 0n),
    teamFeeDeclared: String(p.teamFeeDeclared ?? 0n),
    teamFeeRule: p.teamFee?.applicable ? p.teamFee.ruleLabel : null,
    teamFeeStatus: p.teamFee?.applicable ? p.teamFee.status : 'none',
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
  if (isLocalExternal) {
    show.teamClosures ??= {};
    (show.teamClosures[teamId] ??= []).push(snapshot);
    show.teamFinancialReviews ??= {};
    show.teamFinancialReviews[teamId] = null;
  } else {
    (show.closures ??= []).push(snapshot);
    show.financialReview = null;
  }
  return snapshot;
}
// Compara apenas os fatos e termos da versão financeira de cada equipe.
function closureInputs(state, id, viewTeamId) {
  const { show, deal } = findShow(state, id);
  const p = position(state, id, { viewTeamId });
  const isNine = viewTeamId === NINE_TEAM_ID;
  return {
    'Condições econômicas da apresentação': [
      show.artist, ['confirmed', 'historical'].includes(status(show)),
      [show.composition?.mode ?? 'global', show.composition?.fee ?? null, show.composition?.logistics ?? null],
      p.gross, p.base, p.budget, p.terms.id, p.terms.scope, show.artistValue,
    ],
    'Contratante': deal.clientId,
    'Recebimentos e vínculos': p.receipts.map(r => {
      const entry = deal.receipts.find(e => receiptKey(e) === r.id);
      return [r.id, r.amount, r.date, r.holder, r.holderTeamId, r.book, entry?.originShow, entry?.signalId ?? null];
    }),
    'Despesas e quitações': p.costs.map(c => [
      c.id, c.amount, c.name, c.category, c.entry.payments, c.entry.funding,
      c.entry.receiverId, c.entry.personId, c.entry.recipient,
    ]),
    'Direitos e pagamentos': [
      isNine ? show.rights : show.teamRights?.[viewTeamId],
      isNine ? show.economicPayments : show.teamEconomicPayments?.[viewTeamId],
    ],
    'Condições da taxa aplicável': String(p.teamFeeDue ?? 0n),
    // D05.5: a conferência de localização por si só mantém a declaração externa vigente.
    'Pendências do fechamento': p.issues.filter(issue =>
      issue !== legacyOriginIssue && !issue.startsWith(teamFeeNotLocatedIssue)).sort(),
  };
}

function closureTeams(show) {
  return [NINE_TEAM_ID, ...Object.keys(show.teamClosures ?? {}).filter(id => id !== NINE_TEAM_ID)];
}

function setFinancialReview(show, teamId, review) {
  if (teamId === NINE_TEAM_ID) show.financialReview = review;
  else (show.teamFinancialReviews ??= {})[teamId] = review;
}

export function auditClosedChanges(before, after, role) {
  const reviews = [];
  for (const deal of before.deals) for (const show of deal.shows) for (const teamId of closureTeams(show)) {
    if (!closed(show, teamId)) continue;
    const next = findShow(after, show.id)?.show;
    requireValue(next && showClosuresForTeam(next, teamId).length, 'Preserve o Show com fechamento registrado.');
    if (!closed(next, teamId)) continue;
    const previous = closureInputs(before, show.id, teamId);
    const current = closureInputs(after, show.id, teamId);
    const changed = Object.keys(previous).filter(key => !same(previous[key], current[key]));
    if (!changed.length) continue;
    requireValue(
      actorTeamId(before, role) === teamId && canOpenFinance(role, show, before),
      'Peça ao Financeiro responsável para abrir a revisão do fechamento antes de salvar.',
    );
    reviews.push({ next, teamId, review: {
      version: last(showClosuresForTeam(show, teamId)).version,
      ...stamp(role),
      reason: changed.join(' · ') + ' — alteração após o fechamento.',
    } });
  }
  for (const { next, teamId, review } of reviews) setFinancialReview(next, teamId, review);
}
// A migração não reescreve a fonte nem o demonstrativo já emitido.
export function reviewImportedClosures(state) {
  for (const deal of state.deals) for (const show of deal.shows) {
    for (const teamId of closureTeams(show)) {
      if (!closed(show, teamId)) continue;
      const p = position(state, show.id, { viewTeamId: teamId });
      const snapshot = last(showClosuresForTeam(show, teamId));
      const changedOrigin = snapshot.receipts?.some(prior => {
        const current = p.receipts.find(r => r.id === prior.id);
        return current && ((Object.hasOwn(prior, 'holder') && prior.holder !== current.holder) ||
          (prior.book ?? null) !== (current.book ?? null));
      });
      const invalidHistoricalLink = snapshot.receipts?.some(prior => {
        const entry = deal.receipts?.find(e => receiptKey(e) === prior.id && !e.voided);
        return entry && (receiptLink(deal, entry).issue ||
          (Object.hasOwn(prior, 'signalId') && (entry.signalId ?? null) !== prior.signalId));
      });
      const priceChanged = ['gross', 'base', 'budget'].some(key =>
        Object.hasOwn(snapshot, key) && (snapshot[key] ?? null) !== (p[key] ?? null));
      const material =
        ((priceChanged || p.issues.includes('Atribuição econômica do pacote incompleta.')) &&
          'Preço, composição ou atribuição econômica do Show exige revisão.') ||
        (Object.hasOwn(snapshot, 'clientId') && snapshot.clientId !== deal.clientId && 'Contratante difere da versão fechada.') ||
        (invalidHistoricalLink && 'Vínculo de sinal do recebimento fechado exige conciliação.') ||
        (changedOrigin && 'Titular ou classificação do recebimento difere da versão fechada.') ||
        p.issues.find(issue => issue.startsWith('Atribuições do depósito excedem') ||
          issue.includes('fora do escopo confirmado') || issue.includes('condições alteradas') ||
          issue === 'Situação comercial fora do fechamento experimental.') ||
        (p.rows.some(r => r.right && r.forecast && r.right.units !== r.forecast.units) && 'Participação acordada alterada.');
      if (!material) continue;
      const review = { version: snapshot.version, ...stamp('lab'), reason: material };
      setFinancialReview(show, teamId, review);
    }
  }
  return state;
}
export function statement(state, id, role, version, teamId = null) {
  const show = findShow(state, id)?.show;
  const resolvedTeam =
    teamId ||
    (state?.people && resolveActor(state, role).isArtist
      ? showFinanceTeamId(state, show) || NINE_TEAM_ID
      : actorTeamId(state, role));
  const closures = showClosuresForTeam(show, resolvedTeam);
  const snap = closures.find((s) => s.version === Number(version));
  const rKey = typeof role === 'object' && role ? (role.role || role.id || '') : String(role ?? '').split('@')[0];
  const allowed = state?.people
    ? canViewStatement(state, role, show, snap)
    : Boolean(snap && (financeAccess(role) || (ROLES[rKey]?.artist === snap.artist && show.artist === snap.artist)));
  requireValue(allowed, 'Demonstrativo fora do seu escopo.');
  const own = snap.rows.filter((r) => r.kind === 'share' && r.personId === snap.artistPayee);
  return {
    id: snap.id,
    showId: id,
    teamId: resolvedTeam,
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
    teamFeeDue: snap.teamFeeDue ?? '0',
    teamFeePaid: snap.teamFeePaid ?? '0',
    teamFeeDeclared: snap.teamFeeDeclared ?? '0',
    teamFeeRule: snap.teamFeeRule ?? null,
    teamFeeStatus: snap.teamFeeStatus ?? 'none',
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

// T02 / D07 · Indicadores financeiros segregados por contexto (sem duplicar venda, caixa ou receita própria)
export function financialContextMetrics(state, actor) {
  const ctx = state?.people ? resolveActor(state, actor) : { active: true, ctx: NINE_TEAM_ID, isNineAdmin: true, isExternalCtx: false };
  const viewTeamId = ctx.ctx || NINE_TEAM_ID;
  const authorizedShows = allShows(state).filter((s) => canOpenFinance(actor, s, state) && s.phase !== 'canceled');
  const seenDeals = new Set();
  let commercialVolume = 0n;
  let clientReceived = 0n;
  let managedByContext = 0n;
  let receivedInContext = 0n;
  let thirdPartyTransit = 0n;
  let pendingInboundTransfers = 0n;
  let ownFeeRevenue = 0n;
  let teamFeesConfirmed = 0n;
  let openClosingsCount = 0;

  for (const s of authorizedShows) {
    const found = findShow(state, s.id);
    if (!found) continue;
    const { deal, show } = found;
    if (!seenDeals.has(deal.id)) {
      seenDeals.add(deal.id);
      const acct = accountReceipts(deal, show, state);
      if (acct.total != null) commercialVolume += BigInt(acct.total);
      clientReceived += acct.received;
      const tp = dealTeamPosition(state, deal);
      if (tp.hasMultiTeam || tp.isMixed) {
        for (const obl of tp.obligations) {
          if (obl.fromTeamId === viewTeamId) thirdPartyTransit += obl.pending;
          if (obl.toTeamId === viewTeamId) pendingInboundTransfers += obl.pending;
        }
      }
    }
    const finTeam = showFinanceTeamId(state, show);
    if (finTeam === viewTeamId) {
      const p = position(state, show.id, { viewTeamId });
      if (p.gross != null) managedByContext += BigInt(p.gross);
      if (!closed(show, viewTeamId)) openClosingsCount++;
      // Recebido efetivo no contexto (entradas diretas nesta equipe + repasses recebidos)
      const direct = sum(
        p.receipts
          .filter((r) =>
            viewTeamId === NINE_TEAM_ID
              ? r.book === 'internal' && Boolean(r.holder)
              : r.book === 'external' && (!r.holderTeamId || r.holderTeamId === viewTeamId),
          )
          .map((r) => r.amount),
      );
      const inbound = p.teamTransfer?.showInboundConfirmed ?? 0n;
      receivedInContext += direct + inbound;
      if (viewTeamId === NINE_TEAM_ID) {
        const feeRow = p.rows.find((r) => r.kind === 'fee' && r.personId === 'nine-organization');
        if (feeRow) ownFeeRevenue += feeRow.paid;
      }
    } else if (viewTeamId === NINE_TEAM_ID && show.teamFeeObligation) {
      // Receita própria Nine efetivamente confirmada de Taxa Nine Shows (T03/R02: apenas titular Nine válido!)
      const feeSummary = teamFeeSummary(state, deal, show);
      teamFeesConfirmed += feeSummary.confirmedPaid;
      ownFeeRevenue += feeSummary.confirmedPaid;
    }
  }

  return {
    teamId: viewTeamId,
    commercialVolume,
    clientReceived,
    managedByContext,
    receivedInContext,
    thirdPartyTransit,
    pendingInboundTransfers,
    ownFeeRevenue,
    teamFeesConfirmed,
    showsCount: authorizedShows.length,
    openClosingsCount,
  };
}
