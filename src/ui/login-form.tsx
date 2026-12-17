'use client';

import { useState } from 'react';
import { ActionForm } from './action-form';

export function LoginForm() {
  const [shown, setShown] = useState(false);
  return (
    <ActionForm endpoint="login" next="/inicio" label="Entrar" protect={false}>
      <label>E-mail <input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
      <label htmlFor="login-password">Senha</label>
      <div className="password-entry">
        <input id="login-password" name="password" type={shown ? 'text' : 'password'} autoComplete="current-password" maxLength={256} required />
        <button type="button" className="button" onClick={() => setShown(!shown)}>{shown ? 'Ocultar senha' : 'Mostrar senha'}</button>
      </div>
    </ActionForm>
  );
}
