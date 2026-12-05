import { ROLES, allShows, amountInput, cents, effectiveDate, findShow, isDate, status, uid } from './domain.mjs';

const demoPeople = [
  { id: 'lia', name: 'Lia Nascimento', contact: 'lia@example.test', destination: 'LIA-TESTE' },
  { id: 'ivo', name: 'Ivo Luz', contact: 'ivo@example.test', destination: 'IVO-TESTE' },
  { id: 'bia', name: 'Bia Passo', contact: 'bia@example.test', destination: 'BIA-TESTE' },
  { id: 'rui', name: 'Rui Cena', destination: 'RUI-TESTE' },
  { id: 'noa', name: 'Noa Alves', destination: 'NOA-TESTE' },
  { id: 'teo', name: 'Teo Lima' },
];

export const productionModes = { unassigned: 'A definir', external: 'Produção externa', none: 'Não aplicável' };
export const supervisors = role => role === 'admin' || role === 'manager';
export const financeAccess = role => role === 'admin' || Boolean(ROLES[role]?.finance);
export const productionAccess = role => supervisors(role) || Boolean(ROLES[role]?.producer || ROLES[role]?.artist);
export const productionName = assignment => productionModes[assignment ?? 'unassigned'] ?? ROLES[assignment]?.name;
export const internal = show => Boolean(ROLES[show.productionAssignment]?.producer);
export const externalProduction = show => ['external', 'none'].includes(show.productionAssignment);
const confirmed = show => Boolean(show.confirmedWith);
const openShow = show => ['confirmed', 'historical'].includes(status(show));
const text = value => String(value ?? '').trim();
const stamp = by => ({ by, at: new Date().toISOString() });
const fail = (message, field) => { throw Object.assign(new Error(message), { field }); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sum = values => values.reduce((total, value) => total + BigInt(value ?? 0), 0n);

export function canOpenProduction(role, show) {
  return Boolean(show) && (supervisors(role) || (confirmed(show) && internal(show) &&
    (show.productionAssignment === role || ROLES[role]?.artist === show.artist)));
}

export const canOpenFinance = (role, show) => financeAccess(role) && Boolean(show && confirmed(show));
export const canEditFinance = (role, show) => canOpenFinance(role, show) && status(show) !== 'canceled' && (!show.closures?.length || Boolean(show.financialReview));
export const productionList = (state, role) => allShows(state).filter(show =>
  canOpenProduction(role, show) && (confirmed(show) || internal(show) || supervisors(role)));
export const financeList = (state, role) => allShows(state).filter(show => canOpenFinance(role, show));

export const sampleProof = { name: 'recibo-uber-sintetico.txt', data: 'data:text/plain;base64,UmVjaWJvIGZpY3TDrWNpbyBkbyBsYWJvcmF0w7NyaW8u' };

const empty = { entries: [], receipts: [], resources: [], history: [], delivery: null };
export const productionRecord = (state, id) => state.production?.[id] ?? empty;

function write(state, id, changes) {
  state.production ??= {};
  state.production[id] = { ...productionRecord(state, id), ...changes };
}

export function assignProduction(state, id, role, assignment) {
  const show = findShow(state, id)?.show;
  if (!show || !supervisors(role)) fail('Alteração de responsabilidade fora do seu escopo.');
  if (!Object.hasOwn(productionModes, assignment) && !ROLES[assignment]?.producer) fail('Selecione uma responsabilidade válida.');
  if (assignment === (show.productionAssignment ?? 'unassigned')) return;
  show.history.push({ ...stamp(role), label: 'Responsabilidade de Produção alterada',
    detail: productionName(show.productionAssignment) + ' → ' + productionName(assignment) });
  show.productionAssignment = assignment;
}

export function canEditProduction(state, show, role) {
  if (!show || !confirmed(show) || !openShow(show)) return false;
  return role === 'admin' || (internal(show) && show.productionAssignment === role && !productionRecord(state, show.id).delivery);
}

export const canDeliverProduction = (state, show, role) => canEditProduction(state, show, role) &&
  internal(show) && !productionRecord(state, show.id).delivery;

export const canEditCosts = (state, show, role, area) => area === 'financeiro' ? canEditFinance(role, show) :
  area === 'producao' && canEditProduction(state, show, role) && (!show.closures?.length || Boolean(show.financialReview));

export function person(state, id) {
  if (id === 'nine-organization') return { id, name: 'Nine Shows', ...state.productionPeople?.[id] };
  const original = state.receivers?.[id] ?? demoPeople.find(item => item.id === id);
  return original && { ...original, ...state.productionPeople?.[id] };
}

export function peopleCatalog(state) {
  return [...demoPeople.map(item => item.id), ...Object.keys(state.receivers ?? {}), 'nine-organization']
    .map(id => person(state, id)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function peopleFor(state, id, role, area) {
  const show = findShow(state, id)?.show;
  if (!canEditCosts(state, show, role, area)) return [];
  return peopleCatalog(state);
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

export const activeEntries = record => record.entries.filter(item => !item.removed);
export const activePayments = entry => entry.payments.filter(payment => !payment.voided);
export const externalDue = entry => !['nine', 'other'].includes(entry.funding) && entry.classifications?.at(-1)?.category !== 'external';
export const paid = entry => sum(activePayments(entry).map(payment => payment.amount));
const settled = entry => sum(activePayments(entry).filter(payment => !payment.divergence).map(payment => payment.amount));
export const balance = entry => entry.amount == null || !externalDue(entry) ? null : BigInt(entry.amount) - settled(entry);
export const receiver = (state, entry) => person(state, entry.receiverId) ??
  (entry.recipient ? { name: entry.recipient, destination: entry.destination, destinationType: entry.destinationType } : person(state, entry.personId));
function recordedReceiver(state, entry) {
  const payee = receiver(state, entry);
  return payee ? { name: payee.name, destination: text(payee.destination), destinationType: text(payee.destinationType) } : null;
}
export const knownPreviouslyPaid = entry => !externalDue(entry) && entry.classifications?.at(-1)?.category !== 'external' ? entry.amount : null;
export const paymentDivergence = entry => activePayments(entry).some(payment => payment.divergence) || balance(entry) < 0n;

export function totals(record) {
  const entries = activeEntries(record).filter(e => e.classifications?.at(-1)?.category !== 'external');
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
  if (!canEditFinance(role, findShow(state, id)?.show)) fail('Show fora do seu escopo financeiro de edição.');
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
  const record = productionRecord(state, id);
  const old = input.id ? activeEntries(record).find(item => item.id === input.id) : undefined;
  if (input.id && !old) fail('Lançamento indisponível.');
  const entryId = old?.id ?? identifier(input);
  if (!old && record.entries.some(item => item.id === entryId)) return;
  if (!old && (externalProduction(show) || ['none','external'].includes(show.financeScope)) && input.nineCost !== true) {
    fail('Confirme a responsabilidade da Nine por este custo específico.');
  }
  const kind = old?.kind ?? input.kind;
  if (!['team', 'expense'].includes(kind)) fail('Escolha o tipo de lançamento.');
  const personId = text(input.personId);
  if (personId && !person(state, personId)) fail('Escolha um profissional do cadastro de teste.');
  const receiverId = text(input.receiverId);
  if (receiverId && !person(state, receiverId)) fail('Selecione quem deve receber.');
  if (kind === 'team' && personId === 'nine-organization') fail('Selecione a pessoa que participou da equipe.');
  const previousName = kind === 'team' && !old?.personId && personId ? '' : old?.recipient ?? '';
  const recipient = receiverId ? '' :
    input.receiverIdQuery == null || (kind === 'team' && !personId) ? previousName : text(input.receiverIdQuery);
  const destinationData = receiverId ? { destination: '', destinationType: '' } :
    readDestination(input.costDestination ?? old?.destination, input.costDestinationType ?? old?.destinationType ?? 'pix');
  const description = text(input.description);
  if (!personId && text(input.personIdQuery) && text(input.personIdQuery) !== previousName) {
    fail('Selecione o nome encontrado ou cadastre a pessoa antes de salvar.');
  }
  if (kind === 'team' && !personId && !recipient) fail('Informe o profissional.');
  if (kind === 'expense' && !description) fail('Descreva a despesa.');
  const amount = cents(input.amount);
  const note = text(input.note);
  const funding = old?.funding ?? 'due';
  const proof = input.clearProof ? '' : input.proof || old?.proof || '';
  const fields = { kind, personId, receiverId, recipient, ...destinationData, description, amount, funding, note, proof };
  if (old?.shared && (kind !== 'expense' || amount !== old.amount)) {
    fail('Este custo tem divisão histórica. Preserve o valor para conciliação.');
  }
  const category = input.costCategory ?? (!old && area==='producao' && kind==='expense' ? 'unknown' : null);
  if (area !== 'financeiro' && category === 'external') fail('Finalidade financeira fora do escopo da Produção.');
  if (category && !['own','logistics','unknown','external'].includes(category)) fail('Finalidade inválida.');
  if (category === 'external' && (old && activePayments(old).length || ['nine','refund'].includes(funding)))
    fail('Confira o pagamento registrado antes de alterar a finalidade.');
  const reclassified = category && category !== old?.classifications?.at(-1)?.category;
  if (!reclassified && old && Object.keys(fields).every(key => same(fields[key], old[key]))) return;
  const entry = { ...old, ...fields, receiverAtEntry: recordedReceiver(state, fields), id: entryId, payments: old?.payments ?? [],
    origin: old?.origin ?? { ...stamp(role), area, ...(input.nineCost ? { nineCost: true } : {}) },
    revisions: old ? [...old.revisions, { ...stamp(role), area, previous: {
      ...Object.fromEntries(Object.keys(fields).map(key => [key, old[key]])), receiverAtEntry: old.receiverAtEntry,
    } }] : [],
  };
  if (reclassified) entry.classifications = [...(old?.classifications ?? []), { category, ...stamp(role), reason: 'Finalidade informada no lançamento' }];
  if (old && (activePayments(old).length || !externalDue(old)) &&
    (receiver(state, entry)?.name !== receiver(state, old)?.name || personId !== text(old.personId) || receiverId !== text(old.receiverId))) {
    fail('Há pagamento registrado. Confira o pagamento no Financeiro antes de mudar quem recebe.');
  }
  const label = role === 'admin' && record.delivery
    ? (old ? 'Custo corrigido após a entrega' : 'Complemento após a entrega') : (old ? 'Custo corrigido' : 'Custo registrado');
  write(state, id, {
    entries: old ? record.entries.map(item => item === old ? entry : item) : [...record.entries, entry],
    history: withHistory(record.history, role, label, entryName(state, entry)),
  });
}

export function removeEntry(state, id, role, area, entryId, note) {
  requireEditor(state, id, role, area);
  const record = productionRecord(state, id);
  const entry = activeEntries(record).find(item => item.id === entryId);
  if (!entry || activePayments(entry).length || !externalDue(entry) || entry.funding === 'refund' || entry.shared) {
    fail('Há um fato de pagamento informado ou o custo já foi retirado. Use a correção contextual.');
  }
  if (!text(note)) fail('Informe o motivo da retirada da apuração.');
  const label = role === 'admin' && record.delivery ? 'Custo retirado após a entrega' : 'Custo retirado da apuração';
  write(state, id, {
    entries: record.entries.map(item => item === entry ? { ...item, removed: { ...stamp(role), note: text(note) } } : item),
    history: withHistory(record.history, role, label, entryName(state, entry) + ' · ' + text(note)),
  });
}

export function deliver(state, id, role) {
  const show = findShow(state, id)?.show;
  const record = productionRecord(state, id);
  if (record.delivery && (show?.productionAssignment === role || role === 'admin')) return;
  if (!canDeliverProduction(state, show, role)) fail('A entrega exige Produção interna, Show confirmado e perfil autorizado.');
  const total = totals(record);
  write(state, id, {
    delivery: { ...stamp(role), cost: String(total.cost), unknown: total.unknown,
      entries: structuredClone(activeEntries(record).map(({ payments, ...entry }) => ({ ...entry, nameAtDelivery: entryName(state, entry), receiverAtDelivery: receiver(state, entry)?.name }))) },
    history: withHistory(record.history, role, 'Prestação entregue ao Financeiro'),
  });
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
  const label = role === 'admin' && record.delivery ? 'Equipe complementada após a entrega' : 'Pessoas reaproveitadas da equipe anterior';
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
  const record = productionRecord(state, id);
  const entry = activeEntries(record).find(item => item.id === entryId);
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
  const destination = input.destination == null ? prior?.destination ?? '' : text(input.destination);
  const payment = { id: paymentId, amount, date: input.date, recipient, destination,
    destinationType: text(input.destinationType ?? prior?.destinationType),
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
