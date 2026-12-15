import {
  ARTISTS,
  DEMO_DAY,
  addDays,
  addUnavailability,
  allShows,
  canManageAgreement,
  canManageUnavailability,
  effectiveDate,
  findShow,
  formatDate,
  isDate,
  money,
  removeUnavailability,
  status,
} from './domain.mjs';
import { minimumComparison } from './artist-profile.mjs';
import { actorTeamId, closed, individual } from './economics.mjs';
import {
  deliveryForTeam,
  financeList,
  productionList,
  productionRecord,
} from './production.mjs';
import { accountReceipts, suggestSignalInstallment } from './receipts.mjs';
import { dealTeamPosition, financialContextMetrics } from './settlement.mjs';
import { listTeamFees, teamFeeSummary } from './team-fees.mjs';
import { canAccessReports } from './reports.mjs';
import {
  NINE_TEAM_ID,
  ROLE_LABELS,
  activeLoginAccounts,
  actorArtistAuthorized,
  canAccessCommercialArea,
  canAccessFinanceArea,
  canAccessProductionArea,
  canAccessTeam,
  canEditShowOperational,
  canGrantAccess,
  canManagePeople,
  canManageTeam,
  canOpenArtistProfile,
  canOpenShowFinance,
  canOpenShowProduction,
  canReadCommercial,
  canSeePerson,
  canSeeShow,
  canSellInContext,
  createTeam,
  editPersonIdentity,
  editShowOperational,
  findPerson,
  initialsOf,
  linkablePeopleForTeam,
  peopleOf,
  registerOrLinkPerson,
  resolveActor,
  showBelongsToExternalTeam,
  showClosuresForTeam,
  showFinanceTeamId,
  showProductionTeamId,
  showReviewForTeam,
  teamById,
  teamName,
  teamsOf,
  transferArtistTeam,
  updatePersonAccess,
  updatePersonArtists,
  updateTeam,
} from './teams.mjs';
import { esc, localTime } from './views.mjs';
import { openOverlay } from './overlays.mjs';

const SVG_PATHS = {
  home: 'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',
  calendar: 'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4',
  users: 'M16 21v-3a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v3 M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-3a4 4 0 0 0-4-4 M16 2a4 4 0 0 1 0 8',
  wallet: 'M4 5h16v15H4z M4 9h16 M15 13h6v4h-6z',
  brief: 'M3 7h18v14H3z M8 7V3h8v4 M3 12h18',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',
  arrow: 'm9 18 6-6-6-6',
  check: 'm5 12 4 4L19 6',
  shield: 'M12 3 21 7v5c0 5-5 8-9 10-4-2-9-5-9-10V7z M8 12l3 3 5-5',
  building: 'M3 21V7h8v14 M11 21V3h10v18 M7 10v2 M7 15v2 M15 7v2 M17 12v2 M17 17v2',
  doc: 'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h8',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7 M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  plus: 'M12 5v14M5 12h14',
  chart: 'M4 19h16 M7 15v-5 M12 15V7 M17 15v-3',
};

export const uxIco = (name, size = 18) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  (SVG_PATHS[name] || SVG_PATHS.arrow) +
  '"/></svg>';

const pill = (text, kind = '') => '<span class="pill' + (kind ? ' ' + kind : '') + '">' + esc(text) + '</span>';
const av = (name) => '<span class="avatar" aria-hidden="true">' + esc(initialsOf(name)) + '</span>';
const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');

const MONTHS_SHORT = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
function dateParts(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return { day: '—', month: 'DATA' };
  const [, m, d] = iso.split('-');
  return { day: String(Number(d)), month: MONTHS_SHORT[Number(m) - 1] || 'MÊS' };
}

function showStatusPill(show, viewTeamId) {
  if (show.phase === 'canceled') return pill('Cancelado', '');
  if (closed(show, viewTeamId)) return pill('Fechado', 'ok');
  if (show.confirmedWith) return pill('Confirmado', 'ok');
  return pill('Em negociação', 'warn');
}

function linkStatus(link) {
  if (link.active && link.roles?.length) return 'Acesso ativo';
  if (link.roles?.length) return 'Acesso revogado';
  return 'Sem login';
}

// =========================================================================
// DERIVED LOCAL NOTIFICATIONS (D09 / T04: read !== resolved, zero fake tasks)
// =========================================================================

export function readNoticeKey(actor, noticeId) {
  const ctx = typeof actor === 'object' && actor?.ctx ? actor.ctx : NINE_TEAM_ID;
  const id = typeof actor === 'object' ? (actor.role || actor.id || '') : String(actor || '');
  return id + ':' + ctx + ':' + noticeId;
}

const RELEVANT_CHANGE_LABELS = new Set([
  'Horário e data ajustados',
  'Local e contato do Show ajustados',
  'Apresentação reagendada',
  'Apresentação adiada',
  'Condições do Show ajustadas',
  'Alteração operacional',
]);

const NOTICE_PRIORITY = { urgent: 3, action: 2, info: 1 };

