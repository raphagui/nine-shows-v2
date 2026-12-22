'use client';

import { useState, type FormEvent } from 'react';
import { usePathname } from 'next/navigation';
import { postCommand } from './format';
import { ModalDialog } from './modal-dialog';

export function FeedbackDialogTrigger({ context }: { context: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<'BUG' | 'SUGGESTION' | 'DOUBT'>('SUGGESTION');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setError('Informe um título breve e a descrição do relato.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await postCommand({
        action: 'feedback.create',
        context,
        category,
        title: title.trim(),
        description: description.trim(),
        routePath: pathname || '/',
      });
      setTitle('');
      setDescription('');
      setNotice('Relato registrado no ambiente local. Você pode acompanhar o retorno em Meu perfil.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar o relato.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="button small quiet"
        onClick={() => {
          setNotice('');
          setError('');
          setOpen(true);
        }}
      >
        Relatar problema / sugestão
      </button>

      <ModalDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Enviar sugestão ou relatar problema"
        subtitle="Registro interno local — não informe senhas, chaves Pix ou dados confidenciais de terceiros."
        footer={requestClose => (
          <>
            <button type="button" className="button" onClick={requestClose}>Fechar</button>
            <button type="submit" form="m-feedback" className="button primary" disabled={busy}>
              {busy ? 'Enviando…' : 'Enviar relato'}
            </button>
          </>
        )}
      >
        <form id="m-feedback" className="form-body" onSubmit={submit}>
          {notice && <p className="notice success" role="status">{notice}</p>}
          {error && <p className="notice error" role="alert">{error}</p>}
          <label>
            Tipo de relato
            <select
              value={category}
              onChange={e => setCategory(e.target.value as 'BUG' | 'SUGGESTION' | 'DOUBT')}
            >
              <option value="SUGGESTION">Sugestão de melhoria</option>
              <option value="BUG">Problema encontrado</option>
              <option value="DOUBT">Dúvida de uso</option>
            </select>
          </label>
          <label>
            Resumo *
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Ex.: Filtro de cidade não exibiu opção esperada"
              maxLength={160}
              required
            />
          </label>
          <label>
            Detalhes *
            <textarea
              rows={4}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Conte o que você tentou fazer e o que aconteceu."
              maxLength={2000}
              required
            />
          </label>
          <small className="muted">
            Apenas o caminho saneado da tela atual ({(pathname || '/').replace(/[0-9a-f-]{36}/gi, ':id')}) e a versão do sistema acompanham o relato. Nenhum dado de Show ou cliente é coletado automaticamente.
          </small>
        </form>
      </ModalDialog>
    </>
  );
}
