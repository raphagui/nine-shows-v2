import { applyCommercialChange } from './commercial-impact.mjs';
import { reusableSignal, signalScope } from './signals.mjs';
export const DEMO_DAY = '2026-12-02';
export const ARTISTS = ['Luna Vale', 'Banda Horizonte', 'Duo Maré', 'Caio Nuvem'];
export const ROLES = {
  ana: { name: 'Ana Torres', label: 'Vendedora responsável', initials: 'AT', seller: true, beneficiaryId: 'seller-ana' },
  bruno: { name: 'Bruno Lima', label: 'Vendedor colega', initials: 'BL', seller: true, beneficiaryId: 'seller-bruno' },
  admin: { name: 'Marina Costa', label: 'ADMIN', initials: 'MC', admin: true, beneficiaryId: 'seller-admin' },
  artist: { name: 'Luna Vale', label: 'Artista', initials: 'LV', artist: ARTISTS[0] },
  lia: { name: 'Lia Nascimento', label: 'Produtora', initials: 'LN', producer: true },
  ivo: { name: 'Ivo Luz', label: 'Produtor', initials: 'IL', producer: true },
  dupla: { name: 'Nina Prado', label: 'Vendedora e produtora', initials: 'NP', seller: true, producer: true, beneficiaryId: 'seller-dupla' },
  finance: { name: 'Dani Lopes', label: 'Financeiro', initials: 'DL', finance: true },
  manager: { name: 'Rafa Monte', label: 'Gestor', initials: 'RM' },
};
export function configureEnvironment({ artists, roles } = {}) {
  if (Array.isArray(artists) && artists.length) ARTISTS.splice(0, ARTISTS.length, ...artists);
  if (roles && typeof roles === 'object') {
    for (const key of Object.keys(ROLES)) delete ROLES[key];
    Object.assign(ROLES, roles);
  }
}
export const isAdmin = role => {
  const key = typeof role === 'object' && role ? (role.role || role.id || '') : String(role ?? '').split('@')[0];
  return key === 'admin' || Boolean(ROLES[key]?.admin);
};
function actorParts(actor) {
  if (!actor) return { role: '', ctx: null };
  if (typeof actor === 'object') return { role: actor.role || actor.roleKey || actor.id || '', ctx: actor.ctx || actor.teamId || null };
  const raw = String(actor);
  const at = raw.indexOf('@');
  return at > 0 ? { role: raw.slice(0, at), ctx: raw.slice(at + 1) || null } : { role: raw, ctx: null };
}
function activePersonLink(state, actor) {
  const { role, ctx } = actorParts(actor);
  if (!Array.isArray(state?.people) || !state.people.length) return { enforced: false, role, ctx, active: true, link: null, person: null, isNineAdmin: isAdmin(role) };
  const p = state.people.find(item => item.id === role || item.roleKey === role);
  if (!p) return { enforced: true, role, ctx, active: false, link: null, person: null, isNineAdmin: false };
  const activeLinks = (p.links ?? []).filter(l => l.active && Array.isArray(l.roles) && l.roles.length > 0);
  const hasNineAdmin = activeLinks.some(l => l.org === 'team-nine' && l.roles.includes('admin'));
  let link = null;
  if (ctx) {
    link = activeLinks.find(l => l.org === ctx) || null;
    if (!link && hasNineAdmin) {
      const target = (state.teams ?? []).find(t => t.id === ctx && t.participating !== false);
      if (target) link = { org: target.id, roles: ['admin', 'manager', 'producer', 'finance'], artists: target.artists ?? [], artistScopeMode: 'all', active: true, transversalAdmin: true };
    }
  } else {
    link = activeLinks.find(l => l.org === 'team-nine') ?? activeLinks[0] ?? null;
  }
  const effectiveCtx = link?.org ?? null;
  const isNineAdmin = Boolean(hasNineAdmin && link && (effectiveCtx === 'team-nine' || link.transversalAdmin));
  return { enforced: true, role: p.roleKey || p.id, ctx: effectiveCtx, active: Boolean(link), link, person: p, isNineAdmin };
}
export const LABELS = {
  negotiation: 'Em negociação', confirmed: 'Confirmado', postponed: 'Adiado',
  canceled: 'Cancelado', expired: 'Expirado', historical: 'Fechamento histórico',
};
export const uid = () => typeof crypto.randomUUID === 'function' ? crypto.randomUUID() :
  Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
const now = () => new Date().toISOString();
const active = show => show.phase === 'active';
export const status = show => active(show) ? (show.confirmedWith ? 'confirmed' : 'negotiation') : show.phase;
export const canSell = (role, state = null) => {
  const { role: key, ctx } = actorParts(role);
  if (state?.people) {
    const info = activePersonLink(state, role);
    if (!info.active) return false;
    if (info.ctx && info.ctx !== 'team-nine') return false;
    return info.isNineAdmin || (info.link?.roles ?? []).includes('seller');
  }
  if (ctx && ctx !== 'team-nine') return false;
  return isAdmin(key) || Boolean(ROLES[key]?.seller);
};
function isShowNonParticipating(state, show) {
  if (!show) return false;
  const nonPartTeams = (state?.teams ?? []).filter(t => t.participating === false);
  if (!nonPartTeams.length) return false;
  const nonPartIds = new Set(nonPartTeams.map(t => t.id));
  if (nonPartIds.has(show.financeTeamId) || nonPartIds.has(show.productionTeamId)) return true;
  if (!show.financeTeamId && !show.productionTeamId) {
    const nonPartArtists = new Set(nonPartTeams.flatMap(t => t.artists ?? []));
    return nonPartArtists.has(show.artist);
  }
  return false;
}
function domainShowFinanceTeam(state, show) {
  if (!show) return null;
  const recorded = show.economicTerms?.at(-1);
  const scope = recorded?.scope ?? show.confirmedEconomicSnapshot?.scope ?? show.financeScope ?? 'unknown';
  if (scope === 'internal') return 'team-nine';
  if (scope === 'none' || scope === 'unknown') return null;
  const hasTeam = (id) => Boolean(id && (state.teams ?? []).some(t => t.id === id));
  if (recorded?.financeTeamId && recorded.financeTeamId !== 'team-nine' && hasTeam(recorded.financeTeamId)) return recorded.financeTeamId;
  if (show.financeTeamId && show.financeTeamId !== 'team-nine' && hasTeam(show.financeTeamId)) return show.financeTeamId;
  if (Object.hasOwn(show, 'financeTeamId') && show.financeTeamId === null) return null;
  const prof = state.artistProfiles?.[show.artist]?.at(-1);
  if (prof?.teamId && prof.teamId !== 'team-nine' && hasTeam(prof.teamId)) return prof.teamId;
  const ext = (state.teams ?? []).find(t => t.kind === 'external' && (t.artists ?? []).includes(show.artist));
  return ext?.id ?? null;
}
function domainShowProductionTeam(state, show) {
  if (!show) return null;
  const assignment = show.productionAssignment;
  if (!assignment || assignment === 'unassigned' || assignment === 'none') return null;
  const hasTeam = (id) => Boolean(id && (state.teams ?? []).some(t => t.id === id));
  if (show.productionTeamId && hasTeam(show.productionTeamId)) return show.productionTeamId;
  if (assignment === 'external') {
    const prof = state.artistProfiles?.[show.artist]?.at(-1);
    if (prof?.teamId && prof.teamId !== 'team-nine' && hasTeam(prof.teamId)) return prof.teamId;
    const ext = (state.teams ?? []).find(t => t.kind === 'external' && (t.artists ?? []).includes(show.artist));
    return ext?.id ?? null;
  }
  const assignedPerson = (state.people ?? []).find(p => p.id === assignment || p.roleKey === assignment);
  if (assignedPerson) {
    const nineProd = (assignedPerson.links ?? []).some(l => l.org === 'team-nine' && (l.roles ?? []).includes('producer'));
    if (nineProd || ROLES[assignment]?.producer) return 'team-nine';
    const extProd = (assignedPerson.links ?? []).find(l => l.org !== 'team-nine' && ((l.roles ?? []).includes('producer') || (l.roles ?? []).includes('manager')));
    if (extProd) return extProd.org;
  }
  return 'team-nine';
}
function domainLinkArtistAuthorized(info, team, artist) {
  if (!info?.active || !artist) return false;
  if (info.isNineAdmin) return true;
  const link = info.link;
  if (!link) return false;
  if (link.transversalAdmin || link.artistScopeMode === 'all') return true;
  // R11: lista vazia [] nunca expande para todos os artistas da equipe!
  if (link.artistScopeMode === 'selected' || Array.isArray(link.artists)) {
    return Array.isArray(link.artists) && link.artists.includes(artist);
  }
  if (
    link.org === 'team-nine' &&
    link.active &&
    (link.roles ?? []).some(r => ['admin', 'seller', 'finance', 'manager'].includes(r))
  ) {
    return true;
  }
  return false;
}
function showBelongsToTeamInfo(state, show, info, deal = null) {
  if (!show || !info?.ctx || info.ctx === 'team-nine') return false;
  if (isShowNonParticipating(state, show)) return false;
  const team = (state.teams ?? []).find(t => t.id === info.ctx);
  if (!team || team.participating === false) return false;

  // R12: responsabilidade histórica/registrada da equipe (separada do roster atual do artista!)
  const finTeam = domainShowFinanceTeam(state, show);
  const prodTeam = domainShowProductionTeam(state, show);
  const originTeam = deal?.originTeamId || show.commercialTeamId || null;
  const feeDebtor = show.teamFeeObligation?.debtorTeamId || null;
  const closureTeams = Object.keys(show.teamClosures ?? {}).filter(k => show.teamClosures[k]?.length > 0);
  const explicitTeams = Array.isArray(show.authorizedTeams) ? show.authorizedTeams : [];
  const recorded = new Set([finTeam, prodTeam, originTeam, feeDebtor, ...closureTeams, ...explicitTeams].filter(Boolean));

  const belongsToTeam = recorded.has(info.ctx)
    ? true
    : recorded.size > 0
      ? false
      : (team.artists ?? []).includes(show.artist);
  if (!belongsToTeam) return false;

  // R13: política unificada AND — exige responsabilidade da equipe E artista autorizado pelo escopo!
  return info.isNineAdmin || domainLinkArtistAuthorized(info, team, show.artist);
}
export const canAccessCommercial = (role, state = null) => {
  const { role: key, ctx } = actorParts(role);
  if (state?.people) {
    const info = activePersonLink(state, role);
    if (!info.active) return false;
    const roles = info.link?.roles ?? [];
    if (info.ctx && info.ctx !== 'team-nine') {
      return Boolean(info.isNineAdmin || roles.includes('manager') || roles.includes('admin'));
    }
    return Boolean(info.isNineAdmin || roles.includes('seller'));
  }
  if (ctx && ctx !== 'team-nine') return false;
  return isAdmin(key) || Boolean(ROLES[key]?.seller);
};
export const canRead = (role, deal, state = null) => {
  const { role: key } = actorParts(role);
  if (!deal) return false;
  if (state?.people) {
    const info = activePersonLink(state, role);
    if (!info.active) return false;
    const roles = info.link?.roles ?? [];
    if (info.ctx && info.ctx !== 'team-nine') {
      if (!(info.isNineAdmin || roles.includes('manager') || roles.includes('admin'))) return false;
      if (Array.isArray(deal.shows)) {
        return deal.shows.some(s => showBelongsToTeamInfo(state, s, info, deal));
      }
      const sameOwner = info.isNineAdmin || info.role === deal.owner || info.person?.id === deal.owner;
      const hasArtistScope = info.isNineAdmin || !(info.link?.artistScopeMode === 'selected' || Array.isArray(info.link?.artists)) || (info.link?.artists?.length ?? 0) > 0;
      return Boolean(sameOwner && hasArtistScope);
    }
    if (info.isNineAdmin) {
      return !(deal.shows ?? []).some(s => isShowNonParticipating(state, s));
    }
    const nineTeam = (state.teams ?? []).find(t => t.id === 'team-nine');
    const artistOk = Array.isArray(deal.shows)
      ? deal.shows.some(s => domainLinkArtistAuthorized(info, nineTeam, s.artist))
      : !(info.link?.artistScopeMode === 'selected' || Array.isArray(info.link?.artists)) || (info.link?.artists?.length ?? 0) > 0;
    return Boolean(
      roles.includes('seller') &&
      !deal.externalSale &&
      (info.role === deal.owner || info.person?.id === deal.owner) &&
      artistOk,
    );
  }
  return isAdmin(key) || (canSell(key) && key === deal.owner);
};
export const canReadShow = (role, deal, show, state = null) => {
  if (!deal || !show || !canRead(role, deal, state)) return false;
  if (state?.people) {
    const info = activePersonLink(state, role);
    if (!info.active) return false;
    if (info.ctx && info.ctx !== 'team-nine') {
      return showBelongsToTeamInfo(state, show, info, deal);
    }
    if (!info.isNineAdmin) {
      const nineTeam = (state.teams ?? []).find(t => t.id === 'team-nine');
      return domainLinkArtistAuthorized(info, nineTeam, show.artist);
    }
  }
  return true;
};
export const canManageAgreement = (role, deal, state = null) => {
  if (!deal || !canRead(role, deal, state)) return false;
  if (state?.people) {
    const info = activePersonLink(state, role);
    if (!info.active) return false;
    if (info.ctx && info.ctx !== 'team-nine') {
      const roles = info.link?.roles ?? [];
      if (!(info.isNineAdmin || roles.includes('manager') || roles.includes('admin'))) return false;
      // Equipe externa só altera acordo inteiro se a venda for exclusivamente dela (nunca unilateralmente em venda Nine ou pacote misto).
      return Boolean(
        deal.externalSale &&
        deal.originTeamId === info.ctx &&
        (deal.shows ?? []).length > 0 &&
        (deal.shows ?? []).every(s => showBelongsToTeamInfo(state, s, info, deal)),
      );
    }
  }
  return true;
};
export const canEditShowLocal = (role, deal, show, state = null) => {
  if (!deal || !show) return false;
  if (canManageAgreement(role, deal, state) && canReadShow(role, deal, show, state)) return true;
  if (state?.people) {
    const info = activePersonLink(state, role);
    if (!info.active) return false;
    if (info.ctx && info.ctx !== 'team-nine') {
      const roles = info.link?.roles ?? [];
      return Boolean(
        (info.isNineAdmin || roles.includes('manager') || roles.includes('admin')) &&
        showBelongsToTeamInfo(state, show, info, deal),
      );
    }
  }
  return false;
};
export const canEditSharedAgreement = (role, deal, state) =>
  canManageAgreement(role, deal, state) && deal.shows.every(show => canEditShowLocal(role, deal, show, state));

