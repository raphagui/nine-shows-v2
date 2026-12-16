import { commercialConfirmation, showCommercialImpact } from './commercial-impact-view.mjs';
import {
  ARTISTS, DEMO_DAY, ROLES, SPECIAL_FIELDS, addDays, agreementValue, includePresentation, extendSignals, addDeal, addEvidence, allShows, attachDraft, availability, blankShow, canAccessCommercial, canEditShowLocal, canEditSharedAgreement, canManageAgreement, canRead, canReadShow,
  canSee, canSell, changePhase, clientsFor, commercialValue, configureEnvironment, amountInput, calculateInstallments, cents, componentTotal, correctHistoricalSchedule, createClient, createVenue,
  editAgreement, editIdentity, editLocation, editPactedShowValues, editPartialComposition, editSchedule, expirePastNegotiations, findShow, formatDate, isAdmin, isDate, isTime, money, normalizeTime, projectAgreementEdit, projectPackageQuote, radar, suggestsOvernight,
  incompleteQuote, inheritedInstallmentIssue, installmentBase, installmentsJointMode, parseLocalDate, paymentText, percentText, percentUnits, readQuote, replaceClient, scheduleText, shareOfTotal, summary, uid,
} from './domain.mjs';
import { signalScope } from './signals.mjs';
import { RUNTIME } from './runtime-config.mjs';
import { financeIndex, financeShow } from './r1-finance.mjs';
import { artistIndex, minimumNoticeHtml, openProfileDialog, showSettings } from './r1-artists.mjs';
import { payAgreed } from './r1-agreement.mjs';
import { openDatePicker, openOverlay, requestCloseOverlay } from './overlays.mjs';
import { useAddressCatalog } from './address-catalog.mjs';
import { checkNumericInputs, useNumericInputs } from './numeric-inputs.mjs';
import {
  addArtistDialog, addPresentationDialog, agendaView, agreementDialog, agreementOverviewDialog, catalogEditor, clientPrivateDetails, clientOptionLabel, commercialView, conditionsModalDialog, deniedView, detailView, discardDraftDialog, effectiveHint, evidenceDialog, installmentRow, installmentsDialog, newView, nightCheckboxLabel, nightHint, nightRelevant, normalize, pactedValuesDialog, partialCompositionDialog, radarContent, quickSummary, reuseSignalDialog, riderDialog, icon,
  shell, summaryView, conditionEditor, esc, localToday, venuePreview, viewRiderDialog,
} from './views.mjs';

import { importTeamForm, operationDetail, operationDialog, operationList, personDialog, r2ModalCommands } from './production-views.mjs';
import {
  assignProduction, canEditCosts, canOpenFinance, canOpenProduction, deliver, financeAccess, importTeam,
  markPaid, peopleFor, person, productionAccess, registerPerson, removeEntry, sampleProof, saveEntry, savePayment, searchPeople, undoPayment,
} from './production.mjs';

import { confirmReceiptOriginsBatch, importLegacyReceipts, markReceived, reviseReceiptLink, reviewSignal, saveReceipt, undoReceipt } from './receipts.mjs';

import { economicDialog, shareFields } from './settlement-views.mjs';
import { economicCommand, previewTerms } from './settlement-commands.mjs';
import { auditClosedChanges, reviewImportedClosures, statement } from './settlement.mjs';
import { artistPdf } from './artist-pdf.mjs';
import {
  NINE_TEAM_ID,
  activeLoginAccounts,
  actorWithContext,
  canAccessCommercialArea,
  canAccessTeam,
  canEditShowOperational,
  canManagePeople,
  canOpenArtistProfile,
  canReadShowCommercial,
  canSeeShow,
  canSellInContext,
  resolveActor,
  teamName,
} from './teams.mjs';
import {
  deriveNotifications,
  homeView,
  loginView,
  myShowsView,
  notificationsView,
  openUx3Dialog,
  peopleIndexView,
  personDetailView,
  readNoticeKey,
  teamDetailView,
  teamsIndexView,
  unreadNoticeCount,
  uxIco,
} from './ux03b-views.mjs';
import {
  defaultReportUi,
  exportActiveReportTableCsv,
  getReportSource,
  openReportSourceModal,
  reportsView,
  setCommercialRankingSharing,
} from './reports-views.mjs';

const IS_HO05 = Boolean(RUNTIME.isDemo);
const DEMO_META = RUNTIME.demoMeta;
const seed = RUNTIME.seed;
const STATE_KEY = RUNTIME.stateKey;
const PRIOR_STATE_KEYS = RUNTIME.priorStateKeys;
const ROLE_KEY = RUNTIME.roleKey;
const CONTRACT_SAMPLE = 'contrato-assinado-sintetico.txt';
const CONTRACT_TEXT = [
  'NINE SHOWS P01-R4.3 — DOCUMENTO SINTÉTICO PARA TESTE',
  'Este arquivo representa um contrato assinado exclusivamente no laboratório.',
  'Sem partes reais, assinatura autêntica ou efeito jurídico.',
].join('\n');
const operationFilters = { operationQuery: '', operationArtist: '', operationStatus: '', financeMode:'', financeTab: 'receipts', financeIndexTab: 'fechamentos', teamFeeQuery: '', teamFeeStatus: '', teamFeeTeam: '', teamFeePeriod: '' };
const operationDrafts = new Map();
const commercialFilters = { query: '', commercialDate:'', commercialGroup: 'active', commercialStatus: '', commercialArtist: '', commercialOwner: '' };
const app = document.querySelector('#app');
const live = document.querySelector('#announcement');
useNumericInputs(app);

function adjustForKeyboard() {
  const viewport = window.visualViewport;
  const keyboard = viewport && viewport.scale === 1 && innerHeight - viewport.height > 120;
  document.documentElement.classList.toggle('keyboard-open', Boolean(keyboard));
}
window.visualViewport?.addEventListener('resize', adjustForKeyboard);

function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function snapshot() {
  for (const key of [STATE_KEY, ...PRIOR_STATE_KEYS]) {
    const raw = stored(key);
    if (raw != null) return { key, raw };
  }
  return { key: null, raw: null };
}

function readState({ key, raw }) {
  if (raw == null) return seed();
  try {
    const data = JSON.parse(raw);
    if (Array.isArray(data?.deals) && Array.isArray(data.clients) && Array.isArray(data.venues) &&
      data.deals.every(deal => Array.isArray(deal?.shows) && Array.isArray(deal.evidence) && Array.isArray(deal.history))) {
      const hydrated = reviewImportedClosures(importLegacyReceipts(data));
      if (typeof RUNTIME.upgradeState === 'function') {
        const { state: next, upgraded } = RUNTIME.upgradeState(hydrated);
        if (upgraded) {
          try {
            if (RUNTIME.backupKey && stored(RUNTIME.backupKey) == null) {
              localStorage.setItem(RUNTIME.backupKey, raw);
            }
            const serialized = JSON.stringify(next);
            localStorage.setItem(STATE_KEY, serialized);
            savedState = { key: STATE_KEY, raw: serialized };
          } catch { /* Preserva estado original no storage em caso de falha de gravação. */ }
          return next;
        }
      }
      return hydrated;
    }
  } catch { /* Preserva a chave original para recuperação. */ }
  return null;
}

let savedState = snapshot();
let state = readState(savedState);
let incompatible = !state;
state ??= seed();
// ADV16 / S27: Deterministic clock expiration on boot/load (idempotent, never touches confirmed, undated or future negotiations!)
if (!incompatible) {
  const autoExpired = expirePastNegotiations(state, DEMO_DAY);
  if (autoExpired.length > 0 && savedState.raw != null) {
    try {
      const serialized = JSON.stringify(state);
      localStorage.setItem(STATE_KEY, serialized);
      savedState = { key: STATE_KEY, raw: serialized };
    } catch { /* Mantém estado em memória caso localStorage esteja indisponível. */ }
  }
}
let storageMessage = incompatible ? 'O navegador tem dados de teste incompatíveis. O conteúdo original foi preservado.' : '';
const staleMessage = 'As informações foram salvas em outra aba. Carregue os dados atuais e revise seu rascunho.';
const initialRole = RUNTIME.priorRoleKey ? (stored(ROLE_KEY) ?? stored(RUNTIME.priorRoleKey)) : stored(ROLE_KEY);
const validInitialRole = (r) =>
  Boolean(r) &&
  (Object.hasOwn(ROLES, r) ||
    activeLoginAccounts(state).some((p) => p.id === r || p.roleKey === r));
const ui = {
  role: validInitialRole(initialRole)
    ? initialRole
    : document.documentElement.hasAttribute('data-offline')
      ? RUNTIME.defaultOfflineRole
      : RUNTIME.defaultDevRole,
  ctx: stored(ROLE_KEY + '-ctx') || null,
  day: DEMO_DAY, month: DEMO_DAY.slice(0, 7), view: 'month',
  ...commercialFilters, ...operationFilters, agendaArtist: '', agendaStatus: '', agendaFiltersOpen: false, commercialFiltersOpen: false,
  report: defaultReportUi(),
  ux3Query: '', noticeFilter: 'all', noticeSector: 'all', noticeKind: 'all', teamTab: 'shows', loginChoice: '', readNotices: {}, noticePrefs: { inApp: true, email: false, whatsapp: false },
  draft: null, flash: '',
};

function currentActor() {
  const ctxInfo = state?.people ? resolveActor(state, actorWithContext(ui.role, ui.ctx)) : null;
  if (ctxInfo?.active) {
    if (ui.ctx !== ctxInfo.ctx) ui.ctx = ctxInfo.ctx;
    return actorWithContext(ui.role, ctxInfo.ctx);
  }
  const fallback = state?.people ? resolveActor(state, ui.role) : null;
  if (fallback?.active) {
    ui.ctx = fallback.ctx;
    return actorWithContext(ui.role, fallback.ctx);
  }
  return actorWithContext(ui.role, ui.ctx);
}

function sameSnapshot(first, second) {
  return first.key === second.key && first.raw === second.raw;
}

function storageNotice() {
  app.querySelector('#storage-notice')?.remove();
  if (!storageMessage) return;
  const target = app.querySelector('#main');
  const notice = document.createElement('div');
  notice.id = 'storage-notice';
  notice.className = 'notice';
  notice.innerHTML = `<p role="alert">${esc(storageMessage)}</p>
    <button type="button" class="button secondary" data-action="refresh-state">Carregar dados atuais</button>`;
  target.prepend(notice);
}

let pendingWrites = 0;
function saveChange(change, { reset = false, valid = () => true } = {}) {
  const write = () => {
    if (!valid()) throw new Error('O contexto mudou. Abra novamente o formulário antes de salvar.');
    if (!sameSnapshot(snapshot(), savedState)) {
      storageMessage = staleMessage;
      storageNotice();
      throw new Error(staleMessage);
    }
    if (incompatible && !reset) throw new Error('O estado armazenado é incompatível. O registro original foi preservado.');
    const next = reset ? seed() : structuredClone(state);
    const result = change(next);
    if (!reset) auditClosedChanges(state, next, currentActor());
    const serialized = JSON.stringify(next);
    if (!sameSnapshot(snapshot(), savedState)) {
      storageMessage = staleMessage;
      storageNotice();
      throw new Error(staleMessage);
    }
    try {
      localStorage.setItem(STATE_KEY, serialized);
    } catch {
      throw new Error('O navegador não gravou a alteração. Os dados salvos e o rascunho foram preservados. Verifique o espaço disponível.');
    }
    state = next;
    savedState = { key: STATE_KEY, raw: serialized };
    incompatible = false;
    storageMessage = '';
    return result;
  };
  pendingWrites++;
  document.documentElement.setAttribute('data-saving', '');
  const pending = navigator.locks?.request ? navigator.locks.request(STATE_KEY, write) : Promise.resolve().then(write);
  return pending.finally(() => {
    if (--pendingWrites === 0) document.documentElement.removeAttribute('data-saving');
  });
}

window.addEventListener('storage', event => {
  if (event.key && ![STATE_KEY, ...PRIOR_STATE_KEYS].includes(event.key)) return;
  if (!sameSnapshot(snapshot(), savedState)) {
    storageMessage = staleMessage;
    storageNotice();
  }
});

function route() {
  const [area = '', id = ''] = location.hash.slice(1).split('/');
  const allowed = ['login', 'inicio', 'agenda', 'comercial', 'novo', 'show', 'resumo', 'producao', 'financeiro', 'artistas', 'equipes', 'equipe', 'pessoas', 'pessoa', 'meus-shows', 'notificacoes', 'relatorios'];
  if (!area) return { area: IS_HO05 ? 'inicio' : 'agenda', id: '' };
  return { area: allowed.includes(area) ? area : (IS_HO05 ? 'inicio' : 'agenda'), id };
}

const visibleShows = () => {
  const actor = currentActor();
  return allShows(state).filter(show => (state.people ? canSeeShow(state, actor, show) : canSee(ui.role, show)));
};
const currentShow = () => findShow(state, route().id);

function makeDraftShow(overrides = {}) {
  return {
    ...blankShow(),
    pricingMode: 'fee',
    price: '', fee: '', logistics: '', globalFee: '', globalLogistics: '',
    specialConditions: {},
    conditionFlags: { exclusive: false, sound: false, rehearsal: false },
    customTitle: false, customDate: false, customLocation: false, overrideOpen: false,
    ...overrides,
  };
}

function makeDraft(date) {
  const validDate = isDate(date) ? date : '';
  const show = makeDraftShow({ date: validDate });
  return {
    owner: ui.role,
    clientId: '',
    common: { title: '', date: validDate, venueId: '', city: '', address: '' },
    priceMode: 'package',
    packageMode: 'global',
    total: '',
    packageFee: '',
    packageLogistics: '',
    packageGlobalFee: '',
    packageGlobalLogistics: '',
    priceDetails: false,
    terms: '',
    installments: [],
    specialConditions: {},
    shows: [show],
  };
}

function ensureDraftShape(draft) {
  if (!draft?.shows?.length) return null;
  draft.owner = canSell(draft.owner) ? draft.owner : ui.role;
  draft.common ??= {
    title: draft.shows[0]?.title || '',
    date: draft.shows[0]?.date || '',
    venueId: draft.shows[0]?.venueId || '',
    city: draft.shows[0]?.city || '',
    address: draft.shows[0]?.address || '',
  };
  draft.priceMode ||= 'package';
  draft.packageMode ||= 'global';
  draft.packageGlobalFee ??= '';
  draft.packageGlobalLogistics ??= '';
  draft.shows = draft.shows.map((s, idx) => ({
    ...makeDraftShow({ pricingMode: draft.shows.length > 1 ? 'global' : 'fee' }),
    ...s,
    specialConditions: s.specialConditions ?? (idx === 0 ? (draft.specialConditions ?? {}) : {}),
    conditionFlags: s.conditionFlags ?? {
      exclusive: Boolean(s.specialConditions?.exclusivityScope || s.specialConditions?.exclusivity || s.specialConditions?.exclusivityStart || s.specialConditions?.exclusivityEnd),
      sound: Boolean(s.specialConditions?.soundcheckDate || s.specialConditions?.soundcheckTime || s.specialConditions?.soundcheck),
      rehearsal: Boolean(s.specialConditions?.rehearsalDate || s.specialConditions?.rehearsalTime || s.specialConditions?.rehearsalContext),
    },
  }));
  return draft;
}

function render(focus = '') {
  const { area, id } = route();
  const actor = currentActor();
  const actorCtx = state.people ? resolveActor(state, actor) : null;
  document.body.classList.toggle('ux3-login-mode', area === 'login');
  if (area === 'login') {
    app.innerHTML = '<main id="main" class="wrap" tabindex="-1">' + loginView(state, ui) + '</main>';
    document.body.classList.add('r1-shell');
    document.body.classList.remove('r4-shell');
    app.querySelector('h1')?.setAttribute('tabindex', '-1');
    if (focus) app.querySelector(focus)?.focus({ preventScroll: true });
    return;
  }
  const visible = visibleShows();
  const found = id && findShow(state, id);
  const canSellNow = state.people ? canSellInContext(state, actor) : canSell(ui.role);
  const canCommercialNow = state.people ? canAccessCommercialArea(state, actor) : canAccessCommercial(ui.role);
  const canArtistNow = state.people
    ? ARTISTS.some(a => canOpenArtistProfile(state, actor, a))
    : (financeAccess(ui.role) || ui.role === 'manager' || ROLES[ui.role]?.artist);
  let content;
  if (area === 'inicio') {
    content = homeView(state, ui, actor);
  } else if (area === 'equipes') {
    content = teamsIndexView(state, ui, actor);
  } else if (area === 'equipe') {
    content = teamDetailView(state, ui, actor, id);
  } else if (area === 'pessoas') {
    content = peopleIndexView(state, ui, actor);
  } else if (area === 'pessoa') {
    content = personDetailView(state, ui, actor, id);
  } else if (area === 'meus-shows') {
    content = myShowsView(state, ui, actor);
  } else if (area === 'notificacoes') {
    content = notificationsView(state, ui, actor);
  } else if (area === 'relatorios') {
    content = reportsView(state, ui, actor);
  } else if (area === 'artistas' && canArtistNow) {
    content = artistIndex(state, actor, id);
  } else if (area === 'resumo') {
    content = summaryView(state, ui, summary(state, id, actor), found?.deal, visible, actor);
    if (found && canEditShowOperational(state, actor, found.show)) {
      content += '<div class="r1-settings" style="margin-top:12px"><button type="button" class="button small secondary" data-action="ux3-dialog" data-kind="edit-show-op" data-id="' + esc(found.show.id) + '">Editar horário ou local</button></div>';
    }
  } else if (area === 'show') {
    content = found && canReadShow(actor, found.deal, found.show, state)
      ? detailView(state, found.deal, found.show, visible, ui.role, minimumNoticeHtml(state, found.show, actor), actor)
      : deniedView('Esta ficha comercial está fora do escopo deste perfil ou ambiente.', 'agenda');
  } else if (area === 'novo' && canSellNow) {
    if (!ui.draft) {
      try { ui.draft = ensureDraftShape(JSON.parse(sessionStorage.getItem(ROLE_KEY + '-draft-' + ui.role))); } catch {}
      if (!ui.draft?.shows?.length) ui.draft = makeDraft(id);
    } else {
      ensureDraftShape(ui.draft);
    }
    content = newView(state, ui, visible);
  } else if (area === 'comercial' && canCommercialNow) {
    content = commercialView(state, ui, visible, actor);
  } else if (['producao', 'financeiro'].includes(area)) {
    const finance = area === 'financeiro';
    const allowed = finance ? financeAccess(actor, state) : productionAccess(actor, state);
    const canOpen = finance ? canOpenFinance : canOpenProduction;
    if (finance && id === 'taxas' && allowed) {
      ui.financeIndexTab = 'taxas';
      content = financeIndex(state, ui);
    } else if (finance && id && canOpen(actor, found?.show, state)) content = financeShow(state, ui, found.show);
    else if (finance && !id && allowed) content = financeIndex(state, ui);
    else if (id && canOpen(actor, found?.show, state)) content = operationDetail(state, ui, area, found.deal, found.show);
    else if (!id && allowed) content = operationList(state, ui, area);
    else content = deniedView('Esta área ou apresentação está fora do escopo deste perfil.', allowed ? area : 'agenda');
  } else if (area === 'agenda') {
    content = agendaView(state, ui, visible, actor);
  } else {
    content = deniedView('Este perfil tem acesso à sua visão da Agenda.', 'agenda');
  }
  pendingOverlay = null;
  const ux3Area = ['inicio', 'equipes', 'equipe', 'pessoas', 'pessoa', 'meus-shows', 'notificacoes', 'relatorios'].includes(area);
  const ux = ux3Area ||
    (area==='artistas' && canArtistNow) ||
    (area==='financeiro' && financeAccess(actor, state)) ||
    (area==='producao' && productionAccess(actor, state));
  if (found) {
    if(area==='show' && canReadShow(actor, found.deal, found.show, state)) {
      content += showSettings(state, found.show, actor, area);
    } else if ((actorCtx?.isNineAdmin || ui.role==='manager') &&
        (area==='producao' && canOpenProduction(actor, found.show, state) || area==='financeiro' && canOpenFinance(actor, found.show, state) ||
        area==='resumo' && visible.some(s=>s.id===id))) content += showSettings(state, found.show, actor, area);
  }
  const r4 = ['agenda','comercial','novo','show','resumo'].includes(area);
  const availCtxs = actorCtx?.availableContexts || [];
  const ctxBarHtml = actorCtx?.active
    ? '<div class="contextbar">' +
      uxIco('building', 15) +
      (availCtxs.length > 1
        ? '<select aria-label="Ambiente de trabalho" data-action-change="switch-ctx">' +
          availCtxs.map(c => '<option value="' + esc(c.org) + '"' + (c.org === actorCtx.ctx ? ' selected' : '') + '>' + esc(c.name + (c.transversalAdmin ? ' (ADMIN)' : '')) + '</option>').join('') +
          '</select>'
        : '<b>' + esc(teamName(state, actorCtx.ctx || NINE_TEAM_ID)) + '</b>') +
      '</div>'
    : '';
  const labLabel = IS_HO05
    ? 'Demonstração interna — dados de ensaio · HO05 · armazenamento isolado'
    : 'Laboratório P03-R1 · dados fictícios · armazenamento local';
  const resetBtnLabel = IS_HO05 ? 'Reiniciar demonstração' : 'Reiniciar teste';
  const switchUserBtn = IS_HO05 || state.people
    ? '<button type="button" class="ux3-lab-btn" data-action="r1-link" data-hash="#login">Trocar usuário</button>'
    : '';
  content =
    '<div class="lab ux3-shell-lab" data-shell-lab><span>' +
    labLabel +
    '</span><div class="contextbar">' +
    ctxBarHtml +
    switchUserBtn +
    '<button type="button" class="ux3-lab-btn" aria-label="' +
    resetBtnLabel +
    '" data-action="reset">' +
    resetBtnLabel +
    '</button></div></div>' +
    content;
  app.innerHTML = shell(content, area, ui.role, ui.flash, DEMO_META ? { ...DEMO_META, banner: null } : null, {
    state,
    actor,
    unreadCount: unreadNoticeCount(state, actor, ui),
  });
  document.body.classList.add('r1-shell');
  document.body.classList.toggle('r4-shell',r4);
  app.querySelector('.laboratory')?.remove();
  if(r4) {
    const back = app.querySelector('.back-link');
    const origin = history.state?.origin;
    if (back && ['show','novo'].includes(area) && ['#agenda','#comercial'].includes(origin)) {
      back.href=origin;
      back.innerHTML=icon('left',16)+(origin==='#agenda'?' Agenda':' Comercial');
    }
  }
  if(ux) {app.querySelector('main').classList.add('r1-page');}
  app.querySelector('h1')?.setAttribute('tabindex','-1');
  for (const group of app.querySelectorAll('[data-pricing]')) refreshPricing(group);
  if (area === 'novo') refreshDraftPricingVisibility(app.querySelector('#new-form'));
  for (const form of app.querySelectorAll('#new-form, [data-form="agreement"]')) refreshInstallments(form);
  if (area === 'novo') refreshDraftSummary(app.querySelector('#new-form'));
  hydrateOperation(app);
  storageNotice();
  if (focus) app.querySelector(focus)?.focus({ preventScroll: true });
}

