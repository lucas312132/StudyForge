"use server";

import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod/v4";
import type { ActionState } from "@/components/action-form";
import { endSession, hashPassword, sha256, startSession, verifyPassword } from "../auth";
import { one, q, tx } from "../db";
import { sendEmail } from "../email";
import { rateLimit } from "../ratelimit";

// O começo do x-forwarded-for é escrito pelo próprio cliente; o proxy da frente (Cloudflare, nginx) acrescenta o IP real no fim.
const ip = async () => (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";

const SignUp = z.object({
  name: z.string().trim().min(2, "Informe seu nome").max(80),
  email: z.email("E-mail inválido").max(200).transform((e) => e.toLowerCase()),
  password: z.string().min(8, "A senha precisa de ao menos 8 caracteres").max(200),
  consent: z.literal("on", "É preciso aceitar a política de privacidade"),
});

export async function signupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (!(await rateLimit(`signup:${await ip()}`, 10, 10 * 60_000))) return { error: "Muitas tentativas. Aguarde alguns minutos." };
  const p = SignUp.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  if (await one(`SELECT 1 FROM users WHERE email=$1`, [p.data.email])) return { error: "Já existe uma conta com este e-mail." };
  const hash = await hashPassword(p.data.password);
  const userId = await tx(async (t) => {
    const u = (await t.query<{ id: string }>(`INSERT INTO users(email, name, password_hash) VALUES ($1,$2,$3) RETURNING id`, [p.data.email, p.data.name, hash])).rows[0];
    await t.query(`INSERT INTO user_settings(user_id) VALUES ($1)`, [u.id]);
    return u.id;
  });
  await startSession(userId);
  redirect("/app/onboarding");
}

const DUMMY_HASH = `scrypt$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(64).toString("base64")}`;

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!(await rateLimit(`login:${await ip()}:${email}`, 8, 15 * 60_000))) return { error: "Muitas tentativas. Aguarde 15 minutos." };
  const u = await one<{ id: string; password_hash: string }>(`SELECT id, password_hash FROM users WHERE email=$1`, [email]);
  // Sem conta, compara com um hash falso: o tempo de resposta não revela quais e-mails estão cadastrados.
  const ok = await verifyPassword(password, u?.password_hash ?? DUMMY_HASH);
  if (!u || !ok) return { error: "E-mail ou senha incorretos." };
  await startSession(u.id);
  redirect("/app");
}

export async function logoutAction() {
  await endSession();
  redirect("/");
}

export async function forgotAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (!(await rateLimit(`forgot:${await ip()}`, 5, 15 * 60_000))) return { error: "Muitas solicitações. Aguarde alguns minutos." };
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const u = await one<{ id: string }>(`SELECT id FROM users WHERE email=$1`, [email]);
  await q(`DELETE FROM password_resets WHERE expires_at < now() - interval '1 day'`); // limpeza de links vencidos
  if (u) {
    const token = randomBytes(32).toString("base64url");
    await q(`INSERT INTO password_resets(token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [sha256(token), u.id]);
    const link = `${process.env.APP_URL || "http://localhost:3000"}/reset/${token}`;
    // Envio depois da resposta: mesmo conteúdo e mesmo tempo com ou sem conta, não revela quais e-mails existem.
    after(() => sendEmail(
      email,
      "Redefinição de senha · StudyForge",
      `Recebemos um pedido para redefinir a sua senha.

Abra este link em até 1 hora:
${link}

Se não foi você, ignore este e-mail: a senha continua a mesma.`,
      ),
    );
  }
  return { ok: "Se o e-mail estiver cadastrado, enviamos um link de redefinição (válido por 1 hora)." };
}

export async function resetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const token = String(fd.get("token") ?? "");
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) return { error: "A senha precisa de ao menos 8 caracteres." };
  const r = await one<{ user_id: string }>(
    `UPDATE password_resets SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`,
    [sha256(token)],
  );
  if (!r) return { error: "Link inválido ou expirado. Solicite um novo." };
  await q(`UPDATE users SET password_hash=$2 WHERE id=$1`, [r.user_id, await hashPassword(password)]);
  await q(`DELETE FROM sessions WHERE user_id=$1`, [r.user_id]); // encerra sessões antigas
  await q(`DELETE FROM password_resets WHERE user_id=$1`, [r.user_id]); // outros links pendentes deixam de valer
  await startSession(r.user_id);
  redirect("/app");
}

export async function toggleTheme() {
  const jar = await cookies();
  jar.set("sf_theme", jar.get("sf_theme")?.value === "light" ? "dark" : "light", { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
}
