'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { DraftLink } from './draft-link';

type Fields = Record<string, string | number | boolean | null | string[]>;
type Props = {
  children?: ReactNode;
  endpoint?: 'login' | 'logout' | 'command';
  action?: string;
  fixed?: Fields;
  dataFields?: boolean;
  next: string;
  label: string;
  success?: string;
  className?: string;
  quiet?: boolean;
  protect?: boolean;
  cancel?: string;
};

function fieldsOf(form: HTMLFormElement) {
  const data = new FormData(form);
  const values: Fields = {};
  data.forEach((value, key) => {
    if (typeof value !== 'string') return;
    if (key === 'active') values[key] = value === 'true';
    else if (key === 'artistIds') values[key] = data.getAll(key).map(String);
    else if (['teamId', 'personId'].includes(key)) values[key] = value || null;
    else values[key] = value;
  });
  return values;
}

export function ActionForm({
  children, endpoint = 'command', action, fixed, dataFields, next, label, success, className,
  quiet, protect = true, cancel,
}: Props) {
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!protect || !dirty || leaving) return;
    function onLeave(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    function resetDraft() { setDirty(false); }
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('nine:draft-discarded', resetDraft);
    return () => {
      window.removeEventListener('beforeunload', onLeave);
      document.removeEventListener('nine:draft-discarded', resetDraft);
    };
  }, [dirty, leaving, protect]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (document.querySelectorAll('[data-draft="true"]').length > (dirty && protect ? 1 : 0) &&
        !window.confirm('Há outro preenchimento em andamento. Deseja continuar?')) return;
    const values = fieldsOf(event.currentTarget);
    if (action === 'membership.set' && !values.artistIds) values.artistIds = [];
    const { teamId, ...catalog } = values;
    const request = dataFields
      ? { ...(teamId ? { teamId } : {}), ...fixed, action, data: catalog }
      : { ...values, ...fixed, ...(action ? { action } : {}) };
    setError('');
    setPending(true);
    try {
      const result = await fetch('/api/foundation/' + endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request),
      });
      const body: { message?: string; id?: string } = await result.json();
      if (!result.ok) {
        setError(body.message ?? 'Não foi possível salvar. Tente novamente.');
        return;
      }
      const destination = new URL(next.replace('{id}', body.id ?? ''), window.location.origin);
      if (success) destination.searchParams.set('salvo', success);
      setLeaving(true);
      setDirty(false);
      document.dispatchEvent(new Event('nine:draft-discarded'));
      // Wait for React to remove this form's beforeunload listener before leaving.
      window.setTimeout(() => window.location.assign(destination.pathname + destination.search), 50);
    } catch {
      setError('Não foi possível conectar. Seus dados preenchidos continuam aqui.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={className} data-draft={protect && dirty && !leaving} method="post" onSubmit={submit} onChange={() => setDirty(true)}>
      <fieldset disabled={pending || leaving} className="form-body">
        {children}
        {!!error && <p className="notice error" role="alert">{error}</p>}
        <div className="actions">
          <button className={quiet ? 'button' : 'button primary'} type="submit">{pending ? 'Aguarde…' : label}</button>
          {cancel && <DraftLink className="button" href={cancel}>Cancelar</DraftLink>}
        </div>
      </fieldset>
    </form>
  );
}