export const canSee = (role, show, state = null) => {
  const { role: key } = actorParts(role);
  if (state?.people) {
    const info = activePersonLink(state, role);
    if (!info.active || !show) return false;
    const roles = info.link?.roles ?? [];
    if (info.isNineAdmin) {
      if (isShowNonParticipating(state, show)) return false;
      if (info.ctx === 'team-nine') return true;
      const d = findShow(state, show.id)?.deal || null;
      return showBelongsToTeamInfo(state, show, info, d);
    }
    if (roles.includes('artist') && info.person?.artist) return show.artist === info.person.artist;
    if (info.ctx && info.ctx !== 'team-nine') {
      const d = findShow(state, show.id)?.deal || null;
      return showBelongsToTeamInfo(state, show, info, d);
    }
    if (isShowNonParticipating(state, show)) return false;
    const nineTeam = (state.teams ?? []).find(t => t.id === 'team-nine');
    if (roles.includes('seller') || roles.includes('finance') || roles.includes('manager')) {
      return domainLinkArtistAuthorized(info, nineTeam, show.artist);
    }
    if (roles.includes('producer')) {
      const assigned = show.productionAssignment === info.role || show.productionAssignment === info.person?.id;
      return (assigned && domainLinkArtistAuthorized(info, nineTeam, show.artist)) || (roles.includes('seller') && show.owner === info.role && domainLinkArtistAuthorized(info, nineTeam, show.artist));
    }
    return false;
  }
  const profile = ROLES[key];
  if (profile?.artist) return show.artist === profile.artist;
  return !profile?.producer || show.productionAssignment === key || (profile.seller && show.owner === key);
};
export const clientsFor = (state, owner) => {
  const { role: key } = actorParts(owner);
  if (state?.people) {
    const info = activePersonLink(state, owner);
    if (!info.active || (info.ctx && info.ctx !== 'team-nine')) return [];
    if (info.isNineAdmin) return [...state.clients];
    if ((info.link?.roles ?? []).includes('seller')) return state.clients.filter(client => client.owner === info.role || client.owner === info.person?.id);
    return [];
  }
  return isAdmin(key) ? [...state.clients] :
    ROLES[key]?.seller ? state.clients.filter(client => client.owner === key) : [];
};
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function money(value) {
  if (value == null) return 'Total a definir';
  const exact = BigInt(value);
  if (exact < 0n) return '−' + money(-exact);
  const fraction = String(exact % 100n).padStart(2, '0');
  return brl.formatToParts(exact / 100n).map(part => part.type === 'fraction' ? fraction : part.value).join('');
}
export const amountInput = value => value == null ? '' : money(value).replace(/^R\$\s*/, '');

export function cents(value, label = 'Valor') {
  if (value == null || String(value).trim() === '') return null;
  const text = String(value).trim();
  const grouped = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text);
  const raw = (grouped ? text.replaceAll('.', '') : text).replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new Error(label + ' deve ter até duas casas decimais.');
  const [units, decimals = ''] = raw.split('.');
  const total = BigInt(units) * 100n + BigInt(decimals.padEnd(2, '0'));
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(label + ' excede o limite do protótipo.');
  return Number(total);
}

export const COMPOSITIONS = {
  global: 'Valor total combinado',
  mixed: 'Cachê e logística · valor global',
  fee: 'Somente cachê',
  breakdown: 'Cachê e logística separados',
  client: 'Logística por conta do cliente',
};

export const defaultComposition = { mode: 'global', fee: null, logistics: null };

export function componentTotal(composition = defaultComposition) {
  const { mode, fee, logistics } = composition;
  if (['fee', 'client'].includes(mode)) return fee;
  if (mode !== 'breakdown' || fee == null || logistics == null) return null;
  const total = fee + logistics;
  if (!Number.isSafeInteger(total)) throw new Error('A soma de cachê e logística excede o limite do protótipo.');
  return total;
}

export const commercialValue = show => show.price ?? componentTotal(show.composition);
// Each negotiated amount belongs to the presentations covered when it was agreed.
export function priceGroups(deal) {
  const basis = deal.priceBasis;
  if (basis) {
    const covered = deal.shows.filter(s => basis.scope.includes(s.id));
    return [{shows:covered,total:basis.amount},
      ...deal.shows.filter(s => !basis.scope.includes(s.id)).map(s => ({shows:[s],total:commercialValue(s)}))];
  }
  if (deal.priceMode === 'individual' && deal.explicitTotal == null)
    return deal.shows.map(s => ({shows:[s],total:commercialValue(s)}));
  return [{shows:deal.shows,total:deal.shows.length === 1 ? commercialValue(deal.shows[0]) : deal.total}];
}

export function agreementValue(deal) {
  const groups = priceGroups(deal);
  const amounts = groups.flatMap(group => group.total != null ? [group.total] :
    group.shows.map(commercialValue).filter(amount => amount != null));
  const known = amounts.length ? amounts.reduce((subtotal,amount) => subtotal + BigInt(amount),0n) : null;
  const complete = known != null && groups.every(g=>g.total != null);
  return {total:complete ? safeAmount(known,'Valor do acordo excede o limite.') : null, known, complete};
}

export const installmentBase = (deal, show) => deal.shows.length > 1 ? deal.total : commercialValue(show);

export function incompleteQuote({ price, composition = defaultComposition }) {
  if (price != null || componentTotal(composition) != null) return '';
  const { mode, fee, logistics } = composition;
  if (mode === 'breakdown') {
    if (fee != null) return 'Cachê informado ' + money(fee) + '. Falta informar a logística para calcular o total.';
    if (logistics != null) return 'Logística informada ' + money(logistics) + '. Falta informar o cachê para calcular o total.';
    return 'Informe o cachê e a logística para calcular o total.';
  }
  if (['fee', 'client'].includes(mode)) return 'Informe o cachê para calcular o total.';
  const known = [fee != null && 'Cachê informado ' + money(fee), logistics != null && 'Logística informada ' + money(logistics)].filter(Boolean);
  return [...known, 'Informe o valor global combinado quando estiver definido'].join('. ') + '.';
}

function readComposition(input, previous = defaultComposition) {
  if (!input.pricingMode) return previous;
  const mode = input.pricingMode;
  if (!Object.hasOwn(COMPOSITIONS, mode)) throw new Error('Selecione a composição comercial.');
  const fee = cents(input.fee, 'Cachê');
  const logistics = cents(input.logistics, 'Logística');
  const composition = { mode, fee, logistics };
  componentTotal(composition);
  return composition;
}

export function readQuote(input, previous = {}) {
  const stored = previous.composition ?? defaultComposition;
  if (!input.adaptivePricing) return {
    price: Object.hasOwn(input, 'price') ? cents(input.price, 'Valor comercial') : previous.price ?? null,
    composition: readComposition(input, stored),
  };
  const mode = input.pricingMode;
  if (!Object.hasOwn(COMPOSITIONS, mode)) throw new Error('Selecione a composição comercial.');
  const same = mode === stored.mode;
  const global = mode === 'global' || mode === 'mixed';
  const fee = global ? (Object.hasOwn(input, 'globalFee') ? cents(input.globalFee, 'Cachê conhecido') : same ? stored.fee : null) :
    cents(input.fee, 'Cachê');
  const logistics = global ? (Object.hasOwn(input, 'globalLogistics') ? cents(input.globalLogistics, 'Logística conhecida') : same ? stored.logistics : null) :
    mode === 'breakdown' ? cents(input.logistics, 'Logística') : same ? stored.logistics : null;
  const composition = { mode, fee, logistics };
  const derived = componentTotal(composition);
  const price = global ? cents(input.price, 'Valor comercial') :
    same && !(input.useCalculatedTotal && derived != null) ? previous.price ?? null : null;
  return { price, composition };
}

const PERCENT_SCALE = 1000000n;
const safeAmount = (amount, message) => {
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(message);
  return Number(amount);
};
const divideRounded = (amount, divisor) => (amount + divisor / 2n) / divisor;

export function percentUnits(value) {
  if (value == null || String(value).trim() === '') return null;
  const match = /^(\d+)(?:[,.](\d{1,4}))?$/.exec(String(value).trim());
  if (!match) throw new Error('Informe um percentual com até quatro casas decimais.');
  return safeAmount(BigInt(match[1]) * 10000n + BigInt((match[2] ?? '').padEnd(4, '0')),
    'Percentual excede o limite do protótipo.');
}

export function percentText(units) {
  if (units == null) return '';
  const exact = BigInt(units);
  const decimals = String(exact % 10000n).padStart(4, '0').replace(/0+$/, '');
  return String(exact / 10000n) + (decimals ? ',' + decimals : '');
}

export const shareOfTotal = (amount, total) => amount == null || !total ? null :
  divideRounded(BigInt(amount) * PERCENT_SCALE, BigInt(total));

export function paymentText(item, total = null) {
  const value = item.amount != null ? money(item.amount) :
    item.percent != null ? percentText(item.percent) + '% informado · valor a definir' : 'Valor a definir';
  const share = shareOfTotal(item.amount, total);
  const original = item.amount != null && item.percent != null && share !== BigInt(item.percent)
    ? 'Percentual pactuado ' + percentText(item.percent) + '%' : '';
  return [value, share != null ? percentText(share) + '% do total' : '', original,
    item.date ? formatDate(item.date) : 'Data a definir'].filter(Boolean).join(' · ');
}

