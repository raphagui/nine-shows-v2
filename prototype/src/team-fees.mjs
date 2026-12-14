import {
  cents,
  findShow,
  isDate,
  money,
  percentText,
  percentUnits,
  uid,
} from './domain.mjs';
import { individual, requireValue, stamp, sum } from './economics.mjs';
import { person } from './production.mjs';
import {
  NINE_TEAM_ID,
  actorHandle,
  artistTeamId,
  canOpenShowFinance,
  isShowParticipating,
  resolveActor,
  showFinanceTeamId,
  teamById,
  teamName,
} from './teams.mjs';

export const TEAM_FEE_MODES = {
  exempt: 'Isento (padrão inicial)',
  fixed: 'Valor fixo por Show',
  percent: 'Percentual sobre cachê original',
};

export const TEAM_FEE_STATUS_LABELS = {
  none: 'Não aplicável',
  exempt: 'Isento',
  awaiting_base: 'A definir base de cachê',
  due: 'A receber',
  declared: 'Informado · aguarda conferência',
  partial: 'Parcial',
  paid: 'Recebido',
  excess: 'Conferir excedente',
  canceled: 'Show cancelado',
};

export const TEAM_FEE_EXTERNAL_STATUS_LABELS = {
  none: 'Não aplicável',
  exempt: 'Isento',
  awaiting_base: 'A definir cachê',
  due: 'A pagar',
  declared: 'Informado · aguarda conferência Nine',
  partial: 'Parcial',
  paid: 'Pago · confirmado pela Nine',
  excess: 'Conferir diferença',
  canceled: 'Show cancelado',
};

/**
 * Cachê original para base de taxa percentual (STRICTLY exclui logística protegida e valor global sem discriminação).
 */
export function effectiveCacheBase(state, deal, show) {
  if (!show) return null;
  const debtorTeamId = show.teamFeeObligation?.debtorTeamId || showFinanceTeamId(state, show);
  const extComp = debtorTeamId && debtorTeamId !== NINE_TEAM_ID
    ? show.teamEconomicTerms?.[debtorTeamId]?.at(-1)?.composition
    : null;
  const nineComp = show.economicTerms?.at(-1)?.composition;
  const comp = extComp || nineComp || show.composition || null;
  if (!comp) return null;
  if (comp.mode === 'breakdown') return comp.fee != null ? Number(comp.fee) : null;
  if (comp.mode === 'fee' || comp.mode === 'client') {
    if (comp.fee != null) return Number(comp.fee);
    const gross = individual(deal, show);
    return gross != null ? Number(gross) : null;
  }
  return null;
}

export function computeTeamFeeDue(rule, base) {
  if (!rule || rule.mode === 'exempt') return 0n;
  if (rule.mode === 'fixed') return rule.fixedAmount > 0 ? BigInt(rule.fixedAmount) : null;
  if (rule.mode === 'percent') {
    if (base == null || !(rule.percentUnits > 0)) return null;
    return (BigInt(base) * BigInt(rule.percentUnits) + 500000n) / 1000000n;
  }
  return null;
}

export function formatTeamFeeRule(ruleOrProfile) {
  if (!ruleOrProfile) return 'Isento (padrão inicial)';
  const mode = ruleOrProfile.mode ?? ruleOrProfile.externalFeeMode ?? 'exempt';
  if (mode === 'fixed') {
    const amt = ruleOrProfile.fixedAmount ?? ruleOrProfile.externalFeeAmount;
    return amt != null ? 'Fixo · ' + money(amt) + ' por Show' : 'Valor fixo';
  }
  if (mode === 'percent') {
    const u = ruleOrProfile.percentUnits ?? (ruleOrProfile.externalFeePercent != null ? percentUnits(ruleOrProfile.externalFeePercent) : null);
    return u != null ? percentText(u) + '% sobre cachê original' : 'Percentual sobre cachê';
  }
  return 'Isento (padrão inicial)';
}

