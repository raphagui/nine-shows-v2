import { addDays, formatDate, isDate, parseLocalDate } from './domain.mjs';
import { icon, localToday } from './views.mjs';

function serializeDialogForm(dialog) {
  const form = dialog.querySelector('form');
  if (!form) return '';
  const items = [];
  for (const el of form.elements) {
    const key = el.name || el.dataset?.catalogKey || el.id;
    if (!key || el.type === 'hidden' || el.disabled || el.tagName === 'BUTTON' || el.tagName === 'FIELDSET') continue;
    if (el.type === 'checkbox' || el.type === 'radio') {
      items.push([key, el.value, el.checked]);
    } else if (el.type === 'file') {
      items.push([key, [...(el.files ?? [])].map(f => f.name + ':' + f.size)]);
    } else {
      items.push([key, el.value]);
    }
  }
  return JSON.stringify(items);
}

export function requestCloseOverlay(dialog) {
  if (!dialog?.open) return;
  if (typeof dialog._requestClose === 'function') {
    dialog._requestClose();
    return;
  }
  dialog.close();
}

export function openOverlay(trigger, kind, title, markup) {
  const dialog = document.createElement('dialog');
  dialog.className = 'overlay ' + kind;
  dialog.setAttribute('aria-labelledby', title);
  dialog.innerHTML = markup;
  trigger.closest('#app').append(dialog);
  const scroll = { top: window.scrollY, left: window.scrollX };
  const isEditable = () => Boolean(dialog.querySelector('form')) && !dialog.classList.contains('date-picker');
  let initialSnapshot = null;
  let userMutated = false;
  let pointerDownOnBackdrop = false;
  let showingGuard = false;

  const ensureSnapshot = () => {
    if (initialSnapshot === null && isEditable()) {
      initialSnapshot = serializeDialogForm(dialog);
    }
  };
  queueMicrotask(ensureSnapshot);

  const isDirty = () => {
    if (!isEditable()) return false;
    ensureSnapshot();
    return userMutated && serializeDialogForm(dialog) !== initialSnapshot;
  };

  const clearGuard = () => {
    dialog.querySelector('[data-draft-guard]')?.remove();
  };

  const showDraftGuard = () => {
    let guard = dialog.querySelector('[data-draft-guard]');
    if (!guard) {
      guard = document.createElement('div');
      guard.className = 'draft-guard';
      guard.dataset.draftGuard = '';
      guard.setAttribute('role', 'region');
      guard.setAttribute('aria-label', 'Alterações não salvas');
      guard.innerHTML = `<p>Há alterações não salvas neste formulário.</p>
        <div class="draft-guard-actions">
          <button type="button" class="button secondary small" data-draft-keep>Continuar editando</button>
          <button type="button" class="button quiet small" data-draft-discard>Descartar alterações</button>
        </div>`;
      const header = dialog.querySelector(':scope > .p-modalhead, :scope > .modal-heading, :scope > .h-modalhead, :scope > .row');
      if (header) header.after(guard);
      else dialog.prepend(guard);
    }
    showingGuard = true;
    guard.querySelector('[data-draft-keep]')?.focus({ preventScroll: true });
    showingGuard = false;
  };

  const requestClose = () => {
    if (!isDirty()) {
      dialog.close();
      return;
    }
    showDraftGuard();
  };
  dialog._requestClose = requestClose;

  dialog.addEventListener('input', () => {
    ensureSnapshot();
    userMutated = true;
    clearGuard();
  });
  dialog.addEventListener('change', () => {
    ensureSnapshot();
    userMutated = true;
    if (!showingGuard) clearGuard();
  });
  dialog.addEventListener('pointerdown', event => {
    pointerDownOnBackdrop = event.target === dialog;
  });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || !isDirty()) return;
    event.preventDefault();
    showDraftGuard();
  });
  dialog.addEventListener('cancel', event => {
    if (!isDirty()) return;
    event.preventDefault();
    showDraftGuard();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (trigger.isConnected) {
      trigger.focus({ preventScroll: true });
      window.scrollTo(scroll);
    }
  }, { once: true });
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-draft-keep]')) {
      clearGuard();
      dialog.querySelector('input:not([type=hidden]),select,textarea')?.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest('[data-draft-discard]')) {
      userMutated = false;
      dialog.close();
      return;
    }
    if (event.target.closest('[data-action="close-overlay"]')) {
      requestClose();
      return;
    }
    if (event.target === dialog && pointerDownOnBackdrop && !isEditable()) {
      dialog.close();
    }
  });
  dialog.showModal();
  return dialog;
}