export function calculateInstallments(rows, total, previous = []) {
  const stored = previous.map((item, i) => item.id ? item : { ...item, id: 'anterior-' + (i + 1) });
  const items = rows.map((item, index) => {
    const saved = item.source === 'saved' && stored.find(previousItem => previousItem.id === item.id);
    const percent = item.source === 'percent' ? percentUnits(item.percent) : (saved ? saved.percent : undefined);
    const amount = saved ? saved.amount : item.source === 'percent' ?
      (total == null || percent == null ? null :
        safeAmount(divideRounded(BigInt(total) * BigInt(percent), PERCENT_SCALE), 'Valor da parcela excede o limite do protótipo.')) :
      cents(item.amount, 'Valor da parcela ' + (index + 1));
    return { amount, date: item.date || '', ...(item.id ? { id: item.id } : {}), ...(percent != null ? { percent } : {}) };
  });
  let sum = items.reduce((amount, item) => amount + BigInt(item.amount ?? 0), 0n);
  const specified = items.map((item, index) => ({ item, source: rows[index].source }))
    .filter(({ item }) => item.amount != null || item.percent != null || item.date);
  const allPercent = total != null && specified.length &&
    specified.every(({ item, source }) => source === 'percent' && item.percent != null) &&
    specified.reduce((value, { item }) => value + BigInt(item.percent), 0n) === PERCENT_SCALE;
  let adjustment = 0n;
  if (allPercent) {
    const last = specified.at(-1).item;
    const residue = BigInt(total) - sum;
    const adjusted = BigInt(last.amount) + residue;
    if (adjusted >= 0n) {
      last.amount = safeAmount(adjusted, 'Valor da parcela excede o limite do protótipo.');
      adjustment = residue;
      sum += adjustment;
    }
  }
  return { items, sum, adjustment, ...installmentLimits(items, total, sum) };
}

export function installmentLimits(items, total, sum = items.reduce((acc, item) => acc + BigInt(item.amount ?? 0), 0n)) {
  const percentSum = items.reduce((acc, item) => acc + BigInt(item.percent ?? 0), 0n);
  const excess = total != null && sum > BigInt(total) ? sum - BigInt(total) : 0n;
  const percentExcess = percentSum > PERCENT_SCALE ? percentSum - PERCENT_SCALE : 0n;
  return { sum, excess, percentSum, percentExcess, overLimit: excess > 0n || percentExcess > 0n };
}

export function inheritedInstallmentIssue(next, total, items, previous, priorTotal) {
  const prior = installmentLimits(previous, priorTotal);
  if (!next.overLimit || !prior.overLimit || next.excess > prior.excess || next.percentExcess > prior.percentExcess) return false;
  if (next.excess < prior.excess || next.percentExcess < prior.percentExcess) return true;
  return total === priorTotal && items.length === previous.length &&
    items.every((item, i) => item.amount === previous[i].amount && item.percent === previous[i].percent);
}

function readInstallments(rows = [], total, previous = [], priorTotal = null) {
  const plan = rows == null
    ? { items: previous, ...installmentLimits(previous, total) }
    : calculateInstallments(rows, total, previous);
  const items = plan.items.filter((item, index) => {
    if (item.date && !isDate(item.date)) throw new Error('Informe a data da parcela ' + (index + 1) + ' em DD/MM/AAAA.');
    return item.amount != null || item.percent != null || item.date;
  });
  if (plan.overLimit && !inheritedInstallmentIssue(plan, total, items, previous, priorTotal)) {
    const discrepancies = [
      plan.excess ? 'As parcelas ultrapassam o total negociado em ' + money(plan.excess) + '.' : '',
      plan.percentExcess ? 'Os percentuais informados somam ' + percentText(plan.percentSum) + '% e ultrapassam 100%.' : '',
    ];
    throw Object.assign(new Error(discrepancies.filter(Boolean).join(' ') +
      ' Revise as parcelas ou informe o total realmente renegociado.'), { field: 'installments' });
  }
  return rows == null ? previous : items;
}

export function addDays(date, amount) {
  const civil = new Date(date + 'T12:00:00Z');
  civil.setUTCDate(civil.getUTCDate() + amount);
  return civil.toISOString().slice(0, 10);
}

export const effectiveDate = show => show.date && show.time && show.overnight ? addDays(show.date, 1) : show.date;
export const suggestsOvernight = time => Boolean(time && time >= '00:00' && time < '07:00');
export const clock = show => show.time || 'Horário a definir';
export const formatDate = (date, options = { day: '2-digit', month: '2-digit', year: 'numeric' }) =>
  date ? new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z')) : 'Sem data';
export const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && addDays(value, 0) === value;
export const isTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export function normalizeTime(value = '') {
  const time = String(value ?? '').trim();
  const normalized = /^\d{1,2}$/.test(time) ? time.padStart(2, '0') + ':00' :
    /^\d{4}$/.test(time) ? time.slice(0, 2) + ':' + time.slice(2) : time;
  return isTime(normalized) || !time ? normalized : value;
}
const start = show => show.date && isTime(show.time) ? Date.parse(effectiveDate(show) + 'T' + show.time + ':00Z') / 60000 : null;

export function parseLocalDate(value) {
  const [, day, month, year] = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value) ?? [];
  return year ? year + '-' + month + '-' + day : value;
}

const PROXIMITY_MINUTES = 180;
const severity = { overlap: 0, near: 1, unknown: 2, same: 3 };

export function radar(show, candidates) {
  if (!active(show) || !isDate(show.date) || !show.artist) return [];
  const begins = start(show);
  return candidates.flatMap(other => {
    if (other.id === show.id || other.artist !== show.artist || !active(other) || !isDate(other.date)) return [];
    const otherBegins = start(other);
    const timed = begins !== null && otherBegins !== null;
    const earlier = Number(begins <= otherBegins ? show.duration : other.duration) || null;
    const startGap = timed ? Math.abs(begins - otherBegins) : Infinity;
    const available = timed && earlier !== null ? startGap - earlier : null;
    const sameDay = show.date === other.date || effectiveDate(show) === effectiveDate(other);
    const overlap = timed && (startGap === 0 || available < 0);
    const near = available !== null && available <= PROXIMITY_MINUTES;
    if (!sameDay && !overlap && !near && startGap > PROXIMITY_MINUTES) return [];
    const kind = overlap ? 'overlap' : available === null ? 'unknown' : near ? 'near' : 'same';
    const differentCity = Boolean(show.city && other.city && show.city.trim().toLowerCase() !== other.city.trim().toLowerCase());
    return [{ other, kind, differentCity, available }];
  }).sort((left, right) => severity[left.kind] - severity[right.kind]);
}

export function availability(state, show) {
  if (!isDate(show.date) || !show.artist) return null;
  const dates = isTime(show.time) ? [show.date, effectiveDate(show)] : [show.date];
  const entry = state.unavailability.find(item => item.artist === show.artist && dates.includes(item.date));
  if (!entry) return null;
  const minutes = isTime(show.time) ? Number(show.time.slice(0, 2)) * 60 + Number(show.time.slice(3)) : null;
  const endsNextDay = minutes !== null && minutes + Number(show.duration || 0) > 1440;
  return { entry, definite: entry.date === show.date && minutes !== null && !show.overnight && !endsNextDay };
}

export function blankShow() {
  return {
    id: uid(), title: '', artist: '', date: '', time: '', duration: '', overnight: false,
    venueId: '', city: '', address: '', contact: '', price: '', artistValue: '',
    phase: 'active', confirmedWith: null, history: [],
  };
}

export const allShows = state => state.deals.flatMap(deal => deal.shows.map(show => ({ ...show, owner: deal.owner, dealId: deal.id })));

export function findShow(state, id) {
  const deal = state.deals.find(item => item.shows.some(show => show.id === id));
  return deal ? { deal, show: deal.shows.find(show => show.id === id) } : null;
}

export function summary(state, id, role) {
  const found = findShow(state, id);
  if (!found || !canSee(role, { ...found.show, owner: found.deal.owner }, state)) return null;
  const { deal, show } = found;
  const { title, artist, date, time, overnight, duration, city } = show;
  const info = activePersonLink(state, role);
  const isArtistRole = info.enforced ? Boolean((info.link?.roles ?? []).includes('artist') && info.person?.artist) : Boolean(ROLES[actorParts(role).role]?.artist);
  return {
    id, title, artist, date, time, overnight, duration, city, owner: deal.owner, phase: show.phase,
    status: status(show), ...(isArtistRole ? { artistValue: show.artistValue } : {}),
  };
}

function record(target, by, label, detail = '', at = now()) {
  const byKey = actorParts(by).role || by;
  const entry = { by: byKey, label, detail, at };
  target.history.push(entry);
  return entry;
}

function assertCommercial(deal, role, state = null) {
  if (!canManageAgreement(role, deal, state)) {
    throw new Error('Alterações contratuais ou comerciais do acordo estão disponíveis para o vendedor responsável e ADMIN no ambiente da venda.');
  }
}
function assertShowLocal(deal, show, role, state = null) {
  if (!canEditShowLocal(role, deal, show, state)) {
    throw new Error('Esta apresentação está fora do seu escopo de edição. A ação está disponível para o vendedor responsável, gestor autorizado e ADMIN.');
  }
}

function requireClient(state, owner, id) {
  const client = clientsFor(state, owner).find(item => item.id === id);
  if (!client) {
    const error = new Error(id ? 'Selecione um cliente da carteira do vendedor responsável.' :
      'Selecione ou cadastre um cliente da carteira.');
    error.field = 'clientId';
    throw error;
  }
  return client;
}

const clientReference = client => ({ id: client.id, name: client.name });
const textFields = (input, names) => Object.fromEntries(names.map(name => [name, String(input[name] ?? '').trim()]));
const postalAddress = input => textFields(input, ['country', 'postalCode', 'region', 'city', 'street', 'district', 'number', 'complement']);

export function addressLine(address) {
  const parts = [
    [address.street, address.number].filter(Boolean).join(', '),
    address.complement, address.district, address.postalCode,
  ].filter(Boolean);
  if (parts.length && address.country) parts.push(address.country);
  return parts.join(' · ');
}

export const isTelephone = value => /^\+?[\d(). /-]+$/.test(value) && /\d/.test(value);

function readChannels(input) {
  const channels = textFields(input, ['telephone', 'email']);
  if (channels.telephone && !isTelephone(channels.telephone)) {
    throw new Error('Informe um telefone com dígitos, código de país e separadores usuais.');
  }
  return channels;
}

export function createClient(state, role, owner, input) {
  const ownerKey = actorParts(owner).role || owner;
  if (!canSell(ownerKey, state) || !canRead(role, { owner: ownerKey }, state)) throw new Error('Use a sua carteira ou um responsável autorizado.');
  const name = input.name.trim();
  if (!name) throw new Error('Informe o nome do cliente.');
  const channels = readChannels(input);
  const document = textFields(input, ['documentType', 'documentNumber', 'documentCountry']);
  const contact = [channels.email, channels.telephone].filter(Boolean).join(' · ') || String(input.contact ?? '').trim();
  const client = { id: uid(), owner: ownerKey, name, ...channels, contact, document, postalAddress: postalAddress(input) };
  state.clients.push(client);
  return client;
}

export function createVenue(state, role, input) {
  if (!canSell(role, state)) throw new Error('A inclusão de locais está disponível no Comercial.');
  const name = input.name.trim();
  if (!name) throw new Error('Informe o nome do local.');
  const address = postalAddress(input);
  const venue = {
    id: uid(), name, ...readChannels(input), postalAddress: address,
    city: [address.city, address.region].filter(Boolean).join(' · '),
    address: [String(input.address ?? '').trim(), addressLine(address)].filter(Boolean).join(' · '),
  };
  state.venues.push(venue);
  return venue;
}

function readSchedule(input) {
  if (input.date && !isDate(input.date)) throw new Error('Informe uma data válida em DD/MM/AAAA.');
  const time = normalizeTime(input.time);
  if (time && !isTime(time)) throw new Error('Informe um horário válido em HH:MM (24 horas).');
  if (time && !input.date) throw new Error('Informe a data do evento para registrar um horário.');
  const duration = input.duration === '' || input.duration == null ? null : Number(input.duration);
  if (duration !== null && (!/^\d+$/.test(String(input.duration).trim()) || duration < 1 || duration > 1440)) {
    throw new Error('Informe uma duração de 1 a 1.440 minutos.');
  }
  return {
    date: input.date || '', time: time || '', duration,
    overnight: Boolean(input.date && time && input.overnight),
  };
}

