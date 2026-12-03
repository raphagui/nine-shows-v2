export const DEMO_DAY = '2026-12-02';
export const ARTISTS = ['Luna Vale', 'Banda Horizonte', 'Duo Maré', 'Caio Nuvem'];
export const ROLES = {
  ana: { name: 'Ana Torres', label: 'Vendedora responsável', initials: 'AT', seller: true },
  bruno: { name: 'Bruno Lima', label: 'Vendedor colega', initials: 'BL', seller: true },
  admin: { name: 'Marina Costa', label: 'ADMIN', initials: 'MC' },
  artist: { name: 'Luna Vale', label: 'Artista', initials: 'LV', artist: ARTISTS[0] },
  manager: { name: 'Rafa Monte', label: 'Gestor', initials: 'RM' },
};
export const LABELS = {
  negotiation: 'Em negociação', confirmed: 'Confirmado', postponed: 'Adiado',
  canceled: 'Cancelado', expired: 'Expirado', historical: 'Fechamento histórico',
};
export const uid = () => typeof crypto.randomUUID === 'function' ? crypto.randomUUID() :
  Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
const now = () => new Date().toISOString();
const active = show => show.phase === 'active';
export const status = show => active(show) ? (show.confirmedWith ? 'confirmed' : 'negotiation') : show.phase;
export const canSell = role => role === 'admin' || Boolean(ROLES[role]?.seller);
export const canRead = (role, deal) => role === 'admin' || (canSell(role) && role === deal.owner);
export const canSee = (role, show) => !ROLES[role]?.artist || show.artist === ROLES[role].artist;
export const clientsFor = (state, owner) => state.clients.filter(client => client.owner === owner);
export const money = value => value == null ? 'Valor desconhecido' :
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value / 100);

export function cents(value, label = 'Valor') {
  if (value === '' || value == null) return null;
  const raw = String(value).trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new Error(label + ' deve ter até duas casas decimais.');
  const [units, fraction = ''] = raw.split('.');
  const total = Number(units) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(total)) throw new Error(label + ' excede o limite do protótipo.');
  return total;
}

export function addDays(date, amount) {
  const civil = new Date(date + 'T12:00:00Z');
  civil.setUTCDate(civil.getUTCDate() + amount);
  return civil.toISOString().slice(0, 10);
}

export const effectiveDate = show => show.date && show.time && show.overnight ? addDays(show.date, 1) : show.date;
export const suggestsOvernight = time => Boolean(time && time >= '00:00' && time < '07:00');
export const clock = show => show.time || 'Horário a definir';
export const formatDate = (date, options = { day: '2-digit', month: '2-digit', year: 'numeric' }) =>
  date ? new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z')) : 'Sem data';
export const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && addDays(value, 0) === value;
export const isTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const start = show => show.date && isTime(show.time) ? Date.parse(effectiveDate(show) + 'T' + show.time + ':00Z') / 60000 : null;

export function parseLocalDate(value) {
  const [, day, month, year] = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value) ?? [];
  return year ? year + '-' + month + '-' + day : value;
}

const PROXIMITY_MINUTES = 180;
const severity = { overlap: 0, near: 1, unknown: 2, same: 3 };

export function radar(show, candidates) {
  if (!active(show) || !isDate(show.date) || !show.artist) return [];
  const begins = start(show);
  return candidates.flatMap(other => {
    if (other.id === show.id || other.artist !== show.artist || !active(other) || !isDate(other.date)) return [];
    const otherBegins = start(other);
    const timed = begins !== null && otherBegins !== null;
    const earlier = Number(begins <= otherBegins ? show.duration : other.duration) || null;
    const startGap = timed ? Math.abs(begins - otherBegins) : Infinity;
    const available = timed && earlier !== null ? startGap - earlier : null;
    const sameDay = show.date === other.date || effectiveDate(show) === effectiveDate(other);
    const overlap = timed && (startGap === 0 || available < 0);
    const near = available !== null && available <= PROXIMITY_MINUTES;
    if (!sameDay && !overlap && !near && startGap > PROXIMITY_MINUTES) return [];
    const kind = overlap ? 'overlap' : available === null ? 'unknown' : near ? 'near' : 'same';
    const differentCity = Boolean(show.city && other.city && show.city.trim().toLowerCase() !== other.city.trim().toLowerCase());
    return [{ other, kind, differentCity, available }];
  }).sort((left, right) => severity[left.kind] - severity[right.kind]);
}

