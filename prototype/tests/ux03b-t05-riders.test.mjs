import assert from 'node:assert/strict';
import test from 'node:test';
import { ARTISTS, ROLES, addDeal, addEvidence, blankShow, configureEnvironment } from '../src/domain.mjs';
import { adaptRider, profileOf, saveProfile } from '../src/artist-profile.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';

function withHo05(fn) {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    return fn(ho05Seed());
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

test('T05 · riders técnico e de camarim são independentes em Artistas, Comercial e histórico de Shows', () => {
  const state = r1Seed();
  const artist = 'Luna Vale';

  // 1. Perfil inicial possui técnico e camarim distintos
  const p1 = profileOf(state, artist);
  assert.equal(p1.rider, 'Rider técnico padrão');
  assert.match(p1.camarimRider, /Camarim padrão sintético/);

  // 2. Atualizar apenas o rider de camarim NÃO altera o rider técnico (e vice-versa)!
  saveProfile(state, artist, 'admin', 'camarim-rider', {
    camarimRider: 'Camarim v2 · água sem gás, frutas e café',
  });
  let p2 = profileOf(state, artist);
  assert.equal(p2.rider, 'Rider técnico padrão');
  assert.equal(p2.camarimRider, 'Camarim v2 · água sem gás, frutas e café');

  // 3. Criar Show 1 herdando v2 de camarim e v1 de técnico; depois atualizar padrão -> Show 1 preserva snapshots!
  const d1 = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show 1 riders',
    specialConditions: {
      riderMode: 'Padrão do artista (referência futura)',
      rider: p2.rider,
      camarimRiderMode: 'Personalizado neste acordo',
      camarimRider: 'Camarim personalizado Show 1 · apenas água',
    },
    shows: [
      { ...blankShow(), artist, title: 'Show Riders 1', date: '2026-12-20', time: '22:00', pricingMode: 'fee', fee: '5000,00' },
    ],
  });
  const s1 = d1.shows[0];
  assert.equal(s1.riderOriginal.name, 'Rider técnico padrão');
  assert.equal(s1.camarimRiderOriginal.name, 'Camarim v2 · água sem gás, frutas e café');

  // Atualizar rider técnico e camarim no perfil posteriormente NÃO reescreve Show 1!
  saveProfile(state, artist, 'admin', 'rider', { rider: 'Rider técnico v3 atualizado' });
  saveProfile(state, artist, 'admin', 'camarim-rider', { camarimRider: 'Camarim v3 atualizado' });
  assert.equal(s1.riderOriginal.name, 'Rider técnico padrão');
  assert.equal(s1.camarimRiderOriginal.name, 'Camarim v2 · água sem gás, frutas e café');

  // 4. Adaptações independentes no Show (técnico vs camarim)
  adaptRider(state, s1.id, 'ana', 'Palco reduzido · 1 sub', null, 'technical');
  adaptRider(state, s1.id, 'ana', 'Trocar café por energético', null, 'camarim');
  assert.equal(s1.riderChanges.length, 1);
  assert.equal(s1.riderChanges[0].note, 'Palco reduzido · 1 sub');
  assert.equal(s1.camarimRiderChanges.length, 1);
  assert.equal(s1.camarimRiderChanges[0].note, 'Trocar café por energético');

  // 5. Show sem camarim no perfil (Banda Horizonte) nunca herda rider técnico no lugar de camarim!
  saveProfile(state, 'Banda Horizonte', 'admin', 'rider', { rider: 'Rider técnico Banda Horizonte' });
  const d2 = addDeal(state, 'ana', {
    clientId: state.clients[0].id,
    terms: 'Show sem camarim',
    shows: [
      { ...blankShow(), artist: 'Banda Horizonte', title: 'Show Sem Camarim', date: '2026-12-21', time: '22:00', pricingMode: 'fee', fee: '4000,00' },
    ],
  });
  const s2 = d2.shows[0];
  assert.equal(s2.riderOriginal.name, 'Rider técnico Banda Horizonte');
  assert.equal(s2.camarimRiderOriginal, null);
});

test('T05 · HO05 preserva os dois riders completos (técnico e camarim) para os 4 artistas sem misturar conteúdo', () => withHo05((state) => {
  for (const artist of HO05_ARTISTS) {
    const p = profileOf(state, artist);
    assert.ok(p.rider && p.rider.length > 20, `${artist} deve ter rider técnico`);
    assert.ok(p.camarimRider && p.camarimRider.length > 20, `${artist} deve ter rider de camarim`);
    assert.notEqual(p.rider, p.camarimRider, `${artist}: técnico e camarim devem ser distintos`);
  }
}));
