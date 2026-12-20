import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { newShow, signalAndAssign, openProduction } from './show-journey.mjs';

const origin = process.env.E7_ORIGIN;
const password = process.env.E7_FIXTURE_PASSWORD;
const output = process.env.E7_SCREENSHOTS;
assert(origin && password, 'Use o .env.local sintético.');

async function openBrowser() {
  return chromium.launch({ executablePath: process.env.E7_CHROMIUM || undefined, timeout: 15000 });
}

async function signIn(page, user) {
  await page.goto(origin + '/login');
  await page.getByLabel('E-mail').fill(user + '@nine.example');
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(origin + '/inicio');
}

async function checkAccessibilityAndLayout(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `${label}: overflow horizontal detectado (${overflow}px)`);
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  assert.equal(
    axe.violations.length,
    0,
    `${label}: violações Axe encontradas: ${JSON.stringify(axe.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })))}`,
  );
}

async function shot(page, file) {
  if (!output) return;
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: `${output}/${file}`, fullPage: true });
}

test('E7.3 Browser E2E · Mesa Financeiro (UX-01-A), Conferência de Sinal, Baixa de Obrigações, Fechamento v1 e revisão v2, PDF do Artista, Taxas de equipes, Axe 0 e Mobile 390/320/1024', async () => {
  const browser = await openBrowser();
  try {
    const showTitle = 'Festival Financeiro E2E ' + randomUUID().slice(0, 4);
    const seller = await browser.newPage();
    const admin = await browser.newPage();
    await signIn(seller, 'vendedor');
    await newShow(seller, {
      title: showTitle, date: '2027-10-15', time: '21:00', price: '1500,00',
      installments: [['500,00', '2027-10-01'], ['1000,00', '2027-10-10']],
    });
    await signIn(admin, 'admin');
    const showId = await signalAndAssign(seller, admin, showTitle, '500,00', '2027-10-01');
    await seller.close();
    await admin.close();
    const producer = await browser.newPage();
    await signIn(producer, 'segunda');
    await openProduction(producer);
    await producer.getByRole('link').filter({ hasText: showTitle }).click();
    await producer.getByRole('button', { name: '+ Adicionar despesa' }).click();
    await producer.getByLabel('Descrição da despesa', { exact: true }).fill('Equipe de palco');
    await producer.getByLabel('Valor (R$)', { exact: true }).fill('300,00');
    await producer.getByLabel('Quem deve receber ou ser ressarcido?', { exact: true }).fill('Palco ' + randomUUID().slice(0, 8));
    await producer.getByLabel('Pix ou dados de recebimento', { exact: true }).fill('palco@pix.example');
    await producer.getByRole('button', { name: 'Salvar despesa' }).click();
    await producer.getByText('Equipe de palco', { exact: true }).first().waitFor();
    await producer.getByRole('button', { name: 'Entregar ao Financeiro' }).first().click();
    await producer.getByRole('button', { name: 'Confirmar entrega' }).click();
    await producer.getByText('Prestação de Produção entregue ao Financeiro.').waitFor();
    await producer.close();

    // 1) Desktop 1440px · Financeiro lista + Aba Taxas de equipes + Mesa do Show -> Fechamento v1
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await signIn(page, 'financeiro');

    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.waitForURL(origin + '/financeiro');
    await page.getByRole('heading', { name: 'Financeiro' }).waitFor();
    await checkAccessibilityAndLayout(page, 'E73 Financeiro lista 1440');
    await shot(page, 'E73-01-financeiro-lista-1440.png');

    // Aba Taxas de equipes
    const tabFees = page.getByRole('tab', { name: /Taxas de equipes/i });
    await tabFees.click();
    await page.getByRole('region', { name: /Conferência consolidada de Taxas de equipes/i }).waitFor();
    await checkAccessibilityAndLayout(page, 'E73 Taxas de equipes 1440');
    await shot(page, 'E73-02-taxas-equipes-1440.png');

    // Volta para aba Shows e abre o Show criado
    await page.getByRole('tab', { name: /Shows/i }).click();
    await page.getByRole('link', { name: new RegExp(showTitle) }).click();
    await page.waitForURL(origin + '/financeiro/' + showId);
    await page.getByRole('heading', { name: showTitle }).waitFor();
    await checkAccessibilityAndLayout(page, 'E73 Financeiro Show aberto 1440');
    await shot(page, 'E73-03-financeiro-show-1440.png');

    await page.setViewportSize({ width: 320, height: 800 });
    await checkAccessibilityAndLayout(page, 'V86 Financeiro aberto com ações de sinal 320');
    await shot(page, 'V86-financeiro-aberto-320.png');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Confirma sinal 500 -> Parcela 2 libera "Marcar recebido" (1.000) -> clica "Marcar recebido"
    await page.getByRole('button', { name: 'Confirmar sinal' }).click();
    await page.getByText(/Sinal confirmado/).waitFor();
    // A07: o servidor conclui a transação, mas o navegador perde somente a resposta.
    let committed = 0;
    await page.route('**/api/foundation/command', async route => {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      committed++;
      await route.abort('connectionreset');
    }, { times: 1 });
    await page.getByRole('button', { name: 'Marcar recebido' }).click();
    await page.getByText(/Parcela 2 marcada como recebida/).waitFor();

    assert.equal(committed, 1);
    const checked = await page.request.get(origin + '/api/foundation/finance/' + showId);
    const state = await checked.json();
    assert.equal(state.receiptsSummary.netReceivedCents, '150000');
    assert.equal(state.receipts.filter(r => r.amountCents === '100000').length, 1);

    // Descartar a resposta de cada comando até a v2. Qualquer reenvio muda a sequência.
    const lost = [];
    await page.route('**/api/foundation/command', async route => {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      lost.push(route.request().postDataJSON().action);
      await route.abort('connectionreset');
    });

    // Paga custo da Produção (300,00) via modal nativo <dialog>
    await page.getByRole('tab', { name: 'Pagamentos', exact: true }).click();
    await page.getByRole('button', { name: 'Pagar', exact: true }).click();
    const dlg = page.locator('dialog[open]');
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Confirmar' }).click();
    await page.getByText(/Pagamento de custo registrado/).waitFor();

    // Edita condições econômicas: Fee 5% (75) e Comissão 5% (75) -> carreira 1.050 (525 cada)
    await page.getByRole('button', { name: 'Editar condições econômicas' }).click();
    await dlg.waitFor();
    await dlg.getByLabel('Fee Nine (%)').fill('5');
    await dlg.getByLabel('Comissão (%)').fill('5');
    const discard = page.waitForEvent('dialog');
    const cancel = dlg.getByRole('button', { name: 'Cancelar' }).click();
    const question = await discard;
    assert.match(question.message(), /Descartar/);
    await question.dismiss();
    await cancel;
    assert.equal(await dlg.getByLabel('Comissão (%)').inputValue(), '5');
    await dlg.getByRole('button', { name: 'Confirmar' }).click();
    await page.getByText(/Condições econômicas do Show atualizadas/).waitFor();

    // Acerta Fee próprio (PF-C05) + paga Comissão e ambas participações da carreira via ação direta!
    await page.getByRole('button', { name: 'Acertar Fee próprio' }).click();
    await page.getByText(/Fee próprio acertado/).waitFor();
    for (let i = 0; i < 3; i++) {
      const btn = page.getByRole('button', { name: 'Marcar como pago' }).first();
      await btn.waitFor();
      await btn.click();
      await page.waitForFunction(remaining =>
        [...document.querySelectorAll('button')].filter(button => button.textContent.trim() === 'Marcar como pago').length === remaining,
        2 - i,
      );
    }

    // Fecha apresentação v1 e gera PDF privado do Artista!
    const closeBtn = page.getByRole('button', { name: /Fechar apresentação/i }).first();
    await closeBtn.waitFor();
    await closeBtn.click();
    await page.getByText(/Fechamento v1 concluído/).waitFor();
    await checkAccessibilityAndLayout(page, 'E73 Financeiro Show fechado 1440');
    await shot(page, 'E73-04-financeiro-fechado-1440.png');
    await page.getByRole('button', { name: 'Abrir revisão', exact: true }).click();
    await dlg.getByLabel(/Motivo da revisão/).fill('Revisão de conferência dos comprovantes');
    await dlg.getByRole('button', { name: 'Confirmar' }).click();
    await page.getByText(/Revisão contextual aberta/).waitFor();
    await closeBtn.click();
    await page.getByText(/Fechamento v2 concluído/).waitFor();
    assert.deepEqual(lost, [
      'production.payment.record', 'finance.terms.save',
      ...Array(4).fill('finance.obligation.payment.markPaid'),
      'finance.show.close', 'finance.show.review.open', 'finance.show.close',
    ]);
    await ctx.close();

    // 2) Artista (Sol da Serra) vê "Meus demonstrativos fechados" no /inicio e baixa seu próprio PDF!
    const artistCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const artistPage = await artistCtx.newPage();
    await signIn(artistPage, 'artista');
    await artistPage.getByRole('heading', { name: 'Meus demonstrativos fechados' }).waitFor();
    assert.equal(await artistPage.getByRole('link', { name: 'Financeiro', exact: true }).count(), 0, 'Artista não vê menu Financeiro');
    await checkAccessibilityAndLayout(artistPage, 'E73 Artista Home PDF 1440');
    await shot(artistPage, 'E73-05-artista-home-pdf-1440.png');
    const statement = artistPage.locator('.fin-line-row').filter({ hasText: showTitle }).filter({ hasText: 'Fechamento v2' });
    const pdfUrl = await statement.getByRole('link', { name: 'Baixar PDF v2' }).getAttribute('href');
    assert(pdfUrl?.startsWith('/api/foundation/documents/'));
    const pdf = await artistPage.request.get(origin + pdfUrl);
    assert.equal(pdf.status(), 200);
    const contents = (await pdf.body()).toString('latin1');
    assert(contents.includes(showTitle));
    assert.match(contents, /Fechamento v2/);
    assert.match(contents, /1\.050,00/);
    assert.doesNotMatch(contents, /@pix\.example/);
    await artistCtx.close();

    // 3) Mobile 390px + 320px + Tablet 1024px (0 overflow horizontal, Axe 0)
    for (const [w, h, shotList, shotShow] of [
      [390, 844, 'E73-06-financeiro-lista-390.png', 'E73-07-financeiro-show-390.png'],
      [320, 700, null, null],
      [1024, 680, null, null],
    ]) {
      const mCtx = await browser.newContext({ viewport: { width: w, height: h } });
      const mPage = await mCtx.newPage();
      await signIn(mPage, 'financeiro');
      await mPage.goto(origin + '/financeiro');
      await mPage.getByRole('heading', { name: 'Financeiro' }).waitFor();
      await checkAccessibilityAndLayout(mPage, `E73 Financeiro lista ${w}px`);
      if (shotList) await shot(mPage, shotList);
      await mPage.goto(origin + '/financeiro/' + showId);
      await mPage.getByRole('heading', { name: showTitle }).waitFor();
      await checkAccessibilityAndLayout(mPage, `E73 Financeiro show ${w}px`);
      if (shotShow) await shot(mPage, shotShow);
      await mPage.getByRole('tab', { name: 'Pagamentos', exact: true }).click();
      await checkAccessibilityAndLayout(mPage, `V80 Financeiro pagamentos ${w}px`);
      await mCtx.close();
    }
  } finally {
    await browser.close();
  }
});