function readShow(input, client) {
  if (!input.title.trim() || !ARTISTS.includes(input.artist)) {
    throw new Error('Preencha o nome do evento e o artista de cada apresentação.');
  }
  return {
    ...blankShow(), ...readSchedule(input), id: input.id,
    title: input.title.trim(), artist: input.artist, venueId: input.venueId,
    city: input.city.trim(), address: input.address.trim(), contact: input.contact.trim(),
    ...textFields(input, ['venueTelephone', 'venueEmail']),
    contactSourceClientId: input.contactSourceClientId === client.id && client.contact === input.contact.trim() ? client.id : null,
    ...(input.specialConditions && Object.values(input.specialConditions).some(Boolean) ? {specialConditions:readSpecialConditions(input.specialConditions)} : {}), ...readQuote(input), artistValue: cents(input.artistValue, 'Valor do artista'),
  };
}

function preparePresentation(state, input, client) {
  const show = readShow(input,client);
  show.productionAssignment = ['Luna Vale','Banda Horizonte'].includes(show.artist) ? 'lia' : 'unassigned';
  const profile = state.artistProfiles?.[show.artist]?.at(-1);
  const extTeam = (state.teams ?? []).find(t => t.kind === 'external' && (t.artists ?? []).includes(show.artist));
  const resolvedTeamId = profile?.teamId || extTeam?.id || null;
  if (profile) {
    show.artistProfileVersion = profile.version;
    show.riderOriginal = {name:profile.rider || '', file:profile.riderFile ?? null, version:profile.version};
    show.camarimRiderOriginal = (profile.camarimRider || profile.camarimRiderFile)
      ? { name: profile.camarimRider || '', file: profile.camarimRiderFile ?? null, version: profile.version }
      : null;
    show.minimumAgreedReference = profile.minimum;
    show.financeScope = profile.finance ?? 'unknown';
    if (show.financeScope === 'internal') show.financeTeamId = 'team-nine';
    else if (show.financeScope === 'external' && resolvedTeamId) show.financeTeamId = resolvedTeamId;
    if (['external','none'].includes(profile.production)) {
      show.productionAssignment = profile.production;
      if (profile.production === 'external' && resolvedTeamId) show.productionTeamId = resolvedTeamId;
    } else if (profile.production === 'internal') {
      if (profile.defaultProducer && ROLES[profile.defaultProducer]?.producer) {
        show.productionAssignment = profile.defaultProducer;
      }
      show.productionTeamId = 'team-nine';
    }
  } else if (extTeam) {
    show.financeTeamId = extTeam.id;
  }
  if (show.venueId && !state.venues.some(venue => venue.id === show.venueId))
    throw new Error('Selecione um local compartilhado disponível.');
  return show;
}

export function includePresentation(state, deal, role, input, confirmation) {
  const member = applyCommercialChange(state, deal, role, ['include', input], confirmation,
    (next, draft) => includePresentationDraft(next, draft, role, input));
  return deal.shows.find(show => show.id === member.id);
}

function includePresentationDraft(state, deal, role, input) {
  assertCommercial(deal, role, state);
  const client = requireClient(state, deal.owner, deal.clientId);
  const existing = findShow(state, input.id);
  if (input.id && existing?.deal === deal && existing.show.inclusionId === input.id) {
    assertCommercialMember(state, deal, existing.show, role);
    return existing.show;
  }
  if (!input.id || existing || !deal.shows.some(active)) throw new Error('Confira a apresentação e o acordo ativo.');
  const visible = deal.shows.filter(show => canEditShowLocal(role, deal, show, state));
  const commonField = key => {
    if (visible.length !== deal.shows.length) return '';
    const values = visible.map(s => String(s[key] ?? '').trim());
    return values[0] && values.every(v => v === values[0]) ? values[0] : '';
  };
  const inheritLocation = !input.differentLocation;
  const venueId = Object.hasOwn(input, 'venueId') ? input.venueId : (inheritLocation ? commonField('venueId') : '');
  const city = Object.hasOwn(input, 'city') ? input.city : (inheritLocation ? commonField('city') : '');
  const address = Object.hasOwn(input, 'address') ? input.address : (inheritLocation ? commonField('address') : '');
  const contact = Object.hasOwn(input, 'contact') ? input.contact : (client.contact || '');
  const contactSourceClientId = Object.hasOwn(input, 'contact')
    ? (input.contactSourceClientId ?? null)
    : (client.contact ? client.id : null);
  const show = preparePresentation(state, {
    ...blankShow(), id: input.id, title: input.title, artist: input.artist, date: input.date,
    venueId, city, address, contact, contactSourceClientId,
  }, client);
  const info = activePersonLink(state, role);
  if (info.enforced) {
    const team = state.teams?.find(item => item.id === info.ctx);
    const externalArtist = info.ctx === 'team-nine' || (team?.artists ?? []).includes(show.artist) ||
      [domainShowFinanceTeam(state, show), domainShowProductionTeam(state, show)].includes(info.ctx);
    if (!externalArtist || !domainLinkArtistAuthorized(info, team, show.artist) || isShowNonParticipating(state, show)) {
      throw new Error('Alteração fora do seu escopo nesta apresentação.');
    }
  }
  const at = now();
  if (!deal.priceBasis && (deal.priceMode !== 'individual' || deal.explicitTotal != null)) {
    deal.priceBasis = {scope:deal.shows.map(s=>s.id),amount:installmentBase(deal,deal.shows[0]),
      receiptIds:(deal.receipts ?? []).filter(r=>!r.voided).map(r=>r.legacyKey ?? r.id),at,by:role};
  }
  if (deal.shows.length === 1) {
    // As condições do Show unitário continuam pertencendo a ele na venda ampliada.
    if (Object.values(deal.specialConditions ?? {}).some(Boolean)) {
      deal.shows[0].specialConditions = {...deal.specialConditions,...deal.shows[0].specialConditions};
      deal.specialConditions = {};
    }
    deal.unitaryOrigin = {showId:deal.shows[0].id, at,
      receipts:(deal.receipts ?? []).filter(r => !r.voided).map(r => r.legacyKey ?? r.id)};
  }
  show.inclusionId = input.id;
  deal.shows.push(show);
  deal.total = agreementValue(deal).total;
  record(show,role,'Apresentação incluída em negociação',client.name,at);
  record(deal,role,'Apresentação incluída',show.title+' · '+show.artist,at);
  return show;
}

export function extendSignal(state, deal, role, input, confirmation) {
  return extendSignals(state, deal, role, [input], confirmation)[0];
}

export function extendSignals(state, deal, role, inputs, confirmation) {
  const entries = applyCommercialChange(state, deal, role, ['extend-signal', inputs], confirmation,
    (next, draft) => inputs.map(input => extendSignalDraft(next, draft, role, input)));
  return entries.map(entry => deal.evidence.find(evidence => evidence.id === entry.id));
}

function extendSignalDraft(state, deal, role, input) {
  assertCommercial(deal,role,state);
  requireClient(state,deal.owner,deal.clientId);
  const signal = deal.evidence.find(e => e.id === input.signalId);
  const show = deal.shows.find(s => s.id === input.showId);
  const before = signal ? signalScope(deal, signal) : [];
  if (show) assertCommercialScope(state, deal, role, [...before, show.id]);
  const prior = signal?.scopeHistory?.find(r => r.requestId === input.requestId);
  if (prior && prior.after.at(-1) === show?.id && show.confirmedWith === signal.id) return signal;
  if (prior || !show?.date || !input.requestId || !signal || !reusableSignal(deal,signal,show))
    throw new Error('Confira a data, o cliente e a abrangência do sinal neste acordo.');
  if (availability(state,show)?.definite) throw new Error('Artista indisponível na data da apresentação.');
  const at = now();
  (signal.scopeHistory ??= []).push({before:[...before],after:[...before,show.id],at,by:actorParts(role).role || role,signalId:signal.id,requestId:input.requestId});
  const isNewConfirm = !show.confirmedWith;
  show.confirmedWith = signal.id;
  if (isNewConfirm && !show.economicTerms?.length && !show.confirmedEconomicSnapshot) {
    show.confirmedEconomicSnapshot = captureConfirmedEconomicSnapshot(state, deal, show, signal);
  }
  if (isNewConfirm && !show.teamFeeRule) {
    captureExternalFeeRuleOnConfirm(state, deal, show, signal);
  }
  record(show,role,'Confirmação pelo sinal existente',signal.id,at);
  record(deal,role,'Abrangência do sinal ampliada',show.title+' · '+show.artist,at);
  return signal;
}

export function projectPackageQuote(input = {}) {
  const mode = input.packageMode || 'global';
  if (!Object.hasOwn(COMPOSITIONS, mode)) throw new Error('Selecione a composição do pacote.');
  const fee = cents(input.packageFee, 'Cachê do pacote');
  const logistics = cents(input.packageLogistics, 'Logística do pacote');
  if (mode === 'global' || mode === 'mixed') {
    const total = cents(input.total, 'Valor global');
    if (total != null && (fee != null || logistics != null) && BigInt(fee ?? 0) + BigInt(logistics ?? 0) > BigInt(total)) {
      throw new Error('Os componentes do pacote excedem seu preço acordado.');
    }
    return { mode, total, fee, logistics };
  }
  const effectiveLogistics = mode === 'breakdown' ? logistics : null;
  const total = componentTotal({ mode, fee, logistics: effectiveLogistics });
  return { mode, total, fee, logistics: effectiveLogistics };
}

function packageComponents(input, scope, limit, prior = null) {
  if (!Object.hasOwn(input, 'packageFee') && !Object.hasOwn(input, 'packageLogistics')) return prior;
  const fee = cents(input.packageFee, 'Cachê do pacote');
  const logistics = cents(input.packageLogistics, 'Logística do pacote');
  if (fee == null && logistics == null) return null;
  if (limit != null && BigInt(fee ?? 0) + BigInt(logistics ?? 0) > BigInt(limit))
    throw new Error('Os componentes do pacote excedem seu preço acordado.');
  return {scope, fee, logistics};
}

