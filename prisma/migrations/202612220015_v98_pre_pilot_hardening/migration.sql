-- V98 · Hardening pré-piloto estritamente aditivo (R01-R05)
-- Compatível com MariaDB 10.6-12.x (Linux case-sensitive e Windows).
-- Preserva integralmente migrações 0001..0014, histórico, contas ativas/inativas e snapshots.

-- R01: Identidade institucional Nine estável e única, independente do nome de exibição editável
ALTER TABLE `Organization`
  ADD COLUMN `systemKey` VARCHAR(32) NULL;

CREATE UNIQUE INDEX `Organization_systemKey_key` ON `Organization`(`systemKey`);

-- Backfill seguro em bases 0001..0014: identifica inequivocamente a entidade canônica 'Nine'.
-- Com o índice UNIQUE ativo, qualquer ambiguidade (2+ organizações participantes chamadas 'Nine')
-- aborta a migração com ER_DUP_ENTRY sem reclassificar históricos.
UPDATE `Organization`
SET `systemKey` = 'NINE'
WHERE `participates` = 1
  AND `name` = 'Nine'
  AND `systemKey` IS NULL;

-- R02: Estado explícito de ciclo de vida da conta (distingue convite inicial pendente, ativa e bloqueada/desativada)
ALTER TABLE `Account`
  ADD COLUMN `lifecycleStatus` ENUM('PENDING_INVITE', 'ACTIVE', 'DISABLED') NOT NULL DEFAULT 'DISABLED';

CREATE INDEX `Account_lifecycleStatus_active_idx` ON `Account`(`lifecycleStatus`, `active`);

-- Contas atualmente ativas permanecem ACTIVE; contas inativas legadas (pré-0014 ou desativadas) permanecem DISABLED.
UPDATE `Account`
SET `lifecycleStatus` = 'ACTIVE'
WHERE `active` = 1;

-- Somente contas provisionadas após 0014 que nunca definiram senha E mantêm convite aberto (não usado nem revogado)
-- são classificadas como PENDING_INVITE.
UPDATE `Account` a
SET a.`lifecycleStatus` = 'PENDING_INVITE'
WHERE a.`active` = 0
  AND a.`provisionedAt` IS NOT NULL
  AND a.`passwordSetAt` IS NULL
  AND EXISTS (
    SELECT 1 FROM `AccountToken` t
    WHERE t.`accountId` = a.`id`
      AND t.`purpose` = 'INVITE'
      AND t.`usedAt` IS NULL
      AND t.`revokedAt` IS NULL
  );

-- R03: Índices compostos para listagem completa, ordenada e escalável na biblioteca de documentos
CREATE INDEX `PrivateDocument_uploadedAt_id_idx` ON `PrivateDocument`(`uploadedAt`, `id`);
CREATE INDEX `PrivateDocument_ownerTeamId_uploadedAt_id_idx` ON `PrivateDocument`(`ownerTeamId`, `uploadedAt`, `id`);

-- R04: Índices compostos para invalidação por vínculo/conta e paginação real de solicitações de carteira
CREATE INDEX `ClientAccessRequest_requesterPersonId_teamId_status_idx` ON `ClientAccessRequest`(`requesterPersonId`, `teamId`, `status`);
CREATE INDEX `ClientAccessRequest_status_createdAt_id_idx` ON `ClientAccessRequest`(`status`, `createdAt`, `id`);

ALTER TABLE `ClientAccessRequest`
  DROP CONSTRAINT `ClientAccessRequest_status_check`,
  ADD CONSTRAINT `ClientAccessRequest_status_check`
  CHECK (`status` IN ('PENDING', 'APPROVED', 'DENIED', 'INVALIDATED'));

-- R05: Rastreamento de revisão e supersessão na fila simulada offline do Google Agenda
ALTER TABLE `CalendarSyncItem`
  ADD COLUMN `sourceRevision` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `supersededAt` DATETIME(3) NULL,
  DROP CONSTRAINT `CalendarSyncItem_status_check`,
  ADD CONSTRAINT `CalendarSyncItem_status_check`
  CHECK (`status` IN ('PENDING', 'SIMULATED_SYNCED', 'FAILED_SIMULATED', 'SKIPPED_REVOKED', 'SUPERSEDED'));

CREATE INDEX `CalendarSyncItem_sourceType_sourceId_status_idx` ON `CalendarSyncItem`(`sourceType`, `sourceId`, `status`);
CREATE INDEX `CalendarSyncItem_status_sourceRevision_createdAt_idx` ON `CalendarSyncItem`(`status`, `sourceRevision`, `createdAt`);
