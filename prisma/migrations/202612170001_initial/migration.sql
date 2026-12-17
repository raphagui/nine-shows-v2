CREATE TABLE `Person` (
    `id` CHAR(36) NOT NULL,
    PRIMARY KEY (`id`),
    `name` VARCHAR(160) NOT NULL,
    `inEnvironment` BOOLEAN NOT NULL DEFAULT false,
    INDEX `Person_name_idx` (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Account` (
    `id` CHAR(36) NOT NULL,
    PRIMARY KEY (`id`),
    `personId` CHAR(36) NOT NULL,
    UNIQUE INDEX `Account_personId_key` (`personId`),
    `email` VARCHAR(254) NOT NULL,
    UNIQUE INDEX `Account_email_key` (`email`),
    `passwordHash` VARCHAR(255) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT false,
    `nineAdmin` BOOLEAN NOT NULL DEFAULT false,
    `revision` INTEGER NOT NULL DEFAULT 0
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Organization` (
    `id` CHAR(36) NOT NULL,
    PRIMARY KEY (`id`),
    `name` VARCHAR(160) NOT NULL,
    `participates` BOOLEAN NOT NULL DEFAULT false,
    INDEX `Organization_participates_name_idx` (`participates`, `name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Team` (
    `id` CHAR(36) NOT NULL,
    PRIMARY KEY (`id`),
    `name` VARCHAR(160) NOT NULL,
    `organizationId` CHAR(36) NOT NULL,
    UNIQUE INDEX `Team_organizationId_name_key` (`organizationId`, `name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Artist` (
    `id` CHAR(36) NOT NULL,
    PRIMARY KEY (`id`),
    `name` VARCHAR(160) NOT NULL,
    `personId` CHAR(36) NULL,
    INDEX `Artist_name_idx` (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `TeamArtist` (
    `teamId` CHAR(36) NOT NULL,
    `artistId` CHAR(36) NOT NULL,
    PRIMARY KEY (`teamId`, `artistId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Membership` (
    `personId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NOT NULL,
    `role` ENUM('MANAGER', 'SELLER', 'PRODUCER', 'FINANCE', 'ARTIST') NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    PRIMARY KEY (`personId`, `teamId`, `role`),
    INDEX `Membership_teamId_active_idx` (`teamId`, `active`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ArtistScope` (
    `personId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NOT NULL,
    `role` ENUM('MANAGER', 'SELLER', 'PRODUCER', 'FINANCE', 'ARTIST') NOT NULL,
    `artistId` CHAR(36) NOT NULL,
    PRIMARY KEY (`personId`, `teamId`, `role`, `artistId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Client` (
    `id` CHAR(36) NOT NULL,
    PRIMARY KEY (`id`),
    `teamId` CHAR(36) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `email` VARCHAR(254) NULL,
    `phone` VARCHAR(60) NULL,
    `documentType` VARCHAR(60) NULL,
    `documentNumber` VARCHAR(80) NULL,
    `documentCountry` VARCHAR(80) NULL,
    `country` VARCHAR(80) NULL,
    `region` VARCHAR(100) NULL,
    `city` VARCHAR(120) NULL,
    `postalCode` VARCHAR(30) NULL,
    `street` VARCHAR(180) NULL,
    `addressNumber` VARCHAR(30) NULL,
    `complement` VARCHAR(100) NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    INDEX `Client_teamId_name_idx` (`teamId`, `name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `WalletGrant` (
    `clientId` CHAR(36) NOT NULL,
    `personId` CHAR(36) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    PRIMARY KEY (`clientId`, `personId`),
    INDEX `WalletGrant_personId_active_clientId_idx` (`personId`, `active`, `clientId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Venue` (
    `id` CHAR(36) NOT NULL,
    PRIMARY KEY (`id`),
    `addedByTeamId` CHAR(36) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `country` VARCHAR(80) NULL,
    `region` VARCHAR(100) NULL,
    `city` VARCHAR(120) NULL,
    `postalCode` VARCHAR(30) NULL,
    `street` VARCHAR(180) NULL,
    `addressNumber` VARCHAR(30) NULL,
    `complement` VARCHAR(100) NULL,
    `contactName` VARCHAR(160) NULL,
    `contactPhone` VARCHAR(60) NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    INDEX `Venue_name_idx` (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LegacyIdentity` (
    `namespace` VARCHAR(100) NOT NULL,
    `entity` VARCHAR(32) NOT NULL,
    `externalId` VARCHAR(150) NOT NULL,
    `personId` CHAR(36) NULL,
    `accountId` CHAR(36) NULL,
    `clientId` CHAR(36) NULL,
    `venueId` CHAR(36) NULL,
    `sourceRevision` VARCHAR(100) NOT NULL,
    `reviewedAt` DATETIME(3) NULL,
    PRIMARY KEY (`namespace`, `entity`, `externalId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Session` (
    `tokenHash` CHAR(64) NOT NULL,
    PRIMARY KEY (`tokenHash`),
    `accountId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    INDEX `Session_accountId_idx` (`accountId`),
    INDEX `Session_expiresAt_idx` (`expiresAt`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LoginWindow` (
    `key` CHAR(64) NOT NULL,
    PRIMARY KEY (`key`),
    `window` INTEGER NOT NULL,
    `attempts` INTEGER NOT NULL
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `AuthorityGate` (
    `id` INTEGER NOT NULL,
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `AuditEvent` (
    `id` CHAR(36) NOT NULL,
    PRIMARY KEY (`id`),
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `actorId` CHAR(36) NOT NULL,
    `teamId` CHAR(36) NULL,
    `action` VARCHAR(50) NOT NULL,
    `entity` VARCHAR(30) NOT NULL,
    `entityId` VARCHAR(155) NOT NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `reason` VARCHAR(240) NULL,
    INDEX `AuditEvent_teamId_at_idx` (`teamId`, `at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `HistoricalFact` (
    `id` CHAR(36) NOT NULL,
    PRIMARY KEY (`id`),
    `teamId` CHAR(36) NOT NULL,
    `authorId` CHAR(36) NOT NULL,
    `beneficiaryId` CHAR(36) NULL,
    `subject` VARCHAR(160) NOT NULL,
    `occurredAt` DATE NOT NULL,
    INDEX `HistoricalFact_authorId_occurredAt_idx` (`authorId`, `occurredAt`),
    INDEX `HistoricalFact_beneficiaryId_occurredAt_idx` (`beneficiaryId`, `occurredAt`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Account` ADD CONSTRAINT `Account_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Team` ADD CONSTRAINT `Team_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Artist` ADD CONSTRAINT `Artist_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TeamArtist` ADD CONSTRAINT `TeamArtist_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `TeamArtist` ADD CONSTRAINT `TeamArtist_artistId_fkey` FOREIGN KEY (`artistId`) REFERENCES `Artist` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Membership` ADD CONSTRAINT `Membership_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Membership` ADD CONSTRAINT `Membership_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ArtistScope` ADD CONSTRAINT `ArtistScope_personId_teamId_role_fkey` FOREIGN KEY (`personId`, `teamId`, `role`) REFERENCES `Membership` (`personId`, `teamId`, `role`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ArtistScope` ADD CONSTRAINT `ArtistScope_teamId_artistId_fkey` FOREIGN KEY (`teamId`, `artistId`) REFERENCES `TeamArtist` (`teamId`, `artistId`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Client` ADD CONSTRAINT `Client_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WalletGrant` ADD CONSTRAINT `WalletGrant_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WalletGrant` ADD CONSTRAINT `WalletGrant_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Venue` ADD CONSTRAINT `Venue_addedByTeamId_fkey` FOREIGN KEY (`addedByTeamId`) REFERENCES `Team` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `LegacyIdentity` ADD CONSTRAINT `LegacyIdentity_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `LegacyIdentity` ADD CONSTRAINT `LegacyIdentity_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `LegacyIdentity` ADD CONSTRAINT `LegacyIdentity_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `LegacyIdentity` ADD CONSTRAINT `LegacyIdentity_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Session` ADD CONSTRAINT `Session_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Session` ADD CONSTRAINT `Session_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `AuditEvent` ADD CONSTRAINT `AuditEvent_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `Account` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `AuditEvent` ADD CONSTRAINT `AuditEvent_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HistoricalFact` ADD CONSTRAINT `HistoricalFact_teamId_fkey` FOREIGN KEY (`teamId`) REFERENCES `Team` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HistoricalFact` ADD CONSTRAINT `HistoricalFact_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `Person` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `HistoricalFact` ADD CONSTRAINT `HistoricalFact_beneficiaryId_fkey` FOREIGN KEY (`beneficiaryId`) REFERENCES `Person` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO `AuthorityGate` (`id`) VALUES (1);

-- Cada identidade de origem aponta para um único destino compatível.
ALTER TABLE `LegacyIdentity` ADD CONSTRAINT `LegacyIdentity_entity_target_check` CHECK (
    (`entity` = 'PERSON' AND `personId` IS NOT NULL AND `accountId` IS NULL AND `clientId` IS NULL AND `venueId` IS NULL)
 OR (`entity` = 'ACCOUNT' AND `personId` IS NULL AND `accountId` IS NOT NULL AND `clientId` IS NULL AND `venueId` IS NULL)
 OR (`entity` = 'CLIENT' AND `personId` IS NULL AND `accountId` IS NULL AND `clientId` IS NOT NULL AND `venueId` IS NULL)
 OR (`entity` = 'VENUE' AND `personId` IS NULL AND `accountId` IS NULL AND `clientId` IS NULL AND `venueId` IS NOT NULL)
);
