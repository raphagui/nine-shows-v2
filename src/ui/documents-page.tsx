import Link from 'next/link';
import type { Prisma } from '@/generated/prisma/client';
import type { Session } from '@/server/access';
import { listAuthorizedDocuments, type DocumentLibraryFilters } from '@/server/documents';
import { DocumentsFilterBar } from './documents-filter-bar';
import { formatFileSize, formatTimestampBr } from './format';
import { Empty, Heading } from './shared';

export async function DocumentsPage({
  tx,
  session,
  filters,
}: {
  tx: Prisma.TransactionClient;
  session: Session;
  filters: DocumentLibraryFilters;
}) {
  const data = await listAuthorizedDocuments(tx, session, filters);

  function pageHref(targetPage: number) {
    const sp = new URLSearchParams();
    if (filters.q) sp.set('q', filters.q);
    if (filters.kind) sp.set('kind', filters.kind);
    if (filters.artistId) sp.set('artistId', filters.artistId);
    if (filters.from) sp.set('from', filters.from);
    if (filters.to) sp.set('to', filters.to);
    if (targetPage > 1) sp.set('pagina', String(targetPage));
    const qs = sp.toString();
    return qs ? `/documentos?${qs}` : '/documentos';
  }

  return (
    <div className="stack">
      <Heading
        title="Biblioteca de documentos"
        detail="Todos os PDFs e comprovantes privados já autorizados para o seu perfil, em um só lugar."
        category="Documentos"
      />

      <DocumentsFilterBar
        initial={{
          q: filters.q ?? '',
          kind: filters.kind ?? '',
          artistId: filters.artistId ?? '',
          from: filters.from ?? '',
          to: filters.to ?? '',
        }}
        artists={data.filterOptions.artists}
      />

      <section className="panel inset stack" aria-label="Documentos disponíveis">
        <div className="section-head">
          <h2>Documentos autorizados ({data.totalCount})</h2>
          {data.totalPages > 1 && (
            <small className="muted">Página {data.page} de {data.totalPages}</small>
          )}
        </div>

        {data.items.length === 0 ? (
          <Empty>Nenhum documento autorizado encontrado para os filtros informados.</Empty>
        ) : (
          <div className="stack">
            {data.items.map(doc => (
              <div key={doc.id} className="sub-card fin-line-row">
                <div>
                  <div className="actions" style={{ marginBottom: 4 }}>
                    <span className="pill">{doc.kindLabel}</span>
                    {doc.version > 1 && <span className="pill">v{doc.version}</span>}
                    {doc.isPackage && <span className="pill partial">Pacote · {doc.shows.length} apresentações</span>}
                    <strong>{doc.originalName}</strong>
                  </div>
                  <small className="muted">
                    {doc.contextLabel} · {formatFileSize(doc.byteSize)} · {formatTimestampBr(doc.createdAt)} ·{' '}
                    por {doc.uploadedByName} · SHA-256: <code>{doc.sha256Short}…</code>
                  </small>
                </div>
                <div className="actions">
                  {doc.contextHref && (
                    <Link href={doc.contextHref} prefetch={false} className="button small quiet">
                      Abrir origem ›
                    </Link>
                  )}
                  <a href={doc.downloadHref} className="button small">
                    Baixar arquivo
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        {data.totalPages > 1 && (
          <nav className="actions" aria-label="Paginação de documentos">
            {data.page > 1 && (
              <Link href={pageHref(data.page - 1)} prefetch={false} className="button small quiet">
                ‹ Página anterior
              </Link>
            )}
            {data.page < data.totalPages && (
              <Link href={pageHref(data.page + 1)} prefetch={false} className="button small quiet">
                Próxima página ›
              </Link>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
