import { addCivilDays } from '@/domain/commercial';

export type StatusKey = 'CONFIRMED' | 'NEGOTIATION' | 'PARTIAL' | 'POSTPONED' | 'CANCELED' | 'EXPIRED' | 'HISTORICAL';

export const compositionOptions = [
  {
    value: 'GLOBAL',
    label: 'Valor total',
    hint: 'Valor combinado sem obrigar abertura prévia.',
  },
  {
    value: 'FEE',
    label: 'Só cachê',
    hint: 'Apenas cachê artístico nesta negociação.',
  },
  {
    value: 'BREAKDOWN',
    label: 'Cachê + logística',
    hint: 'Cachê e logística discriminados somando o total.',
  },
  {
    value: 'CLIENT_LOGISTICS',
    label: 'Cachê + logística pelo cliente',
    hint: 'Cachê fechado com logística assumida pelo contratante.',
  },
] as const;

export type CompositionValue = (typeof compositionOptions)[number]['value'];

export const compositionLabels: Record<CompositionValue, string> = {
  GLOBAL: 'Valor total',
  FEE: 'Só cachê',
  BREAKDOWN: 'Cachê + logística',
  CLIENT_LOGISTICS: 'Cachê + logística pelo cliente',
};

export const checkStatusLabels: Record<'PENDING' | 'CONFIRMED' | 'MISSING', string> = {
  PENDING: 'Sinal informado · aguardando conferência',
  CONFIRMED: 'Sinal conferido',
  MISSING: 'Sinal sem comprovante anexado',
};

export function statusMeta(status: string): { label: string; tone: string } {
  switch (status) {
    case 'CONFIRMED':
      return { label: 'Confirmado', tone: 'confirmed' };
    case 'PARTIAL':
      return { label: 'Parcialmente confirmado', tone: 'partial' };
    case 'NEGOTIATION':
      return { label: 'Em negociação', tone: 'negotiation' };
    case 'POSTPONED':
      return { label: 'Adiado', tone: 'postponed' };
    case 'CANCELED':
      return { label: 'Cancelado', tone: 'canceled' };
    case 'EXPIRED':
      return { label: 'Encerrada', tone: 'expired' };
    case 'HISTORICAL':
      return { label: 'Histórico', tone: 'canceled' };
    default:
      return { label: status, tone: 'negotiation' };
  }
}

export function formatMoney(centsStr: string | bigint | null | undefined): string {
  if (centsStr === null || centsStr === undefined || centsStr === '') return 'A definir';
  const cents = typeof centsStr === 'bigint' ? centsStr : BigInt(centsStr);
  const sign = cents < 0n ? '-' : '';
  const abs = cents < 0n ? -cents : cents;
  const reais = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  const intStr = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}R$ ${intStr},${frac}`;
}

export function centsToInput(centsStr: string | bigint | null | undefined): string {
  if (centsStr === null || centsStr === undefined || centsStr === '') return '';
  const cents = typeof centsStr === 'bigint' ? centsStr : BigInt(centsStr);
  const abs = cents < 0n ? -cents : cents;
  const reais = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${frac}`;
}

export function formatDateBr(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Data a definir';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatTimestampBr(iso: string): string {
  try {
    return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  } catch {
    return iso;
  }
}

