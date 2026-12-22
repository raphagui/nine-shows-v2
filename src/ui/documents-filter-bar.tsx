'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { DatePickerInput } from './date-picker';

const KIND_OPTIONS = [
  { value: '', label: 'Todos os tipos' },
  { value: 'CONTRACT_DRAFT_PDF', label: 'Minuta contratual (PDF)' },
  { value: 'CONTRACT_SIGNED', label: 'Contrato assinado' },
  { value: 'SIGNAL_PROOF', label: 'Comprovante de sinal' },
  { value: 'PRODUCTION_PROOF', label: 'Comprovante de despesa' },
  { value: 'ARTIST_STATEMENT_PDF', label: 'Demonstrativo do Artista (PDF)' },
] as const;

export function DocumentsFilterBar({
  initial,
  artists,
}: {
  initial: { q: string; kind: string; artistId: string; from: string; to: string };
  artists: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initial.q);
  const [kind, setKind] = useState(initial.kind);
  const [artistId, setArtistId] = useState(initial.artistId);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);

  function submit(e: FormEvent) {
    e.preventDefault();
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    if (kind) sp.set('kind', kind);
    if (artistId) sp.set('artistId', artistId);
    if (from) sp.set('from', from);
    if (to) sp.set('to', to);
    const qs = sp.toString();
    router.push(qs ? `/documentos?${qs}` : '/documentos');
  }

  function clear() {
    setQ('');
    setKind('');
    setArtistId('');
    setFrom('');
    setTo('');
    router.push('/documentos');
  }

  const hasFilters = Boolean(q || kind || artistId || from || to);

  return (
    <form className="panel inset stack" onSubmit={submit} aria-label="Filtrar documentos">
      <div className="fields grid">
        <label>
          Buscar arquivo, show ou artista
          <input
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Nome do arquivo, show ou responsável"
            maxLength={160}
          />
        </label>
        <label>
          Tipo de documento
          <select value={kind} onChange={e => setKind(e.target.value)}>
            {KIND_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        {artists.length > 0 && (
          <label>
            Artista
            <select value={artistId} onChange={e => setArtistId(e.target.value)}>
              <option value="">Todos os artistas autorizados</option>
              {artists.map(a => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </label>
        )}
        <DatePickerInput label="De (data)" value={from} onChange={setFrom} />
        <DatePickerInput label="Até (data)" value={to} onChange={setTo} />
      </div>
      <div className="actions">
        <button type="submit" className="button small primary">Aplicar filtros</button>
        {hasFilters && (
          <button type="button" className="button small quiet" onClick={clear}>Limpar filtros</button>
        )}
      </div>
    </form>
  );
}
