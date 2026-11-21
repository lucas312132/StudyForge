import { BookOpen, ChevronLeft, ChevronRight, CircleQuestionMark, Ellipsis, Repeat, Timer } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { NodeSelect } from "@/components/node-select";
import { Badge, Button, Card, cx, DashboardCard, Empty, Field, inputCls, LinkButton, Notice, PageHeader, Progress } from "@/components/ui";
import { addPlanItem, deletePlanItem, movePlanItem, regeneratePlanAction, setPlanItemStatus } from "@/lib/actions/study";
import { one, q } from "@/lib/db";
import { ensureFreshPlan } from "@/lib/learning/planner";
import { hrefFor, KIND_LABEL } from "@/lib/learning/recommend";
import { nodeOptions, requireProject } from "@/lib/project";
import { addDays, fmtMin, todayISO } from "@/lib/text";

export const metadata = { title: "Planejamento" };

type Item = { id: string; day: string; node_id: string | null; kind: string; minutes: number; reason: string; status: string; manual: boolean; title: string | null; subject: string | null };
const STATUS: Record<string, { label: string; tone: "good" | "neutral" | "warn" | "bad" }> = {
  pending: { label: "Pendente", tone: "neutral" },
  done: { label: "Concluída", tone: "good" },
  skipped: { label: "Pulada", tone: "warn" },
  missed: { label: "Perdida", tone: "bad" },
};
const KIND_ICON = {
  learn: { icon: BookOpen, c: "bg-accent/15 text-accent-2" },
  practice: { icon: CircleQuestionMark, c: "bg-blue/12 text-blue" },
  review: { icon: Repeat, c: "bg-warn/12 text-warn" },
  simulado: { icon: Timer, c: "bg-good/12 text-good" },
} as const;
const br = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", o);
const small = "h-8 px-3 text-xs";

