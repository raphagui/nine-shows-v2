import { COMPOSITIONS, canEditShowLocal, canReadShow, commercialValue, money, paymentText, priceGroups, status, uid } from './domain.mjs';
import { actorTeamId, stamp } from './economics.mjs';
import { activeEntries, canOpenFinance, knownPreviouslyPaid, productionRecord } from './production.mjs';
import { accountReceipts, receiptAssignments } from './receipts.mjs';
import { position } from './settlement.mjs';
import { receiptLink, signalScope } from './signals.mjs';
import { NINE_TEAM_ID, isClosedForTeam, parseActor, showFinanceTeamId } from './teams.mjs';

const confirmations = new WeakMap();
const phaseLabels = { canceled: 'Cancelado', postponed: 'Adiado', active: 'Ativo', historical: 'Histórico', expired: 'Expirado' };
const json = value => JSON.stringify(value, (_, item) => typeof item === 'bigint' ? String(item) : item);
const different = (a, b) => json(a) !== json(b);
const revisionMessage = 'Peça ao Financeiro responsável ou ao ADMIN para abrir a revisão do fechamento. Depois, volte aqui para salvar a alteração.';

function termsForShow(deal, show) {
  const group = priceGroups(deal).find(group => group.shows.includes(show));
  const pkg = deal.packageComposition;
  const covered = pkg && (pkg.scope ?? deal.shows.map(member => member.id)).includes(show.id);
  return {
    identity: [deal.clientId, show.artist],
    eligibility: ['confirmed', 'historical'].includes(status(show)),
    phase: show.phase === 'canceled' || show.phase === 'postponed' ? show.phase : null,
    price: commercialValue(show) ?? null,
    artistValue: show.artistValue ?? null,
    composition: [show.composition?.mode ?? 'global', show.composition?.fee ?? null, show.composition?.logistics ?? null],
    groupTotal: group?.total ?? null,
    packageComposition: covered ? [pkg.mode ?? 'global', pkg.fee ?? null, pkg.logistics ?? null] : null,
  };
}

function recordedInputs(state, deal, show) {
  const signals = (deal.evidence ?? []).filter(entry => entry.type === 'signal' && signalScope(deal, entry).includes(show.id));
  const receipts = (deal.receipts ?? []).filter(entry => {
    if (entry.voided) return false;
    const assigned = receiptAssignments(entry, deal);
    return entry.originShow === show.id || assigned[show.id] > 0 ||
      (!Object.values(assigned).some(Boolean) && receiptLink(deal, entry).scope.includes(show.id));
  });
  const obligation = show.teamFeeObligation;
  const hasFee = Boolean(obligation && obligation.mode !== 'exempt');
  const transfers = (deal.teamTransfers ?? []).some(entry => !entry.voided && (!entry.showId || entry.showId === show.id));
  const costs = activeEntries(productionRecord(state, show.id));
  const hasRights = Boolean(show.rights?.length || show.specificRights?.length ||
    Object.values(show.teamRights ?? {}).some(list => list.length));
  const hasPayments = Boolean(show.economicPayments?.some(entry => !entry.voided) ||
    Object.values(show.teamEconomicPayments ?? {}).some(list => list.some(entry => !entry.voided)) ||
    costs.some(entry => entry.payments?.some(payment => !payment.voided) || knownPreviouslyPaid(entry) > 0));
  return { signals, receipts, hasFee, transfers, costs, hasRights, hasPayments,
    recorded: Boolean(signals.length || receipts.length || hasFee || transfers || costs.length || hasRights || hasPayments) };
}

function planForShow(deal, show, facts) {
  const account = accountReceipts(deal, show);
  const links = new Set([...facts.receipts, ...facts.signals].map(entry => entry.installmentId).filter(Boolean));
  const row = item => item ? [item.amount ?? null, item.percent ?? null, item.date || ''] : null;
  return {
    agreed: account.installments.map(row),
    linked: [...links].sort().map(id => [id, row(account.installments.find(item => item.id === id))]),
    outstanding: account.installments.filter(item => item.payable > 0n).map(item => [row(item), item.payable]),
  };
}

function projectedPosition(state, show, teamId) {
  const p = position(state, show.id, { viewTeamId: teamId });
  return {
    scope: p.terms.scope,
    parties: [p.terms.holder, p.terms.payer],
    gross: p.gross ?? null, base: p.base ?? null, budget: p.budget, result: p.result,
    received: p.received, disputed: p.disputed, pendingAssignment: p.pendingAssignment,
    receipts: p.receipts.map(entry => [entry.id, entry.amount, entry.holder, entry.holderTeamId, entry.book]),
    costs: p.costs.map(cost => [cost.id, cost.amount, cost.category]),
    lines: p.rows.map(r => [r.line, r.forecast, r.remaining, r.difference, r.divergence, r.paid]),
    issues: p.issues.filter(issue => issue !== 'Origem do recebimento não registrada. Confira o extrato antes do fechamento interno.').sort(),
    fee: p.teamFeeDue,
  };
}

