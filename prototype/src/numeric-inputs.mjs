import { amountInput, cents, isTelephone, percentText, percentUnits } from './domain.mjs';

const characters = {
  money: /^[\d.,]*$/,
  percent: /^[\d.,]*$/,
  duration: /^\d*$/,
  telephone: /^\+?[\d(). /-]*$/,
};
const hint = {
  money: 'Informe um valor com até duas casas decimais.',
  percent: 'Informe um percentual com até quatro casas decimais.',
  duration: 'Informe uma duração de 1 a 1.440 minutos.',
  telephone: 'Informe um telefone com dígitos, código de país e separadores usuais.',
};
const snapshots = new WeakMap();

function parsed(field, text) {
  const kind = field.dataset.numeric;
  if (!text.trim()) return null;
  if (kind === 'money') return cents(text);
  if (kind === 'percent') return percentUnits(text);
  if (kind === 'duration' && /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 1440) return Number(text);
  if (kind === 'telephone' && isTelephone(text)) return text;
  throw new Error(hint[kind]);
}

function notify(field, message = '', rejected = false) {
  const error = field.closest('.field, .p-field, label')?.querySelector('[data-numeric-error]');
  if (error) {
    error.hidden = !message;
    if (error.textContent !== message) error.textContent = message;
  }
  field.toggleAttribute('data-numeric-rejected', rejected);
  if (message) field.setAttribute('aria-invalid', 'true');
  else field.removeAttribute('aria-invalid');
}

function capture(field) {
  snapshots.set(field, { value: field.value, start: field.selectionStart, end: field.selectionEnd });
}

function replacement(field, data) {
  const { value, selectionStart: start, selectionEnd: end } = field;
  return value.slice(0, start) + data + value.slice(end);
}

export function checkNumericInputs(form) {
  for (const field of form.querySelectorAll('[data-numeric]')) {
    if (field.closest('[hidden], [data-inactive-pricing]')) continue;
    const closedPricingDetails = field.closest('details.r4-price-details:not([open]), details[data-inactive-pricing]:not([open])');
    if (closedPricingDetails) continue;
    try {
      if (field.hasAttribute('data-numeric-rejected')) throw new Error('Revise o valor antes de salvar. ' + hint[field.dataset.numeric]);
      parsed(field, field.value);
    } catch (error) {
      notify(field, error.message, field.hasAttribute('data-numeric-rejected'));
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: 'center' });
      return false;
    }
  }
  return true;
}

export function useNumericInputs(root) {
  root.addEventListener('focusin', ({ target: field }) => {
    if (field.matches('[data-numeric]')) capture(field);
  });
  root.addEventListener('beforeinput', event => {
    const field = event.target;
    if (!field.matches('[data-numeric]') || event.isComposing) return;
    capture(field);
    if (event.data != null && event.cancelable && event.inputType === 'insertText' &&
      !characters[field.dataset.numeric].test(replacement(field, event.data))) {
      event.preventDefault();
      if (event.data.length > 1) notify(field, 'Entrada recusada. ' + hint[field.dataset.numeric], true);
    }
  });
  root.addEventListener('paste', event => {
    const field = event.target;
    if (!field.matches('[data-numeric]') || !event.clipboardData) return;
    event.preventDefault();
    const kind = field.dataset.numeric;
    let pasted = event.clipboardData.getData('text/plain').trim();
    if (kind === 'money') pasted = pasted.replace(/^R\$\s*/i, '');
    if (kind === 'percent') pasted = pasted.replace(/\s*%$/, '');
    const candidate = replacement(field, pasted);
    try {
      if (!pasted || !characters[kind].test(candidate)) throw new Error(hint[kind]);
      parsed(field, candidate);
      field.setRangeText(pasted, field.selectionStart, field.selectionEnd, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    } catch {
      notify(field, 'Colagem recusada. ' + hint[kind], true);
    }
  });
  root.addEventListener('input', event => {
    const field = event.target;
    if (!field.matches('[data-numeric]')) return;
    if (event.isComposing) {
      event.stopImmediatePropagation();
      return;
    }
    if (!characters[field.dataset.numeric].test(field.value)) {
      const prior = snapshots.get(field);
      field.value = prior?.value ?? field.defaultValue;
      if (prior) field.setSelectionRange(prior.start, prior.end);
      notify(field, 'Entrada recusada. ' + hint[field.dataset.numeric], true);
      event.stopImmediatePropagation();
      return;
    }
    notify(field);
    capture(field);
  });
  root.addEventListener('compositionend', ({ target: field }) => {
    if (field.matches('[data-numeric]')) field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  root.addEventListener('focusout', ({ target: field }) => {
    if (!field.matches('[data-numeric]') || field.hasAttribute('data-numeric-rejected')) return;
    try {
      const value = parsed(field, field.value);
      if (field.dataset.numeric === 'money') field.value = amountInput(value);
      if (field.dataset.numeric === 'percent') field.value = percentText(value);
      notify(field);
    } catch (error) {
      notify(field, error.message);
    }
  });
}
