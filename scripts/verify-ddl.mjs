import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import mariadb from 'mariadb';
import internals from '@prisma/internals';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

const expected = [
  '202612170001_initial',
  '202612170002_person_reference',
  '202612170003_access_revision',
  '202612170004_e7_1_commercial_agenda',
  '202612180005_e7_2_production_contracts',
  '202612180006_e7_2_bfix_document_owner_team',
  '202612180007_e7_3_financeiro',
  '202612180008_e7_3_cfix',
  '202612180009_e7_5_notifications',
  '202612180010_artist_responsibility_defaults',
  '202612190011_artist_management',
  '202612190012_command_intent',
  '202612210013_dual_riders_camarim',
  '202612210014_v97_1_pre_e8_foundations',
  '202612220015_v98_pre_pilot_hardening',
];
const db = await mariadb.createConnection({ ...dbConfig(), multipleStatements: true });
try {
  console.log('Alvo sintético confirmado:', await assertSynthetic(db));
  const [lock] = await db.query("SELECT GET_LOCK('nine-e7-ddl', 10) AS acquired");
  assert.equal(lock.acquired, 1);
  const schemas = await db.query('SHOW TABLES');
  const tables = schemas.map(table => Object.values(table)[0]);
  assert(!tables.includes('_prisma_migrations'), 'Use uma instância vazia para o ensaio SQL quando o histórico nativo existir.');
  const newDatabase = tables.length === 0;
  assert(newDatabase || tables.includes('_e7_ddl_probe'), 'Esta base já contém dados sem marca do ensaio.');
  if (newDatabase) {
    await db.query('CREATE TABLE _e7_ddl_probe (name VARCHAR(100) PRIMARY KEY, checksum CHAR(64) NOT NULL, finished BOOLEAN NOT NULL DEFAULT FALSE)');
  }
  for (const [index, name] of expected.entries()) {
    const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const [applied] = await db.query('SELECT checksum, finished FROM _e7_ddl_probe WHERE name = ?', [name]);
    if (applied) {
      assert.equal(applied.checksum, checksum);
      assert.equal(applied.finished, 1, 'DDL anterior incompleto. Use nova instância descartável.');
      console.log('JÁ APLICADA (ensaio SQL)', name, checksum);
      continue;
    }
    await db.query('INSERT INTO _e7_ddl_probe (name, checksum) VALUES (?, ?)', [name, checksum]);
    if (name === '202612180010_artist_responsibility_defaults') {
      assert.match(await assertSynthetic(db), /^12\.3\.4-MariaDB/);
      await db.query("INSERT INTO Artist (id,name,minimumFeeCents,defaultRiderTitle) VALUES ('e7000000-0000-4000-8000-000000000030','Artista pré-0010',123456,'Rider anterior')");
    }
    if (name === '202612190011_artist_management') {
      assert.match(await assertSynthetic(db), /^12\.3\.4-MariaDB/);
      // Organização de prova fora da operação sintética navegável.
      await db.query("INSERT INTO Organization (id,name,participates) VALUES ('e7000000-0000-4000-8000-000000000040','Prova 0011',0)");
      for (const suffix of [41, 42]) {
        const id = 'e7000000-0000-4000-8000-0000000000' + suffix;
        await db.query("INSERT INTO Team (id,name,organizationId) VALUES (?,?,'e7000000-0000-4000-8000-000000000040')", [id, 'Equipe ' + suffix]);
        await db.query('INSERT INTO Artist (id,name) VALUES (?,?)', [id, 'Sentinela ' + suffix]);
        await db.query('INSERT INTO TeamArtist (teamId,artistId) VALUES (?,?)', [id, id]);
      }
      await db.query("INSERT INTO TeamArtist (teamId,artistId) VALUES ('e7000000-0000-4000-8000-000000000041','e7000000-0000-4000-8000-000000000042')");
    }
    await db.query(sql);
    if (index === 0) {
      await db.query("INSERT INTO Person (id,name,inEnvironment) VALUES ('e7000000-0000-4000-8000-000000000001','Pessoa de prova A',1)");
    }
    await db.query('UPDATE _e7_ddl_probe SET finished = TRUE WHERE name = ?', [name]);
    console.log('APLICADA (ensaio SQL)', name, checksum);
  }
  const management = await db.query("SELECT id, managementTeamId FROM Artist WHERE id IN ('e7000000-0000-4000-8000-000000000041','e7000000-0000-4000-8000-000000000042') ORDER BY id");
  if (management.length || newDatabase) {
    assert.equal(management.length, 2);
    assert.equal(management[0].managementTeamId, management[0].id);
    assert.equal(management[1].managementTeamId, null);
    console.log('0011: gestão única preservada e vínculo duplo sem atribuição automática.');
  }
  const [prior] = await db.query("SELECT * FROM Artist WHERE id = 'e7000000-0000-4000-8000-000000000030'");
  if (prior) {
    assert.equal(prior.name, 'Artista pré-0010');
    assert.equal(Number(prior.minimumFeeCents), 123456);
    assert.equal(prior.defaultRiderTitle, 'Rider anterior');
    assert.equal(prior.defaultHospitalityRiderTitle, null);
    assert.equal(prior.defaultHospitalityRiderText, null);
    assert.equal(prior.defaultHospitalityRiderRevision, 0);
    assert.equal(prior.defaultResponsibilityRevision, 0);
    assert.equal(prior.defaultProductionMode, 'UNASSIGNED');
    assert.equal(prior.defaultFinanceMode, 'UNASSIGNED');
    for (const column of ['defaultProductionTeamId', 'defaultProducerPersonId', 'defaultFinanceTeamId', 'managementTeamId']) {
      assert.equal(prior[column], null);
      await assert.rejects(db.query(`UPDATE Artist SET ${column} = ? WHERE id = ?`, ['e7000000-0000-4000-8000-000000000099', prior.id]), { errno: 1452 });
    }
    console.log('0010: artista pré-existente preservado, padrões neutros e três FKs verificadas.');
  } else {
    assert(!newDatabase);
    console.log('Ensaio anterior sem artista sentinela pré-0010.');
  }
  const [person] = await db.query("SELECT name, reference FROM Person WHERE id='e7000000-0000-4000-8000-000000000001'");
  assert.deepEqual(person, { name: 'Pessoa de prova A', reference: null });
  const { datamodel } = await internals.getDMMF({ datamodel: readFileSync('prisma/schema.prisma', 'utf8') });
  const columns = await db.query(
    'SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()',
  );
  const foreignKeys = await db.query(
    'SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName, REFERENCED_TABLE_NAME AS targetTable, REFERENCED_COLUMN_NAME AS targetColumn FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL',
  );
  const norm = value => String(value).toLowerCase();
  assert.deepEqual([...new Set(columns.map(row => norm(row.tableName)))].filter(name => name !== '_e7_ddl_probe').sort(),
    datamodel.models.map(model => norm(model.name)).sort());
  for (const model of datamodel.models) {
    const modelColumns = columns.filter(row => norm(row.tableName) === norm(model.name)).map(row => row.columnName).sort();
    assert.deepEqual(modelColumns, model.fields.filter(field => field.kind !== 'object').map(field => field.name).sort(), model.name);
    for (const relation of model.fields.filter(field => field.relationFromFields?.length)) {
      relation.relationFromFields.forEach((field, index) => assert(foreignKeys.some(key => norm(key.tableName) === norm(model.name) &&
        key.columnName === field && norm(key.targetTable) === norm(relation.type) && key.targetColumn === relation.relationToFields[index]),
      model.name + '.' + relation.name));
    }
  }
  const [mapping] = await db.query('SHOW CREATE TABLE LegacyIdentity');
  assert.match(mapping['Create Table'], /LegacyIdentity_entity_target_check/);
  await assert.rejects(db.query(
    "INSERT INTO LegacyIdentity (namespace, entity, externalId, personId, sourceRevision) VALUES ('prova', 'VENUE', 'invalido', 'e7000000-0000-4000-8000-000000000001', 'ensaio')",
  ), { errno: 4025 });
  const [evidenceTable] = await db.query('SHOW CREATE TABLE CommercialEvidence');
  assert.match(evidenceTable['Create Table'], /CommercialEvidence_type_check/);
  const [showTable] = await db.query('SHOW CREATE TABLE `Show`');
  assert.match(showTable['Create Table'], /Show_schedule_check/);
  const [instTable] = await db.query('SHOW CREATE TABLE DealInstallment');
  assert.match(instTable['Create Table'], /DealInstallment_nonnegative_check/);
  if (newDatabase) {
    await db.query("INSERT INTO Organization (id,name,participates) VALUES ('e7000000-0000-4000-8000-000000000009','Org prova',1)");
    await db.query("INSERT INTO Team (id,name,organizationId) VALUES ('e7000000-0000-4000-8000-000000000010','Equipe prova','e7000000-0000-4000-8000-000000000009')");
    await db.query("INSERT INTO Account (id,personId,email,passwordHash,active) VALUES ('e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001','prova@nine.invalid','hash',1)");
    await db.query("INSERT INTO Artist (id,name) VALUES ('e7000000-0000-4000-8000-000000000011','Artista prova')");
    await db.query("INSERT INTO Client (id,teamId,name) VALUES ('e7000000-0000-4000-8000-000000000012','e7000000-0000-4000-8000-000000000010','Cliente prova')");
    await db.query("INSERT INTO Deal (id,teamId,ownerPersonId,createdByPersonId,clientId,updatedAt) VALUES ('e7000000-0000-4000-8000-000000000013','e7000000-0000-4000-8000-000000000010','e7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000012',NOW(3))");
    await assert.rejects(db.query(
      "INSERT INTO `Show` (id,dealId,artistId,artistTeamId,title,commercialDate,clockTime,overnight,effectiveDate,updatedAt) VALUES ('e7000000-0000-4000-8000-000000000014','e7000000-0000-4000-8000-000000000013','e7000000-0000-4000-8000-000000000011','e7000000-0000-4000-8000-000000000010','Invalido D+1','2027-01-10',NULL,1,'2027-01-11',NOW(3))",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO `Show` (id,dealId,artistId,artistTeamId,title,commercialDate,clockTime,overnight,effectiveDate,updatedAt) VALUES ('e7000000-0000-4000-8000-000000000015','e7000000-0000-4000-8000-000000000013','e7000000-0000-4000-8000-000000000011','e7000000-0000-4000-8000-000000000010','Invalido data','2027-01-10','01:00',1,'2027-01-10',NOW(3))",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO CommercialEvidence (id,dealId,requestId,type,amountCents,clientIdAtRecord,clientNameAtRecord,recordedByAccountId,recordedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000016','e7000000-0000-4000-8000-000000000013','req-sinal-0','SIGNAL',0,'e7000000-0000-4000-8000-000000000012','Cliente prova','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO CommercialEvidence (id,dealId,requestId,type,signedDeclared,documentId,clientIdAtRecord,clientNameAtRecord,recordedByAccountId,recordedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000017','e7000000-0000-4000-8000-000000000013','req-contrato-0','CONTRACT',0,NULL,'e7000000-0000-4000-8000-000000000012','Cliente prova','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO DealInstallment (id,dealId,position,amountCents,percentUnits) VALUES ('e7000000-0000-4000-8000-000000000018','e7000000-0000-4000-8000-000000000013',1,-100,NULL)",
    ), { errno: 4025 });
    // E7.2 CHECK constraints (errno 4025)
    const [prodEntryTable] = await db.query('SHOW CREATE TABLE ProductionEntry');
    assert.match(prodEntryTable['Create Table'], /ProductionEntry_amount_check/);
    const [prodPayTable] = await db.query('SHOW CREATE TABLE ProductionPayment');
    assert.match(prodPayTable['Create Table'], /ProductionPayment_positive_check/);
    const [prodResTable] = await db.query('SHOW CREATE TABLE ProductionResource');
    assert.match(prodResTable['Create Table'], /ProductionResource_positive_check/);
    const [privDocTable] = await db.query('SHOW CREATE TABLE PrivateDocument');
    assert.match(privDocTable['Create Table'], /PrivateDocument_production_proof_check/);
    assert.match(privDocTable['Create Table'], /PrivateDocument_ownerTeamId_fkey/);
    await db.query(
      "INSERT INTO `Show` (id,dealId,artistId,artistTeamId,title,commercialDate,clockTime,overnight,effectiveDate,updatedAt) VALUES ('e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000013','e7000000-0000-4000-8000-000000000011','e7000000-0000-4000-8000-000000000010','Show prova E7.2','2027-02-10','21:00',0,'2027-02-10',NOW(3))",
    );
    await assert.rejects(db.query(
      "INSERT INTO PrivateDocument (id,dealId,showId,kind,originalName,mimeType,byteSize,sha256,storageKey,uploadedByAccountId,uploadedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000020','e7000000-0000-4000-8000-000000000013',NULL,'PRODUCTION_PROOF','nota.pdf','application/pdf',10,REPEAT('a',64),'aa/e7000000-0000-4000-8000-000000000020.pdf','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO ProductionEntry (id,showId,ownerTeamId,kind,description,amountCents,originArea,createdByAccountId,createdByPersonId,updatedAt) VALUES ('e7000000-0000-4000-8000-000000000021','e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000010','EXPENSE','Negativo',-1,'PRODUCTION','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001',NOW(3))",
    ), { errno: 4025 });
    await db.query(
      "INSERT INTO ProductionEntry (id,showId,ownerTeamId,kind,description,amountCents,originArea,createdByAccountId,createdByPersonId,updatedAt) VALUES ('e7000000-0000-4000-8000-000000000022','e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000010','EXPENSE','Valido',1000,'PRODUCTION','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001',NOW(3))",
    );
    await assert.rejects(db.query(
      "INSERT INTO ProductionPayment (id,entryId,amountCents,paidAt,recipientName,recordedByAccountId,recordedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000023','e7000000-0000-4000-8000-000000000022',0,'2027-02-10','Pessoa', 'e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO ProductionResource (id,showId,teamId,amountCents,providedAt,recordedByAccountId,recordedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000024','e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000010',0,'2027-02-10','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    // E7.3 CHECK constraints (errno 4025)
    assert.match(privDocTable['Create Table'], /PrivateDocument_artist_statement_check/);
    const [recTable] = await db.query('SHOW CREATE TABLE DealReceipt');
    assert.match(recTable['Create Table'], /DealReceipt_positive_check/);
    const [trfTable] = await db.query('SHOW CREATE TABLE DealTeamTransfer');
    assert.match(trfTable['Create Table'], /DealTeamTransfer_valid_check/);
    const [obPayTable] = await db.query('SHOW CREATE TABLE ShowObligationPayment');
    assert.match(obPayTable['Create Table'], /ShowObligationPayment_positive_check/);
    const [closureTable] = await db.query('SHOW CREATE TABLE ShowFinancialClosure');
    assert.match(closureTable['Create Table'], /ShowFinancialClosure_version_check/);
    await assert.rejects(db.query(
      "INSERT INTO PrivateDocument (id,dealId,showId,kind,originalName,mimeType,byteSize,sha256,storageKey,uploadedByAccountId,uploadedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000025','e7000000-0000-4000-8000-000000000013',NULL,'ARTIST_STATEMENT_PDF','demo.pdf','application/pdf',10,REPEAT('e',64),'ee/e7000000-0000-4000-8000-000000000025.pdf','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO DealReceipt (id,dealId,amountCents,receivedAt,recordedByAccountId,recordedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000026','e7000000-0000-4000-8000-000000000013',0,'2027-02-10','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO DealTeamTransfer (id,dealId,fromTeamId,toTeamId,amountCents,transferredAt,recordedByAccountId,recordedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000027','e7000000-0000-4000-8000-000000000013','e7000000-0000-4000-8000-000000000010','e7000000-0000-4000-8000-000000000010',5000,'2027-02-10','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO ShowObligationPayment (id,showId,teamId,obligationKind,obligationKey,amountCents,paidAt,recipientName,recordedByAccountId,recordedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000028','e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000010','FEE','FEE:nine',0,'2027-02-10','Nine','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO ShowFinancialClosure (id,showId,teamId,version,grossCents,baseFeeCents,costCents,feeCents,commissionCents,resultCents,receivedCents,externalPaidCents,snapshot,closedByAccountId,closedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000029','e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000010',0,1000,1000,0,0,0,1000,1000,0,'{}','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    // E7.3 C-fix CHECK constraints (errno 4025)
    assert.match(obPayTable['Create Table'], /ShowObligationPayment_coverage_check/);
    const [termsTable] = await db.query('SHOW CREATE TABLE ShowEconomicTerms');
    assert.match(termsTable['Create Table'], /ShowEconomicTerms_canceled_check/);
    await assert.rejects(db.query(
      "INSERT INTO ShowObligationPayment (id,showId,teamId,obligationKind,obligationKey,amountCents,coverageKind,coverageCents,paidAt,recipientName,recordedByAccountId,recordedByPersonId) VALUES ('e7000000-0000-4000-8000-000000000030','e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000010','FEE','FEE:nine',500,'COMPANY_ABSORPTION',600,'2027-02-10','Nine','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO ShowEconomicTerms (id,showId,teamId,version,scope,canceledTermsConfirmed,canceledFeeCents,createdByAccountId,createdByPersonId) VALUES ('e7000000-0000-4000-8000-000000000031','e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000010',1,'INTERNAL',1,-1,'e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001')",
    ), { errno: 4025 });
    // V97.1 (0014) CHECK constraints (errno 4025)
    await assert.rejects(db.query(
      "INSERT INTO AccountToken (id,accountId,purpose,tokenHash,expiresAt) VALUES ('e7000000-0000-4000-8000-000000000050','e7000000-0000-4000-8000-000000000008','ADMIN_PROMOTE',REPEAT('b',64),NOW(3))",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO ClientAccessRequest (id,teamId,clientId,requesterPersonId,requesterAccountId,status) VALUES ('e7000000-0000-4000-8000-000000000051','e7000000-0000-4000-8000-000000000010','e7000000-0000-4000-8000-000000000012','e7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000008','AUTO_APPROVED')",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO FeedbackReport (id,authorAccountId,authorPersonId,category,title,description,status,updatedAt) VALUES ('e7000000-0000-4000-8000-000000000052','e7000000-0000-4000-8000-000000000008','e7000000-0000-4000-8000-000000000001','INVALID','Titulo','Desc','OPEN',NOW(3))",
    ), { errno: 4025 });
    await assert.rejects(db.query(
      "INSERT INTO CalendarSyncItem (id,dedupKey,sourceType,sourceId,artistId,operation,status,summary,payload,attempts,updatedAt) VALUES ('e7000000-0000-4000-8000-000000000053','dedup-1','SHOW','e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000011','UPSERT','LIVE_GOOGLE','Resumo','{}',0,NOW(3))",
    ), { errno: 4025 });
    // V98 (0015) CHECK constraints ampliados: aceita INVALIDATED e SUPERSEDED
    await db.query(
      "INSERT INTO ClientAccessRequest (id,teamId,clientId,requesterPersonId,requesterAccountId,status) VALUES ('e7000000-0000-4000-8000-000000000054','e7000000-0000-4000-8000-000000000010','e7000000-0000-4000-8000-000000000012','e7000000-0000-4000-8000-000000000001','e7000000-0000-4000-8000-000000000008','INVALIDATED')",
    );
    await db.query(
      "INSERT INTO CalendarSyncItem (id,dedupKey,sourceType,sourceId,artistId,operation,status,summary,payload,attempts,sourceRevision,supersededAt,updatedAt) VALUES ('e7000000-0000-4000-8000-000000000055','dedup-v98-ok','SHOW','e7000000-0000-4000-8000-000000000019','e7000000-0000-4000-8000-000000000011','UPSERT','SUPERSEDED','Resumo V98','{}',0,1,NOW(3),NOW(3))",
    );
  }
  console.log('Sentinela preservada. Tabelas, colunas e FKs conferidas contra o schema Prisma, CHECKs D08/D01/S80/S97/D06/CON exercitados (rejeições errno 4025 verificadas).');
  console.log('Histórico e checksums do ensaio SQL verificados separadamente do Prisma Migrate.');
} finally {
  await db.end();
}
