import { ARTISTS, ROLES, findShow, isAdmin as isRoleAdmin, status, uid } from './domain.mjs';

export const NINE_TEAM_ID = 'team-nine';

export const ROLE_LABELS = {
  admin: 'ADMIN',
  seller: 'Comercial',
  producer: 'Produção',
  finance: 'Financeiro',
  manager: 'Gestor',
  artist: 'Artista',
};

const stamp = (by, byName = '') => ({
  by,
  byName: byName || ROLES[by]?.name || by,
  at: new Date().toISOString(),
});

const norm = (value) =>
  String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');

const slug = (value) =>
  norm(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'equipe';

const fail = (message, field) => {
  throw Object.assign(new Error(message), field ? { field } : {});
};

/**
 * Parse an actor argument (backward-compatible with string role keys, 'role@ctx', or actor objects).
 */
export function parseActor(actor) {
  if (!actor) return { role: '', ctx: null, personId: null };
  if (typeof actor === 'string') {
    const at = actor.indexOf('@');
    if (at > 0) return { role: actor.slice(0, at), ctx: actor.slice(at + 1) || null, personId: null };
    return { role: actor, ctx: null, personId: null };
  }
  return {
    role: actor.role || actor.roleKey || actor.id || '',
    ctx: actor.ctx || actor.teamId || null,
    personId: actor.personId || null,
  };
}

export function actorHandle(actor) {
  const { role, personId } = parseActor(actor);
  return role || personId || '';
}

export function actorWithContext(role, ctx = null) {
  const base = parseActor(role);
  return { role: base.role, personId: base.personId, ctx: ctx || base.ctx || null };
}

/**
 * Derive default teams & people lazily for legacy states that were created before UX-03B
 * (does NOT mutate `state`, returns view structures when `state.teams`/`state.people` are absent).
 */
export function teamsOf(state) {
  if (Array.isArray(state?.teams) && state.teams.length) return state.teams;
  const internalArtists = [];
  const externalArtists = [];
  for (const artist of ARTISTS) {
    const prof = state?.artistProfiles?.[artist]?.at(-1);
    if (prof?.finance === 'external' || prof?.production === 'external') {
      externalArtists.push(artist);
    } else {
      internalArtists.push(artist);
    }
  }
  const base = [
    {
      id: NINE_TEAM_ID,
      name: 'Nine Shows',
      kind: 'institutional',
      participating: true,
      holderId: 'nine-organization',
      description: 'Operação institucional',
      artists: internalArtists.length ? internalArtists : [...ARTISTS],
    },
  ];
  for (const artist of externalArtists) {
    base.push({
      id: 'team-ext-' + slug(artist),
      name: 'Equipe ' + artist,
      kind: 'external',
      participating: true,
      holderId: null,
      description: 'Equipe externa participante',
      artists: [artist],
    });
  }
  return base;
}

export function teamById(state, teamId) {
  if (!teamId) return null;
  return teamsOf(state).find((t) => t.id === teamId) ?? null;
}

export function teamName(state, teamId) {
  if (!teamId) return 'A definir';
  if (teamId === NINE_TEAM_ID) return 'Nine Shows';
  return teamById(state, teamId)?.name || teamId;
}

function legacyPersonFromRole(roleKey) {
  const entry = ROLES[roleKey];
  if (!entry) return null;
  const roles = [];
  if (entry.admin || roleKey === 'admin') roles.push('admin');
  if (entry.seller) roles.push('seller');
  if (entry.producer) roles.push('producer');
  if (entry.finance) roles.push('finance');
  if (entry.manager || roleKey === 'manager') roles.push('manager');
  if (entry.artist) roles.push('artist');
  return {
    id: roleKey,
    roleKey,
    name: entry.name,
    initials: entry.initials || initialsOf(entry.name),
    receiverId: entry.beneficiaryId || (entry.producer ? roleKey : null),
    artist: entry.artist || null,
    professional: false,
    links: [
      {
        org: NINE_TEAM_ID,
        roles,
        artists: entry.artist ? [entry.artist] : [],
        artistScopeMode: entry.artist ? 'selected' : 'all',
        ...(roles.includes('admin') ? { canReceiveNineFees: true } : {}),
        active: roles.length > 0,
      },
    ],
  };
}

export function initialsOf(name) {
  return String(name ?? '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toLocaleUpperCase('pt-BR');
}

export function peopleOf(state) {
  if (Array.isArray(state?.people) && state.people.length) return state.people;
  return Object.keys(ROLES).map(legacyPersonFromRole).filter(Boolean);
}

export function findPerson(state, idOrRole) {
  if (!idOrRole) return null;
  const list = peopleOf(state);
  return (
    list.find((p) => p.id === idOrRole || p.roleKey === idOrRole || p.receiverId === idOrRole) ??
    (Array.isArray(state?.people) ? null : legacyPersonFromRole(idOrRole))
  );
}

/**
 * Ensures `state.teams`, `state.people` and `state.accessLog` exist mutably before management writes.
 */
export function ensureTeamsModel(state) {
  if (!Array.isArray(state.teams) || !state.teams.length) {
    state.teams = structuredClone(teamsOf(state));
  }
  if (!Array.isArray(state.people) || !state.people.length) {
    state.people = structuredClone(peopleOf(state));
  }
  state.accessLog ??= [];
  return state;
}

/**
 * List of accounts currently eligible to log in (active membership with >=1 role).
 */
export function activeLoginAccounts(state) {
  return peopleOf(state).filter((p) =>
    (p.links ?? []).some((l) => l.active && Array.isArray(l.roles) && l.roles.length > 0),
  );
}

/**
 * R11: Resolve explicitamente o escopo artístico de um vínculo sem expandir lista vazia [] para todos os artistas!
 */
export function resolveLinkArtistScope(team, link) {
  if (!link) return { mode: 'selected', artists: [] };
  if (link.transversalAdmin || link.artistScopeMode === 'all') {
    return { mode: 'all', artists: [...(team?.artists ?? [])] };
  }
  if (link.artistScopeMode === 'selected' || Array.isArray(link.artists)) {
    return { mode: 'selected', artists: Array.isArray(link.artists) ? [...link.artists] : [] };
  }
  // Legado anterior a R11 com artists === null/undefined apenas no ambiente institucional Nine com papel amplo
  if (
    link.org === NINE_TEAM_ID &&
    link.active &&
    (link.roles ?? []).some((r) => ['admin', 'seller', 'finance', 'manager'].includes(r))
  ) {
    return { mode: 'all', artists: [...(team?.artists ?? [])] };
  }
  return { mode: 'selected', artists: [] };
}

export function actorArtistAuthorized(ctx, artist) {
  if (!ctx?.active || !artist) return false;
  if (ctx.isNineAdmin) return true;
  if (ctx.isArtist) return ctx.artistName === artist;
  if (ctx.artistScopeMode === 'all') return true;
  return (ctx.scopedArtists ?? []).includes(artist);
}

/**
 * Centralized actor context resolver.
 * Never elevates role or context; revoked access immediately yields `grant: null` and zero permissions.
 */
export function resolveActor(state, actor) {
  const { role, ctx: requestedCtx, personId } = parseActor(actor);
  const key = personId || role;
  const p = findPerson(state, key);

  // If state uses explicit people model, strictly enforce active links (revocation cuts off immediately!)
  if (p) {
    const activeLinks = (p.links ?? []).filter(
      (l) => l.active && Array.isArray(l.roles) && l.roles.length > 0 && Boolean(teamById(state, l.org)),
    );
    const hasNineAdmin = activeLinks.some((l) => l.org === NINE_TEAM_ID && l.roles.includes('admin'));

    // Determine effective context
    let effectiveCtx = null;
    let grant = null;
    if (requestedCtx) {
      const directLink = activeLinks.find((l) => l.org === requestedCtx);
      if (directLink) {
        effectiveCtx = directLink.org;
        grant = directLink;
      } else if (hasNineAdmin) {
        const targetTeam = teamById(state, requestedCtx);
        if (targetTeam && targetTeam.participating !== false) {
          effectiveCtx = targetTeam.id;
          // ADMIN Nine operating transversally inside a participating external team context
          grant = {
            org: targetTeam.id,
            roles: ['admin', 'manager', 'producer', 'finance'],
            artists: targetTeam.artists ?? [],
            artistScopeMode: 'all',
            active: true,
            transversalAdmin: true,
          };
        }
      }
    } else if (activeLinks.length) {
      grant = activeLinks.find((l) => l.org === NINE_TEAM_ID) ?? activeLinks[0];
      effectiveCtx = grant.org;
    }

    const team = effectiveCtx ? teamById(state, effectiveCtx) : null;
    const roles = grant?.roles ?? [];
    const isNineAdmin = Boolean(hasNineAdmin && grant && (!team || team.participating !== false));
    const isExternalCtx = Boolean(effectiveCtx && effectiveCtx !== NINE_TEAM_ID);
    const isManager = roles.includes('manager');
    const isSeller = roles.includes('seller');
    const isProducer = roles.includes('producer');
    const isFinance = roles.includes('finance');
    const isArtist = roles.includes('artist') && Boolean(p.artist);
    const resolvedScope = resolveLinkArtistScope(team, grant);
    const artistScopeMode = grant ? resolvedScope.mode : 'selected';
    const scopedArtists = grant ? resolvedScope.artists : [];

    // Contexts this person can switch into
    const availableContexts = hasNineAdmin
      ? teamsOf(state)
          .filter((t) => t.participating !== false)
          .map((t) => ({
            org: t.id,
            name: t.name,
            kind: t.kind,
            transversalAdmin: !activeLinks.some((l) => l.org === t.id),
          }))
      : activeLinks.map((l) => {
          const t = teamById(state, l.org);
          return { org: l.org, name: t?.name || l.org, kind: t?.kind || 'external', transversalAdmin: false };
        });

    return {
      id: p.roleKey || p.id,
      personId: p.id,
      receiverId: p.receiverId || null,
      person: p,
      name: p.name,
      initials: p.initials || initialsOf(p.name),
      ctx: effectiveCtx,
      team,
      grant,
      activeLinks,
      availableContexts,
      roles,
      active: Boolean(grant),
      isAdmin: isNineAdmin,
      isNineAdmin,
      isTransversalAdmin: Boolean(grant?.transversalAdmin),
      isExternalCtx,
      isManager,
      isSeller,
      isProducer,
      isFinance,
      isArtist,
      artistName: p.artist || null,
      artistScopeMode,
      scopedArtists,
    };
  }

  // Fallback for unknown/revoked handle
  return {
    id: key,
    personId: null,
    receiverId: null,
    person: null,
    name: ROLES[key]?.name || key || 'Visitante',
    initials: ROLES[key]?.initials || '?',
    ctx: null,
    team: null,
    grant: null,
    activeLinks: [],
    availableContexts: [],
    roles: [],
    active: false,
    isAdmin: false,
    isNineAdmin: false,
    isTransversalAdmin: false,
    isExternalCtx: false,
    isManager: false,
    isSeller: false,
    isProducer: false,
    isFinance: false,
    isArtist: false,
    artistName: null,
    artistScopeMode: 'selected',
    scopedArtists: [],
  };
}

/**
 * Which team owns an artist's default roster (prefers explicit external team when artist is external).
 */
export function artistTeamId(state, artist) {
  if (!artist) return NINE_TEAM_ID;
  const teams = teamsOf(state);
  const prof = state?.artistProfiles?.[artist]?.at(-1);
  if (prof?.teamId && teamById(state, prof.teamId)) return prof.teamId;
  const externalTeam = teams.find((t) => t.kind === 'external' && (t.artists ?? []).includes(artist));
  const nineTeam = teams.find((t) => t.id === NINE_TEAM_ID && (t.artists ?? []).includes(artist));
  if (prof?.finance === 'external' || prof?.production === 'external') {
    return externalTeam?.id ?? nineTeam?.id ?? NINE_TEAM_ID;
  }
  return nineTeam?.id ?? externalTeam?.id ?? NINE_TEAM_ID;
}

/**
 * Determine the financial management team ID of a specific presentation.
 * Distinguishes internal Nine ('team-nine') from each independent external team ID!
 */
export function showFinanceTeamId(state, show) {
  if (!show) return null;
  const recordedTerms = show.economicTerms?.at(-1);
  const scope = recordedTerms?.scope ?? show.confirmedEconomicSnapshot?.scope ?? show.financeScope ?? 'unknown';
  if (scope === 'internal') return NINE_TEAM_ID;
  if (scope === 'none' || scope === 'unknown') return null;
  if (recordedTerms?.financeTeamId && recordedTerms.financeTeamId !== NINE_TEAM_ID && teamById(state, recordedTerms.financeTeamId)) {
    return recordedTerms.financeTeamId;
  }
  if (show.financeTeamId && show.financeTeamId !== NINE_TEAM_ID && teamById(state, show.financeTeamId)) {
    return show.financeTeamId;
  }
  // R09 / R12: se financeTeamId foi explicitamente normalizado para null (desconhecido), não inferir outra equipe!
  if (Object.hasOwn(show, 'financeTeamId') && show.financeTeamId === null) return null;
  const byArtist = artistTeamId(state, show.artist);
  if (byArtist && byArtist !== NINE_TEAM_ID) return byArtist;
  const extTeam = teamsOf(state).find((t) => t.kind === 'external' && (t.artists ?? []).includes(show.artist));
  if (extTeam) return extTeam.id;
  // R04: quando o modelo de equipes está ativo e não há evidência válida de equipe externa,
  // preservar identidade indeterminada (null) sem inventar equipe nem cair em Nine!
  if (Array.isArray(state?.teams) && state.teams.length > 0) return null;
  return 'team-ext-' + slug(show.artist || 'externa');
}

/**
 * Determine the production responsibility team ID of a specific presentation.
 */
export function showProductionTeamId(state, show) {
  if (!show) return null;
  const assignment = show.productionAssignment;
  if (!assignment || assignment === 'unassigned' || assignment === 'none') return null;
  if (assignment === 'external') {
    if (show.productionTeamId && teamById(state, show.productionTeamId)) return show.productionTeamId;
    const byArtist = artistTeamId(state, show.artist);
    if (byArtist && byArtist !== NINE_TEAM_ID) return byArtist;
    return 'team-ext-' + slug(show.artist || 'externa');
  }
  // Check if assignment refers to a person whose active producer link is on an external team
  if (show.productionTeamId && teamById(state, show.productionTeamId)) {
    return show.productionTeamId;
  }
  const assignedPerson = findPerson(state, assignment);
  if (assignedPerson) {
    const nineProd = (assignedPerson.links ?? []).some((l) => l.org === NINE_TEAM_ID && (l.roles ?? []).includes('producer'));
    if (nineProd || ROLES[assignment]?.producer) return NINE_TEAM_ID;
    const extProd = (assignedPerson.links ?? []).find((l) => l.org !== NINE_TEAM_ID && ((l.roles ?? []).includes('producer') || (l.roles ?? []).includes('manager')));
    if (extProd) return extProd.org;
  }
  return NINE_TEAM_ID;
}

export function isShowParticipating(state, show) {
  if (!show) return false;
  const finTeam = showFinanceTeamId(state, show);
  if (finTeam && teamById(state, finTeam)?.participating === false) return false;
  const prodTeam = showProductionTeamId(state, show);
  if (prodTeam && teamById(state, prodTeam)?.participating === false) return false;
  if (!finTeam && !prodTeam) {
    const artTeam = artistTeamId(state, show.artist);
    if (artTeam && teamById(state, artTeam)?.participating === false) return false;
  }
  return true;
}

/**
 * R12 / R13: Determina se uma apresentação pertence à responsabilidade histórica ou corrente de uma equipe externa.
 * Separa pertencimento artístico atual da responsabilidade registrada por apresentação:
 * se o Show possui responsabilidade registrada para outra(s) equipe(s), não vaza para a equipe corrente do artista!
 */
export function showBelongsToExternalTeam(state, show, deal, teamId) {
  if (!show || !teamId || teamId === NINE_TEAM_ID) return false;
  if (!isShowParticipating(state, show)) return false;
  const team = teamById(state, teamId);
  if (!team || team.participating === false) return false;

  const finTeam = showFinanceTeamId(state, show);
  const prodTeam = showProductionTeamId(state, show);
  const originTeam = deal?.originTeamId || show.commercialTeamId || null;
  const feeDebtor = show.teamFeeObligation?.debtorTeamId || null;
  const closureTeams = Object.keys(show.teamClosures ?? {}).filter((k) => show.teamClosures[k]?.length > 0);
  const explicitTeams = Array.isArray(show.authorizedTeams) ? show.authorizedTeams : [];

  const recordedTeams = new Set([finTeam, prodTeam, originTeam, feeDebtor, ...closureTeams, ...explicitTeams].filter(Boolean));
  if (recordedTeams.has(teamId)) return true;
  if (recordedTeams.size > 0) return false;
  // Apenas quando o Show legado/negociação ainda não possui nenhuma equipe registrada em nenhum eixo
  return (team.artists ?? []).includes(show.artist);
}

// =========================================================================
// CENTRALIZED ACCESS PREDICATES (T01)
// =========================================================================

export function canAccessTeam(state, actor, teamId) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active) return false;
  const team = teamById(state, teamId);
  if (!team) return false;
  if (ctx.isNineAdmin) return team.participating !== false;
  return ctx.isManager && ctx.ctx === teamId;
}

