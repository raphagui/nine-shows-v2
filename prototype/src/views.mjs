import {
  ARTISTS, LABELS, ROLES, addDays, availability, canRead, canSell, clock, clientsFor, effectiveDate,
  formatDate, isDate, isTime, money, radar, status, suggestsOvernight,
} from './domain.mjs';

const paths = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  case: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18M11 13v2h2v-2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  block: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  back: '<path d="M19 12H5m6 6-6-6 6-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
  alert: '<path d="M10.5 4.6 3 18a1.5 1.5 0 0 0 1.3 2h15.4a1.5 1.5 0 0 0 1.3-2L13.5 4.6a1.7 1.7 0 0 0-3 0ZM12 9v4m0 3v.1"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  vial: '<path d="M9 3h6m-5 0v7l-5 7a2 2 0 0 0 2 4h10a2 2 0 0 0 2-4l-5-7V3M8 15h8"/>',
  edit: '<path d="m15 5 4 4m1-1-9 9-5 1 1-5 9-9a2.8 2.8 0 0 1 4 4Z"/>',
  file: '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10Zm0 0v7h7M8 14h8m-8 3h6"/>',
};
export function icon(name, size = 18) {
  return '<svg aria-hidden="true" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + '</svg>';
}
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const badge = kind => '<span class="badge ' + kind + '"><i></i>' + LABELS[kind] + '</span>';
export const localTime = show => show.time && show.overnight
  ? esc(clock(show)) + ' <span class="night">D+1 · ' + formatDate(effectiveDate(show), { day: '2-digit', month: '2-digit' }) + '</span>'
  : esc(clock(show));
const selected = (value, current) => value === current ? ' selected' : '';
const option = (value, label, current) => '<option value="' + esc(value) + '"' + selected(value, current) + '>' + esc(label) + '</option>';
const options = (items, current) => items.map(value => option(value, value, current)).join('');
const seller = owner => ROLES[owner]?.name || 'Laboratório';
const input = (name, value, attrs = '') => '<input name="' + name + '" value="' + esc(value) + '" ' + attrs + '>';
let fieldSequence = 0;
function field(label, content) {
  const id = 'field-label-' + (++fieldSequence);
  const labelled = content.replace(/<(input|select|textarea)\b/, '<$1 aria-labelledby="' + id + '"');
  return '<label class="field"><span id="' + id + '">' + label + '</span>' + labelled + '</label>';
}
const select = (name, content, attrs = '') => '<select name="' + name + '" ' + attrs + '>' + content + '</select>';
const check = (name, value, text, attrs = '') => '<label class="check"><input type="checkbox" name="' + name + '"' + (value ? ' checked' : '') + ' ' + attrs + '><span>' + text + '</span></label>';
const dateLong = date => formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
const heading = (title, description, action = '', eyebrow = '') => `
  <header class="page-heading"><div>${eyebrow ? '<p class="eyebrow">' + esc(eyebrow) + '</p>' : ''}<h1 tabindex="-1">${title}</h1><p>${description}</p></div>${action}</header>`;
const empty = (title, line) => `<div class="empty">${icon('calendar', 24)}<strong>${title}</strong><p>${line}</p></div>`;

export function shell(content, route, role, flash) {
  const isAgenda = ['agenda', 'resumo'].includes(route);
  const link = (area, label, symbol) => `<a href="#${area}" class="nav-link ${(area === 'agenda') === isAgenda ? 'current' : ''}" ${(area === 'agenda') === isAgenda ? 'aria-current="page"' : ''}><span>${icon(symbol)}</span>${label}</a>`;
  const links = link('agenda', 'Agenda', 'calendar') + (canSell(role) ? link('comercial', 'Comercial', 'case') : '');
  return `
    <header class="topbar">
      <a href="#agenda" class="brand" aria-label="Nine Shows, início"><span>nine<i>.</i></span><small>SHOWS</small></a>
      <nav class="top-nav" aria-label="Áreas de trabalho">${links}
        <span class="future-area" title="Área futura">Produção</span><span class="future-area" title="Área futura">Financeiro</span>
        <span class="future-area" title="Área futura">Artistas</span><span class="future-area" title="Área futura">Gestão</span>
      </nav>
      <details class="profile">
        <summary aria-label="Opções do laboratório · ${ROLES[role].label}"><span class="avatar">${ROLES[role].initials}</span><span class="profile-name">${seller(role)} · ${ROLES[role].label}</span>${icon('down', 14)}</summary>
        <div class="profile-menu">
          <label class="field" for="role"><span>Perfil de teste</span><select id="role" aria-label="Perfil de teste">${Object.entries(ROLES).map(([id, profile]) => option(id, profile.label + ' · ' + profile.name, role)).join('')}</select></label>
          <p>Áreas futuras · Produção, Financeiro, Artistas e Gestão.</p>
          <button type="button" class="button secondary" data-action="reset">Reiniciar dados sintéticos</button>
        </div>
      </details>
    </header>
    <main id="main" class="wrap" tabindex="-1">
      ${flash ? '<div class="flash" role="status">' + icon('check') + esc(flash) + '</div>' : ''}
      ${content}
      <footer class="laboratory"><span>NINE / Laboratório P01-R</span><span>Dados sintéticos · perfis simulados</span></footer>
    </main>
    <nav class="mobile-nav" aria-label="Áreas de trabalho">${links}</nav>
    <dialog id="reset-dialog"><form method="dialog">
      <h2>Reiniciar os dados?</h2><p>As alterações locais da demonstração serão descartadas e os cenários originais serão restaurados.</p>
      <div class="actions"><button class="button secondary" value="cancel" autofocus>Voltar</button><button class="button danger" value="reset">Reiniciar</button></div>
    </form></dialog>`;
}