function impactsForDeal(state, next, deal, draft) {
  const impacts = [];
  for (const show of deal.shows) {
    const revised = draft.shows.find(item => item.id === show.id);
    const facts = recordedInputs(state, deal, show);
    const oldTeam = showFinanceTeamId(state, show);
    const newTeam = showFinanceTeamId(next, revised);
    const closureTeams = [
      ...(show.closures?.length ? [NINE_TEAM_ID] : []),
      ...Object.keys(show.teamClosures ?? {}).filter(team => show.teamClosures[team]?.length),
    ];
    if (!facts.recorded && !closureTeams.length) continue;

    const before = termsForShow(deal, show);
    const after = termsForShow(draft, revised);
    const priorPlan = planForShow(deal, show, facts);
    const nextPlan = planForShow(draft, revised, facts);
    const agreementChanged = different(before, after) || oldTeam !== newTeam;
    const installmentsChanged = different(priorPlan.agreed, nextPlan.agreed) || different(priorPlan.linked, nextPlan.linked);
    const settlementPlanChanged = different(priorPlan.linked, nextPlan.linked);
    const teams = new Set([oldTeam, newTeam, ...closureTeams].filter(Boolean));
    if (!teams.size) teams.add(null);
    for (const teamId of teams) {
      const prior = projectedPosition(state, show, teamId ?? NINE_TEAM_ID);
      const current = projectedPosition(next, revised, teamId ?? NINE_TEAM_ID);
      const settlementChanged = agreementChanged || settlementPlanChanged || different(prior, current);
      const pendingPlanChanged = (prior.gross == null || prior.received == null || prior.received < BigInt(prior.gross)) &&
        different(priorPlan.outstanding, nextPlan.outstanding);
      const closed = isClosedForTeam(show, teamId);
      if (!(settlementChanged || (!closed && (installmentsChanged || pendingPlanChanged)))) continue;
      impacts.push({ show, teamId, prior, current, before, after, facts, installmentsChanged, closed, oldTeam, newTeam });
    }
  }
  return impacts;
}

function describeImpact(state, deal, draft, actor, impacts) {
  const lines = new Set();
  const beforeTotal = deal.shows.length > 1 ? deal.total : commercialValue(deal.shows[0]);
  const afterTotal = draft.shows.length > 1 ? draft.total : commercialValue(draft.shows[0]);
  const commercialAccess = deal.shows.every(show => canReadShow(actor, deal, show, state));
  const comparison = (label, old, next, format = money) => {
    if (old !== next) lines.add(label + ' de ' + format(old) + ' para ' + format(next) + '.');
  };
  const formatParts = (parts) => parts ? parts.slice(1).map(money).join(' / ') : 'A definir';
  if (commercialAccess) {
    comparison('Valor do acordo', beforeTotal ?? null, afterTotal ?? null);
  }
  for (const { show, before, after, prior, current, oldTeam, newTeam } of impacts) {
    if (!canReadShow(actor, deal, show, state)) continue;
    const prefix = deal.shows.length > 1 ? show.artist + ' · ' : '';
    if (deal.shows.length > 1) comparison(prefix + 'Valor individual', before.price, after.price);
    if (deal.shows.length > 1 || before.composition[1] !== beforeTotal || after.composition[1] !== afterTotal) {
      comparison(prefix + 'Cachê', before.composition[1], after.composition[1]);
    }
    comparison(prefix + 'Logística', before.composition[2], after.composition[2]);
    comparison(prefix + 'Composição', before.composition[0], after.composition[0],
      value => COMPOSITIONS[value] ?? value);
    comparison(prefix + 'Valor do artista', before.artistValue, after.artistValue);
    if (commercialAccess) comparison('Cachê / logística do pacote', json(before.packageComposition), json(after.packageComposition),
      value => formatParts(JSON.parse(value)));
    if (different(before.identity, after.identity)) lines.add('O contratante ou a identidade do Show muda. Confira os compromissos vinculados.');
    if (before.phase !== after.phase || before.eligibility !== after.eligibility) {
      const updated = draft.shows.find(member => member.id === show.id);
      comparison(prefix + 'Situação', show.phase, updated.phase, value => phaseLabels[value] ?? value);
    }
    if (oldTeam !== newTeam || prior.scope !== current.scope) {
      lines.add('A responsabilidade financeira muda. Confira os compromissos vinculados.');
    }
  }
  if (impacts.some(impact => impact.installmentsChanged)) {
    if (commercialAccess) {
      const plan = deal => (deal.installments ?? []).map(item => paymentText(item)).join(' / ') || 'Sem parcelas';
      comparison('Parcelas combinadas', plan(deal), plan(draft), value => value);
    }
    lines.add('Confira os vencimentos e os vínculos das parcelas com depósitos.');
  }
  const visibleFinance = impacts.filter(({ show, teamId }) =>
    teamId === actorTeamId(state, actor) && canOpenFinance(actor, show, state));
  for (const { show, prior, current } of visibleFinance) {
    if (current.gross == null || current.received == null || current.pendingAssignment || current.disputed || !current.receipts.length) continue;
    const balance = BigInt(current.gross) - current.received;
    const label = deal.shows.length > 1 ? show.artist + ' · ' : '';
    comparison(label + 'Valor individual no Financeiro', prior.gross, current.gross);
    lines.add(label + (balance < 0n ? 'Excedente confirmado de ' + money(-balance) :
      'Saldo após entradas confirmadas de ' + money(balance)) + '.');
  }
  const signalPending = commercialAccess && deal.shows.some(show => accountReceipts(deal, show).signals.some(signal =>
    signal.status === 'pending' && impacts.some(impact => signalScope(deal, signal.evidence).includes(impact.show.id))));
  if (signalPending) lines.add('Sinal informado ainda aguarda conferência e fica fora do saldo confirmado.');
  if (visibleFinance.some(({ facts }) => facts.hasPayments || facts.hasRights || facts.hasFee || facts.costs.length)) {
    lines.add('Confira os custos, repasses e pagamentos afetados.');
  }
  if (!lines.size) {
    lines.add('A alteração afeta condições registradas. A conferência dos valores e vínculos cabe ao Financeiro responsável.');
  }
  return [...lines];
}

