export const roles = ['MANAGER', 'SELLER', 'PRODUCER', 'FINANCE', 'ARTIST'] as const;
export type Role = typeof roles[number];
export const roleLabels: Record<Role, string> = {
  MANAGER: 'Gestão', SELLER: 'Comercial', PRODUCER: 'Produção', FINANCE: 'Financeiro', ARTIST: 'Artista',
};

export type Membership = {
  teamId: string;
  role: Role;
  active: boolean;
  artists: ReadonlyArray<{ artistId: string }>;
};

export type Identity = {
  personId: string;
  active: boolean;
  nineAdmin: boolean;
  memberships: ReadonlyArray<Membership>;
};

export const actions = {
  people: [],
  access: [],
  teams: [],
  audit: [],
  clients: ['SELLER'],
  venues: ['SELLER'],
  artists: ['MANAGER', 'SELLER', 'PRODUCER', 'FINANCE', 'ARTIST'],
  agenda: ['MANAGER', 'SELLER', 'PRODUCER', 'FINANCE', 'ARTIST'],
  commercial: ['SELLER', 'MANAGER'],
  production: ['MANAGER', 'PRODUCER', 'FINANCE', 'ARTIST'],
  finance: ['FINANCE'],
  contractTemplates: [],
} as const satisfies Record<string, readonly Role[]>;

export type Area = keyof typeof actions;

// R03 · Política papel + artista + ação (D03): cada ação comercial/agenda/produção avalia
// exclusivamente os vínculos cujo papel autoriza aquela ação específica.
export const commercialActions = {
  'agenda.read': ['MANAGER', 'SELLER', 'PRODUCER', 'FINANCE', 'ARTIST'],
  'commercial.read': ['SELLER', 'MANAGER'],
  'commercial.sell': ['SELLER'],
  'commercial.edit': ['SELLER', 'MANAGER'],
  'unavailability.manage': ['ARTIST'],
  'artist.commercial.edit': ['MANAGER'],
  'production.read': ['MANAGER', 'PRODUCER', 'FINANCE', 'ARTIST'],
  'production.assign': ['MANAGER'],
  'production.operate': ['PRODUCER'],
  'finance.handoff': ['FINANCE'],
  'finance.read': ['FINANCE'],
  'finance.operate': ['FINANCE'],
  'career.rule.manage': ['FINANCE', 'MANAGER'],
} as const satisfies Record<string, readonly Role[]>;

export type CommercialAction = keyof typeof commercialActions;

export function membershipsAt(identity: Identity, teamId: string | null) {
  return identity.memberships.filter(link => link.active && link.teamId === teamId);
}

export function allowed(identity: Identity, teamId: string | null, area: Area) {
  if (!identity.active) return false;
  if (identity.nineAdmin) return true;
  const matching: readonly Role[] = actions[area];
  return membershipsAt(identity, teamId).some(link => matching.includes(link.role));
}

export function historicalScope(identity: Identity) {
  return identity.active ? { authorId: identity.personId, beneficiaryId: identity.personId } : null;
}

export function allowedArtists(identity: Identity, teamId: string | null) {
  return [...new Set(membershipsAt(identity, teamId).flatMap(link => link.artists.map(artist => artist.artistId)))];
}

export function artistsForAction(identity: Identity, teamId: string | null, action: CommercialAction): string[] {
  if (!identity.active) return [];
  const permittedRoles: readonly Role[] = commercialActions[action];
  return [
    ...new Set(
      membershipsAt(identity, teamId)
        .filter(link => permittedRoles.includes(link.role))
        .flatMap(link => link.artists.map(artist => artist.artistId)),
    ),
  ];
}

export function canAct(identity: Identity, teamId: string | null, action: CommercialAction): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) return true;
  const permittedRoles: readonly Role[] = commercialActions[action];
  return membershipsAt(identity, teamId).some(link => permittedRoles.includes(link.role));
}

export function canActOnArtist(
  identity: Identity,
  teamId: string | null,
  action: CommercialAction,
  artistId: string,
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) return true;
  return artistsForAction(identity, teamId, action).includes(artistId);
}

