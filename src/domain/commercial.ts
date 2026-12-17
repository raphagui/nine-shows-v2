// Regras puras derivadas de E5/S80, S97 e D04/D05. Sem persistência ou caixa.
export const PERCENT_SCALE = 1_000_000n; // 100%, com quatro casas decimais de percentual.

export type PlannedInstallment = Readonly<{ amount: bigint | null; percent: bigint | null }>;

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
