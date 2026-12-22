/**
 * V97.1 R08 + V98 R01/R02/R06 · Massa preparatória OPCIONAL e SINTÉTICA para o futuro piloto Nine Shows.
 *
 * REGRAS DE SEGURANÇA, ISOLAMENTO E IDEMPOTÊNCIA:
 * - NÃO é executado por `npm run db:seed` e NÃO altera nenhuma fixture da suíte automatizada.
 * - Exige flag explícita `--confirm-synthetic-pilot` e `--credentials-out <caminho-fora-do-repo>`.
 * - NUNCA utiliza senha compartilhada entre contas:
 *   - Contas operacionais/artistas são criadas em `PENDING_INVITE` com senha placeholder aleatória inutilizável
 *     e link descartável individual (`AccountToken` INVITE com validade de 72h).
 *   - Contas ADMIN piloto recebem cada uma sua própria senha aleatória de alta entropia (jamais compartilhada).
 *   - Nenhuma senha ou token é impresso em stdout ou gravado dentro do repositório Git.
 * - Reutiliza a organização canônica Nine (`systemKey = 'NINE'`) em vez de criar uma Nine paralela (V98 R01).
 * - Valida banco sintético via `assertSynthetic` antes de qualquer escrita.
 * - Todos os clientes, valores, contratos, comprovantes, endereços, chaves Pix e credenciais são 100% fictícios.
 * - Grafia oficial confirmada: Samir (com `i`).
 * - Não pressupõe vínculo fixo/exclusivo produtor-artista nem percentuais reais não confirmados.
 */

import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import mariadb from 'mariadb';
import { addCivilDays, todaySaoPaulo } from '../src/domain/commercial';
import { database } from '../src/server/db';
import { passwordHash, tokenHash } from '../src/server/auth';
import { withAuthority } from '../src/server/authority';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

if (!process.argv.includes('--confirm-synthetic-pilot')) {
  console.error(
    'Abortado: scripts/seed-pilot.ts é opcional e preparatório. Passe --confirm-synthetic-pilot e --credentials-out <caminho-fora-do-repo>.',
  );
  process.exit(1);
}

const outIdx = process.argv.indexOf('--credentials-out');
const rawOutPath = outIdx >= 0 ? process.argv[outIdx + 1] : '';
if (!rawOutPath) {
  console.error(
    'Abortado: informe --credentials-out <caminho-fora-do-repo.json> para gravar links/credenciais individuais efêmeros fora do repositório.',
  );
  process.exit(1);
}

const repoRoot = resolve(process.cwd());
const resolvedOut = resolve(rawOutPath);
const relToRepo = relative(repoRoot, resolvedOut);
if (!relToRepo.startsWith('..') && !/^[a-zA-Z]:/.test(relToRepo)) {
  console.error('Abortado: --credentials-out deve apontar para um arquivo FORA do repositório Git.');
  process.exit(1);
}

// Verificação explícita de banco sintético antes de abrir transações
const rawConn = await mariadb.createConnection(dbConfig());
try {
  await assertSynthetic(rawConn);
} finally {
  await rawConn.end();
}

