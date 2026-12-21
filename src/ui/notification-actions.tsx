'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

async function sendCommand(payload: Record<string, unknown>) {
  const res = await fetch('/api/foundation/command', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof body?.message === 'string' ? body.message : 'Não foi possível concluir a ação.');
  return body;
}

export function NotificationReadButton({
  context,
  eventKey,
  read,
}: {
  context: string | null;
  eventKey: string;
  read: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <span>
      <button
        type="button"
        className={read ? 'button small quiet' : 'button small'}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await sendCommand({ action: 'notification.read', context, eventKey, read: !read });
            router.refresh();
          } catch (e) {
            setErr(e instanceof Error ? e.message : 'Falha ao atualizar.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Salvando...' : read ? 'Marcar não lida' : 'Marcar lida'}
      </button>
      {err && <small className="error-text" role="alert"> {err}</small>}
    </span>
  );
}

export function NotificationToolbarActions({
  context,
  hasUnread,
  isAdmin = false,
}: {
  context: string | null;
  hasUnread: boolean;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
      {hasUnread && (
        <button
          type="button"
          className="button small quiet"
          disabled={busy !== null}
          onClick={async () => {
            setBusy('readAll');
            setFeedback(null);
            try {
              await sendCommand({ action: 'notification.readAll', context });
              setFeedback('Avisos marcados como lidos (pendências operacionais preservadas).');
              router.refresh();
            } catch (e) {
              setFeedback(e instanceof Error ? e.message : 'Falha ao marcar.');
            } finally {
              setBusy(null);
            }
          }}
        >
          {busy === 'readAll' ? 'Marcando...' : 'Marcar todas como lidas'}
        </button>
      )}
      {isAdmin && (
        <button
          type="button"
          className="button small quiet"
          disabled={busy !== null}
          onClick={async () => {
            setBusy('sync');
            setFeedback(null);
            try {
              const res = await sendCommand({ action: 'notification.syncMock', context });
              const sentCount = Number(res.sent ?? 0);
              const skipCount = Number(res.skippedExisting ?? 0);
              const failCount = Number(res.failed ?? 0);
              setFeedback(
                `Ensaio local: ${sentCount} ${sentCount === 1 ? 'enviado' : 'enviados'}, ${skipCount} ${skipCount === 1 ? 'já processado' : 'já processados'}, ${failCount} ${failCount === 1 ? 'falha' : 'falhas'}.`,
              );
              router.refresh();
            } catch (e) {
              setFeedback(e instanceof Error ? e.message : 'Falha no ensaio local.');
            } finally {
              setBusy(null);
            }
          }}
        >
          {busy === 'sync' ? 'Sincronizando...' : 'Sincronizar outbox local (mock)'}
        </button>
      )}
      {feedback && <small className="muted" role="status">{feedback}</small>}
    </div>
  );
}

export function NotificationRetryButton({
  context,
  eventKey,
}: {
  context: string | null;
  eventKey: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      className="button small quiet"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await sendCommand({ action: 'notification.retryMock', context, eventKey });
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? 'Retentando...' : 'Retentar envio (mock)'}
    </button>
  );
}