export function addDeal(state, role, input) {
  if (!canSell(role, state)) throw new Error('Este perfil consulta a Agenda.');
  const roleKey = actorParts(role).role || role;
  const info = activePersonLink(state, role);
  const actorIsNineAdmin = info.enforced ? info.isNineAdmin : isAdmin(roleKey);
  const owner = actorIsNineAdmin ? (input.owner || roleKey) : roleKey;
  if (!canSell(owner, state)) throw new Error('Selecione o vendedor responsável.');
  const client = requireClient(state, owner, input.clientId);
  if (!input.shows.length) throw new Error('Inclua uma apresentação.');
  const ids = input.shows.map(show => show.id);
  const previous = findShow(state, ids[0])?.deal;
  if (previous && canRead(role, previous, state) && previous.owner === owner &&
    previous.shows.length === ids.length && previous.shows.every((show, i) => show.id === ids[i])) {
    if (!clientsFor(state, owner).some(item => item.id === previous.clientId)) {
      throw new Error('Esta negociação já existe. Abra a ficha no Comercial para corrigir o cliente.');
    }
    return previous;
  }
  if (new Set(ids).size !== ids.length || ids.some(id => !id || findShow(state, id))) {
    throw new Error('Uma apresentação deste rascunho já foi registrada. Consulte o Comercial.');
  }
  const shows = input.shows.map(show => preparePresentation(state,show,client));

  // ADV11: Canonical authorized commercial origin (Nine commercial authorship vs accompanied external team sale)
  const requestedExternalOrigin =
    input.commercialOrigin === 'external_team' || input.externalSale === true;
  let externalSale = false;
  let originTeamId = null;
  if (requestedExternalOrigin) {
    if (!actorIsNineAdmin) {
      throw new Error('Apenas ADMIN Nine pode registrar operação externa apenas acompanhada.');
    }
    const extTeams = (state.teams ?? []).filter(t => t.id !== 'team-nine' && t.participating !== false);
    const inferredTeams = [...new Set(shows.map(s => domainShowFinanceTeam(state, s)).filter(tId => tId && tId !== 'team-nine'))];
    const targetOrigin = String(input.originTeamId ?? '').trim() || (inferredTeams.length === 1 ? inferredTeams[0] : '');
    if (!targetOrigin || !extTeams.some(t => t.id === targetOrigin)) {
      throw new Error('Selecione a equipe externa participante autora desta venda acompanhada.');
    }
    if (shows.some(s => {
      const sTeam = domainShowFinanceTeam(state, s);
      return !sTeam || sTeam === 'team-nine';
    })) {
      throw new Error('Operação externa apenas acompanhada exige artista sob gestão de equipe externa participante.');
    }
    externalSale = true;
    originTeamId = targetOrigin;
    for (const s of shows) {
      s.commercialTeamId = targetOrigin;
    }
  }

  const priceMode = shows.length > 1 && input.priceMode === 'individual' ? 'individual' : 'package';
  const pkg = shows.length > 1 && priceMode === 'package' ? projectPackageQuote(input) : null;
  const explicitTotal = shows.length > 1 ? (pkg ? pkg.total : cents(input.total, 'Valor global')) : null;
  const quote = agreementValue({shows,total:explicitTotal,priceMode,explicitTotal});
  const total = shows.length > 1 ? quote.total : null;
  const installments = readInstallments(input.installments, shows.length > 1 ? total : commercialValue(shows[0]));
  if (shows.length > 1 && explicitTotal != null && shows.reduce((n,s)=>n+BigInt(commercialValue(s) ?? 0),0n)>BigInt(explicitTotal))
    throw new Error('Valores individuais excedem o total acordado.');
  const pkgComp = shows.length > 1
    ? (pkg
        ? (pkg.fee != null || pkg.logistics != null || pkg.mode !== 'global'
            ? { scope: ids, ...(pkg.mode !== 'global' ? { mode: pkg.mode } : {}), fee: pkg.fee, logistics: pkg.logistics }
            : null)
        : (input.packageFee || input.packageLogistics ? packageComponents(input, ids, explicitTotal) : null))
    : null;
  const deal = {
    id: uid(), owner, clientId: input.clientId, terms: input.terms.trim(),
    total, priceMode, explicitTotal,
    commercialOrigin: externalSale ? 'external_team' : 'nine',
    ...(externalSale ? { externalSale: true, originTeamId } : {}),
    ...(pkgComp ? { packageComposition: pkgComp } : {}),
    installments,
    specialConditions: readSpecialConditions(input.specialConditions),
    shows, evidence: [], history: [],
  };
  for (const show of shows) {
    record(show, role, externalSale ? 'Negociação criada (acompanhamento externo)' : 'Negociação criada');
  }
  state.deals.push(deal);
  return deal;
}

export function scheduleText(show) {
  const commercial = formatDate(show.date);
  if (!show.time) return commercial + ' · Horário a definir';
  const effective = show.overnight ? formatDate(effectiveDate(show)) + ' (D+1) · ' : '';
  return commercial + ' · ' + effective + show.time;
}

function assertAvailable(state, show, changes, previous) {
  const sameSlot = previous && ['date', 'time', 'overnight'].every(key => previous[key] === changes[key]);
  if (!sameSlot && availability(state, { ...show, ...changes })?.definite) {
    throw new Error(show.artist + ' está indisponível em ' + formatDate(changes.date) +
      '. Escolha outra data para o compromisso. O registro anterior foi preservado.');
  }
}

function describeScheduleChange(before, after) {
  return scheduleText(before) + ' → ' + scheduleText(after) +
    ' · Duração (min): ' + (before.duration ?? 'a definir') + ' → ' + (after.duration ?? 'a definir');
}

export function editSchedule(state, deal, show, role, input) {
  assertShowLocal(deal, show, role, state);
  const changes = readSchedule(input);
  if (show.phase === 'postponed' || show.phase === 'expired') throw new Error('Use a ação de recuperação ou reagendamento para registrar uma nova data.');
  const previous = readSchedule(show);
  const activeCommitment = active(show) && (show.reactivatedFrom || (show.confirmedWith && effectiveDate(show) >= DEMO_DAY));
  const changedDay = effectiveDate(changes);
  if (activeCommitment && changedDay && changedDay !== effectiveDate(previous) && changedDay < DEMO_DAY) {
    throw new Error('Use uma data a partir do dia de teste (02/12/2026) para manter o compromisso ativo. Para corrigir um fato ocorrido, use a correção histórica.');
  }
  if ((show.confirmedWith || show.phase === 'historical') && !changes.date) throw new Error('Preserve uma data para o compromisso confirmado ou registre o adiamento.');
  if (active(show) && show.confirmedWith) assertAvailable(state, show, changes, previous);
  if (show.phase === 'historical' && effectiveDate(changes) > DEMO_DAY) {
    throw new Error('A correção histórica registra uma apresentação já ocorrida até o dia de teste.');
  }
  if (Object.keys(changes).some(key => changes[key] !== previous[key])) {
    record(show, role, 'Horário e data ajustados', describeScheduleChange(previous, changes));
    Object.assign(show, changes);
  }
}

export function correctHistoricalSchedule(deal, show, role, input, note = '', state = null, confirmation) {
  if (!state) {
    if (show.phase === 'postponed' || show.closures?.length || Object.values(show.teamClosures ?? {}).some(list => list.length)) {
      throw new Error('Abra a ficha atual antes de corrigir a situação financeira do Show.');
    }
    return correctHistoricalScheduleDraft(deal, show, role, input, note);
  }
  return applyCommercialChange(state, deal, role, ['historical', show.id, input, note], confirmation,
    (next, draft) => correctHistoricalScheduleDraft(draft, draft.shows.find(member => member.id === show.id), role, input, note, next));
}

function correctHistoricalScheduleDraft(deal, show, role, input, note = '', state = null) {
  assertCommercial(deal, role, state);
  assertCommercialMember(state, deal, show, role);
  if (!show.confirmedWith || !['active', 'postponed', 'historical'].includes(show.phase)) {
    throw new Error('A correção histórica está disponível para uma apresentação com confirmação registrada.');
  }
  const changes = readSchedule(input);
  if (!changes.date || effectiveDate(changes) >= DEMO_DAY) {
    throw new Error('Informe a data efetiva anterior a 02/12/2026 para a correção histórica deste cenário.');
  }
  const previous = show.phase === 'postponed' ? show.priorSchedule ?? readSchedule(show) : readSchedule(show);
  if (show.phase === 'historical' && Object.keys(changes).every(key => changes[key] === previous[key]) && !note.trim()) return;
  if (show.phase !== 'historical') show.priorSchedule = previous;
  Object.assign(show, changes, { phase: 'historical' });
  const scheduleChange = describeScheduleChange(previous, changes);
  const history = record(show, role, 'Data de fato ocorrido corrigida', [scheduleChange, note.trim()].filter(Boolean).join(' · '));
  history.operationalDetail = scheduleChange;
}

export function editLocation(state, deal, show, role, input) {
  assertShowLocal(deal, show, role, state);
  if (input.venueId && !state.venues.some(venue => venue.id === input.venueId)) throw new Error('Selecione um local compartilhado disponível.');
  const keys = ['city', 'address', 'contact', 'venueTelephone', 'venueEmail'];
  const details = textFields({ ...show, ...input }, keys);
  const venueName = id => state.venues.find(venue => venue.id === id)?.name;
  const before = [...keys.map(key => show[key] || ''), venueName(show.venueId)];
  const operationalBefore = [venueName(show.venueId), show.city, show.address].filter(Boolean).join(' · ');
  const operationalAfter = [venueName(input.venueId), details.city, details.address].filter(Boolean).join(' · ');
  const after = [...Object.values(details), venueName(input.venueId)];
  if (show.contact !== details.contact) show.contactSourceClientId = null;
  Object.assign(show, details, { venueId: input.venueId });
  if (before.join('|') !== after.join('|')) {
    const history = record(show, role, 'Local e contato do Show ajustados', before.filter(Boolean).join(' · ') + ' → ' + after.filter(Boolean).join(' · '));
    if (operationalBefore !== operationalAfter) history.operationalDetail = operationalBefore + ' → ' + operationalAfter;
  }
}

export function editIdentity(deal, show, role, title, state = null) {
  assertShowLocal(deal, show, role, state);
  const next = title.trim();
  if (!next || next.length > 100) throw new Error('Informe um nome de evento com até 100 caracteres.');
  if (show.title === next) return;
  record(show, role, 'Nome do evento corrigido', show.title + ' → ' + next);
  show.title = next;
}

export function replaceClient(state, deal, role, nextId, confirmation) {
  return applyCommercialChange(state, deal, role, ['client', nextId], confirmation,
    (next, draft) => replaceClientDraft(next, draft, role, nextId));
}

function replaceClientDraft(state, deal, role, nextId) {
  assertCommercial(deal, role, state);
  const next = requireClient(state, deal.owner, nextId);
  if (next.id === deal.clientId) return null;
  assertCommercialScope(state, deal, role);
  const previous = clientsFor(state, deal.owner).find(item => item.id === deal.clientId);
  const old = previous ? clientReference(previous) : { id: deal.clientId || null, name: 'Vínculo anterior indisponível' };
  const updated = clientReference(next);
  const inherited = deal.shows.filter(show => old.id && show.contactSourceClientId === old.id);
  for (const show of inherited) {
    const contact = show.contact;
    show.contact = next.contact || '';
    show.contactSourceClientId = show.contact ? next.id : null;
    if (contact !== show.contact) {
      record(show, role, 'Contato reaproveitado atualizado', (contact || 'A definir') + ' → ' + (show.contact || 'A definir'));
    }
  }
  const detail = old.name + ' [' + (old.id || 'sem vínculo') + '] → ' + next.name + ' [' + next.id + ']';
  const entry = record(deal, role, 'Cliente do acordo substituído', detail);
  entry.clientChange = { previous: old, next: updated };
  deal.clientId = next.id;
  return entry.clientChange;
}

export const SPECIAL_FIELDS = {
  riderMode: 'Origem do rider técnico',
  rider: 'Rider técnico de referência',
  camarimRiderMode: 'Origem do rider de camarim',
  camarimRider: 'Rider de camarim de referência',
  exclusivityScope: 'Abrangência da exclusividade',
  exclusivityStart: 'Início da exclusividade',
  exclusivityEnd: 'Fim da exclusividade',
  exclusivity: 'Exclusividade combinada',
  soundcheckDate: 'Data da passagem de som',
  soundcheckTime: 'Hora da passagem de som',
  soundcheck: 'Contexto da passagem de som',
  rehearsalDate: 'Data do ensaio',
  rehearsalTime: 'Hora do ensaio',
  rehearsalContext: 'Contexto do ensaio',
  rehearsal: 'Registro anterior de passagem ou ensaio',
};

function readSpecialConditions(input = {}) {
  return Object.fromEntries(Object.keys(SPECIAL_FIELDS).map(key => {
    let value = String(input[key] ?? '').trim();
    if (value && (key.endsWith('Date') || ['exclusivityStart', 'exclusivityEnd'].includes(key))) {
      value = parseLocalDate(value);
      if (!isDate(value)) throw new Error(SPECIAL_FIELDS[key] + ': informe uma data válida em DD/MM/AAAA.');
    }
    if (value && key.endsWith('Time')) {
      value = normalizeTime(value);
      if (!isTime(value)) throw new Error(SPECIAL_FIELDS[key] + ': informe uma hora válida em HH:MM.');
    }
    return [key, value];
  }));
}

