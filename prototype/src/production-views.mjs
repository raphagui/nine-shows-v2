import { ARTISTS, ROLES, SPECIAL_FIELDS, amountInput, commercialValue, effectiveDate, formatDate,
  installmentBase, money, paymentText, status, uid } from './domain.mjs';
import { activeEntries, allocationPending, attributedCosts, balance, canEditProduction, canOpenFinance, canOpenProduction, financeList, funding,
  externalDue, internal, paid, people, person, priorShows, productionList, productionModes, productionName,
  productionRecord, entryName, sampleProof, sharedWith, supervisors, totals } from './production.mjs';
import { badge, check, empty, esc, fact, field, heading, icon, input, localTime, normalize, option,
  select, seller } from './views.mjs';

const labels = { producao: 'Produção', financeiro: 'Financeiro' };
const amount = value => value == null ? 'A definir' : money(value);
const price = (label, key, value) => field(label, input(key, amountInput(value), 'inputmode="decimal" data-numeric="money" maxlength="23"'));
const noteField = (label, name = 'note') => field(label, '<textarea name="' + name + '" rows="2" maxlength="240"></textarea>');
const hidden = (name, value) => input(name, value, 'type="hidden"');
const dateControl = (label, name, value = '') => field(label, input(name, value, 'inputmode="numeric" data-mask="date" maxlength="10" autocomplete="off"'));
const noProof = '<span class="help">Sem comprovante</span>';
const errorBox = '<p class="form-error" role="alert" hidden></p>';
const form = (kind, submit, body) => `<form class="context-form p02-form" data-operation="${kind}" novalidate>
  ${hidden('requestId', uid())}${body}${errorBox}<div class="actions"><button class="button primary">${submit}</button></div></form>`;
const editor = (label, contents) => `<details class="inline-edit"><summary>${label}</summary>${contents}</details>`;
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
  const operationState = show => productionRecord(state, show.id).delivery ? 'delivered' :
    internal(show) && status(show) === 'confirmed' ? 'open' : 'other';
  const query = normalize(ui.operationQuery.trim());
  const rows = scoped.filter(show =>
    (!ui.operationArtist || show.artist === ui.operationArtist) &&
    (!ui.operationStatus || operationState(show) === ui.operationStatus) &&
    (!query || normalize([show.title, show.artist, show.city].join(' ')).includes(query)))
    .sort((a, b) => (effectiveDate(a) || '9999').localeCompare(effectiveDate(b) || '9999') || (a.time || '99').localeCompare(b.time || '99'));
  const artists = ARTISTS.filter(artist => scoped.some(show => show.artist === artist));
  return heading(labels[area], finance ? 'Acordos, prestações e desembolsos de cada Show.' :
    ROLES[ui.role].artist ? 'Produção dos seus Shows.' : 'Equipe, despesas e prestação dos Shows no seu escopo.') +
    `<section class="panel commercial" aria-label="Shows de ${labels[area]}">
      <div class="commercial-filters p02-filters">
        <label class="search">${icon('search')}<input name="operationQuery" value="${esc(ui.operationQuery)}" type="search"
          placeholder="Buscar" aria-label="Buscar Show, artista ou cidade" data-filter></label>
        <div class="filters">
          ${select('operationArtist', option('', 'Todos os artistas', ui.operationArtist) + artists.map(artist => option(artist, artist, ui.operationArtist)).join(''), 'aria-label="Filtrar artista" data-filter')}
          ${select('operationStatus', [['', 'Todas as situações'], ['open', 'Em produção'], ['delivered', 'Entregue'], ['other', 'Outras situações']].map(([key, title]) => option(key, title, ui.operationStatus)).join(''), 'aria-label="Filtrar prestação" data-filter')}
        </div>
      </div>
      ${rows.length ? `<table class="commercial-list"><thead><tr><th scope="col">Show / artista</th><th scope="col">Data do evento</th>
        <th scope="col">${finance ? 'Custo conhecido' : 'Responsabilidade'}</th><th scope="col">Situação</th><th scope="col" class="row-arrow"><span class="sr-only">Abrir</span></th></tr></thead><tbody>
        ${rows.map(show => {
          const record = productionRecord(state, show.id);
          const total = totals(record);
          const url = '#'+area+'/'+esc(show.id);
          return `<tr class="commercial-row"><td class="row-title"><a href="${url}">${esc(show.title)}</a><small>${esc(show.artist)}${show.city ? ' · ' + esc(show.city) : ''}</small></td>
            <td class="commercial-date">${date(show.date)}<small>${localTime(show)}</small></td>
            <td class="${finance ? 'row-value' : 'row-client'}">${finance ? money(total.cost) + (total.unknown ? '<small>Há valores a definir</small>' : '') : esc(productionName(show.productionAssignment))}</td>
            <td class="row-status">${tag(...productionStatus(show, record))}</td>
            <td class="row-arrow"><a href="${url}" tabindex="-1" aria-hidden="true">${icon('right', 17)}</a></td></tr>`;
        }).join('')}</tbody></table>` : empty('Nenhum Show encontrado', 'Os Shows deste perfil aparecem aqui conforme o vínculo e a situação.') }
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
  return `<section class="detail-section">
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
    <h2>Termos negociados</h2>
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

