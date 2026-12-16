import { applyCommercialChange } from './commercial-impact.mjs';
import { ARTISTS, priceGroups, cents, commercialValue, componentTotal, findShow, isAdmin, isDate, percentUnits, uid } from './domain.mjs';
import {
  activeEntries,
  canOpenFinance,
  canEditFinance,
  canonicalCreditor,
  entryName,
  financeAccess,
  legacyShared,
  peopleCatalog,
  person,
  productionRecord,
} from './production.mjs';
import {
  NINE_TEAM_ID,
  actorHandle,
  canOpenArtistProfile,
  canSeeShow,
  isClosedForTeam,
  resolveActor,
  showFinanceTeamId,
  teamById,
} from './teams.mjs';
import { teamFeeSummary } from './team-fees.mjs';

export const requireValue = (condition, message) => {
  if (!condition) throw new Error(message);
};
export const stamp = (role) => ({ by: actorHandle(role) || role, at: new Date().toISOString() });
export const last = (list) => list?.at(-1);
export const sum = (amounts) => amounts.reduce((result, amount) => result + BigInt(amount), 0n);
export const label = { fee: 'Fee Nine Shows', commission: 'Comissão de venda', share: 'Participação na carreira' };
const scale = 1000000n;
export function checkedAmount(value) {
  requireValue(value != null && Number.isSafeInteger(value) && value >= 0, 'Valor monetário inválido.');
  return BigInt(value);
}
export function exactShares(total, shares) {
  requireValue(
    total >= 0n &&
      shares.length &&
      new Set(shares.map((s) => s.personId)).size === shares.length &&
      shares.every((s) => Number.isSafeInteger(s.units) && s.units > 0) &&
      sum(shares.map((s) => s.units)) === scale,
    'A divisão exige destinos distintos e exatamente 100%.',
  );
  const rows = shares
    .map((s) => {
      const product = total * BigInt(s.units);
      return { ...s, amount: product / scale, remainder: product % scale };
    })
    .sort((a, b) =>
      a.remainder === b.remainder ? (a.personId < b.personId ? -1 : 1) : a.remainder > b.remainder ? -1 : 1,
    );
  const residual = Number(total - sum(rows.map((s) => s.amount)));
  return rows.map(({ remainder, amount, ...row }, i) => ({ ...row, amount: amount + BigInt(i < residual) }));
}
export function versions(state, artist) {
  return state.artistRules?.[artist] ?? [];
}
export function versionAt(state, artist, date) {
  return versions(state, artist).reduce((selected, version) =>
    version.effective <= date && (!selected || version.effective >= selected.effective) ? version : selected, null);
}
export function saveVersion(state, artist, role, input) {
  requireValue(
    financeAccess(role, state) &&
      ARTISTS.includes(artist) &&
      (!state?.people || canOpenArtistProfile(state, role, artist)),
    'Configuração fora do seu escopo.',
  );
  const prior = versions(state, artist);
  requireValue(
    isDate(input.effective),
    'Informe a data de início da vigência acordada.',
  );
  const shares = input.shares.map((s) => ({ personId: s.personId, units: percentUnits(s.percent) }));
  requireValue(
    shares.every((s) => person(state, s.personId) && s.units > 0) &&
      new Set(shares.map((s) => s.personId)).size === shares.length &&
      sum(shares.map((s) => s.units)) <= scale,
    'Confira beneficiários, percentuais positivos e o limite de 100%.',
  );
  requireValue(
    !input.artistPayee || input.artistPayee === 'none' || shares.some((s) => s.personId === input.artistPayee),
    'O titular artista precisa participar da divisão.',
  );
  const rule = {
    id: uid(),
    effective: input.effective,
    shares,
    artistPayee: input.artistPayee || null,
    ...stamp(role),
  };
  state.artistRules ??= {};
  state.artistRules[artist] = [...prior, rule];
  return rule;
}
export function saveParty(state, role, input) {
  requireValue(financeAccess(role, state), 'Cadastro fora do seu escopo.');
  const prior = input.personId && person(state, input.personId);
  requireValue(!input.personId || prior, 'Pessoa indisponível.');
  const name = prior?.name || input.name?.trim();
  requireValue(name, 'Informe um nome.');
  requireValue(
    prior || !peopleCatalog(state).some((p) => p.name.toLocaleLowerCase() === name.toLocaleLowerCase()),
    'Selecione a identidade já cadastrada.',
  );
  const destination = input.destination?.trim() || '';
  requireValue(!destination || ['pix', 'other'].includes(input.destinationType), 'Informe o tipo do destino.');
  const id = prior?.id ?? uid();
  const changed = { destination, destinationType: destination ? input.destinationType : '', ...stamp(role) };
  if (!prior) (state.receivers ??= {})[id] = { id, name, ...changed };
  else (state.productionPeople ??= {})[id] = { ...changed, previous: structuredClone(prior) };
  return id;
}
export function actorTeamId(state, role) {
  if (!state?.people) return NINE_TEAM_ID;
  const ctx = resolveActor(state, role);
  return ctx.ctx || NINE_TEAM_ID;
}
export function openAccount(state, id, role) {
  const found = findShow(state, id);
  const teamId = actorTeamId(state, role);
  requireValue(canEditFinance(role, found?.show, state), 'Show fora do escopo de edição financeira.');
  requireValue(!closed(found.show, teamId), 'Abra uma revisão deste fechamento antes de editar.');
  return { ...found, teamId };
}
export const closed = (show, teamId = NINE_TEAM_ID) => isClosedForTeam(show, teamId);
export function inheritedTerms(state, deal, show, viewTeamId = NINE_TEAM_ID) {
  if (!show) return { scope: 'unknown' };
  // Contexto financeiro de equipe externa operando seus próprios Shows (T01/T02)
  if (viewTeamId && viewTeamId !== NINE_TEAM_ID) {
    const finTeam = showFinanceTeamId(state, show);
    const localRecorded = last(show.teamEconomicTerms?.[viewTeamId]);
    if (localRecorded) return localRecorded;
    if (finTeam !== viewTeamId) {
      return { scope: 'external', financeTeamId: finTeam };
    }
    const ev = deal?.evidence?.find((e) => e.id === show.confirmedWith);
    const sold = (ev?.type === 'signal' ? ev.paidAt : ev?.at?.slice(0, 10)) || null;
    const version = sold ? versionAt(state, show.artist, sold) : versions(state, show.artist).at(-1) ?? null;
    const team = teamById(state, viewTeamId);
    const teamHolder = team?.holderId && person(state, team.holderId) ? team.holderId : null;
    const agreed = Boolean(sold && version && teamHolder);
    return {
      id: 'team-inherited:' + viewTeamId + ':' + show.id,
      inherited: true,
      localTeam: true,
      artist: show.artist,
      scope: 'internal',
      financeTeamId: viewTeamId,
      sold,
      versionId: version?.id ?? null,
      explicitVersion: false,
      agreed,
      payer: teamHolder,
      holder: teamHolder,
      fee: { units: 0, personId: null, specific: false },
      commission: { units: 0, personId: null, specific: false },
      reason: 'Condições herdadas no ambiente da equipe ' + (team?.name || viewTeamId),
    };
  }
  const recorded = last(show.economicTerms);
  if (recorded) return recorded;
  if (show.confirmedEconomicSnapshot) {
    const snap = show.confirmedEconomicSnapshot;
    return {
      id: 'inherited:' + show.id,
      inherited: true,
      artist: show.artist,
      scope: snap.scope ?? show.financeScope ?? 'unknown',
      financeTeamId: snap.financeTeamId ?? show.financeTeamId ?? null,
      sold: snap.sold ?? null,
      versionId: snap.versionId ?? null,
      explicitVersion: Boolean(snap.explicitVersion),
      agreed: Boolean(snap.agreed),
      payer: snap.payer ?? null,
      holder: snap.holder ?? null,
      fee: snap.fee ?? { units: null, personId: null, specific: false },
      commission: snap.commission ?? { units: null, personId: null, specific: false },
      legacyGap: Boolean(snap.legacyGap),
      reason: snap.legacyGap
        ? 'Condição histórica parcial preservada'
        : 'Condições vigentes capturadas na confirmação',
    };
  }
  const profile = state?.artistProfiles?.[show.artist]?.at(-1) ?? {};
  const scope = show.financeScope || 'unknown';
  if (!state || !deal || !show.confirmedWith) return { scope, financeTeamId: show.financeTeamId ?? null };
  const ev = deal.evidence?.find((e) => e.id === show.confirmedWith);
  const sold = (ev?.type === 'signal' ? ev.paidAt : ev?.at?.slice(0, 10)) || null;
  if (scope !== 'internal') {
    return {
      id: 'inherited:' + show.id,
      inherited: true,
      artist: show.artist,
      scope,
      financeTeamId: show.financeTeamId ?? showFinanceTeamId(state, show),
      sold,
      versionId: null,
      explicitVersion: false,
      agreed: false,
      payer: null,
      holder: null,
      fee: { units: null, personId: null, specific: false },
      commission: { units: null, personId: null, specific: false },
      reason: 'Responsabilidade herdada do perfil do artista',
    };
  }
  const version = sold ? versionAt(state, show.artist, sold) : null;
  const holder = profile.defaultHolder && person(state, profile.defaultHolder) ? profile.defaultHolder : null;
  const payer = profile.defaultPayer && person(state, profile.defaultPayer) ? profile.defaultPayer : null;
  const feeUnits = profile.defaultFee != null ? percentUnits(profile.defaultFee) : null;
  const feePerson = feeUnits != null ? canonicalCreditor(state, deal, 'fee') : null;
  const commUnits = profile.defaultCommission != null ? percentUnits(profile.defaultCommission) : null;
  const commPerson = commUnits != null ? canonicalCreditor(state, deal, 'commission') : null;
  const agreed = Boolean(
    sold &&
      version &&
      payer &&
      holder &&
      feeUnits != null &&
      commUnits != null &&
      (feeUnits === 0 || feePerson) &&
      (commUnits === 0 || commPerson),
  );
  return {
    id: 'inherited:' + show.id,
    inherited: true,
    artist: show.artist,
    scope,
    financeTeamId: NINE_TEAM_ID,
    sold,
    versionId: version?.id ?? null,
    explicitVersion: false,
    agreed,
    payer,
    holder,
    fee: { units: feeUnits, personId: feePerson, specific: false },
    commission: { units: commUnits, personId: commPerson, specific: false },
    reason: 'Condições herdadas do cadastro vigente do artista e acordo comercial',
  };
}
export const termsOf = (show, state, deal, viewTeamId = NINE_TEAM_ID) =>
  state && deal
    ? inheritedTerms(state, deal, show, viewTeamId)
    : viewTeamId && viewTeamId !== NINE_TEAM_ID
      ? (last(show?.teamEconomicTerms?.[viewTeamId]) ?? { scope: 'unknown', financeTeamId: show?.financeTeamId ?? null })
      : (last(show?.economicTerms) ?? { scope: show?.financeScope });
