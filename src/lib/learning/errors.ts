import { q } from "../db";
import type { SessionItem } from "./session";

export type PendingError = {
  id: string;
  kind: string;
  stem: string;
  options: string[];
  answer: string;
  explanation: string;
  origin: string;
  source_ref: string | null;
  chosen: string;
  topic: string;
  subject: string;
  subject_id: string;
  wrong_at: string;
};

/** Questões cujo último erro ainda não foi seguido de um acerto: o que falta consertar antes da prova. */
export function pendingErrors(userId: string, projectId: string) {
  return q<PendingError>(
    `SELECT DISTINCT ON (qu.id) qu.id, qu.kind, qu.stem, qu.options, qu.answer, qu.explanation, qu.origin, qu.source_ref, a.chosen,
       n.title topic, coalesce(p.title, n.title) subject, coalesce(p.id, n.id) subject_id, to_char(a.created_at,'DD/MM') wrong_at
     FROM question_attempts a JOIN questions qu ON qu.id=a.question_id JOIN syllabus_nodes n ON n.id=qu.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
     WHERE a.user_id=$1 AND qu.project_id=$2 AND qu.kind IN ('mcq','tf') AND NOT a.correct AND n.removed_in_version_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM question_attempts b WHERE b.question_id=qu.id AND b.user_id=$1 AND b.correct AND b.created_at > a.created_at)
     ORDER BY qu.id, a.created_at DESC`,
    [userId, projectId],
  );
}

/** Sessão só com erros pendentes, opcionalmente de uma disciplina. Gabarito e explicação não vão ao navegador antes da resposta. */
export async function errorSession(userId: string, projectId: string, n: number, subjectId?: string): Promise<SessionItem[]> {
  const rows = (await pendingErrors(userId, projectId)).filter((r) => !subjectId || r.subject_id === subjectId);
  return rows.slice(0, n).map((r) => ({
    type: "question",
    topic: r.topic,
    subject: r.subject,
    reason: `Você errou em ${r.wrong_at}`,
    question: { id: r.id, kind: r.kind as "mcq" | "tf", stem: r.stem, options: r.options, origin: r.origin, source_ref: r.source_ref },
  }));
}
