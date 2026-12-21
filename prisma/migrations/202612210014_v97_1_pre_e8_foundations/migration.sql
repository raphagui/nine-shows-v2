-- V97.1 · Pré-E8 aditivo (R09-R14): contas/sessões/tokens, identidade emitente da organização,
-- solicitação cega S66/S68, overrides contextuais do Show S71/S96, relatos LA04, comunicados LA06
-- e fila simulada local do Google Agenda LA09/S11.
-- Migração estritamente aditiva: preserva todos os registros pré-existentes sem mutar dados legados.

-- AlterTable
ALTER TABLE `Account`
    ADD COLUMN `lastLoginAt` DATETIME(3) NULL,
    ADD COLUMN `lastLogoutAt` DATETIME(3) NULL,
    ADD COLUMN `lastSeenAt` DATETIME(3) NULL,
    ADD COLUMN `passwordSetAt` DATETIME(3) NULL,
    ADD COLUMN `provisionedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `Client`
    ADD COLUMN `normalizedDocKey` VARCHAR(100) NULL;

-- AlterTable
ALTER TABLE `Organization`
    ADD COLUMN `addressNumber` VARCHAR(30) NULL,
    ADD COLUMN `city` VARCHAR(120) NULL,
    ADD COLUMN `complement` VARCHAR(100) NULL,
    ADD COLUMN `country` VARCHAR(80) NULL,
    ADD COLUMN `documentNumber` VARCHAR(80) NULL,
    ADD COLUMN `documentType` VARCHAR(40) NULL,
    ADD COLUMN `email` VARCHAR(254) NULL,
    ADD COLUMN `issuerRevision` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `legalName` VARCHAR(180) NULL,
    ADD COLUMN `phone` VARCHAR(60) NULL,
    ADD COLUMN `postalCode` VARCHAR(30) NULL,
    ADD COLUMN `region` VARCHAR(100) NULL,
    ADD COLUMN `street` VARCHAR(180) NULL,
    ADD COLUMN `tradeName` VARCHAR(180) NULL;

-- AlterTable
ALTER TABLE `Session`
    ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `lastSeenAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `Show`
    ADD COLUMN `addressOverride` VARCHAR(240) NULL,
    ADD COLUMN `contactNameOverride` VARCHAR(160) NULL,
    ADD COLUMN `contactPhoneOverride` VARCHAR(60) NULL;

