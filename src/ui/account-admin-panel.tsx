'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { sendCommand } from './format';

export function AccountAdminPanel({
  context,
  personId,
  account,
  activeSessionsCount,
}: {
  context: string | null;
  personId: string;
  account: {
    id: string;
    email: string;
    active: boolean;
    lifecycleStatus: string;
    nineAdmin: boolean;
    passwordSetAt: string | null;
  } | null;
  activeSessionsCount: number;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [issuedLink, setIssuedLink] = useState<{ path: string; purpose: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleProvision(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy('provision');
    setError('');
    setNotice('');
    const res = await sendCommand('account.provision', {
      context,
      personId,
      email: email.trim(),
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    const payload = res.data as { setupPath?: string; purpose?: string; expiresAt?: string } | undefined;
    if (payload?.setupPath) {
      setIssuedLink({
        path: payload.setupPath,
        purpose: payload.purpose ?? 'INVITE',
        expiresAt: payload.expiresAt ?? '',
      });
    }
    setEmail('');
    setNotice('Conta criada em modo pendente. Entregue o link descartável abaixo uma única vez para a pessoa definir a própria senha.');
    router.refresh();
  }

  async function handleResetToken() {
    if (!account || busy) return;
    setBusy('reset');
    setError('');
    setNotice('');
    const res = await sendCommand('account.resetToken.create', {
      context,
      accountId: account.id,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    const payload = res.data as { setupPath?: string; purpose?: string; expiresAt?: string } | undefined;
    if (payload?.setupPath) {
      setIssuedLink({
        path: payload.setupPath,
        purpose: payload.purpose ?? 'RESET',
        expiresAt: payload.expiresAt ?? '',
      });
    }
    setNotice('Link descartável gerado. Ele só é exibido agora e expira automaticamente após o uso.');
    router.refresh();
  }

  async function handleRevokeSessions() {
    if (!account || busy) return;
    setBusy('revoke');
    setError('');
    setNotice('');
    const res = await sendCommand('account.sessions.revoke', {
      context,
      accountId: account.id,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    const payload = res.data as { revokedCount?: number } | undefined;
    const count = Number(payload?.revokedCount ?? 0);
    setNotice(
      count > 0
        ? `${count} ${count === 1 ? 'sessão encerrada' : 'sessões encerradas'} com sucesso.`
        : 'Nenhuma sessão aberta encontrada para esta conta.',
    );
    router.refresh();
  }

  async function copyLink() {
    if (!issuedLink) return;
    const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${issuedLink.path}` : issuedLink.path;
    await navigator.clipboard?.writeText(fullUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="stack">
      {error && <p className="notice error" role="alert">{error}</p>}
      {notice && <p className="notice success" role="status">{notice}</p>}

      {issuedLink && (
        <div className="h-alert-banner stack" role="status">
          <strong>
            Link descartável ({issuedLink.purpose === 'INVITE' ? 'Convite inicial' : 'Redefinição de senha'}) — exibido uma única vez
          </strong>
          <code style={{ wordBreak: 'break-all' }}>{issuedLink.path}</code>
          <div className="actions">
            <button type="button" className="button small" onClick={copyLink}>
              {copied ? 'Copiado!' : 'Copiar link completo'}
            </button>
            <button type="button" className="button small quiet" onClick={() => setIssuedLink(null)}>
              Ocultar link
            </button>
          </div>
        </div>
      )}

      {!account ? (
        <form className="stack" onSubmit={handleProvision}>
          <div className="fields grid">
            <label>
              E-mail para criar conta de acesso
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="nome@equipe.example"
                required
              />
            </label>
          </div>
          <div className="actions">
            <button type="submit" className="button primary small" disabled={busy !== null}>
              {busy === 'provision' ? 'Criando conta…' : 'Criar conta e gerar link de convite'}
            </button>
          </div>
          <small className="muted">
            O convite nunca concede perfil ADMIN Nine e não armazena senha temporária em texto claro.
          </small>
        </form>
      ) : (
        <div className="actions">
          {!account.nineAdmin &&
            (account.lifecycleStatus === 'PENDING_INVITE' ||
              (account.active && account.lifecycleStatus === 'ACTIVE')) && (
              <button type="button" className="button small" disabled={busy !== null} onClick={handleResetToken}>
                {busy === 'reset'
                  ? 'Gerando link…'
                  : account.lifecycleStatus === 'PENDING_INVITE'
                    ? 'Reemitir link de convite'
                    : 'Gerar link de redefinição de senha'}
              </button>
            )}
          {!account.nineAdmin && account.lifecycleStatus === 'DISABLED' && (
            <small className="muted">
              Conta bloqueada: reative a conta explicitamente antes de emitir um link de acesso.
            </small>
          )}
          {!account.nineAdmin && (
            <button type="button" className="button small quiet" disabled={busy !== null} onClick={handleRevokeSessions}>
              {busy === 'revoke'
                ? 'Encerrando…'
                : `Encerrar sessões abertas (${activeSessionsCount})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
