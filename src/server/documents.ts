import 'server-only';
import { isCivilDate, todaySaoPaulo } from '@/domain/commercial';
import { artistsForAction, canReadShowCommercial, membershipsAt } from '@/domain/policy';
import { normalizeSearchText } from '@/domain/production';
import type { DocumentKind, Prisma } from '@/generated/prisma/client';
import type { Session } from './access';
import { participant } from './catalog';
import { evaluateDocumentAuthorization } from './commercial';
import { forbidden } from './problems';

type Tx = Prisma.TransactionClient;

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  CONTRACT_DRAFT_PDF: 'Minuta contratual (PDF)',
  CONTRACT_SIGNED: 'Contrato assinado',
  SIGNAL_PROOF: 'Comprovante de sinal',
  PRODUCTION_PROOF: 'Comprovante de despesa',
  ARTIST_STATEMENT_PDF: 'Demonstrativo do Artista (PDF)',
};

const VALID_KINDS = new Set<string>(Object.keys(DOCUMENT_KIND_LABELS));
const COMMERCIAL_KINDS: DocumentKind[] = ['CONTRACT_DRAFT_PDF', 'CONTRACT_SIGNED', 'SIGNAL_PROOF'];
const SCAN_BATCH_SIZE = 500;

export type DocumentLibraryFilters = {
  q?: string;
  kind?: string;
  artistId?: string;
  showId?: string;
  dealId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
};

export type DocumentShowContext = {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
};

export type AuthorizedDocumentRow = {
  id: string;
  kind: DocumentKind;
  kindLabel: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  version: number;
  sha256Short: string;
  createdAt: string;
  uploadedByName: string;
  dealId: string | null;
  showId: string | null;
  showTitle: string | null;
  artistId: string | null;
  artistName: string | null;
  artistIds: string[];
  artistNames: string[];
  showIds: string[];
  shows: DocumentShowContext[];
  isPackage: boolean;
  contextLabel: string;
  contextHref: string | null;
  downloadHref: string;
};

/**
 * Constrói predicado SQL de pré-escopo por recurso (superconjunto estrito do avaliador canônico)
 * para eliminar leitura global com corte fixo (`take: 500`) e eliminar N+1.
 */
