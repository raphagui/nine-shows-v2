import { agreedQuote, closeAgreed, payAgreed, recognizePaymentAgreement, reviseSection } from './r1-agreement.mjs';
import { ARTISTS, amountInput, findShow, money, parseLocalDate } from './domain.mjs';
import { actorTeamId, classify, economic, individual, requireValue, saveParty, savePrices, saveVersion, termsOf } from './economics.mjs';
import { balance, directPaymentQuote, person, productionRecord, receiver, savePayment } from './production.mjs';
import {
  attributeReceipt,
  beginReview,
  canAutoDistributeDeal,
  distributeDealReceipts,
  position,
  recordEconomicPayment,
  recordRights,
  saveTeamTransfer,
  undoTeamTransfer,
} from './settlement.mjs';
import {
  complementTeamFeeDeclaration,
  confirmTeamFeePayment,
  correctTeamFeeEntry,
  declareTeamFeePayment,
  markTeamFeeNotLocated,
  overrideShowTeamFee,
  recordDirectTeamFeeReceipt,
  syncShowTeamFee,
  undoTeamFeeEntry,
} from './team-fees.mjs';
import { installExamples } from './settlement-demo.mjs';

export function economicCommand(state, role, cmd, data) {
  const input = Object.fromEntries(data);
  for (const key of ['sold', 'effective', 'paidDate']) {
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
    case 'rate':
    case 'terms':
    case 'sale':
    case 'holders': {
      const res = reviseSection(state, id, role, cmd, {
        ...input,
        agreed: data.has('agreed'),
        specific: data.has('externalRate') ? data.has('specific') : null,
        alignCanonicalCreditor: data.has('alignCanonicalCreditor'),
      });
      if (cmd === 'terms') {
        const found = findShow(state, id);
        if (found) syncShowTeamFee(state, found.deal, found.show);
      }
      return res;
    }
    case 'classify':
      return classify(state, id, role, input);
    case 'rights':
      return recordRights(state, id, role, { ...input, reagreed: data.has('reagreed') });
    case 'review':
      return beginReview(state, id, role, input.reason);
    case 'close':
      return closeAgreed(state, id, role);
    case 'distribute-receipts':
      return distributeDealReceipts(state, id, role);
    case 'prices':
    case 'attribute': {
      const deal = findShow(state, id).deal;
      input.values = Object.fromEntries(
        deal.shows.map((s) => [s.id, data.get('value-' + s.id)]),
      );
      if (cmd === 'prices') {
        savePrices(state, id, role, input);
        for (const s of deal.shows) syncShowTeamFee(state, deal, s);
        // PF-I11: quando o acordo já está pago e os valores individuais são salvos pela UI,
        // distribuir automaticamente se inequívoco (evita atribuir depósito por depósito).
        if (canAutoDistributeDeal(state, deal)) {
          try {
            distributeDealReceipts(state, id, role);
          } catch {}
        }
        return;
      }
      return attributeReceipt(state, id, role, { ...input, receiptId: input.item });
    }
    case 'composition-all-fee': {
      const { deal, show } = findShow(state, id);
      const viewTeamId = actorTeamId(state, role);
      const gross = individual(deal, show);
      requireValue(gross != null && gross > 0, 'Defina primeiro o valor individual desta apresentação.');
      reviseSection(state, id, role, 'terms', {
        termsId: termsOf(show, state, deal, viewTeamId).id ?? '',
        mode: 'fee',
        base: amountInput(gross),
        reason: 'Composição confirmada: valor integral como cachê',
      });
      syncShowTeamFee(state, deal, show);
      return;
    }
    case 'team-transfer':
    case 'team-transfer-edit': {
      return saveTeamTransfer(state, id, role, {
        ...input,
        transferId: cmd === 'team-transfer-edit' ? input.item : '',
        date: input.paidDate || input.date,
        allowDivergentHolder: data.has('allowDivergentHolder'),
      });
    }
    case 'team-transfer-undo': {
      return undoTeamTransfer(state, id, role, {
        transferId: input.item,
        onlyWrongRecord: data.has('onlyWrongRecord'),
        reason: input.reason,
      });
    }
    case 'team-fee-override':
      return overrideShowTeamFee(state, id, role, input);
    case 'team-fee-declare':
      return declareTeamFeePayment(state, id, role, {
        ...input,
        date: input.paidDate || input.date,
      });
    case 'team-fee-confirm':
      return confirmTeamFeePayment(state, id, role, {
        ...input,
        entryId: input.entryId || input.item,
        date: input.paidDate || input.date,
        allowDivergentHolder: data.has('allowDivergentHolder'),
      });
    case 'team-fee-not-located':
      return markTeamFeeNotLocated(state, id, role, {
        ...input,
        entryId: input.entryId || input.item,
      });
    case 'team-fee-complement':
      return complementTeamFeeDeclaration(state, id, role, {
        ...input,
        entryId: input.entryId || input.item,
      });
    case 'team-fee-direct':
      return recordDirectTeamFeeReceipt(state, id, role, {
        ...input,
        date: input.paidDate || input.date,
        allowDivergentHolder: data.has('allowDivergentHolder'),
      });
    case 'team-fee-correct':
      return correctTeamFeeEntry(state, id, role, {
        ...input,
        entryId: input.entryId || input.item,
        date: input.paidDate || input.date,
        allowDivergentHolder: data.has('allowDivergentHolder'),
      });
    case 'team-fee-undo':
      return undoTeamFeeEntry(state, id, role, {
        entryId: input.entryId || input.item,
        onlyWrongRecord: data.has('onlyWrongRecord'),
        reason: input.reason,
      });
    case 'quick-pix': {
      const dest = String(input.destination ?? '').trim();
      const destType = input.destinationType === 'other' ? 'other' : 'pix';
      requireValue(dest, 'Informe a chave Pix ou o destino de recebimento.');
      const intent = data.get('intent') || 'save-only';
      const paidDate = input.paidDate || '';
      if (input.item.startsWith('cost:')) {
        const entryId = input.item.slice(5);
        const { show } = findShow(state, id);
        const rec = productionRecord(state, show.id);
        const entry = rec.entries.find((e) => e.id === entryId && !e.removed);
        requireValue(entry, 'Lançamento indisponível.');
        const currentRec = receiver(state, entry);
        let linkedId = currentRec?.id || null;
        if (linkedId) {
          saveParty(state, role, { personId: linkedId, destination: dest, destinationType: destType });
        } else {
          const name = String(entry.recipient || '').trim();
          requireValue(name, 'Informe o destinatário do lançamento.');
          linkedId = saveParty(state, role, { name, destination: dest, destinationType: destType });
          entry.receiverId = linkedId;
        }
        entry.destination = dest;
        entry.destinationType = destType;
        entry.destinationOverride = false;
        if (entry.receiverAtEntry) {
          entry.receiverAtEntry = { ...entry.receiverAtEntry, destination: dest, destinationType: destType };
        }
        if (intent === 'save-and-pay') {
          const due = balance(entry);
          requireValue(due > 0n, 'Este lançamento não possui saldo aberto.');
          const refreshed = person(state, linkedId);
          return savePayment(state, id, role, {
            entryId: entry.id,
            requestId: input.requestId,
            amount: amountInput(due),
            date: paidDate,
            recipient: refreshed?.name || entry.recipient,
            destination: dest,
            destinationType: destType,
          });
        }
        return;
      }
      const line = input.item;
      const viewTeamId = actorTeamId(state, role);
      const beforePos = position(state, id, { viewTeamId });
      const targetRow = beforePos.rows.find((r) => r.line === line);
      requireValue(targetRow && targetRow.payee && !targetRow.ownFee, 'Beneficiário indisponível.');
      saveParty(state, role, {
        personId: targetRow.personId,
        destination: dest,
        destinationType: destType,
      });
      if (intent === 'save-and-pay') {
        const afterPos = position(state, id, { viewTeamId });
        const freshRow = afterPos.rows.find((r) => r.line === line);
        requireValue(freshRow, 'Beneficiário indisponível.');
        if (freshRow.right && freshRow.quote) {
          return recordEconomicPayment(state, id, role, {
            line,
            requestId: input.requestId,
            date: paidDate,
            quote: freshRow.quote,
            direct: true,
          });
        }
        const quote = agreedQuote(afterPos, freshRow);
        requireValue(quote, 'Chave salva, mas o pagamento ainda possui pendência anterior para baixa direta.');
        return payAgreed(state, id, role, {
          line,
          requestId: input.requestId,
          date: paidDate,
          quote,
          direct: true,
        });
      }
      return;
    }
    case 'fact':
    case 'payment':
    case 'undo': {
      const [line, paymentId] = input.item.split('|');
      const payment = {
        ...input,
        line,
        paymentId,
        date: input.paidDate,
        undo: cmd === 'undo',
        occurred: data.has('occurred'),
        onlyWrongRecord: data.has('onlyWrongRecord'),
        ownFeeSettlement: data.get('ownFeeSettlement') === '1',
      };
      if (cmd === 'payment' && !paymentId && payment.occurred) {
        const p = position(state, id, { viewTeamId: actorTeamId(state, role) });
        const row = p.rows.find(r => r.line === line);
        if (row && !row.right && agreedQuote(p, row)) {
          // Publica o direito e o fato juntos depois de validar os dados efetivos.
          const show = structuredClone(p.show);
          const deal = { ...p.deal, shows: p.deal.shows.map(member => member === p.show ? show : member) };
          const draft = { ...state, deals: state.deals.map(item => item === p.deal ? deal : item) };
          recognizePaymentAgreement(draft, id, role, { ...p, show, deal }, row);
          recordEconomicPayment(draft, id, role, payment);
          Object.assign(p.show, show);
          return;
        }
      }
      return recordEconomicPayment(state, id, role, payment);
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
    const viewTeamId = actorTeamId(copy, role);
    const p = economic(copy, data.get('target'), { viewTeamId });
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