/**
 * Re-sincroniza o valor devido da obrigação compartilhada quando a base de cachê fica conhecida/atualizada,
 * sem duplicar a obrigação nem apagar pagamentos já ocorridos.
 */
export function syncShowTeamFee(state, deal, show) {
  const ob = show?.teamFeeObligation;
  if (!ob) return null;
  if (ob.mode === 'percent') {
    const base = effectiveCacheBase(state, deal, show);
    const due = computeTeamFeeDue(ob, base);
    ob.dueAmount = due != null ? Number(due) : null;
  } else if (ob.mode === 'fixed') {
    ob.dueAmount = ob.fixedAmount > 0 ? Number(ob.fixedAmount) : null;
  } else if (ob.mode === 'exempt') {
    ob.dueAmount = 0;
  }
  return ob;
}

/**
 * Projeção canônica de Taxa Nine Shows de uma apresentação (compartilhada entre Nine e equipe externa).
 */
export function teamFeeSummary(state, deal, show) {
  const empty = {
    applicable: false,
    exempt: false,
    mode: 'none',
    rule: null,
    obligation: null,
    debtorTeamId: null,
    debtorTeamName: '',
    base: null,
    due: 0n,
    confirmedPaid: 0n,
    declaredPending: 0n,
    totalInformed: 0n,
    balance: 0n,
    remainingToInform: 0n,
    excess: 0n,
    status: 'none',
    statusLabel: TEAM_FEE_STATUS_LABELS.none,
    externalStatusLabel: TEAM_FEE_EXTERNAL_STATUS_LABELS.none,
    entries: [],
    activeEntries: [],
    declaredEntries: [],
    confirmedEntries: [],
    ruleLabel: 'Isento (padrão inicial)',
  };
  if (!show?.confirmedWith) return empty;
  const finTeam = showFinanceTeamId(state, show);
  const ob = show.teamFeeObligation ?? null;
  const rule = show.teamFeeRule ?? null;
  // Show interno da Nine sem obrigação externa não possui Taxa de equipe
  if (finTeam === NINE_TEAM_ID && !ob) return empty;

  const entries = ob?.entries ?? [];
  const activeEntries = entries.filter((e) => !e.voided);
  const confirmedEntries = activeEntries.filter((e) => e.status === 'confirmed');
  const declaredEntries = activeEntries.filter((e) => e.status === 'declared');
  const confirmedPaid = sum(confirmedEntries.map((e) => e.amount));
  const declaredPending = sum(declaredEntries.map((e) => e.amount));
  const totalInformed = confirmedPaid + declaredPending;

  const mode = ob?.mode ?? rule?.mode ?? 'exempt';
  const debtorTeamId = ob?.debtorTeamId || (finTeam && finTeam !== NINE_TEAM_ID ? finTeam : artistTeamId(state, show.artist));
  const debtorTeamName = teamName(state, debtorTeamId);

  // Isenção sem movimentação financeira real: NENHUMA obrigação de R$ 0, pendência, notificação ou trava!
  if (mode === 'exempt' && activeEntries.length === 0) {
    return {
      ...empty,
      exempt: true,
      mode: 'exempt',
      rule,
      debtorTeamId,
      debtorTeamName,
      status: 'exempt',
      statusLabel: TEAM_FEE_STATUS_LABELS.exempt,
      externalStatusLabel: TEAM_FEE_EXTERNAL_STATUS_LABELS.exempt,
      ruleLabel: formatTeamFeeRule(rule || { mode: 'exempt' }),
    };
  }

  const base = effectiveCacheBase(state, deal, show);
  const due = mode === 'exempt' ? 0n : computeTeamFeeDue(ob || rule, base);
  const balance = due != null ? (due > confirmedPaid ? due - confirmedPaid : 0n) : null;
  const remainingToInform = due != null ? (due > totalInformed ? due - totalInformed : 0n) : null;
  const excess = due != null && confirmedPaid > due ? confirmedPaid - due : 0n;

  let st;
  if (show.phase === 'canceled' && confirmedPaid === 0n && declaredPending === 0n) st = 'canceled';
  else if (excess > 0n) st = 'excess';
  else if (due == null) st = 'awaiting_base';
  else if (due === 0n || (balance === 0n && confirmedPaid >= due)) st = 'paid';
  else if (confirmedPaid > 0n && balance > 0n) st = 'partial';
  else if (declaredPending > 0n) st = 'declared';
  else st = 'due';

  return {
    applicable: true,
    exempt: mode === 'exempt',
    mode,
    rule: rule || ob,
    obligation: ob,
    debtorTeamId,
    debtorTeamName,
    base,
    due,
    confirmedPaid,
    declaredPending,
    totalInformed,
    balance,
    remainingToInform,
    excess,
    status: st,
    statusLabel: TEAM_FEE_STATUS_LABELS[st] || st,
    externalStatusLabel: TEAM_FEE_EXTERNAL_STATUS_LABELS[st] || st,
    entries,
    activeEntries,
    declaredEntries,
    confirmedEntries,
    ruleLabel: formatTeamFeeRule(ob || rule),
  };
}