export function canManageTeam(state, actor, teamId = null) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !ctx.isNineAdmin) return false;
  if (!teamId) return true;
  const team = teamById(state, teamId);
  return Boolean(team && team.participating !== false);
}

export function canManagePeople(state, actor) {
  const ctx = resolveActor(state, actor);
  return ctx.active && (ctx.isNineAdmin || ctx.isManager);
}

export function canGrantAccess(state, actor, teamId) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !ctx.isNineAdmin) return false;
  const team = teamById(state, teamId);
  return Boolean(team && team.participating !== false);
}

export function canSeePerson(state, actor, targetPerson) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !targetPerson) return false;
  if (ctx.isNineAdmin) {
    return (targetPerson.links ?? []).some((l) => canAccessTeam(state, actor, l.org)) || !(targetPerson.links ?? []).length;
  }
  if (ctx.isManager) {
    if (targetPerson.id === ctx.personId) return true;
    const teamLinks = (targetPerson.links ?? []).filter((l) => l.org === ctx.ctx);
    if (!teamLinks.length) return false;
    if (ctx.artistScopeMode === 'all') return true;
    // R14: gestor restrito só acessa ficha de quem compartilha artista autorizado ou profissional sem login e sem artistas
    return teamLinks.some((l) => {
      const artists = l.artists ?? [];
      if (artists.some((a) => actorArtistAuthorized(ctx, a))) return true;
      return !(l.active && l.roles?.length) && artists.length === 0;
    });
  }
  return targetPerson.id === ctx.personId;
}

