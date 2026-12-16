import { amountInput, percentText } from './domain.mjs';
import { actorTeamId, closed, openAccount, requireValue, saveTerms, termsOf } from './economics.mjs';
import { canonicalCreditor } from './production.mjs';
import { closeAccount, position, recordRights, recordEconomicPayment } from './settlement.mjs';
import { NINE_TEAM_ID } from './teams.mjs';

// Cada editor altera somente a parte do acordo mostrada ao operador.
export function reviseSection(state, id, role, section, input) {
  const { deal, show, teamId: viewTeamId } = openAccount(state, id, role);
  const t = termsOf(show, state, deal, viewTeamId);
  const isExternalTeam = viewTeamId !== NINE_TEAM_ID;
  const teamTermsList = isExternalTeam ? (show.teamEconomicTerms?.[viewTeamId] ?? []) : (show.economicTerms ?? []);
  const teamRightsList = isExternalTeam ? (show.teamRights?.[viewTeamId] ?? []) : (show.rights ?? []);
  const teamPaymentsList = isExternalTeam ? (show.teamEconomicPayments?.[viewTeamId] ?? []) : (show.economicPayments ?? []);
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
    case 'rate': {
      requireValue(['fee', 'commission'].includes(input.kind), 'Deduções indisponíveis.');
      requireValue(!input.creditor, 'O ajuste de percentual não substitui o credor acordado.');
      values[input.kind] = input.percent;
      if (input.specific != null) values[input.kind + 'Due'] = input.specific;
      if (input.alignCanonicalCreditor === true) {
        const canonical = canonicalCreditor(state, deal, input.kind);
        const recorded = values[input.kind + 'Person'];
        requireValue(canonical, 'O responsável comercial ainda não possui beneficiário vinculado neste ambiente.');
        requireValue(recorded && recorded !== canonical, 'O credor atual já coincide com o responsável comercial.');
        const hasKindRights = Boolean(
          teamRightsList.some((r) => r.items?.some((it) => it.kind === input.kind)) ||
          (!isExternalTeam && show.specificRights?.some((r) => r.kind === input.kind)),
        );
        const hasKindPayments = Boolean(
          teamPaymentsList.some((f) => !f.voided && f.lineId?.startsWith(input.kind + ':')),
        );
        requireValue(
          !hasKindRights && !hasKindPayments,
          'Há direitos ou pagamentos já registrados para o credor anterior. Regularize pelo histórico ou conciliação.',
        );
        values[input.kind + 'Person'] = canonical;
        values.reason =
          input.reason?.trim() ||
          (input.kind === 'commission'
            ? 'Credor da comissão corrigido para o vendedor responsável'
            : 'Credor do Fee alinhado à Nine Shows');
      } else {
        if (!values[input.kind + 'Person'] && (values.scope === 'internal' || (values.scope === 'external' && values[input.kind + 'Due'] === true))) {
          const resolved = canonicalCreditor(state, deal, input.kind);
          if (resolved) values[input.kind + 'Person'] = resolved;
        }
        values.reason = 'Percentual acordado ajustado na ficha';
      }
      break;
    }
    case 'terms':
      Object.assign(values, {
        mode: input.mode,
        base: input.base,
        logistics: input.logistics,
        reason: input.reason?.trim() || (!teamTermsList.length ? 'Composição financeira informada na ficha' : ''),
      });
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
  const next = termsOf(show, state, deal, viewTeamId);
  if (section !== 'sale') next.explicitVersion = !!t.explicitVersion;
  if (section !== 'terms' && t.composition) {
    next.composition = structuredClone(t.composition);
    next.commercialAtRecord = t.commercialAtRecord;
  }
}
export const reviseRate = (state, id, role, input) => reviseSection(state, id, role, 'rate', input);

const COST_OR_SHARE_ISSUES = new Set([
  'Classifique a finalidade dos custos na ficha.',
  'Há custo com valor a definir.',
  'Participações da carreira pendentes de 100%.',
  'RF-04 · cobertura do déficit sem resolução registrada.',
]);

