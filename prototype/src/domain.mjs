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
  canceled: 'Cancelado', expired: 'Expirado',
};
export const uid = () => crypto.randomUUID();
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
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && addDays(value, 0) === value;
const isTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const start = show => show.date && show.time ? Date.parse(effectiveDate(show) + 'T' + show.time + ':00Z') / 60000 : null;

export function radar(show, candidates) {
  if (!active(show) || !show.date || !show.artist) return [];
  const begins = start(show);
  const duration = Number(show.duration) || 0;
  return candidates.flatMap(other => {
    if (other.id === show.id || other.artist !== show.artist || !active(other) || !other.date) return [];
    const otherBegins = start(other);
    const otherDuration = Number(other.duration) || 0;
    const timed = begins !== null && otherBegins !== null;
    const gap = timed ? Math.abs(begins - otherBegins) : Infinity;
    const overlap = timed && (gap === 0 || (
      begins < otherBegins ? otherBegins < begins + duration
        : begins < otherBegins + otherDuration
    ));
    const sameDay = show.date === other.date || effectiveDate(show) === effectiveDate(other);
    if (!sameDay && !overlap && gap > 180) return [];
    const kind = overlap ? 'overlap' : !timed || !duration || !otherDuration ? 'unknown'
      : gap <= 180 ? 'near' : 'same';
    const differentCity = Boolean(show.city && other.city && show.city.trim().toLowerCase() !== other.city.trim().toLowerCase());
    return [{ other, kind, differentCity }];
  }).sort((left, right) => Number(right.kind === 'overlap') - Number(left.kind === 'overlap'));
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
  if (input.date && !isDate(input.date)) throw new Error('Informe uma data comercial válida.');
  if (input.time && !isTime(input.time)) throw new Error('Informe um horário válido.');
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

export function editSchedule(deal, show, role, input) {
  assertCommercial(deal, role);
  const changes = readSchedule(input);
  if (show.confirmedWith && !changes.date) throw new Error('Preserve uma data para o compromisso confirmado ou registre o adiamento.');
  const before = scheduleText(show);
  const duration = show.duration ?? 'a definir';
  Object.assign(show, changes);
  if (before !== scheduleText(show) || duration !== (show.duration ?? 'a definir')) {
    record(show, role, 'Horário e data ajustados', before + ' → ' + scheduleText(show) +
      '. Duração (min): ' + duration + ' → ' + (show.duration ?? 'a definir'));
  }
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

export function changePhase(deal, show, role, action, note = '') {
  assertCommercial(deal, role);
  const allowed = active(show) ? ['canceled', 'postponed']
    : ['expired', 'postponed'].includes(show.phase) ? ['active'] : [];
  if (!allowed.includes(action)) throw new Error('A ação não se aplica à situação atual.');
  if (action === 'active' && show.phase === 'postponed' && show.confirmedWith && !show.date) {
    throw new Error('Informe a nova data do compromisso antes de retomar.');
  }
  const label = action === 'active' ? (show.phase === 'expired' ? 'Negociação recuperada' : 'Compromisso retomado') : LABELS[action];
  show.phase = action;
  record(show, role, label, note.trim());
}

export function addEvidence(deal, role, input) {
  assertCommercial(deal, role);
  const selected = new Set(input.scope);
  const shows = deal.shows.filter(show => selected.has(show.id));
  if (!shows.length || shows.length !== selected.size || shows.some(show => !active(show))) {
    throw new Error('Selecione as apresentações ativas abrangidas pela evidência.');
  }
  const newlyConfirmed = shows.filter(show => !show.confirmedWith);
  if (newlyConfirmed.some(show => !show.date)) throw new Error('Informe a data comercial das apresentações abrangidas.');
  const at = now();
  const base = { id: uid(), by: role, at, scope: shows.map(show => show.id), note: input.note?.trim() || '' };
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
    record(show, role, isNew ? 'Confirmação comercial registrada' : 'Evidência vinculada à ficha',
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