/**
 * R14: Identidade mínima visível ({ id, name }) para reutilizar cadastro sem duplicar pessoa,
 * sem vazar artistas fora do escopo, Pix ou vínculos de outras equipes.
 */
export function linkablePeopleForTeam(state, actor, teamId) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !canAccessTeam(state, actor, teamId)) return [];
  return peopleOf(state)
    .filter((p) => {
      const links = p.links ?? [];
      // Exclui cadastros exclusivamente ligados a equipes não participantes
      if (links.length && !links.some((l) => teamById(state, l.org)?.participating !== false)) return false;
      if (ctx.isNineAdmin) return true;
      // Gestor não altera usuário com login ativo na própria equipe
      const activeInTeam = links.some((l) => l.org === teamId && l.active && l.roles?.length);
      return !activeInTeam;
    })
    .map((p) => ({ id: p.id, name: p.name }));
}

export function canSellInContext(state, actor) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active) return false;
  if (ctx.isExternalCtx) return false;
  return ctx.isNineAdmin || ctx.isSeller;
}

export function canSeeShow(state, actor, show, deal = null) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !show) return false;
  const showDeal = deal || findShow(state, show.id)?.deal || null;
  const owner = show.owner ?? showDeal?.owner;

  if (ctx.isNineAdmin) {
    if (!isShowParticipating(state, show)) return false;
    if (!ctx.isExternalCtx) return true;
    return showBelongsToExternalTeam(state, show, showDeal, ctx.ctx);
  }

  if (ctx.isArtist) {
    return show.artist === ctx.artistName;
  }

  if (!ctx.isExternalCtx) {
    // Nine Shows institutional context
    if (!isShowParticipating(state, show)) return false;
    if (ctx.isSeller || ctx.isFinance || ctx.isManager) return actorArtistAuthorized(ctx, show.artist);
    if (ctx.isProducer) {
      const assigned = show.productionAssignment === ctx.id || show.productionAssignment === ctx.personId;
      const inScopedArtists = actorArtistAuthorized(ctx, show.artist);
      return (assigned && inScopedArtists) || (ctx.isSeller && owner === ctx.id && inScopedArtists);
    }
    return false;
  }

  // R12 / R13: Contexto externo exige responsabilidade efetiva da equipe E artista autorizado pelo escopo!
  if (!showBelongsToExternalTeam(state, show, showDeal, ctx.ctx)) return false;
  return actorArtistAuthorized(ctx, show.artist);
}