function entryEditor(kind, entry = {}) {
  const team = kind === 'team';
  const list = option('', 'Nome informado abaixo', entry.personId) +
    people.map(item => option(item.id, item.name, entry.personId)).join('');
  const title = entry.id ? 'Corrigir ' + (team ? 'profissional' : 'despesa') : 'Adicionar ' + (team ? 'profissional' : 'despesa');
  return editor(title, form('entry', 'Salvar ' + (team ? 'profissional' : 'despesa'), `
    ${hidden('kind', kind)}${hidden('id', entry.id)}
    <div class="field-grid">
      ${team ? field('Profissional do cadastro', select('personId', list)) : ''}
      ${field(team ? 'Função' : 'Descrição da despesa', input('description', entry.description, 'maxlength="120"'))}
      ${price(team ? 'Remuneração' : 'Valor da despesa', 'amount', entry.amount)}
      ${field('Situação do pagamento', select('funding', Object.entries(funding).map(([key, label]) => option(key, label, entry.funding ?? (team ? 'due' : 'unknown'))).join('')))}
      ${field(team ? 'Nome fora do cadastro ou outro destinatário' : 'Destinatário real ou quem será ressarcido', input('recipient', entry.recipient, 'maxlength="120"'))}
      ${field('Quem desembolsou, se já ocorreu', input('payer', entry.payer, 'maxlength="120"'))}
    </div>
    <p class="help">Deixe o valor em branco se ainda for desconhecido. Para ressarcimento, identifique quem usou recursos próprios.</p>
    ${!team ? field('Comprovante fictício (opcional)', '<input type="file" name="receiptFile" accept=".png,.jpg,.jpeg,.webp,.pdf,.txt">') +
      check('sampleProof', false, 'Usar recibo sintético de exemplo') +
      (entry.proof ? check('clearProof', false, 'Retirar comprovante atual') : '') : ''}`));
}

function importEditor(state, show, role) {
  const sources = priorShows(state, show, role);
  if (!sources.length) return '';
  return editor('Reaproveitar equipe anterior', `
    <p class="help">Escolha as pessoas que participaram. Os valores ficam em branco por padrão.</p>
    ${sources.map(source => editor(esc(source.title) + ' · ' + date(source.date), form('import', 'Adicionar pessoas selecionadas', `
      ${hidden('source', source.id)}
      <fieldset class="scope"><legend>Pessoas de ${esc(source.title)}</legend>
        ${activeEntries(productionRecord(state, source.id)).filter(item => item.kind === 'team').map(item =>
          check('entry', false, esc(entryName(state, item) + (item.description ? ' · ' + item.description : '')), 'value="' + esc(item.id) + '"')).join('')}
      </fieldset>
      ${check('copyAmounts', false, 'Trazer também os valores, para editar nesta ficha')}
    `))).join('')}`);
}

function paymentEditor(entry, profile, payment = null) {
  return editor(payment ? 'Corrigir registro de pagamento' : 'Registrar desembolso simulado', form('payment',
    payment ? 'Salvar correção de pagamento' : 'Registrar pagamento', `
    ${hidden('entryId', entry.id)}${hidden('paymentId', payment?.id)}
    <div class="field-grid">
      ${price('Valor do desembolso', 'amount', payment?.amount)}
      ${dateControl('Data do desembolso', 'date', payment ? date(payment.date) : '')}
      ${payment ? '' : field('Destino usado no desembolso', input('destination', profile?.destination, 'maxlength="100"'))}
    </div>${payment ? noteField('Motivo da correção') : '<p class="help">Informe o fato ocorrido no cenário de teste. Confira o destinatário e o destino usado.</p>'}
  `));
}

function paymentVersion(payment) {
  return `${money(payment.amount)} · ${date(payment.date)} · ${esc(payment.recipient)}
    ${payment.destination ? ' · ' + esc(payment.destination) : ' · destino não informado'}
    <small>${esc(seller(payment.by))} · ${when(payment.at)}${payment.note ? ' · ' + esc(payment.note) : ''}</small>`;
}