export function deriveNotifications(state, actor) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active) return [];
  const viewTeamId = actorTeamId(state, actor);
  const viewTeamLabel = teamName(state, viewTeamId);
  const byKey = new Map();
  const seenDeals = new Set();
  const dueHorizon = addDays(DEMO_DAY, 7);

  const pushNotice = (notice) => {
    const key = notice.dedupeKey || notice.id;
    const normalized = {
      sector: 'comercial',
      urgency: notice.kind === 'task' && !notice.done ? 'action' : 'info',
      contextLabel: viewTeamLabel,
      ...notice,
    };
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, normalized);
      return;
    }
    const prevRank = (NOTICE_PRIORITY[prev.urgency] || 0) * 10 + (prev.kind === 'task' && !prev.done ? 2 : 0);
    const nextRank = (NOTICE_PRIORITY[normalized.urgency] || 0) * 10 + (normalized.kind === 'task' && !normalized.done ? 2 : 0);
    if (nextRank > prevRank) byKey.set(key, normalized);
  };

  for (const deal of state.deals ?? []) {
    const dealVisibleShows = deal.shows.filter((s) => canSeeShow(state, actor, s, deal));
    if (!dealVisibleShows.length) continue;

    // 1. Negociações ativas ainda não confirmadas (tarefa acionável apenas quando o ator pode gerir o acordo; informativo para leitura externa)
    const canReadComm = canReadCommercial(state, actor, deal);
    const canManageDeal = canManageAgreement(actor, deal, state);
    if (canReadComm) {
      for (const s of dealVisibleShows) {
        if (s.phase === 'active' && !s.confirmedWith) {
          pushNotice({
            id: 'comm-confirm:' + s.id,
            dedupeKey: 'comm-confirm:' + s.id,
            showId: s.id,
            sector: 'comercial',
            urgency: canManageDeal ? 'action' : 'info',
            kind: canManageDeal ? 'task' : 'info',
            done: false,
            icon: 'brief',
            title: 'Negociação aguardando confirmação',
            body: canManageDeal
              ? s.title + ' · ' + s.artist + ' precisa de sinal ou contrato assinado.'
              : s.title + ' · ' + s.artist + ' em negociação comercial.',
            actionLabel: canManageDeal ? 'Confirmar no Comercial' : 'Ver no Comercial',
            hash: '#show/' + s.id,
          });
        }
      }
    }

    // 2. Sinais informados (pendentes, não localizados e conferidos), vencimentos conhecidos e repasses entre equipes
    if (!seenDeals.has(deal.id)) {
      seenDeals.add(deal.id);
      const firstVisible = dealVisibleShows[0];
      const firstFin = dealVisibleShows.find((s) => canOpenShowFinance(state, actor, s));
      const isResponsibleSeller = canManageDeal && (ctx.isSeller || ctx.isNineAdmin);
      const visibleIds = new Set(dealVisibleShows.map((s) => s.id));
      const isMixedExt = ctx.isExternalCtx && dealVisibleShows.length < deal.shows.length;

      if (firstFin || isResponsibleSeller) {
        const refShow = firstFin || firstVisible;
        const acc = accountReceipts(deal, refShow, state);
        for (const sig of acc.signals) {
          if (isMixedExt && sig.evidence.scope?.length && !sig.evidence.scope.some((id) => visibleIds.has(id))) continue;
          if (sig.status === 'missing') {
            // NT05(1): Sinal não localizado alerta vendedor responsável (ficha) e/ou Financeiro autorizado (deduplicado!)
            const preferFin = Boolean(firstFin && (ctx.isFinance || ctx.isNineAdmin || ctx.isManager));
            pushNotice({
              id: 'signal-missing:' + sig.evidence.id,
              dedupeKey: 'signal-missing:' + sig.evidence.id,
              showId: refShow.id,
              sector: preferFin ? 'financeiro' : 'comercial',
              urgency: 'urgent',
              kind: 'task',
              done: false,
              icon: 'wallet',
              title: 'Sinal não localizado no extrato',
              body: refShow.title + ' · divergência no sinal informado de ' + money(sig.evidence.amount) + '. Regularizar comprovante ou conferência.',
              actionLabel: preferFin ? 'Conferir sinal' : 'Regularizar sinal',
              hash: preferFin ? '#financeiro/' + firstFin.id : '#show/' + firstVisible.id,
            });
          } else if (firstFin && sig.status === 'pending' && !sig.incoherent) {
            pushNotice({
              id: 'fin-signal:' + sig.evidence.id,
              dedupeKey: 'fin-signal:' + sig.evidence.id,
              showId: firstFin.id,
              sector: 'financeiro',
              urgency: 'action',
              kind: 'task',
              done: false,
              icon: 'wallet',
              title: 'Sinal informado pelo Comercial',
              body: firstFin.title + ' · conferir recebimento de ' + money(sig.evidence.amount) + '.',
              actionLabel: 'Conferir sinal',
              hash: '#financeiro/' + firstFin.id,
            });
          } else if (firstFin && sig.confirmed) {
            pushNotice({
              id: 'fin-signal-ok:' + sig.evidence.id,
              dedupeKey: 'fin-signal-ok:' + sig.evidence.id,
              showId: firstFin.id,
              sector: 'financeiro',
              urgency: 'info',
              kind: 'info',
              done: true,
              icon: 'check',
              title: 'Sinal conferido no Financeiro',
              body: firstFin.title + ' · ' + money(sig.evidence.amount) + ' confirmado.',
              hash: '#financeiro/' + firstFin.id,
            });
          }
        }

        // NT02/NT04/NT05(7) & ADV12: Parcelas derivadas canonicamente por ID em acc.installments (nunca soma acumulada que oculte 1ª parcela vencida quando 2ª futura é paga!)
        const activeConfirmedShows = dealVisibleShows.filter((s) => s.confirmedWith && s.phase === 'active');
        if (activeConfirmedShows.length && !isMixedExt && (acc.installments ?? []).length) {
          const dealFullyPaid = acc.remaining != null && BigInt(acc.remaining) <= 0n;
          if (!dealFullyPaid) {
            const pendingSignalByInst = new Map();
            for (const sig of acc.signals ?? []) {
              if (sig.status !== 'pending' || sig.incoherent) continue;
              const sigAmt = BigInt(sig.evidence?.amount ?? 0);
              if (sigAmt <= 0n) continue;
              const linkedInstId = sig.evidence?.installmentId || suggestSignalInstallment(deal, acc, sig.evidence || {});
              if (linkedInstId) {
                pendingSignalByInst.set(linkedInstId, (pendingSignalByInst.get(linkedInstId) ?? 0n) + sigAmt);
              }
            }

            for (const inst of acc.installments ?? []) {
              const amt = inst?.amount != null ? BigInt(inst.amount) : 0n;
              if (amt <= 0n || !isDate(inst.date)) continue;
              const rem = inst.remaining != null ? BigInt(inst.remaining) : 0n;
              const queuedForThisInst = pendingSignalByInst.get(inst.id) ?? 0n;
              const effectiveUnpaid = rem - queuedForThisInst;
              if (effectiveUnpaid <= 0n) continue;
              if (inst.date > dueHorizon) continue;
              const overdue = inst.date < DEMO_DAY;
              const unpaidHere =
                acc.remaining != null && effectiveUnpaid > BigInt(acc.remaining)
                  ? BigInt(acc.remaining)
                  : effectiveUnpaid;
              const targetHash = firstFin ? '#financeiro/' + firstFin.id : '#show/' + activeConfirmedShows[0].id;
              pushNotice({
                id: 'inst-due:' + deal.id + ':' + (inst.id || inst.date),
                dedupeKey: 'inst-due:' + deal.id + ':' + (inst.id || inst.date),
                showId: activeConfirmedShows[0].id,
                sector: firstFin ? 'financeiro' : 'comercial',
                urgency: overdue ? 'urgent' : 'action',
                kind: 'task',
                done: false,
                icon: 'wallet',
                title: overdue ? 'Parcela vencida sem recebimento confirmado' : 'Parcela próxima do vencimento',
                body:
                  activeConfirmedShows[0].title +
                  ' · vencimento ' +
                  formatDate(inst.date) +
                  ' · saldo previsto ' +
                  money(unpaidHere) +
                  '.',
                actionLabel: firstFin ? 'Abrir recebimentos' : 'Abrir negociação',
                hash: targetHash,
              });
            }
          }
        }
      }

      if (firstFin) {
        // 3. Repasses entre equipes pendentes para o contexto atual
        const tp = dealTeamPosition(state, deal);
        if (tp.isMixed || tp.hasMultiTeam) {
          for (const obl of tp.obligations) {
            if (obl.pending <= 0n) continue;
            const relevant =
              viewTeamId === NINE_TEAM_ID
                ? obl.fromTeamId === NINE_TEAM_ID || obl.toTeamId === NINE_TEAM_ID
                : obl.fromTeamId === viewTeamId || obl.toTeamId === viewTeamId;
            if (!relevant) continue;
            pushNotice({
              id: 'fin-transfer:' + deal.id + ':' + obl.key,
              dedupeKey: 'fin-transfer:' + deal.id + ':' + obl.key,
              showId: firstFin.id,
              sector: 'financeiro',
              urgency: 'action',
              kind: 'task',
              done: false,
              icon: 'wallet',
              title:
                obl.toTeamId === viewTeamId
                  ? 'Repasse a receber de ' + obl.fromTeamName
                  : 'Repasse a realizar para ' + obl.toTeamName,
              body: firstFin.title + ' · saldo pendente de ' + money(obl.pending) + '.',
              actionLabel: 'Abrir repasses',
              hash: '#financeiro/' + firstFin.id,
            });
          }
        }
      }
    }

    const changes = dealVisibleShows
      .filter(show => show.commercialFinanceNotices?.[viewTeamId] &&
        !closed(show, viewTeamId) && !showReviewForTeam(show, viewTeamId) && canOpenShowFinance(state, actor, show))
      .map(show => ({ show, change: show.commercialFinanceNotices[viewTeamId] }))
      .sort((a, b) => b.change.at.localeCompare(a.change.at));
    const latest = changes[0];
    if (latest) {
      const { show, change } = latest;
      pushNotice({
        id: 'fin-commercial:' + viewTeamId + ':' + change.id,
        dedupeKey: 'fin-commercial:' + viewTeamId + ':' + deal.id,
        showId: show.id,
        sector: 'financeiro',
        kind: 'info',
        icon: 'wallet',
        title: 'Acordo alterado com impacto financeiro',
        body: show.title + ' · confira os efeitos da alteração nos registros existentes.',
        actionLabel: 'Abrir Financeiro',
        hash: '#financeiro/' + show.id,
      });
    }

    // 4. Produção em aberto (prestação não entregue no contexto do ator)
    for (const s of dealVisibleShows) {
      if (s.confirmedWith && s.phase === 'active' && canOpenShowProduction(state, actor, s) && !ctx.isArtist) {
        const rec = productionRecord(state, s.id);
        const deliv = deliveryForTeam(rec, viewTeamId);
        if (!deliv) {
          pushNotice({
            id: 'prod-open:' + viewTeamId + ':' + s.id,
            dedupeKey: 'prod-open:' + viewTeamId + ':' + s.id,
            showId: s.id,
            sector: 'producao',
            urgency: 'action',
            kind: 'task',
            done: false,
            icon: 'users',
            title: 'Produção em organização',
            body: s.title + ' · ' + s.artist + ' · equipe e custos aguardando entrega.',
            actionLabel: 'Abrir Produção',
            hash: '#producao/' + s.id,
          });
        } else {
          pushNotice({
            id: 'prod-delivered:' + viewTeamId + ':' + s.id,
            dedupeKey: 'prod-delivered:' + viewTeamId + ':' + s.id,
            showId: s.id,
            sector: 'producao',
            urgency: 'info',
            kind: 'info',
            done: true,
            icon: 'check',
            title: 'Prestação de produção entregue',
            body: s.title + ' · ' + s.artist + ' entregue ao Financeiro.',
            hash: canOpenShowFinance(state, actor, s) ? '#financeiro/' + s.id : '#producao/' + s.id,
          });
        }
      }

      // 5. Taxa Nine Shows (somente quando aplicável — isentos NUNCA geram aviso!)
      if (s.confirmedWith && s.phase !== 'canceled') {
        const fee = teamFeeSummary(state, deal, s);
        if (fee.applicable) {
          const notLocEntry = fee.notLocatedEntries?.[0] ?? null;
          if (viewTeamId === NINE_TEAM_ID && (ctx.isNineAdmin || ctx.isFinance) && fee.notLocatedPending > 0n) {
            pushNotice({
              id: 'fee-not-located-nine:' + s.id,
              dedupeKey: 'fee-not-located-nine:' + s.id,
              showId: s.id,
              sector: 'financeiro',
              urgency: 'urgent',
              kind: 'task',
              done: false,
              icon: 'wallet',
              title: notLocEntry?.teamComplementPending
                ? 'Taxa Nine Shows complementada pela equipe'
                : 'Taxa Nine Shows não localizada em conferência',
              body:
                fee.debtorTeamName +
                ' · ' +
                money(fee.notLocatedPending) +
                ' em ' +
                s.title +
                (notLocEntry?.teamComplementPending ? ' · novos dados enviados para conferência.' : '.'),
              actionLabel: 'Conferir taxa',
              hash: '#financeiro/taxas',
            });
          } else if (viewTeamId === NINE_TEAM_ID && (ctx.isNineAdmin || ctx.isFinance) && fee.declaredPending > 0n) {
            pushNotice({
              id: 'fee-confirm:' + s.id,
              dedupeKey: 'fee-confirm:' + s.id,
              showId: s.id,
              sector: 'financeiro',
              urgency: 'action',
              kind: 'task',
              done: false,
              icon: 'wallet',
              title: 'Taxa Nine Shows informada para conferência',
              body: fee.debtorTeamName + ' informou ' + money(fee.declaredPending) + ' em ' + s.title + '.',
              actionLabel: 'Conferir taxa',
              hash: '#financeiro/taxas',
            });
          } else if (
            viewTeamId !== NINE_TEAM_ID &&
            fee.debtorTeamId === viewTeamId &&
            canOpenShowFinance(state, actor, s) &&
            fee.notLocatedPending > 0n
          ) {
            pushNotice({
              id: 'fee-not-located-ext:' + s.id,
              dedupeKey: 'fee-not-located-ext:' + s.id,
              showId: s.id,
              sector: 'financeiro',
              urgency: 'urgent',
              kind: 'task',
              done: false,
              icon: 'wallet',
              title: 'Pagamento da Taxa Nine Shows não localizado pela Nine',
              body:
                s.title +
                ' · ' +
                money(fee.notLocatedPending) +
                (notLocEntry?.notLocatedNote ? ' · ' + notLocEntry.notLocatedNote : ' · confira dados ou anexe comprovante.'),
              actionLabel: 'Conferir pagamento',
              hash: '#financeiro/' + s.id,
            });
          } else if (
            viewTeamId !== NINE_TEAM_ID &&
            fee.debtorTeamId === viewTeamId &&
            canOpenShowFinance(state, actor, s) &&
            (fee.declaredExcess > 0n || fee.confirmedExcess > 0n)
          ) {
            pushNotice({
              id: 'fee-excess-ext:' + s.id,
              dedupeKey: 'fee-excess-ext:' + s.id,
              showId: s.id,
              sector: 'financeiro',
              urgency: 'action',
              kind: 'task',
              done: false,
              icon: 'wallet',
              title: 'Excedente na Taxa Nine Shows a conferir',
              body:
                s.title +
                ' · diferença de ' +
                money(fee.confirmedExcess > 0n ? fee.confirmedExcess : fee.declaredExcess) +
                ' acima da taxa devida.',
              actionLabel: 'Abrir Financeiro',
              hash: '#financeiro/' + s.id,
            });
          } else if (
            viewTeamId !== NINE_TEAM_ID &&
            fee.debtorTeamId === viewTeamId &&
            canOpenShowFinance(state, actor, s) &&
            (fee.balance == null || fee.balance > 0n) &&
            fee.declaredPending === 0n
          ) {
            pushNotice({
              id: 'fee-due:' + s.id,
              dedupeKey: 'fee-due:' + s.id,
              showId: s.id,
              sector: 'financeiro',
              urgency: 'action',
              kind: 'task',
              done: false,
              icon: 'wallet',
              title: 'Taxa Nine Shows em aberto',
              body: s.title + ' · ' + fee.ruleLabel + (fee.due != null ? ' (' + money(fee.due) + ')' : '') + '.',
              actionLabel: 'Abrir Financeiro',
              hash: '#financeiro/' + s.id,
            });
          }
        }
      }

      // 6. Revisão financeira aberta pós-fechamento (D05 / S34 / C18)
      if (s.confirmedWith && canOpenShowFinance(state, actor, s)) {
        const rev = showReviewForTeam(s, viewTeamId);
        if (rev) {
          pushNotice({
            id: 'fin-review:' + viewTeamId + ':' + s.id,
            dedupeKey: 'fin-review:' + viewTeamId + ':' + s.id,
            showId: s.id,
            sector: 'financeiro',
            urgency: 'urgent',
            kind: 'task',
            done: false,
            icon: 'wallet',
            title: 'Revisão pós-fechamento em aberto',
            body: s.title + ' · ' + s.artist + ' · alteração após fechamento aguarda nova versão.',
            actionLabel: 'Concluir revisão',
            hash: '#financeiro/' + s.id,
          });
        }
      }

      // 7. Cachê abaixo do mínimo de referência sem ciência ADMIN Nine (D01-VALOR-MINIMO-ARTISTA / S92)
      if (ctx.isNineAdmin && !ctx.isExternalCtx && s.confirmedWith && s.phase === 'active') {
        const minCmp = minimumComparison(state, s);
        const alreadySeen = Boolean(
          minCmp?.below && s.minimumSeen?.base === minCmp.base && s.minimumSeen?.minimum === minCmp.minimum,
        );
        if (minCmp?.below && !alreadySeen) {
          pushNotice({
            id: 'min-cache:' + s.id,
            dedupeKey: 'min-cache:' + s.id,
            showId: s.id,
            sector: 'artistas',
            urgency: 'action',
            kind: 'task',
            done: false,
            icon: 'brief',
            title: 'Cachê abaixo do mínimo de referência',
            body:
              s.title +
              ' · ' +
              s.artist +
              ' · cachê ' +
              money(minCmp.base) +
              ' abaixo da referência (' +
              money(minCmp.minimum) +
              ').',
            actionLabel: 'Registrar ciência',
            hash: '#financeiro/' + s.id,
          });
        }
      }

      // 8. Cancelamento de Show confirmado (NT02 / NT05 — para papéis pertinentes no escopo autorizado)
      if (s.confirmedWith && s.phase === 'canceled') {
        const targetHash = ctx.isArtist
          ? '#meus-shows'
          : canOpenShowFinance(state, actor, s)
            ? '#financeiro/' + s.id
            : canOpenShowProduction(state, actor, s)
              ? '#producao/' + s.id
              : '#show/' + s.id;
        pushNotice({
          id: 'show-canceled:' + s.id,
          dedupeKey: 'show-canceled:' + s.id,
          showId: s.id,
          sector: ctx.isArtist ? 'artistas' : canOpenShowFinance(state, actor, s) ? 'financeiro' : 'comercial',
          urgency: 'info',
          kind: 'info',
          done: true,
          icon: 'brief',
          title: 'Show confirmado cancelado',
          body: s.title + ' · ' + s.artist + (s.date ? ' (' + formatDate(s.date) + ')' : '') + ' foi cancelado.',
          hash: targetHash,
        });
      }

      // 9. Alteração operacional relevante em Show confirmado (data/horário/local/condições — NT02/NT05(3))
      if (s.confirmedWith && s.phase !== 'canceled' && (s.history ?? []).length) {
        const latestRelevant = [...s.history].reverse().find((h) => RELEVANT_CHANGE_LABELS.has(h.label));
        if (latestRelevant) {
          const histIdx = s.history.indexOf(latestRelevant);
          const targetHash = ctx.isArtist
            ? '#meus-shows'
            : canOpenShowProduction(state, actor, s) && ctx.isProducer && !ctx.isSeller && !ctx.isNineAdmin
              ? '#producao/' + s.id
              : canReadComm
                ? '#show/' + s.id
                : canOpenShowProduction(state, actor, s)
                  ? '#producao/' + s.id
                  : '#agenda';
          pushNotice({
            id: 'show-change:' + s.id + ':' + histIdx,
            dedupeKey: 'show-change:' + s.id + ':' + histIdx,
            showId: s.id,
            sector: ctx.isArtist ? 'artistas' : ctx.isProducer && !ctx.isSeller ? 'producao' : 'comercial',
            urgency: 'info',
            kind: 'info',
            done: false,
            icon: 'brief',
            title: latestRelevant.label + ' · ' + s.artist,
            body: s.title + (latestRelevant.detail ? ' · ' + latestRelevant.detail : '.'),
            hash: targetHash,
          });
        }
      }

      // 10. Demonstrativo disponível para Artista
      if (ctx.isArtist && s.artist === ctx.artistName) {
        const closures = showClosuresForTeam(s, viewTeamId);
        if (closures.length) {
          pushNotice({
            id: 'artist-stmt:' + s.id + ':v' + closures.at(-1).version,
            dedupeKey: 'artist-stmt:' + s.id + ':v' + closures.at(-1).version,
            showId: s.id,
            sector: 'artistas',
            urgency: 'info',
            kind: 'info',
            done: true,
            icon: 'doc',
            title: 'Demonstrativo disponível',
            body: s.title + ' · fechamento v' + closures.at(-1).version + ' disponível para consulta.',
            hash: '#meus-shows',
          });
        }
      }
    }
  }

  return [...byKey.values()];
}

