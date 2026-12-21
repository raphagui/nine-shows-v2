'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { getArtistResponsibilitySettings } from '@/server/responsibilities';
import { responsibilityModeForTeam, type ResponsibilityChoice } from '@/domain/responsibilities';
import { postCommand } from './format';

type Settings = NonNullable<Awaited<ReturnType<typeof getArtistResponsibilitySettings>>>;
type Area = 'production' | 'finance';
type Choice = ResponsibilityChoice & { key: string; label: string };

function options(settings: Settings, area: Area): Choice[] {
  return [
    { key: 'UNASSIGNED', mode: 'UNASSIGNED', teamId: null, producerPersonId: null, label: 'A definir' },
    { key: 'NONE', mode: 'NONE', teamId: null, producerPersonId: null, label: 'Não se aplica' },
    ...settings.teams.flatMap(team => {
      const mode = responsibilityModeForTeam(team);
      const label = team.name + (mode === 'EXTERNAL' ? ' · externa' : '');
      const base: Choice = { key: 'team:' + team.id, mode, teamId: team.id, producerPersonId: null, label: area === 'production' ? label + ' · sem produtor específico' : label };
      return area === 'finance' ? [base] : [
        ...settings.producers.filter(p => p.teamId === team.id).map(p => ({ key: 'producer:' + p.teamId + ':' + p.personId, mode, teamId: team.id, producerPersonId: p.personId, label: p.name + ' · ' + label })),
        base,
      ];
    }),
  ];
}

function choiceMatches(a: ResponsibilityChoice, b: ResponsibilityChoice) {
  return a.mode === b.mode && a.teamId === b.teamId && (a.producerPersonId ?? null) === (b.producerPersonId ?? null);
}

export function ArtistResponsibilitiesPanel({ artistId, context, settings }: { artistId: string; context: string | null; settings: Settings }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Area | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  function start(area: Area) {
    const current = settings[area];
    if (!current) return;
    setSelected(options(settings, area).find(o => choiceMatches(o, current))?.key ?? '');
    setError('');
    setNotice('');
    setEdit(area);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!edit) return;
    const item = options(settings, edit).find(o => o.key === selected);
    if (!item) { setError('Selecione a responsabilidade.'); return; }
    setBusy(true);
    setError('');
    try {
      await postCommand({
        action: 'artist.responsibilities.update', context, id: artistId, revision: settings.revision,
        ...(edit === 'production' ? { production: { mode: item.mode, teamId: item.teamId, producerPersonId: item.producerPersonId ?? null } } : { finance: { mode: item.mode, teamId: item.teamId } }),
      });
      setEdit(null);
      setNotice('Padrão atualizado para novas apresentações.');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar o padrão.');
    } finally { setBusy(false); }
  }

  return <section className="panel inset stack artist-card-panel" aria-label="Responsabilidades dos novos shows">
    <div className="section-head"><div><h2>Responsabilidades dos novos shows</h2><p className="muted"><small>Defina uma vez por artista. Novas apresentações herdam estas responsabilidades sem alterar shows existentes.</small></p></div></div>
    {notice && <p className="notice success" role="status">{notice}</p>}
    {(['production', 'finance'] as const).map(area => {
      const title = area === 'production' ? 'Produção' : 'Financeiro';
      const current = settings[area];
      const choices = options(settings, area);
      const active = current && choices.find(o => choiceMatches(o, current));
      return <div className="artist-resp-row stack" key={area}>
        <div className="setting-row">
          <div>
            <strong>{title}</strong>
            <small className="muted">{current ? active?.label ?? 'Padrão precisa ser atualizado' : 'Responsabilidade de outra equipe'}</small>
          </div>
          {current && edit !== area && <button type="button" className="button quiet small" disabled={busy || edit !== null} onClick={() => start(area)}>Alterar {title.toLowerCase()}</button>}
        </div>
        {edit === area && <form className="form-body" onSubmit={save}>
          <label>{area === 'production' ? 'Produtor ou equipe responsável' : 'Equipe responsável pelo financeiro'}
            <select value={selected} onChange={e => setSelected(e.target.value)} required>
              <option value="">Selecione a responsabilidade</option>
              {choices.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}
            </select>
          </label>
          {error && <p className="notice error" role="alert">{error}</p>}
          <div className="actions">
            <button type="submit" className="button primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar padrão'}</button>
            <button type="button" className="button quiet" disabled={busy} onClick={() => { setEdit(null); setError(''); }}>Cancelar</button>
          </div>
        </form>}
      </div>;
    })}
    <p className="artist-soft-note">
      Configuração para novas vendas. Equipes externas não geram prestações ou fechamentos internos obrigatórios.
    </p>
  </section>;
}
