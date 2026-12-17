export const roles = ['MANAGER', 'SELLER', 'PRODUCER', 'FINANCE', 'ARTIST'] as const;
export type Role = typeof roles[number];
export const roleLabels: Record<Role, string> = {
  MANAGER: 'Gestão', SELLER: 'Comercial', PRODUCER: 'Produção', FINANCE: 'Financeiro', ARTIST: 'Artista',
};

type Membership = {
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
} as const satisfies Record<string, readonly Role[]>;

export type Area = keyof typeof actions;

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

export function contextAllowed(identity: Identity, participantTeamIds: readonly string[], teamId: string | null) {
  if (!identity.active) return false;
  if (teamId === null) return identity.nineAdmin;
  return participantTeamIds.includes(teamId) && (identity.nineAdmin || membershipsAt(identity, teamId).length > 0);
}
