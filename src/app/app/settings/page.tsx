import { CalendarClock, Download, Moon, Palette, Sparkles, Sun, Trash2 } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { SettingsFields, type SettingsRow } from "@/components/settings-fields";
import { cx, Field, Inset, inputCls, PageHeader, ProgressRing } from "@/components/ui";
import { toggleTheme } from "@/lib/actions/auth";
import { deleteAccount, saveSettings } from "@/lib/actions/study";
import { AI_DAILY_TOKEN_LIMIT, aiEnabled } from "@/lib/ai/provider";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { initials } from "@/lib/text";
import { ExportButton } from "./export-button";

export const metadata = { title: "Configurações" };

const box = "scroll-mt-24 rounded-3xl border bg-surface p-6";
const h2 = "mb-4 flex items-center gap-2 font-medium";

export default async function SettingsPage() {
  const user = await requireUser();
  const [s, usage, byAgent, jar] = await Promise.all([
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
    cookies(),
  ]);
  const limit = AI_DAILY_TOKEN_LIMIT;
  const dark = jar.get("sf_theme")?.value !== "light";
  const ai = aiEnabled();
  const sections = [
    { id: "rotina", label: "Rotina e metas", icon: CalendarClock },
    { id: "aparencia", label: "Aparência", icon: Palette },
    ...(ai ? [{ id: "ia", label: "Uso de IA", icon: Sparkles }] : []),
    { id: "dados", label: "Seus dados", icon: Download },
    { id: "conta", label: "Excluir conta", icon: Trash2 },
  ];

  return (
    <>
      <PageHeader title="Configurações" subtitle="Sua rotina de estudo, aparência, uso de IA e seus dados." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-[92px] lg:self-start">
          <div className="flex items-center gap-3 rounded-3xl border bg-surface p-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-fg">{initials(user.name)}</span>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{user.name}</div>
              <div className="truncate text-xs text-muted">{user.email}</div>
            </div>
          </div>
          <nav aria-label="Seções" className="flex gap-1 overflow-x-auto rounded-3xl border bg-surface p-2 lg:flex-col">
            {sections.map((x) => (
              <a
                key={x.id}
                href={"#" + x.id}
                className={cx("flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-fg", x.id === "conta" && "hover:text-bad")}
              >
                <x.icon className="size-4" strokeWidth={1.8} aria-hidden /> {x.label}
              </a>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 space-y-6">
          <section id="rotina" className={box}>
            <h2 className={h2}>
              <CalendarClock className="size-[18px] text-accent-2" strokeWidth={1.8} aria-hidden /> Rotina e metas
            </h2>
            <ActionForm action={saveSettings} submit="Salvar">
              <SettingsFields s={s!} />
            </ActionForm>
          </section>

          <section id="aparencia" className={box}>
            <h2 className={h2}>
              <Palette className="size-[18px] text-accent-2" strokeWidth={1.8} aria-hidden /> Aparência
            </h2>
            {/* O tema ativo não envia nada; o outro alterna (mesma ação do cabeçalho). */}
            <form action={toggleTheme} className="grid max-w-md grid-cols-2 gap-3">
              {[
                { d: true, label: "Escuro", icon: Moon },
                { d: false, label: "Claro", icon: Sun },
              ].map((t) => {
                const on = t.d === dark;
                return (
                  <button
                    key={t.label}
                    type={on ? "button" : "submit"}
                    aria-pressed={on}
                    className={cx("flex items-center gap-3 rounded-2xl border p-4 text-left text-sm transition", on ? "border-accent bg-accent/10" : "hover:border-accent/50")}
                  >
                    <span className={cx("flex size-9 items-center justify-center rounded-xl", on ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted")}>
                      <t.icon className="size-4" aria-hidden />
                    </span>
                    <span className="font-medium">{t.label}</span>
                  </button>
                );
              })}
            </form>
          </section>

          {ai && (
            <section id="ia" className={box}>
              <h2 className={h2}>
                <Sparkles className="size-[18px] text-accent-2" strokeWidth={1.8} aria-hidden /> Uso de IA
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
                <ProgressRing value={limit ? Math.min(1, (usage?.today ?? 0) / limit) : null} label="do limite diário" tone="accent" />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {[
                    { l: "Tokens hoje", v: (usage?.today ?? 0).toLocaleString("pt-BR"), h: `limite ${limit.toLocaleString("pt-BR")}` },
                    { l: "Tokens no mês", v: (usage?.month ?? 0).toLocaleString("pt-BR") },
                    { l: "Custo estimado no mês", v: `US$ ${Number(usage?.cost ?? 0).toFixed(2)}` },
                  ].map((x) => (
                    <Inset key={x.l} className="p-3">
                      <div className="text-[11px] text-muted">{x.l}</div>
                      <div className="mt-0.5 font-semibold tabular-nums">{x.v}</div>
                      {x.h && <div className="text-[11px] text-muted">{x.h}</div>}
                    </Inset>
                  ))}
                </div>
              </div>
              {byAgent.length > 0 && (
                <ul className="mt-4 divide-y divide-border/60 rounded-2xl bg-surface-2 px-4 text-sm">
                  {byAgent.map((a) => (
                    <li key={a.agent} className="flex justify-between gap-3 py-2.5">
                      <span>{a.agent}</span>
                      <span className="text-muted tabular-nums">
                        {a.calls} chamadas · {a.tokens.toLocaleString("pt-BR")} tokens
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section id="dados" className={box}>
            <h2 className={h2}>
              <Download className="size-[18px] text-accent-2" strokeWidth={1.8} aria-hidden /> Seus dados (LGPD)
            </h2>
            <p className="mb-4 text-sm text-muted">
              Você pode baixar uma cópia de tudo o que guardamos sobre você. Detalhes na{" "}
              <Link href="/privacy" className="underline">
                política de privacidade
              </Link>
              .
            </p>
            <ExportButton />
          </section>

          <section id="conta" className={cx(box, "border-bad/40")}>
            <h2 className={cx(h2, "text-bad")}>
              <Trash2 className="size-[18px]" strokeWidth={1.8} aria-hidden /> Excluir conta
            </h2>
            <p className="mb-4 text-sm text-muted">Apaga definitivamente a conta, projetos, editais enviados, histórico de estudo e registros de uso. Não pode ser desfeito.</p>
            <ActionForm action={deleteAccount} submit="Excluir minha conta e todos os dados" variant="danger">
              <Field label={`Digite ${user.email} para confirmar`}>
                <input name="confirm" autoComplete="off" className={inputCls} required />
              </Field>
            </ActionForm>
          </section>
        </div>
      </div>
    </>
  );
}
