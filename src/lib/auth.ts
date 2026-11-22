import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { one, q } from "./db";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const COOKIE = "sf_session";
const SESSION_DAYS = 30;

export type User = { id: string; email: string; name: string };

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scrypt(password, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

/** Cria a sessão no banco (só o hash do token é guardado) e retorna o token para o cookie. */
export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  await q(`DELETE FROM sessions WHERE expires_at < now()`); // limpeza de sessões vencidas
  await q(`INSERT INTO sessions(token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '${SESSION_DAYS} days')`, [
    sha256(token),
    userId,
  ]);
  return token;
}

export async function startSession(userId: string) {
  const token = await createSession(userId);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await q(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)]);
  jar.delete(COOKIE);
}

export async function userFromToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const row = await one<User>(
    `SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  return row ?? null;
}

export const getUser = cache(async () => userFromToken((await cookies()).get(COOKIE)?.value));

export async function requireUser(): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}