export function unreadNoticeCount(state, actor, ui) {
  const readMap = ui.readNotices || {};
  return deriveNotifications(state, actor).filter((n) => !readMap[readNoticeKey(actor, n.id)]).length;
}

// =========================================================================
// LOGIN SIMULADO (#login)
// =========================================================================

export function loginView(state, ui) {
  const accounts = activeLoginAccounts(state);
  const chosen = accounts.find((p) => p.id === (ui.loginChoice || ui.role)) || accounts[0];
  const sampleShow = allShows(state).find((s) => s.confirmedWith) || allShows(state)[0];
  const sampleDate = dateParts(sampleShow?.date);
  return (
    '<div class="ux3-login">' +
    '<section class="ux3-login-art">' +
    '<div class="ux3-logo">nine<b>.</b><small>SHOWS</small></div>' +
    '<div>' +
    '<div class="eyebrow">A operação, em sintonia.</div>' +
    '<h1>O show começa antes do palco.</h1>' +
    '<p>Comercial, produção e financeiro conectados. Cada equipe no seu ritmo, com a mesma visão de trabalho.</p>' +
    '</div>' +
    '<div class="ux3-preview">' +
    '<div class="eyebrow">Uma visão do seu dia</div>' +
    (sampleShow
      ? '<div class="ux3-preview-row"><div class="ux3-datebox"><b>' +
        esc(sampleDate.day) +
        '</b><small>' +
        esc(sampleDate.month) +
        '</small></div><div style="flex:1"><b>' +
        esc(sampleShow.title) +
        '</b><small>' +
        esc(sampleShow.artist + (sampleShow.city ? ' · ' + sampleShow.city : '')) +
        '</small></div>' +
        uxIco('check') +
        '</div>'
      : '') +
    '<div class="ux3-preview-row">' +
    uxIco('users') +
    '<div style="flex:1"><b>Equipe e produção</b><small>Organize os próximos compromissos</small></div>' +
    uxIco('arrow') +
    '</div></div>' +
    '<div class="ux3-login-foot">Nine Shows 2.0 · Protótipo integrado UX-03B</div>' +
    '</section>' +
    '<section class="ux3-login-main" aria-label="Acesso à demonstração">' +
    '<div class="ux3-login-form">' +
    '<div class="eyebrow">Bem-vindo à Nine</div>' +
    '<h2 class="ux3-login-title">Entre no seu ambiente.</h2>' +
    '<p class="subtitle">Uma conta, os artistas e equipes que você acompanha.</p>' +
    '<div class="ux3-login-card">' +
    '<h3>Entrar</h3>' +
    '<p class="muted" style="margin-top:4px">Acesso de demonstração · nenhuma credencial real</p>' +
    '<label for="login-account">Experimentar como</label>' +
    '<select id="login-account" data-action-change="login-choice">' +
    accounts
      .map((p) => {
        const activeLinks = p.links.filter((l) => l.active && l.roles?.length);
        const roleSummary = activeLinks
          .map((l) => l.roles.map((r) => ROLE_LABELS[r] || r).join(' + ') + (activeLinks.length > 1 ? ' (' + teamName(state, l.org) + ')' : ''))
          .join(' / ');
        return (
          '<option value="' +
          esc(p.id) +
          '"' +
          (chosen && p.id === chosen.id ? ' selected' : '') +
          '>' +
          esc(p.name + ' · ' + roleSummary) +
          '</option>'
        );
      })
      .join('') +
    '</select>' +
    '<label for="demoEmail">E-mail de demonstração</label>' +
    '<input id="demoEmail" value="' +
    esc((chosen?.id || 'demo') + '@exemplo.invalid') +
    '" readonly>' +
    '<label for="demoPass">Senha de demonstração</label>' +
    '<div class="ux3-password">' +
    '<input id="demoPass" type="password" value="ensaio03b" readonly>' +
    '<button type="button" class="button secondary small" data-action="ux3-toggle-pass" aria-label="Mostrar ou ocultar senha de demonstração">' +
    uxIco('eye') +
    '</button></div>' +
    '<button type="button" class="ux3-login-submit" data-action="ux3-enter" data-id="' +
    esc(chosen?.id || '') +
    '">Entrar na demonstração ' +
    uxIco('arrow') +
    '</button>' +
    '<button type="button" class="ux3-linkbtn" data-action="ux3-dialog" data-kind="recovery">Esqueci minha senha</button>' +
    '</div>' +
    '<p class="muted" style="margin-top:16px">Ambiente demonstrativo local. Nenhum login, convite, e-mail ou pagamento real será enviado.</p>' +
    '</div></section></div>'
  );
}

// =========================================================================
// PÁGINA INICIAL ADAPTADA À FUNÇÃO (#inicio)
// =========================================================================

