import { database } from '../src/server/db';
import { passwordHash } from '../src/server/auth';
import { withAuthority } from '../src/server/authority';
import { key, workspace, artist, client, venue } from './fixture-ids.mjs';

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
      { id: key(1), name: 'Nine', participates: true },
      { id: key(2), name: 'Circuito Brisa', participates: true },
      { id: key(3), name: 'Instalação alheia', participates: false },
    ];
    await tx.organization.createMany({ data: orgs, skipDuplicates: true });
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
      await tx.account.upsert({
        where: { id: accountId }, update: {},
        create: { id: accountId, personId, email: prefix + '@nine.example', passwordHash: hashes[index], active: prefix !== 'inativa', nineAdmin: prefix === 'admin' },
      });
    }
    await tx.person.createMany({ skipDuplicates: true, data: [
      { id: key(150), name: 'Alex Monte', reference: 'Equipe de palco', inEnvironment: true },
      { id: key(151), name: 'Alex Monte', reference: 'Equipe de estrada', inEnvironment: true },
    ] });
    await tx.artist.createMany({ skipDuplicates: true, data: [
      { id: artist.nine, name: 'Sol da Serra', personId: key(103) },
      { id: artist.external, name: 'Maré Alta' },
      { id: artist.outside, name: 'Artista fora do ambiente' },
    ] });
    await tx.teamArtist.createMany({ skipDuplicates: true, data: [
      { teamId: workspace.nine, artistId: artist.nine },
      { teamId: workspace.external, artistId: artist.external },
      { teamId: workspace.outside, artistId: artist.outside },
    ] });
    const links = [
      [101, workspace.nine, 'SELLER', artist.nine],
      [102, workspace.nine, 'SELLER', artist.nine],
      [102, workspace.nine, 'PRODUCER', artist.nine],
      [102, workspace.external, 'PRODUCER', null],
      [103, workspace.nine, 'ARTIST', artist.nine],
      [104, workspace.nine, 'PRODUCER', null],
      [105, workspace.nine, 'FINANCE', artist.nine],
      [106, workspace.nine, 'MANAGER', artist.nine],
      [107, workspace.external, 'MANAGER', artist.external],
      [108, workspace.external, 'SELLER', artist.external],
      [111, workspace.outside, 'SELLER', artist.outside],
    ] as const;
    for (const [person, teamId, role, artistId] of links) {
      const link = { personId: key(person), teamId, role };
      const existing = await tx.membership.findUnique({ where: { personId_teamId_role: link } });
      if (!existing) await tx.membership.create({
        data: { ...link, ...(artistId ? { artists: { create: { artistId } } } : {}) },
      });
    }
    await tx.client.createMany({ skipDuplicates: true, data: [
      { id: client.seller, name: 'Festival Pedra Clara', teamId: workspace.nine, city: 'Ouro Sereno', country: 'Brasil', email: 'festival@cliente.example' },
      { id: client.second, name: 'Circuito Pôr do Sol', teamId: workspace.nine, city: 'Rio Sereno', documentNumber: 'DOC-EXCLUSIVO-002' },
      { id: client.external, name: 'Associação Norte', teamId: workspace.external, city: 'Costa Clara' },
      { id: client.outside, name: 'Cliente isolado', teamId: workspace.outside },
    ] });
    await tx.walletGrant.createMany({ skipDuplicates: true, data: [
      { clientId: client.seller, personId: key(101) },
      { clientId: client.second, personId: key(102) },
      { clientId: client.external, personId: key(108) },
      { clientId: client.outside, personId: key(111) },
    ] });
    await tx.venue.createMany({ skipDuplicates: true, data: [
      { id: venue.common, name: 'Teatro Vale Verde', addedByTeamId: workspace.external, country: 'Brasil', city: 'Costa Clara', contactName: 'Produção da casa' },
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
  });
  console.log('Contas e cadastros fictícios disponíveis. Novas execuções preservam correções e revogações.');
} finally {
  await db.$disconnect();
}