test('V84 · venda, sinal conferido, cancelamento e devolução parcial por interface', { timeout: 120000 }, async () => {
  const browser = await openBrowser();
  try {
    const seller = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const admin = await browser.newPage();
    const finance = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const title = 'Encontro da Serra ' + randomUUID().slice(0, 6);
    await signIn(seller, 'vendedor');
    await newShow(seller, { title, date: '2028-04-29', time: '19:00', price: '8500,00' });
    await signIn(admin, 'admin');
    const id = await signalAndAssign(seller, admin, title, '2000,00', '2026-12-11');
    await signIn(finance, 'financeiro');
    await finance.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro', exact: true }).click();
    await finance.getByRole('link', { name: new RegExp(title) }).click();
    await finance.getByRole('button', { name: 'Confirmar sinal' }).click();
    await finance.getByText(/Sinal confirmado/).waitFor();
    await seller.reload();
    await seller.locator('.show-card .row-menu summary').first().click();
    await seller.getByRole('button', { name: 'Cancelar apresentação' }).click();
    const cancel = seller.locator('dialog[open]');
    await cancel.getByLabel(/Motivo/).fill('Cancelamento com retenção parcial de R$ 1.500,00.');
    await shot(seller, 'V84-cancelar-390.png');
    await cancel.getByRole('button', { name: 'Confirmar alteração' }).click();
    await cancel.waitFor({ state: 'detached' });
    await finance.reload();
    await finance.getByRole('button', { name: '+ Devolução' }).click();
    const refund = finance.locator('dialog[open]');
    await refund.getByLabel('Valor (R$)').fill('500,00');
    await refund.getByLabel('Data efetiva').fill('2026-12-12');
    await shot(finance, 'V84-devolucao-390.png');
    await refund.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await refund.waitFor({ state: 'detached' });
    await finance.reload();
    await finance.getByRole('heading', { name: title }).waitFor();
    const facts = await (await finance.request.get(origin + '/api/foundation/finance/' + id)).json();
    assert.equal(facts.phase, 'CANCELED');
    assert.equal(facts.economics.baseFeeCents, '150000');
    assert.equal(facts.economics.canceledNeedsResolution, true);
    await shot(finance, 'V84-retencao-390.png');
  } finally { await browser.close(); }
});