/**
 * Painel "Taxas de equipes" no Financeiro Nine (ADMIN e Financeiro Nine apenas).
 */
export function listTeamFees(state, actor, filters = {}) {
  const ctx = state?.people ? resolveActor(state, actor) : { active: true, isNineAdmin: true, isFinance: true, isExternalCtx: false };
  const allowed = ctx.active && !ctx.isExternalCtx && (ctx.isNineAdmin || ctx.isFinance);
  if (!allowed) {
    return {
      authorized: false,
      items: [],
      totals: {
        due: 0n,
        confirmedPaid: 0n,
        declaredPending: 0n,
        pending: 0n,
        count: 0,
        declaredCount: 0,
        openCount: 0,
        paidCount: 0,
      },
    };
  }
  const q = String(filters.q ?? '').trim().toLocaleLowerCase('pt-BR');
  const statusFilter = String(filters.status ?? '').trim();
  const teamFilter = String(filters.teamId ?? '').trim();

  const items = [];
  for (const deal of state.deals ?? []) {
    for (const show of deal.shows ?? []) {
      if (!show.confirmedWith || !isShowParticipating(state, show)) continue;
      syncShowTeamFee(state, deal, show);
      const fee = teamFeeSummary(state, deal, show);
      if (!fee.applicable) continue;
      if (teamFilter && fee.debtorTeamId !== teamFilter) continue;
      if (q) {
        const hay = [show.title, show.artist, fee.debtorTeamName, show.city].join(' ').toLocaleLowerCase('pt-BR');
        if (!hay.includes(q)) continue;
      }
      if (statusFilter) {
        if (statusFilter === 'open' && !['due', 'declared', 'partial', 'awaiting_base'].includes(fee.status)) continue;
        else if (statusFilter !== 'open' && fee.status !== statusFilter) continue;
      }
      items.push({ deal, show, fee });
    }
  }
  items.sort((a, b) => {
    const prio = (st) => (st === 'declared' ? 0 : st === 'excess' ? 1 : st === 'due' || st === 'partial' ? 2 : st === 'awaiting_base' ? 3 : 4);
    const diff = prio(a.fee.status) - prio(b.fee.status);
    return diff !== 0 ? diff : String(b.show.date || '').localeCompare(String(a.show.date || ''));
  });

  const knownDue = items.filter((i) => i.fee.due != null);
  const totals = {
    due: sum(knownDue.map((i) => i.fee.due)),
    confirmedPaid: sum(items.map((i) => i.fee.confirmedPaid)),
    declaredPending: sum(items.map((i) => i.fee.declaredPending)),
    pending: sum(items.filter((i) => i.fee.balance != null).map((i) => i.fee.balance)),
    count: items.length,
    declaredCount: items.filter((i) => i.fee.declaredPending > 0n).length,
    openCount: items.filter((i) => ['due', 'declared', 'partial', 'awaiting_base'].includes(i.fee.status)).length,
    paidCount: items.filter((i) => i.fee.status === 'paid').length,
    awaitingBaseCount: items.filter((i) => i.fee.status === 'awaiting_base').length,
  };
  return { authorized: true, items, totals };
}