function operationDraftKey(form) {
  const fields = ['target', 'item', 'id', 'kind', 'entryId', 'source', 'paymentId', 'already', 'partial', 'receiptId', 'draftInstallmentId', 'signalId'];
  const values = fields.map(name => {
    const field = form.elements.namedItem(name);
    if (field?.type === 'hidden') return field.value;
    return '';
  });
  return JSON.stringify([ui.role, location.hash, form.dataset.operation, form.closest('.p02-entry')?.dataset.entry, ...values]);
}

function rememberOperationDraft(form) {
  if (!form?.dataset.operation) return;
  const fields = Array.from(form.elements).filter(field => field.name);
  operationDrafts.set(operationDraftKey(form), fields.map(field => ({
    name: field.name, type: field.type, value: field.type === 'file' ? [...field.files] : field.value,
    checked: field.checked,
  })));
}

function restoreOperationDraft(form) {
  const draft = operationDrafts.get(operationDraftKey(form));
  if (!draft) return;
  const members = form.querySelector('[data-members]');
  if (members) {
    const missing = draft.filter(field => field.name === 'member').length - members.children.length;
    for (let i = 0; i < missing; i++) members.insertAdjacentHTML('beforeend',shareFields(state));
  }
  const fields = Array.from(form.elements).filter(field => field.name);
  for (const [index, field] of fields.entries()) {
    const saved = draft[index];
    if (saved?.name !== field.name || saved.type !== field.type) continue;
    if (field.type === 'checkbox') field.checked = saved.checked;
    else if (field.type === 'file') assignFiles(field, saved.value);
    else field.value = saved.value;
  }
  for (let details = form.closest('details'); details; details = details.parentElement.closest('details')) details.open = true;
}

