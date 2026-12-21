import { Brand } from '@/ui/shared';
import { LoginForm } from '@/ui/login-form';

export default async function Login({ searchParams }: { searchParams: Promise<{ expired?: string; senha?: string }> }) {
  const { expired, senha } = await searchParams;
  return <main className="login">
    <section className="login-art" aria-label="Nine Shows">
      <Brand />
      <p className="login-motto">O show começa antes do palco.</p>
    </section>
    <section className="login-content">
      <div className="login-inner stack">
        <div><h1>Entre no seu ambiente.</h1><p className="subtitle">Acesse as equipes e os artistas que você acompanha.</p></div>
        <div className="panel inset stack">
          {expired && <p className="notice" role="status">Sua sessão terminou. Entre novamente para continuar.</p>}
          {senha === 'definida' && <p className="notice success" role="status">Senha definida com sucesso. Entre com seu e-mail e nova senha.</p>}
          <LoginForm />
        </div>
        <p className="muted">Ambiente de teste com dados fictícios.</p>
      </div>
    </section>
  </main>;
}
