import { position } from './settlement.mjs';
import { settlementPanel } from './settlement-views.mjs';
import { ARTISTS, ROLES, SPECIAL_FIELDS, amountInput, commercialValue, effectiveDate, formatDate,
  findShow, installmentBase, money, paymentText, status, uid } from './domain.mjs';
import { activeEntries, activePayments, balance, canDeliverProduction, canEditCosts, canOpenFinance, canOpenProduction,
  deliveryForTeam, directPaymentQuote, entryName, entryPaymentDetails, externalDue, externalProduction, financeList, internal, knownPreviouslyPaid, legacyShared, paid, paymentDivergence,
  person, peopleCatalog, priorShows, productionList, productionModes, productionName, productionRecord, receiver,
  supervisors, totals } from './production.mjs';
import { badge, check, empty, esc, fact, field, heading, icon, input, localTime, localToday, normalize, option,
  rowMenu, select, seller } from './views.mjs';

import { accountReceipts, eligibleForSignal, receiptBooks, receiptHolder, receiptKey, suggestSignalInstallment } from './receipts.mjs';
import { receiptLink, signalScope, showSignals, signalLabel } from './signals.mjs';
import { actorTeamId, termsOf } from './economics.mjs';
import { NINE_TEAM_ID, actorWithContext, resolveActor, showFinanceTeamId, showProductionTeamId, teamName } from './teams.mjs';