-- CreateTable
CREATE TABLE `AccountToken` (
    `id` CHAR(36) NOT NULL,
    `accountId` CHAR(36) NOT NULL,
    `purpose` VARCHAR(20) NOT NULL,
    `tokenHash` CHAR(64) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `usedAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdByAccountId` CHAR(36) NULL,

    UNIQUE INDEX `AccountToken_tokenHash_key`(`tokenHash`),
    INDEX `AccountToken_accountId_purpose_expiresAt_idx`(`accountId`, `purpose`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClientAccessRequest` (
    `id` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NOT NULL,
    `clientId` CHAR(36) NOT NULL,
    `requesterPersonId` CHAR(36) NOT NULL,
    `requesterAccountId` CHAR(36) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `reason` VARCHAR(300) NULL,
    `reviewNote` VARCHAR(300) NULL,
    `reviewedByAccountId` CHAR(36) NULL,
    `reviewedByPersonId` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewedAt` DATETIME(3) NULL,

    INDEX `ClientAccessRequest_teamId_status_createdAt_idx`(`teamId`, `status`, `createdAt`),
    INDEX `ClientAccessRequest_clientId_requesterPersonId_status_idx`(`clientId`, `requesterPersonId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `FeedbackReport` (
    `id` CHAR(36) NOT NULL,
    `authorAccountId` CHAR(36) NOT NULL,
    `authorPersonId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NULL,
    `category` VARCHAR(20) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `description` TEXT NOT NULL,
    `routePath` VARCHAR(200) NULL,
    `appVersion` VARCHAR(40) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `adminNote` VARCHAR(400) NULL,
    `reviewedByAccountId` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `FeedbackReport_authorPersonId_createdAt_idx`(`authorPersonId`, `createdAt`),
    INDEX `FeedbackReport_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Announcement` (
    `id` CHAR(36) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `body` TEXT NOT NULL,
    `targetTeamId` CHAR(36) NULL,
    `targetRoles` VARCHAR(120) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `withdrawnAt` DATETIME(3) NULL,
    `withdrawnByAccountId` CHAR(36) NULL,
    `withdrawnReason` VARCHAR(240) NULL,

    INDEX `Announcement_active_createdAt_idx`(`active`, `createdAt`),
    INDEX `Announcement_targetTeamId_active_idx`(`targetTeamId`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CalendarSyncItem` (
    `id` CHAR(36) NOT NULL,
    `dedupKey` VARCHAR(180) NOT NULL,
    `sourceType` VARCHAR(20) NOT NULL,
    `sourceId` CHAR(36) NOT NULL,
    `artistId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NULL,
    `operation` VARCHAR(20) NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    `summary` VARCHAR(180) NOT NULL,
    `eventDate` CHAR(10) NULL,
    `clockTime` CHAR(5) NULL,
    `overnight` BOOLEAN NOT NULL DEFAULT false,
    `payload` JSON NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastError` VARCHAR(240) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `syncedAt` DATETIME(3) NULL,

    UNIQUE INDEX `CalendarSyncItem_dedupKey_key`(`dedupKey`),
    INDEX `CalendarSyncItem_artistId_status_idx`(`artistId`, `status`),
    INDEX `CalendarSyncItem_sourceType_sourceId_idx`(`sourceType`, `sourceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Client_teamId_normalizedDocKey_idx` ON `Client`(`teamId`, `normalizedDocKey`);

-- AddForeignKey
ALTER TABLE `AccountToken` ADD CONSTRAINT `AccountToken_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `AccountToken` ADD CONSTRAINT `AccountToken_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `ClientAccessRequest` ADD CONSTRAINT `ClientAccessRequest_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ClientAccessRequest` ADD CONSTRAINT `ClientAccessRequest_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ClientAccessRequest` ADD CONSTRAINT `ClientAccessRequest_requesterPersonId_fkey` FOREIGN KEY (`requesterPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ClientAccessRequest` ADD CONSTRAINT `ClientAccessRequest_requesterAccountId_fkey` FOREIGN KEY (`requesterAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ClientAccessRequest` ADD CONSTRAINT `ClientAccessRequest_reviewedByAccountId_fkey` FOREIGN KEY (`reviewedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ClientAccessRequest` ADD CONSTRAINT `ClientAccessRequest_reviewedByPersonId_fkey` FOREIGN KEY (`reviewedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `FeedbackReport` ADD CONSTRAINT `FeedbackReport_authorAccountId_fkey` FOREIGN KEY (`authorAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `FeedbackReport` ADD CONSTRAINT `FeedbackReport_authorPersonId_fkey` FOREIGN KEY (`authorPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `FeedbackReport` ADD CONSTRAINT `FeedbackReport_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `FeedbackReport` ADD CONSTRAINT `FeedbackReport_reviewedByAccountId_fkey` FOREIGN KEY (`reviewedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `Announcement` ADD CONSTRAINT `Announcement_targetTeamId_fkey` FOREIGN KEY (`targetTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Announcement` ADD CONSTRAINT `Announcement_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Announcement` ADD CONSTRAINT `Announcement_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Announcement` ADD CONSTRAINT `Announcement_withdrawnByAccountId_fkey` FOREIGN KEY (`withdrawnByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `CalendarSyncItem` ADD CONSTRAINT `CalendarSyncItem_artistId_fkey` FOREIGN KEY (`artistId`) REFERENCES `Artist`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `CalendarSyncItem` ADD CONSTRAINT `CalendarSyncItem_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- MariaDB CHECK constraints
ALTER TABLE `AccountToken`
    ADD CONSTRAINT `AccountToken_purpose_check`
    CHECK (`purpose` IN ('INVITE', 'RESET'));

ALTER TABLE `ClientAccessRequest`
    ADD CONSTRAINT `ClientAccessRequest_status_check`
    CHECK (`status` IN ('PENDING', 'APPROVED', 'DENIED'));

ALTER TABLE `FeedbackReport`
    ADD CONSTRAINT `FeedbackReport_category_check`
    CHECK (`category` IN ('BUG', 'SUGGESTION', 'DOUBT')),
    ADD CONSTRAINT `FeedbackReport_status_check`
    CHECK (`status` IN ('OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED'));

ALTER TABLE `CalendarSyncItem`
    ADD CONSTRAINT `CalendarSyncItem_source_check`
    CHECK (`sourceType` IN ('SHOW', 'UNAVAILABILITY')),
    ADD CONSTRAINT `CalendarSyncItem_operation_check`
    CHECK (`operation` IN ('UPSERT', 'CANCEL', 'REMOVE')),
    ADD CONSTRAINT `CalendarSyncItem_status_check`
    CHECK (`status` IN ('PENDING', 'SIMULATED_SYNCED', 'FAILED_SIMULATED', 'SKIPPED_REVOKED')),
    ADD CONSTRAINT `CalendarSyncItem_attempts_check`
    CHECK (`attempts` >= 0);
