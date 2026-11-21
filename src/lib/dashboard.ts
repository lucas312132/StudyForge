import { one, q } from "./db";

/** Minutos estudados por dia no projeto: período atual e o anterior, alinhados dia a dia. */
export async function activitySeries(userId: string, projectId: string, days: number) {
  const rows = await q<{ d: string; dow: number; min: number }>(
    `SELECT to_char(g::date,'YYYY-MM-DD') d, extract(dow FROM g)::int dow,
       coalesce((SELECT sum(minutes) FROM study_sessions s WHERE s.user_id=$1 AND s.project_id=$2 AND s.ended_at::date = g::date),0)::int min
     FROM generate_series(CURRENT_DATE - ($3::int * 2 - 1), CURRENT_DATE, interval '1 day') g ORDER BY g`,
    [userId, projectId, days],
  );
  const previous = rows.slice(0, days);
  const current = rows.slice(days);
  return {
    current: current.map((r) => r.min),
    previous: previous.map((r) => r.min),
    labels: current.map((r) => (days <= 7 ? ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][r.dow] : r.d.slice(8, 10) + "/" + r.d.slice(5, 7))),
    total: current.reduce((a, r) => a + r.min, 0),
    totalPrev: previous.reduce((a, r) => a + r.min, 0),
  };
}

/** Tempo por disciplina no período, com quantos assuntos diferentes foram estudados. */
export async function minutesBySubject(userId: string, projectId: string, days: number) {
  return q<{ id: string; title: string; minutes: number; topics: number }>(
    `SELECT sub.id, sub.title, sum(s.minutes)::int minutes, count(DISTINCT s.node_id)::int topics
     FROM study_sessions s
     JOIN syllabus_nodes n ON n.id=s.node_id
     LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
     LEFT JOIN syllabus_nodes g ON g.id=p.parent_id
     JOIN syllabus_nodes sub ON sub.id = coalesce(g.id, p.id, n.id)
     WHERE s.user_id=$1 AND s.project_id=$2 AND s.ended_at::date > CURRENT_DATE - $3::int
     GROUP BY sub.id, sub.title ORDER BY minutes DESC LIMIT 5`,
    [userId, projectId, days],
  );
}

/** Revisões em dia = cartões que não estão vencidos. null sem cartões (não há o que medir). */
export async function reviewsOnTime(userId: string, projectId: string) {
  const r = await one<{ total: number; due: number }>(
    `SELECT count(*)::int total, count(*) FILTER (WHERE due <= now())::int due FROM flashcards WHERE user_id=$1 AND project_id=$2`,
    [userId, projectId],
  );
  return r?.total ? { value: 1 - r.due / r.total, total: r.total, due: r.due } : null;
}

export type ScheduleItem = { id: string; kind: string; minutes: number; status: string; node_id: string | null; title: string | null; subject: string | null };

/** Atividades do plano num dia. */
export async function scheduleFor(userId: string, projectId: string, day: string) {
  return q<ScheduleItem>(
    `SELECT i.id, i.kind, i.minutes, i.status, i.node_id, n.title, coalesce(p.title, n.title) subject
     FROM plan_items i LEFT JOIN syllabus_nodes n ON n.id=i.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
     WHERE i.user_id=$1 AND i.project_id=$2 AND i.day=$3::date ORDER BY i.position`,
    [userId, projectId, day],
  );
}

/** Plano em dia: das atividades programadas até hoje, quantas foram feitas. null sem plano para medir. */
export async function planAdherence(userId: string, projectId: string) {
  const r = await one<{ total: number; done: number }>(
    `SELECT count(*)::int total, count(*) FILTER (WHERE status='done')::int done FROM plan_items WHERE user_id=$1 AND project_id=$2 AND day <= CURRENT_DATE`,
    [userId, projectId],
  );
  return r?.total ? r.done / r.total : null;
}

/** Dados do edital confirmado do projeto (só o que o documento trouxe) e o tamanho do edital verticalizado. */
export async function projectInfo(projectId: string) {
  const [ed, size] = await Promise.all([
    one<{ exam: { name: string | null; organizer: string | null; institution: string | null; role: string | null } | null }>(
      `SELECT analysis->'exam' exam FROM edital_versions WHERE project_id=$1 AND status='confirmed' ORDER BY version DESC LIMIT 1`,
      [projectId],
    ),
    q<{ id: string; title: string; topics: number }>(
      `SELECT s.id, s.title, (SELECT count(*)::int FROM syllabus_nodes t WHERE t.parent_id=s.id AND t.removed_in_version_id IS NULL) topics
       FROM syllabus_nodes s WHERE s.project_id=$1 AND s.kind='subject' AND s.removed_in_version_id IS NULL
       ORDER BY coalesce(s.question_count,0) * coalesce(s.weight,1) DESC, s.position`,
      [projectId],
    ),
  ]);
  return { exam: ed?.exam ?? null, subjects: size, topics: size.reduce((a, s) => a + (s.topics || 1), 0) };
}
