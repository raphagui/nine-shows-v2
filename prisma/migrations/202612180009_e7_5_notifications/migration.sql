-- E7.5 Notificações internas contextuais (V69 NT01-NT05 / D09.2) - migração estritamente aditiva

-- CreateTable
CREATE TABLE `NotificationRead` (
    `id` CHAR(36) NOT NULL,
    `personId` CHAR(36) NOT NULL,
    `eventKey` VARCHAR(180) NOT NULL,
    `readAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `NotificationRead_personId_readAt_idx`(`personId`, `readAt`),
    UNIQUE INDEX `NotificationRead_personId_eventKey_key`(`personId`, `eventKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `NotificationDelivery` (
    `id` CHAR(36) NOT NULL,
    `eventKey` VARCHAR(180) NOT NULL,
    `personId` CHAR(36) NOT NULL,
    `channel` ENUM('EMAIL_MOCK') NOT NULL DEFAULT 'EMAIL_MOCK',
    `subject` VARCHAR(160) NOT NULL,
    `linkPath` VARCHAR(200) NOT NULL,
    `status` ENUM('PENDING', 'SENT_MOCK', 'FAILED', 'SKIPPED_REVOKED') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastError` VARCHAR(240) NULL,
    `payload` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `sentAt` DATETIME(3) NULL,

    INDEX `NotificationDelivery_personId_status_idx`(`personId`, `status`),
    INDEX `NotificationDelivery_status_updatedAt_idx`(`status`, `updatedAt`),
    UNIQUE INDEX `NotificationDelivery_eventKey_personId_channel_key`(`eventKey`, `personId`, `channel`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `NotificationRead` ADD CONSTRAINT `NotificationRead_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `NotificationDelivery` ADD CONSTRAINT `NotificationDelivery_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraint
ALTER TABLE `NotificationDelivery`
  ADD CONSTRAINT `NotificationDelivery_attempts_check`
  CHECK (`attempts` >= 0);