export function availability(state, show) {
  if (!isDate(show.date) || !show.artist) return null;
  const dates = isTime(show.time) ? [show.date, effectiveDate(show)] : [show.date];
  const entry = state.unavailability.find(item => item.artist === show.artist && dates.includes(item.date));
  if (!entry) return null;
  const minutes = isTime(show.time) ? Number(show.time.slice(0, 2)) * 60 + Number(show.time.slice(3)) : null;
  const endsNextDay = minutes !== null && minutes + Number(show.duration || 0) > 1440;
  return { entry, definite: entry.date === show.date && minutes !== null && !show.overnight && !endsNextDay };
}

export function blankShow() {
  return {
    id: uid(), title: '', artist: '', date: '', time: '', duration: '', overnight: false,
    venueId: '', city: '', address: '', contact: '', price: '', artistValue: '',
    phase: 'active', confirmedWith: null, history: [],
  };
}

export const allShows = state => state.deals.flatMap(deal => deal.shows.map(show => ({ ...show, owner: deal.owner, dealId: deal.id })));

export function findShow(state, id) {
  const deal = state.deals.find(item => item.shows.some(show => show.id === id));
  return deal ? { deal, show: deal.shows.find(show => show.id === id) } : null;
}

export function summary(state, id, role) {
  const found = findShow(state, id);
  if (!found || !canSee(role, found.show)) return null;
  const { deal, show } = found;
  const { title, artist, date, time, overnight, duration, city } = show;
  return {
    id, title, artist, date, time, overnight, duration, city, owner: deal.owner, phase: show.phase,
    status: status(show), ...(ROLES[role]?.artist ? { artistValue: show.artistValue } : {}),
  };
}

function record(target, by, label, detail = '', at = now()) {
  target.history.push({ by, label, detail, at });
}

function assertCommercial(deal, role) {
  if (!canRead(role, deal)) throw new Error('A ficha comercial está disponível para o vendedor responsável e ADMIN.');
}

function readSchedule(input) {
  if (input.date && !isDate(input.date)) throw new Error('Informe uma data válida em DD/MM/AAAA.');
  if (input.time && !isTime(input.time)) throw new Error('Informe um horário válido em HH:MM (24 horas).');
  if (input.time && !input.date) throw new Error('Informe a data comercial para registrar um horário.');
  const duration = input.duration === '' || input.duration == null ? null : Number(input.duration);
  if (duration !== null && (!Number.isInteger(duration) || duration < 1 || duration > 1440)) {
    throw new Error('Informe uma duração de 1 a 1.440 minutos.');
  }
  return {
    date: input.date || '', time: input.time || '', duration,
    overnight: Boolean(input.date && input.time && input.overnight),
  };
}

function readShow(input) {
  if (!input.title.trim() || !ARTISTS.includes(input.artist)) {
    throw new Error('Preencha o nome do evento e o artista de cada apresentação.');
  }
  return {
    ...blankShow(), ...readSchedule(input), id: input.id,
    title: input.title.trim(), artist: input.artist, venueId: input.venueId,
    city: input.city.trim(), address: input.address.trim(), contact: input.contact.trim(),
    price: cents(input.price, 'Valor comercial'), artistValue: cents(input.artistValue, 'Valor do artista'),
  };
}