const pkey = (n: number) => `e7900000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CANONICAL_NINE_ORG_FALLBACK_ID = 'e7100000-0000-4000-8000-000000000001';
const INVITE_TTL_MS = 72 * 60 * 60 * 1000;

const PILOT_ORG = { alexia: pkey(2) };
const PILOT_TEAM = { nineFallback: pkey(11), alexia: pkey(12) };
const PILOT_ARTIST = { aimi: pkey(41), alexia: pkey(42), jhow: pkey(43), keevin: pkey(44) };
const PILOT_CLIENT = { c1: pkey(51), c2: pkey(52), cExt: pkey(53) };
const PILOT_VENUE = { v1: pkey(61), v2: pkey(62) };
const PILOT_DEAL = {
  pastClosed: pkey(80),
  upcomingPending: pkey(81),
  d1Package: pkey(82),
  alexiaTwoBooks: pkey(83),
  openNegotiation: pkey(84),
};
const PILOT_SHOW = {
  pastClosed: pkey(90),
  upcomingPending: pkey(91),
  pkgAimi: pkey(92),
  pkgJhow: pkey(93),
  alexiaTwoBooks: pkey(94),
  openNegotiation: pkey(95),
};
const PILOT_EVIDENCE = {
  pastClosed: pkey(180),
  upcomingPending: pkey(181),
  d1Package: pkey(182),
  alexiaTwoBooks: pkey(183),
};

const PILOT_PEOPLE = [
  { n: 101, email: 'guilherme.piloto@nine.example', name: 'Guilherme Duarte', ref: 'ADMIN Nine (piloto · credencial individual)', admin: true },
  { n: 102, email: 'bruno.piloto@nine.example', name: 'Bruno Cardoso', ref: 'ADMIN Nine · Gestão Comercial/Financeiro (piloto · credencial individual)', admin: true },
  { n: 103, email: 'samir.piloto@nine.example', name: 'Samir', ref: 'Comercial Nine (piloto · convite individual)', admin: false },
  { n: 104, email: 'peterson.piloto@nine.example', name: 'Peterson', ref: 'Comercial Nine (piloto · convite individual)', admin: false },
  { n: 105, email: 'matheus.piloto@nine.example', name: 'Matheus Alves', ref: 'Gestão/Produção/Financeiro Alexia (piloto · convite individual)', admin: false },
  { n: 106, email: 'ph.piloto@nine.example', name: 'PH', ref: 'Produção Nine sob demanda (piloto · convite individual)', admin: false },
  { n: 107, email: 'fabio.piloto@nine.example', name: 'Fabio', ref: 'Produção Nine sob demanda (piloto · convite individual)', admin: false },
  { n: 108, email: 'pizza.piloto@nine.example', name: 'Pizza', ref: 'Produção Nine sob demanda (piloto · convite individual)', admin: false },
  { n: 109, email: 'lourenco.piloto@nine.example', name: 'Lourenço', ref: 'Produção eventual e mídia (piloto · convite individual)', admin: false },
  { n: 110, email: 'gertrudes.piloto@nine.example', name: 'Gertrudes (Fictício)', ref: 'Financeiro Nine fictício para delegação (piloto · convite individual)', admin: false },
  { n: 111, email: 'aimi.piloto@nine.example', name: 'DJ Aimi', ref: 'Artista ensaio (piloto · convite individual)', admin: false },
  { n: 112, email: 'alexia.piloto@nine.example', name: 'DJ Alexia', ref: 'Artista externa ensaio (piloto · convite individual)', admin: false },
  { n: 113, email: 'jhow.piloto@nine.example', name: 'Jhow', ref: 'Artista ensaio (piloto · convite individual)', admin: false },
  { n: 114, email: 'keevin.piloto@nine.example', name: 'DJ Keevin', ref: 'Artista ensaio (piloto · convite individual)', admin: false },
] as const;

const PILOT_BENEFICIARIES = [
  { id: pkey(151), name: 'Nine Music (Beneficiária Carreira)', ref: 'Beneficiária econômica sem login' },
  { id: pkey(152), name: 'GP da ZL (Beneficiário Carreira)', ref: 'Beneficiário econômico sem login' },
] as const;

const today = todaySaoPaulo();
const datePast = addCivilDays(today, -10);
const dateUpcoming = addCivilDays(today, 3);
const datePkg = addCivilDays(today, 7);
const datePkgD1 = addCivilDays(today, 8);
const dateExt = addCivilDays(today, 14);
const dateExtD1 = addCivilDays(today, 15);
const dateOpen = addCivilDays(today, 24);
const now = new Date();

// Pré-gera segredos individuais únicos (NENHUMA senha compartilhada!) antes da transação
const preparedSecrets = await Promise.all(
  PILOT_PEOPLE.map(async u => {
    if (u.admin) {
      const individualPass = `NinePiloto!${randomBytes(12).toString('base64url')}`;
      return {
        email: u.email,
        name: u.name,
        mode: 'ADMIN_INDIVIDUAL_PASSWORD' as const,
        hash: await passwordHash(individualPass),
        secretPassword: individualPass,
        inviteToken: null as string | null,
      };
    }
    const placeholder = randomBytes(32).toString('hex');
    const rawInvite = randomBytes(32).toString('hex');
    return {
      email: u.email,
      name: u.name,
      mode: 'PENDING_INVITE_TOKEN' as const,
      hash: await passwordHash(placeholder),
      secretPassword: null as string | null,
      inviteToken: rawInvite,
    };
  }),
);

const db = await database();
const issuedCredentials: Array<Record<string, unknown>> = [];
let createdAccounts = 0;
let preservedAccounts = 0;
let createdDeals = 0;
let preservedDeals = 0;
let canonicalNineOrgId = '';
let canonicalNineTeamId = '';

try {
  await withAuthority(async tx => {
    // V98 R01: reutiliza a organização Nine canônica (systemKey = 'NINE') em vez de criar uma Nine paralela!
    let nineOrg = await tx.organization.findFirst({
      where: { systemKey: 'NINE', participates: true },
      select: { id: true, name: true },
    });
    if (!nineOrg) {
      nineOrg = await tx.organization.create({
        data: {
          id: CANONICAL_NINE_ORG_FALLBACK_ID,
          name: 'Nine',
          systemKey: 'NINE',
          legalName: 'Nine Shows Entretenimento Sintético LTDA',
          tradeName: 'Nine Shows',
          documentType: 'CNPJ',
          documentNumber: '00.000.000/0001-99',
          email: 'contato.piloto@nine.example',
          phone: '(11) 3000-9900',
          country: 'Brasil',
          region: 'SP',
          city: 'São Paulo',
          participates: true,
        },
        select: { id: true, name: true },
      });
    }
    canonicalNineOrgId = nineOrg.id;

    // Reutiliza a equipe principal da organização Nine canônica (ou cria uma vinculada a ela se banco descartável vazio)
    let nineTeam = await tx.team.findFirst({
      where: { organizationId: nineOrg.id },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true },
    });
    if (!nineTeam) {
      nineTeam = await tx.team.create({
        data: { id: PILOT_TEAM.nineFallback, name: 'Equipe Nine', organizationId: nineOrg.id },
        select: { id: true, name: true },
      });
    }
    canonicalNineTeamId = nineTeam.id;

    await tx.organization.createMany({
      skipDuplicates: true,
      data: [
        {
          id: PILOT_ORG.alexia,
          name: 'Alexia Produções (Piloto Externo)',
          systemKey: null,
          legalName: 'Alexia Produções Artísticas Sintético LTDA',
          tradeName: 'Alexia Produções',
          documentType: 'CNPJ',
          documentNumber: '00.000.000/0002-88',
          email: 'alexia.piloto@nine.example',
          country: 'Brasil',
          region: 'SP',
          city: 'São Paulo',
          participates: true,
        },
      ],
    });

    await tx.team.createMany({
      skipDuplicates: true,
      data: [{ id: PILOT_TEAM.alexia, name: 'Alexia Produções (Piloto)', organizationId: PILOT_ORG.alexia }],
    });

    for (const [idx, u] of PILOT_PEOPLE.entries()) {
      const personId = pkey(u.n);
      const accountId = pkey(u.n + 100);
      const sec = preparedSecrets[idx];

      await tx.person.upsert({
        where: { id: personId },
        update: {},
        create: { id: personId, name: u.name, reference: u.ref, inEnvironment: true },
      });

      const existingAcc = await tx.account.findFirst({
        where: { OR: [{ id: accountId }, { email: u.email }] },
        select: { id: true, lifecycleStatus: true },
      });
      if (existingAcc) {
        preservedAccounts += 1;
        continue;
      }

      if (u.admin) {
        await tx.account.create({
          data: {
            id: accountId,
            personId,
            email: u.email,
            passwordHash: sec.hash,
            active: true,
            lifecycleStatus: 'ACTIVE',
            nineAdmin: true,
            provisionedAt: now,
            passwordSetAt: now,
          },
        });
        issuedCredentials.push({
          name: u.name,
          email: u.email,
          roleSummary: 'ADMIN Nine (piloto)',
          mode: 'INDIVIDUAL_PASSWORD',
          password: sec.secretPassword,
        });
      } else {
        await tx.account.create({
          data: {
            id: accountId,
            personId,
            email: u.email,
            passwordHash: sec.hash,
            active: false,
            lifecycleStatus: 'PENDING_INVITE',
            nineAdmin: false,
            provisionedAt: now,
            passwordSetAt: null,
          },
        });
        const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
        await tx.accountToken.create({
          data: {
            accountId,
            purpose: 'INVITE',
            tokenHash: tokenHash(sec.inviteToken!),
            expiresAt,
            createdByAccountId: pkey(201), // Guilherme Duarte (ADMIN piloto)
          },
        });
        issuedCredentials.push({
          name: u.name,
          email: u.email,
          roleSummary: u.ref,
          mode: 'ONE_TIME_INVITE',
          setupPath: `/definir-senha?token=${sec.inviteToken}`,
          expiresAt: expiresAt.toISOString(),
        });
      }
      createdAccounts += 1;
    }

    await tx.person.createMany({
      skipDuplicates: true,
      data: PILOT_BENEFICIARIES.map(b => ({ id: b.id, name: b.name, reference: b.ref, inEnvironment: true })),
    });

    await tx.artist.createMany({
      skipDuplicates: true,
      data: [
        {
          id: PILOT_ARTIST.aimi,
          managementTeamId: canonicalNineTeamId,
          name: 'DJ Aimi',
          personId: pkey(111),
          minimumFeeCents: 250000n,
          defaultRiderTitle: 'Rider técnico padrão · DJ Aimi (HO05)',
          defaultRiderText:
            '1 cabo XLR ou RCA; 1 microfone sem fio; 1 retorno de palco; 1 tomada acessível; 1 mesa no palco; 2 gerb 15s; 4 papel picado; 1 cilindro CO2 25kg.',
          defaultHospitalityRiderTitle: 'Rider de camarim · DJ Aimi (HO05)',
          defaultHospitalityRiderText:
            'Bebidas: 1 whisky, 6 cervejas, 8 energéticos, 8 águas, 5 refrigerantes lata, 5 copos, 2 baldes de gelo. Comidas: 5 hambúrgueres, 2 chicletes, 1 caixa de bombom, 1 pizza família.',
        },
        {
          id: PILOT_ARTIST.alexia,
          managementTeamId: PILOT_TEAM.alexia,
          name: 'DJ Alexia',
          personId: pkey(112),
          minimumFeeCents: 800000n,
          defaultRiderTitle: 'Rider técnico padrão · DJ Alexia (HO05)',
          defaultRiderText:
            '1 sub SB850 (2x18 frontal); 1 microfone sem fio Shure SLXD2; 6 monitores SM-400 (2 trás + 4 frente); AC estabilizada aterrada 110/220V; praticável 2x1x1m; 6 cabos XLR.',
          defaultHospitalityRiderTitle: 'Rider de camarim · DJ Alexia e equipe (HO05)',
          defaultHospitalityRiderText:
            'Artista: castanha/amendoim, isca de frango/carne, 4 lanches, 2 whiskys/gins, 15 energéticos sem açúcar, tábua de queijos. Equipe: 2 pizzas, 5 refrigerantes zero, 12 águas geladas.',
        },
        {
          id: PILOT_ARTIST.jhow,
          managementTeamId: canonicalNineTeamId,
          name: 'Jhow',
          personId: pkey(113),
          minimumFeeCents: 120000n,
          defaultRiderTitle: 'Rider técnico padrão · Jhow (HO05)',
          defaultRiderText: '1 Direct Box; 2 cabos RCA; par de microfones sem fio (Sennheiser ou Shure).',
          defaultHospitalityRiderTitle: 'Rider de camarim · Jhow (HO05)',
          defaultHospitalityRiderText:
            'Bebidas: 16 águas 600ml, 2 refrigerantes 1,5L, 12 cervejas long neck, 12 energéticos, 1 whisky. Comidas: 2 pizzas grandes ou 3 pães de metro, salgados diversos.',
        },
        {
          id: PILOT_ARTIST.keevin,
          managementTeamId: canonicalNineTeamId,
          name: 'DJ Keevin',
          personId: pkey(114),
          minimumFeeCents: 100000n,
          defaultRiderTitle: 'Rider técnico padrão · DJ Keevin (HO05)',
          defaultRiderText: '2 entradas XLR direto na mesa; 2 microfones sem fio; retorno de som; 3 tomadas 110V.',
          defaultHospitalityRiderTitle: 'Rider de camarim · DJ Keevin (HO05)',
          defaultHospitalityRiderText:
            'Bebidas: 1 whisky 1L, 10 energéticos, 6 refrigerantes lata, 8 águas, 3 isotônicos, 6 gelos de coco. Comidas: 1 pizza, 50 salgados mistos, 2 caixas de chocolate, 2 salgadinhos.',
        },
      ],
    });

    await tx.teamArtist.createMany({
      skipDuplicates: true,
      data: [
        { teamId: canonicalNineTeamId, artistId: PILOT_ARTIST.aimi },
        { teamId: canonicalNineTeamId, artistId: PILOT_ARTIST.jhow },
        { teamId: canonicalNineTeamId, artistId: PILOT_ARTIST.keevin },
        { teamId: canonicalNineTeamId, artistId: PILOT_ARTIST.alexia },
        { teamId: PILOT_TEAM.alexia, artistId: PILOT_ARTIST.alexia },
      ],
    });

    const nineArtists = [PILOT_ARTIST.aimi, PILOT_ARTIST.jhow, PILOT_ARTIST.keevin];
    const links: ReadonlyArray<readonly [number, string, 'MANAGER' | 'SELLER' | 'PRODUCER' | 'FINANCE' | 'ARTIST', readonly string[]]> = [
      [103, canonicalNineTeamId, 'SELLER', [...nineArtists, PILOT_ARTIST.alexia]], // Samir
      [104, canonicalNineTeamId, 'SELLER', nineArtists], // Peterson
      [105, PILOT_TEAM.alexia, 'MANAGER', [PILOT_ARTIST.alexia]], // Matheus Alves
      [105, PILOT_TEAM.alexia, 'PRODUCER', [PILOT_ARTIST.alexia]],
      [105, PILOT_TEAM.alexia, 'FINANCE', [PILOT_ARTIST.alexia]],
      // Produtores sem exclusividade rígida: escopo flexível sob demanda
      [106, canonicalNineTeamId, 'PRODUCER', nineArtists], // PH
      [107, canonicalNineTeamId, 'PRODUCER', nineArtists], // Fabio
      [108, canonicalNineTeamId, 'PRODUCER', nineArtists], // Pizza
      [109, canonicalNineTeamId, 'PRODUCER', [PILOT_ARTIST.aimi, PILOT_ARTIST.keevin]], // Lourenço
      [110, canonicalNineTeamId, 'FINANCE', nineArtists], // Gertrudes (fictício)
      [111, canonicalNineTeamId, 'ARTIST', [PILOT_ARTIST.aimi]],
      [112, PILOT_TEAM.alexia, 'ARTIST', [PILOT_ARTIST.alexia]],
      [113, canonicalNineTeamId, 'ARTIST', [PILOT_ARTIST.jhow]],
      [114, canonicalNineTeamId, 'ARTIST', [PILOT_ARTIST.keevin]],
    ];

    for (const [personNum, teamId, role, artistIds] of links) {
      const key = { personId: pkey(personNum), teamId, role };
      const existing = await tx.membership.findUnique({ where: { personId_teamId_role: key } });
      if (!existing) {
        await tx.membership.create({
          data: {
            ...key,
            artists: { create: artistIds.map(artistId => ({ artistId })) },
          },
        });
      }
    }

    await tx.client.createMany({
      skipDuplicates: true,
      data: [
        {
          id: PILOT_CLIENT.c1,
          teamId: canonicalNineTeamId,
          name: 'Produtora Piloto Paulista (Fictício)',
          city: 'São Paulo',
          region: 'SP',
          country: 'Brasil',
          email: 'paulista.piloto@cliente.example',
          phone: '(11) 90000-1001',
          documentType: 'CNPJ',
          documentNumber: '11.222.333/0001-81',
          documentCountry: 'Brasil',
          normalizedDocKey: 'BR:CNPJ:11222333000181',
        },
        {
          id: PILOT_CLIENT.c2,
          teamId: canonicalNineTeamId,
          name: 'Arena Litoral Eventos (Fictício)',
          city: 'Santos',
          region: 'SP',
          country: 'Brasil',
          email: 'litoral.piloto@cliente.example',
          phone: '(13) 90000-2002',
        },
        {
          id: PILOT_CLIENT.cExt,
          teamId: PILOT_TEAM.alexia,
          name: 'Clube Horizonte Sul (Fictício)',
          city: 'Curitiba',
          region: 'PR',
          country: 'Brasil',
          email: 'horizonte.piloto@cliente.example',
        },
      ],
    });

    await tx.walletGrant.createMany({
      skipDuplicates: true,
      data: [
        { clientId: PILOT_CLIENT.c1, personId: pkey(103) }, // Samir
        { clientId: PILOT_CLIENT.c2, personId: pkey(104) }, // Peterson
        { clientId: PILOT_CLIENT.cExt, personId: pkey(105) }, // Matheus Alves
      ],
    });

    await tx.venue.createMany({
      skipDuplicates: true,
      data: [
        {
          id: PILOT_VENUE.v1,
          addedByTeamId: canonicalNineTeamId,
          name: 'Espaço Sintético Barra Funda (Fictício)',
          country: 'Brasil',
          region: 'SP',
          city: 'São Paulo',
          street: 'Av. Exemplo Sintético',
          addressNumber: '500',
          contactName: 'Produção Casa Piloto',
          contactPhone: '(11) 90000-3003',
        },
        {
          id: PILOT_VENUE.v2,
          addedByTeamId: PILOT_TEAM.alexia,
          name: 'Pavilhão Sul Piloto (Fictício)',
          country: 'Brasil',
          region: 'PR',
          city: 'Curitiba',
          contactName: 'Operação Pavilhão',
          contactPhone: '(41) 90000-4004',
        },
      ],
    });

    // Cenário 1 (Passado · Relatórios + Financeiro pago/fechado com revisão v1->v2): today - 10d
    if (!(await tx.deal.findUnique({ where: { id: PILOT_DEAL.pastClosed } }))) {
      await tx.deal.create({
        data: {
          id: PILOT_DEAL.pastClosed,
          requestId: 'seed-pilot-past-closed',
          teamId: canonicalNineTeamId,
          commercialOrigin: 'NINE',
          ownerPersonId: pkey(103), // Samir
          createdByPersonId: pkey(103),
          clientId: PILOT_CLIENT.c1,
          priceMode: 'INDIVIDUAL',
          packageComposition: 'GLOBAL',
          terms: 'Show passado sintético (ensaio de recebimento, prestação, pós-entrega e relatório).',
          shows: {
            create: {
              id: PILOT_SHOW.pastClosed,
              artistId: PILOT_ARTIST.aimi,
              artistTeamId: canonicalNineTeamId,
              venueId: PILOT_VENUE.v1,
              title: 'Baile Retrospectiva Piloto · DJ Aimi',
              commercialDate: datePast,
              clockTime: '23:00',
              overnight: false,
              effectiveDate: datePast,
              durationMinutes: 60,
              city: 'São Paulo',
              region: 'SP',
              country: 'Brasil',
              phase: 'ACTIVE',
              pricingComposition: 'BREAKDOWN',
              feeCents: 450000n,
              logisticsCents: 150000n,
              minimumFeeRefCents: 250000n,
              productionMode: 'INTERNAL',
              productionTeamId: canonicalNineTeamId,
              productionResponsiblePersonId: pkey(106), // PH
              financeMode: 'INTERNAL',
              financeTeamId: canonicalNineTeamId,
            },
          },
          installments: {
            create: [
              { position: 0, amountCents: 300000n, dueDate: addCivilDays(datePast, -7) },
              { position: 1, amountCents: 300000n, dueDate: datePast },
            ],
          },
        },
      });
      await tx.commercialEvidence.create({
        data: {
          id: PILOT_EVIDENCE.pastClosed,
          dealId: PILOT_DEAL.pastClosed,
          requestId: 'seed-pilot-ev-past',
          type: 'SIGNAL',
          amountCents: 300000n,
          paidAt: addCivilDays(datePast, -7),
          checkStatus: 'CONFIRMED',
          clientIdAtRecord: PILOT_CLIENT.c1,
          clientNameAtRecord: 'Produtora Piloto Paulista (Fictício)',
          recordedByAccountId: pkey(201),
          recordedByPersonId: pkey(101),
          scopes: { create: { showId: PILOT_SHOW.pastClosed, isOriginal: true, addedByPersonId: pkey(101) } },
        },
      });
      await tx.show.update({
        where: { id: PILOT_SHOW.pastClosed },
        data: { confirmedEvidenceId: PILOT_EVIDENCE.pastClosed, confirmedAt: now, confirmedCivilDate: datePast },
      });
      await tx.dealReceipt.createMany({
        skipDuplicates: true,
        data: [
          {
            id: pkey(280),
            dealId: PILOT_DEAL.pastClosed,
            requestId: 'seed-pilot-rec-past-1',
            kind: 'RECEIPT',
            amountCents: 300000n,
            receivedAt: addCivilDays(datePast, -7),
            book: 'INTERNAL',
            holderIsNineOrg: true,
            holderTeamId: canonicalNineTeamId,
            signalEvidenceId: PILOT_EVIDENCE.pastClosed,
            note: 'Sinal fictício conferido',
            recordedByAccountId: pkey(202),
            recordedByPersonId: pkey(102),
          },
          {
            id: pkey(281),
            dealId: PILOT_DEAL.pastClosed,
            requestId: 'seed-pilot-rec-past-2',
            kind: 'RECEIPT',
            amountCents: 300000n,
            receivedAt: datePast,
            book: 'INTERNAL',
            holderIsNineOrg: true,
            holderTeamId: canonicalNineTeamId,
            note: 'Quitação fictícia do saldo',
            recordedByAccountId: pkey(202),
            recordedByPersonId: pkey(102),
          },
        ],
      });
      // Entrega original + ajuste pós-entrega sintético para ensaio de revisão
      const deliveryTime = new Date(now.getTime() - 60_000);
      await tx.productionEntry.create({
        data: {
          id: pkey(380),
          requestId: 'seed-pilot-pe-1',
          showId: PILOT_SHOW.pastClosed,
          ownerTeamId: canonicalNineTeamId,
          kind: 'EXPENSE',
          description: 'Translado equipe (ensaio piloto)',
          payeeNameFree: 'Transporte Fictício Piloto',
          amountCents: 42000n,
          originArea: 'producao',
          createdByAccountId: pkey(201),
          createdByPersonId: pkey(106),
          createdAt: new Date(deliveryTime.getTime() - 60_000),
        },
      });
      await tx.productionDelivery.create({
        data: {
          id: pkey(385),
          showId: PILOT_SHOW.pastClosed,
          teamId: canonicalNineTeamId,
          deliveredByAccountId: pkey(201),
          deliveredByPersonId: pkey(106),
          deliveredAt: deliveryTime,
          knownCostCents: 42000n,
          unknownCount: 0,
          entryCount: 1,
          snapshot: { entries: [{ id: pkey(380), description: 'Translado equipe (ensaio piloto)', amountCents: '42000' }] },
        },
      });
      await tx.productionEntry.create({
        data: {
          id: pkey(381),
          requestId: 'seed-pilot-pe-late',
          showId: PILOT_SHOW.pastClosed,
          ownerTeamId: canonicalNineTeamId,
          kind: 'EXPENSE',
          description: 'Pedágio pós-entrega (ajuste tardio piloto)',
          payeeNameFree: 'Concessionária Fictícia',
          amountCents: 8000n,
          originArea: 'producao',
          createdByAccountId: pkey(202),
          createdByPersonId: pkey(102),
          createdAt: now,
        },
      });
      createdDeals += 1;
    } else {
      preservedDeals += 1;
    }

    // Cenário 2 (Futuro próximo · Agenda + Financeiro pendente): today + 3d
    if (!(await tx.deal.findUnique({ where: { id: PILOT_DEAL.upcomingPending } }))) {
      await tx.deal.create({
        data: {
          id: PILOT_DEAL.upcomingPending,
          requestId: 'seed-pilot-upcoming-pending',
          teamId: canonicalNineTeamId,
          commercialOrigin: 'NINE',
          ownerPersonId: pkey(103), // Samir
          createdByPersonId: pkey(103),
          clientId: PILOT_CLIENT.c1,
          priceMode: 'INDIVIDUAL',
          packageComposition: 'GLOBAL',
          terms: 'Show futuro confirmado com saldo pendente (DJ Keevin · dados fictícios).',
          shows: {
            create: {
              id: PILOT_SHOW.upcomingPending,
              artistId: PILOT_ARTIST.keevin,
              artistTeamId: canonicalNineTeamId,
              venueId: PILOT_VENUE.v1,
              title: 'Noite Próxima Piloto · DJ Keevin',
              commercialDate: dateUpcoming,
              clockTime: '23:30',
              overnight: false,
              effectiveDate: dateUpcoming,
              durationMinutes: 60,
              city: 'São Paulo',
              region: 'SP',
              country: 'Brasil',
              phase: 'ACTIVE',
              pricingComposition: 'BREAKDOWN',
              feeCents: 300000n,
              logisticsCents: 100000n,
              minimumFeeRefCents: 100000n,
              productionMode: 'INTERNAL',
              productionTeamId: canonicalNineTeamId,
              productionResponsiblePersonId: pkey(107), // Fabio
              financeMode: 'INTERNAL',
              financeTeamId: canonicalNineTeamId,
            },
          },
          installments: {
            create: [
              { position: 0, amountCents: 150000n, dueDate: today },
              { position: 1, amountCents: 250000n, dueDate: dateUpcoming },
            ],
          },
        },
      });
      await tx.commercialEvidence.create({
        data: {
          id: PILOT_EVIDENCE.upcomingPending,
          dealId: PILOT_DEAL.upcomingPending,
          requestId: 'seed-pilot-ev-upcoming',
          type: 'SIGNAL',
          amountCents: 150000n,
          paidAt: today,
          checkStatus: 'PENDING',
          clientIdAtRecord: PILOT_CLIENT.c1,
          clientNameAtRecord: 'Produtora Piloto Paulista (Fictício)',
          recordedByAccountId: pkey(201),
          recordedByPersonId: pkey(103),
          scopes: { create: { showId: PILOT_SHOW.upcomingPending, isOriginal: true, addedByPersonId: pkey(103) } },
        },
      });
      await tx.show.update({
        where: { id: PILOT_SHOW.upcomingPending },
        data: { confirmedEvidenceId: PILOT_EVIDENCE.upcomingPending, confirmedAt: now, confirmedCivilDate: today },
      });
      createdDeals += 1;
    } else {
      preservedDeals += 1;
    }

    // Cenário 3 (Pacote multiartista na madrugada D+1 · inspiração HO05): today + 7d / D+1 today + 8d
    if (!(await tx.deal.findUnique({ where: { id: PILOT_DEAL.d1Package } }))) {
      await tx.deal.create({
        data: {
          id: PILOT_DEAL.d1Package,
          requestId: 'seed-pilot-ho05-d1-pkg',
          teamId: canonicalNineTeamId,
          commercialOrigin: 'NINE',
          ownerPersonId: pkey(103), // Samir
          createdByPersonId: pkey(103),
          clientId: PILOT_CLIENT.c1,
          priceMode: 'PACKAGE',
          packageComposition: 'GLOBAL',
          packageTotalCents: 1300000n,
          terms: 'Pacote sintético piloto (Jhow + DJ Aimi · madrugada D+1 · valor fictício).',
          shows: {
            create: [
              {
                id: PILOT_SHOW.pkgAimi,
                artistId: PILOT_ARTIST.aimi,
                artistTeamId: canonicalNineTeamId,
                venueId: PILOT_VENUE.v1,
                title: 'Noite Piloto Madrugada',
                commercialDate: datePkg,
                clockTime: '02:00',
                overnight: true,
                effectiveDate: datePkgD1,
                durationMinutes: 60,
                city: 'São Paulo',
                region: 'SP',
                country: 'Brasil',
                phase: 'ACTIVE',
                pricingComposition: 'GLOBAL',
                minimumFeeRefCents: 250000n,
              },
              {
                id: PILOT_SHOW.pkgJhow,
                artistId: PILOT_ARTIST.jhow,
                artistTeamId: canonicalNineTeamId,
                venueId: PILOT_VENUE.v1,
                title: 'Noite Piloto Madrugada',
                commercialDate: datePkg,
                clockTime: '03:00',
                overnight: true,
                effectiveDate: datePkgD1,
                durationMinutes: 60,
                city: 'São Paulo',
                region: 'SP',
                country: 'Brasil',
                phase: 'ACTIVE',
                pricingComposition: 'GLOBAL',
                minimumFeeRefCents: 120000n,
              },
            ],
          },
        },
      });
      await tx.commercialEvidence.create({
        data: {
          id: PILOT_EVIDENCE.d1Package,
          dealId: PILOT_DEAL.d1Package,
          requestId: 'seed-pilot-ev-pkg',
          type: 'SIGNAL',
          amountCents: 400000n,
          paidAt: today,
          checkStatus: 'PENDING',
          clientIdAtRecord: PILOT_CLIENT.c1,
          clientNameAtRecord: 'Produtora Piloto Paulista (Fictício)',
          recordedByAccountId: pkey(201),
          recordedByPersonId: pkey(103),
          scopes: {
            create: [
              { showId: PILOT_SHOW.pkgAimi, isOriginal: true, addedByPersonId: pkey(103) },
              { showId: PILOT_SHOW.pkgJhow, isOriginal: true, addedByPersonId: pkey(103) },
            ],
          },
        },
      });
      await tx.show.updateMany({
        where: { id: { in: [PILOT_SHOW.pkgAimi, PILOT_SHOW.pkgJhow] } },
        data: { confirmedEvidenceId: PILOT_EVIDENCE.d1Package, confirmedAt: now, confirmedCivilDate: today },
      });
      createdDeals += 1;
    } else {
      preservedDeals += 1;
    }

    // Cenário 4 (Gestão externa / distribuição · dois livros S37/S76): today + 14d
    if (!(await tx.deal.findUnique({ where: { id: PILOT_DEAL.alexiaTwoBooks } }))) {
      await tx.deal.create({
        data: {
          id: PILOT_DEAL.alexiaTwoBooks,
          requestId: 'seed-pilot-alexia-two-books',
          teamId: canonicalNineTeamId,
          commercialOrigin: 'NINE',
          ownerPersonId: pkey(103), // Samir (venda Nine de artista externa!)
          createdByPersonId: pkey(103),
          clientId: PILOT_CLIENT.c1,
          priceMode: 'INDIVIDUAL',
          packageComposition: 'GLOBAL',
          terms: 'Show externo intermediado pela Nine (DJ Alexia · livros independentes Nine × Alexia Produções).',
          shows: {
            create: {
              id: PILOT_SHOW.alexiaTwoBooks,
              artistId: PILOT_ARTIST.alexia,
              artistTeamId: PILOT_TEAM.alexia,
              venueId: PILOT_VENUE.v2,
              title: 'Festival Sul Piloto · DJ Alexia',
              commercialDate: dateExt,
              clockTime: '01:00',
              overnight: true,
              effectiveDate: dateExtD1,
              durationMinutes: 60,
              city: 'Curitiba',
              region: 'PR',
              country: 'Brasil',
              phase: 'ACTIVE',
              pricingComposition: 'GLOBAL',
              priceCents: 1200000n,
              minimumFeeRefCents: 800000n,
              productionMode: 'EXTERNAL',
              productionTeamId: PILOT_TEAM.alexia,
              productionResponsiblePersonId: pkey(105), // Matheus Alves
              financeMode: 'EXTERNAL',
              financeTeamId: PILOT_TEAM.alexia,
            },
          },
        },
      });
      await tx.commercialEvidence.create({
        data: {
          id: PILOT_EVIDENCE.alexiaTwoBooks,
          dealId: PILOT_DEAL.alexiaTwoBooks,
          requestId: 'seed-pilot-ev-ext',
          type: 'SIGNAL',
          amountCents: 300000n,
          paidAt: today,
          checkStatus: 'PENDING',
          clientIdAtRecord: PILOT_CLIENT.c1,
          clientNameAtRecord: 'Produtora Piloto Paulista (Fictício)',
          recordedByAccountId: pkey(201),
          recordedByPersonId: pkey(103),
          scopes: { create: { showId: PILOT_SHOW.alexiaTwoBooks, isOriginal: true, addedByPersonId: pkey(103) } },
        },
      });
      await tx.show.update({
        where: { id: PILOT_SHOW.alexiaTwoBooks },
        data: { confirmedEvidenceId: PILOT_EVIDENCE.alexiaTwoBooks, confirmedAt: now, confirmedCivilDate: today },
      });
      createdDeals += 1;
    } else {
      preservedDeals += 1;
    }

    // Cenário 5 (Negociação em aberto futura · Peterson): today + 24d
    if (!(await tx.deal.findUnique({ where: { id: PILOT_DEAL.openNegotiation } }))) {
      await tx.deal.create({
        data: {
          id: PILOT_DEAL.openNegotiation,
          requestId: 'seed-pilot-open-neg',
          teamId: canonicalNineTeamId,
          commercialOrigin: 'NINE',
          ownerPersonId: pkey(104), // Peterson
          createdByPersonId: pkey(104),
          clientId: PILOT_CLIENT.c2,
          priceMode: 'INDIVIDUAL',
          packageComposition: 'GLOBAL',
          terms: 'Negociação em aberto para ensaio comercial (Peterson · cliente fictício).',
          shows: {
            create: {
              id: PILOT_SHOW.openNegotiation,
              artistId: PILOT_ARTIST.aimi,
              artistTeamId: canonicalNineTeamId,
              venueId: PILOT_VENUE.v1,
              title: 'Sunset Litoral Piloto · Em negociação',
              commercialDate: dateOpen,
              clockTime: '19:00',
              overnight: false,
              effectiveDate: dateOpen,
              durationMinutes: 60,
              city: 'Santos',
              region: 'SP',
              country: 'Brasil',
              phase: 'ACTIVE',
              pricingComposition: 'FEE',
              feeCents: 380000n,
              minimumFeeRefCents: 250000n,
            },
          },
        },
      });
      createdDeals += 1;
    } else {
      preservedDeals += 1;
    }
  });

  if (issuedCredentials.length > 0) {
    mkdirSync(dirname(resolvedOut), { recursive: true });
    writeFileSync(
      resolvedOut,
      JSON.stringify(
        {
          generatedAt: now.toISOString(),
          warning: 'ARQUIVO LOCAL SINTÉTICO EFÊMERO — NÃO VERSIONAR, NÃO COMPARTILHAR EM CANAIS PÚBLICOS.',
          canonicalNineOrgId,
          canonicalNineTeamId,
          rollingDatesAnchor: today,
          credentials: issuedCredentials,
        },
        null,
        2,
      ) + '\n',
      { encoding: 'utf8', mode: 0o600 },
    );
  }

  console.log(
    JSON.stringify({
      ok: true,
      canonicalNineOrgId,
      canonicalNineTeamId,
      rollingDatesAnchor: today,
      createdAccounts,
      preservedAccounts,
      createdDeals,
      preservedDeals,
      credentialsWritten: issuedCredentials.length > 0,
      note: 'Nenhuma credencial ou token foi impresso neste log.',
    }),
  );
} finally {
  await db.$disconnect();
}
