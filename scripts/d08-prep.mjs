/**
 * D08 — Preparação sintética de exportação/validação lógica (1.x -> 2.0).
 *
 * IMPORTANTE:
 * - NÃO acessa nem altera o projeto 1.x real (raphagui/nine-music-shows).
 * - NÃO contém senhas, hashes reais, tokens, sessões, chaves Pix, segredos ou PII real.
 * - Separa explicitamente: (a) backup recuperável 2.0, (b) pacote lógico versionado e (c) futuro importador 1.x.
 * - Modo dry-run estritamente não mutante: nenhuma escrita no banco 2.0.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const D08_SCHEMA_VERSION = 'd08-prep-v2';

const ROLE_MAPPING_TABLE = {
  ADMIN: { suggested: ['ADMIN_NINE'], status: 'CLEAR_EQUIVALENCE', note: 'Revisão ADMIN obrigatória antes da ativação.' },
  COMMERCIAL: { suggested: ['SELLER'], status: 'CLEAR_EQUIVALENCE', note: 'Preserva carteira própria; confirmar artistas permitidos.' },
  FINANCE: { suggested: ['FINANCE'], status: 'CLEAR_EQUIVALENCE', note: 'Confirmar escopo de equipes e artistas.' },
  PRODUCER: { suggested: ['PRODUCER'], status: 'CLEAR_EQUIVALENCE', note: 'Confirmar vínculo de artistas/equipes de Produção.' },
  ARTIST: { suggested: ['ARTIST'], status: 'CLEAR_EQUIVALENCE', note: 'Vincular ao registro de Artista correspondente.' },
  USER_MIXED: { suggested: ['SELLER', 'PRODUCER'], status: 'AMBIGUOUS', note: 'Papel legado amplo: ADMIN deve decidir escopos explícitos.' },
};

const FORBIDDEN_FIELDS = ['password', 'passwordHash', 'token', 'sessionToken', 'pixKey', 'paymentDestination', 'secret', 'apiKey'];

function normalizeName(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function sha256Json(value) {
  const canonical = JSON.stringify(value, Object.keys(value).sort());
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function scanForbiddenKeys(obj, path = '$', found = []) {
  if (!obj || typeof obj !== 'object') return found;
  if (Array.isArray(obj)) {
    obj.forEach((item, i) => scanForbiddenKeys(item, `${path}[${i}]`, found));
    return found;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_FIELDS.includes(k) && v !== null && v !== undefined && v !== '') {
      found.push(`${path}.${k}`);
    }
    if (v && typeof v === 'object') scanForbiddenKeys(v, `${path}.${k}`, found);
  }
  return found;
}

/**
 * Fixture sintética que representa um recorte hipotético vindo de exportação read-only 1.x.
 * Inclui propositalmente: homônimo, duplicidade de e-mail, conta bloqueada, papel ambíguo,
 * cliente sem carteira e Show futuro com dependências compartilhadas.
 */