const labels = { producao: 'Produção', financeiro: 'Financeiro', comercial: 'Comercial' };
export const r2ModalCommands = new Set([
  'cost-team', 'cost-expense', 'cost-edit', 'cost-remove', 'cost-history',
  'import-team', 'delivery-confirm', 'delivery-view', 'show-history',
]);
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
const r2Pill = (label, kind = '') => `<span class="pill${kind ? ' ' + kind : ''}">${esc(label)}</span>`;
const initials = name => String(name ?? '?').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();
const portrait = (name, alt = false) => `<span aria-hidden="true" class="p-portrait${alt ? ' alt' : ''}">${esc(initials(name))}</span>`;
const r2Metric = (label, value, sub) => `<div class="metric"><small>${esc(label)}</small><strong>${esc(value)}</strong><small>${esc(sub)}</small></div>`;
const when = at => new Date(at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const date = value => value ? formatDate(value) : 'A definir';
const productionStatus = (show, record, teamId = NINE_TEAM_ID) => {
  const deliv = deliveryForTeam(record, teamId);
  if (deliv) return ['Entregue', 'ok'];
  if (teamId !== NINE_TEAM_ID) {
    if (status(show) !== 'confirmed') return ['Compromisso ' + ({ negotiation: 'em negociação', historical: 'histórico', postponed: 'adiado', canceled: 'cancelado', expired: 'expirado' }[status(show)] ?? 'em revisão'), ''];
    return ['Em produção', 'warn'];
  }
  if (!internal(show)) return [productionName(show.productionAssignment), ''];
  if (status(show) !== 'confirmed') return ['Compromisso ' + ({ negotiation: 'em negociação', historical: 'histórico', postponed: 'adiado', canceled: 'cancelado', expired: 'expirado' }[status(show)] ?? 'em revisão'), ''];
  return ['Em produção', 'warn'];
};

export function orderedEvents(items) {
  return items
    .map((item, index) => {
      const parsed = item?.at ? Date.parse(item.at) : NaN;
      return { item, index, time: Number.isFinite(parsed) ? parsed : -Infinity };
    })
    .sort((a, b) => (b.time - a.time) || (b.index - a.index))
    .map(entry => entry.item);
}

export function deliveryReviewStats(state, record, teamId = null) {
  const rows = activeEntries(record, teamId);
  let missingPay = 0;
  let missingProof = 0;
  for (const entry of rows) {
    const info = entryPaymentDetails(state, entry);
    if (!info.recipientName || !info.recorded.destination) missingPay++;
    if (entry.kind === 'expense' && !entry.proof) missingProof++;
  }
  return { count: rows.length, missingPay, missingProof };
}

export function operationList(state, ui, area) {
  const finance = area === 'financeiro';
  const actor = actorWithContext(ui.role, ui.ctx);
  const viewTeamId = actorTeamId(state, actor);
  const actorCtx = state?.people ? resolveActor(state, actor) : null;
  const scoped = finance ? financeList(state, actor) : productionList(state, actor);
  const artistRole = Boolean(actorCtx ? actorCtx.isArtist : ROLES[ui.role]?.artist);
  const accounts = new Map();
  function economicBalances(show) {
    if (!finance || !show.economicTerms?.length) return null;
    if (!accounts.has(show.id)) {
      const p=position(state,show.id, { viewTeamId });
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
      if (econ && !activeEntries(record, viewTeamId).length) return 'review';
      const total = totals(record, viewTeamId);
      if (!activeEntries(record, viewTeamId).length) return 'empty';
      if (total.pending) return 'review';
      if (total.due) return total.paid ? 'partial' : 'due';
      return total.paid || total.previouslyPaid ? 'paid' : 'zero';
    }
    const deliv = deliveryForTeam(record, viewTeamId);
    const isManagedHere = viewTeamId === NINE_TEAM_ID ? internal(show) : showProductionTeamId(state, show) === viewTeamId;
    return deliv ? 'delivered' : (isManagedHere && status(show) === 'confirmed' ? 'open' : 'other');
  };
  const phaseLabels = finance ? { closed:'Fechado', revising:'Em revisão', ready:'Apto a fechar', due: 'A pagar', partial: 'Pago em parte', paid: 'Custos pagos', zero: 'Saldo zero conhecido', review: 'Dados a conferir', empty: 'Sem lançamentos' } :
    { open: 'Em produção', delivered: 'Entregue', other: 'Outras situações' };
  const query = normalize(ui.operationQuery.trim());
  const rows = scoped.filter(show =>
    (!ui.operationArtist || show.artist === ui.operationArtist) &&
    (!ui.operationStatus || operationState(show) === ui.operationStatus) &&
    (!query || normalize([show.title, show.artist, show.city].join(' ')).includes(query)))
    .sort((a, b) => (effectiveDate(a) || '9999').localeCompare(effectiveDate(b) || '9999') || (a.time || '99').localeCompare(b.time || '99'));
  const scopedArtists = [...new Set(scoped.map(show => show.artist))];
  const artists = [
    ...ARTISTS.filter(artist => scopedArtists.includes(artist)),
    ...scopedArtists.filter(artist => !ARTISTS.includes(artist)),
  ];
  if (!finance) {
    const openCount = scoped.filter(show => operationState(show) === 'open').length;
    const deliveredCount = scoped.filter(show => operationState(show) === 'delivered').length;
    const primaryArtist = artists[0] || '';
    return `<div class="head">
        <div>
          <div class="eyebrow">Operação dos Shows</div>
          <h1 id="pageTitle" tabindex="-1">Produção</h1>
          <p class="subtitle">${artistRole ? 'Consulte as informações e a equipe dos seus Shows.' : 'Equipe, despesas e prestação de contas no mesmo lugar.'}</p>
        </div>
      </div>
      <div class="panel p-metrics">
        ${r2Metric('Shows no seu escopo', scoped.length, scoped.length === 1 ? 'Apresentação' : 'Apresentações')}
        ${r2Metric('Em produção', openCount, 'Prestação aberta')}
        ${r2Metric('Entregues', deliveredCount, 'Ao Financeiro')}
      </div>
      <section class="panel" aria-label="Shows de Produção">
        <div class="p-filters">
          <label class="p-search">Buscar Show<input name="operationQuery" value="${esc(ui.operationQuery)}" type="search"
            placeholder="Artista, evento ou cidade" aria-label="Buscar Show, artista ou cidade" data-filter></label>
          <label>Artista${select('operationArtist', option('', 'Todos os artistas', ui.operationArtist) + artists.map(artist => option(artist, artist, ui.operationArtist)).join(''), 'aria-label="Filtrar artista" data-filter')}</label>
          <label>Situação${select('operationStatus', [['', 'Todas'], ...Object.entries(phaseLabels)].map(([key, title]) => option(key, title, ui.operationStatus)).join(''), 'aria-label="Filtrar situação do setor" data-filter')}</label>
        </div>
        <div class="p-list">
          ${rows.length ? `<div class="p-listhead" aria-hidden="true"><span>Artista / Show</span><span>Data</span><span>Responsável</span><span>Situação</span><span></span></div>
            <div class="p-rows">${rows.map(show => {
              const record = productionRecord(state, show.id);
              const total = totals(record, viewTeamId);
              const entriesCount = activeEntries(record, viewTeamId).length;
              const [statusLabel, statusKind] = productionStatus(show, record, viewTeamId);
              return `<a class="p-showrow" id="show-${esc(show.id)}" href="#producao/${esc(show.id)}">
                <span class="p-identity">${portrait(show.artist, show.artist !== primaryArtist)}<span>
                  <small>${esc(show.artist)}</small>
                  <strong>${esc(show.title)}</strong>
                  ${show.city ? '<small>' + esc(show.city) + '</small>' : ''}
                </span></span>
                <span class="p-date"><strong>${date(show.date)}</strong><small>${localTime(show)}</small></span>
                <span class="p-owner">${esc(viewTeamId === NINE_TEAM_ID ? productionName(show.productionAssignment) : teamName(state, viewTeamId))}${!artistRole && entriesCount ? '<small>' + money(total.cost) + ' em custos</small>' : ''}</span>
                <span class="p-status">${r2Pill(statusLabel, statusKind)}</span>
                <span class="p-arrow" aria-hidden="true">›</span>
              </a>`;
            }).join('')}</div>` : `<p class="p-empty">${!scoped.length && ROLES[ui.role]?.producer
              ? 'Nenhum Show encontrado. Se você esperava um Show importado, peça ao Gestor ou ADMIN para conferir a responsabilidade na Produção.'
              : 'Nenhum Show encontrado. Ajuste os filtros.'}</p>`}
        </div>
        <div class="p-foot">${rows.length} ${rows.length === 1 ? 'apresentação' : 'apresentações'}</div>
      </section>`;
  }
  return heading(labels[area], 'Confira pagamentos, recebimentos e pendências por Show.') +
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
        <th scope="col">Falta pagar</th><th scope="col">Situação</th><th scope="col" class="row-arrow"><span class="sr-only">Abrir</span></th></tr></thead><tbody>
        ${rows.map(show => {
          const record = productionRecord(state, show.id);
          const total = totals(record);
          const url = '#'+area+'/'+esc(show.id);
          return `<tr class="commercial-row"><td class="row-title"><small class="r2-artist">${esc(show.artist)}</small><a href="${url}">${esc(show.title)}</a>${show.city ? '<small>' + esc(show.city) + '</small>' : ''}</td>
            <td class="commercial-date">${date(show.date)}<small>${localTime(show)}</small></td>
            <td class="row-value">${(operationState(show) === 'empty' ? '—' : money(total.due+(economicBalances(show)?.due ?? 0n))) + (total.pending ? '<small>Saldo conhecido</small>' : '')}</td>
            <td class="row-status">${tag(phaseLabels[operationState(show)])}</td>
            <td class="row-arrow"><a href="${url}" tabindex="-1" aria-hidden="true">${icon('right', 17)}</a></td></tr>`;
        }).join('')}</tbody></table>` : empty('Nenhum Show encontrado', 'Consulte os Shows da Agenda ou ajuste os filtros desta lista.') }
      <p class="table-foot">${rows.length} ${rows.length === 1 ? 'apresentação' : 'apresentações'}</p>
    </section>`;
}

function r2Fact(k, v) {
  return `<div class="p-fact"><small>${esc(k)}</small><strong>${esc(v || 'A definir')}</strong></div>`;
}

function showContext(state, deal, show, role, finance) {
  const venue = state.venues.find(item => item.id === show.venueId);
  const evidence = deal.evidence.find(item => item.id === show.confirmedWith);
  const signals = showSignals(deal, show.id);
  const artist = Boolean(state?.people ? resolveActor(state, role).isArtist : ROLES[typeof role === 'object' ? (role?.role || role?.id) : role]?.artist);
  const operationalContact = [show.venueTelephone || venue?.telephone, show.venueEmail || venue?.email,
    !show.contactSourceClientId && show.contact].filter(Boolean).join(' · ');
  if (!finance) {
    const timeText = show.time
      ? show.time + (show.overnight && show.date ? ' · ' + date(effectiveDate(show)) + ' (D+1)' : '')
      : 'Horário a definir';
    return `<section class="panel p-card">
      <div class="eyebrow">Herdado do Show</div>
      <h2 id="p02-context" tabindex="-1">Informações do evento</h2>
      ${r2Fact('Data do evento', date(show.date))}
      ${r2Fact('Apresentação', timeText)}
      ${r2Fact('Local', [venue?.name, show.city].filter(Boolean).join(' · ') || 'A definir')}
      ${r2Fact('Endereço', show.address || 'A definir')}
      ${!artist ? r2Fact('Contato operacional', operationalContact || 'A definir') : ''}
      ${!artist ? r2Fact('Ponte comercial', seller(deal.owner)) : ''}
      ${artist ? r2Fact('Meu valor autorizado', amount(show.artistValue)) : ''}
      ${r2Fact('Responsável', productionName(show.productionAssignment))}
      ${!artist && evidence ? r2Fact('Confirmação comercial', evidence.type === 'contract' ? 'Contrato assinado de teste' : 'Sinal informado') : ''}
      ${!artist && signals.some(item => item.status === 'missing') ? '<p class="p-note warn" style="margin-top:10px">Sinal não localizado. A confirmação comercial permanece.</p>' : ''}
    </section>`;
  }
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
    ? `<a class="link" href="${esc(proof.data)}" download="${esc(proof.name)}">📎 ${esc(proof.name)}</a>` : noProof;
}

function receiverSelectOptions(state, selectedId = '') {
  return option('', 'Informar diretamente', selectedId) +
    peopleCatalog(state).map(p => option(p.id, p.name, selectedId)).join('');
}

function costForm(state, kind, entry = {}, external = false, financial = false) {
  const team = kind === 'team';
  const isEdit = Boolean(entry.id);
  const prof = team && entry.personId ? person(state, entry.personId) : null;
  const otherChecked = Boolean(team && ((entry.receiverId && entry.receiverId !== entry.personId) || (entry.personId && entry.recipient)));
  const payInfo = isEdit ? entryPaymentDetails(state, entry) : null;
  const pixValue = isEdit
    ? (entry.destinationOverride || entry.destination ? entry.destination : (payInfo?.recorded?.destination || ''))
    : '';
  const pixType = isEdit
    ? (entry.destinationOverride || entry.destination ? (entry.destinationType || 'pix') : (payInfo?.recorded?.destinationType || 'pix'))
    : 'pix';
  const linkedReceiverId = team ? (otherChecked ? (entry.receiverId || '') : '') : (entry.receiverId || '');
  const linkedRec = linkedReceiverId ? person(state, linkedReceiverId) : null;
  const recipientText = team
    ? (otherChecked ? (linkedRec?.name || entry.recipient || '') : '')
    : (linkedRec?.name || entry.recipient || '');
  const descId = 'r2-desc-' + uid();
  const amountId = 'r2-amount-' + uid();
  const queryId = 'r2-query-' + uid();
  const hintId = 'r2-hint-' + uid();
  const matchesId = 'r2-matches-' + uid();
  const recipientId = 'r2-recipient-' + uid();
  const recHintId = 'r2-rec-hint-' + uid();
  const recMatchesId = 'r2-rec-matches-' + uid();
  const destTypeId = 'r2-dest-type-' + uid();
  const destId = 'r2-dest-' + uid();
  const pixHelpId = 'r2-pix-help-' + uid();
  const proofId = 'r2-proof-' + uid();
  const proofHelpId = 'r2-proof-help-' + uid();
  const noteId = 'r2-note-' + uid();
  const catId = 'r2-cat-' + uid();

  const whoBlock = team
    ? `<div data-person-picker data-r2-picker>
        <label for="${queryId}">Nome do profissional</label>
        <input id="${queryId}" name="personIdQuery" type="search" value="${esc(prof?.name || (!entry.personId ? entry.recipient : '') || '')}"
          placeholder="Digite o nome ou busque um cadastro" autocomplete="off" maxlength="100"
          data-person-query aria-describedby="${hintId}" aria-controls="${matchesId}">
        ${hidden('personId', entry.personId || '')}
        ${hidden('createPerson', '1')}
        ${hidden('confirmNewPerson', '')}
        <p class="p-picked" id="${hintId}" role="status" data-person-summary data-state="${prof ? 'selected' : 'empty'}">${prof ? 'Cadastro selecionado: ' + esc(prof.name) : ''}</p>
        <div class="p-suggestions" id="${matchesId}" data-person-matches role="group" aria-label="Cadastros encontrados" hidden></div>
      </div>`
    : '';

  const receiverPickerHtml = `<div data-receiver-picker>
      <label for="${recipientId}">${team ? 'Quem deve receber?' : 'Quem deve receber ou ser ressarcido?'}</label>
      <input id="${recipientId}" name="receiverIdQuery" type="search" value="${esc(recipientText)}"
        placeholder="Busque um cadastro ou informe pessoa/empresa" maxlength="100" autocomplete="off"
        data-recipient-input data-receiver-query aria-describedby="${recHintId}" aria-controls="${recMatchesId}">
      ${hidden('receiverId', linkedReceiverId)}
      ${hidden('confirmAdHocReceiver', '')}
      <p class="p-picked" id="${recHintId}" role="status" data-receiver-summary data-state="${linkedRec ? 'selected' : 'empty'}">${linkedRec ? 'Cadastro selecionado: ' + esc(linkedRec.name) : ''}</p>
      <div class="p-suggestions" id="${recMatchesId}" data-receiver-matches role="group" aria-label="Destinatários encontrados" hidden></div>
    </div>`;

  const recipientBlock = team
    ? `<label class="p-check"><input type="checkbox" name="otherReceiver" value="1" data-other-receiver ${otherChecked ? 'checked' : ''}>Outra pessoa recebe este pagamento</label>
      <div data-other-box ${otherChecked ? '' : 'hidden'}>${receiverPickerHtml}</div>`
    : receiverPickerHtml;

  const categoryBlock = !team && financial
    ? `<div><label for="${catId}">Finalidade no Show</label>
        <select id="${catId}" name="costCategory">${[
          ['own', 'Despesa do Show'],
          ['logistics', 'Logística do Show'],
          ['unknown', 'A conferir'],
          ['external', 'Pago diretamente pelo contratante'],
        ].map(([value, label]) => option(value, label, entry.classifications?.at(-1)?.category ?? (entry.id ? 'unknown' : 'own'))).join('')}</select></div>`
    : '';

  const proofBlock = team
    ? ''
    : `<div class="p-proof-input">
        <label for="${proofId}">Comprovante da despesa</label>
        <p class="muted">Anexe o comprovante para facilitar a conferência pelo Financeiro.</p>
        <input id="${proofId}" type="file" name="receiptFile" accept=".png,.jpg,.jpeg,.webp,.pdf,.txt" aria-describedby="${proofHelpId}">
        <p id="${proofHelpId}" class="muted">Use um arquivo fictício PNG, JPG, WebP, PDF ou TXT de até 256 KB.</p>
        ${entry.proof ? '<p class="p-proof">' + proofLink(entry.proof) + '</p><label class="p-check"><input type="checkbox" name="clearProof" value="1">Excluir comprovante do lançamento</label>' : ''}
        <label class="p-check"><input type="checkbox" name="sampleProof" value="1">Usar recibo sintético de exemplo</label>
      </div>`;

  return `<form class="p-form" data-operation="entry" data-r2-cost-form data-cost-kind="${kind}" novalidate>
    ${hidden('requestId', uid())}${hidden('kind', kind)}${hidden('id', entry.id || '')}
    ${whoBlock}
    <div><label for="${descId}">${team ? 'Função' : 'Descrição da despesa'}</label>
      <input id="${descId}" name="description" value="${esc(entry.description || '')}" maxlength="120" ${team ? '' : 'required'}></div>
    <div><label for="${amountId}">${team ? 'Remuneração (R$)' : 'Valor da despesa (R$)'}</label>
      <input id="${amountId}" name="amount" value="${esc(amountInput(entry.amount))}" inputmode="decimal" data-numeric="money" maxlength="23" placeholder="0,00" aria-describedby="${amountId}-error"><small id="${amountId}-error" class="time-error" data-numeric-error aria-live="polite" hidden></small></div>
    ${recipientBlock}
    <div class="two">
      <div><label for="${destTypeId}">Meio de recebimento</label>
        <select id="${destTypeId}" name="costDestinationType" data-dest-type>
          ${option('pix', 'Pix', pixType || 'pix')}${option('other', 'Outro meio', pixType)}
        </select></div>
      <div><label for="${destId}">Pix ou dados de recebimento</label>
        <input id="${destId}" name="costDestination" value="${esc(pixValue)}" maxlength="180" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="Informe os dados de pagamento" aria-describedby="${pixHelpId}" data-dest-input></div>
    </div>
    <p id="${pixHelpId}" class="muted p-field-help">Informe os dados do destinatário para agilizar o pagamento.</p>
    <label class="p-check" data-update-pix-box hidden><input type="checkbox" name="updatePix" value="1">Atualizar também o cadastro para próximos Shows</label>
    ${!team ? '<label class="p-check" data-save-receiver-box hidden><input type="checkbox" name="saveReceiver" value="1">Salvar destinatário para reutilizar</label>' : ''}
    ${categoryBlock}
    ${proofBlock}
    <details class="p-more"${entry.note ? ' open' : ''}><summary>Observação (opcional)</summary>
      <div><label for="${noteId}">Observação</label><textarea id="${noteId}" name="note" rows="2" maxlength="240">${esc(entry.note || '')}</textarea></div>
    </details>
    ${external && !isEdit ? '<label class="p-check"><input type="checkbox" name="nineCost" value="1">A Nine é responsável por este custo específico.</label>' : ''}
    <p class="muted">Valor em branco fica a definir.</p>
    ${errorBox}
    <div class="p-modalfoot">
      <button type="button" data-action="close-overlay">Cancelar</button>
      <button type="submit" class="primary">${team ? 'Salvar profissional' : 'Salvar despesa'}</button>
    </div>
  </form>`;
}

export function importTeamForm(state, show, role, selectedSourceId = '') {
  const sources = priorShows(state, show, role);
  if (!sources.length) return '<p class="p-import-empty">Nenhum Show anterior com equipe disponível neste escopo.</p><div class="p-modalfoot"><button type="button" data-action="close-overlay">Fechar</button></div>';
  const src = sources.find(item => item.id === selectedSourceId) ?? sources.at(-1);
  const currentRecord = productionRecord(state, show.id);
  const occupied = new Set(activeEntries(currentRecord).filter(item => item.kind === 'team').map(item => item.personId || item.recipient));
  const choices = activeEntries(productionRecord(state, src.id))
    .filter(item => item.kind === 'team')
    .map(item => ({ item, already: occupied.has(item.personId || item.recipient) }));
  const available = choices.filter(choice => !choice.already).length;
  const sourceId = 'r2-import-source-' + uid();
  return `<form class="p-form" data-operation="import" novalidate>
    ${hidden('requestId', uid())}
    <p>Selecione apenas quem participa deste Show. Os valores ficam em branco por padrão.</p>
    <div><label for="${sourceId}">Show anterior</label>
      <select id="${sourceId}" name="source" data-import-source>${sources.map(item => option(item.id, item.title + ' · ' + date(item.date), src.id)).join('')}</select></div>
    ${available ? '' : '<p class="p-import-empty">Todos os profissionais deste Show anterior já estão na equipe atual. ' + (sources.length > 1 ? 'Escolha outro Show anterior, se necessário.' : 'Nenhuma pessoa precisa ser adicionada.') + '</p>'}
    ${choices.map(({ item, already }) => `<label class="p-check"><input type="checkbox" name="entry" value="${esc(item.id)}"${already ? ' disabled' : ''}>${esc(entryName(state, item) + (item.description ? ' · ' + item.description : ''))}${already ? ' (já na equipe)' : ''}</label>`).join('')}
    ${available ? '<label class="p-check"><input type="checkbox" name="copyAmounts" value="1">Trazer também os valores anteriores para editar</label>' : ''}
    <p class="muted">Não copia despesas, pagamentos, comprovantes ou prestação.</p>
    ${errorBox}
    <div class="p-modalfoot">
      ${available
        ? '<button type="button" data-action="close-overlay">Cancelar</button><button type="submit" class="primary">Adicionar selecionados</button>'
        : '<button type="button" data-action="close-overlay">Fechar</button>'}
    </div>
  </form>`;
}

export function deliveryConfirmForm(state, show, record, teamId = NINE_TEAM_ID) {
  const total = totals(record, teamId);
  const review = deliveryReviewStats(state, record, teamId);
  const notes = [];
  if (review.missingPay) notes.push(review.missingPay + ' lançamento(s) com dados de pagamento a completar');
  if (review.missingProof) notes.push(review.missingProof + ' despesa(s) sem comprovante anexado');
  const reviewHtml = notes.length
    ? `<div class="p-delivery-check"><strong>Vale conferir antes de entregar</strong><p>${esc(notes.join(' · '))}.</p></div>`
    : '<p class="muted">Confira os dados de pagamento e os comprovantes das despesas.</p>';
  return `<form class="p-form" data-operation="delivery" novalidate>
    ${hidden('requestId', uid())}
    <p>Confirme que registrou todos os custos sob sua responsabilidade.</p>
    <div class="p-note">
      <small>Custo conhecido</small>
      <h2>${money(total.cost)}</h2>
      <p>${review.count} ${review.count === 1 ? 'lançamento' : 'lançamentos'}${total.unknown ? ' · ' + total.unknown + ' valor(es) a definir' : ''}</p>
    </div>
    ${reviewHtml}
    <p class="muted">Entregar a prestação não registra pagamentos. O Financeiro pode complementar sem reabrir a prestação.</p>
    ${errorBox}
    <div class="p-modalfoot">
      <button type="button" data-action="close-overlay">Cancelar</button>
      <button type="submit" class="primary">Confirmar entrega</button>
    </div>
  </form>`;
}

function deliverySnapshotView(state, record) {
  const delivery = record.delivery;
  if (!delivery) return '<p class="muted">Nenhuma prestação entregue.</p>';
  return `<div class="p-form">
    <p><strong>${money(delivery.cost)}</strong> · ${esc(seller(delivery.by))} · ${when(delivery.at)}</p>
    ${delivery.unknown ? '<p class="muted">' + delivery.unknown + ' valor(es) a definir na entrega.</p>' : ''}
    ${delivery.entries.length
      ? '<ul class="p-history">' + delivery.entries.map(entry => `<li><strong>${esc(entry.nameAtDelivery || entryName(state, entry))} · ${amount(entry.amount)}</strong><small>${esc([entry.description, entry.receiverAtDelivery, labels[entry.origin?.area] || 'Produção'].filter(Boolean).join(' · '))}</small></li>`).join('') + '</ul>'
      : '<p class="muted">Sem lançamentos na entrega original.</p>'}
    <div class="p-modalfoot"><button type="button" data-action="close-overlay">Fechar</button></div>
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
  const payInfo = entryPaymentDetails(state, entry);
  const divergent = !prior && payInfo.divergent;
  const own = isNine(expected);
  const outstanding = balance(entry);
  const suggestion = outstanding > 0n ? outstanding : null;
  const destChooser = divergent ? `<fieldset class="p-dest-choice" data-divergent-dest>
      <legend>Qual destino recebeu este pagamento?</legend>
      <p class="help">Os dados informados neste Show diferem do cadastro atual. Escolha o destino efetivo antes de confirmar.</p>
      <label class="p-radio"><input type="radio" name="destPick" value="recorded" data-choice-dest="${esc(payInfo.recorded.destination)}" data-choice-type="${esc(payInfo.recorded.destinationType || 'pix')}">
        <span>No lançamento: <strong>${esc(payInfo.recorded.destination || 'Sem destino informado')}</strong>${payInfo.recorded.destinationType === 'other' ? ' (Outro meio)' : ''}</span></label>
      <label class="p-radio"><input type="radio" name="destPick" value="current" data-choice-dest="${esc(payInfo.current.destination)}" data-choice-type="${esc(payInfo.current.destinationType || 'pix')}">
        <span>Cadastro atual: <strong>${esc(payInfo.current.destination || 'Sem destino informado')}</strong>${payInfo.current.destinationType === 'other' ? ' (Outro meio)' : ''}</span></label>
      <label class="p-radio"><input type="radio" name="destPick" value="other" data-choice-dest="" data-choice-type="pix">
        <span>Outro destino efetivo (informar abaixo ou deixar em branco)</span></label>
    </fieldset>` : '';
  return form('payment', prior ? 'Salvar correção' : 'Confirmar registro', `
    ${hidden('entryId', entry.id)}${hidden('paymentId', prior?.id)}
    ${hidden('already', already ? '1' : '')}${hidden('partial', partial ? '1' : '')}
    ${divergent ? hidden('destinationChoice', 'pending') + hidden('destinationVersion', payInfo.version) : ''}
    ${destChooser}
    <div class="field-grid">
      ${price('Valor pago', 'amount', prior?.amount ?? suggestion)}
      ${dateControl('Data do pagamento', 'date', date(prior?.date || localToday()))}
      ${field('Quem recebeu o pagamento?', input('recipient', prior?.recipient ?? (own ? '' : expected?.name), 'maxlength="120" autocomplete="off"'))}
      ${field('Meio usado', select('destinationType',
        [option('pix', 'Pix', prior?.destinationType || expected?.destinationType || 'pix'), option('other', 'Outro meio', prior?.destinationType ?? expected?.destinationType)].join('')))}
      ${field('Pix ou destino usado (opcional)', input('destination', prior?.destination ?? (own || divergent ? '' : expected?.destination),
        'maxlength="140" autocomplete="off" autocapitalize="off" spellcheck="false"'))}
    </div>
    ${prior ? noteField('Motivo da correção') :
      noteField('Observação (opcional)') + '<p class="help">Registre um pagamento feito fora do sistema.</p>'}
    ${!prior && !divergent && expected?.previous && suggestion ? '<p class="notice">Os dados de recebimento mudaram. Confira o destino utilizado.</p>' : ''}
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
  const items = orderedEvents([
    { at: entry.origin.at, html: `<li><strong>Registrado em ${labels[entry.origin.area] || 'Produção'}</strong><small>${esc(seller(entry.origin.by))} · ${when(entry.origin.at)}</small>${entry.origin.nineCost ? '<p>Custo de responsabilidade da Nine.</p>' : ''}${entry.origin.fromShow ? '<p>Equipe reaproveitada</p>' : ''}</li>` },
    ...entry.revisions.map(item => ({
      at: item.at,
      html: `<li><strong>Corrigido em ${labels[item.area] || 'Produção'}</strong><small>${esc(seller(item.by))} · ${when(item.at)}</small><p>Anterior: ${esc(entryName(state, { ...entry, ...item.previous }))} · ${amount(item.previous.amount)}${item.previous.note ? ' · ' + esc(item.previous.note) : ''}</p>${atRecord(item.previous)}</li>`,
    })),
  ]);
  return `<div class="p-form">
    ${current ? '<div class="p-note neutral"><strong>Dados de recebimento registrados no custo</strong>' + current + '</div>' : ''}
    <ul class="p-history">${items.map(item => item.html).join('')}</ul>
    ${entry.note ? '<p class="muted">' + esc(entry.note) + '</p>' : ''}
    ${entry.proof ? '<div class="p-proof">' + proofLink(entry.proof) + '</div>' : ''}
    <div class="p-modalfoot"><button type="button" data-action="close-overlay">Fechar</button></div>
  </div>`;
}

function productionPixBlock(state, entry) {
  const info = entryPaymentDetails(state, entry);
  if (!info.recipientName) return '<div class="p-production-pix missing">Destinatário a completar</div>';
  const line = info.recorded.destination
    ? `<div class="p-production-pix">${info.recorded.destinationType === 'other' ? 'Dados de pagamento (Outro meio):' : 'Dados de pagamento:'} <code>${esc(info.recorded.destination)}</code></div>`
    : '<div class="p-production-pix missing">Dados de pagamento a completar</div>';
  const alert = info.divergent
    ? '<small class="p-pix-alert">Cadastro atualizado: confira os dados deste lançamento.</small>'
    : '';
  return line + alert;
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
  const artist = Boolean(state?.people ? resolveActor(state, role).isArtist : ROLES[typeof role === 'object' ? (role?.role || role?.id) : role]?.artist);
  if (artist && !team) return '';
  const entries = activeEntries(record).filter(entry => entry.kind === kind);
  const total = totals(record);
  const canImport = team && editable && internal(show) && priorShows(state, show, role).length > 0;
  return `<section class="panel">
    <div class="p-section">
      <div>
        <h2 id="p02-${kind}" tabindex="-1">${team ? 'Equipe' : 'Despesas'}</h2>
        <p class="muted">${entries.length} ${team ? (entries.length === 1 ? 'profissional' : 'profissionais') : (entries.length === 1 ? 'lançamento' : 'lançamentos')}${artist ? '' : ' · ' + money(team ? total.team : total.expenses)}</p>
      </div>
      ${editable ? `<div class="p-actions">
        ${canImport ? '<button type="button" class="small" data-action="operation-dialog" data-command="import-team">Reaproveitar equipe</button>' : ''}
        <button type="button" class="primary small" data-action="operation-dialog" data-command="cost-${kind}">${team ? 'Adicionar profissional' : 'Adicionar despesa'}</button>
      </div>` : ''}
    </div>
    <div class="p-costs">
      ${entries.length ? entries.map(entry => {
        const payee = receiver(state, entry);
        const title = entryName(state, entry);
        const sub = team ? (entry.description || '') : (payee?.name || 'Destinatário a definir');
        const hasPaid = paid(entry) > 0n || knownPreviouslyPaid(entry) != null;
        return `<div class="p-cost p02-entry${artist ? ' p-readonly' : ''}" data-entry="${esc(entry.id)}">
          <div class="p-identity">
            ${team ? portrait(title) : ''}
            <div>
              <h3>${esc(title)}</h3>
              ${sub ? '<small>' + esc(sub) + '</small>' : ''}
              ${!artist && team && payee?.name && payee.name !== title ? '<small>Recebe: ' + esc(payee.name) + '</small>' : ''}
              ${!artist ? productionPixBlock(state, entry) : ''}
              ${!artist && entry.proof ? '<div class="p-proof">' + proofLink(entry.proof) + '</div>' : ''}
              ${!artist && entry.note ? '<small>' + esc(entry.note) + '</small>' : ''}
            </div>
          </div>
          ${artist ? '' : `<div class="p-value"><strong>${amount(entry.amount)}</strong>${hasPaid ? '<small>Pagamento registrado</small>' : ''}</div>
          ${rowTools(state, entry, editable, false)}`}
        </div>`;
      }).join('') : `<p class="p-empty">${team ? 'Nenhum profissional registrado.' : 'Nenhuma despesa registrada.'}</p>`}
    </div>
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
  return canOpenFinance('admin', show) ? show.title : 'Show fora da visão financeira';
}
const forecastLabel = item => 'Parcela ' + (item.index + 1);
const installmentOptions = (account, current = '') => option('', 'Sem vínculo com parcela', current || '') +
  (current && !account.installments.some(item => item.id === current) ? option(current, 'Parcela anterior · conferir vínculo', current) : '') +
  account.installments.map(item => option(item.id, forecastLabel(item) + ' · ' + amount(item.amount), current)).join('');

function operationalHolders(state, deal, currentId = '') {
  const crewIds = new Set(
    Object.entries(ROLES)
      .filter(([, r]) => r.producer || r.seller)
      .map(([key, r]) => r.beneficiaryId || key),
  );
  const keepIds = new Set(['nine-organization', currentId].filter(Boolean));
  for (const s of deal?.shows ?? []) {
    for (const t of [...(s.economicTerms ?? []), s.confirmedEconomicSnapshot].filter(Boolean)) {
      if (t.holder) keepIds.add(t.holder);
      if (t.payer) keepIds.add(t.payer);
    }
  }
  for (const e of deal?.receipts ?? []) {
    if (e.holder) keepIds.add(e.holder);
  }
  return peopleCatalog(state).filter(p => {
    if (keepIds.has(p.id)) return true;
    if (crewIds.has(p.id)) return false;
    if (p.id.startsWith('ho05-forn-')) return false;
    if (ROLES[p.id]?.producer || ROLES[p.id]?.seller) return false;
    return true;
  });
}

function dealExternalLabel(state, deal) {
  const ext = (deal?.shows ?? [])
    .filter(s => ['external', 'none'].includes(termsOf(s, state, deal).scope))
    .map(s => s.artist);
  const unique = [...new Set(ext)];
  return unique.length ? unique.join(' / ') : 'terceiros';
}

function isDealMixed(state, deal) {
  if (!deal || deal.shows.length <= 1) return false;
  const hasInt = deal.shows.some(s => termsOf(s, state, deal).scope === 'internal');
  const hasExt = deal.shows.some(s => ['external', 'none'].includes(termsOf(s, state, deal).scope));
  return hasInt && hasExt;
}

function originFields(state, deal, origin = {}, legacy = false) {
  const holders = operationalHolders(state, deal, origin.holder ?? '');
  return field('Origem do recebimento', select('book', (legacy && origin.book == null ? option('', 'Origem não registrada', '') : '') + Object.entries(receiptBooks)
    .map(([key, label]) => option(key, label, origin.book ?? (legacy ? '' : 'unknown'))).join(''))) +
    field('Conta / titular que recebeu', select('holder', option('', 'A conferir', origin.holder ?? '') +
      holders.map(p => option(p.id, p.name, origin.holder)).join(''))) +
    (deal.shows.length > 1
      ? field('Apresentação de origem, se comprovada', select('originShow', option('', 'A conferir', origin.originShow ?? '') +
          deal.shows.filter(s => canOpenFinance('admin', s) || s.id === origin.originShow).map(s => option(s.id, s.title + ' · ' + s.artist, origin.originShow)).join('')))
      : '');
}

function destinationChoicesBlock(state, deal, {
  currentBook = '',
  currentHolder = '',
  expectedId = '',
  isMixed = false,
  allowSplit = false,
  requireChoice = false,
  openDetails = false,
  originShow = '',
  referenceNote = '',
} = {}) {
  const expected = expectedId ? person(state, expectedId) : null;
  const isNineContext = Boolean(
    state.ho05SchemaVersion ||
      deal.shows.some(s => termsOf(s, state, deal).holder === 'nine-organization'),
  );
  if (!isNineContext && !expected) {
    return `<details class="inline-edit r1-editor"${openDetails ? ' open' : ''}>
      <summary>Origem e titular do depósito</summary>
      ${originFields(state, deal, { book: currentBook || 'unknown', holder: currentHolder || '', originShow }, true)}
    </details>`;
  }
  const extLabel = dealExternalLabel(state, deal);
  const primaryId = expected?.id || 'nine-organization';
  const primaryName = expected?.name || 'Nine Shows';
  let selected = '';
  if (currentBook === 'internal' && currentHolder === primaryId) selected = 'nine';
  else if (currentBook === 'external') selected = 'external';
  else if (currentBook === 'internal' && currentHolder && currentHolder !== primaryId) selected = 'other';
  else if (currentBook === 'unknown' && !requireChoice) selected = 'unknown';
  else if (!requireChoice && expected) selected = 'nine';

  const extTeams = [...new Set(deal.shows.map(s => showFinanceTeamId(state, s)).filter(t => t && t !== NINE_TEAM_ID))];
  const multiExt = extTeams.length >= 2;
  const radio = (val, title, sub = '', extraAttrs = '') =>
    `<label class="r-dest-option"><input type="radio" name="destChoice" value="${val}" data-dest-choice ${selected === val ? 'checked' : ''} data-primary-holder="${esc(primaryId)}" ${extraAttrs}><span><strong>${esc(title)}</strong>${sub ? '<small>' + esc(sub) + '</small>' : ''}</span></label>`;

  const options = isMixed
    ? [
        radio('nine', 'Na Nine Shows', 'Entrou no caixa da Nine'),
        ...(multiExt
          ? extTeams.map(tId => radio('ext:' + tId, 'Na ' + teamName(state, tId), 'Recebido fora do caixa da Nine', 'data-team-id="' + esc(tId) + '"'))
          : [radio('external', 'Na equipe externa (' + extLabel + ')', 'Recebido fora do caixa da Nine', extTeams[0] ? 'data-team-id="' + esc(extTeams[0]) + '"' : '')]),
        allowSplit ? radio('split', 'Dividido entre as equipes', multiExt ? 'Informar quanto entrou em cada equipe' : 'Parte entrou na Nine e parte na equipe externa') : '',
        radio('unknown', 'Ainda não sei', 'Registra pagamento do contratante sem confirmar caixa'),
      ].filter(Boolean).join('')
    : [
        radio('nine', 'Na ' + primaryName, expected ? 'Conta prevista neste acordo' : 'Entrou no caixa da Nine'),
        radio('other', 'Recebido em outra conta', 'Escolher outro titular operacional ou recebimento externo'),
        radio('unknown', 'Ainda não sei', 'Confirmar destino posteriormente'),
      ].join('');

  const splitBox = isMixed && allowSplit
    ? `<div class="r-split-box" data-split-box ${selected === 'split' ? '' : 'hidden'}>
        <p class="help">Informe quanto entrou em cada destino. O total comercial é contado uma única vez.</p>
        <div class="field-grid">
          ${multiExt
            ? price('Parte recebida na Nine Shows (R$)', 'splitTeam:' + NINE_TEAM_ID, null) +
              extTeams.map(tId => price('Parte recebida em ' + teamName(state, tId) + ' (R$)', 'splitTeam:' + tId, null)).join('')
            : price('Parte recebida na Nine Shows (R$)', 'splitNine', null) +
              price('Parte recebida na equipe externa (' + extLabel + ') (R$)', 'splitExternal', null)}
        </div>
        <output class="p-rate-calc" data-receipt-split-preview aria-live="polite"></output>
      </div>`
    : '';

  const initBook = selected === 'nine' ? 'internal' : selected === 'external' ? 'external' : (currentBook || 'unknown');
  const initHolder = selected === 'nine' ? primaryId : selected === 'external' ? '' : (currentHolder || '');
  const initHolderTeam = selected === 'nine' ? NINE_TEAM_ID : selected === 'external' && extTeams.length === 1 ? extTeams[0] : '';
  const showDetailsOpen = openDetails || selected === 'other';
  const hideDetailsUntilOther = !isMixed && !openDetails;

  return `<fieldset class="r-dest-choices" data-dest-group data-require-choice="${requireChoice ? '1' : '0'}">
      <legend>Onde o dinheiro entrou?</legend>
      ${hidden('holderTeamId', initHolderTeam)}
      ${referenceNote ? '<p class="help">' + esc(referenceNote) + '</p>' : ''}
      <div class="r-dest-grid">${options}</div>
      ${splitBox}
      <details class="inline-edit r1-editor" data-other-account-details${hideDetailsUntilOther ? ' data-hide-unless-other="1"' : ''}${hideDetailsUntilOther && !showDetailsOpen ? ' hidden' : ''}${showDetailsOpen ? ' open' : ''}>
        <summary>${isMixed ? 'Outra conta ou detalhes' : 'Escolher conta manualmente'}</summary>
        ${originFields(state, deal, { book: initBook, holder: initHolder, originShow }, true)}
      </details>
    </fieldset>`;
}

function receiptOriginForm(state, deal, prior) {
  const expectedId = receiptHolder(deal, state);
  const expected = expectedId ? person(state, expectedId) : null;
  const mixed = isDealMixed(state, deal);
  const priorKnownBook = prior.book && prior.book !== 'unknown' ? prior.book : '';
  const priorKnownHolder = prior.holder || '';
  const priorKnownShow = prior.originShow || '';
  const isSimpleComplement = !priorKnownBook || (priorKnownBook === 'internal' && !priorKnownHolder);
  const suggestedBook = priorKnownBook || (expected && !mixed ? 'internal' : 'unknown');
  const suggestedHolder = priorKnownHolder || (expected && !mixed ? expected.id : '');
  const openManual = Boolean(!mixed && (!expected || expected.id !== 'nine-organization' || (priorKnownHolder && priorKnownHolder !== 'nine-organization')));
  const currentSummary = [
    receiptBooks[prior.book] ?? 'Origem não registrada',
    prior.holder ? 'Titular: ' + (person(state, prior.holder)?.name || prior.holder) : 'Titular não informado',
  ].join(' · ');
  return form('receipt', 'Confirmar origem', `
    ${hidden('receiptId', receiptKey(prior))}${hidden('originOnly', '1')}${hidden('autoAttribute', '1')}
    <div class="p-rate-summary" data-origin-guard data-prior-book="${esc(priorKnownBook)}" data-prior-holder="${esc(priorKnownHolder)}" data-prior-show="${esc(priorKnownShow)}">
      <small>Depósito preservado (valor e data não serão alterados)</small>
      <strong>${money(prior.amount)} · ${date(prior.date)}</strong>
      <small>Atual: ${esc(currentSummary)}${expected ? ' · Previsto no acordo: ' + esc(expected.name) : ''}</small>
    </div>
    ${destinationChoicesBlock(state, deal, {
      currentBook: suggestedBook,
      currentHolder: suggestedHolder,
      expectedId: expected?.id || '',
      isMixed: mixed,
      allowSplit: false,
      requireChoice: false,
      openDetails: openManual,
      originShow: prior.originShow ?? '',
    })}
    <div class="field" data-origin-reason-wrap><label for="r-origin-reason">${isSimpleComplement ? 'Observação (opcional)' : 'Motivo da alteração'}</label><input id="r-origin-reason" name="reason" value="" maxlength="240" placeholder="${isSimpleComplement ? 'Opcional · fica no histórico' : 'Informe o motivo da alteração'}"></div>
  `);
}

function receiptOriginBatchForm(state, deal, account) {
  const mixed = isDealMixed(state, deal);
  const expectedId = receiptHolder(deal, state);
  const expected = expectedId ? person(state, expectedId) : null;
  const pending = account.entries.filter(
    e => !e.voided && (!e.book || e.book === 'unknown' || (e.book === 'internal' && !e.holder)),
  );
  const instLabel = id => {
    const found = account.installments.find(i => i.id === id);
    return found ? 'Parcela ' + (found.index + 1) : 'Depósito';
  };
  const totalPending = pending.reduce((acc, e) => acc + BigInt(e.amount ?? 0), 0n);
  return form('receipt-origin-batch', 'Confirmar destino dos selecionados', `
    ${hidden('autoAttribute', '1')}
    <div class="p-rate-summary">
      <small>Conferência agrupada · apenas recebimentos sem destino confirmado</small>
      <strong>${pending.length} ${pending.length === 1 ? 'lançamento' : 'lançamentos'} · ${money(totalPending)}</strong>
      <small>Recebimentos que já possuem destino confirmado permanecem intactos.</small>
    </div>
    <fieldset class="r-batch-list">
      <legend>Selecione os recebimentos com o mesmo destino</legend>
      ${pending.map(e => `<label class="p-check"><input type="checkbox" name="batchIds" value="${esc(receiptKey(e))}" checked><span><strong>${money(e.amount)}</strong> · ${date(e.date)} · ${esc(instLabel(e.installmentId))}</span></label>`).join('')}
    </fieldset>
    ${destinationChoicesBlock(state, deal, {
      currentBook: !mixed && expected ? 'internal' : '',
      currentHolder: !mixed && expected ? expected.id : '',
      expectedId: expected?.id || '',
      isMixed: mixed,
      allowSplit: false,
      requireChoice: mixed,
      openDetails: false,
    })}
  `);
}

function receiptForm(state,deal,account, installment, prior) {
  const existing = !prior
    ? account.entries.filter(e => !e.voided).map(e => ({ amount: Number(e.amount), date: e.date }))
    : [];
  const alreadyPaid = !prior && ((installment && installment.remaining != null && installment.remaining <= 0n) ||
    (account.remaining != null && account.remaining <= 0n));
  const expectedId = receiptHolder(deal, state);
  const mixed = isDealMixed(state, deal);
  const defaultAmount = prior?.amount ?? (installment?.payable > 0n ? installment.payable : installment?.remaining > 0n ? installment.remaining : null);
  return form('receipt', prior ? 'Salvar correção' : 'Salvar recebimento', `
    ${hidden('receiptId', prior ? receiptKey(prior) : '')}${hidden('draftInstallmentId', installment?.id)}${hidden('autoAttribute', '1')}
    ${alreadyPaid ? '<p class="notice warnnote" data-duplicate-warning>O valor previsto já foi recebido integralmente' +
      (account.remaining != null && account.remaining < 0n ? ' (há excedente registrado de ' + money(-account.remaining) + ')' : '') +
      '. Confirme apenas se houve um novo depósito real; para ajustar um lançamento existente, use o menu de ações do recebimento.</p>' : ''}
    ${!prior ? `<p class="notice warnnote" data-same-receipt-warning data-existing-receipts='${esc(JSON.stringify(existing))}' hidden></p>` : ''}
    <div class="field-grid">
      ${price('Valor recebido', 'amount', defaultAmount)}
      ${dateControl('Data do recebimento', 'date', date(prior?.date || localToday()))}
      ${account.installments.length
        ? field('Parcela', select('installmentId', installmentOptions(account, prior?.installmentId ?? installment?.id)))
        : hidden('installmentId', prior?.installmentId ?? installment?.id ?? '')}
    </div>
    ${prior
      ? originFields(state, deal, prior, true)
      : destinationChoicesBlock(state, deal, {
          currentBook: !mixed && expectedId ? 'internal' : '',
          currentHolder: !mixed && expectedId ? expectedId : '',
          expectedId: expectedId || '',
          isMixed: mixed,
          allowSplit: mixed,
          requireChoice: mixed,
          openDetails: false,
        })}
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
  const expectedId = receiptHolder(deal, state);
  const proofOrigin = evidence.receiptOrigin ?? {};
  const mixed = isDealMixed(state, deal);
  const initBook = proofOrigin.book || (!mixed && expectedId ? 'internal' : '');
  const initHolder = proofOrigin.holder || (!mixed && expectedId && (!proofOrigin.book || proofOrigin.book === 'internal') ? expectedId : '');
  const suggestedInst = suggestSignalInstallment(deal, account, evidence);
  return form('signal-review', 'Confirmar recebimento do sinal', `
    ${hidden('signalId', evidence.id)}${hidden('status', 'confirmed')}${hidden('autoAttribute', '1')}
    <p><strong>${money(evidence.amount)} · ${date(evidence.paidAt)}</strong></p>
    <p class="help">Confira o depósito. Se o valor ou a data forem diferentes dos informados, registre a entrada real e vincule-a aqui. Se ela já aparece no acordo, selecione-a.</p>
    ${eligible.length ? field('Recebimento existente', select('existingId', option('', 'Registrar a partir do sinal informado') +
      eligible.map(entry => option(receiptKey(entry), money(entry.amount) + ' · ' + date(entry.date) + (entry.note ? ' · ' + entry.note : ''))).join(''))) : ''}
    <div data-signal-origin data-signal-amount="${evidence.amount}">
      ${destinationChoicesBlock(state, deal, {
        currentBook: initBook,
        currentHolder: initHolder,
        expectedId: expectedId || '',
        isMixed: mixed,
        allowSplit: mixed,
        requireChoice: mixed && !proofOrigin.book,
        openDetails: false,
        originShow: proofOrigin.originShow ?? '',
        referenceNote: proofOrigin.reference || '',
      })}
    </div>
    ${account.installments.length
      ? field('Parcela (opcional)', select('installmentId', installmentOptions(account, suggestedInst)))
      : hidden('installmentId', suggestedInst || '')}
  `);
}

function receipts(state, deal, show, role, editable) {
  const account = accountReceipts(deal, show, state);
  const heldBy=person(state,receiptHolder(deal, state));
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
  const viewTeamId = actorTeamId(state, role);
  const actorCtx = state?.people ? resolveActor(state, role) : null;
  const finance = area === 'financeiro' && canOpenFinance(role, show, state);
  const production = area === 'producao' && canOpenProduction(role, show, state) && !(actorCtx ? actorCtx.isArtist : ROLES[role]?.artist);
  if (!finance && !production) return null;
  const editable = canEditCosts(state, show, role, area);
  const isOwnExternalProd = viewTeamId !== NINE_TEAM_ID && showProductionTeamId(state, show) === viewTeamId;
  const entry = activeEntries(productionRecord(state, show.id), viewTeamId).find(row => row.id === id);
  const payment = entry?.payments.find(row => row.id === item && !row.voided);
  if (editable && ['cost-team', 'cost-expense'].includes(command)) return [
    command === 'cost-team' ? 'Adicionar profissional' : 'Adicionar despesa',
    costForm(state, command === 'cost-team' ? 'team' : 'expense', {}, !isOwnExternalProd && (externalProduction(show) || ['external', 'none'].includes(show.financeScope)), finance)
  ];
  if (production && editable && command === 'import-team' && internal(show)) {
    return ['Reaproveitar equipe', importTeamForm(state, show, role, id)];
  }
  if (production && command === 'delivery-confirm' && canDeliverProduction(state, show, role)) {
    return ['Entregar ao Financeiro', deliveryConfirmForm(state, show, productionRecord(state, show.id), viewTeamId)];
  }
  const teamDelivery = deliveryForTeam(productionRecord(state, show.id), viewTeamId);
  if (production && command === 'delivery-view' && teamDelivery) {
    return ['Entrega original', deliverySnapshotView(state, { ...productionRecord(state, show.id), delivery: teamDelivery })];
  }
  if (production && command === 'show-history') {
    return ['Histórico do Show', showHistoryModalBody(show, productionRecord(state, show.id))];
  }
  if (entry && ['cost-edit', 'cost-remove', 'cost-history'].includes(command)) {
    if (command === 'cost-history') return ['Histórico do lançamento', costHistory(state, entry)];
    if (!editable) return null;
    return command === 'cost-edit' ? [entry.kind === 'team' ? 'Editar profissional' : 'Editar despesa', costForm(state, entry.kind, entry, false, finance)] :
      ['Excluir lançamento', `<form class="p-form" data-operation="remove" novalidate>${hidden('requestId', uid())}${hidden('entryId', id)}
        <p>Retirar <strong>${esc(entryName(state, entry))}</strong> (${amount(entry.amount)}) da soma? O histórico permanece registrado.</p>
        ${noteField('Motivo da exclusão')}${errorBox}
        <div class="p-modalfoot"><button type="button" data-action="close-overlay">Cancelar</button><button type="submit" class="primary">Excluir lançamento</button></div>
      </form>`];
  }
  if (!finance) return null;
  if (entry && command === 'payments-history') return ['Histórico de pagamentos', paymentHistory(state, entry, editable)];
  if (editable && entry && externalDue(entry)) {
    if (command === 'payment-new' || command === 'payment-partial') {
      const due = balance(entry);
      const divergent = entryPaymentDetails(state, entry).divergent;
      const title = command === 'payment-partial' ? 'Registrar pagamento parcial' :
        divergent && (due > 0n || due == null) ? 'Conferir e registrar pagamento' :
        due > 0n || due == null ? 'Registrar pagamento com outros dados' : 'Registrar pagamento adicional ocorrido';
      return [title, paymentForm(state, entry, { already: true, partial: command === 'payment-partial' })];
    }
    if (payment && command === 'payment-edit') return ['Corrigir pagamento', paymentForm(state, entry, { prior: payment })];
    if (payment && !payment.divergence && command === 'payment-undo') return ['Desfazer registro de pagamento',
      form('payment-undo', 'Desfazer apenas a anotação', hidden('entryId', id) + hidden('paymentId', payment.id) + noteField('Motivo') +
        check('onlyWrongRecord', false, 'Este pagamento não ocorreu para esta pessoa neste item. Estou corrigindo somente a anotação.'))];
  }
  const account = accountReceipts(deal, show, state);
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
  if (command === 'receipt-origin-batch') return ['Confirmar onde foram recebidos', receiptOriginBatchForm(state, deal, account)];
  if (receipt && !receipt.voided && command === 'receipt-origin') return ['Conferir onde foi recebido', receiptOriginForm(state, deal, receipt)];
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

function deliveryBlock(state, show, record, canDeliver, artist) {
  const delivery = record.delivery;
  if (!internal(show) && !delivery) {
    return `<section class="panel p-delivery">
      <div>
        <h2 id="p02-delivery" tabindex="-1">Prestação de Produção</h2>
        <p class="muted">${show.productionAssignment === 'external'
          ? 'Produção externa. Não há prestação pendente da Nine.'
          : show.productionAssignment === 'none'
            ? 'Produção não aplicável. Nenhuma entrega interna será criada.'
            : 'Responsabilidade a definir. Nenhuma entrega interna será criada.'}</p>
      </div>
    </section>`;
  }
  return `<section class="panel p-delivery">
    <div>
      <h2 id="p02-delivery" tabindex="-1">Prestação de Produção</h2>
      <p class="muted">${delivery
        ? 'Entregue por ' + esc(seller(delivery.by)) + ' · ' + when(delivery.at)
        : 'Finalize quando os custos sob sua responsabilidade estiverem registrados.'}</p>
      ${delivery && !artist
        ? '<p><strong>' + money(delivery.cost) + '</strong> na entrega original' + (delivery.unknown ? ' · ' + delivery.unknown + ' a definir' : '') + '</p>'
        : ''}
    </div>
    <div class="p-actions">
      ${delivery && !artist ? '<button type="button" data-action="operation-dialog" data-command="delivery-view">Ver entrega original</button>' : ''}
      ${canDeliver ? '<button type="button" class="primary" data-action="operation-dialog" data-command="delivery-confirm">Entregar ao Financeiro</button>' : ''}
    </div>
  </section>`;
}

function showHistoryItems(show, record, artist = false) {
  const scheduleLabels = ['Horário e data ajustados', 'Apresentação reagendada', 'Responsabilidade de Produção alterada'];
  const commercial = show.history.filter(item => scheduleLabels.includes(item.label) ||
    /adiada|cancelada|local|data.*ocorrido/i.test(item.label)).map(item => ({
      ...item,
      originLabel: 'Comercial',
      detail: item.operationalDetail || (scheduleLabels.includes(item.label) ? item.detail : ''),
    }));
  const prodItems = artist ? [] : record.history.map(item => ({
    ...item,
    originLabel: item.area ? (labels[item.area] || 'Produção') : (ROLES[item.by]?.finance ? 'Financeiro' : 'Produção'),
  }));
  return orderedEvents([...commercial, ...prodItems]);
}

function showHistoryModalBody(show, record) {
  const entries = showHistoryItems(show, record, false);
  return `<div class="p-form">
    ${entries.length
      ? '<ul class="p-history">' + entries.map(item => `<li><strong>${esc(item.label)}</strong><small>${esc(item.originLabel)} · ${esc(seller(item.by))} · ${when(item.at)}</small>${item.detail ? '<p class="muted">' + esc(item.detail) + '</p>' : ''}</li>`).join('') + '</ul>'
      : '<p class="muted">Sem registros adicionais.</p>'}
    <div class="p-modalfoot"><button type="button" data-action="close-overlay">Fechar</button></div>
  </div>`;
}

function summaryAmounts(state,record, finance, deal, show) {
  const econ=finance && show.economicTerms?.length ? position(state,show.id) : null;
  const paidRights=econ?.rows.reduce((n,r)=>n+r.paid,0n) ?? 0n;
  const dueRights=econ?.rows.reduce((n,r)=>n+(r.remaining > 0n ? r.remaining : 0n),0n) ?? 0n;
  const total = totals(record);
  const received = finance ? accountReceipts(deal, show, state).received : 0n;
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
  const entries = showHistoryItems(show, record, artist);
  if (!entries.length) return '';
  return `<section class="panel edit-section">${editor('Histórico do Show', `<ol class="timeline">
    ${entries.map(item => `<li><strong>${esc(item.label)}</strong><small>${esc(item.originLabel)} · ${esc(seller(item.by))} · ${when(item.at)}</small>
      ${item.detail && !artist ? '<p>' + esc(item.detail) + '</p>' : ''}</li>`).join('')}
    </ol>`)}</section>`;
}

export function legacyPanel(state, show, record) {
  const shared = legacyShared(state, show.id);
  if (!shared.length && !record.resources.length) return '';
  return `<section class="panel edit-section pad"><h2>Conciliação de registros anteriores</h2>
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

function productionRidersPanel(show, deal) {
  const sc = show.specialConditions || {};
  const dc = deal?.specialConditions || {};
  const techMode = sc.riderMode || dc.riderMode || (show.riderOriginal ? 'Padrão do artista' : '');
  const techNotUsed = techMode === 'Não utilizar neste Show';
  const techText = techNotUsed
    ? 'Não utilizado neste Show.'
    : sc.rider || dc.rider || show.riderOriginal?.name || show.rider || '';
  const techFile = show.riderOriginal?.file;
  const techChanges = show.riderChanges || [];

  const camMode = sc.camarimRiderMode || dc.camarimRiderMode || (show.camarimRiderOriginal ? 'Padrão do artista' : '');
  const camNotUsed = camMode === 'Não utilizar neste Show';
  const camOrigText = typeof show.camarimRiderOriginal === 'string' ? show.camarimRiderOriginal : show.camarimRiderOriginal?.name;
  const camFile = typeof show.camarimRiderOriginal === 'object' ? show.camarimRiderOriginal?.file : null;
  const camText = camNotUsed
    ? 'Não utilizado neste Show.'
    : sc.camarimRider || dc.camarimRider || show.camarimRider || camOrigText || '';
  const camChanges = show.camarimRiderChanges || [];

  const fileHtml = (f) =>
    f?.data && /^data:(?:application\/pdf|text\/plain|image\/(?:png|jpeg));base64,[A-Za-z0-9+/=]+$/.test(f.data)
      ? `<p><a class="link" download="${esc(f.name)}" href="${esc(f.data)}">📎 ${esc(f.name)}</a></p>`
      : '';

  const renderBox = (title, mode, notUsed, content, file, changes) => `<div class="r-rider-box">
      <div class="row"><h3>${esc(title)}</h3>${r2Pill(notUsed ? 'Não utilizado' : content ? (mode || 'Definido') : 'Não informado', notUsed ? '' : content ? 'ok' : '')}</div>
      <p class="r-rider-content">${esc(content || 'Não informado neste Show.')}</p>
      ${fileHtml(file)}
      ${changes.length ? '<div style="margin-top:8px"><small><strong>Adaptações do Show:</strong></small>' + changes.map(c => '<p class="muted" style="margin:4px 0 0">' + esc(c.note) + ' ' + fileHtml(c.file) + '</p>').join('') + '</div>' : ''}
    </div>`;

  return `<section class="panel p-card" data-production-riders aria-label="Riders do Show">
    <div class="eyebrow">Condições técnicas e camarim</div>
    <h2>Riders do Show</h2>
    <p class="muted">Rider técnico e rider de camarim independentes, preservando a referência registrada na apresentação.</p>
    <div class="r-riders-grid">
      ${renderBox('Rider técnico', techMode, techNotUsed, techText, techFile, techChanges)}
      ${renderBox('Rider de camarim', camMode, camNotUsed, camText, camFile, camChanges)}
    </div>
  </section>`;
}

export function operationDetail(state, ui, area, deal, show) {
  const finance = area === 'financeiro';
  const actor = actorWithContext(ui.role, ui.ctx);
  const viewTeamId = actorTeamId(state, actor);
  const actorCtx = state?.people ? resolveActor(state, actor) : null;
  const artist = Boolean(actorCtx ? actorCtx.isArtist : ROLES[ui.role]?.artist);
  const record = productionRecord(state, show.id);
  const editable = canEditCosts(state, show, actor, area);
  const isOwnExternalProd = viewTeamId !== NINE_TEAM_ID && showProductionTeamId(state, show) === viewTeamId;
  const teamDelivery = deliveryForTeam(record, viewTeamId);
  if (!finance) {
    const total = totals(record, viewTeamId);
    const active = activeEntries(record, viewTeamId);
    const teamCount = active.filter(e => e.kind === 'team').length;
    const expCount = active.filter(e => e.kind === 'expense').length;
    const [statusLabel, statusKind] = productionStatus(show, record, viewTeamId);
    const scopedRecord = { ...record, entries: active, delivery: teamDelivery };
    return `<a href="#producao" class="back-link p-back">‹ Produção</a>
      <div class="head">
        <div>
          <div class="eyebrow">Ficha de Produção${isOwnExternalProd ? ' · ' + esc(teamName(state, viewTeamId)) : ''}</div>
          <div class="p-title"><h1 id="pageTitle" tabindex="-1">${esc(show.title)}</h1>${r2Pill(statusLabel, statusKind)}</div>
          <p class="subtitle">${esc(show.artist)}${show.city ? ' · ' + esc(show.city) : ''} · ${date(show.date)}</p>
        </div>
        <div class="p-actions">
          <a class="p-btn" href="#resumo/${esc(show.id)}">Ver resumo na Agenda</a>
          ${canOpenFinance(actor, show, state) ? '<a class="p-btn" href="#financeiro/' + esc(show.id) + '">Abrir Financeiro</a>' : ''}
        </div>
      </div>
      ${artist ? '' : `<div class="panel p-metrics">
        ${r2Metric('Equipe', money(total.team), teamCount + (teamCount === 1 ? ' profissional' : ' profissionais'))}
        ${r2Metric('Despesas', money(total.expenses), expCount + (expCount === 1 ? ' lançamento' : ' lançamentos'))}
        ${r2Metric('Custo conhecido', money(total.cost), total.unknown ? total.unknown + ' valor(es) a definir' : 'Soma dos lançamentos')}
      </div>`}
      <div class="p-layout">
        <div class="stack">
          ${teamDelivery && editable ? '<p class="p-note">A prestação original está preservada. Você pode complementar ou corrigir custos com histórico.</p>' : ''}
          ${!isOwnExternalProd && !internal(show) && !teamDelivery ? `<p class="p-note neutral">${show.productionAssignment === 'external'
            ? 'Produção externa. Registre apenas custos específicos de responsabilidade da Nine.'
            : show.productionAssignment === 'none'
              ? 'Produção não aplicável. Registre apenas custos específicos de responsabilidade da Nine.'
              : 'Produção sem responsável. ' + (editable ? 'ADMIN pode registrar custos legítimos da Nine.' : 'Defina o vínculo para disponibilizar o Show à equipe.')}</p>` : ''}
          ${productionCosts(state, scopedRecord, show, actor, 'team', editable)}
          ${productionCosts(state, scopedRecord, show, actor, 'expense', editable)}
          ${productionRidersPanel(show, deal)}
          ${isOwnExternalProd
            ? `<section class="panel p-delivery"><div><h2 id="p02-delivery" tabindex="-1">Prestação de Produção (${esc(teamName(state, viewTeamId))})</h2>
                <p class="muted">${teamDelivery ? 'Entregue por ' + esc(seller(teamDelivery.by)) + ' · ' + when(teamDelivery.at) : 'Finalize quando os custos da equipe estiverem registrados.'}</p>
                ${teamDelivery ? '<p><strong>' + money(teamDelivery.cost) + '</strong> na entrega original</p>' : ''}
              </div><div class="p-actions">
                ${teamDelivery ? '<button type="button" data-action="operation-dialog" data-command="delivery-view">Ver entrega original</button>' : ''}
                ${canDeliverProduction(state, show, actor) ? '<button type="button" class="primary" data-action="operation-dialog" data-command="delivery-confirm">Entregar ao Financeiro</button>' : ''}
              </div></section>`
            : deliveryBlock(state, show, scopedRecord, canDeliverProduction(state, show, actor), artist)}
          ${legacyPanel(state, show, record)}
        </div>
        <aside class="stack p-sticky">
          ${showContext(state, deal, show, ui.role, false)}
          ${supervisors(actor, state) ? `<section class="panel p-card p-assign-box"><h2>Responsabilidade</h2>${assignment(show)}</section>` : ''}
          ${artist ? '' : `<section class="panel p-card">
            <h2>Histórico</h2>
            <p class="muted">Ajustes e entrega permanecem vinculados ao Show.</p>
            <div style="margin-top:10px"><button type="button" class="small" data-action="operation-dialog" data-command="show-history">Consultar histórico</button></div>
          </section>`}
        </aside>
      </div>`;
  }
  return `<a href="#${area}" class="back-link">${icon('left', 16)} ${labels[area]}</a>
    <header class="page-heading detail-intro r2-intro"><div><div class="titleline"><h1 tabindex="-1">${esc(show.title)}</h1>${badge(status(show))}</div>
      <p>${esc(show.artist)} · ${date(show.date)} · ${localTime(show)} · ${esc(productionName(show.productionAssignment))}</p></div>
      <div class="detail-actions"><a class="button secondary" href="#resumo/${esc(show.id)}">Ver resumo na Agenda</a>
        ${canOpenProduction(ui.role, show) ? '<a class="button secondary" href="#producao/' + esc(show.id) + '">Abrir Produção</a>' : ''}</div>
    </header>
    <div class="r1-stack r2-ficha">
      ${!artist ? summaryAmounts(state,record, finance, deal, show) : ''}
      <nav class="r1-section-links" aria-label="Seções desta ficha">
        <button type="button" class="button quiet" data-action="operation-jump" data-section="p02-context">Dados do Show</button>
        <button type="button" class="button quiet" data-action="operation-jump" data-section="p03-heading">Apuração e fechamento</button>
        <button type="button" class="button quiet" data-action="operation-jump" data-section="p02-terms">Acordo comercial</button>
        <button type="button" class="button quiet" data-action="operation-jump" data-section="p02-delivery">Ir para prestação</button>
      </nav>
      <div class="r2-section-tabs" role="group" aria-label="Mesa financeira">
        <button type="button" class="button quiet" data-action="finance-tab" data-tab="payments" aria-pressed="${ui.financeTab !== 'receipts'}">Pagamentos</button>
        <button type="button" class="button quiet" data-action="finance-tab" data-tab="receipts" aria-pressed="${ui.financeTab === 'receipts'}">Recebimentos</button>
      </div>${(ui.financeTab === 'receipts' ? receipts(state, deal, show, ui.role, editable) : financeLedger(state, show, record, editable)) + legacyPanel(state, show, record)}
      ${settlementPanel(state,show,ui.role,ui.financeTab)}
      ${deliveryBlock(state, show, record, false, artist)}
      <div class="r1-show-info">${showContext(state, deal, show, ui.role, finance)}${negotiated(deal, show, ui.financeTab === 'receipts')}</div>
      ${operationHistory(show, record, artist)}
    </div>`;
}