const newLink = (role, date = '') => canSell(role) ?
  `<a class="button primary" href="#novo${date ? '/' + date : ''}">${icon('plus')} Nova negociação</a>` : '';
const shortDate = date => formatDate(date, { day: '2-digit', month: '2-digit' });
const capital = value => value[0].toLocaleUpperCase('pt-BR') + value.slice(1);
const radarTitle = { overlap: 'Possível sobreposição', near: 'Horários próximos', unknown: 'Compatibilidade a verificar', same: 'Mesmo dia · horários distintos' };
const needsAttention = alert => alert.kind !== 'same' || alert.differentCity;
const attentionLabel = alerts => alerts.some(alert => alert.kind === 'overlap') ? 'Possível sobreposição' : 'Atenção na agenda';
const attentionTag = title => '<span class="badge attention">' + icon('alert', 13) + title + '</span>';
const blockedTag = '<span class="badge unavailable">' + icon('block', 13) + 'Indisponível</span>';

export function radarContent(show, candidates, state, compact = false, summarize = false) {
  const alerts = radar(show, candidates).filter(needsAttention);
  const handling = show.phase === 'active' && isDate(show.date) ? availability(state, show) : null;
  if (!alerts.length && !handling) return compact ? '' : '<p class="help">Sem avisos para esta data e artista.</p>';
  const items = alerts.map(({ other, kind, differentCity, available }) => `<div class="radar-item ${kind}">
    ${icon('alert', 16)}<div><strong>${kind === 'same' ? 'Logística a verificar' : radarTitle[kind]}${kind === 'overlap' ? ' com ' + esc(other.title) : ''}</strong>
    <p>${kind !== 'overlap' ? esc(other.title) + ' · ' : ''}${shortDate(other.date)} · ${localTime(other)} · ${esc(other.city || 'Cidade a definir')} · ${seller(other.owner)}</p>
    ${kind === 'near' ? '<p>' + available + ' min entre apresentações.</p>' : ''}
    ${differentCity && kind !== 'same' ? '<p>Logística entre cidades a verificar.</p>' : ''}</div>
  </div>`);
  const rest = items.length - 1;
  const spotlight = summarize && rest > 0 ? `${items[0]}<details class="secondary-alerts"><summary>${rest === 1 ? 'Mais 1 aviso de agenda' : 'Mais ' + rest + ' avisos de agenda'}</summary><div class="radar-list">${items.slice(1).join('')}</div></details>` : items.join('');
  return `<div class="radar-list">
    ${handling ? `<div class="radar-item unavailable">${icon('block', 17)}<div><strong>Indisponibilidade expressa · ${shortDate(handling.entry.date)}</strong>
      <p>${handling.definite ? (show.confirmedWith || show.status === 'confirmed' ? 'Um compromisso já registrado é preservado. Uma nova alocação nessa data exige revisão.' : 'Nova confirmação ou mudança incompatível será impedida no laboratório.') : 'A compatibilidade neste caso exige avaliação. A regra de borda segue aberta.'}</p></div></div>` : ''}
    ${spotlight}
  </div>`;
}

const sortTime = show => show.time ? (show.overnight ? '1' : '0') + show.time : '2';
const bySchedule = (a, b) => sortTime(a).localeCompare(sortTime(b)) || a.title.localeCompare(b.title, 'pt-BR');

function dayShows(shows, date) {
  return shows.filter(show => show.date === date).sort(bySchedule);
}

function agendaCard(show, alerts, visible, state) {
  const attention = alerts.get(show.id);
  return `
    <article class="agenda-card ${status(show)}">
      <div class="time"><strong>${show.time || 'A definir'}</strong>${show.overnight ? '<small class="night">D+1 · ' + shortDate(effectiveDate(show)) + '</small>' : ''}</div>
      <div class="agenda-card-body">
        <a class="event-link" href="#resumo/${esc(show.id)}">${esc(show.title)} ${icon('right', 15)}</a>
        <p class="agenda-meta">${esc(show.artist)}${show.city ? ' · ' + esc(show.city) : ''}</p>
        <div class="row-tags">${badge(status(show))}${attention.length ? attentionTag(attentionLabel(attention)) : ''}</div>
        ${attention.length ? `<details class="row-radar"><summary>Ver aviso de agenda</summary>${radarContent(show, visible, state, true)}</details>` : ''}
      </div>
    </article>`;
}

