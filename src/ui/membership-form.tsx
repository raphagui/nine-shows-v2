'use client';

import { useState } from 'react';
import { roles, roleLabels, type Role } from '@/domain/policy';
import { ActionForm } from './action-form';
import { TextField } from './shared';

type Member = { teamId: string; role: Role; active: boolean; revision: number; artists: { artistId: string }[] };
type Option = { teamId: string; id: string; name: string; self: boolean };
export function MembershipForm({ teams, initialTeam, initialRole, memberships, options, personId, context, link }: {
  teams: { id: string; name: string }[]; initialTeam: string; initialRole: Role;
  memberships: Member[]; options: Option[]; personId: string; context: string | null; link: string;
}) {
  const [teamId, chooseTeam] = useState(initialTeam);
  const [role, chooseRole] = useState(initialRole);
  const membership = memberships.find(item => item.teamId === teamId && item.role === role);
  const available = options.filter(item => item.teamId === teamId && (role !== 'ARTIST' || item.self));
  const canChange = () => !document.querySelector('#vinculo [data-draft="true"]') ||
    window.confirm('Descartar as alterações deste vínculo?');
  return <div id="vinculo" className="stack separated">
    <h3>{membership ? 'Ajustar vínculo' : 'Novo vínculo'}</h3>
    <div className="fields grid">
      <label>Equipe<select aria-label="Equipe" value={teamId} onChange={event => {
        if (canChange()) chooseTeam(event.target.value);
      }}>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
      <label>Função<select aria-label="Função" value={role} onChange={event => {
        if (canChange()) chooseRole(event.target.value as Role);
      }}>{roles.map(item => <option key={item} value={item}>{roleLabels[item]}</option>)}</select></label>
    </div>
    <ActionForm key={teamId + role} action="membership.set" fixed={{ personId, teamId, role, context, expectedRevision: membership?.revision ?? null }}
      next={link + '?equipe=' + teamId + '&funcao=' + role} label="Salvar vínculo" success="vinculo">
      <label>Situação<select aria-label="Situação" name="active" defaultValue={String(membership?.active ?? true)}><option value="true">Ativo</option><option value="false">Inativo</option></select></label>
      <div className="checks" role="group" aria-label="Artistas vinculados">
        <strong>Artistas vinculados</strong>
        {available.map(item => <label key={item.id}><input type="checkbox" name="artistIds" value={item.id} defaultChecked={membership?.artists.some(scope => scope.artistId === item.id)} /> {item.name}</label>)}
        {!available.length && <p className="muted">Nenhum artista disponível para esta função.</p>}
      </div>
      {membership && <TextField name="reason" label="Motivo de alteração do acesso (opcional)" limit={240} />}
    </ActionForm>
  </div>;
}
