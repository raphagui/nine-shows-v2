import {
  ARTISTS, LABELS, ROLES, addDays, canRead, canSell, clock, clientsFor, effectiveDate,
  formatDate, money, radar, status, suggestsOvernight,
} from './domain.mjs';

const paths = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  case: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18M11 13v2h2v-2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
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
const heading = (title, description, action = '') => `
  <header class="page-heading"><div><h1 tabindex="-1">${title}</h1><p>${description}</p></div>${action}</header>`;
const empty = (title, line) => `<div class="empty">${icon('calendar', 24)}<strong>${title}</strong><p>${line}</p></div>`;

export function shell(content, route, role, flash) {
  const isAgenda = ['agenda', 'resumo'].includes(route);
  const active = value => value ? ' class="nav-link current" aria-current="page"' : ' class="nav-link"';
  return `
    <aside class="sidebar">
      <a href="#agenda" class="brand" aria-label="Nine Shows, início"><span class="brand-symbol"><i></i><i></i><i></i></span><span>Nine<span class="brand-accent">.</span><small>Shows</small></span></a>
      <nav aria-label="Áreas de trabalho">
        <a href="#agenda"${active(isAgenda)}>${icon('calendar')} Agenda</a>
        ${canSell(role) ? `<a href="#comercial"${active(!isAgenda)}>${icon('case')} Comercial</a>` : ''}
      </nav>
      <div class="side-bottom">
        <small>Outras áreas</small>
        <span>Produção e Financeiro</span>
        <div class="lab-label">${icon('vial', 16)} Laboratório P01</div>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <span class="breadcrumb"><span>Nine Shows</span> ${icon('right', 14)} <strong>${isAgenda ? 'Agenda' : 'Comercial'}</strong></span>
        <a href="#agenda" class="mobile-brand" aria-label="Nine Shows, início">Nine<span>.</span></a>
        <div class="top-actions">
          <span class="synthetic"><i></i> Dados sintéticos</span>
          <details class="profile">
            <summary><span class="avatar">${ROLES[role].initials}</span><span class="profile-name">${ROLES[role].label}</span>${icon('right', 14)}</summary>
            <div class="profile-menu">
              <label class="field"><span>Perfil de teste</span><select id="role">${Object.entries(ROLES).map(([id, profile]) => option(id, profile.label + ' · ' + profile.name, role)).join('')}</select></label>
              <p>Simulação local de acesso. Produção e Financeiro ficam fora da P01.</p>
              <button type="button" class="button secondary" data-action="reset">Reiniciar dados sintéticos</button>
            </div>
          </details>
        </div>
      </header>
      <main id="main" tabindex="-1">
        ${flash ? '<div class="flash" role="status">' + icon('check') + esc(flash) + '</div>' : ''}
        ${content}
      </main>
    </div>
    <dialog id="reset-dialog"><form method="dialog">
      <h2>Reiniciar os dados?</h2><p>As alterações locais da demonstração serão descartadas e os cenários originais serão restaurados.</p>
      <div class="actions"><button class="button secondary" value="cancel" autofocus>Voltar</button><button class="button danger" value="reset">Reiniciar</button></div>
    </form></dialog>`;
}

const newLink = (role, date = '') => canSell(role) ? `
  <a class="button primary" href="#novo${date ? '/' + date : ''}">${icon('plus')} Nova negociação</a>` : '';

const radarTitle = { overlap: 'Possível sobreposição', near: 'Horários próximos', unknown: 'Compatibilidade a verificar', same: 'Mesmo dia · horários distintos' };

export function radarContent(show, candidates, variant, compact = false) {
  const entries = radar(show, candidates);
  const unavailable = variant.find(item => item.artist === show.artist &&
    (item.date === show.date || item.date === effectiveDate(show)));
  if (!entries.length && !unavailable) return compact ? '' : '<p class="help">Sem avisos para esta data e artista nos dados de teste.</p>';
  return `<div class="radar-list">
    ${entries.map(({ other, kind, differentCity }) => `<div class="radar-item ${kind}">
      ${icon(kind === 'same' ? 'calendar' : 'alert', 16)}
      <div><strong>${radarTitle[kind]}</strong><p>${esc(other.title)} · ${formatDate(other.date, { day: '2-digit', month: '2-digit' })} · ${localTime(other)} · ${LABELS[status(other)]} · ${seller(other.owner)}</p>
      ${differentCity ? '<p>Logística entre cidades a verificar · ' + esc(other.city) + '</p>' : ''}</div>
    </div>`).join('')}
    ${unavailable ? `<div class="radar-item unknown">${icon('alert', 16)}<div><strong>Indisponibilidade expressa · variante P01</strong><p>${esc(unavailable.note)} Nesta versão de teste, a indicação é informativa.</p></div></div>` : ''}
  </div>`;
}