function StatusButton({ id, status, label, variant = "ghost", full }: { id: string; status: string; label: string; variant?: "ghost" | "secondary" | "outline"; full?: boolean }) {
  return (
    <form action={setPlanItemStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <Button variant={variant} className={cx(small, full && "w-full justify-start")}>
        {label}
      </Button>
    </form>
  );
}

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { user, project } = await requireProject();
  await ensureFreshPlan(user.id, project.id);
  const week = Math.max(-8, Math.min(26, Number((await searchParams).week) || 0));
  const start = addDays(todayISO(), week * 7);
  const end = addDays(start, 6);
  const [items, settings, nodes, missed] = await Promise.all([
    q<Item>(
      `SELECT i.id, to_char(i.day,'YYYY-MM-DD') AS day, i.node_id, i.kind, i.minutes, i.reason, i.status, i.manual, n.title, coalesce(p.title, n.title) subject
       FROM plan_items i LEFT JOIN syllabus_nodes n ON n.id=i.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
       WHERE i.user_id=$1 AND i.project_id=$2 AND i.day BETWEEN $3 AND $4 ORDER BY i.day, i.position`,
      [user.id, project.id, start, end],
    ),
    one<{ daily_minutes: number }>(`SELECT daily_minutes FROM user_settings WHERE user_id=$1`, [user.id]),
    nodeOptions(user.id, project.id),
    one<{ n: number }>(`SELECT count(*)::int n FROM plan_items WHERE user_id=$1 AND project_id=$2 AND status='missed' AND day > CURRENT_DATE - 7`, [user.id, project.id]),
  ]);
  if (!nodes.length)
    return (
      <>
        <PageHeader title="Planejamento" />
        <Empty title="Sem edital confirmado" action={<LinkButton href={`/app/projects/${project.id}/import`}>Importar edital</LinkButton>}>
          O plano é montado a partir das disciplinas e pesos do edital.
        </Empty>
      </>
    );
  const days = Array.from({ length: 7 }, (_, k) => addDays(start, k));
  const cap = settings?.daily_minutes ?? 120;
  const today = todayISO();
  const counted = items.filter((i) => i.status !== "skipped");
  const planned = counted.reduce((s, i) => s + i.minutes, 0);
  const doneItems = items.filter((i) => i.status === "done");
  const doneMin = doneItems.reduce((s, i) => s + i.minutes, 0);
  const perDay = days.map((d) => {
    const list = items.filter((i) => i.day === d);
    const live = list.filter((i) => i.status !== "skipped");
    return { d, list, total: live.reduce((s, i) => s + i.minutes, 0), done: list.filter((i) => i.status === "done").reduce((s, i) => s + i.minutes, 0) };
  });
  const barMax = Math.max(cap, ...perDay.map((x) => x.total));

  return (
    <>
      <PageHeader
        title="Planejamento"
        subtitle={`Meta diária: ${cap} min${project.exam_date ? ` · prova em ${fmt(project.exam_date, { day: "2-digit", month: "2-digit", year: "numeric" })}` : ""}. Cada atividade mostra por que foi escolhida.`}
        actions={
          <form action={regeneratePlanAction}>
            <Button variant="secondary">Recalcular plano</Button>
          </form>
        }
      />
      {missed?.n ? (
        <div className="mb-6">
          <Notice tone="warn">
            {missed.n === 1 ? "1 atividade da última semana não foi feita. Ela não se acumula" : `${missed.n} atividades da última semana não foram feitas. Elas não se acumulam`}: o conteúdo voltou para a fila de prioridades e foi redistribuído sem passar da sua meta diária.
          </Notice>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <div className="flex items-center justify-between gap-2 rounded-full border bg-surface p-1.5">
            <Link className="flex h-9 items-center gap-1 rounded-full px-3 text-sm text-muted hover:bg-surface-2 hover:text-fg" href={`/app/plan?week=${week - 1}`}>
              <ChevronLeft className="size-4" aria-hidden /> <span className="max-sm:sr-only">Semana anterior</span>
            </Link>
            <span className="text-sm font-medium tabular-nums">
              {br(start)} – {br(end)}
              {week !== 0 && (
                <Link href="/app/plan" className="ml-2 text-xs font-normal text-accent-2 hover:underline">
                  voltar para hoje
                </Link>
              )}
            </span>
            <Link className="flex h-9 items-center gap-1 rounded-full px-3 text-sm text-muted hover:bg-surface-2 hover:text-fg" href={`/app/plan?week=${week + 1}`}>
              <span className="max-sm:sr-only">Próxima semana</span> <ChevronRight className="size-4" aria-hidden />
            </Link>
          </div>

          {perDay.map(({ d, list, total }) => (
            <section key={d} id={`d-${d}`} className={cx("scroll-mt-24 rounded-3xl border bg-surface p-5", d === today && "border-accent/60")}>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-3">
                  <span className={cx("flex size-10 flex-col items-center justify-center rounded-xl leading-none", d === today ? "bg-accent text-accent-fg" : "bg-surface-2")}>
                    <span className="text-sm font-semibold tabular-nums">{fmt(d, { day: "numeric" })}</span>
                  </span>
                  <span>
                    <span className="block font-medium first-letter:uppercase">{fmt(d, { weekday: "long" })}</span>
                    <span className="block text-xs text-muted">{d === today ? "Hoje" : fmt(d, { month: "long" })}</span>
                  </span>
                </h2>
                <span className={cx("text-sm tabular-nums", total > cap ? "text-warn" : "text-muted")} title={total > cap ? "Acima da meta diária" : undefined}>
                  {total} / {cap} min
                </span>
              </div>
              {!list.length ? (
                <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">Nada planejado (dia livre ou fora dos seus dias de estudo).</p>
              ) : (
                <ul className="space-y-2">
                  {list.map((i) => {
                    const k = KIND_ICON[i.kind as keyof typeof KIND_ICON] ?? KIND_ICON.learn;
                    const open = i.status === "pending" || i.status === "missed";
                    return (
                      <li key={i.id} className={cx("flex flex-wrap items-start gap-3 rounded-2xl bg-surface-2 p-3.5", !open && "opacity-75")}>
                        <span className={cx("flex size-9 shrink-0 items-center justify-center rounded-xl", k.c)} aria-hidden>
                          <k.icon className="size-[18px]" strokeWidth={1.8} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <Link href={hrefFor(i.kind, i.node_id)} className={cx("text-sm font-medium hover:text-accent-2", i.status === "done" && "line-through decoration-muted")}>
                            {i.title ? (i.subject !== i.title ? `${i.subject} › ${i.title}` : i.title) : i.kind === "review" ? "Revisões espaçadas do dia" : "Simulado"}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge tone="accent">{KIND_LABEL[i.kind]}</Badge>
                            <Badge>~{i.minutes} min</Badge>
                            <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge>
                            {i.manual && <Badge>Manual</Badge>}
                          </div>
                          <p className="mt-1.5 text-xs text-muted">{i.reason}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {open ? <StatusButton id={i.id} status="done" label="Concluir" variant="outline" /> : <StatusButton id={i.id} status="pending" label="Desfazer" />}
                          <details className="relative">
                            <summary className="flex size-8 list-none items-center justify-center rounded-full text-muted hover:bg-surface hover:text-fg [&::-webkit-details-marker]:hidden">
                              <Ellipsis className="size-4" aria-hidden />
                              <span className="sr-only">Mais opções de {i.title ?? KIND_LABEL[i.kind]}</span>
                            </summary>
                            <div className="pop-in absolute right-0 z-10 mt-1 w-60 space-y-2 rounded-2xl border bg-surface p-2 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.6)]">
                              {open && <StatusButton id={i.id} status="skipped" label="Pular hoje" full />}
                              <form action={movePlanItem} className="flex items-center gap-1">
                                <input type="hidden" name="id" value={i.id} />
                                <input type="date" name="day" defaultValue={i.day < today ? today : i.day} min={today} aria-label="Nova data" className="h-8 min-w-0 flex-1 rounded-xl border bg-surface-2 px-2 text-xs" />
                                <Button variant="ghost" className={small}>
                                  Mover
                                </Button>
                              </form>
                              <form action={deletePlanItem}>
                                <input type="hidden" name="id" value={i.id} />
                                <Button variant="ghost" className={cx(small, "w-full justify-start text-bad")}>
                                  Remover do plano
                                </Button>
                              </form>
                            </div>
                          </details>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>

        <aside className="space-y-4 xl:sticky xl:top-[92px] xl:self-start">
          <DashboardCard title="Resumo da semana">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-surface-2 p-3">
                <div className="text-[11px] text-muted">Planejado</div>
                <div className="mt-0.5 font-semibold tabular-nums">{fmtMin(planned)}</div>
              </div>
              <div className="rounded-2xl bg-surface-2 p-3">
                <div className="text-[11px] text-muted">Concluído</div>
                <div className="mt-0.5 font-semibold tabular-nums">
                  {doneItems.length}/{counted.length} <span className="text-xs font-normal text-muted">atividades</span>
                </div>
              </div>
            </div>
            <Progress value={planned ? doneMin / planned : 0} tone="good" className="mt-3" />
            {/* Barras por dia: altura = minutos planejados, parte cheia = concluídos. A linha tracejada é a meta diária. */}
            <div className="relative mt-5 flex h-32 items-end justify-between gap-2" role="img" aria-label={`Minutos planejados por dia: ${perDay.map((x) => `${fmt(x.d, { weekday: "short" })} ${x.total}`).join(", ")}`}>
              <div className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-fg/50" style={{ bottom: `${(cap / barMax) * 100}%` }} />
              {perDay.map((x) => (
                <a key={x.d} href={`#d-${x.d}`} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${x.total} min planejados · ${x.done} concluídos`}>
                  <div className="relative w-full max-w-7 overflow-hidden rounded-lg bg-accent/20 transition group-hover:bg-accent/30" style={{ height: `${Math.max(4, (x.total / barMax) * 100)}%` }}>
                    <div className="absolute inset-x-0 bottom-0 bg-accent" style={{ height: `${x.total ? (x.done / x.total) * 100 : 0}%` }} />
                  </div>
                </a>
              ))}
            </div>
            <div className="mt-1.5 flex justify-between gap-2 text-center text-[11px] text-muted">
              {perDay.map((x) => (
                <span key={x.d} className={cx("flex-1", x.d === today && "font-medium text-fg")}>
                  {fmt(x.d, { weekday: "narrow" })}
                </span>
              ))}
            </div>
            <div className="mt-3 flex gap-4 text-[11px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-accent" /> Concluído
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-accent/30" /> Planejado
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 border-t border-dashed border-muted" /> Meta
              </span>
            </div>
          </DashboardCard>

          <Card className="rounded-3xl p-6">
            <h2 className="mb-1 font-medium">Adicionar atividade</h2>
            <p className="mb-4 text-xs text-muted">Atividades manuais e as que você move são preservadas quando o plano é recalculado.</p>
            <ActionForm action={addPlanItem} submit="Adicionar">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Dia">
                  <input type="date" name="day" defaultValue={today} min={today} className={inputCls} required />
                </Field>
                <Field label="Minutos">
                  <input type="number" name="minutes" defaultValue={30} min={5} max={480} className={inputCls} required />
                </Field>
              </div>
              <Field label="Tipo">
                <select name="kind" className={inputCls}>
                  {Object.entries(KIND_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Assunto">
                <NodeSelect options={nodes} topicsOnly empty="(revisão ou simulado)" />
              </Field>
            </ActionForm>
          </Card>
        </aside>
      </div>
    </>
  );
}