test('V88 S37 · venda única, duas custódias, comissão na origem, v1/v2 e D07', {timeout:150000}, async () => {
  const {artist, key, workspace} = await import('../scripts/fixture-ids.mjs');
  const browser = await openBrowser();
  const admin = await browser.newPage();
  const get = async (p,path) => {
    const res = await p.request.get(origin + '/api/foundation/' + path);
    assert.equal(res.status(),200,path);
    return res.json();
  };
  const configure = async payload => {
    const res = await admin.request.post(origin + '/api/foundation/command', {
      headers:{origin}, data:{context:null,...payload},
    });
    assert.equal(res.status(),200, payload.action);
  };
  const membership = async (active,artistIds) => {
    const p = await get(admin,'people/' + key(107));
    const prev = p.memberships.find(m=>m.teamId === workspace.external && m.role === 'FINANCE');
    await configure({action:'membership.set',personId:key(107),teamId:workspace.external,role:'FINANCE',
      active,artistIds,expectedRevision:prev?.revision ?? null,reason:'Laboratório S37'});
  };
  const button = (p,name) => p.getByRole('button',{name,exact:typeof name==='string'}).first();
  const dialog = p => p.locator('dialog[open]');
  const confirm = async p => {
    await button(dialog(p),'Confirmar').click();
    await dialog(p).waitFor({state:'detached'});
  };
  const pages = [];
  let configured = false;
  try {
    await signIn(admin,'admin');
    await configure({action:'artist.link',teamId:workspace.external,artistId:artist.nine});
    await membership(true,[artist.nine]);
    configured = true;
    for (const role of ['vendedor','externo','financeiro']) {
      const page = await browser.newPage();
      page.setDefaultTimeout(12000);
      await signIn(page,role);
      pages.push(page);
    }
    const [seller,external,nine] = pages;
    const title = 'Virada de Gestão ' + randomUUID().slice(0,7);
    await newShow(seller,{title,date:'2028-08-12',time:'21:00',price:'10000,00'});
    const id = await signalAndAssign(seller,admin,title,'2000,00','2027-10-01');
    const detail = p => get(p,'finance/'+id);
    const assign = async team => {
      await button(admin,'Alterar financeiro').click();
      await dialog(admin).getByLabel('Equipe responsável pelo financeiro').selectOption('team:'+team);
      await button(dialog(admin),'Salvar responsabilidade').click();
      await dialog(admin).waitFor({state:'detached'});
    };
    const open = async p => {
      await p.getByRole('navigation',{name:'Navegação principal'}).getByRole('link',{name:'Financeiro',exact:true}).click();
      await p.locator('a[href="/financeiro/'+id+'"]').click();
      await p.getByRole('heading',{name:title}).waitFor();
    };
    await assign(workspace.external);
    assert.equal((await detail(admin)).operatingTeamId,workspace.external);
    await open(external);
    await button(external,'Confirmar sinal').click();
    await external.getByText(/Sinal confirmado e consolidado/).waitFor();
    await external.getByRole('tab',{name:'Pagamentos',exact:true}).click();
    await button(external,'Editar condições econômicas').click();
    await dialog(external).getByLabel('Fee Nine (%)').fill('0');
    await dialog(external).getByLabel('Comissão (%)').fill('10');
    await confirm(external);
    assert.equal((await detail(external)).economics.commissionCents,'100000');
    await assign(workspace.nine);
    await open(nine);
    const before = await detail(nine);
    const provisional = await get(admin,'reports?view=admin&scope=all&period=all');
    assert.equal(provisional.metrics.sharesProvisional.entries.filter(r=>r.showId===id)
      .reduce((v,r)=>v+BigInt(r.amountCents),0n),900000n);
    assert.equal(before.terms.version,0);
    assert.equal(before.receiptsSummary.dealRemainingCents,'800000');
    assert.equal(before.receiptsSummary.custodyCents,'0');
    assert.equal(before.economics.commissionCents,'0');
    assert.equal(before.economics.resultCents,'0');
    // Falha após commit e também na reconciliação. A aba recarregada
    // deve verificar a intenção anterior antes de aceitar um segundo valor.
    let sent = 0;
    await nine.route('**/api/foundation/command', async route => {
      sent++;
      if (sent > 1) return route.continue();
      assert.equal((await route.fetch()).status(),200);
      await route.abort('connectionreset');
    });
    await nine.route('**/api/foundation/reconcile', route => route.abort('connectionreset'), {times:1});
    await button(nine,'+ Recebimento').click();
    await dialog(nine).getByLabel('Valor (R$)').fill('3000,00');
    await button(dialog(nine),'Confirmar').click();
    await nine.getByText(/não foi possível confirmar o envio/i).first().waitFor();
    assert.equal(await dialog(nine).getByLabel('Valor (R$)').inputValue(),'3000,00');
    await nine.reload();
    await button(nine,'+ Recebimento').click();
    await dialog(nine).getByLabel('Valor (R$)').fill('5000,00');
    await button(dialog(nine),'Confirmar').click();
    await nine.getByText(/operação anterior já foi salva/i).first().waitFor();
    assert.equal(sent,1);
    assert.equal((await detail(nine)).receiptsSummary.dealRemainingCents,'500000');
    await confirm(nine);
    assert.equal(sent,2);
    await button(nine,'+ Registrar repasse').click();
    await confirm(nine);
    await nine.getByText(/Repasse real entre equipes registrado/).waitFor();
    await external.reload();
    const own = (await get(seller,'own-commissions')).filter(r=>r.showId===id);
    assert.equal(own.length,1);
    assert.equal(own[0].dueCents,'100000');
    const old = await detail(external);
    assert.equal(old.canEdit,false);
    assert.equal(old.receiptsSummary.custodyCents,'0');
    assert.equal(old.receiptsSummary.outgoingCents,'200000');
    assert.equal(old.economics.resultCents,'900000');
    assert.equal((await detail(nine)).receiptsSummary.custodyCents,'1000000');
    await external.getByRole('tab',{name:'Pagamentos',exact:true}).click();
    const pay = external.getByRole('button',{name:'Marcar como pago',exact:true});
    for(let left=old.obligations.length; left>0; left--) {
      await pay.first().click();
      await external.waitForFunction(n => [...document.querySelectorAll('button')].filter(b=>b.textContent.trim()==='Marcar como pago').length===n,left-1);
    }
    await shot(external,'V88-origem.png');
    await shot(nine,'V88-destino.png');
    const docs = new Set();
    for (const version of [1,2]) {
      for (const p of [external,nine]) {
        if(version===2) {
          await button(p,'Abrir revisão').click();
          await dialog(p).getByLabel(/Motivo da revisão/).fill('Conferência de titularidade');
          await confirm(p);
          if (p === external) {
            await p.getByRole('tab',{name:'Pagamentos',exact:true}).click();
            const commission = p.locator('.fin-line-row').filter({hasText:'Comissão ('}).first();
            await commission.locator('summary').click();
            await button(commission,'Desfazer registro').click();
            await dialog(p).getByLabel('Motivo da correção').fill('Correção de registro da comissão');
            await dialog(p).getByRole('checkbox').check();
            await confirm(p);
            await pay.first().click();
            await pay.first().waitFor({state:'detached'});
            const corrected = (await detail(p)).obligations.find(l=>l.kind==='COMMISSION');
            assert.equal(corrected.payments.filter(r=>r.voided).length,1);
            assert.equal(corrected.paidCents,'100000');
          }
        }
        await button(p,/Fechar apresentação/).click();
        await p.getByText('Fechamento v'+version+' concluído',{exact:false}).first().waitFor();
        const closed = (await detail(p)).closures[0];
        assert.equal(closed.version,version);
        assert.equal(closed.commissionCents,p===external?'100000':'0');
        assert.equal(closed.resultCents,p===external?'900000':'0');
        assert.equal(closed.externalPaidCents,p===external?'1000000':'0');
        docs.add(closed.artistDocument.id);
        const pdf = await p.request.get(origin+'/api/foundation/documents/'+closed.artistDocument.id);
        assert.equal(pdf.status(),200);
        const content = (await pdf.body()).toString('latin1');
        assert.equal(content.slice(0,4),'%PDF');
        assert.match(content,/2\.000,00/);
        if (p===external) assert.match(content,/9\.000,00/);
        else assert.doesNotMatch(content,/9\.000,00/);
        assert.doesNotMatch(content,/@pix\.example/);
      }
    }
    assert.equal(docs.size,4);
    const query = '?view=admin&scope=all&period=all&drillMetric=sharesClosed';
    const report = await get(admin,'reports'+query);
    const rows = metric => report.metrics[metric].entries.filter(r=>r.showId===id);
    const sum = metric => rows(metric).reduce((v,r)=>v+BigInt(r.amountCents),0n);
    assert.equal(rows('closedShows').length,1);
    assert.equal(sum('sharesClosed'),900000n);
    assert.equal(sum('commDue'),100000n);
    assert.equal(sum('commPaid'),100000n);
    const csv = await admin.request.get(origin+'/api/foundation/reports/export'+query);
    assert.equal((await csv.text()).split('\n').filter(l=>l.includes(title)).length,2);
    await membership(false,[]);
    configured = false;
    assert.notEqual((await external.request.get(origin+'/api/foundation/finance/'+id)).status(),200);
  } finally {
    if(configured) await membership(false,[]);
    await browser.close();
  }
});