export function homeView(state, ui, actor) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active) {
    return (
      '<div class="panel pad"><h1>Acesso encerrado ou inativo</h1>' +
      '<p class="subtitle">Este cadastro não possui vínculo ativo no momento. Entre novamente com uma conta ativa.</p>' +
      '<p style="margin-top:14px"><a class="button primary" href="#login">Voltar ao login</a></p></div>'
    );
  }
  const viewTeamId = actorTeamId(state, actor);
  const firstName = ctx.name.split(/\s+/)[0] || ctx.name;
  const notices = deriveNotifications(state, actor);
  const pendingTasks = notices.filter((n) => n.kind === 'task' && !n.done);
  const infoNotices = notices.filter((n) => n.kind === 'info');
  const readMap = ui.readNotices || {};
  const unread = notices.filter((n) => !readMap[readNoticeKey(actor, n.id)]).length;

  const shows = allShows(state).filter((s) => canSeeShow(state, actor, s));
  const confirmed = shows
    .filter((s) => s.confirmedWith && s.phase !== 'canceled')
    .sort((a, b) => (effectiveDate(a) || '9999').localeCompare(effectiveDate(b) || '9999'));
  const openShows = shows.filter((s) => s.phase !== 'canceled' && !closed(s, viewTeamId));
  const canCreate = canSellInContext(state, actor);

  let subtitleLead = 'Seu dia de trabalho.';
  if (ctx.isNineAdmin) subtitleLead = 'Sua operação, em dia.';
  else if (ctx.isManager) subtitleLead = 'Sua equipe, em sintonia.';
  else if (ctx.isArtist) subtitleLead = 'Sua agenda, em dia.';

  let metrics;
  if (ctx.isNineAdmin || ctx.isManager) {
    metrics = [
      ['Próximos Shows', confirmed.length, 'Confirmados no seu contexto'],
      ['Em acompanhamento', openShows.length, 'Apresentações autorizadas'],
      ['Pendências', pendingTasks.length, 'Ações que precisam de atenção'],
    ];
  } else if (ctx.isSeller && !ctx.isExternalCtx) {
    const myDeals = (state.deals ?? []).filter((d) => canReadCommercial(state, actor, d));
    const myShows = myDeals.flatMap((d) => d.shows);
    metrics = [
      ['Negociações', myShows.filter((s) => s.phase === 'active' && !s.confirmedWith).length, 'Na sua carteira'],
      ['Shows confirmados', myShows.filter((s) => s.confirmedWith && s.phase !== 'canceled').length, 'Das suas vendas'],
      ['Pendências', pendingTasks.length, 'Ações comerciais'],
    ];
  } else if (ctx.isFinance) {
    const finShows = financeList(state, actor);
    const openFin = finShows.filter((s) => s.phase !== 'canceled' && !closed(s, viewTeamId));
    const finMetrics = financialContextMetrics(state, actor);
    const feeCount = viewTeamId === NINE_TEAM_ID ? listTeamFees(state, actor).totals.openCount : 0;
    metrics = [
      ['Shows em gestão', finShows.length, 'No seu escopo financeiro'],
      [
        feeCount > 0 ? 'Taxas em aberto' : 'A fechar',
        feeCount > 0 ? feeCount : openFin.length,
        feeCount > 0 ? 'Taxas de equipes a conferir/receber' : 'Apresentações em andamento',
      ],
      [
        'Sob gestão',
        money(finMetrics.managedByContext),
        pendingTasks.length + (pendingTasks.length === 1 ? ' ação pendente' : ' ações pendentes'),
      ],
    ];
  } else if (ctx.isProducer) {
    const prodShows = productionList(state, actor);
    const openProd = prodShows.filter((s) => !deliveryForTeam(productionRecord(state, s.id), viewTeamId));
    metrics = [
      ['Produções', prodShows.length, 'Sob sua responsabilidade'],
      ['Em andamento', openProd.length, 'Prestações abertas'],
      ['Pendências', pendingTasks.length, 'Ações de produção'],
    ];
  } else {
    const myClosures = confirmed.filter((s) => showClosuresForTeam(s, viewTeamId).length > 0).length;
    metrics = [
      ['Próximos Shows', confirmed.length, 'Seus compromissos confirmados'],
      ['Demonstrativos', myClosures, 'Fechamentos disponíveis'],
      ['Avisos', unread, 'Não lidos'],
    ];
  }

  const shortcuts = [];
  if (canCreate) shortcuts.push(['#novo', 'Novo Show', 'Abrir negociação comercial', 'plus']);
  shortcuts.push(['#agenda', 'Agenda', 'Compromissos autorizados', 'calendar']);
  if (canAccessCommercialArea(state, actor)) {
    shortcuts.push([
      '#comercial',
      'Comercial',
      ctx.isExternalCtx ? 'Condições dos Shows da equipe' : 'Sua carteira e acordos',
      'brief',
    ]);
  }
  if (canAccessProductionArea(state, actor)) shortcuts.push(['#producao', 'Produção', 'Equipe, riders e despesas', 'users']);
  if (canAccessFinanceArea(state, actor)) shortcuts.push(['#financeiro', 'Financeiro', viewTeamId === NINE_TEAM_ID ? 'Fechamentos e taxas' : 'Recebimentos e pagamentos', 'wallet']);
  if (ctx.isArtist) shortcuts.push(['#meus-shows', 'Meus Shows', 'Valores e demonstrativos', 'doc']);
  if (ARTISTS.some((a) => canOpenArtistProfile(state, actor, a))) shortcuts.push(['#artistas', 'Artistas', 'Perfis, riders e carreira', 'users']);
  if (canManagePeople(state, actor)) {
    shortcuts.push(['#equipes', 'Equipes', 'Ambientes e vínculos', 'building']);
    shortcuts.push(['#pessoas', 'Pessoas', 'Identidades e acessos', 'shield']);
  }
  if (canAccessReports(state, actor)) {
    shortcuts.push(['#relatorios', 'Relatórios', 'Indicadores, evolução e exportação', 'chart']);
  }

  const showHref = (s) => {
    if (ctx.isArtist) return '#meus-shows';
    return '#resumo/' + s.id;
  };

  return (
    '<div class="head">' +
    '<div><div class="eyebrow">' +
    esc(teamName(state, viewTeamId)) +
    '</div><h1>Olá, ' +
    esc(firstName) +
    '.</h1><p class="subtitle">' +
    esc(subtitleLead) +
    ' Acompanhe o que precisa de você.</p></div>' +
    '<div class="ux3-head-actions">' +
    (canCreate
      ? '<a class="button primary" href="#novo" data-ux3-new-show>' + uxIco('plus', 16) + ' Novo Show</a>'
      : '') +
    '<a class="button secondary" href="#agenda">' +
    uxIco('calendar', 16) +
    ' Agenda</a>' +
    '</div></div>' +
    '<div class="ux3-summary">' +
    metrics
      .map(
        ([label, value, detail]) =>
          '<div class="metric"><small>' +
          esc(label) +
          '</small><strong>' +
          esc(String(value)) +
          '</strong><small>' +
          esc(detail) +
          '</small></div>',
      )
      .join('') +
    '</div>' +
    '<div class="ux3-grid">' +
    '<div class="ux3-stack">' +
    '<section class="panel"><div class="sectionhead"><div><h2>Precisa da sua atenção</h2><p class="muted">O que precisa de uma ação no seu contexto.</p></div>' +
    '<button type="button" class="small" data-action="r1-link" data-hash="#notificacoes">Ver central</button></div>' +
    (pendingTasks.length
      ? pendingTasks
          .slice(0, 6)
          .map(
            (n) =>
              '<button type="button" class="ux3-task" data-action="ux3-open-notice" data-id="' +
              esc(n.id) +
              '" data-hash="' +
              esc(n.hash) +
              '"><span class="ux3-symbol warn">' +
              uxIco(n.icon) +
              '</span><span><b>' +
              esc(n.title) +
              '</b><small>' +
              esc(n.body) +
              '</small></span><span aria-hidden="true">' +
              uxIco('arrow') +
              '</span></button>',
          )
          .join('')
      : '<p class="empty">Nenhuma ação pendente no seu ambiente.</p>') +
    '</section>' +
    '<section class="panel"><div class="sectionhead"><div><h2>Próximos Shows</h2><p class="muted">Compromissos confirmados no seu escopo.</p></div>' +
    '<button type="button" class="small" data-action="r1-link" data-hash="#agenda">Ver agenda</button></div>' +
    (confirmed.length
      ? confirmed
          .slice(0, 6)
          .map((s) => {
            const dp = dateParts(s.date);
            return (
              '<button type="button" class="ux3-showrow" data-action="r1-link" data-hash="' +
              esc(showHref(s)) +
              '"><div class="ux3-datebox"><b>' +
              esc(dp.day) +
              '</b><small>' +
              esc(dp.month) +
              '</small></div><div class="eventtext"><b>' +
              esc(s.title) +
              '</b><small>' +
              esc(s.artist + (s.city ? ' · ' + s.city : '')) +
              ' · ' +
              localTime(s) +
              '</small></div><div>' +
              showStatusPill(s, viewTeamId) +
              '</div></button>'
            );
          })
          .join('')
      : '<p class="empty">Nenhum Show confirmado neste recorte.</p>') +
    '</section>' +
    '</div>' +
    '<aside class="ux3-stack">' +
    '<section class="panel pad"><h2>Acessos rápidos</h2><p class="subtitle">Continue de onde precisa.</p>' +
    '<div class="ux3-shortcuts">' +
    shortcuts
      .map(
        ([hash, title, desc, ico]) =>
          '<button type="button" class="ux3-shortcut" data-action="r1-link" data-hash="' +
          esc(hash) +
          '">' +
          uxIco(ico) +
          '<b>' +
          esc(title) +
          '</b><span>' +
          esc(desc) +
          '</span></button>',
      )
      .join('') +
    '</div></section>' +
    '<section class="panel"><div class="sectionhead"><div><h2>Avisos recentes</h2><p class="muted">Informações do seu contexto.</p></div>' +
    '<button type="button" class="small" data-action="r1-link" data-hash="#notificacoes">Todos</button></div>' +
    (infoNotices.length
      ? infoNotices
          .slice(0, 3)
          .map(
            (n) =>
              '<button type="button" class="ux3-task" data-action="ux3-open-notice" data-id="' +
              esc(n.id) +
              '" data-hash="' +
              esc(n.hash) +
              '"><span class="ux3-symbol">' +
              uxIco(n.icon) +
              '</span><span><b>' +
              esc(n.title) +
              '</b><small>' +
              esc(n.body) +
              '</small></span><span aria-hidden="true">' +
              uxIco('arrow') +
              '</span></button>',
          )
          .join('')
      : '<p class="empty">Sem novos avisos informativos.</p>') +
    '</section>' +
    '<section class="panel pad"><div class="eyebrow">Ambiente de trabalho</div><h2>' +
    esc(teamName(state, viewTeamId)) +
    '</h2><p class="subtitle">' +
    esc(ctx.team?.description || 'Operação autorizada') +
    '</p><div class="ux3-chips" style="margin-top:12px">' +
    ctx.roles.map((r) => pill(ROLE_LABELS[r] || r, 'ok')).join('') +
    (ctx.isTransversalAdmin ? pill('ADMIN Nine transversal', 'warn') : '') +
    '</div>' +
    (canManagePeople(state, actor)
      ? '<div class="ux3-divider"></div><div class="actions"><button type="button" class="small" data-action="r1-link" data-hash="#equipes">Ver equipes</button>' +
        '<button type="button" class="small" data-action="r1-link" data-hash="#pessoas">Ver pessoas</button></div>'
      : '') +
    '</section></aside></div>'
  );
}

// =========================================================================
// EQUIPES (#equipes e #equipe/<id>)
// =========================================================================

export function teamsIndexView(state, ui, actor) {
  const ctx = resolveActor(state, actor);
  if (!canManagePeople(state, actor)) {
    return '<div class="panel pad"><h1>Equipes indisponíveis</h1><p class="subtitle">Esta visão está disponível para ADMIN Nine e Gestores.</p></div>';
  }
  const visibleTeams = teamsOf(state).filter((t) => canAccessTeam(state, actor, t.id));
  const people = peopleOf(state);
  return (
    '<div class="head"><div><div class="eyebrow">Gestão</div><h1>Equipes</h1>' +
    '<p class="subtitle">Uma operação compartilhada, com ambientes independentes. Equipes podem operar sem usuários externos ativos.</p></div>' +
    (canManageTeam(state, actor)
      ? '<button type="button" class="primary" data-action="ux3-dialog" data-kind="new-team">' + uxIco('plus', 16) + ' Nova equipe</button>'
      : '') +
    '</div>' +
    '<div class="ux3-teamgrid">' +
    visibleTeams
      .map((t) => {
        const linked = people.filter((p) => (p.links ?? []).some((l) => l.org === t.id));
        const activeUsers = linked.filter((p) => p.links.some((l) => l.org === t.id && l.active && l.roles?.length));
        return (
          '<button type="button" class="ux3-teamcard" data-action="r1-link" data-hash="#equipe/' +
          esc(t.id) +
          '"><div class="row"><span class="ux3-symbol">' +
          uxIco('building') +
          '</span>' +
          pill(t.kind === 'institutional' ? 'Institucional' : 'Externa', t.kind === 'institutional' ? 'ok' : '') +
          '</div><div><h2>' +
          esc(t.name) +
          '</h2><p class="subtitle">' +
          esc(t.description || '') +
          '</p></div><div class="ux3-chips">' +
          ((t.artists ?? []).length ? t.artists.map((a) => pill(a)).join('') : '<small class="muted">Sem artistas vinculados</small>') +
          '</div><div class="ux3-teamfoot"><span>' +
          linked.length +
          (linked.length === 1 ? ' pessoa vinculada' : ' pessoas vinculadas') +
          ' · ' +
          (activeUsers.length === 0 ? 'Sem usuários ativos' : activeUsers.length + (activeUsers.length === 1 ? ' acesso ativo' : ' acessos ativos')) +
          '</span><span>Abrir equipe ›</span></div></button>'
        );
      })
      .join('') +
    '</div>'
  );
}