function assertNineFeeOperator(state, actor) {
  const ctx = state?.people ? resolveActor(state, actor) : { active: true, isNineAdmin: true, isFinance: true, isExternalCtx: false };
  requireValue(
    ctx.active && !ctx.isExternalCtx && (ctx.isNineAdmin || ctx.isFinance),
    'Ação restrita ao Financeiro ou ADMIN da Nine Shows.',
  );
  return ctx;
}

function assertNineAdminOnly(state, actor) {
  const ctx = state?.people ? resolveActor(state, actor) : { active: true, isNineAdmin: true, isExternalCtx: false };
  requireValue(
    ctx.active && ctx.isNineAdmin && !ctx.isExternalCtx,
    'Apenas ADMIN Nine pode definir ou isentar a Taxa Nine Shows deste Show.',
  );
  return ctx;
}

/**
 * Exceção autorizada por apresentação (ADMIN Nine ONLY — bloqueia autoisenção externa!).
 */
export function overrideShowTeamFee(state, showId, actor, input) {
  assertNineAdminOnly(state, actor);
  const found = findShow(state, showId);
  requireValue(found?.show?.confirmedWith, 'Show confirmado não encontrado.');
  const { deal, show } = found;
  const finTeam = showFinanceTeamId(state, show);
  requireValue(
    finTeam && finTeam !== NINE_TEAM_ID,
    'A Taxa Nine Shows aplica-se apenas a apresentações sob gestão financeira externa.',
  );
  const mode = String(input.mode ?? '').trim();
  requireValue(['exempt', 'fixed', 'percent'].includes(mode), 'Modalidade de taxa inválida.');
  const reason = String(input.reason ?? '').trim();
  requireValue(reason, 'Informe o motivo desta condição específica para o Show.');

  let fixedAmount = null;
  let percentVal = null;
  if (mode === 'fixed') {
    fixedAmount = cents(input.amount);
    requireValue(fixedAmount != null && fixedAmount > 0, 'Informe um valor fixo positivo.');
  } else if (mode === 'percent') {
    percentVal = percentUnits(input.percent);
    requireValue(percentVal != null && percentVal > 0 && percentVal <= 1000000, 'Informe um percentual acima de 0% até 100%.');
  }

  const ev = stamp(actorHandle(actor));
  const rule = {
    mode,
    fixedAmount,
    percentUnits: percentVal,
    baseType: 'cache_original',
    source: 'show-exception',
    effective: show.date || ev.at.slice(0, 10),
    reason,
    ...ev,
  };
  show.teamFeeRule = rule;

  const existing = show.teamFeeObligation;
  const hasActiveEntries = Boolean(existing?.entries?.some((e) => !e.voided));

  if (mode === 'exempt') {
    if (!hasActiveEntries) {
      // Sem fatos anteriores: isenção não deixa obrigação R$ 0 residual!
      delete show.teamFeeObligation;
    } else {
      // Preserva pagamentos já registrados para evidenciar diferença legítima (excedente)
      existing.mode = 'exempt';
      existing.fixedAmount = null;
      existing.percentUnits = null;
      existing.dueAmount = 0;
      existing.source = 'show-exception';
      (existing.history ??= []).push({
        id: uid(),
        action: 'Exceção de isenção autorizada',
        detail: reason,
        ...ev,
      });
    }
    return teamFeeSummary(state, deal, show);
  }

  const base = effectiveCacheBase(state, deal, show);
  const due = computeTeamFeeDue(rule, base);
  if (existing) {
    existing.mode = mode;
    existing.fixedAmount = fixedAmount;
    existing.percentUnits = percentVal;
    existing.dueAmount = due != null ? Number(due) : null;
    existing.debtorTeamId = existing.debtorTeamId || finTeam;
    existing.source = 'show-exception';
    (existing.history ??= []).push({
      id: uid(),
      action: 'Condição de taxa ajustada no Show',
      detail: formatTeamFeeRule(rule) + ' · ' + reason,
      ...ev,
    });
  } else {
    show.teamFeeObligation = {
      id: 'team-fee:' + show.id,
      showId: show.id,
      dealId: deal.id,
      artist: show.artist,
      debtorTeamId: finTeam,
      creditorId: 'nine-organization',
      mode,
      fixedAmount,
      percentUnits: percentVal,
      baseType: 'cache_original',
      dueAmount: due != null ? Number(due) : null,
      source: 'show-exception',
      effective: rule.effective,
      entries: [],
      history: [
        {
          id: uid(),
          action: 'Taxa Nine Shows definida por exceção no Show',
          detail: formatTeamFeeRule(rule) + ' · ' + reason,
          ...ev,
        },
      ],
    };
  }
  return teamFeeSummary(state, deal, show);
}