export function addDeal(state, role, input) {
  if (!canSell(role)) throw new Error('Este perfil consulta a Agenda.');
  const owner = role === 'admin' ? input.owner : role;
  if (!ROLES[owner]?.seller) throw new Error('Selecione o vendedor responsável.');
  if (input.clientId && !clientsFor(state, owner).some(client => client.id === input.clientId)) {
    throw new Error('Selecione um cliente da carteira do vendedor responsável.');
  }
  if (!input.shows.length) throw new Error('Inclua uma apresentação.');
  const shows = input.shows.map(readShow);
  const deal = {
    id: uid(), owner, clientId: input.clientId, terms: input.terms.trim(),
    total: shows.length > 1 ? cents(input.total, 'Valor global') : null,
    shows, evidence: [], history: [],
  };
  for (const show of shows) record(show, role, 'Negociação criada');
  state.deals.push(deal);
  return deal;
}

export function scheduleText(show) {
  const commercial = formatDate(show.date);
  if (!show.time) return commercial + ' · Horário a definir';
  const effective = show.overnight ? formatDate(effectiveDate(show)) + ' (D+1) · ' : '';
  return commercial + ' · ' + effective + show.time;
}

function assertAvailable(state, show, changes, previous) {
  const sameSlot = previous && ['date', 'time', 'overnight'].every(key => previous[key] === changes[key]);
  if (!sameSlot && availability(state, { ...show, ...changes })?.definite) {
    throw new Error(show.artist + ' está indisponível em ' + formatDate(changes.date) +
      '. Escolha outra data para o compromisso. O registro anterior foi preservado.');
  }
}

function describeScheduleChange(before, after) {
  return scheduleText(before) + ' → ' + scheduleText(after) +
    ' · Duração (min): ' + (before.duration ?? 'a definir') + ' → ' + (after.duration ?? 'a definir');
}

export function editSchedule(state, deal, show, role, input) {
  assertCommercial(deal, role);
  const changes = readSchedule(input);
  if (show.phase === 'postponed' || show.phase === 'expired') throw new Error('Use a ação de recuperação ou reagendamento para registrar uma nova data.');
  const previous = readSchedule(show);
  const activeCommitment = active(show) && (show.reactivatedFrom || (show.confirmedWith && show.date >= DEMO_DAY));
  if (activeCommitment && changes.date && changes.date !== show.date && changes.date < DEMO_DAY) {
    throw new Error('Use uma data a partir do dia de teste (02/12/2026) para manter o compromisso ativo. Para corrigir um fato ocorrido, use a correção histórica.');
  }
  if ((show.confirmedWith || show.phase === 'historical') && !changes.date) throw new Error('Preserve uma data para o compromisso confirmado ou registre o adiamento.');
  if (active(show) && show.confirmedWith) assertAvailable(state, show, changes, previous);
  if (show.phase === 'historical' && effectiveDate(changes) > DEMO_DAY) {
    throw new Error('A correção histórica registra uma apresentação já ocorrida até o dia de teste.');
  }
  if (Object.keys(changes).some(key => changes[key] !== previous[key])) {
    record(show, role, 'Horário e data ajustados', describeScheduleChange(previous, changes));
    Object.assign(show, changes);
  }
}

export function correctHistoricalSchedule(deal, show, role, input, note = '') {
  assertCommercial(deal, role);
  if (!show.confirmedWith || !['active', 'postponed', 'historical'].includes(show.phase)) {
    throw new Error('A correção histórica está disponível para uma apresentação com confirmação registrada.');
  }
  const changes = readSchedule(input);
  if (!changes.date || effectiveDate(changes) >= DEMO_DAY) {
    throw new Error('Informe a data efetiva anterior a 02/12/2026 para a correção histórica deste cenário.');
  }
  const previous = show.phase === 'postponed' ? show.priorSchedule ?? readSchedule(show) : readSchedule(show);
  if (show.phase === 'historical' && Object.keys(changes).every(key => changes[key] === previous[key]) && !note.trim()) return;
  if (show.phase !== 'historical') show.priorSchedule = previous;
  Object.assign(show, changes, { phase: 'historical' });
  record(show, role, 'Data de fato ocorrido corrigida', [describeScheduleChange(previous, changes), note.trim()].filter(Boolean).join(' · '));
}