function allocationEditor(state, show, entry, role) {
  const shared = entry.shared;
  const targets = financeList(state, role).filter(item => item.id !== show.id);
  if (!targets.length) return '';
  return editor('Alocação entre Shows', form('allocation', 'Salvar alocação', `
    ${hidden('entryId', entry.id)}
    ${check('shared', Boolean(shared), 'Despesa comum a dois Shows')}
    <div class="field-grid">
      ${field('Outro Show', select('target', option('', 'Selecione o outro Show') + targets.map(item => option(item.id, item.title + ' · ' + item.artist, shared?.target)).join('')))}
      ${price('Parcela deste Show', 'own', shared?.own)}
      ${price('Parcela do outro Show', 'other', shared?.other)}
    </div>
    <p class="help">Informe as parcelas acordadas ou deixe em branco enquanto a divisão estiver pendente.</p>`));
}

function allocationSummary(state, entry, incoming) {
  if (!entry.shared) return '';
  const shared = entry.shared;
  const pending = allocationPending(entry);
  const other = financeList(state, 'finance').find(show => show.id === shared.target);
  return `<p class="help">${incoming ? 'Parcela deste Show · ' + amount(shared.other) : 'Despesa comum · Parcela deste Show: ' + amount(shared.own) +
      ' · ' + esc(other?.title || 'Outro Show') + ': ' + amount(shared.other)}${pending ? ' · Alocação pendente' : ''}</p>`;
}

function entryRow(state, show, entry, ui, finance, editable, artist) {
  const profile = person(state, entry.personId);
  const title = entryName(state, entry);
  const payeeProfile = !entry.recipient || entry.recipient === profile?.name ? profile : undefined;
  const outgoing = balance(entry);
  const destination = payeeProfile?.destination;
  const changed = payeeProfile?.at && (!entry.payments.length || profile.at > entry.payments.at(-1).at);
  return `<li class="p02-entry" data-entry="${esc(entry.id)}">
    <div class="p02-entry-head"><div><h3>${esc(title)}</h3>
      ${entry.kind === 'team' && entry.description ? '<p class="help">' + esc(entry.description) + '</p>' : ''}</div>
      ${!artist ? '<strong>' + amount(entry.amount) + '</strong>' : ''}</div>
    ${!artist ? `<p class="help">${esc(funding[entry.funding])}${entry.payer ? ' · Pagador: ' + esc(entry.payer) : ''}${entry.recipient ? ' · Destinatário: ' + esc(entry.recipient) : ''}</p>
      <p class="help">Origem: ${labels[entry.origin.area]} · ${esc(seller(entry.origin.by))} · ${when(entry.origin.at)}${entry.origin.fromShow ? ' · Equipe reaproveitada' : ''}</p>
      ${entry.kind === 'expense' ? proofLink(entry.proof) : ''}
      ${(finance || editable) && profile?.contact ? '<p class="help">Contato · ' + esc(profile.contact) + '</p>' : ''}
      ${(finance || editable) && payeeProfile ? '<p class="help">Destino sintético atual · ' + esc(destination || 'a confirmar') + '</p>' : ''}
      ${finance && changed && outgoing > 0n ? '<p class="notice">Destino atualizado. Confira os dados antes de outro desembolso.</p>' : ''}
      ${finance && outgoing != null ? '<p class="help">' + (outgoing < 0n ? 'Diferença a conciliar · ' + money(-outgoing) : 'Saldo conhecido · ' + money(outgoing)) + '</p>' : ''}
      ${finance ? allocationSummary(state, entry, false) : entry.shared && allocationPending(entry) ? '<p class="help">Alocação pendente no Financeiro</p>' : ''}
      ${finance && entry.payments.length ? `<ul class="evidence-list">${entry.payments.map(payment => `<li><strong>Desembolso registrado</strong><p>${paymentVersion(payment)}</p>
        ${payment.previous ? editor('Versões do registro', `<ol class="timeline">${priorPaymentRows(payment.previous)}</ol>`) : ''}
        ${paymentEditor(entry, profile, payment)}</li>`).join('')}</ul>` : ''}
      ${editable ? entryEditor(entry.kind, entry) : ''}
      ${editable && !entry.payments.length && ['due', 'unknown'].includes(entry.funding) ? editor('Retirar custo incorreto', form('remove', 'Retirar da apuração',
        hidden('entryId', entry.id) + noteField('Motivo da retirada'))) : ''}
      ${(finance || editable) && payeeProfile ? editor('Atualizar destino de teste', form('destination', 'Salvar destino',
        hidden('personId', profile.id) + field('Novo destino sintético', input('destination', destination, 'maxlength="100"')))) : ''}
      ${finance && externalDue(entry) ? paymentEditor(entry, payeeProfile) : ''}
      ${finance && entry.kind === 'expense' ? allocationEditor(state, show, entry, ui.role) : ''}
      ${entry.revisions.length ? editor('Correções do custo', `<ul class="timeline">${entry.revisions.map(revision =>
        `<li>${esc(seller(revision.by))} · ${when(revision.at)}<p>Antes: ${esc(revision.previous.description)} · ${amount(revision.previous.amount)} · ${esc(funding[revision.previous.funding])}</p></li>`).join('')}</ul>`) : ''}
    ` : ''}
  </li>`;
}

