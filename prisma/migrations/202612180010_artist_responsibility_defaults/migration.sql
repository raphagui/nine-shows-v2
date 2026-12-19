-- H77-01 / V80: padrões explícitos para novas apresentações, sem retroagir Shows existentes.
ALTER TABLE `Artist`
    ADD COLUMN `defaultProductionMode` ENUM('UNASSIGNED', 'INTERNAL', 'EXTERNAL', 'NONE') NOT NULL DEFAULT 'UNASSIGNED',
    ADD COLUMN `defaultProductionTeamId` CHAR(36) NULL,
    ADD COLUMN `defaultProducerPersonId` CHAR(36) NULL,
    ADD COLUMN `defaultFinanceMode` ENUM('UNASSIGNED', 'INTERNAL', 'EXTERNAL', 'NONE') NOT NULL DEFAULT 'UNASSIGNED',
    ADD COLUMN `defaultFinanceTeamId` CHAR(36) NULL,
    ADD COLUMN `defaultResponsibilityRevision` INTEGER NOT NULL DEFAULT 0;

ALTER TABLE `Artist` ADD CONSTRAINT `Artist_defaultProductionTeamId_fkey` FOREIGN KEY (`defaultProductionTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Artist` ADD CONSTRAINT `Artist_defaultProducerPersonId_fkey` FOREIGN KEY (`defaultProducerPersonId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Artist` ADD CONSTRAINT `Artist_defaultFinanceTeamId_fkey` FOREIGN KEY (`defaultFinanceTeamId`) REFERENCES `Team`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
