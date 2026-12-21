-- H94-02 · Riders independentes (Técnico e Camarim) por Artista e por Show.
-- Migração estritamente aditiva: artistas e shows pré-existentes preservam o rider técnico intacto
-- e mantêm o rider de camarim nulo (sem inventar conteúdo nem alterar contratos já emitidos).

ALTER TABLE `Artist`
  ADD COLUMN `defaultHospitalityRiderTitle` VARCHAR(160) NULL,
  ADD COLUMN `defaultHospitalityRiderText` TEXT NULL,
  ADD COLUMN `defaultHospitalityRiderRevision` INTEGER NOT NULL DEFAULT 0;

ALTER TABLE `Show`
  ADD COLUMN `hospitalityRiderTitle` VARCHAR(160) NULL,
  ADD COLUMN `hospitalityRiderText` TEXT NULL,
  ADD COLUMN `hospitalityRiderCustomized` BOOLEAN NOT NULL DEFAULT false;
