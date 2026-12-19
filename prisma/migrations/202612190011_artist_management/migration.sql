-- A08: vínculos comerciais adicionais não transferem a gestão. Somente a equipe
-- única é inequívoca no acervo. Não reclassificar apresentações já existentes.
ALTER TABLE Artist
  ADD managementTeamId CHAR(36) NULL,
  ADD managementRevision INT NOT NULL DEFAULT 0,
  ADD CONSTRAINT Artist_managementTeamId_fkey FOREIGN KEY (managementTeamId)
    REFERENCES Team(id) ON DELETE RESTRICT ON UPDATE CASCADE;
UPDATE Artist a JOIN (
  SELECT artistId, MIN(teamId) AS soleTeam FROM TeamArtist
  GROUP BY artistId HAVING COUNT(*) = 1
) oneTeam ON oneTeam.artistId = a.id SET a.managementTeamId = oneTeam.soleTeam;
-- Novas vendas de artistas sem gestão identificada continuam possíveis.
-- A04: guardar o dia civil da confirmação sem reescrever nenhum fato anterior.
ALTER TABLE `Show` MODIFY artistTeamId CHAR(36) NULL, ADD confirmedCivilDate CHAR(10) NULL;

-- S45: materializar somente na coluna nova a referência UTC usada pelo motor
-- anterior quando já houve baixa/fechamento. Termos e snapshots têm precedência.
UPDATE `Show` s SET s.confirmedCivilDate = DATE_FORMAT(s.confirmedAt, '%Y-%m-%d')
WHERE s.confirmedAt IS NOT NULL AND (
 EXISTS (SELECT 1 FROM ShowObligationPayment p WHERE p.showId = s.id)
 OR EXISTS (SELECT 1 FROM ShowFinancialClosure c WHERE c.showId = s.id)
);