export function canAccessCommercialArea(state, actor) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active) return false;
  if (ctx.isExternalCtx) {
    return Boolean(ctx.isNineAdmin || ctx.isManager || (ctx.roles ?? []).includes('admin'));
  }
  return Boolean(ctx.isNineAdmin || ctx.isSeller);
}

export function canReadShowCommercial(state, actor, show, deal = null) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !show) return false;
  const targetDeal = deal || findShow(state, show.id)?.deal || null;
  if (!targetDeal) return false;
  if (!isShowParticipating(state, show)) return false;
  if (ctx.isExternalCtx) {
    if (!(ctx.isNineAdmin || ctx.isManager || (ctx.roles ?? []).includes('admin'))) return false;
    if (!showBelongsToExternalTeam(state, show, targetDeal, ctx.ctx)) return false;
    return ctx.isNineAdmin || actorArtistAuthorized(ctx, show.artist);
  }
  if (ctx.isNineAdmin) {
    return (targetDeal.shows ?? []).every((s) => isShowParticipating(state, s));
  }
  return Boolean(
    ctx.isSeller &&
    !targetDeal.externalSale &&
    (targetDeal.owner === ctx.id || targetDeal.owner === ctx.personId) &&
    actorArtistAuthorized(ctx, show.artist),
  );
}

export function canReadCommercial(state, actor, deal) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !deal) return false;
  if (ctx.isExternalCtx) {
    if (!(ctx.isNineAdmin || ctx.isManager || (ctx.roles ?? []).includes('admin'))) return false;
    return (deal.shows ?? []).some((s) => canReadShowCommercial(state, actor, s, deal));
  }
  if (ctx.isNineAdmin) {
    return (deal.shows ?? []).every((s) => isShowParticipating(state, s));
  }
  return Boolean(
    ctx.isSeller &&
    !deal.externalSale &&
    (deal.owner === ctx.id || deal.owner === ctx.personId) &&
    (deal.shows ?? []).some((s) => actorArtistAuthorized(ctx, s.artist)),
  );
}

export function canAccessProductionArea(state, actor) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active) return false;
  return ctx.isNineAdmin || ctx.isManager || ctx.isProducer || ctx.isArtist;
}

export function canOpenShowProduction(state, actor, show) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !show) return false;
  if (!canSeeShow(state, actor, show)) return false;

  const prodTeam = showProductionTeamId(state, show);
  if (ctx.isNineAdmin) {
    if (!ctx.isExternalCtx) return true;
    return prodTeam === ctx.ctx;
  }
  if (ctx.isArtist) {
    return Boolean(show.confirmedWith && show.artist === ctx.artistName);
  }
  if (!ctx.isExternalCtx) {
    // Nine context
    if (ctx.isManager) return actorArtistAuthorized(ctx, show.artist);
    return Boolean(
      show.confirmedWith &&
        prodTeam === NINE_TEAM_ID &&
        (show.productionAssignment === ctx.id || show.productionAssignment === ctx.personId) &&
        actorArtistAuthorized(ctx, show.artist),
    );
  }
  // External team context
  return Boolean(
    show.confirmedWith &&
      (ctx.isManager || ctx.isProducer) &&
      prodTeam === ctx.ctx &&
      actorArtistAuthorized(ctx, show.artist),
  );
}

export function canEditShowProduction(state, actor, show, deliveryRecord = null) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !show || !show.confirmedWith) return false;
  if (!['confirmed', 'historical'].includes(status(show))) return false;
  if (!canOpenShowProduction(state, actor, show)) return false;

  const prodTeam = showProductionTeamId(state, show);
  if (ctx.isNineAdmin) return true;
  if (ctx.isArtist) return false;
  const delivered = Boolean(deliveryRecord?.delivery);
  if (!ctx.isExternalCtx) {
    return Boolean(
      prodTeam === NINE_TEAM_ID &&
        (show.productionAssignment === ctx.id || show.productionAssignment === ctx.personId) &&
        !delivered,
    );
  }
  // External team manager or producer operating on their own team's production
  return Boolean(
    prodTeam === ctx.ctx &&
      (ctx.isManager || (ctx.isProducer && !delivered)),
  );
}

export function canAccessFinanceArea(state, actor) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active) return false;
  if (ctx.isNineAdmin) return true;
  if (ctx.isExternalCtx) return ctx.isFinance || ctx.isManager;
  return ctx.isFinance;
}

export function canOpenShowFinance(state, actor, show) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !show || !show.confirmedWith) return false;
  if (!canSeeShow(state, actor, show)) return false;
  if (!canAccessFinanceArea(state, actor)) return false;

  const finTeam = showFinanceTeamId(state, show);
  if (ctx.isNineAdmin) {
    if (!ctx.isExternalCtx) return true;
    return finTeam === ctx.ctx;
  }
  if (!ctx.isExternalCtx) {
    return Boolean(ctx.isFinance && actorArtistAuthorized(ctx, show.artist));
  }
  return Boolean(finTeam === ctx.ctx && actorArtistAuthorized(ctx, show.artist));
}

export function canEditShowFinance(state, actor, show) {
  if (!canOpenShowFinance(state, actor, show)) return false;
  if (status(show) === 'canceled') return false;
  const ctx = resolveActor(state, actor);
  const closures = showClosuresForTeam(show, ctx.ctx || NINE_TEAM_ID);
  const review = showReviewForTeam(show, ctx.ctx || NINE_TEAM_ID);
  return !closures?.length || Boolean(review);
}

