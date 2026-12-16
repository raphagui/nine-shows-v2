import { ARTISTS, ROLES, amountInput, formatDate, money, percentText, uid } from './domain.mjs';
import { balance, canonicalCreditor, financeAccess, peopleCatalog, person, productionRecord, receiver } from './production.mjs';
import { actorTeamId, closed, costClasses, individual, label, last, sum, termsOf, versions } from './economics.mjs';
import { dealTeamPosition, economicPaymentRecipients, isOwnFeeFact, position, receiptAllocation, suggestReceiptDistribution } from './settlement.mjs';
import {
  TEAM_FEE_MODES,
  authorizedNineFeeHolders,
  formatTeamFeeRule,
  isAuthorizedNineFeeHolder,
  teamFeeSummary,
} from './team-fees.mjs';
import { NINE_TEAM_ID, resolveActor, showClosuresForTeam, teamName } from './teams.mjs';
import { agreedQuote } from './r1-agreement.mjs';
import { receiptAssignments, receiptKey } from './receipts.mjs';
import { check, esc, fact, field, heading, icon, input, localToday, option, rowMenu, select } from './views.mjs';

const button = (title, action, id = '', item = '', cls = 'secondary') =>
  '<button type="button" class="button ' +
  cls +
  '" data-action="' +
  action +
  '" data-id="' +
  esc(id) +
  '" data-item="' +
  esc(item) +
  '">' +
  esc(title) +
  '</button>';
const modal = (title, cmd, id = '', item = '') =>
  '<button type="button" class="button secondary" data-action="p03-dialog" data-command="' +
  cmd +
  '" data-id="' +
  esc(id) +
  '" data-item="' +
  esc(item) +
  '">' +
  esc(title) +
  '</button>';
const fmt = (n) => (n == null ? 'A definir' : money(n));
const percent = (u) => (u == null ? 'A definir' : percentText(u) + '%');
const hidden = (key, value) => input(key, value, 'type="hidden"');
const textField = (title, name, value = '', attrs = '') => field(title, input(name, value, attrs));
const dateField = (title,name,iso) => textField(title,name,iso ? formatDate(iso) : '',
  'inputmode="numeric" data-mask="date" maxlength="10" autocomplete="off"');
const amountField = (title, name, value) => textField(title, name, amountInput(value), 'inputmode="decimal"');
const choice = (title, name, items, selected) =>
  field(title, select(name, items.map(([k, v]) => option(k, v, selected)).join('')));
const people = (state, title, name, selected) =>
  choice(title, name, [['', 'A definir'], ...peopleCatalog(state).map((p) => [p.id, p.name])], selected);