export function editLocation(state, deal, show, role, input) {
  assertCommercial(deal, role);
  const details = ['city', 'address', 'contact'].map(key => input[key].trim());
  const before = [show.city, show.address, show.contact, state.venues.find(venue => venue.id === show.venueId)?.name];
  const after = [...details, state.venues.find(venue => venue.id === input.venueId)?.name];
  [show.city, show.address, show.contact] = details;
  show.venueId = input.venueId;
  if (before.join('|') !== after.join('|')) {
    record(show, role, 'Local e contato do Show ajustados', before.filter(Boolean).join(' · ') + ' → ' + after.filter(Boolean).join(' · '));
  }
}

export function editIdentity(deal, show, role, title) {
  assertCommercial(deal, role);
  const next = title.trim();
  if (!next || next.length > 100) throw new Error('Informe um nome de evento com até 100 caracteres.');
  if (show.title === next) return;
  record(show, role, 'Nome do evento corrigido', show.title + ' → ' + next);
  show.title = next;
}

export function editAgreement(state, deal, show, role, input) {
  assertCommercial(deal, role);
  const client = id => clientsFor(state, deal.owner).find(item => item.id === id);
  if (input.clientId && !client(input.clientId)) throw new Error('Selecione um cliente da carteira do responsável.');
  const price = cents(input.price, 'Valor comercial');
  const artistValue = cents(input.artistValue, 'Valor do artista');
  const total = deal.shows.length > 1 ? cents(input.total, 'Valor global') : deal.total;
  const terms = input.terms.trim();
  const changes = (label, before, after, format = value => value || 'A definir') =>
    before === after ? '' : label + ': ' + format(before) + ' → ' + format(after);
  const dealRevision = [
    changes('Cliente', deal.clientId, input.clientId, id => client(id)?.name || 'A definir'),
    changes('Valor global', deal.total, total, money),
    changes('Condições', deal.terms, terms),
  ].filter(Boolean);
  const showRevision = [
    changes('Valor comercial', show.price, price, money),
    changes('Valor do artista', show.artistValue, artistValue, money),
  ].filter(Boolean);
  if (dealRevision.length) record(deal, role, 'Dados do acordo corrigidos', dealRevision.join(' · '));
  if (showRevision.length) record(show, role, 'Valores desta apresentação corrigidos', showRevision.join(' · '));
  Object.assign(deal, { clientId: input.clientId, total, terms });
  Object.assign(show, { price, artistValue });
}

export function changePhase(state, deal, show, role, action, note = '', proposal = null) {
  assertCommercial(deal, role);
  const allowed = active(show) ? ['canceled', 'postponed']
    : ['expired', 'postponed'].includes(show.phase) ? ['active'] : [];
  if (!allowed.includes(action)) throw new Error('A ação não se aplica à situação atual.');
  const cleanNote = note.trim();
  if (action === 'active') {
    if (!proposal) throw new Error('Escolha explicitamente uma data ou uma negociação sem data.');
    const current = show.phase;
    const prior = show.priorSchedule ?? readSchedule(show);
    const next = readSchedule(proposal);
    if (current === 'expired' && next.date === prior.date && prior.date) {
      throw new Error('Informe outra data ou deixe a data a definir. Para a data anterior, registre o fechamento histórico.');
    }
    if (next.date && next.date < DEMO_DAY) throw new Error('Para uma ação ativa, use uma data a partir do dia de teste (02/12/2026).');
    if (current === 'postponed' && show.confirmedWith && !next.date) {
      throw new Error('Informe a data acordada para reagendar o compromisso confirmado.');
    }
    if (current === 'postponed' && next.date && next.date === prior.date && !proposal.retainDate) {
      throw new Error('Para voltar à data anterior, indique que ela foi novamente acordada.');
    }
    if (show.confirmedWith) assertAvailable(state, show, next);
    show.priorSchedule = prior;
    Object.assign(show, next, { phase: 'active', reactivatedFrom: current });
    const label = current === 'expired' ? 'Negociação recuperada' : 'Apresentação reagendada';
    record(show, role, label, [scheduleText(prior) + ' → ' + scheduleText(next), cleanNote].filter(Boolean).join(' · '));
    return;
  }
  const prior = readSchedule(show);
  if (action === 'postponed') {
    show.priorSchedule = prior;
    Object.assign(show, { date: '', time: '', duration: null, overnight: false });
  }
  show.phase = action;
  record(show, role, LABELS[action], [scheduleText(prior), cleanNote].filter(Boolean).join(' · '));
}

