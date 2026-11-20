/**
 * Envio de e-mail transacional pela API HTTP do Resend (sem dependência extra).
 * Sem RESEND_API_KEY: modo desenvolvimento, o conteúdo vai para o log do servidor.
 * Retorna false em falha para o chamador decidir; nunca expõe a chave nem o erro ao usuário.
 */
export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email][modo desenvolvimento] para ${to}: ${subject}\n${text}`);
    return true;
  }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || "StudyForge <onboarding@resend.dev>", to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) console.error(`[email] falha ${r.status} ao enviar "${subject}"`);
    return r.ok;
  } catch (e) {
    console.error(`[email] erro ao enviar "${subject}":`, (e as Error).message);
    return false;
  }
}
