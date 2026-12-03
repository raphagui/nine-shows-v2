import {
  DEMO_DAY, ROLES, addDays, addDeal, addEvidence, allShows, attachDraft, blankShow, canRead,
  canSee, canSell, changePhase, correctHistoricalSchedule, editAgreement, editIdentity, editLocation, editSchedule, findShow, isDate, markSignal,
  parseLocalDate, summary,
} from './domain.mjs';
import { seed } from './seed.mjs';
import {
  agendaView, commercialView, deniedView, detailView, newView, nightHint, radarContent,
  shell, summaryView,
} from './views.mjs';

const STATE_KEY = 'nine-shows-p01-r-state-v1';
const ROLE_KEY = 'nine-shows-p01-r-role-v1';
const CONTRACT_SAMPLE = 'contrato-assinado-sintetico.txt';
const CONTRACT_TEXT = [
  'NINE SHOWS P01-R — DOCUMENTO SINTÉTICO PARA TESTE',
  'Este arquivo representa um contrato assinado exclusivamente no laboratório.',
  'Sem partes reais, assinatura autêntica ou efeito jurídico.',
].join('\n');
const commercialFilters = { query: '', commercialGroup: 'active', commercialStatus: '', commercialArtist: '', commercialOwner: '' };
const app = document.querySelector('#app');
const live = document.querySelector('#announcement');

function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readState() {
  try {
    return JSON.parse(stored(STATE_KEY)) ?? seed();
  } catch {
    return seed();
  }
}

let state = readState();
const initialRole = stored(ROLE_KEY);
const ui = {
  role: Object.hasOwn(ROLES, initialRole) ? initialRole : 'ana',
  day: DEMO_DAY, month: DEMO_DAY.slice(0, 7), view: 'month',
  ...commercialFilters, agendaArtist: '', agendaStatus: '', draft: null, flash: '',
};

function save() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    ui.flash += ' O navegador manteve as alterações apenas nesta sessão.';
  }
}

function route() {
  const [area = '', id = ''] = location.hash.slice(1).split('/');
  return { area: ['agenda', 'comercial', 'novo', 'show', 'resumo'].includes(area) ? area : 'agenda', id };
}

const visibleShows = () => allShows(state).filter(show => canSee(ui.role, show));
const currentShow = () => findShow(state, route().id);

function makeDraft(date) {
  const show = blankShow();
  if (isDate(date)) show.date = date;
  return { owner: ui.role === 'admin' ? 'ana' : ui.role, clientId: '', total: '', terms: '', shows: [show] };
}

function render(focus = '') {
  const { area, id } = route();
  const visible = visibleShows();
  const found = id && findShow(state, id);
  let content;
  if (area === 'resumo') {
    content = summaryView(state, ui, summary(state, id, ui.role), found?.deal, visible);
  } else if (area === 'show') {
    content = found && canRead(ui.role, found.deal)
      ? detailView(state, found.deal, found.show, visible)
      : deniedView('A ficha comercial está disponível para o vendedor responsável e ADMIN.', 'agenda');
  } else if (area === 'novo' && canSell(ui.role)) {
    ui.draft ??= makeDraft(id);
    content = newView(state, ui, visible);
  } else if (area === 'comercial' && canSell(ui.role)) {
    content = commercialView(state, ui, visible);
  } else if (area === 'agenda') {
    content = agendaView(state, ui, visible);
  } else {
    content = deniedView('Este perfil tem acesso à sua visão da Agenda.', 'agenda');
  }
  app.innerHTML = shell(content, area, ui.role, ui.flash);
  if (focus) app.querySelector(focus)?.focus({ preventScroll: true });
}

function go(hash, message = '') {
  ui.flash = message;
  if (message) live.textContent = message;
  if (location.hash === hash) render('h1');
  else {
    history.pushState(null, '', hash);
    render('h1');
    window.scrollTo(0, 0);
  }
}

function update(message, focus = 'h1') {
  ui.flash = message;
  save();
  live.textContent = ui.flash;
  render(focus);
  if (focus !== 'h1') {
    const title = app.querySelector(focus);
    if (title) {
      (title.closest('.section-head') ?? title).after(app.querySelector('.flash'));
      title.scrollIntoView({ block: 'nearest' });
    }
  }
}

