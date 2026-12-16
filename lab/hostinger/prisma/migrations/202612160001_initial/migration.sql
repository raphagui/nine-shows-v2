CREATE TABLE `LabIdentity` (
    `id` INTEGER NOT NULL,
    `token` VARCHAR(64) NOT NULL,
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci ENGINE=InnoDB;

CREATE TABLE `LabShow` (
    `id` VARCHAR(40) NOT NULL,
    `budgetCents` INTEGER NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `state` VARCHAR(12) NOT NULL DEFAULT 'OPEN',
    CONSTRAINT `LabShow_budget_positive` CHECK (`budgetCents` > 0),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci ENGINE=InnoDB;

CREATE TABLE `LabPayment` (
    `intent` VARCHAR(40) NOT NULL,
    `showId` VARCHAR(40) NOT NULL,
    `cents` INTEGER NOT NULL,
    CONSTRAINT `LabPayment_cents_positive` CHECK (`cents` > 0),
    PRIMARY KEY (`intent`),
    INDEX `LabPayment_showId_idx` (`showId`),
    CONSTRAINT `LabPayment_showId_fkey` FOREIGN KEY (`showId`) REFERENCES `LabShow` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci ENGINE=InnoDB;

CREATE TABLE `LabOutbox` (
    `id` VARCHAR(40) NOT NULL,
    `mode` VARCHAR(20) NOT NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'READY',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `retryAt` DATETIME(3) NOT NULL,
    PRIMARY KEY (`id`),
    INDEX `LabOutbox_status_retryAt_id_idx` (`status`, `retryAt`, `id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci ENGINE=InnoDB;

CREATE TABLE `LabReceipt` (
    `id` VARCHAR(40) NOT NULL,
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci ENGINE=InnoDB;
