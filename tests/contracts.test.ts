import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import {
  buildContractDocumentSections,
  CONTRACT_CLAUSE_LIBRARY,
  CONTRACT_TOPICS,
  DEFAULT_CONTRACT_TEMPLATES,
  enrichClausesWithShowConditions,
  hasDuplicateClause,
  makeClause,
  sortClauses,
  suggestEventKind,
  validateClauses,
  type CommercialContractSnapshot,
  contractReviewItems,
} from '../src/domain/contracts';
import { buildContractPdf } from '../src/server/contract-pdf';

test('Contratos R4 · 6 modelos contextuais distintos, 10 assuntos semânticos e biblioteca de 22 cláusulas', () => {
  assert.equal(DEFAULT_CONTRACT_TEMPLATES.length, 6);
  assert.equal(CONTRACT_TOPICS.length, 10);
  assert.equal(CONTRACT_CLAUSE_LIBRARY.length, 22);

  const bodiesByKind = DEFAULT_CONTRACT_TEMPLATES.map(t => t.clauses.map(c => c.title).join('|'));
  assert.equal(new Set(bodiesByKind).size, 6);
  for (const tpl of DEFAULT_CONTRACT_TEMPLATES) {
    assert.equal(validateClauses(tpl.clauses), null, `Modelo inválido: ${tpl.name}`);
  }
});

test('Contratos R4 · ordenação semântica, anexo A (Rider) separado e prevenção de duplicidade', () => {
  const mixed = [
    makeClause('RIDER', 'Rider técnico', 'Palco mínimo 8x6m'),
    makeClause('FINAL', 'Foro', 'Solução consensual'),
    makeClause('OBJECT', 'Objeto', 'Apresentação artística'),
    makeClause('TECH', 'Passagem de som', 'Horário alinhado'),
  ];
  const sorted = sortClauses(mixed);
  assert.deepEqual(sorted.map(c => c.group), ['OBJECT', 'TECH', 'FINAL', 'RIDER']);
  assert.equal(hasDuplicateClause(sorted, 'OBJETO'), true);
  assert.equal(hasDuplicateClause(sorted, 'Nova cláusula'), false);

  const built = buildContractDocumentSections(sorted);
  assert.equal(built.sections.every(s => s.key !== 'RIDER'), true);
  assert.equal(built.sections.find(s => s.key === 'TECH')?.referencesRiderAnnex, true);
  assert.ok(built.annex);
  assert.equal(built.annex.clauses[0].number, 'A.1');
});

test('Contratos R4 · sugestão contextual e enriquecimento com condições do Show', () => {
  assert.equal(suggestEventKind([{ title: 'Festival Pedra Clara' }]), 'FESTIVAL');
  assert.equal(suggestEventKind([{ title: 'Formatura Medicina' }]), 'FORMATURA');
  assert.equal(suggestEventKind([{ title: 'Casamento Ana e João' }]), 'CASAMENTO');
  assert.equal(suggestEventKind([{ title: 'Convenção Corporativa' }]), 'CORPORATIVO');
  assert.equal(suggestEventKind([{ title: 'Festa de 15 anos' }]), 'PRIVADO');
  assert.equal(suggestEventKind([{ title: 'Noite na Casa Verde' }]), 'COMERCIAL');

  const enriched = enrichClausesWithShowConditions(DEFAULT_CONTRACT_TEMPLATES[0].clauses, [
    {
      id: 's1',
      artistName: 'Sol da Serra',
      title: 'Show teste',
      commercialDate: '2026-12-20',
      clockTime: '21:00',
      overnight: false,
      effectiveDate: '2026-12-20',
      durationMinutes: 90,
      venueLabel: 'Teatro Vale Verde',
      valueCents: '1000000',
      riderTitle: 'Rider padrão',
      riderText: 'PA estéreo e mesa 32 canais',
      exclusivitySummary: 'Raio 50km',
      soundcheckSummary: '17:00',
      rehearsalSummary: null,
    },
  ]);
  assert.equal(enriched.some(c => c.group === 'RIDER'), true);
  assert.equal(enriched.some(c => c.title === 'Exclusividade'), true);
  assert.equal(enriched.some(c => c.title === 'Passagem de som'), true);
});