export function teamDetailView(state, ui, actor, teamId) {
  const ctx = resolveActor(state, actor);
  if (!canAccessTeam(state, actor, teamId)) {
    return '<div class="panel pad"><h1>Equipe indisponível</h1><p class="subtitle">Esta equipe não pertence ao seu escopo autorizado.</p></div>';
  }
  const team = teamById(state, teamId);
  const ps = peopleOf(state).filter((p) => (p.links ?? []).some((l) => l.org === teamId) && canSeePerson(state, actor, p));
  const activeUsers = ps.filter((p) => p.links.some((l) => l.org === teamId && l.active && l.roles?.length));
  const restrictedManager = !ctx.isNineAdmin && ctx.artistScopeMode !== 'all';
  const visibleTeamArtists = restrictedManager
    ? (team.artists ?? []).filter((a) => actorArtistAuthorized(ctx, a))
    : (team.artists ?? []);
  const canTransferArtist =
    ctx.isNineAdmin && !ctx.isExternalCtx && teamsOf(state).filter((t) => t.participating !== false).length > 1;
  const teamShows = allShows(state).filter((s) => {
    if (!canSeeShow(state, actor, s)) return false;
    if (teamId === NINE_TEAM_ID) {
      const fin = showFinanceTeamId(state, s);
      const prod = showProductionTeamId(state, s);
      return fin === NINE_TEAM_ID || prod === NINE_TEAM_ID || (!fin && !prod && (team.artists ?? []).includes(s.artist));
    }
    const deal = findShow(state, s.id)?.deal || null;
    return showBelongsToExternalTeam(state, s, deal, teamId);
  });
  const tab = ['shows', 'people', 'access'].includes(ui.teamTab) ? ui.teamTab : 'shows';
  const canSwitchHere = ctx.availableContexts.some((c) => c.org === teamId) && ctx.ctx !== teamId;

  return (
    '<button type="button" class="back" data-action="r1-link" data-hash="#equipes">‹ Equipes</button>' +
    '<div class="head"><div><div class="eyebrow">Ambiente de trabalho</div><h1>' +
    esc(team.name) +
    '</h1><p class="subtitle">' +
    esc(team.description || '') +
    '</p></div><div class="ux3-head-actions">' +
    (canSwitchHere
      ? '<button type="button" class="primary small" data-action="ux3-switch-ctx" data-id="' + esc(teamId) + '">Entrar no contexto desta equipe</button>'
      : '') +
    (canManageTeam(state, actor, teamId)
      ? '<button type="button" class="small" data-action="ux3-dialog" data-kind="edit-team" data-id="' + esc(teamId) + '">Editar equipe</button>'
      : '') +
    '</div></div>' +
    '<div class="ux3-summary">' +
    '<div class="metric"><small>Artistas</small><strong>' +
    visibleTeamArtists.length +
    '</strong><small>Vínculos da equipe</small></div>' +
    '<div class="metric"><small>Pessoas</small><strong>' +
    ps.length +
    '</strong><small>' +
    (activeUsers.length === 0 ? 'Sem login externo ativo' : activeUsers.length + ' com acesso ativo') +
    '</small></div>' +
    '<div class="metric"><small>Shows</small><strong>' +
    teamShows.length +
    '</strong><small>Apresentações autorizadas</small></div>' +
    '</div>' +
    (visibleTeamArtists.length
      ? '<section class="panel pad" style="margin-bottom:14px" data-team-artists-panel><div class="row"><div><h2>Artistas vinculados</h2><p class="muted">A gestão de cada artista pode ser transferida com histórico preservado (ADMIN Nine).</p></div></div>' +
        visibleTeamArtists
          .map(
            (a) =>
              '<div class="item"><div><b>' +
              esc(a) +
              '</b></div><div class="actions">' +
              '<button type="button" class="small" data-action="r1-link" data-hash="#artistas/' +
              ARTISTS.indexOf(a) +
              '">Ver perfil</button>' +
              (canTransferArtist
                ? '<button type="button" class="small" data-action="ux3-dialog" data-kind="transfer-team" data-id="' +
                  esc(teamId) +
                  '" data-artist="' +
                  esc(a) +
                  '">Transferir gestão</button>'
                : '') +
              '</div></div>',
          )
          .join('') +
        '</section>'
      : '') +
    '<div class="tabs r-segmented-tabs is-top" role="tablist" aria-label="Seções da equipe">' +
    [
      ['shows', 'Shows'],
      ['people', 'Pessoas e vínculos'],
      ['access', 'Acessos'],
    ]
      .map(
        ([k, label]) =>
          '<button type="button" role="tab" aria-selected="' +
          (tab === k) +
          '" class="' +
          (tab === k ? 'active' : '') +
          '" data-action="ux3-team-tab" data-tab="' +
          k +
          '">' +
          esc(label) +
          '</button>',
      )
      .join('') +
    '</div>' +
    (tab === 'shows'
      ? '<section class="panel"><div class="sectionhead"><div><h2>Shows da equipe</h2><p class="muted">Vínculo artístico não equivale automaticamente à gestão financeira ou de produção do Show.</p></div></div>' +
        (teamShows.length
          ? teamShows
              .map((s) => {
                const dp = dateParts(s.date);
                return (
                  '<button type="button" class="ux3-showrow" data-action="r1-link" data-hash="#resumo/' +
                  esc(s.id) +
                  '"><div class="ux3-datebox"><b>' +
                  esc(dp.day) +
                  '</b><small>' +
                  esc(dp.month) +
                  '</small></div><div class="eventtext"><b>' +
                  esc(s.title) +
                  '</b><small>' +
                  esc(s.artist + (s.city ? ' · ' + s.city : '')) +
                  ' · ' +
                  localTime(s) +
                  '</small></div><div>' +
                  showStatusPill(s, teamId) +
                  '</div></button>'
                );
              })
              .join('')
          : '<p class="empty">Nenhum Show vinculado a esta equipe.</p>') +
        '</section>'
      : tab === 'people'
        ? '<section class="panel"><div class="sectionhead"><div><h2>Pessoas da equipe</h2><p class="muted">Cadastro separado do acesso ao sistema.</p></div>' +
          '<button type="button" class="primary small" data-action="ux3-dialog" data-kind="link-person" data-id="' +
          esc(teamId) +
          '">Vincular pessoa</button></div>' +
          (ps.length ? ps.map((p) => personRowHtml(state, actor, p, teamId)).join('') : '<p class="empty">Nenhuma pessoa vinculada ainda. A equipe pode operar sem usuários externos.</p>') +
          '</section>'
        : '<section class="panel"><div class="sectionhead"><div><h2>Acessos ao sistema</h2><p class="muted">' +
          (canGrantAccess(state, actor, teamId)
            ? 'Concessão e revogação por vínculo e função (ADMIN Nine).'
            : 'Consulta de acessos da equipe. Concessão ou revogação requer ADMIN Nine.') +
          '</p></div></div>' +
          (ps.length
            ? ps
                .map((p) => {
                  const link = p.links.find((l) => l.org === teamId);
                  return (
                    '<div class="ux3-notice"><span class="ux3-symbol">' +
                    uxIco('shield') +
                    '</span><div class="row" style="flex-wrap:wrap"><div><b>' +
                    esc(p.name) +
                    '</b><small style="display:block">' +
                    esc(link.roles.map((r) => ROLE_LABELS[r] || r).join(' + ') || 'Nenhuma função de acesso') +
                    '</small>' +
                    pill(linkStatus(link), link.active && link.roles.length ? 'ok' : '') +
                    '</div>' +
                    (canGrantAccess(state, actor, teamId)
                      ? '<button type="button" class="small" data-action="ux3-dialog" data-kind="edit-access" data-id="' +
                        esc(p.id) +
                        '" data-org="' +
                        esc(teamId) +
                        '">' +
                        (link.active && link.roles.length ? 'Gerenciar acesso' : 'Conceder acesso') +
                        '</button>'
                      : '') +
                    '</div></div>'
                  );
                })
                .join('')
            : '<p class="empty">Nenhum cadastro vinculado ainda.</p>') +
          '</section>')
  );
}

// =========================================================================
// PESSOAS E VÍNCULOS (#pessoas e #pessoa/<id>)
// =========================================================================

function personRowHtml(state, actor, p, filterTeamId = null) {
  const ls = (p.links ?? []).filter(
    (l) => canAccessTeam(state, actor, l.org) && (!filterTeamId || l.org === filterTeamId),
  );
  const active = ls.some((l) => l.active && l.roles?.length);
  const revoked = !active && ls.some((l) => l.roles?.length);
  return (
    '<button type="button" class="listrow ux3-personrow" data-action="r1-link" data-hash="#pessoa/' +
    esc(p.id) +
    '"><div class="ux3-personname">' +
    av(p.name) +
    '<div><b>' +
    esc(p.name) +
    '</b><small style="display:block">' +
    esc(p.artist ? 'Artista · ' + p.artist : p.professional ? 'Profissional sem login ativo' : 'Pessoa cadastrada') +
    '</small></div></div><div class="ux3-chips">' +
    ls.map((l) => pill(teamName(state, l.org))).join('') +
    '</div><div>' +
    pill(active ? 'Acesso ativo' : revoked ? 'Acesso revogado' : 'Sem login', active ? 'ok' : '') +
    '</div><span aria-hidden="true">›</span></button>'
  );
}

export function peopleIndexView(state, ui, actor) {
  const ctx = resolveActor(state, actor);
  if (!canManagePeople(state, actor)) {
    return '<div class="panel pad"><h1>Pessoas indisponíveis</h1><p class="subtitle">Esta visão está disponível para ADMIN Nine e Gestores.</p></div>';
  }
  const q = norm(ui.ux3Query || '');
  const restrictedManager = !ctx.isNineAdmin && ctx.artistScopeMode !== 'all';
  const list = peopleOf(state)
    .filter((p) => canSeePerson(state, actor, p))
    .filter((p) => {
      if (!q) return true;
      const text =
        p.name +
        ' ' +
        (p.links ?? [])
          .filter((l) => canAccessTeam(state, actor, l.org))
          .map((l) => {
            const visibleArtists = restrictedManager
              ? (l.artists ?? []).filter((a) => actorArtistAuthorized(ctx, a))
              : (l.artists ?? []);
            return teamName(state, l.org) + ' ' + visibleArtists.join(' ');
          })
          .join(' ');
      return norm(text).includes(q);
    });
  return (
    '<div class="head"><div><div class="eyebrow">Gestão</div><h1>Pessoas e vínculos</h1>' +
    '<p class="subtitle">Cadastre uma vez. Vincule a várias equipes e artistas sem duplicar a identidade.</p></div>' +
    '<button type="button" class="primary" data-action="ux3-dialog" data-kind="link-person" data-id="' +
    esc(ctx.ctx || NINE_TEAM_ID) +
    '">' +
    uxIco('plus', 16) +
    ' Pessoa ou vínculo</button></div>' +
    '<div class="filter"><input type="search" name="ux3Query" value="' +
    esc(ui.ux3Query || '') +
    '" placeholder="Buscar pessoa, equipe ou artista" aria-label="Buscar pessoa, equipe ou artista" data-ux3-search></div>' +
    '<section class="panel"><div class="sectionhead"><div><h2>Pessoas</h2><p class="muted">' +
    list.length +
    ' registros no escopo autorizado</p></div></div>' +
    (list.length ? list.map((p) => personRowHtml(state, actor, p)).join('') : '<p class="empty">Nenhuma pessoa encontrada.</p>') +
    '</section>'
  );
}

