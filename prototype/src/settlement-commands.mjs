import { reviseRate } from './r1-agreement.mjs';
import { ARTISTS, findShow, money, parseLocalDate } from './domain.mjs';
import { classify, economic, saveParty, savePrices, saveTerms, saveVersion } from './economics.mjs';
import { attributeReceipt, beginReview, closeAccount, recordEconomicPayment, recordRights } from './settlement.mjs';
import { installExamples } from './settlement-demo.mjs';

export function economicCommand(state, role, cmd, data) {
  const input = Object.fromEntries(data);
  for (const key of ['sold','effective','paidDate']) {
    if (input[key]) input[key] = parseLocalDate(input[key]);
  }
  const id = input.target;
  switch (cmd) {
    case 'examples':
      return installExamples(state, role);
    case 'party':
    case 'destination':
      return saveParty(state, role, input);
    case 'version': {
      const ids = data.getAll('member'),
        percentages = data.getAll('percent');
      const shares = ids
        .map((personId, i) => ({ personId, percent: percentages[i] }))
        .filter((s) => s.personId || s.percent);
      return saveVersion(state, ARTISTS[Number(id)], role, { ...input, shares });
    }
    case 'rate': return reviseRate(state,id,role,input);
    case 'terms':
      return saveTerms(state, id, role, {...input, agreed:data.has('agreed'), feeDue:data.has('feeDue'),commissionDue:data.has('commissionDue')});
    case 'classify':
      return classify(state, id, role, input);
    case 'rights':
      return recordRights(state, id, role, { ...input, reagreed: data.has('reagreed') });
    case 'review':
      return beginReview(state, id, role, input.reason);
    case 'close':
      return closeAccount(state, id, role);
    case 'prices':
    case 'attribute': {
      input.values = Object.fromEntries(findShow(state, id).deal.shows.map((s) => [s.id, data.get('value-' + s.id)]));
      return cmd === 'prices'
        ? savePrices(state, id, role, input)
        : attributeReceipt(state, id, role, { ...input, receiptId: input.item });
    }
    case 'fact':
    case 'payment':
    case 'undo': {
      const [line, paymentId] = input.item.split('|');
      return recordEconomicPayment(state, id, role, {
        ...input,
        line,
        paymentId,
        date: input.paidDate,
        undo: cmd === 'undo',
        occurred: data.has('occurred'),
        onlyWrongRecord: data.has('onlyWrongRecord'),
      });
    }
    default:
      throw new Error('Ação financeira indisponível.');
  }
}
export function previewTerms(state, role, form) {
  const data = new FormData(form);
  data.set('reason', 'Prévia local');
  try {
    const copy = structuredClone(state);
    economicCommand(copy, role, 'terms', data);
    const p = economic(copy, data.get('target'));
    return (
      'Prévia · ' +
      (p.result == null ? 'composição a definir' : money(p.result)) +
      ' · ' +
      p.lines
        .filter((l) => l.kind === 'share')
        .map((l) => money(l.amount))
        .join(' / ')
    );
  } catch (error) {
    return error.message;
  }
}
