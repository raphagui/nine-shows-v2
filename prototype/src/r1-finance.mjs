import { receiptLink, signalLabel } from './signals.mjs';
import { ARTISTS, findShow, formatDate, money, percentText, status, uid } from './domain.mjs';
import { actorTeamId, closed, sum, termsOf } from './economics.mjs';
import {
  balance,
  canEditFinance,
  canonicalCreditor,
  directPaymentQuote,
  entryName,
  entryPaymentDetails,
  financeList,
  person,
  knownPreviouslyPaid,
  paid,
  receiver,
} from './production.mjs';
import { legacyPanel } from './production-views.mjs';
import { productionRecord } from './production.mjs';
import { accountReceipts, receiptHolder, receiptKey } from './receipts.mjs';
import { canAutoDistributeDeal, dealTeamPosition, isOwnFeeFact, position, receiptAllocation } from './settlement.mjs';
import { listTeamFees, teamFeeSummary } from './team-fees.mjs';
import { NINE_TEAM_ID, actorWithContext, resolveActor, showClosuresForTeam, showReviewForTeam, teamName } from './teams.mjs';
import { agreedQuote, readyToClose } from './r1-agreement.mjs';
import { esc, rowMenu } from './views.mjs';

export const pill = (text, kind = '') => '<span class="pill ' + kind + '">' + esc(text) + '</span>';
export const action = (name, label, attrs = '', cls = 'small') =>
  '<button type="button" class="' +
  cls +
  '" data-action="' +
  name +
  '" ' +
  attrs +
  '>' +
  esc(label) +
  '</button>';
export const link = (hash, label, cls = 'small') =>
  action('r1-link', label, 'data-hash="' + esc(hash) + '"', cls);
const modal = (cmd, label, id, item = '', kind = 'p03-dialog', cls = 'small') =>
  action(
    kind,
    label,
    'data-command="' + cmd + '" data-id="' + esc(id) + '" data-item="' + esc(item) + '"',
    cls,
  );
const op = (cmd, label, id = '', item = '', cls = 'small') =>
  modal(cmd, label, id, item, 'operation-dialog', cls);
const fmt = (x) => (x == null ? 'A definir' : money(x));
const summary = (rows) =>
  '<div class="summary">' +
  rows
    .map(
      ([title, value, detail, uncertain]) =>
        '<div class="metric"><small>' +
        title +
        '</small><strong>' +
        (uncertain ? 'A conferir' : fmt(value)) +
        '</strong><small>' +
        esc(detail) +
        '</small></div>',
    )
    .join('') +
  '</div>';