export function personDetailView(state, ui, actor, personId) {
  const ctx = resolveActor(state, actor);
  const target = findPerson(state, personId);
  if (!target || !canSeePerson(state, actor, target)) {
    return '<div class="panel pad"><h1>Pessoa indisponível</h1><p class="subtitle">Este cadastro não pertence ao seu escopo autorizado.</p></div>';
  }
  const ls = (target.links ?? []).filter((l) => canAccessTeam(state, actor, l.org));
  const restrictedManager = !ctx.isNineAdmin && ctx.artistScopeMode !== 'all';
  const foreignArtists = restrictedManager
    ? ARTISTS.filter((a) => !actorArtistAuthorized(ctx, a))
    : [];
  const auditItems = (state.accessLog ?? []).filter((h) => {
    if (h.personId !== target.id || !canAccessTeam(state, actor, h.org)) return false;
    if (!restrictedManager) return true;
    const det = String(h.detail || '');
    return !foreignArtists.some((a) => det.includes(a));
  });
  return (
    '<button type="button" class="back" data-action="r1-link" data-hash="#pessoas">‹ Pessoas</button>' +
    '<div class="head"><div><div class="eyebrow">Cadastro de pessoa</div><h1>' +
    esc(target.name) +
    '</h1><p class="subtitle">Uma identidade única reutilizável em diferentes equipes e funções.</p></div></div>' +
    '<div class="ux3-grid"><div class="ux3-stack">' +
    '<section class="panel pad"><div class="row"><div class="ux3-personname">' +
    av(target.name) +
    '<div><h2>Identidade</h2><p class="muted">' +
    esc(target.artist ? 'Artista · ' + target.artist : target.professional ? 'Profissional' : 'Usuário cadastrado') +
    '</p></div></div>' +
    (ctx.isNineAdmin
      ? '<button type="button" class="small" data-action="ux3-dialog" data-kind="edit-person" data-id="' + esc(target.id) + '">Editar nome</button>'
      : '') +
    '</div><p class="note">Uma pessoa pode atuar em equipes e lançamentos financeiros sem possuir login. Quando o acesso for concedido depois, os mesmos Shows e históricos são mantidos.</p></section>' +
    ls
      .map((l) => {
        const team = teamById(state, l.org);
        const hasActiveLogin = Boolean(l.active && l.roles?.length);
        const canEditLinkArtists = ctx.isNineAdmin || (canAccessTeam(state, actor, l.org) && !hasActiveLogin);
        const visibleArtists = restrictedManager
          ? (l.artists ?? []).filter((a) => actorArtistAuthorized(ctx, a))
          : (l.artists ?? []);
        const outsideCount = restrictedManager
          ? (l.artists ?? []).filter((a) => !actorArtistAuthorized(ctx, a)).length
          : 0;
        const scopeChips =
          l.artistScopeMode === 'all' && !restrictedManager
            ? pill('Todos os artistas da equipe', 'ok') +
              ((team?.artists ?? []).length ? (team.artists ?? []).map((a) => pill(a)).join('') : '')
            : (visibleArtists.length
                ? visibleArtists.map((a) => pill(a)).join('')
                : '<small class="muted">Nenhum artista vinculado no seu escopo</small>') +
              (outsideCount > 0 ? ' ' + pill('Outros vínculos na equipe (fora do seu escopo)') : '');
        return (
          '<section class="panel pad"><div class="row"><h2>' +
          esc(team?.name || l.org) +
          '</h2>' +
          pill(linkStatus(l), hasActiveLogin ? 'ok' : '') +
          '</div><div class="item"><div><b>' +
          (hasActiveLogin ? 'Escopo de artistas do acesso' : 'Artistas vinculados (profissional)') +
          '</b><div class="ux3-chips" style="margin-top:6px">' +
          scopeChips +
          '</div></div>' +
          (canEditLinkArtists
            ? '<button type="button" class="small" data-action="ux3-dialog" data-kind="edit-links" data-id="' +
              esc(target.id) +
              '" data-org="' +
              esc(l.org) +
              '">Editar vínculos</button>'
            : '<small class="muted">Escopo gerido por ADMIN Nine</small>') +
          '</div><div class="item"><div><b>Funções de acesso</b><div class="ux3-chips" style="margin-top:6px">' +
          (l.roles.length ? l.roles.map((r) => pill(ROLE_LABELS[r] || r)).join('') : '<small class="muted">Sem login concedido</small>') +
          '</div></div>' +
          (canGrantAccess(state, actor, l.org)
            ? '<button type="button" class="small" data-action="ux3-dialog" data-kind="edit-access" data-id="' +
              esc(target.id) +
              '" data-org="' +
              esc(l.org) +
              '">' +
              (hasActiveLogin ? 'Gerenciar acesso' : 'Conceder acesso') +
              '</button>'
            : '') +
          '</div></section>'
        );
      })
      .join('') +
    '</div><aside class="ux3-stack">' +
    '<section class="panel pad"><h2>Histórico de gestão</h2>' +
    (auditItems.length
      ? auditItems
          .slice(0, 10)
          .map(
            (h) =>
              '<div class="item"><div><b>' +
              esc(h.action) +
              '</b><small style="display:block">' +
              esc(h.detail + ' · ' + (h.byName || h.by)) +
              '</small></div></div>',
          )
          .join('')
      : '<p class="subtitle">Nenhuma alteração registrada nesta sessão.</p>') +
    '<p class="note">Revogar acesso preserva vínculos, identidade e todos os fatos históricos. O acesso é cortado imediatamente.</p></section>' +
    (ctx.isNineAdmin
      ? '<section class="panel pad"><h2>Vincular a outra equipe</h2><p class="muted">Adiciona vínculo à mesma identidade sem criar outra conta.</p>' +
        '<div style="margin-top:12px"><button type="button" class="small" data-action="ux3-dialog" data-kind="link-person" data-id="' +
        esc(NINE_TEAM_ID) +
        '" data-person="' +
        esc(target.id) +
        '">Adicionar vínculo</button></div></section>'
      : '') +
    '</aside></div>'
  );
}

// =========================================================================
// MEUS SHOWS (#meus-shows · visão do Artista)
// =========================================================================

export function myShowsView(state, ui, actor) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !ctx.isArtist) {
    return '<div class="panel pad"><h1>Meus Shows</h1><p class="subtitle">Esta área é dedicada à visão do Artista.</p></div>';
  }
  const viewTeamId = actorTeamId(state, actor);
  const myShows = allShows(state)
    .filter((s) => s.artist === ctx.artistName && s.confirmedWith)
    .sort((a, b) => (effectiveDate(a) || '9999').localeCompare(effectiveDate(b) || '9999'));
  const myBlocks = (state.unavailability ?? [])
    .filter((b) => b.artist === ctx.artistName)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const myBlockHistory = (state.unavailabilityHistory ?? [])
    .filter((h) => h.artist === ctx.artistName)
    .slice(-6)
    .reverse();
  return (
    '<div class="head"><div><div class="eyebrow">Área do artista</div><h1>Meus Shows</h1>' +
    '<p class="subtitle">Compromissos confirmados, valor autorizado, disponibilidade e demonstrativos de ' +
    esc(ctx.artistName) +
    '.</p></div>' +
    '<button type="button" class="small" data-action="ux3-dialog" data-kind="add-unavailability" data-artist="' +
    esc(ctx.artistName) +
    '">Declarar indisponibilidade</button></div>' +
    '<section class="panel">' +
    (myShows.length
      ? myShows
          .map((s) => {
            const deal = findShow(state, s.id)?.deal;
            const closures = showClosuresForTeam(s, viewTeamId);
            const rawVal =
              deal?.showPrices?.at(-1)?.values?.[s.id] ??
              (s.artistValue !== '' && s.artistValue != null ? s.artistValue : (s.composition?.fee ?? null));
            const val = rawVal !== '' && rawVal != null ? rawVal : null;
            return (
              '<div class="item" style="padding:16px 20px"><div><b>' +
              esc(s.title) +
              '</b><br><small>' +
              esc(formatDate(s.date) + (s.city ? ' · ' + s.city : '')) +
              ' · ' +
              localTime(s) +
              (val != null ? ' · Valor autorizado: ' + money(val) : '') +
              '</small></div><div class="actions">' +
              showStatusPill(s, viewTeamId) +
              '<button type="button" class="small" data-action="r1-link" data-hash="#producao/' +
              esc(s.id) +
              '">Produção</button>' +
              closures
                .map(
                  (c) =>
                    '<button type="button" class="primary small" data-action="p03-pdf" data-id="' +
                    esc(s.id) +
                    '" data-item="' +
                    c.version +
                    '">PDF v' +
                    c.version +
                    '</button>',
                )
                .join('') +
              '</div></div>'
            );
          })
          .join('')
      : '<p class="empty">Nenhum Show confirmado encontrado.</p>') +
    '</section>' +
    '<section class="panel pad" style="margin-top:16px"><div class="sectionhead"><div><h2>Minha disponibilidade</h2>' +
    '<p class="muted">Datas declaradas como indisponíveis bloqueiam novas confirmações e aparecem como "Indisponível" na Agenda interna sem expor seu motivo pessoal a vendedores.</p></div>' +
    '<button type="button" class="small" data-action="ux3-dialog" data-kind="add-unavailability" data-artist="' +
    esc(ctx.artistName) +
    '">+ Nova indisponibilidade</button></div>' +
    (myBlocks.length
      ? myBlocks
          .map((b) => {
            const key = b.id || (b.artist + '|' + b.date);
            return (
              '<div class="item"><div><b>' +
              esc(formatDate(b.date)) +
              ' · Dia inteiro</b><small style="display:block">' +
              esc(b.note || 'Restrição de disponibilidade') +
              '</small></div><button type="button" class="small" data-action="ux3-dialog" data-kind="remove-unavailability" data-id="' +
              esc(key) +
              '" data-artist="' +
              esc(b.artist) +
              '" data-unav-date="' +
              esc(b.date) +
              '">Remover</button></div>'
            );
          })
          .join('')
      : '<p class="subtitle">Nenhuma indisponibilidade ativa registrada.</p>') +
    (myBlockHistory.length
      ? '<p class="note" style="margin-top:10px">Histórico recente: ' +
        myBlockHistory
          .map((h) => (h.action === 'created' ? 'Declarada ' : 'Removida ') + formatDate(h.date))
          .join(' · ') +
        '</p>'
      : '') +
    '</section>'
  );
}

// =========================================================================
// CENTRAL DE NOTIFICAÇÕES (#notificacoes)
// =========================================================================

export function notificationsView(state, ui, actor) {
  const notices = deriveNotifications(state, actor);
  const readMap = ui.readNotices || {};
  const isRead = (n) => Boolean(readMap[readNoticeKey(actor, n.id)]);
  const unread = notices.filter((n) => !isRead(n)).length;
  const pending = notices.filter((n) => n.kind === 'task' && !n.done).length;
  const f = ui.noticeFilter || 'all';
  const sector = ui.noticeSector || 'all';
  const kindF = ui.noticeKind || 'all';
  const q = norm(ui.ux3Query || '');
  const filtered = notices.filter((n) => {
    if (f === 'unread' && isRead(n)) return false;
    if (f === 'pending' && !(n.kind === 'task' && !n.done)) return false;
    if (f === 'resolved' && !n.done) return false;
    if (sector !== 'all' && n.sector !== sector) return false;
    if (kindF === 'urgent' && n.urgency !== 'urgent') return false;
    if (kindF === 'task' && !(n.kind === 'task' && !n.done)) return false;
    if (kindF === 'info' && n.kind === 'task' && !n.done) return false;
    if (q && !norm(n.title + ' ' + n.body + ' ' + (n.contextLabel || '')).includes(q)) return false;
    return true;
  });

  const sectorLabels = { comercial: 'Comercial', producao: 'Produção', financeiro: 'Financeiro', artistas: 'Artistas' };

  return (
    '<div class="head"><div><div class="eyebrow">Comunicações</div><h1>Notificações</h1>' +
    '<p class="subtitle">Avisos derivados dos fatos reais do seu ambiente. Marcar como lida não resolve uma pendência operacional.</p></div>' +
    '<button type="button" class="small" data-action="ux3-dialog" data-kind="prefs">Preferências de avisos</button></div>' +
    '<div class="filter"><input type="search" name="ux3Query" value="' +
    esc(ui.ux3Query || '') +
    '" placeholder="Buscar aviso, evento ou artista" aria-label="Buscar aviso, evento ou artista" data-ux3-search>' +
    '<select aria-label="Filtrar estado das notificações" name="noticeFilter" data-ux3-filter>' +
    [
      ['all', 'Todas'],
      ['unread', 'Não lidas'],
      ['pending', 'Pendências'],
      ['resolved', 'Resolvidas'],
    ]
      .map(([k, label]) => '<option value="' + k + '"' + (f === k ? ' selected' : '') + '>' + label + '</option>')
      .join('') +
    '</select>' +
    '<select aria-label="Filtrar setor das notificações" name="noticeSector" data-ux3-filter>' +
    [
      ['all', 'Todos os setores'],
      ['comercial', 'Comercial'],
      ['producao', 'Produção'],
      ['financeiro', 'Financeiro'],
      ['artistas', 'Artistas'],
    ]
      .map(([k, label]) => '<option value="' + k + '"' + (sector === k ? ' selected' : '') + '>' + label + '</option>')
      .join('') +
    '</select>' +
    '<select aria-label="Filtrar tipo de aviso" name="noticeKind" data-ux3-filter>' +
    [
      ['all', 'Todos os tipos'],
      ['urgent', 'Urgentes'],
      ['task', 'Pendências acionáveis'],
      ['info', 'Informativos / resolvidos'],
    ]
      .map(([k, label]) => '<option value="' + k + '"' + (kindF === k ? ' selected' : '') + '>' + label + '</option>')
      .join('') +
    '</select></div>' +
    '<section class="panel"><div class="sectionhead"><div><h2>Central de avisos</h2><p class="muted">' +
    unread +
    ' não lidas · ' +
    pending +
    ' pendências</p></div>' +
    '<button type="button" class="small" data-action="ux3-read-all">Marcar todas como lidas</button></div>' +
    (filtered.length
      ? filtered
          .map((n) => {
            const read = isRead(n);
            const isPendingTask = n.kind === 'task' && !n.done;
            const stateClass = !read ? 'is-unread' : isPendingTask ? 'is-read is-pending' : 'is-read is-quiet';
            const symbolClass = n.urgency === 'urgent' || isPendingTask ? 'warn' : read ? 'is-quiet' : '';
            const ctaLabel = n.actionLabel || 'Abrir para resolver';
            return (
              '<div class="ux3-notice ' +
              stateClass +
              '" data-notice-id="' +
              esc(n.id) +
              '" data-sector="' +
              esc(n.sector || 'comercial') +
              '" data-urgency="' +
              esc(n.urgency || 'info') +
              '" data-read="' +
              (read ? '1' : '0') +
              '" data-pending="' +
              (isPendingTask ? '1' : '0') +
              '"><span class="ux3-symbol ' +
              symbolClass +
              '">' +
              uxIco(n.icon) +
              '</span><div><button type="button" class="opennotice" data-action="ux3-open-notice" data-id="' +
              esc(n.id) +
              '" data-hash="' +
              esc(n.hash) +
              '"><b>' +
              (!read ? '<span class="ux3-unread" aria-label="Não lida"></span>' : '') +
              esc(n.title) +
              '</b><p class="muted">' +
              esc(n.body) +
              '</p></button><div class="ux3-note-actions">' +
              (n.done ? pill('Resolvida', 'ok') : n.urgency === 'urgent' ? pill('Urgente', 'warn') : isPendingTask ? pill('Pendente', 'warn') : pill('Informativo')) +
              (sectorLabels[n.sector] ? pill(sectorLabels[n.sector]) : '') +
              (n.contextLabel ? pill(n.contextLabel) : '') +
              (isPendingTask
                ? '<button type="button" class="small ux3-notice-cta" data-action="ux3-open-notice" data-id="' +
                  esc(n.id) +
                  '" data-hash="' +
                  esc(n.hash) +
                  '">' +
                  esc(ctaLabel) +
                  ' ›</button>'
                : '') +
              (!read
                ? '<button type="button" class="small ghost" data-action="ux3-read-one" data-id="' + esc(n.id) + '">Marcar lida</button>'
                : '<span class="ux3-read-tag">Lida</span>') +
              '</div></div></div>'
            );
          })
          .join('')
      : '<p class="empty">Nenhum aviso neste filtro.</p>') +
    '</section>'
  );
}

