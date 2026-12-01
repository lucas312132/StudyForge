-- Hora em que o processamento do edital (re)começou: permite detectar versões travadas por reinício do servidor.
ALTER TABLE edital_versions ADD COLUMN processing_started_at timestamptz NOT NULL DEFAULT now();

-- Teto global de IA soma o uso das últimas 24 h de todos os usuários.
CREATE INDEX ai_usage_created_idx ON ai_usage(created_at);

-- Correção do simulado lê as tentativas pelo simulado.
CREATE INDEX question_attempts_simulado_idx ON question_attempts(simulado_id) WHERE simulado_id IS NOT NULL;