const navigationKeys = ['day','month','view','agendaArtist','agendaStatus','agendaFiltersOpen','commercialFiltersOpen',...Object.keys(commercialFilters)];
let nextOrigin = '';
function rememberPage(trigger) {
  if (!['agenda','comercial','novo','resumo','show'].includes(route().area)) return;
  const link = trigger?.getAttribute('href');
  const focus = trigger?.id ? '#' + CSS.escape(trigger.id) : link ? 'a[href="' + CSS.escape(link) + '"]' : '';
  const values = Object.fromEntries(navigationKeys.map(key => [key, ui[key]]));
  history.replaceState({...history.state, ninePage:{role:ui.role,values,scroll:scrollY,focus}},'');
}
app.addEventListener('click', event => {
  const anchor = event.target.closest('a[href^="#"]');
  if (!anchor || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (anchor.dataset.action==='quick-summary' || anchor.hash === location.hash) return;
  if (anchor.classList.contains('back-link') && history.state?.origin === anchor.hash) {
    event.preventDefault();
    history.back();
    return;
  }
  nextOrigin = location.hash || '#agenda';
  const trigger = anchor.closest('dialog') && route().area === 'agenda'
    ? app.querySelector('[data-action="quick-summary"][href="#resumo/'+CSS.escape(anchor.hash.split('/')[1] || '')+'"]') : anchor;
  rememberPage(trigger);
  const date = anchor.dataset.agendaDay;
  if (isDate(date)) { ui.day = date; ui.month = date.slice(0,7); }
},true);

function go(hash, message = '') {
  nextOrigin = '';
  ui.flash = message;
  if (message) live.textContent = message;
  if (location.hash === hash) render('h1');
  else {
    rememberPage(document.activeElement);
    history.pushState({origin:location.hash || '#agenda'}, '', hash);
    render('h1');
    window.scrollTo(0, 0);
  }
}

function captureEvidence() {
  return Array.from(app.querySelectorAll('.evidence-form:not([hidden])'), form => ({
    type: form.dataset.form,
    requestId: form.dataset.requestId,
    values: [...form.elements].filter(field => field.name).map(field => ({
      name: field.name, type: field.type, value: field.type === 'file' ? [...field.files] : field.value, checked: field.checked,
    })),
  }));
}

function assignFiles(control, files) {
  const selection = new DataTransfer();
  for (const file of files) selection.items.add(file);
  control.files = selection.files;
}

function restoreEvidence(saved) {
  for (const panel of saved) {
    const form = app.querySelector('[data-form="' + panel.type + '"]');
    if (!form) continue;
    form.hidden = false;
    form.dataset.requestId = panel.requestId;
    for (const field of form.elements) {
      const item = panel.values.find(value => value.name === field.name &&
        (field.type !== 'checkbox' || field.name !== 'scope' || value.value === field.value));
      if (!item) continue;
      if (field.type === 'checkbox') field.checked = item.checked;
      else if (field.type === 'file' && item.value.length) assignFiles(field, item.value);
      else if (!['file', 'hidden'].includes(field.type)) field.value = item.value;
    }
  }
}

function update(message, focus = 'h1', keepEvidence = false) {
  const pending = keepEvidence ? captureEvidence() : [];
  ui.flash = message;
  live.textContent = ui.flash;
  render(focus);
  restoreEvidence(pending);
  if (focus !== 'h1') {
    const title = app.querySelector(focus);
    if (title) {
      if (title.matches('summary')) title.closest('details').before(app.querySelector('.flash'));
      else (title.closest('.section-head') ?? title).after(app.querySelector('.flash'));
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
    ui.day = ui.view === 'week' ? addDays(ui.day, 7 * step) : ui.view === 'day' ? addDays(ui.day, step) : initial.toISOString().slice(0, 10);
    ui.month = ui.day.slice(0, 7);
  }
  const selector = action === 'day' ? '[data-date="' + ui.day + '"]' :
    action === 'view' ? '[data-view="' + ui.view + '"]' :
    action === 'period' ? '[data-step="' + button.dataset.step + '"]' : '[data-action="today"]';
  const weekNavigation = ui.view === 'week' && ['period','today'].includes(action);
  render((weekNavigation ? '.week-view ' : '') + selector);
}

function readInputs(container, show, prefix = '') {
  const copy = { ...show };
  for (const key of ['title', 'artist', 'date', 'time', 'duration', 'overnight', 'venueId', 'city', 'address']) {
    const field = container.querySelector('[name="' + prefix + key + '"]');
    if (field) copy[key] = field.type === 'checkbox' ? field.checked : key === 'date' ? parseLocalDate(field.value) :
      key === 'time' ? normalizeTime(field.value) : field.value;
  }
  const pricing = container.querySelector('[name="' + prefix + 'pricingType"]');
  if (pricing) {
    const draftGroup = pricing.closest('[data-draft-pricing]');
    if (draftGroup) return { ...copy, ...draftPricingInputs(draftGroup) };
    const legacyGroup = pricing.closest('[data-pricing]');
    if (legacyGroup) return { ...copy, ...pricingInputs(legacyGroup) };
  }
  return copy;
}

function pricingInputs(group) {
  const main = group.querySelector('[data-pricing-mode]').value;
  const pricingForm = group.querySelector('[data-pricing-form]').value;
  const field = key => group.querySelector('[data-quote-part="' + key + '"] input').value;
  return {
    adaptivePricing: true, pricingMode: main === 'mix' ? pricingForm : main, pricingForm,
    price: field('price'), fee: field('fee'), logistics: field('logistics'),
    globalFee: field('globalFee'), globalLogistics: field('globalLogistics'),
    useCalculatedTotal: Boolean(group.querySelector('[data-pricing-replace]')?.checked),
  };
}

function draftPricingInputs(group) {
  const mode = group.querySelector('[data-draft-mode]').value;
  const field = key => group.querySelector('[data-quote-part="' + key + '"] input')?.value ?? '';
  const globalFeeEl = group.querySelector('[data-quote-part="globalFee"] input');
  const globalLogEl = group.querySelector('[data-quote-part="globalLogistics"] input');
  const replaceEl = group.closest('form')?.querySelector('[data-pricing-replace]');
  return {
    adaptivePricing: true,
    pricingMode: mode,
    pricingForm: mode === 'breakdown' ? 'breakdown' : 'mixed',
    price: field('price'),
    fee: field('fee'),
    logistics: field('logistics'),
    ...(globalFeeEl ? { globalFee: globalFeeEl.value } : {}),
    ...(globalLogEl ? { globalLogistics: globalLogEl.value } : {}),
    useCalculatedTotal: Boolean(replaceEl?.checked),
  };
}

function refreshDraftPricingVisibility(form) {
  if (!form) return;
  for (const group of form.querySelectorAll('[data-draft-pricing]')) {
    const mode = group.querySelector('[data-draft-mode]').value;
    const isGlobal = mode === 'global';
    const isBreakdown = mode === 'breakdown';
    const isClient = mode === 'client';
    const pricePart = group.querySelector('[data-quote-part="price"]');
    const feePart = group.querySelector('[data-quote-part="fee"]');
    const logPart = group.querySelector('[data-quote-part="logistics"]');
    const partial = group.querySelector('[data-quote-partial]');
    const clientNote = group.querySelector('[data-client-logistics-note]');
    if (pricePart) pricePart.hidden = !isGlobal;
    if (feePart) feePart.hidden = isGlobal;
    if (logPart) logPart.hidden = !isBreakdown;
    if (partial) partial.hidden = !isGlobal;
    if (clientNote) clientNote.hidden = !isClient;
  }
  const pkgSelect = form.querySelector('[data-package-mode]');
  if (pkgSelect) {
    const mode = pkgSelect.value || 'global';
    const isGlobal = mode === 'global';
    const isBreakdown = mode === 'breakdown';
    const isClient = mode === 'client';
    const totalPart = form.querySelector('[data-pkg-part="total"]');
    const feePart = form.querySelector('[data-pkg-part="fee"]');
    const logPart = form.querySelector('[data-pkg-part="logistics"]');
    const partial = form.querySelector('[data-package-partial]');
    const pkgClientNote = form.querySelector('[data-pkg-client-note]');
    if (totalPart) totalPart.hidden = !isGlobal;
    if (feePart) feePart.hidden = isGlobal;
    if (logPart) logPart.hidden = !isBreakdown;
    if (partial) partial.hidden = !isGlobal;
    if (pkgClientNote) pkgClientNote.hidden = !isClient;
  }
  if (form.dataset.form === 'agreement' && form.hasAttribute('data-package')) {
    const mode = form.elements.priceMode?.value === 'individual' ? 'individual' : 'package';
    const pkgBlock = form.querySelector('.r52-package-block');
    const indBlock = form.querySelector('.r52-individual-block');
    if (pkgBlock) {
      pkgBlock.hidden = mode === 'individual';
      if (mode === 'individual') pkgBlock.setAttribute('data-inactive-pricing', '');
      else pkgBlock.removeAttribute('data-inactive-pricing');
    }
    if (indBlock) {
      indBlock.hidden = mode !== 'individual';
      if (mode !== 'individual') indBlock.setAttribute('data-inactive-pricing', '');
      else indBlock.removeAttribute('data-inactive-pricing');
    }
  }
}

const installmentInputs = form => [...form.querySelectorAll('[data-installment]')].map(row => ({
  id: row.dataset.id, source: row.dataset.source, intent: row.dataset.intent,
  amount: row.querySelector('[data-parcel-amount]').value, percent: row.querySelector('[data-parcel-percent]').value,
  date: parseLocalDate(row.querySelector('[name="installmentDate"]').value),
}));

function persistDraft() {
  try {
    const key = ROLE_KEY + '-draft-' + ui.role;
    if (ui.draft) sessionStorage.setItem(key, JSON.stringify(ui.draft));
    else sessionStorage.removeItem(key);
  } catch { /* Rascunho disponível em memória. */ }
}

function readDraftConditionsFor(form, show, index) {
  const prefix = 's' + index + '-';
  const prior = { ...(show.specialConditions ?? {}) };
  const keys = Object.keys(SPECIAL_FIELDS);
  for (const key of keys) {
    const el = form.elements.namedItem(prefix + key);
    if (el) prior[key] = el.value;
  }
  const flags = {
    exclusive: form.elements.namedItem(prefix + 'exclusiveOn')?.checked ?? Boolean(show.conditionFlags?.exclusive),
    sound: form.elements.namedItem(prefix + 'soundOn')?.checked ?? Boolean(show.conditionFlags?.sound),
    rehearsal: form.elements.namedItem(prefix + 'rehearsalOn')?.checked ?? Boolean(show.conditionFlags?.rehearsal),
  };
  return { specialConditions: prior, conditionFlags: flags };
}

function syncDraft() {
  const form = document.querySelector('#new-form');
  if (!form || !ui.draft) return;
  const { draft } = ui;
  for (const key of ['owner', 'commercialOrigin', 'originTeamId', 'clientId', 'total', 'terms', 'priceMode', 'packageMode', 'packageFee', 'packageLogistics', 'packageGlobalFee', 'packageGlobalLogistics']) {
    const control = form.elements.namedItem(key);
    if (control) draft[key] = control.value;
  }
  draft.common ??= { title: '', date: '', venueId: '', city: '', address: '' };
  const commonTitle = form.elements.namedItem('common-title');
  const commonDate = form.elements.namedItem('common-date');
  const commonVenue = form.elements.namedItem('common-venueId');
  const commonCity = form.elements.namedItem('common-city');
  const commonAddress = form.elements.namedItem('common-address');
  if (commonTitle) draft.common.title = commonTitle.value;
  if (commonDate) draft.common.date = parseLocalDate(commonDate.value);
  if (commonVenue) draft.common.venueId = commonVenue.value;
  if (commonCity) draft.common.city = commonCity.value;
  if (commonAddress) draft.common.address = commonAddress.value;

  draft.installments = installmentInputs(form);
  draft.shows = draft.shows.map((show, i) => {
    const prefix = 's' + i + '-';
    const fields = readInputs(form, show, prefix);
    if (!fields.customTitle) fields.title = draft.common.title;
    if (!fields.customDate) fields.date = draft.common.date;
    if (!fields.customLocation) {
      fields.venueId = draft.common.venueId;
      fields.city = draft.common.city;
      fields.address = draft.common.address;
    }
    const cond = readDraftConditionsFor(form, fields, i);
    fields.specialConditions = cond.specialConditions;
    fields.conditionFlags = cond.conditionFlags;
    return fields;
  });
  persistDraft();
  refreshDraftSummary(form);
}

function readConditions(form, prefix='') {
  return Object.fromEntries(Object.keys(SPECIAL_FIELDS).map(key =>
    [key, form.elements.namedItem(prefix+key)?.value ?? '']));
}

function refreshRadar(field) {
  const draft = field.closest('#new-form');
  const editor = field.closest('[data-editor]');
  if (!draft && !editor) return;
  const current = draft ? null : currentShow()?.show;
  const candidates = visibleShows();
  if (draft) candidates.push(...ui.draft.shows.map(item => ({ ...item, owner: ui.draft.owner })));
  const editors = draft ? [...draft.querySelectorAll('[data-editor]')] : [editor];
  for (const section of editors) {
    const mode = section.dataset.editor;
    const show = draft ? ui.draft.shows.find(item => item.id === mode) :
      readInputs(section, { ...current, phase: mode === 'phase' ? 'active' : current.phase });
    if (!show) continue;
    const radarEl = section.querySelector('[data-radar]');
    const night = section.querySelector('[data-night]');
    if (night) {
      const relevant = nightRelevant(show);
      const hintText = nightHint(show);
      night.innerHTML = hintText;
      night.hidden = !hintText;
      night.parentElement.classList.toggle('night-relevant', relevant);
      const title = night.parentElement.querySelector('[data-night-title]');
      if (title) title.hidden = !relevant;
      const label = night.parentElement.querySelector('[data-night-label]');
      if (label) label.textContent = nightCheckboxLabel(show);
      const eff = night.parentElement.querySelector('[data-night-effective]');
      if (eff) eff.innerHTML = effectiveHint(show);
    }
    if (radarEl) {
      const box = radarEl.closest('[data-form-radar]');
      if (box) box.hidden = !isDate(show.date) || !show.artist;
      radarEl.innerHTML = radarContent(show, candidates, state, false, Boolean(draft));
    }
  }
}

function maskDateOrTime(field) {
  if (field.dataset.mask === 'time') {
    if (/^\d{4}$/.test(field.value)) field.value = normalizeTime(field.value);
    return;
  }
  const digits = field.value.replace(/\D/g, '');
  const before = field.value.slice(0, field.selectionStart).replace(/\D/g, '').length;
  field.value = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join('/');
  const caret = before + Number(before > 2) + Number(before > 4);
  field.setSelectionRange(caret, caret);
}

function finalizeTime(field) {
  field.value = normalizeTime(field.value);
  const invalid = Boolean(field.value && !isTime(field.value));
  if (invalid) field.setAttribute('aria-invalid', 'true');
  else field.removeAttribute('aria-invalid');
  field.closest('.field').querySelector('[data-time-error]').hidden = !invalid;
}

function reuseVenue(control) {
  const venue = state.venues.find(item => item.id === control.value);
  const region = control.closest('[data-catalog]');
  const preview = region?.querySelector('[data-venue-preview]');
  if (preview) preview.innerHTML = venuePreview(venue);
  const form = control.form;
  const prefix = control.name.replace('venueId', '');
  const cityInput = form?.elements.namedItem(prefix + 'city');
  const addrInput = form?.elements.namedItem(prefix + 'address');
  if (!venue) return;
  if (venue.city && cityInput) cityInput.value = venue.city;
  if (venue.address && addrInput) addrInput.value = venue.address;
}

function quotePrior(group) {
  return group.closest('#new-form') ? {} : currentShow()?.show ?? {};
}

function refreshPricing(group) {
  const inputs = pricingInputs(group);
  const mode = inputs.pricingMode;
  const global = ['global', 'mixed'].includes(mode);
  const prior = quotePrior(group);
  const same = mode === (prior.composition?.mode ?? 'global');
  const total = group.querySelector('[data-pricing-total]');
  const hint = group.querySelector('[data-pricing-hint]');
  const release = group.querySelector('[data-use-calculated]');
  group.querySelector('[data-quote-form]').hidden = group.querySelector('[data-pricing-mode]').value !== 'mix';
  group.querySelector('[data-quote-part="price"]').hidden = !global;
  group.querySelector('[data-quote-part="fee"]').hidden = global;
  group.querySelector('[data-quote-part="logistics"]').hidden = mode !== 'breakdown';
  group.querySelector('[data-quote-partial]').hidden = !global;
  if (release) release.hidden = true;
  total.textContent = '';
  hint.textContent = '';
  try {
    const quote = readQuote(inputs, prior);
    const components = componentTotal(quote.composition);
    const value = commercialValue(quote);
    total.textContent = value == null ? money(value) : 'Total da apresentação · ' + money(value);
    const notes = [];
    if (mode === 'client') notes.push('Logística por conta do contratante.');
    const incomplete = incompleteQuote(quote);
    if (incomplete) notes.push(incomplete);
    if (global && (quote.composition.fee != null || quote.composition.logistics != null)) {
      const { fee, logistics } = quote.composition;
      if ((fee == null || logistics == null) && quote.price != null) notes.push('Divisão ainda parcial. O valor global segue como referência.');
      if (fee != null && logistics != null) notes.push('Os componentes informados ficam registrados à parte do valor global.');
    }
    if (['fee', 'client'].includes(mode) && quote.composition.logistics != null) {
      notes.push('Logística registrada à parte: ' + money(quote.composition.logistics) + '.');
    }
    if (!global && same && prior.price != null && prior.price !== components) {
      notes.push('Total registrado ' + money(prior.price) + ' · composição ' + money(components) + '.');
      if (release && components != null) release.hidden = false;
    }
    if (prior.composition && !same) notes.push('Ao salvar, a composição anterior fica no histórico.');
    hint.textContent = notes.join(' ');
  } catch (error) {
    hint.textContent = error.message;
  }
  if (release?.hidden) release.querySelector('input').checked = false;
}

function packageQuoteInputFromForm(form) {
  const packageMode = form.elements.packageMode?.value || 'global';
  if (packageMode === 'global') {
    const gf = form.elements.packageGlobalFee;
    const gl = form.elements.packageGlobalLogistics;
    return {
      packageMode,
      total: form.elements.total?.value ?? '',
      ...(gf ? { packageFee: gf.value } : {}),
      ...(gl ? { packageLogistics: gl.value } : {}),
    };
  }
  return {
    packageMode,
    total: '',
    packageFee: form.elements.packageFee?.value ?? '',
    packageLogistics: packageMode === 'breakdown' ? (form.elements.packageLogistics?.value ?? '') : '',
  };
}

function agreementEditInput(form, deal, show) {
  const packet = deal.shows.length > 1;
  if (!packet || form.hasAttribute('data-local-quote')) {
    const group = form.querySelector('[data-draft-pricing]');
    return {
      ...(form.hasAttribute('data-local-quote') ? {} : { terms: form.elements.terms?.value ?? deal.terms ?? '' }),
      ...(group ? draftPricingInputs(group) : {}),
    };
  }
  const priceMode = form.elements.priceMode?.value === 'individual' ? 'individual' : 'package';
  if (priceMode === 'individual') {
    const showQuotes = {};
    for (const block of form.querySelectorAll('[data-member-pricing][data-show-id]')) {
      const group = block.querySelector('[data-draft-pricing]');
      if (group) showQuotes[block.dataset.showId] = draftPricingInputs(group);
    }
    return {
      terms: form.elements.terms?.value ?? deal.terms ?? '',
      priceMode: 'individual',
      showQuotes,
    };
  }
  return {
    terms: form.elements.terms?.value ?? deal.terms ?? '',
    priceMode: 'package',
    ...packageQuoteInputFromForm(form),
  };
}

function refreshAgreementInstallmentNotice(form, proj, deal, show) {
  const box = form?.querySelector('[data-agreement-installment-notice]');
  if (!box) return;
  const textEl = box.querySelector('[data-agreement-installment-text]');
  const btn = box.querySelector('[data-action="open-joint-installments"]');
  const jointBox = form.querySelector('[data-joint-installments]');
  const controls = [...form.querySelectorAll('[data-installment]')];
  const previous = deal.installments ?? [];
  const hasPlan = previous.length > 0 || controls.length > 0;
  const initialBase = installmentBase(deal, show);
  const totalChanged = proj.base !== initialBase;
  if (!hasPlan || !totalChanged) {
    box.hidden = true;
    box.removeAttribute('data-state');
    return;
  }
  if (proj.base == null) {
    box.dataset.state = 'unknown';
    textEl.textContent = 'Total a definir: não é possível conciliar o saldo das parcelas sem valor total definido.';
    if (btn) btn.hidden = Boolean(jointBox?.open);
    box.hidden = false;
    return;
  }
  try {
    const plan = calculateInstallments(installmentInputs(form), proj.base, previous);
    const hasPendingPercent = plan.items.some(item => item.percent != null && item.amount == null);
    if (plan.overLimit) {
      box.dataset.state = 'excess';
      const parts = [];
      if (plan.excess > 0n) parts.push('Parcelas combinadas (' + money(plan.sum) + ') ultrapassam o novo total em ' + money(plan.excess) + '.');
      if (plan.percentExcess > 0n) parts.push('Percentuais somam ' + percentText(plan.percentSum) + '%.');
      textEl.textContent = parts.join(' ');
      if (btn) btn.hidden = Boolean(jointBox?.open);
      box.hidden = false;
    } else if (BigInt(proj.base) > plan.sum) {
      const diff = BigInt(proj.base) - plan.sum;
      box.dataset.state = 'unplanned';
      textEl.textContent = 'Valor revisado: saldo sem previsão de ' + money(diff) + ' (parcelas somam ' + money(plan.sum) + '). Você pode manter parcial ou revisar as parcelas.';
      if (btn) btn.hidden = Boolean(jointBox?.open);
      box.hidden = false;
    } else if (hasPendingPercent) {
      box.dataset.state = 'unplanned';
      textEl.textContent = 'Valor revisado: há parcelas percentuais pendentes de cálculo.';
      if (btn) btn.hidden = Boolean(jointBox?.open);
      box.hidden = false;
    } else {
      box.hidden = true;
      box.removeAttribute('data-state');
    }
  } catch {
    box.hidden = true;
    box.removeAttribute('data-state');
  }
}

function refreshAgreementModal(form) {
  const found = currentShow();
  if (!form || !found || form.dataset.form !== 'agreement') return;
  const { show } = found;
  const deal = form.hasAttribute('data-local-quote') ? { shows: [show] } : found.deal;
  refreshDraftPricingVisibility(form);
  const line = form.querySelector('[data-agreement-total]');
  const detail = form.querySelector('[data-agreement-detail]');
  const release = form.querySelector('[data-use-calculated]');
  if (release) release.hidden = true;
  try {
    const input = agreementEditInput(form, deal, show);
    const proj = projectAgreementEdit(deal, show, input);
    const val = proj.base;
    if (line) line.textContent = val != null ? money(val) : 'A definir';
    const notes = [];
    if (deal.shows.length === 1) {
      const mode = proj.composition.mode;
      const components = componentTotal(proj.composition);
      const same = mode === (show.composition?.mode ?? 'global');
      if (mode === 'client') notes.push('Logística por conta do contratante.');
      const inc = incompleteQuote({ price: proj.price, composition: proj.composition });
      if (inc) notes.push(inc);
      else if (mode === 'breakdown' && val != null) notes.push('Soma de cachê e logística.');
      if (!['global', 'mixed'].includes(mode) && same && show.price != null && show.price !== components) {
        notes.push('Total registrado ' + money(show.price) + ' · composição ' + money(components) + '.');
        if (release && components != null) release.hidden = false;
      }
      if (show.composition && !same) notes.push('Ao salvar, a composição anterior fica no histórico.');
    } else if (input.priceMode === 'individual') {
      const q = proj.quote;
      const knownCount = proj.nextDeal.shows.filter(s => commercialValue(s) != null).length;
      notes.push(q.complete
        ? 'Calculado automaticamente a partir dos valores por apresentação.'
        : knownCount
          ? 'Subtotal conhecido: ' + money(q.known) + ' · ' + knownCount + ' de ' + deal.shows.length + ' apresentações.'
          : 'Preencha os valores conhecidos por apresentação.');
    } else {
      const pkg = proj.pkgQuote;
      if (pkg?.mode === 'client') notes.push('Logística por conta do contratante.');
      else if (pkg?.mode === 'breakdown' && pkg.total == null) {
        notes.push('Informe cachê e logística do pacote para calcular o total.');
      } else if (pkg?.total != null) {
        notes.push('Valor vigente para o pacote.');
      } else {
        notes.push('Informe o valor do pacote quando definido.');
      }
    }
    if (detail) {
      detail.textContent = notes.join(' ');
      detail.classList.remove('attention-text');
    }
    refreshAgreementInstallmentNotice(form, proj, deal, show);
  } catch (error) {
    if (line) line.textContent = 'Revisar valor';
    if (detail) {
      detail.textContent = error.message;
      detail.classList.add('attention-text');
    }
    const noticeBox = form.querySelector('[data-agreement-installment-notice]');
    if (noticeBox) noticeBox.hidden = true;
  }
  if (release?.hidden && release.querySelector('input')) release.querySelector('input').checked = false;
}

function draftQuote(form) {
  const groups = [...form.querySelectorAll('[data-draft-pricing]')];
  const packet = form.hasAttribute('data-package');
  if (!packet) {
    const show = readQuote(draftPricingInputs(groups[0]));
    const value = commercialValue(show);
    return { total: value, known: value == null ? null : BigInt(value), complete: value != null, activeMode: 'unit', shows: [show], explicitTotal: null, detailsOpen: false, packageQuote: null };
  }
  const mode = form.elements.priceMode?.value === 'individual' ? 'individual' : 'package';
  if (mode === 'individual') {
    const shows = groups.map(group => readQuote(draftPricingInputs(group)));
    const q = agreementValue({ shows, total: null, explicitTotal: null, priceMode: 'individual' });
    return { ...q, activeMode: 'individual', shows, explicitTotal: null, detailsOpen: true, packageQuote: null };
  }
  const pkg = projectPackageQuote(packageQuoteInputFromForm(form));
  const detailsOpen = false;
  const shows = groups.map(() => ({ price: null, composition: { mode: 'global', fee: null, logistics: null } }));
  const q = agreementValue({ shows, total: pkg.total, explicitTotal: pkg.total, priceMode: 'package' });
  return { ...q, activeMode: 'package', shows, explicitTotal: pkg.total, detailsOpen, packageQuote: pkg };
}

function refreshDraftSummary(form) {
  const draft = ui.draft;
  const preview = app.querySelector('.r4-preview');
  if (!draft || !preview || !form) return;
  const packet = draft.shows.length > 1;
  const common = draft.common || {};
  preview.querySelector('[data-preview-title]').textContent = draft.shows.filter(s => s.artist).map(s => s.artist).join(' · ') || 'Artista a definir';
  const line = form.querySelector('[data-agreement-total]');
  const detail = form.querySelector('[data-agreement-detail]');
  const warningsBox = form.querySelector('[data-agreement-warnings]');
  try {
    const quote = draftQuote(form);
    const individualVals = quote.shows.map(commercialValue);
    const knownCount = individualVals.filter(v => v != null).length;
    const individualSum = individualVals.reduce((sum, v) => sum + BigInt(v ?? 0), 0n);
    const undeterminedLabel = quote.known != null && !quote.complete
      ? 'A definir · subtotal ' + money(quote.known)
      : 'A definir';
    const priceText = quote.complete ? money(quote.total) : undeterminedLabel;
    if (line) line.textContent = quote.complete ? money(quote.total) : 'A definir';
    if (detail) {
      const notes = [];
      let isError = false;
      if (quote.activeMode === 'unit') {
        const s0 = quote.shows[0];
        if (s0.composition.mode === 'client') notes.push('Logística por conta do contratante.');
        const inc = incompleteQuote(s0);
        if (inc) notes.push(inc);
        else if (s0.composition.mode === 'breakdown' && quote.complete) notes.push('Soma de cachê e logística.');
        if (s0.composition.mode === 'global' && (s0.composition.fee != null || s0.composition.logistics != null)) {
          const { fee, logistics } = s0.composition;
          if ((fee == null || logistics == null) && s0.price != null) notes.push('Divisão ainda parcial. O valor global segue como referência.');
          else if (fee != null && logistics != null) notes.push('Componentes informados registrados à parte do valor global.');
        }
      } else if (quote.activeMode === 'individual') {
        notes.push(quote.complete
          ? 'Calculado automaticamente a partir dos valores por apresentação.'
          : knownCount
            ? 'Subtotal conhecido: ' + money(quote.known) + ' · ' + knownCount + ' de ' + draft.shows.length + ' apresentações.'
            : 'Preencha os valores conhecidos por apresentação.');
      } else {
        const pkg = quote.packageQuote;
        if (pkg?.mode === 'client') notes.push('Logística por conta do contratante.');
        if (pkg?.mode === 'breakdown') {
          if (pkg.total != null) notes.push('Soma de cachê e logística do pacote.');
          else if (pkg.fee != null) notes.push('Cachê do pacote informado ' + money(pkg.fee) + '. Falta informar a logística para calcular o total.');
          else if (pkg.logistics != null) notes.push('Logística do pacote informada ' + money(pkg.logistics) + '. Falta informar o cachê para calcular o total.');
          else notes.push('Informe cachê e logística do pacote para calcular o total.');
        } else if (pkg?.mode === 'fee' || pkg?.mode === 'client') {
          if (pkg.total == null) notes.push('Informe o cachê do pacote quando definido.');
        } else if (pkg?.total == null) {
          notes.push('Informe o valor do pacote quando definido.');
        }
        if (quote.detailsOpen && knownCount && quote.explicitTotal != null) {
          const diff = BigInt(quote.explicitTotal) - individualSum;
          if (diff < 0n) {
            notes.push('Excesso sobre o pacote: ' + money(-diff) + '. Revise os valores individuais ou o total do pacote.');
            isError = true;
          } else if (diff === 0n) {
            notes.push('Valores individuais distribuem 100% do pacote.');
          } else {
            notes.push('Ainda sem detalhamento individual: ' + money(diff) + '.');
          }
        } else if (quote.detailsOpen && knownCount && quote.explicitTotal == null) {
          notes.push('Subtotal individual conhecido: ' + money(individualSum) + '. Informe o total do pacote ou mude para Por apresentação.');
        }
      }
      detail.textContent = notes.join(' ');
      detail.classList.toggle('attention-text', isError);
    }

    const sub = common.title || draft.shows[0]?.title || 'Novo evento';
    preview.querySelector('[data-preview-shows]').textContent = sub;
    const priceEl = preview.querySelector('[data-preview-price]');
    priceEl.textContent = priceText;
    priceEl.classList.toggle('r5-undetermined', !quote.complete);

    const dateEl = preview.querySelector('[data-preview-date]');
    if (dateEl) {
      const dates = [...new Set(draft.shows.map(s => s.date).filter(isDate))];
      dateEl.textContent = dates.length === 0 ? 'A definir'
        : dates.length === 1 ? formatDate(dates[0])
        : formatDate(dates[0]) + ' (+' + (dates.length - 1) + ')';
    }
    const client = state.clients.find(c => c.id === draft.clientId);
    preview.querySelector('[data-preview-client]').textContent = client?.name || 'A selecionar';
    const venueEl = preview.querySelector('[data-preview-venue]');
    if (venueEl) {
      const v = state.venues.find(item => item.id === (common.venueId || draft.shows[0]?.venueId));
      venueEl.textContent = v?.name || common.city || draft.shows[0]?.city || 'A definir';
    }

    let instSum = 0n;
    let overLimit = false;
    try {
      const plan = calculateInstallments(draft.installments ?? [], quote.total, []);
      instSum = plan.sum;
      overLimit = plan.overLimit;
    } catch {}
    preview.querySelector('[data-preview-installments]').textContent = money(instSum);
    const bar = preview.querySelector('[data-preview-bar]');
    const barFill = preview.querySelector('[data-preview-bar-fill]');
    if (bar && barFill) {
      const showBar = quote.total != null && quote.total > 0;
      bar.hidden = !showBar;
      if (showBar) {
        const pct = Math.min(100, Number((instSum * 10000n) / BigInt(quote.total)) / 100);
        barFill.style.width = pct + '%';
      }
    }
    const overEl = preview.querySelector('[data-preview-over]');
    if (overEl) {
      overEl.hidden = !overLimit;
      overEl.textContent = overLimit ? 'Parcelas acima do total conhecido.' : '';
    }

    const warnings = [];
    const checkIndividualMinimums = !packet || quote.activeMode === 'individual' || quote.detailsOpen;
    if (checkIndividualMinimums) {
      for (let i = 0; i < draft.shows.length; i++) {
        const show = draft.shows[i];
        const q = quote.shows[i];
        const fee = q?.composition && ['fee', 'client', 'breakdown'].includes(q.composition.mode) ? q.composition.fee : null;
        const minimum = state.artistProfiles?.[show.artist]?.at(-1)?.minimum;
        if (fee != null && minimum != null && fee < minimum) {
          warnings.push(show.artist + ': cachê abaixo do mínimo de ' + money(minimum) + '. Ciência ADMIN; não impede salvar ou confirmar.');
        }
      }
    }
    const warning = preview.querySelector('[data-preview-minimum]');
    warning.hidden = !warnings.length;
    warning.textContent = warnings.join(' · ');
    if (warningsBox) {
      warningsBox.innerHTML = warnings.map(w => '<p class="note warn r5-note">' + esc(w) + '</p>').join('');
    }

    const candidates = visibleShows().concat(draft.shows.map(item => ({ ...item, owner: draft.owner })));
    const radarNotes = [];
    for (const s of draft.shows) {
      if (!s.artist || !isDate(s.date)) continue;
      if (availability(state, s)) radarNotes.push(s.artist + ': indisponibilidade expressa nesta data.');
      else if (radar(s, candidates).length) radarNotes.push(s.artist + ': radar indica outro compromisso próximo (aviso não bloqueante).');
    }
    const radarNotice = preview.querySelector('[data-preview-radar]');
    if (radarNotice) {
      radarNotice.hidden = !radarNotes.length;
      radarNotice.textContent = radarNotes.join(' ');
    }
  } catch (error) {
    if (line) line.textContent = 'Revisar valor';
    if (detail) {
      detail.textContent = error.message;
      detail.classList.add('attention-text');
    }
    const priceEl = preview.querySelector('[data-preview-price]');
    if (priceEl) {
      priceEl.textContent = 'Revisar valor';
      priceEl.classList.add('r5-undetermined');
    }
  }
}

function installmentsJointPatch(form, deal, show) {
  const jointBox = form.querySelector('[data-joint-price]');
  const jointInput = form.querySelector('[data-joint-total-input]');
  if (!jointBox?.open || !jointInput || jointInput.value.trim() === '') return {};
  const joint = installmentsJointMode(deal, show);
  if (!joint.inline) return {};
  const raw = jointInput.value;
  if (joint.kind === 'package-global') return { priceMode: 'package', packageMode: joint.packageMode, total: raw };
  if (joint.kind === 'package-fee') return { priceMode: 'package', packageMode: joint.packageMode, packageFee: raw };
  if (joint.kind === 'show-fee') return { adaptivePricing: true, pricingMode: joint.pricingMode, fee: raw };
  return { adaptivePricing: true, pricingMode: joint.pricingMode, price: raw };
}

function refreshInstallments(form) {
  if (!form) return;
  const status = form.querySelector('[data-installment-status]');
  const partsTotal = form.querySelector('[data-parts-total]');
  const partsLeft = form.querySelector('[data-parts-left]');
  const baseDisplay = form.querySelector('[data-installment-base-display]');
  const controls = [...form.querySelectorAll('[data-installment]')];
  const recalculate = form.querySelector('[data-action="recalculate-installments"]');
  if (recalculate) recalculate.hidden = true;
  if (status) status.hidden = controls.length === 0;
  try {
    const current = form.id === 'new-form' ? null : currentShow();
    const previous = current?.deal.installments ?? [];
    let total;
    if (form.id === 'new-form') {
      total = draftQuote(form).total;
    } else if (form.dataset.form === 'installments') {
      const jointPatch = installmentsJointPatch(form, current.deal, current.show);
      total = Object.keys(jointPatch).length
        ? projectAgreementEdit(current.deal, current.show, jointPatch).base
        : installmentBase(current.deal, current.show);
      if (baseDisplay) baseDisplay.textContent = money(total);
    } else if (form.dataset.form === 'agreement') {
      total = projectAgreementEdit(current.deal, current.show, agreementEditInput(form, current.deal, current.show)).base;
    } else {
      const group = form.querySelector('[data-pricing]');
      total = projectAgreementEdit(current.deal, current.show, {
        ...(form.hasAttribute('data-package') ? { total: form.elements.total.value } : {}),
        ...pricingInputs(group),
      }).base;
    }
    if (recalculate) recalculate.hidden = total == null || !controls.some(row => row.dataset.source === 'saved' && row.dataset.intent);
    const plan = calculateInstallments(installmentInputs(form), total, previous);
    const { items, sum, adjustment, percentExcess, percentSum, overLimit } = plan;
    const inherited = current && inheritedInstallmentIssue(plan, total,
      items.filter(item => item.amount != null || item.percent != null || item.date), previous, installmentBase(current.deal, current.show));
    items.forEach((item, index) => {
      const row = controls[index];
      if (row.dataset.source === 'percent') row.querySelector('[data-parcel-amount]').value = amountInput(item.amount);
      else row.querySelector('[data-parcel-percent]').value = percentText(shareOfTotal(item.amount, total) ?? (item.amount == null ? item.percent : null));
    });
    const share = percentText(shareOfTotal(sum, total));
    const balance = total == null ? 'Total a definir' : sum === BigInt(total) ? 'Total distribuído' : sum < BigInt(total)
      ? 'Ainda não parcelado ' + money(BigInt(total) - sum) : 'Excedem ' + money(sum - BigInt(total));
    const pending = items.some(item => item.percent != null && item.amount == null);
    const known = items.some(item => item.amount != null);
    if (partsTotal) partsTotal.textContent = known || !controls.length ? money(sum) : 'A definir';
    if (partsLeft) partsLeft.textContent = total == null ? 'Total do acordo a definir' : sum > BigInt(total) ? 'Excedente de ' + money(sum - BigInt(total)) : sum === BigInt(total) ? 'Total distribuído' : 'Falta distribuir ' + money(BigInt(total) - sum);
    if (status && controls.length) {
      status.classList.toggle('has-excess', overLimit);
      status.textContent = [known ? 'Parcelado: ' + money(sum) + (share ? ' · ' + share + '%' : '') : 'Parcelado: a definir', balance,
        percentExcess ? 'Percentuais informados somam ' + percentText(percentSum) + '%; o limite é 100%.' : '',
        inherited ? 'Pendência de conciliação de parcelamento anterior.' : overLimit ? 'Revise as parcelas ou o total negociado antes de salvar.' : '',
        pending ? 'Há percentuais pendentes de cálculo.' : '',
        adjustment ? 'Ajuste na última parcela percentual: ' + (adjustment < 0n ? '−' : '+') +
          money(adjustment < 0n ? -adjustment : adjustment) + '.' : ''].filter(Boolean).join(' · ');
    }
  } catch (error) {
    if (partsTotal) partsTotal.textContent = 'Revisar valores';
    if (partsLeft) partsLeft.textContent = error.message;
    if (status) {
      status.classList.remove('has-excess');
      status.textContent = error.message;
    }
    for (const row of controls) {
      const derived = row.dataset.source === 'percent' ? '[data-parcel-amount]' : '[data-parcel-percent]';
      row.querySelector(derived).value = '';
    }
  }
}

function searchCatalog(input) {
  const region = input.closest('[data-catalog]');
  const query = normalize(input.value.trim());
  const options = [...region.querySelector('select').options].filter(item => item.value);
  const matches = options.filter(item => normalize(item.textContent).includes(query));
  for (const option of options) option.hidden = !option.selected && !matches.includes(option);
  region.querySelector('[data-catalog-feedback]').textContent = query
    ? (matches.length ? matches.length + (matches.length === 1 ? ' resultado na lista.' : ' resultados na lista.') : 'Nenhum resultado nesta lista.')
    : '';
}

function applyDraftContact(form, client) {
  if (!form || !ui.draft) return;
  ui.draft.shows.forEach(show => {
    if (show.contact && !show.contactSourceClientId) return;
    show.contact = client?.contact || '';
    show.contactSourceClientId = show.contact ? client.id : null;
  });
}

function showClientContact(select) {
  const form = select.closest('#new-form');
  const owner = form ? ui.draft.owner : currentShow()?.deal.owner;
  const client = clientsFor(state, owner).find(item => item.id === select.value);
  const region = select.closest('[data-catalog]');
  const contact = region.querySelector('[data-client-contact]');
  contact.innerHTML = clientPrivateDetails(client, false, form ? owner : null);
  contact.hidden = false;
  region.querySelector('[data-client-error]').hidden = true;
  select.removeAttribute('aria-invalid');
  applyDraftContact(form, client);
}

function personControl(picker) {
  return picker.querySelector('input[type="hidden"]');
}

function hydrateOperation(root) {
  for (const form of root.querySelectorAll('[data-operation]')) restoreOperationDraft(form);
  for (const form of root.querySelectorAll('[data-r2-cost-form]')) syncR2CostForm(form);
  for (const picker of root.querySelectorAll('[data-person-picker]:not([data-r2-picker])')) syncPersonPicker(picker);
  const dupWarn = root.querySelector('[data-same-receipt-warning]');
  if (dupWarn) {
    const form = dupWarn.closest('form');
    const existing = JSON.parse(dupWarn.dataset.existingReceipts || '[]');
    const checkDup = () => {
      const amount = cents(form?.elements.amount?.value || '');
      const dateIso = parseLocalDate(form?.elements.date?.value || '');
      const match = amount != null && existing.find(e => e.amount === amount && (!dateIso || e.date === dateIso));
      dupWarn.hidden = !match;
      dupWarn.textContent = match
        ? 'Já existe um recebimento confirmado de ' + money(match.amount) + ' em ' + formatDate(match.date) +
          '. Confirme apenas se houve outro depósito real distinto.'
        : '';
    };
    form?.addEventListener('input', checkDup);
    form?.addEventListener('change', checkDup);
    checkDup();
  }
}

function r2LinkedTarget(form) {
  const kind = form.dataset.costKind;
  if (kind === 'team') {
    const other = form.querySelector('[data-other-receiver]')?.checked;
    if (!other) {
      const pid = form.elements.namedItem('personId')?.value || '';
      return pid ? person(state, pid) : null;
    }
    const rid = form.elements.namedItem('receiverId')?.value || '';
    const rName = (form.elements.namedItem('receiverIdQuery')?.value || '').trim();
    const rec = rid ? person(state, rid) : null;
    return rec && rec.name === rName ? rec : null;
  }
  const rid = form.elements.namedItem('receiverId')?.value || '';
  const rName = (form.elements.namedItem('receiverIdQuery')?.value || '').trim();
  const rec = rid ? person(state, rid) : null;
  return rec && rec.name === rName ? rec : null;
}

function syncR2PaymentToggles(form) {
  const destInput = form.querySelector('[data-dest-input]');
  const destType = form.querySelector('[data-dest-type]');
  const updateBox = form.querySelector('[data-update-pix-box]');
  const saveBox = form.querySelector('[data-save-receiver-box]');
  const linked = r2LinkedTarget(form);
  if (updateBox) {
    const curDest = (destInput?.value || '').trim();
    const curType = destType?.value || 'pix';
    const regDest = (linked?.destination || '').trim();
    const regType = linked?.destinationType || 'pix';
    const changed = Boolean(linked && linked.id !== 'nine-organization' && (curDest !== regDest || (curDest && regDest && curType !== regType)));
    updateBox.hidden = !changed;
    if (!changed) {
      const cb = updateBox.querySelector('input[type="checkbox"]');
      if (cb) cb.checked = false;
    }
  }
  if (saveBox) {
    const rid = form.elements.namedItem('receiverId')?.value || '';
    const rName = (form.elements.namedItem('receiverIdQuery')?.value || '').trim();
    const showSave = !rid && Boolean(rName) && rName.toLocaleLowerCase('pt-BR') !== 'nine shows';
    saveBox.hidden = !showSave;
    if (!showSave) {
      const cb = saveBox.querySelector('input[type="checkbox"]');
      if (cb) cb.checked = false;
    }
  }
}

function syncR2PersonSearch(form, showResults = false) {
  const picker = form.querySelector('[data-r2-picker]');
  if (!picker) return;
  const queryInput = picker.querySelector('[data-person-query]');
  const idInput = picker.querySelector('input[name="personId"]');
  const confirmInput = picker.querySelector('input[name="confirmNewPerson"]');
  const hint = picker.querySelector('[data-person-summary]');
  const choices = picker.querySelector('[data-person-matches]');
  const selected = idInput.value ? person(state, idInput.value) : null;
  const label = queryInput.value.trim();
  const confirmedNew = confirmInput.value === '1';

  let stateTag = 'empty';
  let hintText = '';
  let suggestionsHtml = '';

  if (selected) {
    stateTag = 'selected';
    hintText = 'Cadastro selecionado: ' + selected.name;
  } else if (!label) {
    stateTag = 'empty';
    hintText = '';
  } else if (confirmedNew) {
    stateTag = 'new';
    hintText = 'Novo profissional: o cadastro será criado ao salvar.';
  } else {
    const { exact, ordered } = searchPeople(state, label, { includeNine: false });
    if (exact.length) {
      stateTag = 'exact';
      hintText = 'Selecione o cadastro correto. Se for outra pessoa, use a opção abaixo.';
    } else if (ordered.length) {
      stateTag = 'matches';
      hintText = 'Selecione um profissional da lista ou continue digitando o nome.';
    } else {
      stateTag = 'new';
      hintText = 'Novo profissional: o cadastro será criado ao salvar.';
    }
    if (ordered.length && showResults) {
      const hasDup = profile => ordered.some(other => other.id !== profile.id && normalize(other.name) === normalize(profile.name));
      suggestionsHtml = '<div class="p-suggest-heading">Cadastros encontrados</div>' +
        ordered.map(profile => `<button type="button" class="p-match" data-action="person-select" data-person-id="${esc(profile.id)}"><strong>${esc(profile.name)}${hasDup(profile) ? ' · ' + esc(profile.id.slice(0, 8)) : ''}</strong><small>Selecionar ›</small></button>`).join('') +
        `<button type="button" class="p-new-choice ghost" data-action="use-homonym">${exact.length ? 'É outra pessoa com esse nome' : 'Usar o nome digitado como novo'}</button>`;
    }
  }
  hint.textContent = hintText;
  hint.dataset.state = stateTag;
  choices.innerHTML = suggestionsHtml;
  choices.hidden = !suggestionsHtml;
}

function syncR2ReceiverSearch(form, showResults = false) {
  const picker = form.querySelector('[data-receiver-picker]');
  if (!picker) return;
  const queryInput = picker.querySelector('[data-receiver-query]');
  const idInput = picker.querySelector('input[name="receiverId"]');
  const adHocInput = picker.querySelector('input[name="confirmAdHocReceiver"]');
  const hint = picker.querySelector('[data-receiver-summary]');
  const choices = picker.querySelector('[data-receiver-matches]');
  const selected = idInput?.value ? person(state, idInput.value) : null;
  const label = (queryInput?.value || '').trim();
  const adHoc = adHocInput?.value === '1';

  let stateTag = 'empty';
  let hintText = '';
  let suggestionsHtml = '';

  if (selected) {
    stateTag = 'selected';
    hintText = 'Cadastro selecionado: ' + selected.name +
      (selected.destination ? ' · ' + (selected.destinationType === 'other' ? 'Outro meio: ' : 'Pix: ') + selected.destination : '');
  } else if (!label) {
    stateTag = 'empty';
    hintText = '';
  } else if (adHoc) {
    stateTag = 'new';
    hintText = 'Destinatário avulso: será usado apenas neste lançamento.';
  } else {
    const { exact, ordered } = searchPeople(state, label, { includeNine: false });
    if (exact.length) {
      stateTag = 'exact';
      hintText = 'Selecione o cadastro correto ou use como destinatário avulso.';
    } else if (ordered.length) {
      stateTag = 'matches';
      hintText = 'Selecione um cadastro da lista ou continue digitando para destinatário avulso.';
    } else {
      stateTag = 'new';
      hintText = 'Destinatário avulso (não encontrado no cadastro).';
    }
    if (ordered.length && showResults) {
      const hasDup = profile => ordered.some(other => other.id !== profile.id && normalize(other.name) === normalize(profile.name));
      suggestionsHtml = '<div class="p-suggest-heading">Destinatários encontrados</div>' +
        ordered.map(profile => {
          const destHint = profile.destination
            ? (profile.destinationType === 'other' ? 'Outro meio · ' : 'Pix · ') + profile.destination
            : 'Sem Pix cadastrado';
          return `<button type="button" class="p-match" data-action="receiver-select" data-person-id="${esc(profile.id)}"><strong>${esc(profile.name)}${hasDup(profile) ? ' · ' + esc(profile.id.slice(0, 8)) : ''}</strong><small>${esc(destHint)}</small></button>`;
        }).join('') +
        `<button type="button" class="p-new-choice ghost" data-action="use-adhoc-receiver">${exact.length ? 'É outro destinatário com esse nome (avulso)' : 'Usar como destinatário avulso'}</button>`;
    }
  }
  if (hint) {
    hint.textContent = hintText;
    hint.dataset.state = stateTag;
  }
  if (choices) {
    choices.innerHTML = suggestionsHtml;
    choices.hidden = !suggestionsHtml;
  }
}

function syncR2CostForm(form, search = false, receiverSearch = false) {
  syncR2PersonSearch(form, search);
  syncR2ReceiverSearch(form, receiverSearch);
  syncR2PaymentToggles(form);
}

function syncPersonPicker(picker, search = false) {
  const box = picker.querySelector('[data-person-query]');
  const id = personControl(picker).value;
  const current = person(state, id);
  const label = box.value.trim();
  const query = normalize(label);
  const eventual = picker.hasAttribute('data-eventual');
  const available = search && query ? peopleFor(state, route().id, ui.role, route().area) : [];
  const ranked = available.filter(profile => {
    const words = normalize(profile.name).split(/\s+/);
    return query.split(/\s+/).every(fragment => words.some(word => word.startsWith(fragment)));
  }).sort((a, b) => Number(normalize(b.name).startsWith(query)) - Number(normalize(a.name).startsWith(query)));
  const choices = picker.querySelector('[data-person-matches]');
  const create = picker.querySelector('[data-person-create]');
  const duplicate = profile => available.some(other => other.id !== profile.id && normalize(other.name) === normalize(profile.name));
  choices.innerHTML = ranked.length ? ranked.slice(0, 6).map(profile => `<button type="button" class="button quiet" data-action="person-select"
    data-person-id="${esc(profile.id)}">${esc(profile.name)}${duplicate(profile) ? ' · ' + esc(profile.id.slice(0, 8)) : ''}</button>`).join('') :
    '<p class="help">Nenhum nome encontrado.</p>';
  choices.hidden = !search || !query || (eventual && !ranked.length);
  const ephemeral = picker.querySelector('.r2-eventual');
  if (ephemeral) ephemeral.hidden = Boolean(current);
  (choices.hidden ? picker.querySelector('.r1-picker-actions') : choices).append(create);
  create.textContent = eventual ? 'Salvar no cadastro' :
    (label && !current ? 'Cadastrar ' + label : 'Cadastrar novo profissional');
  create.hidden = Boolean(current) || (eventual && !label);
  picker.querySelector('[data-person-summary]').textContent = current ? current.name +
    (current.destination ? ' · ' + (current.destinationType === 'other' ? 'Outro meio: ' : 'Pix: ') + current.destination :
      current.id === 'nine-organization' ? '' : ' · Recebimento a informar') : '';
  picker.querySelector('[data-person-edit]').hidden = !current || current.id === 'nine-organization';
}

function selectPerson(picker, profile) {
  personControl(picker).value = profile.id;
  picker.querySelector('[data-person-query]').value = profile.name;
  syncPersonPicker(picker);
  rememberOperationDraft(picker.closest('form'));
}

function openPerson(trigger) {
  const picker = trigger.closest('[data-person-picker]');
  const { area, id } = route();
  const role = ui.role;
  const show = currentShow()?.show;
  if (!canEditCosts(state, show, role, area)) return;
  const current = trigger.hasAttribute('data-person-edit') ? person(state, personControl(picker).value) : null;
  const control = picker.querySelector('[data-person-query]');
  const suggestion = Object.fromEntries([...picker.querySelectorAll('.r2-eventual input, .r2-eventual select')].map(field => [
    field.name === 'costDestinationType' ? 'destinationType' : 'destination', field.value,
  ]));
  const parent = trigger.closest('dialog');
  const markup = personDialog(current, control.value.trim(), suggestion);
  const dialog = parent || openOverlay(trigger, 'catalog-modal', 'person-title', markup);
  let returnToForm;
  if (parent) {
    const pane = [...dialog.childNodes];
    const labelled = dialog.getAttribute('aria-labelledby');
    dialog.innerHTML = markup;
    dialog.setAttribute('aria-labelledby', 'person-title');
    for (const button of dialog.querySelectorAll('[data-action="close-overlay"]')) button.dataset.action = 'person-back';
    function back(event) {
      if (event.type === 'click' && !event.target.closest('[data-action="person-back"]')) return;
      event.preventDefault();
      returnToForm();
    }
    returnToForm = () => {
      dialog.removeEventListener('click', back);
      dialog.removeEventListener('cancel', back);
      dialog.replaceChildren(...pane);
      dialog.setAttribute('aria-labelledby', labelled);
      trigger.focus({ preventScroll: true });
    };
    dialog.addEventListener('click', back);
    dialog.addEventListener('cancel', back);
  } else trackOverlay(dialog, trigger, openPerson);
  const form = dialog.querySelector('form');
  const error = form.querySelector('.form-error');
  (form.elements.name ?? form.elements.destination).focus();
  let pending = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending) return;
    pending = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      const profile = await saveChange(next => registerPerson(next, id, role, area, { ...values, personId: current?.id }),
        { valid: () => dialog.open && form.isConnected && ui.role === role && route().id === id });
      returnToForm?.();
      selectPerson(picker, profile);
      live.textContent = current ? 'Dados de recebimento salvos.' : 'Cadastro salvo e selecionado.';
      if (!parent) {
        pendingOverlay = null;
        dialog.close();
      }
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
      attachRefresh(form);
    } finally {
      pending = false;
    }
  });
}