function priorPaymentRows(payment) {
  const rows = [];
  for (let version = payment; version; version = version.previous) rows.push('<li>' + paymentVersion(version) + '</li>');
  return rows.join('');
}

function costBlock(state, show, ui, record, finance, editable, artist, kind) {
  const team = kind === 'team';
  const entries = activeEntries(record).filter(item => item.kind === kind);
  if (artist && !team) return '';
  return `<section class="detail-section">
    <h2 id="p02-${kind}" tabindex="-1">${team ? 'Equipe' : 'Despesas'}</h2>
    ${entries.length ? '<ul class="p02-entries">' + entries.map(entry => entryRow(state, show, entry, ui, finance, editable, artist)).join('') + '</ul>' :
      '<p class="help">' + (team ? 'Nenhum profissional registrado.' : 'Nenhuma despesa registrada.') + '</p>'}
    ${editable ? entryEditor(kind) : ''}
    ${team && editable && !finance ? importEditor(state, show, ui.role) : ''}
  </section>`;
}

function cashBlock(record, kind, editable) {
  const receipts = kind === 'receipts';
  const title = receipts ? 'Recebimentos simulados' : 'Recursos disponibilizados';
  if (!editable && !record[kind].length) return '';
  return `<section class="detail-section"><h2 id="p02-${kind}" tabindex="-1">${title}</h2>
    <p class="help">${receipts ? 'Registros de dinheiro ocorrido neste cenário. O sinal informado segue em conferência.' :
      'Valor disponibilizado para uso. Registre em Despesas somente o gasto efetivo e confira diferenças com o Financeiro.'}</p>
    ${!receipts && record[kind].length ? '<p class="notice">Pendência de conferência dos recursos e gastos correspondentes.</p>' : ''}
    ${record[kind].length ? '<ul class="timeline">' + record[kind].map(item => `<li><strong>${money(item.amount)} · ${date(item.date)}</strong>
      <p>${esc(item.note)} · ${esc(seller(item.by))}</p></li>`).join('') + '</ul>' : ''}
    ${editable ? editor(receipts ? 'Registrar recebimento' : 'Registrar recurso disponibilizado', form('cash-note', 'Salvar registro', `
      ${hidden('kind', kind)}<div class="field-grid">${price('Valor', 'amount')}${dateControl('Data do fato', 'date')}</div>
      ${noteField('Descrição do fato')}`)) : ''}
  </section>`;
}

function deliveryBlock(state, show, record, editable) {
  const delivery = record.delivery;
  return `<section class="detail-section">
    <h2 id="p02-delivery" tabindex="-1">Prestação de Produção</h2>
    ${delivery ? `<p>${tag('Entregue', 'confirmed')} <strong>${money(delivery.cost)}</strong></p>
      <p class="help">${esc(seller(delivery.by))} · ${when(delivery.at)}${delivery.unknown ? ' · ' + delivery.unknown + ' valor(es) a definir na entrega' : ''}</p>
      ${delivery.entries.length ? editor('Ver registros da entrega original', `<ul class="timeline">${delivery.entries.map(entry =>
        `<li><strong>${esc(entryName(state, entry))} · ${amount(entry.amount)}</strong><p>${labels[entry.origin.area]} · ${esc(seller(entry.origin.by))}</p></li>`).join('')}</ul>`) : ''}
      <p class="help">Complementos e correções ficam na ficha do Financeiro.</p>` :
      `<p class="help">${internal(show) ? 'A prestação ainda não foi entregue.' : esc(productionName(show.productionAssignment)) + '.'}</p>`}
    ${editable ? editor('Concluir prestação', form('delivery', 'Entregar ao Financeiro',
      '<p>Confirme o envio do total conhecido de <strong>' + money(totals(record).cost) + '</strong> e dos registros deste Show ao Financeiro.</p>')) : ''}
  </section>`;
}