const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const monthNames = Array.from({ length: 12 }, (_, i) =>
  formatDate('2026-' + String(i + 1).padStart(2, '0') + '-01', { month: 'long' }));

const dateAt = (year, month, day = 1) =>
  String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');

export function openDatePicker(trigger) {
  const field = trigger.previousElementSibling;
  const parsed = parseLocalDate(field.value);
  const selected = isDate(parsed) ? parsed : '';
  const today = localToday();
  let focused = selected || today;
  let [year, month] = focused.split('-').map(Number);
  const dialog = openOverlay(trigger, 'date-picker', 'picker-title', `
    <header class="modal-heading"><h2 id="picker-title">Selecionar data</h2>
      <button type="button" class="button quiet modal-close" data-action="close-overlay" aria-label="Fechar calendário">${icon('close')}</button></header>
    <div class="picker-nav">
      <button type="button" class="button secondary" data-month-step="-1" aria-label="Mês anterior">${icon('left')}</button>
      <select aria-label="Mês do calendário">${monthNames.map((name, i) => '<option value="' + (i + 1) + '">' + name + '</option>').join('')}</select>
      <input type="number" min="1" max="9999" inputmode="numeric" aria-label="Ano do calendário">
      <button type="button" class="button secondary" data-month-step="1" aria-label="Próximo mês">${icon('right')}</button>
    </div>
    <div class="picker-grid" role="group" aria-label="Dias do mês"></div>
    <div class="picker-actions">
      <button type="button" class="button quiet" data-picker-today><span class="today-key">Hoje</span></button>
      <button type="button" class="button quiet" data-clear-date>Limpar data</button>
    </div>`);
  const grid = dialog.querySelector('.picker-grid');
  const monthControl = dialog.querySelector('select');
  const yearControl = dialog.querySelector('input');
  const buttons = [...dialog.querySelectorAll('[data-month-step]')];

  function render(focusDay = false) {
    monthControl.value = month;
    yearControl.value = year;
    buttons[0].disabled = year === 1 && month === 1;
    buttons[1].disabled = year === 9999 && month === 12;
    const first = dateAt(year, month);
    const offset = (new Date(first + 'T12:00Z').getUTCDay() + 6) % 7;
    const days = Array.from({ length: 31 }, (_, i) => dateAt(year, month, i + 1)).filter(isDate);
    grid.innerHTML = weekdays.map(day => '<span aria-hidden="true">' + day + '</span>').join('') +
      '<span aria-hidden="true"></span>'.repeat(offset) + days.map(date =>
        '<button type="button" class="button picker-day" tabindex="' + (date === focused ? '0' : '-1') +
        '" data-pick="' + date + '" aria-pressed="' + (date === selected) + '"' +
        (date === today ? ' aria-current="date"' : '') + ' aria-label="' + formatDate(date) + '">' +
        Number(date.slice(-2)) + '</button>').join('');
    if (focusDay) grid.querySelector('[tabindex="0"]').focus({ preventScroll: true });
  }

  function setMonth(nextYear, nextMonth) {
    year = nextYear;
    month = nextMonth;
    focused = dateAt(year, month);
    render();
  }

  function choose(value) {
    field.value = value && value.split('-').reverse().join('/');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    dialog.close();
  }

  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.pick) choose(button.dataset.pick);
    if (button.hasAttribute('data-clear-date')) choose('');
    if (button.hasAttribute('data-picker-today')) {
      focused = today;
      [year, month] = today.split('-').map(Number);
      render(true);
    }
    if (button.dataset.monthStep) {
      const next = month + Number(button.dataset.monthStep);
      setMonth(year + (next === 0 ? -1 : next === 13 ? 1 : 0), next === 0 ? 12 : next === 13 ? 1 : next);
    }
  });
  dialog.addEventListener('change', event => {
    if (event.target === monthControl) setMonth(year, Number(monthControl.value));
    if (event.target === yearControl) {
      const next = yearControl.valueAsNumber;
      if (Number.isInteger(next) && next >= 1 && next <= 9999) setMonth(next, month);
      else yearControl.value = year;
    }
  });
  grid.addEventListener('keydown', event => {
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!event.target.dataset.pick || !Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    const next = addDays(event.target.dataset.pick, steps[event.key]);
    if (!isDate(next) || next.startsWith('0000')) return;
    focused = next;
    [year, month] = next.split('-').map(Number);
    render(true);
  });
  render(true);
}