export function buildSyntheticLegacyExport(fixedTimestamp = '2026-12-18T20:00:00.000Z') {
  const data = {
    users: [
      { sourceId: 'leg-u-1', name: 'Carlos Almeida (Sintético)', email: 'carlos.syn@example.invalid', legacyRole: 'COMMERCIAL', active: true, blocked: false, invitePolicy: 'SIMULATED_AFTER_ADMIN_REVIEW' },
      { sourceId: 'leg-u-2', name: 'Marina Rocha (Sintético)', email: 'marina.syn@example.invalid', legacyRole: 'USER_MIXED', active: true, blocked: false, invitePolicy: 'SIMULATED_AFTER_ADMIN_REVIEW' },
      { sourceId: 'leg-u-3', name: 'Conta Bloqueada (Sintético)', email: 'bloqueada.syn@example.invalid', legacyRole: 'COMMERCIAL', active: false, blocked: true, invitePolicy: 'DO_NOT_REACTIVATE' },
      { sourceId: 'leg-u-4', name: 'Duplicado Email (Sintético)', email: 'carlos.syn@example.invalid', legacyRole: 'FINANCE', active: true, blocked: false, invitePolicy: 'HOLD_CONFLICT' },
    ],
    teams: [
      { sourceId: 'leg-t-nine', name: 'Nine Shows (Sintético)', kind: 'INTERNAL' },
      { sourceId: 'leg-t-ext1', name: 'Equipe Parceira Sul (Sintético)', kind: 'EXTERNAL' },
    ],
    artists: [
      { sourceId: 'leg-a-1', name: 'Banda Horizonte (Sintético)', primaryTeamSourceId: 'leg-t-nine' },
      { sourceId: 'leg-a-2', name: 'Duo Maré (Sintético)', primaryTeamSourceId: 'leg-t-ext1' },
    ],
    clients: [
      { sourceId: 'leg-c-1', name: 'Produtora Alfa', city: 'São Paulo', region: 'SP', ownerUserSourceId: 'leg-u-1' },
      { sourceId: 'leg-c-2', name: 'Produtora Alfa', city: 'Campinas', region: 'SP', ownerUserSourceId: 'leg-u-1' }, // homônimo legítimo!
      { sourceId: 'leg-c-3', name: 'Festival Órfão', city: 'Curitiba', region: 'PR', ownerUserSourceId: null }, // sem carteira
    ],
    wallets: [
      { clientSourceId: 'leg-c-1', ownerUserSourceId: 'leg-u-1', teamSourceId: 'leg-t-nine', preservedAuthor: 'leg-u-1' },
      { clientSourceId: 'leg-c-2', ownerUserSourceId: 'leg-u-1', teamSourceId: 'leg-t-nine', preservedAuthor: 'leg-u-1' },
    ],
    venues: [
      { sourceId: 'leg-v-1', name: 'Casa Central (Sintético)', city: 'São Paulo', region: 'SP', sharedCatalog: true },
    ],
    links: [
      { userSourceId: 'leg-u-1', artistSourceId: 'leg-a-1', teamSourceId: 'leg-t-nine' },
      { userSourceId: 'leg-u-2', artistSourceId: 'leg-a-2', teamSourceId: 'leg-t-ext1' },
    ],
    futureShowsInventory: [
      {
        sourceId: 'leg-s-2027-01',
        agreementSourceId: 'leg-ag-2027-01',
        commercialDate: '2027-03-14',
        artistSourceId: 'leg-a-1',
        clientSourceId: 'leg-c-1',
        venueSourceId: 'leg-v-1',
        ownerUserSourceId: 'leg-u-1',
        dependencies: {
          sharedProductionProject: true,
          hasOpenReceivables: true,
          hasLinkedDocuments: 2,
          hasSiblingShowInAgreement: true,
        },
        migrationStatus: 'INVENTORY_ONLY_DECISION_PENDING',
      },
      {
        sourceId: 'leg-s-2027-02',
        agreementSourceId: 'leg-ag-2027-02',
        commercialDate: '2027-05-02',
        artistSourceId: 'leg-a-2',
        clientSourceId: 'leg-c-2',
        venueSourceId: 'leg-v-999', // vínculo ausente!
        ownerUserSourceId: 'leg-u-2',
        dependencies: {
          sharedProductionProject: false,
          hasOpenReceivables: false,
          hasLinkedDocuments: 0,
          hasSiblingShowInAgreement: false,
        },
        migrationStatus: 'INVENTORY_ONLY_DECISION_PENDING',
      },
    ],
    // V97.1 R14: recorte sintético ampliado (documentos SHA-256, sinais comerciais, ledger BigInt em centavos e contratos legados read-only)
    documentsManifest: [
      {
        sourceId: 'leg-doc-1',
        showSourceId: 'leg-s-2027-01',
        kind: 'CONTRACT_SIGNED',
        originalName: 'contrato-sintetico-2027-01.pdf',
        byteSize: 18432,
        sha256: createHash('sha256').update('synthetic-doc-payload-1', 'utf8').digest('hex'),
        storageState: 'VERIFIED_SYNTHETIC',
      },
      {
        sourceId: 'leg-doc-2',
        showSourceId: 'leg-s-2027-01',
        kind: 'SIGNAL_PROOF',
        originalName: 'sinal-sintetico-2027-01.png',
        byteSize: 9216,
        sha256: createHash('sha256').update('synthetic-doc-payload-2', 'utf8').digest('hex'),
        storageState: 'VERIFIED_SYNTHETIC',
      },
    ],
    commercialSignals: [
      {
        sourceId: 'leg-sig-1',
        agreementSourceId: 'leg-ag-2027-01',
        showSourceIds: ['leg-s-2027-01'],
        amountCents: '350000',
        paidAt: '2026-12-12',
        documentSourceId: 'leg-doc-2',
        checkStatus: 'PENDING_CONFERENCE',
      },
    ],
    financialLedgerSnapshot: [
      {
        showSourceId: 'leg-s-2027-01',
        book: 'INTERNAL',
        agreedCents: '1000000',
        receivedCents: '350000',
        costsCents: '150000',
        feeCents: '100000',
        commissionCents: '100000',
        artistShareCents: '390000',
        otherCareerSharesCents: '260000',
        reconciliationStatus: 'OPEN_PARTIAL_RECEIPT',
      },
    ],
    legacyContractsReadOnly: [
      {
        sourceId: 'leg-con-1',
        agreementSourceId: 'leg-ag-2027-01',
        templateKindLegacy: 'SHOW_COMERCIAL',
        mappedEventKind20: 'COMERCIAL',
        documentSourceId: 'leg-doc-1',
        immutableArchiveOnly: true,
      },
    ],
  };

  const payloadWithoutChecksum = {
    schemaVersion: D08_SCHEMA_VERSION,
    sourceSystem: 'nine-1x-synthetic',
    exportedAt: fixedTimestamp,
    dryRunOnly: true,
    notice: 'Pacote sintético de preparação D08. Não representa dados reais nem backup recuperável.',
    data,
  };

  const checksumSha256 = sha256Json(data);
  return {
    ...payloadWithoutChecksum,
    checksumSha256,
  };
}