export function saveTerms(state, id, role, input) {
  const { deal, show, teamId } = openAccount(state, id, role);
  const previous = termsOf(show, state, deal, teamId);
  if (teamId === NINE_TEAM_ID && (previous.scope !== input.scope ||
      (input.financeTeamId && input.financeTeamId !== showFinanceTeamId(state, show)))) {
    return applyCommercialChange(state, deal, role, ['financial-responsibility', id, input], null,
      next => saveTermsDraft(next, id, role, input), { requireAwareness: false, requireCommercialScope: false });
  }
  return saveTermsDraft(state, id, role, input);
}

function saveTermsDraft(state, id, role, input) {
  const { deal, show, teamId } = openAccount(state, id, role);
  const isLocalExternal = teamId !== NINE_TEAM_ID;
  const previous = termsOf(show, state, deal, teamId);
  const existingList = isLocalExternal ? (show.teamEconomicTerms?.[teamId] ?? []) : (show.economicTerms ?? []);
  if (!isLocalExternal) {
    requireValue(!previous.scope || previous.scope === 'unknown' || previous.scope === input.scope || isAdmin(role, state),
      'Alterar a responsabilidade de um Show exige ADMIN ou Gestor.');
  }
  requireValue(input.agreed !== true || input.reason?.trim(), 'Identifique a condição expressamente acordada.');
  const targetScope = isLocalExternal ? 'internal' : input.scope;
  requireValue(
    ['internal', 'external', 'none', 'unknown'].includes(targetScope),
    'Identifique a responsabilidade financeira.',
  );
  requireValue(!input.sold || isDate(input.sold), 'Data real da venda inválida.');
  const version = input.versionId
    ? versions(state, show.artist).find((v) => v.id === input.versionId)
    : !previous.explicitVersion && previous.sold === input.sold && previous.artist === show.artist && previous.versionId
      ? versions(state, show.artist).find((v) => v.id === previous.versionId)
      : versionAt(state, show.artist, input.sold);
  requireValue(!input.versionId || (version && input.sold), 'Confira a versão e a data real da venda.');
  requireValue((!existingList.length && !input.versionId) || input.reason?.trim(), 'Registre o acordo ou o motivo desta revisão.');
  const terms = {
    id: uid(),
    artist: show.artist,
    scope: targetScope,
    ...(isLocalExternal ? { localTeam: true, financeTeamId: teamId } : input.financeTeamId ? { financeTeamId: input.financeTeamId } : {}),
    sold: input.sold || null,
    versionId: version?.id ?? null,
    explicitVersion: Boolean(input.versionId),
    agreed: input.agreed === true,
    payer: input.payer || null,
    holder: input.holder || null,
    reason: input.reason?.trim() || '',
    ...stamp(role),
  };
  requireValue(
    (!terms.holder || person(state, terms.holder)) && (!terms.payer || person(state, terms.payer)),
    'Titular pagador desconhecido.',
  );
  for (const key of ['fee', 'commission']) {
    const units = percentUnits(input[key]);
    const personId = input[key + 'Person'] || null;
    requireValue(
      (units == null || units <= 1000000) && (!personId || person(state, personId)),
      'Confira taxa e credor.',
    );
    terms[key] = { units, personId, specific: !isLocalExternal && targetScope === 'external' && input[key+'Due'] === true };
  }
  if (input.mode) {
    requireValue(['fee', 'client', 'breakdown', 'global'].includes(input.mode), 'Composição indisponível.');
    terms.composition = {
      mode: input.mode,
      fee: cents(input.base),
      logistics: input.mode === 'breakdown' ? cents(input.logistics) : null,
    };
    terms.commercialAtRecord = JSON.stringify(show.composition);
  }
  if (isLocalExternal) {
    show.teamEconomicTerms ??= {};
    (show.teamEconomicTerms[teamId] ??= []).push(terms);
  } else {
    (show.economicTerms ??= []).push(terms);
    show.financeScope = terms.scope;
    if (terms.scope === 'internal') show.financeTeamId = NINE_TEAM_ID;
    else if (input.financeTeamId) show.financeTeamId = input.financeTeamId;
  }
}
export const costClasses = {
  own: 'Custo próprio',
  logistics: 'Logística do Show',
  external: 'Pago diretamente pelo contratante',
};
export function classify(state, id, role, input) {
  const { teamId } = openAccount(state, id, role);
  const entry = activeEntries(productionRecord(state, id), teamId !== NINE_TEAM_ID ? teamId : null).find((e) => e.id === input.entryId);
  requireValue(entry && Object.hasOwn(costClasses, input.category), 'Confira o lançamento e a finalidade.');
  requireValue(
    input.category !== 'external' ||
      (!entry.payments.some((p) => !p.voided) && !['nine', 'refund'].includes(entry.funding)),
    'Há pagamento ou responsabilidade registrada. Confira o fato antes de classificar.',
  );
  const priorCategory = last(entry.classifications)?.category ?? (entry.kind === 'team' ? 'own' : null);
  const firstClassification = !priorCategory || priorCategory === 'unknown';
  const note = input.reason?.trim() || (firstClassification ? 'Finalidade confirmada pelo Financeiro' : '');
  requireValue(note, 'Identifique o motivo da alteração de finalidade.');
  (entry.classifications ??= []).push({ category: input.category, reason: note, ...stamp(role) });
}
export const categoryOf = (e) => last(e.classifications)?.category ?? (e.kind === 'team' ? 'own' : null);
export const individual = (deal, show) => last(deal.showPrices)?.values[show.id] ?? commercialValue(show);
function priceDependency(deal, show) {
  const group = priceGroups(deal).find(g => g.shows.some(s=>s.id===show.id));
  const prices = group.shows.map(s=>individual(deal,s));
  const known = sum(prices.map(n=>n ?? 0));
  if (individual(deal,show) == null || group.total == null || known > BigInt(group.total) ||
      (prices.every(n=>n!=null) && known !== BigInt(group.total))) return 'Atribuição econômica do pacote incompleta.';
  return '';
}

