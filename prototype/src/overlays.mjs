import { addDays, formatDate, isDate, parseLocalDate } from './domain.mjs';
import { icon, localToday } from './views.mjs';

export function openOverlay(trigger, kind, title, markup) {
  const dialog = document.createElement('dialog');
  dialog.className = 'overlay ' + kind;
  dialog.setAttribute('aria-labelledby', title);
  dialog.innerHTML = markup;
  trigger.closest('#app').append(dialog);
  const scroll = { top: window.scrollY, left: window.scrollX };
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (trigger.isConnected) {
      trigger.focus({ preventScroll: true });
      window.scrollTo(scroll);
    }
  }, { once: true });
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('[data-action="close-overlay"]')) dialog.close();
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