const external = (p) => ['external', 'none'].includes(p.terms.scope);
const difference = (a, b) => (a == null || b == null ? null : BigInt(a) - BigInt(b));
const scopeLabel = (p) => (p.terms.scope === 'none' ? 'Não aplicável' : 'Gestão externa');
function balances(p) {
  const costs = p.costs.filter((c) => c.category !== 'external');
  const costDue = costs.map((c) => balance(c.entry));
  const repasses = p.rows.map((r) =>
    r.right
      ? r.remaining
      : p.terms.agreed &&
          (!p.agreementIssues.length ||
            (p.terms.scope === 'external' && p.terms[r.kind]?.specific && p.terms.payer))
        ? difference(r.forecast?.amount, r.paid)
        : null,
  );
  const hasTeamFee = Boolean(p.teamFee?.applicable && p.teamFee.debtorTeamId === p.viewTeamId);
  const teamFeeUnknown = hasTeamFee && p.teamFee.due == null;
  // H14: na visão externa, taxa já informada integralmente aguarda conferência da Nine (NÃO é nova dívida a pagar!)
  const teamFeeDue =
    hasTeamFee && p.teamFee.remainingToInform != null && p.teamFee.remainingToInform > 0n
      ? p.teamFee.remainingToInform
      : 0n;
  const teamFeePaid = hasTeamFee ? p.teamFee.confirmedPaid : 0n;
  const awaitingNineCheck = hasTeamFee ? p.teamFee.declaredPending : 0n;
  const teamFeeNotLocated = hasTeamFee ? (p.teamFee.notLocatedPending ?? 0n) : 0n;
  const unknown =
    teamFeeUnknown ||
    costs.some((c) => c.amount == null) ||
    repasses.some((x) => x == null) ||
    (!external(p) && ((!p.terms.agreed && !p.rights) || p.agreementIssues.length));
  return {
    due: unknown ? null : sum([...costDue, ...repasses, teamFeeDue].map((x) => (x > 0n ? x : 0))),
    paid: sum([
      ...costs.map((c) => paid(c.entry) + BigInt(knownPreviouslyPaid(c.entry) ?? 0)),
      ...p.rows.map((r) => r.externalPaid ?? r.paid),
      teamFeePaid,
    ]),
    ownSettled: sum(p.rows.map((r) => r.ownSettled ?? 0n)),
    awaitingNineCheck,
    teamFeeNotLocated,
  };
}
function formatPeriodOption(ym) {
  const [y, m] = String(ym || '').split('-');
  const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? names[idx] + '/' + y : ym;
}
function teamFeesPanel(state, ui, actor) {
  const ctx = resolveActor(state, actor);
  const res = listTeamFees(state, actor, {
    q: ui.teamFeeQuery || '',
    status: ui.teamFeeStatus || '',
    teamId: ui.teamFeeTeam || '',
    period: ui.teamFeePeriod || '',
  });
  const totals = res.totals;
  const statusPillKind = (st) =>
    st === 'paid'
      ? 'ok'
      : ['declared', 'not_located', 'excess', 'declared_excess', 'divergent', 'awaiting_base', 'unknown_team'].includes(st)
        ? 'warn'
        : '';
  const summaryCards =
    '<div class="summary" data-team-fees-summary>' +
    '<div class="metric"><small>Apresentações externas</small><strong>' +
    totals.externalCount +
    '</strong><small>' +
    totals.exemptCount +
    (totals.exemptCount === 1 ? ' isenta' : ' isentas') +
    ' · ' +
    totals.count +
    ' com taxa</small></div>' +
    '<div class="metric"><small>Previsto em taxas</small><strong>' +
    fmt(totals.due) +
    '</strong><small>' +
    (totals.declaredPending > 0n
      ? 'Informado p/ conferir: ' + fmt(totals.declaredPending)
      : totals.exemptCount > 0 && totals.count === 0
        ? 'Sem cobranças ativas (isentas)'
        : totals.count
          ? totals.count + (totals.count === 1 ? ' Show com taxa' : ' Shows com taxa')
          : 'Sem cobranças ativas') +
    '</small></div>' +
    '<div class="metric"><small>Recebido confirmado</small><strong>' +
    fmt(totals.confirmedPaid) +
    '</strong><small>Receita confirmada Nine</small></div>' +
    '<div class="metric"><small>Saldo a receber</small><strong>' +
    fmt(totals.pending) +
    '</strong><small>' +
    (totals.declaredPending > 0n
      ? 'Inclui ' + fmt(totals.declaredPending) + ' informado · a conferir'
      : totals.awaitingBaseCount > 0
        ? totals.awaitingBaseCount + ' aguardando base de cachê'
        : totals.excessCount > 0
          ? totals.excessCount + ' com excedente/diferença'
          : totals.openCount > 0
            ? totals.openCount + (totals.openCount === 1 ? ' taxa em aberto' : ' taxas em aberto')
            : 'Nenhuma pendência em aberto') +
    '</small></div></div>';

  return (
    summaryCards +
    '<div class="filter r-team-fee-filters"><input type="search" name="teamFeeQuery" placeholder="Buscar Show, artista ou equipe" aria-label="Buscar Show, artista ou equipe" value="' +
    esc(ui.teamFeeQuery || '') +
    '"><select data-filter name="teamFeeTeam" aria-label="Equipe externa">' +
    '<option value="">Todas as equipes</option>' +
    res.teams
      .map(
        (t) =>
          '<option value="' + esc(t.id) + '" ' + ((ui.teamFeeTeam || '') === t.id ? 'selected' : '') + '>' + esc(t.name) + '</option>',
      )
      .join('') +
    '</select><select data-filter name="teamFeePeriod" aria-label="Período">' +
    '<option value="">Todos os períodos</option>' +
    res.periods
      .map(
        (ym) =>
          '<option value="' + esc(ym) + '" ' + ((ui.teamFeePeriod || '') === ym ? 'selected' : '') + '>' + esc(formatPeriodOption(ym)) + '</option>',
      )
      .join('') +
    '</select><select data-filter name="teamFeeStatus" aria-label="Situação da taxa">' +
    [
      ['', 'Todos os confirmados'],
      ['exempt', 'Isentos'],
      ['open', 'Em aberto'],
      ['declared', 'Informados para conferência'],
      ['not_located', 'Não localizados'],
      ['paid', 'Recebidos'],
      ['excess', 'Excedente / divergente'],
      ['awaiting_base', 'Base de cachê a definir'],
      ['not_applicable', 'Não aplicável (financeiro Nine)'],
      ['history', 'Negociações e cancelados'],
    ]
      .map(
        ([v, t]) =>
          '<option value="' + v + '" ' + ((ui.teamFeeStatus || '') === v ? 'selected' : '') + '>' + t + '</option>',
      )
      .join('') +
    '</select></div>' +
    '<div class="panel" data-team-fees-panel>' +
    (res.items.length
      ? res.items
          .map(({ show, fee }) => {
            const editBtn =
              ctx.isNineAdmin && fee.editableRule
                ? modal('team-fee-override', 'Editar taxa', show.id, '', 'p03-dialog', 'small')
                : '';
            const hasDeclaration = fee.applicable && fee.declaredEntries.length > 0;
            const hasRemainingToInform = fee.remainingToInform == null || fee.remainingToInform > 0n;
            const confirmBtn =
              hasDeclaration
                ? modal('team-fee-confirm', 'Conferir recebimento', show.id, fee.declaredEntries[0].id, 'p03-dialog', 'primary small')
                : '';
            const notLocatedBtn =
              hasDeclaration && !(fee.notLocatedEntries?.length)
                ? modal('team-fee-not-located', 'Não localizado', show.id, fee.declaredEntries[0].id, 'p03-dialog', 'small')
                : '';
            const canRecordDirect =
              fee.applicable && fee.status !== 'paid' && fee.status !== 'canceled' && (fee.balance == null || fee.balance > 0n);
            // H14: se já existe declaração integral aguardando conferência, não competir lado a lado com "Registrar recebimento";
            // mover "Registrar outro recebimento" para o menu contextual. Em parcial, manter botão secundário rotulado claramente.
            const directBtn =
              canRecordDirect && (!hasDeclaration || hasRemainingToInform)
                ? modal(
                    'team-fee-direct',
                    hasDeclaration ? 'Registrar outro recebimento' : 'Registrar recebimento',
                    show.id,
                    '',
                    'p03-dialog',
                    hasDeclaration ? 'small' : 'primary small',
                  )
                : '';
            const menu = rowMenu(
              'Taxa ' + show.artist,
              show.id,
              [
                ...(hasDeclaration ? [['Sinalizar não localizado', 'team-fee-not-located']] : []),
                ...(canRecordDirect && hasDeclaration && !hasRemainingToInform
                  ? [['Registrar outro recebimento', 'team-fee-direct']]
                  : []),
                ['Histórico da taxa', 'team-fee-history'],
                ['Abrir ficha do Show', 'open-show-finance'],
              ],
              'p03-dialog',
              fee.declaredEntries[0]?.id || '',
            );
            const notLocNote = fee.notLocatedEntries?.[0]?.notLocatedNote || '';
            const valueDetail = fee.applicable
              ? [
                  'Devido: <strong>' + fmt(fee.due) + '</strong>',
                  fee.declaredPending > 0n ? 'Informado (a conferir): <strong>' + fmt(fee.declaredPending) + '</strong>' : '',
                  fee.confirmedPaid > 0n ? 'Conferido: <strong>' + fmt(fee.confirmedPaid) + '</strong>' : '',
                  fee.confirmedExcess > 0n ? 'Excedente confirmado: <strong>' + fmt(fee.confirmedExcess) + '</strong>' : '',
                  fee.declaredExcess > 0n ? 'Excedente informado: <strong>' + fmt(fee.declaredExcess) + '</strong>' : '',
                  fee.divergentConfirmed > 0n
                    ? 'Titular divergente: <strong>' + fmt(fee.divergentConfirmed) + '</strong>'
                    : fee.confirmedExcess === 0n && fee.declaredExcess === 0n && fee.balance != null
                      ? 'Saldo a receber: <strong>' + fmt(fee.balance) + '</strong>'
                      : '',
                  notLocNote ? 'Obs.: ' + esc(notLocNote) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              : fee.status === 'exempt'
                ? 'Sem cobrança nem pendência'
                : fee.status === 'not_applicable'
                  ? 'Não aplicável (Fee gerido no Financeiro Nine)'
                  : fee.status === 'unknown_team'
                    ? 'Equipe externa não identificada · conferir vínculo'
                    : fee.status === 'unconfirmed'
                      ? 'Negociação em aberto · sem cobrança antes da confirmação'
                      : 'Sem obrigação ativa';
            return (
              '<div class="item r-team-fee-row" data-team-fee-show="' +
              esc(show.id) +
              '" data-team-fee-status="' +
              esc(fee.status) +
              '"><a class="r-team-fee-link" href="#financeiro/' +
              esc(show.id) +
              '"><b>' +
              esc(show.artist) +
              '</b> · ' +
              esc(show.title) +
              '<small>' +
              esc(formatDate(show.date)) +
              ' · ' +
              esc(fee.debtorTeamName) +
              ' · ' +
              esc(fee.ruleLabel) +
              '</small><small class="r-team-fee-nums">' +
              valueDetail +
              '</small></a><div class="actions">' +
              pill(fee.statusLabel, statusPillKind(fee.status)) +
              editBtn +
              confirmBtn +
              notLocatedBtn +
              directBtn +
              menu +
              '</div></div>'
            );
          })
          .join('')
      : '<p class="empty" data-team-fees-empty>' +
        (ui.teamFeeStatus === 'open'
          ? 'Nenhuma taxa em aberto.'
          : ui.teamFeeQuery || ui.teamFeeTeam || ui.teamFeePeriod || ui.teamFeeStatus
            ? 'Nenhuma apresentação externa encontrada para este filtro.'
            : 'Nenhuma apresentação externa registrada.') +
        '</p>') +
    '</div>'
  );
}

export function financeIndex(state, ui) {
  const actor = actorWithContext(ui.role, ui.ctx);
  const viewTeamId = actorTeamId(state, actor);
  const isNineContext = viewTeamId === NINE_TEAM_ID;
  const nineFeeOverview = isNineContext ? listTeamFees(state, actor) : null;
  const showFeeTabs = Boolean(isNineContext && nineFeeOverview?.authorized);
  const activeIndexTab = showFeeTabs && ui.financeIndexTab === 'taxas' ? 'taxas' : 'fechamentos';

  const indexTabsHtml = showFeeTabs
    ? '<div class="tabs r-segmented-tabs is-top" role="tablist" aria-label="Visões do Financeiro">' +
      '<button type="button" role="tab" aria-selected="' +
      (activeIndexTab === 'fechamentos') +
      '" class="' +
      (activeIndexTab === 'fechamentos' ? 'active' : '') +
      '" data-action="finance-index-tab" data-tab="fechamentos">Fechamentos</button>' +
      '<button type="button" role="tab" aria-selected="' +
      (activeIndexTab === 'taxas') +
      '" class="' +
      (activeIndexTab === 'taxas' ? 'active' : '') +
      '" data-action="finance-index-tab" data-tab="taxas">Taxas de equipes' +
      (nineFeeOverview.overview.declaredCount > 0
        ? ' <span class="count">' + nineFeeOverview.overview.declaredCount + '</span>'
        : nineFeeOverview.overview.openCount > 0
          ? ' <span class="count">' + nineFeeOverview.overview.openCount + '</span>'
          : '') +
      '</button></div>'
    : '';

  if (activeIndexTab === 'taxas') {
    return (
      '<div class="head"><div><div class="eyebrow">Operação financeira · Nine Shows</div><h1>Financeiro</h1><p class="subtitle">Recebimentos, pagamentos, fechamento por Show e taxas de equipes.</p></div></div>' +
      indexTabsHtml +
      teamFeesPanel(state, ui, actor)
    );
  }

  const order = (id) => (id === 'p03-palco' ? 0 : id === 'r1-mares' ? 1 : 2);
  const shows = financeList(state, actor).sort((a, b) => order(a.id) - order(b.id));
  const all = shows.map((s) => position(state, s.id, { viewTeamId }));
  const q = (ui.operationQuery || '').trim().toLocaleLowerCase('pt-BR');
  const visible = all.filter(
    (p) =>
      (p.show.title + ' ' + p.show.artist).toLocaleLowerCase('pt-BR').includes(q) &&
      (!isNineContext || !ui.financeMode || (external(p) ? 'external' : 'internal') === ui.financeMode),
  );
  const internal = visible.filter((p) => !external(p));
  const knownGrossShows = internal.filter((p) => p.gross != null);
  const missingGrossCount = internal.length - knownGrossShows.length;
  const gross = !internal.length ? 0n : knownGrossShows.length ? sum(knownGrossShows.map((p) => p.gross)) : null;
  const uncertain = internal.some(p => p.disputed || p.pendingAssignment);
  const subtotal = sum(internal.map(p => p.validReceived));
  const received = uncertain ? null : subtotal;
  // O total contratual só pertence à seleção quando todas as apresentações estão visíveis.
  const selectedIds = new Set(visible.map(p => p.show.id));
  const wholeDeals = [...new Set(visible.map(p => p.deal))].filter(deal =>
    deal.shows.length > 1 && deal.shows.every(s => selectedIds.has(s.id)));
  const accounts = wholeDeals.map(deal => accountReceipts(deal, deal.shows[0], state));
  const pkgWord = accounts.length === 1 ? '1 pacote' : accounts.length + ' pacotes';
  const contractual = isNineContext && accounts.length ? '<p class="muted">Acordos completos na seleção (' + pkgWord + ') · Recebido ' +
    fmt(sum(accounts.map(a => a.received))) + ' · Saldo contratual ' +
    fmt(accounts.every(a => a.remaining != null) ? sum(accounts.map(a => a.remaining)) : null) + '</p>' : '';
  const externalPending = isNineContext ? visible.filter(p => external(p) && (p.disputed || p.pendingAssignment)) : [];
  const externalNote = externalPending.length ? '<p class="muted">Gestão externa · recebimento individual a conferir · Subtotal atribuído válido nas apresentações pendentes ' +
    fmt(sum(externalPending.map(p => p.validReceived))) + '</p>' : '';
  const dues = visible.map((p) => balances(p).due);
  const knownDues = dues.filter((x) => x != null);
  const missingDueCount = dues.length - knownDues.length;
  const knownBalShows = internal.filter((p) => p.gross != null && p.received != null);
  const missingBalCount = internal.length - knownBalShows.length;
  const indexDiff =
    missingGrossCount === 0 && !uncertain
      ? difference(gross, received)
      : knownBalShows.length
        ? sum(knownBalShows.map((p) => BigInt(p.gross) - BigInt(p.received)))
        : null;
  const pendingTransfersSummary = isNineContext
    ? wholeDeals
        .map((deal) => dealTeamPosition(state, deal))
        .filter((tp) => tp.isMixed && (tp.pendingInbound > 0n || tp.pendingOutbound > 0n))
    : [];
  const transferNote = pendingTransfersSummary.length
    ? '<p class="muted">Repasses entre equipes pendentes nos pacotes: ' +
      [
        sum(pendingTransfersSummary.map((tp) => tp.pendingInbound)) > 0n
          ? 'a receber ' + fmt(sum(pendingTransfersSummary.map((tp) => tp.pendingInbound)))
          : '',
        sum(pendingTransfersSummary.map((tp) => tp.pendingOutbound)) > 0n
          ? 'a repassar a terceiros ' + fmt(sum(pendingTransfersSummary.map((tp) => tp.pendingOutbound)))
          : '',
      ]
        .filter(Boolean)
        .join(' · ') +
      '</p>'
    : '';
  const ctxLabel = isNineContext ? 'Operação financeira' : 'Financeiro · ' + teamName(state, viewTeamId);
  return (
    '<div class="head"><div><div class="eyebrow">' +
    esc(ctxLabel) +
    '</div><h1>Financeiro</h1><p class="subtitle">' +
    (isNineContext
      ? 'Recebimentos, pagamentos e fechamento por Show.'
      : 'Shows, recebimentos, pagamentos e fechamento sob gestão de ' + esc(teamName(state, viewTeamId)) + '.') +
    '</p></div></div>' +
    indexTabsHtml +
    summary([
      [
        'Valor contratado',
        gross,
        missingGrossCount > 0
          ? 'Subtotal de ' + knownGrossShows.length + ' Shows · ' + missingGrossCount + ' sem valor individual'
          : visible.some(external)
            ? 'Gestão interna na seleção'
            : 'Shows na seleção',
      ],
      ['Recebido', received, uncertain ? 'Subtotal atribuído válido ' + fmt(subtotal) : visible.some(external) ? 'Atribuído à gestão interna' : 'Depósitos atribuídos', uncertain],
      indexDiff != null && indexDiff < 0n
        ? ['Excedente recebido', -indexDiff, missingBalCount > 0 ? 'Subtotal conhecido · ' + missingBalCount + ' a definir/conferir' : 'Acima do contratado na seleção', uncertain && missingBalCount === internal.length]
        : ['Falta receber', indexDiff, missingBalCount > 0 ? 'Subtotal conhecido · ' + missingBalCount + ' a definir/conferir' : 'Saldo individual', uncertain && missingBalCount === internal.length],
      [
        'Falta pagar',
        !dues.length ? 0n : knownDues.length ? sum(knownDues) : null,
        missingDueCount > 0
          ? 'Subtotal conhecido · ' + missingDueCount + ' com apuração pendente'
          : isNineContext
            ? 'Obrigações da Nine'
            : 'Obrigações da equipe',
      ],
    ]) +
    contractual + transferNote + externalNote + '<div class="filter"><input type="search" name="operationQuery" placeholder="Buscar Show ou artista" aria-label="Buscar Show ou artista" value="' +
    esc(ui.operationQuery) +
    '">' +
    (isNineContext
      ? '<select data-filter name="financeMode" aria-label="Situação">' +
        [
          ['', 'Todas as situações'],
          ['internal', 'Gestão interna'],
          ['external', 'Gestão externa'],
        ]
          .map(
            ([v, t]) =>
              '<option value="' + v + '" ' + (ui.financeMode === v ? 'selected' : '') + '>' + t + '</option>',
          )
          .join('') +
        '</select>'
      : '') +
    '</div>' +
    '<div class="panel">' +
    (visible
      .map(
        (p) =>
          '<button type="button" class="listrow" data-action="r1-link" data-hash="#financeiro/' +
          esc(p.show.id) +
          '"><div><b>' +
          esc(p.show.title) +
          '</b><br><small>' +
          esc(p.show.artist + ' · ' + p.show.city) +
          '</small></div><div><small>' +
          esc(formatDate(p.show.date)) +
          '</small></div><div>' +
          (external(p) && !p.rows.length && !p.costs.some((c) => c.category !== 'external')
            ? scopeLabel(p)
            : p.gross == null && p.deal.shows.length > 1
              ? 'Definir valor<br><small>Pacote</small>'
              : fmt(balances(p).due) + '<br><small>Falta pagar</small>') +
          '</div><div>' +
          pill(
            external(p) ? scopeLabel(p) : closed(p.show, viewTeamId) ? 'Fechado' : 'Em andamento',
            external(p) ? '' : closed(p.show, viewTeamId) ? 'ok' : 'warn',
          ) +
          (p.teamTransfer?.isMixed && (p.teamTransfer.showPendingInbound > 0n || (!external(p) && isNineContext && p.teamTransfer.pendingOutbound > 0n))
            ? ' ' + pill('Repasse pendente', 'warn')
            : '') +
          '</div><span>›</span></button>',
      )
      .join('') || '<p class="empty">Nenhum Show nesta seleção.</p>') +
    '</div>'
  );
}
function composition(p) {
  const showTeamFeeSeg = Boolean(p.teamFee?.applicable && p.teamFee.debtorTeamId === p.viewTeamId && (p.teamFee.mode !== 'exempt' || p.teamFeeDue > 0n));
  const vals = showTeamFeeSeg
    ? [p.cost, p.deductions.fee, p.deductions.commission, p.teamFeeDue, p.result]
    : [p.cost, p.deductions.fee, p.deductions.commission, p.result];
  const colors = showTeamFeeSeg
    ? ['#8c9d91', '#9f94bd', '#c6ac79', '#5d8a66', '#b8d879']
    : ['#8c9d91', '#9f94bd', '#c6ac79', '#b8d879'];
  const labels = showTeamFeeSeg
    ? ['Custos', 'Fee', 'Comissão', 'Taxa Nine', 'Carreira']
    : ['Custos', 'Fee', 'Comissão', 'Carreira'];
  const total = sum(vals.map((v) => (v > 0n ? v : 0)));
  const compMode = (p.terms.composition ?? p.show.composition)?.mode;
  const logisticsLine =
    p.budget != null
      ? 'Logística ' + fmt(p.budget)
      : compMode === 'fee'
        ? 'Logística R$ 0,00'
        : compMode === 'client'
          ? 'Logística por conta do cliente'
          : 'Logística ' + fmt(p.budget);
  return (
    '<div class="panel composition"><div><div class="eyebrow">Resultado da carreira</div><h2 style="font-size:28px;color:' +
    (p.result < 0n ? '#88392d' : '#315c40') +
    '">' +
    fmt(p.result) +
    '</h2><small>Cachê ' +
    fmt(p.base) +
    ' · ' +
    logisticsLine +
    '</small></div><div><div class="row"><b>Composição financeira</b><small>Valores calculados automaticamente</small></div><div class="bar">' +
    vals
      .map(
        (v, i) =>
          '<span style="background:' +
          colors[i] +
          ';width:' +
          (total && v > 0n ? Number((v * 10000n) / total) / 100 : 0) +
          '%"></span>',
      )
      .join('') +
    '</div><div class="legend">' +
    vals
      .map(
        (v, i) =>
          '<div><small><i class="dot" style="background:' +
          colors[i] +
          '"></i>' +
          labels[i] +
          '</small><b>' +
          fmt(v) +
          '</b></div>',
      )
      .join('') +
    '</div></div></div>'
  );
}
const direct = (cmd, id, quote, label = 'Marcar pago') =>
  quote
    ? action(
        cmd,
        label,
        'data-id="' + esc(id) + '" data-quote="' + esc(quote) + '" data-request="' + uid() + '"',
        'pay small',
      )
    : '';
function payments(state, p, editable, viewTeamId = NINE_TEAM_ID) {
  const id = p.show.id;
  const rows = p.rows.map((r) => {
    const key = r.kind;
    const left = r.remaining ?? difference(r.forecast?.amount, r.paid);
    const effectivePayer = r.right?.payer ?? p.rights?.payer ?? p.terms.payer;
    const expectedAmt = r.right ? BigInt(r.right.amount) : BigInt(r.forecast?.amount ?? 0);
    const ownFee = Boolean(r.ownFee);
    const selfPayBlocked = Boolean(effectivePayer && r.personId === effectivePayer && expectedAmt > 0n && !ownFee);
    const activeFacts = r.facts.filter((f) => !f.voided);
    const preRightPaid = Boolean(
      !r.right &&
        !selfPayBlocked &&
        !r.ownFeeOverdrawn &&
        r.paid > 0n &&
        left === 0n &&
        activeFacts.length > 0 &&
        activeFacts.every((f) =>
          ownFee
            ? isOwnFeeFact(f) && f.recipient === r.payee?.name && f.payer === p.terms.payer
            : !isOwnFeeFact(f) && f.recipient === r.payee?.name && f.payer === p.terms.payer,
        ),
    );
    const canonicalId = key === 'commission' ? canonicalCreditor(state, p.deal, 'commission') : null;
    const creditorDiff = Boolean(canonicalId && r.personId !== canonicalId && !r.right && !r.paid);
    const rate =
      key !== 'share' && editable
        ? modal('rate', percentText(p.terms[key]?.units) + '% ✎', id, key, 'p03-dialog', 'pct')
        : '';
    const warn = Boolean(
      (!preRightPaid && !selfPayBlocked && (r.divergence || (!!r.right && r.difference) || (left != null && left < 0n))) ||
        r.ownFeeOverdrawn,
    );
    let note = '';
    if (selfPayBlocked) note = 'Titular pagador e credor são o mesmo · confira os titulares do acordo';
    else if (r.ownFeeOverdrawn) note = 'Recebimento disponível no titular menor que o Fee já acertado';
    else if (ownFee && left != null && left > 0n && (r.ownFeeAvailable ?? 0n) < left) {
      note =
        p.teamTransfer?.showPendingInbound > 0n
          ? 'Aguarda repasse da equipe externa (' + fmt(p.teamTransfer.showPendingInbound) + ')'
          : (r.ownFeeAvailable ?? 0n) > 0n
            ? 'Disponível no caixa do titular: ' + fmt(r.ownFeeAvailable)
            : 'Aguarda recebimento disponível em ' + (r.payee?.name || 'titular');
    } else if (ownFee && left === 0n && r.ownSettled > 0n) {
      note = preRightPaid
        ? 'Acerto interno registrado · aguarda definição de custos para fechar'
        : 'Acerto interno · sem saída bancária';
    } else if (preRightPaid) note = 'Pagamento registrado · aguarda definição de custos para fechar';
    else if (left != null && left < 0n) note = 'Pagamento acima do previsto';
    else if (r.divergence) note = 'Destinatário ou origem divergente do previsto';
    else if (r.right && r.difference) note = 'Condição alterada após registro';
    else if (creditorDiff) note = 'Credor difere do vendedor responsável (' + (person(state, canonicalId)?.name || '') + ')';
    const menuItems = selfPayBlocked
      ? r.facts.length
        ? [['Histórico e correções', 'facts']]
        : []
      : ownFee
        ? [
            editable &&
              (left == null || left > 0n) &&
              (r.ownFeeAvailable ?? 0n) > 0n &&
              ['Registrar acerto parcial ou ajustar data', 'payment'],
            ['Histórico e correções', 'facts'],
          ]
        : [
            editable && !r.payee?.destination && ['Cadastrar Pix', 'quick-pix'],
            editable && r.payee?.destination && ['Atualizar Pix no cadastro', 'quick-pix'],
            editable &&
              (left == null || left > 0n
                ? [
                    !r.payee?.destination
                      ? 'Registrar pagamento por outro meio'
                      : 'Registrar pagamento parcial ou com outros dados',
                    'payment',
                  ]
                : ['Registrar pagamento adicional ocorrido', 'payment']),
            ['Histórico e correções', 'facts'],
          ];
    const directPayBtn = editable && !selfPayBlocked ? direct('p03-paid', r.line, agreedQuote(p, r)) : '';
    const missingPixBtn =
      editable &&
      !selfPayBlocked &&
      !ownFee &&
      !directPayBtn &&
      r.payee &&
      !r.payee.destination &&
      (left == null || left > 0n)
        ? modal('quick-pix', 'Cadastrar Pix', id, r.line, 'p03-dialog', 'small')
        : '';
    return {
      group: key === 'share' ? 2 : 0,
      id: r.line,
      name: r.payee?.name,
      why:
        key === 'fee'
          ? 'Fee sobre cachê'
          : key === 'commission'
            ? 'Comissão de venda'
            : 'Carreira · ' + percentText(r.right?.units ?? r.forecast?.units) + '%',
      note,
      rate,
      value: r.right?.amount ?? r.forecast?.amount,
      paid: r.paid,
      left,
      warn,
      ownFee,
      ownSettled: r.ownSettled ?? 0n,
      selfPayBlocked,
      preRightPaid,
      estimated: !r.right && !p.terms.agreed,
      payee: r.payee,
      pay: directPayBtn || missingPixBtn,
      menu: menuItems.filter(Boolean).length
        ? rowMenu(r.payee?.name, id, menuItems, 'p03-dialog', r.line)
        : '',
    };
  });
  for (const key of ['fee', 'commission']) {
    if (external(p) || p.rows.some((r) => r.kind === key)) continue;
    if (viewTeamId !== NINE_TEAM_ID && p.terms[key]?.units === 0) continue;
    const creditorId = p.terms[key]?.personId || canonicalCreditor(state, p.deal, key);
    const creditor = creditorId ? person(state, creditorId) : null;
    rows.push({
      group: 0,
      id: key,
      name: creditor?.name || (key === 'fee' ? 'Nine Shows' : 'Comissão de venda (sem vínculo)'),
      why: key === 'fee' ? 'Fee sobre cachê' : 'Comissão de venda',
      estimated: true,
      value: p.deductions[key],
      left: null,
      paid: 0n,
      payee: creditor,
      pay: '',
      menu: '',
      rate: editable
        ? modal(
            'rate',
            p.terms[key]?.units == null ? 'Ajustar' : percentText(p.terms[key].units) + '% ✎',
            id,
            key,
            'p03-dialog',
            'pct',
          )
        : '',
    });
  }
  // T03 / R07 / R08: No Financeiro da equipe externa, exibir Taxa Nine Shows naturalmente na mesa de pagamentos APENAS se aplicável!
  if (viewTeamId !== NINE_TEAM_ID) {
    const fee = teamFeeSummary(state, p.deal, p.show);
    if (fee.applicable && fee.debtorTeamId === viewTeamId) {
      const ninePayee = person(state, 'nine-organization') || { id: 'nine-organization', name: 'Nine Shows', destination: '', destinationType: 'pix' };
      const canHandleDeclared = (editable || fee.notLocatedPending > 0n) && p.show.phase !== 'canceled';
      const declareBtn =
        editable && fee.status !== 'paid' && fee.status !== 'canceled' && (fee.remainingToInform == null || fee.remainingToInform > 0n)
          ? modal('team-fee-declare', 'Informar pagamento', id, '', 'p03-dialog', 'primary small')
          : canHandleDeclared && fee.notLocatedEntries.length
            ? modal('team-fee-complement', 'Complementar', id, fee.notLocatedEntries[0].id, 'p03-dialog', 'primary small')
            : '';
      const firstNotLoc = fee.notLocatedEntries[0];
      const feeNote =
        fee.confirmedExcess > 0n
          ? 'Pagamento confirmado acima da taxa atual (' + fmt(fee.confirmedExcess) + ') · conferir diferença'
          : fee.declaredExcess > 0n
            ? 'Excedente informado de ' + fmt(fee.declaredExcess) + ' · corrija ou regularize antes de fechar'
            : firstNotLoc
              ? 'Nine sinalizou não localizado' + (firstNotLoc.notLocatedNote ? ': ' + firstNotLoc.notLocatedNote : ' · confira dados ou anexe referência')
              : fee.declaredPending > 0n
                ? 'Informado ' + fmt(fee.declaredPending) + ' · aguarda conferência da Nine'
                : fee.status === 'awaiting_base'
                  ? 'Valor calculado assim que o cachê original for definido'
                  : fee.status === 'paid'
                    ? 'Recebimento confirmado pela Nine Shows'
                    : '';
      const feePaidHtml =
        fee.declaredPending > 0n
          ? '<span>Informado: ' +
            fmt(fee.declaredPending) +
            '</span><small class="r-cell-sub">Conferido Nine: ' +
            fmt(fee.confirmedPaid) +
            '</small>'
          : fmt(fee.confirmedPaid);
      const feeLeftHtml =
        '<b>' +
        fmt(fee.remainingToInform) +
        '</b>' +
        (fee.declaredPending > 0n
          ? '<small class="r-cell-sub">A conferir Nine: ' + fmt(fee.declaredPending) + '</small>'
          : '') +
        (fee.declaredExcess > 0n
          ? '<small class="r-cell-sub">Excedente informado: ' + fmt(fee.declaredExcess) + '</small>'
          : '');
      rows.push({
        group: 0,
        id: 'team-fee:' + id,
        name: 'Nine Shows',
        why: 'Taxa Nine Shows · ' + fee.ruleLabel,
        note: feeNote,
        rate: '',
        value: fee.due,
        paid: fee.confirmedPaid,
        paidHtml: feePaidHtml,
        left: fee.remainingToInform,
        leftHtml: feeLeftHtml,
        warn: ['excess', 'declared_excess', 'divergent', 'not_located'].includes(fee.status),
        ownFee: false,
        ownSettled: 0n,
        selfPayBlocked: false,
        preRightPaid: false,
        estimated: fee.status === 'awaiting_base',
        customStatusLabel: fee.externalStatusLabel,
        customStatusKind:
          fee.status === 'paid'
            ? 'ok'
            : ['declared', 'not_located', 'excess', 'declared_excess', 'divergent', 'awaiting_base'].includes(fee.status)
              ? 'warn'
              : '',
        payee: ninePayee,
        pay: declareBtn,
        menu: rowMenu(
          'Taxa Nine Shows',
          id,
          [
            ['Histórico da taxa', 'team-fee-history'],
            ...(canHandleDeclared && fee.declaredEntries.length
              ? [
                  ['Complementar dados / evidência', 'team-fee-complement'],
                  ['Corrigir pagamento informado', 'team-fee-correct'],
                  ['Desfazer anotação incorreta', 'team-fee-undo'],
                ]
              : []),
          ],
          'p03-dialog',
          fee.declaredEntries[0]?.id || '',
        ),
      });
    }
  }
  for (const c of p.costs) {
    const e = c.entry,
      payee = receiver(state, e),
      payInfo = entryPaymentDetails(state, e),
      quote = directPaymentQuote(state, e);
    const profName = e.kind === 'team' ? entryName(state, e) : '';
    const distinctReceiver = Boolean(profName && payee?.name && payee.name !== profName);
    const whyText = e.kind === 'team'
      ? [e.description || 'Equipe', distinctReceiver ? 'Profissional: ' + profName : ''].filter(Boolean).join(' · ')
      : e.description;
    const classifyBtn = '';
    const isNinePayee = payee?.id === 'nine-organization' || payee?.name?.toLocaleLowerCase('pt-BR') === 'nine shows';
    const costMissingPix = Boolean(
      editable &&
        balance(e) > 0n &&
        !quote &&
        !payInfo.divergent &&
        !isNinePayee &&
        !payInfo.recorded.destination &&
        !payInfo.current.destination &&
        (payee?.name || e.recipient),
    );
    const payAction = editable
      ? quote
        ? direct('mark-paid', c.id, JSON.stringify(quote))
        : payInfo.divergent && balance(e) > 0n && !isNinePayee
          ? op('payment-new', 'Conferir e pagar', c.id, '', 'pay small')
          : costMissingPix
            ? modal('quick-pix', 'Cadastrar Pix', id, 'cost:' + c.id, 'p03-dialog', 'small')
            : ''
      : '';
    rows.push({
      group: 1,
      id: c.id,
      name: payee?.name || c.name,
      why: whyText,
      note: '',
      value: e.amount,
      paid: paid(e),
      left: balance(e),
      payee,
      payInfo,
      needsClass: false,
      warn: e.payments.some((f) => f.divergence && !f.voided),
      external: c.category === 'external',
      pay: classifyBtn + payAction,
      menu: rowMenu(c.name, c.id, [
        editable && ['Editar lançamento', 'cost-edit'],
        editable && ['Excluir lançamento', 'cost-remove'],
        editable && balance(e) > 0n && ['Registrar pagamento parcial', 'payment-partial'],
        editable && [
          balance(e) === 0n ? 'Registrar pagamento adicional ocorrido' : 'Registrar com outros dados',
          'payment-new',
        ],
        ['Histórico de pagamentos', 'payments-history'],
        ['Histórico do lançamento', 'cost-history'],
      ]),
    });
  }
  const copyLine = (value, type, label, ariaPrefix, ownerName) =>
    '<div class="p-pix-group" data-copy-group>' +
    (label ? '<span class="p-pix-label">' + esc(label) + '</span>' : '') +
    '<div class="pix r2-destination"><small class="r2-key" tabindex="-1">' +
    esc(value || 'Não informado') +
    '</small>' +
    (value
      ? action(
          'copy-destination',
          '⧉',
          'aria-label="Copiar ' +
            esc(ariaPrefix || (type === 'other' ? 'destino' : 'Pix')) +
            ' de ' +
            esc(ownerName) +
            '"',
          'small ghost',
        )
      : '') +
    '<small data-copy-feedback role="status" hidden></small></div></div>';
  const row = (r) => {
    const pix = r.payee?.destination;
    const showDivergence = Boolean(r.payInfo?.divergent && r.left != null && r.left > 0n);
    const pixCell = r.ownFee
      ? '<div class="p-pix-group"><small class="muted">Acerto interno</small></div>'
      : showDivergence
        ? '<div class="p-pix-stack">' +
          copyLine(
            r.payInfo.recorded.destination,
            r.payInfo.recorded.destinationType,
            'No lançamento',
            (r.payInfo.recorded.destinationType === 'other' ? 'destino' : 'Pix') + ' do lançamento',
            r.name,
          ) +
          '<small class="p-pix-alert">Cadastro atual diferente. Confira antes de pagar.</small>' +
          copyLine(
            r.payInfo.current.destination,
            r.payInfo.current.destinationType,
            'Cadastro atual',
            (r.payInfo.current.destinationType === 'other' ? 'destino' : 'Pix') + ' atual',
            r.name,
          ) +
          '</div>'
        : copyLine(pix, r.payee?.destinationType, '', '', r.name);
    return (
      '<tr class="line" data-entry="' +
      esc(r.id) +
      '"><td><span class="person">' +
      esc(r.name) +
      '</span><small>' +
      esc(r.why) +
      ' ' +
      (r.rate || '') +
      '</small>' +
      (r.note ? '<small class="p-row-note">' + esc(r.note) + '</small>' : '') +
      '</td><td>' +
      pixCell +
      '</td><td class="num" data-label="Valor">' +
      fmt(r.value) +
      '</td><td class="num" data-label="Pago">' +
      (r.paidHtml ?? fmt(r.paid)) +
      '</td><td class="num" data-label="Saldo">' +
      (r.leftHtml ?? ('<b>' + fmt(r.left) + '</b>')) +
      '</td><td>' +
      pill(
        r.customStatusLabel
          ? r.customStatusLabel
          : r.external
            ? 'Externo'
            : r.selfPayBlocked
              ? 'Conferir'
              : r.preRightPaid
                ? 'Registrado'
                : r.estimated
                  ? 'Previsão'
                  : r.warn || r.left < 0n
                    ? 'Conferir'
                    : r.left === 0n
                      ? r.ownFee && r.ownSettled > 0n
                        ? 'Acertado'
                        : 'Pago'
                      : r.paid
                        ? 'Parcial'
                        : r.left == null
                          ? 'A conferir'
                          : 'A pagar',
        r.customStatusLabel
          ? r.customStatusKind
          : r.selfPayBlocked || r.warn || (r.left != null && r.left < 0n)
            ? 'warn'
            : r.preRightPaid || r.left === 0n
              ? 'ok'
              : '',
      ) +
      (r.needsClass ? ' <span class="pill warn">A classificar</span>' : '') +
      '</td><td><div class="actions">' +
      r.pay +
      r.menu +
      '</div></td></tr>'
    );
  };
  return (
    '<div class="panel"><div class="sectionhead"><div><h2>Pagamentos e repasses</h2><p class="muted">Registre os valores já pagos ou acertados.</p></div><div class="actions">' +
    (editable
      ? op('cost-team', '+ Profissional') + op('cost-expense', '+ Despesa', '', '', 'primary small')
      : '') +
    '</div></div><table class="table"><colgroup>' +
    [25, 19, 11, 11, 11, 9, 14].map((n) => '<col style="width:' + n + '%">').join('') +
    '</colgroup><thead><tr>' +
    ['Beneficiário / motivo', 'Pix de exemplo', 'Valor', 'Pago', 'Saldo', 'Situação', 'Ações']
      .map((v, i) => '<th class="' + (i >= 2 && i <= 4 ? 'num' : '') + '">' + v + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    ['Fee e comissão', 'Equipe e despesas', 'Divisão da carreira']
      .map((title, i) => {
        const group = rows.filter((r) => r.group === i);
        let groupTotalText;
        let emptyHint = '';
        if (group.length > 0) {
          groupTotalText = group.every((r) => r.value != null) ? fmt(sum(group.map((r) => r.value))) : 'A definir';
        } else if (i === 1) {
          // H13: grupo vazio Equipe e despesas sem valores indeterminados mostra R$ 0,00 (nunca A definir!)
          groupTotalText = money(0n);
          emptyHint = ' <small style="text-transform:none;font-weight:500;letter-spacing:0;margin-left:6px">· Sem despesas registradas</small>';
        } else if (i === 0) {
          const feeKnownZero = p.deductions.fee === 0n && p.deductions.commission === 0n;
          groupTotalText = feeKnownZero ? money(0n) : 'A definir';
        } else {
          groupTotalText = p.result === 0n ? money(0n) : 'A definir';
        }
        return (
          '<tr class="group"><td colspan="7">' +
          title +
          emptyHint +
          '<b>' +
          groupTotalText +
          '</b></td></tr>' +
          group.map(row).join('')
        );
      })
      .join('') +
    '</tbody></table></div>'
  );
}
function receipts(state, p, editable, viewTeamId = NINE_TEAM_ID) {
  const a = accountReceipts(p.deal, p.show, state);
  const expected = person(state, receiptHolder(p.deal, state));
  const dealFullyReceived = a.remaining != null && a.remaining <= 0n;
  const activeList = a.entries.filter((e) => !e.voided);
  const hasInternalShows = p.deal.shows.some((s) => termsOf(s, state, p.deal).scope === 'internal');
  const hasExternalShows = p.deal.shows.some((s) => ['external', 'none'].includes(termsOf(s, state, p.deal).scope));
  const hasNineOrg = Boolean(
    state.ho05SchemaVersion ||
      p.deal.shows.some((s) => termsOf(s, state, p.deal).holder === 'nine-organization'),
  );
  const isMixedDeal = a.shared && hasInternalShows && hasExternalShows;
  const nineCash = sum(
    activeList
      .filter((e) => e.book === 'internal' && e.holder === 'nine-organization')
      .map((e) => e.amount),
  );
  const otherInternalCash = sum(
    activeList
      .filter((e) => e.book === 'internal' && e.holder && e.holder !== 'nine-organization')
      .map((e) => e.amount),
  );
  const externalCash = sum(activeList.filter((e) => e.book === 'external').map((e) => e.amount));
  const unconfirmedEntries = activeList.filter(
    (e) => !e.book || e.book === 'unknown' || (e.book === 'internal' && !e.holder),
  );
  const unknownCash = sum(unconfirmedEntries.map((e) => e.amount));
  const teamPos = p.teamTransfer ?? dealTeamPosition(state, p.deal);
  const externalTransit = teamPos.isMixed ? teamPos.pendingOutbound : 0n;
  const showTeamTransferBlock = Boolean(
    teamPos.isMixed &&
      (teamPos.externalHeldTotal > 0n ||
        teamPos.nineTransitTotal > 0n ||
        teamPos.obligations?.length > 0 ||
        teamPos.transfers.length > 0),
  );
  const showCleanDistributedNote = Boolean(
    isMixedDeal &&
      !showTeamTransferBlock &&
      a.received > 0n &&
      activeList.some((e) => e.attributions?.length > 0) &&
      !unconfirmedEntries.length &&
      !p.disputed &&
      !p.pendingAssignment,
  );
  const renderTransferObligation = (o) => {
    const isOutbound = o.fromTeamId === viewTeamId;
    const isInbound = o.toTeamId === viewTeamId;
    const dirClass = isOutbound ? 'is-out' : isInbound ? 'is-in' : 'is-ext';
    const arrowGlyph = isOutbound ? '↗' : isInbound ? '↘' : '⇄';
    const titleText = isOutbound
      ? 'Saída para ' + o.toTeamName
      : isInbound
        ? 'Entrada de ' + o.fromTeamName
        : 'Repasse entre externas: ' + o.fromTeamName + ' → ' + o.toTeamName;
    const pairKey =
      o.fromTeamId === NINE_TEAM_ID && o.toTeamId !== NINE_TEAM_ID && (teamPos.obligations?.length ?? 0) === 1
        ? 'internal_to_external'
        : o.toTeamId === NINE_TEAM_ID && o.fromTeamId !== NINE_TEAM_ID && (teamPos.obligations?.length ?? 0) === 1
          ? 'external_to_internal'
          : o.fromTeamId + '->' + o.toTeamId;
    const btnLabel = isOutbound
      ? 'Registrar saída realizada'
      : isInbound
        ? 'Registrar entrada recebida'
        : 'Registrar repasse realizado';
    const valuesLine =
      o.pending > 0n
        ? 'Devido: ' +
          fmt(o.held) +
          ' · Registrado: ' +
          fmt(o.transferred) +
          ' · Saldo: ' +
          fmt(o.pending) +
          (o.divergentTransferred > 0n ? ' · Titular divergente: ' + fmt(o.divergentTransferred) : '')
        : (isInbound ? 'Entrada recebida integralmente' : 'Saída realizada integralmente') +
          ' · ' +
          fmt(o.held) +
          (o.excess > 0n ? ' · Excedente: ' + fmt(o.excess) : '');
    const rowId = 'tr-ob-' + esc(o.fromTeamId + '-' + o.toTeamId);
    const canAct = editable && o.pending > 0n;
    return (
      '<div class="r-transfer-ob" data-transfer-obligation="' +
      esc(o.fromTeamId + '->' + o.toTeamId) +
      '" data-direction="' +
      (isOutbound ? 'out' : isInbound ? 'in' : 'ext') +
      '"><div class="r-transfer-ob-main"><span class="r-dir-arrow ' +
      dirClass +
      '" aria-hidden="true">' +
      arrowGlyph +
      '</span><div class="r-transfer-ob-text"><strong id="' +
      rowId +
      '">' +
      esc(titleText) +
      '</strong><small>' +
      esc(valuesLine) +
      '</small></div></div><div class="actions">' +
      (o.pending === 0n
        ? pill(isInbound ? 'Entrada quitada' : 'Saída quitada', 'ok')
        : canAct
          ? action(
              'p03-dialog',
              btnLabel,
              'data-command="team-transfer" data-id="' +
                esc(p.show.id) +
                '" data-item="' +
                esc(pairKey) +
                '" aria-describedby="' +
                rowId +
                '"',
              'primary small',
            )
          : pill('Pendente · ' + fmt(o.pending), 'warn')) +
      '</div></div>'
    );
  };
  const unattributed = a.shared
    ? activeList.filter((e) => receiptAllocation(e, p.deal).difference !== 0n || !e.attributions?.length)
    : [];
  const canAutoDistribute = a.shared && editable && canAutoDistributeDeal(state, p.deal);
  const identifyFor = (installmentId) =>
    expected
      ? '<div class="r-intake-inline"><label class="r-intake-check"><input type="checkbox" data-intake-holder="' +
        esc(expected.id) +
        '" checked><span>Recebido internamente por <strong>' +
        esc(expected.name) +
        '</strong></span></label>' +
        op('receipt-new', 'Outro titular ou valor', installmentId, '', 'small ghost') +
        '</div>'
      : '';
  const section = (title, detail, badge, amount, buttons, attrs = '', amountLabel = '') =>
    '<div class="receipt r2-installment" ' +
    attrs +
    '><div><h3>' +
    esc(title) +
    '</h3><small>' +
    esc(detail) +
    '</small><p>' +
    badge +
    '</p></div><div class="right">' +
    (amountLabel ? '<small class="r52-bal-label">' + esc(amountLabel) + '</small>' : '') +
    '<strong' + (amountLabel === 'Excedente' ? ' class="r52-excess-val"' : '') + '>' +
    fmt(amount) +
    '</strong>' +
    (buttons ? '<br>' + buttons : '') +
    '</div></div>';
  const signalRow = (s) =>
    section(
      'Sinal' +
        (s.evidence.installmentId
          ? ' · ' + percentText(a.installments.find((i) => i.id === s.evidence.installmentId)?.percent) + '%'
          : ''),
      'Informado pelo Comercial · ' +
        formatDate(s.evidence.paidAt) +
        (expected && !isMixedDeal && !s.confirmed ? ' · Destino previsto: ' + expected.name : ''),
      '<span data-signal-status="' +
        esc(s.evidence.id) +
        '">' +
        pill(signalLabel(s), s.confirmed ? 'ok' : 'warn') +
        '</span>' + (s.issue ? '<br>' + esc(s.issue) : ''),
      s.evidence.amount,
      editable && !s.confirmed && !s.incoherent
        ? op('signal-confirm', 'Conferir sinal', s.evidence.id, '', 'primary small') +
            rowMenu('Sinal informado', s.evidence.id, [
              ['Não localizado', 'signal-missing'],
              ['Manter em conferência', 'signal-pending'],
            ])
        : '',
      'data-signal-row="' + esc(s.evidence.id) + '"',
    );
  const entryMenu = (e, alreadyDistributed) =>
    rowMenu('Recebimento ' + fmt(e.amount), receiptKey(e), [
      ['Histórico', 'receipt-history'],
      editable && !e.voided && ['Conferir onde foi recebido', 'receipt-origin'],
      editable && !e.voided && a.shared && alreadyDistributed && ['Redistribuir recebimento', 'p03-attribute-menu'],
      editable && !e.voided && (e.signalId != null || e.sourceOfOrigin === 'signal-review' || a.signals.length > 0) && ['Revisar vínculo ao sinal', 'receipt-link'],
      editable && !e.voided && ['Corrigir recebimento', 'receipt-edit'],
      editable && !e.voided && ['Desfazer anotação', 'receipt-undo'],
    ]);
  const overpaid = a.remaining != null && a.remaining < 0n;
  return (
    '<div class="panel"><div class="sectionhead"><div><h2>Recebimentos' +
    (a.shared ? ' do acordo' : '') +
    '</h2><p class="muted">Parcelas trazidas do Comercial. Confirme somente depósitos ocorridos.</p></div>' +
    pill(
      a.remaining === 0n ? 'Recebido integralmente' : overpaid ? 'Excedente · ' + fmt(-a.remaining) : 'A receber',
      a.remaining === 0n ? 'ok' : 'warn',
    ) +
    '</div>' +
    a.signals.map(signalRow).join('') +
    a.installments
      .filter(
        (i) =>
          !a.signals.some((s) => s.evidence.installmentId === i.id && (!s.confirmed || i.remaining === 0n)),
      )
      .map((i, index) => {
        const paidFull = i.remaining === 0n;
        const excess = i.remaining != null && i.remaining < 0n;
        const open = i.remaining == null || i.remaining > 0n;
        const detailParts = [
          'Vencimento · ' + formatDate(i.date),
          i.amount != null ? 'Previsto ' + fmt(i.amount) : '',
          i.allocated > 0n || paidFull ? 'Recebido ' + fmt(i.allocated) : '',
          i.credited > 0n && i.explicit === 0n ? 'Abatido por sinal/depósito confirmado' : '',
        ].filter(Boolean);
        return section(
          i.percent
            ? 'Parcela ' +
                (index === 0 && a.installments.length === 2 ? 'final' : '') +
                ' · ' +
                percentText(i.percent) +
                '%'
            : 'Parcela ' + (i.index + 1),
          detailParts.join(' · '),
          pill(
            paidFull ? 'Recebido' : excess ? 'Excedente · ' + fmt(-i.remaining) : i.allocated > 0n ? 'Recebido em parte' : 'A receber',
            paidFull ? 'ok' : 'warn',
          ),
          excess ? -i.remaining : (i.payable ?? i.remaining ?? i.amount),
          editable && open && !dealFullyReceived
            ? i.quote && !(isMixedDeal && hasNineOrg)
              ? direct('mark-received', i.id, i.quote, 'Marcar recebido') + identifyFor(i.id)
              : op('receipt-new', isMixedDeal ? 'Confirmar recebimento' : 'Registrar depósito', i.id, '', isMixedDeal ? 'primary small' : 'small')
            : '',
          '',
          paidFull ? 'Saldo' : excess ? 'Excedente' : '',
        );
      })
      .join('') +
    '<div class="pad"><div class="r2-receipt-summary">' +
    (a.shared || a.received > 0n ? '<small>Contratado' + (a.shared ? ' no acordo' : '') + ' ' + fmt(a.total) + ' · Recebido do contratante ' + fmt(a.received) + '</small>' : '') +
    '<div class="row"><span>' +
    (overpaid ? 'Excedente recebido' : 'Saldo a receber') +
    (a.shared ? ' no acordo' : '') +
    '</span><b class="total' + (overpaid ? ' r52-excess-val' : '') + '">' +
    fmt(overpaid ? -a.remaining : a.remaining) +
    '</b></div>' +
    ((isMixedDeal || externalCash > 0n || unknownCash > 0n) && a.received > 0n
      ? '<div class="r-cash-segregation" data-cash-segregation><small>' +
        'Recebido na Nine: <strong>' + fmt(nineCash) + '</strong>' +
        (otherInternalCash > 0n ? ' · Outra conta interna: <strong>' + fmt(otherInternalCash) + '</strong>' : '') +
        (isMixedDeal || externalCash > 0n ? ' · Recebido pela equipe externa: <strong>' + fmt(externalCash) + '</strong>' : '') +
        (unknownCash > 0n ? ' · A confirmar: <strong>' + fmt(unknownCash) + '</strong>' : '') +
        '</small></div>'
      : '') +
    '</div>' +
    (externalTransit > 0n
      ? '<p class="note warnnote" data-external-transit>Valor de terceiros em trânsito no caixa Nine: <strong>' +
        fmt(externalTransit) +
        '</strong>. Preservado fora da receita própria e do saldo deste Show.</p>'
      : '') +
    (showCleanDistributedNote
      ? '<p class="note r-transfer-settled-note" data-team-distributed-note>Recebimentos distribuídos entre as equipes sem repasse pendente.</p>'
      : '') +
    (showTeamTransferBlock
      ? '<div class="r-transfer-card" data-team-transfers>' +
        '<div class="r-transfer-head"><div><strong>Repasses entre equipes</strong>' +
        (a.remaining === 0n ? '<br><small>Contratante quitado · acompanha apenas os saldos efetivos entre equipes.</small>' : '') +
        '</div></div>' +
        (teamPos.obligations?.length
          ? '<div class="r-transfer-obligations">' +
            teamPos.obligations.map(renderTransferObligation).join('') +
            '</div>'
          : '') +
        (teamPos.transfers.length
          ? '<div class="r-transfer-list">' +
            teamPos.transfers
              .map((t) => {
                const isOut =
                  t.fromTeamId === viewTeamId || (!t.fromTeamId && viewTeamId === NINE_TEAM_ID && t.direction === 'internal_to_external');
                const isIn =
                  t.toTeamId === viewTeamId || (!t.toTeamId && viewTeamId === NINE_TEAM_ID && t.direction === 'external_to_internal');
                const dirCls = isOut ? 'is-out' : isIn ? 'is-in' : 'is-ext';
                const glyph = isOut ? '↗' : isIn ? '↘' : '⇄';
                const label = isIn
                  ? 'Entrada recebida' + (t.counterparty ? ' de ' + t.counterparty : ' da equipe externa')
                  : isOut
                    ? 'Saída realizada' + (t.counterparty ? ' para ' + t.counterparty : ' à equipe externa')
                    : 'Repasse entre externas' + (t.counterparty ? ' (' + t.counterparty + ')' : '');
                return (
                  '<div class="r-transfer-row' +
                  (t.voided ? ' is-voided' : '') +
                  '" data-transfer="' +
                  esc(t.id) +
                  '"><span><span class="r-dir-arrow is-sm ' +
                  dirCls +
                  '" aria-hidden="true">' +
                  glyph +
                  '</span> ' +
                  esc(label) +
                  ' · <strong class="r-transfer-amt">' +
                  fmt(t.amount) +
                  '</strong> · ' +
                  esc(formatDate(t.date)) +
                  (t.holderDivergent ? ' · titular divergente' : '') +
                  (t.note ? ' · ' + esc(t.note) : '') +
                  (t.voided
                    ? ' · <em>Anotação desfeita' + (t.voided?.note || t.voided?.reason || t.voidReason ? ' (' + esc(t.voided?.note || t.voided?.reason || t.voidReason) + ')' : '') + '</em>'
                    : '') +
                  '</span>' +
                  (!t.voided && editable
                    ? rowMenu(
                        'Repasse ' + fmt(t.amount),
                        p.show.id,
                        [
                          ['Corrigir repasse', 'team-transfer-edit'],
                          ['Desfazer anotação', 'team-transfer-undo'],
                        ],
                        'p03-dialog',
                        t.id,
                      )
                    : '') +
                  '</div>'
                );
              })
              .join('') +
            '</div>'
          : '') +
        '</div>'
      : '') +
    (unconfirmedEntries.length >= 2 && editable
      ? '<div class="r-batch-bar" data-batch-origin-bar><span><strong>' +
        unconfirmedEntries.length +
        ' recebimentos</strong> aguardando destino (' +
        fmt(unknownCash) +
        ')</span>' +
        op('receipt-origin-batch', 'Confirmar onde foram recebidos', '', '', 'primary small') +
        '</div>'
      : '') +
    (overpaid ? '<p class="note warnnote">Recebimentos confirmados acima do contratado. Revise os lançamentos abaixo para corrigir ou desfazer anotação incorreta.</p>' : '') +
    '<div class="bar"><span style="background:' + (overpaid ? '#c58b2b' : '#90b477') + ';width:' +
    (a.total ? Math.min(100, (Number(a.received) * 100) / a.total) : 0) +
    '%"></span></div><div class="row"><small>O vínculo com a parcela preserva o depósito original.</small><div class="actions">' +
    (canAutoDistribute
      ? action('p03-distribute', 'Distribuir recebimentos', 'data-id="' + esc(p.show.id) + '"', 'primary small')
      : '') +
    (editable ? op('receipt-new', 'Outro depósito') : '') +
    '</div></div>' +
    a.entries
      .map(
        (e) => {
          const holderName = e.holder ? person(state, e.holder)?.name : '';
          const alloc = a.shared && !e.voided ? receiptAllocation(e, p.deal) : null;
          const needsDistribution = Boolean(a.shared && !e.voided && (!e.attributions?.length || alloc.difference !== 0n));
          const alreadyDistributed = Boolean(a.shared && !e.voided && e.attributions?.length && alloc.difference === 0n);
          const originMismatch =
            !e.voided &&
            (!e.book ||
              e.book === 'unknown' ||
              (e.book === 'internal' && !e.holder) ||
              (!isMixedDeal &&
                p.terms.scope === 'internal' &&
                p.terms.holder &&
                (e.holder !== p.terms.holder || (p.terms.payer && e.holder !== p.terms.payer))) ||
              (isMixedDeal &&
                e.book === 'internal' &&
                p.terms.scope === 'internal' &&
                p.terms.holder &&
                e.holder &&
                e.holder !== p.terms.holder));
          return (
            '<div class="item" data-receipt="' +
            esc(receiptKey(e)) +
            '"><span>' +
            fmt(e.amount) +
            ' · ' +
            esc(formatDate(e.date)) +
            (e.book === 'external' ? ' · recebido fora do caixa Nine' : e.book === 'internal' ? ' · recebido internamente' : e.book === 'unknown' ? ' · origem a conferir' : ' · origem não registrada') +
            (holderName ? ' · ' + esc(holderName) : '') +
            (alloc && alloc.difference < 0n ?
              ' · Atribuição excedente ' + fmt(-alloc.difference) : '') +
            (alreadyDistributed ? ' · distribuído' : '') +
            (receiptLink(p.deal,e).issue ? ' · ' + esc(receiptLink(p.deal,e).issue) : '') +
            (e.voided ? ' · anotação desfeita' : '') +
            '</span><div class="actions">' +
            (originMismatch && editable
              ? op('receipt-origin', 'Conferir onde foi recebido', receiptKey(e), '', 'small')
              : '') +
            (needsDistribution && editable
              ? modal('attribute', 'Distribuir recebimento', p.show.id, receiptKey(e))
              : '') +
            entryMenu(e, alreadyDistributed) +
            '</div></div>'
          );
        },
      )
      .join('') +
    '</div></div>'
  );
}
export function financeShow(state, ui, show) {
  const actor = actorWithContext(ui.role, ui.ctx);
  const actorCtx = resolveActor(state, actor);
  const viewTeamId = actorTeamId(state, actor);
  const isNineContext = viewTeamId === NINE_TEAM_ID;
  const p = position(state, show.id, { viewTeamId }),
    editable = canEditFinance(actor, show, state),
    account = balances(p);
  const frozen = closed(show, viewTeamId),
    closures = showClosuresForTeam(show, viewTeamId),
    activeReview = showReviewForTeam(show, viewTeamId),
    isExternal = external(p),
    id = show.id;
  const fee = teamFeeSummary(state, p.deal, show);
  const profile = link('#artistas/' + ARTISTS.indexOf(show.artist), 'Perfil do artista ↗');
  const head =
    link('#financeiro', '‹ Financeiro', 'back') +
    '<div class="head"><div><div class="eyebrow">Ficha financeira</div><div class="statusline"><h1>' +
    esc(show.title) +
    '</h1>' +
    pill(frozen ? 'Fechado' : status(show) === 'canceled' ? 'Cancelado' : 'Confirmado', 'ok') +
    '</div><p class="subtitle">' +
    esc(show.artist + ' · ' + formatDate(show.date) + ' · ' + show.city) +
    '</p></div>' +
    profile +
    '</div>';
  const rawIssues = (
    isExternal
      ? p.issues.filter((t) => t.includes('escopo confirmado') || t.includes('titular efetivo') || t.includes('excedem o recebimento efetivo'))
      : p.issues
  ).filter((t) => {
    if (p.terms.agreed && !p.rights && !p.agreementIssues.length && /condições acordadas|prévia, direito/.test(t)) return false;
    return true;
  });
  const issues = rawIssues.map((t) => t.replace(/^RF-04\s*·\s*/i, ''));
  const controls = editable
    ? modal('terms', 'Conferir composição', id) +
      modal('holders', 'Titulares do acordo', id) +
      modal('sale', 'Venda e carreira', id) +
      (isExternal
        ? modal('rate', 'Fee específico', id, 'fee') +
          modal('rate', 'Comissão específica', id, 'commission') +
          (isNineContext && actorCtx.isNineAdmin ? modal('team-fee-override', 'Exceção de Taxa Nine', id) : '')
        : '') +
      (p.deal.shows.length > 1 ? modal('prices', 'Preços por Show', id) : '') +
      (((p.rights && p.rows.some((r) => r.difference || (!r.quote && r.remaining > 0n))) ||
        (!p.rights && !p.terms.agreed)) &&
      !p.agreementIssues.length
        ? modal('rights', 'Conciliar repasses acordados', id)
        : '') +
      modal('fact', 'Pagamento avulso ocorrido', id)
    : '';
  const acc = accountReceipts(p.deal, show, state);
  const tabs =
    '<div class="tabs r-segmented-tabs" role="group" aria-label="Áreas da ficha">' +
    ['receipts', 'payments']
      .map((v, i) =>
        action(
          'finance-tab',
          i
            ? 'Pagamentos'
            : 'Recebimentos' + (acc.pending ? ' · sinal a conferir' : ''),
          'aria-label="' +
            (i ? 'Pagamentos' : 'Recebimentos') +
            '" aria-pressed="' +
            (ui.financeTab === v) +
            '" data-tab="' +
            v +
            '"',
          ui.financeTab === v ? 'active' : '',
        ),
      )
      .join('') +
    '</div>';
  const canClose = editable && readyToClose(state, id, actor, p);
  const showBal = difference(p.gross, p.received);
  const activeReceipts = acc.entries.filter((e) => !e.voided);
  const unconfirmedReceipts = activeReceipts.filter(
    (e) => !e.book || e.book === 'unknown' || (e.book === 'internal' && !e.holder),
  );
  const unconfirmedTotal = sum(unconfirmedReceipts.map((e) => e.amount));
  const pendingSignals = acc.signals.filter((item) => !item.confirmed && !item.incoherent);
  const unpaidCostCount = p.costs.filter(
    (c) => c.category !== 'external' && (balance(c.entry) == null || balance(c.entry) > 0n),
  ).length;
  const unpaidRowCount = p.rows.filter((r) => r.remaining == null || r.remaining > 0n).length;
  const pendingPayCount = unpaidCostCount + unpaidRowCount;
  const teamPos = p.teamTransfer ?? dealTeamPosition(state, p.deal);
  const groupedIssues = [];
  if (!isExternal && !frozen && !canClose) {
    if (pendingSignals.length) {
      const sigSum = sum(pendingSignals.map((s) => s.evidence.amount));
      groupedIssues.push('Confirme o sinal informado de ' + fmt(sigSum) + '.');
    }
    if (teamPos?.isMixed && teamPos.showPendingInbound > 0n) {
      groupedIssues.push(
        'Confirme o repasse recebido da equipe externa (' +
          fmt(teamPos.showPendingInbound) +
          ').',
      );
    }
    const hasOnlyTransferOriginIssue = Boolean(
      teamPos?.isMixed &&
        teamPos.showPendingInbound > 0n &&
        !unconfirmedReceipts.length &&
        !issues.some((t) => /origem dos pagamentos|origem do recebimento/i.test(t)),
    );
    const needsOrigin =
      !hasOnlyTransferOriginIssue &&
      issues.some((t) => /titular efetivo|origem dos pagamentos|caixa interno|origem do recebimento/i.test(t));
    if (unconfirmedReceipts.length === 1) {
      groupedIssues.push('Confirme onde o dinheiro entrou (' + fmt(unconfirmedReceipts[0].amount) + ').');
    } else if (unconfirmedReceipts.length >= 2) {
      groupedIssues.push(
        'Confirme onde o dinheiro entrou: ' +
          fmt(unconfirmedTotal) +
          ' (' +
          unconfirmedReceipts.length +
          ' lançamentos).',
      );
    } else if (needsOrigin) {
      groupedIssues.push('Confirme o titular efetivo do recebimento e a origem dos pagamentos.');
    }
    if (p.deal.shows.length > 1 && p.gross == null) {
      groupedIssues.push('Defina os valores individuais dos Shows do pacote.');
    }
    if (p.gross != null && p.base == null) {
      groupedIssues.push('Defina o cachê e a logística deste Show.');
    }
    if (p.pendingAssignment || p.disputed) {
      groupedIssues.push('Distribua os recebimentos do pacote entre as apresentações.');
    }
    if (showBal != null && showBal > 0n && !pendingSignals.length && !p.pendingAssignment && !p.disputed) {
      groupedIssues.push('Falta receber ' + fmt(showBal) + ' deste Show.');
    }
    if (showBal != null && showBal < 0n) {
      groupedIssues.push('Recebimentos confirmados acima do contratado (' + fmt(-showBal) + '). Revise os lançamentos.');
    }
    if (pendingPayCount > 0) {
      groupedIssues.push(
        'Ainda ' +
          (pendingPayCount === 1 ? 'existe 1 pagamento pendente' : 'existem ' + pendingPayCount + ' pagamentos pendentes') +
          (account.due != null && account.due > 0n ? ' (' + fmt(account.due) + ')' : '') +
          '.',
      );
    }
    if (!p.terms.payer || !p.terms.holder || p.terms.fee?.units == null || p.terms.commission?.units == null) {
      groupedIssues.push('Complete as condições pendentes deste Show (titular ou taxas).');
    }
    for (const t of issues) {
      if (
        /sinal|titular efetivo|origem dos pagamentos|caixa interno|origem do recebimento|preço individual|valor individual|composição|cachê|finalidade dos custos|tipo de custo|atribui|recebimento individual|custo pendente|pagamento pendente|repasse pendente|condições acordadas|prévia, direito|taxa|credor|pagador/i.test(
          t,
        )
      ) {
        continue;
      }
      if (!groupedIssues.includes(t)) groupedIssues.push(t);
    }
  }
  const closingActions = [];
  if (!isExternal && !frozen && !canClose && editable) {
    if (ui.financeTab !== 'receipts') {
      for (const s of pendingSignals) {
        closingActions.push(op('signal-confirm', 'Conferir sinal · ' + fmt(s.evidence.amount), s.evidence.id, '', 'small'));
      }
    }
    if (teamPos?.isMixed && teamPos.showPendingInbound > 0n) {
      closingActions.push(
        modal(
          'team-transfer',
          'Registrar entrada recebida · ' + fmt(teamPos.showPendingInbound),
          id,
          'external_to_internal',
          'p03-dialog',
          'primary small',
        ),
      );
    }
    const hasOnlyTransferOriginIssue = Boolean(
      teamPos?.isMixed &&
        teamPos.showPendingInbound > 0n &&
        !unconfirmedReceipts.length &&
        !issues.some((t) => /origem dos pagamentos|origem do recebimento/i.test(t)),
    );
    const needsOrigin =
      !hasOnlyTransferOriginIssue &&
      issues.some((t) => /titular efetivo|origem dos pagamentos|caixa interno|origem do recebimento/i.test(t));
    if (unconfirmedReceipts.length >= 2) {
      closingActions.push(
        op('receipt-origin-batch', 'Confirmar onde foram recebidos · ' + fmt(unconfirmedTotal), '', '', 'primary small'),
      );
    } else if (needsOrigin || unconfirmedReceipts.length === 1) {
      const affected = unconfirmedReceipts.length === 1
        ? unconfirmedReceipts
        : activeReceipts.filter(
            (e) =>
              p.terms.scope === 'internal' &&
              p.terms.holder &&
              (e.holder !== p.terms.holder || (p.terms.payer && e.holder !== p.terms.payer)),
          );
      for (const e of affected) {
        closingActions.push(op('receipt-origin', 'Conferir onde foi recebido · ' + fmt(e.amount), receiptKey(e), '', 'small'));
      }
      if (!p.terms.holder || !p.terms.payer || p.terms.holder !== p.terms.payer) {
        closingActions.push(modal('holders', 'Revisar titulares do acordo', id, '', 'p03-dialog', 'small'));
      }
    }
    if (acc.shared && issues.some((t) => /atribui|escopo confirmado|excedem o recebimento|recebimento efetivo/i.test(t))) {
      const pendingDist = acc.entries.filter((item) => !item.voided && (receiptAllocation(item, p.deal).difference !== 0n || !item.attributions?.length));
      if (canAutoDistributeDeal(state, p.deal)) {
        closingActions.push(action('p03-distribute', 'Distribuir recebimentos', 'data-id="' + esc(id) + '"', 'primary small'));
      } else if (ui.financeTab !== 'receipts') {
        for (const e of pendingDist) {
          closingActions.push(modal('attribute', 'Distribuir recebimento · ' + fmt(e.amount), id, receiptKey(e), 'p03-dialog', 'small'));
        }
      }
    }
    for (const e of acc.entries.filter((item) => !item.voided && receiptLink(p.deal, item).issue)) {
      closingActions.push(op('receipt-link', 'Revisar vínculo · ' + fmt(e.amount), receiptKey(e), '', 'small'));
    }
    if ((showBal != null && showBal !== 0n || issues.some((t) => /recebimento|sinal|excedem|vínculo/i.test(t))) && ui.financeTab !== 'receipts') {
      closingActions.push(action('finance-tab', 'Ver recebimentos', 'data-tab="receipts"', 'small'));
    }
    if ((pendingPayCount > 0 || account.due == null || account.due > 0n) && ui.financeTab !== 'payments') {
      closingActions.push(action('finance-tab', 'Ver pagamentos', 'data-tab="payments"', 'small'));
    }
    if (p.deal.shows.length > 1 && p.gross == null) {
      closingActions.push(modal('prices', 'Definir valores dos Shows', id, '', 'p03-dialog', 'primary small'));
    }
    if ((((p.rights && p.rows.some((r) => r.difference || (!r.quote && r.remaining > 0n))) || (!p.rights && !p.terms.agreed && p.terms.payer && p.terms.holder)) && !p.agreementIssues.length)) {
      closingActions.push(modal('rights', 'Abrir conciliação de repasses', id, '', 'p03-dialog', 'small'));
    }
    if (p.gross != null && p.base == null) {
      closingActions.push(
        action('p03-all-fee', 'Tudo é cachê (' + fmt(p.gross) + ')', 'data-id="' + esc(id) + '"', 'primary small'),
      );
      closingActions.push(modal('terms', 'Informar cachê e logística', id, '', 'p03-dialog', 'small'));
    } else if (p.agreementIssues.some((t) => !/Classifique a finalidade/.test(t)) && p.terms.payer && p.terms.holder) {
      closingActions.push(modal('terms', 'Revisar composição', id, '', 'p03-dialog', 'small'));
    }
    if (!p.terms.payer || !p.terms.holder) {
      if (!closingActions.some((a) => a.includes('data-command="holders"'))) {
        closingActions.push(modal('holders', 'Definir titular do acordo', id, '', 'p03-dialog', 'small'));
      }
    }
    if (issues.some((t) => /venda|carreira|participações|beneficiário/i.test(t))) {
      closingActions.push(modal('sale', 'Revisar venda e carreira', id, '', 'p03-dialog', 'small'));
    }
  }
  return (
    head +
    (isExternal
      ? '<div class="panel pad"><h2>' +
        (p.terms.scope === 'none' ? 'Financeiro não aplicável' : 'Financeiro sob responsabilidade externa') +
        '</h2><p class="subtitle">Este Show não exige fechamento financeiro da Nine.' +
        (fee.exempt ? ' · Taxa Nine Shows: Isento (padrão inicial).' : '') +
        '</p>' +
        (p.disputed || p.pendingAssignment ? '<p>Recebimento individual a conferir · Subtotal atribuído válido ' + fmt(p.validReceived) + '</p>' : '') +
        (isNineContext && (fee.applicable || fee.exempt)
          ? '<div class="r-transfer-card" data-show-team-fee style="margin-top:12px"><div class="r-transfer-head"><div><strong>Taxa Nine Shows</strong> · ' +
            esc(fee.ruleLabel) +
            '<br><small>' +
            (fee.applicable
              ? 'Devido: <strong>' +
                fmt(fee.due) +
                '</strong> · Informado: <strong>' +
                fmt(fee.declaredPending) +
                '</strong> · Recebido confirmado: <strong>' +
                fmt(fee.confirmedPaid) +
                '</strong> · Saldo: <strong>' +
                fmt(fee.balance) +
                '</strong>' +
                (fee.confirmedExcess > 0n ? ' · Excedente confirmado: <strong>' + fmt(fee.confirmedExcess) + '</strong>' : '') +
                (fee.declaredExcess > 0n ? ' · Excedente informado: <strong>' + fmt(fee.declaredExcess) + '</strong>' : '') +
                (fee.notLocatedEntries?.[0]?.notLocatedNote ? ' · Não localizado: ' + esc(fee.notLocatedEntries[0].notLocatedNote) : '')
              : 'Sem cobrança nem pendência nesta apresentação.') +
            '</small></div><div class="actions">' +
            pill(
              fee.statusLabel,
              fee.status === 'paid'
                ? 'ok'
                : ['declared', 'not_located', 'excess', 'declared_excess', 'divergent', 'awaiting_base'].includes(fee.status)
                  ? 'warn'
                  : '',
            ) +
            (actorCtx.isNineAdmin && p.show.phase !== 'canceled'
              ? modal('team-fee-override', 'Editar taxa', id, '', 'p03-dialog', 'small')
              : '') +
            (fee.applicable && fee.declaredEntries.length
              ? modal('team-fee-confirm', 'Conferir recebimento', id, fee.declaredEntries[0].id, 'p03-dialog', 'primary small')
              : '') +
            (fee.applicable && fee.declaredEntries.length && !(fee.notLocatedEntries?.length)
              ? modal('team-fee-not-located', 'Não localizado', id, fee.declaredEntries[0].id, 'p03-dialog', 'small')
              : '') +
            (fee.applicable &&
            fee.status !== 'paid' &&
            fee.status !== 'canceled' &&
            (fee.balance == null || fee.balance > 0n) &&
            (!fee.declaredEntries.length || fee.remainingToInform == null || fee.remainingToInform > 0n)
              ? modal(
                  'team-fee-direct',
                  fee.declaredEntries.length ? 'Registrar outro recebimento' : 'Registrar recebimento',
                  id,
                  '',
                  'p03-dialog',
                  fee.declaredEntries.length ? 'small' : 'primary small',
                )
              : '') +
            (fee.applicable &&
            fee.declaredEntries.length &&
            fee.remainingToInform === 0n &&
            fee.status !== 'paid' &&
            fee.status !== 'canceled'
              ? rowMenu(
                  'Taxa ' + show.artist,
                  id,
                  [
                    ['Registrar outro recebimento', 'team-fee-direct'],
                    ['Histórico da taxa', 'team-fee-history'],
                  ],
                  'p03-dialog',
                  fee.declaredEntries[0]?.id || '',
                )
              : modal('team-fee-history', 'Histórico', id, '', 'p03-dialog', 'small ghost')) +
            '</div></div></div>'
          : '') +
        '</div>'
      : summary([
          ['Contratado', p.gross, 'Cachê + logística'],
          [
            'Recebido',
            p.received,
            p.disputed || p.pendingAssignment
              ? 'Saldo a conferir · Subtotal atribuído válido ' + fmt(p.validReceived)
              : teamPos?.isMixed && teamPos.showPendingInbound > 0n && showBal === 0n
                ? 'Contratante quitado · falta repasse de ' + fmt(teamPos.showPendingInbound)
                : teamPos?.isMixed && teamPos.showInboundConfirmed > 0n && showBal === 0n
                  ? 'Recebido integralmente (via repasse)'
                  : showBal != null && showBal < 0n
                    ? 'Excedente ' + fmt(-showBal)
                    : showBal === 0n
                      ? 'Recebido integralmente'
                      : 'Falta receber ' + fmt(showBal),
            p.disputed || p.pendingAssignment,
          ],
          [
            'Pago registrado',
            account.paid,
            account.awaitingNineCheck > 0n
              ? (account.ownSettled > 0n ? '+ ' + fmt(account.ownSettled) + ' Fee próprio · ' : '') +
                '+ ' +
                fmt(account.awaitingNineCheck) +
                ' informado (a conferir pela Nine)'
              : account.ownSettled > 0n
                ? 'Saídas externas · + ' + fmt(account.ownSettled) + ' Fee próprio acertado'
                : 'Pagamentos externos',
          ],
          [
            'Falta pagar',
            account.due,
            account.teamFeeNotLocated > 0n && account.due === 0n
              ? 'Taxa informada (' + fmt(account.teamFeeNotLocated) + ') · não localizada pela Nine (conferir / complementar)'
              : account.awaitingNineCheck > 0n && account.due === 0n
                ? 'Taxa informada (' + fmt(account.awaitingNineCheck) + ') · aguarda conferência da Nine'
                : account.awaitingNineCheck > 0n && account.due != null && account.due > 0n
                  ? 'Saldo a pagar · + ' + fmt(account.awaitingNineCheck) + ' informado à Nine'
                  : p.agreementIssues.length
                    ? 'Condições a conferir'
                    : 'Condições acordadas',
          ],
        ]) + composition(p) +
        (editable && p.deal.shows.length > 1 && p.gross == null
          ? '<div class="panel pad" style="margin-bottom:14px"><div class="row"><div><b>Pacote com valor global</b><br><small>Defina uma única vez o valor de cada Show para liberar recebimentos e apuração individual.</small></div>' +
            modal('prices', 'Definir valores dos Shows', id, '', 'p03-dialog', 'primary small') +
            '</div></div>'
          : '') +
        (editable && p.gross != null && p.base == null
          ? '<div class="panel pad r-comp-prompt" data-composition-prompt style="margin-bottom:14px"><div class="row"><div><b>' +
            fmt(p.gross) +
            ' é tudo cachê?</b><br><small>Confirme para calcular Fee, comissão e carreira, ou informe cachê e logística separadamente.</small></div><div class="actions">' +
            action('p03-all-fee', 'Sim, tudo é cachê', 'data-id="' + esc(id) + '"', 'primary small') +
            modal('terms', 'Informar cachê e logística', id, '', 'p03-dialog', 'small') +
            '</div></div></div>'
          : '')) +
    (isExternal && !p.rows.length && !p.costs.length
      ? '<details class="note"><summary>Entrada comprovada ou obrigação específica</summary>' +
        tabs +
        (ui.financeTab === 'payments' ? payments(state, p, editable, viewTeamId) : receipts(state, p, editable, viewTeamId)) +
        '</details>'
      : tabs + (ui.financeTab === 'payments' ? payments(state, p, editable, viewTeamId) : receipts(state, p, editable, viewTeamId))) +
    (!isExternal
      ? '<div class="panel closing" style="margin-top:16px"><div class="r52-closing-body"><h2>' +
        (frozen ? 'Fechamento concluído' : activeReview ? 'Revisão financeira em aberto · v' + activeReview.version : canClose ? 'Pronto para concluir' : 'Fechamento do Show') +
        '</h2>' +
        (activeReview
          ? '<p class="note warnnote" data-closing-review-notice>' +
            esc(activeReview.reason || 'Alteração material após fechamento anterior. Regularize os fatos para emitir nova versão preservando os PDFs anteriores.') +
            '</p>'
          : '') +
        (frozen
          ? '<p class="muted">Demonstrativo disponível para consulta.</p>' +
            (!isNineContext && fee.applicable && fee.debtorTeamId === viewTeamId && fee.notLocatedPending > 0n
              ? '<p class="note warnnote" data-team-fee-not-located-notice>Fechamento v' +
                closures.at(-1).version +
                ' preservado · A Nine marcou o pagamento da Taxa Nine Shows como <strong>não localizado</strong>' +
                (fee.notLocatedEntries[0]?.notLocatedNote ? ' (' + esc(fee.notLocatedEntries[0].notLocatedNote) + ')' : '') +
                '. Confira os dados ou complemente o comprovante sem reabrir o fechamento. ' +
                modal('team-fee-complement', 'Responder / complementar', id, fee.notLocatedEntries[0]?.id || '', 'p03-dialog', 'small') +
                '</p>'
              : '')
          : canClose
            ? '<p class="muted">Recebimentos, pagamentos e repasses conferidos para emissão do demonstrativo.</p>'
            : (groupedIssues.length
                ? '<ul class="r52-closing-issues">' + groupedIssues.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>'
                : '<p class="muted">Confira os pagamentos e recebimentos.</p>') +
              (closingActions.length ? '<div class="r52-closing-actions">' + closingActions.join('') + '</div>' : '')) +
        (teamPos?.isMixed && teamPos.pendingOutbound > 0n
          ? '<p class="note warnnote" data-deal-outbound-notice style="margin-top:10px">Pendência do acordo: ainda há <strong>' +
            fmt(teamPos.pendingOutbound) +
            '</strong> de terceiros no caixa Nine a repassar para ' +
            esc(teamPos.externalTeamLabel) +
            '. ' +
            modal('team-transfer', 'Registrar saída realizada', id, 'internal_to_external', 'p03-dialog', 'small') +
            '</p>'
          : '') +
        '</div><div class="r52-closing-cta">' +
        (frozen && closures.length
          ? action(
              'p03-pdf',
              'Ver demonstrativo PDF',
              'data-id="' + esc(id) + '" data-item="' + closures.at(-1).version + '"',
              'dark',
            )
          : canClose
            ? modal('close', 'Concluir fechamento', id, '', 'p03-dialog', 'primary')
            : '<button disabled>Concluir fechamento</button>') +
        '</div></div>'
      : '') +
    '<details class="note"><summary>Condições, pendências e histórico</summary><ul>' +
    issues.map((t) => '<li>' + esc(t) + '</li>').join('') +
    '</ul><div class="actions">' +
    controls +
    (frozen ? modal('review', 'Abrir revisão', id) : '') +
    closures
      .map((s) =>
        action('p03-pdf', 'PDF v' + s.version, 'data-id="' + esc(id) + '" data-item="' + s.version + '"'),
      )
      .join('') +
    '</div></details>' +
    legacyPanel(state, show, productionRecord(state, id))
  );
}