export function installmentsJointMode(deal, show) {
  const packet = deal.shows.length > 1;
  if (packet) {
    if (deal.priceBasis) {
      return { inline: false, reason: 'Este acordo possui preço anterior de ampliação. Revise valor e parcelas juntos na edição da negociação para preservar o histórico de abrangência.' };
    }
    if (deal.priceMode === 'individual' && deal.explicitTotal == null) {
      return { inline: false, reason: 'Este acordo soma valores por apresentação. Para revisar os valores individuais junto com as parcelas sem converter para pacote global, continue na edição da negociação.' };
    }
    const pkgMode = deal.packageComposition?.mode || 'global';
    if (pkgMode === 'breakdown') {
      return { inline: false, reason: 'Este pacote separa cachê e logística. Para revisar os componentes junto com as parcelas sem perder a composição, continue na edição da negociação.' };
    }
    if (pkgMode === 'fee' || pkgMode === 'client') {
      return {
        inline: true,
        kind: 'package-fee',
        packageMode: pkgMode,
        label: pkgMode === 'client' ? 'Novo cachê do pacote (R$) · logística pelo contratante' : 'Novo cachê do pacote (R$)',
        initial: deal.packageComposition?.fee ?? deal.total,
      };
    }
    return {
      inline: true,
      kind: 'package-global',
      packageMode: pkgMode,
      label: 'Novo valor global do pacote (R$)',
      initial: deal.total,
    };
  }
  const comp = show.composition ?? defaultComposition;
  const mode = comp.mode || 'global';
  if (mode === 'breakdown') {
    return { inline: false, reason: 'Esta apresentação separa cachê e logística. Para revisar os componentes junto com as parcelas sem perder a composição, continue na edição da negociação.' };
  }
  if (mode === 'fee' || mode === 'client') {
    if (show.price != null) {
      return { inline: false, reason: 'Esta apresentação possui total anterior registrado junto à composição. Revise valor e parcelas na edição da negociação para manter o controle explícito da substituição.' };
    }
    return {
      inline: true,
      kind: 'show-fee',
      pricingMode: mode,
      label: mode === 'client' ? 'Novo cachê acordado (R$) · logística pelo contratante' : 'Novo cachê acordado (R$)',
      initial: comp.fee,
    };
  }
  return {
    inline: true,
    kind: 'show-global',
    pricingMode: mode,
    label: 'Novo valor comercial (R$)',
    initial: show.price,
  };
}

export function projectAgreementEdit(deal, show, input) {
  const hasTopQuote = Object.hasOwn(input, 'pricingMode') || Object.hasOwn(input, 'price') || Object.hasOwn(input, 'adaptivePricing');
  const topQuote = hasTopQuote
    ? readQuote(input, show)
    : { price: show.price, composition: show.composition ?? defaultComposition };
  const packet = deal.shows.length > 1;
  const nextPriceMode = packet && Object.hasOwn(input, 'priceMode')
    ? (input.priceMode === 'individual' ? 'individual' : 'package')
    : deal.priceMode;
  const rawTotal = Object.hasOwn(input, 'total') ? cents(input.total, 'Valor global') : undefined;
  if (packet && nextPriceMode === 'individual' && rawTotal != null && (Object.hasOwn(input, 'priceMode') || deal.explicitTotal == null)) {
    throw new Error('Este acordo usa preço por apresentação. Ajuste os valores individuais ou altere explicitamente para Preço do pacote.');
  }
  const implicitIndividual = packet && nextPriceMode === 'individual' && !Object.hasOwn(input, 'packageMode') &&
    (deal.priceMode === 'individual' ? deal.explicitTotal == null : true) &&
    rawTotal == null;
  let pkgQuote = null;
  let proposed;
  if (packet && nextPriceMode === 'package' && Object.hasOwn(input, 'packageMode')) {
    pkgQuote = projectPackageQuote(input);
    proposed = pkgQuote.total;
  } else if (packet && nextPriceMode === 'individual' && Object.hasOwn(input, 'priceMode')) {
    proposed = null;
  } else {
    proposed = Object.hasOwn(input, 'total') ? rawTotal : (implicitIndividual ? null : deal.total);
  }
  const revisedTotal = packet && (
    (Object.hasOwn(input, 'priceMode') && nextPriceMode !== deal.priceMode) ||
    (implicitIndividual ? proposed != null : proposed !== deal.total)
  );
  const patch = revisedTotal
    ? { priceMode: nextPriceMode, total: proposed, explicitTotal: nextPriceMode === 'individual' ? null : proposed, priceBasis: null }
    : (Object.hasOwn(input, 'priceMode') ? { priceMode: nextPriceMode } : {});
  const nextShows = deal.shows.map(s => {
    if (input.showQuotes && Object.hasOwn(input.showQuotes, s.id)) {
      const q = readQuote(input.showQuotes[s.id], s);
      return { ...s, price: q.price, composition: q.composition };
    }
    return s.id === show.id ? { ...s, price: topQuote.price, composition: topQuote.composition } : s;
  });
  const nextShow = nextShows.find(s => s.id === show.id) ?? { ...show, price: topQuote.price, composition: topQuote.composition };
  const price = nextShow.price;
  const composition = nextShow.composition ?? defaultComposition;
  const nextDeal = { ...deal, ...patch, shows: nextShows };
  const quote = packet ? agreementValue(nextDeal) : null;
  const total = packet ? quote.total : null;
  const base = packet ? total : commercialValue(nextShow);
  return { price, composition, proposed, revisedTotal, patch, nextDeal, quote, total, base, pkgQuote };
}

export function editAgreement(state, deal, show, role, input, confirmation) {
  return applyCommercialChange(state, deal, role, ['agreement', show.id, input], confirmation,
    (next, draft) => editAgreementDraft(next, draft, draft.shows.find(member => member.id === show.id), role, input));
}

function assertCommercialMember(state, deal, show, role) {
  if (!canEditShowLocal(role, deal, show, state)) {
    throw new Error('Alteração fora do seu escopo nesta apresentação.');
  }
}

function assertCommercialScope(state, deal, role, ids = deal.shows.map(show => show.id)) {
  const affected = new Set(ids);
  for (const id of affected) assertCommercialMember(state, deal, deal.shows.find(show => show.id === id), role);
}

function assertPriceScope(state, deal, next, role) {
  const byShow = agreement => new Map(priceGroups(agreement).flatMap(group => {
    const scope = group.shows.map(show => show.id);
    return scope.map(id => [id, JSON.stringify([scope, group.total])]);
  }));
  const before = byShow(deal);
  const after = byShow(next);
  assertCommercialScope(state, deal, role, [...before.keys()].filter(id => before.get(id) !== after.get(id)));
}

function editAgreementDraft(state, deal, show, role, input) {
  const localFields = ['conditionsOnly', 'dealConditions', 'terms', 'showConditions'];
  if (deal.shows.length === 1) localFields.push('specialConditions');
  const isLocalShowConditionsOnly = input?.conditionsOnly && !input.dealConditions &&
    Object.keys(input).every(key => localFields.includes(key));
  if (isLocalShowConditionsOnly) {
    assertShowLocal(deal, show, role, state);
    // Preserva terms originais do acordo em edição estritamente local de condições/riders
    input = {
      ...input,
      terms: deal.terms,
    };
  } else {
    assertCommercial(deal, role, state);
  }
  assertCommercialMember(state, deal, show, role);
  const changingClient = Object.hasOwn(input, 'clientId');
  if (changingClient) requireClient(state, deal.owner, input.clientId);
  const { price, composition, revisedTotal, patch, nextDeal, total, base, pkgQuote } = projectAgreementEdit(deal, show, input);
  if (changingClient && input.clientId !== deal.clientId) assertCommercialScope(state, deal, role);
  assertPriceScope(state, deal, nextDeal, role);
  const previous = show.composition ?? defaultComposition;
  const oldPayments = deal.installments ?? [];
  const artistValue = Object.hasOwn(input, 'artistValue') ? cents(input.artistValue, 'Valor do artista') : show.artistValue;
  if (!isLocalShowConditionsOnly) {
    for (const member of deal.shows) {
      const revision = nextDeal.shows.find(item => item.id === member.id);
      const changed = revision.price !== member.price ||
        JSON.stringify(revision.composition ?? defaultComposition) !== JSON.stringify(member.composition ?? defaultComposition) ||
        (member.id === show.id && artistValue !== show.artistValue);
      if (changed) assertCommercialMember(state, deal, member, role);
    }
  }
  for (const group of priceGroups(nextDeal)) {
    if (group.total != null && group.shows.reduce((n,s)=>n+BigInt(commercialValue(s) ?? 0),0n)>BigInt(group.total))
      throw new Error('Valores individuais excedem o total acordado.');
  }
  const componentScope = deal.packageComposition?.scope ?? deal.shows.map(s => s.id);
  const scopedPrice = deal.priceBasis && !revisedTotal && componentScope.every(id => deal.priceBasis.scope.includes(id))
    ? deal.priceBasis.amount : total;
  let packageComposition;
  if (pkgQuote) {
    if (pkgQuote.mode === 'global' || pkgQuote.mode === 'mixed') {
      const keepPrior = !Object.hasOwn(input, 'packageFee') && !Object.hasOwn(input, 'packageLogistics') &&
        (!deal.packageComposition?.mode || ['global', 'mixed'].includes(deal.packageComposition.mode));
      const fee = keepPrior ? (deal.packageComposition?.fee ?? null) : pkgQuote.fee;
      const logistics = keepPrior ? (deal.packageComposition?.logistics ?? null) : pkgQuote.logistics;
      if (scopedPrice != null && (fee != null || logistics != null) && BigInt(fee ?? 0) + BigInt(logistics ?? 0) > BigInt(scopedPrice)) {
        throw new Error('Os componentes do pacote excedem seu preço acordado.');
      }
      packageComposition = (fee != null || logistics != null) ? { scope: componentScope, fee, logistics } : null;
    } else {
      packageComposition = { scope: componentScope, mode: pkgQuote.mode, fee: pkgQuote.fee, logistics: pkgQuote.logistics };
    }
  } else if (patch.priceMode === 'individual') {
    packageComposition = null;
  } else {
    packageComposition = packageComponents(input, componentScope, scopedPrice, deal.packageComposition);
  }
  const compositionTerms = value => JSON.stringify([value?.mode ?? 'global', value?.fee ?? null, value?.logistics ?? null]);
  if (compositionTerms(packageComposition) !== compositionTerms(deal.packageComposition)) {
    assertCommercialScope(state, deal, role, componentScope);
  }
  const installments = readInstallments(input.installments ?? null, base, oldPayments, installmentBase(deal, show));
  const planTerms = rows => JSON.stringify(rows.map(item => [item.id ?? null, item.amount ?? null, item.percent ?? null, item.date || '']));
  if (planTerms(installments) !== planTerms(oldPayments)) assertCommercialScope(state, deal, role);
  const terms = Object.hasOwn(input, 'terms') ? String(input.terms ?? '').trim() : (deal.terms ?? '');
  const ownConditions = input.showConditions ? readSpecialConditions(input.showConditions) : null;
  const previousConditions = readSpecialConditions(deal.specialConditions);
  const specialConditions = input.specialConditions ? readSpecialConditions(input.specialConditions) : previousConditions;
  if (terms !== (deal.terms ?? '') || JSON.stringify(specialConditions) !== JSON.stringify(previousConditions)) {
    assertCommercialScope(state, deal, role);
  }
  const changes = (label, before, after, format = value => value || 'A definir') =>
    before === after ? '' : label + ': ' + format(before) + ' → ' + format(after);
  const dealRevision = [
    changes('Valor global', deal.total, total, money),
    changes('Composição do pacote', deal.packageComposition?.mode ?? 'global', packageComposition?.mode ?? 'global', value => COMPOSITIONS[value] || value),
    changes('Cachê do pacote', deal.packageComposition?.fee, packageComposition?.fee, money),
    changes('Logística do pacote', deal.packageComposition?.logistics, packageComposition?.logistics, money),
    changes('Condições', deal.terms, terms),
    changes('Parcelas acordadas', oldPayments.map(item => paymentText(item)).join(' / '), installments.map(item => paymentText(item)).join(' / ')),
    ...Object.entries(SPECIAL_FIELDS).map(([key, label]) => changes(label, previousConditions[key], specialConditions[key])),
  ].filter(Boolean);
  const showRevision = [
    changes('Valor comercial informado', show.price, price, money),
    changes('Composição', previous.mode, composition.mode, value => COMPOSITIONS[value]),
    changes('Cachê', previous.fee, composition.fee, money),
    changes('Logística', previous.logistics, composition.logistics, money),
    changes('Valor do artista', show.artistValue, artistValue, money),
  ].filter(Boolean);
  if (changingClient) replaceClientDraft(state, deal, role, input.clientId);
  if (dealRevision.length) record(deal, role, 'Dados do acordo corrigidos', dealRevision.join(' · '));
  if (showRevision.length) record(show, role, 'Valores desta apresentação corrigidos', showRevision.join(' · '));
  if (revisedTotal) (deal.priceHistory ??= []).push({scope:deal.priceBasis?.scope ?? deal.shows.map(s=>s.id),
    amount:deal.priceBasis?.amount ?? deal.total,at:now(),by:role});
  Object.assign(deal, patch, { total, terms, installments, specialConditions });
  if (packageComposition || deal.packageComposition) deal.packageComposition = packageComposition;
  if (ownConditions) {
    const next = ownConditions;
    if (JSON.stringify(next) !== JSON.stringify(readSpecialConditions(show.specialConditions))) {
      record(show,role,'Condições desta apresentação corrigidas',Object.keys(SPECIAL_FIELDS).map(k =>
        changes(SPECIAL_FIELDS[k],show.specialConditions?.[k],next[k])).filter(Boolean).join(' · '));
      show.specialConditions = next;
    }
  }
  for (const target of deal.shows) {
    const next = nextDeal.shows.find(s => s.id === target.id);
    if (target.id === show.id) {
      Object.assign(target, { price: next.price, artistValue, composition: next.composition ?? defaultComposition });
      continue;
    }
    if (!input.showQuotes || !Object.hasOwn(input.showQuotes, target.id)) continue;
    const prev = target.composition ?? defaultComposition;
    const nextComp = next.composition ?? defaultComposition;
    const rev = [
      changes('Valor comercial informado', target.price, next.price, money),
      changes('Composição', prev.mode, nextComp.mode, value => COMPOSITIONS[value]),
      changes('Cachê', prev.fee, nextComp.fee, money),
      changes('Logística', prev.logistics, nextComp.logistics, money),
    ].filter(Boolean);
    if (rev.length) record(target, role, 'Valores desta apresentação corrigidos', rev.join(' · '));
    Object.assign(target, { price: next.price, composition: nextComp });
  }
}