let pendingOverlay = null;
function overlayKey(trigger) {
  const picker = trigger.closest('[data-person-picker]');
  const catalog = trigger.closest('[data-catalog]');
  return JSON.stringify([trigger.dataset.action, picker ? operationDraftKey(trigger.form) : catalog?.dataset.catalogFor ?? trigger.dataset.contextId ?? trigger.dataset.id,
    picker ? personControl(picker).name : catalog?.dataset.catalog ?? trigger.dataset.command, trigger.dataset.item, trigger.hasAttribute('data-person-edit')]);
}

function trackOverlay(dialog, trigger, open) {
  pendingOverlay = { dialog, trigger, action: trigger.dataset.action, key: overlayKey(trigger), open };
  dialog.addEventListener('close', () => { if (pendingOverlay?.dialog === dialog) pendingOverlay = null; }, { once: true });
}

function controlsIn(form) {
  return [...(form?.elements ?? [])].filter(field => (field.name || field.dataset.catalogKey) && field.tagName !== 'BUTTON');
}

function readControl(field) {
  return { name: field.name || field.dataset.catalogKey, type: field.type, value: field.type === 'file' ? [...field.files] : field.value, checked: field.checked };
}

function dirtyControl(field) {
  if (field.type === 'file') return field.files.length > 0;
  if (['checkbox', 'radio'].includes(field.type)) return field.checked !== field.defaultChecked;
  if (field.tagName === 'SELECT') {
    const initial = [...field.options].find(option => option.defaultSelected) ?? field.options[0];
    return field.value !== initial?.value;
  }
  return field.value !== field.defaultValue;
}

function restoreControl(field, saved) {
  if ((field?.name || field?.dataset.catalogKey) !== saved.name || field.type !== saved.type) return;
  if (field.type === 'file') assignFiles(field, saved.value);
  else if (['checkbox', 'radio'].includes(field.type)) field.checked = saved.checked;
  else field.value = saved.value;
}

function refreshStoredState() {
  const disk = snapshot();
  const latest = readState(disk);
  if (!latest) {
    storageMessage = 'O estado atual está incompatível. Os dados salvos foram preservados.';
    storageNotice();
    return;
  }
  const commercial = [...app.querySelectorAll('form[data-form]')].flatMap(form => {
    if (form.hidden || form.closest('details:not([open])')) return [];
    const controls = controlsIn(form).flatMap((field, index) => dirtyControl(field) ? [{ index, ...readControl(field) }] : []);
    return controls.length ? [{ kind: form.dataset.form, phase: form.elements.phase?.value, controls }] : [];
  });
  const modal = pendingOverlay;
  const modalValues = modal ? controlsIn(modal.dialog.querySelector('form')).map(readControl) : [];
  if (modal?.dialog.open) modal.dialog.close();
  state = latest;
  savedState = disk;
  incompatible = false;
  storageMessage = '';
  ui.flash = 'Dados atuais carregados. Revise os campos antes de salvar.';
  render('h1');
  for (const draft of commercial) {
    const form = [...app.querySelectorAll('form[data-form]')].find(item => item.dataset.form === draft.kind && item.elements.phase?.value === draft.phase);
    if (!form) continue;
    form.hidden = false;
    const parent = form.closest('details');
    if (parent) parent.open = true;
    const fields = controlsIn(form);
    for (const item of draft.controls) restoreControl(fields[item.index], item);
    const pricing = form.querySelector('[data-pricing]');
    if (pricing) refreshPricing(pricing);
    if (form.querySelector('[data-installment-status]')) refreshInstallments(form);
  }
  if (modal) {
    const trigger = [...app.querySelectorAll('[data-action="' + modal.action + '"]')].find(button => overlayKey(button) === modal.key);
    if (trigger?.getClientRects().length) {
      modal.open(trigger);
      const newForm = pendingOverlay?.dialog.querySelector('form');
      if (newForm) for (const [index, field] of controlsIn(newForm).entries()) {
        if (modalValues[index]) restoreControl(field, modalValues[index]);
      }
    }
  }
}

function attachRefresh(form) {
  if (storageMessage !== staleMessage || form.querySelector('[data-action="refresh-state"]')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button secondary';
  button.dataset.action = 'refresh-state';
  button.textContent = 'Carregar dados atuais';
  (form.querySelector('.p-modalfoot') ?? form.querySelector('.actions') ?? form).append(button);
}

function openCatalog(trigger) {
  const region = trigger.closest('[data-catalog]');
  const client = region.dataset.catalog === 'client';
  const main = trigger.form;
  const control = region.querySelector('select');
  const dialog = openOverlay(trigger, 'catalog-modal', 'catalog-title', catalogEditor(region.dataset.catalog));
  const form = dialog.querySelector('form');
  useAddressCatalog(form);
  const error = form.querySelector('[data-catalog-error]');
  form.querySelector('[data-catalog-key="name"]').focus();
  trackOverlay(dialog, trigger, openCatalog);
  let committed = false;

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (committed || !dialog.open || !region.isConnected) return;
    const found = currentShow();
    const draft = main === app.querySelector('#new-form') ? ui.draft : null;
    const showId = region.dataset.catalogFor;
    if (!draft && (!found || !canReadShow(currentActor(), found.deal, found.show, state))) return;
    if (showId && (draft ? !draft.shows.some(show => show.id === showId) : found.show.id !== showId)) return;
    if (!checkNumericInputs(form)) return;
    const data = Object.fromEntries([...form.querySelectorAll('[data-catalog-key]')].map(input =>
      [input.dataset.catalogKey, input.value]));
    try {
      const owner = draft?.owner ?? found.deal.owner;
      const role = ui.role;
      committed = true;
      const entry = await saveChange(next => client ? createClient(next, role, owner, data) : createVenue(next, role, data),
        { valid: () => dialog.open && region.isConnected && ui.role === role });
      if (client) {
        const choices = clientsFor(state, owner);
        const showWallet = Boolean(draft && isAdmin(owner));
        for (const option of control.options) {
          const item = choices.find(choice => choice.id === option.value);
          if (item) option.text = clientOptionLabel(item, choices, showWallet);
        }
        control.add(new Option(clientOptionLabel(entry, choices, showWallet), entry.id, false, true));
        showClientContact(control);
      } else {
        control.add(new Option(entry.name, entry.id, false, true));
        reuseVenue(control);
      }
      const search = region.querySelector('[data-catalog-search]');
      search.value = '';
      searchCatalog(search);
      syncDraft();
      refreshRadar(control);
      live.textContent = (client ? 'Cliente' : 'Local') + ' criado e selecionado.';
      dialog.close();
    } catch (problem) {
      committed = false;
      error.textContent = problem.message;
      error.hidden = false;
      attachRefresh(form);
      error.scrollIntoView({ block: 'nearest' });
    }
  });
}

function defaultArtistConditions(artist) {
  const profile = state.artistProfiles?.[artist]?.at(-1) ?? {};
  const out = {};
  if (profile.rider) {
    out.riderMode = 'Padrão do artista (referência futura)';
    out.rider = profile.rider;
  }
  if (profile.camarimRider) {
    out.camarimRiderMode = 'Padrão do artista (referência futura)';
    out.camarimRider = profile.camarimRider;
  }
  return out;
}

function hasAnyPriceInput(show) {
  return Boolean(
    String(show?.price ?? '').trim() ||
    String(show?.fee ?? '').trim() ||
    String(show?.logistics ?? '').trim() ||
    String(show?.globalFee ?? '').trim() ||
    String(show?.globalLogistics ?? '').trim()
  );
}

function prepareDraftAddition(draft) {
  if (draft.shows.length !== 1) return;
  if (hasAnyPriceInput(draft.shows[0])) {
    draft.priceMode = 'individual';
  } else {
    draft.shows[0].pricingMode = 'global';
    draft.priceMode = 'package';
    draft.packageMode ||= 'global';
  }
}

function openAddArtistModal(trigger) {
  if (!ui.draft) return;
  syncDraft();
  const dialog = openOverlay(trigger, 'catalog-modal r5-modal', 'add-artist-title', addArtistDialog(ui.draft));
  const form = dialog.querySelector('form');
  const selectEl = form?.elements.namedItem('artist');
  (selectEl ?? dialog.querySelector('[data-action="close-overlay"]'))?.focus();
  form?.addEventListener('submit', event => {
    event.preventDefault();
    const error = form.querySelector('.form-error');
    const artist = form.elements.namedItem('artist')?.value || '';
    if (!artist) {
      error.textContent = 'Selecione um artista para adicionar.';
      error.hidden = false;
      selectEl?.focus();
      return;
    }
    prepareDraftAddition(ui.draft);
    const client = clientsFor(state, ui.draft.owner).find(item => item.id === ui.draft.clientId);
    const common = ui.draft.common || {};
    ui.draft.shows.push(makeDraftShow({
      artist,
      title: common.title || '',
      date: common.date || '',
      venueId: common.venueId || '',
      city: common.city || '',
      address: common.address || '',
      contact: client?.contact || '',
      contactSourceClientId: client?.contact ? client.id : null,
      pricingMode: 'global',
      specialConditions: defaultArtistConditions(artist),
    }));
    persistDraft();
    dialog.close();
    ui.flash = artist + ' adicionado ao acordo.';
    render('[data-action="open-add-artist"]');
  });
}

function openAddPresentationModal(trigger) {
  if (!ui.draft) return;
  syncDraft();
  const dialog = openOverlay(trigger, 'catalog-modal r5-modal', 'add-presentation-title', addPresentationDialog(ui.draft, state));
  const form = dialog.querySelector('form');
  form?.elements.namedItem('artist')?.focus();
  form?.addEventListener('submit', event => {
    event.preventDefault();
    const error = form.querySelector('.form-error');
    const artist = form.elements.namedItem('artist')?.value || '';
    const title = (form.elements.namedItem('title')?.value || '').trim();
    const rawDate = (form.elements.namedItem('date')?.value || '').trim();
    const parsedDate = rawDate ? parseLocalDate(rawDate) : '';
    const venueId = form.elements.namedItem('venueId')?.value || '';
    if (!artist) {
      error.textContent = 'Selecione o artista da apresentação.';
      error.hidden = false;
      form.elements.namedItem('artist')?.focus();
      return;
    }
    if (!title) {
      error.textContent = 'Informe o nome do evento.';
      error.hidden = false;
      form.elements.namedItem('title')?.focus();
      return;
    }
    if (rawDate && !isDate(parsedDate)) {
      error.textContent = 'Informe uma data válida em DD/MM/AAAA.';
      error.hidden = false;
      form.elements.namedItem('date')?.focus();
      return;
    }
    const common = ui.draft.common || {};
    const venue = venueId ? state.venues.find(v => v.id === venueId) : null;
    const customLocation = Boolean(venueId && venueId !== common.venueId);
    const customTitle = Boolean(title !== common.title);
    const customDate = Boolean(parsedDate && parsedDate !== common.date);
    const client = clientsFor(state, ui.draft.owner).find(item => item.id === ui.draft.clientId);
    prepareDraftAddition(ui.draft);
    ui.draft.shows.push(makeDraftShow({
      artist,
      title,
      date: parsedDate || common.date || '',
      venueId: venue ? venue.id : (common.venueId || ''),
      city: venue ? (venue.city || '') : (common.city || ''),
      address: venue ? (venue.address || '') : (common.address || ''),
      contact: client?.contact || '',
      contactSourceClientId: client?.contact ? client.id : null,
      pricingMode: 'global',
      specialConditions: defaultArtistConditions(artist),
      customTitle,
      customDate,
      customLocation,
      overrideOpen: customTitle || customDate || customLocation,
    }));
    persistDraft();
    dialog.close();
    ui.flash = 'Apresentação adicional incluída no rascunho.';
    render('[data-action="open-add-presentation"]');
  });
}

function openRiderModal(trigger, index, kind = 'technical') {
  if (!ui.draft?.shows[index]) return;
  syncDraft();
  const isCamarim = kind === 'camarim';
  const show = ui.draft.shows[index];
  const dialog = openOverlay(trigger, 'catalog-modal r5-modal', 'rider-title', riderDialog(show, index, state, kind));
  const form = dialog.querySelector('form');
  form?.elements.namedItem('rider')?.focus();
  form?.addEventListener('submit', event => {
    event.preventDefault();
    const modeVal = form.elements.namedItem('riderMode')?.value || '';
    const textVal = modeVal === 'Não utilizar neste Show' ? '' : (form.elements.namedItem('rider')?.value || '').trim();
    const patch = isCamarim
      ? { camarimRiderMode: modeVal, camarimRider: textVal }
      : { riderMode: modeVal, rider: textVal };
    show.specialConditions = { ...(show.specialConditions ?? {}), ...patch };
    persistDraft();
    dialog.close();
    ui.flash = isCamarim ? 'Rider de camarim atualizado nesta apresentação.' : 'Rider técnico atualizado nesta apresentação.';
    render('[data-action="' + (isCamarim ? 'open-camarim-rider' : 'open-rider') + '"][data-index="' + index + '"]');
  });
}

