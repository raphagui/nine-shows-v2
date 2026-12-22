import { database } from '../src/server/db';
import { passwordHash } from '../src/server/auth';
import { withAuthority } from '../src/server/authority';
import { DEFAULT_CONTRACT_TEMPLATES } from '../src/domain/contracts';
import { key, workspace, artist, client, venue, deal, show, evidence, unavailability, contractTemplate } from './fixture-ids.mjs';

const password = process.env.E7_FIXTURE_PASSWORD;
if (!/^[a-f0-9]{40}$/.test(password ?? '') || !password) throw new Error('Use a senha sintética gerada por npm run db:local.');
const db = await database();

const users = [
  ['admin', 'Cecília da Fundação'],
  ['vendedor', 'Renato Vale'],
  ['segunda', 'Elisa Nunes'],
  ['artista', 'Sol da Serra'],
  ['producao', 'Bianca Pires'],
  ['financeiro', 'Ciro Lago'],
  ['gestao', 'Joana Dias'],
  ['externo', 'Mauro Brisa'],
  ['ext-vendas', 'Nina Costa'],
  ['sem-escopo', 'Davi Horizonte'],
  ['inativa', 'Luiza Desativada'],
  ['externo-fora', 'Equipe Alheia'],
] as const;
const hashes = await Promise.all(users.map(() => passwordHash(password)));
try {
  await withAuthority(async tx => {
    const orgs = [
      { id: key(1), name: 'Nine', systemKey: 'NINE', participates: true },
      { id: key(2), name: 'Circuito Brisa', systemKey: null, participates: true },
      { id: key(3), name: 'Instalação alheia', systemKey: null, participates: false },
    ];
    await tx.organization.createMany({ data: orgs, skipDuplicates: true });
    await tx.organization.updateMany({ where: { id: key(1), systemKey: null }, data: { systemKey: 'NINE' } });
    await tx.team.createMany({ skipDuplicates: true, data: [
      { id: workspace.nine, name: 'Equipe Nine', organizationId: key(1) },
      { id: workspace.external, name: 'Brisa Produções', organizationId: key(2) },
      { id: workspace.empty, name: 'Núcleo Aurora', organizationId: key(2) },
      { id: workspace.outside, name: 'Equipe Isolada', organizationId: key(3) },
    ] });
    for (const [index, [prefix, name]] of users.entries()) {
      const personId = key(100 + index);
      const accountId = key(200 + index);
      await tx.person.upsert({ where: { id: personId }, update: {}, create: { id: personId, name, inEnvironment: prefix !== 'externo-fora' } });
      const isActive = prefix !== 'inativa';
      await tx.account.upsert({
        where: { id: accountId }, update: {},
        create: {
          id: accountId,
          personId,
          email: prefix + '@nine.example',
          passwordHash: hashes[index],
          active: isActive,
          lifecycleStatus: isActive ? 'ACTIVE' : 'DISABLED',
          passwordSetAt: isActive ? new Date('2026-12-01T12:00:00.000Z') : null,
          nineAdmin: prefix === 'admin',
        },
      });
    }
    await tx.person.createMany({ skipDuplicates: true, data: [
      { id: key(150), name: 'Alex Monte', reference: 'Equipe de palco', inEnvironment: true },
      { id: key(151), name: 'Alex Monte', reference: 'Equipe de estrada', inEnvironment: true },
    ] });
    await tx.artist.createMany({ skipDuplicates: true, data: [
      {
        id: artist.nine, managementTeamId: workspace.nine, name: 'Sol da Serra', personId: key(103),
        minimumFeeCents: 500000n, defaultRiderTitle: 'Rider técnico padrão · Sol da Serra',
        defaultRiderText: 'Palco mínimo 8x6m, sistema de PA estéreo e mesa digital 32 canais (dados fictícios).',
      },
      {
        id: artist.nineSecond, managementTeamId: workspace.nine, name: 'Banda Horizonte',
        minimumFeeCents: 400000n, defaultRiderTitle: 'Rider técnico padrão · Banda Horizonte',
        defaultRiderText: 'Monitoração in-ear, bateria completa e iluminação frontal (dados fictícios).',
      },
      { id: artist.external, managementTeamId: workspace.external, name: 'Maré Alta', minimumFeeCents: 350000n, defaultRiderTitle: 'Rider de palco · Maré Alta' },
      { id: artist.outside, managementTeamId: workspace.outside, name: 'Artista fora do ambiente' },
    ] });
    // Preserva alterações já feitas no perfil do artista, preenchendo mínimo/rider apenas quando ainda nulos.
    await tx.artist.updateMany({
      where: { id: artist.nine, minimumFeeCents: null, defaultRiderTitle: null },
      data: {
        minimumFeeCents: 500000n,
        defaultRiderTitle: 'Rider técnico padrão · Sol da Serra',
        defaultRiderText: 'Palco mínimo 8x6m, sistema de PA estéreo e mesa digital 32 canais (dados fictícios).',
      },
    });
    await tx.teamArtist.createMany({ skipDuplicates: true, data: [
      { teamId: workspace.nine, artistId: artist.nine },
      { teamId: workspace.nine, artistId: artist.nineSecond },
      { teamId: workspace.external, artistId: artist.external },
      { teamId: workspace.outside, artistId: artist.outside },
    ] });
    const links: ReadonlyArray<readonly [number, string, 'MANAGER' | 'SELLER' | 'PRODUCER' | 'FINANCE' | 'ARTIST', readonly string[]]> = [
      [101, workspace.nine, 'SELLER', [artist.nine, artist.nineSecond]],
      [102, workspace.nine, 'SELLER', [artist.nine]],
      [102, workspace.nine, 'PRODUCER', [artist.nine, artist.nineSecond]],
      [102, workspace.external, 'PRODUCER', []],
      [103, workspace.nine, 'ARTIST', [artist.nine]],
      [104, workspace.nine, 'PRODUCER', []],
      [105, workspace.nine, 'FINANCE', [artist.nine]],
      [106, workspace.nine, 'MANAGER', [artist.nine]],
      [107, workspace.external, 'MANAGER', [artist.external]],
      [108, workspace.external, 'SELLER', [artist.external]],
      [111, workspace.outside, 'SELLER', [artist.outside]],
    ];
    for (const [person, teamId, role, artistIds] of links) {
      const link = { personId: key(person), teamId, role };
      const existing = await tx.membership.findUnique({ where: { personId_teamId_role: link } });
      if (!existing) {
        await tx.membership.create({
          data: { ...link, ...(artistIds.length ? { artists: { create: artistIds.map(artistId => ({ artistId })) } } : {}) },
        });
      }
    }
    await tx.client.createMany({ skipDuplicates: true, data: [
      { id: client.seller, name: 'Festival Pedra Clara', teamId: workspace.nine, city: 'Ouro Sereno', region: 'MG', country: 'Brasil', phone: '+55 00 9000-0101', email: 'festival@cliente.example' },
      { id: client.second, name: 'Circuito Pôr do Sol', teamId: workspace.nine, city: 'Rio Sereno', region: 'RJ', country: 'Brasil', documentNumber: 'DOC-EXCLUSIVO-002' },
      { id: client.external, name: 'Associação Norte', teamId: workspace.external, city: 'Costa Clara', region: 'BA', country: 'Brasil' },
      { id: client.outside, name: 'Cliente isolado', teamId: workspace.outside },
    ] });
    await tx.walletGrant.createMany({ skipDuplicates: true, data: [
      { clientId: client.seller, personId: key(101) },
      { clientId: client.second, personId: key(102) },
      { clientId: client.external, personId: key(108) },
      { clientId: client.outside, personId: key(111) },
    ] });
    await tx.venue.createMany({ skipDuplicates: true, data: [
      { id: venue.common, name: 'Teatro Vale Verde', addedByTeamId: workspace.external, country: 'Brasil', region: 'BA', city: 'Costa Clara', street: 'Av. das Acácias', addressNumber: '240', contactName: 'Produção da casa', contactPhone: '+55 00 9000-0201' },
      { id: venue.outside, name: 'Local isolado', addedByTeamId: workspace.outside },
    ] });
    await tx.historicalFact.createMany({ skipDuplicates: true, data: [
      { id: key(71), teamId: workspace.nine, authorId: key(101), beneficiaryId: key(102), subject: 'Apresentação Campo Alto', occurredAt: new Date('2026-03-14') },
      { id: key(72), teamId: workspace.nine, authorId: key(102), beneficiaryId: key(101), subject: 'Apresentação reservada', occurredAt: new Date('2026-04-14') },
      { id: key(73), teamId: workspace.outside, authorId: key(101), subject: 'Apresentação fora do ambiente', occurredAt: new Date('2026-05-14') },
    ] });
    const origin = { namespace: 'ensaio-d08', entity: 'CLIENT', externalId: 'origem-001' };
    await tx.legacyIdentity.upsert({
      where: { namespace_entity_externalId: origin }, update: {},
      create: { ...origin, clientId: client.seller, sourceRevision: 'fixture-e7-0' },
    });

    // E7.1 fixtures sintéticos (idempotentes: nunca sobrescrevem edições já feitas)
    if (!await tx.deal.findUnique({ where: { id: deal.confirmed } })) {
      await tx.deal.create({
        data: {
          id: deal.confirmed,
          requestId: 'seed-e71-confirmed',
          teamId: workspace.nine,
          commercialOrigin: 'NINE',
          ownerPersonId: key(101),
          createdByPersonId: key(101),
          clientId: client.seller,
          priceMode: 'PACKAGE',
          packageComposition: 'GLOBAL',
          terms: 'Show confirmado por sinal de ensaio. Conferência financeira separada.',
          shows: {
            create: {
              id: show.confirmed,
              artistId: artist.nine,
              artistTeamId: workspace.nine,
              venueId: venue.common,
              title: 'Noite de Pedra Clara',
              commercialDate: '2026-12-20',
              clockTime: '21:00',
              overnight: false,
              effectiveDate: '2026-12-20',
              durationMinutes: 90,
              city: 'Costa Clara',
              region: 'BA',
              country: 'Brasil',
              phase: 'ACTIVE',
              pricingComposition: 'BREAKDOWN',
              feeCents: 700000n,
              logisticsCents: 300000n,
              minimumFeeRefCents: 500000n,
              riderTitle: 'Rider técnico padrão · Sol da Serra',
              riderText: 'Palco mínimo 8x6m, sistema de PA estéreo e mesa digital 32 canais (dados fictícios).',
            },
          },
          installments: {
            create: [
              { position: 1, amountCents: 300000n, percentUnits: 300000n, dueDate: '2026-12-10' },
              { position: 2, amountCents: 700000n, percentUnits: 700000n, dueDate: '2026-12-19' },
            ],
          },
          termRevisions: {
            create: {
              version: 1,
              kind: 'deal.created',
              actorAccountId: key(201),
              actorPersonId: key(101),
              summary: 'Negociação inicial de ensaio criada · R$ 10.000,00',
              snapshot: { seeded: true },
            },
          },
        },
      });
      await tx.commercialEvidence.create({
        data: {
          id: evidence.confirmedSignal,
          dealId: deal.confirmed,
          requestId: 'seed-e71-signal-1',
          type: 'SIGNAL',
          amountCents: 300000n,
          paidAt: '2026-12-10',
          checkStatus: 'PENDING',
          clientIdAtRecord: client.seller,
          clientNameAtRecord: 'Festival Pedra Clara',
          note: 'Sinal informado de ensaio (sem gerar caixa).',
          recordedByAccountId: key(201),
          recordedByPersonId: key(101),
          scopes: {
            create: {
              showId: show.confirmed,
              isOriginal: true,
              addedByPersonId: key(101),
              requestId: 'seed-e71-signal-1',
            },
          },
        },
      });
      await tx.show.update({
        where: { id: show.confirmed },
        data: { confirmedEvidenceId: evidence.confirmedSignal, confirmedAt: new Date('2026-12-10T15:00:00Z') },
      });
    }

    if (!await tx.deal.findUnique({ where: { id: deal.packageOpen } })) {
      await tx.deal.create({
        data: {
          id: deal.packageOpen,
          requestId: 'seed-e71-package-open',
          teamId: workspace.nine,
          commercialOrigin: 'NINE',
          ownerPersonId: key(101),
          createdByPersonId: key(101),
          clientId: client.seller,
          priceMode: 'PACKAGE',
          packageComposition: 'GLOBAL',
          packageTotalCents: 950000n,
          terms: 'Pacote com duas apresentações na mesma noite (inclui madrugada D+1).',
          shows: {
            create: [
              {
                id: show.packageA,
                artistId: artist.nine,
                artistTeamId: workspace.nine,
                venueId: venue.common,
                title: 'Festival Horizonte',
                commercialDate: '2026-12-22',
                clockTime: '22:00',
                overnight: false,
                effectiveDate: '2026-12-22',
                durationMinutes: 90,
                city: 'Costa Clara',
                region: 'BA',
                country: 'Brasil',
                phase: 'ACTIVE',
                pricingComposition: 'GLOBAL',
                minimumFeeRefCents: 500000n,
                riderTitle: 'Rider técnico padrão · Sol da Serra',
                riderText: 'Palco mínimo 8x6m, sistema de PA estéreo e mesa digital 32 canais (dados fictícios).',
              },
              {
                id: show.packageB,
                artistId: artist.nineSecond,
                artistTeamId: workspace.nine,
                venueId: venue.common,
                title: 'Festival Horizonte',
                commercialDate: '2026-12-22',
                clockTime: '01:00',
                overnight: true,
                effectiveDate: '2026-12-23',
                durationMinutes: 90,
                city: 'Costa Clara',
                region: 'BA',
                country: 'Brasil',
                phase: 'ACTIVE',
                pricingComposition: 'GLOBAL',
                minimumFeeRefCents: 400000n,
                riderTitle: 'Rider técnico padrão · Banda Horizonte',
                riderText: 'Monitoração in-ear, bateria completa e iluminação frontal (dados fictícios).',
              },
            ],
          },
          installments: {
            create: [
              { position: 1, amountCents: 200000n, dueDate: '2026-12-18' },
              { position: 2, amountCents: 400000n, dueDate: '2026-12-21' },
              { position: 3, amountCents: 350000n, dueDate: '2026-12-22' },
            ],
          },
          termRevisions: {
            create: {
              version: 1,
              kind: 'deal.created',
              actorAccountId: key(201),
              actorPersonId: key(101),
              summary: 'Pacote em negociação criado · R$ 9.500,00',
              snapshot: { seeded: true },
            },
          },
        },
      });
    }

    if (!await tx.deal.findUnique({ where: { id: deal.external } })) {
      await tx.deal.create({
        data: {
          id: deal.external,
          requestId: 'seed-e71-external',
          teamId: workspace.external,
          commercialOrigin: 'EXTERNAL_TEAM',
          ownerPersonId: key(108),
          createdByPersonId: key(108),
          clientId: client.external,
          priceMode: 'PACKAGE',
          packageComposition: 'GLOBAL',
          shows: {
            create: {
              id: show.external,
              artistId: artist.external,
              artistTeamId: workspace.external,
              venueId: venue.common,
              title: 'Encontro das Marés',
              commercialDate: '2026-12-26',
              clockTime: '22:00',
              overnight: false,
              effectiveDate: '2026-12-26',
              city: 'Costa Clara',
              region: 'BA',
              country: 'Brasil',
              phase: 'ACTIVE',
              pricingComposition: 'FEE',
              feeCents: 550000n,
              minimumFeeRefCents: 350000n,
              riderTitle: 'Rider de palco · Maré Alta',
            },
          },
          termRevisions: {
            create: {
              version: 1,
              kind: 'deal.created',
              actorAccountId: key(208),
              actorPersonId: key(108),
              summary: 'Negociação externa criada · R$ 5.500,00',
              snapshot: { seeded: true },
            },
          },
        },
      });
    }

    if (!await tx.artistUnavailability.findUnique({ where: { id: unavailability.nineArtist } })) {
      await tx.artistUnavailability.create({
        data: {
          id: unavailability.nineArtist,
          artistId: artist.nine,
          date: '2026-12-24',
          reason: 'Compromisso pessoal reservado (motivo sigiloso de ensaio).',
          active: true,
          createdByAccountId: key(203),
          createdByPersonId: key(103),
        },
      });
    }

    // E7.2 fixtures sintéticos idempotentes (sem alterar contagens E7.0/E7.1 nem sobrescrever edições)
    await tx.person.updateMany({
      where: { id: key(150), paymentDestination: null },
      data: { paymentDestination: 'alex.palco@pix.example', paymentDestinationType: 'PIX' },
    });
    await tx.person.updateMany({
      where: { id: key(102), paymentDestination: null },
      data: { paymentDestination: 'elisa.prod@pix.example', paymentDestinationType: 'PIX' },
    });
    await tx.show.updateMany({
      where: { id: show.confirmed, productionMode: 'UNASSIGNED' },
      data: {
        productionMode: 'INTERNAL',
        productionTeamId: workspace.nine,
        productionResponsiblePersonId: key(102),
        financeMode: 'INTERNAL',
        financeTeamId: workspace.nine,
      },
    });
    await tx.show.updateMany({
      where: { id: show.external, productionMode: 'UNASSIGNED' },
      data: {
        productionMode: 'EXTERNAL',
        productionTeamId: workspace.external,
        financeMode: 'EXTERNAL',
        financeTeamId: workspace.external,
      },
    });

    // E7.2 · 6 modelos-base contextuais de Contratos R4 (escopo organizacional Nine)
    const templateIds: Record<string, string> = {
      COMERCIAL: contractTemplate.comercial,
      PRIVADO: contractTemplate.privado,
      FORMATURA: contractTemplate.formatura,
      FESTIVAL: contractTemplate.festival,
      CORPORATIVO: contractTemplate.corporativo,
      CASAMENTO: contractTemplate.casamento,
    };
    for (const seedTpl of DEFAULT_CONTRACT_TEMPLATES) {
      const tplId = templateIds[seedTpl.eventKind];
      const existingTpl = await tx.contractTemplate.findUnique({ where: { id: tplId } });
      if (!existingTpl) {
        await tx.contractTemplate.create({
          data: {
            id: tplId,
            organizationId: key(1),
            slug: seedTpl.slug,
            name: seedTpl.name,
            eventKind: seedTpl.eventKind,
            hint: seedTpl.hint,
            active: true,
            currentVersion: 1,
            createdByAccountId: key(200),
            createdByPersonId: key(100),
          },
        });
        await tx.contractTemplateVersion.create({
          data: {
            templateId: tplId,
            version: 1,
            nameSnapshot: seedTpl.name,
            eventKind: seedTpl.eventKind,
            clauses: seedTpl.clauses as unknown as object[],
            createdByAccountId: key(200),
            createdByPersonId: key(100),
          },
        });
      }
    }

    // E7.3 · Regras de carreira iniciais idempotentes (sem percentuais universais de Fee/Comissão — PF-H10)
    const defaultPixes: ReadonlyArray<readonly [number, string]> = [
      [101, 'renato.vale@pix.example'],
      [102, 'elisa.nunes@pix.example'],
      [103, 'sol.serra@pix.example'],
      [106, 'joana.dias@pix.example'],
      [107, 'mauro.brisa@pix.example'],
      [150, 'alex.palco@pix.example'],
    ];
    for (const [personNum, pix] of defaultPixes) {
      await tx.person.updateMany({
        where: { id: key(personNum), paymentDestination: null },
        data: { paymentDestination: pix, paymentDestinationType: 'PIX' },
      });
    }

    const seedCareerRules: ReadonlyArray<{
      artistId: string;
      artistPayeePersonId: string;
      shares: Array<{ personId: string; name: string; units: string }>;
    }> = [
      {
        artistId: artist.nine,
        artistPayeePersonId: key(103),
        shares: [
          { personId: key(103), name: 'Sol da Serra', units: '500000' },
          { personId: key(106), name: 'Joana Dias', units: '500000' },
        ],
      },
      {
        artistId: artist.nineSecond,
        artistPayeePersonId: key(150),
        shares: [
          { personId: key(150), name: 'Alex Monte', units: '500000' },
          { personId: key(106), name: 'Joana Dias', units: '500000' },
        ],
      },
      {
        artistId: artist.external,
        artistPayeePersonId: key(107),
        shares: [{ personId: key(107), name: 'Mauro Brisa', units: '1000000' }],
      },
    ];
    for (const rule of seedCareerRules) {
      const existingCount = await tx.artistCareerRule.count({ where: { artistId: rule.artistId } });
      if (existingCount === 0) {
        await tx.artistCareerRule.create({
          data: {
            artistId: rule.artistId,
            version: 1,
            effectiveDate: '2026-01-01',
            artistPayeePersonId: rule.artistPayeePersonId,
            defaultExternalFeeMode: 'EXEMPT',
            shares: rule.shares,
            reason: 'Regra inicial sintética de participação de carreira (100%)',
            createdByAccountId: key(200),
            createdByPersonId: key(100),
          },
        });
      }
    }
  });
  console.log('Contas e cadastros fictícios disponíveis. Novas execuções preservam correções e revogações.');
} finally {
  await db.$disconnect();
}
