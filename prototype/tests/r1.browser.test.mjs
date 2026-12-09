import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, role, desktop, mobile } from './browser-support.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import { example, concert as id, day, finance, terms, settle } from './settlement-fixtures.mjs';
import { changeScopes } from '../src/artist-profile.mjs';
import { position, recordEconomicPayment, attributeReceipt } from '../src/settlement.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { findShow, addDeal, addEvidence, blankShow } from '../src/domain.mjs';
let runtime;
before(async () => {
  runtime = await setup();
});
after(async () => runtime?.close());
const old = 'nine-shows-p03-state-v1',
  key = 'nine-shows-p03-r1-state-v1';
async function session(s, hash, actor, fn, device = desktop) {
  const c = await runtime.browser.newContext({ ...device, locale: 'pt-BR' }),
    page = await c.newPage();
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(runtime.base);
    await page.evaluate(
      ([old, s, actor]) => {
        localStorage.setItem(old, JSON.stringify(s));
        localStorage.setItem('nine-shows-p03-r1-role-v1', actor);
      },
      [old, s, actor],
    );
    await page.goto(runtime.base + '/#' + hash);
    await page.reload();
    const saved = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
    await fn(page, saved);
    assert.deepEqual(errors, []);
    assert.deepEqual(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), old), s);
  } finally {
    await c.close();
  }
}
const button = (p, name) => p.getByRole('button', { name, exact: true });
const dialog = (p) => p.getByRole('dialog').last();
async function submit(p, label = 'Salvar') {
  await button(dialog(p), label).click();
  await dialog(p).waitFor({ state: 'hidden' });
}

