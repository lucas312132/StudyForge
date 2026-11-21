import { one, q } from "../db";
import { ensureFreshPlan, loadUnits } from "./planner";

export type Recommendation = { title: string; reason: string; href: string; minutes: number; kind: string } | null;

export const hrefFor = (kind: string, nodeId: string | null) =>
  kind === "learn" ? `/app/learn/${nodeId}` : kind === "practice" ? `/app/questions?node=${nodeId}&mode=practice` : kind === "review" ? "/app/reviews" : "/app/simulados";

export const KIND_LABEL: Record<string, string> = { learn: "Aula", practice: "Questões", review: "Revisões", simulado: "Simulado" };

/** "O que preciso estudar agora?": próxima melhor atividade, sempre com justificativa. */
export async function nextActivity(userId: string, projectId: string, available?: number): Promise<Recommendation> {
  await ensureFreshPlan(userId, projectId);
  const due = await one<{ n: number }>(`SELECT count(*)::int n FROM flashcards WHERE user_id=$1 AND project_id=$2 AND due <= now()`, [userId, projectId]);
  if ((due?.n ?? 0) >= 20)
    return { title: `Revisar ${due!.n} cartões vencidos`, reason: "Muitas revisões acumuladas: revisar agora evita que o conteúdo seja esquecido.", href: "/app/reviews", minutes: Math.min(30, Math.ceil(due!.n * 0.75)), kind: "review" };

  const items = await q<{ kind: string; node_id: string | null; minutes: number; reason: string; title: string | null }>(
    `SELECT p.kind, p.node_id, p.minutes, p.reason, n.title FROM plan_items p LEFT JOIN syllabus_nodes n ON n.id=p.node_id
     WHERE p.user_id=$1 AND p.project_id=$2 AND p.day = CURRENT_DATE AND p.status='pending' ORDER BY p.position`,
    [userId, projectId],
  );
  const fit = items.find((i) => !available || i.minutes <= available) ?? items[0];
  if (fit && !(fit.kind === "review" && !due?.n))
    return {
      title: `${KIND_LABEL[fit.kind]}${fit.title ? `: ${fit.title}` : ""}`,
      reason: fit.reason,
      href: hrefFor(fit.kind, fit.node_id),
      minutes: available ? Math.min(available, fit.minutes) : fit.minutes,
      kind: fit.kind,
    };
  if (due?.n) return { title: `Revisar ${due.n} cartões`, reason: "Esses cartões chegaram ao ponto em que você começaria a esquecer.", href: "/app/reviews", minutes: Math.ceil(due.n * 0.75), kind: "review" };

  const units = await loadUnits(userId, projectId);
  const weak = units.find((u) => u.status === "reinforce") ?? units.find((u) => u.status === "not_started") ?? units.find((u) => u.status !== "mastered");
  if (!weak) return null;
  return weak.status === "not_started"
    ? { title: `Aula: ${weak.title}`, reason: "Plano do dia concluído — adiantar um assunto do edital ainda não estudado.", href: hrefFor("learn", weak.id), minutes: 25, kind: "learn" }
    : { title: `Questões: ${weak.title}`, reason: "Plano do dia concluído — praticar o ponto mais fraco.", href: hrefFor("practice", weak.id), minutes: 20, kind: "practice" };
}
