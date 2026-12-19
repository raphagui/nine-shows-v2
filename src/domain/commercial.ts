// Regras puras derivadas de E5/S80, S81, S82, S92, S97, S99, HARM-C01/C02/G1/H01 e D01–D05.
// Sem persistência, efeitos colaterais ou caixa.

export const PERCENT_SCALE = 1_000_000n; // 100%, com quatro casas decimais de percentual.
export const MAX_CENTS = 999_999_999_999_99n; // R$ 999.999.999.999,99 (exato em BigInt e BIGINT MariaDB).
const PROXIMITY_MINUTES = 180;

export type PlannedInstallment = Readonly<{ amount: bigint | null; percent: bigint | null }>;

export type PricingComposition = 'GLOBAL' | 'FEE' | 'BREAKDOWN' | 'CLIENT_LOGISTICS';
export type DealPriceMode = 'PACKAGE' | 'INDIVIDUAL';

export const COMPOSITION_LABELS: Record<PricingComposition, string> = {
  GLOBAL: 'Valor total',
  FEE: 'Somente cachê',
  BREAKDOWN: 'Cachê + logística',
  CLIENT_LOGISTICS: 'Logística por conta do contratante',
};

export const PHASE_LABELS: Record<'ACTIVE' | 'POSTPONED' | 'CANCELED' | 'EXPIRED' | 'HISTORICAL', string> = {
  ACTIVE: 'Ativo',
  POSTPONED: 'Adiado',
  CANCELED: 'Cancelado',
  EXPIRED: 'Não concretizado',
  HISTORICAL: 'Fechamento histórico',
};

export function installmentLimits(items: readonly PlannedInstallment[], total: bigint | null) {
  if (total !== null && total < 0n) throw new RangeError('Valor negociado inválido.');
  let sum = 0n;
  let percentSum = 0n;
  for (const item of items) {
    if ((item.amount !== null && item.amount < 0n) || (item.percent !== null && item.percent < 0n)) {
      throw new RangeError('Valor ou percentual de parcela inválido.');
    }
    sum += item.amount ?? 0n;
    percentSum += item.percent ?? 0n;
  }
  const excess = total !== null && sum > total ? sum - total : 0n;
  const percentExcess = percentSum > PERCENT_SCALE ? percentSum - PERCENT_SCALE : 0n;
  return {
    sum, percentSum, excess, percentExcess,
    overLimit: excess > 0n || percentExcess > 0n,
    unplanned: total === null ? null : total > sum ? total - sum : 0n,
  };
}

// S97: uma divergência herdada pode permanecer intacta ou ser reduzida.
// Não concede permissão para edição nem substitui a conciliação de fatos financeiros.
export function allowsInstallmentRevision(
  next: readonly PlannedInstallment[], total: bigint | null,
  previous: readonly PlannedInstallment[], priorTotal: bigint | null,
) {
  const current = installmentLimits(next, total);
  if (!current.overLimit) return true;
  const prior = installmentLimits(previous, priorTotal);
  if (!prior.overLimit || current.excess > prior.excess || current.percentExcess > prior.percentExcess) return false;
  if (current.excess < prior.excess || current.percentExcess < prior.percentExcess) return true;
  return total === priorTotal && next.length === previous.length && next.every((item, i) =>
    item.amount === previous[i].amount && item.percent === previous[i].percent);
}

export function amountFromPercent(total: bigint | null, percent: bigint | null): bigint | null {
  if ((total !== null && total < 0n) || (percent !== null && percent < 0n)) throw new RangeError('Valor inválido.');
  if (total === null || percent === null) return null;
  return (total * percent + PERCENT_SCALE / 2n) / PERCENT_SCALE;
}

export function isCivilDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(value + 'T12:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isClockTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function suggestsOvernight(time: string | null): boolean {
  return time !== null && isClockTime(time) && time < '07:00';
}