function openViewRiderModal(trigger, index, kind = 'technical') {
  if (!ui.draft?.shows[index]) return;
  syncDraft();
  const show = ui.draft.shows[index];
  const dialog = openOverlay(trigger, 'catalog-modal r5-modal', 'view-rider-title', viewRiderDialog(show, state, kind));
  dialog.querySelector('[data-action="close-overlay"]')?.focus();
}

function openDiscardDraftModal(trigger) {
  const dialog = openOverlay(trigger, 'catalog-modal r5-modal', 'discard-draft-title', discardDraftDialog());
  dialog.querySelector('[data-action="close-overlay"]')?.focus();
  dialog.addEventListener('click', event => {
    if (!event.target.closest('[data-action="confirm-discard"]')) return;
    dialog.close();
    ui.draft = null;
    persistDraft();
    const dest = ['#agenda', '#comercial'].includes(history.state?.origin) ? history.state.origin : '#comercial';
    go(dest, 'Rascunho descartado.');
  });
}

function activeSpecialConditions(show) {
  const cond = show.specialConditions ?? {};
  const flags = show.conditionFlags ?? {};
  const out = {};
  if (cond.riderMode) out.riderMode = cond.riderMode;
  if (cond.rider && cond.riderMode !== 'Não utilizar neste Show') out.rider = cond.rider;
  if (cond.camarimRiderMode) out.camarimRiderMode = cond.camarimRiderMode;
  if (cond.camarimRider && cond.camarimRiderMode !== 'Não utilizar neste Show') out.camarimRider = cond.camarimRider;
  if (flags.exclusive) {
    for (const k of ['exclusivityScope', 'exclusivityStart', 'exclusivityEnd', 'exclusivity']) {
      if (cond[k]) out[k] = cond[k];
    }
  }
  if (flags.sound) {
    for (const k of ['soundcheckDate', 'soundcheckTime', 'soundcheck']) {
      if (cond[k]) out[k] = cond[k];
    }
  }
  if (flags.rehearsal) {
    for (const k of ['rehearsalDate', 'rehearsalTime', 'rehearsalContext']) {
      if (cond[k]) out[k] = cond[k];
    }
  }
  return out;
}

function updateInstallments(action, button) {
  const list = button.closest('.installment-editor').querySelector('[data-installments]');
  if (action === 'recalculate-installments') {
    for (const row of list.querySelectorAll('[data-source="saved"][data-intent]:not([data-intent=""])')) {
      row.dataset.source = 'percent';
      row.querySelector('[data-parcel-percent]').value = row.dataset.intent;
    }
  } else if (action === 'add-installment') {
    list.insertAdjacentHTML('beforeend', installmentRow({ id: uid() }, list.children.length));
    list.lastElementChild.querySelector('input').focus();
  } else {
    const row = button.closest('[data-installment]');
    const next = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    (next?.querySelector('input') ?? list.parentElement.querySelector('[data-action="add-installment"]')).focus();
    [...list.children].forEach((row, i) => {
      row.querySelector('[data-installment-number]').firstChild.textContent = (i + 1) + 'ª ';
      row.querySelector('[data-action="remove-installment"]').setAttribute('aria-label', 'Remover parcela ' + (i + 1));
    });
  }
  if (action === 'add-installment' || action === 'remove-installment' || action === 'recalculate-installments') {
    const ownerForm = button.form ?? list.closest('form');
    if (ownerForm?.dataset.form === 'agreement') refreshAgreementModal(ownerForm);
  }
  refreshInstallments(button.form ?? list.closest('form'));
  syncDraft();
}

function filter(field) {
  const { name, value } = field;
  if (name === 'commercialDate') {
    const trimmed = value.trim();
    const parsed = parseLocalDate(trimmed);
    if (trimmed && !isDate(parsed)) return;
    ui.commercialDate = trimmed ? parsed : '';
    ui.flash = '';
    render('[name="commercialDate"]');
    return;
  }
  ui[name] = value;
  ui.flash = '';
  render('[name="' + name + '"]');
  if (field.type === 'search') {
    const replacement = app.querySelector('[name="' + name + '"]');
    replacement.setSelectionRange(value.length, value.length);
  }
}

app.addEventListener('toggle', event => {
  const details = event.target;
  if (details.matches?.('[data-joint-installments]')) {
    const form = details.closest('form[data-form="agreement"]');
    if (form) refreshAgreementModal(form);
    return;
  }
  if (!details.matches?.('.r4-price-details')) return;
  const form = details.closest('#new-form');
  if (!form) return;
  syncDraft();
  refreshInstallments(form);
}, true);

app.addEventListener('input', event => {
  const field = event.target;
  if (field.matches('[data-person-query]')) {
    const r2Form = field.closest('[data-r2-cost-form]');
    if (r2Form) {
      r2Form.elements.namedItem('personId').value = '';
      r2Form.elements.namedItem('confirmNewPerson').value = '';
      if (!r2Form.querySelector('[data-other-receiver]')?.checked) {
        const destInput = r2Form.querySelector('[data-dest-input]');
        if (destInput) destInput.value = '';
      }
      syncR2CostForm(r2Form, true);
      rememberOperationDraft(r2Form);
      return;
    }
    const picker = field.closest('[data-person-picker]');
    personControl(picker).value = '';
    syncPersonPicker(picker, true);
  }
  if (field.closest('[data-r2-cost-form]') && field.matches('[data-dest-input], [data-recipient-input]')) {
    const r2Form = field.closest('[data-r2-cost-form]');
    if (field.matches('[data-recipient-input]')) {
      const idInput = r2Form.querySelector('[data-receiver-picker] input[name="receiverId"]');
      const adHocInput = r2Form.querySelector('[data-receiver-picker] input[name="confirmAdHocReceiver"]');
      if (idInput && idInput.value) {
        const selected = person(state, idInput.value);
        if (!selected || selected.name !== field.value.trim()) {
          idInput.value = '';
          const destInput = r2Form.querySelector('[data-dest-input]');
          if (destInput && selected && destInput.value === (selected.destination || '')) destInput.value = '';
        }
      }
      if (adHocInput) adHocInput.value = '';
      syncR2CostForm(r2Form, false, true);
      rememberOperationDraft(r2Form);
      return;
    }
    syncR2PaymentToggles(r2Form);
  }
  rememberOperationDraft(field.form);
  if (['query', 'operationQuery', 'commercialDate', 'teamFeeQuery', 'ux3Query'].includes(field.name)) {
    if (field.matches('[data-mask]')) maskDateOrTime(field);
    filter(field);
    return;
  }
  if (field.matches('[data-catalog-search]')) searchCatalog(field);
  const pricing = field.closest('[data-pricing]');
  if (pricing) refreshPricing(pricing);
  const draftPricing = field.closest('[data-draft-pricing]');
  if (field.matches('[data-parcel-amount], [data-parcel-percent]')) {
    const row = field.closest('[data-installment]');
    row.dataset.source = field.matches('[data-parcel-percent]') ? 'percent' : 'amount';
    row.dataset.intent = '';
  }
  if (field.matches('[data-mask]')) maskDateOrTime(field);
  if (field.matches('[data-mask="time"][aria-invalid]')) {
    field.removeAttribute('aria-invalid');
    field.closest('.field').querySelector('[data-time-error]').hidden = true;
  }
  if (field.matches('[data-override-field]') && ui.draft) {
    const idx = Number(field.dataset.index);
    const kind = field.dataset.overrideField;
    const show = ui.draft.shows[idx];
    if (show) {
      if (kind === 'title') show.customTitle = true;
      else if (kind === 'date') show.customDate = true;
      else if (kind === 'city' || kind === 'address') show.customLocation = true;
    }
  }
  if (field.closest('#new-form')) {
    syncDraft();
    if (field.matches('[data-common-field="title"], [data-common-field="date"], [data-common-field="city"], [data-override-field]')) {
      for (const sec of field.form.querySelectorAll('.show-editor[data-show-index]')) {
        const idx = Number(sec.dataset.showIndex);
        const s = ui.draft.shows[idx];
        const sub = sec.querySelector('.member-head small');
        if (s && sub) {
          const vn = state.venues.find(v => v.id === s.venueId)?.name || s.city || '';
          sub.textContent = [s.title || ui.draft.common?.title || 'Apresentação', isDate(s.date) ? formatDate(s.date) : 'Data a definir', vn].filter(Boolean).join(' · ');
        }
      }
      for (const card of field.form.querySelectorAll('.member-card[data-member-id]')) {
        const s = ui.draft.shows.find(item => item.id === card.dataset.memberId);
        const sub = card.querySelector('small');
        if (s && sub && !s.customTitle && !s.customDate && !s.customLocation) {
          sub.textContent = s.title || ui.draft.common?.title || 'Artista selecionado';
        }
      }
    }
  }
  if (pricing || draftPricing || field.matches('[data-pricing-value], [data-joint-total-input]') || field.name === 'total' || field.closest('[data-installment]')) {
    if (field.form?.dataset.form === 'agreement') refreshAgreementModal(field.form);
    refreshInstallments(field.form);
    if (field.closest('#new-form')) refreshDraftSummary(field.form);
  }
  if (field.name === 'destination' && field.form?.dataset.operation === 'payment' && field.form.querySelector('[data-divergent-dest]')) {
    if (field.form.elements.destinationChoice) field.form.elements.destinationChoice.value = 'other';
    const otherRadio = field.form.querySelector('input[name="destPick"][value="other"]');
    if (otherRadio) otherRadio.checked = true;
  }
  if (['splitNine', 'splitExternal', 'amount'].includes(field.name) && field.form?.querySelector('[data-receipt-split-preview]')) {
    const f = field.form;
    const out = f.querySelector('[data-receipt-split-preview]');
    const rawTotal = f.elements.amount ? cents(f.elements.amount.value) : Number(f.querySelector('[data-signal-amount]')?.dataset.signalAmount ?? 0);
    const pNine = cents(f.elements.splitNine?.value || '') ?? 0;
    const pExt = cents(f.elements.splitExternal?.value || '') ?? 0;
    const sumParts = BigInt(pNine) + BigInt(pExt);
    if (rawTotal > 0) {
      const diff = BigInt(rawTotal) - sumParts;
      out.textContent = diff === 0n
        ? 'Divisão completa: ' + money(pNine) + ' na Nine + ' + money(pExt) + ' na equipe externa.'
        : diff > 0n
          ? 'Soma das partes: ' + money(sumParts) + ' · Falta informar ' + money(diff)
          : 'Soma das partes excede em ' + money(-diff) + ' o valor recebido.';
    } else {
      out.textContent = '';
    }
  }
  if (field.matches('[data-schedule]')) refreshRadar(field);
});

app.addEventListener('focusout', event => {
  const field = event.target;
  if (field.matches('[data-numeric]') && field.closest('#new-form')) syncDraft();
  if (field.matches('[data-numeric]')) rememberOperationDraft(field.form);
  if (!field.matches('[data-mask="time"]')) return;
  finalizeTime(field);
  if (field.closest('#new-form')) syncDraft();
  if (['splitNine', 'splitExternal', 'amount'].includes(field.name) && field.form?.querySelector('[data-receipt-split-preview]')) {
    const f = field.form;
    const out = f.querySelector('[data-receipt-split-preview]');
    const rawTotal = f.elements.amount ? cents(f.elements.amount.value) : Number(f.querySelector('[data-signal-amount]')?.dataset.signalAmount ?? 0);
    const pNine = cents(f.elements.splitNine?.value || '') ?? 0;
    const pExt = cents(f.elements.splitExternal?.value || '') ?? 0;
    const sumParts = BigInt(pNine) + BigInt(pExt);
    if (rawTotal > 0) {
      const diff = BigInt(rawTotal) - sumParts;
      out.textContent = diff === 0n
        ? 'Divisão completa: ' + money(pNine) + ' na Nine + ' + money(pExt) + ' na equipe externa.'
        : diff > 0n
          ? 'Soma das partes: ' + money(sumParts) + ' · Falta informar ' + money(diff)
          : 'Soma das partes excede em ' + money(-diff) + ' o valor recebido.';
    } else {
      out.textContent = '';
    }
  }
  if (field.matches('[data-schedule]')) refreshRadar(field);
});

document.addEventListener('click', event => {
  if (event.target.closest('dialog')) return;
  for (const choices of app.querySelectorAll('[data-person-matches]:not([hidden])')) {
    const picker = choices.closest('[data-person-picker]');
    if (!picker.contains(event.target)) syncPersonPicker(picker);
  }
});

