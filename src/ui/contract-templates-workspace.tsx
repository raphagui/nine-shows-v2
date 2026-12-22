'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  COMMON_CONTRACT_CLAUSES,
  hasDuplicateClause,
  makeClause,
  normalizeClauseKey,
  sortClauses,
  type ContractClause,
  type ContractEventKind,
  type ContractLibraryItem,
  type ContractTopicKey,
} from '@/domain/contracts';
import { formatTimestampBr, postCommand } from './format';
import { ModalDialog } from './modal-dialog';
import type { ContractTemplateOption } from './contract-editor';

export type ContractTemplatesData = {
  organizationId: string;
  organizations?: Array<{ id: string; name: string }>;
  canManage: boolean;
  topics: Array<{ key: ContractTopicKey; label: string }>;
  library: readonly ContractLibraryItem[];
  items: ContractTemplateOption[];
};

const EVENT_KIND_LABELS: Record<ContractEventKind, string> = {
  COMERCIAL: 'Show comercial',
  PRIVADO: 'Festa privada / 15 anos',
  FORMATURA: 'Formatura',
  FESTIVAL: 'Festival / evento coletivo',
  CORPORATIVO: 'Evento corporativo',
  CASAMENTO: 'Casamento / celebração',
};

export function ContractTemplatesWorkspace({
  initialData,
  context,
}: {
  initialData: ContractTemplatesData;
  context: string | null;
}) {
  const [data, setData] = useState<ContractTemplatesData>(initialData);
  const [selectedId, setSelectedId] = useState<string | null>(initialData.items[0]?.id ?? null);
  const [isNew, setIsNew] = useState(initialData.items.length === 0);

  const first = initialData.items[0] ?? null;
  const [name, setName] = useState(first?.name ?? '');
  const [eventKind, setEventKind] = useState<ContractEventKind>(first?.eventKind ?? 'COMERCIAL');
  const [hint, setHint] = useState(first?.hint ?? '');
  const [clauses, setClauses] = useState<ContractClause[]>(first?.clauses ?? [...COMMON_CONTRACT_CLAUSES]);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Modal de edição de cláusula
  const [clauseModal, setClauseModal] = useState<null | { index: number | null }>(null);
  const [cGroup, setCGroup] = useState<ContractTopicKey>('OBJECT');
  const [cTitle, setCTitle] = useState('');
  const [cBody, setCBody] = useState('');
  const [cErr, setCErr] = useState('');

  const selectedTemplate = useMemo(
    () => (selectedId ? data.items.find(t => t.id === selectedId) ?? null : null),
    [data.items, selectedId],
  );

  function loadTemplate(tpl: ContractTemplateOption) {
    setSelectedId(tpl.id);
    setIsNew(false);
    setName(tpl.name);
    setEventKind(tpl.eventKind);
    setHint(tpl.hint);
    setClauses(tpl.clauses);
    setError('');
    setNotice('');
  }

  function startNewTemplate() {
    setSelectedId(null);
    setIsNew(true);
    setName('');
    setEventKind('COMERCIAL');
    setHint('');
    setClauses([...COMMON_CONTRACT_CLAUSES]);
    setError('');
    setNotice('');
  }

  async function refreshList(focusId?: string | null, nextOrgId?: string) {
    const targetOrgId = nextOrgId ?? data.organizationId;
    const qs = targetOrgId ? `?organizationId=${encodeURIComponent(targetOrgId)}` : '';
    const res = await fetch(`/api/foundation/contract-templates${qs}`, { cache: 'no-store' });
    if (res.ok) {
      const fresh = (await res.json()) as ContractTemplatesData;
      setData(fresh);
      const target =
        (focusId ? fresh.items.find(t => t.id === focusId) : null) ??
        (!nextOrgId && selectedId ? fresh.items.find(t => t.id === selectedId) : null) ??
        fresh.items[0] ??
        null;
      if (target) {
        setSelectedId(target.id);
        setIsNew(false);
        setName(target.name);
        setEventKind(target.eventKind);
        setHint(target.hint);
        setClauses(target.clauses);
      } else {
        setSelectedId(null);
        setIsNew(true);
        setName('');
        setEventKind('COMERCIAL');
        setHint('');
        setClauses([...COMMON_CONTRACT_CLAUSES]);
      }
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Informe o nome do modelo.');
      return;
    }
    setPending(true);
    setError('');
    setNotice('');
    try {
      if (isNew || !selectedTemplate) {
        const res = await postCommand<{ id: string; versionNumber: number }>({
          action: 'contract.template.create',
          context,
          organizationId: data.organizationId,
          name: name.trim(),
          eventKind,
          hint: hint.trim() || null,
          clauses,
        });
        await refreshList(res.id);
        setNotice(`Novo modelo "${name.trim()}" criado (v${res.versionNumber}).`);
      } else {
        const res = await postCommand<{ id: string; versionNumber: number }>({
          action: 'contract.template.update',
          context,
          templateId: selectedTemplate.id,
          revision: selectedTemplate.revision,
          name: name.trim(),
          eventKind,
          hint: hint.trim() || null,
          clauses,
        });
        await refreshList(res.id);
        setNotice(
          `Modelo atualizado para v${res.versionNumber}. Rascunhos existentes e PDFs emitidos permanecem preservados.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o modelo.');
    } finally {
      setPending(false);
    }
  }

  async function handleDuplicate(tpl: ContractTemplateOption) {
    setPending(true);
    setError('');
    setNotice('');
    try {
      const res = await postCommand<{ id: string; name: string }>({
        action: 'contract.template.duplicate',
        context,
        templateId: tpl.id,
      });
      await refreshList(res.id);
      setNotice(`Modelo duplicado como "${res.name}" (v1).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível duplicar o modelo.');
    } finally {
      setPending(false);
    }
  }

  async function handleToggleActive(tpl: ContractTemplateOption) {
    setPending(true);
    setError('');
    setNotice('');
    try {
      await postCommand({
        action: 'contract.template.archive',
        context,
        templateId: tpl.id,
        revision: tpl.revision,
        active: !tpl.active,
      });
      await refreshList(tpl.id);
      setNotice(tpl.active ? `Modelo "${tpl.name}" arquivado.` : `Modelo "${tpl.name}" reativado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível alterar o status do modelo.');
    } finally {
      setPending(false);
    }
  }

  function openClauseModal(index: number | null) {
    if (index === null) {
      setCGroup('FINAL');
      setCTitle('');
      setCBody('');
    } else {
      setCGroup(clauses[index].group);
      setCTitle(clauses[index].title);
      setCBody(clauses[index].body);
    }
    setCErr('');
    setClauseModal({ index });
  }

  function submitClause(e: FormEvent) {
    e.preventDefault();
    if (!clauseModal) return;
    if (!cTitle.trim() || !cBody.trim()) {
      setCErr('Informe título e texto da condição.');
      return;
    }
    if (hasDuplicateClause(clauses, cTitle, normalizeClauseKey(cTitle), clauseModal.index ?? -1)) {
      setCErr('Já existe uma condição com esse título neste modelo.');
      return;
    }
    const next = makeClause(cGroup, cTitle, cBody);
    setClauses(prev => {
      const list = [...prev];
      if (clauseModal.index === null) list.push(next);
      else list[clauseModal.index] = next;
      return sortClauses(list);
    });
    setClauseModal(null);
  }

  const grouped = useMemo(() => {
    let n = 0;
    return data.topics.map(t => ({
      ...t,
      badge: t.key === 'RIDER' ? 'A' : String(++n).padStart(2, '0'),
      items: clauses.map((c, idx) => ({ clause: c, idx })).filter(x => x.clause.group === t.key),
    }));
  }, [data.topics, clauses]);

  return (
    <div className="stack">
      {notice && <p className="notice success" role="status">{notice}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {data.organizations && data.organizations.length > 1 && (
        <section className="panel inset" aria-label="Organização dos modelos">
          <div className="fields grid">
            <label>
              Organização emissora dos modelos
              <select
                value={data.organizationId}
                disabled={pending}
                onChange={e => {
                  const nextOrg = e.target.value;
                  setError('');
                  setNotice('');
                  void refreshList(null, nextOrg);
                }}
              >
                {data.organizations.map(org => (
                  <option key={org.id} value={org.id}>{org.name}</option>
                ))}
              </select>
            </label>
          </div>
        </section>
      )}

      <div className="con-tpl-layout">
        {/* Lista da biblioteca */}
        <section className="panel inset stack" aria-label="Biblioteca de modelos de contrato">
          <div className="section-head">
            <h2>Biblioteca ({data.items.length})</h2>
            <button type="button" className="button small primary" onClick={startNewTemplate}>
              + Novo modelo
            </button>
          </div>
          <div className="stack">
            {data.items.map(tpl => (
              <div
                key={tpl.id}
                className={`con-tpl-item${!isNew && selectedId === tpl.id ? ' active' : ''}`}
              >
                <div className="section-head">
                  <strong>{tpl.name}</strong>
                  <span className={`pill ${tpl.active ? 'confirmed' : 'canceled'}`}>
                    {tpl.active ? `v${tpl.versionNumber}` : 'Arquivado'}
                  </span>
                </div>
                <small className="muted">
                  {EVENT_KIND_LABELS[tpl.eventKind]} · {tpl.clauseCount} condições · Atualizado em{' '}
                  {formatTimestampBr(tpl.updatedAt)}
                </small>
                <div className="actions">
                  <button type="button" className="button small" onClick={() => loadTemplate(tpl)}>
                    Editar
                  </button>
                  <button
                    type="button"
                    className="button small"
                    disabled={pending}
                    onClick={() => handleDuplicate(tpl)}
                  >
                    Duplicar
                  </button>
                  <button
                    type="button"
                    className="button small"
                    disabled={pending}
                    onClick={() => handleToggleActive(tpl)}
                  >
                    {tpl.active ? 'Arquivar' : 'Reativar'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Editor do modelo */}
        <section className="panel inset stack" aria-label="Editor de modelo de contrato">
          <div className="section-head">
            <h2>{isNew ? 'Criar novo modelo' : `Editar modelo · ${selectedTemplate?.name ?? ''}`}</h2>
            {!isNew && selectedTemplate && (
              <small className="muted">Versão atual: v{selectedTemplate.versionNumber} (salvar cria v{selectedTemplate.versionNumber + 1})</small>
            )}
          </div>

          <form className="form-body" onSubmit={handleSave}>
            <div className="field-inline">
              <label>
                Nome do modelo
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  maxLength={120}
                  required
                />
              </label>
              <label style={{ flex: '0 1 220px' }}>
                Tipo de evento
                <select value={eventKind} onChange={e => setEventKind(e.target.value as ContractEventKind)}>
                  {(Object.keys(EVENT_KIND_LABELS) as ContractEventKind[]).map(k => (
                    <option key={k} value={k}>
                      {EVENT_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Orientação breve para quem escolhe o modelo
              <input
                type="text"
                value={hint}
                onChange={e => setHint(e.target.value)}
                maxLength={240}
              />
            </label>

            <div className="section-head" style={{ marginTop: 6 }}>
              <strong>Condições do modelo ({clauses.length})</strong>
              <button type="button" className="button small" onClick={() => openClauseModal(null)}>
                + Adicionar condição
              </button>
            </div>

            <div className="stack">
              {grouped
                .filter(g => g.items.length > 0)
                .map(group => (
                  <details key={group.key} className="con-topic">
                    <summary>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span className="con-topic-num">{group.badge}</span>
                        <span>{group.label}</span>
                      </span>
                      <small className="muted">{group.items.length}</small>
                    </summary>
                    <div className="con-topic-body">
                      {group.items.map(({ clause, idx }) => (
                        <div key={`${clause.group}-${clause.key}-${idx}`} className="con-clause-row">
                          <div className="con-clause-head">
                            <strong>{clause.title}</strong>
                            <div className="actions">
                              <button type="button" className="button small" onClick={() => openClauseModal(idx)}>
                                Editar
                              </button>
                              <button
                                type="button"
                                className="button small"
                                onClick={() => {
                                  if (clauses.length <= 1) return;
                                  setClauses(prev => prev.filter((_, i) => i !== idx));
                                }}
                              >
                                ×
                              </button>
                            </div>
                          </div>
                          <p className="con-clause-preview">{clause.body}</p>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
            </div>

            <details className="prod-opt-details">
              <summary>+ Inserir da biblioteca padrão ({data.library.length})</summary>
              <div className="con-extra-grid">
                {data.library.map(item => {
                  const already = hasDuplicateClause(clauses, item.title, item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className="con-extra-btn"
                      disabled={already}
                      onClick={() =>
                        setClauses(prev => sortClauses([...prev, makeClause(item.group, item.title, item.body, item.key)]))
                      }
                    >
                      <span>{already ? '✓' : '+'}</span>
                      <span>{item.title}</span>
                    </button>
                  );
                })}
              </div>
            </details>

            <div className="actions">
              <button type="submit" className="button primary" disabled={pending}>
                {pending ? 'Salvando…' : isNew ? 'Criar modelo' : 'Salvar nova versão do modelo'}
              </button>
            </div>
          </form>
        </section>
      </div>

      <ModalDialog
        open={clauseModal !== null}
        onClose={() => setClauseModal(null)}
        title={clauseModal?.index === null ? 'Adicionar condição ao modelo' : 'Editar condição do modelo'}
        editable
        dirty={Boolean(cTitle || cBody)}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>
              Cancelar
            </button>
            <button type="submit" form="tpl-clause-form" className="button primary">
              Aplicar
            </button>
          </>
        }
      >
        <form id="tpl-clause-form" className="form-body" onSubmit={submitClause}>
          {cErr && <p className="notice error" role="alert">{cErr}</p>}
          <label>
            Assunto
            <select value={cGroup} onChange={e => setCGroup(e.target.value as ContractTopicKey)}>
              {data.topics.map(t => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Título
            <input type="text" value={cTitle} onChange={e => setCTitle(e.target.value)} maxLength={160} required />
          </label>
          <label>
            Texto
            <textarea rows={5} value={cBody} onChange={e => setCBody(e.target.value)} maxLength={4000} required />
          </label>
        </form>
      </ModalDialog>
    </div>
  );
}
