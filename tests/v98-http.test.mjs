import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';
import { key, workspace, artist, client, venue, deal } from '../scripts/fixture-ids.mjs';

const target = process.env.E7_HTTP_TEST_TARGET ?? process.env.E7_ORIGIN ?? 'http://127.0.0.1:3108';
const origin = process.env.E7_ORIGIN ?? target;
const password = process.env.E7_FIXTURE_PASSWORD;
assert(password, 'E7_FIXTURE_PASSWORD obrigatório.');

async function withDb(fn) {
  const conn = await mariadb.createConnection(dbConfig());
  try {
    await assertSynthetic(conn);
    return await fn(conn);
  } finally {
    await conn.end();
  }
}

async function clearLoginWindow() {
  await withDb(conn => conn.query('DELETE FROM LoginWindow'));
}

async function post(path, body, cookie) {
  return fetch(`${target}/api/foundation/${path}`, {
    method: 'POST',
    headers: {
      origin,
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function get(path, cookie) {
  return fetch(`${target}/api/foundation/${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

async function login(prefix) {
  const res = await post('login', { email: `${prefix}@nine.example`, password });
  assert.equal(res.status, 200, `Login falhou para ${prefix}: ${res.status}`);
  return res.headers.get('set-cookie').split(';')[0];
}

async function command(cookie, action, payload = {}) {
  return post('command', { action, ...payload }, cookie);
}

async function data(resPromise, expected = 200) {
  const res = await resPromise;
  const text = await res.text();
  assert.equal(res.status, expected, `Esperado ${expected}, recebeu ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

// ============================================================================
// V98 R01 · Identidade institucional Nine estável (systemKey) + dois livros
// ============================================================================
test('V98 R01 · Identidade Nine estável sob rename, externa homônima "Nine", pacote, dois livros centavo a centavo e concorrência', async () => {
  await clearLoginWindow();
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const extMgr = await login('externo');
  const tag = randomUUID().slice(0, 6);

  const orgsBefore = await data(get('organizations', admin));
  const nineOrg = orgsBefore.find(o => o.systemKey === 'NINE');
  const extOrg = orgsBefore.find(o => o.id === key(2));
  assert(nineOrg, 'R01: organização canônica Nine possui systemKey=NINE');
  assert.equal(extOrg.systemKey, null, 'R01: organização externa possui systemKey=null');

  // Autorização: não-ADMIN não altera organização
  assert.equal(
    (
      await command(seller, 'organization.update', {
        context: workspace.nine,
        id: nineOrg.id,
        issuerRevision: nineOrg.issuerRevision,
        name: 'Tentativa Vendedor',
      })
    ).status,
    403,
  );

  // Emite minuta v1 ANTES do rename para comprovar preservação do snapshot v1
  await data(command(admin, 'contract.draft.init', { context: null, dealId: deal.confirmed }));
  const cwsBefore = await data(get(`contracts/${deal.confirmed}`, admin));
  const v1Issued = await data(
    command(admin, 'contract.version.issue', {
      context: null,
      dealId: deal.confirmed,
      revision: cwsBefore.draft.revision,
      requestId: randomUUID(),
    }),
  );
  const v1OrgName = cwsBefore.commercialSnapshot.companyName;

  // Renomeia organização canônica Nine para outro nome
  const renamedName = `Nine Entretenimento ${tag}`;
  const renamedRes = await data(
    command(admin, 'organization.update', {
      context: null,
      id: nineOrg.id,
      issuerRevision: nineOrg.issuerRevision,
      name: renamedName,
      legalName: `Nine Entretenimento Sintético ${tag} LTDA`,
      tradeName: `Nine ${tag}`,
    }),
  );
  assert.equal(renamedRes.systemKey, 'NINE', 'R01: systemKey permanece NINE após renomear organização');

  // Concorrência: issuerRevision obsoleto retorna 409
  assert.equal(
    (
      await command(admin, 'organization.update', {
        context: null,
        id: nineOrg.id,
        issuerRevision: nineOrg.issuerRevision,
        name: 'Conflito Rev',
      })
    ).status,
    409,
    'R01: concorrência otimista em organization.update retorna 409',
  );

  // Unicidade: organização externa não pode assumir o mesmo nome da Nine renomeada
  assert.equal(
    (
      await command(admin, 'organization.update', {
        context: null,
        id: extOrg.id,
        issuerRevision: extOrg.issuerRevision,
        name: renamedName,
      })
    ).status,
    409,
    'R01: organization.update rejeita nome duplicado entre organizações participantes',
  );

  try {
    // Cria organização externa chamada literalmente "Nine" (o antigo literal mágico!) + equipe + artista + cliente
    const spoofOrg = await data(
      command(admin, 'organization.create', {
        context: null,
        name: 'Nine',
      }),
    );
    assert.equal(spoofOrg.systemKey, null, 'R01: organização externa chamada "Nine" jamais recebe systemKey=NINE');
    const spoofTeam = await data(
      command(admin, 'team.create', {
        context: null,
        organizationId: spoofOrg.id,
        name: `Equipe Externa Nine ${tag}`,
      }),
    );
    const spoofArtist = await data(
      command(admin, 'artist.create', {
        context: null,
        teamId: spoofTeam.id,
        name: `Artista Spoof ${tag}`,
        personId: null,
      }),
    );
    const spoofClient = await data(
      command(admin, 'client.create', {
        context: null,
        teamId: spoofTeam.id,
        data: { name: `Cliente Spoof ${tag}` },
      }),
    );

    // 1) Venda na equipe externa cuja organização chama-se literalmente "Nine" -> continua EXTERNAL_TEAM!
    const spoofDeal = await data(
      command(admin, 'deal.create', {
        context: null,
        teamId: spoofTeam.id,
        clientId: spoofClient.id,
        priceMode: 'INDIVIDUAL',
        shows: [
          {
            artistId: spoofArtist.id,
            title: `Show Externa Spoof ${tag}`,
            commercialDate: '2029-09-10',
            clockTime: '22:00',
            pricingComposition: 'GLOBAL',
            price: '5000,00',
          },
        ],
      }),
    );
    const spoofDetail = await data(get(`deals/${spoofDeal.id}`, admin));
    assert.equal(
      spoofDetail.commercialOrigin,
      'EXTERNAL_TEAM',
      'R01: equipe de organização externa chamada "Nine" classifica venda como EXTERNAL_TEAM',
    );
    // Tentar atribuir Produção INTERNAL para equipe da organização externa chamada "Nine" -> rejeitado 422!
    assert.equal(
      (
        await command(admin, 'production.assign', {
          context: null,
          showId: spoofDetail.shows[0].id,
          showRevision: spoofDetail.shows[0].revision,
          productionMode: 'INTERNAL',
          productionTeamId: spoofTeam.id,
        })
      ).status,
      422,
      'R01: organização externa chamada "Nine" não pode usurpar modo INTERNAL',
    );

    // 2) Venda em PACOTE MISTO na Nine RENOMEADA + fechamento dois livros centavo a centavo!
    const ninePkg = await data(
      command(admin, 'deal.create', {
        context: null,
        teamId: workspace.nine,
        ownerPersonId: key(101),
        clientId: client.seller,
        priceMode: 'INDIVIDUAL',
        shows: [
          {
            artistId: artist.nine,
            title: `Pacote R01 Nine Renomeada ${tag}`,
            commercialDate: '2029-09-12',
            clockTime: '21:00',
            venueId: venue.common,
            pricingComposition: 'BREAKDOWN',
            fee: '10000,00',
            logistics: '2000,00',
          },
          {
            artistId: artist.external,
            title: `Pacote R01 Nine Renomeada ${tag}`,
            commercialDate: '2029-09-12',
            clockTime: '23:00',
            venueId: venue.common,
            pricingComposition: 'GLOBAL',
            price: '4000,00',
          },
        ],
      }),
    );
    const pkgDetail = await data(get(`deals/${ninePkg.id}`, admin));
    assert.equal(
      pkgDetail.commercialOrigin,
      'NINE',
      'R01: equipe da Nine renomeada continua classificando novas vendas como NINE',
    );

    const nineShow = pkgDetail.shows.find(s => s.artistId === artist.nine);
    const extShow = pkgDetail.shows.find(s => s.artistId === artist.external);
    assert(nineShow && extShow);

    // Confirma por sinal (R$ 6.000,00)
    await data(
      command(admin, 'evidence.signal.record', {
        context: null,
        dealId: ninePkg.id,
        dealRevision: pkgDetail.revision,
        requestId: randomUUID(),
        showIds: [nineShow.id, extShow.id],
        amount: '6000,00',
        paidAt: '2029-09-01',
      }),
    );
    const pkgAfterSig = await data(get(`deals/${ninePkg.id}`, admin));
    const sNine = pkgAfterSig.shows.find(s => s.id === nineShow.id);
    const sExt = pkgAfterSig.shows.find(s => s.id === extShow.id);

    // Atribui INTERNAL para equipe Nine renomeada e EXTERNAL para Brisa Produções
    await data(
      command(admin, 'production.assign', {
        context: null,
        showId: sNine.id,
        showRevision: sNine.revision,
        productionMode: 'INTERNAL',
        productionTeamId: workspace.nine,
        productionResponsiblePersonId: key(102),
        financeMode: 'INTERNAL',
        financeTeamId: workspace.nine,
      }),
    );
    await data(
      command(admin, 'production.assign', {
        context: null,
        showId: sExt.id,
        showRevision: sExt.revision,
        productionMode: 'EXTERNAL',
        productionTeamId: workspace.external,
        financeMode: 'EXTERNAL',
        financeTeamId: workspace.external,
      }),
    );

    // Financeiro Nine (renomeada): confere sinal, recebe saldo R$ 10.000,00, atribui 12k/4k e repassa R$ 4.000,00 à Brisa!
    const fin0 = await data(get(`finance/${sNine.id}`, admin));
    assert.equal(fin0.nineTeamId, workspace.nine, 'R01: resolveNineTeamId continua apontando para Equipe Nine mesmo após rename');
    assert.equal(fin0.isNineContext, true, 'R01: contexto operacional continua reconhecido como Nine após rename');
    const pendingSig = fin0.signals.find(s => s.status === 'PENDING');
    assert(pendingSig, 'R01: sinal pendente de conferência presente no livro Nine');
    await data(
      command(admin, 'finance.signal.review', {
        context: null,
        showId: sNine.id,
        evidenceId: pendingSig.evidenceId,
        status: 'CONFIRMED',
        book: 'INTERNAL',
        holderIsNineOrg: true,
      }),
    );
    const recSaldo = await data(
      command(admin, 'finance.receipt.save', {
        context: null,
        showId: sNine.id,
        requestId: randomUUID(),
        kind: 'RECEIPT',
        amount: '10000,00',
        date: '2029-09-10',
        book: 'INTERNAL',
        holderIsNineOrg: true,
      }),
    );
    const finRecs = await data(get(`finance/${sNine.id}`, admin));
    for (const r of finRecs.receipts) {
      if (r.id === recSaldo.id) {
        await data(
          command(admin, 'finance.receipt.attribute', {
            context: null,
            showId: sNine.id,
            receiptId: r.id,
            values: { [sNine.id]: '6000,00', [sExt.id]: '4000,00' },
          }),
        );
      } else if (r.kind === 'RECEIPT' && r.amountCents === '600000') {
        await data(
          command(admin, 'finance.receipt.attribute', {
            context: null,
            showId: sNine.id,
            receiptId: r.id,
            values: { [sNine.id]: '6000,00' },
          }),
        );
      }
    }
    await data(
      command(admin, 'finance.transfer.save', {
        context: null,
        showId: sNine.id,
        requestId: randomUUID(),
        amount: '4000,00',
        date: '2029-09-11',
        fromTeamId: workspace.nine,
        toTeamId: workspace.external,
        targetShowId: sExt.id,
        holderIsNineOrg: true,
        note: 'Repasse R01 dois livros com Nine renomeada',
      }),
    );

    // Termos Nine: Fee 10% (R$ 1.000) + Comissão 10% (R$ 1.000) sobre cachê 10k; custo R$ 500 -> carreira R$ 9.500,00!
    await data(
      command(admin, 'production.entry.save', {
        context: null,
        showId: sNine.id,
        area: 'producao',
        kind: 'EXPENSE',
        description: 'Custo R01 centavos',
        receiverQuery: 'Fornecedor R01',
        destination: 'r01@pix.example',
        destinationType: 'PIX',
        amount: '500,00',
      }),
    );
    const prodNine = await data(get(`production/${sNine.id}`, admin));
    const costEntry = prodNine.entries[0];
    await data(
      command(admin, 'production.payment.record', {
        context: null,
        showId: sNine.id,
        entryId: costEntry.id,
        amount: '500,00',
        date: '2029-09-12',
        recipientName: 'Fornecedor R01',
        destinationChoice: 'recorded',
        destinationVersion: costEntry.paymentDetails?.version ?? null,
        destinationType: 'PIX',
        destination: 'r01@pix.example',
        requestId: randomUUID(),
      }),
    );
    await data(
      command(admin, 'finance.terms.save', {
        context: null,
        showId: sNine.id,
        compositionMode: 'BREAKDOWN',
        baseFee: '10000,00',
        logisticsBudget: '2000,00',
        feePercent: '10',
        commissionPercent: '10',
        commissionPersonId: key(101),
      }),
    );
    const finReady = await data(get(`finance/${sNine.id}`, admin));
    assert.equal(finReady.receiptsSummary.attributedToShowCents, '1200000', 'R01: recebido atribuído exato (12k)');
    assert.equal(finReady.receiptsSummary.pendingInboundTransferCents, '0', 'R01: zero repasse pendente no livro Nine');
    assert.equal(finReady.economics.feeCents, '100000', 'R01: Fee 10% sobre cachê original 10k = R$ 1.000,00');
    assert.equal(finReady.economics.commissionCents, '100000', 'R01: Comissão 10% sobre cachê original 10k = R$ 1.000,00');
    assert.equal(
      finReady.economics.resultCents,
      '950000',
      'R01: resultado carreira exato centavo a centavo (12k - 500 - 1k - 1k = 9.500,00)',
    );

    // Quita obrigações Nine e fecha livro Nine
    for (const obl of finReady.obligations) {
      assert(obl.directQuote, `R01: obrigação ${obl.key} deve expor directQuote`);
      await data(
        command(admin, 'finance.obligation.payment.markPaid', {
          context: null,
          showId: sNine.id,
          obligationKey: obl.key,
          obligationKind: obl.kind,
          date: '2029-09-12',
          quote: obl.directQuote,
          requestId: randomUUID(),
        }),
      );
    }
    const closedNine = await data(
      command(admin, 'finance.show.close', {
        context: null,
        showId: sNine.id,
        requestId: randomUUID(),
      }),
    );
    assert.equal(closedNine.version, 1, 'R01: livro Nine fecha v1 normalmente após rename');

    // Livro externo Brisa (com vínculo FINANCE ativo para key 107) enxerga seus R$ 4.000,00 atribuídos e repassados sem pendência!
    const extPersonBefore = await data(get(`people/${key(107)}`, admin));
    const extFinBefore = extPersonBefore.memberships.find(m => m.teamId === workspace.external && m.role === 'FINANCE');
    await data(
      command(admin, 'membership.set', {
        context: null,
        personId: key(107),
        teamId: workspace.external,
        role: 'FINANCE',
        active: true,
        artistIds: [artist.external],
        expectedRevision: extFinBefore ? extFinBefore.revision : null,
        reason: 'Ensaio R01 dois livros',
      }),
    );
    try {
      const finExt = await data(get(`finance/${sExt.id}`, extMgr));
      assert.equal(finExt.receiptsSummary.attributedToShowCents, '400000', 'R01: livro externo recebe atribuição exata de 4k');
      assert.equal(finExt.receiptsSummary.pendingInboundTransferCents, '0', 'R01: repasse 4k quitou integralmente custódia externa');
      assert.equal(finExt.closures.length, 0, 'R01: fechamento do livro Nine jamais fecha irmão externo');
    } finally {
      const extPersonNow = await data(get(`people/${key(107)}`, admin));
      const extFinNow = extPersonNow.memberships.find(m => m.teamId === workspace.external && m.role === 'FINANCE');
      await data(
        command(admin, 'membership.set', {
          context: null,
          personId: key(107),
          teamId: workspace.external,
          role: 'FINANCE',
          active: false,
          artistIds: [],
          expectedRevision: extFinNow ? extFinNow.revision : null,
          reason: 'Limpeza ensaio R01',
        }),
      );
    }

    // Preservação do snapshot contratual v1 emitido antes do rename
    const cwsAfter = await data(get(`contracts/${deal.confirmed}`, admin));
    const v1After = cwsAfter.versions.find(v => v.id === v1Issued.id);
    assert(v1After, 'R01: versão contratual v1 anterior preservada');
    assert.equal(v1After.commercialSnapshot.companyName, v1OrgName, 'R01: nome emissor original preservado no snapshot v1');
    assert.equal(cwsAfter.commercialSnapshot.companyName, `Nine ${tag}`, 'R01: snapshot vigente reflete o novo tradeName editado');
  } finally {
    // Restaura nome original da Nine e remove organização spoof para não afetar testes posteriores
    await withDb(async conn => {
      await conn.query("UPDATE Organization SET name = 'Nine', legalName = NULL, tradeName = NULL WHERE id = ?", [nineOrg.id]);
    });
  }
});

// ============================================================================
// V98 R02 · Ciclo de credenciais explícito (PENDING_INVITE / ACTIVE / DISABLED)
// ============================================================================
test('V98 R02 · Bloqueio legado, revogação de links na troca de senha, concorrência disable/consume, expiração e rate limit', async () => {
  await clearLoginWindow();
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const tag = randomUUID().slice(0, 6);

  // 1) Conta inativa legada (inativa@nine.example: active=false, passwordSetAt=null, lifecycleStatus=DISABLED)
  assert.equal((await post('login', { email: 'inativa@nine.example', password })).status, 401);
  assert.equal(
    (await command(admin, 'account.resetToken.create', { context: null, accountId: key(210) })).status,
    409,
    'R02: conta inativa legada (DISABLED) JAMAIS recebe token INVITE/RESET sem reativação explícita',
  );

  // 2) Conta legada ativa (pré-0014 com passwordSetAt=null) desativada depois -> vira DISABLED e rejeita resetToken (409)
  const pLegacy = await data(command(admin, 'person.create', { context: null, name: `Legado R02 ${tag}` }));
  const legEmail = `legado.r02.${tag}@nine.example`;
  const legProv = await data(command(admin, 'account.provision', { context: null, personId: pLegacy.id, email: legEmail }));
  // Simula estado pré-0014 (active=true, ACTIVE, provisionedAt=null, passwordSetAt=null)
  await withDb(conn =>
    conn.query(
      "UPDATE Account SET active = 1, lifecycleStatus = 'ACTIVE', provisionedAt = NULL, passwordSetAt = NULL WHERE id = ?",
      [legProv.id],
    ),
  );
  const legDetail = await data(get(`people/${pLegacy.id}`, admin));
  await data(
    command(admin, 'account.active', {
      context: null,
      id: legProv.id,
      revision: legDetail.account.revision,
      active: false,
      reason: 'Desativação de conta legada pré-0014',
    }),
  );
  assert.equal(
    (await command(admin, 'account.resetToken.create', { context: null, accountId: legProv.id })).status,
    409,
    'R02: conta legada ativa desativada posteriormente fica DISABLED e não aceita emissão de link',
  );

  // 3) Conta nova (PENDING_INVITE): reemissão invalida link anterior, bloqueio revoga convite pendente
  const pNew = await data(command(admin, 'person.create', { context: null, name: `Convite R02 ${tag}` }));
  const newEmail = `convite.r02.${tag}@nine.example`;
  const prov1 = await data(command(admin, 'account.provision', { context: null, personId: pNew.id, email: newEmail }));
  const tok1 = prov1.setupPath.split('token=')[1];
  assert.equal((await post('login', { email: newEmail, password: 'QualquerSenha123!' })).status, 401);

  // Reemitir convite invalida tok1
  const prov2 = await data(command(admin, 'account.resetToken.create', { context: null, accountId: prov1.id }));
  assert.equal(prov2.purpose, 'INVITE');
  const tok2 = prov2.setupPath.split('token=')[1];
  assert.equal(
    (await post('token-password', { token: tok1, password: `SenhaTest!${tag}11` })).status,
    410,
    'R02: link anterior é invalidado imediatamente ao gerar novo link',
  );

  // Bloquear convite pendente (PENDING_INVITE -> DISABLED) revoga tok2
  const pNewDetail = await data(get(`people/${pNew.id}`, admin));
  assert.equal(pNewDetail.account.lifecycleStatus, 'PENDING_INVITE');
  await data(
    command(admin, 'account.active', {
      context: null,
      id: prov1.id,
      revision: pNewDetail.account.revision,
      active: false,
      reason: 'Convite cancelado',
    }),
  );
  assert.equal(
    (await post('token-password', { token: tok2, password: `SenhaTest!${tag}22` })).status,
    410,
    'R02: bloquear conta PENDING_INVITE revoga convite pendente',
  );
  assert.equal(
    (await command(admin, 'account.resetToken.create', { context: null, accountId: prov1.id })).status,
    409,
    'R02: após bloqueio do convite, conta fica DISABLED e rejeita novo token até reativação deliberada',
  );

  // 4) Corrida concorrente account.active(false) x consumeAccountTokenPassword
  const pRace = await data(command(admin, 'person.create', { context: null, name: `Race R02 ${tag}` }));
  const raceEmail = `race.r02.${tag}@nine.example`;
  const raceProv = await data(command(admin, 'account.provision', { context: null, personId: pRace.id, email: raceEmail }));
  const raceTok = raceProv.setupPath.split('token=')[1];
  const raceDetail = await data(get(`people/${pRace.id}`, admin));
  const [disableRes, consumeRes] = await Promise.all([
    command(admin, 'account.active', {
      context: null,
      id: raceProv.id,
      revision: raceDetail.account.revision,
      active: false,
      reason: 'Bloqueio concorrente R02',
    }),
    post('token-password', { token: raceTok, password: `RacePass!${tag}99` }),
  ]);
  const raceAfter = await data(get(`people/${pRace.id}`, admin));
  if (disableRes.status === 200) {
    assert.equal(consumeRes.status, 410, 'R02: se bloqueio venceu a corrida, consumo do convite falha com 410');
    assert.equal(raceAfter.account.active, false);
    assert.equal(raceAfter.account.lifecycleStatus, 'DISABLED');
  } else {
    assert.equal(consumeRes.status, 200);
    assert.equal(disableRes.status, 409, 'R02: se consumo venceu a corrida, bloqueio com revision obsoleto falha com 409');
    assert.equal(raceAfter.account.active, true);
    assert.equal(raceAfter.account.lifecycleStatus, 'ACTIVE');
  }

  // 5) Fluxo legítimo INVITE -> ACTIVE -> expiração -> RESET revogado por changeOwnPassword -> RESET legítimo
  const pOk = await data(command(admin, 'person.create', { context: null, name: `Fluxo R02 ${tag}` }));
  const okEmail = `fluxo.r02.${tag}@nine.example`;
  const okProv = await data(command(admin, 'account.provision', { context: null, personId: pOk.id, email: okEmail }));
  const okInv = okProv.setupPath.split('token=')[1];
  const pass1 = `FluxoPass1!${tag}`;
  await data(post('token-password', { token: okInv, password: pass1 }));
  // Uso único
  assert.equal((await post('token-password', { token: okInv, password: pass1 })).status, 410);

  const okLogin1 = await post('login', { email: okEmail, password: pass1 });
  assert.equal(okLogin1.status, 200);
  const okCookie = okLogin1.headers.get('set-cookie').split(';')[0];

  // ADMIN emite RESET; antes de usar, usuário altera própria senha -> RESET pendente DEVE ser revogado!
  const reset1 = await data(command(admin, 'account.resetToken.create', { context: null, accountId: okProv.id }));
  assert.equal(reset1.purpose, 'RESET');
  const resetTok1 = reset1.setupPath.split('token=')[1];
  const pass2 = `FluxoPass2!${tag}`;
  const changeRes = await data(
    command(okCookie, 'account.password.change', {
      context: null,
      currentPassword: pass1,
      newPassword: pass2,
    }),
  );
  assert(changeRes.revokedTokens >= 1, 'R02: changeOwnPassword reporta revogação de links pendentes');
  assert.equal(
    (await post('token-password', { token: resetTok1, password: `NaoPode!${tag}` })).status,
    410,
    'R02: link RESET pendente é revogado ao usuário trocar a própria senha',
  );

  // Token expirado retorna 410 sem ativar/alterar senha
  const resetExp = await data(command(admin, 'account.resetToken.create', { context: null, accountId: okProv.id }));
  await withDb(conn =>
    conn.query('UPDATE AccountToken SET expiresAt = DATE_SUB(NOW(3), INTERVAL 5 MINUTE) WHERE id = ?', [resetExp.id]),
  );
  assert.equal(
    (await post('token-password', { token: resetExp.setupPath.split('token=')[1], password: `Expirado!${tag}` })).status,
    410,
    'R02: link expirado é rejeitado com 410',
  );

  // Reset legítimo funciona e permite login com nova senha
  const reset2 = await data(command(admin, 'account.resetToken.create', { context: null, accountId: okProv.id }));
  const pass3 = `FluxoPass3!${tag}`;
  await data(post('token-password', { token: reset2.setupPath.split('token=')[1], password: pass3 }));
  assert.equal((await post('login', { email: okEmail, password: pass3 })).status, 200);

  // Rate limit global + por prefixo em token-password
  await clearLoginWindow();
  const fakeTok = 'a'.repeat(64);
  for (let i = 0; i < 8; i++) {
    const r = await post('token-password', { token: fakeTok, password: 'SenhaFakeValida123!' });
    assert.equal(r.status, 410);
  }
  const rateLimited = await post('token-password', { token: fakeTok, password: 'SenhaFakeValida123!' });
  assert.equal(rateLimited.status, 429, 'R02: rate limit por prefixo bloqueia na 9ª tentativa');
  await clearLoginWindow();

  // Zero segredos na auditoria
  const auditRows = await data(get(`audit?entity=account&q=${encodeURIComponent(tag)}`, admin));
  const serialized = JSON.stringify(auditRows);
  for (const secret of [tok1, tok2, okInv, resetTok1, pass1, pass2, pass3]) {
    assert(!serialized.includes(secret), 'R02: nenhum token ou senha pode aparecer na auditoria');
  }
});

// ============================================================================
// V98 R03 · Biblioteca /api/foundation/documents (501+ docs, pacotes >3, sem N+1)
// ============================================================================
test('V98 R03 · Biblioteca completa com 505 docs externos mais recentes, pacote de 4 shows, busca, arquivo ausente e contagem de queries', async () => {
  await clearLoginWindow();
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const artistUser = await login('artista');
  const tag = randomUUID().slice(0, 6);

  // Cria 1 acordo externo para ancorar 505 documentos privados sintéticos mais recentes (fora da alçada Nine seller)
  const extDeal = await data(
    command(admin, 'deal.create', {
      context: null,
      teamId: workspace.external,
      clientId: client.external,
      priceMode: 'INDIVIDUAL',
      shows: [
        {
          artistId: artist.external,
          title: `Show Carga Ext R03 ${tag}`,
          commercialDate: '2029-10-05',
          clockTime: '22:00',
          pricingComposition: 'GLOBAL',
          price: '3000,00',
        },
      ],
    }),
  );

  // Cria 1 pacote Nine com 4 apresentações (>3 shows!) sob seller@nine.example e emite minuta PDF
  const pkg4 = await data(
    command(seller, 'deal.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [
        { artistId: artist.nine, title: `Pkg4 Show1 ${tag}`, commercialDate: '2029-10-10', clockTime: '20:00', pricingComposition: 'FEE', fee: '2000,00' },
        { artistId: artist.nine, title: `Pkg4 Show2 ${tag}`, commercialDate: '2029-10-11', clockTime: '21:00', pricingComposition: 'FEE', fee: '2000,00' },
        { artistId: artist.nine, title: `Pkg4 Show3 ${tag}`, commercialDate: '2029-10-12', clockTime: '22:00', pricingComposition: 'FEE', fee: '2000,00' },
        { artistId: artist.nineSecond, title: `Pkg4 QuartoShowUnico ${tag}`, commercialDate: '2029-10-13', clockTime: '23:00', pricingComposition: 'FEE', fee: '2500,00' },
      ],
    }),
  );
  const pkg4Detail = await data(get(`deals/${pkg4.id}`, seller));
  const fourthShow = pkg4Detail.shows.find(s => s.title.includes('QuartoShowUnico'));
  assert(fourthShow, 'R03: 4ª apresentação criada no pacote');

  await data(command(admin, 'contract.draft.init', { context: null, dealId: pkg4.id }));
  const cws4 = await data(get(`contracts/${pkg4.id}`, admin));
  const issued4 = await data(
    command(admin, 'contract.version.issue', {
      context: null,
      dealId: pkg4.id,
      revision: cws4.draft.revision,
      requestId: randomUUID(),
    }),
  );
  const pkg4DocId = issued4.documentId;

  // Insere 1 documento antigo autorizado (arquivo ausente no disco) + 505 documentos mais recentes da equipe externa
  const missingFileDocId = randomUUID();
  const bulkIds = [missingFileDocId];
  for (let i = 0; i < 505; i++) bulkIds.push(randomUUID());

  try {
    await withDb(async conn => {
      // Documento autorizado da Nine com data antiga (2025-01-01) e storageKey ausente no disco
      await conn.query(
        `INSERT INTO PrivateDocument
          (id, dealId, showId, ownerTeamId, kind, version, originalName, mimeType, byteSize, sha256, storageKey, uploadedByAccountId, uploadedByPersonId, uploadedAt)
         VALUES (?, ?, NULL, ?, 'CONTRACT_SIGNED', 99, ?, 'application/pdf', 128, ?, ?, ?, ?, '2025-01-01 10:00:00.000')`,
        [
          missingFileDocId,
          pkg4.id,
          workspace.nine,
          `AntigoAutorizadoR03_${tag}.pdf`,
          'b'.repeat(64),
          `bb/${missingFileDocId}.pdf`,
          key(201),
          key(101),
        ],
      );

      // 505 documentos mais recentes (2029-12-01) da equipe externa (fora da alçada do vendedor Nine!)
      const batchValues = [];
      for (let i = 1; i < bulkIds.length; i++) {
        const docId = bulkIds[i];
        batchValues.push([
          docId,
          extDeal.id,
          workspace.external,
          `ExtCarga_${i}_${tag}.pdf`,
          'c'.repeat(64),
          `cc/${docId}.pdf`,
          key(207),
          key(107),
        ]);
      }
      await conn.batch(
        `INSERT INTO PrivateDocument
          (id, dealId, showId, ownerTeamId, kind, version, originalName, mimeType, byteSize, sha256, storageKey, uploadedByAccountId, uploadedByPersonId, uploadedAt)
         VALUES (?, ?, NULL, ?, 'CONTRACT_SIGNED', 1, ?, 'application/pdf', 64, ?, ?, ?, ?, '2029-12-01 10:00:00.000')`,
        batchValues,
      );
    });

    // 1) Vendedor Nine enxerga o documento ANTIGO (2025) mesmo com 505 docs externos de 2029 na frente!
    const sellerDocs = await data(get(`documents?q=${encodeURIComponent(tag)}`, seller));
    assert(
      sellerDocs.items.some(d => d.id === missingFileDocId),
      'R03: documento próprio antigo NÃO desaparece atrás de 505 documentos mais recentes fora da alçada',
    );
    assert(
      !sellerDocs.items.some(d => d.originalName.startsWith('ExtCarga_')),
      'R03: zero vazamento cross-team dos 505 documentos externos',
    );
    assert(
      sellerDocs.queryStats && sellerDocs.queryStats.dbQueries <= 2,
      `R03: consulta sem N+1 (dbQueries=${sellerDocs.queryStats?.dbQueries})`,
    );
    assert(!JSON.stringify(sellerDocs).includes('storageKey'), 'R03: storageKey NUNCA exposto');

    // 2) Pacote com 4 shows: contexto completo, filtro pelo 4º artista (nineSecond), filtro pelo 4º showId e busca pelo título do 4º show!
    const byFourthArtist = await data(get(`documents?artistId=${artist.nineSecond}&dealId=${pkg4.id}`, seller));
    const pkgRow = byFourthArtist.items.find(d => d.id === pkg4DocId);
    assert(pkgRow, 'R03: filtro por artistId do 4º show do pacote localiza o documento');
    assert.equal(pkgRow.isPackage, true);
    assert.equal(pkgRow.shows.length, 4, 'R03: contexto carrega todas as 4 apresentações do pacote (sem take:3)');
    assert(pkgRow.artistIds.includes(artist.nine) && pkgRow.artistIds.includes(artist.nineSecond));

    const byFourthShow = await data(get(`documents?showId=${fourthShow.id}`, seller));
    assert(byFourthShow.items.some(d => d.id === pkg4DocId), 'R03: filtro por showId da 4ª apresentação funciona');

    const byFourthTitle = await data(get(`documents?q=${encodeURIComponent('QuartoShowUnico ' + tag)}`, seller));
    assert(byFourthTitle.items.some(d => d.id === pkg4DocId), 'R03: busca textual encontra título da 4ª apresentação');

    // 3) Arquivo ausente no disco retorna 404 limpo (sem 500 e sem vazar caminho)
    const missingRes = await get(`documents/${missingFileDocId}`, seller);
    assert.equal(missingRes.status, 404, 'R03: arquivo ausente no storage retorna 404 limpo');
    const missingBody = await missingRes.text();
    assert(!missingBody.includes('storageKey') && !missingBody.includes('.private-storage'));

    // 4) ADMIN em contexto global vê >500 docs com paginação real (totalCount >= 505)
    const adminPage1 = await data(get(`documents?q=${encodeURIComponent('ExtCarga_')}&limit=50&page=1`, admin));
    assert(adminPage1.totalCount >= 505, `R03: ADMIN conta todo o acervo sem corte 500 (totalCount=${adminPage1.totalCount})`);
    assert(adminPage1.totalPages >= 11);
    assert.equal(adminPage1.items.length, 50);

    // 5) Artista não vê nenhum dos 505 docs externos nem as minutas comerciais do pacote
    const artDocs = await data(get(`documents?q=${encodeURIComponent(tag)}`, artistUser));
    assert.equal(artDocs.totalCount, 0, 'R03: papel Artista não enxerga documentos comerciais/externos');
  } finally {
    // Limpa os 506 documentos sintéticos de carga para manter a base rápida
    await withDb(async conn => {
      const placeholders = bulkIds.map(() => '?').join(',');
      await conn.query(`DELETE FROM PrivateDocument WHERE id IN (${placeholders})`, bulkIds);
    });
  }
});

// ============================================================================
// V98 R04 · Solicitações de carteira com revalidação vigente e paginação >50
// ============================================================================
test('V98 R04 · Revalidação de permissões na aprovação, invalidação automática, concorrência e paginação >50', async () => {
  await clearLoginWindow();
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller1 = await login('vendedor'); // Renato (key 101)
  let seller2 = await login('segunda'); // Elisa (key 102)
  await data(command(seller2, 'context', { teamId: workspace.nine }));
  const extSeller = await login('ext-vendas'); // Nina (equipe externa)
  const tag = randomUUID().slice(0, 6);
  const docNum = `99.${String(Date.now()).slice(-3)}.444/0001-55`;

  // Seller 1 cria cliente exclusivo com CNPJ
  const cli = await data(
    command(seller1, 'client.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      data: {
        name: `Cliente Privado R04 ${tag}`,
        documentType: 'CNPJ',
        documentNumber: docNum,
        documentCountry: 'Brasil',
      },
    }),
  );

  // Vendedor de equipe errada não pode solicitar acesso a cliente da Nine (403 cego)
  const wrongTeamRes = await command(extSeller, 'client.access.request', {
    context: workspace.external,
    teamId: workspace.nine,
    documentType: 'CNPJ',
    documentNumber: docNum,
    documentCountry: 'Brasil',
  });
  assert.equal(wrongTeamRes.status, 403);
  assert(!(await wrongTeamRes.text()).includes(`Cliente Privado R04 ${tag}`), 'R04: erro não vaza nome do cliente');

  // Seller 2 (Elisa) solicita acesso cego -> 200 PENDING (sem vazar nome ou ID do cliente)
  const req1 = await data(
    command(seller2, 'client.access.request', {
      context: workspace.nine,
      teamId: workspace.nine,
      documentType: 'CNPJ',
      documentNumber: docNum,
      documentCountry: 'Brasil',
      reason: 'Ensaio R04 revogação',
    }),
  );
  assert.equal(req1.status, 'PENDING');
  assert(!JSON.stringify(req1).includes(cli.id));

  // Cenário A: ADMIN revoga vínculo SELLER de Elisa na Nine -> solicitação pendente é invalidada automaticamente!
  const elisaBefore = await data(get(`people/${key(102)}`, admin));
  const elisaSellerLink = elisaBefore.memberships.find(m => m.teamId === workspace.nine && m.role === 'SELLER');
  assert(elisaSellerLink);

  try {
    await data(
      command(admin, 'membership.set', {
        context: null,
        personId: key(102),
        teamId: workspace.nine,
        role: 'SELLER',
        active: false,
        artistIds: elisaSellerLink.artists.map(a => a.artistId),
        expectedRevision: elisaSellerLink.revision,
        reason: 'Revogação temporária R04',
      }),
    );

    // Tentativa de aprovar a solicitação já invalidada -> 409 e ZERO walletGrant criado
    assert.equal(
      (
        await command(admin, 'client.access.review', {
          context: null,
          requestId: req1.requestId,
          decision: 'APPROVED',
        })
      ).status,
      409,
      'R04: solicitação invalidada na revogação do vínculo não pode ser aprovada',
    );

    // Mesmo se uma solicitação PENDING órfã existir no banco (ex.: estado anterior à 0015), review revalida AO VIVO e invalida sem criar grant!
    const orphanReqId = randomUUID();
    await withDb(conn =>
      conn.query(
        `INSERT INTO ClientAccessRequest (id, teamId, clientId, requesterPersonId, requesterAccountId, status, reason)
         VALUES (?, ?, ?, ?, ?, 'PENDING', 'Orphan stale R04')`,
        [orphanReqId, workspace.nine, cli.id, key(102), key(202)],
      ),
    );
    const reviewStale = await data(
      command(admin, 'client.access.review', {
        context: null,
        requestId: orphanReqId,
        decision: 'APPROVED',
      }),
    );
    assert.equal(reviewStale.status, 'INVALIDATED', 'R04: aprovação revalida vínculo vigente e invalida solicitação obsoleta');
    assert.equal(reviewStale.granted, false);
    const grantsAfterRevoke = await withDb(conn =>
      conn.query('SELECT active FROM WalletGrant WHERE clientId = ? AND personId = ?', [cli.id, key(102)]),
    );
    assert.equal(grantsAfterRevoke.length, 0, 'R04: ZERO walletGrant latente criado para revogado');
  } finally {
    // Restaura vínculo SELLER de Elisa
    const elisaNow = await data(get(`people/${key(102)}`, admin));
    const linkNow = elisaNow.memberships.find(m => m.teamId === workspace.nine && m.role === 'SELLER');
    await data(
      command(admin, 'membership.set', {
        context: null,
        personId: key(102),
        teamId: workspace.nine,
        role: 'SELLER',
        active: true,
        artistIds: elisaSellerLink.artists.map(a => a.artistId),
        expectedRevision: linkNow.revision,
        reason: 'Restauração pós-teste R04',
      }),
    );
  }

  // Cenário B: solicitação válida + aprovação concorrente -> [200, 409] e acesso legítimo liberado!
  seller2 = await login('segunda');
  await data(command(seller2, 'context', { teamId: workspace.nine }));
  const reqValid = await data(
    command(seller2, 'client.access.request', {
      context: workspace.nine,
      teamId: workspace.nine,
      documentType: 'CNPJ',
      documentNumber: docNum,
      documentCountry: 'Brasil',
      reason: 'Aprovação concorrente R04',
    }),
  );
  const [rA, rB] = await Promise.all([
    command(admin, 'client.access.review', { context: null, requestId: reqValid.requestId, decision: 'APPROVED' }),
    command(admin, 'client.access.review', { context: null, requestId: reqValid.requestId, decision: 'APPROVED' }),
  ]);
  assert.deepEqual([rA.status, rB.status].sort((a, b) => a - b), [200, 409], 'R04: aprovação concorrente é atômica ([200, 409])');
  // Elisa agora enxerga o cliente na própria carteira
  assert.equal((await get(`clients/${cli.id}`, seller2)).status, 200, 'R04: acesso legítimo liberado após aprovação válida');

  // Cenário C: escala >50 com paginação real em GET /api/foundation/client-access-requests
  const bulkReqIds = [];
  for (let i = 0; i < 55; i++) bulkReqIds.push(randomUUID());
  try {
    await withDb(async conn => {
      await conn.batch(
        `INSERT INTO ClientAccessRequest (id, teamId, clientId, requesterPersonId, requesterAccountId, status, reason)
         VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`,
        bulkReqIds.map((rid, idx) => [rid, workspace.nine, cli.id, key(102), key(202), `Carga paginada ${idx}`]),
      );
    });
    const p1 = await data(get('client-access-requests?page=1&limit=25', admin));
    const p3 = await data(get('client-access-requests?page=3&limit=25', admin));
    assert(p1.totalCount >= 55, `R04: totalCount real sem corte de 50 (recebeu ${p1.totalCount})`);
    assert(p1.totalPages >= 3);
    assert.equal(p1.items.length, 25);
    assert(p3.items.length >= 5, 'R04: página 3 acessível com registros além do 50º');
    // Não-ADMIN bloqueado (403)
    assert.equal((await get('client-access-requests', seller1)).status, 403);
  } finally {
    await withDb(async conn => {
      const ph = bulkReqIds.map(() => '?').join(',');
      await conn.query(`DELETE FROM ClientAccessRequest WHERE id IN (${ph})`, bulkReqIds);
    });
  }
});

// ============================================================================
// V98 R05 · Fila simulada Google Agenda (A->B->A, CANCEL/retry, payload mínimo)
// ============================================================================
test('V98 R05 · Fila offline Google Agenda: A->B->A sem regressão, CANCEL bloqueia retry de UPSERT antigo e payload mínimo', async () => {
  await clearLoginWindow();
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const tag = randomUUID().slice(0, 6);

  // 1) Cenário A -> B -> A
  const d1 = await data(
    command(admin, 'deal.create', {
      context: null,
      teamId: workspace.nine,
      ownerPersonId: key(101),
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [
        {
          artistId: artist.nine,
          title: `Show ABA R05 ${tag}`,
          commercialDate: '2029-11-10', // Data A
          clockTime: '22:00',
          pricingComposition: 'FEE',
          fee: '7777,00',
        },
      ],
    }),
  );
  const d1Info = await data(get(`deals/${d1.id}`, admin));
  const showA = d1Info.shows[0];
  await data(
    command(admin, 'evidence.signal.record', {
      context: null,
      dealId: d1.id,
      dealRevision: d1Info.revision,
      requestId: randomUUID(),
      showIds: [showA.id],
      amount: '2000,00',
      paidAt: '2029-11-01',
    }),
  );
  // Move A -> B (2029-11-15)
  const d1Rev1 = await data(get(`deals/${d1.id}`, admin));
  await data(
    command(admin, 'show.schedule.update', {
      context: null,
      id: showA.id,
      revision: d1Rev1.shows[0].revision,
      commercialDate: '2029-11-15', // Data B
      clockTime: '22:00',
      overnight: false,
    }),
  );
  // Volta B -> A (2029-11-10)
  const d1Rev2 = await data(get(`deals/${d1.id}`, admin));
  await data(
    command(admin, 'show.schedule.update', {
      context: null,
      id: showA.id,
      revision: d1Rev2.shows[0].revision,
      commercialDate: '2029-11-10', // Data A novamente!
      clockTime: '22:00',
      overnight: false,
    }),
  );

  // Inspeciona itens da fila para showA ANTES de processar
  const queueBefore = await data(get('calendar-sync', admin));
  const itemsA = queueBefore.items.filter(i => i.sourceId === showA.id);
  const pendingA = itemsA.filter(i => i.status === 'PENDING');
  const supersededA = itemsA.filter(i => i.status === 'SUPERSEDED');
  assert.equal(pendingA.length, 1, 'R05: após A->B->A existe exatamente 1 item PENDING');
  assert.equal(pendingA[0].eventDate, '2029-11-10', 'R05: item PENDING vigente é a data final A (não B)');
  assert(supersededA.length >= 2, 'R05: revisões anteriores A(r1) e B(r2) foram marcadas SUPERSEDED');

  // Processa simulação -> somente A vigente é sincronizado; B permanece SUPERSEDED!
  await data(command(admin, 'calendar.sync.simulate', { context: null, itemId: pendingA[0].id }));
  const queueAfter = await data(get('calendar-sync', admin));
  const syncedA = queueAfter.items.filter(i => i.sourceId === showA.id && i.status === 'SIMULATED_SYNCED');
  assert.equal(syncedA.length, 1);
  assert.equal(syncedA[0].eventDate, '2029-11-10');

  // 2) Cenário FAILED_SIMULATED em UPSERT + CANCEL posterior -> retry NÃO ressuscita UPSERT obsoleto!
  const d2 = await data(
    command(admin, 'deal.create', {
      context: null,
      teamId: workspace.nine,
      ownerPersonId: key(101),
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [
        {
          artistId: artist.nineSecond,
          title: `Show CancelRetry R05 ${tag}`,
          commercialDate: '2029-11-20',
          clockTime: '21:00',
          pricingComposition: 'FEE',
          fee: '6500,00',
        },
      ],
    }),
  );
  const d2Info = await data(get(`deals/${d2.id}`, admin));
  const showC = d2Info.shows[0];
  await data(
    command(admin, 'evidence.signal.record', {
      context: null,
      dealId: d2.id,
      dealRevision: d2Info.revision,
      requestId: randomUUID(),
      showIds: [showC.id],
      amount: '1500,00',
      paidAt: '2029-11-01',
    }),
  );
  const qC1 = await data(get('calendar-sync', admin));
  const upsertC = qC1.items.find(i => i.sourceId === showC.id && i.operation === 'UPSERT');
  assert(upsertC);

  // Simula falha no UPSERT
  await data(
    command(admin, 'calendar.sync.simulate', {
      context: null,
      itemId: upsertC.id,
      simulateFailureItemId: upsertC.id,
    }),
  );
  // Cancela o show depois da falha
  const d2Rev = await data(get(`deals/${d2.id}`, admin));
  await data(
    command(admin, 'show.phase.set', {
      context: null,
      id: showC.id,
      revision: d2Rev.shows[0].revision,
      phase: 'CANCELED',
      note: 'Cancelado após falha de sincronização',
    }),
  );
  // Tentativa de retry no UPSERT falhado antigo -> DEVE permanecer SUPERSEDED (nunca SIMULATED_SYNCED!)
  const retryOld = await data(
    command(admin, 'calendar.sync.retry', {
      context: null,
      itemId: upsertC.id,
    }),
  );
  assert.equal(retryOld.status, 'SUPERSEDED', 'R05: retry de UPSERT antigo após CANCEL não ressuscita evento cancelado');

  // Verifica payload mínimo no banco (zero valor comercial, Pix ou contato de cliente)
  const rawPayloads = await withDb(conn =>
    conn.query('SELECT payload FROM CalendarSyncItem WHERE sourceId IN (?, ?)', [showA.id, showC.id]),
  );
  const serializedPayloads = JSON.stringify(rawPayloads);
  assert(!serializedPayloads.includes('7777'), 'R05: payload não inclui valores comerciais');
  assert(!serializedPayloads.includes('6500'), 'R05: payload não inclui valores comerciais');
  assert(!serializedPayloads.includes('pix.example'), 'R05: payload não inclui Pix');
  assert(!serializedPayloads.includes('festival@cliente.example'), 'R05: payload não inclui contato do cliente');
});