export function editPartialComposition(state, deal, show, role, input = {}, confirmation) {
  return applyCommercialChange(state, deal, role, ['partial', show.id, input], confirmation,
    (next, draft) => editPartialCompositionDraft(next, draft, draft.shows.find(member => member.id === show.id), role, input));
}

function editPartialCompositionDraft(state, deal, show, role, input = {}) {
  assertCommercial(deal, role, state);
  assertCommercialMember(state, deal, show, role);
  const isPackage = input.target === 'package' && deal.shows.length > 1;
  const fee = cents(input.fee, 'Cachê conhecido');
  const logistics = cents(input.logistics, 'Logística conhecida');
  const changes = (label, before, after) => before === after ? '' : label + ': ' + money(before) + ' → ' + money(after);
  if (isPackage) {
    const mode = deal.packageComposition?.mode || 'global';
    if (deal.priceMode === 'individual' || !['global', 'mixed'].includes(mode)) {
      throw new Error('A complementação parcial aplica-se apenas a pacotes em valor global.');
    }
    const scope = deal.packageComposition?.scope ?? deal.shows.map(s => s.id);
    const limit = deal.priceBasis && scope.every(id => deal.priceBasis.scope.includes(id)) ? deal.priceBasis.amount : deal.total;
    if (limit != null && (fee != null || logistics != null) && BigInt(fee ?? 0) + BigInt(logistics ?? 0) > BigInt(limit)) {
      throw new Error('Os componentes conhecidos excedem o total acordado do pacote.');
    }
    const prior = deal.packageComposition;
    const rev = [changes('Cachê conhecido', prior?.fee ?? null, fee), changes('Logística conhecida', prior?.logistics ?? null, logistics)].filter(Boolean);
    if (rev.length) assertCommercialScope(state, deal, role, scope);
    deal.packageComposition = (fee != null || logistics != null) ? { scope, fee, logistics } : null;
    if (rev.length) record(deal, role, 'Composição conhecida do pacote complementada', rev.join(' · '));
    return deal.packageComposition;
  }
  const prior = show.composition ?? defaultComposition;
  if (!['global', 'mixed'].includes(prior.mode)) {
    throw new Error('A complementação parcial aplica-se apenas a composições em valor global.');
  }
  const limit = show.price;
  if (limit != null && (fee != null || logistics != null) && BigInt(fee ?? 0) + BigInt(logistics ?? 0) > BigInt(limit)) {
    throw new Error('Os componentes conhecidos excedem o valor negociado desta apresentação.');
  }
  const rev = [changes('Cachê conhecido', prior.fee ?? null, fee), changes('Logística conhecida', prior.logistics ?? null, logistics)].filter(Boolean);
  show.composition = { ...prior, fee, logistics };
  if (rev.length) record(show, role, 'Composição conhecida complementada', rev.join(' · '));
  return show.composition;
}

export function editPactedShowValues(state, deal, role, input = {}, confirmation) {
  applyCommercialChange(state, deal, role, ['pacts', input], confirmation,
    (next, draft) => editPactedShowValuesDraft(next, draft, role, input));
  return deal;
}

function editPactedShowValuesDraft(state, deal, role, input = {}) {
  assertCommercial(deal, role, state);
  if (deal.shows.length < 2) throw new Error('Valores individuais pactuados aplicam-se a acordos com mais de uma apresentação.');
  if (deal.priceMode === 'individual' && deal.explicitTotal == null) {
    throw new Error('Valores individuais pactuados aplicam-se apenas a pacotes com total definido.');
  }
  const values = input.values ?? {};
  const nextPrices = new Map();
  for (const s of deal.shows) {
    if (!Object.hasOwn(values, s.id)) continue;
    const price = cents(values[s.id], 'Valor pactuado de ' + s.artist);
    if (price !== s.price) assertCommercialMember(state, deal, s, role);
    nextPrices.set(s.id, price);
  }
  const nextDeal = {
    ...deal,
    shows: deal.shows.map(s => nextPrices.has(s.id) ? { ...s, price: nextPrices.get(s.id) } : s),
  };
  for (const group of priceGroups(nextDeal)) {
    if (group.total != null && group.shows.reduce((n, s) => n + BigInt(commercialValue(s) ?? 0), 0n) > BigInt(group.total)) {
      throw new Error('Valores individuais pactuados excedem o total acordado.');
    }
  }
  const diffs = [];
  for (const s of deal.shows) {
    if (!nextPrices.has(s.id)) continue;
    const nextPrice = nextPrices.get(s.id);
    if (s.price !== nextPrice) {
      diffs.push(s.artist + ': ' + money(s.price) + ' → ' + money(nextPrice));
      record(s, role, 'Valor individual pactuado atualizado', money(s.price) + ' → ' + money(nextPrice));
      s.price = nextPrice;
    }
  }
  if (diffs.length) record(deal, role, 'Valores individuais pactuados registrados', diffs.join(' · '));
  return deal;
}

export function changePhase(state, deal, show, role, action, note = '', proposal = null, confirmation) {
  return applyCommercialChange(state, deal, role, ['phase', show.id, action, note, proposal], confirmation,
    (next, draft) => changePhaseDraft(next, draft, draft.shows.find(member => member.id === show.id), role, action, note, proposal));
}

function changePhaseDraft(state, deal, show, role, action, note = '', proposal = null) {
  assertCommercial(deal, role, state);
  assertCommercialMember(state, deal, show, role);
  const allowed = active(show) ? ['canceled', 'postponed']
    : ['expired', 'postponed'].includes(show.phase) ? ['active'] : [];
  if (!allowed.includes(action)) throw new Error('A ação não se aplica à situação atual.');
  const cleanNote = note.trim();
  if (action === 'active') {
    requireClient(state, deal.owner, deal.clientId);
    if (!proposal) throw new Error('Escolha explicitamente uma data ou uma negociação sem data.');
    const current = show.phase;
    const prior = show.priorSchedule ?? readSchedule(show);
    const next = readSchedule(proposal);
    if (current === 'expired' && next.date === prior.date && prior.date) {
      throw new Error('Informe outra data ou deixe a data a definir. Para a data anterior, registre o fechamento histórico.');
    }
    if (next.date && effectiveDate(next) < DEMO_DAY) throw new Error('Para uma ação ativa, use uma data a partir do dia de teste (02/12/2026).');
    if (current === 'postponed' && show.confirmedWith && !next.date) {
      throw new Error('Informe a data acordada para reagendar o compromisso confirmado.');
    }
    if (current === 'postponed' && next.date && next.date === prior.date && !proposal.retainDate) {
      throw new Error('Para voltar à data anterior, indique que ela foi novamente acordada.');
    }
    if (show.confirmedWith) assertAvailable(state, show, next);
    show.priorSchedule = prior;
    Object.assign(show, next, { phase: 'active', reactivatedFrom: current });
    const label = current === 'expired' ? 'Negociação recuperada' : 'Apresentação reagendada';
    record(show, role, label, [scheduleText(prior) + ' → ' + scheduleText(next), cleanNote].filter(Boolean).join(' · '));
    return;
  }
  const prior = readSchedule(show);
  if (action === 'postponed') {
    show.priorSchedule = prior;
    Object.assign(show, { date: '', time: '', duration: null, overnight: false });
  }
  show.phase = action;
  record(show, role, LABELS[action], [scheduleText(prior), cleanNote].filter(Boolean).join(' · '));
}

function captureExternalFeeRuleOnConfirm(state, deal, show, entry) {
  const scope = show.financeScope || 'unknown';
  if (scope !== 'external') return;
  const sold = (entry?.type === 'signal' ? entry.paidAt : entry?.at?.slice(0, 10)) || null;
  const profiles = state?.artistProfiles?.[show.artist] ?? [];
  const effectiveProfiles = sold
    ? profiles.filter(v => (v.externalFeeEffective || v.at?.slice(0, 10) || '1900-01-01') <= sold)
    : profiles;
  const profile = effectiveProfiles.at(-1) ?? profiles.at(-1) ?? {};
  const mode =
    sold && profile.externalFeeEffective && profile.externalFeeEffective > sold
      ? 'exempt'
      : ['exempt', 'fixed', 'percent'].includes(profile.externalFeeMode)
        ? profile.externalFeeMode
        : 'exempt';
  const effective = profile.externalFeeEffective || sold || '2026-01-01';
  const rule = {
    mode,
    fixedAmount: mode === 'fixed' ? (profile.externalFeeAmount ?? null) : null,
    percentUnits: mode === 'percent' ? (profile.externalFeePercent != null ? percentUnits(profile.externalFeePercent) : null) : null,
    baseType: 'cache_original',
    source: 'artist-default',
    profileVersion: profile.version ?? null,
    effective,
    capturedAt: entry?.at || now(),
  };
  show.teamFeeRule = rule;
  // T03: isenção inicial NÃO cria obrigação de valor zero, pendência, notificação ou trava!
  if (mode === 'exempt') return;
  if (mode === 'fixed' && !(rule.fixedAmount > 0)) return;
  if (mode === 'percent' && !(rule.percentUnits > 0)) return;
  const extTeam = (state.teams ?? []).find(t => t.kind === 'external' && (t.artists ?? []).includes(show.artist));
  const debtorTeamId = show.financeTeamId || profile.teamId || extTeam?.id || null;
  const base = show.composition?.fee ?? null;
  const dueAmount =
    mode === 'fixed'
      ? rule.fixedAmount
      : base != null
        ? Number((BigInt(base) * BigInt(rule.percentUnits) + 500000n) / 1000000n)
        : null;
  show.teamFeeObligation ??= {
    id: 'team-fee:' + show.id,
    showId: show.id,
    dealId: deal.id,
    artist: show.artist,
    debtorTeamId,
    creditorId: 'nine-organization',
    mode,
    fixedAmount: rule.fixedAmount,
    percentUnits: rule.percentUnits,
    baseType: 'cache_original',
    dueAmount,
    source: 'artist-default',
    profileVersion: rule.profileVersion,
    effective,
    entries: [],
    history: [
      {
        id: uid(),
        action: 'Taxa Nine Shows herdada na confirmação',
        detail:
          mode === 'fixed'
            ? 'Valor fixo ' + money(rule.fixedAmount)
            : percentText(rule.percentUnits) + '% sobre cachê original',
        by: actorParts(entry?.by).role || entry?.by || 'system',
        at: entry?.at || now(),
      },
    ],
  };
}