function buildSqlAccessPreFilter(session: Session): Prisma.PrivateDocumentWhereInput | null {
  if (!session.identity.active) return null;

  if (session.identity.nineAdmin) {
    if (session.teamId === null) {
      return {
        OR: [
          { deal: { team: participant } },
          { show: { deal: { team: participant } } },
        ],
      };
    }
    const tid = session.teamId;
    return {
      OR: [
        {
          kind: 'ARTIST_STATEMENT_PDF',
          show: { deal: { team: participant } },
          artistStatementClosures: { some: { teamId: tid } },
        },
        {
          kind: 'PRODUCTION_PROOF',
          ownerTeamId: tid,
          show: { deal: { team: participant } },
        },
        {
          kind: { in: COMMERCIAL_KINDS },
          deal: {
            team: participant,
            OR: [{ teamId: tid }, { shows: { some: { artistTeamId: tid } } }],
          },
        },
      ],
    };
  }

  const tid = session.teamId;
  const pid = session.identity.personId;
  const branches: Prisma.PrivateDocumentWhereInput[] = [];

  // 1) ARTIST_STATEMENT_PDF: financeiro na equipe que fechou OU próprio artista em qualquer equipe ativa
  const financeArtists = tid ? artistsForAction(session.identity, tid, 'finance.read') : [];
  const artistRoleArtists = [
    ...new Set(
      session.identity.memberships
        .filter(m => m.active && m.role === 'ARTIST')
        .flatMap(m => m.artists.map(a => a.artistId)),
    ),
  ];
  const statementOr: Prisma.PrivateDocumentWhereInput[] = [];
  if (tid && financeArtists.length > 0) {
    statementOr.push({
      show: { artistId: { in: financeArtists }, deal: { team: participant } },
      artistStatementClosures: { some: { teamId: tid } },
    });
  }
  if (artistRoleArtists.length > 0) {
    statementOr.push({
      show: { artistId: { in: artistRoleArtists }, deal: { team: participant } },
      OR: [
        { show: { artist: { personId: pid } } },
        { artistStatementClosures: { some: { artistPayeePersonId: pid } } },
      ],
    });
  }
  if (statementOr.length > 0) {
    branches.push({
      kind: 'ARTIST_STATEMENT_PDF',
      OR: statementOr,
    });
  }

  // 2) PRODUCTION_PROOF: apenas papéis operacionais (não-ARTIST) da mesma equipe proprietária
  if (tid) {
    const teamLinks = membershipsAt(session.identity, tid);
    const nonArtistTeamArtists = [
      ...new Set(
        teamLinks
          .filter(m => m.role !== 'ARTIST')
          .flatMap(m => m.artists.map(a => a.artistId)),
      ),
    ];
    if (nonArtistTeamArtists.length > 0) {
      branches.push({
        kind: 'PRODUCTION_PROOF',
        ownerTeamId: tid,
        show: {
          artistId: { in: nonArtistTeamArtists },
          deal: { team: participant },
        },
      });
    }

    // 3) Documentos comerciais do acordo: SELLER ou MANAGER na equipe com escopo artístico
    const commercialArtists = [
      ...new Set(
        teamLinks
          .filter(m => m.role === 'SELLER' || m.role === 'MANAGER')
          .flatMap(m => m.artists.map(a => a.artistId)),
      ),
    ];
    if (commercialArtists.length > 0) {
      branches.push({
        kind: { in: COMMERCIAL_KINDS },
        deal: {
          team: participant,
          OR: [{ teamId: tid }, { shows: { some: { artistTeamId: tid } } }],
          shows: { some: { artistId: { in: commercialArtists } } },
        },
      });
    }
  }

  if (branches.length === 0) return null;
  return branches.length === 1 ? branches[0] : { OR: branches };
}

function buildMultiShowContextLabel(
  kind: DocumentKind,
  shows: readonly DocumentShowContext[],
): string {
  if (shows.length === 0) return DOCUMENT_KIND_LABELS[kind];
  if (shows.length === 1) return `${shows[0].artistName} · ${shows[0].title}`;

  const uniqueArtists = [...new Set(shows.map(s => s.artistName))];
  const uniqueTitles = [...new Set(shows.map(s => s.title).filter(Boolean))];
  const artistsSummary =
    uniqueArtists.length <= 3
      ? uniqueArtists.join(', ')
      : `${uniqueArtists.slice(0, 3).join(', ')} (+${uniqueArtists.length - 3})`;
  const titleSummary =
    uniqueTitles.length === 1
      ? uniqueTitles[0]
      : `${uniqueTitles[0]} (+${uniqueTitles.length - 1})`;
  return `${artistsSummary} · ${titleSummary} (Pacote · ${shows.length} apresentações)`;
}

function addDaysUtc(isoCivilDate: string, deltaDays: number): Date {
  const [y, m, d] = isoCivilDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays, 0, 0, 0, 0));
}

/**
 * V97.1 R11 + V98 R03 (LA05): biblioteca transversal completa, contextual e escalável de documentos privados.
 * - Pré-filtra por recurso/escopo diretamente no SQL (sem `take: 500` pré-ACL e sem N+1).
 * - Avalia autorização com exatamente o mesmo predicado canônico (`evaluateDocumentAuthorization`) do download direto.
 * - Preserva contexto completo de pacotes multiapresentação (inclusive >3 shows) sem vazar dados fora da alçada ou `storageKey`.
 */
