import {
  agreementValue, ARTISTS, COMPOSITIONS, LABELS, ROLES, addDays, addressLine, amountInput, availability, commercialValue, componentTotal, canAccessCommercial, canEditShowLocal, canEditSharedAgreement, canManageAgreement, canManageUnavailability, canRead, canReadShow, canSell, clock, clientsFor, effectiveDate,
  uid, defaultComposition, SPECIAL_FIELDS, formatDate, incompleteQuote, installmentBase, installmentLimits, installmentsJointMode, isAdmin, isDate, isTime, money, paymentText, percentText, radar, status, suggestsOvernight,
} from './domain.mjs';
import { canOpenFinance, canOpenProduction, financeAccess, productionAccess } from './production.mjs';
import { canAccessReports } from './reports.mjs';
import { reusableSignal, signalScope, signalConference, signalLabel } from './signals.mjs';
import {
  NINE_TEAM_ID,
  ROLE_LABELS,
  activeLoginAccounts,
  canAccessCommercialArea,
  canManagePeople,
  canOpenArtistProfile,
  canReadShowCommercial,
  canSellInContext,
  resolveActor,
  teamName,
} from './teams.mjs';

const paths = {
  home: '<path d="M3 10 12 3l9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  building: '<path d="M3 21V7h8v14M11 21V3h10v18M7 10v2M7 15v2M15 7v2M17 12v2M17 17v2"/>',
  shield: '<path d="M12 3 21 7v5c0 5-5 8-9 10-4-2-9-5-9-10V7z"/><path d="m8 12 3 3 5-5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  artist: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  production: '<path d="M4 10h16v10H4zM8 10V5h8v5M4 15h16M10 15v2h4v-2"/>',
  finance: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h3m4 0h3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  case: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18M11 13v2h2v-2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  sliders: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="white"/><circle cx="15" cy="17" r="2.5" fill="white"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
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
  reports: '<path d="M4 19h16M7 15v-5M12 15V7M17 15v-3"/>',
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
export const option = (value, label, current) => '<option value="' + esc(value) + '"' + selected(value, current) + '>' + esc(label) + '</option>';
const options = (items, current) => items.map(value => option(value, value, current)).join('');
export const seller = owner => ROLES[owner]?.name || 'Laboratório';
export const input = (name, value, attrs = '') => '<input name="' + name + '" value="' + esc(value) + '" ' + attrs + '>';
let fieldSequence = 0;
export function field(label, content) {
  const id = 'field-label-' + (++fieldSequence);
  let labelled = content.replace(/<(input|select|textarea)\b/, '<$1 aria-labelledby="' + id + '"');
  if (content.includes('data-mask="date"')) {
    labelled = labelled.replace('<input ', '<input id="' + id + '-input" ');
    return `<div class="field"><label for="${id}-input" id="${id}">${label}</label>
      <div class="date-control">${labelled}<button type="button" class="button secondary date-trigger" data-action="pick-date"
        aria-haspopup="dialog" aria-label="Abrir calendário: ${label.toLocaleLowerCase('pt-BR')}">${icon('calendar', 17)}</button></div></div>`;
  }
  if (content.includes('data-mask="time"')) {
    labelled = labelled.replace('<input ', '<input aria-describedby="' + id + '-error" ');
    return '<label class="field"><span id="' + id + '">' + label + '</span>' + labelled +
      '<small id="' + id + '-error" class="time-error" data-time-error hidden>Informe uma hora válida em HH:MM.</small></label>';
  }
  if (content.includes('data-numeric="')) {
    labelled = labelled.replace('<input ', '<input aria-describedby="' + id + '-error" ');
    return '<label class="field"><span id="' + id + '">' + label + '</span>' + labelled +
      '<small id="' + id + '-error" class="time-error" data-numeric-error aria-live="polite" hidden></small></label>';
  }
  return '<label class="field"><span id="' + id + '">' + label + '</span>' + labelled + '</label>';
}
export const select = (name, content, attrs = '') => '<select name="' + name + '" ' + attrs + '>' + content + '</select>';
export const check = (name, value, text, attrs = '') => '<label class="check"><input type="checkbox" name="' + name + '"' + (value ? ' checked' : '') + ' ' + attrs + '><span>' + text + '</span></label>';
const dateLong = date => formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
export const heading = (title, description, action = '', eyebrow = '') => `
  <header class="page-heading"><div>${eyebrow ? '<p class="eyebrow">' + esc(eyebrow) + '</p>' : ''}<h1 tabindex="-1">${title}</h1><p>${description}</p></div>${action}</header>`;
export const empty = (title, line) => `<div class="empty">${icon('calendar', 24)}<strong>${title}</strong><p>${line}</p></div>`;

export function shell(content, route, role, flash, demoMeta = null, options = {}) {
  const state = options.state || null;
  const actor = options.actor || role;
  const unread = Number(options.unreadCount || 0);
  const ctx = state?.people ? resolveActor(state, actor) : null;
  const section =
    { resumo: 'agenda', novo: 'comercial', show: 'comercial', equipe: 'equipes', pessoa: 'pessoas' }[route] ?? route;
  const link = (area, label, symbol) => `<a href="#${area}" class="nav-link ${section === area ? 'current' : ''}" ${section === area ? 'aria-current="page"' : ''}><span>${icon(symbol)}</span>${label}</a>`;
  const allowCommercial = state?.people ? canAccessCommercialArea(state, actor) : canAccessCommercial(role);
  const allowProd = state?.people ? productionAccess(actor, state) : productionAccess(role);
  const allowFin = state?.people ? financeAccess(actor, state) : financeAccess(role);
  const allowArtists = state?.people
    ? ARTISTS.some(a => canOpenArtistProfile(state, actor, a))
    : (financeAccess(role) || role === 'manager' || ROLES[role]?.artist);
  const allowTeams = state?.people ? canManagePeople(state, actor) : isAdmin(role);
  const allowArtistHome = Boolean(ctx?.isArtist);
  const allowReports = state ? canAccessReports(state, actor) : Boolean(ROLES[role]);
  const links =
    link('inicio', 'Início', 'home') +
    link('agenda', 'Agenda', 'calendar') +
    (allowCommercial ? link('comercial', 'Comercial', 'case') : '') +
    (allowProd ? link('producao', 'Produção', 'production') : '') +
    (allowFin ? link('financeiro', 'Financeiro', 'finance') : '') +
    (allowArtistHome ? link('meus-shows', 'Meus Shows', 'file') : '') +
    (allowArtists ? link('artistas', 'Artistas', 'artist') : '') +
    (allowTeams ? link('equipes', 'Equipes', 'building') + link('pessoas', 'Pessoas', 'shield') : '') +
    (allowReports ? link('relatorios', 'Relatórios', 'reports') : '');
  const resetLabel = demoMeta?.resetLabel || 'Reiniciar dados sintéticos';
  const footerLeft = demoMeta?.footerLeft || 'NINE / Laboratório P03';
  const footerRight = demoMeta?.footerRight || 'Dados sintéticos · perfis simulados';
  const resetBody = demoMeta?.resetBody || 'As alterações locais da demonstração serão descartadas e os cenários originais serão restaurados.';
  const activeAccounts = state?.people ? activeLoginAccounts(state) : null;
  const roleOptionsHtml = activeAccounts
    ? activeAccounts
        .map(p => {
          const rKey = p.roleKey || p.id;
          const legacyLabel = ROLES[rKey]?.label;
          const roleText =
            legacyLabel ||
            p.links
              .filter(l => l.active && l.roles?.length)
              .map(l => l.roles.map(r => ROLE_LABELS[r] || r).join(' + ') + ' (' + teamName(state, l.org) + ')')
              .join(' / ');
          return option(rKey, roleText + ' · ' + p.name, role);
        })
        .join('')
    : Object.entries(ROLES).map(([id, profile]) => option(id, profile.label + ' · ' + profile.name, role)).join('');
  const displayName = ctx?.person ? ctx.name : seller(role);
  const displayInitials = ctx?.person ? ctx.initials : (ROLES[role]?.initials || '?');
  const displayLabel = ctx?.person
    ? (ROLES[role]?.label && !ctx.isExternalCtx ? ROLES[role].label : (ctx.roles.map(r => ROLE_LABELS[r] || r).join(' + ') || 'Sem acesso'))
    : (ROLES[role]?.label || role);
  const availContexts = ctx?.availableContexts || [];
  const ctxSelectHtml = availContexts.length > 1
    ? `<label class="field" for="ctx-switch"><span>Ambiente de trabalho</span><select id="ctx-switch" data-action-change="switch-ctx" aria-label="Ambiente de trabalho">${availContexts.map(c => option(c.org, c.name + (c.transversalAdmin ? ' (ADMIN Nine)' : ''), ctx.ctx || NINE_TEAM_ID)).join('')}</select></label>`
    : '';
  return `
    <header class="topbar">
      <a href="#inicio" class="brand" aria-label="Nine Shows, início"><span>nine<i>.</i></span><small>SHOWS</small></a>
      <nav class="top-nav" aria-label="Áreas de trabalho">${links}</nav>
      <div class="topbar-end">
        <a href="#notificacoes" class="notif-link ${section === 'notificacoes' ? 'current' : ''}" aria-label="Notificações${unread ? ', ' + unread + ' não lidas' : ''}" ${section === 'notificacoes' ? 'aria-current="page"' : ''}>${icon('bell', 18)}${unread ? '<span class="count">' + unread + '</span>' : ''}</a>
        <details class="profile">
          <summary aria-label="Opções do laboratório · ${esc(displayLabel)}"><span class="avatar">${esc(displayInitials)}</span><span class="profile-name">${esc(displayName)} · ${esc(displayLabel)}</span>${icon('down', 14)}</summary>
          <div class="profile-menu">
            <label class="field" for="role"><span>Perfil de teste</span><select id="role" aria-label="Perfil de teste">${roleOptionsHtml}</select></label>
            ${ctxSelectHtml}
            <p>${esc(demoMeta?.profileHint || 'Perfis simulados para avaliar os acessos de cada papel.')}</p>
            <div class="profile-actions">
              <button type="button" class="button secondary small" data-action="ux3-dialog" data-kind="prefs">Preferências de avisos</button>
              <button type="button" class="button secondary small" data-action="r1-link" data-hash="#login">Tela de login / Sair</button>
              <button type="button" class="button secondary small" data-action="reset">${esc(resetLabel)}</button>
            </div>
          </div>
        </details>
      </div>
    </header>
    <main id="main" class="wrap" tabindex="-1">
      ${demoMeta?.banner ? `<div class="demo-banner" role="note"><strong>${esc(demoMeta.banner)}</strong>${demoMeta.bannerDetail ? `<span>${esc(demoMeta.bannerDetail)}</span>` : ''}</div>` : ''}
      ${flash ? '<div class="flash" role="status">' + icon('check') + esc(flash) + '</div>' : ''}
      ${content}
      <footer class="laboratory"><span>${esc(footerLeft)}</span><span>${esc(footerRight)}</span></footer>
    </main>
    <nav class="mobile-nav" aria-label="Áreas de trabalho">${links}</nav>
    <dialog id="reset-dialog"><form method="dialog">
      <h2>${esc(demoMeta?.resetTitle || 'Reiniciar os dados?')}</h2><p>${esc(resetBody)}</p>
      <div class="actions"><button class="button secondary" value="cancel" autofocus>Voltar</button><button class="button danger" value="reset">Reiniciar</button></div>
    </form></dialog>`;
}

const newLink = (role, date = '', state = null) => (state?.people ? canSellInContext(state, role) : canSell(role)) ?
  `<a class="button primary new-link" href="#novo${date ? '/' + date : ''}">${icon('plus')} Novo Show</a>` : '';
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
  const meta = [show.city ? esc(show.city) : '', localTime(show)].filter(Boolean).join(' · ');
  return `
    <article class="agenda-item ${status(show)}">
      <a class="agenda-card r5-showrow ${status(show)}" data-action="quick-summary" aria-haspopup="dialog" href="#resumo/${esc(show.id)}">
        ${portrait(show.artist)}
        <div class="agenda-card-body">
          <strong>${esc(show.artist)}</strong>
          <span class="event-link">${esc(show.title)}</span>
          <p class="agenda-meta">${meta}</p>
          <div class="row-tags">${badge(status(show))}${attention.length ? attentionTag(attentionLabel(attention)) : ''}</div>
        </div>
        <span class="r5-open">Ver resumo <i aria-hidden="true">›</i></span>
      </a>
      ${attention.length ? `<details class="row-radar"><summary>Ver aviso de agenda</summary>${radarContent(show, visible, state, true)}</details>` : ''}
    </article>`;
}

function portrait(artist) {
  return '<span class="week-portrait artist-' + ARTISTS.indexOf(artist) +
    '" aria-hidden="true">' + esc(artist.split(' ').map(word => word[0]).slice(0,2).join('')) + '</span>';
}

