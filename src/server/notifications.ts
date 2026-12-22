import 'server-only';
import { addCivilDays, formatCents, formatCivilDate, resolveDealTotal, resolveEffectiveShowPhase, todaySaoPaulo } from '@/domain/commercial';
import { computeDealReceiptAccount, computeTeamFeeSummary, teamFeeDebtor } from '@/domain/finance';
import {
  buildSafeMockEmailPayload,
  dedupAndRankCandidates,
  filterNotifications,
  deliveryForReview,
  financeNotificationTeam,
  type NotificationCandidate,
  type NotificationItem,
} from '@/domain/notifications';
import { describePostDeliveryChanges, summarizePostDeliveryChanges } from '@/domain/production';
import { artistsForAction, canAssignProduction, canClaimProduction, canReadShowCommercial, canOpenShowProduction, canOpenShowFinance, membershipsAt } from '@/domain/policy';
import type { Prisma } from '@/generated/prisma/client';
import { loadReadOnlyPersonSession, type Session } from './access';
import { resolveNineTeamId } from './finance';
import { forbidden, missing, Problem } from './problems';
import { toProductionAuthShow } from './production';

type Tx = Prisma.TransactionClient;

const participant = { organization: { participates: true } } as const;

function parseMoneyMap(raw: Prisma.JsonValue | null | undefined): Record<string, bigint> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, bigint> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || v === undefined || v === '') continue;
    try {
      out[k] = BigInt(String(v));
    } catch {
      continue;
    }
  }
  return out;
}