function changeCalendar(action, button) {
  if (action === 'view') ui.view = button.dataset.view;
  if (action === 'day') {
    ui.day = button.dataset.date;
    ui.month = ui.day.slice(0, 7);
  }
  if (action === 'today') {
    ui.day = DEMO_DAY;
    ui.month = DEMO_DAY.slice(0, 7);
  }
  if (action === 'period') {
    const step = Number(button.dataset.step);
    const initial = new Date(ui.month + '-01T12:00:00Z');
    initial.setUTCMonth(initial.getUTCMonth() + step);
    ui.day = ui.view === 'day' ? addDays(ui.day, step) : initial.toISOString().slice(0, 10);
    ui.month = ui.day.slice(0, 7);
  }
  const selector = action === 'day' ? '[data-date="' + ui.day + '"]' :
    action === 'view' ? '[data-view="' + ui.view + '"]' :
    action === 'period' ? '[data-step="' + button.dataset.step + '"]' : '[data-action="today"]';
  render(selector);
}

function readInputs(container, show, prefix = '') {
  const copy = { ...show };
  for (const key of ['title', 'artist', 'date', 'time', 'duration', 'overnight', 'venueId', 'city', 'address', 'contact', 'price', 'artistValue']) {
    const field = container.querySelector('[name="' + prefix + key + '"]');
    if (field) copy[key] = field.type === 'checkbox' ? field.checked : key === 'date' ? parseLocalDate(field.value) : field.value;
  }
  return copy;
}

function syncDraft() {
  const form = document.querySelector('#new-form');
  if (!form || !ui.draft) return;
  const { draft } = ui;
  for (const key of ['owner', 'clientId', 'total', 'terms']) {
    const control = form.elements.namedItem(key);
    if (control) draft[key] = control.value;
  }
  draft.shows = draft.shows.map((show, i) => readInputs(form, show, 's' + i + '-'));
}

function refreshRadar(field) {
  const editor = field.closest('[data-editor]');
  if (!editor) return;
  const mode = editor.dataset.editor;
  const draft = editor.closest('#new-form');
  const candidates = visibleShows();
  if (draft) candidates.push(...ui.draft.shows.map(item => ({ ...item, owner: ui.draft.owner })));
  const editors = draft ? [...draft.querySelectorAll('[data-editor]')] : [editor];
  for (const current of editors) {
    const show = draft ? ui.draft.shows[Number(current.dataset.editor)] :
      readInputs(current, { ...currentShow().show, phase: mode === 'phase' ? 'active' : currentShow().show.phase });
    const radar = current.querySelector('[data-radar]');
    const night = current.querySelector('[data-night]');
    if (night) night.innerHTML = nightHint(show);
    if (radar) {
      const box = radar.closest('[data-form-radar]');
      if (box) box.hidden = !isDate(show.date) || !show.artist;
      radar.innerHTML = radarContent(show, candidates, state);
    }
  }
}

function maskDateOrTime(field) {
  const digits = field.value.replace(/\D/g, '');
  const before = field.value.slice(0, field.selectionStart).replace(/\D/g, '').length;
  const slices = field.dataset.mask === 'date'
    ? [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)]
    : [digits.slice(0, 2), digits.slice(2, 4)];
  field.value = slices.filter(Boolean).join(field.dataset.mask === 'date' ? '/' : ':');
  const caret = before + Number(before > 2) + Number(before > 4);
  field.setSelectionRange(caret, caret);
}

function reuseVenue(control) {
  const venue = state.venues.find(item => item.id === control.value);
  if (!venue) return;
  const form = control.closest('form');
  const prefix = control.name.replace('venueId', '');
  form.elements.namedItem(prefix + 'city').value = venue.city;
  form.elements.namedItem(prefix + 'address').value = venue.address;
}

function filter(field) {
  const { name, value } = field;
  ui[name] = value;
  ui.flash = '';
  render('[name="' + name + '"]');
  if (name === 'query') {
    const replacement = app.querySelector('[name="query"]');
    replacement.setSelectionRange(value.length, value.length);
  }
}

app.addEventListener('input', event => {
  const field = event.target;
  if (field.name === 'query') {
    filter(field);
    return;
  }
  if (field.matches('[data-mask]')) maskDateOrTime(field);
  if (field.closest('#new-form')) syncDraft();
  if (field.matches('[data-schedule]')) refreshRadar(field);
});