export function canOpenArtistProfile(state, actor, artist) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !artist) return false;
  if (ctx.isNineAdmin) {
    if (!ctx.isExternalCtx) {
      const t = teamById(state, artistTeamId(state, artist));
      return !t || t.participating !== false;
    }
    return (ctx.team?.artists ?? []).includes(artist);
  }
  if (ctx.isArtist) return ctx.artistName === artist;
  if (!ctx.isExternalCtx) {
    const t = teamById(state, artistTeamId(state, artist));
    if (t?.participating === false) return false;
    return Boolean((ctx.isFinance || ctx.isManager) && actorArtistAuthorized(ctx, artist));
  }
  return (ctx.isManager || ctx.isFinance) && (ctx.team?.artists ?? []).includes(artist) && actorArtistAuthorized(ctx, artist);
}

export function canEditShowOperational(state, actor, show) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !show) return false;
  if (!canSeeShow(state, actor, show)) return false;
  if (ctx.isNineAdmin) return true;
  return Boolean(ctx.isManager && showProductionTeamId(state, show) === ctx.ctx);
}

export function canViewStatement(state, actor, show, snap) {
  const ctx = resolveActor(state, actor);
  if (!ctx.active || !show || !snap) return false;
  if (ctx.isArtist) return ctx.artistName === snap.artist && show.artist === snap.artist;
  return canOpenShowFinance(state, actor, show);
}

// =========================================================================
// PER-TEAM CLOSURE & REVIEW ACCESSORS (keeps Nine and external closings clean!)
// =========================================================================

export function showClosuresForTeam(show, teamId = NINE_TEAM_ID) {
  if (!show) return [];
  if (!teamId || teamId === NINE_TEAM_ID) return show.closures ?? [];
  return show.teamClosures?.[teamId] ?? [];
}

export function showReviewForTeam(show, teamId = NINE_TEAM_ID) {
  if (!show) return null;
  if (!teamId || teamId === NINE_TEAM_ID) return show.financialReview ?? null;
  return show.teamFinancialReviews?.[teamId] ?? null;
}

export function isClosedForTeam(show, teamId = NINE_TEAM_ID) {
  const closures = showClosuresForTeam(show, teamId);
  return Boolean(closures.length && !showReviewForTeam(show, teamId));
}

// =========================================================================
// TEAM, IDENTITY & ACCESS MANAGEMENT COMMANDS (T01)
// =========================================================================

function logAccess(state, actor, action, detail, org, personId = null) {
  const ctx = resolveActor(state, actor);
  state.accessLog ??= [];
  state.accessLog.unshift({
    id: uid(),
    action,
    detail,
    org: org || ctx.ctx || NINE_TEAM_ID,
    personId,
    ...stamp(ctx.id || 'admin', ctx.name),
  });
}

function assertNoArtistOwnershipConflict(state, artists, excludeTeamId = null) {
  for (const artist of artists) {
    const owner = (state.teams ?? []).find(
      (t) => t.id !== excludeTeamId && (t.artists ?? []).includes(artist),
    );
    if (owner) {
      fail(
        'O artista ' +
          artist +
          ' já pertence à equipe ' +
          owner.name +
          '. Remova-o da equipe anterior ou realize uma transferência autorizada de gestão.',
        'artists',
      );
    }
  }
}

/**
 * Create a new independent team. Works with ZERO users, ZERO managers, ZERO logins!
 * R12: Impede duplicidade conflitante de pertencimento artístico primário; nunca transfere Shows históricos.
 */
export function createTeam(state, actor, input) {
  ensureTeamsModel(state);
  if (!canManageTeam(state, actor)) {
    fail('Apenas ADMIN Nine pode cadastrar equipes.');
  }
  const name = String(input.name ?? '').trim();
  if (!name) fail('Informe o nome da equipe.', 'name');
  if (state.teams.some((t) => norm(t.name) === norm(name))) {
    fail('Já existe uma equipe cadastrada com esse nome.', 'name');
  }
  const id = String(input.id ?? '').trim() || ('team-' + slug(name) + '-' + uid().slice(0, 6));
  if (state.teams.some((t) => t.id === id)) {
    fail('Identificador de equipe já utilizado.', 'id');
  }
  const artists = [...new Set((input.artists ?? []).filter((a) => ARTISTS.includes(a)))];
  assertNoArtistOwnershipConflict(state, artists, null);
  const holderId = String(input.holderId ?? '').trim() || null;
  const team = {
    id,
    name,
    kind: input.kind === 'institutional' ? 'institutional' : 'external',
    participating: input.participating !== false,
    holderId,
    description: String(input.description ?? '').trim() || 'Equipe externa participante',
    artists,
    ...stamp(actorHandle(actor), resolveActor(state, actor).name),
  };
  state.teams.push(team);
  // Register external team's default organization receiver if requested (for custody/payer identity)
  if (!holderId && input.createHolder !== false && team.kind === 'external') {
    const orgReceiverId = 'org-' + team.id;
    state.receivers ??= {};
    if (!state.receivers[orgReceiverId]) {
      state.receivers[orgReceiverId] = {
        id: orgReceiverId,
        name: team.name,
        destination: '',
        destinationType: '',
        teamId: team.id,
      };
    }
    team.holderId = orgReceiverId;
  }
  // Link selected external artists' profile teamId without overwriting historical Shows or financial terms
  for (const artist of artists) {
    const list = state.artistProfiles?.[artist];
    const latest = list?.at(-1);
    if (latest && team.kind === 'external') {
      latest.teamId = team.id;
    }
  }
  logAccess(state, actor, 'Equipe cadastrada', team.name + (artists.length ? ' · ' + artists.join(', ') : ' · sem usuários externos'), team.id);
  return team;
}

