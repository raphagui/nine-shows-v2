import 'server-only';
import { isCivilDate } from '@/domain/commercial';
import { normalizeSearchText } from '@/domain/production';
import type { DocumentKind, Prisma } from '@/generated/prisma/client';
import type { Session } from './access';
import { authorizeDocumentDownload } from './commercial';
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
  contextLabel: string;
  contextHref: string | null;
  downloadHref: string;
};

/**
 * V97.1 R11 (LA05): biblioteca transversal de documentos privados.
 * Reutiliza exclusivamente `authorizeDocumentDownload` ANTES de filtrar, contar ou paginar.
 * Nunca expõe `storageKey` nem metadados de terceiros fora do escopo autorizado.
 */
export async function listAuthorizedDocuments(
  tx: Tx,
  session: Session,
  filters: DocumentLibraryFilters = {},
) {
  if (!session.identity.active) throw forbidden();

  const rawDocs = await tx.privateDocument.findMany({
    orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
    take: 500,
    select: {
      id: true,
      kind: true,
      originalName: true,
      mimeType: true,
      byteSize: true,
      version: true,
      sha256: true,
      uploadedAt: true,
      dealId: true,
      showId: true,
      uploadedByPerson: { select: { name: true } },
      show: {
        select: {
          id: true,
          title: true,
          artistId: true,
          artist: { select: { id: true, name: true } },
        },
      },
      deal: {
        select: {
          id: true,
          shows: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: 3,
            select: { id: true, title: true, artistId: true, artist: { select: { id: true, name: true } } },
          },
        },
      },
    },
  });

  // Autorização canônica individual ANTES de qualquer filtro, contagem ou paginação!
  const authorizedRows: AuthorizedDocumentRow[] = [];
  const artistMap = new Map<string, string>();
  const isOnlyArtist =
    !session.identity.nineAdmin &&
    session.roles.length > 0 &&
    session.roles.every(r => r === 'ARTIST');

  for (const doc of rawDocs) {
    const allowed = await authorizeDocumentDownload(tx, session, doc.id);
    if (!allowed) continue;

    const primaryShow = doc.show ?? doc.deal?.shows[0] ?? null;
    const artistId = primaryShow?.artistId ?? null;
    const artistName = primaryShow?.artist.name ?? null;
    if (artistId && artistName) artistMap.set(artistId, artistName);

    let contextHref: string | null = null;
    if (!isOnlyArtist) {
      if (doc.kind === 'CONTRACT_DRAFT_PDF' && doc.dealId) contextHref = `/comercial/${doc.dealId}/contrato`;
      else if ((doc.kind === 'CONTRACT_SIGNED' || doc.kind === 'SIGNAL_PROOF') && doc.dealId) contextHref = `/comercial/${doc.dealId}`;
      else if (doc.kind === 'PRODUCTION_PROOF' && doc.showId) contextHref = `/producao/${doc.showId}`;
      else if (doc.kind === 'ARTIST_STATEMENT_PDF' && doc.showId) contextHref = `/financeiro/${doc.showId}`;
    }

    const contextLabel = primaryShow
      ? `${primaryShow.artist.name} · ${primaryShow.title}`
      : DOCUMENT_KIND_LABELS[doc.kind];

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
      artistId,
      artistName,
      contextLabel,
      contextHref,
      downloadHref: `/api/foundation/documents/${doc.id}`,
    });
  }

  const kindFilter = filters.kind && VALID_KINDS.has(filters.kind) ? (filters.kind as DocumentKind) : null;
  const fromIso = filters.from && isCivilDate(filters.from) ? filters.from : null;
  const toIso = filters.to && isCivilDate(filters.to) ? filters.to : null;
  const needle = normalizeSearchText(filters.q);

  const filtered = authorizedRows.filter(row => {
    if (kindFilter && row.kind !== kindFilter) return false;
    if (filters.artistId && row.artistId !== filters.artistId) return false;
    if (filters.showId && row.showId !== filters.showId) return false;
    if (filters.dealId && row.dealId !== filters.dealId) return false;
    if (fromIso || toIso) {
      const civilDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(row.createdAt));
      if (fromIso && civilDate < fromIso) return false;
      if (toIso && civilDate > toIso) return false;
    }
    if (needle) {
      const hay = normalizeSearchText([row.originalName, row.kindLabel, row.contextLabel, row.uploadedByName].join(' '));
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const pageSize = Math.max(1, Math.min(50, Math.floor(Number(filters.limit)) || 50));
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
  };
}
