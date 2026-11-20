import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Verificação de saúde para a hospedagem: 200 se o app e o banco respondem, 503 se não. Não expõe detalhes. */
export async function GET() {
  try {
    await q("SELECT 1");
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
