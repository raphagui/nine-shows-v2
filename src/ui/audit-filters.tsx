'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DatePickerInput } from './date-picker';

export function AuditFilterBar({
  actors,
  teams,
  showTeamFilter,
  initial,
}: {
  actors: Array<{ id: string; name: string }>;
  teams: Array<{ id: string; name: string }>;
  showTeamFilter: boolean;
  initial: {
    q: string;
    actorId: string;
    entity: string;
    teamId: string;
    from: string;
    to: string;
  };
}) {
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const hasAny = Boolean(initial.q || initial.actorId || initial.entity || initial.teamId || initial.from || initial.to);

  return (
    <form method="get" action="/historico" className="panel inset stack" aria-label="Filtros do histórico de alterações">
      <div className="fields grid">
        <label>
          Buscar no histórico
          <input
            type="search"
            name="q"
            defaultValue={initial.q}
            maxLength={160}
            placeholder="Pessoa, ação, cadastro ou motivo"
          />
        </label>
        <label>
          Autor
          <select name="actorId" defaultValue={initial.actorId}>
            <option value="">Todos os autores</option>
            {actors.map(a => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </label>
        <label>
          Tipo de registro
          <select name="entity" defaultValue={initial.entity}>
            <option value="">Todos os tipos</option>
            <option value="person">Pessoa</option>
            <option value="account">Conta e sessão</option>
            <option value="membership">Vínculo de acesso</option>
            <option value="organization">Organização</option>
            <option value="team">Equipe</option>
            <option value="artist">Artista</option>
            <option value="client">Cliente</option>
            <option value="venue">Local</option>
            <option value="deal">Negociação</option>
            <option value="show">Apresentação</option>
            <option value="production-entry">Produção</option>
            <option value="contract">Contrato</option>
            <option value="document">Documento</option>
            <option value="feedback">Relato</option>
            <option value="announcement">Comunicado</option>
          </select>
        </label>
        {showTeamFilter && (
          <label>
            Equipe
            <select name="teamId" defaultValue={initial.teamId}>
              <option value="">Todas as equipes</option>
              {teams.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
        )}
        <DatePickerInput label="De" name="from" value={from} onChange={setFrom} />
        <DatePickerInput label="Até" name="to" value={to} onChange={setTo} />
      </div>
      <div className="actions">
        <button type="submit" className="button primary small">Filtrar histórico</button>
        {hasAny && (
          <Link href="/historico" prefetch={false} className="button small quiet">
            Limpar filtros
          </Link>
        )}
      </div>
    </form>
  );
}