/**
 * Equipe externa informa pagamento ocorrido da Taxa Nine Shows (status = 'declared', NÃO equivale ainda à confirmação Nine!).
 */
export function declareTeamFeePayment(state, showId, actor, input) {
  const found = findShow(state, showId);
  requireValue(found?.show?.confirmedWith, 'Show confirmado não encontrado.');
  const { deal, show } = found;
  const ctx = resolveActor(state, actor);
  const ob = show.teamFeeObligation;
  requireValue(ob && ob.mode !== 'exempt', 'Este Show não possui Taxa Nine Shows a pagar.');
  requireValue(
    ctx.active &&
      ctx.isExternalCtx &&
      ctx.ctx === ob.debtorTeamId &&
      canOpenShowFinance(state, actor, show),
    'Somente o Financeiro ou Gestor da equipe devedora pode informar este pagamento.',
  );

  const req = String(input.requestId ?? '').trim() || uid();
  const existing = ob.entries.find((e) => e.requestId === req);
  if (existing) return existing;

  const amount = cents(input.amount);
  requireValue(amount != null && amount > 0, 'Informe um valor positivo.');
  const date = String(input.date ?? '').trim();
  requireValue(isDate(date), 'Informe a data real do pagamento.');

  const ev = stamp(actorHandle(actor));
  const entry = {
    id: uid(),
    requestId: req,
    origin: 'external_declared',
    status: 'declared',
    amount,
    declaredAmount: amount,
    date,
    declaredDate: date,
    note: String(input.note ?? '').trim(),
    destination: String(input.destination ?? '').trim() || person(state, 'nine-organization')?.destination || '',
    declaredBy: ev.by,
    declaredByName: ctx.name,
    declaredAt: ev.at,
    confirmedBy: null,
    confirmedAt: null,
    ...ev,
  };
  ob.entries.push(entry);
  (ob.history ??= []).push({
    id: uid(),
    action: 'Pagamento informado pela equipe',
    detail: money(amount) + ' em ' + date + (entry.note ? ' · ' + entry.note : ''),
    ...ev,
  });
  return entry;
}

/**
 * Nine Shows confere e confirma um pagamento informado pela equipe (ATUALIZA O MESMO FATO — zero duplicação!).
 */
