import {
  ARTISTS,
  DEMO_DAY,
  ROLES,
  agreementValue,
  commercialValue,
  effectiveDate,
  formatDate,
  isDate,
  money,
  priceGroups,
} from './domain.mjs';
import { actorTeamId, economic, individual } from './economics.mjs';
import {
  activeEntries,
  activePayments,
  balance as costBalance,
  canOpenProduction,
  entryName,
  externalDue,
  knownPreviouslyPaid,
  productionRecord,
  receiver as costReceiver,
} from './production.mjs';
import {
  accountReceipts,
  receiptCustodianTeamId,
  receiptKey,
} from './receipts.mjs';
import { dealTeamPosition, position } from './settlement.mjs';
import { teamFeeSummary } from './team-fees.mjs';
import {
  NINE_TEAM_ID,
  actorArtistAuthorized,
  artistTeamId,
  canOpenShowFinance,
  canOpenShowProduction,
  findPerson,
  isShowParticipating,
  resolveActor,
  showBelongsToExternalTeam,
  showClosuresForTeam,
  showFinanceTeamId,
  teamName,
} from './teams.mjs';

export const REPORT_TABS = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'commercial', label: 'Comercial' },
  { id: 'artists', label: 'Artistas' },
  { id: 'finance', label: 'Financeiro' },
  { id: 'costs', label: 'Custos e distribuição' },
];

export const VIEW_MODE_LABELS = {
  institutional: 'Visão institucional Nine',
  team: 'Visão da equipe',
  seller: 'Minha visão · Vendedor',
  artist: 'Minha visão · Artista',
  producer: 'Minha visão · Produtor',
  finance: 'Visão operacional · Financeiro',
};

export const SCOPE_OPTIONS_ADMIN = [
  ['full', 'Artistas full · Nine'],
  ['external_intermediated', 'Intermediação externa Nine'],
  ['external_accompanied', 'Acompanhamento externo'],
  ['external', 'Todas as externas'],
  ['all', 'Todas as operações'],
];

const MONTHS_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const norm = (x) =>
  String(x ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');

const isoDate = (d) => d.toISOString().slice(0, 10);
const addDaysIso = (d, n) => isoDate(new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000));
const spanDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000) + 1;
const endOfMonth = (ym) => isoDate(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)));
const priorYearDate = (d) => {
  const y = Number(d.slice(0, 4)) - 1;
  const m = Number(d.slice(5, 7));
  const dd = Number(d.slice(8, 10));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return isoDate(new Date(Date.UTC(y, m - 1, Math.min(dd, last))));
};

const bigSum = (list) => list.reduce((acc, v) => acc + BigInt(v ?? 0n), 0n);
const toBig = (v) => (v == null ? null : typeof v === 'bigint' ? v : BigInt(Math.round(Number(v))));

export function formatMoneyBig(v) {
  if (v == null) return 'Sem base';
  const b = typeof v === 'bigint' ? v : BigInt(Math.round(Number(v)));
  const sign = b < 0n ? '-' : '';
  const abs = b < 0n ? -b : b;
  return sign + money(Number(abs));
}

