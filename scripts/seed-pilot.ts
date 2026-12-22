/**
 * V97.1 R08 · Massa preparatória OPCIONAL e SINTÉTICA para o futuro piloto Nine Shows.
 *
 * REGRAS DE SEGURANÇA E ISOLAMENTO:
 * - NÃO é executado por `npm run db:seed` e NÃO altera nenhuma fixture da suíte automatizada.
 * - Exige flag explícita `--confirm-synthetic-pilot` e senha via `E7_PILOT_PASSWORD` (mín. 12 chars, jamais hardcoded).
 * - Valida banco sintético via `assertSynthetic` antes de qualquer escrita.
 * - Todos os clientes, valores, contratos, comprovantes, endereços e credenciais são 100% fictícios.
 * - Grafia oficial confirmada pelo operador: Samir (com `i`).
 * - Não pressupõe vínculo fixo/exclusivo produtor-artista: permite atuação flexível sob demanda.
 */

import mariadb from 'mariadb';
import { database } from '../src/server/db';
import { passwordHash } from '../src/server/auth';
import { withAuthority } from '../src/server/authority';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

if (!process.argv.includes('--confirm-synthetic-pilot')) {
  console.error(
    'Abortado: scripts/seed-pilot.ts é opcional e preparatório. Para executar em laboratório sintético, passe --confirm-synthetic-pilot e defina E7_PILOT_PASSWORD.',
  );
  process.exit(1);
}