function dayShows(shows, date) {
  return shows.filter(show => show.date === date).sort((a, b) => {
    const timestamp = item => item.time ? (item.overnight ? '1' : '0') + item.time : '2';
    return timestamp(a).localeCompare(timestamp(b)) || a.title.localeCompare(b.title);
  });
}

function agendaCard(show, candidates, state) {
  const alerts = radar(show, candidates);
  const attention = alerts.some(alert => alert.kind !== 'same' || alert.differentCity);
  return `
    <article class="agenda-card ${status(show)}">
      <div class="agenda-card-top"><div class="time">${icon('clock', 14)} ${localTime(show)}</div>${badge(status(show))}</div>
      <a class="event-link" href="#resumo/${esc(show.id)}">${esc(show.title)} ${icon('arrow', 15)}</a>
      <div class="agenda-meta">${esc(show.artist)}${show.city ? ' · ' + esc(show.city) : ''}</div>
      ${attention ? `<details class="row-radar"><summary>${icon('alert', 15)} ${alerts.some(alert => alert.kind === 'overlap') ? 'Possível sobreposição' : 'Atenção na agenda'}</summary>${radarContent(show, candidates, state.unavailability, true)}</details>` : ''}
    </article>`;
}

function calendar(ui, shows) {
  const first = ui.month + '-01';
  const initial = (new Date(first + 'T12:00Z').getUTCDay() + 6) % 7;
  const offset = addDays(first, -initial);
  const nextMonth = addDays(first, 32).slice(0, 7);
  const last = Number(addDays(nextMonth + '-01', -1).slice(-2));
  const days = Array.from({ length: Math.ceil((initial + last) / 7) * 7 }, (_, i) => addDays(offset, i));
  return `
    <section class="panel calendar" aria-label="Calendário mensal">
      <div class="weekdays">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(day => '<span>' + day + '</span>').join('')}</div>
      <div class="month-grid">${days.map(date => {
        const day = dayShows(shows, date);
        const full = dateLong(date) + ', ' + day.length + (day.length === 1 ? ' apresentação' : ' apresentações');
        const info = day.slice(0, 2).map(show => `<span class="calendar-event ${status(show)}"><i></i><span>${esc(show.time || '')}${show.overnight ? ' +1' : ''} ${esc(show.title)}</span></span>`).join('');
        return `<button class="day ${date.slice(0, 7) !== ui.month ? 'adjacent' : ''} ${date === ui.day ? 'chosen' : ''}" aria-label="${esc(full)}" aria-pressed="${date === ui.day}" tabindex="${date === ui.day ? 0 : -1}" data-action="day" data-date="${date}">
          <span class="day-number">${Number(date.slice(-2))}</span>
          <span class="day-details">${info}${day.length > 2 ? '<span class="day-more">+' + (day.length - 2) + ' apresentações</span>' : ''}</span>
          <span class="day-dots" aria-hidden="true">${day.slice(0, 3).map(show => '<i class="' + status(show) + '"></i>').join('')}</span>
        </button>`;
      }).join('')}</div>
      <div class="legend">${['confirmed', 'negotiation', 'postponed', 'canceled', 'expired'].map(badge).join('')}</div>
    </section>`;
}

