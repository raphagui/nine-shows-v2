'use client';

import { useState } from 'react';

export default function Page() {
  const [status, setStatus] = useState('Consultar servidor local');
  return (
    <main>
      <h1>Nine Shows 2.0 · laboratório E6.5</h1>
      <button onClick={async () => {
        const response = await fetch('/api/lab?view=health');
        setStatus(response.ok ? 'Servidor respondeu' : 'Servidor indisponível');
      }}>Consultar servidor</button>
      <p role="status">{status}</p>
    </main>
  );
}
