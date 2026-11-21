-- Edital com vários cargos: a IA lista os cargos, o usuário escolhe um e só o conteúdo dele é lido.
ALTER TABLE edital_versions ADD COLUMN roles jsonb;
ALTER TABLE edital_versions ADD COLUMN role text;
ALTER TABLE edital_versions DROP CONSTRAINT edital_versions_status_check;
ALTER TABLE edital_versions ADD CONSTRAINT edital_versions_status_check
  CHECK (status IN ('uploaded','processing','choose_role','review','confirmed','error','superseded'));