app.addEventListener('change', async event => {
  const field = event.target;
  rememberOperationDraft(field.form);
  if (field.matches('[data-import-source]')) {
    const dialog = field.closest('dialog');
    const found = currentShow();
    if (dialog && found) {
      const body = dialog.querySelector('.p-modalbody');
      if (body) {
        body.innerHTML = importTeamForm(state, found.show, ui.role, field.value);
        body.querySelector('[data-import-source]')?.focus();
      }
    }
    return;
  }
  const r2Form = field.closest('[data-r2-cost-form]');
  if (r2Form) {
    if (field.matches('[data-other-receiver]')) {
      const box = r2Form.querySelector('[data-other-box]');
      const destInput = r2Form.querySelector('[data-dest-input]');
      const destType = r2Form.querySelector('[data-dest-type]');
      if (box) box.hidden = !field.checked;
      if (field.checked) {
        r2Form.dataset.ownPix = destInput?.value || '';
        r2Form.dataset.ownPixType = destType?.value || 'pix';
        if (destInput) destInput.value = '';
        if (destType) destType.value = 'pix';
      } else {
        const idInput = r2Form.querySelector('[data-receiver-picker] input[name="receiverId"]');
        const adHocInput = r2Form.querySelector('[data-receiver-picker] input[name="confirmAdHocReceiver"]');
        const recInput = r2Form.querySelector('[data-recipient-input]');
        if (idInput) idInput.value = '';
        if (adHocInput) adHocInput.value = '';
        if (recInput) recInput.value = '';
        const pid = r2Form.elements.namedItem('personId')?.value || '';
        const prof = pid ? person(state, pid) : null;
        if (destInput) destInput.value = r2Form.dataset.ownPix ?? prof?.destination ?? '';
        if (destType) destType.value = r2Form.dataset.ownPixType || prof?.destinationType || 'pix';
      }
      syncR2CostForm(r2Form, false, false);
      return;
    }
    if (field.matches('[data-dest-type]')) {
      syncR2PaymentToggles(r2Form);
      return;
    }
  }
  if (field.name === 'destPick' && field.form?.dataset.operation === 'payment') {
    const form = field.form;
    if (form.elements.destinationChoice) form.elements.destinationChoice.value = field.value;
    if (field.value === 'recorded' || field.value === 'current') {
      if (form.elements.destination) form.elements.destination.value = field.dataset.choiceDest || '';
      if (form.elements.destinationType) form.elements.destinationType.value = field.dataset.choiceType || 'pix';
    } else if (field.value === 'other') {
      form.elements.destination?.focus();
    }
    return;
  }
  if (field.name === 'destinationType' && field.form?.dataset.operation === 'payment' && field.form.querySelector('[data-divergent-dest]')) {
    const form = field.form;
    const picked = form.querySelector('input[name="destPick"]:checked');
    if (picked && (picked.value === 'recorded' || picked.value === 'current') && picked.dataset.choiceDest && picked.dataset.choiceType !== field.value) {
      if (form.elements.destinationChoice) form.elements.destinationChoice.value = 'other';
      const otherRadio = form.querySelector('input[name="destPick"][value="other"]');
      if (otherRadio) otherRadio.checked = true;
    }
  }
  const syncOriginGuardLabel = (form) => {
    const guard = form?.querySelector('[data-origin-guard]');
    if (!guard) return;
    const priorBook = guard.dataset.priorBook || '';
    const priorHolder = guard.dataset.priorHolder || '';
    const priorShow = guard.dataset.priorShow || '';
    const nextBook = form.elements.book?.value || '';
    const nextHolder = form.elements.holder?.value || '';
    const nextShow = form.elements.originShow?.value || '';
    const mutatesKnown =
      (priorBook && nextBook !== priorBook) ||
      (priorHolder && nextHolder !== priorHolder) ||
      (priorShow && nextShow !== priorShow);
    const label = form.querySelector('[data-origin-reason-wrap] label');
    const reasonInput = form.elements.reason;
    if (label) label.textContent = mutatesKnown ? 'Motivo da alteração' : 'Observação (opcional)';
    if (reasonInput) reasonInput.placeholder = mutatesKnown ? 'Informe o motivo da alteração' : 'Opcional · fica no histórico';
  };
  if (field.matches('[data-dest-choice]')) {
    const form = field.form;
    const primary = field.dataset.primaryHolder || 'nine-organization';
    const splitBox = form.querySelector('[data-split-box]');
    const details = form.querySelector('[data-other-account-details]');
    if (field.value === 'nine') {
      if (form.elements.book) form.elements.book.value = 'internal';
      if (form.elements.holder) form.elements.holder.value = primary;
      if (form.elements.holderTeamId) form.elements.holderTeamId.value = NINE_TEAM_ID;
      if (splitBox) splitBox.hidden = true;
      if (details) {
        details.open = false;
        if (details.dataset.hideUnlessOther === '1') details.hidden = true;
      }
    } else if (field.value === 'external' || field.value.startsWith('ext:')) {
      if (form.elements.book) form.elements.book.value = 'external';
      if (form.elements.holder) form.elements.holder.value = '';
      if (form.elements.holderTeamId) {
        form.elements.holderTeamId.value = field.dataset.teamId || (field.value.startsWith('ext:') ? field.value.slice(4) : '');
      }
      if (splitBox) splitBox.hidden = true;
      if (details) {
        details.open = false;
        if (details.dataset.hideUnlessOther === '1') details.hidden = true;
      }
    } else if (field.value === 'unknown') {
      if (form.elements.book) form.elements.book.value = 'unknown';
      if (form.elements.holder) form.elements.holder.value = '';
      if (form.elements.holderTeamId) form.elements.holderTeamId.value = '';
      if (splitBox) splitBox.hidden = true;
      if (details) {
        details.open = false;
        if (details.dataset.hideUnlessOther === '1') details.hidden = true;
      }
    } else if (field.value === 'split') {
      if (splitBox) splitBox.hidden = false;
      if (details) {
        details.open = false;
        if (details.dataset.hideUnlessOther === '1') details.hidden = true;
      }
      (form.elements.splitNine || splitBox?.querySelector('input'))?.focus();
    } else if (field.value === 'other') {
      if (splitBox) splitBox.hidden = true;
      if (details) {
        details.hidden = false;
        details.open = true;
      }
    }
    syncOriginGuardLabel(form);
    return;
  }
  if (['book', 'holder', 'originShow'].includes(field.name)) {
    const form = field.form;
    if (form?.querySelector('[data-dest-group]')) {
      const b = form.elements.book?.value || '';
      const h = form.elements.holder?.value || '';
      const radios = [...form.querySelectorAll('[data-dest-choice]')];
      const primary = radios[0]?.dataset.primaryHolder || 'nine-organization';
      const targetVal =
        b === 'internal' && h === primary ? 'nine'
          : b === 'external' ? 'external'
            : b === 'unknown' ? 'unknown'
              : b ? 'other' : '';
      for (const r of radios) r.checked = r.value === targetVal;
      const splitBox = form.querySelector('[data-split-box]');
      if (splitBox) splitBox.hidden = true;
    }
    syncOriginGuardLabel(form);
  }
  if (field.name === 'existingId' && field.form?.dataset.operation === 'signal-review') {
    field.form.querySelector('[data-signal-origin]').hidden = Boolean(field.value);
  }
  if (field.name === 'priceMode' && field.closest('#new-form')) {
    syncDraft();
    render('[name="priceMode"]:checked');
    return;
  }
  if (field.name === 'priceMode' && field.form?.dataset.form === 'agreement') {
    refreshAgreementModal(field.form);
    refreshInstallments(field.form);
    return;
  }
  if (field.matches('[data-draft-mode], [data-package-mode]') && field.form?.dataset.form === 'agreement') {
    refreshAgreementModal(field.form);
    refreshInstallments(field.form);
    return;
  }
  if (field.matches('[data-pricing-replace]') && field.form?.dataset.form === 'agreement') {
    refreshAgreementModal(field.form);
    refreshInstallments(field.form);
    return;
  }
  if (field.matches('[data-modal-cond]') && field.form) {
    const box = field.form.querySelector('[data-modal-cond-fields="' + field.dataset.modalCond + '"]');
    if (box) box.hidden = !field.checked;
    return;
  }
  if (field.matches('[data-draft-mode], [data-package-mode]') && field.closest('#new-form')) {
    refreshDraftPricingVisibility(field.form);
    syncDraft();
    refreshInstallments(field.form);
    refreshDraftSummary(field.form);
    return;
  }
  if (field.matches('[data-condition-toggle]') && field.closest('#new-form') && ui.draft) {
    syncDraft();
    const idx = Number(field.dataset.index);
    const kind = field.dataset.conditionToggle;
    if (ui.draft.shows[idx]) {
      ui.draft.shows[idx].conditionFlags = { ...(ui.draft.shows[idx].conditionFlags ?? {}), [kind]: field.checked };
    }
    persistDraft();
    render('[name="' + CSS.escape(field.name) + '"]');
    return;
  }
  if (field.matches('[data-override-venue]') && field.closest('#new-form') && ui.draft) {
    const idx = Number(field.dataset.index);
    const show = ui.draft.shows[idx];
    if (show) {
      show.customLocation = true;
      reuseVenue(field);
    }
    syncDraft();
    refreshRadar(field);
    return;
  }
  if (field.id === 'role') {
    ui.role = field.value;
    ui.ctx = null;
    ui.draft = null;
    operationDrafts.clear();
    Object.assign(ui, commercialFilters, operationFilters, { agendaArtist: '', agendaStatus: '', agendaFiltersOpen: false, commercialFiltersOpen: false, ux3Query: '', noticeFilter: 'all', report: defaultReportUi() });
    const resolved = state.people ? resolveActor(state, ui.role) : null;
    if (resolved?.active) ui.ctx = resolved.ctx;
    try {
      localStorage.setItem(ROLE_KEY, ui.role);
      if (ui.ctx) localStorage.setItem(ROLE_KEY + '-ctx', ui.ctx);
      else localStorage.removeItem(ROLE_KEY + '-ctx');
    } catch { /* Sessão em memória */ }
    const roleLabel = ROLES[ui.role]?.label || resolved?.name || ui.role;
    go('#agenda', 'Perfil de teste: ' + roleLabel + '.');
  } else if (field.dataset.actionChange === 'switch-ctx') {
    const targetCtx = field.value;
    const resolved = state.people ? resolveActor(state, actorWithContext(ui.role, targetCtx)) : null;
    if (resolved?.active) {
      ui.ctx = resolved.ctx;
      ui.draft = null;
      operationDrafts.clear();
      Object.assign(ui, commercialFilters, operationFilters, { ux3Query: '', report: defaultReportUi() });
      try { localStorage.setItem(ROLE_KEY + '-ctx', ui.ctx); } catch {}
      go('#inicio', 'Ambiente alterado para ' + teamName(state, ui.ctx) + '.');
    }
  } else if (field.dataset.actionChange === 'report-toggle-ranking-share') {
    const actor = currentActor();
    const enabled = field.checked;
    try {
      await saveChange((next) => setCommercialRankingSharing(next, actor, enabled));
      update(enabled ? 'Ranking agregado compartilhado com vendedores (experimental).' : 'Ranking comercial voltou ao modo privado (ADMIN Nine).');
    } catch (error) {
      ui.flash = error.message;
      render();
    }
  } else if (field.matches('[data-report-filter]')) {
    const key = field.dataset.reportFilter;
    ui.report ??= defaultReportUi();
    ui.report[key] = field.value;
    ui.report.page = 0;
    if (key === 'viewMode') {
      Object.assign(ui.report, { tab: 'overview', chartKey: '', scope: 'full', artist: 'all', uf: 'all', city: 'all', venue: 'all', seller: 'all', q: '' });
    } else if (key === 'scope') {
      Object.assign(ui.report, { artist: 'all', uf: 'all', city: 'all', venue: 'all', seller: 'all', q: '' });
    } else if (key === 'uf') {
      ui.report.city = 'all';
      ui.report.venue = 'all';
    } else if (key === 'city') {
      ui.report.venue = 'all';
    }
    render('[data-report-filter="' + CSS.escape(key) + '"]');
  } else if (field.matches('[data-report-search]')) {
    ui.report ??= defaultReportUi();
    ui.report.q = field.value;
    ui.report.page = 0;
    render('[data-report-search]');
  } else if (field.dataset.actionChange === 'login-choice') {
    ui.loginChoice = field.value;
    render('#login-account');
  } else if (field.matches('[data-ux3-filter]')) {
    ui[field.name] = field.value;
    render('[name="' + CSS.escape(field.name) + '"]');
  } else if (field.matches('[data-initial-artist]') && field.closest('#new-form') && ui.draft) {
    syncDraft();
    const chosen = field.value;
    if (chosen) {
      ui.draft.shows[0].artist = chosen;
      if (!ui.draft.shows[0].specialConditions?.rider) {
        ui.draft.shows[0].specialConditions = { ...(ui.draft.shows[0].specialConditions ?? {}), ...defaultArtistConditions(chosen) };
      }
      persistDraft();
      render('[data-action="open-add-artist"]');
    }
  } else if (field.name?.endsWith('-artist') && field.closest('#new-form')) {
    syncDraft();
    refreshRadar(field);
  } else if (field.matches('[data-filter]:not([type=search])')) {
    filter(field);
  } else if (field.name === 'owner' && field.closest('#new-form')) {
    syncDraft();
    const nextOwner = field.value;
    ui.draft.owner = nextOwner;
    if (!clientsFor(state, nextOwner).some(c => c.id === ui.draft.clientId)) {
      ui.draft.clientId = '';
      applyDraftContact(field.form, null);
    }
    persistDraft();
    render('[name="owner"]');
  } else if ((field.name === 'commercialOrigin' || field.name === 'originTeamId') && field.closest('#new-form')) {
    syncDraft();
    if (ui.draft.commercialOrigin === 'external_team' && !ui.draft.originTeamId) {
      const firstExt = (state.teams ?? []).find(t => t.id !== 'team-nine' && t.participating !== false);
      if (firstExt) ui.draft.originTeamId = firstExt.id;
    }
    persistDraft();
    render('[name="' + field.name + '"]');
  } else if (field.matches('[data-client]')) {
    showClientContact(field);
    syncDraft();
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

async function downloadDraft(deal, show, valid) {
  const name = 'rascunho-p01-' + show.id + '.txt';
  const client = state.clients.find(item => item.id === deal.clientId);
  const venue = state.venues.find(item => item.id === show.venueId);
  const amount = commercialValue(show);
  const body = [
    'NINE SHOWS P01-R4.3 — RASCUNHO SINTÉTICO SEM ASSINATURA',
    'Amostra de laboratório, sem efeito jurídico.',
    'Evento: ' + show.title,
    'Artista: ' + show.artist,
    'Apresentação: ' + scheduleText(show),
    venue ? 'Local: ' + venue.name : '',
    show.city ? 'Cidade: ' + show.city : '',
    show.address ? 'Endereço: ' + show.address : '',
    client ? 'Contratante: ' + client.name : '',
    amount != null ? 'Valor desta apresentação: ' + money(amount) : '',
    deal.total != null ? 'Valor global do pacote: ' + money(deal.total) : '',
    show.composition?.fee != null ? 'Cachê informado: ' + money(show.composition.fee) : '',
    show.composition?.logistics != null ? 'Logística informada: ' + money(show.composition.logistics) : '',
    deal.terms ? 'Condições negociadas: ' + deal.terms : '',
    show.riderOriginal?.name ? 'Rider do artista: ' + show.riderOriginal.name : '',
    ...(show.riderChanges??[]).map(c=>'Adaptação do rider: '+(c.note||'')+' '+(c.file?.name||'')),
    ...Object.entries(SPECIAL_FIELDS).filter(([key]) => show.specialConditions?.[key])
      .map(([key,label]) => { const val = show.specialConditions[key]; return 'Condição de '+show.artist+' · '+label+': '+(isDate(val) ? formatDate(val) : val); }),
    ...(deal.installments ?? []).map(item => 'Parcela acordada: ' + paymentText(item)),
    ...Object.entries(SPECIAL_FIELDS).flatMap(([key, label]) => {
      const value = deal.specialConditions?.[key];
      return value ? [(deal.shows.length > 1 ? 'Condição do acordo (alcance conforme termos) · ' : 'Condição do Show · ') +
        label + ': ' + (isDate(value) ? formatDate(value) : value)] : [];
    }),
  ].filter(Boolean).join('\n');
  const actor = currentActor();
  if (!canEditSharedAgreement(actor, deal, state)) return;
  await saveChange(next => attachDraft(findShow(next, show.id).deal, actor, name, client, next), { valid });
  const url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  update('Rascunho sintético baixado.', '#confirmation h2', true);
}

function useSampleContract(form) {
  const error = form.querySelector('.form-error');
  error.hidden = true;
  try {
    const file = new File([CONTRACT_TEXT], CONTRACT_SAMPLE, { type: 'text/plain' });
    assignFiles(form.elements.file, [file]);
    form.elements.signed.checked = true;
    form.querySelector('[data-file-name]').textContent = 'Arquivo de teste anexado.';
  } catch {
    error.textContent = 'O navegador não conseguiu anexar a amostra. Selecione um arquivo sintético.';
    error.hidden = false;
  }
}

function openEvidence(type, trigger = null) {
  const found = currentShow();
  const actor = currentActor();
  if (!found || !canManageAgreement(actor, found.deal, state)) return;
  const { deal, show } = found;
  const writable = deal.shows.filter(item => canEditShowLocal(actor, deal, item, state));
  if (!writable.includes(show)) return;
  const historical = show.phase === 'expired';
  const activeShows = historical ? [show] : writable.filter(item => item.phase === 'active');
  const allowSignal = activeShows.some(item => !item.confirmedWith);
  if ((type === 'signal' && !allowSignal) || !activeShows.length) return;
  const anchor = trigger || app.querySelector('#confirmation [data-panel="' + type + '"]') || app.querySelector('#confirmation h2');
  const dialog = openOverlay(anchor, 'r4-editor section-editor h-modal', 'evidence-modal-title', evidenceDialog(deal, show, type, uid(), writable));
  dialog.dataset.returnTo = '#confirmation [data-panel="' + type + '"]';
  dialog.querySelector('input:not([type="hidden"]), textarea')?.focus({ preventScroll: true });
}

function openReuseSignal(signalId, trigger) {
  const found = currentShow();
  const actor = currentActor();
  if (!found || !canManageAgreement(actor, found.deal, state)) return;
  const { deal, show } = found;
  const signal = deal.evidence.find(e => e.id === signalId);
  const writable = deal.shows.filter(item => canEditShowLocal(actor, deal, item, state));
  if (!signal || !writable.includes(show) || !signalScope(deal, signal).every(id => writable.some(item => item.id === id))) return;
  const dialog = openOverlay(trigger, 'r4-editor section-editor h-modal', 'reuse-signal-title', reuseSignalDialog(deal, show, signal, uid(), writable));
  dialog.dataset.returnTo = '#confirmation h2';
  dialog.querySelector('input:not([type="hidden"]), button[type="submit"]')?.focus({ preventScroll: true });
}

function openCommercialEditor(button) {
  if (!button) return;
  const section = button.dataset.section;
  const found = currentShow();
  if (!found) return;
  const { deal, show } = found;
  const actor = currentActor();
  const shared = canEditSharedAgreement(actor, deal, state);
  const localQuote = !shared && canManageAgreement(actor, deal, state) && deal.priceMode === 'individual' && deal.explicitTotal == null;
  const localPrice = (section === 'agreement' || section === 'partial' && button.dataset.target === 'show') && localQuote;
  const agreementSections = new Set(['agreement', 'installments', 'partial', 'pacts', 'deal-conditions', 'client']);
  if (!canEditShowLocal(actor, deal, show, state) || (agreementSections.has(section) && !shared && !localPrice)) return;
  if (section === 'agreement') {
    const viewDeal = localQuote ? { shows: [show] } : deal;
    const dialog = openOverlay(button, 'r4-editor section-editor h-modal', 'r4-editor-heading', agreementDialog(viewDeal, show, { localOnly: localQuote }));
    dialog.dataset.returnTo = '#edit-agreement';
    const form = dialog.querySelector('form');
    refreshAgreementModal(form);
    refreshInstallments(form);
    form.querySelector('input:not([type=hidden]),select,textarea')?.focus({ preventScroll: true });
    return;
  }
  if (section === 'installments') {
    const dialog = openOverlay(button, 'r4-editor section-editor h-modal', 'installments-modal-title', installmentsDialog(deal, show));
    dialog.dataset.returnTo = '#edit-installments';
    const form = dialog.querySelector('form');
    form.querySelector('[data-joint-price]')?.addEventListener('toggle', () => refreshInstallments(form));
    refreshInstallments(form);
    form.querySelector('input:not([type=hidden]),button[data-action="add-installment"]')?.focus({ preventScroll: true });
    return;
  }
  if (section === 'partial') {
    const target = button.dataset.target || (deal.shows.length > 1 ? 'package' : 'show');
    const dialog = openOverlay(button, 'r4-editor section-editor h-modal', 'partial-title', partialCompositionDialog(deal, show, target));
    dialog.dataset.returnTo = '#edit-partial';
    dialog.querySelector('input:not([type=hidden])')?.focus({ preventScroll: true });
    return;
  }
  if (section === 'pacts') {
    const dialog = openOverlay(button, 'r4-editor section-editor h-modal', 'pacts-title', pactedValuesDialog(deal));
    dialog.dataset.returnTo = '#edit-pacts';
    dialog.querySelector('input:not([type=hidden])')?.focus({ preventScroll: true });
    return;
  }
  if (section === 'conditions' || section === 'deal-conditions') {
    const dialog = openOverlay(button, 'r4-editor section-editor h-modal', 'conditions-title', conditionsModalDialog(deal, show, section));
    dialog.dataset.returnTo = '#' + button.id;
    dialog.querySelector('input:not([type=hidden]),select,textarea')?.focus({ preventScroll: true });
    return;
  }
  const original = app.querySelector('form[data-form="' + section + '"]');
  if (!original) return;
  const saved = original.cloneNode(true);
  const marker = document.createComment('editor');
  original.before(marker);
  const dialog = openOverlay(button, 'r4-editor section-editor', 'r4-editor-heading',
    '<div class="edit-top"><div class="row"><div><p class="eyebrow">Editar seção</p><h2 id="r4-editor-heading"></h2></div><button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Cancelar">' + icon('close') + '</button></div></div><div class="edit-body"></div>');
  dialog.querySelector('h2').textContent = button.getAttribute('aria-label');
  dialog.dataset.returnTo = '#' + button.id;
  dialog.querySelector('.edit-body').append(original);
  original.hidden = false;
  if (section === 'schedule') {
    const time = original.querySelector('[data-schedule]');
    if (time) refreshRadar(time);
  }
  dialog.addEventListener('close', () => marker.replaceWith(saved), { once: true });
  original.querySelector('input:not([type=hidden]),select,textarea')?.focus({ preventScroll: true });
}

async function contextAction(action, button, found) {
  const { deal, show } = found;
  if (action === 'r4-edit') { openCommercialEditor(button); return; }
  if (action === 'open-joint-installments') {
    const form = button.closest('form[data-form="agreement"]');
    const jointBox = form?.querySelector('[data-joint-installments]');
    if (jointBox) {
      jointBox.open = true;
      refreshAgreementModal(form);
      refreshInstallments(form);
      jointBox.scrollIntoView({ block: 'nearest' });
      (jointBox.querySelector('[data-installment] input') || jointBox.querySelector('[data-action="add-installment"]'))?.focus({ preventScroll: true });
    }
    return;
  }
  if (action === 'continue-joint-agreement') {
    const form = button.closest('form');
    const draftInstallments = form ? installmentInputs(form) : [];
    const currentDialog = button.closest('dialog');
    const openJointAgreement = () => {
      const trigger = app.querySelector('#edit-installments') || app.querySelector('#edit-agreement');
      const nextFound = currentShow();
      if (!trigger || !nextFound) return;
      const dialog = openOverlay(trigger, 'r4-editor section-editor h-modal', 'r4-editor-heading',
        agreementDialog(nextFound.deal, nextFound.show, { draftInstallments, openJoint: true }));
      dialog.dataset.returnTo = '#edit-installments';
      const nextForm = dialog.querySelector('form');
      refreshAgreementModal(nextForm);
      refreshInstallments(nextForm);
      nextForm.querySelector('input:not([type=hidden]),select,textarea')?.focus({ preventScroll: true });
    };
    if (currentDialog) {
      currentDialog.addEventListener('close', openJointAgreement, { once: true });
      currentDialog.close();
    } else {
      openJointAgreement();
    }
    return;
  }
  if (action === 'reuse-signal') { openReuseSignal(button.dataset.signalId, button); return; }
  if (action === 'view-detail-rider') {
    const isDeal = button.dataset.target === 'deal-conditions' || deal.shows.length === 1;
    const conds = (isDeal ? deal.specialConditions : show.specialConditions) ?? {};
    const label = isDeal && deal.shows.length > 1 ? deal.shows.map(s => s.artist).join(' · ') : show.artist;
    openOverlay(button, 'catalog-modal r5-modal', 'view-rider-title', viewRiderDialog({ artist: label, specialConditions: conds, camarimRider: show.camarimRider, camarimRiderOriginal: show.camarimRiderOriginal }, state, button.dataset.kind || 'technical'));
    return;
  }
  if (action === 'jump-confirm') {
    const title = app.querySelector('#confirmation h2');
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start' });
  }
  const valid = () => button.isConnected && route().id === show.id;
  if (action === 'draft-contract') await downloadDraft(deal, show, valid);
  if (action === 'evidence-panel') openEvidence(button.dataset.panel, button);
  if (action === 'jump-agreement') {
    openCommercialEditor(app.querySelector('#edit-agreement'));
  }
  if (action === 'jump-client') {
    openCommercialEditor(app.querySelector('#edit-client'));
  }
  if (action === 'close-client') {
    const dialog = button.closest('dialog');
    if (dialog) { requestCloseOverlay(dialog); return; }
    button.closest('form').hidden = true;
    app.querySelector('#edit-client')?.focus();
  }
  if (action === 'jump-location') {
    const dialog = button.closest('dialog');
    if (dialog) dialog.close();
    app.querySelector('#location-heading')?.focus();
  }
  if (action === 'jump-schedule') {
    openCommercialEditor(app.querySelector('#edit-schedule'));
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
  if (event.key === ' ' && event.target.matches('a[data-action="quick-summary"]')) {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (!event.target.matches('[data-action="day"]')) return;
  const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  if (!Object.hasOwn(days, event.key)) return;
  event.preventDefault();
  ui.flash = '';
  ui.day = addDays(event.target.dataset.date, days[event.key]);
  ui.month = ui.day.slice(0, 7);
  render('[data-date="' + ui.day + '"]');
});

function toggleRowMenu(button) {
  const menu = document.getElementById(button.getAttribute('aria-controls'));
  if (!menu) return;
  if (menu.matches(':popover-open')) {
    menu.hidePopover();
    return;
  }
  menu.showPopover();
  const anchor = button.getBoundingClientRect();
  const box = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(anchor.right - box.width, innerWidth - box.width - 8)) + 'px';
  menu.style.top = (anchor.bottom + box.height + 8 <= innerHeight ?
    anchor.bottom + 4 : Math.max(8, anchor.top - box.height - 4)) + 'px';
  button.setAttribute('aria-expanded', 'true');
  menu.addEventListener('beforetoggle', () => button.setAttribute('aria-expanded', 'false'), { once: true });
  menu.querySelector('[role="menuitem"]')?.focus();
}

function operationMarkup(title, body, back, r2 = false) {
  if (r2) {
    return `<div class="p-modalhead"><h2 id="operation-title" tabindex="-1">${esc(title)}</h2>
      <button type="button" class="ghost small" aria-label="Fechar" data-action="close-overlay">×</button>
      </div><div class="p-modalbody">${body}</div>`;
  }
  return `<header class="modal-heading"><h2 id="operation-title" tabindex="-1">${esc(title)}</h2>
    <button type="button" class="button quiet modal-close" aria-label="Fechar" data-action="close-overlay">${icon('close')}</button>
    </header><div class="r2-modal-body">${back ? `<button type="button" class="button quiet" data-action="operation-pane"
      data-command="payments-history" data-id="${esc(back)}">Voltar ao histórico</button>` : ''}
    ${body}</div>`;
}

function showOperation(trigger, selection = trigger.dataset) {
  if (selection.command === 'p03-attribute-menu') {
    openEconomicDialog(trigger, { command: 'attribute', id: route().id, item: selection.id });
    return;
  }
  const [title, body] = operationDialog(state, currentShow(), currentActor(), route().area, selection.command, selection.id, selection.item) ?? [];
  if (!title) return;
  const menu = trigger.closest('[popover]');
  const anchor = menu ? menu.parentElement.querySelector('[data-action="row-menu"]') : trigger;
  if (menu?.matches(':popover-open')) menu.hidePopover();
  const isR2 = r2ModalCommands.has(selection.command);
  const dialog = openOverlay(
    anchor,
    isR2 ? 'r1-modal p-dialog r2-operation-modal' : 'catalog-modal r2-operation-modal',
    'operation-title',
    operationMarkup(title, body, '', isR2),
  );
  trackOverlay(dialog, anchor, button => showOperation(button, selection));
  hydrateOperation(dialog);
  if (isR2) {
    (dialog.querySelector('input:not([type="hidden"]):not([type="checkbox"]), select, textarea') || dialog.querySelector('h2'))?.focus();
  } else {
    dialog.querySelector('h2').focus();
  }
}

function openEconomicDialog(trigger, selection = trigger.dataset) {
  const { command, id, item } = selection;
  if (command === 'open-show-finance') {
    const menu = trigger.closest('[popover]');
    if (menu?.matches(':popover-open')) menu.hidePopover();
    go('#financeiro/' + id);
    return;
  }
  const actor = currentActor();
  const [title,body] = economicDialog(state, actor, command, id, item);
  if (!title) return;
  const parent = trigger.closest('dialog');
  const anchor = parent ? (pendingOverlay?.trigger || trigger) :
    trigger.closest('[popover]')?.parentElement.querySelector('[data-action="row-menu"]') ?? trigger;
  if (parent) parent.close();
  const menu = trigger.closest('[popover]');
  if (menu?.matches(':popover-open')) menu.hidePopover();
  const compact = command==='rate';
  const markup = compact ? '<div class="row"><h2 id="economic-title" tabindex="-1">'+esc(title)+'</h2><button class="ghost small" aria-label="Fechar" data-action="close-overlay">×</button></div>'+body :
    operationMarkup(title,body).replace('id="operation-title"','id="economic-title"');
  const dialog = openOverlay(anchor,compact?'r1-modal':'catalog-modal r2-operation-modal','economic-title',markup);
  if(compact) {
    const foot=dialog.querySelector('form .actions');foot.className='modalfoot';
    foot.insertAdjacentHTML('afterbegin','<button type="button" data-action="close-overlay">Cancelar</button>');
  }
  trackOverlay(dialog,anchor,button => openEconomicDialog(button,selection));
  hydrateOperation(dialog);
  const recipient = dialog.querySelector('[data-economic-recipient-name]');
  if (recipient) {
    const selectRecipient = recipient.closest('form').elements.receiverId;
    selectRecipient.addEventListener('change', () => {
      recipient.hidden = Boolean(selectRecipient.value);
    });
  }
  if (command === 'destination') {
    const form=dialog.querySelector('form'), picker=form.elements.personId;
    picker.addEventListener('change',() => {
      const selected=person(state,picker.value);
      form.elements.destination.value=selected?.destination ?? '';
      form.elements.destinationType.value=selected?.destinationType || 'pix';
    });
  }
  const out = dialog.querySelector('[data-terms-preview]');
  if (out) {
    const preview = () => { out.textContent = previewTerms(state, currentActor(), out.closest('form')); };
    dialog.addEventListener('input',preview);
    preview();
  }
  const rateOut = dialog.querySelector('[data-rate-preview]');
  if (rateOut) {
    const pctInput = dialog.querySelector('input[name="percent"]');
    const updateRatePreview = () => {
      const baseRaw = pctInput?.dataset.rateBase;
      const val = (pctInput?.value || '').trim();
      if (!val) { rateOut.textContent = 'Percentual a definir.'; return; }
      try {
        const units = percentUnits(val);
        if (units == null || units > 1000000) { rateOut.textContent = 'Informe um percentual entre 0% e 100%.'; return; }
        if (baseRaw === '' || baseRaw == null) { rateOut.textContent = 'Base de cachê ainda não discriminada.'; return; }
        const calc = (BigInt(baseRaw) * BigInt(units) + 500000n) / 1000000n;
        rateOut.textContent = 'Valor calculado: ' + money(calc) + ' (' + percentText(units) + '% sobre ' + money(baseRaw) + ')';
      } catch (err) {
        rateOut.textContent = err.message;
      }
    };
    pctInput?.addEventListener('input', updateRatePreview);
    updateRatePreview();
  }
  const teamFeeOut = dialog.querySelector('[data-team-fee-preview]');
  if (teamFeeOut) {
    const tfForm = teamFeeOut.closest('form');
    const meta = dialog.querySelector('[data-team-fee-meta]');
    const modeSel = tfForm?.elements?.mode;
    const amtInput = tfForm?.elements?.amount;
    const pctInput = tfForm?.elements?.percent;
    const fixedWrap = dialog.querySelector('[data-team-fee-field="fixed"]');
    const pctWrap = dialog.querySelector('[data-team-fee-field="percent"]');
    const baseRaw = meta?.dataset.baseCents ?? '';
    const confirmedCents = BigInt(meta?.dataset.confirmedCents || '0');
    const declaredCents = BigInt(meta?.dataset.declaredCents || '0');
    const extClosed = meta?.dataset.extClosed === '1';
    const updateTeamFeePreview = () => {
      const mode = modeSel?.value || 'exempt';
      if (fixedWrap) fixedWrap.hidden = mode !== 'fixed';
      if (pctWrap) pctWrap.hidden = mode !== 'percent';
      let due = null;
      let msg = '';
      if (mode === 'exempt') {
        due = 0n;
        msg = 'Condição: Isento (R$ 0,00 · sem cobrança).';
      } else if (mode === 'fixed') {
        try {
          const val = cents(amtInput?.value || '');
          if (val != null && val > 0) {
            due = BigInt(val);
            msg = 'Taxa prevista: ' + money(due) + ' (valor fixo por Show).';
          } else {
            msg = 'Informe um valor fixo positivo.';
          }
        } catch (err) {
          msg = err.message;
        }
      } else if (mode === 'percent') {
        try {
          const u = percentUnits(pctInput?.value || '');
          if (u == null || !(u > 0) || u > 1000000) {
            msg = 'Informe um percentual acima de 0% até 100%.';
          } else if (baseRaw === '') {
            msg = percentText(u) + '% sobre cachê original (base ainda não definida — será apurada quando o cachê for informado).';
          } else {
            due = (BigInt(baseRaw) * BigInt(u) + 500000n) / 1000000n;
            msg = 'Taxa prevista: ' + money(due) + ' (' + percentText(u) + '% sobre cachê original de ' + money(baseRaw) + ').';
          }
        } catch (err) {
          msg = err.message;
        }
      }
      if (due != null && confirmedCents > due) {
        const diff = confirmedCents - due;
        msg += ' Atenção: já há ' + money(confirmedCents) + ' confirmados — será sinalizado excedente/diferença de ' + money(diff) + ' para conferência (não ocultará fatos pagos).';
      } else if (due === 0n && declaredCents > 0n) {
        msg += ' Atenção: já há ' + money(declaredCents) + ' informados pela equipe — o histórico e a diferença permanecerão visíveis para conferência.';
      }
      if (extClosed) {
        msg += ' Show já fechado na equipe externa: o snapshot histórico será preservado com registro de revisão.';
      }
      teamFeeOut.textContent = msg;
    };
    modeSel?.addEventListener('change', updateTeamFeePreview);
    amtInput?.addEventListener('input', updateTeamFeePreview);
    pctInput?.addEventListener('input', updateTeamFeePreview);
    updateTeamFeePreview();
  }
  const splitOut = dialog.querySelector('[data-split-preview]');
  if (splitOut) {
    const targetRaw = splitOut.dataset.splitTarget;
    const updateSplitPreview = () => {
      const inputs = [...dialog.querySelectorAll('input[name^="value-"]')];
      let total = 0n;
      for (const inp of inputs) {
        const v = cents(inp.value);
        if (v != null && v > 0) total += BigInt(v);
      }
      if (!targetRaw) {
        splitOut.textContent = 'Soma informada: ' + money(total);
        return;
      }
      const target = BigInt(targetRaw);
      const diff = target - total;
      if (diff === 0n) {
        splitOut.textContent = 'Soma informada: ' + money(total) + ' · Distribuição completa.';
      } else if (diff > 0n) {
        splitOut.textContent = 'Soma informada: ' + money(total) + ' · Saldo a distribuir: ' + money(diff);
      } else {
        splitOut.textContent = 'Soma informada: ' + money(total) + ' · Excede em ' + money(-diff) + ' o total disponível.';
      }
    };
    dialog.addEventListener('input', updateSplitPreview);
    updateSplitPreview();
  }
  dialog.querySelector('h2').focus();
}

function replaceOperationPane(trigger) {
  const dialog = trigger.closest('dialog');
  const { command, id, item } = trigger.dataset;
  const [title, body] = operationDialog(state, currentShow(), currentActor(), route().area, command, id, item) ?? [];
  if (!title || !dialog) return;
  dialog.innerHTML = operationMarkup(title, body, command === 'payments-history' ? '' : id);
  hydrateOperation(dialog);
  dialog.querySelector('h2').focus();
}

async function copyDestination(button) {
  const group = button.closest('[data-copy-group]') ?? button.closest('.r2-destination');
  const key = group?.querySelector('.r2-key');
  const feedback = group?.querySelector('[data-copy-feedback]');
  const value = key?.textContent?.trim() || '';
  if (!key || !feedback || !value) return;
  feedback.textContent = '';
  try {
    await navigator.clipboard.writeText(value);
    feedback.textContent = 'Copiado.';
  } catch {
    key.focus();
    const range = document.createRange();
    range.selectNodeContents(key);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    feedback.textContent = 'Texto selecionado. Use o comando Copiar do navegador.';
  }
  feedback.hidden = false;
}

async function markDirect(button, payment) {
  const { area, id } = route();
  const role = ui.role;
  const actor = currentActor();
  if (area !== 'financeiro' || button.disabled) return;
  const { id: item, quote, request } = button.dataset;
  const day = localToday();
  const context = button.closest('[data-entry], .r2-installment');
  const scroll = window.scrollY;
  ui.flash = '';
  app.querySelector('.flash')?.remove();
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    const input = { entryId: item, installmentId: item, quote, requestId: request, date: day };
    const identified = !payment && context?.querySelector('[data-intake-holder]:checked');
    if (identified) Object.assign(input,{holder:identified.dataset.intakeHolder,book:'internal'});
    await saveChange(next => button.dataset.action === 'p03-paid' ? payAgreed(next,id,actor,{...input,line:item,direct:true}) : payment ? markPaid(next, id, actor, input) : markReceived(next, id, actor, input),
      { valid: () => button.isConnected && route().id === id && route().area === area && ui.role === role });
    update(payment ? 'Pagamento registrado.' : 'Recebimento registrado.');
    window.scrollTo(0, scroll);
    const key = payment ? 'data-entry' : 'data-context-id';
    const row = app.querySelector('[' + key + '="' + CSS.escape(item) + '"]');
    const heading = row?.querySelector('h3, strong');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  } catch (error) {
    if (!context?.isConnected) return;
    let notice = context.querySelector('[data-direct-error]');
    if (!notice) {
      notice = document.createElement('p');
      notice.className = 'notice';
      notice.dataset.directError = '';
      notice.setAttribute('role', 'alert');
      context.append(notice);
    }
    notice.textContent = error.message;
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

app.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.matches('[data-r2-picker] [data-person-query], [data-receiver-picker] [data-receiver-query]')) {
    event.preventDefault();
    return;
  }
  const menu = event.target.closest('.r2-menu');
  const picker = event.target.closest('[data-person-picker], [data-receiver-picker]');
  const list = menu || picker?.querySelector('[data-person-matches]:not([hidden]), [data-receiver-matches]:not([hidden])');
  if (!list) return;
  if (picker && event.key === 'Tab') {
    requestAnimationFrame(() => {
      if (picker.isConnected && !picker.contains(document.activeElement)) {
        const r2Form = picker.closest('[data-r2-cost-form]');
        if (r2Form) syncR2CostForm(r2Form, false, false);
        else syncPersonPicker(picker);
      }
    });
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    if (menu) {
      menu.hidePopover();
      menu.parentElement.querySelector('[data-action="row-menu"]').focus();
    } else {
      const r2Form = picker.closest('[data-r2-cost-form]');
      if (r2Form) syncR2CostForm(r2Form, false, false);
      else syncPersonPicker(picker);
      picker.querySelector('[data-person-query], [data-receiver-query]')?.focus();
    }
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const controls = [...list.querySelectorAll('button')];
  if (!controls.length) return;
  if (!menu && ['Home', 'End'].includes(event.key) && event.target.matches('input')) return;
  event.preventDefault();
  const current = controls.indexOf(document.activeElement);
  const offset = event.key === 'ArrowUp' ? -1 : 1;
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1 :
    (current < 0 ? (offset < 0 ? controls.length - 1 : 0) : (current + offset + controls.length) % controls.length);
  controls[index].focus();
});

app.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action } = button.dataset;
  if (action === 'clear-commercial') {
    const group = ui.commercialGroup;
    Object.assign(ui,commercialFilters,{commercialGroup:group});
    render('[name="query"]');
  } else if (action === 'r1-link') {
    if (button.dataset.hash.startsWith('#financeiro/') && button.dataset.hash !== '#financeiro/taxas') ui.financeTab='receipts';
    if (button.dataset.hash === '#financeiro') ui.financeIndexTab = 'fechamentos';
    if (button.dataset.hash === '#financeiro/taxas') ui.financeIndexTab = 'taxas';
    go(button.dataset.hash);
  } else if (action === 'finance-index-tab') {
    ui.financeIndexTab = button.dataset.tab === 'taxas' ? 'taxas' : 'fechamentos';
    ui.flash = '';
    if (route().id === 'taxas' && ui.financeIndexTab === 'fechamentos') {
      history.replaceState(null, '', '#financeiro');
    }
    render('[data-action="finance-index-tab"][data-tab="' + ui.financeIndexTab + '"]');
  } else if (action === 'ux3-dialog') {
    openUx3Dialog(button, state, currentActor(), ui, saveChange, update);
  } else if (action === 'ux3-toggle-pass') {
    const pass = app.querySelector('#demoPass');
    if (pass) pass.type = pass.type === 'password' ? 'text' : 'password';
  } else if (action === 'ux3-enter') {
    const selectedId = app.querySelector('#login-account')?.value || button.dataset.id;
    const resolved = state.people ? resolveActor(state, selectedId) : null;
    if (!resolved?.active) {
      ui.flash = 'Este cadastro não possui acesso ativo no sistema.';
      render();
      return;
    }
    ui.role = resolved.id;
    ui.ctx = resolved.ctx;
    ui.loginChoice = resolved.id;
    ui.draft = null;
    operationDrafts.clear();
    Object.assign(ui, commercialFilters, operationFilters, { ux3Query: '', noticeFilter: 'all', noticeSector: 'all', noticeKind: 'all', report: defaultReportUi() });
    try {
      localStorage.setItem(ROLE_KEY, ui.role);
      if (ui.ctx) localStorage.setItem(ROLE_KEY + '-ctx', ui.ctx);
    } catch {}
    go('#inicio', 'Bem-vindo, ' + resolved.name + '.');
  } else if (action === 'ux3-switch-ctx') {
    const targetCtx = button.dataset.id;
    const resolved = state.people ? resolveActor(state, actorWithContext(ui.role, targetCtx)) : null;
    if (resolved?.active) {
      ui.ctx = resolved.ctx;
      ui.draft = null;
      operationDrafts.clear();
      Object.assign(ui, commercialFilters, operationFilters, { ux3Query: '', report: defaultReportUi() });
      try { localStorage.setItem(ROLE_KEY + '-ctx', ui.ctx); } catch {}
      go('#inicio', 'Ambiente alterado para ' + teamName(state, ui.ctx) + '.');
    }
  } else if (action === 'report-tab') {
    ui.report ??= defaultReportUi();
    ui.report.tab = button.dataset.tab || 'overview';
    ui.report.chartKey = '';
    ui.report.page = 0;
    render('[data-action="report-tab"][data-tab="' + CSS.escape(ui.report.tab) + '"]');
  } else if (action === 'report-select-metric') {
    ui.report ??= defaultReportUi();
    ui.report.chartKey = button.dataset.key || '';
    ui.report.page = 0;
    render('[data-action="report-select-metric"][data-key="' + CSS.escape(ui.report.chartKey) + '"]');
  } else if (action === 'report-set') {
    ui.report ??= defaultReportUi();
    ui.report[button.dataset.key] = button.dataset.value;
    ui.report.page = 0;
    render('[data-action="report-set"][data-key="' + CSS.escape(button.dataset.key) + '"][data-value="' + CSS.escape(button.dataset.value) + '"]');
  } else if (action === 'report-toggle-extra') {
    ui.report ??= defaultReportUi();
    ui.report.extra = !ui.report.extra;
    render('[data-action="report-toggle-extra"]');
  } else if (action === 'report-clear-extra') {
    ui.report ??= defaultReportUi();
    Object.assign(ui.report, { uf: 'all', city: 'all', venue: 'all', seller: 'all', q: '', page: 0 });
    render('[data-action="report-toggle-extra"]');
  } else if (action === 'report-apply-custom') {
    ui.report ??= defaultReportUi();
    const fromVal = app.querySelector('input[name="reportFrom"]')?.value || '';
    const toVal = app.querySelector('input[name="reportTo"]')?.value || '';
    const msg = app.querySelector('[data-report-date-msg]');
    if (!isDate(fromVal) || !isDate(toVal) || fromVal > toVal) {
      if (msg) msg.textContent = 'Confira as datas informadas (início até fim).';
      return;
    }
    ui.report.from = fromVal;
    ui.report.to = toVal;
    ui.report.page = 0;
    render('[data-action="report-apply-custom"]');
  } else if (action === 'report-page') {
    ui.report ??= defaultReportUi();
    ui.report.page = Math.max(0, Number(button.dataset.page || 0));
    render('[data-reports-root]');
  } else if (action === 'report-open-source') {
    const src = getReportSource(button.dataset.source);
    if (src) {
      openReportSourceModal(button, src, state, currentActor(), ui, (targetHash) => go(targetHash));
    }
  } else if (action === 'report-export-table') {
    exportActiveReportTableCsv();
  } else if (action === 'ux3-team-tab') {
    ui.teamTab = button.dataset.tab;
    render('[data-action="ux3-team-tab"][data-tab="' + ui.teamTab + '"]');
  } else if (action === 'ux3-open-notice') {
    const actor = currentActor();
    ui.readNotices[readNoticeKey(actor, button.dataset.id)] = true;
    const targetHash = button.dataset.hash || '#inicio';
    if (targetHash === '#financeiro/taxas') ui.financeIndexTab = 'taxas';
    go(targetHash);
  } else if (action === 'ux3-read-one') {
    const actor = currentActor();
    ui.readNotices[readNoticeKey(actor, button.dataset.id)] = true;
    render();
  } else if (action === 'ux3-read-all') {
    const actor = currentActor();
    for (const n of deriveNotifications(state, actor)) {
      ui.readNotices[readNoticeKey(actor, n.id)] = true;
    }
    update('Avisos marcados como lidos (pendências operacionais permanecem até resolução real).');
  } else if(action==='r1-profile') {
    openProfileDialog(button, state, currentActor(), saveChange, update);
  } else if (action === 'p03-dialog') {
    openEconomicDialog(button);
  } else if (action === 'p03-add') {
    button.form.querySelector('[data-members]').insertAdjacentHTML('beforeend',shareFields(state));
    button.form.querySelector('[data-members] .p03-share:last-child select').focus();
  } else if (action === 'p03-pdf') {
    const doc = statement(state, button.dataset.id, currentActor(), button.dataset.item);
    const url = URL.createObjectURL(new Blob([artistPdf(doc)],{type:'application/pdf'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nine-shows-'+doc.showId+'-v'+doc.version+'.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } else if (action === 'p03-paid') {
    await markDirect(button,true);
  } else if (action === 'p03-distribute') {
    const targetId = button.dataset.id;
    const actor = currentActor();
    if (!targetId) return;
    const fd = new FormData();
    fd.set('target', targetId);
    try {
      await saveChange(next => economicCommand(next, actor, 'distribute-receipts', fd));
      ui.flash = 'Recebimentos distribuídos entre as apresentações.';
      render('[data-tab="' + ui.financeTab + '"]');
    } catch (error) {
      ui.flash = error.message;
      render('[data-tab="' + ui.financeTab + '"]');
    }
  } else if (action === 'p03-all-fee') {
    const targetId = button.dataset.id;
    const actor = currentActor();
    if (!targetId) return;
    const fd = new FormData();
    fd.set('target', targetId);
    try {
      await saveChange(next => economicCommand(next, actor, 'composition-all-fee', fd));
      ui.flash = 'Composição confirmada: valor integral como cachê.';
      render('[data-tab="' + ui.financeTab + '"]');
    } catch (error) {
      ui.flash = error.message;
      render('[data-tab="' + ui.financeTab + '"]');
    }
  } else if (action === 'receiver-select') {
    const r2Form = button.closest('[data-r2-cost-form]');
    const profile = person(state, button.dataset.personId);
    if (r2Form && profile) {
      const idInput = r2Form.querySelector('[data-receiver-picker] input[name="receiverId"]');
      const adHocInput = r2Form.querySelector('[data-receiver-picker] input[name="confirmAdHocReceiver"]');
      const recInput = r2Form.querySelector('[data-recipient-input]');
      const destInput = r2Form.querySelector('[data-dest-input]');
      const destType = r2Form.querySelector('[data-dest-type]');
      if (idInput) idInput.value = profile.id;
      if (adHocInput) adHocInput.value = '';
      if (recInput) recInput.value = profile.name;
      if (destInput) destInput.value = profile.destination || '';
      if (destType) destType.value = profile.destinationType || 'pix';
      syncR2CostForm(r2Form, false, false);
      rememberOperationDraft(r2Form);
      (profile.destination ? recInput : destInput)?.focus();
    }
  } else if (action === 'use-adhoc-receiver') {
    const r2Form = button.closest('[data-r2-cost-form]');
    if (r2Form) {
      const idInput = r2Form.querySelector('[data-receiver-picker] input[name="receiverId"]');
      const adHocInput = r2Form.querySelector('[data-receiver-picker] input[name="confirmAdHocReceiver"]');
      if (idInput) idInput.value = '';
      if (adHocInput) adHocInput.value = '1';
      syncR2CostForm(r2Form, false, false);
      rememberOperationDraft(r2Form);
      r2Form.querySelector('[data-dest-input]')?.focus();
    }
  } else if (action === 'row-menu') {
    toggleRowMenu(button);
  } else if (action === 'operation-dialog') {
    showOperation(button);
  } else if (action === 'operation-pane') {
    replaceOperationPane(button);
  } else if (action === 'finance-tab') {
    ui.financeTab = button.dataset.tab;
    ui.flash = '';
    render('[data-tab="' + ui.financeTab + '"]');
  } else if (action === 'copy-destination') {
    await copyDestination(button);
  } else if (action === 'mark-paid' || action === 'mark-received') {
    await markDirect(button, action === 'mark-paid');
  } else if (action === 'refresh-state') {
    refreshStoredState();
  } else if (action === 'operation-jump') {
    const title = document.getElementById(button.dataset.section);
    title?.focus({ preventScroll: true });
    title?.scrollIntoView({ block: 'start' });
  } else if (action === 'person-modal') {
    openPerson(button);
  } else if (action === 'person-select') {
    const picker = button.closest('[data-person-picker]');
    const profile = peopleFor(state, route().id, ui.role, route().area).find(item => item.id === button.dataset.personId);
    if (profile) {
      const r2Form = picker.closest('[data-r2-cost-form]');
      if (r2Form) {
        r2Form.elements.namedItem('personId').value = profile.id;
        r2Form.elements.namedItem('personIdQuery').value = profile.name;
        r2Form.elements.namedItem('confirmNewPerson').value = '';
        if (!r2Form.querySelector('[data-other-receiver]')?.checked) {
          const destInput = r2Form.querySelector('[data-dest-input]');
          const destType = r2Form.querySelector('[data-dest-type]');
          if (destInput) destInput.value = profile.destination || '';
          if (destType) destType.value = profile.destinationType || 'pix';
        }
        syncR2CostForm(r2Form, false);
        rememberOperationDraft(r2Form);
        (r2Form.elements.namedItem('description') || picker.querySelector('[data-person-query]'))?.focus();
      } else {
        selectPerson(picker, profile);
        picker.querySelector('[data-person-query]').focus();
      }
    }
  } else if (action === 'use-homonym') {
    const r2Form = button.closest('[data-r2-cost-form]');
    if (r2Form) {
      r2Form.elements.namedItem('personId').value = '';
      r2Form.elements.namedItem('confirmNewPerson').value = '1';
      syncR2CostForm(r2Form, false);
      rememberOperationDraft(r2Form);
      r2Form.elements.namedItem('description')?.focus();
    }
  } else if (action === 'pick-date') {
    openDatePicker(button);
  } else if (action === 'agreement-overview') {
    const deal = state.deals.find(item => item.id === button.dataset.deal);
    const actor = currentActor();
    if (!deal || !canRead(actor, deal, state)) return;
    openOverlay(button, 'quick-modal r5-overview-modal', 'agreement-overview-title', agreementOverviewDialog(state, ui, deal, actor));
  } else if (action === 'quick-summary') {
    if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const id = button.hash.split('/')[1];
    const actor = currentActor();
    const show = summary(state, id, actor);
    if (!show) return;
    event.preventDefault();
    openOverlay(button, 'quick-modal', 'quick-summary-title', quickSummary(state, ui, show, findShow(state, id).deal, visibleShows(), actor));
  } else if (['view', 'day', 'today', 'period'].includes(action)) {
    ui.flash = '';
    changeCalendar(action, button);
    if (action === 'day' && event.pointerType === 'touch') {
      const title = app.querySelector('#day-title');
      title?.focus({ preventScroll: true });
      title?.scrollIntoView({ block: 'start' });
    }
  } else if (action === 'open-catalog') {
    const actor = currentActor();
    const kind = button.dataset.catalog;
    const foundNow = currentShow();
    const allowCat = kind === 'client'
      ? (button.closest('#new-form') ? canSellInContext(state, actor) : Boolean(foundNow && canManageAgreement(actor, foundNow.deal, state)))
      : (button.closest('#new-form') || Boolean(foundNow && canEditShowLocal(actor, foundNow.deal, foundNow.show, state)));
    if (allowCat) openCatalog(button);
  } else if (['add-installment', 'remove-installment', 'recalculate-installments'].includes(action)) {
    updateInstallments(action, button);
  } else if (action === 'toggle-filters') {
    const area = button.dataset.filters;
    const key = area === 'agenda' ? 'agendaFiltersOpen' : 'commercialFiltersOpen';
    ui[key] = !ui[key];
    render('[data-filters="' + area + '"]');
  } else if (action === 'commercial-group') {
    ui.commercialGroup = button.dataset.group;
    ui.commercialStatus = '';
    ui.flash = '';
    render('[data-group="' + ui.commercialGroup + '"]');
  } else if (action === 'reset') {
    const dialog = app.querySelector('#reset-dialog');
    dialog.addEventListener('close', async () => {
      if (dialog.returnValue !== 'reset') return;
      try {
        await saveChange(() => {}, { reset: true, valid: () => dialog.isConnected });
        operationDrafts.clear();
        ui.ctx = null;
        try { localStorage.removeItem(ROLE_KEY + '-ctx'); } catch {}
        Object.assign(ui, { day: DEMO_DAY, month: DEMO_DAY.slice(0, 7), view: 'month', draft: null, agendaArtist: '', agendaStatus: '', agendaFiltersOpen: false, commercialFiltersOpen: false, ux3Query: '', noticeFilter: 'all', readNotices: {}, ...commercialFilters, ...operationFilters });
        for (const role of Object.keys(ROLES)) {
          try { sessionStorage.removeItem(ROLE_KEY + '-draft-' + role); } catch {}
        }
        go(IS_HO05 ? '#inicio' : '#agenda', IS_HO05 ? 'Demonstração interna restaurada.' : 'Cenários sintéticos restaurados.');
      } catch (error) {
        storageMessage = error.message;
        storageNotice();
      }
    }, { once: true });
    dialog.showModal();
  } else if (action === 'open-add-artist') {
    openAddArtistModal(button);
  } else if (action === 'open-add-presentation') {
    openAddPresentationModal(button);
  } else if (action === 'open-rider') {
    openRiderModal(button, Number(button.dataset.index), 'technical');
  } else if (action === 'open-camarim-rider') {
    openRiderModal(button, Number(button.dataset.index), 'camarim');
  } else if (action === 'view-rider') {
    openViewRiderModal(button, Number(button.dataset.index), 'technical');
  } else if (action === 'view-camarim-rider') {
    openViewRiderModal(button, Number(button.dataset.index), 'camarim');
  } else if (action === 'discard-draft') {
    openDiscardDraftModal(button);
  } else if (action === 'toggle-package-details') {
    if (!ui.draft) return;
    syncDraft();
    ui.draft.priceDetails = !ui.draft.priceDetails;
    persistDraft();
    render('[data-action="toggle-package-details"]');
  } else if (action === 'toggle-override') {
    if (!ui.draft) return;
    syncDraft();
    const idx = Number(button.dataset.index);
    const show = ui.draft.shows[idx];
    if (show) {
      const hasOverride = Boolean(show.customTitle || show.customDate || show.customLocation);
      if (hasOverride) {
        const common = ui.draft.common || {};
        show.customTitle = false;
        show.customDate = false;
        show.customLocation = false;
        show.overrideOpen = false;
        show.title = common.title || '';
        show.date = common.date || '';
        show.venueId = common.venueId || '';
        show.city = common.city || '';
        show.address = common.address || '';
      } else {
        show.overrideOpen = !show.overrideOpen;
      }
      persistDraft();
      render('[data-action="toggle-override"][data-index="' + idx + '"]');
    }
  } else if (action === 'remove-show') {
    if (!ui.draft) return;
    syncDraft();
    const removed = ui.draft.shows.find(show => show.id === button.dataset.id);
    if (ui.draft.shows.length === 1) {
      ui.draft.shows[0].artist = '';
      ui.draft.shows[0].specialConditions = { ...(ui.draft.shows[0].specialConditions ?? {}) };
      if (ui.draft.shows[0].specialConditions.riderMode === 'Padrão do artista (referência futura)') {
        ui.draft.shows[0].specialConditions.rider = '';
        ui.draft.shows[0].specialConditions.riderMode = '';
      }
      if (ui.draft.shows[0].specialConditions.camarimRiderMode === 'Padrão do artista (referência futura)') {
        ui.draft.shows[0].specialConditions.camarimRider = '';
        ui.draft.shows[0].specialConditions.camarimRiderMode = '';
      }
      persistDraft();
      render('[name="s0-artist"]');
    } else {
      const removedHadPrice = hasAnyPriceInput(removed);
      const pkgHadPrice = Boolean(String(ui.draft.total ?? '').trim() || String(ui.draft.packageFee ?? '').trim() || String(ui.draft.packageLogistics ?? '').trim());
      ui.draft.shows = ui.draft.shows.filter(show => show.id !== button.dataset.id);
      let note = removed?.artist ? removed.artist + ' removido do rascunho.' : 'Apresentação removida do rascunho.';
      if (ui.draft.shows.length === 1) {
        const last = ui.draft.shows[0];
        if (!hasAnyPriceInput(last) && ui.draft.priceMode === 'package' && pkgHadPrice) {
          last.pricingMode = ui.draft.packageMode || 'global';
          last.price = ui.draft.total || '';
          last.fee = ui.draft.packageFee || '';
          last.logistics = ui.draft.packageLogistics || '';
          last.globalFee = ui.draft.packageGlobalFee || '';
          last.globalLogistics = ui.draft.packageGlobalLogistics || '';
          note += ' Os valores do pacote foram conservados na apresentação restante.';
        } else if (!hasAnyPriceInput(last) && !pkgHadPrice) {
          last.pricingMode = 'fee';
        } else if (removedHadPrice || pkgHadPrice) {
          note += ' Confira os valores mantidos na apresentação restante.';
        }
      } else if (removedHadPrice || pkgHadPrice) {
        note += ' Os valores das demais apresentações foram preservados; revise o total se necessário.';
      }
      persistDraft();
      ui.flash = note;
      render('[data-action="open-add-artist"]');
    }
  } else {
    const found = currentShow();
    if (found && canReadShow(currentActor(), found.deal, found.show, state)) {
      try { await contextAction(action, button, found); } catch (error) {
        storageMessage = error.message;
        storageNotice();
      }
    }
  }
});

async function operationProof(file) {
  if (!file?.size) return '';
  if (file.size > 256 * 1024 || !['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain'].includes(file.type)) {
    throw new Error('Use um comprovante fictício PNG, JPG, WebP, PDF ou TXT de até 256 KB.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('O arquivo não pôde ser lido. Selecione novamente.'));
    reader.onload = () => resolve({ name: file.name, data: reader.result });
    reader.readAsDataURL(file);
  });
}

async function submitOperation(form, submitter = null) {
  const { area, id } = route();
  ui.flash = '';
  app.querySelector('.flash')?.remove();
  const operation = form.dataset.operation;
  const role = ui.role;
  const actor = currentActor();
  const draftKey = operationDraftKey(form);
  const data = submitter ? new FormData(form, submitter) : new FormData(form);
  if (operation.startsWith('p03-')) {
    await saveChange(next => economicCommand(next, actor, operation.slice(4), data),
      {valid: () => form.isConnected && ui.role === role && route().area === area && route().id === id});
    operationDrafts.delete(draftKey);
    update('Registro financeiro salvo.',area === 'financeiro' ? '#p03-heading' : 'h1');
    return;
  }
  const destGroup = form.querySelector('[data-dest-group][data-require-choice="1"]');
  const linkingExistingSignal = operation === 'signal-review' && Boolean(data.get('existingId'));
  if (destGroup && !linkingExistingSignal) {
    const chosenRadio = data.get('destChoice');
    const chosenBook = data.get('book');
    if (!chosenRadio && (!chosenBook || chosenBook === 'unknown')) {
      throw new Error('Escolha onde o dinheiro entrou antes de confirmar.');
    }
  }
  const splitTeamEntries = [...data.entries()]
    .filter(([k, v]) => k.startsWith('splitTeam:') && String(v ?? '').trim() !== '')
    .map(([k, v]) => {
      const tId = k.slice('splitTeam:'.length);
      return {
        amount: v,
        book: tId === NINE_TEAM_ID ? 'internal' : 'external',
        holder: tId === NINE_TEAM_ID ? 'nine-organization' : null,
        holderTeamId: tId,
      };
    });
  const values = { ...Object.fromEntries(data), date: parseLocalDate(data.get('date') ?? ''),
    ...(splitTeamEntries.length ? { splitParts: splitTeamEntries } : {}),
    entries: data.getAll('entry'), receiptIds: data.getAll('batchIds'),
    copyAmounts: data.has('copyAmounts'), already: data.get('already') === '1', partial: data.get('partial') === '1',
    originOnly: data.get('originOnly') === '1', autoAttribute: data.get('autoAttribute') === '1',
    onlyWrongRecord: data.has('onlyWrongRecord'), clearProof: data.has('clearProof'), nineCost: data.has('nineCost'),
    ...(form.hasAttribute('data-r2-cost-form') ? {
      createPerson: data.get('createPerson') === '1',
      confirmNewPerson: data.get('confirmNewPerson') === '1',
      otherReceiver: form.dataset.costKind === 'team' ? data.has('otherReceiver') : undefined,
      updatePix: data.has('updatePix'),
      saveReceiver: data.has('saveReceiver'),
    } : {}) };
  const costSection = area === 'financeiro' ? 'payments' : values.kind;
  const operations = {
    assignment: [next => assignProduction(next, id, actor, values.assignment), 'Responsabilidade salva.', 'context'],
    entry: [next => saveEntry(next, id, actor, area, values), 'Lançamento salvo.', costSection],
    remove: [next => removeEntry(next, id, actor, area, values.entryId, values.note), 'Lançamento excluído com histórico.', 'context'],
    import: [next => importTeam(next, id, actor, values), 'Pessoas adicionadas à equipe.', 'team'],
    delivery: [next => deliver(next, id, actor), 'Prestação entregue ao Financeiro.', 'delivery'],
    payment: [next => savePayment(next, id, actor, values), 'Pagamento registrado.', 'payments'],
    'payment-undo': [next => undoPayment(next, id, actor, values), 'Anotação desfeita. Confira o saldo do item.', 'payments'],
    receipt: [next => saveReceipt(next, id, actor, values), 'Recebimento registrado.', 'receipts'],
    'receipt-origin-batch': [next => confirmReceiptOriginsBatch(next, id, actor, values), 'Destino confirmado para os recebimentos selecionados.', 'receipts'],
    'receipt-undo': [next => undoReceipt(next, id, actor, values), 'Anotação desfeita. Confira o recebimento.', 'receipts'],
    'receipt-link': [next => reviseReceiptLink(next, id, actor, values), 'Vínculo atualizado.', 'receipts'],
    'signal-review': [next => reviewSignal(next, id, actor, values), 'Conferência do sinal registrada.', 'receipts'],
  };
  if (!Object.hasOwn(operations, operation)) return;
  if (operation === 'entry') values.proof = data.has('sampleProof') ? sampleProof : await operationProof(data.get('receiptFile'));
  const [change, message, section] = operations[operation];
  await saveChange(change, { valid: () => form.isConnected && ui.role === role && route().area === area && route().id === id });
  operationDrafts.delete(draftKey);
  update(message, '#p02-' + section);
}

function editCommercial(state, id, role, form, data, confirmation) {
  const { deal, show } = findShow(state, id);
  const kind = form.dataset.form;
  const result = (message, focus, keepEvidence = true) => ({ message, focus, keepEvidence });
  if (kind === 'include-show') {
    const member = includePresentation(state, deal, role, {
      id: form.dataset.requestId,
      title: data.get('title'),
      artist: data.get('artist'),
      date: parseLocalDate(data.get('date')),
      venueId: data.get('venueId') ?? '',
      city: data.get('city') ?? '',
      address: data.get('address') ?? '',
    }, confirmation);
    return { ...result('Apresentação incluída em negociação.', 'h1'), destination: member.id };
  }
  if (kind === 'extend-signal') {
    const targets = data.getAll('scope').filter(Boolean);
    const showIds = targets.length ? targets : [id];
    const baseReq = form.dataset.requestId;
    extendSignals(state, deal, role, showIds.map(showId => ({
      signalId: data.get('signalId'),
      showId,
      requestId: showIds.length === 1 ? baseReq : baseReq + ':' + showId,
    })), confirmation);
    return result('Abrangência ampliada. O recebimento e suas atribuições foram preservados.', '#confirmation h2', false);
  }
  if (kind === 'partial') {
    editPartialComposition(state, deal, show, role, {
      target: data.get('target'),
      fee: data.get('fee') ?? '',
      logistics: data.get('logistics') ?? '',
    }, confirmation);
    return result('Composição conhecida atualizada. Total preservado.', '#edit-partial');
  }
  if (kind === 'pacts') {
    const values = Object.fromEntries(deal.shows.map(s => [s.id, data.get('pact-' + s.id) ?? '']));
    editPactedShowValues(state, deal, role, { values }, confirmation);
    return result('Valores individuais pactuados salvos. Total do pacote preservado.', '#edit-pacts');
  }
  if (kind === 'conditions' || kind === 'deal-conditions') {
    const raw = readConditions(form);
    const cleaned = {
      riderMode: raw.riderMode || '',
      rider: raw.riderMode === 'Não utilizar neste Show' ? '' : (raw.rider || ''),
      camarimRiderMode: raw.camarimRiderMode || '',
      camarimRider: raw.camarimRiderMode === 'Não utilizar neste Show' ? '' : (raw.camarimRider || ''),
      exclusivityScope: form.elements.exclusiveOn?.checked ? (raw.exclusivityScope || '') : '',
      exclusivityStart: form.elements.exclusiveOn?.checked ? (raw.exclusivityStart || '') : '',
      exclusivityEnd: form.elements.exclusiveOn?.checked ? (raw.exclusivityEnd || '') : '',
      exclusivity: form.elements.exclusiveOn?.checked ? (raw.exclusivity || '') : '',
      soundcheckDate: form.elements.soundOn?.checked ? (raw.soundcheckDate || '') : '',
      soundcheckTime: form.elements.soundOn?.checked ? (raw.soundcheckTime || '') : '',
      soundcheck: form.elements.soundOn?.checked ? (raw.soundcheck || '') : '',
      rehearsalDate: form.elements.rehearsalOn?.checked ? (raw.rehearsalDate || '') : '',
      rehearsalTime: form.elements.rehearsalOn?.checked ? (raw.rehearsalTime || '') : '',
      rehearsalContext: form.elements.rehearsalOn?.checked ? (raw.rehearsalContext || '') : '',
      rehearsal: form.elements.rehearsalOn?.checked ? (raw.rehearsal || '') : '',
    };
    const targetField = kind === 'deal-conditions' || deal.shows.length === 1 ? 'specialConditions' : 'showConditions';
    editAgreement(state, deal, show, role, {
      terms: deal.terms,
      [targetField]: cleaned,
      conditionsOnly: kind === 'conditions',
      dealConditions: kind === 'deal-conditions',
    }, confirmation);
    return result(kind === 'deal-conditions' ? 'Condições do acordo salvas.' : 'Condições da apresentação salvas.',
      kind === 'deal-conditions' ? '#edit-deal-conditions' : '#edit-conditions');
  }
  if (kind === 'installments') {
    const jointPatch = installmentsJointPatch(form, deal, show);
    editAgreement(state, deal, show, role, {
      ...jointPatch,
      installments: installmentInputs(form),
    }, confirmation);
    return result('Parcelas combinadas salvas. Nenhum recebimento foi criado.', '#edit-installments');
  }
  if (kind === 'schedule') {
    editSchedule(state, deal, show, role, readInputs(form, show));
    return result('Data e horário salvos. Radar atualizado.', '#schedule-heading');
  }
  if (kind === 'historical-schedule') {
    correctHistoricalSchedule(deal, show, role, readInputs(form, {}), data.get('note'), state, confirmation);
    return result('Data histórica corrigida. Confirmação e evidências preservadas.', '#schedule-heading');
  }
  if (kind === 'location') {
    editLocation(state, deal, show, role, readInputs(form, show));
    return result('Local e contato deste Show salvos.', '#location-heading');
  }
  if (kind === 'identity') {
    editIdentity(deal, show, role, data.get('title'), state);
    return result('Nome do evento salvo.', '#identity-heading');
  }
  if (kind === 'client') {
    const replacement = replaceClient(state, deal, role, data.get('clientId'), confirmation);
    return result(replacement ? 'Cliente atualizado. O vínculo anterior ficou no histórico.' : 'Cliente mantido.', '#client-heading');
  }
  if (kind === 'agreement') {
    const jointOpen = Boolean(form.querySelector('[data-joint-installments]')?.open);
    editAgreement(state, deal, show, role, {
      ...agreementEditInput(form, deal, show),
      ...(jointOpen ? { installments: installmentInputs(form) } : {}),
    }, confirmation);
    return result('Acordo salvo. Os registros anteriores foram preservados.', '#edit-agreement');
  }
  if (kind === 'phase') {
    const phase = data.get('phase');
    const proposal = phase === 'active' ? { ...readInputs(form, {}), retainDate: data.has('retainDate') } : null;
    changePhase(state, deal, show, role, phase, data.get('note'), proposal, confirmation);
    if (show.phase === 'postponed') return result('Apresentação adiada. O reagendamento está disponível nesta ficha.', '#reschedule-action', false);
    return result(phase === 'active' ? 'Atualização registrada. Consulte a nova data e o histórico.' : 'Desfecho registrado no histórico.', '#phase-heading', false);
  }
  const wasConfirmed = Boolean(show.confirmedWith);
  const entry = addEvidence(state, deal, role, {
    type: kind, requestId: form.dataset.requestId, scope: data.getAll('scope'), amount: data.get('amount'),
    paidAt: parseLocalDate(data.get('paidAt')), historical: form.dataset.historical === 'true',
    note: data.get('note'), signed: data.has('signed'), file: data.get('file')?.name,
  }, confirmation);
  const changedThisShow = !wasConfirmed && show.confirmedWith === entry.id;
  return result(entry.historical ? 'Fechamento histórico registrado.' : changedThisShow ? 'Confirmação comercial registrada.' :
    entry.type === 'contract' ? 'Contrato vinculado ao acordo.' : 'Sinal registrado no acordo.', '#confirmation h2', false);
}

app.addEventListener('submit', async event => {
  const form = event.target;
  if (form.closest('dialog') && !form.closest('.r4-editor') && !form.dataset.operation) return;
  event.preventDefault();
  const errorBox = form.id === 'new-form' || form.classList.contains('h-modal-form')
    ? form.querySelector('.form-error')
    : form.querySelector(':scope > .form-error');
  if (!errorBox) return;
  errorBox.hidden = true;
  if (form.dataset.operation) {
    for (const error of form.querySelectorAll('[data-field-error]')) {
      error.parentElement.querySelector('input')?.removeAttribute('aria-invalid');
      error.remove();
    }
  }
  try {
    if (!checkNumericInputs(form)) return;
    if (form.dataset.operation) {
      await submitOperation(form, event.submitter);
      return;
    }
    for (const field of form.querySelectorAll('[data-mask="time"]')) {
      if (field.closest('[hidden]')) continue;
      finalizeTime(field);
    }
    const role = ui.role;
    const actor = currentActor();
    const { id } = route();
    const valid = () => form.isConnected && ui.role === role && route().id === id;
    if (form.id === 'new-form') {
      if (!ui.draft || form !== app.querySelector('#new-form')) return;
      syncDraft();
      const intent = event.submitter?.value;
      const draft = structuredClone(ui.draft);
      if (draft.shows.length === 1) {
        draft.specialConditions = activeSpecialConditions(draft.shows[0]);
        delete draft.shows[0].specialConditions;
      } else {
        draft.specialConditions = {};
        for (const s of draft.shows) {
          s.specialConditions = activeSpecialConditions(s);
        }
        if ((draft.priceMode || 'package') === 'individual') {
          draft.packageMode = 'global';
          draft.total = '';
          draft.packageFee = '';
          draft.packageLogistics = '';
        } else {
          const pkgMode = draft.packageMode || 'global';
          if (pkgMode === 'global') {
            draft.packageFee = draft.packageGlobalFee || '';
            draft.packageLogistics = draft.packageGlobalLogistics || '';
          } else {
            draft.total = '';
            if (pkgMode !== 'breakdown') draft.packageLogistics = '';
          }
          if (!draft.priceDetails) {
            for (const s of draft.shows) {
              s.pricingMode = 'global';
              s.pricingForm = 'breakdown';
              s.price = '';
              s.fee = '';
              s.logistics = '';
              s.globalFee = '';
              s.globalLogistics = '';
            }
          }
        }
      }
      const deal = await saveChange(next => addDeal(next, actor, draft), { valid });
      ui.draft = null;
      persistDraft();
      go('#show/' + deal.shows[0].id, 'Negociação salva.');
      if (['signal', 'contract'].includes(intent)) openEvidence(intent);
      return;
    }
    if (!currentShow() || !canRead(actor, currentShow().deal, state)) return;
    const data = new FormData(form);
    const confirmation = commercialConfirmation(form, event.submitter);
    const result = await saveChange(next => editCommercial(next, id, actor, form, data, confirmation), { valid });
    if (result.destination) {go('#show/'+result.destination,result.message); return;}
    const modal=form.closest('.r4-editor');
    const anchor=modal?.dataset.returnTo;
    const top=window.scrollY;
    update(result.message, anchor || result.focus, result.keepEvidence);
    if(anchor) {app.querySelector(anchor)?.focus({preventScroll:true}); window.scrollTo(0,top);}
    if (result.focus === '#reschedule-action') app.querySelector('#reschedule-action').closest('details').open = true;
  } catch (error) {
    if (showCommercialImpact(form, errorBox, error)) return;
    const clientField = error.field === 'clientId' && form.querySelector('[data-client]');
    if (clientField) {
      const message = form.querySelector('[data-client-error]');
      message.textContent = error.message;
      message.hidden = false;
      clientField.setAttribute('aria-invalid', 'true');
      clientField.focus({ preventScroll: true });
      clientField.scrollIntoView({ block: 'center' });
      return;
    }
    const invalid = form.dataset.operation && form.elements.namedItem(error.field);
    const invalidField = invalid?.closest?.('.field, .p-field');
    if (invalidField) {
      const hint = document.createElement('small');
      hint.dataset.fieldError = '';
      hint.className = 'time-error';
      hint.setAttribute('role', 'alert');
      hint.textContent = error.message;
      invalid.setAttribute('aria-invalid', 'true');
      invalidField.append(hint);
      invalid.focus();
      return;
    }
    errorBox.textContent = error.message;
    errorBox.hidden = false;
    attachRefresh(form);
    if (error.field === 'installments') {
      const jointBox = form.querySelector('[data-joint-installments]') || form.querySelector('[data-joint-price]');
      if (jointBox && !jointBox.open) {
        jointBox.open = true;
        refreshInstallments(form);
      }
    }
    const installment = error.field === 'installments' && form.querySelector('[data-installment] input');
    const firstRequired = installment || form.querySelector('[data-mask="time"][aria-invalid="true"]') ||
      (form.id === 'new-form' && form.querySelector('[required]:invalid'));
    if (firstRequired) {
      firstRequired.focus({ preventScroll: true });
      firstRequired.scrollIntoView({ block: 'center' });
    } else {
      errorBox.scrollIntoView({ block: 'center' });
    }
  }
});

// UX-04 R3: live tooltip & keyboard activation on SVG chart points
app.addEventListener('mouseover', (event) => {
  const pt = event.target.closest('[data-report-tip]');
  if (!pt) return;
  const liveTip = app.querySelector('[data-report-tip-live]');
  if (liveTip) liveTip.textContent = pt.dataset.reportTip;
});
app.addEventListener('focusin', (event) => {
  const pt = event.target.closest('[data-report-tip]');
  if (!pt) return;
  const liveTip = app.querySelector('[data-report-tip-live]');
  if (liveTip) liveTip.textContent = pt.dataset.reportTip;
});
app.addEventListener('keydown', (event) => {
  const pt = event.target.closest('.ux04-point[data-action="report-open-source"]');
  if (!pt || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  const src = getReportSource(pt.dataset.source);
  if (src) openReportSourceModal(pt, src, state, currentActor(), ui, (targetHash) => go(targetHash));
});

document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  document.querySelector('#main').focus();
});

window.addEventListener('hashchange', () => {
  if (nextOrigin) {
    history.replaceState({...history.state,origin:nextOrigin},'');
    nextOrigin = '';
  }
  ui.flash = '';
  ui.financeTab = 'receipts';
  const page = history.state?.ninePage;
  const restore = page?.role === ui.role;
  if (restore) Object.assign(ui, page.values);
  render(restore && page.focus || 'h1');
  window.scrollTo(0, restore ? page.scroll : 0);
});

window.addEventListener('pagehide',()=>rememberPage(document.activeElement));
if (history.state?.ninePage?.role===ui.role) Object.assign(ui,history.state.ninePage.values);
if (!location.hash && ui.role==='finance' && !IS_HO05) history.replaceState(null,'','#financeiro');
render();
