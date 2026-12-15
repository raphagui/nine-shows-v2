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
  actorArtistAuthorized,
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
  not_applicable: 'Não aplicável',
  unknown_team: 'Equipe a identificar',
  unconfirmed: 'Negociação · sem cobrança',
  exempt: 'Isento',
  awaiting_base: 'A definir base de cachê',
  due: 'A receber',
  declared: 'Informado · aguarda conferência',
  not_located: 'Não localizado · conferir',
  partial: 'Parcial',
  paid: 'Recebido',
  divergent: 'Titular divergente · conferir',
  declared_excess: 'Excedente informado · conferir',
  excess: 'Conferir excedente',
  canceled: 'Show cancelado',
};

export const TEAM_FEE_EXTERNAL_STATUS_LABELS = {
  none: 'Não aplicável',
  exempt: 'Isento',
  awaiting_base: 'A definir cachê',
  due: 'A pagar',
  declared: 'Informado · aguarda conferência Nine',
  not_located: 'Não localizado',
  partial: 'Parcial',
  paid: 'Pago · confirmado pela Nine',
  divergent: 'Conferir titular na Nine',
  declared_excess: 'Excedente informado',
  excess: 'Conferir diferença',
  canceled: 'Show cancelado',
};

/**
 * R05: Resolve evidência explícita de autorização para um titular receber Taxa Nine Shows pela Nine.
 * Exige vínculo/autorização explícita (nunca existência genérica de receiver/fornecedor nem função isolada).
 */
export function resolveNineFeeHolderAuthorization(state, holderId) {
  const id = String(holderId ?? '').trim();
  if (!id) return { authorized: false, basis: null, holderId: id, holderName: '' };
  const recObj = person(state, id);
  if (!recObj) return { authorized: false, basis: null, holderId: id, holderName: '' };
  const nineTeam = teamById(state, NINE_TEAM_ID);
  const holderName = recObj.name || id;

  // 1. Conta institucional Nine Shows ou titular padrão da equipe Nine
  if (id === 'nine-organization' || (nineTeam?.holderId && id === nineTeam.holderId)) {
    return { authorized: true, basis: 'nine_organization', holderId: id, holderName };
  }

  // 2. Rejeições explícitas: titulares de outras equipes ou receivers vinculados a outra equipe
  const externalTeamHolders = new Set(
    (state.teams ?? []).filter((t) => t.id !== NINE_TEAM_ID && t.holderId).map((t) => t.holderId),
  );
  if (externalTeamHolders.has(id) || (id.startsWith('org-team-') && id !== nineTeam?.holderId)) {
    return { authorized: false, basis: null, holderId: id, holderName };
  }
  const rawRec = state.receivers?.[id];
  if (rawRec?.teamId && rawRec.teamId !== NINE_TEAM_ID) {
    return { authorized: false, basis: null, holderId: id, holderName };
  }
  if (rawRec?.authorizedNineFeeReceiver === false) {
    return { authorized: false, basis: null, holderId: id, holderName };
  }

  // 3. Evidência explícita no cadastro do receiver ou lista de contas autorizadas da Nine
  if (rawRec?.authorizedNineFeeReceiver === true) {
    return { authorized: true, basis: 'explicit_nine_receiver', holderId: id, holderName };
  }
  if (Array.isArray(nineTeam?.authorizedFeeReceivers) && nineTeam.authorizedFeeReceivers.includes(id)) {
    return { authorized: true, basis: 'team_nine_authorized_list', holderId: id, holderName };
  }
  if (rawRec?.teamId === NINE_TEAM_ID) {
    return { authorized: true, basis: 'nine_team_receiver', holderId: id, holderName };
  }

  // 4. Evidência explícita de pessoa com vínculo ativo na equipe Nine autorizado para recebimento de taxas Nine
  //    (NUNCA aceita função isolada nem mera existência de receiver/fornecedor/profissional!)
  const linkedPerson = (state.people ?? []).find((p) => p.id === id || p.receiverId === id || p.roleKey === id);
  if (linkedPerson) {
    const nineActiveLink = (linkedPerson.links ?? []).find(
      (l) => l.org === NINE_TEAM_ID && l.active && Array.isArray(l.roles) && l.roles.length > 0,
    );
    if (
      nineActiveLink &&
      (nineActiveLink.canReceiveNineFees === true || linkedPerson.authorizedNineFeeReceiver === true)
    ) {
      return { authorized: true, basis: 'nine_authorized_person', holderId: id, holderName };
    }
  }
  return { authorized: false, basis: null, holderId: id, holderName };
}

export function isAuthorizedNineFeeHolder(state, holderId) {
  return resolveNineFeeHolderAuthorization(state, holderId).authorized;
}

