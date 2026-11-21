import { one, q } from "./db";
import { calibration } from "./learning/analytics";
import type { Project } from "./project";
import { daysBetween, todayISO } from "./text";

export type Notification = { id: string; tone: "accent" | "good" | "warn" | "bad"; text: string; href: string };

/** Avisos do sino: só o que pede ação agora, calculado do banco (nada de aviso de enfeite). */
export async function getNotifications(userId: string, project: Project | null): Promise<Notification[]> {
  const editais = q<{ id: string; project_id: string; name: string; status: string }>(
    `SELECT DISTINCT ON (v.project_id) v.id, v.project_id, p.name, v.status FROM edital_versions v JOIN study_projects p ON p.id=v.project_id
     WHERE v.user_id=$1 ORDER BY v.project_id, v.version DESC`,
    [userId],
  );
  if (!project) return toEditais(await editais);
  const [eds, due, missed, weak, cal] = await Promise.all([
    editais,
    one<{ n: number }>(`SELECT count(*)::int n FROM flashcards WHERE user_id=$1 AND project_id=$2 AND due <= now()`, [userId, project.id]),
    one<{ n: number }>(`SELECT count(*)::int n FROM plan_items WHERE user_id=$1 AND project_id=$2 AND status='missed' AND day > CURRENT_DATE - 7`, [userId, project.id]),
    q<{ id: string; title: string }>(
      `SELECT n.id, n.title FROM learning_progress lp JOIN syllabus_nodes n ON n.id=lp.node_id
       WHERE lp.user_id=$1 AND n.project_id=$2 AND n.removed_in_version_id IS NULL AND lp.status='reinforce' ORDER BY lp.updated_at DESC LIMIT 3`,
      [userId, project.id],
    ),
    calibration(userId, project.id),
  ]);
  const out = toEditais(eds);
  const toExam = project.exam_date ? daysBetween(todayISO(), project.exam_date) : null;
  if (toExam != null && toExam >= 0 && toExam <= 30)
    out.push({ id: "exam", tone: "warn", text: `Faltam ${toExam} dias para a prova: o plano prioriza as disciplinas de maior peso e seus pontos fracos.`, href: "/app/plan" });
  if (due?.n) out.push({ id: "due", tone: "accent", text: `${due.n} revisões vencidas. Revisar no prazo mantém a memória de longo prazo.`, href: "/app/reviews" });
  for (const w of weak) out.push({ id: `weak-${w.id}`, tone: "bad", text: `"${w.title}" precisa de reforço.`, href: `/app/learn/${w.id}` });
  if (cal.overconfident) out.push({ id: "cal", tone: "warn", text: 'Você tem errado questões marcadas como "tenho certeza". Confira os conceitos-chave.', href: "/app/erros" });
  if (missed?.n) out.push({ id: "missed", tone: "warn", text: `${missed.n} atividades não feitas nos últimos 7 dias foram redistribuídas no plano.`, href: "/app/plan" });
  return out;
}

function toEditais(rows: { id: string; project_id: string; name: string; status: string }[]): Notification[] {
  const text: Record<string, [Notification["tone"], string]> = {
    choose_role: ["accent", "escolha o cargo para montar o edital verticalizado"],
    review: ["good", "o edital foi lido e espera a sua conferência"],
    error: ["bad", "a leitura do edital falhou; tente de novo ou envie outro arquivo"],
  };
  return rows
    .filter((r) => text[r.status])
    .map((r) => ({ id: `ed-${r.id}`, tone: text[r.status][0], text: `${r.name}: ${text[r.status][1]}.`, href: `/app/projects/${r.project_id}/review/${r.id}` }));
}