export function canManageUnavailability(
  identity: Identity,
  teamId: string | null,
  artistId: string,
  artistPersonId: string | null,
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) return true;
  if (!artistPersonId || artistPersonId !== identity.personId) return false;
  return artistsForAction(identity, teamId, 'unavailability.manage').includes(artistId);
}

export type DealAuthSubject = {
  teamId: string;
  commercialOrigin: 'NINE' | 'EXTERNAL_TEAM';
  ownerPersonId: string;
  createdByPersonId: string;
  shows: ReadonlyArray<{ id: string; artistId: string; artistTeamId: string | null }>;
};

export type ShowAuthSubject = {
  id: string;
  artistId: string;
  artistTeamId: string | null;
};

export function canReadShowCommercial(
  identity: Identity,
  teamId: string | null,
  deal: Pick<DealAuthSubject, 'teamId' | 'ownerPersonId'>,
  show: ShowAuthSubject,
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) {
    if (teamId === null) return true;
    return deal.teamId === teamId || show.artistTeamId === teamId;
  }
  if (!teamId) return false;
  const links = membershipsAt(identity, teamId);
  const sellerScope = artistsForAction(identity, teamId, 'commercial.sell');
  const isSellerOwner =
    links.some(link => link.role === 'SELLER') &&
    deal.teamId === teamId &&
    deal.ownerPersonId === identity.personId &&
    sellerScope.includes(show.artistId);
  if (isSellerOwner) return true;
  // U3B-H10: Gestor local consulta ficha comercial das apresentações sob equipe e escopo artístico autorizados.
  const managerScope = links
    .filter(link => link.role === 'MANAGER')
    .flatMap(link => link.artists.map(a => a.artistId));
  return (deal.teamId === teamId || show.artistTeamId === teamId) && managerScope.includes(show.artistId);
}

export function canReadDeal(identity: Identity, teamId: string | null, deal: DealAuthSubject): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) {
    if (teamId === null) return true;
    return deal.teamId === teamId || deal.shows.some(show => show.artistTeamId === teamId);
  }
  return deal.shows.some(show => canReadShowCommercial(identity, teamId, deal, show));
}

export function canEditShowLocal(
  identity: Identity,
  teamId: string | null,
  deal: DealAuthSubject,
  show: ShowAuthSubject,
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) {
    if (teamId === null) return true;
    return deal.teamId === teamId || show.artistTeamId === teamId;
  }
  if (!teamId) return false;
  const sellerScope = artistsForAction(identity, teamId, 'commercial.sell');
  if (
    deal.teamId === teamId &&
    deal.ownerPersonId === identity.personId &&
    sellerScope.includes(show.artistId)
  ) {
    return true;
  }
  // Gestor externo só edita apresentação de venda originada na sua própria equipe e artista autorizado.
  const managerScope = membershipsAt(identity, teamId)
    .filter(link => link.role === 'MANAGER')
    .flatMap(link => link.artists.map(a => a.artistId));
  return (
    deal.commercialOrigin === 'EXTERNAL_TEAM' &&
    deal.teamId === teamId &&
    show.artistTeamId === teamId &&
    managerScope.includes(show.artistId)
  );
}

export function canManageAgreementScope(
  identity: Identity,
  teamId: string | null,
  deal: DealAuthSubject,
  showIds?: readonly string[],
): boolean {
  if (!identity.active) return false;
  const targets = showIds ? deal.shows.filter(s => showIds.includes(s.id)) : deal.shows;
  if (targets.length === 0) return false;
  if (showIds && targets.length !== new Set(showIds).size) return false;
  return targets.every(show => canEditShowLocal(identity, teamId, deal, show));
}

export function canSeeAgendaShow(
  identity: Identity,
  teamId: string | null,
  dealTeamId: string,
  show: ShowAuthSubject,
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) {
    if (teamId === null) return true;
    return dealTeamId === teamId || show.artistTeamId === teamId;
  }
  if (!teamId) return false;
  const allowedAgendaArtists = artistsForAction(identity, teamId, 'agenda.read');
  if (!allowedAgendaArtists.includes(show.artistId)) return false;
  return dealTeamId === teamId || show.artistTeamId === teamId;
}

