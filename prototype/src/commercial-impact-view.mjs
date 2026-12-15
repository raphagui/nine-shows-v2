const panels = new WeakMap();

export function commercialConfirmation(form, submitter) {
  return submitter?.matches('[data-confirm-commercial-impact]') ? panels.get(form)?.token : undefined;
}

export function showCommercialImpact(form, errorBox, error) {
  panels.get(form)?.clear();
  const impact = error.commercialImpact;
  if (!impact) return false;

  const panel = document.createElement('div');
  panel.className = 'commercial-impact';
  panel.dataset.commercialImpact = '';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Impacto financeiro');
  const title = document.createElement('strong');
  title.textContent = impact.token ? 'Alteração com impacto financeiro' : 'Este fechamento precisa de revisão';
  panel.append(title);

  if (impact.lines?.length) {
    const list = document.createElement('ul');
    for (const line of impact.lines) {
      const item = document.createElement('li');
      item.textContent = line;
      list.append(item);
    }
    panel.append(list);
  }

  const description = document.createElement('p');
  description.textContent = impact.token
    ? 'Os registros anteriores serão preservados. O Financeiro deve conferir os efeitos desta alteração.'
    : error.message;
  panel.append(description);

  const originalButtons = [...form.elements].filter(element => element.type === 'submit' && !element.hidden && !element.disabled);
  const clear = () => {
    panel.remove();
    panels.delete(form);
    form.removeEventListener('input', clear);
    for (const button of originalButtons) {
      button.hidden = false;
      button.disabled = false;
    }
  };
  for (const button of originalButtons) {
    button.hidden = true;
    button.disabled = true;
  }
  panels.set(form, { token: impact.token, clear });
  form.addEventListener('input', clear, { once: true });

  if (impact.token) {
    const actions = document.createElement('div');
    actions.className = 'draft-guard-actions';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'button secondary small';
    back.textContent = 'Voltar à edição';
    back.onclick = () => {
      clear();
      originalButtons[0]?.focus();
    };
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'button primary small';
    submit.dataset.confirmCommercialImpact = '';
    submit.textContent = 'Confirmar e salvar';
    actions.append(back, submit);
    panel.append(actions);
  } else if (impact.reviewHref) {
    const link = document.createElement('a');
    link.className = 'button secondary small';
    link.href = impact.reviewHref;
    link.textContent = 'Abrir ficha financeira';
    link.onclick = () => form.closest('dialog')?.close();
    panel.append(link);
  }

  errorBox.hidden = true;
  errorBox.after(panel);
  panel.tabIndex = -1;
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: 'nearest' });
  return true;
}