/**
 * Validador não mutante (dry-run): preserva IDs de origem/autoria, detecta duplicidades,
 * homônimos (sem mesclar), vínculos ausentes, papéis ambíguos e bloqueios.
 */
export function validateD08Package(pkg) {
  assert.equal(pkg.schemaVersion, D08_SCHEMA_VERSION, 'Versão de esquema D08 inválida.');
  const expectedChecksum = sha256Json(pkg.data);
  const checksumValid = pkg.checksumSha256 === expectedChecksum;
  const forbiddenHits = scanForbiddenKeys(pkg);

  const blockers = [];
  const warnings = [];
  const homonyms = [];
  const missingLinks = [];
  const roleMappingReview = [];
  const blockedAccountsPreserved = [];

  if (!checksumValid) blockers.push('CHECKSUM_MISMATCH: checksumSha256 divergente do conteúdo lógico.');
  if (forbiddenHits.length > 0) blockers.push(`FORBIDDEN_SECRETS_FOUND: ${forbiddenHits.join(', ')}`);

  // Usuários: contagem prévia de e-mails para bloquear ambos os registros em caso de duplicidade
  const emailCounts = new Map();
  for (const u of pkg.data.users) {
    const em = String(u.email ?? '').toLowerCase().trim();
    emailCounts.set(em, (emailCounts.get(em) ?? 0) + 1);
  }
  const userIds = new Set();
  const seenEmails = new Map();
  for (const u of pkg.data.users) {
    if (userIds.has(u.sourceId)) blockers.push(`DUPLICATE_USER_ID: ${u.sourceId}`);
    userIds.add(u.sourceId);

    const em = String(u.email ?? '').toLowerCase().trim();
    const isDuplicateEmail = (emailCounts.get(em) ?? 0) > 1;
    if (seenEmails.has(em)) {
      blockers.push(`DUPLICATE_EMAIL: ${em} (${seenEmails.get(em)} e ${u.sourceId})`);
    } else {
      seenEmails.set(em, u.sourceId);
    }

    if (u.blocked || !u.active) {
      blockedAccountsPreserved.push({
        sourceId: u.sourceId,
        email: u.email,
        action: 'KEEP_INACTIVE_NO_INVITE',
      });
    }

    const mapping = ROLE_MAPPING_TABLE[u.legacyRole] ?? {
      suggested: [],
      status: 'AMBIGUOUS',
      note: 'Papel desconhecido: exige revisão manual ADMIN.',
    };
    roleMappingReview.push({
      sourceId: u.sourceId,
      legacyRole: u.legacyRole,
      suggestedRoles: mapping.suggested,
      status: u.blocked ? 'BLOCKED_ACCOUNT' : mapping.status,
      note: mapping.note,
      inviteAllowedAfterAdminApproval: !u.blocked && u.active && mapping.status !== 'AMBIGUOUS' && !isDuplicateEmail,
    });
    if (mapping.status === 'AMBIGUOUS') {
      warnings.push(`AMBIGUOUS_ROLE: ${u.sourceId} (${u.legacyRole})`);
    }
  }

  // Clientes: homônimos (mesmo nome normalizado com sourceIds distintos -> NUNCA mesclar automaticamente!)
  const clientsByNormName = new Map();
  const clientIds = new Set();
  for (const c of pkg.data.clients) {
    if (clientIds.has(c.sourceId)) blockers.push(`DUPLICATE_CLIENT_ID: ${c.sourceId}`);
    clientIds.add(c.sourceId);
    const key = normalizeName(c.name);
    const arr = clientsByNormName.get(key) ?? [];
    arr.push(c.sourceId);
    clientsByNormName.set(key, arr);
    if (!c.ownerUserSourceId) {
      missingLinks.push(`CLIENT_WITHOUT_WALLET_OWNER: ${c.sourceId} (${c.name})`);
    } else if (!userIds.has(c.ownerUserSourceId)) {
      blockers.push(`CLIENT_UNKNOWN_OWNER: ${c.sourceId} -> ${c.ownerUserSourceId}`);
    }
  }
  for (const [normName, ids] of clientsByNormName.entries()) {
    if (ids.length > 1) {
      homonyms.push({
        entity: 'CLIENT',
        normalizedName: normName,
        sourceIds: ids,
        resolution: 'DO_NOT_AUTO_MERGE_ADMIN_REVIEW',
      });
    }
  }

  // Artistas, locais e vínculos
  const artistIds = new Set(pkg.data.artists.map(a => a.sourceId));
  const venueIds = new Set(pkg.data.venues.map(v => v.sourceId));
  const teamIds = new Set(pkg.data.teams.map(t => t.sourceId));

  for (const l of pkg.data.links) {
    if (!userIds.has(l.userSourceId)) blockers.push(`LINK_UNKNOWN_USER: ${l.userSourceId}`);
    if (!artistIds.has(l.artistSourceId)) blockers.push(`LINK_UNKNOWN_ARTIST: ${l.artistSourceId}`);
    if (!teamIds.has(l.teamSourceId)) blockers.push(`LINK_UNKNOWN_TEAM: ${l.teamSourceId}`);
  }

  // Inventário de Shows futuros (não impõe migração real nem seleção automática de 2027!)
  const futureShowsReport = pkg.data.futureShowsInventory.map(s => {
    const issues = [];
    if (!artistIds.has(s.artistSourceId)) issues.push(`MISSING_ARTIST:${s.artistSourceId}`);
    if (!clientIds.has(s.clientSourceId)) issues.push(`MISSING_CLIENT:${s.clientSourceId}`);
    if (!venueIds.has(s.venueSourceId)) {
      issues.push(`MISSING_VENUE:${s.venueSourceId}`);
      missingLinks.push(`SHOW_UNKNOWN_VENUE: ${s.sourceId} -> ${s.venueSourceId}`);
    }
    if (!userIds.has(s.ownerUserSourceId)) issues.push(`MISSING_OWNER:${s.ownerUserSourceId}`);

    const unitComplexity = s.dependencies.hasSiblingShowInAgreement || s.dependencies.sharedProductionProject
      ? 'AGREEMENT_AND_SHARED_DEPENDENCIES'
      : 'ISOLATED_CANDIDATE';
    return {
      sourceId: s.sourceId,
      agreementSourceId: s.agreementSourceId,
      commercialDate: s.commercialDate,
      unitComplexity,
      hasOpenReceivables: s.dependencies.hasOpenReceivables,
      hasLinkedDocuments: s.dependencies.hasLinkedDocuments,
      issues,
      policyStatus: 'PENDING_MANAGEMENT_CUTOFF_DECISION',
    };
  });

  // V97.1 R14: validação dry-run de documentos (SHA-256), sinais, conciliação BigInt em centavos e contratos read-only
  const futureShowIds = new Set(pkg.data.futureShowsInventory.map(s => s.sourceId));
  const agreementIds = new Set(pkg.data.futureShowsInventory.map(s => s.agreementSourceId));
  const documentIds = new Set();
  let documentsVerified = 0;
  for (const doc of pkg.data.documentsManifest ?? []) {
    documentIds.add(doc.sourceId);
    if (!/^[a-f0-9]{64}$/i.test(String(doc.sha256 ?? ''))) {
      blockers.push(`DOCUMENT_INVALID_SHA256: ${doc.sourceId}`);
    } else if (Number(doc.byteSize) <= 0) {
      blockers.push(`DOCUMENT_EMPTY_BYTES: ${doc.sourceId}`);
    } else {
      documentsVerified++;
    }
    if (doc.showSourceId && !futureShowIds.has(doc.showSourceId)) {
      missingLinks.push(`DOCUMENT_UNKNOWN_SHOW: ${doc.sourceId} -> ${doc.showSourceId}`);
    }
  }

  let signalsValidated = 0;
  for (const sig of pkg.data.commercialSignals ?? []) {
    const amt = BigInt(sig.amountCents ?? '0');
    if (amt <= 0n) blockers.push(`SIGNAL_NON_POSITIVE: ${sig.sourceId}`);
    if (!agreementIds.has(sig.agreementSourceId)) {
      missingLinks.push(`SIGNAL_UNKNOWN_AGREEMENT: ${sig.sourceId} -> ${sig.agreementSourceId}`);
    }
    if (sig.documentSourceId && !documentIds.has(sig.documentSourceId)) {
      missingLinks.push(`SIGNAL_UNKNOWN_DOCUMENT: ${sig.sourceId} -> ${sig.documentSourceId}`);
    }
    signalsValidated++;
  }

  let ledgerReconciled = 0;
  for (const row of pkg.data.financialLedgerSnapshot ?? []) {
    const agreed = BigInt(row.agreedCents ?? '0');
    const costs = BigInt(row.costsCents ?? '0');
    const fee = BigInt(row.feeCents ?? '0');
    const comm = BigInt(row.commissionCents ?? '0');
    const artistShare = BigInt(row.artistShareCents ?? '0');
    const otherShares = BigInt(row.otherCareerSharesCents ?? '0');
    const netExpected = agreed - costs - fee - comm;
    const careerSum = artistShare + otherShares;
    if (netExpected !== careerSum) {
      blockers.push(`LEDGER_RECONCILIATION_DIFF: ${row.showSourceId} (net=${netExpected} != career=${careerSum})`);
    } else {
      ledgerReconciled++;
    }
  }

  const legacyContractsReadOnlyCount = (pkg.data.legacyContractsReadOnly ?? []).length;

  return {
    schemaVersion: pkg.schemaVersion,
    checksumSha256: pkg.checksumSha256,
    checksumValid,
    dryRunNonMutating: true,
    dbWritesPerformed: 0,
    counts: {
      users: pkg.data.users.length,
      teams: pkg.data.teams.length,
      artists: pkg.data.artists.length,
      clients: pkg.data.clients.length,
      wallets: pkg.data.wallets.length,
      venues: pkg.data.venues.length,
      links: pkg.data.links.length,
      futureShows: pkg.data.futureShowsInventory.length,
      documentsVerified,
      signalsValidated,
      ledgerReconciled,
      legacyContractsReadOnly: legacyContractsReadOnlyCount,
    },
    forbiddenHits,
    blockers,
    warnings,
    homonyms,
    missingLinks,
    blockedAccountsPreserved,
    roleMappingReview,
    futureShowsReport,
    pendingContractDecisions: [
      'Política de corte (piloto gradual vs corte único) e seleção eventual de Shows 2027 com gestão.',
      'Compatibilidade segura de hash de senha vs convite/redefinição segura pós-aprovação ADMIN.',
      'Reconciliação de obrigações históricas, acervo read-only e domínio shows.ninemusic.com.br.',
      'Autorização específica para exportador somente leitura na 1.x (nenhum acesso real realizado).',
      'Mapeamento de integrações externas (R2/Google Agenda/SMTP) fora do pacote lógico.',
    ],
    readyForAutomatedActivation: false,
  };
}