export function agendaView(state, ui, visible) {
  const filtered = visible.filter(show => (!ui.agendaArtist || show.artist === ui.agendaArtist) &&
    (ui.agendaStatus ? status(show) === ui.agendaStatus : !['expired', 'canceled'].includes(status(show))));
  const month = formatDate(ui.month + '-01', { month: 'long', year: 'numeric' });
  const monthTitle = month[0].toLocaleUpperCase('pt-BR') + month.slice(1);
  const selectedDay = dayShows(filtered, ui.day);
  const monthDays = [...new Set(filtered.filter(show => show.date?.startsWith(ui.month)).map(show => show.date))].sort();
  const dayPanel = `<section class="panel day-panel" aria-labelledby="day-title">
    <header class="day-heading"><div class="day-tile"><span>${formatDate(ui.day, { month: 'short' }).replace('.', '')}</span><strong>${Number(ui.day.slice(-2))}</strong></div>
    <div><h2 id="day-title" tabindex="-1">Programação do dia</h2><p>${dateLong(ui.day)}</p></div></header>
    <div class="day-list">${selectedDay.length ? selectedDay.map(show => agendaCard(show, visible, state)).join('')
      : empty('Nenhuma apresentação', 'Escolha outro dia ou revise os filtros.')}</div>
  </section>`;
  return `
    <section class="hero"><div><h1 tabindex="-1">Agenda de Shows</h1><p>${ROLES[ui.role].artist ? 'Suas apresentações e negociações em andamento.' : 'Acompanhe apresentações, negociações e horários em um só lugar.'}</p></div>
      ${newLink(ui.role, ui.day)}</section>
    ${ui.role === 'manager' ? '<p class="notice">Gestor · visão comum da Agenda. Campos e alçadas contextuais aguardam validação.</p>' : ''}
    <div class="agenda-tools">
      <div class="month-tools">
        <button class="button secondary icon-button" aria-label="Período anterior" data-action="period" data-step="-1">${icon('left')}</button>
        <h2>${ui.view === 'day' ? formatDate(ui.day, { day: 'numeric', month: 'short', year: 'numeric' }) : monthTitle}</h2>
        <button class="button secondary icon-button" aria-label="Próximo período" data-action="period" data-step="1">${icon('right')}</button>
        <button class="button quiet" data-action="today" title="Retornar a 2 de dezembro de 2026">Dia de teste</button>
      </div>
      <div class="segmented" role="group" aria-label="Visualização">
        ${[['month', 'Mês'], ['day', 'Dia'], ['list', 'Lista']].map(([key, value]) =>
          `<button aria-pressed="${ui.view === key}" data-action="view" data-view="${key}">${value}</button>`).join('')}
      </div>
    </div>
    <div class="filters agenda-filters">
      ${select('agendaArtist', option('', 'Todos os artistas', ui.agendaArtist) + options(ARTISTS, ui.agendaArtist), 'aria-label="Filtrar artista" data-filter')}
      ${select('agendaStatus', option('', 'Agenda ativa', ui.agendaStatus) + Object.entries(LABELS).map(([key, value]) => option(key, value, ui.agendaStatus)).join(''), 'aria-label="Filtrar situação na Agenda" data-filter')}
    </div>
    ${ui.view === 'month' ? '<div class="agenda-layout">' + calendar(ui, filtered) + dayPanel + '</div>'
      : ui.view === 'day' ? dayPanel
      : '<section class="panel agenda-list"><h2>Programação do mês</h2>' + (monthDays.length
        ? monthDays.map(date => `<section class="list-day"><h3>${dateLong(date)}</h3><div class="list-grid">${dayShows(filtered, date).map(show => agendaCard(show, visible, state)).join('')}</div></section>`).join('')
        : empty('Nenhuma apresentação neste mês', 'Mude o período ou revise os filtros.')) + '</section>'}
    <p class="agenda-foot">${icon('clock', 15)} O calendário usa a data comercial. D+1 indica que a apresentação acontece na madrugada seguinte.</p>`;
}

