import Link from "next/link";
import { Badge, Card, PageHeader } from "@/components/ui";
import { one, q } from "@/lib/db";
import { ensureFreshPlan } from "@/lib/learning/planner";
import { hrefFor, KIND_LABEL } from "@/lib/learning/recommend";
import { nodeOptions, requireProject } from "@/lib/project";
import { Pomodoro } from "./pomodoro";

export const metadata = { title: "Sala de estudos" };

export default async function StudyRoom() {
  const { user, project } = await requireProject();
  await ensureFreshPlan(user.id, project.id);
  const [s, nodes, items, today] = await Promise.all([
    one<{ focus_minutes: number; break_minutes: number }>(`SELECT focus_minutes, break_minutes FROM user_settings WHERE user_id=$1`, [user.id]),
    nodeOptions(user.id, project.id),
    q<{ id: string; kind: string; node_id: string | null; title: string | null; minutes: number; status: string; reason: string }>(
      `SELECT i.id, i.kind, i.node_id, n.title, i.minutes, i.status, i.reason FROM plan_items i LEFT JOIN syllabus_nodes n ON n.id=i.node_id
       WHERE i.user_id=$1 AND i.project_id=$2 AND i.day=CURRENT_DATE ORDER BY i.position`,
      [user.id, project.id],
    ),
    one<{ min: number }>(`SELECT coalesce(sum(minutes),0)::int min FROM study_sessions WHERE user_id=$1 AND ended_at::date=CURRENT_DATE`, [user.id]),
  ]);
  const next = items.find((i) => i.status === "pending" && i.node_id);

  return (
    <div className="mx-auto max-w-3xl space-y-5 animate-in">
      <PageHeader title="Sala de estudos" subtitle={`Hoje você já estudou ${today?.min ?? 0} min. Blocos curtos com pausas reduzem a fadiga e ajudam a fixar.`} />
      <Pomodoro focus={s?.focus_minutes ?? 25} pause={s?.break_minutes ?? 5} nodes={nodes} defaultNode={next?.node_id ?? ""} />
      <Card>
        <h2 className="mb-3 font-medium">Plano de hoje</h2>
        {!items.length ? (
          <p className="text-sm text-muted">
            Nada planejado para hoje. Veja o <Link href="/app/plan" className="underline">planejamento</Link>.
          </p>
        ) : (
          <ul className="divide-y">
            {items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 text-sm">
                <Badge tone={i.status === "done" ? "good" : "accent"}>{KIND_LABEL[i.kind]}</Badge>
                <Link href={hrefFor(i.kind, i.node_id)} className={i.status === "done" ? "flex-1 py-2.5 text-muted line-through" : "flex-1 py-2.5 hover:underline"}>
                  {i.title ?? (i.kind === "review" ? "Revisões espaçadas" : "Simulado")}
                </Link>
                <span className="text-muted">{i.minutes} min</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