export function canReadOwnDealHistory(identity: Identity, deal: Pick<DealAuthSubject, 'ownerPersonId' | 'createdByPersonId'>): boolean {
  if (!identity.active) return false;
  return deal.ownerPersonId === identity.personId || deal.createdByPersonId === identity.personId;
}

export function contextAllowed(identity: Identity, participantTeamIds: readonly string[], teamId: string | null) {
  if (!identity.active) return false;
  if (teamId === null) return identity.nineAdmin;
  return participantTeamIds.includes(teamId) && (identity.nineAdmin || membershipsAt(identity, teamId).length > 0);
}

// ============================================================================
// E7.2 · Política de Produção (D03/D06/S32/S33/S70/B10) e Contratos R4 (D01-CON-01)
// ============================================================================

export type ProductionShowAuthSubject = {
  id: string;
  dealTeamId: string;
  artistId: string;
  artistPersonId: string | null;
  artistTeamId: string | null;
  confirmed: boolean;
  phase: 'ACTIVE' | 'POSTPONED' | 'CANCELED' | 'EXPIRED' | 'HISTORICAL';
  productionMode: 'UNASSIGNED' | 'INTERNAL' | 'EXTERNAL' | 'NONE';
  productionTeamId: string | null;
  productionResponsiblePersonId: string | null;
  financeMode: 'UNASSIGNED' | 'INTERNAL' | 'EXTERNAL' | 'NONE';
  financeTeamId: string | null;
};

export function isProductionOpenPhase(phase: ProductionShowAuthSubject['phase']): boolean {
  return phase === 'ACTIVE' || phase === 'HISTORICAL';
}

export function isShowInTeamScope(show: ProductionShowAuthSubject, teamId: string): boolean {
  return (
    show.artistTeamId === teamId ||
    show.dealTeamId === teamId ||
    show.productionTeamId === teamId ||
    show.financeTeamId === teamId
  );
}

// A disponibilidade não concede acesso à ficha, aos documentos ou aos custos.
export function canClaimProduction(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
  deliveries: readonly { teamId: string }[],
): boolean {
  return !!teamId && show.productionTeamId === teamId &&
    show.phase === 'ACTIVE' && show.confirmed &&
    (show.productionMode === 'INTERNAL' || show.productionMode === 'EXTERNAL') &&
    show.productionResponsiblePersonId === null &&
    !deliveries.some(d => d.teamId === teamId) &&
    artistsForAction(identity, teamId, 'production.operate').includes(show.artistId);
}

export function canOpenShowProduction(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) {
    if (teamId === null) return true;
    return isShowInTeamScope(show, teamId);
  }
  if (!teamId) return false;
  const links = membershipsAt(identity, teamId);
  if (!links.length) return false;

  // MANAGER: supervisiona shows confirmados (ou atribuíveis) de artistas sob seu papel MANAGER na equipe.
  const managerArtists = artistsForAction(identity, teamId, 'production.assign');
  if (managerArtists.includes(show.artistId) && isShowInTeamScope(show, teamId)) {
    if (show.confirmed || show.productionTeamId === teamId) return true;
  }

  if (!show.confirmed) return false;

  // PRODUCER: somente show confirmado cuja produção está sob sua equipe e atribuída à sua pessoa + escopo artístico PRODUCER.
  const producerArtists = artistsForAction(identity, teamId, 'production.operate');
  if (
    producerArtists.includes(show.artistId) &&
    (show.productionMode === 'INTERNAL' || show.productionMode === 'EXTERNAL') &&
    show.productionTeamId === teamId &&
    show.productionResponsiblePersonId === identity.personId
  ) {
    return true;
  }

  // FINANCE: continuidade da prestação em shows confirmados no escopo artístico FINANCE da equipe.
  const financeArtists = artistsForAction(identity, teamId, 'finance.handoff');
  if (
    financeArtists.includes(show.artistId) &&
    managesFinance(show, teamId)
  ) {
    return true;
  }

  // ARTIST: consulta somente equipe própria em show confirmado com produção interna/da equipe (sem despesas, Pix ou valores).
  const artistLinks = links.filter(l => l.role === 'ARTIST').flatMap(l => l.artists.map(a => a.artistId));
  if (
    show.artistPersonId === identity.personId &&
    artistLinks.includes(show.artistId) &&
    (show.productionMode === 'INTERNAL' || show.productionMode === 'EXTERNAL') &&
    show.productionTeamId === teamId
  ) {
    return true;
  }

  return false;
}

