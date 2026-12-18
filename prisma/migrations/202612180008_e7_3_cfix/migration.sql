-- E7.3 C-fix (V67 CF03: ADV17 resolução econômica explícita de cancelados e RF-04 cobertura explícita de déficit) - migração estritamente aditiva

-- AlterTable
ALTER TABLE `ShowEconomicTerms`
  ADD COLUMN `canceledTermsConfirmed` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `canceledFeeCents` BIGINT NULL,
  ADD COLUMN `canceledCommissionCents` BIGINT NULL;

-- AlterTable
ALTER TABLE `ShowObligationPayment`
  ADD COLUMN `coverageKind` ENUM('NONE', 'COMPANY_ABSORPTION', 'THIRD_PARTY_ADVANCE') NOT NULL DEFAULT 'NONE',
  ADD COLUMN `coverageCents` BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN `coveragePayerPersonId` CHAR(36) NULL,
  ADD COLUMN `coveragePayerName` VARCHAR(160) NULL;

-- CreateIndex
CREATE INDEX `ShowObligationPayment_coveragePayerPersonId_idx` ON `ShowObligationPayment`(`coveragePayerPersonId`);

-- AddForeignKey
ALTER TABLE `ShowObligationPayment` ADD CONSTRAINT `ShowObligationPayment_coveragePayerPersonId_fkey` FOREIGN KEY (`coveragePayerPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraints E7.3 C-fix
ALTER TABLE `ShowEconomicTerms`
  ADD CONSTRAINT `ShowEconomicTerms_canceled_check`
  CHECK (
    (`canceledFeeCents` IS NULL OR `canceledFeeCents` >= 0) AND
    (`canceledCommissionCents` IS NULL OR `canceledCommissionCents` >= 0)
  );

ALTER TABLE `ShowObligationPayment`
  ADD CONSTRAINT `ShowObligationPayment_coverage_check`
  CHECK (`coverageCents` >= 0 AND `coverageCents` <= `amountCents`);
