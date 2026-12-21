'use client';

import { useState } from 'react';
import { roles, roleLabels, type Role } from '@/domain/policy';
import { ActionForm } from './action-form';
import { TextField } from './shared';

type Member = { teamId: string; role: Role; active: boolean; revision: number; artists: { artistId: string }[] };
type Option = { teamId: string; id: string; name: string; self: boolean };
export function MembershipForm({ teams, initialTeam, initialRole, memberships, options, personId, context, link, accountActive }: {
  teams: { id: string; name: string }[]; initialTeam: string; initialRole: Role;
  memberships: Member[]; options: Option[]; personId: string; context: string | null; link: string;
  accountActive?: boolean | null;
}) {
  const [teamId, chooseTeam] = useState(initialTeam);
  const [role, chooseRole] = useState(initialRole);
  const membership = memberships.find(item => item.teamId === teamId && item.role === role);
  const available = options.filter(item => item.teamId === teamId && (role !== 'ARTIST' || item.self));
  const [activeVal, setActiveVal] = useState<string>(String(membership?.active ?? true));
  const [selectedArtistIds, setSelectedArtistIds] = useState<string[]>(() =>
    membership ? membership.artists.map(s => s.artistId) : [],
  );

  function syncDraftFor(nextTeamId: string, nextRole: Role) {
    const current = memberships.find(item => item.teamId === nextTeamId && item.role === nextRole);
    setActiveVal(String(current?.active ?? true));
    setSelectedArtistIds(current ? current.artists.map(s => s.artistId) : []);
  }

  const canChange = () => !document.querySelector('#vinculo [data-draft="true"]') ||
    window.confirm('Descartar as alterações deste vínculo?');

  function toggleArtist(id: string) {
    setSelectedArtistIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  }

  const missingArtistsOnActiveRole = activeVal === 'true' && selectedArtistIds.length === 0;

  return <div id="vinculo" className="stack separated">
    <h3>{membership ? 'Ajustar vínculo' : 'Novo vínculo'}</h3>
    {accountActive === false && (
      <p className="notice warn" role="status">
        <strong>Conta desativada:</strong> você pode preparar ou revisar vínculos agora, mas esta pessoa não consegue entrar no sistema enquanto a conta permanecer inativa.
      </p>
    )}
    <div className="fields grid">
      <label>Equipe<select aria-label="Equipe" value={teamId} onChange={event => {
        if (canChange()) {
          const nextTeam = event.target.value;
          chooseTeam(nextTeam);
          syncDraftFor(nextTeam, role);
        }
      }}>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
      <label>Função<select aria-label="Função" value={role} onChange={event => {
        if (canChange()) {
          const nextRole = event.target.value as Role;
          chooseRole(nextRole);
          syncDraftFor(teamId, nextRole);
        }
      }}>{roles.map(item => <option key={item} value={item}>{roleLabels[item]}</option>)}</select></label>
    </div>
    <ActionForm key={teamId + role} action="membership.set" fixed={{ personId, teamId, role, context, expectedRevision: membership?.revision ?? null }}
      next={link + '?equipe=' + teamId + '&funcao=' + role} label="Salvar vínculo" success="vinculo">
      <label>Situação<select aria-label="Situação" name="active" value={activeVal} onChange={e => setActiveVal(e.target.value)}><option value="true">Ativo</option><option value="false">Inativo</option></select></label>
      <div className="checks" role="group" aria-label="Artistas vinculados">
        <div className="section-head" style={{ padding: 0 }}>
          <strong>Artistas vinculados ({selectedArtistIds.length} de {available.length})</strong>
          {available.length > 0 && (
            <div className="actions">
              <button
                type="button"
                className="button quiet small"
                onClick={() => setSelectedArtistIds(available.map(a => a.id))}
              >
                Selecionar todos
              </button>
              {selectedArtistIds.length > 0 && (
                <button
                  type="button"
                  className="button quiet small"
                  onClick={() => setSelectedArtistIds([])}
                >
                  Limpar
                </button>
              )}
            </div>
          )}
        </div>
        {available.map(item => (
          <label key={item.id}>
            <input
              type="checkbox"
              name="artistIds"
              value={item.id}
              checked={selectedArtistIds.includes(item.id)}
              onChange={() => toggleArtist(item.id)}
            />{' '}
            {item.name}
          </label>
        ))}
        {!available.length && <p className="muted">Nenhum artista disponível nesta equipe para esta função.</p>}
        {missingArtistsOnActiveRole && available.length > 0 && (
          <p className="notice warn" role="status">
            <strong>Escopo de artistas vazio:</strong> sem selecionar ao menos um artista, a função <em>{roleLabels[role]}</em> ficará ativa mas sem acesso a shows ou dados operacionais.
          </p>
        )}
      </div>
      {membership && <TextField name="reason" label="Motivo de alteração do acesso (opcional)" limit={240} />}
    </ActionForm>
  </div>;
}
