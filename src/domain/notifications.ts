/**
 * Domínio puro de notificações e ações contextuais (NT01-NT05 / D09.2 / UX-03B R1).
 *
 * Princípios:
 * - Lida/não lida é estado do usuário e NUNCA resolve o fato operacional.
 * - Pendência operacional é derivada do estado canônico e desaparece quando resolvida.
 * - Deduplicação por (evento, pessoa, ação, contexto) mesmo com múltiplos papéis.
 * - Payload de e-mail mock é mínimo: sem Pix, documento, contatos privados, segredos ou valores de terceiros.
 * - Nenhum lembrete de resultado negativo anterior (V55).
 */

export type NotificationCategory =
  | 'COMMERCIAL'
  | 'PRODUCTION'
  | 'FINANCE'
  | 'ARTIST'
  | 'TEAM_FEE';

export type NotificationUrgency = 'urgent' | 'action' | 'info';

export type NotificationDeliveryStatus =
  | 'PENDING'
  | 'SENT_MOCK'
  | 'FAILED'
  | 'SKIPPED_REVOKED'
  | null;

export type NotificationCandidate = Readonly<{
  eventKey: string;
  category: NotificationCategory;
  urgency: NotificationUrgency;
  title: string;
  contextLabel: string;
  reason: string;
  actorName: string | null;
  occurredAt: string | null;
  dueDate: string | null;
  href: string | null;
  resolved: boolean;
  /** Código curto seguro para e-mail mock (sem valores monetários de terceiros, Pix ou documentos). */
  safeEmailSubject: string;
  safeEmailSummary: string;
}>;

export type NotificationItem = NotificationCandidate & Readonly<{
  read: boolean;
  deliveryStatus: NotificationDeliveryStatus;
  deliveryAttempts: number;
  deliveryError: string | null;
}>;

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  COMMERCIAL: 'Comercial',
  PRODUCTION: 'Produção',
  FINANCE: 'Financeiro',
  ARTIST: 'Artista',
  TEAM_FEE: 'Taxa externa',
};

export const NOTIFICATION_URGENCY_LABELS: Record<NotificationUrgency, string> = {
  urgent: 'Urgente',
  action: 'Ação pendente',
  info: 'Ciência',
};

const URGENCY_RANK: Record<NotificationUrgency, number> = {
  urgent: 0,
  action: 1,
  info: 2,
};

const SENSITIVE_PATTERN = /\b(pix|cpf|cnpj|chave|token|senha|password|secret|bearer|hash|documento|rg)\b/i;

/**
 * Deduplica candidatos gerados por múltiplos papéis/contextos da mesma pessoa.
 * Mantém a versão mais acionável (não resolvida > resolvida; urgente > ação > ciência; link presente > nulo).
 */
export function dedupAndRankCandidates(candidates: readonly NotificationCandidate[]): NotificationCandidate[] {
  const byKey = new Map<string, NotificationCandidate>();
  for (const cand of candidates) {
    const prev = byKey.get(cand.eventKey);
    if (!prev) {
      byKey.set(cand.eventKey, cand);
      continue;
    }
    const prevScore = (prev.resolved ? 10 : 0) + URGENCY_RANK[prev.urgency] + (prev.href ? 0 : 1);
    const nextScore = (cand.resolved ? 10 : 0) + URGENCY_RANK[cand.urgency] + (cand.href ? 0 : 1);
    if (nextScore < prevScore) {
      byKey.set(cand.eventKey, cand);
    }
  }
  return [...byKey.values()].sort((a, b) => {
    if (a.resolved !== b.resolved) return a.resolved ? 1 : -1;
    if (URGENCY_RANK[a.urgency] !== URGENCY_RANK[b.urgency]) {
      return URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    }
    const dateA = a.dueDate ?? a.occurredAt ?? '';
    const dateB = b.dueDate ?? b.occurredAt ?? '';
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    return a.eventKey.localeCompare(b.eventKey);
  });
}

/**
 * Constrói payload mínimo e sanitizado para o ensaio local de e-mail (EMAIL_MOCK).
 * Remove valores em BRL, chaves Pix, CPF/CNPJ, tokens ou dados sensíveis de terceiros.
 */
export function buildSafeMockEmailPayload(candidate: NotificationCandidate): {
  subject: string;
  summary: string;
  linkPath: string;
  category: NotificationCategory;
  urgency: NotificationUrgency;
  redacted: boolean;
} {
  const scrub = (raw: string, fallback: string, maxLen: number): { text: string; redacted: boolean } => {
    let text = raw.replace(/\s+/g, ' ').trim();
    let redacted = false;
    // Remove eventuais valores monetários explícitos e e-mails para manter payload mínimo.
    if (/R\$\s*[\d.,]+/i.test(text)) {
      text = text.replace(/R\$\s*[\d.,]+/gi, '[valor protegido]');
      redacted = true;
    }
    if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) {
      text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[e-mail protegido]');
      redacted = true;
    }
    if (SENSITIVE_PATTERN.test(text)) {
      text = fallback;
      redacted = true;
    }
    return { text: (text || fallback).slice(0, maxLen), redacted };
  };

  const subj = scrub(candidate.safeEmailSubject, 'Atualização pendente no Nine Shows', 150);
  const sum = scrub(
    candidate.safeEmailSummary,
    'Há uma atualização autorizada aguardando verificação no sistema.',
    220,
  );
  const linkPath = candidate.href && candidate.href.startsWith('/') && !candidate.href.startsWith('//')
    ? candidate.href.slice(0, 195)
    : '/notificacoes';

  return {
    subject: subj.text,
    summary: sum.text,
    linkPath,
    category: candidate.category,
    urgency: candidate.urgency,
    redacted: subj.redacted || sum.redacted,
  };
}

export function filterNotifications(
  items: readonly NotificationItem[],
  opts: {
    filter?: string | null;
    category?: string | null;
    q?: string | null;
  },
): NotificationItem[] {
  const filter = opts.filter ?? 'all';
  const category = opts.category && opts.category !== 'all' ? opts.category : null;
  const q = (opts.q ?? '').trim().toLowerCase();

  return items.filter(item => {
    if (filter === 'unread' && item.read) return false;
    if (filter === 'pending' && item.resolved) return false;
    if (filter === 'urgent' && (item.resolved || item.urgency !== 'urgent')) return false;
    if (category && item.category !== category) return false;
    if (q) {
      const hay = `${item.title} ${item.contextLabel} ${item.reason} ${item.actorName ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// A10: um aviso operacional não define a titularidade de um livro anterior.
export function financeNotificationTeam(show: {
  financeMode: 'UNASSIGNED' | 'NONE' | 'INTERNAL' | 'EXTERNAL';
  financeTeamId: string | null;
  artistTeamId: string;
}): string | null {
  if (show.financeMode === 'NONE') return null;
  if (show.financeMode === 'UNASSIGNED') return show.financeTeamId ?? show.artistTeamId;
  return show.financeTeamId;
}

export function deliveryForReview<T extends { teamId: string }>(
  show: Parameters<typeof financeNotificationTeam>[0],
  deliveries: readonly T[],
) {
  const team = financeNotificationTeam(show);
  return deliveries.find(delivery => delivery.teamId === team) ?? null;
}