test('C1 · vínculo rejeitado e revalidação defensiva de atribuição importada no navegador', async () => {
  const s = example(),
    a = 'p03-a',
    b = 'p03-b',
    { deal } = findShow(s, a);
  deal.evidence.push({ id: 'restrito', type: 'signal', scope: [a], amount: 500000, paidAt: day });
  for (const [requestId, amount] of [
    ['comum', '5000'],
    ['elegivel', '1'],
  ])
    saveReceipt(s, a, finance, { requestId, amount, date: day });
  attributeReceipt(s, a, finance, {
    receiptId: 'comum',
    values: { [a]: '3500', [b]: '1500' },
    reason: 'Identificado A/B',
  });
  await session(s, 'financeiro/' + a, finance, async (p, saved) => {
    await button(p, 'Conferir sinal').click();
    const select = dialog(p).locator('[name=existingId]');
    assert.equal(await select.locator('option[value=comum]').count(), 0);
    assert.equal(await select.locator('option[value=elegivel]').count(), 1);
    await select.evaluate((e) => e.add(new Option('Pedido desatualizado', 'comum')));
    await select.selectOption('comum');
    await button(dialog(p), 'Confirmar recebimento do sinal').click();
    await dialog(p)
      .getByRole('alert')
      .getByText(/fora do escopo/)
      .waitFor();
    assert.equal(await saved(), null);
    await select.selectOption('elegivel');
    await submit(p, 'Confirmar recebimento do sinal');
    assert.equal((await saved()).deals.find((d) => d.id === deal.id).receipts.length, 2);
  });
  deal.receipts[0].signalId = 'restrito';
  await session(s, 'financeiro/' + b, finance, async (p) => {
    assert.match(await p.locator('.metric').nth(1).innerText(), /R\$\s*0,00/);
    await p.getByText('Condições, pendências e histórico', { exact: true }).click();
    await p
      .getByText(/Atribuição histórica fora/)
      .first()
      .waitFor();
    assert.equal(await button(p, 'Concluir fechamento').isEnabled(), false);
  });
});
test('C2 · mesma quantia, taxa materialmente diferente; conciliação explícita antes de emitir PDF', async () => {
  const s = example(),
    { show } = findShow(s, id);
  show.price = 10000;
  show.composition = { mode: 'fee', fee: 10000 };
  s.production[id].entries = [];
  settle(s, id, false);
  saveReceipt(s, id, finance, { amount: '100', date: day,book:'internal',holder:show.economicTerms.at(-1).holder });
  terms(s, id, { fee: '10,0001' });
  await session(s, 'financeiro/' + id, finance, async (p, saved) => {
    assert.equal(await button(p, 'Concluir fechamento').isEnabled(), false);
    await p.getByText('Condições, pendências e histórico', { exact: true }).click();
    await button(p, 'Conciliar repasses acordados').click();
    await dialog(p).locator('[name=reason]').fill('Conferência com titulares');
    await dialog(p).locator('[name=reagreed]').check();
    await submit(p);
    await button(p, 'Concluir fechamento').click();
    await submit(p, 'Confirmar fechamento');
    const snap = findShow(await saved(), id).show.closures[0];
    assert.equal(snap.terms.fee.units, 100001);
    assert.equal(snap.rows.find((r) => r.kind === 'fee').units, 100001);
  });
});
test('C3 · retirar apenas a anotação errada sem direito; transferência divergente permanece', async () => {
  const s = example(),
    r = position(s, id).rows[0],
    base = { line: r.line, date: day, amount: '150', occurred: true, destination: 'TESTE' };
  for (const [requestId, recipient] of [
    ['real', 'Outro titular'],
    ['erro', r.payee.name],
  ])
    recordEconomicPayment(s, id, finance, { ...base, requestId, recipient });
  await session(s, 'financeiro/' + id, finance, async (p, saved) => {
    await button(p, 'Pagamentos').click();
    const row = p
      .locator('tr')
      .filter({ has: p.locator('[data-command=facts][data-item="' + r.line + '"]') });
    await row.getByRole('button', { name: /Mais ações/ }).click();
    await row.getByRole('menuitem', { name: 'Histórico e correções' }).click();
    await dialog(p).locator('[data-item$="|erro"][data-command=undo]').click();
    await dialog(p).locator('[name=reason]').fill('Anotação duplicada');
    await dialog(p).getByRole('checkbox').check();
    await submit(p);
    const facts = findShow(await saved(), id).show.economicPayments;
    assert.ok(facts[1].voided);
    assert.equal(facts[0].voided, undefined);
    assert.equal(facts[0].amount, 15000);
  });
});
test('U4/U5 · foto e rider com bytes, atualização por seção, participação e responsabilidade por Show', async () => {
  const s = r1Seed(),
    artist = 'Luna Vale';
  const fresh = addDeal(s, 'ana', {
    clientId: 'cliente-norte',
    terms: '',
    shows: [
      {
        ...blankShow(),
        artist,
        title: 'Teste de rider',
        date: '2027-03-11',
        pricingMode: 'breakdown',
        fee: '4500',
        logistics: '1500',
      },
    ],
  }).shows[0];
  await session(
    s,
    'artistas/0',
    'admin',
    async (p, saved) => {
      await button(p, 'Editar perfil').click();
      const image = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=',
        'base64',
      );
      await dialog(p)
        .locator('[name=file]')
        .setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: image });
      await submit(p);
      await p.reload();
      assert.equal(await p.locator('.portrait img').evaluate((el) => el.complete && el.naturalWidth), 1);
      await p.locator('[data-section=rider]').click();
      await dialog(p)
        .locator('[name=file]')
        .setInputFiles({
          name: 'rider.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('Rider A sintético'),
        });
      await submit(p);
      assert.match(await p.getByRole('link', { name: 'rider.txt' }).getAttribute('href'), /base64,/);
      await button(p, 'Editar participações').click();
      const form = dialog(p);
      await form.locator('[name=percent]').first().fill('55');
      assert.match(await form.locator('[data-total]').innerText(), /Restante 5%/);
      await form.locator('[data-add]').click();
      await form.locator('[name=member]').last().fill('Novo titular sintético');
      await form.locator('[name=percent]').last().fill('5');
      await submit(p);
      let data = await saved();
      assert.equal(data.artistRules[artist].at(-1).shares.length, 4);
      assert.equal(findShow(data, id).show.economicTerms[0].versionId, s.artistRules[artist][0].id);
      await p.goto(runtime.base + '/#show/' + fresh.id);
      await button(p, 'Registrar ciência').click();
      await submit(p);
      assert.equal(findShow(await saved(), fresh.id).show.minimumSeen.base, 450000);
      await p.getByText('Rider deste Show', { exact: true }).click();
      await button(p, 'Adaptar rider').click();
      await dialog(p).locator('[name=note]').fill('Retorno extra no palco');
      await submit(p);
      await button(p, 'Responsabilidades do Show').click();
      await dialog(p).locator('[name=finance]').selectOption('external');
      await submit(p);
      data = await saved();
      const actual = findShow(data, fresh.id).show;
      assert.equal(actual.riderChanges[0].note, 'Retorno extra no palco');
      assert.equal(actual.riderOriginal.name, 'Rider técnico padrão');
      assert.equal(actual.financeScope, 'external');
      await role(p, 'artist');
      await p.goto(runtime.base + '/#artistas/0');
      assert.doesNotMatch(await p.locator('main').innerText(), /Novo titular|TESTE|Coletivo Vereda/);
    },
    mobile,
  );
});