export function confirmTeamFeePayment(state, showId, actor, input) {
  const ctx = assertNineFeeOperator(state, actor);
  const found = findShow(state, showId);
  requireValue(found?.show?.teamFeeObligation, 'Obrigação de Taxa Nine Shows não encontrada.');
  const { show } = found;
  const ob = show.teamFeeObligation;
  const entry = ob.entries.find((e) => !e.voided && e.id === input.entryId);
  requireValue(entry, 'Lançamento informado não encontrado.');

  // Idempotência: confirmar novamente a mesma entrada já confirmada pelo mesmo requestId é no-op
  if (entry.status === 'confirmed') {
    if (input.requestId && entry.confirmRequestId === input.requestId) return entry;
    requireValue(false, 'Este recebimento já foi confirmado pela Nine Shows.');
  }

  const confirmedAmount = input.amount != null && String(input.amount).trim() !== '' ? cents(input.amount) : entry.amount;
  requireValue(confirmedAmount != null && confirmedAmount > 0, 'Informe um valor positivo confirmado.');
  const confirmedDate = String(input.date ?? '').trim() || entry.date;
  requireValue(isDate(confirmedDate), 'Informe uma data válida de recebimento.');
  const holder = String(input.holder ?? '').trim() || 'nine-organization';
  requireValue(person(state, holder), 'Titular recebedor inválido.');

  const changed = confirmedAmount !== entry.amount || confirmedDate !== entry.date;
  const reason = String(input.reason ?? '').trim();
  if (changed) {
    requireValue(reason, 'Informe o motivo ao confirmar valor ou data diferente do informado pela equipe.');
  }

  const ev = stamp(actorHandle(actor));
  const priorSnapshot = structuredClone(entry);
  entry.status = 'confirmed';
  entry.amount = confirmedAmount;
  entry.date = confirmedDate;
  entry.holder = holder;
  entry.confirmRequestId = String(input.requestId ?? '').trim() || uid();
  entry.confirmedBy = ev.by;
  entry.confirmedByName = ctx.name;
  entry.confirmedAt = ev.at;
  if (input.note != null && String(input.note).trim()) {
    entry.confirmNote = String(input.note).trim();
  }
  if (changed) {
    entry.previous = priorSnapshot;
    entry.reason = reason;
  }
  (ob.history ??= []).push({
    id: uid(),
    action: 'Recebimento conferido e confirmado pela Nine',
    detail:
      money(confirmedAmount) +
      ' em ' +
      confirmedDate +
      (changed ? ' (ajustado de ' + money(priorSnapshot.amount) + ' · ' + reason + ')' : ''),
    ...ev,
  });
  return entry;
}

/**
 * Nine Shows registra recebimento diretamente (funciona mesmo quando a equipe externa NÃO possui usuários ativos!).
 */
export function recordDirectTeamFeeReceipt(state, showId, actor, input) {
  const ctx = assertNineFeeOperator(state, actor);
  const found = findShow(state, showId);
  requireValue(found?.show?.teamFeeObligation, 'Obrigação de Taxa Nine Shows não encontrada.');
  const { show } = found;
  const ob = show.teamFeeObligation;
  requireValue(ob.mode !== 'exempt', 'Este Show está isento de Taxa Nine Shows.');

  const req = String(input.requestId ?? '').trim() || uid();
  const existing = ob.entries.find((e) => e.requestId === req);
  if (existing) return existing;

  const amount = cents(input.amount);
  requireValue(amount != null && amount > 0, 'Informe um valor positivo.');
  const date = String(input.date ?? '').trim();
  requireValue(isDate(date), 'Informe a data real do recebimento.');
  const holder = String(input.holder ?? '').trim() || 'nine-organization';
  requireValue(person(state, holder), 'Titular recebedor inválido.');

  const ev = stamp(actorHandle(actor));
  const entry = {
    id: uid(),
    requestId: req,
    origin: 'nine_direct',
    status: 'confirmed',
    amount,
    date,
    holder,
    note: String(input.note ?? '').trim(),
    confirmedBy: ev.by,
    confirmedByName: ctx.name,
    confirmedAt: ev.at,
    ...ev,
  };
  ob.entries.push(entry);
  (ob.history ??= []).push({
    id: uid(),
    action: 'Recebimento registrado diretamente pela Nine',
    detail: money(amount) + ' em ' + date + (entry.note ? ' · ' + entry.note : ''),
    ...ev,
  });
  return entry;
}