function economicRecipientField(state, id, role, prior = null, creditor = null) {
  const selected = prior ? (prior.receiverId || prior.payeeId || '') : (creditor?.id || '');
  const people = economicPaymentRecipients(state, id, role, [selected, creditor?.id]);
  const counts = new Map();
  for (const profile of people) {
    const name = profile.name.trim().toLocaleLowerCase('pt-BR');
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const linked = people.some(profile => profile.id === selected);
  return choice('Destinatário efetivo', 'receiverId', [
    ['', 'Informar nome'],
    ...people.map(profile => [
      profile.id,
      counts.get(profile.name.trim().toLocaleLowerCase('pt-BR')) > 1 ? profile.name + ' · ' + profile.id : profile.name,
    ]),
  ], linked ? selected : '') +
    `<div data-economic-recipient-name ${linked ? 'hidden' : ''}>` +
    textField('Nome de quem recebeu', 'recipient', prior?.recipient ?? '') + '</div>';
}

const nineFeeHoldersField = (state, title, name, selected) => {
  const authorized = authorizedNineFeeHolders(state);
  const authIds = new Set(authorized.map((h) => h.id));
  const others = peopleCatalog(state).filter((p) => !authIds.has(p.id));
  const html =
    '<optgroup label="Contas autorizadas Nine Shows">' +
    authorized.map((h) => option(h.id, h.name, selected)).join('') +
    '</optgroup>' +
    (others.length
      ? '<optgroup label="Outros titulares (exige marcar titular divergente)">' +
        others.map((p) => option(p.id, p.name, selected)).join('') +
        '</optgroup>'
      : '');
  return field(title, select(name, html));
};
const note = (title = 'Motivo ou referência do acordo') => textField(title, 'reason');
const actions = (content) => '<div class="actions p03-actions">' + content + '</div>';
const clock = (at) => new Date(at).toLocaleString('pt-BR');
const author = (by) => ROLES[by]?.name ?? by;
const history = (title, items) =>
  items.length
    ? '<details class="p03-history"><summary>' + esc(title) + '</summary><ul>' + items.join('') + '</ul></details>'
    : '';
const event = (e, detail) =>
  '<li><strong>' + esc(detail) + '</strong><br><small>' + esc(clock(e.at) + ' · ' + author(e.by)) + '</small></li>';
const pdfButtons = (show) =>
  (show.closures ?? [])
    .map((s) =>
      button(
        'PDF ' + (closed(show) && s === last(show.closures) ? 'definitivo' : 'histórico') + ' · v' + s.version,
        'p03-pdf',
        show.id,
        s.version,
      ),
    )
    .join('');
export function artistsPage(state, role) {
  const rKey = typeof role === 'object' && role ? (role.role || role.id || '') : String(role ?? '').split('@')[0];
  const admin = financeAccess(role, state),
    own = state?.people ? (resolveActor(state, role).isArtist ? resolveActor(state, role).artistName : null) : ROLES[rKey]?.artist;
  const content = ARTISTS.filter((a) => admin || own === a)
    .map((artist) => {
      const list = versions(state, artist),
        v = last(list),
        key = String(ARTISTS.indexOf(artist));
      const shows = state.deals.flatMap((d) =>
        d.shows.filter((s) => s.artist === artist && (admin || s.confirmedWith)).map((s) => ({ s, d })),
      );
      const rows = v?.shares
        .filter((s) => admin || s.personId === v.artistPayee)
        .map(
          (s) =>
            '<li><span>' +
            esc(person(state, s.personId)?.name) +
            '</span><strong>' +
            percent(s.units) +
            '</strong></li>',
        )
        .join('');
      return (
        '<section class="panel edit-section p03-card"><header><div><h2>' +
        esc(artist) +
        '</h2><p>' +
        (v ? 'Vigência ' + formatDate(v.effective) + ' · v' + list.length : 'Participação a configurar') +
        '</p></div>' +
        (admin ? modal('Nova versão', 'version', key) : '') +
        '</header>' +
        (rows ? '<ul class="p03-list">' + rows + '</ul>' : '') +
        (admin && v
          ? '<p class="help">' +
            percent(Number(sum(v.shares.map((s) => s.units)))) +
            ' configurado</p>' +
            history(
              'Versões da carreira',
              list.map((v, i) =>
                event(
                  v,
                  'v' +
                    (i + 1) +
                    ' · ' +
                    formatDate(v.effective) +
                    ' · ' +
                    v.shares.map((s) => person(state, s.personId).name + ' ' + percent(s.units)).join(', '),
                ),
              ),
            )
          : '') +
        '<details><summary>Shows e demonstrativos</summary><ul class="p03-list">' +
        shows
          .map(
            ({ s, d }) =>
              '<li><span>' +
              esc(s.title) +
              '<br><small>' +
              fmt(admin ? individual(d, s) : last(d.showPrices)?.values[s.id] ?? s.artistValue) +
              (s.financialReview ? ' · Em revisão' : '') +
              '</small></span>' +
              actions(
                (admin && s.confirmedWith ? '<a href="#financeiro/' + esc(s.id) + '">Ficha financeira</a>' : '') +
                  pdfButtons(s),
              ) +
              '</li>',
          )
          .join('') +
        '</ul></details></section>'
      );
    })
    .join('');
  const packages = state.deals.filter((d) => d.shows.length > 1);
  return (
    heading(
      'Artistas',
      rKey === 'manager'
        ? 'Atribuição econômica dos acordos com múltiplos Shows.'
        : 'Participações por artista e demonstrativos individuais.',
    ) +
    (admin
      ? actions(
          modal('Cadastrar pessoa ou empresa', 'party') +
            modal('Atualizar destino', 'destination') +
            (!state.deals.some((d) => d.id === 'p03-encontro') ? modal('Carregar exemplos P03', 'examples') : ''),
        )
      : '') +
    '<div class="r1-stack">' +
    content +
    ((admin || rKey === 'manager') && packages.length
      ? '<section class="panel edit-section"><h2>Acordos com múltiplos Shows</h2>' +
        packages
          .map(
            (d) =>
              '<p>' +
              esc(d.shows[0].title) +
              ' · ' +
              fmt(d.total) +
              ' ' +
              modal('Atribuir preço', 'prices', d.shows[0].id) +
              '</p>',
          )
          .join('') +
        '</section>'
      : '') +
    '</div>'
  );
}
function economicRow(r, show, editable) {
  const destination = r.payee.destination;
  const direct =
    editable && r.quote
      ? '<button class="button secondary" data-action="p03-paid" data-id="' +
        esc(r.line) +
        '" data-request="' +
        uid() +
        '" data-quote="' +
        esc(r.quote) +
        '">Marcar como pago</button>'
      : '';
  return (
    '<li class="p03-obligation" data-entry="' +
    esc(r.line) +
    '"><div><h3>' +
    esc(r.payee.name) +
    '</h3><small>' +
    label[r.kind] +
    '</small></div><div class="r2-destination">' +
    (destination
      ? '<span>' +
        (r.payee.destinationType === 'other' ? 'Destino' : 'Pix') +
        '</span><span class="r2-key" tabindex="0">' +
        esc(destination) +
        '</span>' +
        '<button type="button" class="button quiet r2-icon-button" data-action="copy-destination" aria-label="Copiar destino de '+esc(r.payee.name)+'">'+icon('copy',17)+'</button>' +
        '<small data-copy-feedback role="status" hidden></small>'
      : '<span>Destino a informar</span>') +
    '</div>' +
    '<dl class="facts">' +
    fact('Prévia', fmt(r.forecast?.amount)) +
    fact('Direito', fmt(r.right?.amount)) +
    fact('Pago', fmt(r.paid)) +
    fact('Saldo', fmt(r.remaining)) +
    '</dl>' +
    (r.difference && r.right
      ? '<p class="notice">Diferença da prévia para o direito: ' +
        fmt(BigInt(r.forecast?.amount ?? 0) - BigInt(r.right.amount)) +
        '</p>'
      : '') +
    actions(
      direct +
        (!direct && editable && (!r.right || r.remaining !== 0n)
          ? modal('Registrar com outros dados', 'payment', show.id, r.line)
          : '') +
        rowMenu(
          r.payee.name,
          show.id,
          [['Detalhes e histórico', 'facts'], editable && direct && ['Registrar com outros dados', 'payment']],
          'p03-dialog',
          r.line,
        ),
    ) +
    '</li>'
  );
}
function closedPanel(show, snap) {
  const shares = snap.rows.filter((r) => r.kind === 'share');
  const line = (label, value) => '<li><span>' + esc(label) + '</span><strong>' + fmt(value) + '</strong></li>';
  return (
    '<section class="panel edit-section p03-card"><header><div><p class="eyebrow">Financeiro</p>' +
    '<h2 id="p03-heading" tabindex="-1">Fechamento definitivo · v' +
    snap.version +
    '</h2><p>Concluído em ' +
    esc(clock(snap.at) + ' · ' + author(snap.by)) +
    '</p></div>' +
    '<div class="p03-result"><small>Resultado da carreira</small><strong>' +
    fmt(snap.result) +
    '</strong></div></header>' +
    '<dl class="facts p03-metrics">' +
    fact('Valor individual', fmt(snap.gross)) +
    fact('Custo efetivo', fmt(snap.cost)) +
    fact('Entrada atribuída', fmt(snap.received)) +
    fact('Saldo a pagar', fmt(0)) +
    '</dl>' +
    '<details><summary>Composição e divisão quitada</summary><ul class="p03-list">' +
    line('Cachê original', snap.base) +
    (snap.budget == null ? '' : line('Verba logística', snap.budget)) +
    line('Custos logísticos', snap.travel) +
    line('Fee Nine Shows', snap.fee) +
    line('Comissão', snap.commission) +
    shares.map((r) => line(r.name + ' · ' + percent(r.units), r.amount)).join('') +
    '</ul></details>' +
    history(
      'Pagamentos dos titulares',
      snap.rows.flatMap((r) =>
        r.payments.map((f) => event(f, r.name + ' · ' + fmt(f.amount) + ' · ' + f.destination)),
      ),
    ) +
    actions(pdfButtons(show) + modal('Revisar fechamento', 'review', show.id)) +
    '</section>'
  );
}
export function settlementPanel(state, show, role, tab) {
  const p = position(state, show.id),
    snap = closed(show) && last(show.closures);
  if (snap) return closedPanel(show, snap);
  if (['external', 'none'].includes(p.terms.scope)) {
    return (
      '<section class="panel edit-section p03-card"><h2 id="p03-heading" tabindex="-1">' +
      (p.terms.scope === 'external' ? 'Gestão financeira externa' : 'Gestão financeira não aplicável') +
      '</h2><p>Custos pontuais de responsabilidade da Nine permanecem na mesa.</p>' +
      actions(pdfButtons(show) + (show.phase !== 'canceled' ? modal('Editar termos', 'terms', show.id) : '')) +
      '</section>'
    );
  }
  const canEdit = show.phase !== 'canceled';
  const title = show.financialReview ? 'Em revisão · v' + show.financialReview.version : 'Apuração do Show';
  const terms = p.terms,
    deal = p.deal;
  return (
    '<section class="panel edit-section p03-card"><header><div><p class="eyebrow">Financeiro</p><h2 id="p03-heading" tabindex="-1">' +
    title +
    '</h2><p>' +
    'Prévia conforme os termos e custos registrados.' +
    '</p></div><div class="p03-result"><small>Resultado da carreira</small><strong>' +
    fmt(p.result) +
    '</strong></div></header>' +
    '<dl class="facts p03-metrics">' +
    fact('Valor individual', fmt(p.gross)) +
    fact('Cachê original', fmt(p.base)) +
    fact('Custo efetivo', fmt(p.cost)) +
    fact('Entrada atribuída', p.disputed || p.pendingAssignment ? 'A conferir · Subtotal válido ' + fmt(p.validReceived) : fmt(p.received)) +
    '</dl>' +
    '<details><summary>Composição e divisão da carreira</summary><dl class="facts">' +
    fact('Verba logística', fmt(p.budget)) +
    fact('Custo logístico', fmt(p.travel)) +
    (p.budget != null ? fact('Diferença logística', fmt(BigInt(p.budget) - p.travel)) : '') +
    ['fee', 'commission']
      .map((k) => fact(label[k] + ' · ' + percent(terms[k]?.units), fmt(p.deductions[k])))
      .join('') +
    '</dl>' +
    '<p>Pagador: ' +
    esc(person(state, terms.payer)?.name || 'A definir') +
    ' · Venda: ' +
    (terms.sold ? formatDate(terms.sold) : 'A definir') +
    '</p>' +
    '<ul class="p03-list">' +
    p.lines
      .filter((l) => l.kind === 'share')
      .map(
        (l) =>
          '<li><span>' +
          esc(person(state, l.personId)?.name) +
          ' · ' +
          percent(l.units) +
          '</span><strong>' +
          fmt(l.amount) +
          '</strong></li>',
      )
      .join('') +
    '</ul></details>' +
    ('<details ' +
      (terms.id ? '' : 'open') +
      '><summary>Pendências de fechamento (' +
      p.issues.length +
      ')</summary><ul>' +
      p.issues.map((s) => '<li>' + esc(s) + '</li>').join('') +
      '</ul></details>') +
    actions(
      pdfButtons(show) +
        (canEdit
          ? modal('Editar termos', 'terms', show.id) +
            (p.costs.length ? modal('Classificar custo', 'classify', show.id) : '') +
            (terms.scope === 'internal' && terms.payer && !p.rights
              ? modal('Anotar fato independente', 'fact', show.id)
              : '') +
            (terms.scope === 'internal'
              ? modal(p.rights ? 'Revisar direitos' : 'Registrar direitos acordados', 'rights', show.id)
              : '') +
            (!p.issues.length ? modal('Fechar Show', 'close', show.id) : '')
          : ''),
    ) +
    history('Histórico econômico', [
      ...(show.economicTerms ?? []).map((t) =>
        event(
          t,
          (t.reason || 'Termos registrados') +
            ' · Fee ' +
            percent(t.fee.units) +
            ' · Comissão ' +
            percent(t.commission.units),
        ),
      ),
      ...(show.rights ?? []).map((r) => event(r, r.reason)),
    ]) +
    '</section>' +
    (deal.shows.length > 1
      ? '<section class="panel edit-section"><h2>Atribuições do pacote</h2>' +
        actions(
          modal('Atribuir preço', 'prices', show.id) +
            (deal.receipts ?? [])
              .filter((r) => !r.voided)
              .map((r) =>
                modal(
                  'Atribuir entrada de ' + fmt(r.amount) + ' · ' + formatDate(r.date),
                  'attribute',
                  show.id,
                  receiptKey(r),
                ),
              )
              .join(''),
        ) +
        '</section>'
      : '') +
    (tab !== 'receipts' && p.rows.length
      ? '<section class="panel edit-section"><h2>Pagamentos de Fee, comissão e carreira</h2><ul class="p03-list">' +
        p.rows.map((r) => economicRow(r, show, canEdit)).join('') +
        '</ul></section>'
      : '')
  );
}
const form = (cmd, id, item, body, submit) =>
  '<form class="context-form p02-form" data-operation="p03-' +
  cmd +
  '">' +
  hidden('target', id) +
  hidden('item', item) +
  hidden('requestId', uid()) +
  body +
  '<p class="form-error notice" role="alert" hidden></p>' +
  actions('<button class="button primary">' + esc(submit) + '</button>') +
  '</form>';
export const shareFields = (state, s = {}) =>
  '<div class="p03-share">' +
  people(state, 'Beneficiário', 'member', s.personId) +
  textField('Participação (%)', 'percent', percentText(s.units), 'inputmode="decimal"') +
  '</div>';
export function economicDialog(state, role, cmd, id, item) {
  const d = state.deals.find((d) => d.shows.some((s) => s.id === id)),
    show = d?.shows.find((s) => s.id === id);
  const rKey = typeof role === 'object' && role ? (role.role || role.id || '') : String(role ?? '').split('@')[0];
  const can = financeAccess(role, state);
  const actorCtx = state?.people ? resolveActor(state, role) : { active: true, isNineAdmin: rKey === 'admin', isFinance: can, isManager: rKey === 'manager', isExternalCtx: false, ctx: NINE_TEAM_ID };
  const viewTeamId = actorTeamId(state, role);
  if (!can && !((rKey === 'manager' || actorCtx.isManager) && cmd === 'prices')) return [];
  const p = show && position(state, id, { viewTeamId }),
    t = p?.terms || {};
  let title,
    body,
    submit = 'Salvar';
  if (cmd === 'examples') {
    title = 'Carregar exemplos P03';
    body = '<p>Adicionar Noite de Veredas e Circuito Cedro com termos fictícios à base local.</p>';
    submit = 'Carregar exemplos';
  } else if (['party', 'destination'].includes(cmd)) {
    title = cmd === 'party' ? 'Cadastrar pessoa ou empresa' : 'Atualizar destino';
    body =
      (cmd === 'party' ? textField('Nome', 'name') : people(state, 'Pessoa ou empresa', 'personId')) +
      choice(
        'Meio de recebimento',
        'destinationType',
        [
          ['pix', 'Pix'],
          ['other', 'Outro meio'],
        ],
        'pix',
      ) +
      textField('Destino de recebimento', 'destination');
  } else if (cmd === 'version') {
    const artist = ARTISTS[Number(id)],
      v = last(versions(state, artist));
    title = 'Nova versão · ' + artist;
    body =
      dateField('Início da vigência', 'effective', '') +
      '<div data-members>' +
      (v?.shares.length ? v.shares : [{}]).map((s) => shareFields(state, s)).join('') +
      '</div>' +
      button('Adicionar participante', 'p03-add') +
      choice(
        'Identidade do artista na divisão',
        'artistPayee',
        [
          ['', 'A definir'],
          ['none', 'Sem participação direta conforme acordo'],
          ...peopleCatalog(state).map((p) => [p.id, p.name]),
        ],
        v?.artistPayee,
      ) +
      '<p class="help">Até quatro casas decimais. Uma versão incompleta pode ser salva.</p>';
  } else if (cmd === 'prices' || cmd === 'attribute') {
    const receipt = d.receipts?.find((r) => receiptKey(r) === item);
    const isPrices = cmd === 'prices';
    title = isPrices ? 'Definir valores dos Shows' : 'Distribuir recebimento entre apresentações';
    const isFirst = isPrices ? !d.showPrices?.length : !receipt?.attributions?.length;
    const suggested = !isPrices && receipt && !receipt.attributions?.length
      ? suggestReceiptDistribution(state, d, receipt)
      : null;
    const knownTotal = isPrices ? d.total : receipt?.amount;
    const headerSummary = isPrices
      ? '<div class="p-rate-summary"><small>Total negociado no acordo</small><strong>' +
        fmt(d.total) +
        '</strong><small>Informe o valor individual de cada apresentação. Os valores conhecidos são preservados.</small></div>'
      : '<div class="p-rate-summary"><small>Recebimento a distribuir · ' +
        formatDate(receipt?.date) +
        (receipt?.holder ? ' · ' + esc(person(state, receipt.holder)?.name || '') : '') +
        '</small><strong>' +
        fmt(receipt?.amount) +
        '</strong><small>Indique qual parte deste depósito pertence a cada apresentação do acordo (não cria novo recebimento).</small></div>';
    const showLabel = (s) => {
      const scopeTag = ['external', 'none'].includes(termsOf(s, state, d).scope) ? 'Gestão externa' : 'Nine';
      const parts = [s.artist, s.title, s.date ? formatDate(s.date) + (s.time ? ' ' + s.time : '') : 'Sem data', scopeTag];
      if (!isPrices) {
        const g = individual(d, s);
        const others = (d.receipts ?? []).filter((e) => e !== receipt && !e.voided);
        const priorAssigned = sum(others.map((e) => receiptAllocation(e, d).values[s.id] ?? 0));
        if (g != null) {
          const left = BigInt(g) - priorAssigned;
          parts.push('Valor ' + fmt(g) + ' · Falta ' + fmt(left > 0n ? left : 0n));
        }
      }
      return parts.join(' · ');
    };
    body =
      headerSummary +
      d.shows
        .map((s) =>
          amountField(
            esc(showLabel(s)),
            'value-' + s.id,
            isPrices
              ? individual(d, s)
              : (receipt?.attributions?.length ? receiptAssignments(receipt, d)[s.id] : suggested?.[s.id] ?? receiptAssignments(receipt, d)[s.id]),
          ),
        )
        .join('') +
      '<output class="p-rate-calc" data-split-preview data-split-target="' + (knownTotal ?? '') + '" aria-live="polite"></output>' +
      (isFirst ? textField('Motivo ou referência (opcional)', 'reason', '') : note());
    submit = isPrices ? 'Salvar valores' : 'Confirmar distribuição';
  } else if (cmd === 'rate') {
    if (!['fee', 'commission'].includes(item)) return [];
    const recordedId = t[item]?.personId || null;
    const canonicalId = canonicalCreditor(state, d, item);
    const effectiveId = recordedId || canonicalId;
    const creditor = effectiveId ? person(state, effectiveId) : null;
    const canonicalPerson = canonicalId ? person(state, canonicalId) : null;
    const ownerName = ROLES[d.owner]?.name || d.owner || 'A definir';
    const historicalDiff = Boolean(recordedId && canonicalId && recordedId !== canonicalId);
    const hasKindRights = Boolean(
      show.rights?.some((r) => r.items?.some((it) => it.kind === item)) ||
      show.specificRights?.some((r) => r.kind === item),
    );
    const hasKindPayments = Boolean(
      show.economicPayments?.some((f) => !f.voided && f.lineId?.startsWith(item + ':')),
    );
    const canAlignCanonical = historicalDiff && !hasKindRights && !hasKindPayments && Boolean(canonicalPerson);
    title = item === 'fee' ? 'Ajustar Fee' : 'Ajustar comissão';
    body = '<p class="subtitle">' +
      (p.base != null
        ? 'Base: cachê original de ' + fmt(p.base) + '. O cálculo da carreira será atualizado.'
        : 'Base de cachê original ainda não discriminada. Sem base conhecida não há cálculo sobre valor global ou logística.') +
      '</p>' +
      (creditor
        ? '<div class="p-rate-summary"><small>' + (item === 'fee' ? 'Credor do Fee' : 'Credor registrado da comissão') + '</small><strong>' + esc(creditor.name) + '</strong>' +
          (historicalDiff && canonicalPerson
            ? '<small>Responsável comercial do acordo: <strong>' + esc(canonicalPerson.name) + '</strong>. ' +
              (canAlignCanonical
                ? 'Credor mantido dos termos anteriores; confirme abaixo apenas se precisar corrigir para o vendedor responsável.'
                : 'Credor mantido dos termos anteriores; já existem direitos ou pagamentos registrados e eventual regularização deve preservar o histórico.') +
              '</small>'
            : '') + '</div>'
        : '<p class="note warnnote">Responsável comercial (' + esc(ownerName) + ') ainda sem beneficiário vinculado neste ambiente. O percentual pode ser salvo, mas o repasse depende dessa vinculação.</p>') +
      (canAlignCanonical
        ? '<div class="p-align-creditor">' +
          check(
            'alignCanonicalCreditor',
            false,
            'Corrigir credor da ' + (item === 'commission' ? 'comissão' : 'taxa') + ' para ' + esc(canonicalPerson.name) + (item === 'commission' ? ' (vendedor responsável)' : ''),
          ) +
          '<small class="muted">Se desmarcado, o acordo registrado com ' + esc(creditor.name) + ' permanece preservado.</small></div>'
        : '') +
      hidden('kind', item) + hidden('termsId', t.id) +
      textField('Percentual (%)', 'percent', percentText(t[item]?.units), 'inputmode="decimal" placeholder="A definir" data-rate-base="' + (p.base ?? '') + '"') +
      '<output class="p-rate-calc" data-rate-preview aria-live="polite"></output>' +
      (t.scope === 'external'
        ? hidden('externalRate', '1') + check('specific', t[item]?.specific, 'Obrigação expressamente devida nesta operação externa')
        : '') +
      '<p class="note">Pagamentos já registrados permanecem no histórico. Uma diferença real exige conferência.</p>';
    submit = 'Salvar ajuste';
  } else if (cmd==='sale') {
    title='Venda e carreira acordada';
    const vs=versions(state,show.artist);
    body=hidden('termsId',t.id)+dateField('Data real da venda','sold',t.sold)+
      choice('Versão da carreira','versionId',[['','Vigente na venda'],...vs.map((v,i)=>[v.id,'v'+(i+1)+' · '+formatDate(v.effective)])],t.explicitVersion?t.versionId:'')+note();
  } else if (cmd==='holders') {
    title='Titulares do acordo';
    body=hidden('termsId',t.id)+people(state,'Titular pagador','payer',t.payer)+
      people(state,'Titular acordado dos recebimentos','holder',t.holder)+note()+
      check('agreed',t.agreed,'Estas condições foram expressamente acordadas com os titulares.');
  } else if (cmd === 'terms') {
    title = 'Composição do preço individual';
    const c=t.composition??show.composition??{};
    const isInitialTerms = !show.economicTerms?.length;
    body=hidden('termsId',t.id)+choice('Composição individual','mode',[
      ['', 'Usar termos comerciais'], ['global', 'Global a discriminar'],['fee', 'Cachê integral'],
      ['client', 'Logística por conta do cliente'],['breakdown', 'Cachê e logística separados']
    ],t.composition?.mode ?? show.composition?.mode)+amountField('Cachê original','base',c.fee ?? (show.composition?.mode === 'global' ? p.gross : null))+amountField('Verba logística','logistics',c.logistics)+
      (isInitialTerms ? textField('Motivo ou referência (opcional)', 'reason', '') : note())+'<output data-terms-preview aria-live="polite"></output>';
  } else if (cmd === 'classify') {
    const chosen = item ? p.costs.find((c) => c.id === item) : p.costs.find((c) => !c.category || c.category === 'unknown') ?? p.costs[0];
    const isFirst = !chosen?.category || chosen.category === 'unknown';
    title = 'Como este custo entra na conta?';
    body =
      (chosen && item
        ? hidden('entryId', chosen.id) +
          '<div class="p-rate-summary"><small>Lançamento</small><strong>' +
          esc(chosen.name + ' · ' + fmt(chosen.amount)) +
          '</strong><small>Confirme o enquadramento para liberar o cálculo da carreira e o fechamento.</small></div>'
        : choice(
            'Lançamento',
            'entryId',
            p.costs.map((c) => [c.id, c.name + ' · ' + fmt(c.amount)]),
            chosen?.id,
          )) +
      choice(
        'Tipo de custo',
        'category',
        [
          ['own', 'Despesa do Show · deduz do resultado da carreira'],
          ['logistics', 'Logística do Show · deduz do resultado da carreira'],
          ...(chosen?.explicitCategory === 'external'
            ? [['external', 'Registro histórico · pago diretamente pelo contratante']]
            : []),
        ],
        chosen?.category && chosen.category !== 'unknown' ? chosen.category : 'own',
      ) +
      (isFirst ? textField('Observação (opcional)', 'reason', '') : note('Motivo da alteração'));
    submit = 'Confirmar tipo';
  } else if (cmd === 'fact') {
    title = 'Anotar pagamento já ocorrido';
    body =
      choice('Origem econômica', 'kind', Object.entries(label)) +
      people(state, 'Titular do direito', 'personId') +
      amountField('Valor pago', 'amount') +
      dateField('Data do pagamento', 'paidDate', localToday()) +
      economicRecipientField(state, id, role) +
      textField('Destino efetivo', 'destination') +
      choice(
        'Meio',
        'destinationType',
        [
          ['pix', 'Pix'],
          ['other', 'Outro meio'],
        ],
        'pix',
      ) +
      note('Origem do fato') +
      check('occurred', false, 'Conferi o destinatário e os dados do pagamento realizado.');
  } else if (cmd === 'rights') {
    title = p.rights ? 'Revisar direitos acordados' : 'Registrar direitos acordados';
    body =
      '<p>Registre a constituição conforme o acordo efetivo com os titulares.</p><ul>' +
      p.lines
        .map(
          (l) =>
            '<li>' + esc(person(state, l.personId).name) + ' · ' + label[l.kind] + ' · ' + fmt(l.amount) + '</li>',
        )
        .join('') +
      '</ul>' +
      note() +
      (p.rights ? check('reagreed', false, 'Os titulares acordaram expressamente esta revisão.') : '');
  } else if (cmd === 'close' || cmd === 'review') {
    title = cmd === 'close' ? 'Fechar este Show?' : 'Abrir revisão financeira';
    body =
      cmd === 'close'
        ? '<p>A versão definitiva de ' +
          esc(show.title) +
          ' registrará a quitação integral e disponibilizará o PDF próprio ao artista.</p>'
        : note('Erro ou fato novo');
    submit = cmd === 'close' ? 'Confirmar fechamento' : 'Abrir revisão';
  } else if (cmd === 'team-transfer' || cmd === 'team-transfer-edit') {
    const teamPos = dealTeamPosition(state, d);
    if (!teamPos.isMixed && !teamPos.hasMultiTeam) return [];
    const prior = cmd === 'team-transfer-edit'
      ? (d.teamTransfers ?? []).find((t) => !t.voided && t.id === item)
      : null;
    if (cmd === 'team-transfer-edit' && !prior) return [];
    let fromTeamId = prior?.fromTeamId || '';
    let toTeamId = prior?.toTeamId || '';
    if (!prior && String(item || '').includes('->')) {
      [fromTeamId, toTeamId] = String(item).split('->');
    }
    let dir = prior?.direction || '';
    if (!dir) {
      if (fromTeamId && toTeamId) {
        dir = fromTeamId === NINE_TEAM_ID ? 'internal_to_external' : toTeamId === NINE_TEAM_ID ? 'external_to_internal' : 'external_to_external';
      } else {
        dir = item === 'internal_to_external' ? 'internal_to_external' : 'external_to_internal';
      }
    }
    const matchingObl =
      (fromTeamId && toTeamId && teamPos.obligations.find((o) => o.fromTeamId === fromTeamId && o.toTeamId === toTeamId)) ||
      teamPos.obligations.find((o) => o.direction === dir && o.pending > 0n) ||
      teamPos.obligations.find((o) => o.direction === dir) ||
      null;
    if (matchingObl) {
      fromTeamId = fromTeamId || matchingObl.fromTeamId;
      toTeamId = toTeamId || matchingObl.toTeamId;
    }
    const isInbound = dir === 'external_to_internal';
    const isExtToExt = dir === 'external_to_external';
    const oblShows = matchingObl?.shows ?? [];
    const heldShows = isInbound
      ? teamPos.internalShows.filter((s) => (oblShows.length ? oblShows.some((os) => os.showId === s.id && os.held > 0n) : (teamPos.externalHeldByShow.get(s.id) ?? 0n) > 0n))
      : [];
    const defaultShowId =
      prior?.showId ||
      (isInbound && heldShows.some((s) => s.id === show.id) ? show.id : heldShows[0]?.id || oblShows[0]?.showId || show.id);
    const pendingAmt = matchingObl
      ? matchingObl.pending
      : isInbound
        ? (teamPos.pendingInboundByShow.get(defaultShowId) ?? teamPos.pendingInbound)
        : teamPos.pendingOutbound;
    const suggested = prior?.amount ?? (pendingAmt > 0n ? pendingAmt : null);
    const fromLabel = fromTeamId ? teamName(state, fromTeamId) : teamPos.externalTeamLabel;
    const toLabel = toTeamId ? teamName(state, toTeamId) : teamPos.externalTeamLabel;
    title = prior
      ? 'Corrigir repasse entre equipes'
      : isInbound
        ? 'Confirmar repasse recebido'
        : isExtToExt
          ? 'Registrar repasse entre equipes externas'
          : 'Registrar repasse realizado';
    submit = prior ? 'Salvar correção' : isInbound ? 'Confirmar repasse' : 'Registrar repasse';
    const summaryText = isInbound
      ? fromLabel + ' recebeu valores do contratante referentes à parte Nine. Registre o repasse efetivamente recebido.'
      : isExtToExt
        ? fromLabel + ' recebeu valores do contratante referentes a ' + toLabel + '. Registre o repasse informado entre as equipes.'
        : 'A Nine Shows recebeu valores do contratante referentes a ' + toLabel + '. Registre o repasse realizado.';
    const defaultHolder =
      prior?.holder ||
      (isInbound
        ? (d.shows.find((s) => s.id === defaultShowId) ? termsOf(d.shows.find((s) => s.id === defaultShowId), state, d, NINE_TEAM_ID).payer : null) || t.holder || 'nine-organization'
        : '');
    body =
      hidden('direction', dir) +
      hidden('fromTeamId', fromTeamId) +
      hidden('toTeamId', toTeamId) +
      '<div class="p-rate-summary"><small>' +
      esc(fromLabel + ' → ' + toLabel) +
      '</small><strong>Saldo pendente: ' +
      fmt(pendingAmt + BigInt(prior?.amount ?? 0)) +
      '</strong><small>' +
      esc(summaryText) +
      '</small></div>' +
      (isInbound && heldShows.length > 1
        ? choice(
            'Apresentação Nine referente',
            'showId',
            heldShows.map((s) => [s.id, s.artist + ' · ' + s.title]),
            defaultShowId,
          )
        : hidden('showId', defaultShowId)) +
      (isInbound
        ? people(state, 'Titular que recebeu o repasse', 'holder', defaultHolder) +
          check('allowDivergentHolder', Boolean(prior?.holderDivergent), 'Permitir registrar em titular diferente do pagador (mantém pendência aberta até conciliação)')
        : hidden('holder', defaultHolder)) +
      amountField(isInbound ? 'Valor recebido no repasse (R$)' : 'Valor repassado (R$)', 'amount', suggested) +
      dateField('Data real do repasse', 'paidDate', prior?.date ?? localToday()) +
      textField('Equipe / contraparte', 'counterparty', prior?.counterparty ?? (isInbound ? fromLabel : isExtToExt ? fromLabel + ' → ' + toLabel : toLabel)) +
      textField('Observação (opcional)', 'note', prior?.note ?? '', 'placeholder="Ex.: Comprovante de transferência entre equipes"') +
      (prior ? note() : '<p class="help">Registro declaratório do fato ocorrido. Não duplica o pagamento do contratante, não retém taxa automaticamente nem gera custo da carreira.</p>');
  } else if (cmd === 'team-transfer-undo') {
    const prior = (d.teamTransfers ?? []).find((t) => !t.voided && t.id === item);
    if (!prior) return [];
    title = 'Desfazer anotação de repasse';
    submit = 'Desfazer anotação';
    body =
      '<div class="p-rate-summary"><small>' +
      esc(prior.direction === 'external_to_internal' ? 'Repasse recebido da equipe externa' : prior.direction === 'external_to_external' ? 'Repasse entre equipes externas' : 'Repasse realizado à equipe externa') +
      '</small><strong>' +
      fmt(prior.amount) +
      ' · ' +
      formatDate(prior.date) +
      '</strong></div>' +
      note() +
      check('onlyWrongRecord', false, 'Este repasse anotado não ocorreu.');
  } else if (cmd === 'team-fee-override') {
    if (!actorCtx.isNineAdmin || actorCtx.isExternalCtx || !show) return [];
    const fee = teamFeeSummary(state, d, show);
    const curMode = fee.mode === 'none' ? 'exempt' : fee.mode;
    const baseCents = fee.base != null ? Number(fee.base) : '';
    const confirmedCents = Number(fee.confirmedPaid ?? 0n);
    const declaredCents = Number(fee.declaredPending ?? 0n);
    const extClosed = Boolean(fee.debtorTeamId && show.teamClosures?.[fee.debtorTeamId]?.length);
    title = 'Editar taxa · ' + show.artist;
    submit = 'Salvar condição do Show';
    body =
      '<div class="p-rate-summary" data-team-fee-meta data-base-cents="' +
      esc(String(baseCents)) +
      '" data-confirmed-cents="' +
      confirmedCents +
      '" data-declared-cents="' +
      declaredCents +
      '" data-ext-closed="' +
      (extClosed ? '1' : '0') +
      '"><small>' +
      esc(show.title + ' · ' + formatDate(show.date) + ' · ' + fee.debtorTeamName) +
      '</small><strong>Atual: ' +
      esc(fee.ruleLabel) +
      '</strong><small>' +
      (fee.base != null
        ? 'Base de cachê original: <strong>' + fmt(fee.base) + '</strong> (logística excluída)'
        : 'Base de cachê original ainda não definida') +
      (fee.confirmedPaid > 0n ? ' · Confirmado: <strong>' + fmt(fee.confirmedPaid) + '</strong>' : '') +
      (fee.declaredPending > 0n ? ' · Informado: <strong>' + fmt(fee.declaredPending) + '</strong>' : '') +
      '</small></div>' +
      choice('Modalidade para este Show', 'mode', Object.entries(TEAM_FEE_MODES), curMode) +
      '<div data-team-fee-field="fixed"' +
      (curMode === 'fixed' ? '' : ' hidden') +
      '>' +
      amountField('Valor fixo por Show (R$)', 'amount', fee.rule?.fixedAmount ?? null) +
      '</div>' +
      '<div data-team-fee-field="percent"' +
      (curMode === 'percent' ? '' : ' hidden') +
      '>' +
      textField('Percentual sobre cachê original (%)', 'percent', fee.rule?.percentUnits != null ? percentText(fee.rule.percentUnits) : '', 'inputmode="decimal" placeholder="Ex.: 5"') +
      '</div>' +
      '<output class="p-rate-calc" data-team-fee-preview aria-live="polite"></output>' +
      '<p class="help">Altera apenas esta apresentação (mesma regra na ficha do Show e na central). Não altera o padrão futuro do artista nem apaga pagamentos reais anteriores.</p>' +
      note('Motivo da condição / ajuste');
  } else if (cmd === 'team-fee-declare') {
    if (!show) return [];
    const fee = teamFeeSummary(state, d, show);
    if (!fee.applicable) return [];
    title = 'Informar pagamento · Taxa Nine Shows';
    submit = 'Informar pagamento ocorrido';
    body =
      '<div class="p-rate-summary"><small>' +
      esc(show.title + ' · ' + fee.ruleLabel) +
      '</small><strong>Saldo aberto: ' +
      fmt(fee.remainingToInform ?? fee.balance ?? fee.due) +
      '</strong><small>Informar o pagamento notifica o Financeiro da Nine para conferência. Não realiza transferência bancária.</small></div>' +
      amountField('Valor pago (R$)', 'amount', fee.remainingToInform != null && fee.remainingToInform > 0n ? fee.remainingToInform : fee.due) +
      dateField('Data do pagamento', 'paidDate', localToday()) +
      textField('Destino / Pix utilizado (opcional)', 'destination', person(state, 'nine-organization')?.destination || '') +
      textField('Observação / comprovante (opcional)', 'note', '', 'placeholder="Ex.: Pix enviado para Nine Shows"');
  } else if (cmd === 'team-fee-confirm') {
    if (!show || actorCtx.isExternalCtx) return [];
    const fee = teamFeeSummary(state, d, show);
    const entry = fee.declaredEntries.find((e) => e.id === item) || fee.declaredEntries[0];
    if (!entry) return [];
    title = 'Conferir recebimento · Taxa Nine Shows';
    submit = 'Confirmar recebimento';
    body =
      hidden('entryId', entry.id) +
      '<div class="p-rate-summary"><small>' +
      esc(fee.debtorTeamName + ' · ' + show.artist + ' · ' + show.title) +
      '</small><strong>Informado pela equipe: ' +
      fmt(entry.amount) +
      ' em ' +
      formatDate(entry.date) +
      '</strong><small>' +
      (entry.conferenceStatus === 'not_located'
        ? 'Marcado anteriormente como não localizado. Confirmar o valor exato em titular Nine resolve a pendência sem novo fechamento.'
        : 'Confirma o mesmo fato informado (sem duplicidade). Se o valor ou a data diferirem, informe o motivo.') +
      '</small></div>' +
      amountField('Valor efetivamente recebido (R$)', 'amount', entry.amount) +
      dateField('Data do recebimento', 'paidDate', entry.date) +
      nineFeeHoldersField(state, 'Conta recebedora Nine', 'holder', 'nine-organization') +
      check('allowDivergentHolder', false, 'Registrar em titular divergente da Nine (mantém saldo pendente até conciliação)') +
      textField('Observação da conferência (opcional)', 'note', entry.note || '') +
      textField('Motivo (obrigatório se ajustar valor, data ou titular divergente)', 'reason', '');
  } else if (cmd === 'team-fee-not-located') {
    if (!show || actorCtx.isExternalCtx) return [];
    const fee = teamFeeSummary(state, d, show);
    const entry = fee.declaredEntries.find((e) => e.id === item) || fee.declaredEntries[0];
    if (!entry) return [];
    title = 'Não localizado · Taxa Nine Shows';
    submit = 'Sinalizar não localizado';
    body =
      hidden('entryId', entry.id) +
      '<div class="p-rate-summary"><small>' +
      esc(fee.debtorTeamName + ' · ' + show.artist + ' · ' + show.title) +
      '</small><strong>Informado pela equipe: ' +
      fmt(entry.amount) +
      ' em ' +
      formatDate(entry.date) +
      '</strong><small>Preserva a declaração original na mesma obrigação, avisa a equipe autorizada para conferir dados ou anexar evidência e não apaga fechamento ou PDF anterior.</small></div>' +
      textField(
        'Observação para conferência (opcional)',
        'note',
        entry.notLocatedNote || '',
        'placeholder="Ex.: Pix ainda não localizado no extrato da Nine"',
      ) +
      '<p class="help">Quando o pagamento for localizado no extrato, confirme normalmente o mesmo lançamento sem duplicar cobrança.</p>';
  } else if (cmd === 'team-fee-complement') {
    if (!show || !actorCtx.isExternalCtx) return [];
    const fee = teamFeeSummary(state, d, show);
    const entry = fee.declaredEntries.find((e) => e.id === item) || fee.declaredEntries[0];
    if (!entry) return [];
    title = 'Conferir e complementar pagamento · Taxa Nine Shows';
    submit = 'Enviar dados para conferência';
    body =
      hidden('entryId', entry.id) +
      '<div class="p-rate-summary"><small>' +
      esc(show.title + ' · ' + fee.ruleLabel) +
      '</small><strong>Informado: ' +
      fmt(entry.amount) +
      ' em ' +
      formatDate(entry.date) +
      '</strong><small>' +
      esc(
        entry.notLocatedNote
          ? 'Retorno Nine: ' + entry.notLocatedNote
          : 'Adicione referência do comprovante ou destino utilizado sem duplicar o pagamento nem reabrir fechamento.',
      ) +
      '</small></div>' +
      textField('Destino / Pix utilizado (opcional)', 'destination', entry.destination || '') +
      textField('Referência ou nome do comprovante (opcional)', 'proofName', '', 'placeholder="Ex.: comprovante-pix-16dez.pdf"') +
      textField('Observação complementar para a Nine', 'note', '', 'placeholder="Ex.: Enviado às 14h20 pelo titular da equipe"');
  } else if (cmd === 'team-fee-direct') {
    if (!show || actorCtx.isExternalCtx) return [];
    const fee = teamFeeSummary(state, d, show);
    if (!fee.applicable) return [];
    const hasDecl = fee.declaredEntries.length > 0;
    title = (hasDecl ? 'Registrar outro recebimento' : 'Registrar recebimento') + ' · Taxa Nine Shows';
    submit = 'Registrar recebimento confirmado';
    body =
      '<div class="p-rate-summary"><small>' +
      esc(fee.debtorTeamName + ' · ' + show.artist + ' · ' + show.title) +
      '</small><strong>Saldo a receber: ' +
      fmt(fee.balance ?? fee.due) +
      '</strong><small>' +
      (hasDecl
        ? 'Já existe pagamento informado de ' +
          fmt(fee.declaredPending) +
          ' aguardando conferência. Para validar o mesmo pagamento, use "Conferir recebimento"; use este formulário apenas para outro recebimento adicional efetivamente ocorrido.'
        : 'Registra diretamente o recebimento confirmado (inclusive para equipes sem usuários externos) e reflete imediatamente na visão da equipe.') +
      '</small></div>' +
      amountField(
        'Valor recebido (R$)',
        'amount',
        hasDecl && fee.remainingToInform != null && fee.remainingToInform > 0n
          ? fee.remainingToInform
          : fee.balance != null && fee.balance > 0n
            ? fee.balance
            : fee.due,
      ) +
      dateField('Data do recebimento', 'paidDate', localToday()) +
      nineFeeHoldersField(state, 'Conta recebedora Nine', 'holder', 'nine-organization') +
      check('allowDivergentHolder', false, 'Registrar em titular divergente da Nine (mantém saldo pendente até conciliação)') +
      textField('Observação (opcional)', 'note', '', 'placeholder="Ex.: Recebido via Pix"') +
      textField('Motivo (obrigatório somente em titular divergente)', 'reason', '');
  } else if (cmd === 'team-fee-correct') {
    if (!show) return [];
    const fee = teamFeeSummary(state, d, show);
    const entry = fee.activeEntries.find((e) => e.id === item);
    if (!entry) return [];
    const isNineOp = !actorCtx.isExternalCtx && (actorCtx.isNineAdmin || actorCtx.isFinance);
    title = 'Corrigir lançamento de Taxa Nine Shows';
    submit = 'Salvar correção';
    body =
      hidden('entryId', entry.id) +
      amountField('Valor (R$)', 'amount', entry.amount) +
      dateField('Data', 'paidDate', entry.date) +
      (isNineOp && entry.status === 'confirmed'
        ? nineFeeHoldersField(state, 'Conta recebedora Nine', 'holder', entry.holder || 'nine-organization') +
          check('allowDivergentHolder', Boolean(entry.holderDivergent || !isAuthorizedNineFeeHolder(state, entry.holder)), 'Manter em titular divergente da Nine (mantém saldo pendente até conciliação)')
        : '') +
      textField('Observação', 'note', entry.note || '') +
      note('Motivo da correção');
  } else if (cmd === 'team-fee-undo') {
    if (!show) return [];
    const fee = teamFeeSummary(state, d, show);
    const entry = fee.activeEntries.find((e) => e.id === item);
    if (!entry) return [];
    title = 'Desfazer lançamento de Taxa Nine Shows';
    submit = 'Desfazer anotação';
    body =
      hidden('entryId', entry.id) +
      '<div class="p-rate-summary"><small>Taxa Nine Shows</small><strong>' +
      fmt(entry.amount) +
      ' · ' +
      formatDate(entry.date) +
      '</strong></div>' +
      note() +
      check('onlyWrongRecord', false, 'Este lançamento de taxa não ocorreu.');
  } else if (cmd === 'team-fee-history') {
    if (!show) return [];
    const fee = teamFeeSummary(state, d, show);
    title = 'Histórico · Taxa Nine Shows (' + show.artist + ')';
    const isNineOp = !actorCtx.isExternalCtx && (actorCtx.isNineAdmin || actorCtx.isFinance);
    const entriesHtml = fee.entries
      .map(
        (e) =>
          '<div class="p03-fact"><strong>' +
          fmt(e.amount) +
          ' · ' +
          formatDate(e.date) +
          ' · ' +
          esc(
            e.voided
              ? 'Desfeito'
              : e.status === 'confirmed'
                ? e.holderDivergent
                  ? 'Titular divergente · pendente'
                  : 'Confirmado pela Nine'
                : e.conferenceStatus === 'not_located'
                  ? 'Não localizado pela Nine'
                  : 'Informado pela equipe',
          ) +
          '</strong><p>' +
          esc(
            (e.origin === 'nine_direct' ? 'Registro direto Nine' : 'Informado por ' + (e.declaredByName || author(e.by))) +
              (e.confirmedByName ? ' · Confirmado por ' + e.confirmedByName : '') +
              (e.holderNameAtConfirmation ? ' · Titular: ' + e.holderNameAtConfirmation : '') +
              (e.conferenceStatus === 'not_located' && e.notLocatedNote ? ' · Não localizado: ' + e.notLocatedNote : '') +
              (e.note ? ' · ' + e.note : '') +
              (e.voided ? ' · Motivo: ' + e.voided.reason : ''),
          ) +
          '</p>' +
          (!e.voided && (isNineOp || e.status === 'declared')
            ? actions(
                (isNineOp && e.status === 'declared' ? modal('Conferir recebimento', 'team-fee-confirm', id, e.id) : '') +
                  (isNineOp && e.status === 'declared' && e.conferenceStatus !== 'not_located'
                    ? modal('Não localizado', 'team-fee-not-located', id, e.id)
                    : '') +
                  (!isNineOp && e.status === 'declared'
                    ? modal('Complementar dados', 'team-fee-complement', id, e.id)
                    : '') +
                  modal('Corrigir', 'team-fee-correct', id, e.id) +
                  modal('Desfazer', 'team-fee-undo', id, e.id),
              )
            : '') +
          '</div>',
      )
      .join('');
    const histHtml = (fee.obligation?.history ?? [])
      .map((h) => event(h, h.action + (h.detail ? ' · ' + h.detail : '')))
      .join('');
    return [
      title,
      '<div class="p-rate-summary"><small>' +
        esc(fee.debtorTeamName + ' · ' + fee.ruleLabel) +
        '</small><strong>Devido: ' +
        fmt(fee.due) +
        ' · Confirmado: ' +
        fmt(fee.confirmedPaid) +
        '</strong></div>' +
        (entriesHtml || '<p class="muted">Nenhum pagamento registrado para esta taxa.</p>') +
        history('Trilha auditável da obrigação', histHtml ? [histHtml] : []),
    ];
  } else if (cmd === 'quick-pix') {
    let payeeName = '';
    let currentDest = '';
    let currentType = 'pix';
    let payableAmount = null;
    let canPayNow = false;
    let roleDesc = '';
    if (item.startsWith('cost:')) {
      const entryId = item.slice(5);
      const rec = productionRecord(state, show.id);
      const entry = rec.entries.find((e) => e.id === entryId && !e.removed);
      if (!entry) return [];
      const targetRec = receiver(state, entry);
      payeeName = targetRec?.name || entry.recipient || 'Destinatário';
      currentDest = targetRec?.destination || entry.destination || '';
      currentType = targetRec?.destinationType || entry.destinationType || 'pix';
      const due = balance(entry);
      payableAmount = due > 0n ? due : null;
      canPayNow = Boolean(payableAmount && payableAmount > 0n);
      roleDesc = entry.description || 'Custo do Show';
    } else {
      const row = p.rows.find((r) => r.line === item);
      if (!row || !row.payee || row.ownFee) return [];
      payeeName = row.payee.name;
      currentDest = row.payee.destination || '';
      currentType = row.payee.destinationType || 'pix';
      const left = row.remaining ?? (row.forecast ? BigInt(row.forecast.amount) - row.paid : null);
      payableAmount = left != null && left > 0n ? left : null;
      const sim = structuredClone(state);
      sim.productionPeople ??= {};
      sim.productionPeople[row.personId] = {
        ...(sim.productionPeople[row.personId] ?? {}),
        destination: 'SIM',
        destinationType: 'pix',
      };
      const simPos = position(sim, id);
      const simRow = simPos.rows.find((r) => r.line === item);
      canPayNow = Boolean(payableAmount && simRow && ((simRow.right && simRow.quote) || agreedQuote(simPos, simRow)));
      roleDesc = row.kind === 'commission' ? 'Comissão de venda' : row.kind === 'fee' ? 'Fee sobre cachê' : 'Participação na carreira';
    }
    const isUpdate = Boolean(currentDest);
    title = (isUpdate ? 'Atualizar Pix · ' : 'Cadastrar Pix · ') + payeeName;
    const bodyHtml =
      '<div class="p-rate-summary"><small>' +
      esc(roleDesc) +
      '</small><strong>' +
      esc(payeeName) +
      '</strong><small>' +
      (payableAmount ? 'Saldo aberto neste Show: ' + fmt(payableAmount) : 'Cadastro reutilizado automaticamente nos próximos Shows.') +
      '</small></div>' +
      choice(
        'Meio de recebimento',
        'destinationType',
        [
          ['pix', 'Pix'],
          ['other', 'Outro meio'],
        ],
        currentType,
      ) +
      textField('Chave Pix ou dados de recebimento', 'destination', currentDest, 'autocomplete="off" placeholder="Ex.: e-mail, CPF/CNPJ, telefone ou chave aleatória"') +
      (canPayNow
        ? dateField('Data do pagamento (se confirmar baixa agora)', 'paidDate', localToday())
        : '') +
      '<p class="help">A chave é salva no cadastro de <strong>' +
      esc(payeeName) +
      '</strong> para os próximos Shows. Salvar a chave <strong>não</strong> confirma pagamento automaticamente. Para pagamento realizado sem Pix, use o menu ⋯ da linha.</p>';
    const footHtml =
      '<div class="actions r-pix-actions">' +
      '<button type="submit" name="intent" value="save-only" class="button ' +
      (canPayNow ? 'secondary' : 'primary') +
      '">Salvar Pix</button>' +
      (canPayNow
        ? '<button type="submit" name="intent" value="save-and-pay" class="button primary">Salvar Pix e marcar pago (' +
          fmt(payableAmount) +
          ')</button>'
        : '') +
      '</div>';
    return [
      title,
      '<form class="context-form p02-form" data-operation="p03-quick-pix">' +
        hidden('target', id) +
        hidden('item', item) +
        hidden('requestId', uid()) +
        bodyHtml +
        '<p class="form-error notice" role="alert" hidden></p>' +
        footHtml +
        '</form>',
    ];
  } else {
    const [line, paymentId] = item.split('|'),
      row = p.rows.find((r) => r.line === line);
    if (!row) return [];
    const prior = row.facts.find((f) => f.id === paymentId);
    if (cmd === 'facts') {
      title = 'Histórico · ' + row.payee.name;
      body =
        row.facts
          .map(
            (f) =>
              '<div class="p03-fact"><strong>' +
              fmt(f.amount) +
              ' · ' +
              formatDate(f.date) +
              '</strong><p>' +
              (isOwnFeeFact(f)
                ? 'Acerto interno de Fee próprio · sem transferência bancária · ' + esc(author(f.by))
                : esc(f.recipient) + ' · ' + esc(f.destination) + ' · ' + esc(author(f.by))) +
              (f.voided ? ' · Registro desfeito: ' + esc(f.voided.reason) : '') +
              '</p>' +
              history('Revisões do registro', paymentVersions(f)) +
              (closed(show) || f.voided
                ? ''
                : actions(
                    modal('Corrigir registro', 'payment', id, line + '|' + f.id) +
                      modal('Desfazer anotação', 'undo', id, line + '|' + f.id),
                  )) +
              '</div>',
          )
          .join('') || '<p>Nenhum pagamento registrado.</p>';
      return [
        title,
        body +
          (!closed(show) && show.phase !== 'canceled'
            ? actions(modal(row.ownFee ? 'Anotar outro acerto de Fee' : 'Anotar outro pagamento ocorrido', 'payment', id, line))
            : ''),
      ];
    }
    if (cmd === 'undo') {
      title = 'Desfazer anotação';
      body =
        (row.ownFee ? '<p class="help">Altera apenas o registro de acerto interno, sem movimentação bancária.</p>' : '') +
        note() +
        check('onlyWrongRecord', false, row.ownFee ? 'Este acerto de Fee não ocorreu.' : 'Este pagamento específico não ocorreu.');
    } else if (cmd === 'payment') {
      const ownFeeForm = Boolean(row.ownFee || (prior && isOwnFeeFact(prior)));
      if (ownFeeForm) {
        const leftSug = row.remaining ?? (row.forecast ? BigInt(row.forecast.amount) - row.paid : null);
        const cap = (row.ownFeeAvailable ?? 0n) + (prior && isOwnFeeFact(prior) ? BigInt(prior.amount) : 0n);
        const suggested = prior?.amount ?? (leftSug > 0n ? (cap > 0n && cap < leftSug ? cap : leftSug) : null);
        title = prior ? 'Corrigir acerto de Fee' : 'Registrar acerto de Fee';
        body =
          hidden('ownFeeSettlement', '1') +
          '<div class="p-rate-summary"><small>Fee próprio no caixa de ' +
          esc(row.payee?.name) +
          '</small><strong>Disponível: ' +
          fmt(cap > 0n ? cap : 0n) +
          '</strong><small>Registra o acerto do Fee sem criar transferência bancária externa.</small></div>' +
          amountField('Valor acertado', 'amount', suggested) +
          dateField('Data do acerto', 'paidDate', prior?.date ?? localToday()) +
          (prior ? note() : '') +
          check('occurred', false, 'Confirmo o valor efetivamente acertado de Fee próprio.');
      } else {
        title = prior ? 'Corrigir pagamento' : 'Registrar pagamento ocorrido';
        body =
          amountField('Valor pago', 'amount', prior?.amount ?? (row.remaining > 0n ? row.remaining : null)) +
          dateField('Data do pagamento', 'paidDate', prior?.date ?? localToday()) +
          economicRecipientField(state, id, role, prior, row.payee) +
          textField('Destino efetivo', 'destination', prior?.destination ?? row.payee.destination) +
          choice(
            'Meio',
            'destinationType',
            [
              ['pix', 'Pix'],
              ['other', 'Outro meio'],
            ],
            prior?.destinationType ?? row.payee.destinationType ?? 'pix',
          ) +
          (prior ? note() : '') +
          check('occurred', false, 'Conferi o destinatário e os dados do pagamento realizado.');
      }
    } else return [];
  }
  return [title, form(cmd, id, item, body, submit)];
}
function paymentVersions(payment) {
  const events = [];
  for (let p = payment; p; p = p.previous)
    events.push(
      event(
        p,
        fmt(p.amount) +
          ' · ' +
          (isOwnFeeFact(p) ? 'Acerto interno de Fee próprio' : p.recipient + ' · ' + p.destination) +
          ' · ' +
          (p.reason || 'Registro original'),
      ),
    );
  return events;
}