function costSummary(record, finance, shared) {
  const total = totals(record);
  const allocation = finance && (shared.length > 0 || activeEntries(record).some(item => item.shared));
  const attributed = allocation && attributedCosts(record, shared);
  return `<section class="panel edit-section p02-totals">
    <h2>Custo do Show</h2>
    <dl class="facts">
      ${fact('Total registrado aqui', money(total.cost), true)}
      ${attributed ? fact('Custo atribuído conhecido', money(attributed.amount)) : ''}
      ${fact('Equipe', money(total.team))}
      ${fact('Despesas', money(total.expenses))}
      ${finance ? fact('Saldo externo conhecido', money(total.due), true) + fact('Desembolsos registrados pelo Financeiro', money(total.paid)) +
        fact('Já custeado com recursos da Nine', money(total.nine)) : ''}
    </dl>
    ${attributed?.pending ? '<p class="notice">Há valores ou parcelas de alocação pendentes.</p>' : ''}
    ${total.unknown || total.pending ? '<p class="notice">' + total.unknown + ' custo(s) sem valor · ' + total.pending + ' registro(s) com situação ou destinatário a verificar.</p>' : ''}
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
  return `<section class="panel edit-section"><h2>Histórico</h2><ol class="timeline">
    ${entries.map(item => `<li><strong>${esc(item.label)}</strong><small>${esc(seller(item.by))} · ${when(item.at)}</small>
      ${item.detail && !artist ? '<p>' + esc(item.detail) + '</p>' : ''}</li>`).join('')}
  </ol></section>`;
}

export function operationDetail(state, ui, area, deal, show) {
  const finance = area === 'financeiro';
  const artist = ROLES[ui.role].artist;
  const record = productionRecord(state, show.id);
  const productionEditor = canEditProduction(state, show, ui.role);
  const shared = finance ? sharedWith(state, show.id) : [];
  return `<a href="#${area}" class="back-link">${icon('left', 16)} ${labels[area]}</a>
    <header class="page-heading detail-intro"><div><div class="titleline"><h1 tabindex="-1">${esc(show.title)}</h1>${badge(status(show))}</div>
      <p>${esc(show.artist)} · ${esc(productionName(show.productionAssignment))}</p></div>
      <div class="detail-actions"><a class="button secondary" href="#resumo/${esc(show.id)}">Ver resumo na Agenda</a>
        ${finance && canOpenProduction(ui.role, show) ? '<a class="button secondary" href="#producao/' + esc(show.id) + '">Abrir Produção</a>' : ''}
        ${!finance && canOpenFinance(ui.role, show) ? '<a class="button secondary" href="#financeiro/' + esc(show.id) + '">Abrir Financeiro</a>' : ''}</div>
    </header>
    ${!artist ? '<div class="mobile-value"><span>Custo conhecido registrado aqui</span><strong>' + money(totals(record).cost) + '</strong></div>' : ''}
    <div class="detail-layout p02-layout">
      <div class="panel detail-body">
        ${showContext(state, deal, show, ui.role, finance)}
        ${!finance && supervisors(ui.role) ? assignment(show) : ''}
        ${costBlock(state, show, ui, record, finance, finance || productionEditor, artist, 'team')}
        ${costBlock(state, show, ui, record, finance, finance || productionEditor, artist, 'expense')}
        ${finance && shared.length ? `<section class="detail-section"><h2>Despesas comuns de outros Shows</h2><ul class="timeline">
          ${shared.map(({ origin, entry }) => `<li><a href="#financeiro/${esc(origin)}">${esc(entry.description)}</a>${allocationSummary(state, entry, true)}</li>`).join('')}</ul></section>` : ''}
        ${!artist ? cashBlock(record, 'resources', finance || productionEditor) : ''}
        ${finance ? cashBlock(record, 'receipts', true) : ''}
        ${artist ? `<section class="detail-section"><h2>Prestação</h2><p>${tag(...productionStatus(show, record))}</p></section>` :
          deliveryBlock(state, show, record, !finance && productionEditor)}
      </div>
      <aside class="detail-side">
        ${!artist ? costSummary(record, finance, shared) : ''}
        ${finance ? negotiated(deal, show) + '<section class="panel edit-section"><h2>Pendências de conciliação</h2><p>Déficit, excedente de carreira e mudanças de destino aguardam validação do Financeiro (RF-04).</p></section>' : ''}
        ${operationHistory(show, record, artist)}
      </aside>
    </div>`;
}

export { sampleProof };
