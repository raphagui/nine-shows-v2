'use client';

import { useState, type ReactNode } from 'react';
import { formatMoney } from './format';

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function Archive({ rows, children }: {
  rows: { label: string; due?: string; paid?: string }[];
  children: ReactNode[];
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const search = normalize(query.trim());
  const matches = rows.flatMap((r,i) => normalize(r.label).includes(search) ? [i] : []);
  const last = Math.max(0, Math.ceil(matches.length / 25) - 1);
  const index = Math.min(page, last);
  const sum = (key: 'paid' | 'due') => formatMoney(matches.reduce((n,i) => n + BigInt(rows[i][key] ?? 0), 0n).toString());
  return <>
    {rows.length > 25 && <label>Buscar por Show, artista ou data
      <input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} />
    </label>}
    {rows.length > 25 && <div className="section-head">
      <span role="status">{matches.length} registros{rows[0].due !== undefined && <> · Devido {sum('due')} · Pago {sum('paid')}</>}</span>
      {last > 0 && <>
        <button className="button quiet small" disabled={!index} onClick={() => setPage(index - 1)}>Anterior</button>
        <span>Página {index + 1} de {last + 1}</span>
        <button className="button quiet small" disabled={index >= last} onClick={() => setPage(index + 1)}>Próxima</button>
      </>}
    </div>}
    {matches.slice(index * 25, index * 25 + 25).map(i => children[i])}
  </>;
}