// CLI execution
if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'))) {
  const outDir = resolve(process.env.E7_D08_OUT_DIR ?? '.d08-prep-output');
  mkdirSync(outDir, { recursive: true });
  const pkg = buildSyntheticLegacyExport();
  const report1 = validateD08Package(pkg);
  const report2 = validateD08Package(pkg);
  assert.deepEqual(report1, report2, 'Validação D08 deve ser estritamente idempotente.');
  assert.equal(report1.checksumValid, true);
  assert.equal(report1.forbiddenHits.length, 0);
  assert.equal(report1.dbWritesPerformed, 0);
  assert.equal(report1.readyForAutomatedActivation, false);
  assert(report1.blockers.some(b => b.startsWith('DUPLICATE_EMAIL')), 'Deve detectar e-mail duplicado.');
  assert(report1.homonyms.length === 1, 'Deve sinalizar homônimo sem mesclar.');
  assert(report1.missingLinks.length >= 2, 'Deve sinalizar cliente órfão e local ausente.');
  assert(report1.blockedAccountsPreserved.length === 1, 'Deve manter conta bloqueada inativa.');
  assert.equal(report1.counts.documentsVerified, 2, 'Deve validar manifest SHA-256 de documentos sintéticos.');
  assert.equal(report1.counts.signalsValidated, 1, 'Deve validar sinais comerciais sintéticos.');
  assert.equal(report1.counts.ledgerReconciled, 1, 'Deve reconciliar ledger BigInt em centavos sem erro de arredondamento.');
  assert.equal(report1.counts.legacyContractsReadOnly, 1, 'Deve mapear acervo read-only de contratos legados.');

  const pkgPath = resolve(outDir, 'd08-synthetic-export.json');
  const repPath = resolve(outDir, 'd08-dryrun-report.json');
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  writeFileSync(repPath, JSON.stringify(report1, null, 2) + '\n', 'utf8');
  console.log('D08 DRY-RUN OK (idempotente, 0 escritas DB, sem segredos)');
  console.log(JSON.stringify({
    checksumSha256: report1.checksumSha256,
    counts: report1.counts,
    blockers: report1.blockers.length,
    warnings: report1.warnings.length,
    homonyms: report1.homonyms.length,
    missingLinks: report1.missingLinks.length,
    blockedAccountsPreserved: report1.blockedAccountsPreserved.length,
    pkgPath,
    repPath,
  }, null, 2));
}