app.addEventListener('change', event => {
  const field = event.target;
  if (field.id === 'role') {
    ui.role = field.value;
    ui.draft = null;
    Object.assign(ui, commercialFilters, { agendaArtist: '', agendaStatus: '' });
    try { localStorage.setItem(ROLE_KEY, ui.role); } catch { /* Sessão em memória */ }
    go('#agenda', 'Perfil de teste: ' + ROLES[ui.role].label + '.');
  } else if (field.matches('select[data-filter]')) {
    filter(field);
  } else if (field.name === 'owner' && field.closest('#new-form')) {
    syncDraft();
    ui.draft.clientId = '';
    render('[name="owner"]');
  } else if (field.matches('[data-venue]')) {
    reuseVenue(field);
    syncDraft();
    refreshRadar(field);
  } else if (field.type === 'file') {
    const form = field.form;
    const label = form.querySelector('[data-file-name]');
    if (label) label.textContent = '';
  }
});

function downloadDraft(deal, show) {
  const name = 'rascunho-p01-' + show.id + '.txt';
  const body = [
    'NINE SHOWS P01 — RASCUNHO SINTÉTICO SEM ASSINATURA',
    show.title, show.artist, show.date || 'Data a definir',
    'Amostra de laboratório, sem efeito jurídico.',
  ].join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  attachDraft(deal, ui.role, name);
  update('Rascunho sintético baixado.');
}

function useSampleContract(form) {
  const error = form.querySelector('.form-error');
  error.hidden = true;
  try {
    const file = new File([CONTRACT_TEXT], CONTRACT_SAMPLE, { type: 'text/plain' });
    const selection = new DataTransfer();
    selection.items.add(file);
    form.elements.file.files = selection.files;
    form.elements.signed.checked = true;
    form.querySelector('[data-file-name]').textContent = 'Arquivo de teste anexado.';
  } catch {
    error.textContent = 'O navegador não conseguiu anexar a amostra. Selecione um arquivo sintético.';
    error.hidden = false;
  }
}

function contextAction(action, button, found) {
  const { deal, show } = found;
  if (action === 'jump-confirm') {
    const title = app.querySelector('#confirmation h2');
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start' });
  }
  if (action === 'draft-contract') downloadDraft(deal, show);
  if (action === 'signal-check') {
    markSignal(deal, ui.role, button.dataset.id, button.dataset.next);
    update('Conferência simulada atualizada. A situação da apresentação foi preservada.', '#confirmation h2');
  }
  if (action === 'evidence-panel') {
    const panel = button.closest('section').querySelector('[data-form="' + button.dataset.panel + '"]');
    panel.hidden = false;
    panel.querySelector('input:not([type="hidden"]), textarea')?.focus();
  }
  if (action === 'close-panel') {
    const panel = button.closest('form');
    panel.hidden = true;
    panel.closest('section').querySelector('[data-panel="' + panel.dataset.form + '"]').focus();
  }
  if (action === 'all-scope') {
    for (const checkbox of button.closest('fieldset').querySelectorAll('input[type="checkbox"]')) checkbox.checked = true;
  }
  if (action === 'sample-contract') {
    const form = button.closest('form');
    useSampleContract(form);
  }
}

app.addEventListener('keydown', event => {
  if (!event.target.matches('[data-action="day"]')) return;
  const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  if (!Object.hasOwn(days, event.key)) return;
  event.preventDefault();
  ui.flash = '';
  ui.day = addDays(event.target.dataset.date, days[event.key]);
  ui.month = ui.day.slice(0, 7);
  render('[data-date="' + ui.day + '"]');
});

