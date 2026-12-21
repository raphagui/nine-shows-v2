'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { DraftLink } from './draft-link';
import {
  buildContractDocumentSections,
  EVENT_KIND_META,
  hasDuplicateClause,
  makeClause,
  normalizeClauseKey,
  sortClauses,
  contractReviewItems,
  type CommercialContractSnapshot,
  type ContractClause,
  type ContractEventKind,
  type ContractLibraryItem,
  type ContractTopicKey,
} from '@/domain/contracts';
import {
  formatDateBr,
  formatFileSize,
  formatMoney,
  formatShowTiming,
  formatTimestampBr,
  makeRequestId,
  postCommand,
} from './format';
import { ModalDialog } from './modal-dialog';

export type ContractTemplateOption = {
  id: string;
  slug: string | null;
  name: string;
  eventKind: ContractEventKind;
  hint: string;
  extras: readonly string[];
  active: boolean;
  revision: number;
  currentVersionId: string | null;
  versionNumber: number;
  clauseCount: number;
  clauses: ContractClause[];
  updatedAt: string;
};

export type ContractVersionItem = {
  id: string;
  versionNumber: number;
  templateNameSnapshot: string;
  templateVersionNumberSnapshot: number;
  commercialFingerprint: string;
  commercialChangedSinceIssue: boolean;
  commercialSnapshot: CommercialContractSnapshot;
  clauses: ContractClause[];
  contentHash: string;
  document: {
    id: string;
    originalName: string;
    mimeType: string;
    byteSize: number;
    sha256: string;
  };
  issuedByName: string;
  issuedAt: string;
  sentAt: string | null;
  sentByName: string | null;
  sentNote: string | null;
};

export type ContractWorkspaceData = {
  dealId: string;
  canEdit: boolean;
  canManageTemplates: boolean;
  suggestedEventKind: ContractEventKind;
  suggestedTemplateId: string | null;
  sourceReview: { partialAddress: boolean; missingDocumentCountry: boolean };
  commercialSnapshot: CommercialContractSnapshot;
  commercialFingerprint: string;
  draft: {
    id: string;
    revision: number;
    templateId: string | null;
    templateName: string;
    templateEventKind: ContractEventKind;
    templateVersionId: string | null;
    templateVersionNumber: number;
    latestTemplateVersionId: string | null;
    latestTemplateVersionNumber: number | null;
    templateUpdated: boolean;
    clauses: ContractClause[];
    commercialFingerprint: string;
    stale: boolean;
    updatedByName: string;
    updatedAt: string;
  } | null;
  previewInitialClauses: ContractClause[];
  templates: ContractTemplateOption[];
  topics: Array<{ key: ContractTopicKey; label: string }>;
  library: readonly ContractLibraryItem[];
  versions: ContractVersionItem[];
};

type Props = {
  initialData: ContractWorkspaceData;
  context: string | null;
};

const EVENT_KIND_LABELS: Record<ContractEventKind, string> = {
  COMERCIAL: 'Show comercial',
  PRIVADO: 'Festa privada / 15 anos',
  FORMATURA: 'Formatura',
  FESTIVAL: 'Festival / evento coletivo',
  CORPORATIVO: 'Evento corporativo',
  CASAMENTO: 'Casamento / celebração',
};

