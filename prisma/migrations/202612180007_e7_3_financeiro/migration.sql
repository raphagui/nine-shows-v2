-- E7.3 Financeiro (D04/D05/PF/UX-01-A/UX-03B R1) - migração estritamente aditiva

-- AlterTable
ALTER TABLE `PrivateDocument` MODIFY `kind` ENUM('CONTRACT_SIGNED', 'SIGNAL_PROOF', 'PRODUCTION_PROOF', 'CONTRACT_DRAFT_PDF', 'ARTIST_STATEMENT_PDF') NOT NULL;

-- CreateTable
CREATE TABLE `ArtistCareerRule` (
    `id` CHAR(36) NOT NULL,
    `artistId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `effectiveDate` CHAR(10) NOT NULL,
    `artistPayeePersonId` CHAR(36) NULL,
    `defaultFeeUnits` BIGINT NULL,
    `defaultFeePersonId` CHAR(36) NULL,
    `defaultCommissionUnits` BIGINT NULL,
    `defaultPayerPersonId` CHAR(36) NULL,
    `defaultHolderPersonId` CHAR(36) NULL,
    `defaultExternalFeeMode` ENUM('EXEMPT', 'FIXED', 'PERCENT') NOT NULL DEFAULT 'EXEMPT',
    `defaultExternalFeeAmountCents` BIGINT NULL,
    `defaultExternalFeePercentUnits` BIGINT NULL,
    `shares` JSON NOT NULL,
    `reason` VARCHAR(240) NULL,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ArtistCareerRule_artistId_effectiveDate_idx`(`artistId`, `effectiveDate`),
    UNIQUE INDEX `ArtistCareerRule_artistId_version_key`(`artistId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DealShowPriceAttribution` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `values` JSON NOT NULL,
    `sources` JSON NULL,
    `reason` VARCHAR(240) NULL,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `DealShowPriceAttribution_dealId_createdAt_idx`(`dealId`, `createdAt`),
    UNIQUE INDEX `DealShowPriceAttribution_dealId_version_key`(`dealId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DealReceipt` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NULL,
    `kind` ENUM('RECEIPT', 'REFUND', 'FINE_RECEIVED', 'FINE_PAID') NOT NULL DEFAULT 'RECEIPT',
    `signalEvidenceId` CHAR(36) NULL,
    `installmentId` CHAR(36) NULL,
    `amountCents` BIGINT NOT NULL,
    `receivedAt` CHAR(10) NOT NULL,
    `book` ENUM('UNKNOWN', 'INTERNAL', 'EXTERNAL') NOT NULL DEFAULT 'UNKNOWN',
    `holderPersonId` CHAR(36) NULL,
    `holderIsNineOrg` BOOLEAN NOT NULL DEFAULT false,
    `holderTeamId` CHAR(36) NULL,
    `originShowId` CHAR(36) NULL,
    `splitGroupId` CHAR(36) NULL,
    `note` VARCHAR(400) NULL,
    `recordedByAccountId` CHAR(36) NOT NULL,
    `recordedByPersonId` CHAR(36) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `voidedAt` DATETIME(3) NULL,
    `voidedByAccountId` CHAR(36) NULL,
    `voidedReason` VARCHAR(240) NULL,
    `previousSnapshot` JSON NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `DealReceipt_requestId_key`(`requestId`),
    INDEX `DealReceipt_dealId_voidedAt_idx`(`dealId`, `voidedAt`),
    INDEX `DealReceipt_signalEvidenceId_idx`(`signalEvidenceId`),
    INDEX `DealReceipt_holderTeamId_idx`(`holderTeamId`),
    INDEX `DealReceipt_originShowId_idx`(`originShowId`),
    INDEX `DealReceipt_installmentId_idx`(`installmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DealReceiptAttribution` (
    `id` CHAR(36) NOT NULL,
    `receiptId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `values` JSON NOT NULL,
    `auto` BOOLEAN NOT NULL DEFAULT false,
    `reason` VARCHAR(240) NULL,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `DealReceiptAttribution_receiptId_createdAt_idx`(`receiptId`, `createdAt`),
    UNIQUE INDEX `DealReceiptAttribution_receiptId_version_key`(`receiptId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DealTeamTransfer` (
    `id` CHAR(36) NOT NULL,
    `dealId` CHAR(36) NOT NULL,
    `showId` CHAR(36) NULL,
    `requestId` VARCHAR(80) NULL,
    `fromTeamId` CHAR(36) NOT NULL,
    `toTeamId` CHAR(36) NOT NULL,
    `amountCents` BIGINT NOT NULL,
    `transferredAt` CHAR(10) NOT NULL,
    `holderPersonId` CHAR(36) NULL,
    `holderIsNineOrg` BOOLEAN NOT NULL DEFAULT false,
    `holderDivergent` BOOLEAN NOT NULL DEFAULT false,
    `counterparty` VARCHAR(160) NULL,
    `note` VARCHAR(400) NULL,
    `recordedByAccountId` CHAR(36) NOT NULL,
    `recordedByPersonId` CHAR(36) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `voidedAt` DATETIME(3) NULL,
    `voidedByAccountId` CHAR(36) NULL,
    `voidedReason` VARCHAR(240) NULL,
    `previousSnapshot` JSON NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `DealTeamTransfer_requestId_key`(`requestId`),
    INDEX `DealTeamTransfer_dealId_voidedAt_idx`(`dealId`, `voidedAt`),
    INDEX `DealTeamTransfer_fromTeamId_toTeamId_idx`(`fromTeamId`, `toTeamId`),
    INDEX `DealTeamTransfer_showId_idx`(`showId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SignalConferenceEvent` (
    `id` CHAR(36) NOT NULL,
    `evidenceId` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'CONFIRMED', 'MISSING') NOT NULL,
    `receiptId` CHAR(36) NULL,
    `note` VARCHAR(300) NULL,
    `actorAccountId` CHAR(36) NOT NULL,
    `actorPersonId` CHAR(36) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SignalConferenceEvent_evidenceId_at_idx`(`evidenceId`, `at`),
    INDEX `SignalConferenceEvent_receiptId_idx`(`receiptId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShowEconomicTerms` (
    `id` CHAR(36) NOT NULL,
    `showId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `scope` ENUM('UNASSIGNED', 'INTERNAL', 'EXTERNAL', 'NONE') NOT NULL,
    `soldDate` CHAR(10) NULL,
    `careerRuleId` CHAR(36) NULL,
    `explicitRule` BOOLEAN NOT NULL DEFAULT false,
    `payerIsNineOrg` BOOLEAN NOT NULL DEFAULT true,
    `payerPersonId` CHAR(36) NULL,
    `holderIsNineOrg` BOOLEAN NOT NULL DEFAULT true,
    `holderPersonId` CHAR(36) NULL,
    `feeUnits` BIGINT NULL,
    `feeIsNineOrg` BOOLEAN NOT NULL DEFAULT true,
    `feePersonId` CHAR(36) NULL,
    `feeSpecific` BOOLEAN NOT NULL DEFAULT false,
    `commissionUnits` BIGINT NULL,
    `commissionPersonId` CHAR(36) NULL,
    `commissionSpecific` BOOLEAN NOT NULL DEFAULT false,
    `compositionMode` ENUM('GLOBAL', 'FEE', 'BREAKDOWN', 'CLIENT_LOGISTICS') NULL,
    `baseFeeCents` BIGINT NULL,
    `logisticsBudgetCents` BIGINT NULL,
    `reason` VARCHAR(240) NULL,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ShowEconomicTerms_showId_teamId_createdAt_idx`(`showId`, `teamId`, `createdAt`),
    UNIQUE INDEX `ShowEconomicTerms_showId_teamId_version_key`(`showId`, `teamId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShowObligationPayment` (
    `id` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NULL,
    `showId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NOT NULL,
    `obligationKind` ENUM('FEE', 'COMMISSION', 'CAREER_SHARE') NOT NULL,
    `obligationKey` VARCHAR(80) NOT NULL,
    `creditorPersonId` CHAR(36) NULL,
    `creditorIsNineOrg` BOOLEAN NOT NULL DEFAULT false,
    `settlementType` ENUM('EXTERNAL_PAYMENT', 'OWN_FEE_SETTLEMENT') NOT NULL DEFAULT 'EXTERNAL_PAYMENT',
    `amountCents` BIGINT NOT NULL,
    `paidAt` CHAR(10) NOT NULL,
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

    UNIQUE INDEX `ShowObligationPayment_requestId_key`(`requestId`),
    INDEX `ShowObligationPayment_showId_teamId_voidedAt_idx`(`showId`, `teamId`, `voidedAt`),
    INDEX `ShowObligationPayment_creditorPersonId_obligationKind_idx`(`creditorPersonId`, `obligationKind`),
    INDEX `ShowObligationPayment_recipientPersonId_idx`(`recipientPersonId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShowTeamFeeRule` (
    `id` CHAR(36) NOT NULL,
    `showId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `mode` ENUM('EXEMPT', 'FIXED', 'PERCENT') NOT NULL DEFAULT 'EXEMPT',
    `fixedAmountCents` BIGINT NULL,
    `percentUnits` BIGINT NULL,
    `debtorTeamId` CHAR(36) NULL,
    `reason` VARCHAR(240) NULL,
    `createdByAccountId` CHAR(36) NOT NULL,
    `createdByPersonId` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ShowTeamFeeRule_showId_createdAt_idx`(`showId`, `createdAt`),
    UNIQUE INDEX `ShowTeamFeeRule_showId_version_key`(`showId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShowTeamFeeEntry` (
    `id` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NULL,
    `showId` CHAR(36) NOT NULL,
    `debtorTeamId` CHAR(36) NULL,
    `amountCents` BIGINT NOT NULL,
    `paidAt` CHAR(10) NOT NULL,
    `status` ENUM('DECLARED', 'CONFIRMED') NOT NULL DEFAULT 'DECLARED',
    `conferenceStatus` ENUM('PENDING', 'CONFIRMED', 'NOT_LOCATED') NOT NULL DEFAULT 'PENDING',
    `holderIsNineOrg` BOOLEAN NOT NULL DEFAULT true,
    `holderPersonId` CHAR(36) NULL,
    `holderDivergent` BOOLEAN NOT NULL DEFAULT false,
    `note` VARCHAR(300) NULL,
    `conferenceNote` VARCHAR(300) NULL,
    `declaredByAccountId` CHAR(36) NOT NULL,
    `declaredByPersonId` CHAR(36) NOT NULL,
    `declaredAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `confirmedByAccountId` CHAR(36) NULL,
    `confirmedByPersonId` CHAR(36) NULL,
    `confirmedAt` DATETIME(3) NULL,
    `voidedAt` DATETIME(3) NULL,
    `voidedByAccountId` CHAR(36) NULL,
    `voidedReason` VARCHAR(240) NULL,
    `previousSnapshot` JSON NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `ShowTeamFeeEntry_requestId_key`(`requestId`),
    INDEX `ShowTeamFeeEntry_showId_voidedAt_idx`(`showId`, `voidedAt`),
    INDEX `ShowTeamFeeEntry_debtorTeamId_idx`(`debtorTeamId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShowFinancialClosure` (
    `id` CHAR(36) NOT NULL,
    `requestId` VARCHAR(80) NULL,
    `showId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `grossCents` BIGINT NOT NULL,
    `baseFeeCents` BIGINT NOT NULL,
    `logisticsBudgetCents` BIGINT NULL,
    `costCents` BIGINT NOT NULL,
    `feeCents` BIGINT NOT NULL,
    `commissionCents` BIGINT NOT NULL,
    `teamFeeCents` BIGINT NOT NULL DEFAULT 0,
    `resultCents` BIGINT NOT NULL,
    `receivedCents` BIGINT NOT NULL,
    `externalPaidCents` BIGINT NOT NULL,
    `ownSettledCents` BIGINT NOT NULL DEFAULT 0,
    `artistPayeePersonId` CHAR(36) NULL,
    `artistShareCents` BIGINT NOT NULL DEFAULT 0,
    `artistShareUnits` BIGINT NULL,
    `snapshot` JSON NOT NULL,
    `artistDocumentId` CHAR(36) NULL,
    `closedByAccountId` CHAR(36) NOT NULL,
    `closedByPersonId` CHAR(36) NOT NULL,
    `closedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewOpen` BOOLEAN NOT NULL DEFAULT false,
    `reviewReason` VARCHAR(300) NULL,
    `reviewOpenedAt` DATETIME(3) NULL,
    `reviewOpenedByAccountId` CHAR(36) NULL,
    `reviewOpenedByPersonId` CHAR(36) NULL,

    UNIQUE INDEX `ShowFinancialClosure_requestId_key`(`requestId`),
    INDEX `ShowFinancialClosure_showId_teamId_closedAt_idx`(`showId`, `teamId`, `closedAt`),
    INDEX `ShowFinancialClosure_artistDocumentId_idx`(`artistDocumentId`),
    UNIQUE INDEX `ShowFinancialClosure_showId_teamId_version_key`(`showId`, `teamId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ArtistCareerRule` ADD CONSTRAINT `ArtistCareerRule_artistId_fkey` FOREIGN KEY (`artistId`) REFERENCES `Artist`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistCareerRule` ADD CONSTRAINT `ArtistCareerRule_artistPayeePersonId_fkey` FOREIGN KEY (`artistPayeePersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistCareerRule` ADD CONSTRAINT `ArtistCareerRule_defaultFeePersonId_fkey` FOREIGN KEY (`defaultFeePersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistCareerRule` ADD CONSTRAINT `ArtistCareerRule_defaultPayerPersonId_fkey` FOREIGN KEY (`defaultPayerPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistCareerRule` ADD CONSTRAINT `ArtistCareerRule_defaultHolderPersonId_fkey` FOREIGN KEY (`defaultHolderPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistCareerRule` ADD CONSTRAINT `ArtistCareerRule_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArtistCareerRule` ADD CONSTRAINT `ArtistCareerRule_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealShowPriceAttribution` ADD CONSTRAINT `DealShowPriceAttribution_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealShowPriceAttribution` ADD CONSTRAINT `DealShowPriceAttribution_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealShowPriceAttribution` ADD CONSTRAINT `DealShowPriceAttribution_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceipt` ADD CONSTRAINT `DealReceipt_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceipt` ADD CONSTRAINT `DealReceipt_signalEvidenceId_fkey` FOREIGN KEY (`signalEvidenceId`) REFERENCES `CommercialEvidence`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `DealReceipt` ADD CONSTRAINT `DealReceipt_holderPersonId_fkey` FOREIGN KEY (`holderPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceipt` ADD CONSTRAINT `DealReceipt_holderTeamId_fkey` FOREIGN KEY (`holderTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceipt` ADD CONSTRAINT `DealReceipt_originShowId_fkey` FOREIGN KEY (`originShowId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceipt` ADD CONSTRAINT `DealReceipt_recordedByAccountId_fkey` FOREIGN KEY (`recordedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceipt` ADD CONSTRAINT `DealReceipt_recordedByPersonId_fkey` FOREIGN KEY (`recordedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceipt` ADD CONSTRAINT `DealReceipt_voidedByAccountId_fkey` FOREIGN KEY (`voidedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceiptAttribution` ADD CONSTRAINT `DealReceiptAttribution_receiptId_fkey` FOREIGN KEY (`receiptId`) REFERENCES `DealReceipt`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceiptAttribution` ADD CONSTRAINT `DealReceiptAttribution_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealReceiptAttribution` ADD CONSTRAINT `DealReceiptAttribution_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTeamTransfer` ADD CONSTRAINT `DealTeamTransfer_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTeamTransfer` ADD CONSTRAINT `DealTeamTransfer_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTeamTransfer` ADD CONSTRAINT `DealTeamTransfer_fromTeamId_fkey` FOREIGN KEY (`fromTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `DealTeamTransfer` ADD CONSTRAINT `DealTeamTransfer_toTeamId_fkey` FOREIGN KEY (`toTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `DealTeamTransfer` ADD CONSTRAINT `DealTeamTransfer_holderPersonId_fkey` FOREIGN KEY (`holderPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTeamTransfer` ADD CONSTRAINT `DealTeamTransfer_recordedByAccountId_fkey` FOREIGN KEY (`recordedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTeamTransfer` ADD CONSTRAINT `DealTeamTransfer_recordedByPersonId_fkey` FOREIGN KEY (`recordedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DealTeamTransfer` ADD CONSTRAINT `DealTeamTransfer_voidedByAccountId_fkey` FOREIGN KEY (`voidedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SignalConferenceEvent` ADD CONSTRAINT `SignalConferenceEvent_evidenceId_fkey` FOREIGN KEY (`evidenceId`) REFERENCES `CommercialEvidence`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SignalConferenceEvent` ADD CONSTRAINT `SignalConferenceEvent_receiptId_fkey` FOREIGN KEY (`receiptId`) REFERENCES `DealReceipt`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SignalConferenceEvent` ADD CONSTRAINT `SignalConferenceEvent_actorAccountId_fkey` FOREIGN KEY (`actorAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SignalConferenceEvent` ADD CONSTRAINT `SignalConferenceEvent_actorPersonId_fkey` FOREIGN KEY (`actorPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowEconomicTerms` ADD CONSTRAINT `ShowEconomicTerms_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowEconomicTerms` ADD CONSTRAINT `ShowEconomicTerms_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowEconomicTerms` ADD CONSTRAINT `ShowEconomicTerms_careerRuleId_fkey` FOREIGN KEY (`careerRuleId`) REFERENCES `ArtistCareerRule`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowEconomicTerms` ADD CONSTRAINT `ShowEconomicTerms_payerPersonId_fkey` FOREIGN KEY (`payerPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowEconomicTerms` ADD CONSTRAINT `ShowEconomicTerms_holderPersonId_fkey` FOREIGN KEY (`holderPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowEconomicTerms` ADD CONSTRAINT `ShowEconomicTerms_feePersonId_fkey` FOREIGN KEY (`feePersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowEconomicTerms` ADD CONSTRAINT `ShowEconomicTerms_commissionPersonId_fkey` FOREIGN KEY (`commissionPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowEconomicTerms` ADD CONSTRAINT `ShowEconomicTerms_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowEconomicTerms` ADD CONSTRAINT `ShowEconomicTerms_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowObligationPayment` ADD CONSTRAINT `ShowObligationPayment_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowObligationPayment` ADD CONSTRAINT `ShowObligationPayment_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowObligationPayment` ADD CONSTRAINT `ShowObligationPayment_creditorPersonId_fkey` FOREIGN KEY (`creditorPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowObligationPayment` ADD CONSTRAINT `ShowObligationPayment_recipientPersonId_fkey` FOREIGN KEY (`recipientPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowObligationPayment` ADD CONSTRAINT `ShowObligationPayment_recordedByAccountId_fkey` FOREIGN KEY (`recordedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowObligationPayment` ADD CONSTRAINT `ShowObligationPayment_recordedByPersonId_fkey` FOREIGN KEY (`recordedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowObligationPayment` ADD CONSTRAINT `ShowObligationPayment_voidedByAccountId_fkey` FOREIGN KEY (`voidedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeRule` ADD CONSTRAINT `ShowTeamFeeRule_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeRule` ADD CONSTRAINT `ShowTeamFeeRule_debtorTeamId_fkey` FOREIGN KEY (`debtorTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeRule` ADD CONSTRAINT `ShowTeamFeeRule_createdByAccountId_fkey` FOREIGN KEY (`createdByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeRule` ADD CONSTRAINT `ShowTeamFeeRule_createdByPersonId_fkey` FOREIGN KEY (`createdByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeEntry` ADD CONSTRAINT `ShowTeamFeeEntry_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeEntry` ADD CONSTRAINT `ShowTeamFeeEntry_debtorTeamId_fkey` FOREIGN KEY (`debtorTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeEntry` ADD CONSTRAINT `ShowTeamFeeEntry_holderPersonId_fkey` FOREIGN KEY (`holderPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeEntry` ADD CONSTRAINT `ShowTeamFeeEntry_declaredByAccountId_fkey` FOREIGN KEY (`declaredByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeEntry` ADD CONSTRAINT `ShowTeamFeeEntry_declaredByPersonId_fkey` FOREIGN KEY (`declaredByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeEntry` ADD CONSTRAINT `ShowTeamFeeEntry_confirmedByAccountId_fkey` FOREIGN KEY (`confirmedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeEntry` ADD CONSTRAINT `ShowTeamFeeEntry_confirmedByPersonId_fkey` FOREIGN KEY (`confirmedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowTeamFeeEntry` ADD CONSTRAINT `ShowTeamFeeEntry_voidedByAccountId_fkey` FOREIGN KEY (`voidedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowFinancialClosure` ADD CONSTRAINT `ShowFinancialClosure_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `Show`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowFinancialClosure` ADD CONSTRAINT `ShowFinancialClosure_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowFinancialClosure` ADD CONSTRAINT `ShowFinancialClosure_artistPayeePersonId_fkey` FOREIGN KEY (`artistPayeePersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowFinancialClosure` ADD CONSTRAINT `ShowFinancialClosure_artistDocumentId_fkey` FOREIGN KEY (`artistDocumentId`) REFERENCES `PrivateDocument`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ShowFinancialClosure` ADD CONSTRAINT `ShowFinancialClosure_closedByAccountId_fkey` FOREIGN KEY (`closedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowFinancialClosure` ADD CONSTRAINT `ShowFinancialClosure_closedByPersonId_fkey` FOREIGN KEY (`closedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowFinancialClosure` ADD CONSTRAINT `ShowFinancialClosure_reviewOpenedByAccountId_fkey` FOREIGN KEY (`reviewOpenedByAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShowFinancialClosure` ADD CONSTRAINT `ShowFinancialClosure_reviewOpenedByPersonId_fkey` FOREIGN KEY (`reviewOpenedByPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- CHECK constraints E7.3 Financeiro (D04/D05/PF/UX03B)
ALTER TABLE `PrivateDocument`
  ADD CONSTRAINT `PrivateDocument_artist_statement_check`
  CHECK (`kind` <> 'ARTIST_STATEMENT_PDF' OR `showId` IS NOT NULL);

ALTER TABLE `ArtistCareerRule`
  ADD CONSTRAINT `ArtistCareerRule_units_check`
  CHECK (
    (`defaultFeeUnits` IS NULL OR (`defaultFeeUnits` >= 0 AND `defaultFeeUnits` <= 1000000)) AND
    (`defaultCommissionUnits` IS NULL OR (`defaultCommissionUnits` >= 0 AND `defaultCommissionUnits` <= 1000000)) AND
    (`defaultExternalFeeAmountCents` IS NULL OR `defaultExternalFeeAmountCents` >= 0) AND
    (`defaultExternalFeePercentUnits` IS NULL OR (`defaultExternalFeePercentUnits` >= 0 AND `defaultExternalFeePercentUnits` <= 1000000))
  );

ALTER TABLE `DealReceipt`
  ADD CONSTRAINT `DealReceipt_positive_check`
  CHECK (`amountCents` > 0);

ALTER TABLE `DealTeamTransfer`
  ADD CONSTRAINT `DealTeamTransfer_valid_check`
  CHECK (`amountCents` > 0 AND `fromTeamId` <> `toTeamId`);

ALTER TABLE `ShowEconomicTerms`
  ADD CONSTRAINT `ShowEconomicTerms_units_check`
  CHECK (
    (`feeUnits` IS NULL OR (`feeUnits` >= 0 AND `feeUnits` <= 1000000)) AND
    (`commissionUnits` IS NULL OR (`commissionUnits` >= 0 AND `commissionUnits` <= 1000000)) AND
    (`baseFeeCents` IS NULL OR `baseFeeCents` >= 0) AND
    (`logisticsBudgetCents` IS NULL OR `logisticsBudgetCents` >= 0)
  );

ALTER TABLE `ShowObligationPayment`
  ADD CONSTRAINT `ShowObligationPayment_positive_check`
  CHECK (`amountCents` > 0);

ALTER TABLE `ShowTeamFeeRule`
  ADD CONSTRAINT `ShowTeamFeeRule_values_check`
  CHECK (
    (`fixedAmountCents` IS NULL OR `fixedAmountCents` >= 0) AND
    (`percentUnits` IS NULL OR (`percentUnits` >= 0 AND `percentUnits` <= 1000000))
  );

ALTER TABLE `ShowTeamFeeEntry`
  ADD CONSTRAINT `ShowTeamFeeEntry_positive_check`
  CHECK (`amountCents` > 0);

ALTER TABLE `ShowFinancialClosure`
  ADD CONSTRAINT `ShowFinancialClosure_version_check`
  CHECK (`version` >= 1);