export function updateTeam(state, actor, teamId, input) {
  ensureTeamsModel(state);
  if (!canManageTeam(state, actor, teamId)) {
    fail('Apenas ADMIN Nine pode editar esta equipe.');
  }
  const team = teamById(state, teamId);
  if (!team) fail('Equipe indisponível.');
  const name = input.name != null ? String(input.name).trim() : team.name;
  if (!name) fail('Informe o nome da equipe.', 'name');
  if (state.teams.some((t) => t.id !== teamId && norm(t.name) === norm(name))) {
    fail('Já existe outra equipe com esse nome.', 'name');
  }
  const nextArtists = Array.isArray(input.artists)
    ? [...new Set(input.artists.filter((a) => ARTISTS.includes(a)))]
    : null;
  if (nextArtists) {
    // R15: impedir contorno da transferência versionada removendo artista da equipe via updateTeam
    const removedArtists = (team.artists ?? []).filter((a) => !nextArtists.includes(a));
    if (removedArtists.length) {
      fail(
        'Não remova artistas pela edição da equipe (' +
          removedArtists.join(', ') +
          '). Para alterar o pertencimento preservando o histórico, use "Transferir gestão".',
        'artists',
      );
    }
    assertNoArtistOwnershipConflict(state, nextArtists, teamId);
    const addedArtists = nextArtists.filter((a) => !(team.artists ?? []).includes(a));
    for (const artist of addedArtists) {
      const latestTeamId = state.artistProfiles?.[artist]?.at(-1)?.teamId;
      const hadOtherTeam =
        (latestTeamId && latestTeamId !== teamId) ||
        (state.managementHistory ?? []).some((h) => h.artist === artist);
      if (hadOtherTeam) {
        fail(
          'Para alterar a gestão do artista ' +
            artist +
            ' entre equipes preservando o histórico, use a ação "Transferir gestão".',
          'artists',
        );
      }
    }
  }
  const beforeName = team.name;
  team.name = name;
  if (input.description != null) team.description = String(input.description).trim();
  if (nextArtists) {
    const addedArtists = nextArtists.filter((a) => !(team.artists ?? []).includes(a));
    team.artists = nextArtists;
    if (team.kind === 'external' && addedArtists.length) {
      // R15: nunca mutar latest.teamId in-place; versionar perfil apenas para artista recém-vinculado sem equipe anterior
      for (const artist of addedArtists) {
        const latest = state.artistProfiles?.[artist]?.at(-1);
        if (latest && !latest.teamId) {
          (state.artistProfiles[artist] ??= []).push({
            ...latest,
            teamId: team.id,
            version: (latest.version ?? 0) + 1,
            ...stamp(actorHandle(actor), resolveActor(state, actor).name),
          });
        }
      }
    }
  }
  if (team.holderId && state.receivers?.[team.holderId] && beforeName !== name) {
    state.receivers[team.holderId].name = name;
  }
  logAccess(state, actor, 'Equipe atualizada', team.name + ' · artistas: ' + (team.artists.join(', ') || 'nenhum'), team.id);
  return team;
}

/**
 * R12 / R15: Mudança autorizada de gestão futura de um artista entre equipes (ADMIN Nine ONLY).
 * Ancora Shows pré-existentes na equipe histórica, remove do roster anterior, adiciona ao novo,
 * versiona perfil futuro e registra histórico.
 * NUNCA altera Shows históricos, contratos, titularidades, pagamentos, repasses, obrigações ou fechamentos/PDFs!
 */
export function transferArtistTeam(state, actor, artist, toTeamId, input = {}) {
  ensureTeamsModel(state);
  if (!canManageTeam(state, actor, toTeamId)) {
    fail('Mudança de gestão do artista entre equipes exige ADMIN Nine.');
  }
  if (!ARTISTS.includes(artist)) fail('Artista inválido.');
  const targetTeam = teamById(state, toTeamId);
  if (!targetTeam || targetTeam.participating === false) fail('Equipe de destino indisponível.');
  if ((targetTeam.artists ?? []).includes(artist)) {
    fail('O artista ' + artist + ' já pertence à equipe ' + targetTeam.name + '.', 'toTeamId');
  }
  const reason = String(input.reason ?? '').trim();
  if (!reason) fail('Informe o motivo da mudança de gestão do artista.', 'reason');

  const prevTeams = state.teams.filter((t) => t.id !== toTeamId && (t.artists ?? []).includes(artist));
  const fromTeamIds = prevTeams.map((t) => t.id);
  const fromNames = prevTeams.map((t) => t.name).join(', ') || 'Sem equipe';

  // R15: antes de alterar roster/perfil, ancorar a equipe registrada nos Shows pré-existentes
  // (inclusive Shows futuros já cadastrados/contratados) para que nunca herdem a nova equipe retroativamente!
  const fallbackPrevTeamId = fromTeamIds[0] || artistTeamId(state, artist);
  for (const deal of state.deals ?? []) {
    for (const s of deal.shows ?? []) {
      if (s.artist !== artist) continue;
      const preFinTeam = showFinanceTeamId(state, s);
      const preProdTeam = showProductionTeamId(state, s);
      if (s.financeTeamId === undefined) {
        if (preFinTeam) {
          s.financeTeamId = preFinTeam;
          if (!s.financeScope) s.financeScope = preFinTeam === NINE_TEAM_ID ? 'internal' : 'external';
        } else if (fallbackPrevTeamId && s.financeScope === 'external') {
          s.financeTeamId = fallbackPrevTeamId;
        }
      }
      if (s.productionTeamId === undefined && preProdTeam) {
        s.productionTeamId = preProdTeam;
      }
      if (
        !s.financeTeamId &&
        !s.productionTeamId &&
        !s.commercialTeamId &&
        fallbackPrevTeamId &&
        fallbackPrevTeamId !== NINE_TEAM_ID
      ) {
        s.commercialTeamId = fallbackPrevTeamId;
      }
    }
  }

  for (const prev of prevTeams) {
    prev.artists = (prev.artists ?? []).filter((a) => a !== artist);
  }
  if (!(targetTeam.artists ?? []).includes(artist)) {
    targetTeam.artists = [...(targetTeam.artists ?? []), artist];
  }

  // Versiona perfil futuro do artista sem reescrever nenhum Show histórico
  if (input.updateProfile !== false) {
    const prior = state.artistProfiles?.[artist]?.at(-1) ?? {};
    const targetScope =
      input.scope || (targetTeam.id === NINE_TEAM_ID ? 'internal' : 'external');
    state.artistProfiles ??= {};
    (state.artistProfiles[artist] ??= []).push({
      ...prior,
      teamId: targetTeam.id,
      finance: input.finance ?? targetScope,
      production: input.production ?? targetScope,
      ...(targetScope === 'external' && !Object.hasOwn(prior, 'externalFeeMode')
        ? { externalFeeMode: 'exempt', externalFeeEffective: new Date().toISOString().slice(0, 10) }
        : {}),
      version: (prior.version ?? 0) + 1,
      ...stamp(actorHandle(actor), resolveActor(state, actor).name),
    });
  }

  const ev = stamp(actorHandle(actor), resolveActor(state, actor).name);
  state.managementHistory ??= [];
  const record = {
    id: uid(),
    artist,
    fromTeamIds,
    toTeamId: targetTeam.id,
    reason,
    ...ev,
  };
  state.managementHistory.unshift(record);
  logAccess(
    state,
    actor,
    'Gestão de artista transferida',
    artist + ' · ' + fromNames + ' → ' + targetTeam.name + ' · ' + reason,
    targetTeam.id,
  );
  return record;
}

/**
 * Register a new person (without login!) or add/update a link for an existing person across teams/artists.
 * R10: Separa vínculo profissional (sem login) do escopo de acesso ativo; gestor local nunca amplia acesso próprio ou alheio!
 */
