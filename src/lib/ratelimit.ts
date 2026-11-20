import { one } from "./db";

/** Janela fixa guardada no banco: vale para todas as instâncias do app. Uma única instrução atômica. */
export async function rateLimit(key: string, limit: number, windowMs: number) {
  const r = await one<{ n: number }>(
    `INSERT INTO rate_limits(key, n, reset_at) VALUES ($1, 1, now() + make_interval(secs => $2))
     ON CONFLICT (key) DO UPDATE SET
       n = CASE WHEN rate_limits.reset_at < now() THEN 1 ELSE rate_limits.n + 1 END,
       reset_at = CASE WHEN rate_limits.reset_at < now() THEN excluded.reset_at ELSE rate_limits.reset_at END
     RETURNING n`,
    [key, windowMs / 1000],
  );
  // Janelas vencidas não servem mais: limpa de vez em quando (1 a cada ~100 chamadas) para a tabela não crescer sem fim.
  if (Math.random() < 0.01) await one(`DELETE FROM rate_limits WHERE reset_at < now()`);
  return (r?.n ?? 1) <= limit;
}