app.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action } = button.dataset;
  if (['view', 'day', 'today', 'period'].includes(action)) {
    ui.flash = '';
    changeCalendar(action, button);
    if (action === 'day' && event.pointerType === 'touch') {
      const title = app.querySelector('#day-title');
      title?.focus({ preventScroll: true });
      title?.scrollIntoView({ block: 'start' });
    }
  } else if (action === 'commercial-group') {
    ui.commercialGroup = button.dataset.group;
    ui.commercialStatus = '';
    ui.flash = '';
    render('[data-group="' + ui.commercialGroup + '"]');
  } else if (action === 'reset') {
    const dialog = app.querySelector('#reset-dialog');
    dialog.addEventListener('close', () => {
      if (dialog.returnValue !== 'reset') return;
      state = seed();
      Object.assign(ui, { day: DEMO_DAY, month: DEMO_DAY.slice(0, 7), view: 'month', draft: null, agendaArtist: '', agendaStatus: '', ...commercialFilters });
      ui.flash = '';
      save();
      go('#agenda', 'Cenários sintéticos restaurados.');
    }, { once: true });
    dialog.showModal();
  } else if (['add-show', 'remove-show'].includes(action)) {
    syncDraft();
    if (action === 'add-show') ui.draft.shows.push({ ...blankShow(), artist: ui.draft.shows[0].artist });
    else ui.draft.shows.splice(Number(button.dataset.index), 1);
    render(action === 'add-show' ? '[name="s' + (ui.draft.shows.length - 1) + '-title"]' : '.add-show');
  } else {
    const found = currentShow();
    if (found && canRead(ui.role, found.deal)) contextAction(action, button, found);
  }
});

app.addEventListener('submit', event => {
  const form = event.target;
  if (form.closest('dialog')) return;
  event.preventDefault();
  const errorBox = form.querySelector('.form-error');
  if (!errorBox) return;
  errorBox.hidden = true;
  try {
    if (form.id === 'new-form') {
      syncDraft();
      const deal = addDeal(state, ui.role, ui.draft);
      ui.draft = null;
      ui.flash = 'Negociação salva.';
      save();
      go('#show/' + deal.shows[0].id, ui.flash);
      return;
    }
    const found = currentShow();
    if (!found || !canRead(ui.role, found.deal)) return;
    const { deal, show } = found;
    const data = new FormData(form);
    if (form.dataset.form === 'schedule') {
      editSchedule(state, deal, show, ui.role, readInputs(form, show));
      update('Data e horário salvos. Radar atualizado.', '#schedule-heading');
    } else if (form.dataset.form === 'historical-schedule') {
      correctHistoricalSchedule(deal, show, ui.role, readInputs(form, {}), data.get('note'));
      update('Data histórica corrigida. Confirmação e evidências preservadas.', '#schedule-heading');
    } else if (form.dataset.form === 'location') {
      editLocation(state, deal, show, ui.role, readInputs(form, show));
      update('Local e contato deste Show salvos.', '#location-heading');
    } else if (form.dataset.form === 'identity') {
      editIdentity(deal, show, ui.role, data.get('title'));
      update('Nome do evento salvo.', '#identity-heading');
    } else if (form.dataset.form === 'agreement') {
      editAgreement(state, deal, show, ui.role, Object.fromEntries(data));
      update('Acordo salvo. Os registros anteriores foram preservados.', '#deal-heading');
    } else if (form.dataset.form === 'phase') {
      const phase = data.get('phase');
      const proposal = phase === 'active' ? { ...readInputs(form, {}), retainDate: data.has('retainDate') } : null;
      changePhase(state, deal, show, ui.role, phase, data.get('note'), proposal);
      update(phase === 'active' ? 'Atualização registrada. Consulte a nova data e o histórico.' : 'Desfecho registrado no histórico.', '#phase-heading');
    } else {
      const wasConfirmed = Boolean(show.confirmedWith);
      const entry = addEvidence(state, deal, ui.role, {
        type: form.dataset.form, scope: data.getAll('scope'), amount: data.get('amount'),
        paidAt: parseLocalDate(data.get('paidAt')), historical: form.dataset.historical === 'true', note: data.get('note'), signed: data.has('signed'),
        file: data.get('file')?.name,
      });
      const changedThisShow = !wasConfirmed && show.confirmedWith === entry.id;
      update(entry.historical ? 'Fechamento histórico registrado.' : changedThisShow ? 'Confirmação comercial registrada.' :
        entry.type === 'contract' ? 'Contrato vinculado ao acordo.' : 'Sinal registrado no acordo.', '#confirmation h2');
    }
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
    errorBox.scrollIntoView({ block: 'nearest' });
  }
});

document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  document.querySelector('#main').focus();
});

window.addEventListener('hashchange', () => {
  ui.flash = '';
  render('h1');
  window.scrollTo(0, 0);
});

render();
