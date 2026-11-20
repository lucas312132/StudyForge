import { one, q } from "../db";
import { addDays, todayISO } from "../text";

/** XP premia consistência, revisões, recuperação de esquecidos e melhora real — nunca cliques ou tempo de tela. */
export const XP = {
  dailyConsistency: 20,
  reviewDone: 3,
  recovered: 12, // acertou cartão que havia esquecido (lapso → bom)
  topicImproved: 30,
  topicMastered: 60,
  simuladoDone: 50,
} as const;

export async function awardXp(userId: string, amount: number, reason: string) {
  await q(`INSERT INTO xp_events(user_id, amount, reason) VALUES ($1,$2,$3)`, [userId, amount, reason]);
}

/** Bônus de consistência: uma vez por dia, na primeira atividade real. */
export async function markActiveToday(userId: string) {
  const r = await one(`SELECT 1 FROM xp_events WHERE user_id=$1 AND reason='Dia de estudo' AND created_at::date = CURRENT_DATE`, [userId]);
  if (!r) await awardXp(userId, XP.dailyConsistency, "Dia de estudo");
}

export const levelFor = (xp: number) => {
  const level = Math.floor(Math.sqrt(xp / 100)) + 1;
  const cur = (level - 1) ** 2 * 100;
  const next = level ** 2 * 100;
  return { level, progress: (xp - cur) / (next - cur), toNext: next - xp };
};

export const ACHIEVEMENTS: Record<string, { title: string; desc: string }> = {
  first_lesson: { title: "Primeira aula", desc: "Concluiu a primeira aula" },
  streak_7: { title: "Semana consistente", desc: "7 dias seguidos estudando" },
  reviews_50: { title: "Memória em dia", desc: "50 revisões espaçadas concluídas" },
  questions_100: { title: "Cem questões", desc: "100 questões resolvidas" },
  first_simulado: { title: "Primeiro simulado", desc: "Concluiu um simulado" },
  first_mastered: { title: "Domínio comprovado", desc: "Primeiro assunto dominado" },
  comeback: { title: "Recuperação", desc: "Recuperou 10 cartões esquecidos" },
};

/** Dias consecutivos com atividade real (questões, revisões, sessões), terminando hoje ou ontem. */
export async function streak(userId: string) {
  const rows = await q<{ d: string }>(
    `SELECT DISTINCT to_char(d,'YYYY-MM-DD') d FROM (
       SELECT created_at::date d FROM question_attempts WHERE user_id=$1
       UNION SELECT reviewed_at::date FROM flashcard_reviews WHERE user_id=$1
       UNION SELECT ended_at::date FROM study_sessions WHERE user_id=$1) x
     WHERE d > CURRENT_DATE - 400`,
    [userId],
  );
  const days = new Set(rows.map((r) => r.d));
  let cur = todayISO();
  if (!days.has(cur)) cur = addDays(cur, -1);
  let n = 0;
  while (days.has(cur)) {
    n++;
    cur = addDays(cur, -1);
  }
  return n;
}

export async function checkAchievements(userId: string) {
  const c = await one<{ lessons: number; reviews: number; questions: number; simulados: number; mastered: number; recovered: number }>(
    `SELECT (SELECT count(*)::int FROM lessons WHERE user_id=$1) lessons,
            (SELECT count(*)::int FROM flashcard_reviews WHERE user_id=$1) reviews,
            (SELECT count(*)::int FROM question_attempts WHERE user_id=$1) questions,
            (SELECT count(*)::int FROM simulados WHERE user_id=$1 AND finished_at IS NOT NULL) simulados,
            (SELECT count(*)::int FROM learning_progress WHERE user_id=$1 AND status='mastered') mastered,
            (SELECT count(*)::int FROM flashcard_reviews WHERE user_id=$1 AND state_before=3 AND rating>=3) recovered`,
    [userId],
  );
  if (!c) return;
  const s = await streak(userId);
  const earned = [
    c.lessons >= 1 && "first_lesson",
    s >= 7 && "streak_7",
    c.reviews >= 50 && "reviews_50",
    c.questions >= 100 && "questions_100",
    c.simulados >= 1 && "first_simulado",
    c.mastered >= 1 && "first_mastered",
    c.recovered >= 10 && "comeback",
  ].filter(Boolean) as string[];
  for (const code of earned) await q(`INSERT INTO achievements(user_id, code) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [userId, code]);
}