function applyFields(target, draft) {
  for (const key of Object.keys(draft)) {
    if (different(target[key], draft[key])) target[key] = draft[key];
  }
}

// Projeta somente o acordo afetado e publica a mesma alteração validada após a ciência.
export function applyCommercialChange(state, deal, actor, intent, confirmation, change, { requireAwareness = true, requireCommercialScope = true } = {}) {
  if (!state?.deals?.includes(deal)) throw new Error('Abra o acordo atual antes de salvar.');
  const draft = structuredClone(deal);
  const next = { ...state, deals: state.deals.map(item => item === deal ? draft : item) };
  const result = change(next, draft);
  const impacts = impactsForDeal(state, next, deal, draft);
  if (requireCommercialScope && impacts.some(({ show }) => !canEditShowLocal(actor, deal, show, state))) {
    throw new Error('Alteração fora do seu escopo nesta apresentação.');
  }
  const closed = impacts.filter(item => item.closed);
  if (closed.length) {
    const available = closed.find(({ show, teamId }) =>
      teamId === actorTeamId(state, actor) && canOpenFinance(actor, show, state));
    throw Object.assign(new Error(revisionMessage), {
      commercialImpact: { reviewHref: available ? '#financeiro/' + available.show.id : null },
    });
  }

  if (impacts.length && requireAwareness) {
    const context = actorTeamId(state, actor);
    const writeScope = deal.shows.map(show => canEditShowLocal(actor, deal, show, state));
    const signature = json([parseActor(actor), context, writeScope, intent, deal, impacts.map(({ show, teamId, prior, current }) =>
      [teamId, context === teamId && canOpenFinance(actor, show, state), prior, current])]);
    if (confirmations.get(confirmation) !== signature) {
      const token = Object.freeze({});
      confirmations.set(token, signature);
      throw Object.assign(new Error('Confira o impacto financeiro antes de salvar.'), {
        commercialImpact: { token, lines: describeImpact(state, deal, draft, actor, impacts) },
      });
    }
    const entry = { ...stamp(actor), label: 'Alteração com impacto financeiro confirmada', detail: 'Registros financeiros preservados.' };
    const notice = { id: uid(), at: entry.at };
    draft.history.push(entry);
    for (const show of draft.shows) {
      const affected = impacts.filter(impact => impact.show.id === show.id);
      if (!affected.length) continue;
      for (const { teamId } of affected) {
        if (!teamId) continue;
        show.commercialFinanceNotices ??= {};
        show.commercialFinanceNotices[teamId] = notice;
      }
    }
  }

  for (const key of ['shows', 'evidence']) {
    const records = new Map(deal[key].map(item => [item.id, item]));
    for (const item of draft[key]) {
      const target = records.get(item.id);
      if (target) applyFields(target, item);
      else deal[key].push(item);
    }
    draft[key] = deal[key];
  }
  applyFields(deal, draft);
  return result;
}
