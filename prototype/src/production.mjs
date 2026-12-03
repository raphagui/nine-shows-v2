import { ROLES, allShows, cents, effectiveDate, findShow, isDate, status, uid } from './domain.mjs';

export const people = [
  { id: 'lia', name: 'Lia Nascimento', contact: 'lia@example.test', destination: 'LIA-TESTE' },
  { id: 'ivo', name: 'Ivo Luz', contact: 'ivo@example.test', destination: 'IVO-TESTE' },
  { id: 'bia', name: 'Bia Passo', contact: 'bia@example.test', destination: 'BIA-TESTE' },
  { id: 'rui', name: 'Rui Cena', destination: 'RUI-TESTE' },
  { id: 'noa', name: 'Noa Alves', destination: 'NOA-TESTE' },
  { id: 'teo', name: 'Teo Lima' },
];

export const funding = {
  due: 'Pagamento direto pendente', refund: 'Pago com recursos próprios · ressarcimento',
  nine: 'Já pago com recursos da Nine', other: 'Pago por terceiro · sem saldo informado',
  unknown: 'Situação a verificar',
};
export const productionModes = { unassigned: 'A definir', external: 'Produção externa', none: 'Não aplicável' };
export const supervisors = role => role === 'admin' || role === 'manager';
export const financeAccess = role => role === 'admin' || Boolean(ROLES[role]?.finance);
export const productionAccess = role => supervisors(role) || Boolean(ROLES[role]?.producer || ROLES[role]?.artist);
export const productionName = assignment => productionModes[assignment ?? 'unassigned'] ?? ROLES[assignment]?.name;
export const internal = show => Boolean(ROLES[show.productionAssignment]?.producer);
const confirmed = show => Boolean(show.confirmedWith);
const openShow = show => ['confirmed', 'historical'].includes(status(show));
const text = value => String(value ?? '').trim();
const stamp = by => ({ by, at: new Date().toISOString() });
const fail = message => { throw new Error(message); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sum = values => values.reduce((total, value) => total + BigInt(value ?? 0), 0n);

export function canOpenProduction(role, show) {
  return Boolean(show) && (supervisors(role) || (confirmed(show) && internal(show) &&
    (show.productionAssignment === role || ROLES[role]?.artist === show.artist)));
}

export const canOpenFinance = (role, show) => financeAccess(role) && Boolean(show && confirmed(show));
export const productionList = (state, role) => allShows(state).filter(show =>
  canOpenProduction(role, show) && (confirmed(show) || internal(show)));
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
  return Boolean(show && internal(show) && openShow(show) && !productionRecord(state, show.id).delivery &&
    (show.productionAssignment === role || role === 'admin'));
}

export function person(state, id) {
  const original = people.find(item => item.id === id);
  return original && { ...original, ...state.productionPeople?.[id] };
}

export const activeEntries = record => record.entries.filter(item => !item.removed);
export const externalDue = entry => ['due', 'refund'].includes(entry.funding);
export const paid = entry => sum(entry.payments.map(payment => payment.amount));
export const balance = entry => entry.amount == null || !externalDue(entry) ? null : BigInt(entry.amount) - paid(entry);

export function totals(record) {
  const entries = activeEntries(record);
  const team = sum(entries.filter(item => item.kind === 'team').map(item => item.amount));
  const expenses = sum(entries.filter(item => item.kind === 'expense').map(item => item.amount));
  return {
    team, expenses, cost: team + expenses, paid: sum(entries.map(paid)),
    nine: sum(entries.filter(item => item.funding === 'nine').map(item => item.amount)),
    due: sum(entries.map(balance).filter(value => value > 0n)),
    unknown: entries.filter(item => item.amount == null).length,
    pending: entries.filter(item => item.funding === 'unknown' || (externalDue(item) && !item.recipient && !item.personId)).length,
  };
}

function requireFinance(state, id, role) {
  if (!canOpenFinance(role, findShow(state, id)?.show)) fail('Show fora do seu escopo financeiro.');
}

function requireEditor(state, id, role, area) {
  if (area === 'financeiro') return requireFinance(state, id, role);
  if (area !== 'producao' || !canEditProduction(state, findShow(state, id)?.show, role)) {
    fail('A edição está fora do seu escopo ou a prestação já foi entregue.');
  }
}

const identifier = input => text(input.requestId) || uid();
const withHistory = (history, role, label, detail = '') => [...history, { ...stamp(role), label, detail }];
export const entryName = (state, entry) => entry.kind === 'team'
  ? person(state, entry.personId)?.name ?? entry.recipient : entry.description;

