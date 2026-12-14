import { ROLES, allShows, amountInput, cents, effectiveDate, findShow, isAdmin, isDate, status, uid } from './domain.mjs';
import {
  NINE_TEAM_ID,
  actorHandle,
  canAccessFinanceArea,
  canAccessProductionArea,
  canEditShowFinance,
  canEditShowProduction,
  canOpenShowFinance,
  canOpenShowProduction,
  resolveActor,
  showProductionTeamId,
  teamName,
} from './teams.mjs';

const demoPeople = [
  { id: 'lia', name: 'Lia Nascimento', contact: 'lia@example.test', destination: 'LIA-TESTE' },
  { id: 'ivo', name: 'Ivo Luz', contact: 'ivo@example.test', destination: 'IVO-TESTE' },
  { id: 'bia', name: 'Bia Passo', contact: 'bia@example.test', destination: 'BIA-TESTE' },
  { id: 'rui', name: 'Rui Cena', destination: 'RUI-TESTE' },
  { id: 'noa', name: 'Noa Alves', destination: 'NOA-TESTE' },
  { id: 'teo', name: 'Teo Lima' },
  { id: 'seller-ana', name: 'Ana Torres' },
  { id: 'seller-bruno', name: 'Bruno Lima' },
  { id: 'seller-admin', name: 'Marina Costa' },
  { id: 'seller-dupla', name: 'Nina Prado' },
];

