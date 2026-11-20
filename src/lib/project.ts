import { redirect } from "next/navigation";
import { requireUser } from "./auth";
import { one, q } from "./db";

export type Project = { id: string; name: string; exam_date: string | null };

export async function getActiveProject(userId: string): Promise<Project | null> {
  const p = await one<Project>(
    `SELECT p.id, p.name, to_char(p.exam_date,'YYYY-MM-DD') exam_date FROM study_projects p
     LEFT JOIN user_settings s ON s.user_id = p.user_id
     WHERE p.user_id=$1 ORDER BY (p.id = s.active_project_id) DESC NULLS LAST, p.created_at DESC LIMIT 1`,
    [userId],
  );
  return p ?? null;
}

/** Usuário + projeto ativo (com disciplinas confirmadas); redireciona para o passo que falta. */
export async function requireProject() {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  if (!project) redirect("/app/projects");
  return { user, project };
}

export async function listProjects(userId: string) {
  return q<Project>(`SELECT id, name, to_char(exam_date,'YYYY-MM-DD') exam_date FROM study_projects WHERE user_id=$1 ORDER BY created_at DESC`, [userId]);
}

/** Garante que o recurso pertence ao usuário (autorização em toda leitura por id). */
export async function ownedProject(userId: string, projectId: string) {
  return one<Project & { plan_generated_on: string | null }>(
    `SELECT id, name, to_char(exam_date,'YYYY-MM-DD') exam_date, plan_generated_on FROM study_projects WHERE id=$1 AND user_id=$2`,
    [projectId, userId],
  );
}

export type NodeOption = { id: string; kind: string; title: string; subject: string };

/** Disciplinas e assuntos vigentes do projeto, na ordem do edital (para selects e filtros). */
export async function nodeOptions(userId: string, projectId: string) {
  return q<NodeOption>(
    `SELECT n.id, n.kind, n.title, coalesce(p.title, n.title) subject FROM syllabus_nodes n LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
     WHERE n.user_id=$1 AND n.project_id=$2 AND n.removed_in_version_id IS NULL AND n.kind IN ('subject','topic')
     ORDER BY coalesce(p.position, n.position), n.kind='topic', n.position`,
    [userId, projectId],
  );
}
