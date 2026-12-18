-- E7.2 B-fix (E72-R01): titularidade explícita de equipe em PrivateDocument para isolamento de comprovantes
-- Migração estritamente aditiva; preserva 0001..0005 intactas e realiza backfill apenas quando inequívoco.

ALTER TABLE `PrivateDocument`
  ADD COLUMN `ownerTeamId` CHAR(36) NULL AFTER `showId`;

CREATE INDEX `PrivateDocument_ownerTeamId_showId_kind_idx`
  ON `PrivateDocument`(`ownerTeamId`, `showId`, `kind`);

ALTER TABLE `PrivateDocument`
  ADD CONSTRAINT `PrivateDocument_ownerTeamId_fkey`
  FOREIGN KEY (`ownerTeamId`) REFERENCES `Team`(`id`)
  ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Backfill seguro e inequívoco:
-- 1) Documentos comerciais do acordo (contrato assinado, sinal, minuta PDF) pertencem à equipe do Deal.
UPDATE `PrivateDocument` pd
JOIN `Deal` d ON d.`id` = pd.`dealId`
SET pd.`ownerTeamId` = d.`teamId`
WHERE pd.`kind` <> 'PRODUCTION_PROOF'
  AND pd.`ownerTeamId` IS NULL;

-- 2) Comprovantes de produção: preencher SOMENTE quando todos os ProductionEntry vinculados concordam em um único ownerTeamId.
--    Comprovantes órfãos (sem vínculo) ou ambíguos (>1 equipe vinculada) permanecem ownerTeamId = NULL (acesso negado a não-ADMIN).
UPDATE `PrivateDocument` pd
JOIN (
  SELECT `proofDocumentId`, MIN(`ownerTeamId`) AS `unambiguousTeamId`
  FROM `ProductionEntry`
  WHERE `proofDocumentId` IS NOT NULL
  GROUP BY `proofDocumentId`
  HAVING COUNT(DISTINCT `ownerTeamId`) = 1
) u ON u.`proofDocumentId` = pd.`id`
SET pd.`ownerTeamId` = u.`unambiguousTeamId`
WHERE pd.`kind` = 'PRODUCTION_PROOF'
  AND pd.`ownerTeamId` IS NULL;