function calendar(ui, shows, blocks, alerts) {
  const first = ui.month + '-01';
  const initial = (new Date(first + 'T12:00Z').getUTCDay() + 6) % 7;
  const offset = addDays(first, -initial);
  const nextMonth = addDays(first, 32).slice(0, 7);
  const last = Number(addDays(nextMonth + '-01', -1).slice(-2));
  const days = Array.from({ length: Math.ceil((initial + last) / 7) * 7 }, (_, i) => addDays(offset, i));
  return `<section class="panel calendar" aria-label="Calendário mensal">
    <div class="weekdays">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(day => '<span>' + day + '</span>').join('')}</div>
    <div class="month-grid">${days.map(date => {
      const day = dayShows(shows, date);
      const restrictions = blocks.filter(block => block.date === date);
      const attention = day.some(show => alerts.get(show.id).length);
      const descriptions = day.map(show => [show.artist, clock(show), show.overnight ? 'madrugada seguinte' : '', LABELS[status(show)]].filter(Boolean).join(' '));
      const full = [dateLong(date), day.length + (day.length === 1 ? ' apresentação' : ' apresentações'),
        attention ? 'Atenção na agenda' : '', ...restrictions.map(block => block.artist + ' indisponível'), ...descriptions].filter(Boolean).join(', ');
      const info = day.slice(0, 4).map(show => `<span class="calendar-event ${status(show)}">${icon(show.confirmedWith ? 'check' : 'clock', 11)}<span>${show.time ? esc(show.time) + (show.overnight ? ' +1' : '') : 'A definir'} ${esc(show.artist)}</span></span>`).join('');
      return `<button class="day ${date.slice(0, 7) !== ui.month ? 'adjacent' : ''} ${date === ui.day ? 'chosen' : ''}" aria-label="${esc(full)}" aria-pressed="${date === ui.day}" tabindex="${date === ui.day ? 0 : -1}" data-action="day" data-date="${date}">
        <span class="day-number">${Number(date.slice(-2))}<span class="day-icons">${attention ? '<span class="attention">' + icon('alert', 15) + '</span>' : ''}${restrictions.length ? '<span class="unavailable">' + icon('block', 15) + '</span>' : ''}</span></span>
        <span class="day-details">${info}${day.length > 4 ? '<span class="day-more">+' + (day.length - 4) + ' apresentações</span>' : ''}
          ${restrictions.map(block => '<span class="calendar-event unavailable"><span>' + esc(block.artist) + ' · Indisponível</span></span>').join('')}</span>
        <span class="day-dots" aria-hidden="true">${day.slice(0, 4).map(show => '<i class="' + status(show) + '"></i>').join('')}</span>
      </button>`;
    }).join('')}</div>
    <div class="legend"><span>${badge('confirmed')} ${badge('negotiation')} ${blockedTag}</span>${attentionTag('Atenção')}</div>
  </section>`;
}

export function agendaView(state, ui, visible) {
  const filtered = visible.filter(show => show.phase === 'active' && (!ui.agendaArtist || show.artist === ui.agendaArtist) &&
    (!ui.agendaStatus || status(show) === ui.agendaStatus));
  const alerts = new Map(filtered.map(show => [show.id, radar(show, visible).filter(needsAttention)]));
  const ownArtist = ROLES[ui.role].artist;
  const blocks = state.unavailability.filter(block => (!ownArtist || ownArtist === block.artist) &&
    (!ui.agendaArtist || ui.agendaArtist === block.artist));
  const selectedDay = dayShows(filtered, ui.day);
  const monthDays = [...new Set([...filtered, ...blocks].filter(item => item.date?.startsWith(ui.month)).map(item => item.date))].sort();
  const program = (date, shows) => {
    const restrictions = blocks.filter(block => block.date === date);
    return `
      ${shows.map(show => agendaCard(show, alerts, visible, state)).join('')}
      ${restrictions.map(block => `<article class="restriction">${icon('block', 18)}<div><strong>${esc(block.artist)} · Indisponível</strong><p>Dia inteiro · restrição de disponibilidade</p></div></article>`).join('')}
      ${!shows.length && !restrictions.length ? empty('Nenhuma apresentação', 'Escolha outro dia ou revise os filtros.') : ''}`;
  };
  const dayPanel = `<section class="panel day-panel" aria-labelledby="day-title">
    <header class="day-heading"><p class="eyebrow">${shortDate(ui.day)} · ${formatDate(ui.day, { weekday: 'long' })}</p>
      <h2 id="day-title" tabindex="-1">Programação do dia</h2><p>${selectedDay.length} ${selectedDay.length === 1 ? 'apresentação' : 'apresentações'} · ${selectedDay.filter(show => show.confirmedWith).length} confirmadas</p></header>
    <div class="day-list">${program(ui.day, selectedDay)}</div>
  </section>`;
  return `
    ${heading('Agenda', ownArtist ? 'Suas apresentações e negociações em andamento.' : 'Compromissos, negociações e disponibilidade.', newLink(ui.role, ui.day), capital(dateLong(ui.day)))}
    ${ui.role === 'manager' ? '<p class="notice">Gestor · visão comum da Agenda. Campos e alçadas contextuais aguardam validação.</p>' : ''}
    <div class="agenda-tools">
      <div class="month-tools">
        <button class="button secondary icon-button" aria-label="Período anterior" data-action="period" data-step="-1">${icon('left')}</button>
        <h2>${ui.view === 'day' ? formatDate(ui.day, { day: 'numeric', month: 'short', year: 'numeric' }) : capital(formatDate(ui.month + '-01', { month: 'long' })) + ' ' + ui.month.slice(0, 4)}</h2>
        <button class="button secondary icon-button" aria-label="Próximo período" data-action="period" data-step="1">${icon('right')}</button>
        <button class="button quiet" data-action="today" title="Retornar a 2 de dezembro de 2026">Dia de teste</button>
      </div>
      <div class="agenda-controls">
        <div class="filters agenda-filters">
          ${ownArtist ? '' : select('agendaArtist', option('', 'Todos os artistas', ui.agendaArtist) + options(ARTISTS, ui.agendaArtist), 'aria-label="Filtrar artista" data-filter')}
          ${select('agendaStatus', option('', 'Agenda ativa', ui.agendaStatus) + ['confirmed', 'negotiation'].map(key => option(key, LABELS[key], ui.agendaStatus)).join(''), 'aria-label="Filtrar situação na Agenda" data-filter')}
        </div>
        <div class="segmented" role="group" aria-label="Visualização">
          ${[['month', 'Mês'], ['day', 'Dia'], ['list', 'Lista']].map(([key, value]) => `<button aria-pressed="${ui.view === key}" data-action="view" data-view="${key}">${value}</button>`).join('')}
        </div>
      </div>
    </div>
    ${ui.view === 'month' ? '<div class="agenda-layout">' + calendar(ui, filtered, blocks, alerts) + dayPanel + '</div>'
      : ui.view === 'day' ? dayPanel
      : '<section class="panel agenda-list"><h2>Programação do mês</h2>' + (monthDays.length
        ? monthDays.map(date => `<section class="list-day"><h3>${capital(dateLong(date))}</h3><div class="list-grid">${program(date, dayShows(filtered, date))}</div></section>`).join('')
        : empty('Nenhuma apresentação neste mês', 'Mude o período ou revise os filtros.')) + '</section>'}
    <p class="agenda-foot">Data comercial · D+1 indica madrugada seguinte. Indisponibilidade é uma restrição distinta do radar entre Shows.</p>`;
}