export function ContractEditor({ initialData, context }: Props) {
  const [data, setData] = useState<ContractWorkspaceData>(initialData);
  const [clauses, setClauses] = useState<ContractClause[]>(
    initialData.draft ? initialData.draft.clauses : initialData.previewInitialClauses,
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    initialData.draft?.templateId ?? initialData.suggestedTemplateId ?? initialData.templates[0]?.id ?? '',
  );
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [viewingVersionId, setViewingVersionId] = useState<string | null>(null);

  // Biblioteca de cláusulas (filtro)
  const [libQuery, setLibQuery] = useState('');
  const [libCategory, setLibCategory] = useState('');

  // Modal de edição / criação de cláusula
  const [clauseModal, setClauseModal] = useState<null | { index: number | null }>(null);
  const [cGroup, setCGroup] = useState<ContractTopicKey>('OBJECT');
  const [cTitle, setCTitle] = useState('');
  const [cBody, setCBody] = useState('');
  const [cErr, setCErr] = useState('');

  // Modal curto R4 "Salvar como novo modelo" (ADMIN Nine only)
  const [saveModelOpen, setSaveModelOpen] = useState(false);
  const [mName, setMName] = useState('');
  const [mKind, setMKind] = useState<ContractEventKind>(
    initialData.draft?.templateEventKind ?? initialData.suggestedEventKind,
  );
  const [mReviewed, setMReviewed] = useState(false);
  const [mErr, setMErr] = useState('');

  // Modal de envio manual opcional
  const [sendModalVersion, setSendModalVersion] = useState<ContractVersionItem | null>(null);
  const [sendNote, setSendNote] = useState('Enviado por WhatsApp/e-mail para conferência');

  const viewingVersion = useMemo(
    () => (viewingVersionId ? data.versions.find(v => v.id === viewingVersionId) ?? null : null),
    [data.versions, viewingVersionId],
  );

  const previewSnapshot = viewingVersion ? viewingVersion.commercialSnapshot : data.commercialSnapshot;
  const previewClauses = viewingVersion ? viewingVersion.clauses : clauses;
  const { sections: previewSections, annex: previewAnnex, hospitalityAnnex: previewHospitalityAnnex } = useMemo(
    () => buildContractDocumentSections(previewClauses),
    [previewClauses],
  );

  const activeTemplate = useMemo(
    () => data.templates.find(t => t.id === selectedTemplateId) ?? null,
    [data.templates, selectedTemplateId],
  );

  const activeEventKind: ContractEventKind =
    activeTemplate?.eventKind ?? data.draft?.templateEventKind ?? data.suggestedEventKind;

  const contextualExtras = useMemo(() => {
    const names = EVENT_KIND_META[activeEventKind].extras;
    return names
      .map(name => data.library.find(item => normalizeClauseKey(item.title) === normalizeClauseKey(name)))
      .filter((x): x is ContractLibraryItem => Boolean(x));
  }, [activeEventKind, data.library]);

  const libraryCategories = useMemo(
    () => [...new Set(data.library.map(item => item.category))],
    [data.library],
  );

  const filteredLibrary = useMemo(() => {
    const q = normalizeClauseKey(libQuery);
    return data.library.filter(item => {
      if (libCategory && item.category !== libCategory) return false;
      if (q) {
        const hay = normalizeClauseKey(`${item.title} ${item.body} ${item.category}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.library, libQuery, libCategory]);

  async function refreshWorkspace(syncClausesFromServer = true) {
    const res = await fetch(`/api/foundation/contracts/${data.dealId}`, { cache: 'no-store' });
    if (res.ok) {
      const fresh = (await res.json()) as ContractWorkspaceData;
      setData(fresh);
      if (syncClausesFromServer) {
        setClauses(fresh.draft ? fresh.draft.clauses : fresh.previewInitialClauses);
        setSelectedTemplateId(fresh.draft?.templateId ?? fresh.suggestedTemplateId ?? fresh.templates[0]?.id ?? '');
        setDirty(false);
      }
      return fresh;
    }
    return data;
  }

  async function ensureDraftAndSave(opts: {
    syncCommercial?: boolean;
    nextTemplateId?: string | null;
    nextTemplateVersionId?: string | null;
    applyTemplateClauses?: boolean;
    nextClauses?: ContractClause[];
    successMsg?: string;
  } = {}): Promise<ContractWorkspaceData | null> {
    setPending(true);
    setError('');
    setNotice('');
    try {
      let currentDraft = data.draft;
      if (!currentDraft) {
        await postCommand({
          action: 'contract.draft.init',
          context,
          dealId: data.dealId,
          templateId: opts.nextTemplateId ?? (selectedTemplateId || null),
        });
        const afterInit = await refreshWorkspace(false);
        currentDraft = afterInit.draft;
      }
      if (!currentDraft) throw new Error('Não foi possível preparar o rascunho contratual.');

      const clausesPayload = opts.nextClauses ?? clauses;
      await postCommand({
        action: 'contract.draft.save',
        context,
        dealId: data.dealId,
        revision: currentDraft.revision,
        templateId: opts.nextTemplateId !== undefined ? opts.nextTemplateId : selectedTemplateId || null,
        templateVersionId: opts.nextTemplateVersionId,
        syncCommercial: opts.syncCommercial ?? true,
        applyTemplateClauses: opts.applyTemplateClauses ?? false,
        clauses: clausesPayload,
      });
      const fresh = await refreshWorkspace(true);
      setViewingVersionId(null);
      if (opts.successMsg) setNotice(opts.successMsg);
      return fresh;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o rascunho.');
      return null;
    } finally {
      setPending(false);
    }
  }

  async function handleSwitchTemplate(newTemplateId: string) {
    if (!data.canEdit || !newTemplateId) return;
    if (dirty && !window.confirm('Trocar o modelo substituirá os textos do rascunho atual pelos textos do novo modelo. Continuar?')) {
      return;
    }
    setSelectedTemplateId(newTemplateId);
    const tpl = data.templates.find(t => t.id === newTemplateId);
    if (!tpl) return;
    if (!data.draft) {
      setPending(true);
      setError('');
      try {
        await postCommand({
          action: 'contract.draft.init',
          context,
          dealId: data.dealId,
          templateId: newTemplateId,
        });
        await refreshWorkspace(true);
        setNotice(`Modelo "${tpl.name}" aplicado ao rascunho.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Não foi possível aplicar o modelo.');
      } finally {
        setPending(false);
      }
      return;
    }
    await ensureDraftAndSave({
      nextTemplateId: newTemplateId,
      applyTemplateClauses: true,
      syncCommercial: true,
      successMsg: `Modelo "${tpl.name}" aplicado ao rascunho.`,
    });
  }

  async function handleIssueVersion() {
    if (!data.canEdit) return;
    setPending(true);
    setError('');
    setNotice('');
    try {
      let current = data;
      // Se ainda não há rascunho salvo ou há edições locais não salvas, salva antes (mas NÃO sincroniza automaticamente se draft já estiver stale sem clique explícito!)
      if (!current.draft) {
        await postCommand({
          action: 'contract.draft.init',
          context,
          dealId: data.dealId,
          templateId: selectedTemplateId || null,
        });
        current = await refreshWorkspace(false);
        if (current.draft) {
          await postCommand({
            action: 'contract.draft.save',
            context,
            dealId: data.dealId,
            revision: current.draft.revision,
            templateId: selectedTemplateId || null,
            syncCommercial: true,
            clauses,
          });
          current = await refreshWorkspace(true);
        }
      } else if (dirty) {
        await postCommand({
          action: 'contract.draft.save',
          context,
          dealId: data.dealId,
          revision: current.draft.revision,
          templateId: selectedTemplateId || null,
          syncCommercial: !current.draft.stale,
          clauses,
        });
        current = await refreshWorkspace(true);
      }

      if (!current.draft) throw new Error('Rascunho indisponível.');
      const res = await postCommand<{ id: string; versionNumber: number; deduplicated?: boolean }>({
        action: 'contract.version.issue',
        context,
        dealId: data.dealId,
        revision: current.draft.revision,
        requestId: makeRequestId('con-ver'),
      });
      await refreshWorkspace(true);
      setViewingVersionId(res.id);
      setNotice(
        res.deduplicated
          ? `Versão v${res.versionNumber} já possui este mesmo conteúdo. PDF preservado sem duplicar.`
          : `Versão v${res.versionNumber} emitida em PDF privado. Lembre-se: emitir a minuta não confirma o show.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível emitir a versão do contrato.');
    } finally {
      setPending(false);
    }
  }

  function addLibraryClause(item: ContractLibraryItem) {
    if (!data.canEdit) return;
    if (hasDuplicateClause(clauses, item.title, item.key)) return;
    setClauses(prev => sortClauses([...prev, makeClause(item.group, item.title, item.body, item.key)]));
    setDirty(true);
    setViewingVersionId(null);
  }

  function openEditClause(index: number | null) {
    if (index === null) {
      setCGroup('FINAL');
      setCTitle('');
      setCBody('');
    } else {
      const target = clauses[index];
      setCGroup(target.group);
      setCTitle(target.title);
      setCBody(target.body);
    }
    setCErr('');
    setClauseModal({ index });
  }

  function submitClauseModal(e: FormEvent) {
    e.preventDefault();
    if (!clauseModal) return;
    const cleanTitle = cTitle.trim();
    const cleanBody = cBody.trim();
    if (!cleanTitle || !cleanBody) {
      setCErr('Informe o título e o texto da condição.');
      return;
    }
    if (hasDuplicateClause(clauses, cleanTitle, normalizeClauseKey(cleanTitle), clauseModal.index ?? -1)) {
      setCErr('Já existe uma condição com esse título neste contrato.');
      return;
    }
    const nextClause = makeClause(cGroup, cleanTitle, cleanBody);
    setClauses(prev => {
      const list = [...prev];
      if (clauseModal.index === null) list.push(nextClause);
      else list[clauseModal.index] = nextClause;
      return sortClauses(list);
    });
    setDirty(true);
    setViewingVersionId(null);
    setClauseModal(null);
  }

  function moveClauseUp(index: number) {
    if (index <= 0) return;
    const current = clauses[index];
    const above = clauses[index - 1];
    if (current.group !== above.group) return;
    setClauses(prev => {
      const next = [...prev];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next;
    });
    setDirty(true);
  }

  function removeClause(index: number) {
    if (clauses.length <= 1) {
      setError('O contrato precisa manter pelo menos uma condição.');
      return;
    }
    setClauses(prev => prev.filter((_, i) => i !== index));
    setDirty(true);
    setViewingVersionId(null);
  }

  async function submitSaveAsModel(e: FormEvent) {
    e.preventDefault();
    if (!mName.trim()) {
      setMErr('Informe um nome para o novo modelo reutilizável.');
      return;
    }
    if (!mReviewed) {
      setMErr('Confirme que os textos foram revisados para reutilização.');
      return;
    }
    setPending(true);
    setMErr('');
    try {
      // Garante rascunho persistido com as cláusulas atuais antes de copiar para o novo modelo
      if (!data.draft || dirty) {
        const saved = await ensureDraftAndSave({ syncCommercial: !data.draft?.stale });
        if (!saved) return;
      }
      const res = await postCommand<{ id: string; name: string }>({
        action: 'contract.template.saveFromDraft',
        context,
        dealId: data.dealId,
        name: mName.trim(),
        eventKind: mKind,
        reviewedConfirmed: true,
      });
      await refreshWorkspace(false);
      setSaveModelOpen(false);
      setMName('');
      setMReviewed(false);
      setNotice(`Modelo "${res.name}" salvo na biblioteca da organização (v1). Seu rascunho e versões emitidas permanecem intactos.`);
    } catch (err) {
      setMErr(err instanceof Error ? err.message : 'Não foi possível salvar como modelo.');
    } finally {
      setPending(false);
    }
  }

  async function submitMarkSent(e: FormEvent) {
    e.preventDefault();
    if (!sendModalVersion) return;
    setPending(true);
    setError('');
    try {
      await postCommand({
        action: 'contract.version.markSent',
        context,
        dealId: data.dealId,
        versionId: sendModalVersion.id,
        note: sendNote.trim() || null,
      });
      await refreshWorkspace(false);
      setSendModalVersion(null);
      setNotice(`Envio manual da versão v${sendModalVersion.versionNumber} registrado (não confirma o show).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível registrar o envio.');
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const reviewItems = contractReviewItems(data.commercialSnapshot, data.sourceReview);
  const draftStale = Boolean(data.draft?.stale);
  const groupedTopicIndex = useMemo(() => {
    let counter = 0;
    return data.topics.map(t => {
      const items = clauses
        .map((c, idx) => ({ clause: c, idx }))
        .filter(x => x.clause.group === t.key);
      const badge = t.key === 'RIDER' ? 'A' : String(++counter).padStart(2, '0');
      return { ...t, badge, items };
    });
  }, [data.topics, clauses]);

  return (
    <div className="stack" data-draft={dirty}>
      <div className="page-head">
        <div>
          <p className="eyebrow">Comercial · Minuta opcional</p>
          <h1>Preparar contrato</h1>
          <strong>{data.commercialSnapshot.client.name}</strong><br />
          <small className="muted">
            {data.commercialSnapshot.shows.map(s => `${s.artistName} (${s.title})`).join(' + ')}
          </small>
        </div>
        <div className="actions">
          <a href="#previa-documento" className="button small con-mobile-jump">
            Ver prévia ↓
          </a>
          {data.canEdit && !viewingVersion && (
            <button
              type="button"
              className="button primary"
              disabled={pending || draftStale}
              onClick={handleIssueVersion}
            >
              {pending ? 'Emitindo PDF…' : 'Emitir versão (PDF)'}
            </button>
          )}
          {data.canManageTemplates && (
            <>
              <button
                type="button"
                className="button small"
                onClick={() => {
                  setMName('');
                  setMKind(activeEventKind);
                  setMReviewed(false);
                  setMErr('');
                  setSaveModelOpen(true);
                }}
              >
                Salvar como novo modelo
              </button>
              <DraftLink href="/modelos-contrato" className="button small">
                Biblioteca de modelos
              </DraftLink>
            </>
          )}
        </div>
      </div>

      {notice && <p className="notice success" role="status">{notice}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}

      {draftStale && (
        <div className="h-alert-banner" role="status">
          <strong>Os dados comerciais foram alterados após o preparo deste rascunho.</strong>
          <span>Atualize o rascunho para conferir o novo quadro antes de emitir uma nova versão em PDF.</span>
          {data.canEdit && (
            <div className="actions">
              <button
                type="button"
                className="button small primary"
                disabled={pending}
                onClick={() =>
                  ensureDraftAndSave({
                    syncCommercial: true,
                    successMsg: 'Rascunho atualizado com os dados comerciais atuais.',
                  })
                }
              >
                Atualizar rascunho
              </button>
            </div>
          )}
        </div>
      )}

      {data.draft?.templateUpdated && data.draft.latestTemplateVersionId && (
        <div className="h-alert-banner" role="status">
          <strong>
            O modelo &ldquo;{data.draft.templateName}&rdquo; foi atualizado (v{data.draft.latestTemplateVersionNumber}).
          </strong>
          <span>Seu rascunho permanece preservado na v{data.draft.templateVersionNumber}.</span>
          {data.canEdit && (
            <div className="actions">
              <button
                type="button"
                className="button small"
                disabled={pending}
                onClick={() =>
                  ensureDraftAndSave({
                    nextTemplateVersionId: data.draft!.latestTemplateVersionId,
                    applyTemplateClauses: true,
                    syncCommercial: true,
                    successMsg: `Versão v${data.draft!.latestTemplateVersionNumber} do modelo aplicada ao rascunho.`,
                  })
                }
              >
                Aplicar nova versão do modelo
              </button>
            </div>
          )}
        </div>
      )}

      <div className="con-layout">
        {/* Coluna Esquerda · Editor Contratos R4 */}
        <div className="con-editor">
          {/* 1 · Modelo reutilizável */}
          <section className="panel inset stack" aria-label="Modelo reutilizável">
            <div className="section-head">
              <h2>Modelo reutilizável</h2>
              {data.draft && (
                <small className="muted">
                  Modelo: <strong>{data.draft.templateName}</strong> · v{data.draft.templateVersionNumber}
                </small>
              )}
            </div>
            <div className="field-inline">
              <label>
                Escolha um modelo-base
                <select
                  value={selectedTemplateId}
                  disabled={!data.canEdit || pending}
                  onChange={e => handleSwitchTemplate(e.target.value)}
                >
                  {data.templates.map(tpl => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} (v{tpl.versionNumber} · {tpl.clauseCount} condições)
                      {tpl.id === data.suggestedTemplateId ? ' · Sugerido' : ''}
                    </option>
                  ))}
                </select>
              </label>
              {data.canEdit &&
                data.suggestedTemplateId &&
                selectedTemplateId !== data.suggestedTemplateId && (
                  <button
                    type="button"
                    className="button small"
                    disabled={pending}
                    onClick={() => handleSwitchTemplate(data.suggestedTemplateId!)}
                  >
                    Usar sugerido
                  </button>
                )}
            </div>
            {activeTemplate && <small className="muted">{activeTemplate.hint}</small>}
          </section>

          {/* 2 · Dados comerciais herdados (read-only na minuta; edição sempre na Ficha Comercial) */}
          <section className="panel inset stack" aria-label="Dados preenchidos da Ficha Comercial">
            <div className="section-head">
              <h2>Dados do acordo</h2>
              <Link href={`/comercial/${data.dealId}`} target="_blank" rel="noopener" prefetch={false} className="link">
                Ajustar na Ficha Comercial ›
              </Link>
            </div>
            <dl className="info-grid">
              <div>
                <dt>Contratante</dt>
                <dd><strong>{data.commercialSnapshot.client.name}</strong></dd>
              </div>
              <div>
                <dt>Valor total</dt>
                <dd><strong>{formatMoney(data.commercialSnapshot.totalCents)}</strong></dd>
              </div>
              <div>
                <dt>Apresentações</dt>
                <dd>{data.commercialSnapshot.shows.length}</dd>
              </div>
              <div>
                <dt>Parcelas</dt>
                <dd>{data.commercialSnapshot.installments.length}</dd>
              </div>
            </dl>
            {!viewingVersion && reviewItems.length > 0 && (
              <aside className="notice stack" aria-label="Revisão da minuta">
                <details>
                  <summary>Confira os dados em aberto ({reviewItems.length})</summary>
                  <ul>{reviewItems.map((item, index) => <li key={index}>{item}</li>)}</ul>
                </details>
                <small>Complete o que se aplica a este contrato. Você pode salvar o rascunho e continuar depois.</small>
                {data.canEdit && (
                  <div className="actions">
                    <Link className="button small" target="_blank" rel="noopener" prefetch={false}
                      href={`/clientes/${data.commercialSnapshot.client.id}?editar=1`}>Completar cadastro ↗</Link>
                    <button type="button" className="button small" disabled={pending}
                      onClick={() => ensureDraftAndSave({ syncCommercial: true, successMsg: 'Rascunho atualizado. Confira a prévia.' })}>
                      Salvar e atualizar dados
                    </button>
                  </div>
                )}
              </aside>
            )}
            <details className="prod-opt-details">
              <summary>+ Conferir dados preenchidos</summary>
              <div className="stack">
                {data.commercialSnapshot.shows.map(s => (
                  <small key={s.id}>
                    <strong>{s.artistName} · {s.title}</strong> —{' '}
                    {formatShowTiming(s.commercialDate, s.clockTime, s.overnight, s.effectiveDate)} · {s.venueLabel}
                  </small>
                ))}
                {data.commercialSnapshot.installments.map(i => (
                  <small key={i.position}>
                    Parcela {i.position}: {formatMoney(i.amountCents)} · Venc.: {formatDateBr(i.dueDate)}
                  </small>
                ))}
              </div>
            </details>
          </section>

          {/* 3 · Condições do contrato (tópicos colapsáveis R4: apenas OBJECT aberto inicialmente) */}
          <section className="panel inset stack" aria-label="Condições do contrato">
            <div className="section-head">
              <div>
                <h2>Condições do contrato</h2>
                <small className="muted">{clauses.length} condição(ões) organizadas por assunto.</small>
              </div>
              {data.canEdit && (
                <button type="button" className="button small" onClick={() => openEditClause(null)}>
                  + Adicionar texto livre
                </button>
              )}
            </div>

            <div className="stack">
              {groupedTopicIndex
                .filter(t => t.items.length > 0)
                .map(topic => (
                  <details key={topic.key} className="con-topic" open={topic.key === 'OBJECT'}>
                    <summary>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span className="con-topic-num">{topic.badge}</span>
                        <span>{topic.label}</span>
                      </span>
                      <small className="muted">{topic.items.length}</small>
                    </summary>
                    <div className="con-topic-body">
                      {topic.items.map(({ clause, idx }, posInGroup) => (
                        <div key={`${clause.group}-${clause.key}-${idx}`} className="con-clause-row">
                          <div className="con-clause-head">
                            <strong>{clause.title}</strong>
                            {data.canEdit && (
                              <div className="actions">
                                <button type="button" className="button small" onClick={() => openEditClause(idx)}>
                                  Editar
                                </button>
                                {posInGroup > 0 && (
                                  <button
                                    type="button"
                                    className="button small"
                                    aria-label={`Mover ${clause.title} para cima`}
                                    onClick={() => moveClauseUp(idx)}
                                  >
                                    ↑
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="button small"
                                  aria-label={`Remover ${clause.title}`}
                                  onClick={() => removeClause(idx)}
                                >
                                  ×
                                </button>
                              </div>
                            )}
                          </div>
                          <p className="con-clause-preview">{clause.body}</p>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
            </div>
          </section>

          {/* 4 · Personalizar para este evento (6 extras + biblioteca completa de 21 itens) */}
          {data.canEdit && (
            <section className="panel inset stack" aria-label="Personalizar para este evento">
              <h2>Personalizar para este evento</h2>
              <small className="muted">Sugestões rápidas para {EVENT_KIND_LABELS[activeEventKind].toLowerCase()}:</small>
              <div className="con-extra-grid">
                {contextualExtras.map(item => {
                  const already = hasDuplicateClause(clauses, item.title, item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className="con-extra-btn"
                      disabled={already}
                      onClick={() => addLibraryClause(item)}
                    >
                      <span>{already ? '✓' : '+'}</span>
                      <span>{item.title}</span>
                    </button>
                  );
                })}
              </div>

              <details className="prod-opt-details">
                <summary>+ Ver todas as condições ({data.library.length})</summary>
                <div className="stack">
                  <div className="field-inline">
                    <label>
                      Buscar na biblioteca
                      <input
                        type="search"
                        value={libQuery}
                        onChange={e => setLibQuery(e.target.value)}
                        placeholder="Ex.: exclusividade, imagem, fiscal…"
                      />
                    </label>
                    <label style={{ flex: '0 1 170px' }}>
                      Categoria
                      <select value={libCategory} onChange={e => setLibCategory(e.target.value)}>
                        <option value="">Todas</option>
                        {libraryCategories.map(cat => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="con-extra-grid">
                    {filteredLibrary.map(item => {
                      const already = hasDuplicateClause(clauses, item.title, item.key);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          className="con-extra-btn"
                          disabled={already}
                          onClick={() => addLibraryClause(item)}
                        >
                          <span>{already ? '✓' : '+'}</span>
                          <span>{item.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </details>
            </section>
          )}

          {/* 5 · Ações de salvamento e emissão de versão PDF */}
          {data.canEdit && (
            <section className="panel inset stack" aria-label="Salvar e emitir contrato">
              <div className="actions">
                <button
                  type="button"
                  className="button"
                  disabled={pending}
                  onClick={() =>
                    ensureDraftAndSave({
                      syncCommercial: !draftStale,
                      successMsg: 'Rascunho contratual salvo.',
                    })
                  }
                >
                  {pending ? 'Salvando…' : 'Salvar rascunho'}
                </button>

              </div>
              <small className="muted">
                Emitir uma versão ou enviar o PDF nunca confirma o show automaticamente. A confirmação continua por sinal ou contrato assinado na Ficha Comercial.
              </small>
            </section>
          )}

          {/* 6 · Versões emitidas (imutáveis) */}
          <section className="panel inset stack" aria-label="Versões emitidas do contrato">
            <div className="section-head">
              <h2>Versões emitidas ({data.versions.length})</h2>
              {viewingVersion && (
                <button type="button" className="button small" onClick={() => setViewingVersionId(null)}>
                  Voltar ao rascunho atual
                </button>
              )}
            </div>
            {data.versions.length > 0 ? (
              <div className="stack">
                {data.versions.map(v => (
                  <div
                    key={v.id}
                    className={`con-ver-item${viewingVersionId === v.id ? ' selected' : ''}`}
                  >
                    <div className="section-head">
                      <div>
                        <strong>Versão v{v.versionNumber}</strong>{' '}
                        <small className="muted">
                          · {v.templateNameSnapshot} (v{v.templateVersionNumberSnapshot})
                        </small>
                      </div>
                      <div className="actions">
                        {v.commercialChangedSinceIssue && <span className="pill negotiation">Dados anteriores</span>}
                        {v.sentAt && <span className="pill confirmed">Envio manual registrado</span>}
                      </div>
                    </div>
                    <small className="muted">
                      Emitida em {formatTimestampBr(v.issuedAt)} por {v.issuedByName} · {v.document.originalName} ({formatFileSize(v.document.byteSize)})
                      {v.sentAt ? ` · Enviada em ${formatTimestampBr(v.sentAt)}` : ''}
                    </small>
                    <div className="actions">
                      <button
                        type="button"
                        className="button small"
                        onClick={() => setViewingVersionId(v.id)}
                      >
                        Visualizar na prévia
                      </button>
                      <a href={`/api/foundation/documents/${v.document.id}`} className="button small primary">
                        Baixar PDF
                      </a>
                      {data.canEdit && !v.sentAt && (
                        <button
                          type="button"
                          className="button small"
                          onClick={() => {
                            setSendNote('Enviado para conferência do contratante');
                            setSendModalVersion(v);
                          }}
                        >
                          Registrar envio manual
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted"><small>Nenhuma versão emitida ainda. Você pode revisar a prévia ao lado e emitir o PDF quando desejar.</small></p>
            )}
          </section>
        </div>

        {/* Coluna Direita · Prévia do documento (sticky) */}
        <aside id="previa-documento" className="con-preview-shell" aria-label="Prévia do documento contratual">
          <div className="section-head">
            <h2>
              {viewingVersion ? `Prévia · Versão emitida v${viewingVersion.versionNumber}` : 'Prévia do documento (rascunho)'}
            </h2>
            {viewingVersion && (
              <a href={`/api/foundation/documents/${viewingVersion.document.id}`} className="button small">
                Baixar PDF v{viewingVersion.versionNumber}
              </a>
            )}
          </div>

          <article className="con-sheet" tabIndex={0} aria-label="Folha da prévia do contrato">
            <div className="con-watermark">
              MINUTA SINTÉTICA DE ENSAIO · SEM VALIDADE CONTRATUAL · REVISÃO JURÍDICA PENDENTE
            </div>

            <div>
              <p className="eyebrow" style={{ marginBottom: 2 }}>nine. SHOWS</p>
              <h3 style={{ fontSize: 16 }}>INSTRUMENTO PARTICULAR DE PRESTAÇÃO DE SERVIÇOS ARTÍSTICOS</h3>
              <small className="muted">
                {viewingVersion
                  ? `Versão imutável v${viewingVersion.versionNumber} · Emitida em ${formatTimestampBr(viewingVersion.issuedAt)}`
                  : 'Rascunho em edição · A emissão gera PDF privado sem confirmar o show'}
              </small>
            </div>

            <div className="con-sheet-clause">
              <strong>Identificação das partes</strong>
              <p>
                <strong>CONTRATADA:</strong> {previewSnapshot.companyName}.{'\n'}
                <strong>CONTRATANTE:</strong> {previewSnapshot.client.name}
                {previewSnapshot.client.documentNumber
                  ? ` · ${[previewSnapshot.client.documentType, previewSnapshot.client.documentNumber].filter(Boolean).join(' ')}`
                  : ''}
                {previewSnapshot.client.address ? ` · ${previewSnapshot.client.address}` : ''}
              </p>
            </div>

            <div>
              <table className="con-sheet-table">
                <thead>
                  <tr>
                    <th>Artista / Evento</th>
                    <th>Data e horário</th>
                    <th>Local</th>
                  </tr>
                </thead>
                <tbody>
                  {previewSnapshot.shows.map(s => (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.artistName}</strong>
                        <br />
                        {s.title}
                      </td>
                      <td>
                        {formatShowTiming(s.commercialDate, s.clockTime, s.overnight, s.effectiveDate)}
                        {s.durationMinutes ? ` (${s.durationMinutes} min)` : ''}
                      </td>
                      <td>{s.venueLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <table className="con-sheet-table">
                <thead>
                  <tr>
                    <th>Valor comercial total</th>
                    <th>Parcelas combinadas</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>{formatMoney(previewSnapshot.totalCents)}</strong></td>
                    <td>
                      {previewSnapshot.installments.length > 0
                        ? previewSnapshot.installments
                            .map(i => `P${i.position}: ${formatMoney(i.amountCents)} (${formatDateBr(i.dueDate)})`)
                            .join(' · ')
                        : 'A definir no quadro comercial'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {previewSections.map(sec => (
              <div key={sec.key} className="stack" style={{ gap: 8 }}>
                <strong style={{ color: 'var(--green)', fontSize: 13 }}>
                  {sec.number}. {sec.title.toUpperCase()}
                </strong>
                {sec.clauses.map(cl => (
                  <div key={cl.number} className="con-sheet-clause">
                    <strong>{cl.number} {cl.title}</strong>
                    <p>{cl.body}</p>
                  </div>
                ))}
                {(sec.referencesRiderAnnex || sec.referencesHospitalityAnnex) && (
                  <small className="muted">
                    <em>
                      Nota técnica: requisitos específicos constam em{' '}
                      {[
                        sec.referencesRiderAnnex ? 'Anexo A · Rider técnico' : null,
                        sec.referencesHospitalityAnnex ? 'Anexo B · Rider de camarim' : null,
                      ].filter(Boolean).join(' e ')}.
                    </em>
                  </small>
                )}
              </div>
            ))}

            <div className="con-sig-grid">
              <div className="con-sig-line">
                <strong>CONTRATADA</strong>
                <span className="muted">{previewSnapshot.companyName}</span>
              </div>
              <div className="con-sig-line">
                <strong>CONTRATANTE</strong>
                <span className="muted">{previewSnapshot.client.name}</span>
              </div>
            </div>

            {previewAnnex && (
              <div className="con-annex">
                <strong style={{ color: 'var(--green)', fontSize: 13.5 }}>{previewAnnex.title.toUpperCase()}</strong>
                {previewAnnex.clauses.map(cl => (
                  <div key={cl.number} className="con-sheet-clause">
                    <strong>{cl.number} {cl.title}</strong>
                    <p>{cl.body}</p>
                  </div>
                ))}
              </div>
            )}

            {previewHospitalityAnnex && (
              <div className="con-annex">
                <strong style={{ color: 'var(--green)', fontSize: 13.5 }}>{previewHospitalityAnnex.title.toUpperCase()}</strong>
                {previewHospitalityAnnex.clauses.map(cl => (
                  <div key={cl.number} className="con-sheet-clause">
                    <strong>{cl.number} {cl.title}</strong>
                    <p>{cl.body}</p>
                  </div>
                ))}
              </div>
            )}
          </article>
        </aside>
      </div>

      {/* Modal: Editar / Adicionar condição */}
      <ModalDialog
        open={clauseModal !== null}
        onClose={() => setClauseModal(null)}
        title={clauseModal?.index === null ? 'Adicionar condição livre' : 'Editar condição'}
        editable
        dirty={Boolean(cTitle || cBody)}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>
              Cancelar
            </button>
            <button type="submit" form="con-clause-form" className="button primary">
              Aplicar condição
            </button>
          </>
        }
      >
        <form id="con-clause-form" className="form-body" onSubmit={submitClauseModal}>
          {cErr && <p className="notice error" role="alert">{cErr}</p>}
          <label>
            Assunto no documento
            <select value={cGroup} onChange={e => setCGroup(e.target.value as ContractTopicKey)}>
              {data.topics.map(t => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Título da condição
            <input
              type="text"
              value={cTitle}
              onChange={e => setCTitle(e.target.value)}
              maxLength={160}
              required
            />
          </label>
          <label>
            Texto da condição
            <textarea
              rows={5}
              value={cBody}
              onChange={e => setCBody(e.target.value)}
              maxLength={4000}
              required
            />
          </label>
        </form>
      </ModalDialog>

      {/* Modal curto R4: Salvar como novo modelo (ADMIN Nine only) */}
      <ModalDialog
        open={saveModelOpen}
        onClose={() => setSaveModelOpen(false)}
        title="Salvar como novo modelo"
        subtitle="Cria um modelo reutilizável na biblioteca da organização sem alterar este contrato."
        editable
        dirty={Boolean(mName || mReviewed)}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>
              Cancelar
            </button>
            <button type="submit" form="con-save-model-form" className="button primary" disabled={pending}>
              {pending ? 'Salvando…' : 'Salvar modelo'}
            </button>
          </>
        }
      >
        <form id="con-save-model-form" className="form-body" onSubmit={submitSaveAsModel}>
          {mErr && <p className="notice error" role="alert">{mErr}</p>}
          <label>
            Nome do novo modelo
            <input
              type="text"
              value={mName}
              onChange={e => setMName(e.target.value)}
              placeholder="Ex.: Festival · Palco principal"
              maxLength={120}
              required
            />
          </label>
          <label>
            Tipo de evento
            <select value={mKind} onChange={e => setMKind(e.target.value as ContractEventKind)}>
              {(Object.keys(EVENT_KIND_LABELS) as ContractEventKind[]).map(k => (
                <option key={k} value={k}>
                  {EVENT_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <div className="sub-card" style={{ padding: '10px 12px' }}>
            <strong>{clauses.length} condições · {EVENT_KIND_LABELS[mKind]}</strong>
            <small className="muted">
              Dados do cliente, artista, data, local e valores NÃO são copiados como campos do modelo.
            </small>
          </div>
          <details className="prod-opt-details">
            <summary>Conferir textos que serão reutilizados</summary>
            <div className="stack">
              {clauses.map((c, i) => (
                <small key={i}>
                  <strong>{c.title}:</strong> {c.body}
                </small>
              ))}
            </div>
          </details>
          <label className="h-checkcard">
            <input
              type="checkbox"
              checked={mReviewed}
              onChange={e => setMReviewed(e.target.checked)}
              required
            />
            <span>Os textos estão prontos para reutilização em novos acordos.</span>
          </label>
        </form>
      </ModalDialog>

      {/* Modal: Registrar envio manual opcional */}
      <ModalDialog
        open={sendModalVersion !== null}
        onClose={() => setSendModalVersion(null)}
        title={sendModalVersion ? `Registrar envio manual · v${sendModalVersion.versionNumber}` : 'Registrar envio'}
        subtitle="Apenas informativo. Enviar a minuta não confirma o show."
        editable
        dirty={Boolean(sendNote)}
        footer={requestClose =>
          <>
            <button type="button" className="button" onClick={requestClose}>
              Cancelar
            </button>
            <button type="submit" form="con-send-form" className="button primary" disabled={pending}>
              {pending ? 'Registrando…' : 'Registrar envio'}
            </button>
          </>
        }
      >
        <form id="con-send-form" className="form-body" onSubmit={submitMarkSent}>
          <label>
            Canal ou observação
            <input
              type="text"
              value={sendNote}
              onChange={e => setSendNote(e.target.value)}
              maxLength={80}
            />
          </label>
        </form>
      </ModalDialog>
    </div>
  );
}
