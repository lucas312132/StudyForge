import { one, q } from "../db";
import { loadUnits } from "./planner";
import { retrievability, type StoredCard } from "./srs";

/** PerformanceAgent (determinístico): indicadores e padrões de erro calculados direto do histórico. */
export async function overview(userId: string, projectId: string) {
  const [time, qs, due, units] = await Promise.all([
    one<{ today: number; week: number }>(
      `SELECT coalesce(sum(minutes) FILTER (WHERE ended_at::date = CURRENT_DATE),0)::int today,
              coalesce(sum(minutes) FILTER (WHERE ended_at > date_trunc('week', now())),0)::int week
       FROM study_sessions WHERE user_id=$1`,
      [userId],
    ),
    one<{ total: number; correct: number }>(
      `SELECT count(*)::int total, count(*) FILTER (WHERE a.correct)::int correct FROM question_attempts a JOIN questions qu ON qu.id=a.question_id WHERE a.user_id=$1 AND qu.project_id=$2`,
      [userId, projectId],
    ),
    one<{ n: number }>(`SELECT count(*)::int n FROM flashcards WHERE user_id=$1 AND project_id=$2 AND due <= now()`, [userId, projectId]),
    loadUnits(userId, projectId),
  ]);
  const bySubject = Object.values(Object.groupBy(units, (u) => u.subjectId)).map((us) => ({
    id: us![0].subjectId,
    title: us![0].subjectTitle,
    mastery: us!.reduce((a, u) => a + u.mastery, 0) / us!.length,
    started: us!.filter((u) => u.status !== "not_started").length,
    total: us!.length,
  }));
  return {
    todayMin: time?.today ?? 0,
    weekMin: time?.week ?? 0,
    questions: qs?.total ?? 0,
    accuracy: qs?.total ? qs.correct / qs.total : null,
    dueReviews: due?.n ?? 0,
    units,
    bySubject,
    overall: units.length ? units.reduce((a, u) => a + u.mastery, 0) / units.length : 0,
    mastered: units.filter((u) => u.status === "mastered").length,
  };
}

export async function weeklyAccuracy(userId: string, projectId: string) {
  const rows = await q<{ wk: string; acc: number; n: number }>(
    `SELECT to_char(date_trunc('week', a.created_at),'DD/MM') wk, round(avg(CASE WHEN a.correct THEN 100 ELSE 0 END))::int acc, count(*)::int n
     FROM question_attempts a JOIN questions qu ON qu.id=a.question_id
     WHERE a.user_id=$1 AND qu.project_id=$2 AND a.created_at > now() - interval '12 weeks'
     GROUP BY date_trunc('week', a.created_at) ORDER BY date_trunc('week', a.created_at)`,
    [userId, projectId],
  );
  return rows;
}

export async function activityByDay(userId: string) {
  return q<{ d: string; v: number }>(
    `SELECT to_char(d,'YYYY-MM-DD') d, sum(v)::int v FROM (
       SELECT ended_at::date d, minutes v FROM study_sessions WHERE user_id=$1
       UNION ALL SELECT created_at::date, 1 FROM question_attempts WHERE user_id=$1
       UNION ALL SELECT reviewed_at::date, 1 FROM flashcard_reviews WHERE user_id=$1) x
     WHERE d > CURRENT_DATE - 90 GROUP BY d`,
    [userId],
  );
}

export async function minutesByDay(userId: string) {
  return q<{ d: string; min: number }>(
    `SELECT to_char(g::date,'DD/MM') d, coalesce((SELECT sum(minutes) FROM study_sessions s WHERE s.user_id=$1 AND s.ended_at::date = g::date),0)::int min
     FROM generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day') g ORDER BY g`,
    [userId],
  );
}

/** Metacognição: compara confiança declarada com acerto real. */
export async function calibration(userId: string, projectId: string) {
  const rows = await q<{ confidence: number; n: number; acc: number }>(
    `SELECT a.confidence, count(*)::int n, avg(CASE WHEN a.correct THEN 1 ELSE 0 END)::float acc
     FROM question_attempts a JOIN questions qu ON qu.id=a.question_id
     WHERE a.user_id=$1 AND qu.project_id=$2 AND a.confidence IS NOT NULL GROUP BY a.confidence ORDER BY a.confidence`,
    [userId, projectId],
  );
  const high = rows.find((r) => r.confidence === 3);
  const overconfident = !!high && high.n >= 5 && high.acc < 0.7;
  return { rows, overconfident };
}

/** Padrões de erro: conceitos e assuntos com mais erros recentes + autoavaliação × desempenho. */
export async function errorPatterns(userId: string, projectId: string) {
  const [concepts, illusion] = await Promise.all([
    q<{ concept: string; topic: string; node_id: string; wrong: number; total: number }>(
      `SELECT qu.concept, n.title topic, n.id node_id, count(*) FILTER (WHERE NOT a.correct)::int wrong, count(*)::int total
       FROM question_attempts a JOIN questions qu ON qu.id=a.question_id JOIN syllabus_nodes n ON n.id=a.node_id
       WHERE a.user_id=$1 AND qu.project_id=$2 AND a.created_at > now() - interval '30 days' AND qu.concept <> ''
       GROUP BY qu.concept, n.title, n.id HAVING count(*) FILTER (WHERE NOT a.correct) >= 2 ORDER BY wrong DESC LIMIT 8`,
      [userId, projectId],
    ),
    q<{ title: string; node_id: string; self_rating: number; acc: number }>(
      `SELECT n.title, n.id node_id, lp.self_rating,
         (SELECT avg(CASE WHEN correct THEN 1 ELSE 0 END)::float FROM question_attempts a WHERE a.node_id=n.id AND a.user_id=$1) acc
       FROM learning_progress lp JOIN syllabus_nodes n ON n.id=lp.node_id
       WHERE lp.user_id=$1 AND n.project_id=$2 AND lp.self_rating >= 4`,
      [userId, projectId],
    ),
  ]);
  return { concepts, falseConfidence: illusion.filter((i) => i.acc != null && i.acc < 0.6) };
}

export async function retentionEstimate(userId: string, projectId: string) {
  const cards = await q<{ fsrs: StoredCard }>(`SELECT fsrs FROM flashcards WHERE user_id=$1 AND project_id=$2`, [userId, projectId]);
  const rs = cards.map((c) => retrievability(c.fsrs)).filter((r): r is number => r != null);
  return { cards: cards.length, reviewed: rs.length, avg: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null };
}