const displayPrice = (deal, show) => show.price == null && deal.shows.length > 1 && deal.total != null ?
  'Não atribuído' : money(show.price);
const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');

export function commercialView(state, ui, shows) {
  const query = normalize(ui.query.trim());
  const own = shows.flatMap(show => {
    const deal = state.deals.find(item => item.id === show.dealId);
    if (!canRead(ui.role, deal)) return [];
    return [{ show, deal, client: state.clients.find(item => item.id === deal.clientId)?.name }];
  });
  const group = show => show.phase === 'active' ? (show.date ? 'active' : 'undated') : 'history';
  const groups = [['active', 'Em andamento'], ['undated', 'Sem data'], ['history', 'Histórico']];
  const rows = own.filter(({ show, client }) => group(show) === ui.commercialGroup &&
    (!ui.commercialStatus || ui.commercialStatus === status(show)) && (!ui.commercialArtist || ui.commercialArtist === show.artist) &&
    (!ui.commercialOwner || ui.commercialOwner === show.owner) &&
    (!query || normalize([show.title, show.artist, show.city, client].filter(Boolean).join(' ')).includes(query)))
    .sort(({ show: a }, { show: b }) => (a.date || a.priorSchedule?.date || '9999').localeCompare(b.date || b.priorSchedule?.date || '9999') || bySchedule(a, b));
  const admin = ui.role === 'admin';
  const codes = ui.commercialGroup === 'history' ? ['postponed', 'canceled', 'expired', 'historical'] : ['negotiation', 'confirmed'];
  return `
    ${heading('Comercial', 'Negociações e Shows em um só espaço.', newLink(ui.role), 'Operação comercial')}
    <section class="panel commercial" aria-label="Negociações e Shows">
      <div class="commercial-tabs" role="group" aria-label="Visão comercial">
        ${groups.map(([key, label]) => `<button type="button" aria-pressed="${ui.commercialGroup === key}" data-action="commercial-group" data-group="${key}">${label}${ui.commercialGroup === key ? '<span class="count">' + own.filter(({ show }) => group(show) === key).length + '</span>' : ''}</button>`).join('')}
      </div>
      <div class="filters commercial-filters">
        <label class="search">${icon('search')}<input name="query" value="${esc(ui.query)}" type="search" placeholder="Buscar evento, artista ou cliente" aria-label="Buscar evento, artista ou cliente" data-filter></label>
        ${select('commercialArtist', option('', 'Todos os artistas', ui.commercialArtist) + options(ARTISTS, ui.commercialArtist), 'aria-label="Filtrar artista comercial" data-filter')}
        ${select('commercialStatus', option('', 'Todas as situações', ui.commercialStatus) + codes.map(key => option(key, LABELS[key], ui.commercialStatus)).join(''), 'aria-label="Filtrar situação comercial" data-filter')}
        ${admin ? select('commercialOwner', option('', 'Todos os vendedores', ui.commercialOwner) + Object.keys(ROLES).filter(key => ROLES[key].seller).map(key => option(key, seller(key), ui.commercialOwner)).join(''), 'aria-label="Filtrar vendedor responsável" data-filter') : ''}
      </div>
      ${rows.length ? `<table class="commercial-list"><thead><tr><th scope="col">Show / artista</th><th scope="col">Data comercial</th><th scope="col">Contratante</th><th scope="col" class="row-value">Valor comercial</th><th scope="col">Situação</th>${admin ? '<th scope="col">Responsável</th>' : ''}<th scope="col" class="row-arrow"><span class="sr-only">Abrir</span></th></tr></thead><tbody>
        ${rows.map(({ show, deal, client }) => `<tr class="commercial-row"><td class="row-title"><a href="#show/${esc(show.id)}">${esc(show.title)}</a>
          <small>${esc(show.artist)}${show.city ? ' · ' + esc(show.city) : ''}</small></td>
          <td class="commercial-date">${show.date ? formatDate(show.date) : show.priorSchedule?.date ? '<small>Anterior · ' + formatDate(show.priorSchedule.date) + '</small>' : 'Sem data'}${show.date ? '<small>' + localTime(show) + '</small>' : ''}</td>
          <td class="row-client">${esc(client || 'A definir')}</td><td class="row-value">${displayPrice(deal, show)}</td>
          <td class="row-status">${badge(status(show))}${radar(show, shows).some(needsAttention) ? attentionTag('Atenção') : ''}</td>
          ${admin ? '<td class="row-owner">' + seller(show.owner) + '</td>' : ''}
          <td class="row-arrow"><a href="#show/${esc(show.id)}" tabindex="-1" aria-hidden="true">${icon('right', 17)}</a></td></tr>`).join('')}
      </tbody></table>` : empty('Nenhum resultado', 'Ajuste a busca ou selecione outra visão.')}
      <p class="table-foot">${rows.length} ${rows.length === 1 ? 'apresentação' : 'apresentações'}</p>
    </section>`;
}

const dateField = (name, value, attrs = '') => input(name, isDate(value) ? formatDate(value) : value,
  'type="text" inputmode="numeric" autocomplete="off" placeholder="DD/MM/AAAA" maxlength="10" data-mask="date" ' + attrs);
