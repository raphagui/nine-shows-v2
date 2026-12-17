import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowed, allowedArtists, contextAllowed, historicalScope, type Identity } from '../src/domain/policy';

const seller: Identity = { personId: 'p', nineAdmin: false, active: true, memberships: [
  { teamId: 'nine', role: 'SELLER', active: true, artists: [{ artistId: 'sol' }] },
  { teamId: 'nine', role: 'PRODUCER', active: true, artists: [{ artistId: 'lua' }] },
  { teamId: 'externa', role: 'PRODUCER', active: true, artists: [] },
] };

test('papéis acumulam no ambiente e lista artística vazia permanece vazia', () => {
  assert.equal(allowed(seller, 'nine', 'clients'), true);
  assert.equal(allowed(seller, 'externa', 'clients'), false);
  assert.equal(allowed(seller, 'nine', 'access'), false);
  assert.deepEqual(allowedArtists(seller, 'nine'), ['sol', 'lua']);
  assert.deepEqual(allowedArtists(seller, 'externa'), []);
});

test('ADMIN institucional precisa de identidade ativa e ambiente participante', () => {
  const admin = { ...seller, nineAdmin: true };
  assert.equal(contextAllowed(admin, ['externa'], 'externa'), true);
  assert.equal(contextAllowed(admin, ['externa'], 'fora'), false);
  assert.equal(allowed({ ...admin, active: false }, 'externa', 'people'), false);
});

test('G08 preserva autoria e benefício próprios após revogação, com conta ativa', () => {
  const moved = { ...seller, memberships: [] };
  assert.deepEqual(historicalScope(moved), { authorId: 'p', beneficiaryId: 'p' });
  assert.equal(allowed(moved, 'nine', 'clients'), false);
  assert.equal(historicalScope({ ...moved, active: false }), null);
});