export function savePrices(state, id, role, input) {
  const found = findShow(state, id);
  requireValue(found, 'Apresentação fora do seu escopo.');
  return applyCommercialChange(state, found.deal, role, ['financial-allocation', id, input], null,
    next => savePricesDraft(next, id, role, input), { requireAwareness: false, requireCommercialScope: false });
}

function savePricesDraft(state, id, role, input) {
  const { deal, show } = findShow(state, id) ?? {};
  const isFirstPrices = !deal?.showPrices?.length;
  const priceReason = input.reason?.trim() || (isFirstPrices ? 'Valores individuais definidos pelo Financeiro' : '');
  const ctx = state?.people ? resolveActor(state, role) : null;
  const allowedPriceRole = state?.people
    ? ctx.active && (canOpenFinance(role, show, state) && (ctx.isNineAdmin || (!ctx.isExternalCtx && ctx.isFinance)) ||
        !ctx.isExternalCtx && ctx.isManager && canSeeShow(state, role, show, deal))
    : (actorHandle(role) === 'manager' || financeAccess(role));
  requireValue(
    show &&
      show.confirmedWith &&
      show.phase !== 'canceled' &&
      allowedPriceRole &&
      deal.shows.length > 1 &&
      priceReason,
    'Informe o acordo que sustenta a atribuição por Show.',
  );
  const priorValues = last(deal.showPrices)?.values ?? {};
  if (state.people && (!ctx.isNineAdmin || ctx.isExternalCtx)) {
    requireValue(deal.shows.every(member => !Object.hasOwn(input.values, member.id) ||
      canSeeShow(state, role, member, deal)), 'Atribuição financeira fora do seu escopo.');
  }
  const values = Object.fromEntries(deal.shows.map(s => [s.id,Object.hasOwn(input.values,s.id) ? cents(input.values[s.id]) : priorValues[s.id] ?? null]));
  for (const group of priceGroups(deal)) {
    const assigned = sum(group.shows.map(s=>values[s.id] ?? commercialValue(s) ?? 0));
    requireValue(group.total == null ? assigned === 0n : assigned <= BigInt(group.total),'Atribuição excede o total do acordo ou total desconhecido.');
  }
  const priorSources = last(deal.showPrices)?.sources;
  const sources = Object.fromEntries(deal.shows.map(s => [s.id,
    !Object.hasOwn(input.values,s.id) && Object.hasOwn(priorSources ?? {},s.id)
      ? priorSources[s.id] : commercialValue(s)]));
  (deal.showPrices ??= []).push({id:uid(),values,sources,reason:priceReason,...stamp(role)});
}
export function economic(state, id, options = {}) {
  const viewTeamId = options?.viewTeamId || NINE_TEAM_ID;
  const { deal, show } = findShow(state, id);
  const terms = termsOf(show, state, deal, viewTeamId);
  const version = versions(state, show.artist).find((v) => v.id === terms.versionId);
  const issues = [];
  const gross = individual(deal, show);
  const attribution = last(deal.showPrices);
  if (attribution?.values[show.id] != null && attribution.sources && attribution.sources[show.id] !== commercialValue(show))
    issues.push('O valor comercial individual mudou. Confira a atribuição acordada.');
  const comp = terms.composition ?? show.composition ?? {};
  const base = comp.fee;
  const known =
    gross != null &&
    base != null &&
    (componentTotal(comp) === gross ||
      (['mixed', 'global'].includes(comp.mode) &&
        comp.logistics != null &&
        sum([base, comp.logistics]) === BigInt(gross)));
  // H07 (retificação aceita 14/12/2026 D04/D06): custos assumidos pela equipe deduzem uma vez sem classificação
  // obrigatória nem trava por ausência de categoria; custos históricos já marcados 'external' permanecem excluídos.
  const costs = activeEntries(productionRecord(state, id), viewTeamId).map((entry) => {
    const explicitCategory = categoryOf(entry);
    const category =
      explicitCategory === 'external'
        ? 'external'
        : explicitCategory === 'logistics'
          ? 'logistics'
          : 'own';
    return {
      id: entry.id,
      name: entryName(state, entry),
      amount: entry.amount,
      category,
      explicitCategory,
      needsClassification: false,
      entry,
    };
  });
  const relevant = costs.filter((c) => c.category !== 'external');
  const cost = sum(relevant.map((c) => c.amount ?? 0));
  const travel = sum(relevant.filter((c) => c.category === 'logistics').map((c) => c.amount ?? 0));
  if (terms.scope !== 'internal')
    issues.push(
      terms.scope === 'external' || terms.scope === 'none'
        ? 'Gestão financeira externa ou não aplicável.'
        : 'Identifique a responsabilidade financeira.',
    );
  if (!terms.sold || !version) issues.push('Informe a venda real e a versão de carreira acordada.');
  if (!terms.payer) issues.push('Identifique o titular pagador.');
  if (terms.composition && terms.commercialAtRecord !== JSON.stringify(show.composition))
    issues.push('A composição comercial mudou. Confira os termos financeiros.');
  if (!known) issues.push('Concilie cachê e logística com o valor individual acordado.');
  const priceIssue = priceDependency(deal,show);
  if (deal.shows.length > 1 && priceIssue) issues.push(priceIssue);
  if (relevant.some((c) => c.amount == null)) issues.push('Há custo com valor a definir.');
  if (legacyShared(state, id).length) issues.push('Custo compartilhado histórico exige conciliação específica.');
  const lines = [];
  const deductions = {};
  for (const key of ['fee', 'commission']) {
    const rule = terms[key];
    deductions[key] =
      (terms.scope === 'internal' || terms.scope === 'external' && rule?.specific && terms.agreed) && known && rule?.units != null
        ? (checkedAmount(base) * BigInt(rule.units) + scale / 2n) / scale
        : null;
    if (rule?.units == null || (rule.units > 0 && !rule.personId))
      issues.push('Confira condição e credor de ' + label[key] + '.');
    if (deductions[key] > 0n && rule.personId)
      lines.push({ key, kind: key, personId: rule.personId, units: rule.units, amount: deductions[key] });
  }
  const teamFee = viewTeamId !== NINE_TEAM_ID ? teamFeeSummary(state, deal, show) : null;
  const hasTeamFee = Boolean(teamFee && teamFee.applicable && teamFee.debtorTeamId === viewTeamId && teamFee.mode !== 'exempt');
  const teamFeeDue = hasTeamFee ? teamFee.due : 0n;
  if (hasTeamFee && teamFeeDue == null) {
    issues.push('Defina a composição de cachê para apurar a Taxa Nine Shows.');
  }
  const result =
    terms.scope !== 'internal' ||
    relevant.some(c => c.amount == null) ||
    deductions.fee == null ||
    deductions.commission == null ||
    teamFeeDue == null
      ? null
      : checkedAmount(gross) - cost - deductions.fee - deductions.commission - teamFeeDue;
  const complete = !!version && sum(version.shares.map((s) => s.units)) === scale;
  if (!complete) issues.push('Participações da carreira pendentes de 100%.');
  if (result != null && result < 0n) issues.push('RF-04 · cobertura do déficit sem resolução registrada.');
  if (result >= 0n && result != null && complete)
    for (const s of exactShares(result, version.shares))
      lines.push({ ...s, key: 'share/' + s.personId, kind: 'share' });
  return {
    deal,
    show,
    viewTeamId,
    terms,
    version,
    gross,
    base,
    budget: known && !['fee', 'client'].includes(comp.mode) ? comp.logistics : null,
    costs,
    cost,
    travel,
    deductions,
    teamFee,
    teamFeeDue,
    teamFeePaid: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.confirmedPaid : 0n,
    teamFeeConfirmed: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.confirmedPaid : 0n,
    teamFeeDeclared: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.declaredPending : 0n,
    teamFeeNotLocated: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.notLocatedPending : 0n,
    teamFeeDivergent: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.divergentConfirmed : 0n,
    teamFeeBalance: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.balance : 0n,
    teamFeeRemainingToInform: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.remainingToInform : 0n,
    teamFeeConfirmedExcess: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.confirmedExcess : 0n,
    teamFeeDeclaredExcess: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.declaredExcess : 0n,
    teamFeeExcess: teamFee?.applicable && teamFee.debtorTeamId === viewTeamId ? teamFee.excess : 0n,
    result,
    lines,
    issues,
  };
}