const timeField = (name, value, attrs = '') => input(name, value,
  'type="text" inputmode="numeric" autocomplete="off" placeholder="HH:MM" maxlength="5" data-mask="time" ' + attrs);

export function scheduleFields(show, prefix = '') {
  return `<div class="field-grid schedule-grid">
    ${field('Data comercial', dateField(prefix + 'date', show.date, 'data-schedule'))}
    ${field('Horário da apresentação', timeField(prefix + 'time', show.time, 'data-schedule'))}
    ${field('Duração em minutos', input(prefix + 'duration', show.duration, 'type="number" min="1" max="1440" placeholder="Opcional" data-schedule'))}
  </div>
  <div class="night-settings">${check(prefix + 'overnight', show.overnight, 'Madrugada seguinte', 'data-schedule')}
    <p class="help" data-night>${nightHint(show)}</p></div>`;
}

export function nightHint(show) {
  if (isDate(show.date) && isTime(show.time) && show.overnight) return 'Data efetiva: <strong>' + formatDate(effectiveDate(show)) + ' às ' + esc(show.time) + '</strong>. A data comercial permanece ' + formatDate(show.date) + '.';
  if (isTime(show.time) && suggestsOvernight(show.time)) return 'Se a apresentação acontecer depois da meia-noite do evento, marque Madrugada seguinte.';
  return 'Deixe o horário em branco se ainda estiver a definir.';
}

export function locationFields(show, state, prefix = '') {
  return `<div class="field-grid">
    ${field('Local compartilhado', select(prefix + 'venueId', option('', 'Selecionar local', show.venueId) +
      state.venues.map(venue => option(venue.id, venue.name, show.venueId)).join(''), 'data-venue'))}
    ${field('Cidade', input(prefix + 'city', show.city, 'placeholder="Cidade · UF" data-schedule'))}
    ${field('Endereço deste Show', input(prefix + 'address', show.address, 'placeholder="Opcional"'))}
    ${field('Contato deste Show', input(prefix + 'contact', show.contact, 'placeholder="Opcional"'))}
  </div>`;
}

function radarBox(show, candidates, state, editor = false, compact = false) {
  const tracking = editor ? 'data-form-radar ' + (!isDate(show.date) || !show.artist ? 'hidden' : '') : '';
  const content = radarContent(show, candidates, state, compact, compact);
  if (!content && compact) return '';
  return `<section class="editor-radar" ${tracking}><h3>${icon('alert', 17)} Radar de agenda</h3>${compact ? '' : '<p class="help">O primeiro fechamento legítimo tem prioridade. Até 3 h entre o fim e o próximo início é uma referência de teste. Avisos entre Shows são informativos.</p>'}
    <div data-radar>${content}</div>
  </section>`;
}

export function newView(state, ui, visible) {
  const draft = ui.draft;
  return `
    <a href="#comercial" class="back-link">${icon('back', 16)} Comercial</a>
    ${heading('Nova negociação', 'Registre o que já sabe e complete os detalhes conforme a negociação avançar.')}
    <form id="new-form" class="editor" novalidate>
      <section class="panel edit-section"><h2>Acordo comercial</h2><p>Reaproveite um cliente da carteira do vendedor responsável.</p>
        <div class="field-grid">
          ${ui.role === 'admin' ? field('Vendedor responsável', select('owner', Object.keys(ROLES).filter(key => ROLES[key].seller).map(key => option(key, seller(key), draft.owner)).join(''))) : ''}
          ${field('Cliente da carteira', select('clientId', option('', 'Definir depois', draft.clientId) + clientsFor(state, draft.owner).map(client => option(client.id, client.name, draft.clientId)).join('')))}
          ${draft.shows.length > 1 ? field('Valor global negociado (R$)', input('total', draft.total, 'inputmode="decimal" placeholder="Opcional"')) : ''}
        </div>
        ${field('Condições negociadas', '<textarea name="terms" rows="2" placeholder="Opcional">' + esc(draft.terms) + '</textarea>')}
      </section>
      ${draft.shows.map((show, index) => {
        const prefix = 's' + index + '-';
        return `<section class="panel edit-section show-editor" data-editor="${index}">
          <div class="section-head"><div><h2>Apresentação${draft.shows.length > 1 ? ' ' + (index + 1) : ''}</h2><p>Evento e artista identificam o Show. Os demais campos podem ficar em aberto.</p></div>
          ${index ? '<button type="button" class="button quiet" data-action="remove-show" data-index="' + index + '">Remover</button>' : ''}</div>
          <div class="field-grid">
            ${field('Nome do evento', input(prefix + 'title', show.title, 'required placeholder="Ex.: Festival Tempo Azul" maxlength="100"'))}
            ${field('Artista', select(prefix + 'artist', option('', 'Selecionar artista', show.artist) + options(ARTISTS, show.artist), 'required data-schedule'))}
          </div>
          ${scheduleFields(show, prefix)}
          ${radarBox(show, visible.concat(draft.shows), state, true)}
          ${locationFields(show, state, prefix)}
          <div class="field-grid">
            ${field('Valor comercial individual (R$)', input(prefix + 'price', show.price, 'inputmode="decimal" placeholder="Opcional"'))}
            ${field('Valor autorizado do artista (R$)', input(prefix + 'artistValue', show.artistValue, 'inputmode="decimal" placeholder="Opcional"'))}
          </div>
        </section>`;
      }).join('')}
      <button type="button" class="button secondary add-show" data-action="add-show">${icon('plus')} Adicionar outra apresentação</button>
      <p class="form-error" role="alert" hidden></p>
      <div class="editor-actions"><a class="button secondary" href="#comercial">Voltar</a><button class="button primary">Salvar negociação</button></div>
    </form>`;
}