export async function deriveNotificationCandidates(
  tx: Tx,
  session: Session,
): Promise<NotificationCandidate[]> {
  if (!session.identity.active) return [];
  const today = todaySaoPaulo();
  const soonCutoff = addCivilDays(today, 30);
  const nineTeamId = await resolveNineTeamId(tx);
  const personId = session.identity.personId;
  const isGlobalAdmin = session.identity.nineAdmin && (session.teamId === null || session.teamId === nineTeamId);
  const activeTeamId = session.teamId;

  const teamFinArtists = activeTeamId ? new Set(artistsForAction(session.identity, activeTeamId, 'finance.read')) : new Set<string>();
  const ownArtists = new Set(membershipsAt(session.identity, activeTeamId)
    .filter(link => link.role === 'ARTIST')
    .flatMap(link => link.artists.map(artist => artist.artistId)));
  const hasManagerRole = Boolean(activeTeamId && membershipsAt(session.identity, activeTeamId).some(m => m.role === 'MANAGER' && m.active));
  const hasProducerRole = Boolean(activeTeamId && membershipsAt(session.identity, activeTeamId).some(m => m.role === 'PRODUCER' && m.active));
  const isNineFinance = isGlobalAdmin || (activeTeamId === nineTeamId && teamFinArtists.size > 0);

  // Consulta enxuta: sem Pix, sem documentos privados (apenas IDs/metadados/status).
  const deals = await tx.deal.findMany({
    where: { team: participant },
    select: {
      id: true,
      teamId: true,
      ownerPersonId: true,
      commercialOrigin: true,
      createdByPersonId: true,
      priceMode: true,
      packageComposition: true,
      packageTotalCents: true,
      packageFeeCents: true,
      packageLogisticsCents: true,
      owner: { select: { name: true } },
      client: { select: { name: true } },
      installments: {
        orderBy: [{ position: 'asc' }],
        select: { id: true, position: true, amountCents: true, percentUnits: true, dueDate: true },
      },
      evidences: {
        where: { type: 'SIGNAL' },
        orderBy: [{ recordedAt: 'desc' }],
        select: {
          id: true,
          amountCents: true,
          paidAt: true,
          recordedAt: true,
          checkStatus: true,
          recordedByPerson: { select: { name: true } },
          scopes: { select: { showId: true } },
        },
      },
      receipts: {
        where: { voidedAt: null },
        select: {
          id: true,
          kind: true,
          amountCents: true,
          receivedAt: true,
          book: true,
          holderIsNineOrg: true,
          holderPersonId: true,
          holderTeamId: true,
          signalEvidenceId: true,
          installmentId: true,
          originShowId: true,
          splitGroupId: true,
          attributions: { orderBy: [{ version: 'desc' }], take: 1, select: { values: true } },
        },
      },
      shows: {
        orderBy: [{ id: 'asc' }],
        select: {
          id: true,
          dealId: true,
          title: true,
          artistId: true,
          artistTeamId: true,
          financeTeamId: true,
          productionTeamId: true,
          productionResponsiblePersonId: true,
          productionMode: true,
          financeMode: true,
          phase: true,
          commercialDate: true,
          clockTime: true,
          overnight: true,
          effectiveDate: true,
          confirmedEvidenceId: true,
          confirmedAt: true,
          createdAt: true,
          updatedAt: true,
          priceCents: true,
          feeCents: true,
          logisticsCents: true,
          pricingComposition: true,
          artist: { select: { name: true, personId: true } },
          productionDeliveries: {
            select: {
              id: true,
              teamId: true,
              deliveredAt: true,
              deliveredByPerson: { select: { name: true } },
            },
          },
          productionEntries: {
            select: { id: true, ownerTeamId: true, createdAt: true, updatedAt: true, removedAt: true },
          },
          productionHistoryEvents: {
            where: { entryId: { not: null } },
            orderBy: [{ at: 'desc' }, { id: 'desc' }],
            select: {
              at: true,
              teamId: true,
              entryId: true,
              label: true,
              actorPerson: { select: { name: true } },
            },
          },
          teamFeeRules: {
            orderBy: [{ version: 'desc' }],
            take: 1,
            select: { mode: true, fixedAmountCents: true, percentUnits: true, debtorTeamId: true },
          },
          teamFeeEntries: {
            where: { voidedAt: null },
            orderBy: [{ declaredAt: 'desc' }],
            select: {
              id: true,
              debtorTeamId: true,
              amountCents: true,
              status: true,
              conferenceStatus: true,
              holderIsNineOrg: true,
              holderPersonId: true,
              holderDivergent: true,
              declaredAt: true,
              declaredByPerson: { select: { name: true } },
            },
          },
          financialClosures: {
            orderBy: [{ closedAt: 'desc' }, { version: 'desc' }],
            select: {
              id: true,
              teamId: true,
              version: true,
              closedAt: true,
              reviewOpen: true,
              artistDocumentId: true,
              artistPayeePersonId: true,
              closedByPerson: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const candidates: NotificationCandidate[] = [];

  for (const deal of deals) {
    const dealTotal = resolveDealTotal({
      priceMode: deal.priceMode,
      packageComposition: deal.packageComposition,
      packageTotalCents: deal.packageTotalCents,
      packageFeeCents: deal.packageFeeCents,
      packageLogisticsCents: deal.packageLogisticsCents,
      shows: deal.shows.map(s => ({
        phase: resolveEffectiveShowPhase(s, today),
        priceCents: s.priceCents,
        feeCents: s.feeCents,
        logisticsCents: s.logisticsCents,
        pricingComposition: s.pricingComposition,
      })),
    }).total;

    const allCanceled =
      deal.shows.length > 0 && deal.shows.every(s => resolveEffectiveShowPhase(s, today) === 'CANCELED');

    const receiptAccount = computeDealReceiptAccount({
      dealTotalCents: dealTotal,
      showIds: deal.shows.map(s => s.id),
      allCanceled,
      installments: deal.installments,
      signals: deal.evidences
        .filter(ev => ev.amountCents !== null && ev.paidAt !== null)
        .map(ev => ({
          id: ev.id,
          amountCents: ev.amountCents!,
          paidAt: ev.paidAt!,
          scopeShowIds: ev.scopes.map(sc => sc.showId),
          latestConferenceStatus: ev.checkStatus,
          latestConferenceNote: null,
        })),
      receipts: deal.receipts.map(r => ({
        id: r.id,
        kind: r.kind,
        amountCents: r.amountCents,
        receivedAt: r.receivedAt,
        book: r.book,
        holderIsNineOrg: r.holderIsNineOrg,
        holderPersonId: r.holderPersonId,
        holderTeamId: r.holderTeamId,
        holderName: null,
        signalEvidenceId: r.signalEvidenceId,
        installmentId: r.installmentId,
        originShowId: r.originShowId,
        splitGroupId: r.splitGroupId,
        note: null,
        voided: false,
        attributions: parseMoneyMap(r.attributions[0]?.values),
      })),
    });

    const canSeeDealFinance = (s: typeof deal.shows[number]): boolean => {
      const finTeamId = financeNotificationTeam(s);
      if (isGlobalAdmin) return true;
      return Boolean(activeTeamId && finTeamId === activeTeamId && teamFinArtists.has(s.artistId));
    };
    const canSeeDealCommercial = (s: typeof deal.shows[number]): boolean => {
      if (isGlobalAdmin) return true;
      if (!activeTeamId) return false;
      return deal.teamId === activeTeamId && canReadShowCommercial(session.identity, activeTeamId, deal, s);
    };
    const hasFullDealScope =
      isGlobalAdmin || (deal.shows.length > 0 && deal.shows.every(s => canSeeDealFinance(s) || canSeeDealCommercial(s)));

    // 1) Sinais comerciais (pendente de conferência / não localizado)
    for (const sig of receiptAccount.signals) {
      if (sig.status === 'CONFIRMED') continue; // Fato real resolvido -> não mantém pendência falsa!
      const rawEv = deal.evidences.find(e => e.id === sig.evidenceId);
      const scopedShows = deal.shows.filter(s => sig.scopeShowIds.includes(s.id));
      const finShow = scopedShows.find(s => canSeeDealFinance(s)) ?? null;
      const commShow = scopedShows.find(s => canSeeDealCommercial(s)) ?? null;
      if (!finShow && !commShow) continue;

      const isMissing = sig.status === 'MISSING';
      const targetShow = finShow ?? commShow!;
      const href = finShow && canOpenShowFinance(session.identity, activeTeamId, toProductionAuthShow({ ...finShow, deal }, today))
        ? `/financeiro/${finShow.id}`
        : commShow
          ? `/comercial/${deal.id}`
          : null;

      candidates.push({
        eventKey: `signal:${sig.evidenceId}:${sig.status}`,
        category: finShow ? 'FINANCE' : 'COMMERCIAL',
        urgency: isMissing ? 'urgent' : 'action',
        title: isMissing ? 'Sinal não localizado' : 'Sinal aguardando conferência',
        contextLabel: `${targetShow.artist.name} · ${targetShow.title}`,
        reason: isMissing
          ? 'O Financeiro marcou o sinal informado como não localizado. Verifique o comprovante ou regularize com o contratante.'
          : 'Há um sinal informado no Comercial aguardando conferência financeira.',
        actorName: rawEv?.recordedByPerson?.name ?? deal.owner.name,
        occurredAt: rawEv?.recordedAt ? todaySaoPaulo(rawEv.recordedAt) : sig.paidAt,
        dueDate: null,
        href,
        resolved: false,
        safeEmailSubject: isMissing
          ? 'Pendência de sinal não localizado'
          : 'Sinal informado aguardando conferência',
        safeEmailSummary: `Apresentação "${targetShow.artist.name}" requer verificação de sinal no Nine Shows.`,
      });
    }

    // 2) Parcelas conhecidas próximas ou vencidas (somente se escopo integral do acordo — CF01/NT04!)
    const confirmedAnchor = deal.shows.find(s => s.confirmedEvidenceId && ['ACTIVE', 'HISTORICAL', 'POSTPONED'].includes(resolveEffectiveShowPhase(s, today)));
    if (hasFullDealScope && !allCanceled && confirmedAnchor && (receiptAccount.dealRemainingCents === null || receiptAccount.dealRemainingCents > 0n)) {
      const anchorShow = confirmedAnchor;
      for (const inst of receiptAccount.installments) {
        if (!inst.dueDate || inst.dueDate > soonCutoff) continue;
        if (inst.remainingCents !== null && inst.remainingCents <= 0n) continue; // Já quitada!
        const overdue = inst.dueDate < today;
        const canFin = anchorShow ? canSeeDealFinance(anchorShow) : isGlobalAdmin;
        const instValue = inst.remainingCents !== null ? formatCents(inst.remainingCents) : (inst.scheduledCents !== null ? formatCents(inst.scheduledCents) : 'valor a definir');
        const instDueBr = formatCivilDate(inst.dueDate);
        candidates.push({
          eventKey: `installment:${inst.id}:${overdue ? 'overdue' : 'due'}`,
          category: canFin ? 'FINANCE' : 'COMMERCIAL',
          urgency: overdue ? 'urgent' : 'action',
          title: overdue
            ? `${inst.position}ª parcela vencida · ${instDueBr} (${instValue})`
            : `${inst.position}ª parcela vence em ${instDueBr} (${instValue})`,
          contextLabel: deal.shows.length > 1
            ? `Pacote (${deal.shows.length} apresentações)`
            : `${anchorShow.artist.name} · ${anchorShow.title}`,
          reason: overdue
            ? `${inst.position}ª parcela com vencimento em ${instDueBr} e saldo em aberto de ${instValue}.`
            : `${inst.position}ª parcela prevista para ${instDueBr} no valor de ${instValue}.`,
          actorName: deal.owner.name,
          occurredAt: null,
          dueDate: inst.dueDate,
          href: canFin && anchorShow ? `/financeiro/${anchorShow.id}` : `/comercial/${deal.id}`,
          resolved: false,
          safeEmailSubject: overdue ? 'Parcela vencida no Nine Shows' : 'Parcela próxima do vencimento',
          safeEmailSummary: 'Confira o vencimento e a conciliação da parcela no ambiente autenticado.',
        });
      }
    }

    // 3) Eventos por apresentação (deduplicados por pessoa mesmo com múltiplos papéis!)
    for (const s of deal.shows) {
      const finTeamId = financeNotificationTeam(s);
      const effPhase = resolveEffectiveShowPhase(s, today);
      const finAllowed = canSeeDealFinance(s);
      const commAllowed = canSeeDealCommercial(s);
      const subject = toProductionAuthShow({ ...s, deal }, today);
      const available = canClaimProduction(session.identity, activeTeamId, subject, s.productionDeliveries);
      const prodAllowed = isGlobalAdmin || ((hasProducerRole || hasManagerRole) &&
        canOpenShowProduction(session.identity, activeTeamId, subject) &&
        (artistsForAction(session.identity, activeTeamId, 'production.assign').includes(s.artistId) ||
          (s.productionResponsiblePersonId === personId && s.productionTeamId === activeTeamId &&
            artistsForAction(session.identity, activeTeamId, 'production.operate').includes(s.artistId))));
      const artistAllowed = Boolean(
        activeTeamId && s.artist.personId === personId && ownArtists.has(s.artistId),
      );
      const ownArtistManagement = Boolean(activeTeamId && s.artistTeamId === activeTeamId &&
        membershipsAt(session.identity, activeTeamId).some(m => m.role === 'MANAGER' && m.artists.some(a => a.artistId === s.artistId)));
      const assignAllowed = canAssignProduction(session.identity, activeTeamId, subject);
      if (!available && !finAllowed && !commAllowed && !prodAllowed && !artistAllowed && !ownArtistManagement && !assignAllowed) continue;

      // UX90-01: show confirmado com Produção e/ou Financeiro ainda A definir -> pendência acionável para ADMIN/Gestão autorizada.
      if (
        assignAllowed &&
        s.confirmedEvidenceId &&
        effPhase === 'ACTIVE' &&
        (s.productionMode === 'UNASSIGNED' || s.financeMode === 'UNASSIGNED')
      ) {
        const missingAxes = [
          s.productionMode === 'UNASSIGNED' ? 'Produção' : null,
          s.financeMode === 'UNASSIGNED' ? 'Financeiro' : null,
        ].filter(Boolean);
        const hasPendingSig = receiptAccount.signals.some(
          sig => sig.scopeShowIds.includes(s.id) && sig.status === 'PENDING',
        );
        candidates.push({
          eventKey: `responsibility.pending:${s.id}:${s.productionMode}:${s.financeMode}`,
          category: s.productionMode === 'UNASSIGNED' ? 'PRODUCTION' : 'FINANCE',
          urgency: hasPendingSig ? 'urgent' : 'action',
          title: `Definir responsabilidade: ${missingAxes.join(' e ')}`,
          contextLabel: `${s.artist.name} · ${s.title}`,
          reason: `Apresentação confirmada com ${missingAxes.join(' e ')} a definir. Atribua a equipe responsável para liberar a operação${hasPendingSig ? ' e a conferência de sinal' : ''}.`,
          actorName: deal.owner.name,
          occurredAt: s.confirmedAt ? todaySaoPaulo(s.confirmedAt) : null,
          dueDate: s.commercialDate,
          href: `/producao/${s.id}`,
          resolved: false,
          safeEmailSubject: 'Show confirmado aguarda definição de responsabilidade',
          safeEmailSummary: `A apresentação de "${s.artist.name}" foi confirmada e aguarda definição operacional no Nine Shows.`,
        });
      }

      const latestClosure = s.financialClosures.find(c => c.teamId === finTeamId) ?? null;

      // 3a) Alteração relevante de fase (cancelado / adiado / confirmado)
      if (effPhase === 'CANCELED' && (finAllowed || commAllowed || prodAllowed || artistAllowed)) {
        candidates.push({
          eventKey: `show.phase:${s.id}:CANCELED`,
          category: artistAllowed && !finAllowed && !commAllowed ? 'ARTIST' : finAllowed ? 'FINANCE' : 'COMMERCIAL',
          urgency: 'urgent',
          title: 'Apresentação cancelada',
          contextLabel: `${s.artist.name} · ${s.title}`,
          reason: finAllowed
            ? 'Apresentação cancelada. Confirme retenção, devolução ou resolução financeira quando houver movimentação.'
            : 'Esta apresentação consta como cancelada na agenda.',
          actorName: null,
          occurredAt: todaySaoPaulo(s.updatedAt),
          dueDate: s.commercialDate,
          href: finAllowed
            ? `/financeiro/${s.id}`
            : commAllowed
              ? `/comercial/${deal.id}`
              : prodAllowed
                ? `/producao/${s.id}`
                : `/agenda${s.commercialDate ? '?data=' + s.commercialDate : ''}`,
          resolved: !finAllowed, // Financeiro mantém alerta acionável até resolução; demais papéis = ciência
          safeEmailSubject: 'Apresentação cancelada na agenda',
          safeEmailSummary: `A apresentação de "${s.artist.name}" foi atualizada para cancelada.`,
        });
      } else if (effPhase === 'POSTPONED' && (finAllowed || commAllowed || prodAllowed || artistAllowed)) {
        candidates.push({
          eventKey: `show.phase:${s.id}:POSTPONED`,
          category: artistAllowed && !commAllowed && !prodAllowed ? 'ARTIST' : prodAllowed && !commAllowed ? 'PRODUCTION' : 'COMMERCIAL',
          urgency: 'urgent',
          title: 'Apresentação adiada',
          contextLabel: `${s.artist.name} · ${s.title}`,
          reason: 'A data comercial foi alterada ou marcada como adiada. Confira agenda e alinhamentos operacionais.',
          actorName: null,
          occurredAt: todaySaoPaulo(s.updatedAt),
          dueDate: s.commercialDate,
          href: prodAllowed && !commAllowed
            ? `/producao/${s.id}`
            : commAllowed
              ? `/comercial/${deal.id}`
              : `/agenda${s.commercialDate ? '?data=' + s.commercialDate : ''}`,
          resolved: true,
          safeEmailSubject: 'Apresentação adiada na agenda',
          safeEmailSummary: `A apresentação de "${s.artist.name}" recebeu atualização de adiamento.`,
        });
      } else if (s.confirmedEvidenceId && effPhase === 'ACTIVE') {
        // Deduplica: se a pessoa é vendedora + produtora, recebe UMA ciência contextualizada!
        candidates.push({
          eventKey: `show.confirmed:${s.id}`,
          category: available || (prodAllowed && !finAllowed && !commAllowed) ? 'PRODUCTION' : artistAllowed && !finAllowed && !commAllowed ? 'ARTIST' : 'COMMERCIAL',
          urgency: available ? 'action' : 'info',
          title: 'Show confirmado',
          contextLabel: `${s.artist.name} · ${s.title}`,
          reason: available ? 'Produção em aberto. Assuma se você foi designado para este show.' : prodAllowed
            ? 'Apresentação confirmada e disponível para organização da Produção.'
            : 'Apresentação confirmada na agenda.',
          actorName: commAllowed ? deal.owner.name : null,
          occurredAt: s.confirmedAt ? todaySaoPaulo(s.confirmedAt) : null,
          dueDate: s.commercialDate,
          href: available ? `/producao?focus=${s.id}#disponivel-${s.id}` : prodAllowed
            ? `/producao/${s.id}`
            : finAllowed
              ? `/financeiro/${s.id}`
              : commAllowed || ownArtistManagement
                ? `/comercial/${deal.id}`
                : `/agenda${s.commercialDate ? '?data=' + s.commercialDate : ''}`,
          resolved: !available,
          safeEmailSubject: 'Apresentação confirmada no Nine Shows',
          safeEmailSummary: `Há uma apresentação confirmada para "${s.artist.name}".`,
        });
      }

      // 3b) Prestação de contas entregue aguardando conferência/fechamento financeiro (+ complemento/remoção tardia V97 R03)
      const delivery = deliveryForReview(s, s.productionDeliveries);
      if (finAllowed && delivery && (!latestClosure || latestClosure.reviewOpen)) {
        const postSummary = summarizePostDeliveryChanges(
          delivery.deliveredAt,
          delivery.teamId,
          s.productionEntries,
          s.productionHistoryEvents.map(h => ({
            at: h.at,
            teamId: h.teamId,
            entryId: h.entryId,
            label: h.label,
            actorName: h.actorPerson.name,
          })),
        );
        if (postSummary.totalCount > 0 && postSummary.latestAt) {
          const detailText = describePostDeliveryChanges(postSummary);
          const onlyRemoved = postSummary.removedCount > 0 && postSummary.addedCount === 0 && postSummary.editedCount === 0;
          candidates.push({
            eventKey: `delivery.late:${delivery.id}:${postSummary.latestAt.toISOString().slice(0, 19)}:${postSummary.totalCount}:${postSummary.removedCount}`,
            category: 'FINANCE',
            urgency: 'action',
            title: onlyRemoved
              ? 'Retirada tardia na Produção após entrega'
              : 'Complemento tardio após entrega da Produção',
            contextLabel: `${s.artist.name} · ${s.title}`,
            reason: `Após a entrega original: ${detailText}. Confira os custos atualizados antes do fechamento.`,
            actorName: postSummary.latestActorName,
            occurredAt: todaySaoPaulo(postSummary.latestAt),
            dueDate: s.commercialDate,
            href: `/financeiro/${s.id}`,
            resolved: false,
            safeEmailSubject: onlyRemoved
              ? 'Custo retirado na prestação após entrega'
              : 'Ajuste na prestação de Produção após entrega',
            safeEmailSummary: `A prestação de "${s.artist.name}" teve alterações após a entrega original.`,
          });
        }
        candidates.push({
          eventKey: `delivery.review:${delivery.id}`,
          category: 'FINANCE',
          urgency: 'action',
          title: 'Prestação entregue para revisão financeira',
          contextLabel: `${s.artist.name} · ${s.title}`,
          reason: latestClosure?.reviewOpen
            ? 'Revisão financeira aberta após entrega da Produção.'
            : 'A Produção concluiu a prestação de contas. Revise custos, recebimentos e fechamento.',
          actorName: delivery.deliveredByPerson.name,
          occurredAt: todaySaoPaulo(delivery.deliveredAt),
          dueDate: s.commercialDate,
          href: `/financeiro/${s.id}`,
          resolved: false,
          safeEmailSubject: 'Prestação de contas entregue',
          safeEmailSummary: `A Produção entregou a prestação da apresentação "${s.artist.name}".`,
        });
      }

      // 3c) Taxa Nine Shows de equipe externa (declarada / não localizada)
      const isExternalManaged = (s.financeMode === 'EXTERNAL' && !!finTeamId) || s.teamFeeEntries.length > 0;
      if (isExternalManaged && (isNineFinance || (activeTeamId && teamFinArtists.has(s.artistId) && teamFeeDebtor(s) === activeTeamId))) {
        const tfRule = s.teamFeeRules[0]
          ? {
              mode: s.teamFeeRules[0].mode,
              fixedAmountCents: s.teamFeeRules[0].fixedAmountCents,
              percentUnits: s.teamFeeRules[0].percentUnits,
              debtorTeamId: teamFeeDebtor(s),
              source: 'SHOW_OVERRIDE' as const,
            }
          : null;
        const tfSummary = computeTeamFeeSummary(
          tfRule,
          s.feeCents ?? s.priceCents,
          s.teamFeeEntries.filter(e => e.debtorTeamId === teamFeeDebtor(s)).map(e => ({
            id: e.id,
            amountCents: e.amountCents,
            status: e.status,
            conferenceStatus: e.conferenceStatus,
            holderIsNineOrg: e.holderIsNineOrg,
            holderPersonId: e.holderPersonId,
            holderDivergent: e.holderDivergent,
            voided: false,
          })),
          true,
        );
        if (tfSummary.applicable && (tfSummary.notLocatedPendingCents > 0n || tfSummary.declaredPendingCents > 0n)) {
          const notLoc = tfSummary.notLocatedPendingCents > 0n;
          const latestEntry = s.teamFeeEntries.find(e => e.debtorTeamId === teamFeeDebtor(s));
          candidates.push({
            eventKey: `teamfee:${s.id}:${notLoc ? 'NOT_LOCATED' : 'DECLARED'}`,
            category: 'TEAM_FEE',
            urgency: notLoc ? 'urgent' : 'action',
            title: notLoc ? 'Taxa externa não localizada' : 'Taxa externa aguardando conferência',
            contextLabel: `${s.artist.name} · ${s.title}`,
            reason: notLoc
              ? 'Pagamento de taxa externa marcado como não localizado. Confira o comprovante.'
              : 'Equipe externa informou pagamento de taxa Nine Shows para conferência.',
            actorName: latestEntry?.declaredByPerson?.name ?? null,
            occurredAt: latestEntry ? todaySaoPaulo(latestEntry.declaredAt) : null,
            dueDate: s.commercialDate,
            href: isNineFinance && !finAllowed ? '/financeiro?aba=taxas' : `/financeiro/${s.id}`,
            resolved: false,
            safeEmailSubject: notLoc ? 'Taxa externa não localizada' : 'Taxa externa informada',
            safeEmailSummary: `Atualização de taxa referente à apresentação de "${s.artist.name}".`,
          });
        }
      }

      // 3d) Demonstrativo fechado do Artista disponível
      const statement = s.financialClosures.find(c => c.artistDocumentId && c.artistPayeePersonId === personId);
      if (artistAllowed && statement?.artistDocumentId) {
        candidates.push({
          eventKey: `statement:${statement.id}`,
          category: 'ARTIST',
          urgency: 'info',
          title: `Demonstrativo fechado v${statement.version} disponível`,
          contextLabel: `${s.artist.name} · ${s.title}`,
          reason: 'O demonstrativo PDF desta apresentação está pronto para consulta.',
          actorName: statement.closedByPerson.name,
          occurredAt: todaySaoPaulo(statement.closedAt),
          dueDate: s.commercialDate,
          href: `/api/foundation/documents/${statement.artistDocumentId}`,
          resolved: true,
          safeEmailSubject: `Demonstrativo v${statement.version} disponível`,
          safeEmailSummary: `O demonstrativo fechado da apresentação "${s.artist.name}" está disponível no sistema.`,
        });
      }
    }
  }

  // V97.1 R12 + V98 R04 (S66/S68): solicitações pendentes de acesso a cliente duplicado (somente ADMIN Nine)
  if (session.identity.nineAdmin) {
    const reqWhere = {
      status: 'PENDING',
      team: participant,
      ...(activeTeamId ? { teamId: activeTeamId } : {}),
    };
    const [pendingTotal, pendingClientReqs] = await Promise.all([
      tx.clientAccessRequest.count({ where: reqWhere }),
      tx.clientAccessRequest.findMany({
        where: reqWhere,
        select: {
          id: true,
          createdAt: true,
          reason: true,
          client: { select: { id: true, name: true } },
          requesterPerson: { select: { name: true } },
          team: { select: { name: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 30,
      }),
    ]);
    for (const req of pendingClientReqs) {
      candidates.push({
        eventKey: `client.access.request:${req.id}`,
        category: 'COMMERCIAL',
        urgency: 'action',
        title: 'Solicitação de acesso a cliente já cadastrado',
        contextLabel: `${req.client.name} · ${req.team.name}`,
        reason: `${req.requesterPerson.name} solicitou liberação de carteira para este cliente.${req.reason ? ` Motivo: ${req.reason}` : ''}`,
        actorName: req.requesterPerson.name,
        occurredAt: todaySaoPaulo(req.createdAt),
        dueDate: null,
        href: '/clientes',
        resolved: false,
        safeEmailSubject: 'Solicitação de acesso a cliente pendente',
        safeEmailSummary: 'Há uma solicitação administrativa pendente de aprovação na área Comercial.',
      });
    }
    if (pendingTotal > pendingClientReqs.length) {
      const remaining = pendingTotal - pendingClientReqs.length;
      candidates.push({
        eventKey: `client.access.overflow:${activeTeamId ?? 'all'}`,
        category: 'COMMERCIAL',
        urgency: 'action',
        title: `Mais ${remaining} solicitações de acesso à carteira pendentes`,
        contextLabel: `${pendingTotal} solicitações pendentes no total`,
        reason: 'Abra Clientes para revisar e paginar todas as solicitações pendentes.',
        actorName: 'Sistema',
        occurredAt: today,
        dueDate: null,
        href: '/clientes',
        resolved: false,
        safeEmailSubject: 'Solicitações de acesso à carteira pendentes',
        safeEmailSummary: 'Existem solicitações adicionais de acesso à carteira aguardando revisão.',
      });
    }
  }

  return dedupAndRankCandidates(candidates);
}

export async function listNotifications(
  tx: Tx,
  session: Session,
  opts: { filter?: string | null; category?: string | null; q?: string | null } = {},
) {
  if (!session.identity.active) throw forbidden();
  const candidates = await deriveNotificationCandidates(tx, session);
  const personId = session.identity.personId;
  const keys = candidates.map(c => c.eventKey);

  const canSeeMockLab = session.identity.nineAdmin && process.env.E7_SYNTHETIC === 'yes';

  const [reads, deliveries] = keys.length
    ? await Promise.all([
        tx.notificationRead.findMany({
          where: { personId, eventKey: { in: keys } },
          select: { eventKey: true },
        }),
        canSeeMockLab
          ? tx.notificationDelivery.findMany({
              where: { personId, eventKey: { in: keys }, channel: 'EMAIL_MOCK' },
              select: { eventKey: true, status: true, attempts: true, lastError: true },
            })
          : Promise.resolve([]),
      ])
    : [[], []];

  const readSet = new Set(reads.map(r => r.eventKey));
  const deliveryMap = new Map(deliveries.map(d => [d.eventKey, d]));

  const allItems: NotificationItem[] = candidates.map(c => {
    const del = canSeeMockLab ? deliveryMap.get(c.eventKey) : undefined;
    return {
      ...c,
      read: readSet.has(c.eventKey),
      deliveryStatus: canSeeMockLab ? (del?.status ?? null) : null,
      deliveryAttempts: canSeeMockLab ? (del?.attempts ?? 0) : 0,
      deliveryError: canSeeMockLab ? (del?.lastError ?? null) : null,
    };
  });

  const unreadCount = allItems.filter(i => !i.read).length;
  const pendingCount = allItems.filter(i => !i.resolved).length;
  const urgentCount = allItems.filter(i => !i.resolved && i.urgency === 'urgent').length;

  return {
    items: filterNotifications(allItems, opts),
    counts: {
      total: allItems.length,
      unread: unreadCount,
      pending: pendingCount,
      urgent: urgentCount,
    },
  };
}

export async function getUnreadNotificationBadge(tx: Tx, session: Session): Promise<{ unread: number; pending: number }> {
  if (!session.identity.active) return { unread: 0, pending: 0 };
  const result = await listNotifications(tx, session);
  return { unread: result.counts.unread, pending: result.counts.pending };
}

export async function setNotificationReadState(
  tx: Tx,
  session: Session,
  cmd: { eventKey: string; read: boolean },
) {
  if (!session.identity.active) throw forbidden();
  const candidates = await deriveNotificationCandidates(tx, session);
  if (!candidates.some(c => c.eventKey === cmd.eventKey)) {
    throw missing();
  }
  const personId = session.identity.personId;
  if (cmd.read) {
    await tx.notificationRead.upsert({
      where: { personId_eventKey: { personId, eventKey: cmd.eventKey } },
      update: { readAt: new Date() },
      create: { personId, eventKey: cmd.eventKey },
    });
  } else {
    await tx.notificationRead.deleteMany({ where: { personId, eventKey: cmd.eventKey } });
  }
  return { ok: true, eventKey: cmd.eventKey, read: cmd.read };
}

export async function markAllNotificationsRead(tx: Tx, session: Session) {
  if (!session.identity.active) throw forbidden();
  const candidates = await deriveNotificationCandidates(tx, session);
  const personId = session.identity.personId;
  for (const c of candidates) {
    await tx.notificationRead.upsert({
      where: { personId_eventKey: { personId, eventKey: c.eventKey } },
      update: { readAt: new Date() },
      create: { personId, eventKey: c.eventKey },
    });
  }
  return { ok: true, count: candidates.length };
}

function assertAdminMockEmailAllowed(session: Session) {
  if (!session.identity.active || !session.identity.nineAdmin) throw forbidden();
  if (process.env.E7_SYNTHETIC !== 'yes') {
    throw new Problem(403, 'O ensaio local EMAIL_MOCK é restrito ao ambiente sintético e a ADMIN Nine.');
  }
}

/**
 * Sincronização idempotente do ensaio local EMAIL_MOCK (restrita a ADMIN Nine em ambiente sintético).
 * Falhas simuladas são registradas para retentativa sem bloquear nenhuma operação de negócio.
 */
export async function syncMockEmailOutbox(
  tx: Tx,
  session: Session,
  opts: {
    simulateFailureEventKey?: string | null;
    targetPersonId?: string | null;
    targetTeamId?: string | null;
  } = {},
) {
  assertAdminMockEmailAllowed(session);
  const targetSession = opts.targetPersonId
    ? await loadReadOnlyPersonSession(tx, opts.targetPersonId, opts.targetTeamId ?? null)
    : session;
  if (!targetSession) throw missing();
  const candidates = await deriveNotificationCandidates(tx, targetSession);
  const personId = targetSession.identity.personId;
  let sent = 0;
  let failed = 0;
  let skippedExisting = 0;

  for (const c of candidates) {
    const existing = await tx.notificationDelivery.findUnique({
      where: {
        eventKey_personId_channel: { eventKey: c.eventKey, personId, channel: 'EMAIL_MOCK' },
      },
      select: { id: true, status: true, attempts: true },
    });
    if (existing && (existing.status === 'SENT_MOCK' || existing.status === 'SKIPPED_REVOKED')) {
      skippedExisting += 1;
      continue;
    }
    const payload = buildSafeMockEmailPayload(c);
    const shouldFail = Boolean(opts.simulateFailureEventKey && opts.simulateFailureEventKey === c.eventKey);
    if (existing) {
      await tx.notificationDelivery.update({
        where: { id: existing.id },
        data: {
          subject: payload.subject,
          linkPath: payload.linkPath,
          payload,
          attempts: { increment: 1 },
          status: shouldFail ? 'FAILED' : 'SENT_MOCK',
          lastError: shouldFail ? 'Falha transitória simulada (laboratório EMAIL_MOCK).' : null,
          sentAt: shouldFail ? null : new Date(),
        },
      });
    } else {
      await tx.notificationDelivery.create({
        data: {
          eventKey: c.eventKey,
          personId,
          channel: 'EMAIL_MOCK',
          subject: payload.subject,
          linkPath: payload.linkPath,
          payload,
          attempts: 1,
          status: shouldFail ? 'FAILED' : 'SENT_MOCK',
          lastError: shouldFail ? 'Falha transitória simulada (laboratório EMAIL_MOCK).' : null,
          sentAt: shouldFail ? null : new Date(),
        },
      });
    }
    if (shouldFail) failed += 1;
    else sent += 1;
  }

  return { ok: true, sent, failed, skippedExisting };
}

export async function retryMockEmailDelivery(
  tx: Tx,
  session: Session,
  cmd: { eventKey: string; targetPersonId?: string | null; targetTeamId?: string | null },
) {
  assertAdminMockEmailAllowed(session);
  const personId = cmd.targetPersonId ?? session.identity.personId;
  const existing = await tx.notificationDelivery.findUnique({
    where: {
      eventKey_personId_channel: { eventKey: cmd.eventKey, personId, channel: 'EMAIL_MOCK' },
    },
  });
  if (!existing) throw missing();
  if (existing.status === 'SENT_MOCK') {
    return { ok: true, status: 'SENT_MOCK', attempts: existing.attempts, idempotent: true };
  }
  // Revalida autorização atual ANTES de reenviar (NT04: revogação impede novo envio!)
  const targetSession = cmd.targetPersonId
    ? await loadReadOnlyPersonSession(tx, cmd.targetPersonId, cmd.targetTeamId ?? null)
    : session;
  const candidates = targetSession ? await deriveNotificationCandidates(tx, targetSession) : [];
  const authorized = candidates.find(c => c.eventKey === cmd.eventKey);
  if (!authorized) {
    await tx.notificationDelivery.update({
      where: { id: existing.id },
      data: {
        status: 'SKIPPED_REVOKED',
        attempts: { increment: 1 },
        lastError: 'Acesso revogado ou fora do escopo atual antes do reenvio.',
      },
    });
    return { ok: true, status: 'SKIPPED_REVOKED', attempts: existing.attempts + 1, idempotent: false };
  }

  const payload = buildSafeMockEmailPayload(authorized);
  await tx.notificationDelivery.update({
    where: { id: existing.id },
    data: {
      subject: payload.subject,
      linkPath: payload.linkPath,
      payload,
      status: 'SENT_MOCK',
      attempts: { increment: 1 },
      lastError: null,
      sentAt: new Date(),
    },
  });
  return { ok: true, status: 'SENT_MOCK', attempts: existing.attempts + 1, idempotent: false };
}
