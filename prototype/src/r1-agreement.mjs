import { percentText } from './domain.mjs';
import { closed, openAccount, requireValue, saveTerms, termsOf } from './economics.mjs';
import { canonicalCreditor } from './production.mjs';
import { closeAccount, position, recordRights, recordEconomicPayment } from './settlement.mjs';

// Cada editor altera somente a parte do acordo mostrada ao operador.
export function reviseSection(state, id, role, section, input) {
  const { deal, show } = openAccount(state, id, role);
  const t = termsOf(show);
  requireValue((t.id ?? '') === (input.termsId ?? ''), 'Confira a versão atual dos termos.');
  const values = {
    scope: t.scope ?? 'unknown',
    sold: t.sold,
    versionId: t.versionId,
    payer: t.payer,
    holder: t.holder,
    agreed: t.agreed,
    reason: input.reason,
    fee: percentText(t.fee?.units),
    commission: percentText(t.commission?.units),
    feePerson: t.fee?.personId,
    commissionPerson: t.commission?.personId,
    feeDue: t.fee?.specific,
    commissionDue: t.commission?.specific,
  };
  switch (section) {
    case 'rate':
      requireValue(['fee', 'commission'].includes(input.kind), 'Deduções indisponíveis.');
      requireValue(!input.creditor, 'O ajuste de percentual não substitui o credor acordado.');
      values[input.kind] = input.percent;
      if (input.specific != null) values[input.kind + 'Due'] = input.specific;
      if (!values[input.kind + 'Person'] && (values.scope === 'internal' || (values.scope === 'external' && values[input.kind + 'Due'] === true))) {
        const resolved = canonicalCreditor(state, deal, input.kind);
        if (resolved) values[input.kind + 'Person'] = resolved;
      }
      values.reason = 'Percentual acordado ajustado na ficha';
      break;
    case 'terms':
      Object.assign(values, { mode: input.mode, base: input.base, logistics: input.logistics });
      break;
    case 'sale':
      Object.assign(values, { sold: input.sold, versionId: input.versionId });
      break;
    case 'holders':
      Object.assign(values, { payer: input.payer, holder: input.holder, agreed: input.agreed });
      break;
    default:
      throw new Error('Seção financeira indisponível.');
  }
  saveTerms(state, id, role, values);
  const next = termsOf(show);
  if (section !== 'sale') next.explicitVersion = !!t.explicitVersion;
  if (section !== 'terms' && t.composition) {
    next.composition = structuredClone(t.composition);
    next.commercialAtRecord = t.commercialAtRecord;
  }
}
export const reviseRate = (state, id, role, input) => reviseSection(state, id, role, 'rate', input);

// A primeira baixa materializa o acordo expresso e o fato na mesma transação.
export function agreedQuote(p, row) {
  if (row.quote) return row.quote;
  if (
    p.terms.scope === 'external' &&
    row.forecast &&
    !row.right &&
    p.terms.agreed &&
    p.terms[row.kind]?.specific &&
    p.terms.payer &&
    p.terms.payer !== row.personId &&
    row.payee.destination &&
    !row.paid
  )
    return JSON.stringify([
      'specific',
      p.terms.id,
      p.base,
      row.forecast,
      row.payee.destination,
      row.payee.destinationType,
    ]);
  if (
    p.rights ||
    p.agreementIssues.length ||
    !p.terms.agreed ||
    !row.forecast ||
    row.paid ||
    !row.payee?.destination ||
    p.terms.payer === row.personId ||
    closed(p.show) ||
    BigInt(row.forecast.amount) <= 0n
  )
    return null;
  return JSON.stringify([
    p.terms.id,
    p.version?.id,
    p.base,
    p.projections,
    row.line,
    row.payee.destination,
    row.payee.destinationType,
  ]);
}
export function recognizePaymentAgreement(state, id, role, p, row) {
  if (p.terms.scope === 'external' && !row.right) {
    (p.show.specificRights ??= []).push({
      id: row.line,
      personId: row.personId,
      kind: row.kind,
      amount: row.forecast.amount,
      units: row.forecast.units,
      termsId: p.terms.id,
      payer: p.terms.payer,
      base: p.base,
      destination: row.payee.destination,
      destinationType: row.payee.destinationType || 'pix',
      by: role,
      at: new Date().toISOString(),
      reason: p.terms.reason,
    });
  } else if (!p.rights && p.terms.scope === 'internal')
    recordRights(state, id, role, { reason: p.terms.reason });
}

export function payAgreed(state, id, role, input) {
  const { show } = openAccount(state, id, role);
  if (input.requestId && show.economicPayments?.some((f) => f.requestId === input.requestId)) return;
  const p = position(state, id),
    row = p.rows.find((r) => r.line === input.line);
  requireValue(
    row && input.quote && agreedQuote(p, row) === input.quote,
    'Confira o saldo, o acordo e o destino atual.',
  );
  recognizePaymentAgreement(state, id, role, p, row);
  const current = position(state, id).rows.find((r) => r.line === row.line);
  recordEconomicPayment(state, id, role, { ...input, quote: current.quote, direct: true });
}

function readyToRecognize(p) {
  return (
    p.terms.agreed &&
    !p.rights &&
    !p.agreementIssues.length &&
    p.rows.every((row) => row.forecast && row.paid === BigInt(row.forecast.amount))
  );
}

export function readyToClose(state, id, role, p) {
  if (!p.issues.length) return true;
  if (!readyToRecognize(p)) return false;
  const preview = structuredClone(state);
  recordRights(preview, id, role, { reason: p.terms.reason });
  return position(preview, id).issues.length === 0;
}

export function closeAgreed(state, id, role) {
  const p = position(state, id);
  if (readyToRecognize(p)) {
    requireValue(readyToClose(state, id, role, p), 'Confira recebimentos e pagamentos antes de fechar.');
    recordRights(state, id, role, { reason: p.terms.reason });
  }
  return closeAccount(state, id, role);
}