export function authorizedNineFeeHolders(state) {
  const seen = new Set();
  const list = [];
  const pushIfAuthorized = (id) => {
    if (!id || seen.has(id)) return;
    const auth = resolveNineFeeHolderAuthorization(state, id);
    if (auth.authorized) {
      seen.add(id);
      list.push({ id: auth.holderId, name: auth.holderName, basis: auth.basis });
    }
  };
  pushIfAuthorized('nine-organization');
  const nineTeam = teamById(state, NINE_TEAM_ID);
  if (nineTeam?.holderId) pushIfAuthorized(nineTeam.holderId);
  for (const id of nineTeam?.authorizedFeeReceivers ?? []) pushIfAuthorized(id);
  for (const id of Object.keys(state.receivers ?? {})) pushIfAuthorized(id);
  for (const p of state.people ?? []) {
    if (p.receiverId) pushIfAuthorized(p.receiverId);
    pushIfAuthorized(p.id);
  }
  return list.sort((a, b) =>
    a.id === 'nine-organization'
      ? -1
      : b.id === 'nine-organization'
        ? 1
        : a.name.localeCompare(b.name, 'pt-BR'),
  );
}

/**
 * R06: Avalia validade histórica de um lançamento confirmado sem reclassificá-lo por mudanças cadastrais posteriores.
 * Dados legados sem holderAuthorization não são auto-confirmados quando ambíguos (exceto conta institucional Nine).
 */
function classifyConfirmedEntry(state, e) {
  if (e.holderDivergent === true) {
    return { valid: false, legacyUnverified: false };
  }
  if (e.holderAuthorization && typeof e.holderAuthorization.validated === 'boolean') {
    return { valid: e.holderAuthorization.validated, legacyUnverified: false };
  }
  const id = String(e.holder ?? '').trim();
  const nineTeam = teamById(state, NINE_TEAM_ID);
  if (id && (id === 'nine-organization' || (nineTeam?.holderId && id === nineTeam.holderId))) {
    return { valid: true, legacyUnverified: false };
  }
  return { valid: false, legacyUnverified: true };
}

function flagClosedExternalReviewIfNeeded(show, teamId, ev, reason) {
  if (!show || !teamId || teamId === NINE_TEAM_ID) return;
  const closures = show.teamClosures?.[teamId];
  if (!closures?.length) return;
  show.teamFinancialReviews ??= {};
  show.teamFinancialReviews[teamId] = {
    version: closures.at(-1).version,
    ...ev,
    reason,
  };
}

function hasMaterialExternalEconomicChange(before, after) {
  if (!before || !after) return false;
  if (before.due !== after.due) return true;
  if (before.totalInformed !== after.totalInformed) return true;
  if (before.remainingToInform !== after.remainingToInform) return true;
  if (after.divergentConfirmed !== before.divergentConfirmed && after.divergentConfirmed > 0n) return true;
  if (after.confirmedExcess !== before.confirmedExcess && after.confirmedExcess > 0n) return true;
  if (after.declaredExcess !== before.declaredExcess && after.declaredExcess > 0n) return true;
  return false;
}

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
    divergentConfirmed: 0n,
    declaredPending: 0n,
    notLocatedPending: 0n,
    totalInformed: 0n,
    balance: 0n,
    remainingToInform: 0n,
    confirmedExcess: 0n,
    declaredExcess: 0n,
    excess: 0n,
    status: 'none',
    statusLabel: TEAM_FEE_STATUS_LABELS.none,
    externalStatusLabel: TEAM_FEE_EXTERNAL_STATUS_LABELS.none,
    entries: [],
    activeEntries: [],
    declaredEntries: [],
    notLocatedEntries: [],
    confirmedEntries: [],
    divergentEntries: [],
    unverifiedLegacyEntries: [],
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
  const confirmedEntries = [];
  const divergentEntries = [];
  const unverifiedLegacyEntries = [];
  for (const e of activeEntries) {
    if (e.status !== 'confirmed') continue;
    const verdict = classifyConfirmedEntry(state, e);
    if (verdict.valid) {
      confirmedEntries.push(e);
    } else {
      divergentEntries.push(e);
      if (verdict.legacyUnverified) unverifiedLegacyEntries.push(e);
    }
  }
  const declaredEntries = activeEntries.filter((e) => e.status === 'declared');
  const notLocatedEntries = declaredEntries.filter((e) => e.conferenceStatus === 'not_located');
  const confirmedPaid = sum(confirmedEntries.map((e) => e.amount));
  const divergentConfirmed = sum(divergentEntries.map((e) => e.amount));
  const declaredPending = sum(declaredEntries.map((e) => e.amount));
  const notLocatedPending = sum(notLocatedEntries.map((e) => e.amount));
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
  const confirmedExcess = due != null && confirmedPaid > due ? confirmedPaid - due : 0n;
  const declaredExcess =
    due != null && totalInformed > due
      ? totalInformed - (confirmedPaid > due ? confirmedPaid : due)
      : 0n;
  const excess = confirmedExcess + declaredExcess;

  let st;
  if (show.phase === 'canceled' && confirmedPaid === 0n && declaredPending === 0n && divergentConfirmed === 0n) st = 'canceled';
  else if (confirmedExcess > 0n) st = 'excess';
  else if (declaredExcess > 0n) st = 'declared_excess';
  else if (divergentConfirmed > 0n && (due == null || confirmedPaid < due)) st = 'divergent';
  else if (notLocatedEntries.length > 0) st = 'not_located';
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
    divergentConfirmed,
    declaredPending,
    notLocatedPending,
    totalInformed,
    balance,
    remainingToInform,
    confirmedExcess,
    declaredExcess,
    excess,
    status: st,
    statusLabel: TEAM_FEE_STATUS_LABELS[st] || st,
    externalStatusLabel: TEAM_FEE_EXTERNAL_STATUS_LABELS[st] || st,
    entries,
    activeEntries,
    declaredEntries,
    notLocatedEntries,
    confirmedEntries,
    divergentEntries,
    unverifiedLegacyEntries,
    ruleLabel: formatTeamFeeRule(ob || rule),
  };
}