export function summaryView(state, ui, show, deal, visible) {
  if (!show) return deniedView('Esta apresentação está fora do escopo deste perfil.', 'agenda');
  return `
    <a href="#agenda" class="back-link">${icon('back', 16)} Agenda</a>
    ${heading(esc(show.title), esc(show.artist), canRead(ui.role, deal)
      ? `<a class="button primary" href="#show/${esc(show.id)}">Abrir ficha comercial ${icon('arrow')}</a>` : '')}
    <section class="panel edit-section summary-detail">
      ${badge(show.status)}
      <dl class="facts">
        <div><dt>Data comercial</dt><dd>${formatDate(show.date)}</dd></div>
        <div><dt>Horário da apresentação</dt><dd>${localTime(show)}</dd></div>
        ${show.overnight ? '<div><dt>Data efetiva</dt><dd>' + formatDate(effectiveDate(show)) + '</dd></div>' : ''}
        <div><dt>Cidade</dt><dd>${esc(show.city || 'A definir')}</dd></div>
        <div><dt>Vendedor responsável</dt><dd>${seller(show.owner)}</dd></div>
        ${ROLES[ui.role].artist ? '<div><dt>Meu valor autorizado</dt><dd>' + money(show.artistValue) + '</dd></div>' : ''}
      </dl>
      ${radarBox(show, visible, state, false, true)}
    </section>`;
}

export function deniedView(message, area) {
  return heading('Acesso restrito', message,
    `<a class="button secondary" href="#${area}">${icon('back')} Voltar à ${area === 'agenda' ? 'Agenda' : 'lista'}</a>`);
}