test('U3 · corrigir valor, data e destino do pagamento; editar e excluir custos pelo menu', async () => {
  const s = r1Seed();
  await session(
    s,
    'financeiro/' + id,
    finance,
    async (p, saved) => {
      await button(p, 'Pagamentos').click();
      const row = p.locator('tr[data-entry=van]');
      async function menu(row, label) {
        await row.getByRole('button', { name: /Mais ações/ }).click();
        await row.getByRole('menuitem', { name: label, exact: true }).click();
      }
      await row.getByRole('button', { name: 'Marcar pago', exact: true }).click();
      await menu(row, 'Histórico de pagamentos');
      await dialog(p).getByRole('button', { name: 'Corrigir pagamento', exact: true }).click();
      const f = dialog(p);
      await f.getByLabel('Valor pago', { exact: true }).fill('150');
      await f.getByLabel('Data do pagamento', { exact: true }).fill('30/11/2026');
      await f.locator('[name=destination]').fill('PIX-DOCUMENTADO');
      await f.getByLabel('Motivo da correção').fill('Conferência do comprovante sintético');
      await submit(p, 'Salvar correção');
      const payment = (await saved()).production[id].entries.find((e) => e.id === 'van').payments[0];
      assert.deepEqual(
        [payment.amount, payment.previous.amount, payment.date, payment.destination],
        [15000, 150000, '2026-11-30', 'PIX-DOCUMENTADO'],
      );
      await menu(row, 'Excluir lançamento');
      await dialog(p).getByLabel('Motivo da exclusão').fill('Pedido em teste');
      await button(dialog(p), 'Excluir lançamento').click();
      await dialog(p).getByRole('alert').waitFor();
      await p.keyboard.press('Escape');
      await dialog(p).getByRole('button', { name: 'Descartar alterações', exact: true }).click();
      const cost = p.locator('tr[data-entry=materiais]');
      for (const amount of ['150', '105']) {
        await menu(cost, 'Editar lançamento');
        await dialog(p).getByLabel('Valor da despesa').fill(amount);
        await submit(p, 'Salvar despesa');
      }
      assert.match(await cost.locator('[data-label=Valor]').innerText(), /105,00/);
      await menu(cost, 'Excluir lançamento');
      await dialog(p).getByLabel('Motivo da exclusão').fill('Duplicidade confirmada');
      await submit(p, 'Excluir lançamento');
      assert.equal(await cost.count(), 0);
      const entries = (await saved()).production[id].entries;
      const removed = entries.find((e) => e.id === 'materiais');
      assert.equal(removed.revisions.at(-1).previous.amount, 15000);
      assert.equal(removed.removed.by, finance);
      assert.equal(entries.find((e) => e.id === 'van').payments[0].amount, 15000);
    },
    mobile,
  );
});

