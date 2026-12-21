'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

export function SetPasswordForm({ initialToken }: { initialToken: string }) {
  const router = useRouter();
  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!/^[a-f0-9]{64}$/.test(token.trim())) {
      setError('Código do link inválido. Solicite um novo link ao administrador.');
      return;
    }
    if (password.length < 10) {
      setError('A senha deve ter pelo menos 10 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('A confirmação da senha não confere.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/foundation/token-password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: token.trim(), password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof body?.message === 'string' ? body.message : 'Não foi possível definir a senha.');
        return;
      }
      router.push('/login?senha=definida');
      router.refresh();
    } catch {
      setError('Não foi possível conectar ao servidor.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      {!initialToken && (
        <label>
          Código do link descartável
          <input
            type="text"
            name="token"
            value={token}
            onChange={e => setToken(e.target.value)}
            placeholder="Cole o token recebido do administrador"
            autoComplete="off"
            required
          />
        </label>
      )}
      <label>
        Nova senha (mínimo 10 caracteres)
        <input
          type="password"
          name="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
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
          name="confirmPassword"
          value={confirm}
          onChange={e => setConfirm(e.target.value)}
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
          required
        />
      </label>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button type="submit" className="button primary" disabled={busy}>
        {busy ? 'Salvando senha…' : 'Definir senha'}
      </button>
    </form>
  );
}
