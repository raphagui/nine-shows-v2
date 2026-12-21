import Link from 'next/link';
import { Brand } from '@/ui/shared';
import { SetPasswordForm } from '@/ui/set-password-form';

export const dynamic = 'force-dynamic';

export default async function DefinirSenhaPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="login">
      <section className="login-art" aria-label="Nine Shows">
        <Brand />
        <p className="login-motto">O show começa antes do palco.</p>
      </section>
      <section className="login-content">
        <div className="login-inner stack">
          <div>
            <h1>Definir nova senha</h1>
            <p className="subtitle">
              Link descartável de uso único. Após salvar, você poderá entrar normalmente com seu e-mail.
            </p>
          </div>
          <div className="panel inset stack">
            <SetPasswordForm initialToken={typeof token === 'string' ? token : ''} />
          </div>
          <p className="muted">
            <Link href="/login">Voltar para o login</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
