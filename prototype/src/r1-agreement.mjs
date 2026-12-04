import { findShow, percentText } from './domain.mjs';
import { closed, openAccount, requireValue, saveTerms, termsOf } from './economics.mjs';
import { position, recordRights, recordEconomicPayment } from './settlement.mjs';

export function reviseRate(state, id, role, input) {
  const { show } = openAccount(state,id,role);
  const t = termsOf(show);
  requireValue(['fee','commission'].includes(input.kind) && t.id === input.termsId,'Confira a versão atual dos termos.');
  const rate = k => k === input.kind ? input.percent : percentText(t[k]?.units);
  saveTerms(state,id,role,{ ...t, fee:rate('fee'), commission:rate('commission'), feePerson:t.fee?.personId, feeDue:t.fee?.specific,commissionDue:t.commission?.specific,
    commissionPerson:t.commission?.personId, reason:'Percentual acordado ajustado na ficha', agreed:t.agreed });
  const next = termsOf(show);
  if (t.composition) {
    next.composition = structuredClone(t.composition);
    next.commercialAtRecord = t.commercialAtRecord;
  }
}

// A primeira baixa materializa o acordo expresso e o fato na mesma transação.
export function agreedQuote(p,row) {
  if (row.quote) return row.quote;
  if (p.terms.scope==='external' && row.forecast && !row.right && p.terms.agreed && p.terms[row.kind]?.specific &&
      p.terms.payer && p.terms.payer!==row.personId && row.payee.destination && !row.paid)
    return JSON.stringify(['specific',p.terms.id,p.base,row.forecast,row.payee.destination,row.payee.destinationType]);
  if (p.rights || p.agreementIssues.length || !p.terms.agreed ||
      !row.forecast || row.paid || !row.payee?.destination || p.terms.payer === row.personId ||
      closed(p.show) || BigInt(row.forecast.amount) <= 0n) return null;
  return JSON.stringify([p.terms.id,p.version?.id,p.base,p.projections,row.line,row.payee.destination,row.payee.destinationType]);
}
export function payAgreed(state,id,role,input) {
  const {show} = findShow(state,id);
  if (input.requestId && show.economicPayments?.some(f=>f.requestId===input.requestId)) return;
  const p=position(state,id), row=p.rows.find(r=>r.line===input.line);
  requireValue(row && input.quote && agreedQuote(p,row)===input.quote,'Confira o saldo, o acordo e o destino atual.');
  if(p.terms.scope==='external' && !row.right) {
    (show.specificRights??=[]).push({id:row.line,personId:row.personId,kind:row.kind,amount:row.forecast.amount,
      units:row.forecast.units,termsId:p.terms.id,payer:p.terms.payer,base:p.base,destination:row.payee.destination,
      destinationType:row.payee.destinationType||'pix',by:role,at:new Date().toISOString(),reason:p.terms.reason});
  } else if (!p.rights && p.terms.scope==='internal') recordRights(state,id,role,{reason:p.terms.reason});
  const current=position(state,id).rows.find(r=>r.line===row.line);
  recordEconomicPayment(state,id,role,{...input,quote:current.quote,direct:true});
}