export function localToday() {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

function periodControls(ui) {
  return `<div class="month-tools" ${ui.view === 'week' ? 'hidden' : ''}>
        <button class="button secondary icon-button" aria-label="Período anterior" data-action="period" data-step="-1">${icon('left')}</button>
        <h2>${ui.view === 'day' ? formatDate(ui.day, { day: 'numeric', month: 'short', year: 'numeric' }) : capital(formatDate(ui.month + '-01', { month: 'long' })) + ' ' + ui.month.slice(0, 4)}</h2>
        <button class="button secondary icon-button" aria-label="Próximo período" data-action="period" data-step="1">${icon('right')}</button>
        <button class="button quiet" data-action="today" title="Retornar a 2 de dezembro de 2026">Dia de teste</button>
      </div>`;
}

function calendar(ui, shows, blocks, alerts) {
  const today = localToday();
  const first = ui.month + '-01';
  const initial = new Date(first + 'T12:00Z').getUTCDay();
  const offset = addDays(first, -initial);
  const nextMonth = addDays(first, 32).slice(0, 7);
  const last = Number(addDays(nextMonth + '-01', -1).slice(-2));
  const days = Array.from({ length: Math.ceil((initial + last) / 7) * 7 }, (_, i) => addDays(offset, i));
  return `<section class="panel calendar" aria-label="Calendário mensal">
    ${periodControls(ui)}
    <div class="weekdays">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(day => '<span>' + day + '</span>').join('')}</div>
    <div class="month-grid">${days.map(date => {
      const day = dayShows(shows, date);
      const restrictions = blocks.filter(block => block.date === date);
      const attention = day.some(show => alerts.get(show.id).length);
      const descriptions = day.map(show => [show.artist, clock(show), show.overnight ? 'madrugada seguinte' : '', LABELS[status(show)]].filter(Boolean).join(' '));
      const full = [dateLong(date), day.length + (day.length === 1 ? ' apresentação' : ' apresentações'),
        attention ? 'Atenção na agenda' : '', ...restrictions.map(block => block.artist + ' indisponível'), ...descriptions].filter(Boolean).join(', ');
      const info = day.slice(0, 4).map(show => `<span class="calendar-event ${status(show)}">${icon(show.confirmedWith ? 'check' : 'clock', 11)}<span>${show.time ? esc(show.time) + (show.overnight ? ' +1' : '') : 'A definir'} ${esc(show.artist)}</span></span>`).join('');
      return `<button class="day ${date.slice(0, 7) !== ui.month ? 'adjacent' : ''} ${date === ui.day ? 'chosen' : ''}" aria-label="${esc(full)}" aria-pressed="${date === ui.day}"${date === today ? ' aria-current="date"' : ''} tabindex="${date === ui.day ? 0 : -1}" data-action="day" data-date="${date}">
        <span class="day-number"><span class="day-date">${Number(date.slice(-2))}</span><span class="day-icons">${attention ? '<span class="attention">' + icon('alert', 15) + '</span>' : ''}${restrictions.length ? '<span class="unavailable">' + icon('block', 15) + '</span>' : ''}</span></span>
        <span class="day-details">${info}${day.length > 4 ? '<span class="day-more">+' + (day.length - 4) + ' apresentações</span>' : ''}
          ${restrictions.map(block => '<span class="calendar-event unavailable"><span>' + esc(block.artist) + ' · Indisponível</span></span>').join('')}</span>
        <span class="day-dots" aria-hidden="true">${day.slice(0, 4).map(show => '<i class="' + status(show) + '"></i>').join('')}</span>
      </button>`;
    }).join('')}</div>
    <div class="legend"><span>${badge('confirmed')} ${badge('negotiation')} ${blockedTag}${days.includes(today) ? '<span class="today-key">Hoje</span>' : ''}</span>${attentionTag('Atenção')}</div>
  </section>`;
}

function filterButton(area, open, parts) {
  return `<button class="button secondary compact-filters" type="button" data-action="toggle-filters" data-filters="${area}" aria-label="Filtros${parts.length ? ' · ' + esc(parts.join(' · ')) : ''}" aria-controls="${area}-filters" aria-expanded="${open}">
    ${icon('sliders', 16)} Filtros${parts.length ? ' <span class="filter-values">' + esc(parts.join(' · ')) + '</span>' : ''}
  </button>`;
}

export function agendaView(state, ui, visible, actor = null) {
  const effActor = actor || ui.role;
  const ctx = state?.people ? resolveActor(state, effActor) : null;
  const filtered = visible.filter(show =>
    (!ui.agendaArtist || show.artist === ui.agendaArtist) &&
    (ui.agendaStatus ? status(show) === ui.agendaStatus : show.phase === 'active')
  ).map(show => !show.date && show.priorSchedule?.date ? {...show, ...show.priorSchedule} : show);
  const alerts = new Map(filtered.map(show => [show.id, radar(show, visible).filter(needsAttention)]));
  const ownArtist = ctx?.isArtist ? ctx.artistName : ROLES[ui.role]?.artist;
  const scopedArtistChoices = ctx?.isExternalCtx
    ? (ctx.isNineAdmin ? (ctx.team?.artists ?? []) : ctx.scopedArtists)
    : ARTISTS;
  const blocks = state.unavailability.filter(block =>
    (!ownArtist || ownArtist === block.artist) &&
    (!ctx?.isExternalCtx || scopedArtistChoices.includes(block.artist)) &&
    (!ui.agendaArtist || ui.agendaArtist === block.artist),
  );
  const selectedDay = dayShows(filtered, ui.day);
  const monthDays = [...new Set([...filtered, ...blocks].filter(item => item.date?.startsWith(ui.month)).map(item => item.date))].sort();
  const program = (date, shows) => {
    const restrictions = blocks.filter(block => block.date === date);
    return `
      ${shows.map(show => agendaCard(show, alerts, visible, state)).join('')}
      ${restrictions.map(block => {
        const canEditBlock = canManageUnavailability(state, effActor, block.artist);
        const blockKey = block.id || (block.artist + '|' + block.date);
        return `<article class="restriction">${icon('block', 18)}<div><strong>${esc(block.artist)} · Indisponível</strong><p>Dia inteiro · restrição de disponibilidade</p>${canEditBlock && block.note ? '<p class="muted">Motivo registrado: ' + esc(block.note) + '</p>' : ''}${canEditBlock ? '<p style="margin-top:6px"><button type="button" class="button quiet" data-action="ux3-dialog" data-kind="remove-unavailability" data-id="' + esc(blockKey) + '" data-artist="' + esc(block.artist) + '" data-unav-date="' + esc(block.date) + '">Remover indisponibilidade</button></p>' : ''}</div></article>`;
      }).join('')}
      ${!shows.length && !restrictions.length ? empty('Nenhuma apresentação', 'Escolha outro dia ou revise os filtros.') : ''}`;
  };
  const weekStart = addDays(ui.day, -((new Date(ui.day + 'T12:00Z').getUTCDay() + 6) % 7));
  const week = Array.from({length:7}, (_, i) => addDays(weekStart, i));
  const weekPanel = () => {
    const shows = filtered.filter(show => week.includes(show.date));
    const restrictions = blocks.filter(block => week.includes(block.date));
    return `<section class="panel week-view" aria-label="Programação da semana">
      <header><div><h2>${formatDate(week[0])} a ${formatDate(week[6])}</h2>
      <small>${shows.length} ${shows.length === 1 ? 'apresentação' : 'apresentações'} · ${restrictions.length} ${restrictions.length === 1 ? 'indisponibilidade' : 'indisponibilidades'}</small></div>
      <div class="actions"><button class="button secondary" aria-label="Período anterior" data-action="period" data-step="-1">‹</button>
      <button class="button secondary" data-action="today">Hoje</button>
      <button class="button secondary" aria-label="Próximo período" data-action="period" data-step="1">›</button></div></header>
      ${week.map(date => `<section class="list-day"><h3>${formatDate(date)} · ${formatDate(date,{weekday:'long'})}</h3>
        ${dayShows(shows,date).map(show => `<a class="week-row r5-showrow" data-action="quick-summary" aria-haspopup="dialog" href="#resumo/${esc(show.id)}">
          ${portrait(show.artist)}<div><strong>${esc(show.artist)}</strong><span>${esc(show.title)}</span>
          <small>${[esc(show.city),localTime(show)].filter(Boolean).join(' · ')}</small>
          <div class="row-tags">${badge(status(show))}${alerts.get(show.id)?.length ? attentionTag('Radar') : ''}</div></div>
          <span class="r5-open">Ver resumo <i aria-hidden="true">›</i></span></a>`).join('')}
        ${restrictions.filter(block=>block.date===date).map(block=>`<div class="week-row">${portrait(block.artist)}
          <div><strong>${esc(block.artist)}</strong><small>Indisponibilidade expressa</small></div>${blockedTag}</div>`).join('')}</section>`).join('')}
    </section>`;
  };
  const dayPanel = `<section class="panel day-panel" aria-labelledby="day-title">
    <header class="day-heading sidehead"><p class="eyebrow">Dia selecionado</p>
      <h2 id="day-title" class="bigdate" tabindex="-1" aria-label="Programação do dia">${formatDate(ui.day,{day:'numeric',month:'long'})}</h2>
      <div class="day-heading-meta"><p>${capital(formatDate(ui.day, { weekday: 'long' }))} · ${shortDate(ui.day)}</p><span class="badge neutral">${selectedDay.length} ${selectedDay.length === 1 ? 'apresentação' : 'apresentações'} · ${selectedDay.filter(show => show.confirmedWith).length} ${selectedDay.filter(show => show.confirmedWith).length === 1 ? 'confirmada' : 'confirmadas'}</span></div></header>
    <div class="day-list">${program(ui.day, selectedDay)}</div>
  </section>`;
  const canDeclareUnav = canManageUnavailability(state, effActor);
  const unavBtn = canDeclareUnav
    ? `<button type="button" class="button secondary" data-action="ux3-dialog" data-kind="add-unavailability" data-unav-date="${esc(ui.day)}">${icon('block', 16)} Indisponibilidade</button>`
    : '';
  const agendaHeadAction = [unavBtn, newLink(effActor, ui.day, state)].filter(Boolean).join(' ');
  return `
    ${heading('Agenda', ownArtist ? 'Suas apresentações e negociações em andamento.' : 'Disponibilidade, negociações e Shows em uma só visão.', agendaHeadAction, 'Visão da operação')}
    ${ui.role === 'manager' && !ctx?.isExternalCtx ? '<p class="notice">Gestor · visão comum da Agenda. Campos e alçadas contextuais aguardam validação.</p>' : ''}
    <div class="agenda-tools">
      ${ui.view === 'list' || ui.view === 'day' ? periodControls(ui) : ''}
      <div class="agenda-controls">
        ${filterButton('agenda', ui.agendaFiltersOpen, [ui.agendaArtist, LABELS[ui.agendaStatus]].filter(Boolean))}
        <div id="agenda-filters" class="filters agenda-filters ${ui.agendaFiltersOpen ? '' : 'compact-hidden'}">
          ${ownArtist ? '' : select('agendaArtist', option('', 'Todos os artistas', ui.agendaArtist) + options(scopedArtistChoices, ui.agendaArtist), 'aria-label="Filtrar artista" data-filter')}
          ${select('agendaStatus', option('', 'Agenda ativa', ui.agendaStatus) + ['confirmed', 'negotiation','postponed','canceled'].map(key => option(key, LABELS[key], ui.agendaStatus)).join(''), 'aria-label="Filtrar situação na Agenda" data-filter')}
        </div>
        <div class="segmented" role="group" aria-label="Visualização">
          ${[['month', 'Mês'], ['week', 'Semana'], ['day', 'Dia'], ['list', 'Lista']].map(([key, value]) => `<button aria-pressed="${ui.view === key}" data-action="view" data-view="${key}">${value}</button>`).join('')}
        </div>
      </div>
    </div>
    ${ui.view === 'month' ? '<div class="agenda-layout">' + calendar(ui, filtered, blocks, alerts) + dayPanel + '</div>'
      : ui.view === 'week' ? weekPanel()
      : ui.view === 'day' ? dayPanel
      : '<section class="panel agenda-list"><h2>Programação do mês</h2>' + (monthDays.length
        ? monthDays.map(date => `<section class="list-day"><h3>${capital(dateLong(date))}</h3><div class="list-grid">${program(date, dayShows(filtered, date))}</div></section>`).join('')
        : empty('Nenhuma apresentação neste mês', 'Mude o período ou revise os filtros.')) + '</section>'}
    <p class="agenda-foot">Data do evento · D+1 indica madrugada seguinte. Indisponibilidade é uma restrição distinta do radar entre Shows.</p>`;
}

export const displayPrice = (deal, show) => commercialValue(show) == null && deal.shows.length > 1 && deal.total != null ?
  'Não atribuído' : money(commercialValue(show));
const ownExternalShowValue = (deal, show) => {
  const direct = commercialValue(show);
  if (direct != null) return direct;
  const latestEcon = deal?.showPrices?.at(-1)?.values?.[show?.id];
  return latestEcon != null ? Number(latestEcon) : null;
};
export const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');

export function commercialView(state, ui, shows, actor = null) {
  const effActor = actor || ui.role;
  const ctx = state?.people ? resolveActor(state, effActor) : null;
  const isExternalCtx = Boolean(ctx?.isExternalCtx);
  const query = normalize(ui.query.trim());
  const own = shows.flatMap(show => {
    const deal = state.deals.find(item => item.id === show.dealId);
    if (!deal || !canReadShow(effActor, deal, show, state)) return [];
    return [{ show, deal, client: state.clients.find(item => item.id === deal.clientId)?.name }];
  });
  const group = show => show.phase === 'active' ? (show.date ? 'active' : 'undated') : 'history';
  const groups = [['active', 'Em andamento'], ['undated', 'Sem data'], ['history', 'Histórico']];
  const rows = own.filter(({ show, client }) => group(show) === ui.commercialGroup &&
    (!ui.commercialStatus || ui.commercialStatus === status(show)) && (!ui.commercialArtist || ui.commercialArtist === show.artist) &&
    (!ui.commercialOwner || ui.commercialOwner === show.owner) &&
    (!ui.commercialDate || (show.date || show.priorSchedule?.date) === ui.commercialDate) &&
    (!query || normalize([show.title, show.artist, show.city, client].filter(Boolean).join(' ')).includes(query)))
    .sort(({ show: a }, { show: b }) => (a.date || a.priorSchedule?.date || '9999').localeCompare(b.date || b.priorSchedule?.date || '9999') || bySchedule(a, b));
  const agreements = new Map();
  for (const row of rows) {
    if (!agreements.has(row.deal.id)) agreements.set(row.deal.id,[]);
    agreements.get(row.deal.id).push(row);
  }
  const available = [...new Set(own.map(row=>row.deal))];
  const ownByDeal = new Map();
  for (const item of own) {
    if (!ownByDeal.has(item.deal.id)) ownByDeal.set(item.deal.id, []);
    ownByDeal.get(item.deal.id).push(item.show);
  }
  let negCount;
  let confCount;
  let confirmedValue;
  let valueHint;
  if (isExternalCtx) {
    // B3 H10: Em contexto externo, KPIs somam EXCLUSIVAMENTE as apresentações próprias (nunca valores de irmãos de outras equipes em pacotes mistos!).
    const ownShows = own.map(r => r.show);
    const confShows = ownShows.filter(s => status(s) === 'confirmed');
    negCount = ownShows.filter(s => status(s) === 'negotiation').length;
    confCount = confShows.length;
    const vals = confShows.map(s => ownExternalShowValue(state.deals.find(d => d.id === s.dealId), s));
    const knownVals = vals.filter(v => v != null);
    confirmedValue = knownVals.length || !confShows.length ? knownVals.reduce((acc, n) => acc + BigInt(n), 0n) : null;
    valueHint = vals.some(v => v == null)
      ? (confirmedValue == null ? 'Valor individual a definir' : 'Subtotal próprio conhecido · há valor a definir')
      : 'Apresentações próprias com valor conhecido';
  } else {
    const confirmed = available.filter(d=>d.shows.every(s=>status(s)==='confirmed'));
    const quotes = confirmed.map(agreementValue);
    const confirmedKnown = quotes.map(q=>q.known).filter(value=>value!=null);
    negCount = available.filter(d=>d.shows.some(s=>status(s)==='negotiation')).length;
    confCount = confirmed.length;
    confirmedValue = confirmedKnown.length || !confirmed.length ? confirmedKnown.reduce((sum,n)=>sum+n,0n) : null;
    valueHint = quotes.some(q=>!q.complete) ? (confirmedValue==null?'Preço a definir':'Subtotal conhecido · há preço a definir') : 'Acordos com valor conhecido';
  }
  const cards = [
    ['Em negociação', negCount, isExternalCtx ? 'Apresentações da equipe' : 'Oportunidades abertas'],
    ['Confirmados', confCount, 'Sinal ou contrato'],
    ['Valor confirmado', money(confirmedValue), valueHint],
  ];
  const admin = !isExternalCtx && (ctx ? ctx.isNineAdmin : isAdmin(ui.role));
  const artistChoices = isExternalCtx
    ? (ctx.isNineAdmin ? (ctx.team?.artists ?? []) : ctx.scopedArtists)
    : ARTISTS;
  const codes = ui.commercialGroup === 'history' ? ['postponed', 'canceled', 'expired', 'historical'] : ['negotiation', 'confirmed'];
  const eyebrow = isExternalCtx ? 'Comercial · ' + teamName(state, ctx.ctx) : 'Operação comercial';
  const subtitle = isExternalCtx
    ? 'Consulte condições comerciais, contratante, local, datas e riders das apresentações de ' + teamName(state, ctx.ctx) + '.'
    : 'Acompanhe negociações e condições dos Shows.';
  return `
    ${heading('Comercial', subtitle, newLink(effActor, '', state), eyebrow)}
    <div class="r4-metrics">${cards.map(([l,v,h])=>'<div class="panel"><small>'+l+'</small><strong>'+v+'</strong><small>'+h+'</small></div>').join('')}</div>
    <section class="panel commercial" aria-label="Negociações e Shows">
      <div class="commercial-tabs" role="group" aria-label="Visão comercial">
        ${groups.map(([key, label]) => `<button type="button" aria-pressed="${ui.commercialGroup === key}" data-action="commercial-group" data-group="${key}">${label}${ui.commercialGroup === key ? '<span class="count">' + own.filter(({ show }) => group(show) === key).length + '</span>' : ''}</button>`).join('')}
      </div>
      <div class="commercial-filters">
        <div class="commercial-search-line">
        <label class="search">${icon('search')}<input name="query" value="${esc(ui.query)}" type="search" placeholder="Buscar artista, evento, cliente ou cidade" aria-label="Buscar evento, artista ou cliente" data-filter></label>
          ${filterButton('commercial', ui.commercialFiltersOpen,
            [ui.commercialArtist, LABELS[ui.commercialStatus], admin && ui.commercialOwner ? seller(ui.commercialOwner) : ''].filter(Boolean))}
        </div>
        <div id="commercial-filters" class="filters commercial-extra ${ui.commercialFiltersOpen ? '' : 'compact-hidden'}">
        ${select('commercialArtist', option('', 'Todos os artistas', ui.commercialArtist) + options(artistChoices, ui.commercialArtist), 'aria-label="Filtrar artista comercial" data-filter')}
        ${select('commercialStatus', option('', 'Todas as situações', ui.commercialStatus) + codes.map(key => option(key, LABELS[key], ui.commercialStatus)).join(''), 'aria-label="Filtrar situação comercial" data-filter')}
        ${admin ? select('commercialOwner', option('', 'Todos os vendedores', ui.commercialOwner) + Object.keys(ROLES).filter(key => canSell(key)).map(key => option(key, seller(key), ui.commercialOwner)).join(''), 'aria-label="Filtrar vendedor responsável" data-filter') : ''}
          ${field('Data do evento', dateField('commercialDate', ui.commercialDate, 'data-filter'))}
          <button class="button quiet" type="button" data-action="clear-commercial">Limpar filtros</button>
        </div>
      </div>
      <div class="r4-table-heading"><h2>${isExternalCtx ? 'Apresentações da equipe' : 'Negociações'}</h2><small>${agreements.size} ${agreements.size===1?'acordo':'acordos'}</small></div>
      ${rows.length ? `<div class="commercial-list r5-list" role="region" aria-label="Lista de negociações">
        <div class="listrow listhead" aria-hidden="true"><div>Artista / evento</div><div>Data</div><div>${isExternalCtx ? 'Valor próprio' : 'Valor do acordo'}</div><div>Situação / próximo ato</div><span></span></div>
        ${[...agreements.values()].map(group => {
          const {show,deal,client}=group[0];
          const isMixedExternal = deal.shows.some(s => !canReadShow(effActor, deal, s, state));
          const packet = isMixedExternal ? group.length > 1 : deal.shows.length > 1;
          const visibleDealShows = isMixedExternal ? deal.shows.filter(s => canReadShow(effActor, deal, s, state)) : deal.shows;
          const statuses=[...new Set(visibleDealShows.map(status))];
          const hasAttention = group.some(({show:s})=>radar(s,shows).some(needsAttention));
          const quote = agreementValue(deal);
          if (!packet) {
            const ownVal = isMixedExternal ? ownExternalShowValue(deal, show) : null;
            const valHtml = isMixedExternal
              ? (ownVal != null ? money(ownVal) : 'A definir') + '<small>Venda conjunta</small>'
              : displayPrice(deal, show);
            return `<div class="commercial-row r5-row-wrap" data-deal-row="${esc(deal.id)}">
              <a class="listrow r4-record r5-listrow" href="#show/${esc(show.id)}">
                <div class="r5-row-main">
                  <div class="list-members">${portrait(show.artist)}</div>
                  <b>${esc(show.artist)}</b>
                  <span class="r5-event-sub">${esc(show.title)}</span>
                  <small>${esc(show.city || 'Local a definir')}</small>
                  <small class="r5-client-line">${esc(client || 'Cliente a definir')}${admin ? ' · ' + esc(seller(show.owner)) : ''}</small>
                </div>
                <div class="r5-row-date">${show.date ? formatDate(show.date) + '<small>' + localTime(show) + '</small>' : 'Sem data'}</div>
                <div class="r5-row-val"><b>${valHtml}</b></div>
                <div class="r5-row-status">${badge(status(show))}<small>${show.confirmedWith ? 'Ver comprovação' : 'Revisar confirmação'}</small>${hasAttention ? attentionTag('Atenção') : ''}</div>
                <span class="r5-open">Abrir ficha <i aria-hidden="true">›</i></span>
              </a>
            </div>`;
          }
          const dates = group.map(({show:s}) => s.date ? formatDate(s.date) : 'Sem data');
          const ownVals = visibleDealShows.map(s => ownExternalShowValue(deal, s));
          const ownSum = ownVals.filter(v => v != null).reduce((acc, v) => acc + BigInt(v), 0n);
          const groupValHtml = isMixedExternal
            ? (ownVals.some(v => v != null) ? money(ownSum) + (ownVals.some(v => v == null) ? '<small>Subtotal próprio</small>' : '<small>Parte da equipe</small>') : 'A definir<small>Venda conjunta</small>')
            : money(deal.total) + (deal.total == null && quote.known != null ? '<small>Subtotal conhecido ' + money(quote.known) + '</small>' : '');
          return `<div class="commercial-row r5-row-wrap r5-group-row" data-deal-row="${esc(deal.id)}">
            <button type="button" class="listrow r5-listrow r5-group-trigger" data-action="agreement-overview" data-deal="${esc(deal.id)}" aria-haspopup="dialog">
              <div class="r5-row-main">
                <div class="list-members">${visibleDealShows.map(s => portrait(s.artist)).join('')}</div>
                <b>${esc(show.title)}</b>
                <span class="r5-event-sub">${esc(visibleDealShows.map(s => s.artist).join(' · '))}</span>
                <small>${esc(show.city || 'Local a definir')}</small>
                <small class="r5-client-line">${esc(client || 'Cliente a definir')}${admin ? ' · ' + esc(seller(show.owner)) : ''}</small>
              </div>
              <div class="r5-row-date">${dates.slice(0, 2).join('<br>')}${dates.length > 2 ? '<small>+' + (dates.length - 2) + ' datas</small>' : ''}<small>${visibleDealShows.length} apresentações</small></div>
              <div class="r5-row-val"><b>${groupValHtml}</b></div>
              <div class="r5-row-status">${statuses.length === 1 ? badge(statuses[0]) : '<span class="badge neutral">Confirmação parcial</span>'}<small>${visibleDealShows.length} apresentações</small>${hasAttention ? attentionTag('Atenção') : ''}</div>
              <span class="r5-open">Ver acordo <i aria-hidden="true">›</i></span>
            </button>
            <div class="r5-group-members" role="group" aria-label="Apresentações do acordo ${esc(show.title)}">
              ${group.map(({show:s}) => `<a class="r4-record r5-member-link" href="#show/${esc(s.id)}">${portrait(s.artist)}<span class="r5-member-info"><b>${esc(s.artist)}</b><small>${esc(s.title)} · ${s.date ? formatDate(s.date) : 'Sem data'}</small></span>${badge(status(s))}<span class="r5-member-arrow" aria-hidden="true">›</span></a>`).join('')}
            </div>
          </div>`;
        }).join('')}
      </div>` : empty('Nenhum resultado', 'Ajuste a busca ou selecione outra visão.')}
      <p class="table-foot">${agreements.size} ${agreements.size === 1 ? 'acordo' : 'acordos'}</p>
    </section>`;
}

export function agreementOverviewDialog(state, ui, deal, actor = null) {
  const effActor = actor || ui.role;
  if (!deal || !canRead(effActor, deal, state)) return '';
  const isMixedExternal = deal.shows.some(s => !canReadShow(effActor, deal, s, state));
  const visibleShows = isMixedExternal ? deal.shows.filter(s => canReadShow(effActor, deal, s, state)) : deal.shows;
  const client = state.clients.find(item => item.id === deal.clientId);
  const quote = agreementValue(deal);
  const first = visibleShows[0] || deal.shows[0];
  const ownVals = visibleShows.map(s => ownExternalShowValue(deal, s));
  const ownKnown = ownVals.filter(v => v != null);
  const valLine = isMixedExternal
    ? (ownKnown.length ? money(ownKnown.reduce((a, b) => a + BigInt(b), 0n)) + (ownVals.some(v => v == null) ? '<small>Subtotal próprio conhecido</small>' : '') : 'A definir (venda conjunta)')
    : money(deal.total) + (deal.total == null && quote.known != null ? '<small>Subtotal conhecido ' + money(quote.known) + '</small>' : '');
  return `<header class="modal-heading">
    <div><p class="eyebrow">${isMixedExternal ? 'Venda conjunta · ' + visibleShows.length + ' apresentações da equipe' : 'Acordo multiartista · ' + deal.shows.length + ' apresentações'}</p>
      <h2 id="agreement-overview-title">${esc(first?.title || 'Acordo comercial')}</h2></div>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar visão do acordo" autofocus>${icon('close')}</button>
  </header>
  <dl class="facts">
    ${fact('Contratante', esc(client?.name || 'A definir'))}
    ${fact(isMixedExternal ? 'Valor das apresentações da equipe' : 'Valor do acordo', valLine)}
    ${fact('Vendedor responsável', seller(deal.owner))}
  </dl>
  <p class="help">Selecione a apresentação para abrir sua ficha comercial:</p>
  <div class="r5-overview-members">
    ${visibleShows.map(s => `<a class="r4-record r5-showrow r5-overview-member" href="#show/${esc(s.id)}">
      ${portrait(s.artist)}
      <div class="agenda-card-body"><strong>${esc(s.artist)}</strong><span>${esc(s.title)}</span>
        <small>${s.date ? formatDate(s.date) : 'Sem data'} · ${localTime(s)}${s.city ? ' · ' + esc(s.city) : ''}</small>
        <div class="row-tags">${badge(status(s))}</div>
      </div>
      <span class="r5-open">Abrir ficha <i aria-hidden="true">›</i></span>
    </a>`).join('')}
  </div>`;
}

const dateField = (name, value, attrs = '') => input(name, isDate(value) ? formatDate(value) : value,
  'type="text" inputmode="numeric" autocomplete="off" placeholder="DD/MM/AAAA" maxlength="10" data-mask="date" ' + attrs);
const timeField = (name, value, attrs = '') => input(name, value,
  'type="text" inputmode="numeric" autocomplete="off" placeholder="HH:MM" maxlength="24" data-mask="time" ' + attrs);

export function nightRelevant(show) {
  return Boolean(show.overnight || (isTime(show.time) && suggestsOvernight(show.time)));
}

export function effectiveHint(show) {
  if (!isDate(show.date)) return 'Data a definir';
  const eff = formatDate(effectiveDate(show));
  const t = isTime(show.time) ? ' às ' + esc(show.time) : '';
  return 'Data efetiva: <strong>' + eff + t + '</strong>';
}

export function nightCheckboxLabel(show) {
  return nightRelevant(show) ? 'Sim, madrugada seguinte' : 'Apresentação na madrugada seguinte (D+1)';
}

export function scheduleFields(show, prefix = '', includeDate = true) {
  const relevant = nightRelevant(show);
  const hintText = nightHint(show);
  return `<div class="field-grid ${includeDate ? 'schedule-grid' : 'presentation-hours'}">
    ${includeDate ? field('Data do evento', dateField(prefix + 'date', show.date, 'data-schedule')) : ''}
    ${field('Horário da apresentação', timeField(prefix + 'time', show.time, 'data-schedule'))}
    ${field('Duração (minutos)', input(prefix + 'duration', show.duration, 'type="text" inputmode="numeric" data-numeric="duration" placeholder="Opcional" data-schedule'))}
  </div>
  <div class="night-settings r52-night ${relevant ? 'night-relevant' : ''}">
    <strong class="r52-night-title" data-night-title ${relevant ? '' : 'hidden'}>Apresentação de madrugada</strong>
    <p class="help r52-night-hint" data-night ${hintText ? '' : 'hidden'}>${hintText}</p>
    ${check(prefix + 'overnight', show.overnight, '<span data-night-label>' + nightCheckboxLabel(show) + '</span>', 'data-schedule')}
    <small class="r52-night-effective" data-night-effective>${effectiveHint(show)}</small>
  </div>`;
}

export function nightHint(show) {
  if (isTime(show.time) && suggestsOvernight(show.time)) {
    return 'O Show acontecerá na madrugada seguinte à data do evento?';
  }
  if (show.overnight) {
    return 'A madrugada seguinte está marcada. Confira a data efetiva.';
  }
  return '';
}

export function clientOptionLabel(client, entries, showOwner = false) {
  const sameName = entries.filter(item => normalize(item.name.trim()) === normalize(client.name.trim()));
  let label = client.name;
  if (sameName.length >= 2) {
    const contactIsDistinct = client.contact && sameName.filter(item => item.contact === client.contact).length === 1;
    label = client.name + ' · ' + (contactIsDistinct ? client.contact : 'Ref. ' + client.id.slice(-8));
  }
  if (showOwner && client.owner && !isAdmin(client.owner)) {
    label += ' · carteira de ' + seller(client.owner);
  }
  return label;
}

export function clientPrivateDetails(client, showClass = false, draftOwner = null) {
  if (!client) return '<p class="r5-empty">Selecione o contratante para consultar os dados da carteira.</p>';
  const { contact = '', telephone = '', email = '', document = {}, postalAddress = {} } = client;
  const documentText = [document.documentType, document.documentNumber, document.documentCountry].filter(Boolean).join(' · ');
  const location = [addressLine(postalAddress), postalAddress.city, postalAddress.region, !addressLine(postalAddress) ? postalAddress.country : ''].filter(Boolean).join(' · ');
  const inferredEmail = email || (contact.includes('@') && !telephone ? contact : '');
  const inferredPhone = telephone || (!contact.includes('@') && contact ? contact : '');
  const institutional = isAdmin(draftOwner) && client.owner && !isAdmin(client.owner);
  const facts = [
    ['Endereço', location, true],
    ['Telefone comercial', inferredPhone, false],
    ['E-mail comercial', inferredEmail, false],
    ['Documento', documentText, true],
  ];
  return `<div class="selection-note">
    <div class="r5-selected-head"><strong${showClass ? ' class="client-detail-name"' : ''}>${esc(client.name)}</strong><span class="r5-selected-tag">${institutional ? 'Carteira de ' + esc(seller(client.owner)) : 'Selecionado'}</span></div>
    <dl class="r5-facts">${facts.map(([k, v, wide]) => `<div${wide ? ' class="r5-wide"' : ''}><dt>${esc(k)}</dt><dd>${esc(v || 'Não informado')}</dd></div>`).join('')}</dl>
    <p class="r5-summary-note">${institutional
      ? 'Consulta institucional autorizada. A carteira de ' + esc(seller(client.owner)) + ' permanece intacta (sem transferência).'
      : 'Dados do cadastro privado da carteira. Não é necessário digitá-los novamente.'}</p>
  </div>`;
}

export function venuePreview(venue) {
  if (!venue) return '<p class="r5-empty">Selecione o local para consultar endereço e contato operacional.</p>';
  const { postalAddress = {} } = venue;
  const location = [venue.address || addressLine(postalAddress), venue.city || [postalAddress.city, postalAddress.region].filter(Boolean).join(' · '), postalAddress.country].filter(Boolean).join(' · ');
  const facts = [
    ['Endereço', location, true],
    ['Telefone operacional', venue.telephone, false],
    ['E-mail operacional', venue.email, false],
  ];
  return `<div class="selection-note">
    <div class="r5-selected-head"><strong>${esc(venue.name)}</strong><span class="r5-selected-tag">Selecionado</span></div>
    <dl class="r5-facts">${facts.map(([k, v, wide]) => `<div${wide ? ' class="r5-wide"' : ''}><dt>${esc(k)}</dt><dd>${esc(v || 'Não informado')}</dd></div>`).join('')}</dl>
    <p class="r5-summary-note">Dados do cadastro do local. Não é necessário digitá-los novamente.</p>
  </div>`;
}

function catalogControls(client) {
  const control = (label, key, type = 'text', attrs = '') => field(label,
    '<input type="' + type + '" data-catalog-key="' + key + '" ' + attrs + '>');
  const prefix = client ? 'client' : 'venue';
  return `<div class="field-grid catalog-grid">
    ${control(client ? 'Nome ou razão social do cliente' : 'Nome do local', 'name')}
    ${control(client ? 'Telefone comercial com código do país' : 'Telefone operacional com código do país', 'telephone', 'tel', 'placeholder="+00 …" data-numeric="telephone"')}
    ${control(client ? 'E-mail comercial privado' : 'E-mail operacional', 'email', 'email')}
    ${client ? control('Tipo de documento', 'documentType', 'text', 'placeholder="Ex.: CPF, CNPJ, RG ou passaporte"') +
      control('Número do documento', 'documentNumber') + control('País emissor do documento', 'documentCountry') : ''}
  </div>
  <h3>Endereço</h3><div class="field-grid catalog-grid">
    ${control('País', 'country', 'text', 'value="Brasil" data-catalog-country')}
    ${control('CEP', 'postalCode', 'text', 'placeholder="Opcional" aria-describedby="' + prefix + '-cep-status"')}
    <div class="cep-feedback">
      <p class="help" id="${prefix}-cep-status" data-cep-status role="status" hidden></p>
      <button type="button" class="button secondary" data-cep-apply hidden>Aplicar endereço sugerido</button>
    </div>
    ${control('Estado (UF)', 'region')}
    ${control(client ? 'Cidade do cliente' : 'Cidade do local (opcional)', 'city')}
    <datalist id="${prefix}-regions" data-address-regions></datalist>
    <datalist id="${prefix}-cities" data-address-cities></datalist>
    ${control(client ? 'Endereço do cliente' : 'Endereço do local (opcional)', 'street')}
    ${control('Bairro', 'district')}
    ${control('Número do endereço', 'number')}
    ${control('Complemento', 'complement')}
  </div>`;
}

function catalogField(kind, entries, current, prefix = '', showId = '') {
  const client = kind === 'client';
  const noun = client ? 'cliente' : 'local';
  const key = client ? 'clientId' : prefix + 'venueId';
  const selectedItem = entries.find(item => item.id === current);
  const previewMarkup = client ? clientPrivateDetails(selectedItem) : venuePreview(selectedItem);
  const errorId = 'client-error-' + (++fieldSequence);
  return `<div class="catalog-field" data-catalog="${kind}" data-catalog-for="${esc(showId)}">
    ${field(client ? 'Cliente da carteira' : 'Local compartilhado',
      select(key, option('', client ? 'Selecionar cliente' : 'Definir depois', current) +
        entries.map(item => option(item.id, client ? clientOptionLabel(item, entries) : item.name, current)).join(''),
        client ? 'data-client required aria-describedby="' + errorId + '"' : 'data-venue'))}
    ${client ? '<p id="' + errorId + '" class="catalog-error" role="alert" data-client-error hidden></p>' : ''}
    <div class="catalog-tools">
      <details class="catalog-search"><summary>${icon('search', 14)} Buscar ${noun}</summary>
        ${field(client ? 'Buscar cliente na carteira' : 'Buscar local compartilhado', '<input type="search" data-catalog-search autocomplete="off">')}
        <p class="help" data-catalog-feedback aria-live="polite"></p>
      </details>
      <button type="button" class="button quiet" data-action="open-catalog" aria-haspopup="dialog">${icon('plus', 15)} Novo ${noun}</button>
    </div>
    ${client
      ? `<div class="private-contact" data-client-contact>${previewMarkup}</div>`
      : `<div class="venue-preview" data-venue-preview>${previewMarkup}</div>`}
  </div>`;
}

export function catalogEditor(kind) {
  const client = kind === 'client';
  return `<header class="modal-heading"><h2 id="catalog-title">${client ? 'Novo cliente' : 'Novo local'}</h2>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar cadastro">${icon('close')}</button></header>
    <form class="catalog-controls" novalidate>
      <div class="catalog-body">
        <p class="help">${client ? 'Só o nome é necessário. Os dados ficam na carteira do responsável.' : 'Só o nome é necessário. O local fica disponível no Comercial.'}</p>
        ${catalogControls(client)}
        <p class="catalog-error" role="alert" data-catalog-error hidden></p>
      </div>
      <div class="actions catalog-actions">
        <button type="button" class="button quiet" data-action="close-overlay">Cancelar</button>
        <button type="submit" class="button primary">${client ? 'Criar e usar cliente' : 'Criar e usar local'}</button>
      </div>
    </form>`;
}

export function locationFields(show, state, prefix = '', labels = {}) {
  return `<div class="location-fields">
    ${catalogField('venue', state.venues, show.venueId, prefix, show.id)}
    <div class="field-grid">
      ${field(labels.city || 'Cidade', input(prefix + 'city', show.city, 'placeholder="Cidade · UF" data-schedule'))}
      ${field(labels.address || 'Endereço deste Show', input(prefix + 'address', show.address, 'placeholder="Opcional"'))}
    </div>
  </div>`;
}

function packageFields(fee, logistics, artists = '') {
  return `<details class="inline-edit"><summary>Composição do pacote</summary>
    ${artists ? '<p>'+esc(artists)+'</p>' : ''}
    <div class="field-grid">${field('Cachê do pacote (R$)', input('packageFee',fee,'inputmode="decimal" data-numeric="money"'))}
    ${field('Logística do pacote (R$)', input('packageLogistics',logistics,'inputmode="decimal" data-numeric="money"'))}</div></details>`;
}

function pricingFields(show, prefix = '', draft = false, direct = false) {
  const composition = show.composition ?? defaultComposition;
  const mode = draft ? show.pricingMode || 'global' : composition.mode;
  const primary = mode === 'mixed' || mode === 'breakdown' ? 'mix' : mode;
  const form = draft ? show.pricingForm || 'breakdown' : mode === 'mixed' ? 'mixed' : 'breakdown';
  const storedGlobal = ['global', 'mixed'].includes(composition.mode);
  const partial = key => draft ? show[key === 'fee' ? 'globalFee' : 'globalLogistics'] : storedGlobal ? amountInput(composition[key]) : '';
  const knownFee = partial('fee');
  const knownLogistics = partial('logistics');
  const amount = (label, key, value) =>
    '<div data-quote-part="' + key + '">' +
    field(label, input(prefix + key, value, 'inputmode="decimal" data-numeric="money" placeholder="Opcional" data-pricing-value')) + '</div>';
  return `<div class="pricing-fields" data-pricing>
    <div class="pricing-controls">
      ${field('Como foi negociado', select(prefix + 'pricingType', [
        ['global', 'A definir · valor global'], ['fee', 'Somente cachê'],
        ...(direct ? [['breakdown','Cachê e logística separados'], ['mixed','Cachê e logística em valor global']] : [['mix', 'Cachê e logística']]), ['client', 'Logística por conta do contratante'],
      ].map(([key, label]) => option(key, label, direct ? mode : primary)).join(''), 'data-pricing-mode'))}
      <div data-quote-form>${field('Forma do valor', select(prefix + 'pricingForm',
        option('breakdown', 'Valores separados', form) + option('mixed', 'Valor global sem divisão', form), 'data-pricing-form'))}</div>
    </div>
    <div class="field-grid price-grid">
      ${amount('Valor negociado (R$)', 'price', draft ? show.price : amountInput(show.price))}
      ${amount('Cachê acordado (R$)', 'fee', draft ? show.fee : amountInput(composition.fee))}
      ${amount('Logística acordada (R$)', 'logistics', draft ? show.logistics : amountInput(composition.logistics))}
    </div>
    <details class="inline-edit quote-partial" data-quote-partial ${knownFee || knownLogistics ? 'open' : ''}>
      <summary>Componentes já conhecidos</summary>
      <div class="field-grid">
        ${amount('Cachê conhecido (R$)', 'globalFee', knownFee)}
        ${amount('Logística conhecida (R$)', 'globalLogistics', knownLogistics)}
      </div>
    </details>
    <p class="quote-total" data-pricing-total aria-live="polite"></p>
    <p class="help" data-pricing-hint></p>
    ${!draft && show.price != null ? `<div data-use-calculated hidden>${check('useCalculatedTotal', false,
      'Usar os valores da composição no lugar do total anterior', 'data-pricing-replace')}</div>` : ''}
  </div>`;
}

export function installmentRow(item = {}, index = 0) {
  const source = item.source || 'amount';
  return `<div class="installment-row" data-installment data-source="${source}" data-id="${esc(item.id)}" data-intent="${esc(item.intent)}">
    <strong class="installment-number" data-installment-number>${index + 1}ª <span class="sr-only">parcela</span></strong>
    ${field('Valor da parcela (R$)', input('installmentAmount', item.amount, 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-parcel-amount'))}
    ${field('Percentual da parcela (%)', input('installmentPercent', item.percent, 'inputmode="decimal" data-numeric="percent" placeholder="A definir" data-parcel-percent'))}
    ${field('Data da parcela', dateField('installmentDate', item.date))}
    <button type="button" class="button quiet" data-action="remove-installment" aria-label="Remover parcela ${index + 1}">${icon('close', 16)}</button>
  </div>`;
}

function paymentFields(rows, terms, draft = false) {
  const items = rows.map((item, i) => draft ? item : {
    ...item, id: item.id || 'anterior-' + (i + 1), amount: amountInput(item.amount),
    percent: item.amount == null ? percentText(item.percent) : '', intent: percentText(item.percent), source: 'saved',
  });
  return `<div class="payment-fields">
    ${field('Condições negociadas', '<textarea name="terms" rows="2" placeholder="Opcional">' + esc(terms) + '</textarea>')}
    <div class="installment-editor">
      <div class="payment-heading"><h3>Parcelas acordadas</h3>
        <button type="button" class="button quiet" data-action="add-installment">${icon('plus', 15)} Adicionar parcela</button></div>
      <div class="installment-list" data-installments>${items.map(installmentRow).join('')}</div>
      <p class="help installment-status" data-installment-status aria-live="polite" hidden></p>
      ${!draft && items.some(item => item.intent) ? '<button type="button" class="button secondary" data-action="recalculate-installments">Recalcular pelos percentuais registrados</button>' : ''}
    </div>
  </div>`;
}

function radarBox(show, candidates, state, editor = false, compact = false) {
  const tracking = editor ? 'data-form-radar ' + (!isDate(show.date) || !show.artist ? 'hidden' : '') : '';
  const content = radarContent(show, candidates, state, compact, editor || compact);
  if (!content && compact && !editor) return '';
  return `<section class="editor-radar" ${tracking}><h3>${icon('alert', 17)} Radar de agenda</h3>
    <div data-radar aria-live="${editor ? 'polite' : 'off'}">${content}</div>
  </section>`;
}

export function conditionEditor(values = {}, packet = false, prefix = '') {
  const control = key => {
    const label = SPECIAL_FIELDS[key];
    if (key.endsWith('Date') || ['exclusivityStart', 'exclusivityEnd'].includes(key)) return field(label, dateField(prefix+key, values[key]));
    if (key.endsWith('Time')) return field(label, timeField(prefix+key, values[key]));
    if (key === 'riderMode' || key === 'camarimRiderMode') return field(label, select(prefix+key,
      option('', 'A definir', values[key]) + options(['Padrão do artista (referência futura)', 'Personalizado neste acordo', 'Não utilizar neste Show'], values[key])));
    if (key === 'exclusivityScope') return field(label, input(prefix+key, values[key], 'placeholder="Opcional" data-condition-note'));
    return field(label, '<textarea name="' + prefix + key + '" rows="2" placeholder="Opcional" data-condition-note>' + esc(values[key]) + '</textarea>');
  };
  return `<section class="special-editor" aria-label="Condições especiais">
    <div class="special-heading"><h3>Condições especiais</h3><span class="small-label">Opcional</span></div>
    ${packet ? '<p class="help">Condições do acordo. Indique quais apresentações estão abrangidas nos termos.</p>' : ''}
    <div class="condition-group"><h4>Rider técnico</h4><div class="field-grid">${['riderMode', 'rider'].map(control).join('')}</div></div>
    <div class="condition-group"><h4>Rider de camarim</h4><div class="field-grid">${['camarimRiderMode', 'camarimRider'].map(control).join('')}</div></div>
    <div class="condition-group"><h4>Exclusividade</h4><div class="field-grid">
      ${['exclusivityScope', 'exclusivityStart', 'exclusivityEnd', 'exclusivity'].map(control).join('')}</div></div>
    <div class="condition-group"><h4>Passagem de som</h4><div class="field-grid">
      ${['soundcheckDate', 'soundcheckTime', 'soundcheck'].map(control).join('')}</div></div>
    <div class="condition-group"><h4>Ensaio</h4><div class="field-grid">
      ${['rehearsalDate', 'rehearsalTime', 'rehearsalContext'].map(control).join('')}</div></div>
    ${values.rehearsal ? control('rehearsal') : ''}
  </section>`;
}

export const DRAFT_QUOTE_MODES = [
  ['fee', 'Somente cachê'],
  ['breakdown', 'Cachê e logística · separados'],
  ['client', 'Logística por conta do contratante'],
  ['global', 'Valor global sem discriminação'],
];

function memberPortrait(artist) {
  if (!artist) return '<span class="portrait week-portrait artist--1" aria-hidden="true">?</span>';
  const idx = ARTISTS.indexOf(artist);
  const initials = artist.split(/\s+/).map(word => word[0]).slice(0, 2).join('').toLocaleUpperCase('pt-BR');
  return '<span class="portrait week-portrait artist-' + idx + '" aria-hidden="true">' + esc(initials || '?') + '</span>';
}

function memberHeader(artist, subtitle = '') {
  return '<div class="member-head">' + memberPortrait(artist) +
    '<div><b>' + esc(artist || 'Artista a selecionar') + '</b>' + (subtitle ? '<small>' + esc(subtitle) + '</small>' : '') + '</div></div>';
}

function draftCatalogField(kind, entries, current, { name = '', showId = '', draftOwner = null, label = '', emptyLabel = '' } = {}) {
  const client = kind === 'client';
  const noun = client ? 'cliente' : 'local';
  const key = name || (client ? 'clientId' : 'common-venueId');
  const selectedItem = entries.find(item => item.id === current);
  const showWallet = client && isAdmin(draftOwner);
  const previewMarkup = client ? clientPrivateDetails(selectedItem, false, draftOwner) : venuePreview(selectedItem);
  const errorId = 'client-error-' + (++fieldSequence);
  const selectId = 'field-cat-' + (++fieldSequence);
  const labelText = label || (client ? 'Cliente *' : 'Local');
  const blank = emptyLabel || (client ? 'Selecionar' : 'Selecionar');
  return `<div class="catalog-field r5-catalog" data-catalog="${kind}" data-catalog-for="${esc(showId)}">
    <label for="${selectId}">${labelText}</label>
    <div class="inline">
      <select id="${selectId}" name="${esc(key)}" ${client ? 'data-client required aria-describedby="' + errorId + '"' : 'data-venue'}>
        ${option('', blank, current)}
        ${entries.map(item => option(item.id, client ? clientOptionLabel(item, entries, showWallet) : item.name, current)).join('')}
      </select>
      <button type="button" class="button small secondary" data-action="open-catalog" aria-haspopup="dialog">+ Novo ${noun}</button>
    </div>
    ${client ? '<p id="' + errorId + '" class="catalog-error" role="alert" data-client-error hidden></p>' : ''}
    <details class="catalog-search"><summary>${icon('search', 14)} Buscar ${noun}</summary>
      ${field(client ? 'Buscar cliente na carteira' : 'Buscar local compartilhado', '<input type="search" data-catalog-search autocomplete="off">')}
      <p class="help" data-catalog-feedback aria-live="polite"></p>
    </details>
    ${client
      ? `<div class="private-contact" data-client-contact>${previewMarkup}</div>`
      : `<div class="venue-preview" data-venue-preview>${previewMarkup}</div>`}
  </div>`;
}

function showOverrideSummary(draft, show, state) {
  const common = draft.common || {};
  const parts = [];
  if (show.customTitle && show.title && show.title !== common.title) parts.push(show.title);
  if (show.customDate && isDate(show.date) && show.date !== common.date) parts.push(formatDate(show.date));
  if (show.customLocation) {
    const v = state.venues.find(item => item.id === show.venueId);
    const place = v?.name || show.city || 'Outro local';
    if (show.venueId !== common.venueId || show.city !== common.city || show.address !== common.address) parts.push(place);
  }
  return parts.join(' · ');
}

function draftSelectMembers(draft, state, role) {
  const shows = draft.shows;
  const hasInitial = Boolean(shows[0]?.artist);
  const common = draft.common || {};
  let body = '';
  if (!hasInitial && shows.length === 1) {
    body = field('Artista *',
      select('s0-artist', option('', 'Selecionar artista', '') + options(ARTISTS, ''), 'required data-schedule data-initial-artist'));
  } else {
    body = `<span class="r5-group-label">${shows.length > 1 ? 'Artistas *' : 'Artista *'}</span>
      <div class="member-list">${shows.map((show, i) => {
        const override = showOverrideSummary(draft, show, state);
        const sub = override || show.title || common.title || 'Artista selecionado';
        return `<div class="member-card" data-member-id="${esc(show.id)}">
          ${memberPortrait(show.artist)}
          <div><b>${esc(show.artist || 'Artista a selecionar')}</b><small>${esc(sub)}</small></div>
          <button type="button" class="button small ghost" data-action="remove-show" data-id="${esc(show.id)}" aria-label="Remover ${esc(show.artist || 'apresentação ' + (i + 1))}">Remover</button>
        </div>`;
      }).join('')}</div>
      <div class="r5-member-actions">
        <button type="button" class="button small secondary add-show" data-action="open-add-artist">+ Adicionar artista</button>
      </div>`;
  }
  if (isAdmin(role)) {
    const extTeams = (state?.teams ?? []).filter(t => t.id !== 'team-nine' && t.participating !== false);
    const isExtOrigin = draft.commercialOrigin === 'external_team';
    const ownerLabel = isExtOrigin
      ? 'Acompanhamento externo (' + (extTeams.find(t => t.id === draft.originTeamId)?.name || 'equipe parceira') + ')'
      : draft.owner === role
        ? seller(role) + ' (ADMIN · venda própria)'
        : seller(draft.owner);
    body += `<details class="inline-edit owner-context" ${draft.owner !== role || isExtOrigin ? 'open' : ''}>
      <summary>Responsável comercial: ${esc(ownerLabel)}</summary>
      ${extTeams.length ? field('Origem comercial', select('commercialOrigin',
        option('nine', 'Venda Nine Shows (autoria comercial Nine)', draft.commercialOrigin || 'nine') +
        option('external_team', 'Acompanhamento externo (venda da equipe parceira)', draft.commercialOrigin || 'nine'))) : ''}
      ${isExtOrigin && extTeams.length
        ? field('Equipe externa autora', select('originTeamId',
            extTeams.map(t => option(t.id, t.name, draft.originTeamId || extTeams[0].id)).join('')))
        : field('Responsável comercial', select('owner',
            option(role, seller(role) + ' (ADMIN · venda própria)', draft.owner) +
            Object.keys(ROLES).filter(key => key !== role && (ROLES[key].seller || isAdmin(key))).map(key => option(key, seller(key) + (isAdmin(key) ? ' (ADMIN)' : ''), draft.owner)).join('')))}
      <p class="help">${isExtOrigin ? 'Registra apresentação vendida diretamente pela equipe externa apenas para acompanhamento operacional.' : 'Por padrão a venda fica em seu nome. Selecione outro vendedor apenas quando registrar compromisso real em nome dele.'}</p>
    </details>`;
  }
  return body;
}

function draftScheduleCards(draft, state, candidates) {
  const packet = draft.shows.length > 1;
  const common = draft.common || {};
  return draft.shows.map((show, i) => {
    const prefix = 's' + i + '-';
    const relevant = nightRelevant(show);
    const hintText = nightHint(show);
    const hasOverride = Boolean(show.customTitle || show.customDate || show.customLocation);
    const overrideOpen = packet && (Boolean(show.overrideOpen) || hasOverride);
    const venueName = state.venues.find(item => item.id === show.venueId)?.name || show.city || '';
    const subParts = [show.title || common.title || 'Apresentação', isDate(show.date) ? formatDate(show.date) : 'Data a definir', venueName].filter(Boolean);
    return `<div class="member-section show-editor" data-editor="${esc(show.id)}" data-show-index="${i}">
      <div class="row r5-member-row">
        ${memberHeader(show.artist, subParts.join(' · '))}
        ${packet ? `<button type="button" class="button small ghost" data-action="toggle-override" data-index="${i}">${overrideOpen ? (hasOverride ? 'Usar dados comuns' : 'Ocultar exceção') : 'Outra data / local'}</button>` : ''}
      </div>
      ${overrideOpen ? `<div class="r5-override-box" data-override-box="${i}">
        <p class="help">Exceção individual desta apresentação. Alterar o evento/local comum acima não sobrescreve estes campos.</p>
        <div class="two">
          ${field('Evento desta apresentação', input(prefix + 'title', show.title, 'placeholder="Ex.: Palco alternativo" maxlength="100" data-override-field="title" data-index="' + i + '"'))}
          ${field('Data comercial desta apresentação', dateField(prefix + 'date', show.date, 'data-schedule data-override-field="date" data-index="' + i + '"'))}
        </div>
        <div class="two">
          ${field('Local desta apresentação', select(prefix + 'venueId', option('', 'Definir depois', show.venueId) + state.venues.map(v => option(v.id, v.name, show.venueId)).join(''), 'data-override-venue data-index="' + i + '"'))}
          ${field('Cidade desta apresentação', input(prefix + 'city', show.city, 'placeholder="Cidade · UF" data-schedule data-override-field="city" data-index="' + i + '"'))}
        </div>
        ${field('Endereço desta apresentação', input(prefix + 'address', show.address, 'placeholder="Opcional" data-override-field="address" data-index="' + i + '"'))}
      </div>` : ''}
      <div class="two">
        ${field('Horário da apresentação', timeField(prefix + 'time', show.time, 'placeholder="Ex.: 21:00" data-schedule'))}
        ${field('Duração (minutos)', input(prefix + 'duration', show.duration, 'type="text" inputmode="numeric" data-numeric="duration" placeholder="Opcional" data-schedule'))}
      </div>
      <div class="night-settings r52-night ${relevant ? 'night-relevant' : ''}">
        <strong class="r52-night-title" data-night-title ${relevant ? '' : 'hidden'}>Apresentação de madrugada</strong>
        <p class="help r52-night-hint" data-night ${hintText ? '' : 'hidden'}>${hintText}</p>
        ${check(prefix + 'overnight', show.overnight, '<span data-night-label>' + nightCheckboxLabel(show) + '</span>', 'data-schedule')}
        <small class="r52-night-effective" data-night-effective>${effectiveHint(show)}</small>
      </div>
      ${radarBox(show, candidates, state, true)}
    </div>`;
  }).join('');
}

function draftQuoteModeOptions(current) {
  const normalized = current === 'mixed' ? 'global' : (current || 'fee');
  return DRAFT_QUOTE_MODES.map(([val, label]) => option(val, label, normalized)).join('');
}

function draftSinglePricingFields(show, i, { label = 'Como foi negociado?', inPacket = false, prefixOverride = null } = {}) {
  const prefix = prefixOverride != null ? prefixOverride : 's' + i + '-';
  const mode = show.pricingMode === 'mixed' ? 'global' : (show.pricingMode || (inPacket ? 'global' : 'fee'));
  const isGlobal = mode === 'global';
  const isBreakdown = mode === 'breakdown';
  const isClient = mode === 'client';
  return `<div class="pricing-fields r52-draft-pricing" data-draft-pricing data-show-index="${i}">
    ${field(label, select(prefix + 'pricingType', draftQuoteModeOptions(mode), 'data-draft-mode data-show-index="' + i + '"'))}
    <div class="two r52-amount-grid">
      <div data-quote-part="price" ${isGlobal ? '' : 'hidden'}>
        ${field(inPacket ? 'Valor individual (R$)' : 'Valor total negociado (R$)', input(prefix + 'price', show.price, 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-pricing-value'))}
      </div>
      <div data-quote-part="fee" ${isGlobal ? 'hidden' : ''}>
        ${field('Cachê (R$)', input(prefix + 'fee', show.fee, 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-pricing-value'))}
      </div>
      <div data-quote-part="logistics" ${isBreakdown ? '' : 'hidden'}>
        ${field('Logística (R$)', input(prefix + 'logistics', show.logistics, 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-pricing-value'))}
      </div>
    </div>
    <small class="r52-client-note" data-client-logistics-note ${isClient ? '' : 'hidden'}>A logística será assumida pelo contratante.</small>
  </div>`;
}

function draftPricingSection(draft) {
  const packet = draft.shows.length > 1;
  const activeMode = draft.priceMode === 'individual' ? 'individual' : 'package';
  const packageMode = draft.packageMode || 'global';
  const pkgIsGlobal = packageMode === 'global';
  const pkgIsBreakdown = packageMode === 'breakdown';
  const pkgIsClient = packageMode === 'client';
  const individualActive = activeMode === 'individual';

  let pricingHtml = '';
  if (!packet) {
    pricingHtml = draftSinglePricingFields(draft.shows[0], 0, { label: 'Composição do acordo', inPacket: false }) +
      '<div class="r52-price-total"><small>Total da negociação</small><div class="total" data-agreement-total aria-live="polite"></div><p class="quote-note" data-agreement-detail></p><div data-agreement-warnings></div></div>';
  } else {
    pricingHtml = `<fieldset class="r4-choice quote-choice"><legend>Como o preço foi combinado?</legend>
      ${[['package', 'Preço do pacote', 'Um valor negociado para todos.'], ['individual', 'Por apresentação', 'O sistema soma os valores dos artistas.']].map(([key, text, desc]) =>
        '<div class="r52-choice-card"><input id="pm-' + key + '" type="radio" name="priceMode" value="' + key + '" aria-describedby="pm-desc-' + key + '" ' + (activeMode === key ? 'checked' : '') + '><div><label for="pm-' + key + '">' + text + '</label><small id="pm-desc-' + key + '">' + desc + '</small></div></div>').join('')}
    </fieldset>
    <div class="r52-package-block" ${activeMode === 'individual' ? 'hidden data-inactive-pricing' : ''}>
      ${field('Composição do preço', select('packageMode', draftQuoteModeOptions(packageMode), 'data-package-mode'))}
      <div class="two r52-amount-grid">
        <div data-pkg-part="total" ${pkgIsGlobal ? '' : 'hidden'}>
          ${field('Valor total negociado (R$)', input('total', draft.total ?? '', 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-pricing-value'))}
        </div>
        <div data-pkg-part="fee" ${pkgIsGlobal ? 'hidden' : ''}>
          ${field('Cachê do pacote (R$)', input('packageFee', draft.packageFee ?? '', 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-pricing-value'))}
        </div>
        <div data-pkg-part="logistics" ${pkgIsBreakdown ? '' : 'hidden'}>
          ${field('Logística do pacote (R$)', input('packageLogistics', draft.packageLogistics ?? '', 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-pricing-value'))}
        </div>
      </div>
      <small class="r52-client-note" data-pkg-client-note ${pkgIsClient ? '' : 'hidden'}>A logística será assumida pelo contratante.</small>
    </div>
    <div class="r52-individual-block" ${individualActive ? '' : 'hidden data-inactive-pricing'}>
      ${draft.shows.map((show, i) => `<div class="member-section pricing-scope" data-member-pricing="${i}">
        ${memberHeader(show.artist, isDate(show.date) ? formatDate(show.date) : 'Data a definir')}
        ${draftSinglePricingFields(show, i, { label: 'Composição individual', inPacket: true })}
      </div>`).join('')}
    </div>
    <div class="r52-price-total">
      <small>Total da negociação</small>
      <div class="total" data-agreement-total aria-live="polite"></div>
      <p class="quote-note" data-agreement-detail></p>
      <div data-agreement-warnings></div>
    </div>`;
  }

  const installmentsHtml = `<div class="payment-fields r52-payments">
    <div class="installment-editor">
      <div class="row payment-heading">
        <div><h3>Parcelas combinadas</h3><small>Valor ou percentual, sem criar recebimentos.</small></div>
        <button type="button" class="button small secondary" data-action="add-installment">+ Parcela</button>
      </div>
      <div class="installment-list" data-installments>${(draft.installments ?? []).map(installmentRow).join('')}</div>
      <p class="help installment-status" data-installment-status aria-live="polite" hidden></p>
    </div>
    ${field('Condições negociadas (opcional)', '<textarea name="terms" rows="2" placeholder="Ex.: pagamento via transferência ou observações do acordo">' + esc(draft.terms ?? '') + '</textarea>')}
    <p class="note r5-note">Sinal e contrato podem ser registrados na ficha depois de salvar ou pelo botão Salvar e confirmar. Parcelas são apenas condições combinadas.</p>
  </div>`;

  return pricingHtml + installmentsHtml;
}

function hasAnyValue(obj, keys) {
  return keys.some(k => String(obj?.[k] ?? '').trim() !== '');
}

function draftConditionCard(show, i, state) {
  const prefix = 's' + i + '-';
  const cond = show.specialConditions ?? {};
  const flags = show.conditionFlags ?? {};
  const profile = state.artistProfiles?.[show.artist]?.at(-1);
  const riderText = cond.rider || '';
  const riderMode = cond.riderMode || '';
  const riderNone = riderMode === 'Não utilizar neste Show';
  const camText = cond.camarimRider || '';
  const camMode = cond.camarimRiderMode || '';
  const camNone = camMode === 'Não utilizar neste Show';
  const exHasData = hasAnyValue(cond, ['exclusivityScope', 'exclusivityStart', 'exclusivityEnd', 'exclusivity']);
  const soundHasData = hasAnyValue(cond, ['soundcheckDate', 'soundcheckTime', 'soundcheck']);
  const rehHasData = hasAnyValue(cond, ['rehearsalDate', 'rehearsalTime', 'rehearsalContext']);
  const exOn = flags.exclusive ?? exHasData;
  const soundOn = flags.sound ?? soundHasData;
  const rehOn = flags.rehearsal ?? rehHasData;

  return `<div class="member-section" data-condition-card="${i}">
    ${memberHeader(show.artist)}
    <div class="special-box">
      <div class="row">
        <div>
          <h3>Rider técnico</h3>
          <small>${esc(riderNone ? 'Não utilizar neste Show' : riderText ? (riderMode ? riderMode + ' · ' : '') + riderText : profile?.rider ? 'Padrão do artista disponível: ' + profile.rider : 'Nenhum rider selecionado')}</small>
        </div>
        <div class="actions">
          ${riderText && !riderNone ? `<button type="button" class="button small secondary" data-action="view-rider" data-kind="technical" data-index="${i}">Visualizar</button>` : ''}
          <button type="button" class="button small secondary" data-action="open-rider" data-kind="technical" data-index="${i}">${riderText || riderNone ? 'Personalizar' : 'Selecionar'}</button>
        </div>
      </div>
    </div>
    <div class="special-box">
      <div class="row">
        <div>
          <h3>Rider de camarim</h3>
          <small>${esc(camNone ? 'Não utilizar neste Show' : camText ? (camMode ? camMode + ' · ' : '') + camText : profile?.camarimRider ? 'Padrão de camarim disponível: ' + profile.camarimRider : 'Nenhum rider de camarim selecionado')}</small>
        </div>
        <div class="actions">
          ${camText && !camNone ? `<button type="button" class="button small secondary" data-action="view-camarim-rider" data-kind="camarim" data-index="${i}">Visualizar</button>` : ''}
          <button type="button" class="button small secondary" data-action="open-camarim-rider" data-kind="camarim" data-index="${i}">${camText || camNone ? 'Personalizar' : 'Selecionar'}</button>
        </div>
      </div>
    </div>
    <div class="special-box">
      ${check(prefix + 'exclusiveOn', exOn, 'Exclusividade negociada', 'data-condition-toggle="exclusive" data-index="' + i + '"')}
      ${!exOn && exHasData ? '<small class="r5-preserved-hint">Dados mantidos no rascunho. Marque novamente para editar ou incluir ao salvar.</small>' : ''}
      <div class="r5-cond-fields" ${exOn ? '' : 'hidden'}>
        <div class="two">
          ${field('Abrangência / cidade', input(prefix + 'exclusivityScope', cond.exclusivityScope ?? '', 'placeholder="Opcional" data-condition-note'))}
          ${field('Condição acordada', input(prefix + 'exclusivity', cond.exclusivity ?? '', 'placeholder="Opcional" data-condition-note'))}
          ${field('Início', dateField(prefix + 'exclusivityStart', cond.exclusivityStart ?? ''))}
          ${field('Término', dateField(prefix + 'exclusivityEnd', cond.exclusivityEnd ?? ''))}
        </div>
      </div>
    </div>
    <div class="special-box">
      ${check(prefix + 'soundOn', soundOn, 'Passagem de som', 'data-condition-toggle="sound" data-index="' + i + '"')}
      ${!soundOn && soundHasData ? '<small class="r5-preserved-hint">Dados mantidos no rascunho. Marque novamente para editar ou incluir ao salvar.</small>' : ''}
      <div class="r5-cond-fields" ${soundOn ? '' : 'hidden'}>
        <div class="two">
          ${field('Data da passagem', dateField(prefix + 'soundcheckDate', cond.soundcheckDate ?? ''))}
          ${field('Horário da passagem', timeField(prefix + 'soundcheckTime', cond.soundcheckTime ?? ''))}
        </div>
        ${field('Observação / condições', input(prefix + 'soundcheck', cond.soundcheck ?? '', 'placeholder="Opcional" data-condition-note'))}
      </div>
    </div>
    <div class="special-box">
      ${check(prefix + 'rehearsalOn', rehOn, 'Ensaio', 'data-condition-toggle="rehearsal" data-index="' + i + '"')}
      ${!rehOn && rehHasData ? '<small class="r5-preserved-hint">Dados mantidos no rascunho. Marque novamente para editar ou incluir ao salvar.</small>' : ''}
      <div class="r5-cond-fields" ${rehOn ? '' : 'hidden'}>
        <div class="two">
          ${field('Data do ensaio', dateField(prefix + 'rehearsalDate', cond.rehearsalDate ?? ''))}
          ${field('Horário do ensaio', timeField(prefix + 'rehearsalTime', cond.rehearsalTime ?? ''))}
        </div>
        ${field('Observação / condições', input(prefix + 'rehearsalContext', cond.rehearsalContext ?? '', 'placeholder="Opcional" data-condition-note'))}
      </div>
    </div>
  </div>`;
}

export function addArtistDialog(draft) {
  const present = new Set(draft.shows.map(s => s.artist).filter(Boolean));
  const available = ARTISTS.filter(name => !present.has(name));
  return `<header class="modal-heading">
    <h2 id="add-artist-title">Adicionar artista</h2>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar">${icon('close')}</button>
  </header>
  <form class="catalog-controls" data-modal-form="add-artist" novalidate>
    <p class="help">Os dados comuns de evento, data e local serão reaproveitados. Horário, condições e preço ficam independentes.</p>
    ${available.length
      ? field('Artista', select('artist', option('', 'Selecionar', '') + options(available, ''), 'required'))
      : '<p class="notice">Todos os artistas do catálogo já estão presentes neste evento. Para uma nova apresentação ou outra data do mesmo artista, use <strong>+ Outra data</strong>.</p>'}
    <p class="form-error" role="alert" hidden></p>
    <div class="actions modalfoot">
      <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
      ${available.length ? '<button type="submit" class="button primary">Adicionar</button>' : ''}
    </div>
  </form>`;
}

export function addPresentationDialog(draft, state) {
  const common = draft.common || {};
  return `<header class="modal-heading">
    <h2 id="add-presentation-title">Adicionar apresentação</h2>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar">${icon('close')}</button>
  </header>
  <form class="catalog-controls" data-modal-form="add-presentation" novalidate>
    <p class="help">Use quando o cliente contratou outra data, outro evento/local ou uma segunda apresentação real do mesmo artista no mesmo acordo.</p>
    ${field('Artista', select('artist', option('', 'Selecionar', '') + options(ARTISTS, ''), 'required'))}
    ${field('Evento', input('title', common.title || '', 'required placeholder="Ex.: Festival Tempo Azul · Dia 2" maxlength="100"'))}
    ${field('Data comercial', dateField('date', '', ''))}
    ${field('Local (opcional)', select('venueId', option('', 'Mesmo local do acordo', '') + state.venues.map(v => option(v.id, v.name, '')).join('')))}
    <p class="form-error" role="alert" hidden></p>
    <div class="actions modalfoot">
      <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
      <button type="submit" class="button primary">Adicionar</button>
    </div>
  </form>`;
}

export function riderDialog(show, index, state, kind = 'technical') {
  const isCamarim = kind === 'camarim';
  const cond = show.specialConditions ?? {};
  const profile = state.artistProfiles?.[show.artist]?.at(-1);
  const modeKey = isCamarim ? 'camarimRiderMode' : 'riderMode';
  const textKey = isCamarim ? 'camarimRider' : 'rider';
  const defaultText = isCamarim ? (profile?.camarimRider || '') : (profile?.rider || '');
  const currentMode = cond[modeKey] || (defaultText ? 'Padrão do artista (referência futura)' : 'Personalizado neste acordo');
  const currentRider = cond[textKey] || (currentMode === 'Não utilizar neste Show' ? '' : defaultText);
  return `<header class="modal-heading">
    <h2 id="rider-title">${isCamarim ? 'Rider de camarim' : 'Rider técnico'}</h2>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar">${icon('close')}</button>
  </header>
  <form class="catalog-controls" data-modal-form="rider" data-kind="${esc(kind)}" data-index="${index}" novalidate>
    <p class="help">${esc(show.artist || 'Artista a definir')} · referência independente somente nesta apresentação.</p>
    ${field(isCamarim ? 'Origem do rider de camarim' : 'Origem do rider', select('riderMode',
      option('', 'A definir', currentMode) + options(['Padrão do artista (referência futura)', 'Personalizado neste acordo', 'Não utilizar neste Show'], currentMode)))}
    ${field(isCamarim ? 'Referência do rider de camarim' : 'Referência do rider', '<textarea name="rider" rows="4" placeholder="' + (isCamarim ? 'Ex.: Bebidas, alimentação e camarim da equipe' : 'Ex.: Rider técnico padrão · palco e som') + '">' + esc(currentRider) + '</textarea>')}
    <p class="help">Independente do ${isCamarim ? 'rider técnico' : 'rider de camarim'}. Armazena a referência combinada para o acordo sem alterar Shows anteriores.</p>
    <div class="actions modalfoot">
      <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
      <button type="submit" class="button primary">Aplicar</button>
    </div>
  </form>`;
}

export function viewRiderDialog(show, state, kind = 'technical') {
  const isCamarim = kind === 'camarim';
  const cond = show.specialConditions ?? {};
  const profile = state.artistProfiles?.[show.artist]?.at(-1);
  const modeKey = isCamarim ? 'camarimRiderMode' : 'riderMode';
  const textKey = isCamarim ? 'camarimRider' : 'rider';
  const defaultText = isCamarim ? (profile?.camarimRider || '') : (profile?.rider || '');
  const mode = cond[modeKey] || (defaultText ? 'Padrão do artista (referência futura)' : 'Referência comercial');
  const text =
    mode === 'Não utilizar neste Show'
      ? 'Não utilizado neste Show.'
      : cond[textKey] || (isCamarim ? (show.camarimRider || (typeof show.camarimRiderOriginal === 'string' ? show.camarimRiderOriginal : show.camarimRiderOriginal?.name) || defaultText) : defaultText) || 'Nenhuma referência registrada.';
  return `<header class="modal-heading">
    <h2 id="view-rider-title">${isCamarim ? 'Rider de camarim' : 'Rider técnico'} · ${esc(show.artist || 'Apresentação')}</h2>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar janela">${icon('close')}</button>
  </header>
  <div class="r5-rider-view">
    <p class="help">${esc(mode)}</p>
    <div class="rider-preview">${esc(text)}</div>
    <p class="note r5-note">Referência textual registrada no cadastro comercial. Não substitui documento técnico oficial.</p>
  </div>
  <div class="actions modalfoot">
    <button type="button" class="button primary" data-action="close-overlay">Fechar</button>
  </div>`;
}

export function discardDraftDialog() {
  return `<header class="modal-heading">
    <h2 id="discard-draft-title">Descartar rascunho?</h2>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar">${icon('close')}</button>
  </header>
  <p class="help">As informações ainda não salvas deste Novo Show serão apagadas da sessão atual.</p>
  <div class="actions modalfoot">
    <button type="button" class="button secondary" data-action="close-overlay">Continuar editando</button>
    <button type="button" class="button danger" data-action="confirm-discard">Descartar rascunho</button>
  </div>`;
}

export function newView(state, ui, visible) {
  const draft = ui.draft;
  const packet = draft.shows.length > 1;
  const common = draft.common ?? {
    title: draft.shows[0]?.title || '',
    date: draft.shows[0]?.date || '',
    venueId: draft.shows[0]?.venueId || '',
    city: draft.shows[0]?.city || '',
    address: draft.shows[0]?.address || '',
  };
  const selectedVenue = state.venues.find(v => v.id === common.venueId);
  const customLocationOpen = Boolean(
    (!selectedVenue && (common.city || common.address)) ||
    (selectedVenue && ((common.city && common.city !== selectedVenue.city) || (common.address && common.address !== selectedVenue.address)))
  );
  const candidates = visible.concat(draft.shows.map(item => ({ ...item, owner: draft.owner })));
  return `<div class="registration-layout r5-new-layout">
    <a href="#comercial" class="back-link">${icon('back', 16)} Comercial</a>
    ${heading('Novo Show', 'Registre o que já está combinado. Complete os demais dados quando precisar.', '', 'Cadastro comercial')}
    <form id="new-form" class="editor new-editor" ${packet ? 'data-package' : ''} novalidate>
      <div class="formgrid">
        <div class="stack r5-form-main">
          <div class="panel registration r5-sections-host">
            <section class="formsection registration-section parties">
              <p class="eyebrow">01 · Identificação</p>
              <h2>${packet ? 'Artistas e cliente' : 'Artista e cliente'}</h2>
              <div class="r5-identity">
                <div class="r5-field identity-artists">${draftSelectMembers(draft, state, ui.role)}</div>
                <div class="r5-field">${draftCatalogField('client', clientsFor(state, draft.owner), draft.clientId, { draftOwner: draft.owner, label: 'Cliente *' })}</div>
              </div>
            </section>
            <section class="formsection registration-section">
              <p class="eyebrow">02 · Evento</p>
              <h2>Evento e local</h2>
              <div class="r5-event">
                <div class="r5-field">
                  ${field('Nome do evento *', input('common-title', common.title, 'required placeholder="Ex.: Festival Tempo Azul" maxlength="100" data-common-field="title" data-schedule'))}
                  ${field('Data do evento', dateField('common-date', common.date, 'data-common-field="date" data-schedule'))}
                  ${packet ? '<p class="r5-summary-note">Informados uma vez para o evento. Exceções individuais podem ser ajustadas em cada apresentação abaixo.</p>' : ''}
                </div>
                <div class="r5-field">
                  ${draftCatalogField('venue', state.venues, common.venueId, { name: 'common-venueId', showId: draft.shows[0]?.id || '', label: 'Local', emptyLabel: 'Selecionar' })}
                  <details class="inline-edit r5-venue-override" ${customLocationOpen ? 'open' : ''}>
                    <summary>Ajustar cidade ou endereço deste Show</summary>
                    <div class="two">
                      ${field('Cidade', input('common-city', common.city, 'placeholder="Cidade · UF" data-common-field="city" data-schedule'))}
                      ${field('Endereço deste Show', input('common-address', common.address, 'placeholder="Opcional" data-common-field="address"'))}
                    </div>
                    <p class="help">Ajustes aqui valem somente para este Show e não alteram o cadastro do local compartilhado.</p>
                  </details>
                </div>
              </div>
            </section>
            <section class="formsection registration-section">
              <p class="eyebrow">03 · Agenda</p>
              <h2>${packet ? 'Apresentações' : 'Apresentação'}</h2>
              ${draftScheduleCards(draft, state, candidates)}
            </section>
            <section class="formsection registration-section">
              <p class="eyebrow">04 · Valores</p>
              <h2>Negociação</h2>
              ${draftPricingSection(draft)}
            </section>
            <section class="formsection registration-section registration-special">
              <p class="eyebrow">05 · Complementos</p>
              <h2>Condições especiais</h2>
              ${draft.shows.map((show, i) => draftConditionCard(show, i, state)).join('')}
            </section>
          </div>
          <div class="panel pad r5-extra-card">
            <div class="row">
              <div>
                <h3>Outra data no mesmo acordo</h3>
                <small>Use apenas quando o cliente contratou mais de uma apresentação ou data.</small>
              </div>
              <button type="button" class="button small secondary" data-action="open-add-presentation">+ Outra data</button>
            </div>
          </div>
          <p class="form-error" role="alert" hidden></p>
          <div class="editor-actions formfoot">
            <button type="button" class="button secondary" data-action="discard-draft">Descartar rascunho</button>
            <button class="button primary" type="submit">Salvar negociação</button>
            <details class="save-options"><summary class="button secondary">Salvar e confirmar ${icon('down', 15)}</summary>
              <div class="save-menu"><button class="button quiet" type="submit" name="intent" value="signal">Informar sinal</button>
              <button class="button quiet" type="submit" name="intent" value="contract">Anexar contrato assinado</button></div>
            </details>
          </div>
        </div>
        <aside class="stack sticky r5-aside">
          <div class="panel pad r4-preview">
            <p class="eyebrow">Resumo do acordo</p>
            <h2 data-preview-title></h2>
            <p class="subtitle r5-preview-shows" data-preview-shows></p>
            <div class="r5-value"><small>Valor comercial</small><div class="total" data-preview-price></div></div>
            <div class="r5-side-items">
              <div class="item"><span class="muted">Data comercial</span><b data-preview-date>A definir</b></div>
              <div class="item"><span class="muted">Cliente</span><b data-preview-client>A selecionar</b></div>
              <div class="item"><span class="muted">Local</span><b data-preview-venue>A definir</b></div>
              <div class="item"><span class="muted">Parcelas combinadas</span><b data-preview-installments>R$ 0,00</b></div>
            </div>
            <div class="bar" data-preview-bar hidden><span data-preview-bar-fill style="width:0%"></span></div>
            <p class="notice" data-preview-minimum hidden></p>
            <p class="notice warn" data-preview-radar hidden></p>
            <p class="error" data-preview-over hidden></p>
          </div>
          <div class="panel pad r5-draft-note">
            <p class="eyebrow">Rascunho</p>
            <h3>Continue de onde parou</h3>
            <p class="help">Você pode navegar pela Agenda ou Comercial e voltar ao cadastro. O rascunho fica nesta sessão.</p>
          </div>
        </aside>
      </div>
    </form>
  </div>`;
}

export function sectorLinks(role, show, state = null) {
  return (show && canOpenProduction(role, show, state) ? `<a class="button secondary" href="#producao/${esc(show.id)}">Abrir Produção</a>` : '') +
    (canOpenFinance(role, show, state) ? `<a class="button secondary" href="#financeiro/${esc(show.id)}">Abrir Financeiro</a>` : '');
}

function summaryAction(state, ui, show, deal, actor = null) {
  const effActor = actor || ui.role;
  const record = deal.shows.find(item => item.id === show.id);
  return (record && canReadShow(effActor, deal, record, state)
    ? `<a class="button primary" href="#show/${esc(show.id)}">Abrir ficha comercial ${icon('arrow')}</a>` : '') + sectorLinks(effActor, record, state);
}

function summaryFacts(state, ui, show, visible, actor = null) {
  const effActor = actor || ui.role;
  const ctx = state?.people ? resolveActor(state, effActor) : null;
  const isArtistRole = ctx ? ctx.isArtist : Boolean(ROLES[ui.role]?.artist);
  return `
    ${badge(show.status)}
    <dl class="facts">
      <div><dt>Data do evento</dt><dd>${formatDate(show.date)}</dd></div>
      <div><dt>Horário da apresentação</dt><dd>${localTime(show)}</dd></div>
      ${show.overnight ? '<div><dt>Data efetiva da apresentação</dt><dd>' + formatDate(effectiveDate(show)) + '</dd></div>' : ''}
      <div><dt>Cidade</dt><dd>${esc(show.city || 'A definir')}</dd></div>
      <div><dt>Vendedor responsável</dt><dd>${seller(show.owner)}</dd></div>
      ${isArtistRole ? '<div><dt>Meu valor autorizado</dt><dd>' + money(show.artistValue) + '</dd></div>' : ''}
    </dl>
    ${radarBox(show, visible, state, false, true)}`;
}

export function summaryView(state, ui, show, deal, visible, actor = null) {
  if (!show) return deniedView('Esta apresentação está fora do escopo deste perfil.', 'agenda');
  return `
    <a href="#agenda" class="back-link">${icon('back', 16)} Agenda</a>
    ${heading(esc(show.title), esc(show.artist), '<div class="detail-actions">' + summaryAction(state, ui, show, deal, actor) + '</div>')}
    <section class="panel edit-section summary-detail">${summaryFacts(state, ui, show, visible, actor)}</section>`;
}

export function quickSummary(state, ui, show, deal, visible, actor = null) {
  const initials = show.artist.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toLocaleUpperCase('pt-BR');
  return `<header class="modal-heading">
    <div class="quick-summary-identity">
      <span class="avatar artist-avatar" aria-hidden="true">${esc(initials)}</span>
      <h2 id="quick-summary-title"><span class="quick-artist-name">${esc(show.artist)}</span><span class="quick-event-name">${esc(show.title)}</span></h2>
    </div>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar resumo" autofocus>${icon('close')}</button>
    </header>
    <div class="summary-detail">${summaryFacts(state, ui, show, visible, actor)}</div>
    <footer class="actions summary-actions">
      <a class="button quiet" href="#resumo/${esc(show.id)}">Ver página do resumo</a>
      ${summaryAction(state, ui, show, deal, actor)}
    </footer>`;
}

export function deniedView(message, area) {
  return heading('Acesso restrito', message,
    `<a class="button secondary" href="#${area}">${icon('back')} Voltar à ${area === 'agenda' ? 'Agenda' : 'lista'}</a>`);
}

export function showScopeLine(item) {
  const day = item.date ? formatDate(item.date) : 'Data a definir';
  const eff = item.overnight && item.date && item.time
    ? ' · D+1 (efetiva ' + formatDate(effectiveDate(item)) + ')'
    : item.overnight ? ' · D+1' : '';
  return [item.title, day, item.time || 'Horário a definir'].filter(Boolean).join(' · ') + eff;
}

function showScopeSummary(item) {
  return item.artist + ' · ' + showScopeLine(item);
}

function showScopeCard(item) {
  return `<div class="h-member">${memberPortrait(item.artist)}<div><strong>${esc(item.artist)}</strong><small>${esc(showScopeLine(item))}</small></div>${badge(status(item))}</div>`;
}

export function evidenceDialog(deal, show, type, requestId, writable = deal.shows) {
  const historical = show.phase === 'expired';
  const activeShows = historical ? [show] : writable.filter(item => item.phase === 'active');
  const signal = type === 'signal';
  const title = signal ? 'Informar sinal' : 'Anexar contrato assinado';
  const scopeHtml = activeShows.length > 1
    ? `<fieldset class="scope h-scope"><div class="row"><legend>Apresentações abrangidas</legend>
        <button class="button small quiet" type="button" data-action="all-scope">Selecionar todas as ativas</button></div>
        ${activeShows.map(item => `<label class="h-checkcard"><input type="checkbox" name="scope" value="${esc(item.id)}" ${item.id === show.id ? 'checked' : ''}><span>${showScopeCard(item)}</span></label>`).join('')}
      </fieldset>`
    : `<div class="h-fact">${showScopeCard(activeShows[0])}<input type="hidden" name="scope" value="${esc(activeShows[0].id)}"></div>`;
  const fieldsHtml = signal
    ? `<div class="two">
        ${field('Valor do sinal ocorrido (R$)', input('amount', '', 'required inputmode="decimal" data-numeric="money" placeholder="0,00"'))}
        ${field('Data do pagamento', dateField('paidAt', '', 'required'))}
      </div>
      <div class="h-upload-block">
        ${field('Comprovante de teste (opcional)', '<div class="h-upload"><strong>Anexe para facilitar a conferência</strong><input type="file" name="file"><small>Opcional. Apenas o nome do arquivo sintético é registrado neste laboratório.</small></div>')}
      </div>
      ${field('Observação (opcional)', '<textarea name="note" rows="2"></textarea>')}
      <p class="help">O sinal ocorrido confirma comercialmente as apresentações selecionadas. A conferência financeira é posterior.</p>`
    : `<div class="h-upload-block">
        ${field('Arquivo assinado de teste', '<div class="h-upload"><strong>Anexe o documento assinado correspondente ao acordo</strong><input type="file" name="file"><small>Apenas o nome do arquivo sintético é registrado neste laboratório.</small></div>')}
      </div>
      <div class="actions"><button type="button" class="button small quiet" data-action="sample-contract">Usar arquivo assinado de exemplo</button></div>
      <p data-file-name class="help"></p>
      ${check('signed', false, 'O arquivo representa um contrato assinado nesta simulação.')}`;
  return `<div class="h-modalhead"><div><p class="eyebrow">${esc(show.title)}</p><h2 id="evidence-modal-title">${title}</h2></div>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar janela">${icon('close')}</button></div>
    <form class="h-modal-form" data-form="${type}" data-historical="${historical}" data-request-id="${esc(requestId)}" novalidate>
      <div class="h-modalbody">${scopeHtml}${fieldsHtml}<p class="form-error" role="alert" hidden></p></div>
      <div class="h-modalfoot">
        <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
        <button type="submit" class="button primary">${signal ? 'Registrar sinal' : 'Vincular contrato'}</button>
      </div>
    </form>`;
}

export function reuseSignalDialog(deal, show, signal, requestId, writable = deal.shows) {
  const conf = signalConference(deal, signal);
  const currentIds = signalScope(deal, signal);
  const currentLabels = currentIds.map(id => deal.shows.find(s => s.id === id)).filter(Boolean).map(showScopeSummary).join('; ');
  const candidates = writable.filter(s => reusableSignal(deal, signal, s));
  const scopeHtml = candidates.length > 1
    ? `<fieldset class="scope h-scope"><legend>Apresentações a incluir na abrangência</legend>
        ${candidates.map(item => `<label class="h-checkcard"><input type="checkbox" name="scope" value="${esc(item.id)}" ${item.id === show.id ? 'checked' : ''}><span>${showScopeCard(item)}</span></label>`).join('')}
      </fieldset>`
    : `<div class="h-fact">${showScopeCard(show)}<input type="hidden" name="scope" value="${esc(show.id)}"></div>`;
  return `<div class="h-modalhead"><div><p class="eyebrow">${esc(show.title)}</p><h2 id="reuse-signal-title">Utilizar sinal existente</h2></div>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar janela">${icon('close')}</button></div>
    <form class="h-modal-form" data-form="extend-signal" data-request-id="${esc(requestId)}" novalidate>
      <div class="h-modalbody">
        <div class="h-fact"><small>Sinal já registrado · ${formatDate(signal.paidAt)} · ${esc(signalLabel(conf))}</small><strong>${money(signal.amount)}</strong>
        <small>Abrangência atual: ${esc(currentLabels)}</small></div>
        <p class="help">Selecione somente as apresentações que este compromisso realmente passou a abranger.</p>
        ${scopeHtml}
        <input type="hidden" name="signalId" value="${esc(signal.id)}">
        <p class="note r5-note">Nenhum novo recebimento será criado. O histórico e as atribuições anteriores são preservados.</p>
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="h-modalfoot">
        <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
        <button type="submit" class="button primary">Confirmar ampliação da abrangência</button>
      </div>
    </form>`;
}

function evidenceView(deal, show, currentClient, { canEditAgreement = true, canDraft = canEditAgreement, isMixedExternal = false, visibleShowIds = null } = {}) {
  const historical = show.phase === 'expired';
  const activeShows = historical ? [show] : deal.shows.filter(item =>
    item.phase === 'active' && (!visibleShowIds || visibleShowIds.includes(item.id)));
  const allowSignal = canEditAgreement && activeShows.some(item => !item.confirmedWith);
  const allowedIdSet = visibleShowIds ? new Set(visibleShowIds) : null;
  const labels = entries => (Array.isArray(entries) ? entries : [])
    .filter(id => !allowedIdSet || allowedIdSet.has(id))
    .map(id => {
      const s = deal.shows.find(item => item.id === id);
      return s ? showScopeSummary(s) : '';
    })
    .filter(Boolean)
    .join('; ');
  const visibleEvidence = (deal.evidence ?? []).filter(entry => {
    if (!isMixedExternal) return true;
    const scope = entry.type === 'signal' ? signalScope(deal, entry) : (entry.scope ?? []);
    return scope.length && scope.includes(show.id) && scope.every(id => allowedIdSet?.has(id));
  });
  const reusable = canEditAgreement ? visibleEvidence.filter(e => reusableSignal(deal, e, show)) : [];
  return `
    <section class="panel pad detail-section h-evidence-card" id="confirmation">
      <h2 tabindex="-1">Confirmação e documentos</h2>
      <p class="subtitle">${historical ? 'Registre um fato ocorrido na data histórica. A apresentação fica fora da Agenda ativa.' : 'Sinal ocorrido ou contrato assinado são as duas vias de confirmação.'}</p>
      ${canEditAgreement && !currentClient ? '<p class="help">Selecione um cliente da carteira para registrar uma evidência.</p><button type="button" class="button quiet" data-action="jump-client">Selecionar cliente</button>' : ''}
      ${canEditAgreement && !show.date && show.phase === 'active' ? '<p class="help">Para confirmar, informe a data do evento. O horário pode ficar a definir.</p><button type="button" class="button quiet" data-action="jump-schedule">Informar data do evento</button>' : ''}
      ${canEditAgreement ? `<div class="actions evidence-actions h-confirm">
        ${allowSignal ? '<button class="button primary" type="button" data-action="evidence-panel" data-panel="signal">Informar sinal</button>' : ''}
        ${activeShows.length ? '<button class="button secondary" type="button" data-action="evidence-panel" data-panel="contract">Anexar contrato assinado</button>' : ''}
        ${canDraft ? `<button class="button quiet" type="button" data-action="draft-contract">${icon('file', 16)} Gerar rascunho de teste</button>` : ''}
      </div>` : ''}
      ${reusable.length ? `<div class="actions h-reuse-actions">${reusable.map(e => `<button type="button" class="button small secondary" data-action="reuse-signal" data-signal-id="${esc(e.id)}">Utilizar sinal existente · ${money(e.amount)}</button>`).join('')}</div>` : ''}
      ${visibleEvidence.length ? '<ul class="evidence-list">' + visibleEvidence.map(entry => {
        const conference = entry.type === 'signal' ? signalConference(deal, entry) : null;
        return `
        <li><div class="evidence-summary"><span class="evidence-icon">${icon(entry.type === 'signal' ? 'check' : 'file')}</span><div><strong>${entry.type === 'signal' ? 'Sinal informado · ' + money(entry.amount) : 'Contrato assinado · simulado'}</strong>
          <p>${entry.type === 'signal' ? formatDate(entry.paidAt) : esc(entry.file)} · ${seller(entry.by)} · ${esc(new Date(entry.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</p>
          <p>Abrange ${esc(labels(entry.type === 'signal' ? signalScope(deal, entry) : entry.scope) || showScopeSummary(show))}${entry.historical ? ' · registro histórico' : ''}</p>
          <p data-evidence-client>${entry.clientAtRecord ? 'Cliente no registro · ' + esc(entry.clientAtRecord.name) : 'Cliente original indisponível neste registro'}</p>
          ${entry.note ? '<p>' + esc(entry.note) + '</p>' : ''}
          ${entry.type === 'signal' && entry.file ? '<p>Anexo de teste · ' + esc(entry.file) + '</p>' : ''}
          ${conference ? `<p data-signal-status="${esc(entry.id)}" class="${conference.status === 'missing' || conference.incoherent ? 'attention-text' : ''}">${signalLabel(conference)}${conference.status === 'missing' ? ' · compromisso preservado' : ''}</p>` : ''}
        </div></div></li>`;
      }).join('') + '</ul>' : '<p class="help">Nenhuma evidência registrada.</p>'}
    </section>`;
}

export function timeline(deal, show, { isMixedExternal = false } = {}) {
  const entries = (isMixedExternal ? [...show.history] : [...show.history, ...deal.history]).sort((a, b) => b.at.localeCompare(a.at));
  return `<section class="panel edit-section"><h2>Histórico</h2><ol class="timeline">
    ${entries.map(item => `<li><strong>${esc(item.label)}</strong>
      <small>${seller(item.by)} · ${esc(new Date(item.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</small>
      ${item.detail ? '<p>' + esc(item.detail) + '</p>' : ''}</li>`).join('')}
  </ol></section>`;
}

export const fact = (label, value, large = false) => `<div><dt>${label}</dt><dd${large ? ' class="large"' : ''}>${value}</dd></div>`;

function conditionsSummaryBlock(values = {}, headingTitle, buttonId, sectionName, { artist = '', riderIndex = null, showRiderButton = false, canEdit = true } = {}) {
  const rider = values.rider || '';
  const riderMode = values.riderMode || '';
  const riderNone = riderMode === 'Não utilizar neste Show';
  const camRider = values.camarimRider || '';
  const camMode = values.camarimRiderMode || '';
  const camNone = camMode === 'Não utilizar neste Show';
  const nonRiderEntries = Object.entries(SPECIAL_FIELDS)
    .filter(([key]) => !['rider', 'riderMode', 'camarimRider', 'camarimRiderMode'].includes(key) && values[key]);
  const groups = [
    ['Exclusividade negociada', ['exclusivityScope', 'exclusivityStart', 'exclusivityEnd', 'exclusivity']],
    ['Passagem de som', ['soundcheckDate', 'soundcheckTime', 'soundcheck']],
    ['Ensaio', ['rehearsalDate', 'rehearsalTime', 'rehearsalContext', 'rehearsal']],
  ].filter(([, keys]) => keys.some(k => values[k]));
  return `<div class="r5-field h-block">
    <div class="section-head r5-panel-head">
      <div><h3>${esc(headingTitle)}</h3>${artist ? '<small>' + esc(artist) + '</small>' : ''}</div>
      ${canEdit ? `<button type="button" class="button secondary small r4-edit" id="${esc(buttonId)}" data-action="r4-edit" data-section="${esc(sectionName)}" aria-label="Editar ${esc(headingTitle.toLowerCase())}">Editar</button>` : ''}
    </div>
    <div class="h-subtle h-rider-row">
      <div><strong>Rider técnico</strong><small>${esc(riderNone ? 'Não utilizado neste Show' : rider ? (riderMode ? riderMode + ' · ' : '') + rider : 'A definir')}</small></div>
      ${showRiderButton && rider && !riderNone ? `<button type="button" class="button small ghost" data-action="view-detail-rider" data-kind="technical" data-target="${esc(sectionName)}">Visualizar</button>` : ''}
    </div>
    <div class="h-subtle h-rider-row">
      <div><strong>Rider de camarim</strong><small>${esc(camNone ? 'Não utilizado neste Show' : camRider ? (camMode ? camMode + ' · ' : '') + camRider : 'Não informado')}</small></div>
      ${showRiderButton && camRider && !camNone ? `<button type="button" class="button small ghost" data-action="view-detail-rider" data-kind="camarim" data-target="${esc(sectionName)}">Visualizar</button>` : ''}
    </div>
    ${nonRiderEntries.length
      ? `<dl class="facts h-cond-facts">${nonRiderEntries.map(([key, label]) => fact(label, isDate(values[key]) ? formatDate(values[key]) : esc(values[key]))).join('')}</dl>`
      : `<small class="muted">${groups.length ? groups.map(([g]) => g).join(' · ') : 'Nenhuma outra condição especial informada.'}</small>`}
  </div>`;
}

function agreementPanel(state, deal, show, minimumNotice = '', { canEditAgreement = true, canEditLocal = true, canEditPrice = canEditAgreement, isMixedExternal = false } = {}) {
  const client = state.clients.find(item => item.id === deal.clientId);
  const packet = deal.shows.length > 1;
  const value = displayPrice(deal, show);
  const composition = show.composition ?? defaultComposition;
  const components = componentTotal(composition);
  const discrepancy = show.price != null && components != null && show.price !== components;
  const pending = packet && deal.total != null ? '' : incompleteQuote(show);
  const ownExtVal = isMixedExternal ? ownExternalShowValue(deal, show) : null;
  const base = isMixedExternal ? ownExtVal : installmentBase(deal, show);
  const plan = installmentLimits(deal.installments ?? [], base);
  const remaining = base == null ? null : BigInt(base) - plan.sum;
  const pkgMode = deal.packageComposition?.mode || 'global';
  const canPartialPackage = canEditAgreement && !isMixedExternal && packet && deal.priceMode !== 'individual' && ['global', 'mixed'].includes(pkgMode);
  const canPartialShow = canEditPrice && ['global', 'mixed'].includes(composition.mode) && (!packet || deal.priceMode === 'individual');
  const canPacts = canEditAgreement && !isMixedExternal && packet && (deal.priceMode !== 'individual' || deal.explicitTotal != null);
  const pactList = !isMixedExternal ? deal.shows.filter(s => s.price != null).map(s => s.artist + ': ' + money(s.price)).join(' · ') : '';
  const barPct = base != null && base > 0 ? Math.min(100, Number((plan.sum * 10000n) / BigInt(base)) / 100) : 0;
  const activeCompLabel = isMixedExternal
    ? (COMPOSITIONS[composition.mode] || 'Venda conjunta')
    : packet
      ? (deal.priceMode === 'individual' && deal.explicitTotal == null ? 'Por apresentação' : COMPOSITIONS[pkgMode] || 'Valor global')
      : COMPOSITIONS[composition.mode];
  const primaryConds = packet
    ? (show.specialConditions ?? {})
    : { ...(deal.specialConditions ?? {}), ...Object.fromEntries(Object.entries(show.specialConditions ?? {}).filter(([, v]) => v)) };
  const hasDealCondsInPacket = packet && Object.values(deal.specialConditions ?? {}).some(Boolean);
  const showTotalHeadline = isMixedExternal ? (ownExtVal != null ? money(ownExtVal) : 'Valor individual a definir') : (packet ? money(deal.total) : value);
  const showTotalLabel = isMixedExternal ? 'Valor comercial desta apresentação' : (packet ? 'Valor global negociado' : 'Valor comercial acordado');
  return `<section class="panel pad deal-panel" aria-labelledby="deal-heading">
    <div class="section-head r5-panel-head">
      <div><h2 id="deal-heading" tabindex="-1">Negociação</h2><small>${esc(activeCompLabel)} · ${isMixedExternal ? 'Apresentação em venda conjunta' : packet ? 'Pacote comercial' : 'Acordo individual'}</small></div>
      ${canEditPrice ? editSection('agreement', isMixedExternal ? 'valor desta apresentação' : 'negociação') : ''}
    </div>
    <div class="r5-value">
      <small>${showTotalLabel}</small>
      <div class="total">${showTotalHeadline}</div>
      ${!isMixedExternal && deal.priceBasis ? '<small>Preço anterior ' + money(deal.priceBasis.amount) + ' · ' + (deal.total == null ? 'subtotal conhecido ' + money(agreementValue(deal).known) + ' · adicional a definir' : 'ampliação considerada') + '</small>' : ''}
    </div>
    ${minimumNotice}
    <dl class="facts">
      ${fact('Cliente atual', esc(client?.name || 'Sem vínculo'))}
      ${packet && !isMixedExternal ? fact('Valor comercial desta apresentação', value) : ''}
      ${!isMixedExternal && deal.packageComposition && (deal.packageComposition.fee != null || deal.packageComposition.logistics != null)
        ? fact('Componentes do pacote', esc(deal.shows.filter(s => deal.packageComposition.scope.includes(s.id)).map(s => s.artist).join(' · ')) +
          [deal.packageComposition.fee != null && 'cachê ' + money(deal.packageComposition.fee), deal.packageComposition.logistics != null && 'logística ' + money(deal.packageComposition.logistics)].filter(Boolean).map(v => ' · ' + v).join(''))
        : ''}
      ${!packet || deal.priceMode === 'individual' || isMixedExternal ? fact('Composição', COMPOSITIONS[composition.mode]) : ''}
      ${composition.fee != null ? fact(composition.mode === 'global' ? 'Cachê informado à parte' : 'Cachê acordado', money(composition.fee)) : ''}
      ${composition.logistics != null ? fact(composition.mode === 'breakdown' ? 'Logística acordada' : 'Logística informada à parte', money(composition.logistics)) : ''}
      ${discrepancy ? fact('Valores informados', 'Total ' + money(show.price) + ' · componentes ' + money(components)) : ''}
      ${show.artistValue != null ? fact('Valor próprio autorizado', money(show.artistValue)) : ''}
      ${fact('Vendedor responsável', seller(deal.owner))}
      ${deal.terms ? fact('Condições negociadas', esc(deal.terms)) : ''}
    </dl>
    ${pending ? '<p class="help">' + pending + '</p>' : ''}
    ${canPartialPackage ? `<div class="h-subtle"><small>${deal.packageComposition?.fee != null || deal.packageComposition?.logistics != null
      ? 'Cachê conhecido: ' + money(deal.packageComposition.fee) + ' · logística: ' + money(deal.packageComposition.logistics)
      : 'Composição não discriminada'}</small>
      <button type="button" class="button small ghost" id="edit-partial" data-action="r4-edit" data-section="partial" data-target="package">Complementar composição</button></div>` : ''}
    ${canPartialShow ? `<div class="h-subtle"><small>${composition.fee != null || composition.logistics != null
      ? 'Cachê conhecido: ' + money(composition.fee) + ' · logística: ' + money(composition.logistics)
      : 'Composição não discriminada'}</small>
      <button type="button" class="button small ghost" id="edit-partial" data-action="r4-edit" data-section="partial" data-target="show">Complementar composição</button></div>` : ''}
    ${canPacts ? `<div class="h-subtle"><small>${pactList ? esc(pactList) : 'Valores individuais não discriminados'}</small>
      <button type="button" class="button small ghost" id="edit-pacts" data-action="r4-edit" data-section="pacts">Registrar valores individuais pactuados</button></div>` : ''}
  </section>
  <section class="panel pad agreed-payments" aria-labelledby="installments-heading">
    <div class="section-head r5-panel-head">
      <h2 id="installments-heading" tabindex="-1">Parcelas combinadas</h2>
      ${canEditAgreement ? '<button type="button" class="button secondary small r4-edit" id="edit-installments" data-action="r4-edit" data-section="installments" aria-label="Editar parcelas">Editar parcelas</button>' : ''}
    </div>
    ${deal.installments?.length
      ? (isMixedExternal
          ? `<ul>${deal.installments.map((item, index) => '<li><strong>' + (index + 1) + 'ª</strong> · ' +
              [item.date ? 'Vencimento ' + formatDate(item.date) : 'Data a definir', item.percent != null ? percentText(item.percent) + '% do acordo' : 'Parcela do acordo conjunto'].join(' · ') +
              '</li>').join('')}</ul><p class="help">Cronograma comum da venda conjunta (valores privativos de outras equipes preservados em sigilo).</p>`
          : `<ul>${deal.installments.map((item, index) => '<li><strong>' + (index + 1) + 'ª</strong> · ' + paymentText(item, base) + '</li>').join('')}</ul>`)
      : '<p class="help">Nenhuma parcela combinada.</p>'}
    ${!isMixedExternal ? `<div class="bar"><span style="width:${barPct}%"></span></div>
    <div class="row h-plan-total"><small>Total combinado</small><strong>${money(plan.sum)}</strong></div>
    ${plan.overLimit ? '<p class="notice">Parcelamento anterior com pendência de conciliação.' +
      (plan.excess ? ' Excesso de ' + money(plan.excess) + '.' : '') +
      (plan.percentExcess ? ' Percentuais informados acima de 100%.' : '') + '</p>' : ''}
    ${remaining != null && remaining > 0n ? '<p class="help">Saldo sem previsão de ' + money(remaining) + '.</p>' : ''}
    ${remaining === 0n && deal.installments?.length ? '<p class="help">Total distribuído.</p>' : ''}
    ${base == null && deal.installments?.length ? '<p class="help">Informe o valor total para calcular os percentuais.</p>' : ''}
    ${base != null && deal.installments?.some(item => item.amount == null && item.percent != null) ?
      '<p class="help">Há parcelas com valor a definir. O cálculo pode ser solicitado na edição de parcelas.</p>' : ''}` : ''}
  </section>
  <section class="panel pad h-conditions-panel" aria-labelledby="conditions-heading">
    <h2 id="conditions-heading" tabindex="-1">Condições especiais</h2>
    ${conditionsSummaryBlock(primaryConds, packet ? 'Condições desta apresentação' : 'Condições do acordo', 'edit-conditions', 'conditions', { artist: show.artist, showRiderButton: true, canEdit: canEditLocal })}
    ${hasDealCondsInPacket
      ? conditionsSummaryBlock(deal.specialConditions, 'Condições comuns do acordo', 'edit-deal-conditions', 'deal-conditions', { artist: isMixedExternal ? 'Condições comuns' : 'Acordo · ' + deal.shows.length + ' apresentações', showRiderButton: true, canEdit: canEditAgreement })
      : (packet && canEditAgreement ? '<div class="h-subtle"><small>Condições comuns do acordo não informadas</small><button type="button" class="button small ghost" id="edit-deal-conditions" data-action="r4-edit" data-section="deal-conditions">Editar condições do acordo</button></div>' : '')}
  </section>`;
}

export function partialCompositionDialog(deal, show, target) {
  const isPkg = target === 'package' && deal.shows.length > 1;
  const totalRef = isPkg ? deal.total : show.price;
  const feeVal = isPkg ? amountInput(deal.packageComposition?.fee) : amountInput(show.composition?.fee);
  const logVal = isPkg ? amountInput(deal.packageComposition?.logistics) : amountInput(show.composition?.logistics);
  const contextLabel = isPkg ? 'Pacote · ' + deal.shows.map(s => s.artist).join(' · ') : show.artist + ' · ' + show.title;
  return `<div class="h-modalhead"><div><p class="eyebrow">${esc(contextLabel)}</p><h2 id="partial-title">Composição conhecida</h2></div>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar janela">${icon('close')}</button></div>
    <form class="h-modal-form" data-form="partial" novalidate>
      <input type="hidden" name="target" value="${isPkg ? 'package' : 'show'}">
      <div class="h-modalbody">
        <div class="h-fact"><small>Total negociado preservado</small><strong>${money(totalRef)}</strong></div>
        <p class="help">Informe somente componentes efetivamente conhecidos. O restante não será calculado por suposição.</p>
        <div class="two">
          ${field('Cachê conhecido (R$)', input('fee', feeVal, 'inputmode="decimal" data-numeric="money" placeholder="A definir"'))}
          ${field('Logística conhecida (R$)', input('logistics', logVal, 'inputmode="decimal" data-numeric="money" placeholder="A definir"'))}
        </div>
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="h-modalfoot">
        <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
        <button type="submit" class="button primary">Salvar composição</button>
      </div>
    </form>`;
}

export function pactedValuesDialog(deal) {
  return `<div class="h-modalhead"><div><p class="eyebrow">Pacote · ${deal.shows.length} apresentações</p><h2 id="pacts-title">Valores individuais pactuados</h2></div>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar janela">${icon('close')}</button></div>
    <form class="h-modal-form" data-form="pacts" novalidate>
      <div class="h-modalbody">
        <div class="h-fact"><small>Preço do pacote preservado</small><strong>${money(deal.total)}</strong></div>
        <p class="help">Informe somente valores efetivamente acordados por artista. Não é um rateio.</p>
        ${deal.shows.map(s => `<div class="h-block">${showScopeCard(s)}
          ${field('Valor individual conhecido (R$)', input('pact-' + s.id, amountInput(s.price), 'inputmode="decimal" data-numeric="money" placeholder="A definir"'))}
        </div>`).join('')}
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="h-modalfoot">
        <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
        <button type="submit" class="button primary">Salvar valores</button>
      </div>
    </form>`;
}

export function installmentsDialog(deal, show) {
  const base = installmentBase(deal, show);
  const packet = deal.shows.length > 1;
  const rows = (deal.installments ?? []).map((item, i) => ({
    ...item, id: item.id || 'anterior-' + (i + 1), amount: amountInput(item.amount),
    percent: item.amount == null ? percentText(item.percent) : '', intent: percentText(item.percent), source: 'saved',
  }));
  const joint = installmentsJointMode(deal, show);
  const jointBody = joint.inline
    ? `<p class="help">Use quando uma renegociação legítima exigir atualizar o valor e as parcelas ao mesmo tempo.</p>
       ${field(joint.label, input('jointAmount', amountInput(joint.initial), 'inputmode="decimal" data-numeric="money" placeholder="Manter atual" data-joint-total-input'))}`
    : `<p class="help">${esc(joint.reason)}</p>
       <button type="button" class="button secondary" data-action="continue-joint-agreement">Revisar valor e parcelas na negociação</button>`;
  return `<div class="h-modalhead"><div><p class="eyebrow">${esc(show.title)}</p><h2 id="installments-modal-title">Editar parcelas</h2></div>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar janela">${icon('close')}</button></div>
    <form class="h-modal-form" data-form="installments" ${packet ? 'data-package' : ''} novalidate>
      <div class="h-modalbody">
        <div class="h-fact"><small>Valor do acordo</small><strong data-installment-base-display>${money(base)}</strong></div>
        <div class="installment-editor">
          <div class="row payment-heading">
            <div><h3>Parcelas combinadas</h3><small>Valor ou percentual, sem criar recebimentos.</small></div>
            <button type="button" class="button small secondary" data-action="add-installment">+ Parcela</button>
          </div>
          <div class="installment-list" data-installments>${rows.map(installmentRow).join('')}</div>
          <p class="help installment-status" data-installment-status aria-live="polite" hidden></p>
          ${rows.some(item => item.intent) ? '<button type="button" class="button small secondary" data-action="recalculate-installments">Recalcular pelos percentuais registrados</button>' : ''}
        </div>
        <div class="r52-price-total">
          <small>Parcelas combinadas</small>
          <div class="total" data-parts-total aria-live="polite"></div>
          <small data-parts-left></small>
        </div>
        <details class="inline-edit h-joint-box" data-joint-price>
          <summary>Ajustar valor do acordo junto nesta revisão (opcional)</summary>
          ${jointBody}
        </details>
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="h-modalfoot">
        <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
        <button type="submit" class="button primary">Salvar parcelas</button>
      </div>
    </form>`;
}

export function conditionsModalDialog(deal, show, target = 'conditions') {
  const isDeal = target === 'deal-conditions';
  const packet = deal.shows.length > 1;
  const values = isDeal
    ? (deal.specialConditions ?? {})
    : packet
      ? (show.specialConditions ?? {})
      : { ...(deal.specialConditions ?? {}), ...Object.fromEntries(Object.entries(show.specialConditions ?? {}).filter(([, v]) => v)) };
  const contextEyebrow = isDeal
    ? 'Acordo · ' + deal.shows.length + ' apresentações'
    : (packet ? 'Apresentação · ' + show.artist : show.artist + ' · ' + show.title);
  const title = isDeal ? 'Editar condições do acordo' : 'Editar condições especiais';
  const exOn = hasAnyValue(values, ['exclusivityScope', 'exclusivityStart', 'exclusivityEnd', 'exclusivity']);
  const soundOn = hasAnyValue(values, ['soundcheckDate', 'soundcheckTime', 'soundcheck']);
  const rehOn = hasAnyValue(values, ['rehearsalDate', 'rehearsalTime', 'rehearsalContext', 'rehearsal']);
  return `<div class="h-modalhead"><div><p class="eyebrow">${esc(contextEyebrow)}</p><h2 id="conditions-title">${title}</h2></div>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar janela">${icon('close')}</button></div>
    <form class="h-modal-form" data-form="${isDeal ? 'deal-conditions' : 'conditions'}" novalidate>
      <div class="h-modalbody">
        <div class="two">
          ${field('Origem do rider técnico', select('riderMode', option('', 'A definir', values.riderMode) + options(['Padrão do artista (referência futura)', 'Personalizado neste acordo', 'Não utilizar neste Show'], values.riderMode)))}
          ${field('Referência do rider técnico', input('rider', values.rider ?? '', 'placeholder="Ex.: Rider técnico padrão"'))}
        </div>
        <div class="two">
          ${field('Origem do rider de camarim', select('camarimRiderMode', option('', 'A definir', values.camarimRiderMode) + options(['Padrão do artista (referência futura)', 'Personalizado neste acordo', 'Não utilizar neste Show'], values.camarimRiderMode)))}
          ${field('Referência do rider de camarim', input('camarimRider', values.camarimRider ?? '', 'placeholder="Ex.: Camarim padrão do artista"'))}
        </div>
        <div class="h-condition">
          ${check('exclusiveOn', exOn, 'Exclusividade negociada', 'data-modal-cond="exclusive"')}
          <div class="h-cond-fields" data-modal-cond-fields="exclusive" ${exOn ? '' : 'hidden'}>
            <div class="two">
              ${field('Abrangência da exclusividade', input('exclusivityScope', values.exclusivityScope ?? '', 'placeholder="Opcional"'))}
              ${field('Exclusividade combinada', input('exclusivity', values.exclusivity ?? '', 'placeholder="Opcional"'))}
            </div>
            <div class="two">
              ${field('Início da exclusividade', dateField('exclusivityStart', values.exclusivityStart ?? ''))}
              ${field('Fim da exclusividade', dateField('exclusivityEnd', values.exclusivityEnd ?? ''))}
            </div>
          </div>
        </div>
        <div class="h-condition">
          ${check('soundOn', soundOn, 'Passagem de som', 'data-modal-cond="sound"')}
          <div class="h-cond-fields" data-modal-cond-fields="sound" ${soundOn ? '' : 'hidden'}>
            <div class="two">
              ${field('Data da passagem de som', dateField('soundcheckDate', values.soundcheckDate ?? ''))}
              ${field('Hora da passagem de som', timeField('soundcheckTime', values.soundcheckTime ?? ''))}
            </div>
            ${field('Contexto da passagem de som', '<textarea name="soundcheck" rows="2" placeholder="Opcional">' + esc(values.soundcheck ?? '') + '</textarea>')}
          </div>
        </div>
        <div class="h-condition">
          ${check('rehearsalOn', rehOn, 'Ensaio', 'data-modal-cond="rehearsal"')}
          <div class="h-cond-fields" data-modal-cond-fields="rehearsal" ${rehOn ? '' : 'hidden'}>
            <div class="two">
              ${field('Data do ensaio', dateField('rehearsalDate', values.rehearsalDate ?? ''))}
              ${field('Hora do ensaio', timeField('rehearsalTime', values.rehearsalTime ?? ''))}
            </div>
            ${field('Contexto do ensaio', '<textarea name="rehearsalContext" rows="2" placeholder="Opcional">' + esc(values.rehearsalContext ?? '') + '</textarea>')}
            ${values.rehearsal ? field('Registro anterior de passagem ou ensaio', '<textarea name="rehearsal" rows="2">' + esc(values.rehearsal) + '</textarea>') : ''}
          </div>
        </div>
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="h-modalfoot">
        <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
        <button type="submit" class="button primary">Salvar condições</button>
      </div>
    </form>`;
}

function clientEditor(state, deal, currentClient, canEditAgreement = true) {
  const scope = deal.shows.length;
  const inherited = deal.shows.some(item => deal.clientId && item.contactSourceClientId === deal.clientId);
  return `<section class="detail-section client-section">
    <div class="section-head r5-panel-head">
      <h2 id="client-heading" tabindex="-1">Cliente</h2>
      ${canEditAgreement ? editSection('client','cliente') : ''}
    </div>
    ${currentClient ? clientPrivateDetails(currentClient, true) : '<p class="client-detail-name">Sem vínculo</p>'}
    ${canEditAgreement ? `<form data-form="client" class="context-form" hidden novalidate>
      ${catalogField('client', clientsFor(state, deal.owner), deal.clientId)}
      ${scope > 1 ? '<p class="help">O cliente é comum às ' + scope + ' apresentações deste acordo. A troca vale para todas.</p>' : ''}
      ${deal.evidence.length ? '<p class="notice client-impact">Se houve mudança de contratante, confira o documento, o pagador e as obrigações. As evidências anteriores ficam preservadas.</p>' : ''}
      ${inherited ? '<p class="help">O contato reaproveitado acompanha o novo cliente. Registros de contato anteriores podem ser consultados em <button type="button" class="button quiet" data-action="jump-location">Local e contato</button>.</p>' : ''}
      <p class="form-error" role="alert" hidden></p>
      <div class="actions"><button type="button" class="button secondary" data-action="close-client">Cancelar</button>
        <button class="button primary">Salvar troca de cliente</button></div>
    </form>` : ''}
  </section>`;
}

function showToDraftPricing(show) {
  const c = show.composition ?? defaultComposition;
  const mode = c.mode === 'mixed' ? 'global' : (c.mode || 'global');
  return {
    pricingMode: mode,
    price: amountInput(show.price),
    fee: amountInput(c.fee),
    logistics: amountInput(c.logistics),
  };
}

export function agreementDialog(deal, show, options = {}) {
  const packet = deal.shows.length > 1;
  const localOnly = Boolean(options.localOnly);
  const base = installmentBase(deal, show);
  const plan = installmentLimits(deal.installments ?? [], base);
  const hasPendingPercent = base != null && (deal.installments ?? []).some(item => item.amount == null && item.percent != null);
  const openJoint = Boolean(options.openJoint || plan.overLimit || hasPendingPercent);
  const rows = options.draftInstallments
    ? options.draftInstallments.map((item, i) => ({ ...item, id: item.id || 'rascunho-' + (i + 1) }))
    : (deal.installments ?? []).map((item, i) => ({
        ...item, id: item.id || 'anterior-' + (i + 1), amount: amountInput(item.amount),
        percent: item.amount == null ? percentText(item.percent) : '', intent: percentText(item.percent), source: 'saved',
      }));
  let pricingHtml = '';
  if (!packet) {
    pricingHtml = draftSinglePricingFields(showToDraftPricing(show), 0, { label: 'Como foi negociado?', inPacket: false, prefixOverride: '' }) +
      (show.price != null ? `<div data-use-calculated hidden>${check('useCalculatedTotal', false, 'Usar os valores da composição no lugar do total anterior', 'data-pricing-replace')}</div>` : '') +
      '<div class="r52-price-total"><small>Total da negociação</small><div class="total" data-agreement-total aria-live="polite"></div><p class="quote-note" data-agreement-detail></p><div class="h-installment-alert" data-agreement-installment-notice hidden><p data-agreement-installment-text></p><button type="button" class="button small secondary" data-action="open-joint-installments">Revisar parcelas nesta edição</button></div></div>';
  } else {
    const activeMode = deal.priceMode === 'individual' && deal.explicitTotal == null ? 'individual' : 'package';
    const pkgMode = deal.packageComposition?.mode === 'mixed' ? 'global' : (deal.packageComposition?.mode || 'global');
    const pkgIsGlobal = pkgMode === 'global';
    const pkgIsBreakdown = pkgMode === 'breakdown';
    const pkgIsClient = pkgMode === 'client';
    pricingHtml = `<fieldset class="r4-choice quote-choice"><legend>Como o preço foi combinado?</legend>
      ${[['package', 'Preço do pacote', 'Um valor negociado para todos.'], ['individual', 'Por apresentação', 'O sistema soma os valores dos artistas.']].map(([key, text, desc]) =>
        '<div class="r52-choice-card"><input id="epm-' + key + '" type="radio" name="priceMode" value="' + key + '" ' + (activeMode === key ? 'checked' : '') + '><div><label for="epm-' + key + '">' + text + '</label><small>' + desc + '</small></div></div>').join('')}
    </fieldset>
    <div class="r52-package-block" ${activeMode === 'individual' ? 'hidden data-inactive-pricing' : ''}>
      ${field('Composição do preço', select('packageMode', draftQuoteModeOptions(pkgMode), 'data-package-mode'))}
      <div class="two r52-amount-grid">
        <div data-pkg-part="total" ${pkgIsGlobal ? '' : 'hidden'}>
          ${field('Valor global negociado (R$)', input('total', amountInput(deal.priceMode === 'individual' && deal.explicitTotal == null ? null : deal.total), 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-pricing-value'))}
        </div>
        <div data-pkg-part="fee" ${pkgIsGlobal ? 'hidden' : ''}>
          ${field('Cachê do pacote (R$)', input('packageFee', amountInput(deal.packageComposition?.fee), 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-pricing-value'))}
        </div>
        <div data-pkg-part="logistics" ${pkgIsBreakdown ? '' : 'hidden'}>
          ${field('Logística do pacote (R$)', input('packageLogistics', amountInput(deal.packageComposition?.logistics), 'inputmode="decimal" data-numeric="money" placeholder="A definir" data-pricing-value'))}
        </div>
      </div>
      <small class="r52-client-note" data-pkg-client-note ${pkgIsClient ? '' : 'hidden'}>A logística será assumida pelo contratante.</small>
    </div>
    <div class="r52-individual-block" ${activeMode === 'individual' ? '' : 'hidden data-inactive-pricing'}>
      ${deal.shows.map((s, idx) => `<div class="member-section pricing-scope" data-member-pricing="${idx}" data-show-id="${esc(s.id)}">
        ${memberHeader(s.artist, (s.date ? formatDate(s.date) : 'Data a definir') + (s.id === show.id ? ' · ficha atual' : ''))}
        ${draftSinglePricingFields(showToDraftPricing(s), idx, { label: 'Composição individual', inPacket: true, prefixOverride: 'sh-' + idx + '-' })}
      </div>`).join('')}
    </div>
    <div class="r52-price-total"><small>Total da negociação</small><div class="total" data-agreement-total aria-live="polite"></div><p class="quote-note" data-agreement-detail></p><div class="h-installment-alert" data-agreement-installment-notice hidden><p data-agreement-installment-text></p><button type="button" class="button small secondary" data-action="open-joint-installments">Revisar parcelas nesta edição</button></div></div>`;
  }
  return `<div class="h-modalhead"><div><p class="eyebrow">${esc(show.title)}</p><h2 id="r4-editor-heading">${localOnly ? 'Editar valor desta apresentação' : 'Editar negociação'}</h2></div>
    <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar janela">${icon('close')}</button></div>
    <form class="h-modal-form" data-form="agreement" ${packet ? 'data-package' : ''} ${localOnly ? 'data-local-quote' : ''} novalidate>
      <div class="h-modalbody">
        <p class="help">Os documentos, sinais e recebimentos registrados ficam preservados.</p>
        ${pricingHtml}
        ${localOnly ? '' : `${field('Condições negociadas (opcional)', '<textarea name="terms" rows="2" placeholder="Opcional">' + esc(deal.terms ?? '') + '</textarea>')}
        <details class="inline-edit h-joint-box" data-joint-installments ${openJoint ? 'open' : ''}>
          <summary>Ajustar parcelas nesta revisão (${rows.length ? rows.length + ' combinada' + (rows.length > 1 ? 's' : '') : 'opcional'})</summary>
          <div class="installment-editor">
            <div class="row payment-heading">
              <div><h3>Parcelas combinadas</h3><small>Permite conciliar valor e parcelas na mesma revisão.</small></div>
              <button type="button" class="button small secondary" data-action="add-installment">+ Parcela</button>
            </div>
            <div class="installment-list" data-installments>${rows.map(installmentRow).join('')}</div>
            <p class="help installment-status" data-installment-status aria-live="polite" hidden></p>
            ${rows.some(item => item.intent) ? '<button type="button" class="button small secondary" data-action="recalculate-installments">Recalcular pelos percentuais registrados</button>' : ''}
          </div>
        </details>`}
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="h-modalfoot">
        <button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
        <button type="submit" class="button primary">Salvar acordo</button>
      </div>
    </form>`;
}

function phasePanel(show) {
  const actions = show.phase === 'active' ? [['postponed', 'Adiar apresentação'], ['canceled', 'Cancelar apresentação']]
    : ['postponed', 'expired'].includes(show.phase) ? [['active', show.phase === 'expired' ? 'Recuperar negociação' : 'Reagendar apresentação']] : [];
  const prior = show.priorSchedule ?? show;
  return actions.length ? `<section class="detail-section phase-panel"><h2 id="phase-heading" tabindex="-1">Situação da apresentação</h2>
    ${actions.map(([action, label]) => `<details class="inline-edit"><summary${show.phase === 'postponed' ? ' id="reschedule-action"' : ''}>${label}</summary>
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

const editSection = (form, label) => `<button type="button" class="button secondary small r4-edit" id="edit-${form}" data-action="r4-edit" data-section="${form}" aria-label="Editar ${label}">Editar</button>`;

export function detailView(state, deal, show, visible, role, minimumNotice = '', actor = null) {
  const effActor = actor || role;
  const ctx = state?.people ? resolveActor(state, effActor) : null;
  const canEditAgreement = canEditSharedAgreement(effActor, deal, state);
  const canManageDeal = canManageAgreement(effActor, deal, state) && canEditShowLocal(effActor, deal, show, state);
  const canEditLocal = canEditShowLocal(effActor, deal, show, state);
  const visibleSiblings = deal.shows.filter(s => canReadShow(effActor, deal, s, state));
  const isMixedExternal = visibleSiblings.length < deal.shows.length;
  const canEditPrice = canEditAgreement ||
    (canManageDeal && deal.priceMode === 'individual' && deal.explicitTotal == null);
  const currentClient = state.clients.find(item => item.id === deal.clientId);
  const venue = state.venues.find(item => item.id === show.venueId);
  const title = esc(show.title);
  const currentStatus = status(show);
  const packet = deal.shows.length > 1;
  const historical = ['expired', 'historical', 'canceled'].includes(show.phase);
  const eyebrowText = ctx?.isExternalCtx ? 'Ficha comercial · ' + teamName(state, ctx.ctx) : 'Ficha comercial';
  return `
    <a class="back-link" href="#comercial">${icon('left', 16)} Comercial</a>
    <header class="page-heading detail-intro">
      <div><p class="eyebrow">${esc(eyebrowText)}</p><div class="titleline"><h1 tabindex="-1">${esc(show.artist)}</h1>${badge(currentStatus)}</div>
      <h2 class="r4-event-title">${title}</h2><p>${formatDate(show.date)} · ${localTime(show)}${show.city ? ' · ' + esc(show.city) : ''} · ${seller(deal.owner)}</p></div>
      <div class="detail-actions">
        ${canManageDeal && currentStatus === 'negotiation' ? `<details class="save-options confirmation-options"><summary class="button primary">Confirmar Show ${icon('down', 15)}</summary>
          <div class="save-menu"><button class="button quiet" type="button" data-action="evidence-panel" data-panel="signal">Abrir registro de sinal</button>
          <button class="button quiet" type="button" data-action="evidence-panel" data-panel="contract">Abrir anexo de contrato</button></div>
        </details>` :
          canManageDeal && show.phase === 'expired' ? '<button type="button" class="button secondary" data-action="jump-confirm">Registrar fechamento histórico</button>' : ''}
        <a class="button secondary" href="#agenda" data-agenda-day="${esc(show.date)}">Ver na Agenda</a>
        <a class="button quiet" href="#resumo/${esc(show.id)}">Resumo na Agenda</a>
        ${sectorLinks(effActor, show, state)}
      </div>
    </header>
    <div class="mobile-value"><span>${isMixedExternal ? 'Valor comercial desta apresentação' : packet ? 'Valor global negociado' : 'Valor comercial acordado'}</span>
      <strong>${isMixedExternal ? (ownExternalShowValue(deal, show) != null ? money(ownExternalShowValue(deal, show)) : 'A definir') : packet ? money(deal.total) : displayPrice(deal, show)}</strong></div>
    <div class="detail-layout">
      <div class="panel detail-body">
    <section class="panel r4-members"><div class="r4-panel-heading"><h2>${isMixedExternal ? 'Apresentação neste acordo' : 'Apresentações do acordo'}</h2></div>
      <div class="siblings">${visibleSiblings.map(item => `<a href="#show/${esc(item.id)}" ${item.id===show.id?'aria-current="page"':''}><span><strong>${esc(item.artist)}</strong><small>${esc(item.title)} · ${formatDate(item.date)}</small></span>${badge(status(item))}</a>`).join('')}</div>
      ${isMixedExternal ? '<p class="help">Venda conjunta. A ficha mostra as apresentações e os documentos disponíveis no seu acesso.</p>' : ''}
      ${canManageDeal && visibleSiblings.some(s=>s.phase==='active') ? `<details class="inline-edit"><summary>Adicionar apresentação</summary>
      <form data-form="include-show" data-request-id="${uid()}" class="context-form" novalidate>
        <p class="help">Dados comuns sugeridos a partir desta apresentação. Altere livremente se o local ou a data forem diferentes. Preço, horário, status e evidências começam independentes.</p>
        ${field('Artista',select('artist',option('','Selecionar artista','')+options(ARTISTS,'')))}
        ${field('Nome da nova apresentação',input('title',show.title,'maxlength="100"'))}
        ${field('Data da nova apresentação',dateField('date',''))}
        ${locationFields({ id: '', venueId: show.venueId, city: show.city, address: show.address }, state, '', { city: 'Cidade da nova apresentação', address: 'Endereço da nova apresentação' })}
        <p class="form-error" role="alert" hidden></p><button class="button primary">Incluir em negociação</button></form></details>` : ''}
    </section>
        ${clientEditor(state, deal, currentClient, canEditAgreement)}
        <section class="detail-section">
          <div class="section-head r5-panel-head"><h2 id="schedule-heading" tabindex="-1">Data e horário</h2>${canEditLocal && show.phase !== 'postponed' && show.phase !== 'expired' ? editSection('schedule','data e horário') : ''}</div>
          <dl class="facts schedule-summary">
            ${fact(historical ? 'Data do evento histórica' : 'Data do evento', formatDate(show.date), true)}
            ${fact('Apresentação', localTime(show) + (show.overnight ? '<small>Data efetiva da apresentação · ' + formatDate(effectiveDate(show)) + '</small>' : ''), true)}
            ${fact('Duração prevista', show.duration ? show.duration + ' min' : 'A definir')}
          </dl>
          ${show.priorSchedule?.date ? '<p class="help">Data anterior · ' + formatDate(show.priorSchedule.date) + '</p>' : ''}
          ${show.phase === 'active' ? radarBox(show, visible, state, false, true) : ''}
          ${canEditLocal && show.phase !== 'postponed' && show.phase !== 'expired' ? `<form class="context-form" data-form="schedule" data-editor="detail" hidden novalidate>
              ${scheduleFields(show)}
              <div data-radar>${radarContent(show, visible, state)}</div>
              <p class="form-error" role="alert" hidden></p>
              <div class="actions"><button type="button" class="button secondary" data-action="close-overlay">Cancelar</button><button class="button primary">Salvar horário</button></div>
            </form>` : ''}
          ${canManageDeal && show.confirmedWith && ['active', 'postponed', 'historical'].includes(show.phase) ? `<details class="inline-edit"><summary>Corrigir data de fato ocorrido</summary>
            <form class="context-form" data-form="historical-schedule" novalidate>
              <p>Use para corrigir a data de uma apresentação anterior ao dia de teste. A ficha ficará no Histórico, com o mesmo ID e as evidências originais.</p>
              ${scheduleFields({})}
              ${field('Observação (opcional)', '<textarea name="note" rows="2"></textarea>')}
              <p class="form-error" role="alert" hidden></p>
              <button class="button secondary">Registrar correção histórica</button>
            </form>
          </details>` : ''}
        </section>
        ${canManageDeal ? phasePanel(show) : ''}
        <section class="detail-section">
          <div class="section-head r5-panel-head"><h2 id="location-heading" tabindex="-1">Local e contato</h2>${canEditLocal ? editSection('location','local e contato') : ''}</div>
          ${venue ? venuePreview(venue) : ''}
          <dl class="facts">
            ${!venue ? fact('Local', 'A definir' + (show.city ? '<small>' + esc(show.city) + '</small>' : '')) : fact('Cidade deste Show', esc(show.city || 'A definir'))}
            ${show.contact && !show.contactSourceClientId ? fact('Contato comercial registrado no Show', esc(show.contact)) : ''}
            ${show.venueTelephone && show.venueTelephone !== venue?.telephone ? fact('Telefone operacional registrado no Show', esc(show.venueTelephone)) : ''}
            ${show.venueEmail && show.venueEmail !== venue?.email ? fact('E-mail operacional registrado no Show', esc(show.venueEmail)) : ''}
            ${fact('Endereço do Show', esc(show.address || 'A definir'))}
          </dl>
          ${canEditLocal ? `<form class="context-form" data-form="location" hidden novalidate>
            <p class="help">Estas alterações valem somente para esta apresentação.</p>
            ${locationFields(show, state)}
            <p class="form-error" role="alert" hidden></p>
            <div class="actions"><button type="button" class="button secondary" data-action="close-overlay">Cancelar</button><button class="button primary">Salvar local e contato</button></div>
          </form>` : ''}
        </section>
        <section class="detail-section">
          <div class="section-head r5-panel-head"><h2 id="identity-heading" tabindex="-1">Identificação</h2>${canEditLocal ? editSection('identity','identificação') : ''}</div>
          <dl class="facts">${fact('Evento', title)}${fact('Artista', esc(show.artist))}</dl>
          ${canEditLocal ? `<form class="context-form" data-form="identity" hidden novalidate>
            ${field('Nome do evento', input('title', show.title, 'maxlength="100"'))}
            <p class="form-error" role="alert" hidden></p>
            <div class="actions"><button type="button" class="button secondary" data-action="close-overlay">Cancelar</button><button class="button primary">Salvar nome do evento</button></div>
          </form>` : ''}
        </section>
      </div>
      <aside class="detail-side">
        ${evidenceView(deal, show, currentClient, { canEditAgreement: canManageDeal, canDraft: canEditAgreement, isMixedExternal, visibleShowIds: visibleSiblings.map(s => s.id) })}
        ${agreementPanel(state, deal, show, minimumNotice, { canEditAgreement, canEditLocal, canEditPrice, isMixedExternal })}
        ${timeline(deal, show, { isMixedExternal })}
      </aside>
    </div>`;
}

export function rowMenu(label, id, entries, action='operation-dialog', item='') {
  const menuId = 'menu-' + uid();
  return `<div class="r2-menu-host">
    <button type="button" id="${menuId}-button" class="button quiet r2-icon-button" data-action="row-menu" data-context-id="${esc(item || id)}"
      aria-label="Mais ações · ${esc(label)}" aria-haspopup="menu" aria-expanded="false" aria-controls="${menuId}">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M5 10.3a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4Zm7 0a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4Zm7 0a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4Z"/></svg>
    </button><div class="r2-menu" id="${menuId}" role="menu" aria-labelledby="${menuId}-button" popover>${entries.filter(Boolean).map(([text, command]) =>
      `<button type="button" role="menuitem" data-action="${action}" data-item="${esc(item)}" data-command="${command}" data-id="${esc(id)}">${text}</button>`).join('')}</div>
  </div>`;
}
