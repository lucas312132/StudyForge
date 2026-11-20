import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { NodeSelect } from "@/components/node-select";
import { Badge, Button, Card, Empty, Field, inputCls, LinkButton, Notice, PageHeader } from "@/components/ui";
import { addPlanItem, deletePlanItem, movePlanItem, regeneratePlanAction, setPlanItemStatus } from "@/lib/actions/study";
import { one, q } from "@/lib/db";
import { ensureFreshPlan } from "@/lib/learning/planner";
import { hrefFor, KIND_LABEL } from "@/lib/learning/recommend";
import { nodeOptions, requireProject } from "@/lib/project";
import { addDays, todayISO } from "@/lib/text";

export const metadata = { title: "Planejamento" };

type Item = { id: string; day: string; node_id: string | null; kind: string; minutes: number; reason: string; status: string; manual: boolean; title: string | null; subject: string | null };
const STATUS: Record<string, { label: string; tone: "good" | "neutral" | "warn" | "bad" }> = {
  pending: { label: "Pendente", tone: "neutral" },
  done: { label: "Concluída", tone: "good" },
  skipped: { label: "Pulada", tone: "warn" },
  missed: { label: "Perdida", tone: "bad" },
};
const br = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR");
const weekday = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
const small = "h-8 px-2 text-xs";

function StatusButton({ id, status, label, variant = "ghost", full }: { id: string; status: string; label: string; variant?: "ghost" | "secondary"; full?: boolean }) {
  return (
    <form action={setPlanItemStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <Button variant={variant} className={`${small} ${full ? "w-full justify-start" : ""}`}>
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
      <Empty title="Sem edital confirmado" action={<LinkButton href={`/app/projects/${project.id}/import`}>Importar edital</LinkButton>}>
        O plano é montado a partir das disciplinas e pesos do edital.
      </Empty>
    );
  const days = Array.from({ length: 7 }, (_, k) => addDays(start, k));
  const cap = settings?.daily_minutes ?? 120;
  const today = todayISO();

  return (
    <div className="space-y-5 animate-in">
      <PageHeader
        title="Planejamento"
        subtitle={`Meta diária: ${cap} min${project.exam_date ? ` · prova em ${br(project.exam_date)}` : ""}. Cada atividade mostra por que foi escolhida.`}
        actions={
          <form action={regeneratePlanAction}>
            <Button variant="secondary">Recalcular plano</Button>
          </form>
        }
      />
      {missed?.n ? (
        <Notice tone="warn">
          {missed.n === 1 ? "1 atividade da última semana não foi feita. Ela não se acumula" : `${missed.n} atividades da última semana não foram feitas. Elas não se acumulam`}: o conteúdo voltou para a fila de prioridades e foi redistribuído sem passar da sua meta diária.
        </Notice>
      ) : null}

      <div className="flex items-center justify-between text-sm">
        <Link className="text-muted hover:text-fg" href={`/app/plan?week=${week - 1}`}>
          ← <span className="max-sm:sr-only">Semana </span>anterior
        </Link>
        <span className="font-medium tabular-nums">
          {br(start)} – {br(end)}
        </span>
        <Link className="text-muted hover:text-fg" href={`/app/plan?week=${week + 1}`}>
          Próxima<span className="max-sm:sr-only"> semana</span> →
        </Link>
      </div>

      <div className="space-y-3">
        {days.map((d) => {
          const list = items.filter((i) => i.day === d);
          const total = list.filter((i) => i.status !== "skipped").reduce((s, i) => s + i.minutes, 0);
          return (
            <Card key={d} className={d === today ? "border-accent/60" : undefined}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-medium capitalize">
                  {weekday(d)} {d === today && <Badge tone="accent">Hoje</Badge>}
                </h2>
                <span className={total > cap ? "text-sm text-warn" : "text-sm text-muted"}>
                  {total} / {cap} min
                </span>
              </div>
              {!list.length && <p className="text-sm text-muted">Nada planejado (dia livre ou fora dos seus dias de estudo).</p>}
              <ul className="divide-y">
                {list.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-start gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <Badge tone="accent">{KIND_LABEL[i.kind]}</Badge>
                        <Link href={hrefFor(i.kind, i.node_id)} className="font-medium hover:underline">
                          {i.title ? (i.subject !== i.title ? `${i.subject} › ${i.title}` : i.title) : i.kind === "review" ? "Revisões espaçadas do dia" : "Simulado"}
                        </Link>
                        <span className="text-muted">{i.minutes} min</span>
                        <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge>
                        {i.manual && <Badge>Manual</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-muted">{i.reason}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {i.status === "pending" || i.status === "missed" ? (
                        <StatusButton id={i.id} status="done" label="Concluir" variant="secondary" />
                      ) : (
                        <StatusButton id={i.id} status="pending" label="Desfazer" />
                      )}
                      <details className="group relative">
                        <summary className="flex h-8 list-none items-center rounded-md px-2 text-xs text-muted hover:bg-surface-2 hover:text-fg [&::-webkit-details-marker]:hidden">
                          Mais<span className="sr-only"> opções de {i.title ?? KIND_LABEL[i.kind]}</span>
                        </summary>
                        <div className="absolute right-0 z-10 mt-1 w-56 space-y-2 rounded-lg border bg-surface p-2 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.6)]">
                          {(i.status === "pending" || i.status === "missed") && <StatusButton id={i.id} status="skipped" label="Pular hoje" full />}
                          <form action={movePlanItem} className="flex items-center gap-1">
                            <input type="hidden" name="id" value={i.id} />
                            <input type="date" name="day" defaultValue={i.day < today ? today : i.day} min={today} aria-label="Nova data" className="h-8 min-w-0 flex-1 rounded-md border bg-surface px-1.5 text-xs" />
                            <Button variant="ghost" className={small}>
                              Mover
                            </Button>
                          </form>
                          <form action={deletePlanItem}>
                            <input type="hidden" name="id" value={i.id} />
                            <Button variant="ghost" className={`${small} w-full justify-start text-bad`}>
                              Remover do plano
                            </Button>
                          </form>
                        </div>
                      </details>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>

      <Card>
        <h2 className="mb-3 font-medium">Adicionar atividade manual</h2>
        <ActionForm action={addPlanItem} submit="Adicionar">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Dia">
              <input type="date" name="day" defaultValue={today} min={today} className={inputCls} required />
            </Field>
            <Field label="Tipo">
              <select name="kind" className={inputCls}>
                {Object.entries(KIND_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Minutos">
              <input type="number" name="minutes" defaultValue={30} min={5} max={480} className={inputCls} required />
            </Field>
            <Field label="Assunto">
              <NodeSelect options={nodes} topicsOnly empty="(revisão ou simulado)" />
            </Field>
          </div>
        </ActionForm>
        <p className="mt-2 text-xs text-muted">Atividades manuais e as que você move são preservadas quando o plano é recalculado.</p>
      </Card>
    </div>
  );
}
