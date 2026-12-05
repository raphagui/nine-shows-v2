import {example,concert,finance,day,terms} from './tests/settlement-fixtures.mjs';
import {saveReceipt,reviewSignal} from './src/receipts.mjs';
import {attributeReceipt,position,recordRights,recordEconomicPayment} from './src/settlement.mjs';
import {findShow} from './src/domain.mjs';
let s=example(), a='p03-a', b='p03-b', {deal}=findShow(s,a);
deal.evidence.push({id:'sinal',type:'signal',scope:[a],amount:500000,paidAt:day});
saveReceipt(s,a,finance,{requestId:'dep',amount:'5000',date:day});
attributeReceipt(s,a,finance,{receiptId:'dep',reason:'Acordo A/B',values:{[a]:'3500',[b]:'1500'}});
reviewSignal(s,a,finance,{signalId:'sinal',status:'confirmed',existingId:'dep'});
console.log('C1 depósito restrito a A aceito e creditado a B:',position(s,b).received);
s=example();let tiny=findShow(s,concert).show;tiny.price=100000;tiny.composition={mode:'breakdown',fee:70000,logistics:30000};s.production[concert].entries=[];recordRights(s,concert,finance,{reason:'Acordo inicial'});terms(s,concert,{fee:'10,0001'});let r=position(s,concert).rows.find(r=>r.kind==='fee');
console.log('C2 unidades da taxa e do direito:',r.forecast.units,r.right.units,'diferença detectada:',r.difference);
s=example();r=position(s,concert).rows[0];recordEconomicPayment(s,concert,finance,{line:r.line,requestId:'erro',amount:'150',date:day,destination:'TESTE',recipient:r.payee.name,occurred:true});
try {recordEconomicPayment(s,concert,finance,{line:r.line,paymentId:'erro',undo:true,onlyWrongRecord:true,reason:'Anotação comprovadamente duplicada'})} catch(e){console.log('C3 anotação sem direito, retirada recusada:',e.message)}
