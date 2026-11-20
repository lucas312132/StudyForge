-- Pesquisa automática de materiais: marca quais assuntos já foram pesquisados (mesmo sem resultado).
ALTER TABLE syllabus_nodes ADD COLUMN IF NOT EXISTS researched_at timestamptz;
