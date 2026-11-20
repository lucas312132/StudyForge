-- Cache compartilhado de textos oficiais de normas (domínio público: Lei 9.610/98, art. 8º, IV).
-- Não contém dados de usuários: uma norma baixada serve a todos os alunos.
CREATE TABLE legal_texts (
  key text PRIMARY KEY,            -- ex.: lei:8112:1990, cf:1988:1988
  label text NOT NULL,             -- ex.: Lei nº 8.112/1990
  norma_url text NOT NULL,         -- ficha oficial da norma (Câmara dos Deputados — LegIn)
  text_url text NOT NULL,          -- texto atualizado (redação vigente)
  text text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