export function saveEntry(state, id, role, area, input) {
  requireEditor(state, id, role, area);
  const record = productionRecord(state, id);
  const old = input.id ? activeEntries(record).find(item => item.id === input.id) : undefined;
  if (input.id && !old) fail('Lançamento indisponível.');
  const entryId = old?.id ?? identifier(input);
  if (!old && record.entries.some(item => item.id === entryId)) return;
  const kind = old?.kind ?? input.kind;
  if (!['team', 'expense'].includes(kind)) fail('Escolha o tipo de lançamento.');
  const personId = text(input.personId);
  if (personId && !person(state, personId)) fail('Escolha um profissional do cadastro de teste.');
  const recipient = text(input.recipient);
  const description = text(input.description);
  if (kind === 'team' && !personId && !recipient) fail('Informe o profissional.');
  if (kind === 'expense' && !description) fail('Descreva a despesa.');
  const amount = cents(input.amount);
  const situation = input.funding || 'unknown';
  if (!Object.hasOwn(funding, situation)) fail('Selecione uma situação de pagamento.');
  const payer = situation === 'nine' ? 'Nine Shows' : text(input.payer);
  const proof = input.clearProof ? '' : input.proof || old?.proof || '';
  const fields = { kind, personId, recipient, description, amount, funding: situation, payer, proof };
  if (old?.shared && (kind !== 'expense' || amount !== old.amount)) {
    fail('Revise ou retire a alocação comum antes de mudar o valor.');
  }
  if (old && Object.keys(fields).every(key => same(fields[key], old[key]))) return;
  const entry = { ...old, ...fields, id: entryId, payments: old?.payments ?? [],
    origin: old?.origin ?? { ...stamp(role), area },
    revisions: old ? [...old.revisions, { ...stamp(role), area, previous: Object.fromEntries(Object.keys(fields).map(key => [key, old[key]])) }] : [],
  };
  if (old?.payments.length && (situation !== old.funding || recipient !== old.recipient || personId !== old.personId)) {
    fail('Há desembolso registrado. Preserve o destinatário e a situação e registre a divergência no Financeiro.');
  }
  write(state, id, {
    entries: old ? record.entries.map(item => item === old ? entry : item) : [...record.entries, entry],
    history: withHistory(record.history, role, old ? 'Custo corrigido' : 'Custo registrado', entryName(state, entry)),
  });
}

export function removeEntry(state, id, role, area, entryId, note) {
  requireEditor(state, id, role, area);
  const record = productionRecord(state, id);
  const entry = activeEntries(record).find(item => item.id === entryId);
  if (!entry || entry.payments.length || entry.funding === 'nine' || entry.funding === 'other' || entry.funding === 'refund') {
    fail('Há um fato de pagamento informado ou o custo já foi retirado. Use a correção contextual.');
  }
  if (!text(note)) fail('Informe o motivo da retirada da apuração.');
  write(state, id, {
    entries: record.entries.map(item => item === entry ? { ...item, removed: { ...stamp(role), note: text(note) } } : item),
    history: withHistory(record.history, role, 'Custo retirado da apuração', entryName(state, entry) + ' · ' + text(note)),
  });
}

