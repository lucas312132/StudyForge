import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { SettingsFields, type SettingsRow } from "@/components/settings-fields";
import {
  Card,
  Field,
  inputCls,
  PageHeader,
  Stat,
} from "@/components/ui";
import { deleteAccount, saveSettings } from "@/lib/actions/study";
import { aiEnabled } from "@/lib/ai/provider";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { ExportButton } from "./export-button";

export const metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [s, usage, byAgent] = await Promise.all([
    one<SettingsRow>(`SELECT * FROM user_settings WHERE user_id=$1`, [user.id]),
    one<{ today: number; month: number; cost: string }>(
      `SELECT coalesce(sum(input_tokens+output_tokens) FILTER (WHERE created_at::date=CURRENT_DATE),0)::int today,
              coalesce(sum(input_tokens+output_tokens) FILTER (WHERE created_at > date_trunc('month', now())),0)::int AS month,
              coalesce(sum(cost_usd) FILTER (WHERE created_at > date_trunc('month', now())),0)::text cost
       FROM ai_usage WHERE user_id=$1`,
      [user.id],
    ),
    q<{ agent: string; calls: number; tokens: number }>(
      `SELECT agent, count(*)::int calls, sum(input_tokens+output_tokens)::int tokens FROM ai_usage WHERE user_id=$1 AND created_at > date_trunc('month', now()) GROUP BY agent ORDER BY tokens DESC`,
      [user.id],
    ),
  ]);
  const limit = Number(process.env.AI_DAILY_TOKEN_LIMIT ?? 400000);

  return (
    <div className="mx-auto max-w-3xl space-y-5 animate-in">
      <PageHeader title="Configurações" subtitle={user.email} />

      <Card>
        <h2 className="mb-4 font-medium">Rotina e metas</h2>
        <ActionForm action={saveSettings} submit="Salvar">
          <SettingsFields s={s!} />
        </ActionForm>
      </Card>

      {aiEnabled() && (
        <Card className="space-y-3">
          <h2 className="font-medium">Uso de IA</h2>
          <div className="grid grid-cols-3 gap-3">
            <Stat
              label="Tokens hoje"
              value={(usage?.today ?? 0).toLocaleString("pt-BR")}
              hint={`Limite diário: ${limit.toLocaleString("pt-BR")}`}
            />
            <Stat
              label="Tokens no mês"
              value={(usage?.month ?? 0).toLocaleString("pt-BR")}
            />
            <Stat
              label="Custo estimado no mês"
              value={`US$ ${Number(usage?.cost ?? 0).toFixed(2)}`}
            />
          </div>
          {byAgent.length > 0 && (
            <ul className="text-sm text-muted">
              {byAgent.map((a) => (
                <li key={a.agent}>
                  {a.agent}: {a.calls} chamadas ·{" "}
                  {a.tokens.toLocaleString("pt-BR")} tokens
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="font-medium">Seus dados (LGPD)</h2>
        <p className="text-sm text-muted">
          Você pode baixar uma cópia de tudo o que guardamos sobre você.
          Detalhes na{" "}
          <Link href="/privacy" className="underline">
            política de privacidade
          </Link>
          .
        </p>
        <ExportButton />
      </Card>

      <Card className="space-y-3 border-bad/40">
        <h2 className="font-medium text-bad">Excluir conta</h2>
        <p className="text-sm text-muted">
          Apaga definitivamente a conta, projetos, editais enviados, histórico
          de estudo e registros de uso. Não pode ser desfeito.
        </p>
        <ActionForm
          action={deleteAccount}
          submit="Excluir minha conta e todos os dados"
          variant="danger"
        >
          <Field label={`Digite ${user.email} para confirmar`}>
            <input
              name="confirm"
              autoComplete="off"
              className={inputCls}
              required
            />
          </Field>
        </ActionForm>
      </Card>
    </div>
  );
}