export const productionModes = { unassigned: 'A definir', external: 'Produção externa', none: 'Não aplicável' };
export const supervisors = (role, state = null) => {
  if (state?.people) {
    const ctx = resolveActor(state, role);
    return ctx.active && (ctx.isNineAdmin || (ctx.isManager && !ctx.isExternalCtx));
  }
  const key = actorHandle(role);
  return isAdmin(key) || key === 'manager';
};
export const financeAccess = (role, state = null) => {
  if (state?.people) return canAccessFinanceArea(state, role);
  const key = actorHandle(role);
  return isAdmin(key) || Boolean(ROLES[key]?.finance);
};
export const productionAccess = (role, state = null) => {
  if (state?.people) return canAccessProductionArea(state, role);
  const key = actorHandle(role);
  return supervisors(key) || Boolean(ROLES[key]?.producer || ROLES[key]?.artist);
};
export const productionName = (assignment, state = null, show = null) => {
  if (assignment === 'external' && state && show) {
    const tId = showProductionTeamId(state, show);
    if (tId && tId !== NINE_TEAM_ID) return 'Produção · ' + teamName(state, tId);
  }
  return productionModes[assignment ?? 'unassigned'] ?? ROLES[assignment]?.name ?? assignment;
};
export const internal = show => Boolean(ROLES[show.productionAssignment]?.producer);
export const externalProduction = show => ['external', 'none'].includes(show.productionAssignment);
const confirmed = show => Boolean(show.confirmedWith);
const openShow = show => ['confirmed', 'historical'].includes(status(show));
const text = value => String(value ?? '').trim();
const normText = value => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
const stamp = by => ({ by: actorHandle(by) || by, at: new Date().toISOString() });
const fail = (message, field) => { throw Object.assign(new Error(message), { field }); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sum = values => values.reduce((total, value) => total + BigInt(value ?? 0), 0n);

export function canOpenProduction(role, show, state = null) {
  if (state?.people) return canOpenShowProduction(state, role, show);
  const key = actorHandle(role);
  return Boolean(show) && (supervisors(key) || (confirmed(show) && internal(show) &&
    (show.productionAssignment === key || ROLES[key]?.artist === show.artist)));
}

export const canOpenFinance = (role, show, state = null) => {
  if (state?.people) return canOpenShowFinance(state, role, show);
  return financeAccess(role) && Boolean(show && confirmed(show));
};
export const canEditFinance = (role, show, state = null) => {
  if (state?.people) return canEditShowFinance(state, role, show);
  return canOpenFinance(role, show) && status(show) !== 'canceled' && (!show.closures?.length || Boolean(show.financialReview));
};
export const productionList = (state, role) => {
  const ctx = state?.people ? resolveActor(state, role) : null;
  return allShows(state).filter(show =>
    canOpenProduction(role, show, state) &&
    (confirmed(show) || internal(show) || supervisors(role, state) || Boolean(ctx?.isExternalCtx && ctx.isManager)));
};
export const financeList = (state, role) => allShows(state).filter(show => canOpenFinance(role, show, state));

export const sampleProof = { name: 'recibo-uber-sintetico.txt', data: 'data:text/plain;base64,UmVjaWJvIGZpY3TDrWNpbyBkbyBsYWJvcmF0w7NyaW8u' };

const empty = { entries: [], receipts: [], resources: [], history: [], delivery: null };
export const productionRecord = (state, id) => state.production?.[id] ?? empty;
export const deliveryForTeam = (record, teamId = NINE_TEAM_ID) =>
  !teamId || teamId === NINE_TEAM_ID ? (record?.delivery ?? null) : (record?.teamDeliveries?.[teamId] ?? null);

function write(state, id, changes) {
  state.production ??= {};
  state.production[id] = { ...productionRecord(state, id), ...changes };
}

export function assignProduction(state, id, role, assignment, productionTeamId = null) {
  const show = findShow(state, id)?.show;
  const ctx = state?.people ? resolveActor(state, role) : null;
  const canSupervise = supervisors(role, state) || Boolean(ctx?.active && ctx.isExternalCtx && ctx.isManager && showProductionTeamId(state, show) === ctx.ctx);
  if (!show || !canSupervise) fail('Alteração de responsabilidade fora do seu escopo.');
  if (!Object.hasOwn(productionModes, assignment) && !ROLES[assignment]?.producer) fail('Selecione uma responsabilidade válida.');
  if (ctx?.isExternalCtx && !ctx.isNineAdmin && assignment !== 'external' && assignment !== 'none') {
    fail('Mudança para outra organização exige ADMIN Nine.');
  }
  const nextTeamId = assignment === 'external'
    ? (productionTeamId || show.productionTeamId || (ctx?.isExternalCtx ? ctx.ctx : null))
    : ROLES[assignment]?.producer
      ? NINE_TEAM_ID
      : null;
  if (assignment === (show.productionAssignment ?? 'unassigned') && (nextTeamId ?? null) === (show.productionTeamId ?? null)) return;
  show.history.push({ ...stamp(role), label: 'Responsabilidade de Produção alterada',
    detail: productionName(show.productionAssignment, state, show) + ' → ' + productionName(assignment, state, { ...show, productionAssignment: assignment, productionTeamId: nextTeamId }) });
  show.productionAssignment = assignment;
  show.productionTeamId = nextTeamId;
}

export function canEditProduction(state, show, role) {
  if (!show || !confirmed(show) || !openShow(show)) return false;
  if (state?.people) {
    const ctx = resolveActor(state, role);
    const rec = productionRecord(state, show.id);
    const deliv = deliveryForTeam(rec, ctx.ctx || NINE_TEAM_ID);
    return canEditShowProduction(state, role, show, { delivery: deliv });
  }
  const key = actorHandle(role);
  return isAdmin(key) || (internal(show) && show.productionAssignment === key && !productionRecord(state, show.id).delivery);
}

export const canDeliverProduction = (state, show, role) => {
  if (!canEditProduction(state, show, role)) return false;
  if (state?.people) {
    const ctx = resolveActor(state, role);
    const teamId = ctx.ctx || NINE_TEAM_ID;
    const prodTeam = showProductionTeamId(state, show);
    if (teamId === NINE_TEAM_ID) return internal(show) && !productionRecord(state, show.id).delivery;
    return prodTeam === teamId && !deliveryForTeam(productionRecord(state, show.id), teamId);
  }
  return internal(show) && !productionRecord(state, show.id).delivery;
};

export const canEditCosts = (state, show, role, area) => {
  if (area === 'financeiro') return canEditFinance(role, show, state);
  if (area !== 'producao' || !canEditProduction(state, show, role)) return false;
  const ctx = state?.people ? resolveActor(state, role) : null;
  const teamId = ctx?.ctx || NINE_TEAM_ID;
  const closures = teamId === NINE_TEAM_ID ? show.closures : show.teamClosures?.[teamId];
  const review = teamId === NINE_TEAM_ID ? show.financialReview : show.teamFinancialReviews?.[teamId];
  return !closures?.length || Boolean(review);
};

export function person(state, id) {
  if (id === 'nine-organization') return { id, name: 'Nine Shows', ...state.productionPeople?.[id] };
  const original = state.receivers?.[id] ?? demoPeople.find(item => item.id === id);
  return original && { ...original, ...state.productionPeople?.[id] };
}

export function peopleCatalog(state) {
  const baseIds = state.excludeDemoPeople ? [] : demoPeople.map(item => item.id);
  const ids = [...new Set([...baseIds, ...Object.keys(state.receivers ?? {}), 'nine-organization'])];
  return ids.map(id => person(state, id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function canonicalCreditor(state, deal, kind) {
  if (kind === 'fee') return 'nine-organization';
  if (kind !== 'commission') return null;
  const owner = deal?.owner;
  if (!owner) return null;
  const mapped = Object.hasOwn(state.roleBeneficiaries ?? {}, owner)
    ? state.roleBeneficiaries[owner]
    : ROLES[owner]?.beneficiaryId;
  return mapped && person(state, mapped) ? mapped : null;
}

export function peopleFor(state, id, role, area) {
  const show = findShow(state, id)?.show;
  if (!canEditCosts(state, show, role, area)) return [];
  return peopleCatalog(state);
}

export function searchPeople(state, query, { includeNine = false } = {}) {
  const n = normText(query);
  if (!n) return { exact: [], matches: [], ordered: [] };
  const pool = peopleCatalog(state).filter(p => includeNine || p.id !== 'nine-organization');
  const exact = pool.filter(p => normText(p.name) === n);
  const fragments = n.split(/\s+/).filter(Boolean);
  const matches = pool.filter(p => {
    const words = normText(p.name).split(/\s+/);
    return fragments.every(fragment => words.some(word => word.startsWith(fragment))) || normText(p.name).startsWith(n);
  }).sort((a, b) => Number(normText(b.name).startsWith(n)) - Number(normText(a.name).startsWith(n)))
    .slice(0, 6);
  const ordered = [...new Map([...exact, ...matches].map(p => [p.id, p])).values()];
  return { exact, matches, ordered };
}

export function registerPerson(state, id, role, area, input) {
  requireEditor(state, id, role, area);
  if (input.personId) {
    saveDestination(state, id, role, area, input.personId, input.destination, input.destinationType);
    return person(state, input.personId);
  }
  const name = text(input.name);
  if (!name) fail('Informe o nome da pessoa ou empresa.');
  if (isNine(name)) fail('Selecione Nine Shows no cadastro existente.');
  const entry = { id: identifier(input), name, ...readDestination(input.destination, input.destinationType), ...stamp(role) };
  state.receivers ??= {};
  if (state.receivers[entry.id]) return person(state, entry.id);
  state.receivers[entry.id] = entry;
  return entry;
}

const nameKey = value => text(value).toLocaleLowerCase('pt-BR');
const isNine = value => nameKey(value) === 'nine shows';

function readDestination(value, type) {
  const destination = text(value);
  if (!destination) return { destination: '', destinationType: '' };
  if (!['pix', 'other'].includes(type)) fail('Indique Pix ou outro meio de recebimento.');
  return { destination, destinationType: type };
}

export const activeEntries = (record, teamId = null) =>
  (record?.entries ?? []).filter(item => {
    if (item.removed) return false;
    if (!teamId) return true;
    const ownerTeam = item.teamId || NINE_TEAM_ID;
    return ownerTeam === teamId;
  });
export const activePayments = entry => entry.payments.filter(payment => !payment.voided);
export const externalDue = entry => !['nine', 'other'].includes(entry.funding) && entry.classifications?.at(-1)?.category !== 'external';
export const paid = entry => sum(activePayments(entry).map(payment => payment.amount));
const settled = entry => sum(activePayments(entry).filter(payment => !payment.divergence).map(payment => payment.amount));
export const balance = entry => entry.amount == null || !externalDue(entry) ? null : BigInt(entry.amount) - settled(entry);
export function receiver(state, entry) {
  const linked = entry.receiverId
    ? person(state, entry.receiverId)
    : (!entry.recipient && entry.personId ? person(state, entry.personId) : null);
  if (linked) {
    if (entry.destinationOverride || text(entry.destination)) {
      const dest = text(entry.destination);
      return { ...linked, destination: dest, destinationType: dest ? (text(entry.destinationType) || 'pix') : '' };
    }
    return linked;
  }
  if (entry.recipient) {
    const dest = text(entry.destination);
    return { name: entry.recipient, destination: dest, destinationType: dest ? (text(entry.destinationType) || 'pix') : '' };
  }
  return person(state, entry.personId);
}
export function entryPaymentDetails(state, entry) {
  const linkedId = entry.receiverId || (!entry.recipient ? entry.personId : '');
  const linked = linkedId ? person(state, linkedId) : null;
  const recipientName = linked?.name || text(entry.recipient) || '';
  const hasEntryOverride = Boolean(entry.destinationOverride || text(entry.destination));
  const recordedDest = hasEntryOverride
    ? text(entry.destination)
    : text(entry.receiverAtEntry?.destination ?? linked?.destination ?? '');
  const recordedType = hasEntryOverride
    ? (recordedDest ? (text(entry.destinationType) || 'pix') : '')
    : (recordedDest ? (text(entry.receiverAtEntry?.destinationType ?? linked?.destinationType) || 'pix') : '');
  const currentDest = linked && linked.name === recipientName ? text(linked.destination) : recordedDest;
  const currentType = linked && linked.name === recipientName
    ? (currentDest ? (text(linked.destinationType) || 'pix') : '')
    : recordedType;
  const divergent = Boolean(
    linked && linked.name === recipientName &&
    (recordedDest !== currentDest || (recordedDest && currentDest && recordedType !== currentType)),
  );
  const version = JSON.stringify([recordedDest, recordedType, currentDest, currentType]);
  return {
    linked,
    recipientName,
    recorded: { destination: recordedDest, destinationType: recordedType },
    current: { destination: currentDest, destinationType: currentType },
    divergent,
    version,
  };
}
function recordedReceiver(state, entry) {
  const payee = receiver(state, entry);
  return payee ? { name: payee.name, destination: text(payee.destination), destinationType: text(payee.destinationType) } : null;
}
export const knownPreviouslyPaid = entry => !externalDue(entry) && entry.classifications?.at(-1)?.category !== 'external' ? entry.amount : null;
export const paymentDivergence = entry => activePayments(entry).some(payment => payment.divergence) || balance(entry) < 0n;

export function totals(record, teamId = null) {
  const entries = activeEntries(record, teamId).filter(e => e.classifications?.at(-1)?.category !== 'external');
  const team = sum(entries.filter(item => item.kind === 'team').map(item => item.amount));
  const expenses = sum(entries.filter(item => item.kind === 'expense').map(item => item.amount));
  return {
    team, expenses, cost: team + expenses, paid: sum(entries.map(paid)),
    previouslyPaid: sum(entries.map(knownPreviouslyPaid)),
    due: sum(entries.filter(item => item.receiverId || item.recipient || item.personId).map(balance).filter(value => value > 0n)),
    unknown: entries.filter(item => item.amount == null).length,
    pending: entries.filter(item => externalDue(item) && (!item.receiverId && !item.recipient && !item.personId || item.amount == null || paymentDivergence(item))).length,
  };
}

function requireFinance(state, id, role) {
  if (!canEditFinance(role, findShow(state, id)?.show, state)) fail('Show fora do seu escopo financeiro de edição.');
}

function requireEditor(state, id, role, area) {
  const show = findShow(state, id)?.show;
  if (!canEditCosts(state, show, role, area)) {
    fail('A edição está fora do seu escopo ou a prestação já foi entregue.');
  }
  return show;
}

const identifier = input => text(input.requestId) || uid();
const withHistory = (history, role, label, detail = '') => [...history, { ...stamp(role), label, detail }];
export const entryName = (state, entry) => entry.kind === 'team'
  ? person(state, entry.personId)?.name ?? entry.recipient : entry.description;

export function saveEntry(state, id, role, area, input) {
  const show = requireEditor(state, id, role, area);
  const ctx = state?.people ? resolveActor(state, role) : null;
  const entryTeamId = ctx?.ctx || NINE_TEAM_ID;
  const isOwnExternalTeam = Boolean(entryTeamId !== NINE_TEAM_ID);
  const record = productionRecord(state, id);
  const old = input.id ? activeEntries(record, isOwnExternalTeam ? entryTeamId : null).find(item => item.id === input.id) : undefined;
  if (input.id && !old) fail('Lançamento indisponível.');
  const entryId = old?.id ?? identifier(input);
  if (!old && record.entries.some(item => item.id === entryId)) return;
  if (!old && !isOwnExternalTeam && (externalProduction(show) || ['external', 'none'].includes(show.financeScope)) && input.nineCost !== true) {
    fail('Confirme a responsabilidade da Nine por este custo específico.');
  }
  const kind = old?.kind ?? input.kind;
  if (!['team', 'expense'].includes(kind)) fail('Escolha o tipo de lançamento.');
  let personId = text(input.personId);
  if (personId && !person(state, personId)) fail('Escolha um profissional do cadastro de teste.');
  if (kind === 'team' && personId === 'nine-organization') fail('Selecione a pessoa que participou da equipe.');

  const description = text(input.description);
  if (kind === 'expense' && !description) fail('Descreva a despesa.');
  const amount = cents(input.amount);
  const note = text(input.note);
  const funding = old?.funding ?? 'due';
  const proof = input.clearProof ? '' : input.proof || old?.proof || '';

  const otherExplicit = input.otherReceiver === true;
  const otherUnchecked = input.otherReceiver === false;
  const personQuery = text(input.personIdQuery);
  const previousName = kind === 'team' && !old?.personId && personId ? '' : old?.recipient ?? '';

  let pendingNewPerson = null;
  if (kind === 'team' && !personId) {
    if (personQuery && (input.createPerson === true || input.confirmNewPerson === true)) {
      if (personQuery.length > 100) fail('O nome deve ter até 100 caracteres.');
      if (isNine(personQuery)) fail('Selecione a pessoa que participou da equipe.');
      const found = searchPeople(state, personQuery, { includeNine: false });
      if (found.ordered.length && input.confirmNewPerson !== true) {
        fail('Selecione o cadastro encontrado, complete o nome ou indique que deseja usar o nome digitado como novo.');
      }
      pendingNewPerson = { id: uid(), name: personQuery, ...stamp(role) };
    } else if (personQuery && personQuery !== previousName) {
      fail('Selecione o nome encontrado ou cadastre a pessoa antes de salvar.');
    }
  }

  if (kind === 'team' && !personId && !pendingNewPerson && !previousName) fail('Informe o profissional.');

  let receiverId = otherUnchecked ? '' : text(input.receiverId);
  if (receiverId && !person(state, receiverId)) fail('Selecione quem deve receber.');
  const receiverQuery = input.receiverIdQuery == null ? null : text(input.receiverIdQuery);
  if (kind === 'expense' && receiverId && receiverQuery && person(state, receiverId)?.name !== receiverQuery) {
    receiverId = '';
  }
  let recipient = '';
  if (kind === 'team') {
    if (otherExplicit) {
      recipient = receiverId ? '' : (receiverQuery ?? '');
    } else if (otherUnchecked) {
      recipient = '';
    } else if (receiverId) {
      recipient = '';
    } else {
      recipient = receiverQuery == null || !personId ? previousName : receiverQuery;
    }
  } else {
    recipient = receiverId ? '' : (receiverQuery == null ? previousName : receiverQuery);
  }

  const destProvided = Object.hasOwn(input, 'costDestination');
  const rawDest = destProvided ? input.costDestination : (receiverId || (kind === 'team' && !recipient) ? old?.destination : old?.destination);
  const rawDestType = Object.hasOwn(input, 'costDestinationType') ? input.costDestinationType : (old?.destinationType || 'pix');
  const destDetails = destProvided
    ? readDestination(input.costDestination, rawDestType)
    : (receiverId || (kind === 'team' && !recipient && !old?.destinationOverride)
      ? { destination: '', destinationType: '' }
      : readDestination(rawDest, rawDestType));

  if (kind === 'team' && otherExplicit && destDetails.destination && !receiverId && !recipient) {
    fail('Identifique quem recebe este Pix.');
  }

  let pendingNewReceiver = null;
  if (kind === 'expense' && input.saveReceiver === true && !receiverId && recipient) {
    if (isNine(recipient)) fail('Selecione Nine Shows no cadastro existente.');
    if (recipient.length > 100) fail('O nome deve ter até 100 caracteres.');
    pendingNewReceiver = { id: uid(), name: recipient, ...destDetails, ...stamp(role) };
  }

  if (pendingNewPerson) {
    Object.assign(pendingNewPerson, otherExplicit ? { destination: '', destinationType: '' } : destDetails);
  }

  const linkedTargetId = receiverId || (kind === 'team' && !otherExplicit && !recipient ? personId : '');
  const linkedTarget = linkedTargetId ? person(state, linkedTargetId) : null;
  let pendingPixUpdate = null;
  let destinationData = { destination: '', destinationType: '' };
  let destinationOverride = false;

  if (pendingNewPerson && !otherExplicit) {
    destinationData = { destination: '', destinationType: '' };
  } else if (pendingNewReceiver) {
    destinationData = { destination: '', destinationType: '' };
  } else if (linkedTarget) {
    if (destProvided) {
      const sameAsCatalog = text(linkedTarget.destination) === destDetails.destination &&
        (!destDetails.destination || (text(linkedTarget.destinationType) || 'pix') === destDetails.destinationType);
      if (input.updatePix === true && linkedTargetId !== 'nine-organization' && !sameAsCatalog) {
        pendingPixUpdate = { personId: linkedTargetId, ...destDetails };
      } else if (!sameAsCatalog) {
        destinationData = destDetails;
        destinationOverride = true;
      }
    } else if (old && old.destinationOverride && (linkedTargetId === (old.receiverId || old.personId))) {
      destinationData = { destination: text(old.destination), destinationType: text(old.destinationType) };
      destinationOverride = true;
    }
  } else {
    destinationData = destDetails;
  }

  if (old?.shared && (kind !== 'expense' || amount !== old.amount)) {
    fail('Este custo tem divisão histórica. Preserve o valor para conciliação.');
  }
  // H07: despesas ordinárias não recebem categoria especulativa nem permitem novo lançamento de custo de terceiro pago pelo contratante.
  const category = input.costCategory ? input.costCategory : null;
  if (category === 'external' && old?.classifications?.at(-1)?.category !== 'external') {
    fail('Custos pagos diretamente pelo contratante não devem ser lançados como despesa da equipe.');
  }
  if (area !== 'financeiro' && category === 'external') fail('Finalidade financeira fora do escopo da Produção.');
  if (category && !['own', 'logistics', 'unknown', 'external'].includes(category)) fail('Finalidade inválida.');
  if (category === 'external' && (old && activePayments(old).length || ['nine', 'refund'].includes(funding))) {
    fail('Confira o pagamento registrado antes de alterar a finalidade.');
  }

  const resolvedPersonId = pendingNewPerson ? pendingNewPerson.id : personId;
  const resolvedReceiverId = pendingNewReceiver ? pendingNewReceiver.id : receiverId;
  const resolvedRecipient = pendingNewReceiver ? '' : recipient;
  const nextPayeeName = pendingNewReceiver
    ? pendingNewReceiver.name
    : resolvedReceiverId
      ? person(state, resolvedReceiverId)?.name
      : resolvedRecipient || (pendingNewPerson ? pendingNewPerson.name : person(state, resolvedPersonId)?.name);
  if (old && (activePayments(old).length || !externalDue(old)) &&
    (nextPayeeName !== receiver(state, old)?.name || resolvedPersonId !== text(old.personId) || resolvedReceiverId !== text(old.receiverId))) {
    fail('Há pagamento registrado. Confira o pagamento no Financeiro antes de mudar quem recebe.');
  }

  const fields = {
    kind, personId: resolvedPersonId, receiverId: resolvedReceiverId, recipient: resolvedRecipient,
    ...destinationData, ...(destinationOverride ? { destinationOverride: true } : {}),
    description, amount, funding, note, proof,
  };
  const reclassified = Boolean(category && category !== old?.classifications?.at(-1)?.category);
  const unchanged = !reclassified && !pendingNewPerson && !pendingNewReceiver && !pendingPixUpdate && old &&
    ['kind', 'personId', 'receiverId', 'recipient', 'destination', 'destinationType', 'description', 'amount', 'funding', 'note', 'proof'].every(key => same(fields[key], old[key])) &&
    Boolean(old.destinationOverride) === destinationOverride;
  if (unchanged) return;

  // Commit phase: only after every validation succeeds (zero orphan registrations).
  let history = record.history;
  if (pendingNewPerson) {
    state.receivers ??= {};
    state.receivers[pendingNewPerson.id] = pendingNewPerson;
    history = withHistory(history, role, 'Profissional cadastrado no lançamento', pendingNewPerson.name);
  }
  if (pendingNewReceiver) {
    state.receivers ??= {};
    state.receivers[pendingNewReceiver.id] = pendingNewReceiver;
    history = withHistory(history, role, 'Destinatário cadastrado no lançamento', pendingNewReceiver.name);
  }
  if (pendingPixUpdate) {
    const current = person(state, pendingPixUpdate.personId);
    state.productionPeople ??= {};
    state.productionPeople[pendingPixUpdate.personId] = {
      destination: pendingPixUpdate.destination,
      destinationType: pendingPixUpdate.destinationType,
      ...stamp(role),
      previous: { destination: current.destination, destinationType: current.destinationType, at: current.at, by: current.by },
    };
    history = withHistory(history, role, 'Dados de recebimento atualizados', current.name);
  }

  const cleanOld = old ? { ...old } : null;
  if (cleanOld && !destinationOverride) delete cleanOld.destinationOverride;
  const entry = {
    ...cleanOld, ...fields,
    ...(old?.teamId ? { teamId: old.teamId } : isOwnExternalTeam ? { teamId: entryTeamId } : {}),
    receiverAtEntry: recordedReceiver(state, fields),
    id: entryId,
    payments: old?.payments ?? [],
    origin: old?.origin ?? { ...stamp(role), area, ...(input.nineCost ? { nineCost: true } : {}), ...(isOwnExternalTeam ? { teamId: entryTeamId } : {}) },
    revisions: old ? [...old.revisions, {
      ...stamp(role), area,
      previous: {
        ...Object.fromEntries(['kind', 'personId', 'receiverId', 'recipient', 'destination', 'destinationType', 'description', 'amount', 'funding', 'note', 'proof'].map(key => [key, old[key]])),
        receiverAtEntry: old.receiverAtEntry,
      },
    }] : [],
  };
  if (reclassified) {
    entry.classifications = [...(old?.classifications ?? []), { category, ...stamp(role), reason: 'Finalidade informada no lançamento' }];
  }
  const teamDeliv = deliveryForTeam(record, entryTeamId);
  const label = (isAdmin(role) || area === 'financeiro') && teamDeliv
    ? (old ? 'Custo corrigido após a entrega' : 'Complemento após a entrega')
    : (old ? 'Custo corrigido' : 'Custo registrado');
  write(state, id, {
    entries: old ? record.entries.map(item => item === old ? entry : item) : [...record.entries, entry],
    history: withHistory(history, role, label, entryName(state, entry)),
  });
}

export function removeEntry(state, id, role, area, entryId, note) {
  requireEditor(state, id, role, area);
  const ctx = state?.people ? resolveActor(state, role) : null;
  const entryTeamId = ctx?.ctx || NINE_TEAM_ID;
  const record = productionRecord(state, id);
  const entry = activeEntries(record, entryTeamId !== NINE_TEAM_ID ? entryTeamId : null).find(item => item.id === entryId);
  if (!entry || activePayments(entry).length || !externalDue(entry) || entry.funding === 'refund' || entry.shared) {
    fail('Há um fato de pagamento informado ou o custo já foi retirado. Use a correção contextual.');
  }
  if (!text(note)) fail('Informe o motivo da retirada da apuração.');
  const label = isAdmin(role) && deliveryForTeam(record, entryTeamId) ? 'Custo retirado após a entrega' : 'Custo retirado da apuração';
  write(state, id, {
    entries: record.entries.map(item => item === entry ? { ...item, removed: { ...stamp(role), note: text(note) } } : item),
    history: withHistory(record.history, role, label, entryName(state, entry) + ' · ' + text(note)),
  });
}

export function deliver(state, id, role) {
  const show = findShow(state, id)?.show;
  const ctx = state?.people ? resolveActor(state, role) : null;
  const teamId = ctx?.ctx || NINE_TEAM_ID;
  const record = productionRecord(state, id);
  const existingDelivery = deliveryForTeam(record, teamId);
  if (existingDelivery && (show?.productionAssignment === actorHandle(role) || isAdmin(role) || ctx?.isManager)) return;
  if (!canDeliverProduction(state, show, role)) {
    fail(
      teamId === NINE_TEAM_ID
        ? 'A entrega exige Produção interna atribuída, Show confirmado e perfil habilitado.'
        : 'A entrega exige Produção atribuída à equipe, Show confirmado e perfil habilitado.',
    );
  }
  const scopedEntries = activeEntries(record, teamId !== NINE_TEAM_ID ? teamId : NINE_TEAM_ID);
  const total = totals(record, teamId !== NINE_TEAM_ID ? teamId : NINE_TEAM_ID);
  const payload = { ...stamp(role), cost: String(total.cost), unknown: total.unknown,
    entries: structuredClone(scopedEntries.map(({ payments, ...entry }) => ({ ...entry, nameAtDelivery: entryName(state, entry), receiverAtDelivery: receiver(state, entry)?.name }))) };
  if (teamId === NINE_TEAM_ID) {
    write(state, id, {
      delivery: payload,
      history: withHistory(record.history, role, 'Prestação entregue ao Financeiro'),
    });
  } else {
    write(state, id, {
      teamDeliveries: { ...(record.teamDeliveries ?? {}), [teamId]: payload },
      history: withHistory(record.history, role, 'Prestação entregue ao Financeiro da equipe'),
    });
  }
}

export function priorShows(state, show, role) {
  return productionList(state, role).filter(source =>
    source.id !== show.id && source.artist === show.artist && source.date && show.date &&
    (effectiveDate(source) < effectiveDate(show) ||
      (effectiveDate(source) === effectiveDate(show) && source.time && show.time && source.time < show.time)) &&
    activeEntries(productionRecord(state, source.id)).some(item => item.kind === 'team'));
}

export function importTeam(state, id, role, input) {
  const show = requireEditor(state, id, role, 'producao');
  if (externalProduction(show)) fail('Registre individualmente o custo de responsabilidade da Nine.');
  if (!priorShows(state, show, role).some(source => source.id === input.source)) fail('Equipe anterior indisponível neste escopo.');
  const entryIds = new Set(input.entries);
  if (!entryIds.size) fail('Selecione pelo menos uma pessoa.');
  const selected = activeEntries(productionRecord(state, input.source)).filter(item => entryIds.has(item.id) && item.kind === 'team');
  if (selected.length !== entryIds.size) fail('Seleção de equipe indisponível.');
  const record = productionRecord(state, id);
  const occupied = new Set(activeEntries(record).filter(item => item.kind === 'team').map(item => item.personId || item.recipient));
  const additions = selected.filter(item => !occupied.has(item.personId || item.recipient)).map(item => {
    const entry = {
      id: uid(), kind: 'team', personId: item.personId, recipient: item.personId ? '' : item.recipient, description: item.description,
      amount: input.copyAmounts ? item.amount : null, funding: 'due', note: '', proof: '', payments: [],
      origin: { ...stamp(role), area: 'producao', fromShow: input.source, fromEntry: item.id }, revisions: [],
    };
    return { ...entry, receiverAtEntry: recordedReceiver(state, entry) };
  });
  if (!additions.length) fail('As pessoas selecionadas já estão nesta equipe.');
  const label = isAdmin(role) && record.delivery ? 'Equipe complementada após a entrega' : 'Pessoas reaproveitadas da equipe anterior';
  write(state, id, { entries: [...record.entries, ...additions], history: withHistory(record.history, role, label) });
}

export function saveDestination(state, id, role, area, personId, value, type = 'pix') {
  requireEditor(state, id, role, area);
  const current = person(state, personId);
  if (!current || personId === 'nine-organization') fail('Destinatário indisponível para edição.');
  const details = readDestination(value, type);
  if (text(current.destination) === details.destination && text(current.destinationType) === details.destinationType) return;
  state.productionPeople ??= {};
  state.productionPeople[personId] = { ...details, ...stamp(role),
    previous: { destination: current.destination, destinationType: current.destinationType, at: current.at, by: current.by } };
  const record = productionRecord(state, id);
  write(state, id, { history: withHistory(record.history, role, 'Dados de recebimento atualizados', current.name) });
}

function paymentEntry(state, id, role, entryId) {
  requireFinance(state, id, role);
  const ctx = state?.people ? resolveActor(state, role) : null;
  const teamId = ctx?.ctx || NINE_TEAM_ID;
  const record = productionRecord(state, id);
  const entry = activeEntries(record, teamId !== NINE_TEAM_ID ? teamId : null).find(item => item.id === entryId);
  if (!entry || !externalDue(entry)) fail('Selecione um custo com pagamento ou reembolso a registrar.');
  return { record, entry };
}

function writePayments(state, id, record, entry, payments, role, label, detail) {
  write(state, id, {
    entries: record.entries.map(item => item === entry ? { ...entry, payments } : item),
    history: withHistory(record.history, role, label, detail),
  });
}

export function savePayment(state, id, role, input) {
  const { record, entry } = paymentEntry(state, id, role, input.entryId);
  const prior = input.paymentId ? activePayments(entry).find(item => item.id === input.paymentId) : null;
  if (input.paymentId && !prior) fail('Pagamento indisponível.');
  const paymentId = prior?.id ?? identifier(input);
  if (!prior && entry.payments.some(item => item.id === paymentId)) return;
  const amount = cents(input.amount);
  if (!(amount > 0)) fail('Informe um valor pago maior que zero.', 'amount');
  if (input.partial && !(BigInt(amount) < balance(entry))) fail('Para pagamento parcial, informe um valor menor que o saldo.', 'amount');
  if (!isDate(input.date)) fail('Informe a data em que o pagamento ocorreu.', 'date');
  if (prior && !text(input.note)) fail('Informe o motivo da correção do registro.');
  const expected = receiver(state, entry);
  const recipient = text(input.recipient) || prior?.recipient || expected?.name;
  const already = prior ? prior.already : input.already === true;
  if (!recipient || isNine(recipient)) fail('Identifique quem recebeu efetivamente. A Nine não paga a si mesma.');
  if (!prior && isNine(expected?.name) && !already) fail('Para um custo bancado pela Nine, registre apenas o pagamento já realizado ao destinatário externo.');
  const divergence = Boolean(expected && !isNine(expected.name) && nameKey(recipient) !== nameKey(expected.name));
  const payDetails = entryPaymentDetails(state, entry);
  let destination = input.destination == null ? prior?.destination ?? '' : text(input.destination);
  let destinationType = text(input.destinationType ?? prior?.destinationType);
  if (!prior && payDetails.divergent) {
    const choice = text(input.destinationChoice);
    if (!['recorded', 'current', 'other'].includes(choice)) {
      fail('Selecione ou informe o destino efetivo utilizado no pagamento.', 'destination');
    }
    if (!input.destinationVersion || input.destinationVersion !== payDetails.version) {
      fail('Os dados de recebimento mudaram. Recarregue e confira o destino efetivo antes de registrar.', 'destination');
    }
    if (choice === 'recorded' || choice === 'current') {
      const picked = payDetails[choice];
      if (input.destination != null && text(input.destination) !== picked.destination) {
        fail('O destino informado não corresponde à opção selecionada. Escolha "Outro destino efetivo" se pagou em outro dado.', 'destination');
      }
      if (picked.destination && input.destinationType != null && text(input.destinationType) && text(input.destinationType) !== picked.destinationType) {
        fail('O meio informado não corresponde à opção selecionada. Escolha "Outro destino efetivo" se pagou por outro meio.', 'destination');
      }
      destination = picked.destination;
      destinationType = picked.destination ? picked.destinationType : '';
    } else {
      destination = input.destination == null ? '' : text(input.destination);
      destinationType = destination ? (destinationType || 'other') : '';
    }
  }
  const payment = { id: paymentId, amount, date: input.date, recipient, destination,
    destinationType,
    already, divergence, ...stamp(role), note: text(input.note), previous: prior || null };
  const payments = prior ? entry.payments.map(item => item === prior ? payment : item) : [...entry.payments, payment];
  writePayments(state, id, record, entry, payments, role,
    prior ? 'Registro de pagamento corrigido' : divergence ? 'Pagamento registrado com divergência' : 'Pagamento registrado', recipient);
}

export function undoPayment(state, id, role, input) {
  const { record, entry } = paymentEntry(state, id, role, input.entryId);
  const payment = activePayments(entry).find(item => item.id === input.paymentId);
  if (!payment || payment.divergence) fail('Preserve pagamentos ocorridos com divergência para conciliação.');
  if (!input.onlyWrongRecord || !text(input.note)) fail('Confirme que o pagamento anotado neste item não ocorreu e informe o motivo.');
  const payments = entry.payments.map(item => item === payment
    ? { ...item, voided: { ...stamp(role), note: text(input.note) } } : item);
  writePayments(state, id, record, entry, payments, role, 'Anotação de pagamento desfeita', payment.recipient + ' · ' + text(input.note));
}

export function directPaymentQuote(state, entry) {
  const profile = receiver(state, entry);
  const remaining = balance(entry);
  if (!profile?.name || isNine(profile.name) || !profile.destination || remaining == null || remaining <= 0n || paymentDivergence(entry)) return null;
  if (entryPaymentDetails(state, entry).divergent) return null;
  return { amount: String(remaining), recipient: profile.name, destination: profile.destination,
    destinationType: profile.destinationType || 'pix' };
}

export function markPaid(state, id, role, input) {
  const { entry } = paymentEntry(state, id, role, input.entryId);
  if (input.requestId && entry.payments.some(item => item.id === input.requestId)) return;
  const quote = directPaymentQuote(state, entry);
  if (!quote || JSON.stringify(quote) !== input.quote) fail('Confira o saldo, o destinatário e o destino atual antes de registrar.');
  savePayment(state, id, role, { ...input, ...quote, amount: amountInput(quote.amount) });
}

export function legacyShared(state, id) {
  return Object.entries(state.production ?? {}).flatMap(([origin, record]) =>
    record.entries.filter(entry => entry.shared && (origin === id || entry.shared.target === id))
      .map(entry => ({ origin, entry })));
}
