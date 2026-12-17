-- AlterTable
ALTER TABLE `Artist` ADD COLUMN `defaultRiderRevision` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `defaultRiderText` TEXT NULL,
    ADD COLUMN `defaultRiderTitle` VARCHAR(160) NULL,
    ADD COLUMN `minimumFeeCents` BIGINT NULL;

-- CreateTable
CREATE TABLE `Deal` (
    `id` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NULL,
    `teamId` CHAR(36) NOT NULL,
    `commercialOrigin` ENUM('NINE', 'EXTERNAL_TEAM') NOT NULL DEFAULT 'NINE',
    `ownerPersonId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `clientId` CHAR(36) NOT NULL,
    `priceMode` ENUM('PACKAGE', 'INDIVIDUAL') NOT NULL DEFAULT 'PACKAGE',
    `packageComposition` ENUM('GLOBAL', 'FEE', 'BREAKDOWN', 'CLIENT_LOGISTICS') NOT NULL DEFAULT 'GLOBAL',
    `packageTotalCents` BIGINT NULL,
    `packageFeeCents` BIGINT NULL,
    `packageLogisticsCents` BIGINT NULL,
    `terms` TEXT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Deal_requestId_key`(`requestId`),
    INDEX `Deal_teamId_createdAt_idx`(`teamId`, `createdAt`),
    INDEX `Deal_ownerPersonId_createdAt_idx`(`ownerPersonId`, `createdAt`),
    INDEX `Deal_createdByPersonId_createdAt_idx`(`createdByPersonId`, `createdAt`),
    INDEX `Deal_clientId_idx`(`clientId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Show` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `artistId` CHAR(36) NOT NULL,
    `artistTeamId` CHAR(36) NOT NULL,
    `venueId` CHAR(36) NULL,
    `title` VARCHAR(160) NOT NULL,
    `commercialDate` CHAR(10) NULL,
    `clockTime` CHAR(5) NULL,
    `overnight` BOOLEAN NOT NULL DEFAULT false,
    `effectiveDate` CHAR(10) NULL,
    `durationMinutes` INTEGER NULL,
    `city` VARCHAR(120) NULL,
    `region` VARCHAR(100) NULL,
    `country` VARCHAR(80) NULL,
    `phase` ENUM('ACTIVE', 'POSTPONED', 'CANCELED', 'EXPIRED', 'HISTORICAL') NOT NULL DEFAULT 'ACTIVE',
    `priorCommercialDate` CHAR(10) NULL,
    `priorClockTime` CHAR(5) NULL,
    `priorOvernight` BOOLEAN NOT NULL DEFAULT false,
    `confirmedEvidenceId` CHAR(36) NULL,
    `confirmedAt` DATETIME(3) NULL,
    `pricingComposition` ENUM('GLOBAL', 'FEE', 'BREAKDOWN', 'CLIENT_LOGISTICS') NOT NULL DEFAULT 'GLOBAL',
    `priceCents` BIGINT NULL,
    `feeCents` BIGINT NULL,
    `logisticsCents` BIGINT NULL,
    `minimumFeeRefCents` BIGINT NULL,
    `belowMinimumAcknowledged` BOOLEAN NOT NULL DEFAULT false,
    `riderTitle` VARCHAR(160) NULL,
    `riderText` TEXT NULL,
    `riderCustomized` BOOLEAN NOT NULL DEFAULT false,
    `exclusivityActive` BOOLEAN NOT NULL DEFAULT false,
    `exclusivityScope` VARCHAR(160) NULL,
    `exclusivityStart` CHAR(10) NULL,
    `exclusivityEnd` CHAR(10) NULL,
    `exclusivityNote` TEXT NULL,
    `soundcheckActive` BOOLEAN NOT NULL DEFAULT false,
    `soundcheckDate` CHAR(10) NULL,
    `soundcheckTime` CHAR(5) NULL,
    `soundcheckNote` TEXT NULL,
    `rehearsalActive` BOOLEAN NOT NULL DEFAULT false,
    `rehearsalDate` CHAR(10) NULL,
    `rehearsalTime` CHAR(5) NULL,
    `rehearsalNote` TEXT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Show_dealId_idx`(`dealId`),
    INDEX `Show_artistId_commercialDate_idx`(`artistId`, `commercialDate`),
    INDEX `Show_artistId_effectiveDate_idx`(`artistId`, `effectiveDate`),
    INDEX `Show_commercialDate_idx`(`commercialDate`),
    INDEX `Show_artistTeamId_commercialDate_idx`(`artistTeamId`, `commercialDate`),
    INDEX `Show_confirmedEvidenceId_idx`(`confirmedEvidenceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DealInstallment` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `position` INTEGER NOT NULL,
    `amountCents` BIGINT NULL,
    `percentUnits` BIGINT NULL,
    `dueDate` CHAR(10) NULL,

    INDEX `DealInstallment_dealId_idx`(`dealId`),
    UNIQUE INDEX `DealInstallment_dealId_position_key`(`dealId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DealTermRevision` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `showId` CHAR(36) NULL,
    `version` INTEGER NOT NULL,
    `kind` VARCHAR(50) NOT NULL,
    `actorAccountId` CHAR(36) NOT NULL,
    `actorPersonId` CHAR(36) NOT NULL,
    `summary` VARCHAR(240) NOT NULL,
    `snapshot` JSON NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `DealTermRevision_dealId_at_idx`(`dealId`, `at`),
    INDEX `DealTermRevision_showId_at_idx`(`showId`, `at`),
    UNIQUE INDEX `DealTermRevision_dealId_version_key`(`dealId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PrivateDocument` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `kind` ENUM('CONTRACT_SIGNED', 'SIGNAL_PROOF') NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `originalName` VARCHAR(180) NOT NULL,
    `mimeType` VARCHAR(100) NOT NULL,
    `byteSize` INTEGER NOT NULL,
    `sha256` CHAR(64) NOT NULL,
    `storageKey` VARCHAR(200) NOT NULL,
    `uploadedByAccountId` CHAR(36) NOT NULL,
    `uploadedByPersonId` CHAR(36) NOT NULL,
    `uploadedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `PrivateDocument_storageKey_key`(`storageKey`),
    INDEX `PrivateDocument_dealId_kind_version_idx`(`dealId`, `kind`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CommercialEvidence` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NOT NULL,
    `type` ENUM('SIGNAL', 'CONTRACT') NOT NULL,
    `amountCents` BIGINT NULL,
    `paidAt` CHAR(10) NULL,
    `checkStatus` ENUM('PENDING', 'CONFIRMED', 'MISSING') NULL,
    `documentId` CHAR(36) NULL,
    `signedDeclared` BOOLEAN NOT NULL DEFAULT false,
    `clientIdAtRecord` CHAR(36) NOT NULL,
    `clientNameAtRecord` VARCHAR(160) NOT NULL,
    `note` VARCHAR(500) NULL,
    `historical` BOOLEAN NOT NULL DEFAULT false,
    `recordedByAccountId` CHAR(36) NOT NULL,
    `recordedByPersonId` CHAR(36) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CommercialEvidence_requestId_key`(`requestId`),
    INDEX `CommercialEvidence_dealId_recordedAt_idx`(`dealId`, `recordedAt`),
    INDEX `CommercialEvidence_documentId_idx`(`documentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `EvidenceScope` (
    `evidenceId` CHAR(36) NOT NULL,
    `showId` CHAR(36) NOT NULL,
    `isOriginal` BOOLEAN NOT NULL DEFAULT true,
    `addedByPersonId` CHAR(36) NOT NULL,
    `addedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `requestId` VARCHAR(80) NULL,

    INDEX `EvidenceScope_showId_idx`(`showId`),
    PRIMARY KEY (`evidenceId`, `showId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ArtistUnavailability` (
    `id` CHAR(36) NOT NULL,
    `artistId` CHAR(36) NOT NULL,
    `date` CHAR(10) NOT NULL,
    `reason` VARCHAR(240) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `removedByAccountId` CHAR(36) NULL,
    `removedAt` DATETIME(3) NULL,
    `removalReason` VARCHAR(240) NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,

    INDEX `ArtistUnavailability_artistId_date_active_idx`(`artistId`, `date`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Deal` ADD CONSTRAINT `Deal_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Deal` ADD CONSTRAINT `Deal_ownerPersonId_fkey` FOREIGN KEY (`ownerPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Deal` ADD CONSTRAINT `Deal_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Deal` ADD CONSTRAINT `Deal_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Show` ADD CONSTRAINT `Show_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Show` ADD CONSTRAINT `Show_artistId_fkey` FOREIGN KEY (`artistId`) REFERENCES `Artist`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Show` ADD CONSTRAINT `Show_artistTeamId_fkey` FOREIGN KEY (`artistTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Show` ADD CONSTRAINT `Show_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Show` ADD CONSTRAINT `Show_confirmedEvidenceId_fkey` FOREIGN KEY (`confirmedEvidenceId`) REFERENCES `CommercialEvidence`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealInstallment` ADD CONSTRAINT `DealInstallment_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTermRevision` ADD CONSTRAINT `DealTermRevision_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTermRevision` ADD CONSTRAINT `DealTermRevision_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTermRevision` ADD CONSTRAINT `DealTermRevision_actorAccountId_fkey` FOREIGN KEY (`actorAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTermRevision` ADD CONSTRAINT `DealTermRevision_actorPersonId_fkey` FOREIGN KEY (`actorPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PrivateDocument` ADD CONSTRAINT `PrivateDocument_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PrivateDocument` ADD CONSTRAINT `PrivateDocument_uploadedByAccountId_fkey` FOREIGN KEY (`uploadedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PrivateDocument` ADD CONSTRAINT `PrivateDocument_uploadedByPersonId_fkey` FOREIGN KEY (`uploadedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommercialEvidence` ADD CONSTRAINT `CommercialEvidence_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommercialEvidence` ADD CONSTRAINT `CommercialEvidence_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `PrivateDocument`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CommercialEvidence` ADD CONSTRAINT `CommercialEvidence_clientIdAtRecord_fkey` FOREIGN KEY (`clientIdAtRecord`) REFERENCES `Client`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommercialEvidence` ADD CONSTRAINT `CommercialEvidence_recordedByAccountId_fkey` FOREIGN KEY (`recordedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommercialEvidence` ADD CONSTRAINT `CommercialEvidence_recordedByPersonId_fkey` FOREIGN KEY (`recordedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EvidenceScope` ADD CONSTRAINT `EvidenceScope_evidenceId_fkey` FOREIGN KEY (`evidenceId`) REFERENCES `CommercialEvidence`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EvidenceScope` ADD CONSTRAINT `EvidenceScope_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EvidenceScope` ADD CONSTRAINT `EvidenceScope_addedByPersonId_fkey` FOREIGN KEY (`addedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistUnavailability` ADD CONSTRAINT `ArtistUnavailability_artistId_fkey` FOREIGN KEY (`artistId`) REFERENCES `Artist`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistUnavailability` ADD CONSTRAINT `ArtistUnavailability_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistUnavailability` ADD CONSTRAINT `ArtistUnavailability_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistUnavailability` ADD CONSTRAINT `ArtistUnavailability_removedByAccountId_fkey` FOREIGN KEY (`removedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- D01: confirmação comercial admite exclusivamente sinal ocorrido positivo com data ou contrato assinado com documento privado vinculado.
ALTER TABLE `CommercialEvidence` ADD CONSTRAINT `CommercialEvidence_type_check` CHECK (
    (`type` = 'SIGNAL' AND `amountCents` IS NOT NULL AND `amountCents` > 0 AND `paidAt` IS NOT NULL AND `checkStatus` IS NOT NULL)
 OR (`type` = 'CONTRACT' AND `documentId` IS NOT NULL AND `signedDeclared` = 1 AND `amountCents` IS NULL AND `paidAt` IS NULL AND `checkStatus` IS NULL)
);

-- S80: horário exige data comercial e madrugada seguinte (D+1) exige data, horário e data efetiva posterior.
ALTER TABLE `Show` ADD CONSTRAINT `Show_schedule_check` CHECK (
    (`clockTime` IS NULL OR `commercialDate` IS NOT NULL)
 AND (`overnight` = 0 OR (`commercialDate` IS NOT NULL AND `clockTime` IS NOT NULL AND `effectiveDate` IS NOT NULL AND `effectiveDate` > `commercialDate`))
 AND (`overnight` = 1 OR (`effectiveDate` <=> `commercialDate`))
);

-- S97: parcelas comerciais não aceitam valor negativo nem percentual fora da faixa 0..100% (escala 1.000.000).
ALTER TABLE `DealInstallment` ADD CONSTRAINT `DealInstallment_nonnegative_check` CHECK (
    (`amountCents` IS NULL OR `amountCents` >= 0)
 AND (`percentUnits` IS NULL OR (`percentUnits` >= 0 AND `percentUnits` <= 1000000))
);