/**
 * Corrigir lançamento existente (Nine corrige qualquer um; equipe externa corrige apenas o próprio ainda não confirmado).
 */
export function correctTeamFeeEntry(state, showId, actor, input) {
  const found = findShow(state, showId);
  requireValue(found?.show?.teamFeeObligation, 'Obrigação de Taxa Nine Shows não encontrada.');
  const { show } = found;
  const ob = show.teamFeeObligation;
  const entry = ob.entries.find((e) => !e.voided && e.id === input.entryId);
  requireValue(entry, 'Lançamento indisponível para correção.');

  const ctx = resolveActor(state, actor);
  const isNineOp = ctx.active && !ctx.isExternalCtx && (ctx.isNineAdmin || ctx.isFinance);
  const isExternalOwner =
    ctx.active &&
    ctx.isExternalCtx &&
    ctx.ctx === ob.debtorTeamId &&
    canOpenShowFinance(state, actor, show) &&
    entry.status === 'declared';
  requireValue(
    isNineOp || isExternalOwner,
    entry.status === 'confirmed'
      ? 'Lançamento já confirmado pela Nine só pode ser corrigido pelo Financeiro/ADMIN Nine.'
      : 'Correção fora do seu escopo.',
  );

  const amount = cents(input.amount);
  requireValue(amount != null && amount > 0, 'Informe um valor positivo.');
  const date = String(input.date ?? '').trim();
  requireValue(isDate(date), 'Informe uma data válida.');
  const note = String(input.note ?? '').trim();
  if (amount === entry.amount && date === entry.date && note === (entry.note || '')) return entry;

  const reason = String(input.reason ?? '').trim();
  requireValue(reason, 'Informe o motivo da correção.');

  const ev = stamp(actorHandle(actor));
  const prior = structuredClone(entry);
  entry.amount = amount;
  entry.date = date;
  entry.note = note;
  entry.previous = prior;
  entry.reason = reason;
  entry.updatedBy = ev.by;
  entry.updatedAt = ev.at;

  (ob.history ??= []).push({
    id: uid(),
    action: 'Lançamento de taxa corrigido',
    detail: money(prior.amount) + ' → ' + money(amount) + ' · ' + reason,
    ...ev,
  });
  return entry;
}

/**
 * Desfazer anotação incorreta preservando trilha auditável (voided).
 */
export function undoTeamFeeEntry(state, showId, actor, input) {
  const found = findShow(state, showId);
  requireValue(found?.show?.teamFeeObligation, 'Obrigação de Taxa Nine Shows não encontrada.');
  const { show } = found;
  const ob = show.teamFeeObligation;
  const entry = ob.entries.find((e) => !e.voided && e.id === input.entryId);
  requireValue(entry, 'Lançamento indisponível.');

  const ctx = resolveActor(state, actor);
  const isNineOp = ctx.active && !ctx.isExternalCtx && (ctx.isNineAdmin || ctx.isFinance);
  const isExternalOwner =
    ctx.active &&
    ctx.isExternalCtx &&
    ctx.ctx === ob.debtorTeamId &&
    canOpenShowFinance(state, actor, show) &&
    entry.status === 'declared';
  requireValue(
    isNineOp || isExternalOwner,
    entry.status === 'confirmed'
      ? 'Lançamento já confirmado pela Nine só pode ser desfeito pelo Financeiro/ADMIN Nine.'
      : 'Ação fora do seu escopo.',
  );

  const reason = String(input.reason ?? '').trim();
  requireValue(input.onlyWrongRecord && reason, 'Confirme que o lançamento não ocorreu e informe o motivo.');

  const ev = stamp(actorHandle(actor));
  entry.voided = { ...ev, reason };
  (ob.history ??= []).push({
    id: uid(),
    action: 'Anotação de taxa desfeita',
    detail: money(entry.amount) + ' · ' + reason,
    ...ev,
  });
  return entry;
}