const pilotPassword = process.env.E7_PILOT_PASSWORD ?? '';
if (pilotPassword.length < 12) {
  console.error('Abortado: defina E7_PILOT_PASSWORD com pelo menos 12 caracteres (nunca versione senhas).');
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

const PILOT_ORG = { nine: pkey(1), alexia: pkey(2) };
const PILOT_TEAM = { nine: pkey(11), alexia: pkey(12) };
const PILOT_ARTIST = { aimi: pkey(41), alexia: pkey(42), jhow: pkey(43), keevin: pkey(44) };
const PILOT_CLIENT = { c1: pkey(51), c2: pkey(52), cExt: pkey(53) };
const PILOT_VENUE = { v1: pkey(61), v2: pkey(62) };
const PILOT_DEAL = { aimiSingle: pkey(81), d1Package: pkey(82), alexiaExt: pkey(83) };
const PILOT_SHOW = { aimiSingle: pkey(91), pkgAimi: pkey(92), pkgJhow: pkey(93), alexiaExt: pkey(94) };

const PILOT_PEOPLE = [
  { n: 101, email: 'guilherme.piloto@nine.example', name: 'Guilherme Duarte', ref: 'ADMIN Nine (piloto)', admin: true },
  { n: 102, email: 'bruno.piloto@nine.example', name: 'Bruno Cardoso', ref: 'ADMIN Nine · Gestão Comercial/Financeiro (piloto)', admin: true },
  { n: 103, email: 'samir.piloto@nine.example', name: 'Samir', ref: 'Comercial Nine (piloto)', admin: false },
  { n: 104, email: 'peterson.piloto@nine.example', name: 'Peterson', ref: 'Comercial Nine (piloto)', admin: false },
  { n: 105, email: 'matheus.piloto@nine.example', name: 'Matheus Alves', ref: 'Gestão/Produção/Financeiro Alexia (piloto)', admin: false },
  { n: 106, email: 'ph.piloto@nine.example', name: 'PH', ref: 'Produção Nine (piloto · escopo flexível)', admin: false },
  { n: 107, email: 'fabio.piloto@nine.example', name: 'Fabio', ref: 'Produção Nine (piloto · escopo flexível)', admin: false },
  { n: 108, email: 'pizza.piloto@nine.example', name: 'Pizza', ref: 'Produção Nine (piloto · escopo flexível)', admin: false },
  { n: 109, email: 'lourenco.piloto@nine.example', name: 'Lourenço', ref: 'Produção eventual e mídia (piloto)', admin: false },
  { n: 110, email: 'gertrudes.piloto@nine.example', name: 'Gertrudes (Fictício)', ref: 'Financeiro Nine fictício para delegação (piloto)', admin: false },
  { n: 111, email: 'aimi.piloto@nine.example', name: 'DJ Aimi', ref: 'Artista (piloto)', admin: false },
  { n: 112, email: 'alexia.piloto@nine.example', name: 'DJ Alexia', ref: 'Artista externa (piloto)', admin: false },
  { n: 113, email: 'jhow.piloto@nine.example', name: 'Jhow', ref: 'Artista (piloto)', admin: false },
  { n: 114, email: 'keevin.piloto@nine.example', name: 'DJ Keevin', ref: 'Artista (piloto)', admin: false },
] as const;

const PILOT_BENEFICIARIES = [
  { id: pkey(151), name: 'Nine Music (Beneficiária Carreira)', ref: 'Beneficiária econômica sem login' },
  { id: pkey(152), name: 'GP da ZL (Beneficiário Carreira)', ref: 'Beneficiário econômico sem login' },
] as const;

const db = await database();
const hashes = await Promise.all(PILOT_PEOPLE.map(() => passwordHash(pilotPassword)));

try {
  await withAuthority(async tx => {
    await tx.organization.createMany({
      skipDuplicates: true,
      data: [
        {
          id: PILOT_ORG.nine,
          name: 'Nine Shows (Piloto)',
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
        {
          id: PILOT_ORG.alexia,
          name: 'Alexia Produções (Piloto Externo)',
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
      data: [
        { id: PILOT_TEAM.nine, name: 'Equipe Nine (Piloto)', organizationId: PILOT_ORG.nine },
        { id: PILOT_TEAM.alexia, name: 'Alexia Produções (Piloto)', organizationId: PILOT_ORG.alexia },
      ],
    });

    for (const [idx, u] of PILOT_PEOPLE.entries()) {
      const personId = pkey(u.n);
      const accountId = pkey(u.n + 100);
      await tx.person.upsert({
        where: { id: personId },
        update: {},
        create: { id: personId, name: u.name, reference: u.ref, inEnvironment: true },
      });
      await tx.account.upsert({
        where: { id: accountId },
        update: {},
        create: {
          id: accountId,
          personId,
          email: u.email,
          passwordHash: hashes[idx],
          active: true,
          nineAdmin: u.admin,
        },
      });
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
          managementTeamId: PILOT_TEAM.nine,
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
          managementTeamId: PILOT_TEAM.nine,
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
          managementTeamId: PILOT_TEAM.nine,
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
        { teamId: PILOT_TEAM.nine, artistId: PILOT_ARTIST.aimi },
        { teamId: PILOT_TEAM.nine, artistId: PILOT_ARTIST.jhow },
        { teamId: PILOT_TEAM.nine, artistId: PILOT_ARTIST.keevin },
        { teamId: PILOT_TEAM.nine, artistId: PILOT_ARTIST.alexia },
        { teamId: PILOT_TEAM.alexia, artistId: PILOT_ARTIST.alexia },
      ],
    });

    const nineArtists = [PILOT_ARTIST.aimi, PILOT_ARTIST.jhow, PILOT_ARTIST.keevin];
    const links: ReadonlyArray<readonly [number, string, 'MANAGER' | 'SELLER' | 'PRODUCER' | 'FINANCE' | 'ARTIST', readonly string[]]> = [
      [103, PILOT_TEAM.nine, 'SELLER', [...nineArtists, PILOT_ARTIST.alexia]], // Samir
      [104, PILOT_TEAM.nine, 'SELLER', nineArtists], // Peterson
      [105, PILOT_TEAM.alexia, 'MANAGER', [PILOT_ARTIST.alexia]], // Matheus Alves
      [105, PILOT_TEAM.alexia, 'PRODUCER', [PILOT_ARTIST.alexia]],
      [105, PILOT_TEAM.alexia, 'FINANCE', [PILOT_ARTIST.alexia]],
      // Produtores sem exclusividade rígida: escopo Nine liberado para atuação sob demanda
      [106, PILOT_TEAM.nine, 'PRODUCER', nineArtists], // PH
      [107, PILOT_TEAM.nine, 'PRODUCER', nineArtists], // Fabio
      [108, PILOT_TEAM.nine, 'PRODUCER', nineArtists], // Pizza
      [109, PILOT_TEAM.nine, 'PRODUCER', [PILOT_ARTIST.aimi, PILOT_ARTIST.keevin]], // Lourenço
      [110, PILOT_TEAM.nine, 'FINANCE', nineArtists], // Gertrudes (fictício)
      [111, PILOT_TEAM.nine, 'ARTIST', [PILOT_ARTIST.aimi]],
      [112, PILOT_TEAM.alexia, 'ARTIST', [PILOT_ARTIST.alexia]],
      [113, PILOT_TEAM.nine, 'ARTIST', [PILOT_ARTIST.jhow]],
      [114, PILOT_TEAM.nine, 'ARTIST', [PILOT_ARTIST.keevin]],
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
          teamId: PILOT_TEAM.nine,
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
          teamId: PILOT_TEAM.nine,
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
          addedByTeamId: PILOT_TEAM.nine,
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

    // Cenário HO05: Pacote conjunto Jhow + DJ Aimi na madrugada D+1 (valor global fictício R$ 13.000,00)
    if (!(await tx.deal.findUnique({ where: { id: PILOT_DEAL.d1Package } }))) {
      await tx.deal.create({
        data: {
          id: PILOT_DEAL.d1Package,
          requestId: 'seed-pilot-ho05-d1-pkg',
          teamId: PILOT_TEAM.nine,
          commercialOrigin: 'NINE',
          ownerPersonId: pkey(103), // Samir
          createdByPersonId: pkey(103),
          clientId: PILOT_CLIENT.c1,
          priceMode: 'PACKAGE',
          packageComposition: 'GLOBAL',
          packageTotalCents: 1300000n,
          terms: 'Pacote sintético piloto (Jhow + DJ Aimi · madrugada D+1).',
          shows: {
            create: [
              {
                id: PILOT_SHOW.pkgAimi,
                artistId: PILOT_ARTIST.aimi,
                artistTeamId: PILOT_TEAM.nine,
                venueId: PILOT_VENUE.v1,
                title: 'Noite Piloto Madrugada',
                commercialDate: '2027-07-18',
                clockTime: '02:00',
                overnight: true,
                effectiveDate: '2027-07-19',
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
                artistTeamId: PILOT_TEAM.nine,
                venueId: PILOT_VENUE.v1,
                title: 'Noite Piloto Madrugada',
                commercialDate: '2027-07-18',
                clockTime: '03:00',
                overnight: true,
                effectiveDate: '2027-07-19',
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
    }

    // Cenário unitário DJ Aimi (Equipe Nine)
    if (!(await tx.deal.findUnique({ where: { id: PILOT_DEAL.aimiSingle } }))) {
      await tx.deal.create({
        data: {
          id: PILOT_DEAL.aimiSingle,
          requestId: 'seed-pilot-aimi-single',
          teamId: PILOT_TEAM.nine,
          commercialOrigin: 'NINE',
          ownerPersonId: pkey(103), // Samir
          createdByPersonId: pkey(103),
          clientId: PILOT_CLIENT.c1,
          priceMode: 'INDIVIDUAL',
          packageComposition: 'GLOBAL',
          terms: 'Show unitário sintético piloto (DJ Aimi).',
          shows: {
            create: {
              id: PILOT_SHOW.aimiSingle,
              artistId: PILOT_ARTIST.aimi,
              artistTeamId: PILOT_TEAM.nine,
              venueId: PILOT_VENUE.v1,
              title: 'Baile Sintético Piloto · DJ Aimi',
              commercialDate: '2027-07-25',
              clockTime: '23:30',
              overnight: false,
              effectiveDate: '2027-07-25',
              durationMinutes: 60,
              city: 'São Paulo',
              region: 'SP',
              country: 'Brasil',
              phase: 'ACTIVE',
              pricingComposition: 'BREAKDOWN',
              feeCents: 450000n,
              logisticsCents: 150000n,
              minimumFeeRefCents: 250000n,
            },
          },
        },
      });
    }

    // Cenário externo DJ Alexia (Alexia Produções)
    if (!(await tx.deal.findUnique({ where: { id: PILOT_DEAL.alexiaExt } }))) {
      await tx.deal.create({
        data: {
          id: PILOT_DEAL.alexiaExt,
          requestId: 'seed-pilot-alexia-ext',
          teamId: PILOT_TEAM.alexia,
          commercialOrigin: 'EXTERNAL_TEAM',
          ownerPersonId: pkey(105), // Matheus Alves
          createdByPersonId: pkey(105),
          clientId: PILOT_CLIENT.cExt,
          priceMode: 'INDIVIDUAL',
          packageComposition: 'GLOBAL',
          terms: 'Show externo sintético piloto (DJ Alexia · livros independentes).',
          shows: {
            create: {
              id: PILOT_SHOW.alexiaExt,
              artistId: PILOT_ARTIST.alexia,
              artistTeamId: PILOT_TEAM.alexia,
              venueId: PILOT_VENUE.v2,
              title: 'Festival Sul Piloto · DJ Alexia',
              commercialDate: '2027-08-08',
              clockTime: '01:00',
              overnight: true,
              effectiveDate: '2027-08-09',
              durationMinutes: 60,
              city: 'Curitiba',
              region: 'PR',
              country: 'Brasil',
              phase: 'ACTIVE',
              pricingComposition: 'GLOBAL',
              priceCents: 1200000n,
              minimumFeeRefCents: 800000n,
            },
          },
        },
      });
    }
  });

  console.log('Seed preparatório sintético do piloto (R08) concluído com idempotência (Samir com i, dados 100% fictícios).');
} finally {
  await db.$disconnect();
}
