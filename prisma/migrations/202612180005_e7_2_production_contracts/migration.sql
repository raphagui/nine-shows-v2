-- AlterTable
ALTER TABLE `Person` ADD COLUMN `ownerTeamId` CHAR(36) NULL,
    ADD COLUMN `paymentDestination` VARCHAR(180) NULL,
    ADD COLUMN `paymentDestinationType` VARCHAR(20) NULL,
    ADD COLUMN `paymentRevision` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `paymentUpdatedAt` DATETIME(3) NULL,
    ADD COLUMN `paymentUpdatedByAccountId` CHAR(36) NULL;

-- AlterTable
ALTER TABLE `PrivateDocument` ADD COLUMN `showId` CHAR(36) NULL,
    MODIFY `kind` ENUM('CONTRACT_SIGNED', 'SIGNAL_PROOF', 'PRODUCTION_PROOF', 'CONTRACT_DRAFT_PDF') NOT NULL;

-- AlterTable
ALTER TABLE `Show` ADD COLUMN `financeMode` ENUM('UNASSIGNED', 'INTERNAL', 'EXTERNAL', 'NONE') NOT NULL DEFAULT 'UNASSIGNED',
    ADD COLUMN `financeTeamId` CHAR(36) NULL,
    ADD COLUMN `productionMode` ENUM('UNASSIGNED', 'INTERNAL', 'EXTERNAL', 'NONE') NOT NULL DEFAULT 'UNASSIGNED',
    ADD COLUMN `productionResponsiblePersonId` CHAR(36) NULL,
    ADD COLUMN `productionTeamId` CHAR(36) NULL;