export function canAssignProduction(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) {
    if (teamId === null) return true;
    return isShowInTeamScope(show, teamId);
  }
  if (!teamId) return false;
  const managerArtists = artistsForAction(identity, teamId, 'production.assign');
  return managerArtists.includes(show.artistId) && isShowInTeamScope(show, teamId);
}

export function canEditShowProduction(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
  hasTeamDelivery: boolean,
): boolean {
  void hasTeamDelivery;
  if (!identity.active || !show.confirmed || !isProductionOpenPhase(show.phase)) return false;
  if (identity.nineAdmin) {
    if (teamId === null) return true;
    return isShowInTeamScope(show, teamId);
  }
  // UX90-05 / V96 A.4: produtor responsável autorizado pode complementar ou corrigir lançamentos
  // ainda não pagos após a entrega original (snapshot da entrega permanece imutável; pós-fechamento
  // continua protegido no servidor por assertShowFinanceNotClosed).
  if (!teamId) return false;
  const producerArtists = artistsForAction(identity, teamId, 'production.operate');
  return (
    producerArtists.includes(show.artistId) &&
    (show.productionMode === 'INTERNAL' || show.productionMode === 'EXTERNAL') &&
    show.productionTeamId === teamId &&
    show.productionResponsiblePersonId === identity.personId
  );
}

export function canDeliverShowProduction(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
  hasTeamDelivery: boolean,
  effectiveTeamId: string | null,
): boolean {
  if (hasTeamDelivery || !effectiveTeamId) return false;
  if (!canEditShowProduction(identity, teamId, show, hasTeamDelivery)) return false;
  if (show.productionTeamId !== effectiveTeamId) return false;
  if (show.productionMode === 'INTERNAL') {
    return show.productionResponsiblePersonId !== null;
  }
  if (show.productionMode === 'EXTERNAL') {
    return true;
  }
  return false;
}

export function canOpenShowFinanceHandoff(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
): boolean {
  if (!identity.active || !show.confirmed) return false;
  if (identity.nineAdmin) {
    if (teamId === null) return true;
    return isShowInTeamScope(show, teamId);
  }
  if (!teamId) return false;
  const financeArtists = artistsForAction(identity, teamId, 'finance.handoff');
  return (
    financeArtists.includes(show.artistId) &&
    managesFinance(show, teamId)
  );
}

export function canEditShowFinanceHandoff(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
): boolean {
  if (!canOpenShowFinanceHandoff(identity, teamId, show)) return false;
  if (show.financeMode === 'NONE' || show.financeMode === 'UNASSIGNED' || !show.financeTeamId) return false;
  // ADV17 / V67 CF03: Financeiro autorizado pode lançar e quitar obrigações reais de Show cancelado na mesma mesa;
  // Produção comum permanece bloqueada e adiado/expirado não recebem tratamento de cancelado por analogia.
  return isProductionOpenPhase(show.phase) || show.phase === 'CANCELED';
}