export function addEvidence(state, deal, role, input) {
  assertCommercial(deal, role);
  const selected = new Set(input.scope);
  const shows = deal.shows.filter(show => selected.has(show.id));
  const historical = input.historical === true;
  const eligible = show => historical ? (show.phase === 'expired' && !show.confirmedWith) : active(show);
  if (!shows.length || shows.length !== selected.size || shows.some(show => !eligible(show))) {
    throw new Error('Selecione as apresentações ativas abrangidas pela evidência.');
  }
  const newlyConfirmed = shows.filter(show => !show.confirmedWith);
  if (!historical) {
    const blocked = newlyConfirmed.find(show => availability(state, show)?.definite);
    if (blocked) throw new Error(blocked.artist + ' está indisponível em ' + formatDate(blocked.date) +
      '. Revise a data ou o escopo antes de confirmar. Se já ocorreu, preserve a evidência para revisão manual da exceção.');
  }
  if (newlyConfirmed.some(show => !show.date)) throw new Error('Informe a data comercial das apresentações abrangidas.');
  const at = now();
  const base = { id: uid(), by: role, at, scope: shows.map(show => show.id), historical, note: input.note?.trim() || '' };
  let entry;
  if (input.type === 'signal') {
    if (!newlyConfirmed.length) throw new Error('Este fluxo registra sinal para confirmar ao menos uma apresentação.');
    const amount = cents(input.amount, 'Valor do sinal');
    if (!(amount > 0) || !isDate(input.paidAt)) throw new Error('Informe o valor positivo e a data do pagamento ocorrido.');
    entry = { ...base, type: 'signal', amount, paidAt: input.paidAt, file: input.file || '', check: 'pending' };
  } else if (input.type === 'contract' && input.file && input.signed) {
    if (/^rascunho-p01-.*\.txt$/i.test(input.file)) throw new Error('O rascunho gerado é uma amostra sem assinatura. Use o arquivo assinado de teste.');
    entry = { ...base, type: 'contract', file: input.file };
  } else {
    throw new Error('Anexe o arquivo de teste e indique que ele representa um contrato assinado.');
  }
  deal.evidence.push(entry);
  for (const show of shows) {
    const isNew = !show.confirmedWith;
    if (isNew) show.confirmedWith = entry.id;
    if (historical) show.phase = 'historical';
    const label = historical ? 'Fechamento histórico registrado' :
      isNew ? 'Confirmação comercial registrada' : 'Evidência vinculada à ficha';
    record(show, role, label,
      entry.type === 'signal' ? 'Sinal informado em ' + formatDate(entry.paidAt) : entry.file, at);
  }
  return entry;
}

export function markSignal(deal, role, id, next) {
  assertCommercial(deal, role);
  const signal = deal.evidence.find(entry => entry.id === id && entry.type === 'signal');
  if (!signal || !['missing', 'pending'].includes(next) || signal.check === next) return;
  signal.check = next;
  const label = next === 'missing' ? 'Sinal não localizado (simulação)' : 'Sinal encaminhado para nova conferência (simulação)';
  for (const show of deal.shows.filter(item => signal.scope.includes(item.id))) record(show, role, label);
}

export function attachDraft(deal, role, name) {
  assertCommercial(deal, role);
  record(deal, role, 'Rascunho sintético gerado', name);
}