// =========================================================================
// DIALOGS DE GESTÃO UX-03B (Equipes, Pessoas, Acessos, Operacional, Recovery, Prefs)
// =========================================================================

export function openUx3Dialog(trigger, state, actor, ui, saveChange, update) {
  const kind = trigger.dataset.kind;
  const id = trigger.dataset.id || '';
  const org = trigger.dataset.org || '';
  const personArg = trigger.dataset.person || '';
  const artistArg = trigger.dataset.artist || '';
  const ctx = resolveActor(state, actor);

  let title = '';
  let body = '';
  let submitLabel = 'Salvar';
  let readOnly = false;

  if (kind === 'recovery') {
    title = 'Recuperar acesso (simulado)';
    body =
      '<p class="subtitle">Simulação de fluxo de recuperação. Nenhum e-mail ou código real será enviado.</p>' +
      '<label>E-mail cadastrado<input name="email" type="email" value="conta@exemplo.invalid" required></label>';
    submitLabel = 'Simular envio';
  } else if (kind === 'prefs') {
    const p = ui.noticePrefs || { inApp: true, email: false, whatsapp: false };
    title = 'Preferências de avisos';
    body =
      '<p class="subtitle">Preferências locais de demonstração. Nenhum canal externo real será acionado.</p>' +
      '<div class="ux3-checks">' +
      '<label><input type="checkbox" name="inApp"' + (p.inApp !== false ? ' checked' : '') + '> Avisos na central do sistema</label>' +
      '<label><input type="checkbox" name="email"' + (p.email ? ' checked' : '') + '> Resumo por e-mail (simulado)</label>' +
      '<label><input type="checkbox" name="whatsapp"' + (p.whatsapp ? ' checked' : '') + '> Alerta de urgência (simulado)</label>' +
      '</div>';
    submitLabel = 'Salvar preferências';
  } else if (kind === 'new-team' || kind === 'edit-team') {
    const existing = kind === 'edit-team' ? teamById(state, id) : null;
    if (kind === 'edit-team' && !existing) return;
    title = existing ? 'Editar equipe · ' + existing.name : 'Nova equipe';
    body =
      '<label>Nome da equipe<input name="name" value="' + esc(existing?.name || '') + '" required placeholder="Ex.: Equipe Sol Nascente"></label>' +
      '<label>Descrição (opcional)<input name="description" value="' + esc(existing?.description || '') + '" placeholder="Ex.: Equipe externa participante"></label>' +
      '<fieldset style="border:0;padding:0;margin:12px 0 0"><legend style="font-size:12px;font-weight:650">Artistas vinculados (opcional)</legend><div class="ux3-checks">' +
      ARTISTS.map((a) => {
        const otherOwner = teamsOf(state).find((t) => t.id !== existing?.id && (t.artists ?? []).includes(a));
        const lockedInTeam = Boolean(existing && (existing.artists ?? []).includes(a));
        return (
          '<label><input type="checkbox" name="artists" value="' +
          esc(a) +
          '"' +
          (lockedInTeam ? ' checked disabled' : '') +
          (otherOwner ? ' disabled' : '') +
          '> ' +
          (lockedInTeam ? '<input type="hidden" name="artists" value="' + esc(a) + '">' : '') +
          esc(a + (otherOwner ? ' (em ' + otherOwner.name + ')' : lockedInTeam ? ' (use Transferir gestão para mover)' : '')) +
          '</label>'
        );
      }).join('') +
      '</div></fieldset>' +
      '<p class="note">Não exige gestor, convite ou usuário externo para existir. Para mover artistas entre equipes preservando o histórico, use "Transferir gestão".</p>';
    submitLabel = existing ? 'Salvar equipe' : 'Criar equipe';
  } else if (kind === 'transfer-team') {
    if (!ctx.isNineAdmin || !ARTISTS.includes(artistArg)) return;
    const currentTeamId = id || (teamsOf(state).find((t) => (t.artists ?? []).includes(artistArg))?.id || NINE_TEAM_ID);
    const destinations = teamsOf(state).filter((t) => t.participating !== false && t.id !== currentTeamId);
    if (!destinations.length) return;
    const firstDest = destinations[0];
    const defaultScope = firstDest.id === NINE_TEAM_ID ? 'internal' : 'external';
    title = 'Transferir gestão · ' + artistArg;
    body =
      '<div class="p-rate-summary"><small>Artista · equipe atual</small><strong>' +
      esc(artistArg + ' · ' + teamName(state, currentTeamId)) +
      '</strong><small>Versiona o perfil futuro e registra motivo auditável no histórico de gestão.</small></div>' +
      '<label>Nova equipe de gestão<select name="toTeamId">' +
      destinations
        .map((t) => '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>')
        .join('') +
      '</select></label>' +
      '<label>Motivo da transferência<input name="reason" required placeholder="Ex.: Mudança contratual de escritório para 2027"></label>' +
      '<div class="two">' +
      '<label>Produção para novos Shows<select name="production">' +
      '<option value="internal"' + (defaultScope === 'internal' ? ' selected' : '') + '>Nine</option>' +
      '<option value="external"' + (defaultScope === 'external' ? ' selected' : '') + '>Externa</option>' +
      '<option value="unknown">A definir</option>' +
      '<option value="none">Não aplicável</option>' +
      '</select></label>' +
      '<label>Financeiro para novos Shows<select name="finance">' +
      '<option value="internal"' + (defaultScope === 'internal' ? ' selected' : '') + '>Nine</option>' +
      '<option value="external"' + (defaultScope === 'external' ? ' selected' : '') + '>Externa</option>' +
      '<option value="unknown">A definir</option>' +
      '<option value="none">Não aplicável</option>' +
      '</select></label>' +
      '</div>' +
      '<div class="note" data-transfer-preview>' +
      '<strong>Prévia do efeito:</strong><br>' +
      '• <b>Novos Shows futuros:</b> herdarão a nova equipe e o novo perfil versionado.<br>' +
      '• <b>Histórico preservado:</b> Shows já cadastrados ou confirmados (abertos, em trânsito, futuros já contratados ou fechados), contratos, recebimentos, pagamentos, repasses, Taxa Nine, autorias e PDFs permanecem intactos.' +
      '</div>';
    submitLabel = 'Confirmar transferência';
  } else if (kind === 'link-person') {
    const allowedTeams = teamsOf(state).filter((t) => canAccessTeam(state, actor, t.id));
    const defaultTeamId = allowedTeams.some((t) => t.id === id) ? id : allowedTeams[0]?.id || NINE_TEAM_ID;
    const defaultTeam = teamById(state, defaultTeamId);
    const existingPeople = linkablePeopleForTeam(state, actor, defaultTeamId);
    const selectableArtists = ctx.isNineAdmin || ctx.artistScopeMode === 'all'
      ? (defaultTeam?.artists?.length ? defaultTeam.artists : [])
      : (defaultTeam?.artists ?? []).filter((a) => (ctx.scopedArtists ?? []).includes(a));
    title = personArg ? 'Vincular pessoa a outra equipe' : 'Cadastrar pessoa ou vincular existente';
    body =
      '<label>Equipe<select name="teamId">' +
      allowedTeams
        .map((t) => '<option value="' + esc(t.id) + '"' + (t.id === defaultTeamId ? ' selected' : '') + '>' + esc(t.name) + '</option>')
        .join('') +
      '</select></label>' +
      '<label>Pessoa existente (opcional — evita duplicidade)<select name="personId">' +
      '<option value="">+ Cadastrar nova pessoa</option>' +
      existingPeople
        .map((p) => '<option value="' + esc(p.id) + '"' + (p.id === personArg ? ' selected' : '') + '>' + esc(p.name) + '</option>')
        .join('') +
      '</select></label>' +
      '<label>Nome da nova pessoa (se nova)<input name="name" placeholder="Nome completo"></label>' +
      '<label>Chave Pix (opcional, para pagamentos)<input name="destination" placeholder="Ex.: PIX-EXEMPLO"></label>' +
      '<fieldset style="border:0;padding:0;margin:12px 0 0"><legend style="font-size:12px;font-weight:650">Artistas do vínculo profissional</legend><div class="ux3-checks" data-link-artists>' +
      (selectableArtists.length
        ? selectableArtists
            .map((a) => '<label><input type="checkbox" name="artists" value="' + esc(a) + '" checked> ' + esc(a) + '</label>')
            .join('')
        : '<small class="muted">Nenhum artista disponível no seu escopo para esta equipe.</small>') +
      '</div></fieldset>' +
      '<p class="note">O vínculo nasce sem login automático e preserva eventuais vínculos com outros artistas. Para liberar acesso ao sistema, use "Gerenciar acesso" (ADMIN Nine).</p>';
    submitLabel = 'Salvar vínculo';
  } else if (kind === 'edit-person') {
    const target = findPerson(state, id);
    if (!target) return;
    title = 'Editar nome · ' + target.name;
    body = '<label>Nome completo<input name="name" value="' + esc(target.name) + '" required></label>';
  } else if (kind === 'edit-links') {
    const target = findPerson(state, id);
    const team = teamById(state, org);
    const link = target?.links?.find((l) => l.org === org);
    if (!target || !team || !link) return;
    if (!ctx.isNineAdmin && link.active && link.roles?.length) return;
    const allowedArtistList = ctx.isNineAdmin || ctx.artistScopeMode === 'all'
      ? (team.artists ?? [])
      : (team.artists ?? []).filter((a) => (ctx.scopedArtists ?? []).includes(a));
    const hasOutsideLinks =
      !ctx.isNineAdmin &&
      ctx.artistScopeMode !== 'all' &&
      (link.artists ?? []).some((a) => !actorArtistAuthorized(ctx, a));
    title = 'Artistas vinculados · ' + target.name;
    body =
      '<p class="subtitle">Equipe: <strong>' + esc(team.name) + '</strong></p>' +
      (ctx.isNineAdmin
        ? '<div class="ux3-checks" style="margin-bottom:10px"><label><input type="checkbox" name="allTeamArtists"' +
          (link.artistScopeMode === 'all' ? ' checked' : '') +
          '> <strong>Todos os artistas da equipe</strong> (escopo total autorizado)</label></div>'
        : '') +
      '<div class="ux3-checks">' +
      allowedArtistList
        .map(
          (a) =>
            '<label><input type="checkbox" name="artists" value="' +
            esc(a) +
            '"' +
            ((link.artists ?? []).includes(a) ? ' checked' : '') +
            '> ' +
            esc(a) +
            '</label>',
        )
        .join('') +
      '</div>' +
      (hasOutsideLinks
        ? '<p class="note">Vínculos desta pessoa com outros artistas fora do seu escopo serão preservados automaticamente.</p>'
        : '') +
      '<p class="note">Desmarcar todos os artistas no seu escopo afeta apenas os artistas que você gerencia (nunca amplia acesso).</p>';
  } else if (kind === 'edit-access') {
    const target = findPerson(state, id);
    const team = teamById(state, org);
    const link = target?.links?.find((l) => l.org === org);
    if (!target || !team || !link) return;
    const roleOptions =
      org === NINE_TEAM_ID
        ? ['admin', 'seller', 'producer', 'finance', ...(target.artist ? ['artist'] : [])]
        : ['manager', 'producer', 'finance', ...(target.artist ? ['artist'] : [])];
    const isAllMode = link.artistScopeMode === 'all';
    title = 'Acesso ao sistema · ' + target.name;
    body =
      '<p class="subtitle">Equipe: <strong>' + esc(team.name) + '</strong></p>' +
      '<div class="ux3-checks"><label><input type="checkbox" name="active"' +
      (link.active ? ' checked' : '') +
      '> <strong>Acesso ativo ao sistema</strong></label></div>' +
      '<fieldset style="border:0;padding:0;margin:12px 0 0"><legend style="font-size:12px;font-weight:650">Funções combináveis neste ambiente</legend><div class="ux3-checks">' +
      roleOptions
        .map(
          (r) =>
            '<label><input type="checkbox" name="roles" value="' +
            r +
            '"' +
            (link.roles.includes(r) ? ' checked' : '') +
            '> ' +
            esc(ROLE_LABELS[r] || r) +
            '</label>',
        )
        .join('') +
      '</div></fieldset>' +
      '<fieldset style="border:0;padding:0;margin:12px 0 0"><legend style="font-size:12px;font-weight:650">Escopo de artistas autorizado</legend>' +
      '<div class="ux3-checks">' +
      '<label><input type="radio" name="artistScopeMode" value="all"' + (isAllMode ? ' checked' : '') + '> Todos os artistas da equipe</label>' +
      '<label><input type="radio" name="artistScopeMode" value="selected"' + (!isAllMode ? ' checked' : '') + '> Apenas artistas selecionados</label>' +
      '</div><div class="ux3-checks" style="margin-top:6px;padding-left:14px">' +
      (team.artists ?? [])
        .map(
          (a) =>
            '<label><input type="checkbox" name="artists" value="' +
            esc(a) +
            '"' +
            ((link.artists ?? []).includes(a) ? ' checked' : '') +
            '> ' +
            esc(a) +
            '</label>',
        )
        .join('') +
      '</div></fieldset>' +
      '<p class="note">Desmarcar "Acesso ativo" revoga imediatamente a entrada desta pessoa nesta equipe, preservando todos os Shows e fatos históricos. Nenhum artista selecionado significa escopo vazio.</p>';
    submitLabel = 'Salvar acesso';
  } else if (kind === 'add-unavailability') {
    const fixedArtist = ctx.isArtist ? ctx.artistName : artistArg || '';
    const defaultDate = trigger.dataset.unavDate || trigger.dataset.date || DEMO_DAY;
    if (!canManageUnavailability(state, actor, fixedArtist || null)) return;
    title = 'Declarar indisponibilidade';
    body =
      '<p class="subtitle">Bloqueia novas confirmações incompatíveis na data escolhida sem cancelar nem adiar Shows já confirmados. Na Agenda pública para vendedores aparece apenas "Indisponível".</p>' +
      (ctx.isArtist
        ? '<input type="hidden" name="artist" value="' + esc(ctx.artistName) + '"><p class="note"><strong>Artista:</strong> ' + esc(ctx.artistName) + '</p>'
        : '<label>Artista<select name="artist" required>' +
          ARTISTS.map((a) => '<option value="' + esc(a) + '"' + (a === fixedArtist ? ' selected' : '') + '>' + esc(a) + '</option>').join('') +
          '</select></label>') +
      '<label>Data indisponível (dia inteiro)<input type="date" name="date" value="' + esc(defaultDate) + '" required></label>' +
      '<label>Motivo (uso restrito ao Artista e ADMIN Nine)<input name="note" required placeholder="Ex.: Compromisso pessoal, viagem ou descanso"></label>';
    submitLabel = 'Salvar indisponibilidade';
  } else if (kind === 'remove-unavailability') {
    const dateArg = trigger.dataset.unavDate || trigger.dataset.date || '';
    if (!canManageUnavailability(state, actor, artistArg || null)) return;
    title = 'Remover indisponibilidade';
    body =
      '<p class="subtitle">Libera a data ' +
      esc(dateArg ? formatDate(dateArg) : '') +
      ' para ' +
      esc(artistArg) +
      '. O registro original permanece preservado no histórico auditável.</p>' +
      '<label>Motivo da remoção (opcional)<input name="reason" placeholder="Ex.: Compromisso remarcado"></label>';
    submitLabel = 'Confirmar remoção';
  } else if (kind === 'edit-show-op') {
    const show = findShow(state, id)?.show;
    if (!show || !canEditShowOperational(state, actor, show)) return;
    title = 'Editar horário ou local · ' + show.title;
    body =
      '<label>Local<select name="venueId">' +
      '<option value="">A definir</option>' +
      (state.venues ?? [])
        .map((v) => '<option value="' + esc(v.id) + '"' + (v.id === show.venueId ? ' selected' : '') + '>' + esc(v.name + (v.city ? ' · ' + v.city : '')) + '</option>')
        .join('') +
      '</select></label>' +
      '<label>Horário (HH:MM)<input name="time" value="' + esc(show.time || '') + '" placeholder="22:00"></label>' +
      '<div class="ux3-checks"><label><input type="checkbox" name="overnight"' + (show.overnight ? ' checked' : '') + '> Madrugada seguinte (D+1)</label></div>';
  } else {
    return;
  }

  const dialog = openOverlay(
    trigger,
    'r1-modal',
    'ux3-modal-title',
    '<div class="row"><h2 id="ux3-modal-title">' +
      esc(title) +
      '</h2><button type="button" class="ghost small" data-action="close-overlay" aria-label="Fechar">×</button></div>' +
      '<form>' +
      body +
      '<p class="error" role="alert" hidden></p>' +
      '<div class="modalfoot"><button type="button" data-action="close-overlay">Cancelar</button>' +
      (readOnly ? '' : '<button type="submit" class="primary">' + esc(submitLabel) + '</button>') +
      '</div></form>',
  );
  const form = dialog.querySelector('form');
  if (kind === 'transfer-team') {
    const destSelect = form.querySelector('[name="toTeamId"]');
    if (destSelect) {
      destSelect.onchange = () => {
        const nextScope = destSelect.value === NINE_TEAM_ID ? 'internal' : 'external';
        const prodSel = form.querySelector('[name="production"]');
        const finSel = form.querySelector('[name="finance"]');
        if (prodSel) prodSel.value = nextScope;
        if (finSel) finSel.value = nextScope;
      };
    }
  }
  if (kind === 'link-person') {
    const teamSelect = form.querySelector('[name="teamId"]');
    const personSelect = form.querySelector('[name="personId"]');
    const artistsBox = form.querySelector('[data-link-artists]');
    if (teamSelect && artistsBox) {
      teamSelect.onchange = () => {
        const nextTeam = teamById(state, teamSelect.value);
        const nextArtists = ctx.isNineAdmin || ctx.artistScopeMode === 'all'
          ? (nextTeam?.artists?.length ? nextTeam.artists : [])
          : (nextTeam?.artists ?? []).filter((a) => (ctx.scopedArtists ?? []).includes(a));
        artistsBox.innerHTML = nextArtists.length
          ? nextArtists
              .map((a) => '<label><input type="checkbox" name="artists" value="' + esc(a) + '" checked> ' + esc(a) + '</label>')
              .join('')
          : '<small class="muted">Nenhum artista disponível no seu escopo para esta equipe.</small>';
        if (personSelect) {
          const prevVal = personSelect.value;
          const nextPeople = linkablePeopleForTeam(state, actor, teamSelect.value);
          personSelect.innerHTML =
            '<option value="">+ Cadastrar nova pessoa</option>' +
            nextPeople
              .map((p) => '<option value="' + esc(p.id) + '"' + (p.id === prevVal ? ' selected' : '') + '>' + esc(p.name) + '</option>')
              .join('');
        }
      };
    }
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    const errBox = form.querySelector('[role="alert"]');
    errBox.hidden = true;
    try {
      if (kind === 'recovery') {
        dialog.close();
        update('Simulação de recuperação registrada. Nenhum e-mail real foi enviado.');
        return;
      }
      if (kind === 'prefs') {
        ui.noticePrefs = {
          inApp: fd.has('inApp'),
          email: fd.has('email'),
          whatsapp: fd.has('whatsapp'),
        };
        dialog.close();
        update('Preferências de avisos atualizadas nesta sessão.');
        return;
      }
      await saveChange((next) => {
        if (kind === 'new-team') {
          createTeam(next, actor, {
            name: fd.get('name'),
            description: fd.get('description'),
            artists: fd.getAll('artists'),
          });
        } else if (kind === 'edit-team') {
          updateTeam(next, actor, id, {
            name: fd.get('name'),
            description: fd.get('description'),
            artists: fd.getAll('artists'),
          });
        } else if (kind === 'transfer-team') {
          transferArtistTeam(next, actor, artistArg, fd.get('toTeamId'), {
            reason: fd.get('reason'),
            production: fd.get('production'),
            finance: fd.get('finance'),
          });
        } else if (kind === 'link-person') {
          registerOrLinkPerson(next, actor, {
            teamId: fd.get('teamId'),
            personId: fd.get('personId'),
            name: fd.get('name'),
            destination: fd.get('destination'),
            artists: fd.getAll('artists'),
          });
        } else if (kind === 'edit-person') {
          editPersonIdentity(next, actor, id, { name: fd.get('name') });
        } else if (kind === 'edit-links') {
          updatePersonArtists(next, actor, id, org, fd.getAll('artists'), {
            artistScopeMode: fd.has('allTeamArtists') ? 'all' : 'selected',
          });
        } else if (kind === 'edit-access') {
          updatePersonAccess(next, actor, id, org, {
            active: fd.has('active'),
            roles: fd.getAll('roles'),
            artistScopeMode: fd.get('artistScopeMode') === 'all' ? 'all' : 'selected',
            artists: fd.getAll('artists'),
          });
        } else if (kind === 'add-unavailability') {
          addUnavailability(next, actor, {
            artist: fd.get('artist'),
            date: fd.get('date'),
            note: fd.get('note'),
          });
        } else if (kind === 'remove-unavailability') {
          removeUnavailability(next, actor, id, fd.get('reason'));
        } else if (kind === 'edit-show-op') {
          editShowOperational(next, actor, id, {
            venueId: fd.get('venueId'),
            time: fd.get('time'),
            overnight: fd.has('overnight'),
          });
        }
      }, { valid: () => form.isConnected });
      dialog.close();
      update('Alteração registrada.');
    } catch (error) {
      errBox.textContent = error.message;
      errBox.hidden = false;
    }
  };
}
