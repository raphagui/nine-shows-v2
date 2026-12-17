'use client';
import { Heading } from '@/ui/shared';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="wrap">
    <Heading title="O serviço está indisponível" detail="Aguarde um instante e tente abrir a página novamente." />
    <button className="button primary" type="button" onClick={reset}>Tentar novamente</button>
  </main>;
}