export function commercialView(state, ui, shows) {
  const query = ui.query.trim().toLocaleLowerCase('pt-BR');
  const rows = shows.filter(show => {
    const deal = state.deals.find(item => item.id === show.dealId);
    const client = state.clients.find(item => item.id === deal.clientId);
    return canRead(ui.role, deal) &&
      (!ui.commercialStatus || (ui.commercialStatus === 'undated' ? !show.date : ui.commercialStatus === status(show))) &&
      (!query || [show.title, show.artist, show.city, client?.name].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR').includes(query));
  }).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  return `
    ${heading('Comercial', 'Encontre negociações e acompanhe os compromissos da sua carteira.', newLink(ui.role))}
    <section class="panel commercial" aria-label="Negociações e Shows">
      <div class="commercial-head"><h2>Negociações e Shows</h2><span>${rows.length} ${rows.length === 1 ? 'apresentação' : 'apresentações'}</span></div>
      <div class="filters commercial-filters">
        <label class="search">${icon('search')}<input name="query" value="${esc(ui.query)}" type="search" placeholder="Buscar evento, artista ou cliente" aria-label="Buscar evento, artista ou cliente" data-filter></label>
        ${select('commercialStatus', option('', 'Todas as situações', ui.commercialStatus) + Object.entries(LABELS).map(([key, value]) => option(key, value, ui.commercialStatus)).join('') + option('undated', 'Sem data', ui.commercialStatus), 'aria-label="Filtrar situação comercial" data-filter')}
      </div>
      ${rows.length ? `<div class="commercial-list">
        <div class="table-head"><span>Apresentação</span><span>Data comercial</span><span>Situação</span><span></span></div>
        ${rows.map(show => `<a class="commercial-row" href="#show/${esc(show.id)}">
          <span><strong>${esc(show.title)}</strong><small>${esc(show.artist)}${show.city ? ' · ' + esc(show.city) : ''}</small></span>
          <span class="commercial-date">${formatDate(show.date)} ${show.time ? '<small>' + localTime(show) + '</small>' : ''}</span>
          ${badge(status(show))}${icon('arrow', 16)}</a>`).join('')}
      </div>` : empty('Nenhum resultado', 'Ajuste a busca ou selecione outra situação.')}
    </section>`;
}

export function scheduleFields(show, prefix = '') {
  return `<div class="field-grid schedule-grid">
    ${field('Data comercial', input(prefix + 'date', show.date, 'type="date" data-schedule'))}
    ${field('Horário da apresentação', input(prefix + 'time', show.time, 'type="time" data-schedule'))}
    ${field('Duração em minutos', input(prefix + 'duration', show.duration, 'type="number" min="1" max="1440" placeholder="Opcional" data-schedule'))}
  </div>
  <div class="night-settings">${check(prefix + 'overnight', show.overnight, 'Madrugada seguinte', 'data-schedule')}
    <p class="help" data-night>${nightHint(show)}</p></div>`;
}

export function nightHint(show) {
  if (show.date && show.time && show.overnight) return 'Data efetiva: <strong>' + formatDate(effectiveDate(show)) + ' às ' + esc(show.time) + '</strong>. A data comercial permanece ' + formatDate(show.date) + '.';
  if (show.time && suggestsOvernight(show.time)) return 'Se a apresentação acontecer depois da meia-noite do evento, marque Madrugada seguinte.';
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

function radarBox(show, candidates, state, editor = false) {
  const tracking = editor ? 'data-form-radar ' + (!show.date || !show.artist ? 'hidden' : '') : '';
  return `<section class="editor-radar" ${tracking}><h3>${icon('alert', 17)} Radar de agenda</h3><p class="help">O primeiro fechamento legítimo tem prioridade. Intervalos de até 3 h aparecem como proximidade (referência de teste).</p>
    <div data-radar>${radarContent(show, candidates, state.unavailability)}</div>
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
      ${radarBox(show, visible, state)}
    </section>`;
}

export function deniedView(message, area) {
  return heading('Acesso restrito', message,
    `<a class="button secondary" href="#${area}">${icon('back')} Voltar à ${area === 'agenda' ? 'Agenda' : 'lista'}</a>`);
}

function evidenceView(deal, show) {
  const activeShows = deal.shows.filter(item => item.phase === 'active');
  const allowSignal = activeShows.some(item => !item.confirmedWith);
  const labels = entries => entries.map(id => deal.shows.find(item => item.id === id)?.title).filter(Boolean).join(', ');
  return `
    <section class="panel edit-section" id="confirmation">
      <h2 tabindex="-1">Confirmação e documentos</h2>
      <p>Sinal informado com valor e data, ou contrato assinado anexado. A informação de sinal fica aguardando conferência.</p>
      ${deal.evidence.length ? '<ul class="evidence-list">' + deal.evidence.map(entry => `
        <li><div class="evidence-summary"><span class="evidence-icon">${icon(entry.type === 'signal' ? 'check' : 'file')}</span><div><strong>${entry.type === 'signal' ? 'Sinal informado · ' + money(entry.amount) : 'Contrato assinado · simulado'}</strong>
          <p>${entry.type === 'signal' ? formatDate(entry.paidAt) : esc(entry.file)} · ${seller(entry.by)} · ${esc(new Date(entry.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</p>
          <p>Abrange ${esc(labels(entry.scope))}</p>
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
        return `<form class="context-form evidence-form" data-form="${type}" hidden novalidate>
          <h3>${type === 'signal' ? 'Sinal informado' : 'Contrato assinado sintético'}</h3>
          ${deal.shows.length > 1 ? `<fieldset class="scope"><legend>Apresentações abrangidas</legend>
            <button class="button quiet" type="button" data-action="all-scope">Selecionar todas as ativas</button>
            ${eligible.map(item => `<label class="check"><input type="checkbox" name="scope" value="${esc(item.id)}" ${item.id === show.id ? 'checked' : ''}><span>${esc(item.title)} · ${LABELS[status(item)]}</span></label>`).join('')}</fieldset>`
            : `<input type="hidden" name="scope" value="${eligible[0].id}">`}
          ${type === 'signal' ? `<div class="field-grid">
            ${field('Valor do sinal ocorrido (R$)', input('amount', '', 'required inputmode="decimal" placeholder="0,00"'))}
            ${field('Data do pagamento', input('paidAt', '', 'required type="date"'))}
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

export function detailView(state, ui, deal, show, visible) {
  const client = state.clients.find(item => item.id === deal.clientId);
  const venue = state.venues.find(item => item.id === show.venueId);
  const title = esc(show.title);
  const packet = deal.shows.length > 1;
  const actions = show.phase === 'active' ? [['postponed', 'Adiar apresentação'], ['canceled', 'Cancelar apresentação']]
    : ['postponed', 'expired'].includes(show.phase) ? [['active', show.phase === 'expired' ? 'Recuperar negociação' : 'Retomar apresentação']] : [];
  return `
    <a class="back-link" href="#comercial">${icon('back', 16)} Comercial</a>
    ${heading(title, esc(show.artist) + ' · ' + seller(deal.owner), `<div class="detail-actions">
      ${status(show) === 'negotiation' ? '<button type="button" class="button primary" data-action="jump-confirm">Confirmar Show</button>' : ''}
      <a class="button secondary" href="#resumo/${esc(show.id)}">Ver resumo na Agenda ${icon('arrow')}</a>
    </div>`)}
    <div class="detail-layout">
      <div class="detail-main">
        <section class="panel edit-section">
          <div class="section-head"><h2 id="schedule-heading" tabindex="-1">Data e horário</h2>${badge(status(show))}</div>
          <p class="schedule-summary"><strong>${formatDate(show.date)}</strong> · ${localTime(show)}</p>
          ${radarBox(show, visible, state)}
          <details class="inline-edit"><summary>${icon('edit', 16)} Editar data e horário</summary>
            <form class="context-form" data-form="schedule" data-editor="detail" novalidate>
              ${scheduleFields(show)}
              <h3>Radar para o novo horário</h3>
              <div data-radar>${radarContent(show, visible, state.unavailability)}</div>
              <p class="form-error" role="alert" hidden></p>
              <div class="actions"><button class="button primary">Salvar horário</button></div>
            </form>
          </details>
        </section>
        <section class="panel edit-section">
          <h2 id="location-heading" tabindex="-1">Local e contato</h2>
          <dl class="facts">
            <div><dt>Local</dt><dd>${esc(venue?.name || 'A definir')}${show.city ? ' · ' + esc(show.city) : ''}</dd></div>
            <div><dt>Endereço do Show</dt><dd>${esc(show.address || 'A definir')}</dd></div>
            <div><dt>Contato do Show</dt><dd>${esc(show.contact || 'A definir')}</dd></div>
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
        ${actions.length ? `<section class="panel edit-section"><h2 id="phase-heading" tabindex="-1">Situação da apresentação</h2>
          ${actions.map(([action, label]) => `<details class="inline-edit"><summary>${label}</summary>
            <form class="context-form" data-form="phase">
              <input type="hidden" name="phase" value="${action}">
              <p>${action === 'active' ? 'A apresentação volta à agenda ativa com seu histórico.' : 'O registro sai do radar ativo. A ficha, as evidências e as demais apresentações ficam disponíveis.'}</p>
              ${field('Observação (opcional)', '<textarea name="note" rows="2"></textarea>')}
              <p class="form-error" role="alert" hidden></p>
              <button class="button ${action === 'canceled' ? 'danger' : 'primary'}">Confirmar ${action === 'canceled' ? 'cancelamento' : action === 'postponed' ? 'adiamento' : 'retomada'}</button>
            </form></details>`).join('')}</section>` : ''}
        ${timeline(deal, show)}
      </div>
      <aside class="panel edit-section deal-panel">
        <h2>${packet ? 'Pacote comercial' : 'Acordo comercial'}</h2>
        <dl class="facts">
          <div><dt>Cliente da carteira</dt><dd>${esc(client?.name || 'A definir')}</dd></div>
          ${packet ? '<div><dt>Valor global negociado</dt><dd>' + money(deal.total) + '</dd></div>' : ''}
          <div><dt>Valor comercial desta apresentação</dt><dd>${show.price == null && packet && deal.total != null ? 'Não atribuído · valor desconhecido' : money(show.price)}</dd></div>
          <div><dt>Valor autorizado do artista</dt><dd>${money(show.artistValue)}</dd></div>
          ${deal.terms ? '<div><dt>Condições negociadas</dt><dd>' + esc(deal.terms) + '</dd></div>' : ''}
        </dl>
        ${packet ? `<div class="siblings"><h3>Apresentações do acordo</h3>${deal.shows.map(item =>
          `<a href="#show/${esc(item.id)}" ${item.id === show.id ? 'aria-current="page"' : ''}><strong>${esc(item.title)}</strong>${badge(status(item))}</a>`).join('')}</div>` : ''}
      </aside>
    </div>`;
}
