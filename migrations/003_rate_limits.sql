-- Limite anti-abuso compartilhado entre instâncias (antes ficava na memória de cada processo).
CREATE TABLE IF NOT EXISTS rate_limits (
  key text PRIMARY KEY,
  n int NOT NULL,
  reset_at timestamptz NOT NULL
);
