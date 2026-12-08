import { position } from './settlement.mjs';
import { settlementPanel } from './settlement-views.mjs';
import { ARTISTS, ROLES, SPECIAL_FIELDS, amountInput, commercialValue, effectiveDate, formatDate,
  findShow, installmentBase, money, paymentText, status, uid } from './domain.mjs';
import { activeEntries, activePayments, balance, canDeliverProduction, canEditCosts, canOpenFinance, canOpenProduction,
  directPaymentQuote, entryName, externalDue, externalProduction, financeList, internal, knownPreviouslyPaid, legacyShared, paid, paymentDivergence,
  person, peopleCatalog, priorShows, productionList, productionModes, productionName, productionRecord, receiver,
  supervisors, totals } from './production.mjs';
import { badge, check, empty, esc, fact, field, heading, icon, input, localTime, localToday, normalize, option,
  rowMenu, select, seller } from './views.mjs';

import { accountReceipts, eligibleForSignal, receiptBooks, receiptHolder, receiptKey } from './receipts.mjs';
import { receiptLink, signalScope, showSignals, signalLabel } from './signals.mjs';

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
  const accounts = new Map();
  function economicBalances(show) {
    if (!finance || !show.economicTerms?.length) return null;
    if (!accounts.has(show.id)) {
      const p=position(state,show.id);
      accounts.set(show.id,{
        due:p.rows.reduce((n,r)=>n+(r.remaining > 0n ? r.remaining : 0n),0n),
        paid:p.rows.reduce((n,r)=>n+r.paid,0n),
        issues:p.issues.length,
      });
    }
    return accounts.get(show.id);
  }
  const operationState = show => {
    const record = productionRecord(state, show.id);
    if (finance) {
      if (show.financialReview) return 'revising';
      if (show.closures?.length) return 'closed';
      const econ=economicBalances(show);
      if (econ?.due) return econ.paid ? 'partial' : 'due';
      if (econ && !econ.issues) return 'ready';
      if (econ && !activeEntries(record).length) return 'review';
      const total = totals(record);
      if (!activeEntries(record).length) return 'empty';
      if (total.pending) return 'review';
      if (total.due) return total.paid ? 'partial' : 'due';
      return total.paid || total.previouslyPaid ? 'paid' : 'zero';
    }
    return record.delivery ? 'delivered' : (internal(show) && status(show) === 'confirmed' ? 'open' : 'other');
  };
  const phaseLabels = finance ? { closed:'Fechado', revising:'Em revisão', ready:'Apto a fechar', due: 'A pagar', partial: 'Pago em parte', paid: 'Custos pagos', zero: 'Saldo zero conhecido', review: 'Dados a conferir', empty: 'Sem lançamentos' } :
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
    `<section class="panel commercial r2-shows" aria-label="Shows de ${labels[area]}">
      <div class="commercial-filters p02-filters">
        <label class="search">${icon('search')}<input name="operationQuery" value="${esc(ui.operationQuery)}" type="search"
          placeholder="Buscar" aria-label="Buscar Show, artista ou cidade" data-filter></label>
        <div class="filters">
          ${select('operationArtist', option('', 'Todos os artistas', ui.operationArtist) + artists.map(artist => option(artist, artist, ui.operationArtist)).join(''), 'aria-label="Filtrar artista" data-filter')}
          ${select('operationStatus', [['', 'Todas as situações'], ...Object.entries(phaseLabels)].map(([key, title]) => option(key, title, ui.operationStatus)).join(''), 'aria-label="Filtrar situação do setor" data-filter')}
        </div>
      </div>
      ${rows.length ? `<table class="commercial-list"><thead><tr><th scope="col">Artista / Show</th><th scope="col">Data do evento</th>
        <th scope="col">${finance ? 'Falta pagar' : 'Responsabilidade'}</th><th scope="col">Situação</th><th scope="col" class="row-arrow"><span class="sr-only">Abrir</span></th></tr></thead><tbody>
        ${rows.map(show => {
          const record = productionRecord(state, show.id);
          const total = totals(record);
          const url = '#'+area+'/'+esc(show.id);
          return `<tr class="commercial-row"><td class="row-title"><small class="r2-artist">${esc(show.artist)}</small><a href="${url}">${esc(show.title)}</a>${show.city ? '<small>' + esc(show.city) + '</small>' : ''}</td>
            <td class="commercial-date">${date(show.date)}<small>${localTime(show)}</small></td>
            <td class="${finance ? 'row-value' : 'row-client'}">${finance ? (operationState(show) === 'empty' ? '—' : money(total.due+(economicBalances(show)?.due ?? 0n))) + (total.pending ? '<small>Saldo conhecido</small>' : '') : esc(productionName(show.productionAssignment))}</td>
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
  const signals = showSignals(deal, show.id);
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
    ${!artist && signals.some(item => item.status === 'missing') ?
      '<p class="notice">Sinal não localizado. A confirmação comercial permanece.</p>' : ''}
  </section>`;
}

function negotiated(deal, show, receiptsVisible) {
  const packet = deal.shows.length > 1;
  return `<section class="panel edit-section">
    <h2 id="p02-terms" tabindex="-1">Termos negociados</h2>
    <dl class="facts">
      ${fact('Valor do Show', commercialValue(show) == null && packet ? 'Não atribuído' : amount(commercialValue(show)))}
      ${packet && !receiptsVisible ? fact('Valor global do pacote', amount(deal.total)) : ''}
      ${show.composition?.fee != null ? fact('Cachê informado', money(show.composition.fee)) : ''}
      ${show.composition?.logistics != null ? fact('Logística informada', money(show.composition.logistics)) : ''}
      ${deal.terms ? fact('Condições acordadas', esc(deal.terms)) : ''}
      ${Object.entries(SPECIAL_FIELDS).filter(([key]) => show.specialConditions?.[key]).map(([key,title]) => fact(title+' · '+esc(show.artist), esc(show.specialConditions[key]))).join('')}
      ${Object.entries(SPECIAL_FIELDS).filter(([key]) => deal.specialConditions?.[key]).map(([key, title]) => fact(title, esc(deal.specialConditions[key]))).join('')}
    </dl>
    ${deal.installments?.length ? `<section class="agreed-payments"><h3>Parcelas acordadas</h3>
      <ul>${deal.installments.map(item => '<li>' + paymentText(item, installmentBase(deal, show)) + '</li>').join('')}</ul></section>` : ''}
    ${showSignals(deal, show.id).map(item =>
      `<p class="help">Sinal informado de ${money(item.evidence.amount)} em ${date(item.evidence.paidAt)} · ${signalLabel(item)}</p>`).join('')}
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

function picker(state, key, label, id, legacy = '', entry = null) {
  const current = person(state, id);
  const suggestions = 'suggestions-' + uid();
  return `<div data-person-picker ${entry ? 'data-eventual' : ''} class="r1-picker">
    ${field(label, input(key + 'Query', current?.name || legacy, 'type="search" autocomplete="off" data-person-query aria-controls="' + suggestions + '"'))}
    ${hidden(key, id)}
    <div class="r1-matches" id="${suggestions}" data-person-matches role="group" aria-label="Sugestões de nomes" hidden></div>
    ${entry ? `<div class="field-grid r2-eventual"${current ? ' hidden' : ''}>
      ${field('Meio de recebimento', select('costDestinationType', [
        option('pix', 'Pix', entry.destinationType || 'pix'), option('other', 'Outro meio', entry.destinationType),
      ].join('')))}
      ${field('Pix ou dado de recebimento (opcional)', input('costDestination', entry.destination,
        'autocomplete="off" maxlength="140" autocapitalize="off" spellcheck="false"'))}
    </div>` : ''}
    <div class="r1-picker-actions">
      <p class="help" data-person-summary>${current ? 'Selecionado: ' + esc(current.name) : ''}</p>
      <button type="button" class="button secondary" data-action="person-modal" data-person-create${entry ? ' hidden' : ''}>${entry ? 'Salvar no cadastro' : 'Cadastrar novo profissional'}</button>
      <button type="button" class="button quiet" data-action="person-modal" data-person-edit hidden>Editar recebimento</button>
    </div>
  </div>`;
}

export function personDialog(profile, query = '', suggestion = {}) {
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
        [['pix', 'Pix'], ['other', 'Outro meio']].map(([id, title]) => option(id, title, profile?.destinationType ?? suggestion.destinationType ?? 'pix')).join('')))}
      ${field('Chave Pix ou dado de recebimento (opcional)', input('destination', profile?.destination ?? suggestion.destination, 'maxlength="140" autocomplete="off" autocapitalize="off" spellcheck="false"'))}
    </div>
    <p class="form-error" role="alert" hidden></p>
    <div class="actions"><button type="button" class="button secondary" data-action="close-overlay">Cancelar</button>
      <button class="button primary">${profile ? 'Salvar recebimento' : 'Salvar e selecionar'}</button></div>
  </form>`;
}

function costForm(state, kind, entry = {}, external = false, financial = false) {
  const team = kind === 'team';
  return form('entry', team ? 'Salvar profissional' : 'Salvar despesa', `
    ${hidden('kind', kind)}${hidden('id', entry.id)}
    ${team ? picker(state, 'personId', 'Nome do profissional', entry.personId, entry.recipient) :
      field('Descrição da despesa', input('description', entry.description, 'maxlength="120"'))}
    <div class="field-grid">
      ${team ? field('Função', input('description', entry.description, 'maxlength="120"')) : ''}
      ${price(team ? 'Remuneração' : 'Valor da despesa', 'amount', entry.amount)}
    </div>
    ${team ? `<details class="inline-edit"${entry.receiverId || (entry.personId && entry.recipient) ? ' open' : ''}>
      <summary>Outra pessoa recebe este pagamento</summary>
      ${picker(state, 'receiverId', 'Nome de quem recebe', entry.receiverId, entry.personId ? entry.recipient : '', entry)}</details>` :
      picker(state, 'receiverId', 'Quem deve receber?', entry.receiverId, entry.recipient, entry)}
    ${!team && (financial || entry.classifications?.at(-1)?.category !== 'external') ? field('Finalidade no Show', select('costCategory', [
      ['own','Despesa do Show'],['logistics','Logística do Show'],['unknown','A conferir'],...(financial ? [['external','Pago diretamente pelo contratante']] : [])
    ].map(([value,label]) => option(value,label,entry.classifications?.at(-1)?.category ?? (entry.id ? 'unknown' : 'own'))).join(''))) : ''}
    ${noteField('Observação (opcional)', entry.note)}
    ${external ? check('nineCost', false, 'A Nine é responsável por este custo específico.') : ''}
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
  if (entry.classifications?.at(-1)?.category === 'external') return ['Pago pelo contratante', 'neutral'];
  if (!externalDue(entry)) return ['Já pago · registro anterior', 'confirmed'];
  if (paymentDivergence(entry)) return ['Diferença a conferir', 'attention'];
  if (!receiver(state, entry) || due == null) return ['Dados a conferir', 'attention'];
  if (!due) return [paid(entry) ? 'Pago' : 'Sem valor a pagar', 'confirmed'];
  return paid(entry) ? ['Pago em parte', 'negotiation'] : ['A pagar', 'neutral'];
}

const isNine = profile => profile?.id === 'nine-organization' || profile?.name.toLocaleLowerCase('pt-BR') === 'nine shows';

function paymentForm(state, entry, { prior, already = false, partial = false } = {}) {
  const expected = receiver(state, entry);
  const own = isNine(expected);
  const outstanding = balance(entry);
  const suggestion = outstanding > 0n ? outstanding : null;
  return form('payment', prior ? 'Salvar correção' : 'Confirmar registro', `
    ${hidden('entryId', entry.id)}${hidden('paymentId', prior?.id)}
    ${hidden('already', already ? '1' : '')}${hidden('partial', partial ? '1' : '')}
    <div class="field-grid">
      ${price('Valor pago', 'amount', prior?.amount ?? suggestion)}
      ${dateControl('Data do pagamento', 'date', date(prior?.date || localToday()))}
      ${field('Quem recebeu o pagamento?', input('recipient', prior?.recipient ?? (own ? '' : expected?.name), 'maxlength="120" autocomplete="off"'))}
      ${field('Meio usado', select('destinationType',
        [option('pix', 'Pix', prior?.destinationType || expected?.destinationType || 'pix'), option('other', 'Outro meio', prior?.destinationType ?? expected?.destinationType)].join('')))}
      ${field('Pix ou destino usado (opcional)', input('destination', prior?.destination ?? (own ? '' : expected?.destination),
        'maxlength="140" autocomplete="off" autocapitalize="off" spellcheck="false"'))}
    </div>
    ${prior ? noteField('Motivo da correção') :
      noteField('Observação (opcional)') + '<p class="help">Registre um pagamento feito fora do sistema.</p>'}
    ${!prior && expected?.previous && suggestion ? '<p class="notice">Os dados de recebimento mudaram. Confira o destino utilizado.</p>' : ''}
  `);
}

function paymentVersion(payment) {
  return `<strong>${money(payment.amount)} · ${date(payment.date)}</strong>
    <p>${esc(payment.recipient)}${payment.destination ? ' · ' + esc(payment.destination) : ''}
    ${payment.already ? ' · Registro de pagamento já realizado' : ''}</p>
    <small>${esc(seller(payment.by))} · ${when(payment.at)}${payment.note ? ' · ' + esc(payment.note) : ''}</small>`;
}

function modalAction(label, command, id, item = '', mode = 'operation-dialog') {
  return `<button type="button" class="button secondary" data-action="${mode}" data-command="${command}"
    data-id="${esc(id)}" data-item="${esc(item)}">${label}</button>`;
}

function paymentHistory(state, entry, editable) {
  return '<ol class="timeline">' + entry.payments.map(payment => {
    const previous = [];
    for (let version = payment.previous; version; version = version.previous) previous.push('<li>' + paymentVersion(version) + '</li>');
    return `<li>${paymentVersion(payment)}
      ${previous.length ? editor('Versões anteriores', '<ol class="timeline">' + previous.join('') + '</ol>') : ''}
      ${payment.voided ? '<p class="notice">Anotação desfeita · ' + esc(seller(payment.voided.by)) + ' · ' + when(payment.voided.at) + ' · ' + esc(payment.voided.note) + '</p>' :
        (payment.divergence ? '<p class="notice">Pagamento a outro destinatário. O saldo de ' + esc(receiver(state, entry)?.name || 'quem deve receber') + ' continua em aberto.</p>' : '') +
        (editable ? '<div class="r2-inline-actions">' + modalAction('Corrigir pagamento', 'payment-edit', entry.id, payment.id, 'operation-pane') +
        (!payment.divergence ? modalAction('Desfazer registro', 'payment-undo', entry.id, payment.id, 'operation-pane') : '') + '</div>' : '')}
    </li>`;
  }).join('') + '</ol>';
}

function costHistory(state, entry) {
  const atRecord = version => {
    const { name, destination, destinationType } = version.receiverAtEntry ??
      { name: version.recipient, destination: version.destination, destinationType: version.destinationType };
    return name || destination ? '<p>' + esc([name, destination && ((destinationType === 'other' ? 'Outro meio · ' : 'Pix · ') + destination)].filter(Boolean).join(' · ')) + '</p>' : '';
  };
  const current = atRecord(entry);
  return `${current ? '<p><strong>Dados de recebimento registrados no custo</strong></p>' + current : ''}<ol class="timeline">
    <li><strong>${labels[entry.origin.area]}</strong><small>${esc(seller(entry.origin.by))} · ${when(entry.origin.at)}</small>
      ${entry.origin.nineCost ? '<p>Custo de responsabilidade da Nine.</p>' : ''}
      ${entry.origin.fromShow ? '<p>Equipe reaproveitada</p>' : ''}</li>
    ${entry.revisions.map(item => `<li><strong>Versão anterior</strong><small>${esc(seller(item.by))} · ${when(item.at)}</small>
      <p>${esc(entryName(state, { ...entry, ...item.previous }))} · ${amount(item.previous.amount)}${item.previous.note ? ' · ' + esc(item.previous.note) : ''}</p>
      ${atRecord(item.previous)}</li>`).join('')}
    </ol>${entry.note ? '<p>' + esc(entry.note) + '</p>' : ''}${entry.proof ? proofLink(entry.proof) : ''}`;
}

function rowTools(state, entry, editable, finance) {
  const due = balance(entry);
  return rowMenu(entryName(state, entry), entry.id, [
    editable && ['Editar', 'cost-edit'],
    editable && externalDue(entry) && !entry.shared && entry.funding !== 'refund' && !activePayments(entry).length && ['Excluir lançamento', 'cost-remove'],
    editable && finance && externalDue(entry) && due > 0n && !isNine(receiver(state, entry)) && ['Registrar pagamento parcial', 'payment-partial'],
    editable && finance && externalDue(entry) && [due <= 0n && due != null ? 'Registrar pagamento adicional ocorrido' : 'Registrar pagamento com outros dados', 'payment-new'],
    finance && entry.payments.length && ['Histórico de pagamentos', 'payments-history'],
    ['Histórico do lançamento', 'cost-history'],
  ]);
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
      ${editable ? editor(team ? 'Adicionar profissional' : 'Adicionar despesa', costForm(state, kind, {}, externalProduction(show)||['external','none'].includes(show.financeScope)), 'primary') : ''}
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
    ${team && editable && !externalProduction(show) ? importEditor(state, show, role) : ''}
  </section>`;
}

function financeLedger(state, show, record, editable) {
  const rows = activeEntries(record);
  return `<section class="panel edit-section r1-costs r2-ledger">
    <div class="section-head r1-section-head"><div><h2 id="p02-payments" tabindex="-1">Pagamentos e reembolsos</h2>
      <p>${editable ? 'Marque como pago depois de efetuar o pagamento fora do sistema.' : 'Consulte os registros desta apresentação.'}</p></div>
      ${editable ? `<div class="r1-add-actions">${editor('Adicionar profissional', costForm(state, 'team', {}, externalProduction(show)), 'secondary')}
        ${editor('Adicionar despesa', costForm(state, 'expense', {}, externalProduction(show)), 'secondary')}</div>` : ''}</div>
    ${rows.length ? `<div class="r2-ledger-heading" aria-hidden="true"><span>Beneficiário / motivo</span><span>Destino</span><span>Valor</span><span>Pago</span><span>Saldo</span><span>Situação</span><span>Ações</span></div>
      <ul class="r1-cost-list" aria-label="Pagamentos por lançamento">${rows.map(entry => {
        const who = receiver(state, entry);
        const due = balance(entry);
        const itemPaid = externalDue(entry) ? paid(entry) : knownPreviouslyPaid(entry);
        const entryBalance = due == null ? (externalDue(entry) ? 'A definir' : money(0)) : money(due > 0n ? due : 0n);
        const reason = entry.kind === 'team' ? [entry.description || 'Equipe', who?.name !== entryName(state, entry) ? entryName(state, entry) : ''].filter(Boolean).join(' · ') : entry.description;
        const quote = editable && directPaymentQuote(state, entry);
        return `<li class="p02-entry r2-ledger-row" data-entry="${esc(entry.id)}">
          <div class="r1-recipient"><h3>${esc(who?.name || 'Quem recebe a definir')}</h3><p class="help">${esc(reason)}</p></div>
          <div class="r2-destination">${who?.destination ? `<span>${who.destinationType === 'other' ? 'Outro meio' : 'Pix'}</span>
            <span class="r2-key" tabindex="0">${esc(who.destination)}</span>
            <button type="button" class="button quiet r2-icon-button" data-action="copy-destination" aria-label="${who.destinationType === 'other' ? 'Copiar destino' : 'Copiar Pix'} de ${esc(who.name)}">
              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>
            </button><small data-copy-feedback role="status" hidden></small>` : '<span class="help">Destino a informar</span>'}
          </div>
          <dl class="r1-amounts"><div><dt>Valor</dt><dd>${amount(entry.amount)}</dd></div>
            <div><dt>Pago</dt><dd>${amount(itemPaid)}</dd></div><div><dt>Saldo</dt><dd>${entryBalance}</dd></div></dl>
          <div class="r2-row-status">${tag(...paymentStatus(state, entry))}
            ${due < 0n ? '<p class="help">Excedente ' + money(-due) + '</p>' : ''}</div>
          <div class="r2-row-actions">${quote ? `<button type="button" class="button secondary r2-register" data-action="mark-paid"
            data-id="${esc(entry.id)}" data-quote="${esc(JSON.stringify(quote))}" data-request="${uid()}">Marcar como pago</button>` :
            editable && externalDue(entry) && (due == null || due > 0n) ? modalAction(isNine(who) ? 'Registrar pagamento já realizado' : 'Registrar com outros dados', 'payment-new', entry.id) : ''}
            ${rowTools(state, entry, editable, true)}</div>
        </li>`;
      }).join('')}</ul>` : `<p class="help">${editable ? 'Os lançamentos de Produção aparecem aqui. Você também pode adicionar um custo nesta ficha.' : 'Sem lançamentos.'}</p>`}
  </section>`;
}

function receiptOrigin(state, id) {
  const show = findShow(state, id)?.show;
  return canOpenFinance('finance', show) ? show.title : 'Show fora da visão financeira';
}
const forecastLabel = item => 'Parcela ' + (item.index + 1);
const installmentOptions = (account, current = '') => option('', 'Sem vínculo com parcela', current || '') +
  (current && !account.installments.some(item => item.id === current) ? option(current, 'Parcela anterior · conferir vínculo', current) : '') +
  account.installments.map(item => option(item.id, forecastLabel(item) + ' · ' + amount(item.amount), current)).join('');

function originFields(state, deal, origin = {}, legacy = false) {
  return field('Origem do recebimento', select('book', (legacy && origin.book == null ? option('', 'Origem não registrada', '') : '') + Object.entries(receiptBooks)
    .map(([key, label]) => option(key, label, origin.book ?? (legacy ? '' : 'unknown'))).join(''))) +
    field('Titular efetivo', select('holder', option('', 'A conferir', origin.holder ?? '') +
      peopleCatalog(state).map(p => option(p.id, p.name, origin.holder)).join(''))) +
    field('Apresentação de origem, se comprovada', select('originShow', option('', 'A conferir', origin.originShow ?? '') +
      deal.shows.filter(s => canOpenFinance('finance', s) || s.id === origin.originShow).map(s => option(s.id, s.title + ' · ' + s.artist, origin.originShow)).join('')));
}

function receiptForm(state,deal,account, installment, prior) {
  const existing = !prior
    ? account.entries.filter(e => !e.voided).map(e => ({ amount: Number(e.amount), date: e.date }))
    : [];
  const alreadyPaid = !prior && ((installment && installment.remaining != null && installment.remaining <= 0n) ||
    (account.remaining != null && account.remaining <= 0n));
  return form('receipt', prior ? 'Salvar correção' : 'Salvar recebimento', `
    ${hidden('receiptId', prior ? receiptKey(prior) : '')}${hidden('draftInstallmentId', installment?.id)}
    ${alreadyPaid ? '<p class="notice warnnote" data-duplicate-warning>O valor previsto já foi recebido integralmente' +
      (account.remaining != null && account.remaining < 0n ? ' (há excedente registrado de ' + money(-account.remaining) + ')' : '') +
      '. Confirme apenas se houve um novo depósito real; para ajustar um lançamento existente, use o menu de ações do recebimento.</p>' : ''}
    ${!prior ? `<p class="notice warnnote" data-same-receipt-warning data-existing-receipts='${esc(JSON.stringify(existing))}' hidden></p>` : ''}
    <div class="field-grid">
      ${price('Valor recebido', 'amount', prior?.amount ?? (installment?.remaining > 0n ? installment.remaining : null))}
      ${dateControl('Data do recebimento', 'date', date(prior?.date || localToday()))}
      ${field('Parcela', select('installmentId', installmentOptions(account, prior?.installmentId ?? installment?.id)))}
    </div>
    ${prior ? originFields(state, deal, prior, true) : editor('Identificar origem e titular', (receiptHolder(deal) ?
      '<p>Titular previsto nos termos: ' + esc(person(state, receiptHolder(deal))?.name) + '</p>' : '') + originFields(state,deal,{},true))}
    ${noteField('Observação (opcional)', prior?.note)}
    ${prior ? field('Motivo da correção', input('reason', '', 'maxlength="240"')) : ''}
  `);
}

function receiptDescription(state, entry) {
  return `<strong>${money(entry.amount)} · ${date(entry.date)}</strong>
    <p>${esc(seller(entry.by))}${entry.at ? ' · ' + when(entry.at) : ''}
      ${' · ' + esc(receiptBooks[entry.book] ?? 'Origem não registrada') + (!entry.holder ? ' · Titular a conferir' : '')}
      ${entry.holder ? ' · Titular: ' + esc(person(state,entry.holder)?.name) : ''}
      ${entry.originShow ? ' · Origem: ' + esc(receiptOrigin(state, entry.originShow)) : ''}</p>
    ${entry.note ? '<p>' + esc(entry.note) + '</p>' : ''}
    ${entry.reason ? '<p>' + esc(entry.reason) + '</p>' : ''}`;
}

function receiptHistory(state, entry) {
  const prior = [];
  for (let version = entry.previous; version; version = version.previous) prior.push('<li>' + receiptDescription(state, version) + '</li>');
  const assignments = (entry.attributions ?? []).map(version => '<li>' + esc(seller(version.by)) + ' · ' +
    when(version.at) + ' · ' + esc(version.reason) + '<ul>' + Object.entries(version.values).filter(([,v]) => v != null)
      .map(([id, v]) => '<li>' + esc(receiptOrigin(state, id)) + ' · ' + money(v) + '</li>').join('') + '</ul></li>');
  return `<div class="r2-history">${receiptDescription(state, entry)}
    ${assignments.length ? editor('Histórico de atribuições', '<ol class="timeline">' + assignments.join('') + '</ol>') : ''}
    ${entry.voided ? '<p class="notice">Anotação desfeita · ' + esc(entry.voided.note) + ' · ' + esc(seller(entry.voided.by)) + ' · ' + when(entry.voided.at) + '</p>' : ''}
    ${prior.length ? editor('Versões anteriores', '<ol class="timeline">' + prior.join('') + '</ol>') : ''}</div>`;
}

function signalForm(state, deal, account, evidence) {
  const eligible = account.entries.filter(entry => eligibleForSignal(entry, evidence,signalScope(deal,evidence),deal));
  return form('signal-review', 'Confirmar recebimento do sinal', `
    ${hidden('signalId', evidence.id)}${hidden('status', 'confirmed')}
    <p><strong>${money(evidence.amount)} · ${date(evidence.paidAt)}</strong></p>
    <p class="help">Confira o depósito. Se o valor ou a data forem diferentes dos informados, registre a entrada real e vincule-a aqui. Se ela já aparece no acordo, selecione-a.</p>
    ${eligible.length ? field('Recebimento existente', select('existingId', option('', 'Registrar a partir do sinal informado') +
      eligible.map(entry => option(receiptKey(entry), money(entry.amount) + ' · ' + date(entry.date) + (entry.note ? ' · ' + entry.note : ''))).join(''))) : ''}
    <div data-signal-origin>${editor('Origem e titular do depósito', (evidence.receiptOrigin?.reference ?
      '<p>' + esc(evidence.receiptOrigin.reference) + '</p>' : '<p>Informe os dados comprovados. Dados desconhecidos podem ser completados depois.</p>') +
      originFields(state, deal, evidence.receiptOrigin))}</div>
    ${field('Parcela (opcional)', select('installmentId', installmentOptions(account,evidence.installmentId)))}
  `);
}

function receipts(state, deal, show, role, editable) {
  const account = accountReceipts(deal, show);
  const heldBy=person(state,receiptHolder(deal));
  const scopedTitles = ids => deal.shows.filter(item => ids.includes(item.id) && canOpenFinance(role, item)).map(item => item.title).join(' · ');
  return `<section class="panel edit-section r2-receipts"><div class="section-head r1-section-head"><div>
    <h2 id="p02-receipts" tabindex="-1">${account.shared ? 'Recebimentos do acordo' : 'Recebimentos'}</h2>
    <p>${account.shared ? 'Valores globais do acordo · ' + esc(scopedTitles(deal.shows.map(item => item.id))) : 'Entradas conferidas e parcelas negociadas.'}${heldBy ? ' Titular acordado: '+esc(heldBy.name)+'.' : ''}</p></div>
    ${editable ? modalAction('Registrar recebimento', 'receipt-new', '') : ''}</div>
    <dl class="facts r2-receipt-summary">
      ${fact(account.shared ? 'Valor global negociado' : 'Valor acordado', amount(account.total), true)}
      ${fact('Recebido confirmado', money(account.received), true)}
      ${fact(account.remaining < 0n ? 'Acima do acordado' : 'Falta receber',
        account.remaining == null ? 'A conferir' : money(account.remaining < 0n ? -account.remaining : account.remaining), true)}
    </dl>
    ${account.signals.length ? `<section class="r2-receipt-section"><h3>Sinais informados</h3>
      <ul class="r1-cost-list">${account.signals.map(item => {
        const { evidence, status: signalStatus, review, history, incoherent } = item;
        return `<li class="r2-receipt-row r2-signal-row" data-context-id="${esc(evidence.id)}"><div>
        <strong>${money(evidence.amount)} · ${date(evidence.paidAt)}</strong><p class="help">${esc(scopedTitles(evidence.scope) || 'Escopo informado no Comercial')}</p>
        ${review ? '<small>Conferência: ' + esc(seller(review.by)) + ' · ' + when(review.at) + '</small>' : ''}
        ${history.length > 1 ? editor('Histórico da conferência', '<ol class="timeline">' + history.map(event =>
          '<li>' + signalLabel(event) + ' · ' + esc(seller(event.by)) + ' · ' + when(event.at) + '</li>').join('') + '</ol>') : ''}</div>
        <div class="r2-inline-actions"><span data-signal-status="${esc(evidence.id)}">${tag(signalLabel(item), signalStatus === 'confirmed' ? 'confirmed' : 'attention')}</span>
          ${editable && !incoherent && signalStatus !== 'confirmed' ? modalAction('Conferir sinal', 'signal-confirm', evidence.id) +
            rowMenu('Sinal informado', evidence.id, [signalStatus !== 'missing' && ['Não localizado', 'signal-missing'],
              signalStatus !== 'pending' && ['Manter em conferência', 'signal-pending']]) : ''}
        </div></li>`;
      }).join('')}</ul></section>` : ''}
    <section class="r2-receipt-section"><h3>Parcelas negociadas</h3>
      ${account.installments.length ? `<ul class="r1-cost-list">${account.installments.map(item => `<li class="r2-receipt-row r2-installment" data-context-id="${esc(item.id)}">
        <div><strong>${forecastLabel(item)}</strong><p class="help">${paymentText(item, account.total)}</p></div>
        <div><small>Recebido na parcela</small><strong>${money(item.allocated)}</strong></div>
        <div><small>Saldo previsto</small><strong>${amount(item.remaining == null ? null : item.remaining > 0n ? item.remaining : 0n)}</strong></div>
        <div class="r2-row-actions">${tag(item.allocated === 0n ? 'Prevista' : item.remaining === 0n ? 'Recebida' :
          item.remaining < 0n ? 'Acima da previsão' : item.remaining == null ? 'Recebimento registrado' : 'Recebida em parte')}
          ${editable && item.quote ? `<button type="button" class="button secondary r2-register" data-action="mark-received"
          data-id="${esc(item.id)}" data-quote="${esc(item.quote)}" data-request="${uid()}">Marcar como recebido</button>` : ''}
          ${editable ? rowMenu(forecastLabel(item), item.id, [['Registrar valor ou data diferente', 'receipt-new']]) : ''}</div>
      </li>`).join('')}</ul>` : '<p class="help">O acordo ainda não tem parcelas registradas.</p>'}
      ${editable && (account.pending || account.links.length) ? '<p class="notice">Confira os sinais ou os recebimentos sem vínculo antes de marcar uma parcela como recebida.</p>' : ''}
    </section>
    <section class="r2-receipt-section"><h3>Registros de recebimento</h3>
      ${account.entries.length ? `<ul class="r1-cost-list">${account.entries.map(entry => {
        const linked = account.installments.find(item => item.id === entry.installmentId);
        const signal = account.signals.find(item => item.confirmed === entry);
        return `<li class="r2-receipt-row" data-context-id="${esc(receiptKey(entry))}"><div>${receiptDescription(state, entry)}
    ${assignments.length ? editor('Histórico de atribuições', '<ol class="timeline">' + assignments.join('') + '</ol>') : ''}
          <p class="help">${entry.voided ? 'Anotação desfeita' : linked ? forecastLabel(linked) : 'Vínculo a conferir'}${signal ? ' · Sinal conferido' : ''}</p></div>
          ${rowMenu('Recebimento de ' + money(entry.amount), receiptKey(entry), [
            editable && !entry.voided && ['Corrigir recebimento', 'receipt-edit'], editable && !entry.voided && ['Desfazer registro', 'receipt-undo'],
            ['Histórico do recebimento', 'receipt-history'],
          ])}</li>`;
      }).join('')}</ul>` : '<p class="help">Nenhuma entrada confirmada.</p>'}
    </section>
  </section>`;
}

export function operationDialog(state, found, role, area, command, id = '', item = '') {
  if (!found) return null;
  const { deal, show } = found;
  const finance = area === 'financeiro' && canOpenFinance(role, show);
  const production = area === 'producao' && canOpenProduction(role, show) && !ROLES[role]?.artist;
  if (!finance && !production) return null;
  const editable = canEditCosts(state, show, role, area);
  const entry = activeEntries(productionRecord(state, show.id)).find(row => row.id === id);
  const payment = entry?.payments.find(row => row.id === item && !row.voided);
  if (editable && ['cost-team', 'cost-expense'].includes(command)) return [
    command === 'cost-team' ? 'Adicionar profissional' : 'Adicionar despesa',
    costForm(state, command === 'cost-team' ? 'team' : 'expense', {}, externalProduction(show) || ['external','none'].includes(show.financeScope), finance)
  ];
  if (entry && ['cost-edit', 'cost-remove', 'cost-history'].includes(command)) {
    if (command === 'cost-history') return ['Histórico do lançamento', costHistory(state, entry)];
    if (!editable) return null;
    return command === 'cost-edit' ? ['Editar lançamento', costForm(state, entry.kind, entry, false, finance)] :
      ['Excluir lançamento', form('remove', 'Excluir lançamento', hidden('entryId', id) + noteField('Motivo da exclusão'))];
  }
  if (!finance) return null;
  if (entry && command === 'payments-history') return ['Histórico de pagamentos', paymentHistory(state, entry, editable)];
  if (editable && entry && externalDue(entry)) {
    if (command === 'payment-new' || command === 'payment-partial') {
      const due = balance(entry);
      const title = command === 'payment-partial' ? 'Registrar pagamento parcial' :
        due > 0n || due == null ? 'Registrar pagamento com outros dados' : 'Registrar pagamento adicional ocorrido';
      return [title, paymentForm(state, entry, { already: true, partial: command === 'payment-partial' })];
    }
    if (payment && command === 'payment-edit') return ['Corrigir pagamento', paymentForm(state, entry, { prior: payment })];
    if (payment && !payment.divergence && command === 'payment-undo') return ['Desfazer registro de pagamento',
      form('payment-undo', 'Desfazer apenas a anotação', hidden('entryId', id) + hidden('paymentId', payment.id) + noteField('Motivo') +
        check('onlyWrongRecord', false, 'Este pagamento não ocorreu para esta pessoa neste item. Estou corrigindo somente a anotação.'))];
  }
  const account = accountReceipts(deal, show);
  const installment = account.installments.find(row => row.id === id);
  const receipt = account.entries.find(row => receiptKey(row) === id);
  const signal = account.signals.find(row => row.evidence.id === id);
  if (receipt && command === 'receipt-history') return ['Histórico do recebimento', receiptHistory(state, receipt)];
  if (!editable) return null;
  if (command === 'receipt-new') return ['Registrar recebimento', receiptForm(state,deal,account, installment)];
  if (receipt && !receipt.voided && command === 'receipt-link') return ['Revisar vínculo ao sinal',
    form('receipt-link','Salvar vínculo',hidden('receiptId',receiptKey(receipt)) +
      '<p>' + esc(receiptLink(deal,receipt).issue || 'Identifique o sinal correspondente ao extrato.') + '</p>' +
      field('Vínculo do depósito',select('signalId',option('', 'Depósito independente',receipt.signalId) +
        account.signals.filter(s=>signalScope(deal,s.evidence).length).map(s=>option(s.evidence.id,
          money(s.evidence.amount)+' · '+date(s.evidence.paidAt)+' · '+signalScope(deal,s.evidence).map(id => deal.shows.find(show => show.id === id).title).join(', '),receipt.signalId)).join(''))) +
      field('Motivo da correção',input('reason','','required maxlength="240"')))];
  if (receipt && !receipt.voided && command === 'receipt-edit') return ['Corrigir recebimento', receiptForm(state,deal,account, null, receipt)];
  if (receipt && !receipt.voided && command === 'receipt-undo') return ['Desfazer registro de recebimento',
    form('receipt-undo', 'Desfazer apenas a anotação', hidden('receiptId', id) +
      field('Motivo', input('reason', '', 'maxlength="240"')) + check('onlyWrongRecord', false, 'O recebimento anotado neste registro não ocorreu.'))];
  if (!signal || signal.confirmed || signal.incoherent) return null;
  if (command === 'signal-confirm') return ['Conferir sinal', signalForm(state, deal, account, signal.evidence)];
  if (['signal-missing', 'signal-pending'].includes(command)) {
    const missing = command === 'signal-missing';
    return [missing ? 'Sinal não localizado' : 'Manter sinal em conferência',
      form('signal-review', 'Salvar conferência', hidden('signalId', id) + hidden('status', missing ? 'missing' : 'pending') +
        '<p>Atualize a conferência deste sinal informado.</p>')];
  }
  return null;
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

function summaryAmounts(state,record, finance, deal, show) {
  const econ=finance && show.economicTerms?.length ? position(state,show.id) : null;
  const paidRights=econ?.rows.reduce((n,r)=>n+r.paid,0n) ?? 0n;
  const dueRights=econ?.rows.reduce((n,r)=>n+(r.remaining > 0n ? r.remaining : 0n),0n) ?? 0n;
  const total = totals(record);
  const received = finance ? accountReceipts(deal, show).received : 0n;
  return `<section class="panel edit-section p02-totals r1-totals" aria-label="Resumo de valores">
    <dl class="facts">
      ${fact('Custo conhecido', money(total.cost), true)}
      ${finance ? fact('Pago registrado', money(total.paid + total.previouslyPaid + paidRights), true) +
        fact('Falta pagar conhecido', money(total.due + dueRights), true) + fact(deal.shows.length > 1 ? 'Recebido no acordo' : 'Recebido confirmado', money(received), true) :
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

export function legacyPanel(state, show, record) {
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
  const editable = canEditCosts(state, show, ui.role, area);
  return `<a href="#${area}" class="back-link">${icon('left', 16)} ${labels[area]}</a>
    <header class="page-heading detail-intro r2-intro"><div><div class="titleline"><h1 tabindex="-1">${esc(show.title)}</h1>${badge(status(show))}</div>
      <p>${esc(show.artist)} · ${date(show.date)} · ${localTime(show)} · ${esc(productionName(show.productionAssignment))}</p></div>
      <div class="detail-actions"><a class="button secondary" href="#resumo/${esc(show.id)}">Ver resumo na Agenda</a>
        ${finance && canOpenProduction(ui.role, show) ? '<a class="button secondary" href="#producao/' + esc(show.id) + '">Abrir Produção</a>' : ''}
        ${!finance && canOpenFinance(ui.role, show) ? '<a class="button secondary" href="#financeiro/' + esc(show.id) + '">Abrir Financeiro</a>' : ''}</div>
    </header>
    <div class="r1-stack r2-ficha">
      ${!artist ? summaryAmounts(state,record, finance, deal, show) : ''}
      <nav class="r1-section-links" aria-label="Seções desta ficha">
        <button type="button" class="button quiet" data-action="operation-jump" data-section="p02-context">Dados do Show</button>
        ${finance ? '<button type="button" class="button quiet" data-action="operation-jump" data-section="p03-heading">Apuração e fechamento</button>' : ''}
        ${finance ? '<button type="button" class="button quiet" data-action="operation-jump" data-section="p02-terms">Acordo comercial</button>' : ''}
        <button type="button" class="button quiet" data-action="operation-jump" data-section="p02-delivery">Ir para prestação</button>
      </nav>
      ${!finance && supervisors(ui.role) ? `<section class="panel edit-section">
        ${show.productionAssignment == null || show.productionAssignment === 'unassigned' ? `<p class="notice">Produção sem responsável. ${editable ? 'O ADMIN pode registrar custos da Nine.' : 'Defina o vínculo para disponibilizar o Show à equipe.'}</p>` : ''}
        ${assignment(show)}</section>` : ''}
      ${ui.role === 'admin' && editable && record.delivery ? '<p class="notice">Você pode complementar ou corrigir custos. A prestação entregue permanece registrada.</p>' : ''}
      ${finance ? `<div class="r2-section-tabs" role="group" aria-label="Mesa financeira">
        <button type="button" class="button quiet" data-action="finance-tab" data-tab="payments" aria-pressed="${ui.financeTab !== 'receipts'}">Pagamentos</button>
        <button type="button" class="button quiet" data-action="finance-tab" data-tab="receipts" aria-pressed="${ui.financeTab === 'receipts'}">Recebimentos</button>
      </div>` + (ui.financeTab === 'receipts' ? receipts(state, deal, show, ui.role, editable) : financeLedger(state, show, record, editable)) + legacyPanel(state, show, record) :
        productionCosts(state, record, show, ui.role, 'team', editable) + productionCosts(state, record, show, ui.role, 'expense', editable)}
      ${finance ? settlementPanel(state,show,ui.role,ui.financeTab) : ''}
      ${deliveryBlock(state, show, record, !finance && canDeliverProduction(state, show, ui.role), artist)}
      <div class="r1-show-info">${showContext(state, deal, show, ui.role, finance)}${finance ? negotiated(deal, show, ui.financeTab === 'receipts') : ''}</div>
      ${operationHistory(show, record, artist)}
    </div>`;
}