function evidenceView(deal, show) {
  const historical = show.phase === 'expired';
  const activeShows = historical ? [show] : deal.shows.filter(item => item.phase === 'active');
  const allowSignal = activeShows.some(item => !item.confirmedWith);
  const labels = entries => entries.map(id => deal.shows.find(item => item.id === id)?.title).filter(Boolean).join(', ');
  return `
    <section class="detail-section" id="confirmation">
      <h2 tabindex="-1">Confirmação e documentos</h2>
      <p>${historical ? 'Registre um fato ocorrido na data histórica. A apresentação fica fora da Agenda ativa.' : 'Sinal ocorrido ou contrato assinado são as duas vias de confirmação.'}</p>
      ${deal.evidence.length ? '<ul class="evidence-list">' + deal.evidence.map(entry => `
        <li><div class="evidence-summary"><span class="evidence-icon">${icon(entry.type === 'signal' ? 'check' : 'file')}</span><div><strong>${entry.type === 'signal' ? 'Sinal informado · ' + money(entry.amount) : 'Contrato assinado · simulado'}</strong>
          <p>${entry.type === 'signal' ? formatDate(entry.paidAt) : esc(entry.file)} · ${seller(entry.by)} · ${esc(new Date(entry.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</p>
          <p>Abrange ${esc(labels(entry.scope))}${entry.historical ? ' · registro histórico' : ''}</p>
          ${entry.note ? '<p>' + esc(entry.note) + '</p>' : ''}
          ${entry.type === 'signal' && entry.file ? '<p>Anexo de teste · ' + esc(entry.file) + '</p>' : ''}
          ${entry.type === 'signal' ? `<p class="${entry.check === 'missing' ? 'attention-text' : ''}">${entry.check === 'missing' ? 'Sinal não localizado · compromisso preservado' : 'Aguardando conferência'} · sem baixa de caixa</p>
          <button type="button" class="button quiet" data-action="signal-check" data-id="${entry.id}" data-next="${entry.check === 'missing' ? 'pending' : 'missing'}">${entry.check === 'missing' ? 'Simular nova conferência' : 'Simular sinal não localizado'}</button>` : ''}
        </div></div></li>`).join('') + '</ul>' : '<p class="help">Nenhuma evidência registrada.</p>'}
      <div class="actions evidence-actions">
        ${allowSignal ? '<button class="button primary" type="button" data-action="evidence-panel" data-panel="signal">Informar sinal</button>' : ''}
        ${activeShows.length ? '<button class="button secondary" type="button" data-action="evidence-panel" data-panel="contract">Anexar contrato assinado</button>' : ''}
        <button class="button quiet" type="button" data-action="draft-contract">${icon('file', 16)} Gerar rascunho de teste</button>
      </div>
      ${['signal', 'contract'].map(type => {
        const eligible = type === 'signal' && !allowSignal ? [] : activeShows;
        if (!eligible.length) return '';
        return `<form class="context-form evidence-form" data-form="${type}" data-historical="${historical}" hidden novalidate>
          <h3>${type === 'signal' ? 'Sinal informado' : 'Contrato assinado sintético'}</h3>
          ${activeShows.length > 1 ? `<fieldset class="scope"><legend>Apresentações abrangidas</legend>
            <button class="button quiet" type="button" data-action="all-scope">Selecionar todas as ativas</button>
            ${eligible.map(item => `<label class="check"><input type="checkbox" name="scope" value="${esc(item.id)}" ${item.id === show.id ? 'checked' : ''}><span>${esc(item.title)} · ${LABELS[status(item)]}</span></label>`).join('')}</fieldset>`
            : `<input type="hidden" name="scope" value="${eligible[0].id}">`}
          ${type === 'signal' ? `<div class="field-grid">
            ${field('Valor do sinal ocorrido (R$)', input('amount', '', 'required inputmode="decimal" placeholder="0,00"'))}
            ${field('Data do pagamento', dateField('paidAt', '', 'required'))}
          </div>
            ${field('Comprovante de teste (opcional)', '<input type="file" name="file">')}
            ${field('Observação (opcional)', '<textarea name="note" rows="2"></textarea>')}`
          : `${field('Arquivo assinado de teste', '<input type="file" name="file">')}
            <button type="button" class="button quiet" data-action="sample-contract">Usar arquivo assinado de exemplo</button>
            <p data-file-name class="help"></p>
            ${check('signed', false, 'O arquivo representa um contrato assinado nesta simulação.')}`}
          <p class="form-error" role="alert" hidden></p>
          <div class="actions"><button class="button secondary" type="button" data-action="close-panel">Voltar</button>
            <button class="button primary">${type === 'signal' ? 'Registrar sinal' : 'Vincular contrato'}</button></div>
        </form>`;
      }).join('')}
    </section>`;
}

function timeline(deal, show) {
  const entries = [...show.history, ...deal.history].sort((a, b) => b.at.localeCompare(a.at));
  return `<section class="panel edit-section"><h2>Histórico</h2><ol class="timeline">
    ${entries.map(item => `<li><strong>${esc(item.label)}</strong>
      <small>${seller(item.by)} · ${esc(new Date(item.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</small>
      ${item.detail ? '<p>' + esc(item.detail) + '</p>' : ''}</li>`).join('')}
  </ol></section>`;
}

const fact = (label, value, large = false) => `<div><dt>${label}</dt><dd${large ? ' class="large"' : ''}>${value}</dd></div>`;
const fieldMoney = value => value == null ? '' : (value / 100).toFixed(2).replace('.', ',');

function agreementPanel(state, deal, show) {
  const client = state.clients.find(item => item.id === deal.clientId);
  const packet = deal.shows.length > 1;
  const value = displayPrice(deal, show);
  return `<section class="panel deal-panel" aria-labelledby="deal-heading">
    <div class="value-block"><p>${packet ? 'Valor global negociado' : 'Valor comercial acordado'}</p>
      <strong>${packet ? money(deal.total) : value}</strong><span class="badge neutral">${packet ? 'Pacote comercial' : 'Acordo individual'}</span></div>
    <div class="deal-body">
      <h2 id="deal-heading" tabindex="-1">Acordo comercial</h2>
      <dl class="facts">
        ${fact('Cliente da carteira', esc(client?.name || 'A definir'))}
        ${packet ? fact('Valor comercial desta apresentação', value) : ''}
        ${fact('Valor autorizado do artista', money(show.artistValue))}
        ${fact('Vendedor responsável', seller(deal.owner))}
        ${deal.terms ? fact('Condições negociadas', esc(deal.terms)) : ''}
      </dl>
      <details class="inline-edit"><summary>${icon('edit', 15)} Editar acordo</summary>
        <form data-form="agreement" class="context-form" novalidate>
          <p class="help">${packet ? 'Cliente, condições e valor global valem para o acordo. Os campos individuais valem para esta apresentação. ' : ''}O histórico, os documentos e os sinais registrados são preservados.</p>
          ${field('Cliente da carteira', select('clientId', option('', 'A definir', deal.clientId) + clientsFor(state, deal.owner).map(item => option(item.id, item.name, deal.clientId)).join('')))}
          ${packet ? field('Valor global negociado (R$)', input('total', fieldMoney(deal.total), 'inputmode="decimal"')) : ''}
          ${field('Valor comercial individual (R$)', input('price', fieldMoney(show.price), 'inputmode="decimal"'))}
          ${field('Valor autorizado do artista (R$)', input('artistValue', fieldMoney(show.artistValue), 'inputmode="decimal"'))}
          ${field('Condições negociadas', '<textarea name="terms" rows="2">' + esc(deal.terms) + '</textarea>')}
          <p class="form-error" role="alert" hidden></p><button class="button primary">Salvar acordo</button>
        </form>
      </details>
      ${packet ? `<div class="siblings"><h3>Apresentações do acordo</h3>${deal.shows.map(item =>
        `<a href="#show/${esc(item.id)}" ${item.id === show.id ? 'aria-current="page"' : ''}><strong>${esc(item.title)}</strong>${badge(status(item))}</a>`).join('')}</div>` : ''}
    </div>
  </section>`;
}

function phasePanel(show) {
  const actions = show.phase === 'active' ? [['postponed', 'Adiar apresentação'], ['canceled', 'Cancelar apresentação']]
    : ['postponed', 'expired'].includes(show.phase) ? [['active', show.phase === 'expired' ? 'Recuperar negociação' : 'Reagendar apresentação']] : [];
  const prior = show.priorSchedule ?? show;
  return actions.length ? `<section class="panel edit-section phase-panel"><h2 id="phase-heading" tabindex="-1">Situação da apresentação</h2>
    ${actions.map(([action, label]) => `<details class="inline-edit"><summary>${label}</summary>
      <form class="context-form" data-form="phase" ${action === 'active' ? 'data-editor="phase"' : ''} novalidate>
        <input type="hidden" name="phase" value="${action}">
        ${action === 'active' ? `<p>Data anterior: ${formatDate(prior.date)}. ${show.phase === 'expired' ? 'Informe outra data ou deixe a data a definir. Para registrar um fato na data anterior, use o fechamento histórico.' : show.confirmedWith ? 'Informe a data novamente acordada. A confirmação será preservada.' : 'Informe a nova data se já estiver acordada.'}</p>
          ${scheduleFields({})}
          ${show.phase === 'postponed' && prior.date ? check('retainDate', false, 'A data anterior foi novamente acordada.') : ''}
          <div data-radar></div>`
          : '<p>A apresentação sai da programação ativa. A ficha, as evidências e as demais apresentações são preservadas.</p>'}
        ${field('Observação (opcional)', '<textarea name="note" rows="2"></textarea>')}
        <p class="form-error" role="alert" hidden></p>
        <button class="button ${action === 'canceled' ? 'danger' : 'primary'}">${action === 'active' ? (show.phase === 'expired' ? 'Salvar recuperação' : 'Salvar reagendamento') : 'Confirmar ' + (action === 'canceled' ? 'cancelamento' : 'adiamento')}</button>
      </form></details>`).join('')}</section>` : '';
}

export function detailView(state, deal, show, visible) {
  const venue = state.venues.find(item => item.id === show.venueId);
  const title = esc(show.title);
  const currentStatus = status(show);
  const packet = deal.shows.length > 1;
  const historical = ['expired', 'historical', 'canceled'].includes(show.phase);
  return `
    <a class="back-link" href="#comercial">${icon('left', 16)} Comercial</a>
    <header class="page-heading detail-intro">
      <div><div class="titleline"><h1 tabindex="-1">${title}</h1>${badge(currentStatus)}</div>
      <p>${esc(show.artist)}${show.city ? ' · ' + esc(show.city) : ''} · ${seller(deal.owner)}</p></div>
      <div class="detail-actions">
        ${currentStatus === 'negotiation' ? '<button type="button" class="button primary" data-action="jump-confirm">Confirmar Show</button>' :
          show.phase === 'expired' ? '<button type="button" class="button secondary" data-action="jump-confirm">Registrar fechamento histórico</button>' : ''}
        <a class="button ${currentStatus === 'confirmed' ? 'primary' : 'secondary'}" href="#resumo/${esc(show.id)}">Ver resumo na Agenda ${icon('arrow', 15)}</a>
      </div>
    </header>
    <div class="mobile-value"><span>${packet ? 'Valor global negociado' : 'Valor comercial acordado'}</span>
      <strong>${packet ? money(deal.total) : displayPrice(deal, show)}</strong></div>
    <div class="detail-layout">
      <div class="panel detail-body">
        <section class="detail-section">
          <h2 id="schedule-heading" tabindex="-1">Data e horário</h2>
          <dl class="facts schedule-summary">
            ${fact(historical ? 'Data comercial histórica' : 'Data comercial', formatDate(show.date), true)}
            ${fact('Apresentação', localTime(show) + (show.overnight ? '<small>Data efetiva · ' + formatDate(effectiveDate(show)) + '</small>' : ''), true)}
            ${fact('Duração prevista', show.duration ? show.duration + ' min' : 'A definir')}
          </dl>
          ${show.priorSchedule?.date ? '<p class="help">Data anterior · ' + formatDate(show.priorSchedule.date) + '</p>' : ''}
          ${show.phase === 'active' ? radarBox(show, visible, state, false, true) : ''}
          ${show.phase !== 'postponed' && show.phase !== 'expired' ? `<details class="inline-edit"><summary>${icon('edit', 16)} Editar data e horário</summary>
            <form class="context-form" data-form="schedule" data-editor="detail" novalidate>
              ${scheduleFields(show)}
              <div data-radar>${radarContent(show, visible, state)}</div>
              <p class="form-error" role="alert" hidden></p>
              <div class="actions"><button class="button primary">Salvar horário</button></div>
            </form>
          </details>` : ''}
          ${show.confirmedWith && ['active', 'postponed', 'historical'].includes(show.phase) ? `<details class="inline-edit"><summary>Corrigir data de fato ocorrido</summary>
            <form class="context-form" data-form="historical-schedule" novalidate>
              <p>Use para corrigir a data de uma apresentação anterior ao dia de teste. A ficha ficará no Histórico, com o mesmo ID e as evidências originais.</p>
              ${scheduleFields({})}
              ${field('Observação (opcional)', '<textarea name="note" rows="2"></textarea>')}
              <p class="form-error" role="alert" hidden></p>
              <button class="button secondary">Registrar correção histórica</button>
            </form>
          </details>` : ''}
        </section>
        <section class="detail-section">
          <h2 id="location-heading" tabindex="-1">Local e contato</h2>
          <dl class="facts">
            ${fact('Local', esc(venue?.name || 'A definir') + (show.city ? '<small>' + esc(show.city) + '</small>' : ''))}
            ${fact('Contato operacional', esc(show.contact || 'A definir'))}
            ${fact('Endereço do Show', esc(show.address || 'A definir'))}
          </dl>
          <details class="inline-edit"><summary>${icon('edit', 16)} Editar local e contato</summary>
            <form class="context-form" data-form="location">
              <p class="help">Estas alterações valem somente para esta apresentação.</p>
              ${locationFields(show, state)}
              <p class="form-error" role="alert" hidden></p>
              <div class="actions"><button class="button primary">Salvar local e contato</button></div>
            </form>
          </details>
        </section>
        ${evidenceView(deal, show)}
        <section class="detail-section">
          <h2 id="identity-heading" tabindex="-1">Identificação</h2>
          <dl class="facts">${fact('Evento', title)}${fact('Artista', esc(show.artist))}</dl>
          <details class="inline-edit"><summary>${icon('edit', 16)} Editar nome do evento</summary>
            <form class="context-form" data-form="identity" novalidate>
              ${field('Nome do evento', input('title', show.title, 'maxlength="100"'))}
              <p class="form-error" role="alert" hidden></p>
              <button class="button primary">Salvar nome do evento</button>
            </form>
          </details>
        </section>
      </div>
      <aside class="detail-side">
        ${agreementPanel(state, deal, show)}
        ${timeline(deal, show)}
        ${phasePanel(show)}
      </aside>
    </div>`;
}