export function isArtistOnlyProductionView(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
): boolean {
  if (identity.nineAdmin || !teamId) return false;
  const links = membershipsAt(identity, teamId);
  const nonArtistCanOpen =
    artistsForAction(identity, teamId, 'production.assign').includes(show.artistId) ||
    (artistsForAction(identity, teamId, 'production.operate').includes(show.artistId) &&
      show.productionTeamId === teamId &&
      show.productionResponsiblePersonId === identity.personId) ||
    artistsForAction(identity, teamId, 'finance.handoff').includes(show.artistId);
  if (nonArtistCanOpen) return false;
  return links.some(l => l.role === 'ARTIST') && show.artistPersonId === identity.personId;
}

// D01-CON-01 V57-V59: manutenção de modelos de contrato é exclusiva de ADMIN Nine (não conceder a vendedor por inferência).
export function canManageContractTemplates(identity: Identity): boolean {
  return identity.active && identity.nineAdmin;
}

// R03 + D01-CON-01: gerar/editar/emitir/baixar minuta contratual comum do acordo exige escopo integral do acordo.
export function canManageContractForDeal(
  identity: Identity,
  teamId: string | null,
  deal: DealAuthSubject,
): boolean {
  if (!identity.active) return false;
  return canManageAgreementScope(identity, teamId, deal);
}

// ============================================================================
// E7.3 · Política de Financeiro (D03/D04/D05/UX-03B R1/G08)
// ============================================================================

function managesFinance(show: ProductionShowAuthSubject, teamId: string) {
  return (show.financeMode === 'INTERNAL' || show.financeMode === 'EXTERNAL') && show.financeTeamId === teamId;
}

export function canOpenShowFinance(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
  books?: ReadonlySet<string>,
): boolean {
  if (!identity.active || !show.confirmed) return false;
  if (identity.nineAdmin && teamId === null) return true;
  if (!teamId || !(managesFinance(show, teamId) || books?.has(teamId))) return false;
  return identity.nineAdmin || artistsForAction(identity, teamId, 'finance.read').includes(show.artistId);
}

// Sem fatos explícitos, só autoriza lançamento novo na gestão vigente.
// Para correção o chamador ainda verifica a titularidade do alvo exato.
export function canEditShowFinance(
  identity: Identity,
  teamId: string | null,
  show: ProductionShowAuthSubject,
  books?: ReadonlySet<string>,
): boolean {
  if (show.phase === 'EXPIRED' || !canOpenShowFinance(identity, teamId, show, books)) return false;
  if (identity.nineAdmin && teamId === null) {
    return !!books?.size || (!!show.financeTeamId && managesFinance(show, show.financeTeamId));
  }
  return true;
}

export function canAccessTeamFeesTab(
  identity: Identity,
  teamId: string | null,
  nineTeamId: string,
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) {
    return teamId === null || teamId === nineTeamId;
  }
  if (teamId !== nineTeamId) return false;
  return membershipsAt(identity, teamId).some(link => link.role === 'FINANCE');
}

export function canManageArtistCareerRule(
  identity: Identity,
  teamId: string | null,
  artistId: string,
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) return true;
  if (!teamId) return false;
  return artistsForAction(identity, teamId, 'career.rule.manage').includes(artistId);
}

export function canDownloadArtistStatement(
  identity: Identity,
  teamId: string | null,
  subject: {
    artistId: string;
    artistPersonId: string | null;
    closureTeamId: string;
    artistPayeePersonId: string | null;
  },
): boolean {
  if (!identity.active) return false;
  if (identity.nineAdmin) {
    return teamId === null || teamId === subject.closureTeamId;
  }
  // Financeiro da equipe que fechou o Show com escopo do artista
  if (
    teamId === subject.closureTeamId &&
    artistsForAction(identity, teamId, 'finance.read').includes(subject.artistId)
  ) {
    return true;
  }
  // Próprio Artista do Show (estritamente sua própria apresentação fechada!)
  const isArtistPerson =
    Boolean(subject.artistPersonId && subject.artistPersonId === identity.personId) ||
    Boolean(subject.artistPayeePersonId && subject.artistPayeePersonId === identity.personId);
  if (!isArtistPerson) return false;
  return identity.memberships.some(
    m => m.active && m.role === 'ARTIST' && m.artists.some(a => a.artistId === subject.artistId),
  );
}
