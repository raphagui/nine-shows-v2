import { ARTISTS, ROLES, SPECIAL_FIELDS, amountInput, commercialValue, effectiveDate, formatDate,
  findShow, installmentBase, money, paymentText, status, uid } from './domain.mjs';
import { activeEntries, activePayments, balance, canEditProduction, canOpenFinance, canOpenProduction,
  entryName, externalDue, financeList, internal, knownPreviouslyPaid, legacyShared, paid, paymentDivergence,
  person, priorShows, productionList, productionModes, productionName, productionRecord, receiver,
  supervisors, totals } from './production.mjs';
import { badge, check, empty, esc, fact, field, heading, icon, input, localTime, normalize, option,
  select, seller } from './views.mjs';

const labels = { producao: 'Produção', financeiro: 'Financeiro' };
const amount = value => value == null ? 'A definir' : money(value);
const price = (label, key, value) => field(label, input(key, amountInput(value), 'inputmode="decimal" data-numeric="money" maxlength="23"'));
const noteField = (label, value = '') => field(label, '<textarea name="note" rows="2" maxlength="240">' + esc(value) + '</textarea>');
const hidden = (name, value) => input(name, value, 'type="hidden"');
const dateControl = (label, name, value = '') => field(label, input(name, value, 'inputmode="numeric" data-mask="date" maxlength="10" autocomplete="off"'));
const noProof = '<span class="help">Sem comprovante</span>';
const errorBox = '<p class="form-error" role="alert" hidden></p>';
const form = (kind, submit, body) => `<form class="context-form p02-form" data-operation="${kind}" novalidate>
  ${hidden('requestId', uid())}${body}${errorBox}<div class="actions"><button class="button primary">${submit}</button></div></form>`;
