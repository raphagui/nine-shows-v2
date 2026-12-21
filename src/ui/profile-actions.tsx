'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { sendCommand } from './format';

export function ProfileSecurityActions({
  context,
  otherSessionsCount,
}: {
  context: string | null;
  otherSessionsCount: number;
}) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (newPassword.length < 10) {
      setFeedback({ kind: 'error', text: 'A nova senha deve ter pelo menos 10 caracteres.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ kind: 'error', text: 'A confirmação da nova senha não confere.' });
      return;
    }
    setBusy('password');
    setFeedback(null);
    const res = await sendCommand('account.password.change', {
      context,
      currentPassword,
      newPassword,
    });
    setBusy(null);
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.message });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setFeedback({ kind: 'ok', text: 'Senha alterada com sucesso. Eventuais outras sessões abertas foram encerradas.' });
    router.refresh();
  }

  async function handleRevokeOthers() {
    if (busy) return;
    setBusy('revoke');
    setFeedback(null);
    const res = await sendCommand('account.sessions.revoke', {
      context,
      includeCurrent: false,
    });
    setBusy(null);
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.message });
      return;
    }
    setFeedback({ kind: 'ok', text: 'Outras sessões da sua conta foram encerradas.' });
    router.refresh();
  }

  return (
    <div className="stack">
      {feedback && (
        <p className={`notice ${feedback.kind === 'ok' ? 'success' : 'error'}`} role="status">
          {feedback.text}
        </p>
      )}
      {otherSessionsCount > 0 && (
        <div className="setting-row">
          <div>
            <strong>Sessões em outros dispositivos ({otherSessionsCount})</strong>
            <small className="muted">Mantém apenas esta sessão aberta e revoga as demais imediatamente.</small>
          </div>
          <button type="button" className="button small" disabled={busy !== null} onClick={handleRevokeOthers}>
            {busy === 'revoke' ? 'Encerrando…' : 'Encerrar outras sessões'}
          </button>
        </div>
      )}
      <form className="stack" onSubmit={handleChangePassword}>
        <h3>Alterar minha senha</h3>
        <div className="fields grid">
          <label>
            Senha atual
            <input
              type="password"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <label>
            Nova senha (mínimo 10 caracteres)
            <input
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            Confirmar nova senha
            <input
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
              required
            />
          </label>
        </div>
        <div className="actions">
          <button type="submit" className="button primary" disabled={busy !== null}>
            {busy === 'password' ? 'Salvando…' : 'Atualizar senha'}
          </button>
        </div>
      </form>
    </div>
  );
}