export async function listAuthorizedDocuments(
  tx: Tx,
  session: Session,
  filters: DocumentLibraryFilters = {},
) {
  if (!session.identity.active) throw forbidden();

  const pageSize = Math.max(1, Math.min(50, Math.floor(Number(filters.limit)) || 50));
  const accessWhere = buildSqlAccessPreFilter(session);
  if (!accessWhere) {
    return {
      items: [] as AuthorizedDocumentRow[],
      totalCount: 0,
      page: 1,
      totalPages: 1,
      filterOptions: { artists: [] as Array<{ id: string; name: string }> },
      queryStats: { dbQueries: 0, candidatesScanned: 0 },
    };
  }

  const kindFilter = filters.kind && VALID_KINDS.has(filters.kind) ? (filters.kind as DocumentKind) : null;
  const fromIso = filters.from && isCivilDate(filters.from) ? filters.from : null;
  const toIso = filters.to && isCivilDate(filters.to) ? filters.to : null;
  const needle = normalizeSearchText(filters.q);

  const andClauses: Prisma.PrivateDocumentWhereInput[] = [accessWhere];
  if (kindFilter) andClauses.push({ kind: kindFilter });
  if (filters.dealId) andClauses.push({ dealId: filters.dealId });
  if (filters.showId) {
    andClauses.push({
      OR: [{ showId: filters.showId }, { deal: { shows: { some: { id: filters.showId } } } }],
    });
  }
  if (fromIso) {
    // Margem segura de -1 dia UTC para cobrir fuso America/Sao_Paulo (-03:00); refinamento civil exato aplicado em seguida
    andClauses.push({ uploadedAt: { gte: addDaysUtc(fromIso, -1) } });
  }
  if (toIso) {
    andClauses.push({ uploadedAt: { lt: addDaysUtc(toIso, 2) } });
  }

  const baseWhere: Prisma.PrivateDocumentWhereInput =
    andClauses.length === 1 ? andClauses[0] : { AND: andClauses };

  const today = todaySaoPaulo();
  const isOnlyArtist =
    !session.identity.nineAdmin &&
    session.roles.length > 0 &&
    session.roles.every(r => r === 'ARTIST');

  const authorizedRows: AuthorizedDocumentRow[] = [];
  const artistMap = new Map<string, string>();
  let dbQueries = 0;
  let candidatesScanned = 0;
  let cursor: { uploadedAt: Date; id: string } | null = null;

  for (;;) {
    const batchWhere: Prisma.PrivateDocumentWhereInput = cursor
      ? {
          AND: [
            baseWhere,
            {
              OR: [
                { uploadedAt: { lt: cursor.uploadedAt } },
                { uploadedAt: cursor.uploadedAt, id: { lt: cursor.id } },
              ],
            },
          ],
        }
      : baseWhere;

    dbQueries += 1;
    const batch = await tx.privateDocument.findMany({
      where: batchWhere,
      orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
      take: SCAN_BATCH_SIZE,
      select: {
        id: true,
        kind: true,
        ownerTeamId: true,
        uploadedByPersonId: true,
        originalName: true,
        mimeType: true,
        byteSize: true,
        version: true,
        sha256: true,
        uploadedAt: true,
        dealId: true,
        showId: true,
        uploadedByPerson: { select: { name: true } },
        artistStatementClosures: {
          select: { teamId: true, artistPayeePersonId: true },
        },
        show: {
          select: {
            id: true,
            title: true,
            artistId: true,
            artistTeamId: true,
            confirmedEvidenceId: true,
            phase: true,
            commercialDate: true,
            productionMode: true,
            productionTeamId: true,
            productionResponsiblePersonId: true,
            financeMode: true,
            financeTeamId: true,
            artist: { select: { id: true, name: true, personId: true } },
            deal: {
              select: {
                teamId: true,
                team: { select: { organization: { select: { participates: true } } } },
              },
            },
          },
        },
        deal: {
          select: {
            id: true,
            teamId: true,
            commercialOrigin: true,
            ownerPersonId: true,
            createdByPersonId: true,
            team: { select: { organization: { select: { participates: true } } } },
            // Carrega TODAS as apresentações do acordo (sem take: 3) para contexto e filtros multiartista
            shows: {
              orderBy: [{ commercialDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                title: true,
                artistId: true,
                artistTeamId: true,
                artist: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    candidatesScanned += batch.length;
    if (batch.length === 0) break;

    for (const doc of batch) {
      if (!evaluateDocumentAuthorization(session, doc, today)) continue;

      let contextShows: DocumentShowContext[] = [];
      if (doc.show) {
        contextShows = [
          {
            id: doc.show.id,
            title: doc.show.title,
            artistId: doc.show.artistId,
            artistName: doc.show.artist.name,
          },
        ];
      } else if (doc.deal) {
        const authDeal = {
          teamId: doc.deal.teamId,
          ownerPersonId: doc.deal.ownerPersonId,
        };
        contextShows = doc.deal.shows
          .filter(s => canReadShowCommercial(session.identity, session.teamId, authDeal, s))
          .map(s => ({
            id: s.id,
            title: s.title,
            artistId: s.artistId,
            artistName: s.artist.name,
          }));
      }

      for (const s of contextShows) {
        artistMap.set(s.artistId, s.artistName);
      }

      const primaryShow = contextShows[0] ?? null;
      const artistIds = [...new Set(contextShows.map(s => s.artistId))];
      const artistNames = [...new Set(contextShows.map(s => s.artistName))];
      const showIds = contextShows.map(s => s.id);

      let contextHref: string | null = null;
      if (!isOnlyArtist) {
        if (doc.kind === 'CONTRACT_DRAFT_PDF' && doc.dealId) contextHref = `/comercial/${doc.dealId}/contrato`;
        else if ((doc.kind === 'CONTRACT_SIGNED' || doc.kind === 'SIGNAL_PROOF') && doc.dealId) contextHref = `/comercial/${doc.dealId}`;
        else if (doc.kind === 'PRODUCTION_PROOF' && doc.showId) contextHref = `/producao/${doc.showId}`;
        else if (doc.kind === 'ARTIST_STATEMENT_PDF' && doc.showId) contextHref = `/financeiro/${doc.showId}`;
      }

      authorizedRows.push({
        id: doc.id,
        kind: doc.kind,
        kindLabel: DOCUMENT_KIND_LABELS[doc.kind],
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        byteSize: doc.byteSize,
        version: doc.version,
        sha256Short: doc.sha256.slice(0, 12),
        createdAt: doc.uploadedAt.toISOString(),
        uploadedByName: isOnlyArtist ? 'Nine Shows' : doc.uploadedByPerson.name,
        dealId: isOnlyArtist ? null : doc.dealId,
        showId: doc.showId ?? primaryShow?.id ?? null,
        showTitle: primaryShow?.title ?? null,
        artistId: primaryShow?.artistId ?? null,
        artistName: primaryShow?.artistName ?? null,
        artistIds,
        artistNames,
        showIds,
        shows: contextShows,
        isPackage: !doc.showId && contextShows.length > 1,
        contextLabel: buildMultiShowContextLabel(doc.kind, contextShows),
        contextHref,
        downloadHref: `/api/foundation/documents/${doc.id}`,
      });
    }

    if (batch.length < SCAN_BATCH_SIZE) break;
    const last = batch[batch.length - 1];
    cursor = { uploadedAt: last.uploadedAt, id: last.id };
  }

  const filtered = authorizedRows.filter(row => {
    if (filters.artistId && !row.artistIds.includes(filters.artistId)) return false;
    if (filters.showId && !row.showIds.includes(filters.showId)) return false;
    if (filters.dealId && row.dealId !== filters.dealId) return false;
    if (fromIso || toIso) {
      const civilDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(row.createdAt));
      if (fromIso && civilDate < fromIso) return false;
      if (toIso && civilDate > toIso) return false;
    }
    if (needle) {
      const hay = normalizeSearchText(
        [
          row.originalName,
          row.kindLabel,
          row.contextLabel,
          row.uploadedByName,
          ...row.artistNames,
          ...row.shows.map(s => s.title),
        ].join(' '),
      );
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const page = Math.max(1, Math.min(totalPages, Math.floor(Number(filters.page)) || 1));
  const items = filtered.slice((page - 1) * pageSize, page * pageSize);

  return {
    items,
    totalCount,
    page,
    totalPages,
    filterOptions: {
      artists: [...artistMap.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    },
    queryStats: {
      dbQueries,
      candidatesScanned,
    },
  };
}