export function effectiveCivilDate(date: string | null, time: string | null, overnight: boolean): string | null {
  if (date !== null && !isCivilDate(date)) throw new RangeError('Data do evento inválida.');
  if (time !== null && (!isClockTime(time) || date === null)) throw new RangeError('Horário ou data inválidos.');
  if (!overnight || date === null || time === null) return date;
  const next = new Date(date + 'T12:00:00Z');
  next.setUTCDate(next.getUTCDate() + 1);
  const result = next.toISOString().slice(0, 10);
  if (!isCivilDate(result)) throw new RangeError('Data efetiva fora do intervalo.');
  return result;
}

// ============================================================================
// Conversão textual, formatação e serialização explícita de centavos / percentuais
// ============================================================================

const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatCents(value: bigint | null | undefined, emptyLabel = 'A definir'): string {
  if (value === null || value === undefined) return emptyLabel;
  if (value < 0n) return '−' + formatCents(-value, emptyLabel);
  const fraction = String(value % 100n).padStart(2, '0');
  return brlFormatter
    .formatToParts(value / 100n)
    .map(part => (part.type === 'fraction' ? fraction : part.value))
    .join('');
}

export function formatCentsInput(value: bigint | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (value < 0n) throw new RangeError('Valor negativo não permitido na entrada.');
  const units = (value / 100n).toString();
  const grouped = units.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const fraction = String(value % 100n).padStart(2, '0');
  return `${grouped},${fraction}`;
}

export function parseCents(value: string | bigint | null | undefined, label = 'Valor'): bigint | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') {
    if (value < 0n || value > MAX_CENTS) throw new RangeError(`${label} fora do intervalo permitido.`);
    return value;
  }
  const text = value.trim();
  if (!text) return null;
  const grouped = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text);
  const raw = (grouped ? text.replaceAll('.', '') : text).replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new RangeError(`${label} deve ter até duas casas decimais.`);
  }
  const [units, decimals = ''] = raw.split('.');
  const total = BigInt(units) * 100n + BigInt(decimals.padEnd(2, '0'));
  if (total > MAX_CENTS) throw new RangeError(`${label} excede o limite permitido.`);
  return total;
}

export function serializeBigInt(value: bigint | null | undefined): string | null {
  return value === null || value === undefined ? null : value.toString();
}

export function deserializeCents(value: string | null | undefined, label = 'Valor'): bigint | null {
  if (value === null || value === undefined || value === '') return null;
  if (!/^\d+$/.test(value)) throw new RangeError(`${label} serializado inválido.`);
  const parsed = BigInt(value);
  if (parsed > MAX_CENTS) throw new RangeError(`${label} excede o limite permitido.`);
  return parsed;
}

export function parsePercentUnits(value: string | bigint | null | undefined): bigint | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') {
    if (value < 0n || value > PERCENT_SCALE) throw new RangeError('Percentual deve ficar entre 0% e 100%.');
    return value;
  }
  const text = value.trim();
  if (!text) return null;
  const match = /^(\d+)(?:[,.](\d{1,4}))?$/.exec(text);
  if (!match) throw new RangeError('Informe um percentual com até quatro casas decimais.');
  const units = BigInt(match[1]) * 10_000n + BigInt((match[2] ?? '').padEnd(4, '0'));
  if (units > PERCENT_SCALE * 100n) throw new RangeError('Percentual excede o limite permitido.');
  return units;
}

export function formatPercentUnits(units: bigint | null | undefined): string {
  if (units === null || units === undefined) return '';
  const decimals = String(units % 10_000n).padStart(4, '0').replace(/0+$/, '');
  return `${units / 10_000n}${decimals ? ',' + decimals : ''}`;
}

export function shareOfTotal(amount: bigint | null, total: bigint | null): bigint | null {
  if (amount === null || total === null || total <= 0n) return null;
  return (amount * PERCENT_SCALE + total / 2n) / total;
}

// ============================================================================
// Data e hora civil (S80 / S89)
// ============================================================================

export function addCivilDays(date: string, days: number): string {
  if (!isCivilDate(date)) throw new RangeError('Data inválida.');
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  const result = d.toISOString().slice(0, 10);
  if (!isCivilDate(result)) throw new RangeError('Data fora do intervalo.');
  return result;
}