test('Contratos R4 · buildContractPdf gera PDF 1.4 determinístico, válido, com WinAnsi pt-BR e Anexo A', () => {
  const snapshot: CommercialContractSnapshot = {
    companyName: 'Nine Shows',
    dealId: 'e7100000-0000-4000-8000-000000000081',
    priceMode: 'PACKAGE',
    totalCents: '1000000',
    terms: 'Condições comerciais de ensaio.',
    client: {
      id: 'e7100000-0000-4000-8000-000000000051',
      name: 'Festival Pedra Clara',
      documentType: 'CNPJ',
      documentNumber: '00.000.000/0001-00',
      email: 'festival@cliente.example',
      phone: '+55 00 9000-0101',
      address: 'Ouro Sereno / MG',
    },
    shows: [
      {
        id: 'e7100000-0000-4000-8000-000000000091',
        artistName: 'Sol da Serra',
        title: 'Noite de Pedra Clara',
        commercialDate: '2026-12-20',
        clockTime: '21:00',
        overnight: false,
        effectiveDate: '2026-12-20',
        durationMinutes: 90,
        venueLabel: 'Teatro Vale Verde — Costa Clara/BA',
        valueCents: '1000000',
        riderTitle: 'Rider técnico padrão',
        riderText: 'Palco mínimo 8x6m, sistema de PA estéreo.',
        exclusivitySummary: null,
        soundcheckSummary: null,
        rehearsalSummary: null,
      },
    ],
    installments: [
      { position: 1, amountCents: '300000', percentUnits: '300000', dueDate: '2026-12-10' },
      { position: 2, amountCents: '700000', percentUnits: '700000', dueDate: '2026-12-19' },
    ],
  };

  assert.deepEqual(contractReviewItems(snapshot), []);
  const partial = contractReviewItems({ ...snapshot, client: { ...snapshot.client, documentType: null } },
    { partialAddress: true, missingDocumentCountry: true });
  assert.match(partial.join(' '), /Tipo do documento.*País de emissão.*Endereço parcial/);
  const missing = contractReviewItems({
    ...snapshot, totalCents: null, installments: [], terms: null,
    client: { ...snapshot.client, documentNumber: null, address: null },
    shows: snapshot.shows.map(show => ({ ...show, clockTime: null })),
  });
  assert.equal(missing.length, 5);
  assert.match(missing.join(' '), /Documento.*Endereço.*Valor.*pagamento.*horário/);
  const clauses = enrichClausesWithShowConditions(DEFAULT_CONTRACT_TEMPLATES[0].clauses, snapshot.shows);
  const meta = {
    versionNumber: 1,
    templateName: 'Show comercial',
    templateVersionNumber: 1,
    issuedAtIso: '2026-12-18T12:00:00.000Z',
  };

  const pdf1 = buildContractPdf(snapshot, clauses, meta);
  const pdf2 = buildContractPdf(snapshot, clauses, meta);

  assert.equal(pdf1.subarray(0, 8).toString('ascii'), '%PDF-1.4');
  assert.match(pdf1.toString('latin1'), /%%EOF\s*$/);
  assert.match(pdf1.toString('latin1'), /MINUTA SINT/);
  assert.match(pdf1.toString('latin1'), /ANEXO A/);
  assert.match(pdf1.toString('latin1'), /CONTRATADA/);
  assert.match(pdf1.toString('latin1'), /Festival Pedra Clara/);
  // Determinismo bit-a-bit
  const h1 = createHash('sha256').update(pdf1).digest('hex');
  const h2 = createHash('sha256').update(pdf2).digest('hex');
  assert.equal(h1, h2);
  assert.ok(pdf1.byteLength > 2500);
  // Sem rider de camarim cadastrado, nunca inventa Anexo B
  assert.doesNotMatch(pdf1.toString('latin1'), /ANEXO B/);
});

test('H94-02 · riders independentes: somente técnico, somente camarim ou ambos (Anexo A e Anexo B)', () => {
  const baseShow = {
    id: 'e7100000-0000-4000-8000-000000000099',
    artistName: 'Sol da Serra',
    title: 'Show Dual Rider',
    commercialDate: '2026-12-22',
    clockTime: '22:00',
    overnight: false,
    effectiveDate: '2026-12-22',
    durationMinutes: 90,
    venueLabel: 'Teatro Vale Verde',
    valueCents: '1000000',
    exclusivitySummary: null,
    soundcheckSummary: null,
    rehearsalSummary: null,
  };
  const baseSnapshot: CommercialContractSnapshot = {
    companyName: 'Nine Shows',
    dealId: 'e7100000-0000-4000-8000-000000000081',
    priceMode: 'PACKAGE',
    totalCents: '1000000',
    terms: null,
    client: {
      id: 'c1',
      name: 'Festival Pedra Clara',
      documentType: 'CNPJ',
      documentNumber: '00.000.000/0001-00',
      email: 'festival@cliente.example',
      phone: null,
      address: 'Ouro Sereno / MG',
    },
    shows: [],
    installments: [],
  };
  const meta = { versionNumber: 1, templateName: 'Show comercial', templateVersionNumber: 1, issuedAtIso: '2026-12-18T12:00:00.000Z' };

  // 1) Somente camarim -> emite apenas Anexo B (sem Anexo A)
  const onlyHospShows = [{ ...baseShow, riderTitle: null, riderText: null, hospitalityRiderTitle: 'Camarim 2027', hospitalityRiderText: 'Água mineral, frutas e toalhas.' }];
  const onlyHospClauses = enrichClausesWithShowConditions(DEFAULT_CONTRACT_TEMPLATES[0].clauses, onlyHospShows);
  const onlyHospBuilt = buildContractDocumentSections(onlyHospClauses);
  assert.equal(onlyHospBuilt.annex, null);
  assert.ok(onlyHospBuilt.hospitalityAnnex);
  assert.equal(onlyHospBuilt.hospitalityAnnex.clauses[0].number, 'B.1');
  const onlyHospPdf = buildContractPdf({ ...baseSnapshot, shows: onlyHospShows }, onlyHospClauses, meta).toString('latin1');
  assert.doesNotMatch(onlyHospPdf, /ANEXO A/);
  assert.match(onlyHospPdf, /ANEXO B/);

  // 2) Ambos os riders -> emite Anexo A e Anexo B independentes
  const bothShows = [{ ...baseShow, riderTitle: 'Técnico 2027', riderText: 'Mesa 32 canais', hospitalityRiderTitle: 'Camarim 2027', hospitalityRiderText: 'Água e frutas' }];
  const bothClauses = enrichClausesWithShowConditions(DEFAULT_CONTRACT_TEMPLATES[0].clauses, bothShows);
  const bothBuilt = buildContractDocumentSections(bothClauses);
  assert.ok(bothBuilt.annex);
  assert.ok(bothBuilt.hospitalityAnnex);
  const bothPdf = buildContractPdf({ ...baseSnapshot, shows: bothShows }, bothClauses, meta).toString('latin1');
  assert.match(bothPdf, /ANEXO A/);
  assert.match(bothPdf, /ANEXO B/);
});