test('A1 · fallback sem Web Locks preserva a edição anterior e a origem P03 em duas abas', async () => {
  const s = r1Seed();
  await session(s, 'financeiro/' + id, finance, async (p, saved) => {
    const c = p.context();
    await c.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
    await p.reload();
    const other = await c.newPage();
    await other.goto(p.url());
    for (const page of [p, other]) {
      await button(page, 'Pagamentos').click();
      assert.equal(await page.evaluate(() => navigator.locks), undefined);
    }
    await p.locator('[data-entry=van] [data-action=mark-paid]').click();
    const stale = other.locator('tr[data-entry=materiais]');
    await stale.locator('[data-action=mark-paid]').click();
    await stale
      .getByRole('alert')
      .getByText(/outra aba/)
      .waitFor();
    let data = await saved();
    assert.equal(data.production[id].entries.find((e) => e.id === 'van').payments.length, 1);
    assert.equal(data.production[id].entries.find((e) => e.id === 'materiais').payments.length, 0);
    await other.locator('#storage-notice button').click();
    await stale.locator('[data-action=mark-paid]').click();
    data = await saved();
    assert.equal(data.production[id].entries.find((e) => e.id === 'materiais').payments.length, 1);
  });
});

test('G0-1 · conferência pelas duas fichas, origem desconhecida e complemento após recarga', async () => {
  const state = r1Seed();
  const shows = ['Duo Maré', 'Luna Vale'].map((artist, index) => ({
    ...blankShow(), id: 'prova-' + index, artist, title: artist + ' em Recife', date: '2026-12-20',
  }));
  const deal = addDeal(state, 'ana', { terms: '', total: '9000', installments: [], shows,
    clientId: state.clients.find(c => c.owner === 'ana').id });
  const signal = addEvidence(state, deal, 'ana', { requestId: 'sinal-teste', type: 'signal', amount: '3000', paidAt: day, scope: [shows[0].id] });
  addEvidence(state, deal, 'ana', { requestId: 'contrato-teste', type: 'contract', scope: [shows[1].id], signed: true, file: 'Luna.txt' });
  for (const [index, show] of shows.entries()) {
    await session(state, 'financeiro/' + show.id, finance, async (page, saved) => {
      if (index === 0) await page.getByText('Entrada comprovada ou obrigação específica', { exact: true }).click();
      await button(page, 'Conferir sinal').click();
      const modal = dialog(page);
      await modal.getByText('Origem e titular do depósito', { exact: true }).click();
      assert.equal(await modal.locator('[name=book]').inputValue(), 'unknown');
      assert.equal(await modal.locator('[name=holder]').inputValue(), '');
      assert.equal(await modal.locator('[name=originShow]').inputValue(), '');
      await submit(page, 'Confirmar recebimento do sinal');
      await page.reload();
      const savedDeal = async () => (await saved()).deals.find(d => d.id === deal.id);
      const [first] = (await savedDeal()).receipts;
      assert.deepEqual([first.originShow, first.book, first.holder, first.signalId], [null, 'unknown', null, signal.id]);
      if (index === 0) await page.getByText('Entrada comprovada ou obrigação específica', { exact: true }).click();
      const row = page.locator('[data-receipt]').filter({ hasText: 'origem a conferir' });
      await row.getByRole('button', { name: /Mais ações/ }).click();
      await row.getByRole('menuitem', { name: 'Corrigir recebimento' }).click();
      await dialog(page).locator('[name=book]').selectOption('external');
      await dialog(page).locator('[name=holder]').selectOption('r1-vereda');
      await dialog(page).locator('[name=originShow]').selectOption(shows[0].id);
      await dialog(page).locator('[name=reason]').fill('Extrato do Coletivo Vereda');
      await submit(page, 'Salvar correção');
      await page.reload();
      const result = await savedDeal();
      assert.equal(result.receipts.length, 1);
      assert.deepEqual(result.receipts[0].previous, first);
      assert.deepEqual([result.receipts[0].id, result.receipts[0].book, result.receipts[0].holder, result.receipts[0].originShow],
        [first.id, 'external', 'r1-vereda', shows[0].id]);
      assert.deepEqual(result.evidence[0].scope, [shows[0].id]);
    });
  }
});

