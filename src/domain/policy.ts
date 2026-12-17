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
} as const satisfies Record<string, readonly Role[]>;

export type Area = keyof typeof actions;

// R03 · Política papel + artista + ação (D03): cada ação comercial/agenda avalia
// exclusivamente os vínculos cujo papel autoriza aquela ação específica.
export const commercialActions = {
  'agenda.read': ['MANAGER', 'SELLER', 'PRODUCER', 'FINANCE', 'ARTIST'],
  'commercial.read': ['SELLER', 'MANAGER'],
  'commercial.sell': ['SELLER'],
  'commercial.edit': ['SELLER', 'MANAGER'],
  'unavailability.manage': ['ARTIST'],
  'artist.commercial.edit': ['MANAGER'],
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
  shows: ReadonlyArray<{ id: string; artistId: string; artistTeamId: string }>;
};

export type ShowAuthSubject = {
  id: string;
  artistId: string;
  artistTeamId: string;
};

export function canReadShowCommercial(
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