export function deliver(state, id, role) {
  const show = findShow(state, id)?.show;
  const record = productionRecord(state, id);
  if (record.delivery && (show?.productionAssignment === role || role === 'admin')) return;
  requireEditor(state, id, role, 'producao');
  const total = totals(record);
  write(state, id, {
    delivery: { ...stamp(role), cost: String(total.cost), unknown: total.unknown,
      entries: structuredClone(activeEntries(record).map(({ payments, ...entry }) => entry)) },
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
  const show = findShow(state, id)?.show;
  requireEditor(state, id, role, 'producao');
  if (!priorShows(state, show, role).some(source => source.id === input.source)) fail('Equipe anterior indisponível neste escopo.');
  const entryIds = new Set(input.entries);
  if (!entryIds.size) fail('Selecione pelo menos uma pessoa.');
  const selected = activeEntries(productionRecord(state, input.source)).filter(item => entryIds.has(item.id) && item.kind === 'team');
  if (selected.length !== entryIds.size) fail('Seleção de equipe indisponível.');
  const record = productionRecord(state, id);
  const occupied = new Set(activeEntries(record).filter(item => item.kind === 'team').map(item => item.personId || item.recipient));
  const additions = selected.filter(item => !occupied.has(item.personId || item.recipient)).map(item => ({
    id: uid(), kind: 'team', personId: item.personId, recipient: item.recipient, description: item.description,
    amount: input.copyAmounts ? item.amount : null, funding: 'unknown', payer: '', proof: '', payments: [],
    origin: { ...stamp(role), area: 'producao', fromShow: input.source, fromEntry: item.id }, revisions: [],
  }));
  if (!additions.length) fail('As pessoas selecionadas já estão nesta equipe.');
  write(state, id, { entries: [...record.entries, ...additions], history: withHistory(record.history, role, 'Pessoas reaproveitadas da equipe anterior') });
}

export function saveDestination(state, id, role, area, personId, value) {
  requireEditor(state, id, role, area);
  const current = person(state, personId);
  if (!current || !activeEntries(productionRecord(state, id)).some(item => item.personId === personId)) {
    fail('Profissional fora deste Show.');
  }
  const destination = text(value);
  if (text(current.destination) === destination) return;
  state.productionPeople ??= {};
  state.productionPeople[personId] = { destination, ...stamp(role) };
  const record = productionRecord(state, id);
  write(state, id, { history: withHistory(record.history, role, 'Destino de pagamento atualizado', current.name) });
}

export function savePayment(state, id, role, input) {
  requireFinance(state, id, role);
  const record = productionRecord(state, id);
  const entry = activeEntries(record).find(item => item.id === input.entryId);
  if (!entry || !externalDue(entry)) fail('Selecione um custo com pagamento ou ressarcimento externo.');
  const prior = input.paymentId && entry.payments.find(item => item.id === input.paymentId);
  if (input.paymentId && !prior) fail('Pagamento indisponível.');
  const paymentId = prior?.id ?? identifier(input);
  if (!prior && entry.payments.some(item => item.id === paymentId)) return;
  const amount = cents(input.amount);
  if (!(amount > 0) || !isDate(input.date)) fail('Informe o valor positivo e a data do desembolso ocorrido.');
  if (prior && !text(input.note)) fail('Informe o motivo da correção de registro.');
  const recipient = prior?.recipient ?? (entry.recipient || person(state, entry.personId)?.name || '');
  const destination = prior?.destination ?? text(input.destination);
  if (!recipient || recipient.toLocaleLowerCase('pt-BR') === 'nine shows') fail('Identifique um destinatário externo antes de registrar o desembolso.');
  const payment = { id: paymentId, amount, date: input.date, recipient, destination,
    ...stamp(role), note: text(input.note), previous: prior || null };
  const payments = prior ? entry.payments.map(item => item === prior ? payment : item) : [...entry.payments, payment];
  write(state, id, {
    entries: record.entries.map(item => item === entry ? { ...entry, payments } : item),
    history: withHistory(record.history, role, prior ? 'Registro de pagamento corrigido' : 'Desembolso simulado registrado', payment.recipient),
  });
}

export function saveCashNote(state, id, role, area, input) {
  const field = input.kind;
  if (!['receipts', 'resources'].includes(field)) fail('Tipo de informação inválido.');
  if (field === 'receipts') requireFinance(state, id, role);
  else requireEditor(state, id, role, area);
  const record = productionRecord(state, id);
  const noteId = identifier(input);
  if (record[field].some(item => item.id === noteId)) return;
  const amount = cents(input.amount);
  if (!(amount > 0) || !text(input.note) || !isDate(input.date)) fail('Informe valor positivo, data e descrição do fato.');
  write(state, id, { [field]: [...record[field], { id: noteId, amount, date: input.date, note: text(input.note), ...stamp(role) }],
    history: withHistory(record.history, role, field === 'receipts' ? 'Recebimento simulado registrado' : 'Recurso disponibilizado informado') });
}

export function allocate(state, id, role, input) {
  requireFinance(state, id, role);
  const record = productionRecord(state, id);
  const entry = activeEntries(record).find(item => item.id === input.entryId && item.kind === 'expense');
  if (!entry) fail('Selecione uma despesa deste Show.');
  const shared = input.shared ? { target: text(input.target), own: cents(input.own), other: cents(input.other) } : null;
  if (shared) {
    if (shared.target === id || !canOpenFinance(role, findShow(state, shared.target)?.show)) fail('Selecione outro Show confirmado.');
    if ((shared.own != null || shared.other != null) && (entry.amount == null || sum([shared.own, shared.other]) > BigInt(entry.amount))) {
      fail('A soma das parcelas não pode superar o custo conhecido.');
    }
  }
  if (same(entry.shared ?? null, shared)) return;
  write(state, id, {
    entries: record.entries.map(item => item === entry ? { ...entry, shared,
      allocations: [...(entry.allocations ?? []), { ...stamp(role), previous: entry.shared ?? null }] } : item),
    history: withHistory(record.history, role, 'Alocação manual revisada', entry.description),
  });
}

export const allocationPending = entry => entry.shared && (entry.shared.own == null || entry.shared.other == null ||
  entry.amount == null || sum([entry.shared.own, entry.shared.other]) !== BigInt(entry.amount));

export const sharedWith = (state, id) => Object.entries(state.production ?? {}).flatMap(([origin, record]) =>
  activeEntries(record).filter(entry => entry.shared?.target === id).map(entry => ({ origin, entry })));

export function attributedCosts(record, incoming) {
  const own = activeEntries(record);
  return {
    amount: sum([...own.map(entry => entry.shared ? entry.shared.own : entry.amount),
      ...incoming.map(({ entry }) => entry.shared.other)]),
    pending: [...own, ...incoming.map(({ entry }) => entry)].some(entry => entry.amount == null || allocationPending(entry)),
  };
}