function captureConfirmedEconomicSnapshot(state, deal, show, entry) {
  const scope = show.financeScope || 'unknown';
  const sold = (entry?.type === 'signal' ? entry.paidAt : entry?.at?.slice(0, 10)) || null;
  if (scope !== 'internal') {
    return {
      scope,
      financeTeamId: show.financeTeamId || null,
      sold,
      versionId: null,
      explicitVersion: false,
      agreed: false,
      payer: null,
      holder: null,
      fee: { units: null, personId: null, specific: false },
      commission: { units: null, personId: null, specific: false },
      capturedAt: entry?.at || now(),
    };
  }
  const profile = state?.artistProfiles?.[show.artist]?.at(-1) ?? {};
  const rules = [...(state?.artistRules?.[show.artist] ?? [])]
    .filter(v => sold && v.effective <= sold)
    .sort((a, b) => a.effective.localeCompare(b.effective));
  const version = rules.at(-1) ?? null;
  const hasReceiver = id =>
    Boolean(id && (id === 'nine-organization' || state?.receivers?.[id] || ROLES[id]));
  const holder = profile.defaultHolder && hasReceiver(profile.defaultHolder) ? profile.defaultHolder : null;
  const payer = profile.defaultPayer && hasReceiver(profile.defaultPayer) ? profile.defaultPayer : null;
  const feeUnits =
    profile.defaultFee != null && String(profile.defaultFee).trim() !== ''
      ? percentUnits(profile.defaultFee)
      : null;
  const feePerson = feeUnits != null ? 'nine-organization' : null;
  const commUnits =
    profile.defaultCommission != null && String(profile.defaultCommission).trim() !== ''
      ? percentUnits(profile.defaultCommission)
      : null;
  const owner = deal?.owner;
  const mappedComm =
    owner && Object.hasOwn(state?.roleBeneficiaries ?? {}, owner)
      ? state.roleBeneficiaries[owner]
      : owner ? ROLES[owner]?.beneficiaryId : null;
  const commPerson = commUnits != null && mappedComm && hasReceiver(mappedComm) ? mappedComm : null;
  const agreed = Boolean(
    sold &&
      version &&
      payer &&
      holder &&
      feeUnits != null &&
      commUnits != null &&
      (feeUnits === 0 || feePerson) &&
      (commUnits === 0 || commPerson),
  );
  return {
    scope,
    sold,
    versionId: version?.id ?? null,
    explicitVersion: false,
    agreed,
    payer,
    holder,
    fee: { units: feeUnits, personId: feePerson, specific: false },
    commission: { units: commUnits, personId: commPerson, specific: false },
    profileVersion: profile.version ?? null,
    capturedAt: entry?.at || now(),
  };
}

export function addEvidence(state, deal, role, input, confirmation) {
  if (input.type !== 'signal') return addEvidenceDraft(state, deal, role, input);
  const entry = applyCommercialChange(state, deal, role, ['signal', input], confirmation,
    (next, draft) => addEvidenceDraft(next, draft, role, input), { requireAwareness: false });
  return deal.evidence.find(evidence => evidence.id === entry.id);
}

function addEvidenceDraft(state, deal, role, input) {
  assertCommercial(deal, role, state);
  const client = requireClient(state, deal.owner, deal.clientId);
  const previouslySubmitted = input.requestId && deal.evidence.find(entry => entry.requestId === input.requestId);
  if (previouslySubmitted) {
    assertCommercialScope(state, deal, role, previouslySubmitted.type === 'signal' ? signalScope(deal, previouslySubmitted) : previouslySubmitted.scope);
    return previouslySubmitted;
  }
  const selected = new Set(input.scope);
  const shows = deal.shows.filter(show => selected.has(show.id));
  assertCommercialScope(state, deal, role, shows.map(show => show.id));
  const historical = input.historical === true;
  const eligible = show => historical ? (show.phase === 'expired' && !show.confirmedWith) : active(show);
  if (!shows.length || shows.length !== selected.size || shows.some(show => !eligible(show))) {
    throw new Error('Selecione as apresentações ativas abrangidas pela evidência.');
  }
  const newlyConfirmed = shows.filter(show => !show.confirmedWith);
  if (!historical) {
    const blocked = newlyConfirmed.find(show => availability(state, show)?.definite);
    if (blocked) throw new Error(blocked.artist + ' está indisponível em ' + formatDate(blocked.date) +
      '. Revise a data ou o escopo antes de confirmar. Se já ocorreu, preserve a evidência para revisão manual da exceção.');
  }
  const undated = newlyConfirmed.find(show => !show.date);
  if (undated) throw new Error('Informe a data do evento de ' + undated.title + ' antes de confirmar.');
  const at = now();
  const base = { id: uid(), requestId: input.requestId, by: actorParts(role).role || role, at, clientAtRecord: clientReference(client), scope: shows.map(show => show.id), historical, note: input.note?.trim() || '' };
  let entry;
  if (input.type === 'signal') {
    if (!newlyConfirmed.length) throw new Error('Este fluxo registra sinal para confirmar ao menos uma apresentação.');
    const amount = cents(input.amount, 'Valor do sinal');
    if (!(amount > 0) || !isDate(input.paidAt)) throw new Error('Informe o valor positivo e a data do pagamento ocorrido.');
    entry = { ...base, type: 'signal', amount, paidAt: input.paidAt, file: input.file || '', check: 'pending' };
  } else if (input.type === 'contract' && input.file && input.signed) {
    if (/^rascunho-p01-.*\.txt$/i.test(input.file)) throw new Error('O rascunho gerado é uma amostra sem assinatura. Use o arquivo assinado de teste.');
    entry = { ...base, type: 'contract', file: input.file };
  } else {
    throw new Error('Anexe o arquivo de teste e indique que ele representa um contrato assinado.');
  }
  deal.evidence.push(entry);
  for (const show of shows) {
    const isNew = !show.confirmedWith;
    if (isNew) {
      show.confirmedWith = entry.id;
      if (!show.economicTerms?.length && !show.confirmedEconomicSnapshot) {
        show.confirmedEconomicSnapshot = captureConfirmedEconomicSnapshot(state, deal, show, entry);
      }
      if (!show.teamFeeRule) {
        captureExternalFeeRuleOnConfirm(state, deal, show, entry);
      }
    }
    if (historical) show.phase = 'historical';
    const label = historical ? 'Fechamento histórico registrado' :
      isNew ? 'Confirmação comercial registrada' : 'Evidência vinculada à ficha';
    record(show, role, label,
      entry.type === 'signal' ? 'Sinal informado em ' + formatDate(entry.paidAt) : entry.file, at);
  }
  return entry;
}

export function attachDraft(deal, role, name, client, state = null) {
  assertCommercial(deal, role, state);
  assertCommercialScope(state, deal, role);
  record(deal, role, 'Rascunho sintético gerado', client ? name + ' · Cliente: ' + client.name + ' [' + client.id + ']' : name);
}

/**
 * D01-DISPONIBILIDADE / S82: Escopo aceito para declarar/remover indisponibilidade expressa.
 * Somente o próprio Artista ou ADMIN Nine (contexto institucional Nine). Outros perfis permanecem bloqueados até decisão de negócio.
 */
export function canManageUnavailability(state, actor, artist = null) {
  const parts = actorParts(actor);
  const info = activePersonLink(state, actor);
  if (info.enforced) {
    if (!info.active) return false;
    const roles = info.link?.roles ?? [];
    if (info.link?.org === 'team-nine' && roles.includes('admin')) return true;
    if (roles.includes('artist') && info.person?.artist) {
      return !artist || info.person.artist === artist;
    }
    return false;
  }
  if (parts.role === 'admin') return true;
  const legacyArtist = ROLES[parts.role]?.artist;
  if (legacyArtist) return !artist || legacyArtist === artist;
  return false;
}

export function addUnavailability(state, actor, input = {}) {
  const artist = String(input.artist ?? '').trim();
  const date = String(input.date ?? '').trim();
  const note = String(input.note ?? '').trim();
  if (!artist || !ARTISTS.includes(artist)) throw new Error('Selecione um artista válido para a indisponibilidade.');
  if (!canManageUnavailability(state, actor, artist)) {
    throw new Error('Somente o próprio Artista ou ADMIN Nine podem declarar indisponibilidade.');
  }
  if (!isDate(date)) throw new Error('Informe uma data válida para a indisponibilidade.');
  if (!note) throw new Error('Informe o motivo da indisponibilidade.');
  state.unavailability ??= [];
  state.unavailabilityHistory ??= [];
  if (state.unavailability.some((b) => b.artist === artist && b.date === date)) {
    throw new Error('Já existe indisponibilidade ativa para ' + artist + ' em ' + formatDate(date) + '.');
  }
  // D01-DISPONIBILIDADE: se já existe Show confirmado na data, NÃO cancelar nem adiar automaticamente!
  const conflict = allShows(state).find(
    (s) => s.confirmedWith && s.phase === 'active' && s.artist === artist && (s.date === date || effectiveDate(s) === date),
  );
  if (conflict) {
    throw new Error(
      'Não é possível bloquear ' +
        formatDate(date) +
        ': já existe Show confirmado (' +
        conflict.title +
        '). Trate o reagendamento ou alteração antes de declarar indisponibilidade.',
    );
  }
  const info = activePersonLink(state, actor);
  const by = actorParts(actor).role || String(actor || '');
  const byName = info.person?.name || ROLES[by]?.name || by;
  const at = now();
  const block = { id: uid(), artist, date, note, by, byName, at };
  state.unavailability.push(block);
  state.unavailabilityHistory.push({
    id: uid(),
    blockId: block.id,
    action: 'created',
    artist,
    date,
    note,
    by,
    byName,
    at,
  });
  return block;
}

export function removeUnavailability(state, actor, blockId, reason = '') {
  state.unavailability ??= [];
  state.unavailabilityHistory ??= [];
  const idx = state.unavailability.findIndex((b) => (b.id && b.id === blockId) || (b.artist + '|' + b.date) === blockId);
  if (idx < 0) throw new Error('Indisponibilidade não encontrada.');
  const block = state.unavailability[idx];
  if (!canManageUnavailability(state, actor, block.artist)) {
    throw new Error('Somente o próprio Artista ou ADMIN Nine podem remover esta indisponibilidade.');
  }
  state.unavailability.splice(idx, 1);
  const info = activePersonLink(state, actor);
  const by = actorParts(actor).role || String(actor || '');
  const byName = info.person?.name || ROLES[by]?.name || by;
  const at = now();
  state.unavailabilityHistory.push({
    id: uid(),
    blockId: block.id,
    action: 'removed',
    artist: block.artist,
    date: block.date,
    note: block.note || '',
    reason: String(reason ?? '').trim(),
    by,
    byName,
    at,
  });
  return block;
}

/**
 * S27: Transição determinística e não destrutiva de negociações ativas não confirmadas cuja data prevista já passou.
 * Nunca altera Shows confirmados, negociações sem data nem apaga valores/irmãs; totalmente idempotente e recuperável.
 */
export function expirePastNegotiations(state, asOfDate = DEMO_DAY) {
  if (!isDate(asOfDate)) return [];
  const expired = [];
  for (const deal of state?.deals ?? []) {
    for (const show of deal.shows ?? []) {
      if (show.phase !== 'active' || show.confirmedWith) continue;
      if (!isDate(show.date)) continue;
      const eff = effectiveDate(show);
      if (eff && eff < asOfDate) {
        show.phase = 'expired';
        record(
          show,
          'sistema',
          'Negociação expirada',
          'Data prevista (' + formatDate(show.date) + ') passou sem confirmação comercial.',
        );
        expired.push(show.id);
      }
    }
  }
  return expired;
}