export function formatPercentTenths(tenths) {
  if (tenths == null) return 'Sem base';
  return (Number(tenths) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
}

export function formatMonthLabel(ym) {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return ym || '';
  const idx = Number(ym.slice(5, 7)) - 1;
  return (MONTHS_PT[idx] || ym) + ' ' + ym.slice(0, 4);
}

export function formatRangeLabel(range) {
  if (!range || !range[0] || !range[1]) return 'Todo o período';
  if (range[0] === '1900-01-01' && range[1] === '2999-12-31') return 'Todo o histórico e futuro';
  return formatDate(range[0]) + ' a ' + formatDate(range[1]);
}

function dateSlice(raw) {
  if (!raw) return null;
  const s = String(raw).slice(0, 10);
  return isDate(s) ? s : null;
}

function resolveObservationDate(state, overrideCutoff = null) {
  if (overrideCutoff && isDate(overrideCutoff)) return overrideCutoff;
  return DEMO_DAY;
}

/**
 * Determine which report view modes an actor is authorized to access (D07.6).
 */
export function availableViewModes(state, actor) {
  const ctx = state?.people ? resolveActor(state, actor) : legacyCtx(actor);
  if (!ctx.active) return [];
  const modes = [];
  if (ctx.isNineAdmin) {
    if (!ctx.isExternalCtx) {
      modes.push('institutional');
      if (ctx.isSeller) modes.push('seller');
      if (ctx.isProducer) modes.push('producer');
      if (ctx.isArtist) modes.push('artist');
    } else {
      modes.push('team');
    }
    return modes;
  }
  if (ctx.isExternalCtx) {
    if (ctx.isManager) modes.push('team');
    if (ctx.isFinance && !ctx.isManager) modes.push('finance');
    if (ctx.isProducer && !ctx.isManager) modes.push('producer');
    if (ctx.isArtist) modes.push('artist');
    return [...new Set(modes)];
  }
  if (ctx.isFinance) modes.push('finance');
  if (ctx.isSeller) modes.push('seller');
  if (ctx.isProducer) modes.push('producer');
  if (ctx.isArtist) modes.push('artist');
  return [...new Set(modes)];
}

export function canAccessReports(state, actor) {
  return availableViewModes(state, actor).length > 0;
}

export function allowedTabsForViewMode(viewMode) {
  if (viewMode === 'seller') {
    return REPORT_TABS.filter((t) => ['overview', 'commercial', 'artists'].includes(t.id));
  }
  if (viewMode === 'artist') {
    return REPORT_TABS.filter((t) => ['overview', 'artists', 'finance'].includes(t.id));
  }
  if (viewMode === 'producer') {
    return REPORT_TABS.filter((t) => ['overview', 'artists', 'costs'].includes(t.id));
  }
  if (viewMode === 'finance') {
    return REPORT_TABS.filter((t) => ['overview', 'finance', 'costs'].includes(t.id));
  }
  return REPORT_TABS;
}

/**
 * Explicit ADMIN Nine toggle for experimental commercial ranking sharing (D07.6).
 * Default is PRIVATE (false) unless explicitly enabled by ADMIN Nine.
 */
export function setCommercialRankingSharing(state, actor, enabled) {
  const ctx = state?.people ? resolveActor(state, actor) : legacyCtx(actor);
  if (!ctx.active || !ctx.isNineAdmin) {
    throw new Error('Apenas ADMIN Nine pode alterar o compartilhamento experimental do ranking comercial.');
  }
  state.reportSettings ??= {};
  state.reportSettings.shareCommercialRanking = Boolean(enabled);
  return state.reportSettings.shareCommercialRanking;
}

export function isCommercialRankingShared(state) {
  return Boolean(state?.reportSettings?.shareCommercialRanking === true);
}

function legacyCtx(actor) {
  const raw = typeof actor === 'object' && actor ? (actor.role || actor.id || '') : String(actor ?? '');
  const [roleKey, ctxPart] = raw.split('@');
  const r = ROLES[roleKey];
  if (!r) return { active: false, roles: [] };
  const isNineAdmin = Boolean(r.admin);
  const ctx = ctxPart || NINE_TEAM_ID;
  const isExternalCtx = ctx !== NINE_TEAM_ID;
  return {
    active: true,
    id: roleKey,
    personId: roleKey,
    roleKey,
    name: r.name,
    ctx,
    isExternalCtx,
    isNineAdmin,
    isManager: Boolean(r.manager || (roleKey === 'manager')),
    isSeller: Boolean(r.seller),
    isProducer: Boolean(r.producer),
    isFinance: Boolean(r.finance || roleKey === 'finance' || isNineAdmin),
    isArtist: Boolean(r.artist),
    artistName: r.artist || null,
    artistScopeMode: 'all',
    scopedArtists: [...ARTISTS],
    roles: [
      ...(isNineAdmin ? ['admin'] : []),
      ...(r.seller ? ['seller'] : []),
      ...(r.producer ? ['producer'] : []),
      ...(r.finance ? ['finance'] : []),
      ...(r.artist ? ['artist'] : []),
    ],
  };
}

function extractConfirmationDate(deal, show) {
  if (!show.confirmedWith) return null;
  const ev = (deal.evidence ?? []).find((e) => e.id === show.confirmedWith);
  if (ev) {
    if (ev.type === 'signal') return dateSlice(ev.paidAt || ev.date || ev.at);
    return dateSlice(ev.signedAt || ev.date || ev.at);
  }
  const fallback = (deal.evidence ?? []).find(
    (e) => (e.scope ?? []).includes(show.id) && (e.type === 'signal' || e.signed),
  );
  if (fallback) {
    return dateSlice(fallback.paidAt || fallback.signedAt || fallback.date || fallback.at);
  }
  return null;
}

function extractCancellationDate(show) {
  if (show.phase !== 'canceled') return null;
  if (show.canceledAt) return dateSlice(show.canceledAt);
  const hist = [...(show.history ?? [])]
    .reverse()
    .find((h) => /cancelad/i.test(String(h.label || '')));
  return dateSlice(hist?.at) || null;
}

function extractOutcomeDate(deal, show) {
  if (show.confirmedWith) return extractConfirmationDate(deal, show);
  if (show.phase === 'canceled') return extractCancellationDate(show) || dateSlice(show.date);
  if (show.phase === 'expired') {
    const hist = [...(show.history ?? [])]
      .reverse()
      .find((h) => /expirad/i.test(String(h.label || '')));
    return dateSlice(hist?.at) || dateSlice(show.date);
  }
  return dateSlice(show.date);
}

function parseVenueLocation(state, show) {
  const venue = (state.venues ?? []).find((v) => v.id === show.venueId);
  const venueName = venue?.name || show.venueName || 'Local não informado';
  const city = (show.city || venue?.city || '').trim() || 'Cidade não informada';
  const uf = (show.uf || venue?.state || venue?.uf || extractUf(city, venue?.address || show.address) || 'UF não informada').trim();
  return { venueId: venue?.id || '', venue: venueName, city, uf };
}

function extractUf(city, address) {
  const text = String(address || '') + ' ' + String(city || '');
  const m = text.match(/(?:^|[\s,/\-])(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/);
  return m ? m[1] : '';
}

function personDisplayName(state, id, fallback = '') {
  if (!id) return fallback || 'Não informado';
  const p = findPerson(state, id);
  if (p?.name) return p.name;
  if (state.receivers?.[id]?.name) return state.receivers[id].name;
  if (ROLES[id]?.name) return ROLES[id].name;
  if (id === 'nine-organization') return 'Nine Shows';
  return fallback || id;
}

function canonicalPersonId(state, id) {
  if (!id) return '';
  const p = findPerson(state, id);
  return p?.id || id;
}

function isShowAuthorizedForMode(state, actor, ctx, viewMode, deal, show) {
  if (state?.people && !isShowParticipating(state, show)) return false;
  if (viewMode === 'institutional') {
    return ctx.isNineAdmin && !ctx.isExternalCtx;
  }
  if (viewMode === 'team') {
    if (!ctx.isExternalCtx) return false;
    if (!showBelongsToExternalTeam(state, show, deal, ctx.ctx)) return false;
    return ctx.isNineAdmin || actorArtistAuthorized(ctx, show.artist);
  }
  if (viewMode === 'seller') {
    if (ctx.isExternalCtx) return false;
    const isExtSale = Boolean(
      deal.externalSale ||
        (deal.originTeamId && deal.originTeamId !== NINE_TEAM_ID) ||
        (show.commercialTeamId && show.commercialTeamId !== NINE_TEAM_ID),
    );
    if (isExtSale) return false;
    const ownerMatch = deal.owner === ctx.id || deal.owner === ctx.roleKey || deal.owner === ctx.personId;
    if (!ownerMatch) return false;
    return ctx.artistScopeMode === 'all' || actorArtistAuthorized(ctx, show.artist);
  }
  if (viewMode === 'artist') {
    return Boolean(ctx.isArtist && show.artist === ctx.artistName);
  }
  if (viewMode === 'producer') {
    return state?.people ? canOpenShowProduction(state, actor, show) : canOpenProduction(actor, show, state);
  }
  if (viewMode === 'finance') {
    if (state?.people) {
      if (canOpenShowFinance(state, actor, show)) return true;
      if (!ctx.isExternalCtx && show.confirmedWith) {
        const finTeam = showFinanceTeamId(state, show);
        if (finTeam !== NINE_TEAM_ID) {
          const fee = teamFeeSummary(state, deal, show);
          if (fee.applicable || fee.exempt) return true;
        }
      }
      return false;
    }
    return Boolean(show.confirmedWith);
  }
  return false;
}

/**
 * Single-pass canonical projection of the operational state for an authorized actor/viewMode.
 * Pure read-only: NEVER mutates state. Runs authorization BEFORE computing anything!
 */
export function buildReportProjection(state, actor, options = {}) {
  const ctx = state?.people ? resolveActor(state, actor) : legacyCtx(actor);
  const modes = availableViewModes(state, actor);
  if (!ctx.active || !modes.length) {
    return {
      authorized: false,
      ctx,
      viewMode: null,
      availableModes: [],
      cutoff: resolveObservationDate(state, options.cutoff),
      shows: [],
      deals: [],
      receipts: [],
      plans: [],
      transfers: [],
      transitPending: [],
      feesDue: [],
      feesPaid: [],
      feesOpen: [],
      taxesDue: [],
      taxesDeclared: [],
      taxesNotLocated: [],
      taxesPaid: [],
      taxesExcess: [],
      taxesOpen: [],
      commEstimated: [],
      commDue: [],
      commPaid: [],
      expensesPaid: [],
      expensesDue: [],
      sharesPaid: [],
      sharesProvisional: [],
      sharesClosed: [],
      refunds: [],
      closures: [],
      negotiations: [],
      rankingFacts: [],
      canSeeRanking: false,
      rankingIsAggregatedOnly: false,
    };
  }

  const viewMode = modes.includes(options.viewMode) ? options.viewMode : modes[0];
  const cutoff = resolveObservationDate(state, options.cutoff);
  const viewTeamId =
    viewMode === 'team' || ctx.isExternalCtx ? (ctx.ctx || actorTeamId(state, actor)) : NINE_TEAM_ID;
  const allowClients = ['institutional', 'team', 'seller'].includes(viewMode);
  const allowFinancials = ['institutional', 'team', 'finance', 'artist'].includes(viewMode);
  const allowCosts = ['institutional', 'team', 'finance', 'producer'].includes(viewMode);
  const allowSellers = ['institutional', 'seller'].includes(viewMode);

  const shows = [];
  const dealsMap = new Map();
  const receipts = [];
  const plans = [];
  const transfers = [];
  const transitPending = [];
  const feesDue = [];
  const feesPaid = [];
  const feesOpen = [];
  const taxesDue = [];
  const taxesDeclared = [];
  const taxesNotLocated = [];
  const taxesPaid = [];
  const taxesExcess = [];
  const taxesOpen = [];
  const commEstimated = [];
  const commDue = [];
  const commPaid = [];
  const expensesPaid = [];
  const expensesDue = [];
  const sharesPaid = [];
  const sharesProvisional = [];
  const sharesClosed = [];
  const refunds = [];
  const closures = [];
  const negotiations = [];

  const seenReceipts = new Set();
  const seenTransfers = new Set();
  const seenPlans = new Set();
  const seenDealIds = new Set();

  for (const deal of state.deals ?? []) {
    const authShows = (deal.shows ?? []).filter((s) =>
      isShowAuthorizedForMode(state, actor, ctx, viewMode, deal, s),
    );
    if (!authShows.length) continue;

    const clientObj = (state.clients ?? []).find((c) => c.id === deal.clientId);
    const clientName = allowClients ? (clientObj?.name || 'Contratante não informado') : '';
    const clientId = allowClients ? (clientObj?.id || deal.clientId || '') : '';

    const dealRecords = [];
    for (const show of authShows) {
      const finTeamId = showFinanceTeamId(state, show);
      const fallbackTeam = finTeamId || artistTeamId(state, show.artist) || NINE_TEAM_ID;
      const isNineManaged = finTeamId === NINE_TEAM_ID || (!finTeamId && fallbackTeam === NINE_TEAM_ID);
      const teamId = finTeamId || fallbackTeam;
      const tName = teamName(state, teamId);

      const isExternalSale = Boolean(
        deal.externalSale ||
          (deal.originTeamId && deal.originTeamId !== NINE_TEAM_ID) ||
          (show.commercialTeamId && show.commercialTeamId !== NINE_TEAM_ID),
      );
      const opCategory = isNineManaged
        ? 'full'
        : isExternalSale
          ? 'external_accompanied'
          : 'external_intermediated';

      const sellerId = isExternalSale ? '' : (deal.owner || '');
      const sellerName = isExternalSale
        ? 'Equipe externa'
        : allowSellers
          ? personDisplayName(state, deal.owner, deal.owner || 'Sem vendedor')
          : 'Autoria registrada';

      const saleDate = extractConfirmationDate(deal, show);
      const cancelDate = extractCancellationDate(show);
      const outcomeDate = extractOutcomeDate(deal, show);
      const showDate = dateSlice(effectiveDate(show) || show.date);
      const confirmedEver = Boolean(show.confirmedWith);
      const canceled = show.phase === 'canceled';
      const expired = show.phase === 'expired';
      const openNeg = show.phase === 'active' && !confirmedEver;
      const postponed = show.phase === 'postponed';

      const loc = parseVenueLocation(state, show);

      // Individual gross & cache without fictitious proration
      const indRaw = individual(deal, show);
      let gross = null;
      if (deal.shows.length === 1) {
        const v = indRaw ?? commercialValue(show) ?? deal.total;
        gross = v != null ? toBig(v) : null;
      } else if (indRaw != null) {
        gross = toBig(indRaw);
      }

      // Compute canonical position/economic ONLY for confirmed (or canceled-after-confirmation) shows
      let pos = null;
      let econ = null;
      let feeInfo = null;
      const relevantTeam = isNineManaged ? NINE_TEAM_ID : teamId;
      if (confirmedEver) {
        try {
          econ = economic(state, show.id, { viewTeamId: relevantTeam });
        } catch {
          econ = null;
        }
        if (allowFinancials || viewMode === 'seller' || viewMode === 'producer') {
          try {
            pos = position(state, show.id, { viewTeamId: relevantTeam });
          } catch {
            pos = null;
          }
        }
        feeInfo = teamFeeSummary(state, deal, show);
      }

      const rawCache =
        econ?.base != null
          ? econ.base
          : show.composition?.fee != null
            ? show.composition.fee
            : show.economicTerms?.at(-1)?.base ?? null;
      const cache = rawCache != null ? toBig(rawCache) : null;

      const teamClosureList = showClosuresForTeam(show, relevantTeam);
      const closedShow = teamClosureList.length > 0;
      const latestClosure = teamClosureList.at(-1) || null;
      const closeDate = dateSlice(latestClosure?.at);

      const rec = {
        id: show.id,
        dealId: deal.id,
        artist: show.artist,
        title: show.title,
        teamId,
        team: tName,
        isNineManaged,
        isExternalSale,
        opCategory,
        sellerId,
        seller: sellerName,
        clientId,
        client: clientName,
        city: loc.city,
        uf: loc.uf,
        venueId: loc.venueId,
        venue: loc.venue,
        saleDate,
        showDate,
        cancelDate,
        outcomeDate,
        closeDate,
        confirmedEver,
        canceled,
        expired,
        openNeg,
        postponed,
        phase: show.phase,
        gross,
        cache,
        isPackage: deal.shows.length > 1,
        closed: closedShow,
        closureVersion: latestClosure?.version || null,
        routeHash:
          viewMode === 'producer'
            ? '#producao/' + show.id
            : viewMode === 'artist'
              ? '#meus-shows'
              : viewMode === 'finance'
                ? '#financeiro/' + show.id
                : '#show/' + show.id,
        financeHash: '#financeiro/' + show.id,
        productionHash: '#producao/' + show.id,
      };
      shows.push(rec);
      dealRecords.push(rec);

      // Negotiation outcome tracking (D07.5)
      negotiations.push({
        show: rec,
        outcome: confirmedEver
          ? 'confirmed'
          : expired || canceled
            ? 'lost'
            : 'open',
        date: outcomeDate,
      });

      // Closures
      if (closedShow && closeDate) {
        closures.push({
          show: rec,
          date: closeDate,
          version: latestClosure.version,
          teamId: relevantTeam,
        });
      }

      // Fee Nine Shows (only for internal Nine-managed confirmed shows)
      if (allowFinancials && viewMode !== 'artist' && confirmedEver && isNineManaged && pos && !canceled) {
        const feeRow = pos.rows.find((r) => r.kind === 'fee');
        if (feeRow) {
          const dueAmt = feeRow.right?.amount ?? feeRow.forecast?.amount ?? null;
          feesDue.push({
            show: rec,
            amount: dueAmt != null ? toBig(dueAmt) : null,
            date: saleDate,
            kind: 'Fee Nine devido na coorte',
            extra: feeRow.rate ? 'Fee ' + feeRow.rate : 'Condição do Show',
          });
          const remAmt = feeRow.remaining != null ? toBig(feeRow.remaining) : (dueAmt != null ? toBig(dueAmt) - toBig(feeRow.paid ?? 0n) : null);
          if (remAmt == null || remAmt > 0n) {
            feesOpen.push({
              show: rec,
              amount: remAmt,
              date: saleDate,
              kind: 'Fee Nine pendente (posição vigente hoje)',
              extra: 'Posição vigente hoje para a coorte',
            });
          }
          for (const pay of feeRow.facts ?? []) {
            if (pay.voided) continue;
            feesPaid.push({
              show: rec,
              amount: toBig(pay.amount),
              date: dateSlice(pay.date || pay.paidAt || pay.at) || saleDate,
              kind: pay.settlementType === 'own_fee_settlement' ? 'Fee acertado (acerto interno)' : 'Fee pago',
              extra: pay.settlementType === 'own_fee_settlement' ? 'Acerto interno, não entrada bancária adicional' : personDisplayName(state, pay.recipient || pay.payeeId || feeRow.personId, 'Nine Shows'),
            });
          }
        }
      }

      // Team Fees (D05.5 — external shows with applicable fee; exempt NEVER creates R$ 0 obligation!)
      if (allowFinancials && viewMode !== 'artist' && confirmedEver && feeInfo?.applicable) {
        const allowThisFee =
          viewMode === 'institutional' ||
          viewMode === 'finance' ||
          (viewMode === 'team' && feeInfo.debtorTeamId === viewTeamId);
        if (allowThisFee && !canceled) {
          taxesDue.push({
            show: rec,
            amount: feeInfo.due != null ? toBig(feeInfo.due) : null,
            date: saleDate,
            kind: 'Taxa Nine devida na coorte',
            extra: feeInfo.ruleLabel + ' · ' + feeInfo.debtorTeamName,
          });
          if (feeInfo.declaredPending > 0n) {
            taxesDeclared.push({
              show: rec,
              amount: toBig(feeInfo.declaredPending),
              date: dateSlice(feeInfo.declaredEntries?.[0]?.date) || saleDate,
              kind: 'Taxa informada pela equipe (a conferir pela Nine)',
              extra: feeInfo.debtorTeamName + ' · não conta como receita confirmada Nine',
            });
          }
          if ((feeInfo.notLocatedPending ?? 0n) > 0n) {
            taxesNotLocated.push({
              show: rec,
              amount: toBig(feeInfo.notLocatedPending),
              date: dateSlice(feeInfo.notLocatedEntries?.[0]?.date) || saleDate,
              kind: 'Taxa sinalizada não localizada',
              extra: feeInfo.notLocatedEntries?.[0]?.notLocatedNote || feeInfo.debtorTeamName,
            });
          }
          const totalExcess = toBig(feeInfo.confirmedExcess ?? 0n) + toBig(feeInfo.declaredExcess ?? 0n);
          if (totalExcess > 0n) {
            taxesExcess.push({
              show: rec,
              amount: totalExcess,
              date: saleDate,
              kind: feeInfo.confirmedExcess > 0n ? 'Excedente de taxa confirmado' : 'Excedente de taxa informado',
              extra: feeInfo.debtorTeamName,
            });
          }
          if (feeInfo.balance == null || feeInfo.balance > 0n) {
            taxesOpen.push({
              show: rec,
              amount: feeInfo.balance != null ? toBig(feeInfo.balance) : null,
              date: saleDate,
              kind: 'Taxa a receber (posição vigente hoje)',
              extra: feeInfo.statusLabel + ' · ' + feeInfo.debtorTeamName,
            });
          }
        }
        if (allowThisFee) {
          // Confirmed Nine team fee receipts ONLY (already filtered by classifyConfirmedEntry.valid — respects R05/R06!)
          for (const entry of feeInfo.confirmedEntries ?? []) {
            taxesPaid.push({
              show: rec,
              amount: toBig(entry.amount),
              date: dateSlice(entry.date || entry.confirmedAt) || saleDate,
              kind: 'Taxa Nine confirmada',
              extra: feeInfo.debtorTeamName + ' · ' + personDisplayName(state, entry.holderId || entry.holder, 'Nine Shows'),
            });
          }
        }
      }

      // Commissions (UX4-Q05 — seller sees ONLY own commissions!)
      if (confirmedEver && pos && !canceled && (viewMode === 'institutional' || viewMode === 'finance' || viewMode === 'seller' || viewMode === 'team')) {
        const commRow = pos.rows.find((r) => r.kind === 'commission');
        if (commRow) {
          const payeeId = canonicalPersonId(state, commRow.payee?.id || commRow.personId || deal.owner);
          const sellerOwnsComm =
            viewMode !== 'seller' ||
            payeeId === ctx.personId ||
            payeeId === ctx.id ||
            deal.owner === ctx.id;
          if (sellerOwnsComm) {
            const payeeName = personDisplayName(state, payeeId, sellerName);
            const estAmt = commRow.right?.amount ?? commRow.forecast?.amount ?? null;
            commEstimated.push({
              show: rec,
              amount: estAmt != null ? toBig(estAmt) : null,
              date: saleDate,
              kind: commRow.right ? 'Comissão constituída' : 'Comissão prevista',
              extra: payeeName,
              beneficiaryId: payeeId,
              beneficiaryName: payeeName,
            });
            const remAmt =
              commRow.remaining != null
                ? toBig(commRow.remaining)
                : estAmt != null
                  ? toBig(estAmt) - toBig(commRow.paid ?? 0n)
                  : null;
            if (remAmt == null || remAmt > 0n) {
              commDue.push({
                show: rec,
                amount: remAmt,
                date: saleDate,
                kind: 'Comissão devida (posição vigente hoje)',
                extra: payeeName,
                beneficiaryId: payeeId,
                beneficiaryName: payeeName,
              });
            }
            for (const pay of commRow.facts ?? []) {
              if (pay.voided) continue;
              const pBenId = canonicalPersonId(state, pay.recipient || pay.payeeId || payeeId);
              commPaid.push({
                show: rec,
                amount: toBig(pay.amount),
                date: dateSlice(pay.date || pay.paidAt || pay.at) || saleDate,
                kind: 'Comissão paga',
                extra: personDisplayName(state, pBenId, payeeName),
                beneficiaryId: pBenId,
                beneficiaryName: personDisplayName(state, pBenId, payeeName),
              });
            }
          }
        }
      }

      // Production costs & expenses (D06.5 — excludes legacy 'external' category; no mandatory classification)
      if (allowCosts && confirmedEver) {
        const prod = productionRecord(state, show.id);
        const teamFilter = viewMode === 'team' ? viewTeamId : isNineManaged ? NINE_TEAM_ID : null;
        const entries = activeEntries(prod, teamFilter).filter(
          (e) => e.classifications?.at(-1)?.category !== 'external',
        );
        for (const e of entries) {
          const recObj = costReceiver(state, e);
          const benId = canonicalPersonId(state, recObj?.id || e.personId || ('desc:' + (e.description || e.id)));
          const benName = recObj?.name || entryName(state, e) || e.description || 'Fornecedor avulso';
          const desc = e.description || (e.kind === 'team' ? 'Equipe de produção' : 'Despesa de produção');
          // Paid via activePayments
          for (const pay of activePayments(e)) {
            expensesPaid.push({
              show: rec,
              amount: toBig(pay.amount),
              date: dateSlice(pay.date || pay.at) || showDate || saleDate,
              kind: 'Despesa paga',
              extra: benName,
              description: desc,
              beneficiaryId: benId,
              beneficiaryName: benName,
            });
          }
          // Known previously paid (funding === 'nine' or 'other')
          const prevPaid = knownPreviouslyPaid(e);
          if (prevPaid != null && BigInt(prevPaid) > 0n) {
            expensesPaid.push({
              show: rec,
              amount: toBig(prevPaid),
              date: dateSlice(e.date || e.at) || showDate || saleDate,
              kind: 'Despesa paga (prévia)',
              extra: benName,
              description: desc,
              beneficiaryId: benId,
              beneficiaryName: benName,
            });
          }
          // Remaining unpaid balance
          if (externalDue(e)) {
            const bal = costBalance(e);
            if (bal == null || bal > 0n) {
              expensesDue.push({
                show: rec,
                amount: bal != null ? toBig(bal) : null,
                date: showDate || saleDate,
                kind: 'Despesa a pagar (posição vigente hoje)',
                extra: benName,
                description: desc,
                beneficiaryId: benId,
                beneficiaryName: benName,
              });
            }
          }
        }
      }

      // Career shares: paid vs closed vs provisional (UX4-Q05 & D05/C24 — artist NEVER sees open Show as definitive!)
      if (allowFinancials && confirmedEver && pos) {
        const shareRows = pos.rows.filter((r) => r.kind === 'share');
        for (const sr of shareRows) {
          const benId = canonicalPersonId(state, sr.payee?.id || sr.personId);
          const benName = personDisplayName(state, benId, sr.name || show.artist);
          // For Artist view: strictly own participation (or show artist's own share)
          if (viewMode === 'artist') {
            const isArtistSelf =
              benId === ctx.personId ||
              benId === ctx.person?.receiverId ||
              norm(benName) === norm(ctx.artistName);
            if (!isArtistSelf) continue;
          }
          for (const pay of sr.facts ?? []) {
            if (pay.voided) continue;
            sharesPaid.push({
              show: rec,
              amount: toBig(pay.amount),
              date: dateSlice(pay.date || pay.paidAt || pay.at) || closeDate || saleDate,
              kind: 'Carreira paga',
              extra: benName,
              beneficiaryId: benId,
              beneficiaryName: benName,
            });
          }
          const shareVal = sr.right?.amount ?? sr.forecast?.amount ?? null;
          if (!canceled) {
            if (closedShow) {
              sharesClosed.push({
                show: rec,
                amount: shareVal != null ? toBig(shareVal) : null,
                date: closeDate || saleDate,
                kind: 'Resultado carreira fechado (v' + latestClosure.version + ')',
                extra: benName,
                beneficiaryId: benId,
                beneficiaryName: benName,
              });
            } else {
              sharesProvisional.push({
                show: rec,
                amount: shareVal != null ? toBig(shareVal) : null,
                date: saleDate,
                kind: 'Resultado carreira provisório (em andamento)',
                extra: benName,
                beneficiaryId: benId,
                beneficiaryName: benName,
              });
            }
          }
        }
      }

      // Explicit refunds on canceled shows (D07.3 / S62: real cash reversal on real date)
      if (allowFinancials && viewMode !== 'artist') {
        for (const rf of show.refunds ?? []) {
          if (rf.voided) continue;
          refunds.push({
            show: rec,
            amount: toBig(rf.amount),
            date: dateSlice(rf.date || rf.at) || cancelDate || saleDate,
            kind: 'Devolução real registrada',
            extra: rf.note || 'Devolução ao contratante',
          });
        }
      }
    }

    // Deal-level facts (deduplicated ONCE per deal so packages NEVER double-count!)
    if (!seenDealIds.has(deal.id)) {
      seenDealIds.add(deal.id);
      const repShow = dealRecords[0];
      const allDealShows = deal.shows ?? [];
      const activeDealShows = allDealShows.filter((s) => s.phase !== 'canceled');
      const confirmedActiveAuth = dealRecords.filter((r) => r.confirmedEver && !r.canceled);
      const pg = priceGroups(deal);
      const agVal = agreementValue(deal);

      // Compute unattributed global agreement volume (when package has total but shows lack individual prices)
      let unattributedGlobal = 0n;
      if (allDealShows.length > 1 && confirmedActiveAuth.length > 0 && viewMode !== 'team') {
        // Check each price group with a total where not all member shows have individual prices
        for (const group of pg) {
          if (group.total == null) continue;
          const groupMembers = group.shows.filter((s) => s.phase !== 'canceled' && s.confirmedWith);
          if (!groupMembers.length) continue;
          const allHaveInd = groupMembers.every((s) => individual(deal, s) != null);
          if (!allHaveInd) {
            const sumKnownInd = bigSum(groupMembers.map((s) => individual(deal, s) ?? 0));
            const diff = BigInt(group.total) - sumKnownInd;
            if (diff > 0n) unattributedGlobal += diff;
          }
        }
      }

      dealsMap.set(deal.id, {
        dealId: deal.id,
        repShow,
        shows: dealRecords,
        agreementTotal: agVal?.total != null ? toBig(agVal.total) : null,
        unattributedGlobal,
        allActiveCount: activeDealShows.length,
      });

      // Deal-level refunds (if stored at deal level)
      if (allowFinancials && viewMode !== 'artist') {
        for (const rf of deal.refunds ?? []) {
          if (rf.voided) continue;
          const targetRec = dealRecords.find((r) => r.id === rf.showId) || repShow;
          refunds.push({
            show: targetRec,
            amount: toBig(rf.amount),
            date: dateSlice(rf.date || rf.at) || targetRec.cancelDate || targetRec.saleDate,
            kind: 'Devolução real registrada',
            extra: rf.note || 'Devolução ao contratante',
          });
        }
      }

      // Effective Client Receipts (deduplicated strictly by receiptKey!)
      if (allowFinancials && viewMode !== 'artist') {
        const acc = accountReceipts(deal, authShows[0], state);
        for (const entry of acc.entries ?? []) {
          if (entry.voided) continue;
          const rk = deal.id + '::' + receiptKey(entry);
          if (seenReceipts.has(rk)) continue;
          seenReceipts.add(rk);

          const custodian = receiptCustodianTeamId(state, deal, entry);
          // In external team view, include only receipts held by this team or attributed to this team's shows
          if (viewMode === 'team') {
            const authIds = new Set(dealRecords.map((r) => r.id));
            const attrToUs = (entry.attributions ?? []).some((a) => authIds.has(a.showId));
            const heldByUs = custodian === viewTeamId;
            if (!heldByUs && !attrToUs) continue;
            // If attributed to our shows in a mixed package held by Nine, only our attributed slice counts in extReceipts/clientReceipts?
            // Wait: client receipt custodian is Nine (not team)! So in team view, extReceipts ONLY counts custodian === viewTeamId!
          }

          const targetShow =
            dealRecords.find((r) => (entry.attributions ?? []).some((a) => a.showId === r.id)) || repShow;
          const isUnknownOrigin =
            !entry.book ||
            entry.book === 'unknown' ||
            (entry.book === 'internal' && !entry.holder);
          const holderTeam = isUnknownOrigin ? null : custodian;
          const holderLabel = isUnknownOrigin
            ? 'Origem pendente de conferência'
            : holderTeam === NINE_TEAM_ID
              ? 'Nine Shows (' + personDisplayName(state, entry.holder, 'Nine') + ')'
              : teamName(state, holderTeam || entry.holderTeamId) +
                (entry.holder ? ' · ' + personDisplayName(state, entry.holder, '') : '');

          receipts.push({
            id: rk,
            show: targetShow,
            dealId: deal.id,
            amount: toBig(entry.amount),
            date: dateSlice(entry.date || entry.at) || targetShow.saleDate,
            custodianTeamId: holderTeam,
            isNineCustody: holderTeam === NINE_TEAM_ID,
            isExternalCustody: Boolean(holderTeam && holderTeam !== NINE_TEAM_ID),
            isUnknownOrigin,
            kind: isUnknownOrigin ? 'Recebimento sem origem confirmada' : 'Recebimento de contratante',
            extra: holderLabel,
          });
        }

        // Negotiated Installment Forecast (UX4-Q04: preserves future dates!)
        if (confirmedActiveAuth.length > 0) {
          const dealInst = deal.installments ?? [];
          let datedSum = 0n;
          for (const inst of dealInst) {
            if (inst.amount == null || BigInt(inst.amount) <= 0n) continue;
            const ik = deal.id + '::' + (inst.id || (inst.date + ':' + inst.amount));
            if (seenPlans.has(ik)) continue;
            seenPlans.add(ik);
            const dIso = dateSlice(inst.date);
            if (!dIso) continue;
            datedSum += toBig(inst.amount);
            // In external team view on mixed package, do not attribute other team's installments
            if (viewMode === 'team' && deal.shows.length > authShows.length) {
              continue;
            }
            plans.push({
              id: ik,
              show: confirmedActiveAuth[0],
              dealId: deal.id,
              amount: toBig(inst.amount),
              date: dIso,
              kind: 'Previsão negociada',
              extra: inst.label || 'Parcela pactuada',
            });
          }
          // Store dated sum on dealMeta for unknownPlan computation
          dealsMap.get(deal.id).datedPlanSum = datedSum;
        }

        // Inter-team transfers (actual transfers done!)
        for (const tr of deal.teamTransfers ?? []) {
          if (tr.voided) continue;
          const tk = deal.id + '::' + tr.id;
          if (seenTransfers.has(tk)) continue;
          seenTransfers.add(tk);
          if (viewMode === 'team' && tr.fromTeamId !== viewTeamId && tr.toTeamId !== viewTeamId) {
            continue;
          }
          const targetShow = dealRecords.find((r) => r.teamId === tr.toTeamId || r.teamId === tr.fromTeamId) || repShow;
          transfers.push({
            id: tk,
            show: targetShow,
            dealId: deal.id,
            amount: toBig(tr.amount),
            date: dateSlice(tr.date || tr.at) || targetShow.saleDate,
            fromTeamId: tr.fromTeamId,
            toTeamId: tr.toTeamId,
            kind:
              viewMode === 'team'
                ? tr.toTeamId === viewTeamId
                  ? 'Repasse recebido de outra equipe'
                  : 'Repasse enviado a outra equipe'
                : 'Repasse realizado entre equipes',
            extra: teamName(state, tr.fromTeamId) + ' → ' + teamName(state, tr.toTeamId),
          });
        }

        // Pending inter-team transit (current live position)
        try {
          const tPos = dealTeamPosition(state, deal);
          if (tPos?.isMixed && Array.isArray(tPos.obligations)) {
            for (const ob of tPos.obligations) {
              if (!ob.pending || ob.pending <= 0n) continue;
              if (viewMode === 'team' && ob.fromTeamId !== viewTeamId && ob.toTeamId !== viewTeamId) {
                continue;
              }
              const targetShow = dealRecords.find((r) => r.teamId === ob.toTeamId || r.teamId === ob.fromTeamId) || repShow;
              transitPending.push({
                show: targetShow,
                dealId: deal.id,
                amount: toBig(ob.pending),
                date: targetShow.saleDate || cutoff,
                fromTeamId: ob.fromTeamId,
                toTeamId: ob.toTeamId,
                kind: 'Saldo de terceiros em trânsito (posição vigente hoje)',
                extra: teamName(state, ob.fromTeamId) + ' → ' + teamName(state, ob.toTeamId),
              });
            }
          }
        } catch {
          // Ignore deals without mixed position
        }
      }
    }
  }

  // Ranking data (D07.6): ADMIN always sees full ranking; Sellers ONLY see strictly aggregated ranking if ADMIN toggled sharing ON!
  const rankingShared = isCommercialRankingShared(state);
  const canSeeRanking =
    viewMode === 'institutional' ||
    (viewMode === 'seller' && rankingShared);
  const rankingIsAggregatedOnly = viewMode === 'seller' && rankingShared;
  let rankingFacts = [];
  if (canSeeRanking) {
    for (const deal of state.deals ?? []) {
      const isExtSale = Boolean(
        deal.externalSale || (deal.originTeamId && deal.originTeamId !== NINE_TEAM_ID),
      );
      if (isExtSale || !deal.owner) continue;
      const sellerName = personDisplayName(state, deal.owner, deal.owner);
      for (const s of deal.shows ?? []) {
        if (state?.people && !isShowParticipating(state, s)) continue;
        if (!s.confirmedWith || s.phase === 'canceled') continue;
        const saleDate = extractConfirmationDate(deal, s);
        const finTeamId = showFinanceTeamId(state, s);
        const fallbackTeam = finTeamId || artistTeamId(state, s.artist) || NINE_TEAM_ID;
        const opCategory = finTeamId === NINE_TEAM_ID || (!finTeamId && fallbackTeam === NINE_TEAM_ID)
          ? 'full'
          : 'external_intermediated';
        const indRaw = individual(deal, s);
        const gross =
          deal.shows.length === 1
            ? toBig(indRaw ?? commercialValue(s) ?? deal.total)
            : indRaw != null
              ? toBig(indRaw)
              : null;
        rankingFacts.push({
          sellerId: deal.owner,
          seller: sellerName,
          saleDate,
          opCategory,
          gross,
          showId: rankingIsAggregatedOnly ? '' : s.id,
          dealId: rankingIsAggregatedOnly ? '' : deal.id,
          artist: rankingIsAggregatedOnly ? '' : s.artist,
        });
      }
      // Also account for package unattributed global value in ranking volume once per deal!
      const confirmedActive = (deal.shows ?? []).filter((s) => s.confirmedWith && s.phase !== 'canceled');
      if (deal.shows.length > 1 && confirmedActive.length > 0) {
        const pg = priceGroups(deal);
        let unattr = 0n;
        for (const group of pg) {
          if (group.total == null) continue;
          const mems = group.shows.filter((s) => s.confirmedWith && s.phase !== 'canceled');
          if (!mems.length) continue;
          if (!mems.every((s) => individual(deal, s) != null)) {
            const known = bigSum(mems.map((s) => individual(deal, s) ?? 0));
            if (BigInt(group.total) - known > 0n) unattr += BigInt(group.total) - known;
          }
        }
        if (unattr > 0n) {
          const s0 = confirmedActive[0];
          const finTeamId = showFinanceTeamId(state, s0);
          rankingFacts.push({
            sellerId: deal.owner,
            seller: sellerName,
            saleDate: extractConfirmationDate(deal, s0),
            opCategory: finTeamId === NINE_TEAM_ID ? 'full' : 'external_intermediated',
            gross: unattr,
            isGlobalRemainder: true,
            showId: rankingIsAggregatedOnly ? '' : s0.id,
            dealId: rankingIsAggregatedOnly ? '' : deal.id,
            artist: rankingIsAggregatedOnly ? '' : s0.artist,
          });
        }
      }
    }
  }

  return {
    authorized: true,
    ctx,
    viewMode,
    viewTeamId,
    availableModes: modes,
    cutoff,
    shows,
    deals: [...dealsMap.values()],
    receipts,
    plans,
    transfers,
    transitPending,
    feesDue,
    feesPaid,
    feesOpen,
    taxesDue,
    taxesDeclared,
    taxesNotLocated,
    taxesPaid,
    taxesExcess,
    taxesOpen,
    commEstimated,
    commDue,
    commPaid,
    expensesPaid,
    expensesDue,
    sharesPaid,
    sharesProvisional,
    sharesClosed,
    refunds,
    closures,
    negotiations,
    rankingFacts,
    canSeeRanking,
    rankingIsAggregatedOnly,
  };
}

/**
 * Resolve date range [from, to] for period presets.
 * Supports explicit future horizon presets (UX4-Q04) that NEVER cut off at observation date!
 */
export function resolvePeriodRange(period, cutoff = DEMO_DAY, custom = {}) {
  if (!period || period === 'all') return ['1900-01-01', '2999-12-31'];
  if (period.includes('|')) {
    const [a, b] = period.split('|');
    return [a, b];
  }
  if (period === 'custom') {
    const a = isDate(custom.from) ? custom.from : cutoff.slice(0, 4) + '-01-01';
    const b = isDate(custom.to) ? custom.to : cutoff;
    return a <= b ? [a, b] : [b, a];
  }
  if (/^\d{4}-\d{2}$/.test(period)) {
    return [period + '-01', endOfMonth(period)];
  }
  if (/^y\d{4}$/.test(period)) {
    const yr = period.slice(1);
    const curYr = cutoff.slice(0, 4);
    return yr === curYr ? [yr + '-01-01', cutoff] : [yr + '-01-01', yr + '-12-31'];
  }
  if (/^y\d{4}_full$/.test(period)) {
    const yr = period.slice(1, 5);
    return [yr + '-01-01', yr + '-12-31'];
  }
  if (period === 'last7') return [addDaysIso(cutoff, -6), cutoff];
  if (period === 'last30') return [addDaysIso(cutoff, -29), cutoff];
  if (period === 'last90') return [addDaysIso(cutoff, -89), cutoff];
  if (period === 'last365') return [addDaysIso(cutoff, -364), cutoff];
  // UX4-Q04: explicit future forecast horizons (NEVER clipped to cutoff!)
  if (period === 'next30') return [cutoff, addDaysIso(cutoff, 30)];
  if (period === 'next90') return [cutoff, addDaysIso(cutoff, 90)];
  if (period === 'next365') return [cutoff, addDaysIso(cutoff, 365)];
  return ['1900-01-01', '2999-12-31'];
}

export function resolveComparisonRange(period, compareMode, cutoff = DEMO_DAY, custom = {}) {
  if (!compareMode || compareMode === 'none' || period === 'all') return null;
  const [a, b] = resolvePeriodRange(period, cutoff, custom);
  if (a === '1900-01-01' || b === '2999-12-31') return null;
  if (compareMode === 'year') {
    return [priorYearDate(a), priorYearDate(b)];
  }
  if (compareMode === 'prev') {
    const len = spanDays(a, b);
    return [addDaysIso(a, -len), addDaysIso(a, -1)];
  }
  return null;
}

const inRange = (d, range) => Boolean(d && range && d >= range[0] && d <= range[1]);

function matchesScope(show, scope, viewMode) {
  if (viewMode !== 'institutional') return true;
  if (!scope || scope === 'all') return true;
  if (scope === 'full') return show.opCategory === 'full';
  if (scope === 'external') return !show.isNineManaged;
  if (scope === 'external_intermediated') return show.opCategory === 'external_intermediated';
  if (scope === 'external_accompanied') return show.opCategory === 'external_accompanied';
  return true;
}

function matchesFilters(show, filters = {}, viewMode = 'institutional') {
  if (!matchesScope(show, filters.scope, viewMode)) return false;
  if (filters.artist && filters.artist !== 'all' && show.artist !== filters.artist) return false;
  if (filters.uf && filters.uf !== 'all' && show.uf !== filters.uf) return false;
  if (filters.city && filters.city !== 'all' && show.city !== filters.city) return false;
  if (filters.venue && filters.venue !== 'all' && show.venue !== filters.venue) return false;
  if (filters.seller && filters.seller !== 'all' && show.seller !== filters.seller) return false;
  if (filters.q) {
    const q = norm(filters.q);
    const hay = norm([show.title, show.artist, show.city, show.uf, show.venue, show.seller, show.team, show.client].join(' '));
    if (!hay.includes(q)) return false;
  }
  return true;
}

/**
 * Filter options strictly computed from authorized scoped shows (NEVER leaks unauthorized options!).
 */
export function buildFilterOptions(projection, filters = {}) {
  const scopedShows = projection.shows.filter((s) =>
    matchesScope(s, filters.scope, projection.viewMode),
  );
  const uniqSorted = (list) => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const byUf = filters.uf && filters.uf !== 'all' ? scopedShows.filter((s) => s.uf === filters.uf) : scopedShows;
  const byCity = filters.city && filters.city !== 'all' ? byUf.filter((s) => s.city === filters.city) : byUf;

  return {
    artists: uniqSorted(scopedShows.map((s) => s.artist)),
    ufs: uniqSorted(scopedShows.map((s) => s.uf)),
    cities: uniqSorted(byUf.map((s) => s.city)),
    venues: uniqSorted(byCity.map((s) => s.venue)),
    sellers:
      projection.viewMode === 'institutional'
        ? uniqSorted(scopedShows.map((s) => s.seller))
        : [],
  };
}

/**
 * Metric specification & value calculation with strict UX4-Q01 / UX4-Q02 states.
 */
function makeSpec({
  key,
  title,
  entries = [],
  rule = '',
  type = 'sum', // 'sum' | 'count' | 'distinct' | 'avg' | 'pct'
  applicable = true,
  naReason = '',
  coverage = '',
  totalUniverseCount = null,
  knownCount = null,
  numerator = null,
  denominator = null,
  extraMeta = null,
  period = null,
  neutralDelta = false,
}) {
  let value = null;
  let status = 'ok';
  if (!applicable) {
    status = 'na';
    value = null;
  } else if (type === 'count') {
    value = BigInt(entries.length);
  } else if (type === 'distinct') {
    value = BigInt(new Set(entries.map((e) => e.distinctKey ?? e.extra)).size);
  } else if (type === 'pct') {
    const num = Number(numerator ?? 0);
    const den = Number(denominator ?? 0);
    if (den <= 0) {
      status = 'unknown';
      value = null;
    } else {
      // Tenths of a percent (e.g., 66.7% -> 667n) for exact deterministic rendering
      value = BigInt(Math.round((num * 1000) / den));
    }
  } else if (type === 'avg') {
    const known = entries.filter((e) => e.v != null);
    const totalN = totalUniverseCount ?? entries.length;
    const knownN = knownCount ?? known.length;
    if (knownN === 0) {
      status = 'unknown';
      value = null;
    } else {
      const sumKnown = bigSum(known.map((e) => e.v));
      // Half-away-from-zero integer division in centavos
      const den = BigInt(knownN);
      const sign = sumKnown < 0n ? -1n : 1n;
      const abs = sumKnown < 0n ? -sumKnown : sumKnown;
      value = sign * ((abs + den / 2n) / den);
      status = knownN < totalN ? 'partial' : 'ok';
    }
  } else {
    // 'sum'
    const known = entries.filter((e) => e.v != null);
    const missing = entries.length - known.length;
    if (entries.length > 0 && known.length === 0) {
      status = 'unknown';
      value = null;
    } else {
      value = bigSum(known.map((e) => e.v));
      if (missing > 0) status = 'partial';
    }
  }

  return {
    key,
    title,
    entries,
    rule,
    type,
    applicable,
    naReason,
    status,
    value,
    coverage,
    numerator: numerator ?? (type === 'avg' ? bigSum(entries.filter((e) => e.v != null).map((e) => e.v)) : null),
    denominator: denominator ?? (type === 'avg' ? entries.filter((e) => e.v != null).length : null),
    totalUniverseCount: totalUniverseCount ?? entries.length,
    knownCount: knownCount ?? entries.filter((e) => e.v != null).length,
    extraMeta,
    period,
    neutralDelta,
  };
}

export function formatMetricValue(spec) {
  if (!spec) return 'Sem base';
  if (!spec.applicable || spec.status === 'na') return 'Não se aplica';
  if (spec.value == null || spec.status === 'unknown') return 'Sem base';
  if (spec.type === 'count' || spec.type === 'distinct') {
    return Number(spec.value).toLocaleString('pt-BR');
  }
  if (spec.type === 'pct') {
    return formatPercentTenths(spec.value);
  }
  return formatMoneyBig(spec.value);
}

/**
 * Evaluate all indicators for a specific period range & filters over a pre-built projection.
 */
export function evaluateReportModel(projection, filters = {}, rangeOverride = null) {
  const vm = projection.viewMode;
  const scope = vm === 'institutional' ? (filters.scope || 'full') : 'all';
  const effectiveFilters = { ...filters, scope };
  const range =
    rangeOverride ||
    resolvePeriodRange(filters.period || 'all', projection.cutoff, {
      from: filters.from,
      to: filters.to,
    });
  const periodStr = range[0] + '|' + range[1];

  const authShows = projection.shows.filter((s) => matchesFilters(s, effectiveFilters, vm));
  const authShowSet = new Set(authShows.map((s) => s.id));
  const showById = new Map(authShows.map((s) => [s.id, s]));

  // Confirmed active shows sold in period (by commercial confirmation date D07.2!)
  const soldActive = authShows.filter((s) => s.confirmedEver && !s.canceled && inRange(s.saleDate, range));
  const soldOwn = soldActive.filter((s) => !s.isExternalSale);
  const soldExtAcc = soldActive.filter((s) => s.isExternalSale);
  const soldCanceledCohort = authShows.filter((s) => s.confirmedEver && s.canceled && inRange(s.saleDate, range));
  const canceledEvents = authShows.filter((s) => s.confirmedEver && s.canceled && inRange(s.cancelDate, range));

  // Unattributed global package values (counted ONCE per deal, never prorated!)
  const unattrEntriesFor = (showSubset, kindLabel) => {
    const subIds = new Set(showSubset.map((s) => s.id));
    const list = [];
    for (const d of projection.deals) {
      if (!d.unattributedGlobal || d.unattributedGlobal <= 0n) continue;
      const matched = d.shows.filter((s) => subIds.has(s.id));
      if (!matched.length) continue;
      const rep = matched[0];
      list.push({
        s: rep,
        v: d.unattributedGlobal,
        d: rep.saleDate,
        kind: kindLabel + ' (valor global do pacote)',
        extra: rep.seller + ' · ' + matched.length + ' apresentações sem preço individual',
      });
    }
    return list;
  };

  const toSaleEntries = (subset, kindLabel) => [
    ...subset
      .filter((s) => s.gross != null)
      .map((s) => ({
        s,
        v: s.gross,
        d: s.saleDate,
        kind: kindLabel,
        extra: s.seller,
      })),
    ...unattrEntriesFor(subset, kindLabel),
  ];

  // Scope applicability flags (UX4-Q01 & UX4-Q03!)
  const feeApplicable =
    (vm === 'institutional' && (scope === 'full' || scope === 'all')) ||
    (vm === 'finance' && !projection.ctx.isExternalCtx);
  const taxApplicable =
    (vm === 'institutional' && scope !== 'full') ||
    vm === 'team' ||
    (vm === 'finance');
  const soldOwnApplicable =
    !(vm === 'institutional' && scope === 'external_accompanied') &&
    vm !== 'producer';
  const extAccApplicable =
    vm === 'institutional' && (scope === 'external_accompanied' || scope === 'external' || scope === 'all');
  const nineReceiptsApplicable =
    (vm === 'institutional' && scope !== 'external_accompanied') ||
    (vm === 'finance' && !projection.ctx.isExternalCtx);
  const extReceiptsApplicable =
    (vm === 'institutional' && scope !== 'full') ||
    vm === 'team' ||
    vm === 'finance';
  const financeSectionApplicable = ['institutional', 'team', 'finance'].includes(vm);
  const costsApplicable = ['institutional', 'team', 'finance', 'producer'].includes(vm);
  const commApplicable = ['institutional', 'team', 'finance', 'seller'].includes(vm);
  const conversionApplicable = ['institutional', 'team', 'seller'].includes(vm);

  // M01 / M02 / M03 / M04 — Volumes
  const soldBaseShows = vm === 'team' || vm === 'artist' ? soldActive : soldOwn;
  const soldEntries = toSaleEntries(soldBaseShows, 'Venda vigente');
  const volumeEntries = toSaleEntries(soldActive, 'Volume acompanhado vigente');
  const extEntries = toSaleEntries(soldExtAcc, 'Venda externa acompanhada');
  const cancelCohortEntries = toSaleEntries(soldCanceledCohort, 'Cancelamento (coorte de venda)');
  const cancelEventEntries = toSaleEntries(canceledEvents, 'Cancelamento ocorrido no período');
  const origShows = [...soldBaseShows, ...soldCanceledCohort.filter((s) => vm === 'team' || vm === 'artist' || !s.isExternalSale)];
  const origEntries = toSaleEntries(origShows, 'Volume originalmente vendido');

  // M10 / M11 — Tickets (D07.4: strictly per presentation with known base; NEVER impute 0 or prorate!)
  const cacheEntries = soldActive.map((s) => ({
    s,
    v: s.cache,
    d: s.saleDate,
    kind: 'Cachê original',
    extra: s.cache == null ? 'Base de cachê desconhecida (fora do denominador)' : s.artist,
  }));
  const knownCacheCount = cacheEntries.filter((e) => e.v != null).length;

  const brutoEntries = soldActive.map((s) => ({
    s,
    v: s.gross,
    d: s.saleDate,
    kind: 'Valor bruto individual',
    extra: s.gross == null ? 'Pacote sem valor individual (fora do denominador)' : s.artist,
  }));
  const knownBrutoCount = brutoEntries.filter((e) => e.v != null).length;

  // M05–M09 — Counts
  const countEntries = soldActive.map((s) => ({
    s,
    v: 1n,
    d: s.saleDate,
    kind: 'Apresentação confirmada vigente',
    extra: s.artist,
  }));
  const countOwnEntries = soldOwn.map((s) => ({
    s,
    v: 1n,
    d: s.saleDate,
    kind: 'Apresentação vendida pela Nine',
    extra: s.seller,
  }));
  const artistsEntries = soldActive.map((s) => ({
    s,
    v: 1n,
    d: s.saleDate,
    kind: 'Artista com venda vigente',
    extra: s.artist,
    distinctKey: s.artist,
  }));
  const scheduledShows = authShows.filter((s) => s.confirmedEver && !s.canceled && inRange(s.showDate, range));
  const scheduledEntries = scheduledShows.map((s) => ({
    s,
    v: 1n,
    d: s.showDate,
    kind: 'Show programado na data',
    extra: s.artist + ' · ' + s.city,
  }));
  const closedInPeriod = projection.closures.filter(
    (c) => authShowSet.has(c.show.id) && inRange(c.date, range),
  );
  const closedEntries = closedInPeriod.map((c) => ({
    s: c.show,
    v: 1n,
    d: c.date,
    kind: 'Fechamento concluído v' + c.version,
    extra: c.show.artist,
  }));

  // M14 / M15 — Conversion D07.5
  const negFiltered = projection.negotiations.filter((n) => authShowSet.has(n.show.id));
  const convConfirmed = negFiltered.filter((n) => n.outcome === 'confirmed' && inRange(n.date, range));
  const convLost = negFiltered.filter((n) => n.outcome === 'lost' && inRange(n.date, range));
  const convOpen = negFiltered.filter((n) => n.outcome === 'open');
  const convDen = convConfirmed.length + convLost.length;
  const convEntries = [
    ...convConfirmed.map((n) => ({
      s: n.show,
      v: 1n,
      d: n.date,
      kind: n.show.canceled ? 'Confirmada (cancelada posteriormente)' : 'Negociação confirmada',
      extra: n.show.seller,
    })),
    ...convLost.map((n) => ({
      s: n.show,
      v: 0n,
      d: n.date,
      kind: n.show.expired ? 'Negociação expirada sem confirmação' : 'Negociação cancelada antes da confirmação',
      extra: n.show.seller,
    })),
  ];
  const openNegEntries = convOpen.map((n) => ({
    s: n.show,
    v: 1n,
    d: n.show.showDate || n.date,
    kind: 'Negociação em aberto (fora do denominador da conversão)',
    extra: n.show.seller,
  }));

  // M16–M23 — Receipts, Forecast (UX4-Q04), Transfers & Transit
  const inAuthFact = (f) => authShowSet.has(f.show.id);
  const periodReceipts = projection.receipts.filter((r) => inAuthFact(r) && inRange(r.date, range));
  const nineRecEntries = periodReceipts
    .filter((r) => r.isNineCustody)
    .map((r) => ({ s: r.show, v: r.amount, d: r.date, kind: r.kind, extra: r.extra }));
  const extRecEntries = periodReceipts
    .filter((r) => r.isExternalCustody && (vm !== 'team' || r.custodianTeamId === projection.viewTeamId))
    .map((r) => ({ s: r.show, v: r.amount, d: r.date, kind: r.kind, extra: r.extra }));
  const unknownRecEntries = periodReceipts
    .filter((r) => r.isUnknownOrigin)
    .map((r) => ({ s: r.show, v: r.amount, d: r.date, kind: r.kind, extra: r.extra }));
  const allClientRecEntries = periodReceipts
    .filter((r) => vm !== 'team' || r.custodianTeamId === projection.viewTeamId)
    .map((r) => ({ s: r.show, v: r.amount, d: r.date, kind: r.kind, extra: r.extra }));

  const periodRefunds = projection.refunds
    .filter((rf) => inAuthFact(rf) && inRange(rf.date, range))
    .map((rf) => ({ s: rf.show, v: rf.amount, d: rf.date, kind: rf.kind, extra: rf.extra }));

  // Negotiated forecast in selected period (respects future dates!)
  const periodPlanEntries = projection.plans
    .filter((pl) => inAuthFact(pl) && inRange(pl.date, range))
    .map((pl) => ({ s: pl.show, v: pl.amount, d: pl.date, kind: pl.kind, extra: pl.extra }));

  // UX4-Q04 dedicated future forecast from observation date onward (all future dated installments regardless of past cutoff!)
  const futurePlanEntries = projection.plans
    .filter((pl) => inAuthFact(pl) && pl.date >= projection.cutoff)
    .map((pl) => ({ s: pl.show, v: pl.amount, d: pl.date, kind: 'Previsão negociada futura', extra: pl.extra }));

  // Contracted balance without dated forecast for the sales cohort
  const soldDealIds = new Set(soldActive.map((s) => s.dealId));
  const unknownPlanEntries = [];
  for (const d of projection.deals) {
    if (!soldDealIds.has(d.dealId)) continue;
    const matchedShows = d.shows.filter((s) => soldActive.some((a) => a.id === s.id));
    if (!matchedShows.length) continue;
    const dealContracted =
      vm === 'team'
        ? bigSum(matchedShows.map((s) => s.gross ?? 0n))
        : d.agreementTotal ?? bigSum(matchedShows.map((s) => s.gross ?? 0n));
    const dated = d.datedPlanSum ?? 0n;
    const uncovered = dealContracted - dated;
    if (uncovered > 0n) {
      unknownPlanEntries.push({
        s: matchedShows[0],
        v: uncovered,
        d: matchedShows[0].saleDate,
        kind: 'Saldo contratado sem previsão datada (coorte)',
        extra: 'Condição comercial sem datas de parcela',
      });
    }
  }

  const periodTransferEntries = projection.transfers
    .filter((tr) => inAuthFact(tr) && inRange(tr.date, range))
    .map((tr) => ({ s: tr.show, v: tr.amount, d: tr.date, kind: tr.kind, extra: tr.extra }));

  const currentTransitEntries = projection.transitPending
    .filter((tp) => inAuthFact(tp))
    .map((tp) => ({ s: tp.show, v: tp.amount, d: tp.date, kind: tp.kind, extra: tp.extra }));

  // M24 — Fee Nine Shows
  const mapFact = (arr, filterFn) =>
    arr
      .filter((x) => inAuthFact(x) && filterFn(x))
      .map((x) => ({
        s: x.show,
        v: x.amount,
        d: x.date,
        kind: x.kind,
        extra: x.extra,
        description: x.description || '',
        beneficiaryId: x.beneficiaryId || '',
        beneficiaryName: x.beneficiaryName || '',
      }));

  const feeDueEntries = mapFact(projection.feesDue, (x) => inRange(x.date, range));
  const feePaidEntries = mapFact(projection.feesPaid, (x) => inRange(x.date, range));
  const feeOpenEntries = mapFact(projection.feesOpen, (x) => inRange(x.date, range));

  // M25 — Taxas de Equipes
  const taxDueEntries = mapFact(projection.taxesDue, (x) => inRange(x.date, range));
  const taxDeclaredEntries = mapFact(projection.taxesDeclared, (x) => inRange(x.show.saleDate || x.date, range));
  const taxNotLocEntries = mapFact(projection.taxesNotLocated, (x) => inRange(x.show.saleDate || x.date, range));
  const taxPaidEntries = mapFact(projection.taxesPaid, (x) => inRange(x.date, range));
  const taxExcessEntries = mapFact(projection.taxesExcess, (x) => inRange(x.show.saleDate || x.date, range));
  const taxOpenEntries = mapFact(projection.taxesOpen, (x) => inRange(x.date, range));

  // M32 — Nine's own remuneration summary (even when institutional default scope is 'full', exposes external confirmed tax clearly labeled by scope!)
  let nineOwnSummary = null;
  if (vm === 'institutional') {
    const allFullFeesPaid = projection.feesPaid
      .filter((x) => inRange(x.date, range))
      .reduce((acc, x) => acc + BigInt(x.amount ?? 0n), 0n);
    const allExtTaxesPaid = projection.taxesPaid
      .filter((x) => inRange(x.date, range))
      .reduce((acc, x) => acc + BigInt(x.amount ?? 0n), 0n);
    const allFullFeesDue = projection.feesDue
      .filter((x) => inRange(x.date, range) && x.amount != null)
      .reduce((acc, x) => acc + BigInt(x.amount), 0n);
    const allExtTaxesDue = projection.taxesDue
      .filter((x) => inRange(x.date, range) && x.amount != null)
      .reduce((acc, x) => acc + BigInt(x.amount), 0n);
    nineOwnSummary = {
      feePaidFull: allFullFeesPaid,
      taxPaidExternal: allExtTaxesPaid,
      totalOwnRealized: allFullFeesPaid + allExtTaxesPaid,
      feeDueFull: allFullFeesDue,
      taxDueExternal: allExtTaxesDue,
      totalOwnDue: allFullFeesDue + allExtTaxesDue,
    };
  }

  // M26 — Commissions
  const commEstEntries = mapFact(projection.commEstimated, (x) => inRange(x.date, range));
  const commDueEntries = mapFact(projection.commDue, (x) => inRange(x.date, range));
  const commPaidEntries = mapFact(projection.commPaid, (x) => inRange(x.date, range));

  // M27 / M28 — Costs & Career
  const expPaidEntries = mapFact(projection.expensesPaid, (x) => inRange(x.date, range));
  const expDueEntries = mapFact(projection.expensesDue, (x) => inRange(x.show.saleDate || x.date, range));
  const sharesPaidEntries = mapFact(projection.sharesPaid, (x) => inRange(x.date, range));
  const sharesProvEntries = mapFact(projection.sharesProvisional, (x) => inRange(x.date, range));
  const sharesClosedEntries = mapFact(projection.sharesClosed, (x) => inRange(x.date, range));

  // M29 — Beneficiaries (deduplicated by canonical beneficiaryId across expenses, commissions & shares!)
  const benPaidAll = [...expPaidEntries, ...commPaidEntries, ...sharesPaidEntries];
  const benDueAll = [...expDueEntries, ...commDueEntries];
  const benMap = new Map();
  for (const e of [...benPaidAll, ...benDueAll]) {
    const id = e.beneficiaryId || e.extra || 'sem-id';
    const name = e.beneficiaryName || e.extra || 'Não informado';
    if (!benMap.has(id)) {
      benMap.set(id, {
        id,
        name,
        expensesPaid: 0n,
        commissionsPaid: 0n,
        sharesPaid: 0n,
        totalPaid: 0n,
        totalDue: 0n,
        entries: [],
      });
    }
    const row = benMap.get(id);
    row.entries.push(e);
    const amt = e.v ?? 0n;
    if (e.kind.startsWith('Despesa paga')) {
      row.expensesPaid += amt;
      row.totalPaid += amt;
    } else if (e.kind === 'Comissão paga') {
      row.commissionsPaid += amt;
      row.totalPaid += amt;
    } else if (e.kind === 'Carreira paga') {
      row.sharesPaid += amt;
      row.totalPaid += amt;
    } else {
      row.totalDue += amt;
    }
  }
  const beneficiaryRows = [...benMap.values()].sort(
    (a, b) => (b.totalPaid > a.totalPaid ? 1 : b.totalPaid < a.totalPaid ? -1 : a.name.localeCompare(b.name, 'pt-BR')),
  );
  const beneficiariesEntries = benPaidAll.map((e) => ({
    ...e,
    distinctKey: e.beneficiaryId || e.extra,
  }));

  // M30 — Recurrence & Concentration (Clients & Venues strictly within authorized shows!)
  const buildRecurrence = (list, keyField, labelField) => {
    const map = new Map();
    let totalVol = 0n;
    for (const s of list) {
      const k = s[keyField] || s[labelField];
      if (!k || /não informado/i.test(s[labelField] || '')) continue;
      if (!map.has(k)) map.set(k, { id: k, name: s[labelField], count: 0, volume: 0n, shows: [] });
      const g = map.get(k);
      g.count += 1;
      g.volume += s.gross ?? 0n;
      g.shows.push(s);
      totalVol += s.gross ?? 0n;
    }
    const items = [...map.values()].sort((a, b) =>
      b.count !== a.count ? b.count - a.count : b.volume > a.volume ? 1 : b.volume < a.volume ? -1 : a.name.localeCompare(b.name, 'pt-BR'),
    );
    const recurring = items.filter((i) => i.count >= 2);
    const top3Vol = bigSum(
      [...items].sort((a, b) => (b.volume > a.volume ? 1 : b.volume < a.volume ? -1 : 0)).slice(0, 3).map((i) => i.volume),
    );
    const top3Pct = totalVol > 0n ? BigInt(Math.round((Number(top3Vol) * 1000) / Number(totalVol))) : null;
    return { totalDistinct: items.length, recurringCount: recurring.length, top3Pct, items };
  };
  const clientRecurrence = ['institutional', 'team', 'seller'].includes(vm)
    ? buildRecurrence(soldActive, 'clientId', 'client')
    : { totalDistinct: 0, recurringCount: 0, top3Pct: null, items: [] };
  const venueRecurrence = buildRecurrence(soldActive, 'venueId', 'venue');

  // M31 — Commercial Ranking (Volume & Count separated; D07.6 privacy respected!)
  let rankingByValue = [];
  let rankingByCount = [];
  if (projection.canSeeRanking) {
    const rMap = new Map();
    for (const f of projection.rankingFacts) {
      if (!inRange(f.saleDate, range)) continue;
      if (vm === 'institutional' && scope !== 'all') {
        if (scope === 'full' && f.opCategory !== 'full') continue;
        if (scope === 'external_intermediated' && f.opCategory !== 'external_intermediated') continue;
        if (scope === 'external' && f.opCategory !== 'external_intermediated') continue;
        if (scope === 'external_accompanied') continue;
      }
      if (!rMap.has(f.sellerId)) {
        rMap.set(f.sellerId, {
          sellerId: f.sellerId,
          seller: f.seller,
          volume: 0n,
          count: 0,
          fullVolume: 0n,
          extVolume: 0n,
          showIds: new Set(),
        });
      }
      const g = rMap.get(f.sellerId);
      if (f.gross != null) {
        g.volume += f.gross;
        if (f.opCategory === 'full') g.fullVolume += f.gross;
        else g.extVolume += f.gross;
      }
      if (!f.isGlobalRemainder) {
        g.count += 1;
        if (f.showId) g.showIds.add(f.showId);
      }
    }
    const allRank = [...rMap.values()];
    rankingByValue = [...allRank].sort((a, b) =>
      b.volume > a.volume ? 1 : b.volume < a.volume ? -1 : a.seller.localeCompare(b.seller, 'pt-BR'),
    );
    rankingByCount = [...allRank].sort((a, b) =>
      b.count !== a.count ? b.count - a.count : b.volume > a.volume ? 1 : b.volume < a.volume ? -1 : a.seller.localeCompare(b.seller, 'pt-BR'),
    );
  }

  const metrics = {
    sold: makeSpec({
      key: 'sold',
      title: vm === 'team' ? 'Volume vendido da equipe' : vm === 'artist' ? 'Volume dos meus Shows' : vm === 'seller' ? 'Minhas vendas vigentes' : 'Vendido pela Nine',
      entries: soldEntries,
      rule: 'Volume vigente por data de confirmação comercial (D07.2). Exclui cancelamentos efetivos e conta pacote global 1× sem duplicação.',
      applicable: soldOwnApplicable,
      naReason: vm === 'producer' ? 'Visão de Produção foca Shows e custos do seu escopo.' : 'Vendas apenas acompanhadas não integram autoria comercial Nine.',
      period: periodStr,
    }),
    soldOriginal: makeSpec({
      key: 'soldOriginal',
      title: 'Volume originalmente vendido',
      entries: origEntries,
      rule: 'Volume original da coorte comercial no período, incluindo apresentações canceladas posteriormente (D07.3).',
      applicable: soldOwnApplicable,
      naReason: 'Fora do recorte comercial.',
      period: periodStr,
      neutralDelta: true,
    }),
    volume: makeSpec({
      key: 'volume',
      title: 'Volume acompanhado',
      entries: volumeEntries,
      rule: 'Total vigente no recorte autorizado, incluindo vendas full, intermediação externa e acompanhamento externo.',
      applicable: vm === 'institutional',
      naReason: 'Indicador institucional Nine.',
      period: periodStr,
      neutralDelta: true,
    }),
    external: makeSpec({
      key: 'external',
      title: 'Vendas externas acompanhadas',
      entries: extEntries,
      rule: 'Apresentações vigentes sem autoria comercial Nine, apenas acompanhadas no período.',
      applicable: extAccApplicable,
      naReason: 'Fora do recorte selecionado.',
      period: periodStr,
      neutralDelta: true,
    }),
    count: makeSpec({
      key: 'count',
      title: 'Apresentações confirmadas',
      entries: countEntries,
      type: 'count',
      rule: 'Quantidade de apresentações vigentes pela data de confirmação comercial (inclui membros de pacote global, ADV-05).',
      period: periodStr,
    }),
    countOwn: makeSpec({
      key: 'countOwn',
      title: 'Apresentações vendidas pela Nine',
      entries: countOwnEntries,
      type: 'count',
      applicable: vm === 'institutional' && scope !== 'external_accompanied',
      naReason: 'Autoria comercial Nine fora deste recorte.',
      rule: 'Apresentações vigentes com autoria comercial Nine no período.',
      period: periodStr,
    }),
    artists: makeSpec({
      key: 'artists',
      title: 'Artistas com vendas',
      entries: artistsEntries,
      type: 'distinct',
      rule: 'Artistas distintos com apresentação vigente confirmada no período (não aditivo).',
      period: periodStr,
    }),
    scheduled: makeSpec({
      key: 'scheduled',
      title: 'Shows programados',
      entries: scheduledEntries,
      type: 'count',
      rule: 'Apresentações vigentes pela data do Show (programação; realização factual requer fechamento/confirmação).',
      period: periodStr,
      neutralDelta: true,
    }),
    closedShows: makeSpec({
      key: 'closedShows',
      title: 'Shows fechados',
      entries: closedEntries,
      type: 'count',
      applicable: ['institutional', 'team', 'finance', 'artist'].includes(vm),
      naReason: 'Fechamento financeiro fora deste papel.',
      rule: 'Apresentações com fechamento financeiro concluído na data de conclusão.',
      period: periodStr,
    }),
    cache: makeSpec({
      key: 'cache',
      title: 'Ticket médio de cachê',
      entries: cacheEntries,
      type: 'avg',
      totalUniverseCount: soldActive.length,
      knownCount: knownCacheCount,
      coverage: knownCacheCount + ' de ' + soldActive.length + ' apresentações com base conhecida',
      rule: 'Média aritmética do cachê original por apresentação com base conhecida (D07.4). Sem imputação de zero nem rateio de pacote.',
      period: periodStr,
    }),
    bruto: makeSpec({
      key: 'bruto',
      title: 'Ticket médio bruto',
      entries: brutoEntries,
      type: 'avg',
      totalUniverseCount: soldActive.length,
      knownCount: knownBrutoCount,
      coverage: knownBrutoCount + ' de ' + soldActive.length + ' apresentações com preço individual conhecido',
      rule: 'Média aritmética do valor bruto por apresentação com preço individual conhecido (D07.4).',
      period: periodStr,
    }),
    cancel: makeSpec({
      key: 'cancel',
      title: 'Cancelamentos da coorte',
      entries: cancelCohortEntries,
      rule: 'Apresentações vendidas no período e posteriormente canceladas (data do cancelamento preservada separadamente, D07.3).',
      applicable: vm !== 'producer',
      naReason: 'Indicador comercial fora da visão de Produção.',
      period: periodStr,
      neutralDelta: true,
    }),
    cancelEvents: makeSpec({
      key: 'cancelEvents',
      title: 'Cancelamentos ocorridos',
      entries: cancelEventEntries,
      rule: 'Apresentações cujo evento de cancelamento ocorreu dentro do período, independentemente do mês da venda (D07.3).',
      applicable: vm !== 'producer',
      naReason: 'Indicador comercial fora da visão de Produção.',
      period: periodStr,
      neutralDelta: true,
    }),
    conversion: makeSpec({
      key: 'conversion',
      title: 'Conversão de negociações',
      entries: convEntries,
      type: 'pct',
      applicable: conversionApplicable,
      naReason: 'Conversão comercial disponível apenas em visões comerciais/gestão.',
      numerator: convConfirmed.length,
      denominator: convDen,
      coverage:
        convDen > 0
          ? convConfirmed.length + ' confirmadas de ' + convDen + ' encerradas (' + convOpen.length + ' em aberto à parte)'
          : 'Sem negociações encerradas no período (' + convOpen.length + ' em aberto à parte)',
      rule: 'Confirmadas alguma vez ÷ (confirmadas + expiradas/perdidas nunca confirmadas), conforme D07.5. Negociações abertas ficam fora do denominador.',
      extraMeta: { confirmed: convConfirmed.length, lost: convLost.length, open: convOpen.length },
      period: periodStr,
    }),
    openNegotiations: makeSpec({
      key: 'openNegotiations',
      title: 'Negociações em aberto',
      entries: openNegEntries,
      type: 'count',
      applicable: conversionApplicable,
      naReason: 'Fora desta visão.',
      rule: 'Negociações cadastradas ainda ativas sem confirmação comercial (exibidas separadamente da conversão).',
      period: periodStr,
      neutralDelta: true,
    }),
    nineReceipts: makeSpec({
      key: 'nineReceipts',
      title: 'Recebido do contratante · Nine',
      entries: nineRecEntries,
      applicable: nineReceiptsApplicable,
      naReason: 'Caixa sob custódia Nine fora deste contexto/escopo.',
      rule: 'Entradas efetivas de contratantes na custódia Nine (inclui valores de terceiros em trânsito; não é receita própria Nine).',
      period: periodStr,
    }),
    extReceipts: makeSpec({
      key: 'extReceipts',
      title: 'Recebido · Equipe externa',
      entries: extRecEntries,
      applicable: extReceiptsApplicable,
      naReason: 'Recebimentos de equipes externas fora do recorte Full.',
      rule: 'Entradas efetivas de contratantes sob custódia direta de equipe externa.',
      period: periodStr,
    }),
    clientReceipts: makeSpec({
      key: 'clientReceipts',
      title: vm === 'team' ? 'Recebido dos contratantes' : 'Recebido · todos titulares',
      entries: allClientRecEntries,
      applicable: financeSectionApplicable,
      naReason: 'Fluxo de recebimentos disponível para gestão e financeiro.',
      coverage:
        unknownRecEntries.length > 0
          ? unknownRecEntries.length + ' lançamento(s) com origem pendente de conferência'
          : '',
      rule: 'Entradas reais de contratantes deduplicadas por depósito, sem somar repasses entre equipes.',
      period: periodStr,
    }),
    refunds: makeSpec({
      key: 'refunds',
      title: 'Devoluções registradas',
      entries: periodRefunds,
      applicable: financeSectionApplicable,
      naReason: 'Disponível nas visões financeiras.',
      rule: 'Saídas efetivas de devolução em Shows cancelados, registradas em sua data real (D07.3).',
      period: periodStr,
      neutralDelta: true,
    }),
    plan: makeSpec({
      key: 'plan',
      title: 'Previsão negociada',
      entries: periodPlanEntries,
      applicable: financeSectionApplicable,
      naReason: 'Previsão financeira disponível para gestão e financeiro.',
      rule: 'Parcelas pactuadas datadas no período (horizonte futuro próprio, UX4-Q04; não equivale a dinheiro recebido).',
      period: periodStr,
      neutralDelta: true,
    }),
    planFuture: makeSpec({
      key: 'planFuture',
      title: 'Previsão futura total',
      entries: futurePlanEntries,
      applicable: financeSectionApplicable,
      naReason: 'Previsão financeira disponível para gestão e financeiro.',
      rule: 'Todas as parcelas negociadas com vencimento a partir da data de observação (' + formatDate(projection.cutoff) + '), sem corte retroativo (UX4-Q04).',
      period: projection.cutoff + '|2999-12-31',
      neutralDelta: true,
    }),
    unknownPlan: makeSpec({
      key: 'unknownPlan',
      title: 'Saldo contratado sem previsão datada',
      entries: unknownPlanEntries,
      applicable: financeSectionApplicable,
      naReason: 'Disponível nas visões financeiras.',
      rule: 'Parcela do volume contratado vigente da coorte ainda sem data pactuada (nunca inventa mês; posição vigente hoje).',
      period: periodStr,
      neutralDelta: true,
    }),
    rep: makeSpec({
      key: 'rep',
      title: vm === 'team' ? 'Repasses entre equipes' : 'Repasses realizados',
      entries: periodTransferEntries,
      applicable: financeSectionApplicable,
      naReason: 'Disponível nas visões financeiras.',
      rule: 'Transferências efetivas entre equipes na data realizada (não são novas vendas nem novos recebimentos).',
      period: periodStr,
      neutralDelta: true,
    }),
    transitPending: makeSpec({
      key: 'transitPending',
      title: 'Terceiros em trânsito (pendente)',
      entries: currentTransitEntries,
      applicable: financeSectionApplicable,
      naReason: 'Disponível nas visões financeiras.',
      rule: 'Posição vigente hoje das obrigações de repasse entre equipes ainda em aberto.',
      period: periodStr,
      neutralDelta: true,
    }),
    feeDue: makeSpec({
      key: 'feeDue',
      title: 'Fee Nine devido (coorte)',
      entries: feeDueEntries,
      applicable: feeApplicable,
      naReason: 'Fee próprio Nine fora deste recorte externo.',
      coverage:
        feeDueEntries.length
          ? feeDueEntries.filter((e) => e.v != null).length + ' de ' + feeDueEntries.length + ' com base conhecida'
          : '',
      rule: 'Fee Nine sobre cachê original das vendas do período (posição vigente hoje para a coorte; não é caixa).',
      period: periodStr,
    }),
    feePaid: makeSpec({
      key: 'feePaid',
      title: 'Fee Nine acertado',
      entries: feePaidEntries,
      applicable: feeApplicable,
      naReason: 'Fee próprio Nine fora deste recorte externo.',
      rule: 'Fee efetivamente acertado pela data do acerto interno (não equivale a entrada bancária adicional).',
      period: periodStr,
    }),
    feeOpen: makeSpec({
      key: 'feeOpen',
      title: 'Fee Nine pendente (coorte)',
      entries: feeOpenEntries,
      applicable: feeApplicable,
      naReason: 'Fee próprio Nine fora deste recorte externo.',
      rule: 'Saldo vigente hoje de Fee Nine da coorte de venda selecionada.',
      period: periodStr,
      neutralDelta: true,
    }),
    taxDue: makeSpec({
      key: 'taxDue',
      title: 'Taxas de equipes devidas',
      entries: taxDueEntries,
      applicable: taxApplicable,
      naReason: 'Taxas de equipes externas fora do recorte Full.',
      rule: 'Obrigações ativas de Taxa Nine Shows na coorte de venda (isentos não geram cobrança R$ 0).',
      period: periodStr,
    }),
    taxDeclared: makeSpec({
      key: 'taxDeclared',
      title: 'Taxas informadas (a conferir)',
      entries: taxDeclaredEntries,
      applicable: taxApplicable,
      naReason: 'Taxas de equipes externas fora do recorte Full.',
      rule: 'Pagamentos informados pela equipe externa aguardando conferência Nine (nunca contam como receita confirmada Nine, D05.5).',
      period: periodStr,
      neutralDelta: true,
    }),
    taxNotLocated: makeSpec({
      key: 'taxNotLocated',
      title: 'Taxas não localizadas',
      entries: taxNotLocEntries,
      applicable: taxApplicable,
      naReason: 'Taxas de equipes externas fora do recorte Full.',
      rule: 'Pagamentos informados que a Nine sinalizou como não localizados no extrato (aguardando complementação/conferência).',
      period: periodStr,
      neutralDelta: true,
    }),
    taxPaid: makeSpec({
      key: 'taxPaid',
      title: vm === 'team' ? 'Taxa Nine confirmada' : 'Taxas de equipes recebidas',
      entries: taxPaidEntries,
      applicable: taxApplicable,
      naReason: 'Taxas de equipes externas fora do recorte Full.',
      rule: 'Recebimentos efetivamente confirmados pela Nine em titular autorizado (D05.5 / R05–R06).',
      period: periodStr,
    }),
    taxExcess: makeSpec({
      key: 'taxExcess',
      title: 'Excedente em taxas',
      entries: taxExcessEntries,
      applicable: taxApplicable,
      naReason: 'Taxas de equipes externas fora do recorte Full.',
      rule: 'Valores pagos ou informados acima da Taxa Nine devida (mantidos explicitamente para regularização, R07).',
      period: periodStr,
      neutralDelta: true,
    }),
    taxOpen: makeSpec({
      key: 'taxOpen',
      title: 'Taxas a receber (coorte)',
      entries: taxOpenEntries,
      applicable: taxApplicable,
      naReason: 'Taxas de equipes externas fora do recorte Full.',
      rule: 'Saldo vigente hoje das Taxas Nine da coorte de venda selecionada.',
      period: periodStr,
      neutralDelta: true,
    }),
    commEstimated: makeSpec({
      key: 'commEstimated',
      title: vm === 'seller' ? 'Minhas comissões previstas' : 'Comissões previstas',
      entries: commEstEntries,
      applicable: commApplicable,
      naReason: 'Comissões fora desta visão.',
      rule: 'Comissões previstas/constituídas das vendas confirmadas no período (posição vigente hoje para a coorte).',
      period: periodStr,
    }),
    commDue: makeSpec({
      key: 'commDue',
      title: vm === 'seller' ? 'Minhas comissões a receber' : 'Comissões devidas',
      entries: commDueEntries,
      applicable: commApplicable,
      naReason: 'Comissões fora desta visão.',
      rule: 'Saldo vigente hoje de comissões ainda não pagas da coorte.',
      period: periodStr,
      neutralDelta: true,
    }),
    commPaid: makeSpec({
      key: 'commPaid',
      title: vm === 'seller' ? 'Minhas comissões pagas' : 'Comissões pagas',
      entries: commPaidEntries,
      applicable: commApplicable,
      naReason: 'Comissões fora desta visão.',
      rule: 'Comissões efetivamente pagas na data real do pagamento.',
      period: periodStr,
    }),
    expensesPaid: makeSpec({
      key: 'expensesPaid',
      title: 'Despesas pagas conhecidas',
      entries: expPaidEntries,
      applicable: costsApplicable,
      naReason: 'Custos de produção fora desta visão.',
      coverage:
        vm === 'institutional' && scope !== 'full'
          ? 'Cobertura externa parcial (custos de equipes externas sem gestão Nine podem estar indisponíveis)'
          : '',
      rule: 'Despesas e pagamentos de equipe efetivamente pagos na data real; ausência externa nunca equivale a zero.',
      period: periodStr,
      neutralDelta: true,
    }),
    expensesDue: makeSpec({
      key: 'expensesDue',
      title: 'Despesas a pagar (vigente)',
      entries: expDueEntries,
      applicable: costsApplicable,
      naReason: 'Custos de produção fora desta visão.',
      rule: 'Saldo vigente hoje das despesas registradas ainda pendentes de pagamento.',
      period: periodStr,
      neutralDelta: true,
    }),
    sharesPaid: makeSpec({
      key: 'sharesPaid',
      title: vm === 'artist' ? 'Meus repasses de carreira pagos' : 'Carreira paga conhecida',
      entries: sharesPaidEntries,
      applicable: ['institutional', 'team', 'finance', 'artist'].includes(vm),
      naReason: 'Participações de carreira fora desta visão.',
      rule: 'Participações efetivamente pagas na data real do pagamento.',
      period: periodStr,
    }),
    sharesProvisional: makeSpec({
      key: 'sharesProvisional',
      title: vm === 'artist' ? 'Carreira provisória (Shows abertos)' : 'Carreira provisória (em andamento)',
      entries: sharesProvEntries,
      applicable: ['institutional', 'team', 'finance', 'artist'].includes(vm),
      naReason: 'Fora desta visão.',
      rule: 'Estimativa em andamento de Shows ainda não fechados (NÃO equivale a demonstrativo definitivo, C24).',
      period: periodStr,
      neutralDelta: true,
    }),
    sharesClosed: makeSpec({
      key: 'sharesClosed',
      title: vm === 'artist' ? 'Carreira fechada (demonstrativos)' : 'Resultado carreira fechado',
      entries: sharesClosedEntries,
      applicable: ['institutional', 'team', 'finance', 'artist'].includes(vm),
      naReason: 'Fora desta visão.',
      rule: 'Participações consolidadas em fechamentos financeiros concluídos na data de conclusão.',
      period: periodStr,
    }),
    beneficiaries: makeSpec({
      key: 'beneficiaries',
      title: 'Beneficiários pagos',
      entries: beneficiariesEntries,
      type: 'distinct',
      applicable: ['institutional', 'team', 'finance'].includes(vm),
      naReason: 'Prestação por beneficiário disponível para gestão e financeiro.',
      rule: 'Pessoas/empresas distintas que receberam pagamentos efetivos (despesas, comissões ou carreira) sem duplicar multipapel.',
      period: periodStr,
      neutralDelta: true,
    }),
  };

  return {
    range,
    periodStr,
    scope,
    viewMode: vm,
    shows: authShows,
    soldActive,
    soldOwn,
    soldExtAcc,
    soldCanceledCohort,
    canceledEvents,
    metrics,
    nineOwnSummary,
    beneficiaryRows,
    clientRecurrence,
    venueRecurrence,
    rankingByValue,
    rankingByCount,
    canSeeRanking: projection.canSeeRanking && !(vm === 'institutional' && scope === 'external_accompanied'),
    rankingIsAggregatedOnly: projection.rankingIsAggregatedOnly,
    unknownReceiptsCount: unknownRecEntries.length,
  };
}

/**
 * UX4-Q01: Resolve active chart metric for a tab, NEVER keeping a non-applicable metric active!
 */
export function tabMetricKeys(tabId, model) {
  const vm = model.viewMode;
  const overviewByRole =
    vm === 'finance'
      ? ['clientReceipts', 'planFuture', 'feePaid', 'taxPaid', 'expensesPaid', 'nineReceipts', 'extReceipts', 'rep', 'commPaid', 'sharesClosed', 'sharesPaid', 'sold', 'count']
      : vm === 'artist'
        ? ['scheduled', 'sharesClosed', 'sharesPaid', 'sharesProvisional', 'closedShows', 'cache', 'bruto', 'sold', 'count']
        : vm === 'producer'
          ? ['scheduled', 'count', 'artists', 'expensesPaid', 'expensesDue']
          : [
              'sold', 'count', 'cache', 'feePaid', 'taxPaid', 'clientReceipts',
              'commPaid', 'expensesPaid', 'sharesClosed', 'sharesPaid', 'conversion',
              'volume', 'external', 'countOwn', 'bruto', 'cancelEvents', 'scheduled',
            ];
  const map = {
    overview: overviewByRole,
    commercial: [
      'sold', 'soldOriginal', 'conversion', 'openNegotiations', 'countOwn',
      'count', 'external', 'bruto', 'cache', 'cancel', 'cancelEvents', 'volume',
    ],
    artists: ['artists', 'scheduled', 'closedShows', 'cache', 'bruto', 'sold', 'count'],
    finance: [
      'clientReceipts', 'nineReceipts', 'extReceipts', 'plan', 'planFuture',
      'rep', 'transitPending', 'feePaid', 'feeDue', 'taxPaid', 'taxDeclared',
      'commPaid', 'sharesClosed', 'sharesProvisional', 'refunds',
    ],
    costs: ['expensesPaid', 'expensesDue', 'sharesPaid', 'commPaid', 'beneficiaries'],
  };
  const candidates = map[tabId] || map.overview;
  return candidates.filter((k) => model.metrics[k]?.applicable);
}

export function resolveActiveMetricKey(tabId, model, requestedKey) {
  const allowed = tabMetricKeys(tabId, model);
  if (requestedKey && allowed.includes(requestedKey) && model.metrics[requestedKey]?.applicable) {
    return requestedKey;
  }
  return allowed[0] || 'count';
}

/**
 * Time-series buckets & comparison delta (UX4-Q02 / UX4-Q05).
 */
export function buildTimeBuckets(range) {
  const [a, b] = range;
  if (!a || !b || a === '1900-01-01' || b === '2999-12-31') return [];
  const n = spanDays(a, b);
  const out = [];
  let d = a;
  let guard = 0;
  while (d <= b && guard++ < 400) {
    let e = n <= 35 ? d : n <= 110 ? addDaysIso(d, 6) : endOfMonth(d.slice(0, 7));
    if (e > b) e = b;
    out.push({
      a: d,
      b: e,
      label: n <= 110 ? d.slice(8, 10) + '/' + d.slice(5, 7) : d.slice(5, 7) + '/' + d.slice(2, 4),
    });
    d = addDaysIso(e, 1);
  }
  return out;
}

export function computeComparisonDelta(currentSpec, priorSpec) {
  if (!currentSpec || !currentSpec.applicable || currentSpec.value == null) {
    return { text: 'Sem base', cls: 'neutral', pct: null };
  }
  if (!priorSpec || !priorSpec.applicable || priorSpec.value == null) {
    return { text: 'Sem base anterior', cls: 'neutral', pct: null };
  }
  const cur = currentSpec.value;
  const prev = priorSpec.value;
  if (prev === 0n) {
    if (cur === 0n) return { text: 'Sem variação', cls: 'neutral', pct: 0 };
    return { text: 'Sem base percentual', cls: 'neutral', pct: null };
  }
  const diff = cur - prev;
  const pct = (Number(diff) / Math.abs(Number(prev))) * 100;
  const formatted = (pct > 0 ? '↑ +' : pct < 0 ? '↓ ' : '') + pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const cls = currentSpec.neutralDelta ? 'neutral' : pct > 0 ? 'up' : pct < 0 ? 'down' : 'neutral';
  return { text: formatted, cls, pct };
}

export function buildShortInsight(currentSpec, priorSpec) {
  if (!currentSpec || !currentSpec.applicable) {
    return currentSpec?.naReason || 'Indicador não aplicável a este recorte.';
  }
  if (currentSpec.value == null || currentSpec.status === 'unknown') {
    return 'Ainda não há base conhecida suficiente para calcular este indicador neste recorte.';
  }
  if (!priorSpec || priorSpec.value == null) {
    return 'Total do recorte: ' + formatMetricValue(currentSpec) + (currentSpec.coverage ? ' · ' + currentSpec.coverage + '.' : '.');
  }
  const cur = currentSpec.value;
  const prev = priorSpec.value;
  if (prev === 0n && cur !== 0n) {
    return 'Há resultado neste período (' + formatMetricValue(currentSpec) + '), sem base percentual no período comparado.';
  }
  if (cur === prev) {
    return 'O indicador permaneceu estável em ' + formatMetricValue(currentSpec) + ' frente ao período comparado.';
  }
  const absDiff = cur > prev ? cur - prev : prev - cur;
  const diffText =
    currentSpec.type === 'count' || currentSpec.type === 'distinct'
      ? Number(absDiff).toLocaleString('pt-BR')
      : currentSpec.type === 'pct'
        ? (Number(absDiff) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' p.p.'
        : formatMoneyBig(absDiff);
  return diffText + (cur > prev ? ' a mais' : ' a menos') + ' que no período comparado.';
}

export function buildTimeSeries(projection, filters, metricKey, range, compareRange = null, compareMode = 'none') {
  // Auto-bound 'all' range to actual data span so charts always render cleanly
  let chartRange = range;
  if (range[0] === '1900-01-01' || range[1] === '2999-12-31') {
    const allDates = [
      ...projection.shows.map((s) => s.saleDate),
      ...projection.shows.map((s) => s.showDate),
      ...projection.receipts.map((r) => r.date),
      ...projection.plans.map((p) => p.date),
    ].filter(Boolean).sort();
    if (!allDates.length) return [];
    chartRange = [allDates[0].slice(0, 7) + '-01', endOfMonth(allDates.at(-1).slice(0, 7))];
  }
  const buckets = buildTimeBuckets(chartRange);
  const [a] = chartRange;
  const [pa] = compareRange || [a];
  return buckets.map((b) => {
    const curModel = evaluateReportModel(projection, filters, [b.a, b.b]);
    const current = curModel.metrics[metricKey];
    let prior = null;
    if (compareRange && compareMode !== 'none') {
      const pRange =
        compareMode === 'year'
          ? [priorYearDate(b.a), priorYearDate(b.b)]
          : [addDaysIso(pa, spanDays(a, b.a) - 1), addDaysIso(pa, spanDays(a, b.b) - 1)];
      prior = evaluateReportModel(projection, filters, pRange).metrics[metricKey];
    }
    return {
      ...b,
      current,
      prior,
      v: current?.applicable ? current.value : null,
      pv: prior?.applicable ? prior.value : null,
    };
  });
}

/**
 * Group a metric's entries by a dimension, recomputing averages/percents strictly from numerator/denominator!
 */
export function groupMetricSpec(spec, groupBy) {
  if (!spec || !spec.applicable) return [];
  const map = new Map();
  for (const e of spec.entries) {
    const key =
      groupBy === 'beneficiary'
        ? e.beneficiaryName || e.extra || 'Sem informação'
        : e.s?.[groupBy] || 'Sem informação';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(e);
  }
  return [...map.entries()]
    .map(([name, entries]) => {
      let sp;
      if (spec.type === 'pct') {
        const conf = entries.filter((e) => e.v === 1n).length;
        const den = entries.length;
        sp = makeSpec({
          key: spec.key,
          title: name + ' · ' + spec.title,
          entries,
          type: 'pct',
          numerator: conf,
          denominator: den,
          coverage: conf + ' de ' + den + ' encerradas',
          rule: spec.rule,
          period: spec.period,
        });
      } else {
        const known = entries.filter((e) => e.v != null).length;
        sp = makeSpec({
          key: spec.key,
          title: name + ' · ' + spec.title,
          entries,
          type: spec.type,
          totalUniverseCount: entries.length,
          knownCount: known,
          coverage: spec.type === 'avg' ? known + ' de ' + entries.length + ' com base conhecida' : '',
          rule: spec.rule,
          period: spec.period,
        });
      }
      return { name, spec: sp };
    })
    .sort((x, y) => {
      const xv = x.spec.value ?? -999999999999n;
      const yv = y.spec.value ?? -999999999999n;
      if (yv > xv) return 1;
      if (yv < xv) return -1;
      return x.name.localeCompare(y.name, 'pt-BR');
    });
}

/**
 * CSV Formula-Injection Safe Formatter (RFC 4180 + OWASP formula neutralization + UTF-8 BOM).
 */
export function sanitizeCsvCell(raw) {
  const str = String(raw ?? '');
  // Neutralize formula injection (=, +, @, tab, CR, or leading '-' unless purely numeric negative like -123,45)
  const dangerous =
    /^[\t\r]*[=+@]/.test(str) ||
    /^[\t\r]+/.test(str) ||
    (/^[\t\r]*-/.test(str) && !/^-\d+(?:[.,]\d+)?$/.test(str.trim()));
  const safe = dangerous ? "'" + str : str;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function buildCsvContent(headers, rows) {
  const lines = [headers, ...rows].map((row) => row.map(sanitizeCsvCell).join(';'));
  return '\ufeff' + lines.join('\r\n');
}

export function buildMetricCompositionCsv(spec, scopeText, includeAgreementIds = true) {
  const headers = [
    'Indicador',
    'Recorte',
    'Estado / Cobertura',
    ...(includeAgreementIds ? ['ID apresentação', 'ID acordo'] : []),
    'Artista',
    'Show',
    'Cidade',
    'UF',
    'Estabelecimento',
    'Data pertinente',
    'Natureza',
    'Informação',
    'Valor contribuição',
  ];
  const stateCol =
    !spec.applicable
      ? 'Não se aplica'
      : spec.status === 'unknown'
        ? 'Sem base'
        : spec.coverage || 'Completo';
  const rows = (spec.entries ?? []).map((e) => [
    spec.title,
    scopeText,
    stateCol,
    ...(includeAgreementIds ? [e.s?.id || '', e.s?.dealId || ''] : []),
    e.s?.artist || '',
    e.s?.title || '',
    e.s?.city || '',
    e.s?.uf || '',
    e.s?.venue || '',
    e.d ? formatDate(e.d) : 'Sem data',
    e.kind || '',
    e.extra || '',
    spec.type === 'count' || spec.type === 'distinct'
      ? '1'
      : spec.type === 'pct'
        ? e.v === 1n
          ? 'Confirmada'
          : 'Não confirmada'
        : e.v == null
          ? 'Sem base'
          : (Number(e.v) / 100).toFixed(2).replace('.', ','),
  ]);
  return buildCsvContent(headers, rows);
}