export function registerOrLinkPerson(state, actor, input) {
  ensureTeamsModel(state);
  const teamId = String(input.teamId ?? input.org ?? '').trim();
  if (!canAccessTeam(state, actor, teamId)) {
    fail('Equipe fora do seu escopo de gestão.');
  }
  const actorCtx = resolveActor(state, actor);
  const team = teamById(state, teamId);
  const existingId = String(input.personId ?? '').trim();
  const artists = [...new Set((input.artists ?? []).filter((a) => (team.artists ?? []).includes(a)))];

  // R10: Gestor local só pode vincular artistas dentro do próprio escopo autorizado!
  if (!actorCtx.isNineAdmin && actorCtx.artistScopeMode !== 'all') {
    const unauthorizedArtist = artists.find((a) => !actorArtistAuthorized(actorCtx, a));
    if (unauthorizedArtist) {
      fail('Você só pode vincular profissionais aos artistas do seu próprio escopo autorizado.', 'artists');
    }
  }

  let target;
  if (existingId) {
    target = state.people.find((p) => p.id === existingId);
    if (!target) fail('Pessoa não encontrada.');
    const links = target.links ?? [];
    const inParticipating = !links.length || links.some((l) => teamById(state, l.org)?.participating !== false);
    if (!inParticipating && !actorCtx.isNineAdmin) {
      fail('Pessoa fora do seu escopo.');
    }
    const existingLink = target.links.find((l) => l.org === teamId);
    if (existingLink && existingLink.active && existingLink.roles?.length && !actorCtx.isNineAdmin) {
      fail('Ampliar ou alterar o escopo de acesso de um usuário ativo exige ADMIN Nine.');
    }
  } else {
    const name = String(input.name ?? '').trim();
    if (!name) fail('Informe o nome da pessoa.', 'name');
    if (state.people.some((p) => norm(p.name) === norm(name))) {
      fail('Já existe uma pessoa com esse nome. Selecione o cadastro existente para vincular sem duplicar.', 'name');
    }
    const id = String(input.id ?? '').trim() || ('person-' + slug(name) + '-' + uid().slice(0, 6));
    const receiverId = String(input.receiverId ?? '').trim() || id;
    state.receivers ??= {};
    if (!state.receivers[receiverId]) {
      state.receivers[receiverId] = {
        id: receiverId,
        name,
        destination: String(input.destination ?? '').trim(),
        destinationType: input.destination ? (input.destinationType || 'pix') : '',
      };
    }
    target = {
      id,
      roleKey: id,
      name,
      initials: initialsOf(name),
      receiverId,
      artist: input.artist && ARTISTS.includes(input.artist) ? input.artist : null,
      professional: true,
      links: [],
    };
    state.people.push(target);
  }
  const link = target.links.find((l) => l.org === teamId);
  const requestedMode =
    actorCtx.isNineAdmin && input.artistScopeMode === 'all' ? 'all' : 'selected';
  if (link) {
    link.artists = [...new Set([...(link.artists ?? []), ...artists])];
    if (actorCtx.isNineAdmin && input.artistScopeMode) {
      link.artistScopeMode = requestedMode;
    } else if (!link.artistScopeMode) {
      link.artistScopeMode = 'selected';
    }
  } else {
    target.links.push({
      org: teamId,
      roles: [],
      artists,
      artistScopeMode: requestedMode,
      active: false,
    });
  }
  logAccess(
    state,
    actor,
    'Vínculo registrado',
    target.name +
      ' · ' +
      team.name +
      (requestedMode === 'all' ? ' (todos os artistas da equipe)' : artists.length ? ' (' + artists.join(', ') + ')' : ' (sem artistas)'),
    teamId,
    target.id,
  );
  return target;
}

export function editPersonIdentity(state, actor, personId, input) {
  ensureTeamsModel(state);
  if (!resolveActor(state, actor).isNineAdmin) {
    fail('Apenas ADMIN Nine pode alterar a identidade cadastrada.');
  }
  const target = state.people.find((p) => p.id === personId);
  if (!target || !canSeePerson(state, actor, target)) fail('Pessoa indisponível.');
  const name = String(input.name ?? '').trim();
  if (!name) fail('Informe o nome.', 'name');
  if (state.people.some((p) => p.id !== personId && norm(p.name) === norm(name))) {
    fail('Já existe outro cadastro com esse nome.', 'name');
  }
  const before = target.name;
  if (before === name) return target;
  target.name = name;
  target.initials = initialsOf(name);
  if (target.receiverId && state.receivers?.[target.receiverId]) {
    state.receivers[target.receiverId].name = name;
  }
  logAccess(state, actor, 'Cadastro editado', before + ' → ' + name, resolveActor(state, actor).ctx || NINE_TEAM_ID, target.id);
  return target;
}

export function updatePersonArtists(state, actor, personId, teamId, artists, options = {}) {
  ensureTeamsModel(state);
  if (!canAccessTeam(state, actor, teamId)) fail('Equipe fora do seu escopo.');
  const actorCtx = resolveActor(state, actor);
  const team = teamById(state, teamId);
  const target = state.people.find((p) => p.id === personId);
  const link = target?.links.find((l) => l.org === teamId);
  if (!target || !link) fail('Vínculo indisponível.');

  // R10: Escopo de acesso ativo (próprio ou de terceiros) só pode ser alterado por ADMIN Nine!
  if (!actorCtx.isNineAdmin && link.active && Array.isArray(link.roles) && link.roles.length > 0) {
    fail('Alterar o escopo de artistas de um usuário com acesso ativo exige ADMIN Nine.');
  }
  if (!actorCtx.isNineAdmin && options.artistScopeMode === 'all') {
    fail('Conceder escopo total de artistas da equipe exige ADMIN Nine.');
  }

  const rawRequested = Array.isArray(artists) ? artists : [];
  const restrictedManager = !actorCtx.isNineAdmin && actorCtx.artistScopeMode !== 'all';

  if (restrictedManager) {
    const currentValid = (link.artists ?? []).filter((a) => (team.artists ?? []).includes(a));
    const outsideExisting = currentValid.filter((a) => !actorArtistAuthorized(actorCtx, a));

    if (options.replaceAll && outsideExisting.length > 0) {
      fail('Gestor restrito não pode remover ou modificar vínculos de artistas fora de sua autorização.', 'artists');
    }
    if (Array.isArray(options.removeArtists) && options.removeArtists.some((a) => !actorArtistAuthorized(actorCtx, a))) {
      fail('Gestor restrito não pode remover ou modificar vínculos de artistas fora de sua autorização.', 'artists');
    }
    const unauthorizedRequested = rawRequested.find(
      (a) => (team.artists ?? []).includes(a) && !actorArtistAuthorized(actorCtx, a),
    );
    if (unauthorizedRequested) {
      fail('Você só pode vincular profissionais aos artistas do seu próprio escopo autorizado.', 'artists');
    }

    // R14: gestor restrito atualiza SOMENTE seu subconjunto autorizado e PRESERVA integralmente vínculos fora de sua alçada!
    const authorizedNext = [
      ...new Set(rawRequested.filter((a) => (team.artists ?? []).includes(a) && actorArtistAuthorized(actorCtx, a))),
    ];
    link.artistScopeMode = 'selected';
    link.artists = [...new Set([...outsideExisting, ...authorizedNext])];
    logAccess(
      state,
      actor,
      'Vínculos atualizados',
      target.name +
        ' · ' +
        team.name +
        ' (' +
        (authorizedNext.join(', ') || 'nenhum artista no escopo autorizado') +
        ')',
      teamId,
      target.id,
    );
    return link;
  }

  const next = [...new Set(rawRequested.filter((a) => (team.artists ?? []).includes(a)))];

  // R11: Lista vazia [] grava explicitamente artistScopeMode='selected' (ZERO artistas, nunca todos!)
  const nextMode = actorCtx.isNineAdmin && options.artistScopeMode === 'all' ? 'all' : 'selected';
  link.artistScopeMode = nextMode;
  link.artists = nextMode === 'all' ? [...(team.artists ?? [])] : next;
  logAccess(
    state,
    actor,
    'Vínculos atualizados',
    target.name +
      ' · ' +
      team.name +
      ' (' +
      (nextMode === 'all' ? 'todos os artistas da equipe' : next.join(', ') || 'nenhum artista') +
      ')',
    teamId,
    target.id,
  );
  return link;
}