test('G0-3 · baixa direta pela ficha externa não presume origem ou titular, mesmo após recarga',async()=>{
  const s=example(), b='p03-b';
  const {show}=findShow(s,b);
  changeScopes(s,b,'admin',{finance:'external',assignment:show.productionAssignment});
  await session(s,'financeiro/'+b,finance,async(p,saved)=>{
    const mark=p.locator('[data-action=mark-received]');
    const fold=mark.locator('xpath=ancestor::details[not(@open)]/summary').first();
    if (await fold.count()) await fold.click();
    await mark.click();
    await p.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.deals.some(d=>d.receipts?.length && d.id==='p03-circuito'),key);
    await p.reload();
    const entries=(await saved()).deals.find(d=>d.id==='p03-circuito').receipts;
    assert.equal(entries.length,1);
    assert.deepEqual([entries[0].amount,entries[0].holder??null,entries[0].book??null,entries[0].originShow??null],[500000,null,null,null]);
    assert.equal(await mark.count(),0);
  });
});
test('G0-4 · conflito explícito no extrato mantém o sinal em conferência; vincular o extrato correto',async()=>{
  const s=r1Seed(),{deal}=findShow(s,id);
  for(const [requestId,book,holder] of [['externo','external','r1-vereda'],['interno','internal','r1-palco']])
    saveReceipt(s,id,finance,{requestId,book,holder,date:day,amount:'2999,99'});
  await session(s,'financeiro/'+id,finance,async(p,saved)=>{
    await button(p,'Conferir sinal').click();
    await dialog(p).locator('[name=existingId]').selectOption('externo');
    await button(dialog(p),'Confirmar recebimento do sinal').click();
    await dialog(p).getByRole('alert').getByText(/divergem em classificação da origem e titular efetivo/).waitFor();
    await dialog(p).locator('[name=existingId]').selectOption('interno');
    await submit(p,'Confirmar recebimento do sinal');
    await p.reload();
    const entries=(await saved()).deals.find(d=>d.id===deal.id).receipts;
    assert.equal(entries.length,2);
    assert.equal(entries.find(e=>e.id==='externo').signalId,undefined);
    assert.equal(entries.find(e=>e.id==='interno').signalId,'entrada-veredas');
    await p.getByText('Recebimento confirmado',{exact:true}).waitFor();
  });
});
test('G0-5 · depósito importado com ID de contrato: pendência, desvinculação auditada e fechamento',async()=>{
  const s=example(),{deal,show}=findShow(s,id);
  settle(s,id,false);
  const contract=deal.evidence.find(e=>e.type==='contract');
  s.production[id].receipts=[{id:'importado',amount:1000000,date:day,book:'internal',holder:show.economicTerms.at(-1).holder,signalId:contract.id}];
  await session(s,'financeiro/'+id,finance,async(p,saved)=>{
    assert.equal(await button(p,'Concluir fechamento').isEnabled(),false);
    const row=p.locator('[data-receipt]').filter({hasText:/Vínculo a conferir/});
    await row.getByRole('button',{name:/Mais ações/}).click();
    await row.getByRole('menuitem',{name:'Revisar vínculo ao sinal'}).click();
    await dialog(p).locator('[name=reason]').fill('O extrato comprova um depósito independente');
    await submit(p,'Salvar vínculo');
    await p.reload();
    await button(p,'Concluir fechamento').click();
    await submit(p,'Confirmar fechamento');
    const read=(await saved()).deals.find(d=>d.id===deal.id);
    assert.equal(read.receipts.length,1);
    assert.equal(read.receipts[0].previous.signalId,contract.id);
    assert.equal(read.shows[0].closures[0].received,'1000000');
    assert.equal(read.shows[0].closures[0].receipts[0].signalId,null);
  });
});