export function formatShowTiming(
  commercialDate: string | null,
  clockTime: string | null,
  overnight: boolean,
  effectiveDate?: string | null,
): string {
  if (!commercialDate) return 'Data e horário a definir';
  const baseDate = formatDateBr(commercialDate);
  if (!clockTime) return `${baseDate} · Horário a definir`;
  if (overnight) {
    const resolvedEff = effectiveDate ?? addCivilDays(commercialDate, 1);
    return `${baseDate} · ${clockTime} (madrugada seguinte · ${formatDateBr(resolvedEff)})`;
  }
  return `${baseDate} · ${clockTime}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

export function normalizeSmartTime(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (/^\d{1,2}$/.test(trimmed)) {
    const h = Number(trimmed);
    if (h >= 0 && h <= 23) return `${String(h).padStart(2, '0')}:00`;
  }
  if (/^\d{3,4}$/.test(digitsOnly) && !trimmed.includes(':')) {
    const padded = digitsOnly.padStart(4, '0');
    const h = Number(padded.slice(0, 2));
    const m = Number(padded.slice(2, 4));
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  if (match) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return trimmed;
}

// S98: validação imediata de entradas numéricas (rejeita letras/notação científica/colagem inválida).
export function validateNumericTyping(raw: string, label: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/[a-zA-Z]/.test(trimmed.replace(/^R\$\s*/i, ''))) {
    return `${label}: informe apenas números, vírgula ou ponto.`;
  }
  if (/^-/.test(trimmed)) {
    return `${label}: não são aceitos valores negativos.`;
  }
  return null;
}

export function makeRequestId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export async function postCommand<T = Record<string, unknown>>(payload: Record<string, unknown>): Promise<T> {
  if (sending) throw new Error('Aguarde a confirmação da operação em andamento.');
  sending = true;
  try {
    const key = 'nine.pending.' + document.querySelector<HTMLElement>('[data-account]')?.dataset.account;
    const pending = sessionStorage.getItem(key);
    const intent = pending ?? crypto.randomUUID();
    const headers = { 'content-type': 'application/json', 'x-command-intent': intent };
    if (!pending) {
      sessionStorage.setItem(key, intent);
      const response = await fetch('/api/foundation/command', {
        method: 'POST', headers, body: JSON.stringify(payload),
      }).catch(() => null);
      const data = await response?.json().catch(() => null);
      if (response?.ok && data && typeof data === 'object') {
        sessionStorage.removeItem(key);
        return data as T;
      }
      if (response && response.status >= 400 && response.status < 500 && data?.message) {
        sessionStorage.removeItem(key);
        throw new Error(data.message);
      }
    }
    // Não reproduzir comandos nem guardar dados financeiros no navegador.
    const check = await fetch('/api/foundation/reconcile', { method: 'POST', headers }).catch(() => null);
    const result = check?.ok ? await check.json().catch(() => null) : null;
    if (typeof result?.committed !== 'boolean') {
      throw new Error('Não foi possível confirmar o envio. Ao tentar novamente, vamos conferir a operação anterior antes de enviar qualquer alteração.');
    }
    sessionStorage.removeItem(key);
    if (result.committed) {
      // Estes fluxos buscam a ficha novamente e não dependem do corpo perdido.
      if (!pending && /^(finance|production|evidence|show)\./.test(String(payload.action))) {
        return { ok: true } as T;
      }
      throw new Error('A operação anterior já foi salva. Nenhuma alteração adicional foi enviada. Confira a ficha antes de iniciar outra operação.');
    }
    throw new Error('Não foi possível confirmar o envio. Nada foi gravado. Confira os dados e tente novamente.');
  } finally {
    sending = false;
  }
}

let sending = false;

export async function sendCommand<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown>,
): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  try {
    const data = await postCommand<T>({ action, ...payload });
    return { ok: true, data };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Não foi possível concluir a ação.' };
  }
}

export async function uploadPrivateDocument(
  dealId: string,
  kind: 'CONTRACT_SIGNED' | 'SIGNAL_PROOF',
  file: File,
  context: string | null,
): Promise<{ id: string; originalName: string; byteSize: number; sha256: string; version: number }> {
  const form = new FormData();
  form.set('dealId', dealId);
  form.set('kind', kind);
  if (context) form.set('context', context);
  form.set('file', file);
  const res = await fetch('/api/foundation/documents', {
    method: 'POST',
    body: form,
  });
  const body = (await res.json().catch(() => ({}))) as {
    id?: string;
    originalName?: string;
    byteSize?: number;
    sha256?: string;
    version?: number;
    message?: string;
  };
  if (!res.ok || !body.id) {
    throw new Error(body.message ?? 'Não foi possível enviar o arquivo privado.');
  }
  return {
    id: body.id,
    originalName: body.originalName ?? file.name,
    byteSize: body.byteSize ?? file.size,
    sha256: body.sha256 ?? '',
    version: body.version ?? 1,
  };
}

export async function uploadProductionProof(
  showId: string,
  file: File,
  context: string | null,
): Promise<{ id: string; originalName: string; byteSize: number; sha256: string; version: number }> {
  const form = new FormData();
  form.set('showId', showId);
  form.set('kind', 'PRODUCTION_PROOF');
  if (context) form.set('context', context);
  form.set('file', file);
  const res = await fetch('/api/foundation/documents', {
    method: 'POST',
    body: form,
  });
  const body = (await res.json().catch(() => ({}))) as {
    id?: string;
    originalName?: string;
    byteSize?: number;
    sha256?: string;
    version?: number;
    message?: string;
  };
  if (!res.ok || !body.id) {
    throw new Error(body.message ?? 'Não foi possível enviar o comprovante de despesa.');
  }
  return {
    id: body.id,
    originalName: body.originalName ?? file.name,
    byteSize: body.byteSize ?? file.size,
    sha256: body.sha256 ?? '',
    version: body.version ?? 1,
  };
}

export async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', 'true');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