/**
 * Grant, update, or revoke simulated system access for a person in a specific team.
 * Strictly ADMIN Nine only; revoking preserves links, identity and ALL historical facts!
 */
export function updatePersonAccess(state, actor, personId, teamId, input) {
  ensureTeamsModel(state);
  if (!canGrantAccess(state, actor, teamId)) {
    fail('Concessão ou revogação de acesso ao sistema exige ADMIN Nine.');
  }
  const team = teamById(state, teamId);
  const target = state.people.find((p) => p.id === personId);
  const link = target?.links.find((l) => l.org === teamId);
  if (!target || !link) fail('Vínculo indisponível nesta equipe.');

  const allowedRoles =
    teamId === NINE_TEAM_ID
      ? ['admin', 'seller', 'producer', 'finance', 'artist']
      : ['manager', 'producer', 'finance', 'artist'];
  const nextRoles = [...new Set((input.roles ?? []).filter((r) => allowedRoles.includes(r)))];
  const nextActive = Boolean(input.active);

  if (nextActive && !nextRoles.length) {
    fail('Selecione pelo menos uma função para ativar o acesso.', 'roles');
  }
  if (nextRoles.includes('artist') && !target.artist) {
    fail('A função Artista requer uma identidade artística vinculada.', 'roles');
  }
  // Prevent removing the very last active ADMIN Nine
  const wasNineAdmin = teamId === NINE_TEAM_ID && link.active && link.roles.includes('admin');
  const staysNineAdmin = teamId === NINE_TEAM_ID && nextActive && nextRoles.includes('admin');
  if (wasNineAdmin && !staysNineAdmin) {
    const otherAdmins = state.people.filter(
      (p) =>
        p.id !== target.id &&
        p.links.some((l) => l.org === NINE_TEAM_ID && l.active && l.roles.includes('admin')),
    );
    if (!otherAdmins.length) {
      fail('Preserve ao menos um ADMIN Nine ativo no sistema.');
    }
  }

  link.roles = nextRoles;
  link.active = nextActive;
  if (input.artistScopeMode === 'all') {
    link.artistScopeMode = 'all';
    link.artists = [...(team.artists ?? [])];
  } else if (input.artistScopeMode === 'selected') {
    link.artistScopeMode = 'selected';
    if (Array.isArray(input.artists)) {
      link.artists = [...new Set(input.artists.filter((a) => (team.artists ?? []).includes(a)))];
    }
  } else if (Array.isArray(input.artists)) {
    link.artistScopeMode = 'selected';
    link.artists = [...new Set(input.artists.filter((a) => (team.artists ?? []).includes(a)))];
  } else if (!link.artistScopeMode) {
    link.artistScopeMode = 'selected';
  }
  if (nextActive && target.professional) target.professional = false;
  logAccess(
    state,
    actor,
    nextActive ? 'Acesso concedido/ajustado' : 'Acesso revogado',
    target.name +
      ' · ' +
      team.name +
      ' · ' +
      (nextRoles.map((r) => ROLE_LABELS[r] || r).join(' + ') || 'sem funções') +
      (nextActive
        ? ' · escopo: ' + (link.artistScopeMode === 'all' ? 'todos da equipe' : (link.artists ?? []).join(', ') || 'nenhum artista')
        : ''),
    teamId,
    target.id,
  );
  return link;
}

/**
 * Operational edit on a confirmed Show (venue/hour/overnight) authorized for ADMIN Nine or external team Manager on own production.
 */
export function editShowOperational(state, actor, showId, input) {
  const found = findShow(state, showId);
  if (!found || !canEditShowOperational(state, actor, found.show)) {
    fail('Alteração operacional fora do seu escopo.');
  }
  const { show } = found;
  const venueId = input.venueId != null ? String(input.venueId).trim() : show.venueId;
  const time = input.time != null ? String(input.time).trim() : show.time;
  const overnight = input.overnight != null ? Boolean(input.overnight) : Boolean(show.overnight);
  if (venueId && !state.venues.some((v) => v.id === venueId)) {
    fail('Local inválido.');
  }
  if (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    fail('Informe um horário válido em HH:MM.');
  }
  const beforeVenue = state.venues.find((v) => v.id === show.venueId)?.name || show.city || 'A definir';
  const afterVenueObj = state.venues.find((v) => v.id === venueId);
  const afterVenue = afterVenueObj?.name || show.city || 'A definir';
  const changed = venueId !== show.venueId || time !== show.time || overnight !== Boolean(show.overnight);
  if (!changed) return show;

  const ctx = resolveActor(state, actor);
  const detail = `${beforeVenue}, ${show.time || 'a definir'}${show.overnight ? ' (D+1)' : ''} → ${afterVenue}, ${time || 'a definir'}${overnight ? ' (D+1)' : ''}`;
  show.venueId = venueId;
  if (afterVenueObj?.city) show.city = afterVenueObj.city;
  if (afterVenueObj?.address) show.address = afterVenueObj.address;
  show.time = time;
  show.overnight = Boolean(show.date && time && overnight);
  show.history.push({
    ...stamp(ctx.id, ctx.name),
    label: 'Dados operacionais ajustados',
    detail,
    operationalDetail: detail,
  });
  logAccess(state, actor, 'Apresentação ajustada', show.title + ' · ' + detail, ctx.ctx || NINE_TEAM_ID);
  return show;
}

export function roleLabelForActor(ctx) {
  if (!ctx?.active) return 'Sem acesso';
  if (ctx.isTransversalAdmin) return 'ADMIN Nine (transversal)';
  return ctx.roles.map((r) => ROLE_LABELS[r] || r).join(' + ');
}

export function isLegacyOrResolvedAdmin(state, actor) {
  if (!state?.people) return isRoleAdmin(actorHandle(actor));
  return resolveActor(state, actor).isNineAdmin;
}