function blockingIssuesFor(p, kind) {
  if (kind === 'share') return p.agreementIssues;
  return p.agreementIssues.filter((msg) => !COST_OR_SHARE_ISSUES.has(msg));
}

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
    !p.terms.agreed ||
    !row.forecast ||
    row.paid ||
    !p.terms.payer ||
    closed(p.show, p.viewTeamId ?? NINE_TEAM_ID) ||
    BigInt(row.forecast.amount) <= 0n
  )
    return null;
  if (row.ownFee) {
    if ((p.result != null && p.result < 0n) || row.ownFeeAvailable < BigInt(row.forecast.amount)) return null;
    if (p.agreementIssues.length) {
      if (blockingIssuesFor(p, 'fee').length) return null;
      return JSON.stringify(['advance-own-fee', p.terms.id, p.base, row.forecast]);
    }
    return JSON.stringify(['own-fee-agreed', p.terms.id, p.version?.id, p.base, p.projections, row.line]);
  }
  if (!row.payee?.destination || p.terms.payer === row.personId) return null;
  if (p.agreementIssues.length) {
    if (!['fee', 'commission'].includes(row.kind) || blockingIssuesFor(p, row.kind).length) return null;
    return JSON.stringify([
      'advance',
      p.terms.id,
      p.base,
      row.forecast,
      row.payee.destination,
      row.payee.destinationType,
    ]);
  }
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
  } else if (!p.rights && p.terms.scope === 'internal' && !p.agreementIssues.length)
    recordRights(state, id, role, { reason: p.terms.reason });
}

export function payAgreed(state, id, role, input) {
  const { show, teamId: viewTeamId } = openAccount(state, id, role);
  const teamPayments = viewTeamId === NINE_TEAM_ID ? show.economicPayments : show.teamEconomicPayments?.[viewTeamId];
  if (input.requestId && teamPayments?.some((f) => f.requestId === input.requestId)) return;
  const p = position(state, id, { viewTeamId }),
    row = p.rows.find((r) => r.line === input.line);
  requireValue(
    row && input.quote && agreedQuote(p, row) === input.quote,
    'Confira o saldo, o acordo e o destino atual.',
  );
  const advanceOnly = !p.rights && p.terms.scope === 'internal' && p.agreementIssues.length > 0;
  if (advanceOnly) {
    recordEconomicPayment(state, id, role, {
      requestId: input.requestId,
      line: row.line,
      kind: row.kind,
      personId: row.personId,
      amount: amountInput(row.forecast.amount),
      date: input.date,
      ...(row.ownFee
        ? {
            ownFeeSettlement: true,
            reason: 'Acerto operacional de Fee próprio sobre base de cachê acordada',
          }
        : {
            recipient: row.payee.name,
            receiverId: row.personId,
            destination: row.payee.destination,
            destinationType: row.payee.destinationType || 'pix',
            reason: 'Pagamento registrado sobre base de cachê acordada',
          }),
      occurred: true,
    });
    return;
  }
  recognizePaymentAgreement(state, id, role, p, row);
  const current = position(state, id, { viewTeamId }).rows.find((r) => r.line === row.line);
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
  const viewTeamId = p?.viewTeamId ?? actorTeamId(state, role);
  if (!p.issues.length) return true;
  if (!readyToRecognize(p)) return false;
  const preview = structuredClone(state);
  recordRights(preview, id, role, { reason: p.terms.reason });
  return position(preview, id, { viewTeamId }).issues.length === 0;
}

export function closeAgreed(state, id, role) {
  const viewTeamId = actorTeamId(state, role);
  const p = position(state, id, { viewTeamId });
  if (readyToRecognize(p)) {
    requireValue(readyToClose(state, id, role, p), 'Confira recebimentos e pagamentos antes de fechar.');
    recordRights(state, id, role, { reason: p.terms.reason });
  }
  return closeAccount(state, id, role);
}