const editor = (label, contents, button = '') => `<details class="inline-edit r1-editor"><summary${button ? ' class="button ' + button + '"' : ''}>${label}</summary>${contents}</details>`;
const tag = (label, kind = 'neutral') => `<span class="badge ${kind}">${esc(label)}</span>`;
const when = at => new Date(at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const date = value => value ? formatDate(value) : 'A definir';
const productionStatus = (show, record) => {
  if (record.delivery) return ['Entregue', 'confirmed'];
  if (!internal(show)) return [productionName(show.productionAssignment), 'neutral'];
  if (status(show) !== 'confirmed') return ['Compromisso ' + ({ negotiation: 'em negociação', historical: 'histórico', postponed: 'adiado', canceled: 'cancelado', expired: 'expirado' }[status(show)] ?? 'em revisão'), 'neutral'];
  return ['Em produção', 'negotiation'];
};

export function operationList(state, ui, area) {
  const finance = area === 'financeiro';
  const scoped = finance ? financeList(state, ui.role) : productionList(state, ui.role);
  const operationState = show => {
    const record = productionRecord(state, show.id);
    if (finance) {
      const total = totals(record);
      if (total.due || total.pending) return 'review';
      return record.entries.length ? 'recorded' : 'empty';
    }
    return record.delivery ? 'delivered' : (internal(show) && status(show) === 'confirmed' ? 'open' : 'other');
  };
  const phaseLabels = finance ? { review: 'A pagar ou a conferir', recorded: 'Com registros', empty: 'Sem lançamentos' } :
    { open: 'Em produção', delivered: 'Entregue', other: 'Outras situações' };
  const query = normalize(ui.operationQuery.trim());
  const rows = scoped.filter(show =>
    (!ui.operationArtist || show.artist === ui.operationArtist) &&
    (!ui.operationStatus || operationState(show) === ui.operationStatus) &&
    (!query || normalize([show.title, show.artist, show.city].join(' ')).includes(query)))
    .sort((a, b) => (effectiveDate(a) || '9999').localeCompare(effectiveDate(b) || '9999') || (a.time || '99').localeCompare(b.time || '99'));
  const artists = ARTISTS.filter(artist => scoped.some(show => show.artist === artist));
  return heading(labels[area], finance ? 'Confira pagamentos, recebimentos e pendências por Show.' :
    ROLES[ui.role].artist ? 'Produção dos seus Shows.' : 'Equipe, despesas e prestação dos Shows no seu escopo.') +
    `<section class="panel commercial" aria-label="Shows de ${labels[area]}">
      <div class="commercial-filters p02-filters">
        <label class="search">${icon('search')}<input name="operationQuery" value="${esc(ui.operationQuery)}" type="search"
          placeholder="Buscar" aria-label="Buscar Show, artista ou cidade" data-filter></label>
        <div class="filters">
          ${select('operationArtist', option('', 'Todos os artistas', ui.operationArtist) + artists.map(artist => option(artist, artist, ui.operationArtist)).join(''), 'aria-label="Filtrar artista" data-filter')}
          ${select('operationStatus', [['', 'Todas as situações'], ...Object.entries(phaseLabels)].map(([key, title]) => option(key, title, ui.operationStatus)).join(''), 'aria-label="Filtrar situação do setor" data-filter')}
        </div>
      </div>
      ${rows.length ? `<table class="commercial-list"><thead><tr><th scope="col">Show / artista</th><th scope="col">Data do evento</th>
        <th scope="col">${finance ? 'Falta pagar' : 'Responsabilidade'}</th><th scope="col">Situação</th><th scope="col" class="row-arrow"><span class="sr-only">Abrir</span></th></tr></thead><tbody>
        ${rows.map(show => {
          const record = productionRecord(state, show.id);
          const total = totals(record);
          const url = '#'+area+'/'+esc(show.id);
          return `<tr class="commercial-row"><td class="row-title"><a href="${url}">${esc(show.title)}</a><small>${esc(show.artist)}${show.city ? ' · ' + esc(show.city) : ''}</small></td>
            <td class="commercial-date">${date(show.date)}<small>${localTime(show)}</small></td>
            <td class="${finance ? 'row-value' : 'row-client'}">${finance ? money(total.due) + (total.pending ? '<small>Há itens a conferir</small>' : '') : esc(productionName(show.productionAssignment))}</td>
            <td class="row-status">${finance ? tag(phaseLabels[operationState(show)]) : tag(...productionStatus(show, record))}</td>
            <td class="row-arrow"><a href="${url}" tabindex="-1" aria-hidden="true">${icon('right', 17)}</a></td></tr>`;
        }).join('')}</tbody></table>` : empty('Nenhum Show encontrado', !scoped.length && ROLES[ui.role].producer ?
        'Se você esperava um Show importado, peça ao Gestor ou ADMIN para conferir a responsabilidade na Produção.' :
        'Consulte os Shows da Agenda ou ajuste os filtros desta lista.') }
      <p class="table-foot">${rows.length} ${rows.length === 1 ? 'apresentação' : 'apresentações'}</p>
    </section>`;
}

function showContext(state, deal, show, role, finance) {
  const venue = state.venues.find(item => item.id === show.venueId);
  const evidence = deal.evidence.find(item => item.id === show.confirmedWith);
  const signalMissing = deal.evidence.some(item => item.type === 'signal' && item.check === 'missing' && item.scope.includes(show.id));
  const artist = ROLES[role].artist;
  const operationalContact = [show.venueTelephone || venue?.telephone, show.venueEmail || venue?.email,
    !show.contactSourceClientId && show.contact].filter(Boolean).join(' · ');
  return `<section class="panel edit-section r1-context">
    <h2 id="p02-context" tabindex="-1">Informações do Show</h2>
    <dl class="facts schedule-summary">
      ${fact('Data do evento', date(show.date), true)}
      ${fact('Apresentação', localTime(show) + (show.overnight ? '<small>Data efetiva · ' + date(effectiveDate(show)) + '</small>' : ''), true)}
      ${fact('Local', esc([venue?.name, show.city].filter(Boolean).join(' · ') || 'A definir'))}
      ${fact('Endereço', esc(show.address || 'A definir'))}
      ${!artist && operationalContact ? fact('Contato operacional', esc(operationalContact)) : ''}
      ${!artist ? fact('Ponte comercial', esc(seller(deal.owner))) : ''}
      ${artist ? fact('Meu valor autorizado', amount(show.artistValue)) : ''}
      ${!artist && evidence ? fact('Confirmação comercial', evidence.type === 'contract' ?
        'Contrato assinado de teste' + (finance ? '<small>' + esc(evidence.file) + '</small>' : '') : 'Sinal informado') : ''}
    </dl>
    ${signalMissing && !artist ? '<p class="notice">Sinal não localizado na conferência simulada. A confirmação comercial permanece.</p>' : ''}
  </section>`;
}

function negotiated(deal, show) {
  const packet = deal.shows.length > 1;
  return `<section class="panel edit-section">
    <h2 id="p02-terms" tabindex="-1">Termos negociados</h2>
    <dl class="facts">
      ${fact('Valor do Show', commercialValue(show) == null && packet ? 'Não atribuído' : amount(commercialValue(show)))}
      ${packet ? fact('Valor global do pacote', amount(deal.total)) : ''}
      ${show.composition?.fee != null ? fact('Cachê informado', money(show.composition.fee)) : ''}
      ${show.composition?.logistics != null ? fact('Logística informada', money(show.composition.logistics)) : ''}
      ${deal.terms ? fact('Condições acordadas', esc(deal.terms)) : ''}
      ${Object.entries(SPECIAL_FIELDS).filter(([key]) => deal.specialConditions?.[key]).map(([key, title]) => fact(title, esc(deal.specialConditions[key]))).join('')}
    </dl>
    ${deal.installments?.length ? `<section class="agreed-payments"><h3>Parcelas acordadas</h3>
      <ul>${deal.installments.map(item => '<li>' + paymentText(item, installmentBase(deal, show)) + '</li>').join('')}</ul></section>` : ''}
    ${deal.evidence.filter(item => item.type === 'signal' && item.scope.includes(show.id)).map(item =>
      `<p class="help">Sinal informado de ${money(item.amount)} em ${date(item.paidAt)} · ${item.check === 'missing' ? 'não localizado' : 'aguardando conferência'}</p>`).join('')}
  </section>`;
}

function assignment(show) {
  return editor('Alterar responsabilidade', form('assignment', 'Salvar responsabilidade',
    field('Responsabilidade de Produção', select('assignment', [
      ...Object.entries(productionModes), ...Object.entries(ROLES).filter(([, entry]) => entry.producer).map(([key, entry]) => [key, entry.name]),
    ].map(([id, title]) => option(id, title, show.productionAssignment ?? 'unassigned')).join('')))));
}

function proofLink(proof) {
  return proof?.data && /^data:(?:image\/(?:png|jpeg|webp)|application\/pdf|text\/plain);base64,[a-z0-9+/=]+$/i.test(proof.data)
    ? `<a class="button quiet" href="${esc(proof.data)}" download="${esc(proof.name)}">${icon('file', 15)} ${esc(proof.name)}</a>` : noProof;
}

function picker(state, key, label, id, legacy = '') {
  const current = person(state, id);
  return `<div data-person-picker class="r1-picker">
    ${field(label, input(key + 'Query', current?.name || legacy, 'type="search" autocomplete="off" data-person-query'))}
    ${hidden(key, id)}
    <div class="r1-matches" data-person-matches hidden></div>
    <div class="r1-picker-actions">
      <p class="help" data-person-summary>${current ? 'Selecionado: ' + esc(current.name) : ''}</p>
      <button type="button" class="button secondary" data-action="person-modal">Cadastrar novo profissional</button>
      <button type="button" class="button quiet" data-action="person-modal" data-person-edit hidden>Editar recebimento</button>
    </div>
  </div>`;
}

export function personDialog(profile, query = '') {
  const title = profile ? 'Editar recebimento' : 'Cadastrar novo profissional';
  return `<header class="modal-heading">
    <div><h2 id="person-title">${title}</h2><p>Use dados fictícios. O cadastro pode ser reutilizado em outros Shows.</p></div>
    <button class="button quiet modal-close" type="button" data-action="close-overlay" aria-label="Fechar cadastro">${icon('close')}</button>
  </header>
  <form class="catalog-form context-form" autocomplete="off" novalidate>
    ${hidden('requestId', uid())}
    ${profile ? '<p><strong>' + esc(profile.name) + '</strong></p>' :
      field('Nome da pessoa ou empresa', input('name', query, 'maxlength="100" autocomplete="off"'))}
    <div class="field-grid">
      ${field('Meio de recebimento', select('destinationType',
        [['pix', 'Pix'], ['other', 'Outro meio']].map(([id, title]) => option(id, title, profile?.destinationType ?? 'pix')).join('')))}
      ${field('Chave Pix ou dado de recebimento (opcional)', input('destination', profile?.destination, 'maxlength="140" autocomplete="off" autocapitalize="off" spellcheck="false"'))}
    </div>
    <p class="form-error" role="alert" hidden></p>
    <div class="actions"><button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
      <button class="button primary">${profile ? 'Salvar recebimento' : 'Salvar e selecionar'}</button></div>
  </form>`;
}

function costForm(state, kind, entry = {}) {
  const team = kind === 'team';
  return form('entry', team ? 'Salvar profissional' : 'Salvar despesa', `
    ${hidden('kind', kind)}${hidden('id', entry.id)}
    ${team ? picker(state, 'personId', 'Nome do profissional', entry.personId, entry.recipient) :
      field('Descrição da despesa', input('description', entry.description, 'maxlength="120"'))}
    <div class="field-grid">
      ${team ? field('Função', input('description', entry.description, 'maxlength="120"')) : ''}
      ${price(team ? 'Remuneração' : 'Valor da despesa', 'amount', entry.amount)}
    </div>
    ${team ? editor('Outra pessoa recebe este pagamento', picker(state, 'receiverId', 'Nome de quem recebe', entry.receiverId,
      entry.personId ? entry.recipient : '')) : picker(state, 'receiverId', 'Quem deve receber?', entry.receiverId, entry.recipient)}
    ${noteField('Observação (opcional)', entry.note)}
    ${!team ? field('Comprovante fictício (opcional)', '<input type="file" name="receiptFile" accept=".png,.jpg,.jpeg,.webp,.pdf,.txt">') +
      check('sampleProof', false, 'Usar recibo sintético de exemplo') +
      (entry.proof ? check('clearProof', false, 'Excluir comprovante do lançamento') : '') : ''}
  `);
}

function importEditor(state, show, role) {
  const sources = priorShows(state, show, role);
  if (!sources.length) return '';
  return editor('Reaproveitar equipe anterior', `
    <p class="help">Selecione as pessoas. Os valores ficam em branco por padrão.</p>
    ${sources.map(source => editor(esc(source.title) + ' · ' + date(source.date), form('import', 'Adicionar selecionados', `
      ${hidden('source', source.id)}
      <fieldset class="scope"><legend>Pessoas de ${esc(source.title)}</legend>
        ${activeEntries(productionRecord(state, source.id)).filter(item => item.kind === 'team').map(item =>
          check('entry', false, esc(entryName(state, item) + (item.description ? ' · ' + item.description : '')), 'value="' + esc(item.id) + '"')).join('')}
      </fieldset>
      ${check('copyAmounts', false, 'Trazer também os valores para editar nesta ficha')}
    `))).join('')}`, 'secondary');
}

function paymentStatus(state, entry) {
  const due = balance(entry);
  if (!externalDue(entry)) return ['Já pago · registro anterior', 'confirmed'];
  if (paymentDivergence(entry)) return ['Diferença a conferir', 'attention'];
  if (!receiver(state, entry) || due == null) return ['Dados a conferir', 'attention'];
  if (!due) return [paid(entry) ? 'Pago' : 'Sem valor a pagar', 'confirmed'];
  return paid(entry) ? ['Pago em parte', 'negotiation'] : ['A pagar', 'neutral'];
}

const isNine = profile => profile?.id === 'nine-organization' || profile?.name.toLocaleLowerCase('pt-BR') === 'nine shows';

function paymentForm(state, entry, { prior, already = false } = {}) {
  const expected = receiver(state, entry);
  const own = isNine(expected);
  const outstanding = balance(entry);
  const suggestion = outstanding > 0n ? outstanding : null;
  return form('payment', prior ? 'Salvar correção' : 'Confirmar registro', `
    ${hidden('entryId', entry.id)}${hidden('paymentId', prior?.id)}
    ${hidden('already', already ? '1' : '')}
    <div class="field-grid">
      ${price('Valor pago', 'amount', prior?.amount ?? suggestion)}
      ${dateControl('Data do pagamento', 'date', prior ? date(prior.date) : '')}
      ${prior ? '' : field('Quem recebeu o pagamento?', input('recipient', own ? '' : expected?.name, 'maxlength="120" autocomplete="off"'))}
      ${prior ? '' : field('Pix ou destino usado (opcional)', input('destination', own ? '' : expected?.destination,
        'maxlength="140" autocomplete="off" autocapitalize="off" spellcheck="false"'))}
    </div>
    ${prior ? noteField('Motivo da correção') :
      '<p class="help">Confirme o valor, a data e quem recebeu. Registre aqui somente um pagamento que ocorreu.</p>'}
    ${!prior && expected?.previous && suggestion ? '<p class="notice">Os dados de recebimento mudaram. Confira o destino utilizado.</p>' : ''}
  `);
}

function paymentVersion(payment) {
  return `<strong>${money(payment.amount)} · ${date(payment.date)}</strong>
    <p>${esc(payment.recipient)}${payment.destination ? ' · ' + esc(payment.destination) : ''}
    ${payment.already ? ' · Registro de pagamento já realizado' : ''}</p>
    <small>${esc(seller(payment.by))} · ${when(payment.at)}${payment.note ? ' · ' + esc(payment.note) : ''}</small>`;
}

function paymentHistory(state, entry) {
  const name = receiver(state, entry)?.name;
  return editor('Histórico de pagamentos', '<ol class="timeline">' + entry.payments.map(payment => {
    const previous = [];
    for (let version = payment.previous; version; version = version.previous) previous.push('<li>' + paymentVersion(version) + '</li>');
    return `<li>${paymentVersion(payment)}
      ${previous.length ? editor('Versões anteriores', '<ol class="timeline">' + previous.join('') + '</ol>') : ''}
      ${payment.voided ? '<p class="notice">Anotação desfeita · ' + esc(seller(payment.voided.by)) + ' · ' + when(payment.voided.at) + ' · ' + esc(payment.voided.note) + '</p>' :
        (payment.divergence ? '<p class="notice">Pagamento a outro destinatário. O valor devido a ' + esc(name || 'quem deve receber') + ' continua em aberto.</p>' : '') +
        editor('Corrigir pagamento', paymentForm(state, entry, { prior: payment })) +
        (!payment.divergence ? editor('Desfazer registro', form('payment-undo', 'Desfazer apenas a anotação',
          hidden('entryId', entry.id) + hidden('paymentId', payment.id) + noteField('Motivo') +
          check('onlyWrongRecord', false, 'Este pagamento não ocorreu para esta pessoa neste item. Estou corrigindo somente a anotação.'))) : '')}
    </li>`;
  }).join('') + '</ol>');
}

function costHistory(state, entry) {
  return editor('Histórico do lançamento', `<ol class="timeline">
    <li><strong>${labels[entry.origin.area]}</strong><small>${esc(seller(entry.origin.by))} · ${when(entry.origin.at)}</small>
      ${entry.origin.fromShow ? '<p>Equipe reaproveitada</p>' : ''}</li>
    ${entry.revisions.map(item => `<li><strong>Versão anterior</strong><small>${esc(seller(item.by))} · ${when(item.at)}</small>
      <p>${esc(entryName(state, { ...entry, ...item.previous }))} · ${amount(item.previous.amount)}${item.previous.note ? ' · ' + esc(item.previous.note) : ''}</p></li>`).join('')}
    </ol>${entry.note ? '<p>' + esc(entry.note) + '</p>' : ''}${entry.proof ? proofLink(entry.proof) : ''}`);
}

function rowTools(state, entry, editable, finance) {
  return `<details class="r1-row-tools">
    <summary class="button quiet" aria-label="Mais ações · ${esc(entryName(state, entry) || 'Lançamento')}">Mais ações ${icon('down', 13)}</summary>
    <div class="r1-tool-panel">
      ${editable ? editor('Editar', costForm(state, entry.kind, entry)) : ''}
      ${editable && externalDue(entry) && !entry.shared && entry.funding !== 'refund' && !activePayments(entry).length ?
        editor('Excluir lançamento', form('remove', 'Excluir lançamento', hidden('entryId', entry.id) + noteField('Motivo da exclusão'))) : ''}
      ${finance && externalDue(entry) && !isNine(receiver(state, entry)) ? editor('Registrar pagamento já realizado', paymentForm(state, entry, { already: true })) : ''}
      ${finance && entry.payments.length ? paymentHistory(state, entry) : ''}
      ${costHistory(state, entry)}
    </div>
  </details>`;
}

function productionCosts(state, record, show, role, kind, editable) {
  const team = kind === 'team';
  const artist = ROLES[role].artist;
  if (artist && !team) return '';
  const entries = activeEntries(record).filter(entry => entry.kind === kind);
  const total = totals(record);
  return `<section class="panel edit-section r1-costs">
    <div class="section-head r1-section-head">
      <div><h2 id="p02-${kind}" tabindex="-1">${team ? 'Equipe' : 'Despesas'}</h2>
        ${artist ? '' : '<p>' + money(team ? total.team : total.expenses) + ' registrados</p>'}</div>
      ${editable ? editor(team ? 'Adicionar profissional' : 'Adicionar despesa', costForm(state, kind), 'primary') : ''}
    </div>
    ${entries.length ? `<ul class="r1-cost-list" aria-label="${team ? 'Equipe do Show' : 'Despesas do Show'}">${entries.map(entry => {
      const payee = receiver(state, entry);
      const sub = team ? entry.description : payee?.name || 'Quem recebe a definir';
      return `<li class="p02-entry r1-cost-row" data-entry="${esc(entry.id)}">
        <div><h3>${esc(entryName(state, entry))}</h3>${sub ? '<p class="help">' + esc(sub) + '</p>' : ''}
          ${!artist && team && payee?.name && payee.name !== entryName(state, entry) ? '<p class="help">Recebe: ' + esc(payee.name) + '</p>' : ''}</div>
        ${artist ? '' : '<strong>' + amount(entry.amount) + '</strong>'}
        ${artist ? '' : rowTools(state, entry, editable, false)}
      </li>`;
    }).join('')}</ul>` : '<p class="help">' + (team ? 'Nenhum profissional registrado.' : 'Nenhuma despesa registrada.') + '</p>'}
    ${team && editable ? importEditor(state, show, role) : ''}
  </section>`;
}

function financeLedger(state, record) {
  const rows = activeEntries(record);
  return `<section class="panel edit-section r1-costs">
    <div class="section-head r1-section-head"><div><h2 id="p02-payments" tabindex="-1">Pagamentos e reembolsos</h2>
      <p>Registre pagamentos ocorridos e confira o saldo de cada item.</p></div>
      <div class="r1-add-actions">${editor('Adicionar profissional', costForm(state, 'team'), 'secondary')}
        ${editor('Adicionar despesa', costForm(state, 'expense'), 'secondary')}</div></div>
    ${rows.length ? `<div class="r1-ledger-heading" aria-hidden="true"><span>Quem recebe / motivo</span><span>Valor</span><span>Pago</span><span>Falta pagar</span><span>Situação e ações</span></div>
      <ul class="r1-cost-list" aria-label="Pagamentos por lançamento">${rows.map(entry => {
        const who = receiver(state, entry);
        const due = balance(entry);
        const itemPaid = externalDue(entry) ? paid(entry) : knownPreviouslyPaid(entry);
        const entryBalance = due == null ? (externalDue(entry) ? 'A definir' : money(0)) : money(due > 0n ? due : 0n);
        const reason = entry.kind === 'team' ? [entry.description || 'Equipe', who?.name !== entryName(state, entry) ? entryName(state, entry) : ''].filter(Boolean).join(' · ') : entry.description;
        return `<li class="p02-entry r1-ledger-row" data-entry="${esc(entry.id)}">
          <div class="r1-recipient"><h3>${esc(who?.name || 'Quem recebe a definir')}</h3><p class="help">${esc(reason)}</p>
            ${who?.destination ? '' : who && externalDue(entry) ? '<p class="help">Dados de recebimento a confirmar</p>' : ''}</div>
          <dl class="r1-amounts"><div><dt>Valor</dt><dd>${amount(entry.amount)}</dd></div>
            <div><dt>Pago</dt><dd>${amount(itemPaid)}</dd></div><div><dt>Falta pagar</dt><dd>${entryBalance}</dd></div></dl>
          <div class="r1-payment-actions">${tag(...paymentStatus(state, entry))}
            ${due < 0n ? '<p class="help">Excedente ' + money(-due) + '</p>' : ''}
            ${externalDue(entry) && due !== 0n && !(due < 0n) ?
              editor(isNine(who) ? 'Registrar pagamento já realizado' : 'Registrar pagamento', paymentForm(state, entry, { already: isNine(who) }), 'primary') : ''}
            ${rowTools(state, entry, true, true)}
          </div>
        </li>`;
      }).join('')}</ul>` : '<p class="help">Os lançamentos de Produção aparecem aqui. Você também pode adicionar um custo nesta ficha.</p>'}
  </section>`;
}

function receipts(record) {
  return `<section class="panel edit-section"><div class="section-head r1-section-head"><div><h2 id="p02-receipts" tabindex="-1">Recebimentos</h2>
    <p>Dinheiro recebido no cenário de teste. Sinais informados seguem na conferência comercial.</p></div>
    ${editor('Registrar recebimento', form('cash-note', 'Salvar recebimento', `
      ${hidden('kind', 'receipts')}<div class="field-grid">${price('Valor', 'amount')}${dateControl('Data do fato', 'date')}</div>
      ${noteField('Descrição do fato')}`), 'secondary')}</div>
    ${record.receipts.length ? '<ul class="timeline">' + record.receipts.map(item => `<li><strong>${money(item.amount)} · ${date(item.date)}</strong>
      <p>${esc(item.note)} · ${esc(seller(item.by))}</p></li>`).join('') + '</ul>' : ''}
  </section>`;
}

function deliveryBlock(state, show, record, editable, artist) {
  const delivery = record.delivery;
  return `<section class="panel edit-section">
    <h2 id="p02-delivery" tabindex="-1">Prestação de Produção</h2>
    ${delivery ? `<p>${tag('Entregue', 'confirmed')} ${artist ? '' : '<strong>' + money(delivery.cost) + '</strong>'}</p>
      <p class="help">${esc(seller(delivery.by))} · ${when(delivery.at)}${!artist && delivery.unknown ? ' · ' + delivery.unknown + ' valor(es) a definir na entrega' : ''}</p>
      ${!artist && delivery.entries.length ? editor('Ver entrega original', `<ul class="timeline">${delivery.entries.map(entry =>
        `<li><strong>${esc(entry.nameAtDelivery || entryName(state, entry))} · ${amount(entry.amount)}</strong><p>${labels[entry.origin.area]} · ${esc(seller(entry.origin.by))}</p></li>`).join('')}</ul>`) : ''}` :
      `<p class="help">${internal(show) ? 'A prestação ainda não foi entregue.' : esc(productionName(show.productionAssignment)) + '.'}</p>`}
    ${editable ? editor('Concluir prestação', form('delivery', 'Entregar ao Financeiro',
      '<p>Confirme a entrega dos lançamentos deste Show. Total conhecido <strong>' + money(totals(record).cost) + '</strong>.</p>'), 'primary') : ''}
  </section>`;
}

function summaryAmounts(record, finance) {
  const total = totals(record);
  const received = record.receipts.reduce((sum, item) => sum + BigInt(item.amount), 0n);
  return `<section class="panel edit-section p02-totals r1-totals" aria-label="Resumo de valores">
    <dl class="facts">
      ${fact('Custo conhecido', money(total.cost), true)}
      ${finance ? fact('Pago registrado', money(total.paid + total.previouslyPaid), true) +
        fact('Falta pagar conhecido', money(total.due), true) + fact('Recebido registrado', money(received), true) :
        fact('Equipe', money(total.team)) + fact('Despesas', money(total.expenses))}
    </dl>
    ${finance && total.pending ? '<p class="notice">' + total.pending + ' item(ns) a conferir. Veja a situação em cada lançamento.</p>' :
      total.unknown ? '<p class="help">Há valores a definir.</p>' : ''}
  </section>`;
}

function operationHistory(show, record, artist) {
  const scheduleLabels = ['Horário e data ajustados', 'Apresentação reagendada', 'Responsabilidade de Produção alterada'];
  const commercial = show.history.filter(item => scheduleLabels.includes(item.label) ||
    /adiada|cancelada|local|data.*ocorrido/i.test(item.label)).map(item => ({
      ...item, detail: item.operationalDetail || (scheduleLabels.includes(item.label) ? item.detail : ''),
    }));
  const entries = [...commercial, ...(artist ? [] : record.history)].sort((a, b) => b.at.localeCompare(a.at));
  if (!entries.length) return '';
  return `<section class="panel edit-section">${editor('Histórico do Show', `<ol class="timeline">
    ${entries.map(item => `<li><strong>${esc(item.label)}</strong><small>${esc(seller(item.by))} · ${when(item.at)}</small>
      ${item.detail && !artist ? '<p>' + esc(item.detail) + '</p>' : ''}</li>`).join('')}
    </ol>`)}</section>`;
}

function legacyPanel(state, show, record) {
  const shared = legacyShared(state, show.id);
  if (!shared.length && !record.resources.length) return '';
  return `<section class="panel edit-section"><h2>Conciliação de registros anteriores</h2>
    <p class="help">Consulte os registros preservados da P02 antes de ajustar custos ou pagamentos relacionados.</p>
    ${editor('Ver registros da P02', `<ul class="timeline">${shared.map(({ origin, entry }) => `<li>
      <strong>${esc(entry.description)} · ${amount(entry.amount)}</strong>
      <p>Origem: ${esc(findShow(state, origin)?.show.title)} (${amount(entry.shared.own)}) ·
        ${esc(findShow(state, entry.shared.target)?.show.title)} (${amount(entry.shared.other)})</p>
      ${entry.allocations?.map(version => `<p>${esc(seller(version.by))} · ${when(version.at)}${version.previous ?
        ' · Antes: ' + esc(findShow(state, version.previous.target)?.show.title) + ' · ' + amount(version.previous.own) + ' / ' + amount(version.previous.other) : ''}</p>`).join('') ?? ''}
      ${entry.payments.map(payment => '<p>' + paymentVersion(payment) + '</p>').join('')}
      </li>`).join('')}
      ${record.resources.map(item => `<li><strong>Disponibilizado · ${money(item.amount)}</strong><p>${date(item.date)} · ${esc(item.note)} · ${esc(seller(item.by))}</p></li>`).join('')}
    </ul>`)}
  </section>`;
}

export function operationDetail(state, ui, area, deal, show) {
  const finance = area === 'financeiro';
  const artist = ROLES[ui.role].artist;
  const record = productionRecord(state, show.id);
  const editable = canEditProduction(state, show, ui.role);
  return `<a href="#${area}" class="back-link">${icon('left', 16)} ${labels[area]}</a>
    <header class="page-heading detail-intro"><div><div class="titleline"><h1 tabindex="-1">${esc(show.title)}</h1>${badge(status(show))}</div>
      <p>${esc(show.artist)} · ${date(show.date)} · ${localTime(show)} · ${esc(productionName(show.productionAssignment))}</p></div>
      <div class="detail-actions"><a class="button secondary" href="#resumo/${esc(show.id)}">Ver resumo na Agenda</a>
        ${finance && canOpenProduction(ui.role, show) ? '<a class="button secondary" href="#producao/' + esc(show.id) + '">Abrir Produção</a>' : ''}
        ${!finance && canOpenFinance(ui.role, show) ? '<a class="button secondary" href="#financeiro/' + esc(show.id) + '">Abrir Financeiro</a>' : ''}</div>
    </header>
    <div class="r1-stack">
      ${!artist ? summaryAmounts(record, finance) : ''}
      <nav class="r1-section-links" aria-label="Seções desta ficha">
        <button type="button" class="button quiet" data-action="operation-jump" data-section="p02-context">Dados do Show</button>
        ${finance ? '<button type="button" class="button quiet" data-action="operation-jump" data-section="p02-terms">Acordo comercial</button>' +
          '<button type="button" class="button quiet" data-action="operation-jump" data-section="p02-receipts">Ir para recebimentos</button>' : ''}
        <button type="button" class="button quiet" data-action="operation-jump" data-section="p02-delivery">Ir para prestação</button>
      </nav>
      ${!finance && supervisors(ui.role) ? `<section class="panel edit-section">
        ${show.productionAssignment == null || show.productionAssignment === 'unassigned' ? '<p class="notice">Produção sem responsável. Defina o vínculo para disponibilizar o Show à equipe.</p>' : ''}
        ${assignment(show)}</section>` : ''}
      ${finance ? financeLedger(state, record) + receipts(record) + legacyPanel(state, show, record) :
        productionCosts(state, record, show, ui.role, 'team', editable) + productionCosts(state, record, show, ui.role, 'expense', editable)}
      ${deliveryBlock(state, show, record, !finance && editable, artist)}
      <div class="r1-show-info">${showContext(state, deal, show, ui.role, finance)}${finance ? negotiated(deal, show) : ''}</div>
      ${operationHistory(show, record, artist)}
    </div>`;
}