-- CreateTable
CREATE TABLE `ProductionEntry` (
    `id` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NULL,
    `showId` CHAR(36) NOT NULL,
    `ownerTeamId` CHAR(36) NOT NULL,
    `kind` ENUM('TEAM', 'EXPENSE') NOT NULL,
    `personId` CHAR(36) NULL,
    `receiverPersonId` CHAR(36) NULL,
    `payeeIsNineOrg` BOOLEAN NOT NULL DEFAULT false,
    `payeeNameFree` VARCHAR(160) NULL,
    `description` VARCHAR(160) NOT NULL,
    `amountCents` BIGINT NULL,
    `funding` ENUM('DUE', 'NINE_PAID', 'REFUND', 'OTHER_PAID') NOT NULL DEFAULT 'DUE',
    `costCategory` ENUM('UNCLASSIFIED', 'OWN', 'LOGISTICS', 'EXTERNAL_CLIENT') NOT NULL DEFAULT 'UNCLASSIFIED',
    `destinationOverride` BOOLEAN NOT NULL DEFAULT false,
    `destinationValue` VARCHAR(180) NULL,
    `destinationType` VARCHAR(20) NULL,
    `payeeNameSnapshot` VARCHAR(160) NULL,
    `payeeDestinationSnapshot` VARCHAR(180) NULL,
    `payeeDestinationTypeSnapshot` VARCHAR(20) NULL,
    `note` VARCHAR(500) NULL,
    `proofDocumentId` CHAR(36) NULL,
    `nineResponsibilityConfirmed` BOOLEAN NOT NULL DEFAULT false,
    `originArea` VARCHAR(20) NOT NULL,
    `importedFromShowId` CHAR(36) NULL,
    `importedFromEntryId` CHAR(36) NULL,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `removedAt` DATETIME(3) NULL,
    `removedByAccountId` CHAR(36) NULL,
    `removedNote` VARCHAR(240) NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `ProductionEntry_requestId_key`(`requestId`),
    INDEX `ProductionEntry_showId_ownerTeamId_removedAt_idx`(`showId`, `ownerTeamId`, `removedAt`),
    INDEX `ProductionEntry_personId_idx`(`personId`),
    INDEX `ProductionEntry_receiverPersonId_idx`(`receiverPersonId`),
    INDEX `ProductionEntry_proofDocumentId_idx`(`proofDocumentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductionEntryRevision` (
    `id` CHAR(36) NOT NULL,
    `entryId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `area` VARCHAR(20) NOT NULL,
    `actorAccountId` CHAR(36) NOT NULL,
    `actorPersonId` CHAR(36) NOT NULL,
    `previousSnapshot` JSON NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProductionEntryRevision_entryId_at_idx`(`entryId`, `at`),
    UNIQUE INDEX `ProductionEntryRevision_entryId_version_key`(`entryId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductionDelivery` (
    `id` CHAR(36) NOT NULL,
    `showId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NOT NULL,
    `deliveredByAccountId` CHAR(36) NOT NULL,
    `deliveredByPersonId` CHAR(36) NOT NULL,
    `deliveredAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `knownCostCents` BIGINT NOT NULL,
    `unknownCount` INTEGER NOT NULL,
    `entryCount` INTEGER NOT NULL,
    `snapshot` JSON NOT NULL,

    INDEX `ProductionDelivery_teamId_deliveredAt_idx`(`teamId`, `deliveredAt`),
    UNIQUE INDEX `ProductionDelivery_showId_teamId_key`(`showId`, `teamId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductionResource` (
    `id` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NULL,
    `showId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NOT NULL,
    `amountCents` BIGINT NOT NULL,
    `providedAt` CHAR(10) NOT NULL,
    `recipientPersonId` CHAR(36) NULL,
    `recipientName` VARCHAR(160) NULL,
    `note` VARCHAR(300) NULL,
    `recordedByAccountId` CHAR(36) NOT NULL,
    `recordedByPersonId` CHAR(36) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ProductionResource_requestId_key`(`requestId`),
    INDEX `ProductionResource_showId_teamId_idx`(`showId`, `teamId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductionPayment` (
    `id` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NULL,
    `entryId` CHAR(36) NOT NULL,
    `amountCents` BIGINT NOT NULL,
    `paidAt` CHAR(10) NOT NULL,
    `alreadyPaid` BOOLEAN NOT NULL DEFAULT false,
    `recipientPersonId` CHAR(36) NULL,
    `recipientName` VARCHAR(160) NOT NULL,
    `destinationSnapshot` VARCHAR(180) NULL,
    `destinationTypeSnapshot` VARCHAR(20) NULL,
    `divergence` BOOLEAN NOT NULL DEFAULT false,
    `note` VARCHAR(300) NULL,
    `recordedByAccountId` CHAR(36) NOT NULL,
    `recordedByPersonId` CHAR(36) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `voidedAt` DATETIME(3) NULL,
    `voidedByAccountId` CHAR(36) NULL,
    `voidedReason` VARCHAR(240) NULL,
    `previousSnapshot` JSON NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `ProductionPayment_requestId_key`(`requestId`),
    INDEX `ProductionPayment_entryId_voidedAt_idx`(`entryId`, `voidedAt`),
    INDEX `ProductionPayment_recipientPersonId_idx`(`recipientPersonId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductionHistoryEvent` (
    `id` CHAR(36) NOT NULL,
    `showId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NULL,
    `entryId` CHAR(36) NULL,
    `label` VARCHAR(160) NOT NULL,
    `detail` VARCHAR(300) NULL,
    `actorAccountId` CHAR(36) NOT NULL,
    `actorPersonId` CHAR(36) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProductionHistoryEvent_showId_at_idx`(`showId`, `at`),
    INDEX `ProductionHistoryEvent_entryId_at_idx`(`entryId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ContractTemplate` (
    `id` CHAR(36) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    `slug` VARCHAR(80) NULL,
    `name` VARCHAR(120) NOT NULL,
    `eventKind` ENUM('COMERCIAL', 'PRIVADO', 'FORMATURA', 'FESTIVAL', 'CORPORATIVO', 'CASAMENTO') NOT NULL,
    `hint` VARCHAR(240) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `currentVersion` INTEGER NOT NULL DEFAULT 1,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ContractTemplate_organizationId_active_eventKind_idx`(`organizationId`, `active`, `eventKind`),
    UNIQUE INDEX `ContractTemplate_organizationId_name_key`(`organizationId`, `name`),
    UNIQUE INDEX `ContractTemplate_organizationId_slug_key`(`organizationId`, `slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ContractTemplateVersion` (
    `id` CHAR(36) NOT NULL,
    `templateId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `nameSnapshot` VARCHAR(120) NOT NULL,
    `eventKind` ENUM('COMERCIAL', 'PRIVADO', 'FORMATURA', 'FESTIVAL', 'CORPORATIVO', 'CASAMENTO') NOT NULL,
    `clauses` JSON NOT NULL,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ContractTemplateVersion_templateId_version_idx`(`templateId`, `version`),
    UNIQUE INDEX `ContractTemplateVersion_templateId_version_key`(`templateId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DealContractDraft` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `templateId` CHAR(36) NULL,
    `templateVersionId` CHAR(36) NULL,
    `templateNameSnapshot` VARCHAR(120) NOT NULL,
    `templateVersionNumber` INTEGER NOT NULL,
    `eventKind` ENUM('COMERCIAL', 'PRIVADO', 'FORMATURA', 'FESTIVAL', 'CORPORATIVO', 'CASAMENTO') NOT NULL,
    `clauses` JSON NOT NULL,
    `commercialFingerprint` CHAR(64) NOT NULL,
    `commercialSnapshot` JSON NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `updatedByAccountId` CHAR(36) NOT NULL,
    `updatedByPersonId` CHAR(36) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DealContractDraft_dealId_key`(`dealId`),
    INDEX `DealContractDraft_templateId_idx`(`templateId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ContractDocumentVersion` (
    `id` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `templateId` CHAR(36) NULL,
    `templateVersionId` CHAR(36) NULL,
    `templateNameSnapshot` VARCHAR(120) NOT NULL,
    `templateVersionNumber` INTEGER NOT NULL,
    `eventKind` ENUM('COMERCIAL', 'PRIVADO', 'FORMATURA', 'FESTIVAL', 'CORPORATIVO', 'CASAMENTO') NOT NULL,
    `contentHash` CHAR(64) NOT NULL,
    `commercialFingerprint` CHAR(64) NOT NULL,
    `snapshot` JSON NOT NULL,
    `documentId` CHAR(36) NOT NULL,
    `sentDeclaredAt` DATETIME(3) NULL,
    `sentDeclaredChannel` VARCHAR(80) NULL,
    `sentDeclaredByAccountId` CHAR(36) NULL,
    `issuedByAccountId` CHAR(36) NOT NULL,
    `issuedByPersonId` CHAR(36) NOT NULL,
    `issuedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ContractDocumentVersion_requestId_key`(`requestId`),
    INDEX `ContractDocumentVersion_dealId_issuedAt_idx`(`dealId`, `issuedAt`),
    INDEX `ContractDocumentVersion_documentId_idx`(`documentId`),
    UNIQUE INDEX `ContractDocumentVersion_dealId_version_key`(`dealId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Person_ownerTeamId_idx` ON `Person`(`ownerTeamId`);

-- CreateIndex
CREATE INDEX `PrivateDocument_showId_kind_idx` ON `PrivateDocument`(`showId`, `kind`);

-- CreateIndex
CREATE INDEX `Show_productionTeamId_productionMode_idx` ON `Show`(`productionTeamId`, `productionMode`);

-- CreateIndex
CREATE INDEX `Show_productionResponsiblePersonId_idx` ON `Show`(`productionResponsiblePersonId`);

-- CreateIndex
CREATE INDEX `Show_financeTeamId_idx` ON `Show`(`financeTeamId`);

-- AddForeignKey
ALTER TABLE `Person` ADD CONSTRAINT `Person_ownerTeamId_fkey` FOREIGN KEY (`ownerTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Person` ADD CONSTRAINT `Person_paymentUpdatedByAccountId_fkey` FOREIGN KEY (`paymentUpdatedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Show` ADD CONSTRAINT `Show_productionResponsiblePersonId_fkey` FOREIGN KEY (`productionResponsiblePersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Show` ADD CONSTRAINT `Show_productionTeamId_fkey` FOREIGN KEY (`productionTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Show` ADD CONSTRAINT `Show_financeTeamId_fkey` FOREIGN KEY (`financeTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PrivateDocument` ADD CONSTRAINT `PrivateDocument_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_ownerTeamId_fkey` FOREIGN KEY (`ownerTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_receiverPersonId_fkey` FOREIGN KEY (`receiverPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_proofDocumentId_fkey` FOREIGN KEY (`proofDocumentId`) REFERENCES `PrivateDocument`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_importedFromShowId_fkey` FOREIGN KEY (`importedFromShowId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_removedByAccountId_fkey` FOREIGN KEY (`removedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntryRevision` ADD CONSTRAINT `ProductionEntryRevision_entryId_fkey` FOREIGN KEY (`entryId`) REFERENCES `ProductionEntry`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntryRevision` ADD CONSTRAINT `ProductionEntryRevision_actorAccountId_fkey` FOREIGN KEY (`actorAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionEntryRevision` ADD CONSTRAINT `ProductionEntryRevision_actorPersonId_fkey` FOREIGN KEY (`actorPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionDelivery` ADD CONSTRAINT `ProductionDelivery_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionDelivery` ADD CONSTRAINT `ProductionDelivery_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionDelivery` ADD CONSTRAINT `ProductionDelivery_deliveredByAccountId_fkey` FOREIGN KEY (`deliveredByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionDelivery` ADD CONSTRAINT `ProductionDelivery_deliveredByPersonId_fkey` FOREIGN KEY (`deliveredByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionResource` ADD CONSTRAINT `ProductionResource_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionResource` ADD CONSTRAINT `ProductionResource_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionResource` ADD CONSTRAINT `ProductionResource_recipientPersonId_fkey` FOREIGN KEY (`recipientPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionResource` ADD CONSTRAINT `ProductionResource_recordedByAccountId_fkey` FOREIGN KEY (`recordedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionResource` ADD CONSTRAINT `ProductionResource_recordedByPersonId_fkey` FOREIGN KEY (`recordedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionPayment` ADD CONSTRAINT `ProductionPayment_entryId_fkey` FOREIGN KEY (`entryId`) REFERENCES `ProductionEntry`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionPayment` ADD CONSTRAINT `ProductionPayment_recipientPersonId_fkey` FOREIGN KEY (`recipientPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionPayment` ADD CONSTRAINT `ProductionPayment_recordedByAccountId_fkey` FOREIGN KEY (`recordedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionPayment` ADD CONSTRAINT `ProductionPayment_recordedByPersonId_fkey` FOREIGN KEY (`recordedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionPayment` ADD CONSTRAINT `ProductionPayment_voidedByAccountId_fkey` FOREIGN KEY (`voidedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionHistoryEvent` ADD CONSTRAINT `ProductionHistoryEvent_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionHistoryEvent` ADD CONSTRAINT `ProductionHistoryEvent_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionHistoryEvent` ADD CONSTRAINT `ProductionHistoryEvent_entryId_fkey` FOREIGN KEY (`entryId`) REFERENCES `ProductionEntry`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionHistoryEvent` ADD CONSTRAINT `ProductionHistoryEvent_actorAccountId_fkey` FOREIGN KEY (`actorAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionHistoryEvent` ADD CONSTRAINT `ProductionHistoryEvent_actorPersonId_fkey` FOREIGN KEY (`actorPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractTemplate` ADD CONSTRAINT `ContractTemplate_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractTemplate` ADD CONSTRAINT `ContractTemplate_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractTemplate` ADD CONSTRAINT `ContractTemplate_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractTemplateVersion` ADD CONSTRAINT `ContractTemplateVersion_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `ContractTemplate`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractTemplateVersion` ADD CONSTRAINT `ContractTemplateVersion_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractTemplateVersion` ADD CONSTRAINT `ContractTemplateVersion_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealContractDraft` ADD CONSTRAINT `DealContractDraft_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealContractDraft` ADD CONSTRAINT `DealContractDraft_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `ContractTemplate`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealContractDraft` ADD CONSTRAINT `DealContractDraft_templateVersionId_fkey` FOREIGN KEY (`templateVersionId`) REFERENCES `ContractTemplateVersion`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealContractDraft` ADD CONSTRAINT `DealContractDraft_updatedByAccountId_fkey` FOREIGN KEY (`updatedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealContractDraft` ADD CONSTRAINT `DealContractDraft_updatedByPersonId_fkey` FOREIGN KEY (`updatedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractDocumentVersion` ADD CONSTRAINT `ContractDocumentVersion_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractDocumentVersion` ADD CONSTRAINT `ContractDocumentVersion_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `ContractTemplate`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractDocumentVersion` ADD CONSTRAINT `ContractDocumentVersion_templateVersionId_fkey` FOREIGN KEY (`templateVersionId`) REFERENCES `ContractTemplateVersion`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractDocumentVersion` ADD CONSTRAINT `ContractDocumentVersion_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `PrivateDocument`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ContractDocumentVersion` ADD CONSTRAINT `ContractDocumentVersion_sentDeclaredByAccountId_fkey` FOREIGN KEY (`sentDeclaredByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractDocumentVersion` ADD CONSTRAINT `ContractDocumentVersion_issuedByAccountId_fkey` FOREIGN KEY (`issuedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContractDocumentVersion` ADD CONSTRAINT `ContractDocumentVersion_issuedByPersonId_fkey` FOREIGN KEY (`issuedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- E7.2: comprovante privado de produção exige vínculo explícito ao Show.
ALTER TABLE `PrivateDocument` ADD CONSTRAINT `PrivateDocument_production_proof_check` CHECK (`kind` <> 'PRODUCTION_PROOF' OR `showId` IS NOT NULL);

-- D06 / S56-S59: custos de produção aceitam valor a definir (NULL) ou >= 0 em centavos exatos.
ALTER TABLE `ProductionEntry` ADD CONSTRAINT `ProductionEntry_amount_check` CHECK (`amountCents` IS NULL OR `amountCents` >= 0);

-- S53 / S59: fatos de pagamento e recursos disponibilizados exigem valor estritamente positivo.
ALTER TABLE `ProductionPayment` ADD CONSTRAINT `ProductionPayment_positive_check` CHECK (`amountCents` > 0);
ALTER TABLE `ProductionResource` ADD CONSTRAINT `ProductionResource_positive_check` CHECK (`amountCents` > 0);

-- D01-CON-01: versões imutáveis de modelo e documento contratual começam em 1.
ALTER TABLE `ContractTemplateVersion` ADD CONSTRAINT `ContractTemplateVersion_positive_check` CHECK (`version` >= 1);
ALTER TABLE `ContractDocumentVersion` ADD CONSTRAINT `ContractDocumentVersion_positive_check` CHECK (`version` >= 1);

