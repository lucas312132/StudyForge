import fs from "node:fs";
import path from "node:path";

/**
 * Camada mínima de acesso ao Postgres.
 * - DATABASE_URL definido → node-postgres (produção: Supabase/Neon/RDS).
 * - Sem DATABASE_URL → PGlite (Postgres real compilado em WASM) gravado em disco: roda sem instalar nada.
 * Todas as consultas usam parâmetros ($1, $2…) — nunca concatenação de strings.
 */
export interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

interface Db extends Queryable {
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
}

// Datas de estudo ("hoje", sequência, plano) seguem o fuso do aluno, igual no Node e no Postgres.
export const APP_TZ = process.env.APP_TZ || "America/Sao_Paulo";
process.env.TZ ??= APP_TZ;

async function createDb(): Promise<Db> {
  if (process.env.DATABASE_URL) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10, options: `-c timezone=${APP_TZ}` });
    return {
      query: (sql, params) => pool.query(sql, params as unknown[]) as never,
      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await fn({ query: (s, p) => client.query(s, p as unknown[]) as never });
          await client.query("COMMIT");
          return result;
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        } finally {
          client.release();
        }
      },
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR || "./data/pglite";
  if (!dir.startsWith("memory://")) fs.mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  await pg.exec(`SET TIME ZONE '${APP_TZ.replace(/'/g, "")}'`);
  // PGlite tem uma única conexão: serializamos transações para não intercalar comandos.
  let chain: Promise<unknown> = Promise.resolve();
  return {
    query: (sql, params) => pg.query(sql, params) as never,
    transaction(fn) {
      const run = chain.then(() => pg.transaction((tx) => fn({ query: (s, p) => tx.query(s, p) as never })));
      chain = run.catch(() => undefined);
      return run;
    },
  };
}

async function migrate(db: Db) {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const dir = path.join(process.cwd(), "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const { rows } = await db.query<{ name: string }>(`SELECT name FROM schema_migrations`);
  const applied = new Set(rows.map((r) => r.name));
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    await db.transaction(async (tx) => {
      for (const stmt of splitSql(sql)) await tx.query(stmt);
      await tx.query(`INSERT INTO schema_migrations(name) VALUES ($1)`, [file]);
    });
  }
}

// shortcut: split on ";" at line end — enough for our migrations; upgrade if a migration needs functions/DO blocks.
function splitSql(sql: string) {
  return sql
    .split(/;\s*$/m)
    .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
    .filter(Boolean);
}

const g = globalThis as unknown as { __sfDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  g.__sfDb ??= createDb().then(async (db) => {
    await migrate(db);
    return db;
  });
  return g.__sfDb;
}

export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  return (await db.query<T>(sql, params)).rows;
}

export async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(sql, params))[0];
}

export async function tx<T>(fn: (t: Queryable) => Promise<T>): Promise<T> {
  return (await getDb()).transaction(fn);
}