/**
 * B2 H09: Painel compacto "Taxas de equipes" no Financeiro Nine (ADMIN e Financeiro Nine apenas).
 * Lista TODOS os Shows externos participantes (inclusive isentos, equipes sem login, externo sob gestão Nine
 * como "Não aplicável", desconhecido como "Equipe a identificar", e negociações/cancelados via filtro ou busca)
 * sem criar cobrança zero, pendência artificial ou duplicação de Fee.
 */
export function listTeamFees(state, actor, filters = {}) {
  const ctx = state?.people ? resolveActor(state, actor) : { active: true, isNineAdmin: true, isFinance: true, isExternalCtx: false };
  const allowed = ctx.active && !ctx.isExternalCtx && (ctx.isNineAdmin || ctx.isFinance);
  const emptyTotals = {
    externalCount: 0,
    exemptCount: 0,
    due: 0n,
    confirmedPaid: 0n,
    declaredPending: 0n,
    pending: 0n,
    count: 0,
    declaredCount: 0,
    notLocatedCount: 0,
    openCount: 0,
    paidCount: 0,
    excessCount: 0,
    awaitingBaseCount: 0,
  };
  if (!allowed) {
    return {
      authorized: false,
      items: [],
      teams: [],
      periods: [],
      totals: emptyTotals,
      overview: emptyTotals,
    };
  }
  const q = String(filters.q ?? '').trim().toLocaleLowerCase('pt-BR');
  const statusFilter = String(filters.status ?? '').trim();
  const teamFilter = String(filters.teamId ?? '').trim();
  const periodFilter = String(filters.period ?? '').trim();

  const allEntries = [];
  const teamsMap = new Map();
  const periodsSet = new Set();

  for (const deal of state.deals ?? []) {
    for (const show of deal.shows ?? []) {
      if (!isShowParticipating(state, show)) continue;
      if (!ctx.isNineAdmin && !actorArtistAuthorized(ctx, show.artist)) continue;
      const artTeam = artistTeamId(state, show.artist);
      const finTeam = showFinanceTeamId(state, show);
      const hasOb = Boolean(show.teamFeeObligation);
      const isExternalArtist = Boolean(artTeam && artTeam !== NINE_TEAM_ID);
      const isExternalFinance = Boolean((finTeam && finTeam !== NINE_TEAM_ID) || show.financeScope === 'external');
      if (!hasOb && !isExternalArtist && !isExternalFinance) continue;

      const resolvedTeamId =
        show.teamFeeObligation?.debtorTeamId ||
        (finTeam && finTeam !== NINE_TEAM_ID ? finTeam : null) ||
        (isExternalArtist ? artTeam : null);
      const resolvedTeamName = resolvedTeamId ? teamName(state, resolvedTeamId) : 'Equipe externa não identificada';

      let fee;
      let isHistoryOnly = false;
      if (!show.confirmedWith) {
        isHistoryOnly = true;
        fee = {
          applicable: false,
          exempt: false,
          editableRule: false,
          mode: 'none',
          rule: null,
          obligation: null,
          debtorTeamId: resolvedTeamId,
          debtorTeamName: resolvedTeamName,
          base: effectiveCacheBase(state, deal, show),
          due: null,
          confirmedPaid: 0n,
          divergentConfirmed: 0n,
          declaredPending: 0n,
          notLocatedPending: 0n,
          totalInformed: 0n,
          balance: 0n,
          remainingToInform: 0n,
          confirmedExcess: 0n,
          declaredExcess: 0n,
          excess: 0n,
          status: 'unconfirmed',
          statusLabel: TEAM_FEE_STATUS_LABELS.unconfirmed,
          externalStatusLabel: TEAM_FEE_STATUS_LABELS.unconfirmed,
          entries: [],
          activeEntries: [],
          declaredEntries: [],
          notLocatedEntries: [],
          confirmedEntries: [],
          divergentEntries: [],
          unverifiedLegacyEntries: [],
          ruleLabel: 'Sem cobrança antes da confirmação',
        };
      } else if (finTeam === NINE_TEAM_ID && !hasOb) {
        // Artista de equipe externa sob gestão financeira da Nine: não duplica Fee nem gera taxa de equipe!
        fee = {
          applicable: false,
          exempt: false,
          editableRule: false,
          mode: 'none',
          rule: null,
          obligation: null,
          debtorTeamId: resolvedTeamId,
          debtorTeamName: resolvedTeamName,
          base: effectiveCacheBase(state, deal, show),
          due: 0n,
          confirmedPaid: 0n,
          divergentConfirmed: 0n,
          declaredPending: 0n,
          notLocatedPending: 0n,
          totalInformed: 0n,
          balance: 0n,
          remainingToInform: 0n,
          confirmedExcess: 0n,
          declaredExcess: 0n,
          excess: 0n,
          status: 'not_applicable',
          statusLabel: TEAM_FEE_STATUS_LABELS.not_applicable,
          externalStatusLabel: TEAM_FEE_STATUS_LABELS.not_applicable,
          entries: [],
          activeEntries: [],
          declaredEntries: [],
          notLocatedEntries: [],
          confirmedEntries: [],
          divergentEntries: [],
          unverifiedLegacyEntries: [],
          ruleLabel: 'Gestão financeira Nine (sem taxa de equipe)',
        };
      } else if (show.financeScope === 'external' && !finTeam && !hasOb) {
        // R04 + H09: desconhecido NÃO é isento nem gera cobrança zero!
        fee = {
          applicable: false,
          exempt: false,
          editableRule: false,
          mode: 'none',
          rule: null,
          obligation: null,
          debtorTeamId: null,
          debtorTeamName: 'Equipe externa não identificada',
          base: effectiveCacheBase(state, deal, show),
          due: null,
          confirmedPaid: 0n,
          divergentConfirmed: 0n,
          declaredPending: 0n,
          notLocatedPending: 0n,
          totalInformed: 0n,
          balance: 0n,
          remainingToInform: 0n,
          confirmedExcess: 0n,
          declaredExcess: 0n,
          excess: 0n,
          status: 'unknown_team',
          statusLabel: TEAM_FEE_STATUS_LABELS.unknown_team,
          externalStatusLabel: TEAM_FEE_STATUS_LABELS.unknown_team,
          entries: [],
          activeEntries: [],
          declaredEntries: [],
          notLocatedEntries: [],
          confirmedEntries: [],
          divergentEntries: [],
          unverifiedLegacyEntries: [],
          ruleLabel: 'Vínculo de equipe externa pendente',
        };
      } else {
        syncShowTeamFee(state, deal, show);
        const baseFee = teamFeeSummary(state, deal, show);
        const canceledWithoutFacts =
          show.phase === 'canceled' &&
          baseFee.confirmedPaid === 0n &&
          baseFee.declaredPending === 0n &&
          baseFee.divergentConfirmed === 0n;
        isHistoryOnly = canceledWithoutFacts;
        fee = {
          ...baseFee,
          status: canceledWithoutFacts ? 'canceled' : baseFee.status,
          statusLabel: canceledWithoutFacts ? TEAM_FEE_STATUS_LABELS.canceled : baseFee.statusLabel,
          editableRule: Boolean(finTeam && finTeam !== NINE_TEAM_ID && show.phase !== 'canceled'),
        };
      }

      if (fee.debtorTeamId) teamsMap.set(fee.debtorTeamId, fee.debtorTeamName);
      if (show.date && show.date.length >= 7) periodsSet.add(show.date.slice(0, 7));
      allEntries.push({ deal, show, fee, isHistoryOnly });
    }
  }

  const computeTotals = (list) => {
    const confirmedActive = list.filter((i) => !i.isHistoryOnly);
    const applicableList = confirmedActive.filter((i) => i.fee.applicable);
    const knownDue = applicableList.filter((i) => i.fee.due != null);
    return {
      externalCount: confirmedActive.length,
      exemptCount: confirmedActive.filter((i) => i.fee.status === 'exempt').length,
      due: sum(knownDue.map((i) => i.fee.due)),
      confirmedPaid: sum(applicableList.map((i) => i.fee.confirmedPaid)),
      declaredPending: sum(applicableList.map((i) => i.fee.declaredPending)),
      pending: sum(applicableList.filter((i) => i.fee.balance != null).map((i) => i.fee.balance)),
      count: applicableList.length,
      declaredCount: applicableList.filter((i) => i.fee.declaredPending > 0n).length,
      notLocatedCount: applicableList.filter((i) => i.fee.notLocatedPending > 0n).length,
      openCount: applicableList.filter((i) =>
        ['due', 'declared', 'not_located', 'partial', 'awaiting_base', 'divergent', 'declared_excess'].includes(i.fee.status),
      ).length,
      paidCount: applicableList.filter((i) => i.fee.status === 'paid').length,
      excessCount: applicableList.filter((i) => ['excess', 'declared_excess', 'divergent'].includes(i.fee.status)).length,
      awaitingBaseCount: applicableList.filter((i) => i.fee.status === 'awaiting_base').length,
    };
  };

  const overview = computeTotals(allEntries);

  const items = allEntries.filter(({ show, fee, isHistoryOnly }) => {
    if (teamFilter && fee.debtorTeamId !== teamFilter) return false;
    if (periodFilter && !String(show.date || '').startsWith(periodFilter)) return false;
    if (q) {
      const hay = [show.title, show.artist, fee.debtorTeamName, show.city, fee.ruleLabel, fee.statusLabel]
        .join(' ')
        .toLocaleLowerCase('pt-BR');
      if (!hay.includes(q)) return false;
    }
    if (!statusFilter) {
      // Padrão "Todos": todos os Shows externos confirmados ativos (inclui isentos, sem login, ativos, pagos, não aplicável);
      // negociações/cancelados entram via filtro 'history' ou busca textual q.
      if (isHistoryOnly && !q) return false;
      return true;
    }
    if (statusFilter === 'open') {
      return ['due', 'declared', 'not_located', 'partial', 'awaiting_base', 'divergent', 'declared_excess'].includes(fee.status);
    }
    if (statusFilter === 'declared') return fee.declaredPending > 0n;
    if (statusFilter === 'not_located') return fee.notLocatedPending > 0n;
    if (statusFilter === 'excess') return ['excess', 'declared_excess', 'divergent'].includes(fee.status);
    if (statusFilter === 'not_applicable') return ['not_applicable', 'unknown_team'].includes(fee.status);
    if (statusFilter === 'history') return isHistoryOnly || fee.status === 'unconfirmed' || fee.status === 'canceled';
    return fee.status === statusFilter;
  });

  items.sort((a, b) => {
    const prio = (st) =>
      st === 'not_located'
        ? 0
        : st === 'declared'
          ? 1
          : st === 'excess' || st === 'declared_excess' || st === 'divergent'
            ? 2
            : st === 'due' || st === 'partial'
              ? 3
              : st === 'awaiting_base'
                ? 4
                : st === 'paid'
                  ? 5
                  : st === 'exempt'
                    ? 6
                    : st === 'not_applicable' || st === 'unknown_team'
                      ? 7
                      : 8;
    const diff = prio(a.fee.status) - prio(b.fee.status);
    return diff !== 0 ? diff : String(b.show.date || '').localeCompare(String(a.show.date || ''));
  });

  const teams = [...teamsMap.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const periods = [...periodsSet].sort((a, b) => b.localeCompare(a));

  return {
    authorized: true,
    items,
    teams,
    periods,
    totals: computeTotals(items),
    overview,
  };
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

  const priorSummary = teamFeeSummary(state, deal, show);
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
    const nextSummary = teamFeeSummary(state, deal, show);
    if (priorSummary.due !== nextSummary.due) {
      flagClosedExternalReviewIfNeeded(show, finTeam, ev, 'Taxa Nine Shows alterada após fechamento: ' + reason);
    }
    return nextSummary;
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
  const afterSummary = teamFeeSummary(state, deal, show);
  if (priorSummary.due !== afterSummary.due) {
    flagClosedExternalReviewIfNeeded(show, finTeam, ev, 'Taxa Nine Shows alterada após fechamento: ' + reason);
  }
  return afterSummary;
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
 * R08 / D05.5: Nine Shows sinaliza "Não localizado" em pagamento informado pela equipe externa.
 * Preserva o mesmo fato/obrigação sem criar novo débito, sem apagar snapshot/PDF e sem reabrir automaticamente o fechamento.
 */
export function markTeamFeeNotLocated(state, showId, actor, input = {}) {
  const ctx = assertNineFeeOperator(state, actor);
  const found = findShow(state, showId);
  requireValue(found?.show?.teamFeeObligation, 'Obrigação de Taxa Nine Shows não encontrada.');
  const { show } = found;
  const ob = show.teamFeeObligation;
  const entry = ob.entries.find((e) => !e.voided && e.id === input.entryId);
  requireValue(entry, 'Lançamento informado não encontrado.');
  requireValue(entry.status === 'declared', 'Ação "Não localizado" aplica-se apenas a pagamento informado ainda não confirmado.');

  const req = String(input.requestId ?? '').trim();
  const note = String(input.note ?? '').trim();
  // Idempotência: dupla tentativa com mesmo requestId ou sem nova observação quando já sinalizado não duplica histórico
  if (entry.conferenceStatus === 'not_located') {
    if ((req && entry.notLocatedRequestId === req) || (!note || note === (entry.notLocatedNote || ''))) {
      return entry;
    }
  }

  const ev = stamp(actorHandle(actor));
  entry.conferenceStatus = 'not_located';
  entry.notLocatedAt = ev.at;
  entry.notLocatedBy = ev.by;
  entry.notLocatedByName = ctx.name;
  entry.notLocatedNote = note;
  entry.notLocatedRequestId = req || uid();
  entry.teamComplementPending = false;
  (ob.history ??= []).push({
    id: uid(),
    action: 'Pagamento não localizado na conferência Nine',
    detail: money(entry.amount) + ' em ' + entry.date + (note ? ' · ' + note : ' · aguarda conferência de dados com a equipe'),
    ...ev,
  });
  return entry;
}

/**
 * R08 / D05.5: Equipe externa complementa dados ou anexa evidência opcional de pagamento já informado
 * (ex.: após sinalização "Não localizado"), sem alterar valor nem forçar novo fechamento.
 */
export function complementTeamFeeDeclaration(state, showId, actor, input = {}) {
  const found = findShow(state, showId);
  requireValue(found?.show?.teamFeeObligation, 'Obrigação de Taxa Nine Shows não encontrada.');
  const { show } = found;
  const ob = show.teamFeeObligation;
  const entry = ob.entries.find((e) => !e.voided && e.id === input.entryId);
  requireValue(entry && entry.status === 'declared', 'Lançamento informado indisponível para complementação.');

  const ctx = resolveActor(state, actor);
  const authorized =
    ctx.active &&
    ctx.isExternalCtx &&
    ctx.ctx === ob.debtorTeamId &&
    canOpenShowFinance(state, actor, show);
  requireValue(authorized, 'Somente o Financeiro ou Gestor da equipe devedora pode complementar esta declaração.');

  const req = String(input.requestId ?? '').trim();
  if (req && (entry.evidenceNotes ?? []).some((n) => n.requestId === req)) {
    return entry;
  }

  const note = String(input.note ?? '').trim();
  const destination = String(input.destination ?? '').trim();
  const proofName = String(input.proofName ?? '').trim();
  requireValue(note || destination || proofName, 'Informe uma observação, destino utilizado ou referência de comprovante.');

  const ev = stamp(actorHandle(actor));
  if (destination) entry.destination = destination;
  if (note) entry.note = entry.note ? entry.note + ' | ' + note : note;
  (entry.evidenceNotes ??= []).push({
    id: uid(),
    requestId: req || uid(),
    note,
    destination,
    proofName,
    byName: ctx.name,
    ...ev,
  });
  entry.teamComplementPending = true;
  (ob.history ??= []).push({
    id: uid(),
    action: 'Dados complementados pela equipe para conferência',
    detail: [destination ? 'Destino: ' + destination : '', proofName ? 'Ref.: ' + proofName : '', note].filter(Boolean).join(' · '),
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
  const { deal, show } = found;
  const ob = show.teamFeeObligation;
  const entry = ob.entries.find((e) => !e.voided && e.id === input.entryId);
  requireValue(entry, 'Lançamento informado não encontrado.');

  // Idempotência: confirmar novamente a mesma entrada já confirmada pelo mesmo requestId é no-op
  if (entry.status === 'confirmed') {
    if (input.requestId && entry.confirmRequestId === input.requestId) return entry;
    requireValue(false, 'Este recebimento já foi confirmado pela Nine Shows.');
  }

  const beforeSummary = teamFeeSummary(state, deal, show);
  const confirmedAmount = input.amount != null && String(input.amount).trim() !== '' ? cents(input.amount) : entry.amount;
  requireValue(confirmedAmount != null && confirmedAmount > 0, 'Informe um valor positivo confirmado.');
  const confirmedDate = String(input.date ?? '').trim() || entry.date;
  requireValue(isDate(confirmedDate), 'Informe uma data válida de recebimento.');
  const holder = String(input.holder ?? '').trim() || 'nine-organization';
  requireValue(person(state, holder), 'Titular recebedor inválido.');
  const holderAuth = resolveNineFeeHolderAuthorization(state, holder);
  const validHolder = holderAuth.authorized;
  const allowDivergent = Boolean(input.allowDivergentHolder);
  requireValue(
    validHolder || allowDivergent,
    'Titular recebedor divergente da Nine Shows. Selecione um titular autorizado da Nine ou marque explicitamente o registro em titular divergente (sem quitar o saldo).',
  );

  const changed = confirmedAmount !== entry.amount || confirmedDate !== entry.date;
  const reason = String(input.reason ?? '').trim();
  if (changed || !validHolder) {
    requireValue(
      reason,
      !validHolder
        ? 'Informe o motivo ao registrar recebimento em titular divergente da Nine.'
        : 'Informe o motivo ao confirmar valor ou data diferente do informado pela equipe.',
    );
  }

  const ev = stamp(actorHandle(actor));
  const priorSnapshot = structuredClone(entry);
  const wasNotLocated = entry.conferenceStatus === 'not_located';
  entry.status = 'confirmed';
  entry.conferenceStatus = 'confirmed';
  entry.teamComplementPending = false;
  entry.amount = confirmedAmount;
  entry.date = confirmedDate;
  entry.holder = holder;
  entry.holderNameAtConfirmation = holderAuth.holderName;
  entry.holderDivergent = !validHolder;
  entry.holderAuthorization = {
    validated: validHolder,
    holderId: holder,
    holderName: holderAuth.holderName,
    basis: validHolder ? holderAuth.basis : 'explicit_divergent',
    at: ev.at,
    by: ev.by,
  };
  entry.confirmRequestId = String(input.requestId ?? '').trim() || uid();
  entry.confirmedBy = ev.by;
  entry.confirmedByName = ctx.name;
  entry.confirmedAt = ev.at;
  if (input.note != null && String(input.note).trim()) {
    entry.confirmNote = String(input.note).trim();
  }
  if (changed || !validHolder) {
    entry.previous = priorSnapshot;
    entry.reason = reason;
  }
  (ob.history ??= []).push({
    id: uid(),
    action: validHolder
      ? wasNotLocated
        ? 'Recebimento localizado e confirmado pela Nine'
        : 'Recebimento conferido e confirmado pela Nine'
      : 'Recebimento registrado em titular divergente (pendente conciliação)',
    detail:
      money(confirmedAmount) +
      ' em ' +
      confirmedDate +
      ' · ' +
      (holderAuth.holderName || holder) +
      (changed ? ' (ajustado de ' + money(priorSnapshot.amount) + ' · ' + reason + ')' : !validHolder ? ' · ' + reason : ''),
    ...ev,
  });

  // R08 / D05.5: confirmação exata sem mudança econômica NÃO reabre fechamento externo;
  // diferença efetiva de valor ou titular divergente sinaliza revisão material preservando PDF/snapshot v1!
  const afterSummary = teamFeeSummary(state, deal, show);
  if (hasMaterialExternalEconomicChange(beforeSummary, afterSummary)) {
    const revReason = !validHolder
      ? 'Taxa Nine Shows confirmada em titular divergente após fechamento: ' + reason
      : 'Taxa Nine Shows confirmada com valor diferente do informado (' + money(priorSnapshot.amount) + ' → ' + money(confirmedAmount) + '): ' + reason;
    flagClosedExternalReviewIfNeeded(show, ob.debtorTeamId, ev, revReason);
  }
  return entry;
}

/**
 * Nine Shows registra recebimento diretamente (funciona mesmo quando a equipe externa NÃO possui usuários ativos!).
 */
export function recordDirectTeamFeeReceipt(state, showId, actor, input) {
  const ctx = assertNineFeeOperator(state, actor);
  const found = findShow(state, showId);
  requireValue(found?.show?.teamFeeObligation, 'Obrigação de Taxa Nine Shows não encontrada.');
  const { deal, show } = found;
  const ob = show.teamFeeObligation;
  requireValue(ob.mode !== 'exempt', 'Este Show está isento de Taxa Nine Shows.');

  const req = String(input.requestId ?? '').trim() || uid();
  const existing = ob.entries.find((e) => e.requestId === req);
  if (existing) return existing;

  const beforeSummary = teamFeeSummary(state, deal, show);
  const amount = cents(input.amount);
  requireValue(amount != null && amount > 0, 'Informe um valor positivo.');
  const date = String(input.date ?? '').trim();
  requireValue(isDate(date), 'Informe a data real do recebimento.');
  const holder = String(input.holder ?? '').trim() || 'nine-organization';
  requireValue(person(state, holder), 'Titular recebedor inválido.');
  const holderAuth = resolveNineFeeHolderAuthorization(state, holder);
  const validHolder = holderAuth.authorized;
  const allowDivergent = Boolean(input.allowDivergentHolder);
  requireValue(
    validHolder || allowDivergent,
    'Titular recebedor divergente da Nine Shows. Selecione um titular autorizado da Nine ou marque explicitamente o registro em titular divergente (sem quitar o saldo).',
  );
  const reason = String(input.reason ?? '').trim();
  if (!validHolder) {
    requireValue(reason, 'Informe o motivo ao registrar recebimento em titular divergente da Nine.');
  }

  const ev = stamp(actorHandle(actor));
  const entry = {
    id: uid(),
    requestId: req,
    origin: 'nine_direct',
    status: 'confirmed',
    conferenceStatus: 'confirmed',
    amount,
    date,
    holder,
    holderNameAtConfirmation: holderAuth.holderName,
    holderDivergent: !validHolder,
    holderAuthorization: {
      validated: validHolder,
      holderId: holder,
      holderName: holderAuth.holderName,
      basis: validHolder ? holderAuth.basis : 'explicit_divergent',
      at: ev.at,
      by: ev.by,
    },
    note: String(input.note ?? '').trim(),
    ...(reason ? { reason } : {}),
    confirmedBy: ev.by,
    confirmedByName: ctx.name,
    confirmedAt: ev.at,
    ...ev,
  };
  ob.entries.push(entry);
  (ob.history ??= []).push({
    id: uid(),
    action: validHolder ? 'Recebimento registrado diretamente pela Nine' : 'Recebimento direto em titular divergente (pendente conciliação)',
    detail:
      money(amount) +
      ' em ' +
      date +
      ' · ' +
      (holderAuth.holderName || holder) +
      (reason ? ' · ' + reason : entry.note ? ' · ' + entry.note : ''),
    ...ev,
  });
  const afterSummary = teamFeeSummary(state, deal, show);
  if (hasMaterialExternalEconomicChange(beforeSummary, afterSummary)) {
    flagClosedExternalReviewIfNeeded(
      show,
      ob.debtorTeamId,
      ev,
      'Recebimento direto de Taxa Nine Shows registrado após fechamento (' + money(amount) + ')',
    );
  }
  return entry;
}

/**
 * Corrigir lançamento existente (Nine corrige qualquer um; equipe externa corrige apenas o próprio ainda não confirmado).
 */
export function correctTeamFeeEntry(state, showId, actor, input) {
  const found = findShow(state, showId);
  requireValue(found?.show?.teamFeeObligation, 'Obrigação de Taxa Nine Shows não encontrada.');
  const { deal, show } = found;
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

  const beforeSummary = teamFeeSummary(state, deal, show);
  const amount =
    input.amount != null && String(input.amount).trim() !== '' ? cents(input.amount) : entry.amount;
  requireValue(amount != null && amount > 0, 'Informe um valor positivo.');
  const date = String(input.date ?? '').trim() || entry.date;
  requireValue(isDate(date), 'Informe uma data válida.');
  const note = Object.hasOwn(input, 'note') ? String(input.note ?? '').trim() : (entry.note || '');

  let nextHolder = entry.holder || null;
  let nextDivergent = Boolean(entry.holderDivergent);
  let nextHolderAuth = entry.holderAuthorization ?? null;
  let holderExplicitlyUpdated = false;
  if (entry.status === 'confirmed' && isNineOp && Object.hasOwn(input, 'holder') && String(input.holder ?? '').trim()) {
    const requestedHolder = String(input.holder).trim();
    const allowDivergent = Boolean(input.allowDivergentHolder);
    const needsReeval =
      requestedHolder !== (entry.holder || null) ||
      allowDivergent !== Boolean(entry.holderDivergent) ||
      !entry.holderAuthorization;
    if (needsReeval) {
      nextHolder = requestedHolder;
      requireValue(person(state, nextHolder), 'Titular recebedor inválido.');
      const holderAuth = resolveNineFeeHolderAuthorization(state, nextHolder);
      const validHolder = holderAuth.authorized;
      requireValue(
        validHolder || allowDivergent,
        'Titular recebedor divergente da Nine Shows. Selecione um titular autorizado da Nine ou marque explicitamente o registro em titular divergente (sem quitar o saldo).',
      );
      nextDivergent = !validHolder;
      nextHolderAuth = {
        validated: validHolder,
        holderId: nextHolder,
        holderName: holderAuth.holderName,
        basis: validHolder ? holderAuth.basis : 'explicit_divergent',
      };
      holderExplicitlyUpdated = true;
    }
  }

  if (
    amount === entry.amount &&
    date === entry.date &&
    note === (entry.note || '') &&
    !holderExplicitlyUpdated
  ) {
    return entry;
  }

  const reason = String(input.reason ?? '').trim();
  requireValue(reason, 'Informe o motivo da correção.');

  const ev = stamp(actorHandle(actor));
  const prior = structuredClone(entry);
  entry.amount = amount;
  entry.date = date;
  entry.note = note;
  if (entry.status === 'confirmed' && holderExplicitlyUpdated && nextHolder) {
    entry.holder = nextHolder;
    entry.holderNameAtConfirmation = nextHolderAuth.holderName;
    entry.holderDivergent = nextDivergent;
    entry.holderAuthorization = { ...nextHolderAuth, at: ev.at, by: ev.by };
  }
  if (entry.status === 'declared' && entry.conferenceStatus === 'not_located' && isExternalOwner) {
    entry.teamComplementPending = true;
  }
  entry.previous = prior;
  entry.reason = reason;
  entry.updatedBy = ev.by;
  entry.updatedAt = ev.at;

  (ob.history ??= []).push({
    id: uid(),
    action: 'Lançamento de taxa corrigido',
    detail:
      money(prior.amount) +
      ' → ' +
      money(amount) +
      (prior.holder !== entry.holder && entry.holder ? ' · titular ' + (person(state, entry.holder)?.name || entry.holder) : '') +
      (entry.holderDivergent ? ' (titular divergente)' : '') +
      ' · ' +
      reason,
    ...ev,
  });

  const afterSummary = teamFeeSummary(state, deal, show);
  if (hasMaterialExternalEconomicChange(beforeSummary, afterSummary)) {
    flagClosedExternalReviewIfNeeded(
      show,
      ob.debtorTeamId,
      ev,
      'Lançamento de Taxa Nine Shows corrigido após fechamento: ' + reason,
    );
  }
  return entry;
}

/**
 * Desfazer anotação incorreta preservando trilha auditável (voided).
 */
export function undoTeamFeeEntry(state, showId, actor, input) {
  const found = findShow(state, showId);
  requireValue(found?.show?.teamFeeObligation, 'Obrigação de Taxa Nine Shows não encontrada.');
  const { deal, show } = found;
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

  const beforeSummary = teamFeeSummary(state, deal, show);
  const ev = stamp(actorHandle(actor));
  entry.voided = { ...ev, reason };
  (ob.history ??= []).push({
    id: uid(),
    action: 'Anotação de taxa desfeita',
    detail: money(entry.amount) + ' · ' + reason,
    ...ev,
  });

  const afterSummary = teamFeeSummary(state, deal, show);
  if (hasMaterialExternalEconomicChange(beforeSummary, afterSummary)) {
    flagClosedExternalReviewIfNeeded(
      show,
      ob.debtorTeamId,
      ev,
      'Anotação de Taxa Nine Shows desfeita após fechamento: ' + reason,
    );
  }
  return entry;
}