export function parseCivilDate(value: string | null | undefined, label = 'Data'): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : trimmed;
  if (!isCivilDate(iso)) throw new RangeError(`${label} inválida. Use DD/MM/AAAA ou AAAA-MM-DD.`);
  return iso;
}

export function formatCivilDate(value: string | null | undefined, emptyLabel = 'A definir'): string {
  if (!value || !isCivilDate(value)) return emptyLabel;
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

export function normalizeClockTime(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const raw = value.trim();
  if (!raw) return null;
  const normalized = /^\d{1,2}$/.test(raw)
    ? raw.padStart(2, '0') + ':00'
    : /^\d{4}$/.test(raw)
      ? raw.slice(0, 2) + ':' + raw.slice(2)
      : raw;
  if (!isClockTime(normalized)) throw new RangeError('Informe um horário válido em HH:MM (24 horas).');
  return normalized;
}

export function todaySaoPaulo(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find(p => p.type === 'year')?.value ?? '2026';
  const m = parts.find(p => p.type === 'month')?.value ?? '01';
  const d = parts.find(p => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

// ============================================================================
// Parcelas com resíduo de arredondamento para soma 100% (S97 / D04 / D05.2)
// ============================================================================

export type InstallmentInputRow = {
  source: 'amount' | 'percent' | 'saved';
  amountCents?: bigint | null;
  percentUnits?: bigint | null;
  dueDate?: string | null;
};

export type CalculatedInstallment = {
  position: number;
  amountCents: bigint | null;
  percentUnits: bigint | null;
  dueDate: string | null;
};

export function calculateInstallmentPlan(
  rows: readonly InstallmentInputRow[],
  total: bigint | null,
  previous: readonly PlannedInstallment[] = [],
  priorTotal: bigint | null = null,
) {
  const mapped = rows.map((row, index) => {
    const dueDate = parseCivilDate(row.dueDate ?? null, `Vencimento da parcela ${index + 1}`);
    const percentUnits = row.percentUnits ?? null;
    if (percentUnits !== null && percentUnits < 0n) {
      throw new RangeError(`Percentual da parcela ${index + 1} inválido.`);
    }
    let amountCents: bigint | null;
    if (row.source === 'percent') {
      amountCents = amountFromPercent(total, percentUnits);
    } else {
      amountCents = row.amountCents ?? null;
      if (amountCents !== null && (amountCents < 0n || amountCents > MAX_CENTS)) {
        throw new RangeError(`Valor da parcela ${index + 1} inválido.`);
      }
    }
    return { source: row.source, amountCents, percentUnits, dueDate };
  });

  const specified = mapped.filter(
    item => item.amountCents !== null || item.percentUnits !== null || item.dueDate !== null,
  );

  let sum = specified.reduce((acc, item) => acc + (item.amountCents ?? 0n), 0n);
  const allPercent =
    total !== null &&
    specified.length > 0 &&
    specified.every(item => item.source === 'percent' && item.percentUnits !== null) &&
    specified.reduce((acc, item) => acc + (item.percentUnits ?? 0n), 0n) === PERCENT_SCALE;

  let adjustment = 0n;
  if (allPercent) {
    const last = specified[specified.length - 1];
    const residue = total - sum;
    const adjusted = (last.amountCents ?? 0n) + residue;
    if (adjusted >= 0n) {
      last.amountCents = adjusted;
      adjustment = residue;
      sum += residue;
    }
  }

  const normalized: CalculatedInstallment[] = specified.map((item, idx) => ({
    position: idx + 1,
    amountCents: item.amountCents,
    percentUnits: item.percentUnits,
    dueDate: item.dueDate,
  }));
  const planned: PlannedInstallment[] = normalized.map(item => ({
    amount: item.amountCents,
    percent: item.percentUnits,
  }));
  const limits = installmentLimits(planned, total);
  const allowed = allowsInstallmentRevision(planned, total, previous, priorTotal);
  return { items: normalized, adjustment, ...limits, allowed };
}

// HARM-H01: aviso contextual quando o valor total negociado muda e já existe plano de parcelas.
export function evaluateInstallmentDelta(
  previousTotal: bigint | null,
  nextTotal: bigint | null,
  installments: readonly PlannedInstallment[],
) {
  const hasPlan = installments.length > 0 && installments.some(item => item.amount !== null || item.percent !== null);
  const limits = installmentLimits(installments, nextTotal);
  const totalChanged = previousTotal !== nextTotal;
  if (!hasPlan || !totalChanged) {
    return {
      needsAttention: false,
      totalChanged,
      delta: previousTotal !== null && nextTotal !== null ? nextTotal - previousTotal : null,
      ...limits,
      message: '',
    };
  }
  if (nextTotal === null) {
    return {
      needsAttention: true,
      totalChanged: true,
      delta: null,
      ...limits,
      message: 'O total negociado ficou a definir com parcelas já registradas. Revise o plano sem alterar recebimentos.',
    };
  }
  if (limits.overLimit) {
    return {
      needsAttention: true,
      totalChanged: true,
      delta: previousTotal !== null ? nextTotal - previousTotal : null,
      ...limits,
      message: `As parcelas atuais (${formatCents(limits.sum)}) ultrapassam o novo total (${formatCents(nextTotal)}) em ${formatCents(limits.excess)}. Revise as parcelas nesta edição.`,
    };
  }
  if (limits.unplanned !== null && limits.unplanned > 0n) {
    return {
      needsAttention: true,
      totalChanged: true,
      delta: previousTotal !== null ? nextTotal - previousTotal : null,
      ...limits,
      message: `O total mudou para ${formatCents(nextTotal)} com ${formatCents(limits.sum)} em parcelas. Falta distribuir ${formatCents(limits.unplanned)} (você pode revisar agora ou manter parcial).`,
    };
  }
  return {
    needsAttention: false,
    totalChanged: true,
    delta: previousTotal !== null ? nextTotal - previousTotal : null,
    ...limits,
    message: '',
  };
}

// ============================================================================
// Composição comercial e preço ativo (D02 / D04 / S99 / HARM-C01 / HARM-C02-G1)
// ============================================================================

export type ShowPricingFields = {
  pricingComposition: PricingComposition;
  priceCents: bigint | null;
  feeCents: bigint | null;
  logisticsCents: bigint | null;
};

export type DealPricingFields = {
  priceMode: DealPriceMode;
  packageComposition: PricingComposition;
  packageTotalCents: bigint | null;
  packageFeeCents: bigint | null;
  packageLogisticsCents: bigint | null;
  shows: readonly ShowPricingFields[];
};

export function componentTotal(composition: PricingComposition, feeCents: bigint | null, logisticsCents: bigint | null): bigint | null {
  if (feeCents !== null && feeCents < 0n) throw new RangeError('Cachê inválido.');
  if (logisticsCents !== null && logisticsCents < 0n) throw new RangeError('Logística inválida.');
  if (composition === 'FEE' || composition === 'CLIENT_LOGISTICS') return feeCents;
  if (composition === 'BREAKDOWN') {
    if (feeCents === null || logisticsCents === null) return null;
    const total = feeCents + logisticsCents;
    if (total > MAX_CENTS) throw new RangeError('Soma de cachê e logística excede o limite.');
    return total;
  }
  return null;
}

export function resolveShowValue(show: ShowPricingFields): bigint | null {
  if (show.pricingComposition === 'GLOBAL') return show.priceCents;
  return componentTotal(show.pricingComposition, show.feeCents, show.logisticsCents);
}

export function resolveDealTotal(deal: DealPricingFields): {
  total: bigint | null;
  knownSubtotal: bigint | null;
  complete: boolean;
} {
  if (deal.shows.length === 0) return { total: null, knownSubtotal: null, complete: false };
  if (deal.shows.length === 1) {
    const show = deal.shows[0];
    const total = resolveShowValue(show);
    const knownParts =
      total !== null
        ? total
        : show.pricingComposition === 'BREAKDOWN'
          ? (show.feeCents ?? 0n) + (show.logisticsCents ?? 0n)
          : null;
    const hasPartial =
      total === null &&
      show.pricingComposition === 'BREAKDOWN' &&
      (show.feeCents !== null || show.logisticsCents !== null);
    return {
      total,
      knownSubtotal: total !== null ? total : hasPartial ? knownParts : null,
      complete: total !== null,
    };
  }
  if (deal.priceMode === 'PACKAGE') {
    const total =
      deal.packageComposition === 'GLOBAL'
        ? deal.packageTotalCents
        : componentTotal(deal.packageComposition, deal.packageFeeCents, deal.packageLogisticsCents);
    const hasPartial =
      total === null &&
      deal.packageComposition === 'BREAKDOWN' &&
      (deal.packageFeeCents !== null || deal.packageLogisticsCents !== null);
    return {
      total,
      knownSubtotal: total !== null ? total : hasPartial ? (deal.packageFeeCents ?? 0n) + (deal.packageLogisticsCents ?? 0n) : null,
      complete: total !== null,
    };
  }
  const values = deal.shows.map(resolveShowValue);
  const known = values.filter((v): v is bigint => v !== null);
  const knownSubtotal = known.length > 0 ? known.reduce((acc, v) => acc + v, 0n) : null;
  const complete = values.every((v): v is bigint => v !== null);
  return {
    total: complete ? knownSubtotal : null,
    knownSubtotal,
    complete,
  };
}

// HARM-C02-G1 + D04 + D02: rejeitar combinações contraditórias e excessos de 1 centavo.
export function validatePricingIntegrity(deal: DealPricingFields) {
  const isPacket = deal.shows.length > 1;
  if (!isPacket && deal.priceMode === 'INDIVIDUAL') {
    throw new RangeError('Acordo unitário não utiliza modo de preço individual de pacote.');
  }
  if (isPacket && deal.priceMode === 'INDIVIDUAL') {
    if (
      deal.packageTotalCents !== null ||
      deal.packageFeeCents !== null ||
      deal.packageLogisticsCents !== null ||
      deal.packageComposition !== 'GLOBAL'
    ) {
      throw new RangeError(
        'Este acordo usa preço por apresentação. Ajuste os valores individuais ou altere explicitamente para Preço do pacote.',
      );
    }
  }
  if (isPacket && deal.priceMode === 'PACKAGE') {
    if (
      (deal.packageComposition === 'FEE' || deal.packageComposition === 'CLIENT_LOGISTICS') &&
      deal.packageLogisticsCents !== null
    ) {
      throw new RangeError('Logística não se aplica à composição selecionada do pacote.');
    }
    const pkgTotal =
      deal.packageComposition === 'GLOBAL'
        ? deal.packageTotalCents
        : componentTotal(deal.packageComposition, deal.packageFeeCents, deal.packageLogisticsCents);
    if (deal.packageComposition === 'GLOBAL' && pkgTotal !== null) {
      const compSum = (deal.packageFeeCents ?? 0n) + (deal.packageLogisticsCents ?? 0n);
      if (compSum > pkgTotal) {
        throw new RangeError('Os componentes conhecidos do pacote excedem o valor global combinado.');
      }
    }
    const pactedSum = deal.shows.reduce((acc, s) => acc + (resolveShowValue(s) ?? 0n), 0n);
    if (pkgTotal !== null && pactedSum > pkgTotal) {
      throw new RangeError('Os valores individuais pactuados excedem o total acordado do pacote.');
    }
  }
  for (const show of deal.shows) {
    if (
      (show.pricingComposition === 'FEE' || show.pricingComposition === 'CLIENT_LOGISTICS') &&
      show.logisticsCents !== null
    ) {
      throw new RangeError('Logística não se aplica à composição selecionada da apresentação.');
    }
    if (show.pricingComposition === 'GLOBAL' && show.priceCents !== null) {
      const compSum = (show.feeCents ?? 0n) + (show.logisticsCents ?? 0n);
      if (compSum > show.priceCents) {
        throw new RangeError('Os componentes conhecidos excedem o valor negociado da apresentação.');
      }
    }
  }
  return resolveDealTotal(deal);
}

// ============================================================================
// Radar não bloqueante (S80 / S81), Indisponibilidade (S82), Mínimo (S92) e Expiração (S27)
// ============================================================================

export type RadarCandidate = {
  id: string;
  artistId: string;
  title: string;
  commercialDate: string | null;
  clockTime: string | null;
  overnight: boolean;
  effectiveDate: string | null;
  durationMinutes: number | null;
  city: string | null;
  phase: 'ACTIVE' | 'POSTPONED' | 'CANCELED' | 'EXPIRED' | 'HISTORICAL';
  confirmed: boolean;
};

export type RadarAlert = {
  otherId: string;
  otherTitle: string;
  otherCommercialDate: string;
  otherEffectiveDate: string;
  otherClockTime: string | null;
  otherOvernight: boolean;
  otherConfirmed: boolean;
  kind: 'overlap' | 'near' | 'unknown' | 'same';
  differentCity: boolean;
  availableMinutes: number | null;
};

const radarSeverity: Record<RadarAlert['kind'], number> = { overlap: 0, near: 1, unknown: 2, same: 3 };

function startMinutes(candidate: Pick<RadarCandidate, 'commercialDate' | 'clockTime' | 'overnight' | 'effectiveDate'>): number | null {
  if (!candidate.commercialDate || !candidate.clockTime || !isClockTime(candidate.clockTime)) return null;
  const eff = candidate.effectiveDate ?? effectiveCivilDate(candidate.commercialDate, candidate.clockTime, candidate.overnight);
  if (!eff) return null;
  return Date.parse(`${eff}T${candidate.clockTime}:00Z`) / 60_000;
}

export function computeScheduleRadar(target: RadarCandidate, candidates: readonly RadarCandidate[]): RadarAlert[] {
  if (target.phase !== 'ACTIVE' || !target.commercialDate || !isCivilDate(target.commercialDate)) return [];
  const targetEff = target.effectiveDate ?? effectiveCivilDate(target.commercialDate, target.clockTime, target.overnight);
  const begins = startMinutes(target);
  const alerts: RadarAlert[] = [];
  for (const other of candidates) {
    if (other.id === target.id || other.artistId !== target.artistId || other.phase !== 'ACTIVE') continue;
    if (!other.commercialDate || !isCivilDate(other.commercialDate)) continue;
    const otherEff = other.effectiveDate ?? effectiveCivilDate(other.commercialDate, other.clockTime, other.overnight);
    if (!otherEff) continue;
    const otherBegins = startMinutes(other);
    const timed = begins !== null && otherBegins !== null;
    const earlierDuration = timed ? (begins <= otherBegins ? target.durationMinutes : other.durationMinutes) : null;
    const startGap = timed ? Math.abs(begins - otherBegins) : Number.POSITIVE_INFINITY;
    const available = timed && earlierDuration !== null ? startGap - earlierDuration : null;
    const sameDay =
      target.commercialDate === other.commercialDate ||
      targetEff === otherEff ||
      target.commercialDate === otherEff ||
      targetEff === other.commercialDate;
    const overlap = timed && (startGap === 0 || (available !== null && available < 0));
    const near = timed && ((available !== null && available <= PROXIMITY_MINUTES) || startGap <= PROXIMITY_MINUTES);
    if (!sameDay && !overlap && !near) continue;
    const kind: RadarAlert['kind'] = overlap ? 'overlap' : available === null ? 'unknown' : near ? 'near' : 'same';
    const differentCity = Boolean(
      target.city?.trim() &&
        other.city?.trim() &&
        target.city.trim().toLowerCase() !== other.city.trim().toLowerCase(),
    );
    alerts.push({
      otherId: other.id,
      otherTitle: other.title,
      otherCommercialDate: other.commercialDate,
      otherEffectiveDate: otherEff,
      otherClockTime: other.clockTime,
      otherOvernight: other.overnight,
      otherConfirmed: other.confirmed,
      kind,
      differentCity,
      availableMinutes: available,
    });
  }
  return alerts.sort((a, b) => radarSeverity[a.kind] - radarSeverity[b.kind]);
}

export type UnavailabilityEntry = {
  id: string;
  artistId: string;
  date: string;
  active: boolean;
};

export type UnavailabilityEvaluation = {
  entry: UnavailabilityEntry;
  definite: boolean;
  blocked: boolean;
  boundary: 'commercial_date' | 'effective_date_logistics';
  logisticsNotice: boolean;
  logisticsEntry: UnavailabilityEntry | null;
};

// D01-DISPONIBILIDADE (V54): a data comercial governa o bloqueio diário.
// Bloqueio na sexta impede sexta D+1; bloqueio apenas no sábado NÃO impede sexta D+1 (gera apenas aviso informativo de logística).
export function evaluateUnavailability(
  show: Pick<RadarCandidate, 'artistId' | 'commercialDate' | 'clockTime' | 'overnight' | 'effectiveDate' | 'durationMinutes'>,
  blocks: readonly UnavailabilityEntry[],
): UnavailabilityEvaluation | null {
  if (!show.commercialDate || !isCivilDate(show.commercialDate)) return null;
  const eff = show.effectiveDate ?? effectiveCivilDate(show.commercialDate, show.clockTime, show.overnight);
  const commercialEntry =
    blocks.find(b => b.active && b.artistId === show.artistId && b.date === show.commercialDate) ?? null;
  const logisticsEntry =
    show.overnight && eff && eff !== show.commercialDate
      ? (blocks.find(b => b.active && b.artistId === show.artistId && b.date === eff) ?? null)
      : null;

  if (commercialEntry) {
    return {
      entry: commercialEntry,
      definite: true,
      blocked: true,
      boundary: 'commercial_date',
      logisticsNotice: Boolean(logisticsEntry),
      logisticsEntry,
    };
  }
  if (logisticsEntry) {
    return {
      entry: logisticsEntry,
      definite: false,
      blocked: false,
      boundary: 'effective_date_logistics',
      logisticsNotice: true,
      logisticsEntry,
    };
  }
  return null;
}

// D01-VALOR-MINIMO-ARTISTA / S92: compara cachê comparável (nunca bruto com logística nem null=0). Aviso não bloqueante.
export function checkMinimumFee(
  show: ShowPricingFields,
  minimumFeeCents: bigint | null,
): { below: boolean; comparableFee: bigint | null; deficit: bigint | null; minimumFeeCents: bigint | null } {
  if (minimumFeeCents === null) {
    return { below: false, comparableFee: null, deficit: null, minimumFeeCents: null };
  }
  const comparableFee =
    show.pricingComposition === 'GLOBAL' ? show.feeCents : show.feeCents;
  if (comparableFee === null) {
    return { below: false, comparableFee: null, deficit: null, minimumFeeCents };
  }
  const below = comparableFee < minimumFeeCents;
  return {
    below,
    comparableFee,
    deficit: below ? minimumFeeCents - comparableFee : 0n,
    minimumFeeCents,
  };
}

// S27 (V54/V60): carência técnica delegada/reversível de 7 dias corridos após a data comercial (mantém D+7 inteiro; expira em D+8, relógio civil America/Sao_Paulo).
export const NEGOTIATION_GRACE_DAYS = 7;

export type ExpirationCandidate = {
  id: string;
  phase: 'ACTIVE' | 'POSTPONED' | 'CANCELED' | 'EXPIRED' | 'HISTORICAL';
  confirmedEvidenceId: string | null;
  commercialDate: string | null;
  clockTime?: string | null;
  overnight?: boolean;
  effectiveDate?: string | null;
};

export function negotiationExpirationDate(commercialDate: string): string {
  return addCivilDays(commercialDate, NEGOTIATION_GRACE_DAYS + 1);
}

export function isNegotiationExpired(
  show: Omit<ExpirationCandidate, 'id'>,
  todayCivilDate: string,
): boolean {
  if (!isCivilDate(todayCivilDate)) throw new RangeError('Data de referência inválida.');
  if (show.phase !== 'ACTIVE' || show.confirmedEvidenceId !== null) return false;
  if (!show.commercialDate || !isCivilDate(show.commercialDate)) return false;
  const lastGraceDay = addCivilDays(show.commercialDate, NEGOTIATION_GRACE_DAYS);
  return todayCivilDate > lastGraceDay;
}

export function resolveEffectiveShowPhase(
  show: Omit<ExpirationCandidate, 'id'>,
  todayCivilDate: string,
): ExpirationCandidate['phase'] {
  return isNegotiationExpired(show, todayCivilDate) ? 'EXPIRED' : show.phase;
}

export function findExpiredShowIds(
  shows: ReadonlyArray<ExpirationCandidate>,
  todayCivilDate: string,
): string[] {
  if (!isCivilDate(todayCivilDate)) throw new RangeError('Data de referência inválida.');
  const expired: string[] = [];
  for (const show of shows) {
    if (isNegotiationExpired(show, todayCivilDate)) expired.push(show.id);
  }
  return expired;
}

// E71-R01b: estado do acordo e fase individual são projeções distintas.
export type DealProgressShow = Readonly<{ phase: string; confirmed: boolean }>;

export function classifyDealProgress(shows: readonly DealProgressShow[]) {
  const activeConfirmed = shows.filter(s => s.phase === 'ACTIVE' && s.confirmed).length;
  const activePending = shows.filter(s => s.phase === 'ACTIVE' && !s.confirmed).length;
  const historicalConfirmed = shows.filter(s => s.phase === 'HISTORICAL' && s.confirmed).length;
  const postponedConfirmed = shows.filter(s => s.phase === 'POSTPONED' && s.confirmed).length;
  const confirmedCount = activeConfirmed + historicalConfirmed + postponedConfirmed;
  const statusKey = activePending > 0
    ? confirmedCount > 0 ? 'PARTIAL' : 'NEGOTIATION'
    : activeConfirmed > 0 ? 'CONFIRMED'
    : shows.some(s => s.phase === 'POSTPONED') ? 'POSTPONED'
    : shows.some(s => s.phase === 'HISTORICAL') ? 'HISTORICAL'
    : shows.some(s => s.phase === 'EXPIRED') ? 'EXPIRED'
    : 'CANCELED';
  return { statusKey, confirmedCount, activeConfirmed, activePending };
}

// Indicador provisório de volume ativo: não é caixa, direito, receita histórica ou fechamento.
// O total global só conta integralmente quando todas as apresentações estão ativas e confirmadas.
// Parcialidade usa exclusivamente valores individuais pactuados; ausência de atribuição não é zero.
export function resolveConfirmedDealVolume(
  deal: Omit<DealPricingFields, 'shows'> & { shows: readonly (ShowPricingFields & DealProgressShow)[] },
): { knownCents: bigint | null; incomplete: boolean } {
  const confirmed = deal.shows.filter(s => s.phase === 'ACTIVE' && s.confirmed);
  if (!confirmed.length) return { knownCents: 0n, incomplete: false };
  const completePackage = deal.priceMode === 'PACKAGE' && deal.shows.length > 1 && confirmed.length === deal.shows.length;
  if (completePackage) {
    const total = resolveDealTotal(deal).total;
    if (total !== null) return { knownCents: total, incomplete: false };
  }
  const values = confirmed.map(resolveShowValue);
  const known = values.filter((v): v is bigint => v !== null);
  return {
    knownCents: known.length ? known.reduce((sum, value) => sum + value, 0n) : null,
    incomplete: completePackage || known.length !== values.length,
  };
}

/** Projection of individually agreed prices; never imports a global package total into partial visibility. */
export function resolveScopedShowValues(shows: readonly ShowPricingFields[]) {
  if (!shows.length) return { total: 0n, knownSubtotal: 0n, complete: true };
  const values = shows.map(resolveShowValue);
  const known = values.filter((v): v is bigint => v !== null);
  const knownSubtotal = known.length ? known.reduce((sum, v) => sum + v, 0n) : null;
  const complete = known.length === shows.length;
  return { total: complete ? knownSubtotal : null, knownSubtotal, complete };
}
