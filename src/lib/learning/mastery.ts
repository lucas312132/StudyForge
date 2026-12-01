import { q } from "../db";
import { retrievability, type StoredCard } from "./srs";
import { todayISO } from "../text";

export type Status = "not_started" | "learning" | "reviewing" | "developing" | "mastered" | "reinforce";

export const STATUS_LABEL: Record<Status, string> = {
  not_started: "Não iniciado",
  learning: "Em aprendizado",
  reviewing: "Em revisão",
  developing: "Em desenvolvimento",
  mastered: "Dominado",
  reinforce: "Necessita reforço",
};

export type MasteryInput = {
  attempts: { correct: boolean; at: Date }[]; // mais recentes primeiro
  lessonsSeen: number;
  avgRetrievability: number | null;
};

/**
 * Domínio nunca vem de leitura: só de desempenho em questões, espalhado no tempo, e retenção estimada (FSRS).
 * Precisão ponderada pelas últimas 10 tentativas (as mais recentes pesam mais).
 */
export function computeMastery({ attempts, lessonsSeen, avgRetrievability }: MasteryInput): { status: Status; mastery: number; accuracy: number | null } {
  const n = attempts.length;
  if (!n) return { status: lessonsSeen ? "learning" : "not_started", mastery: 0, accuracy: null };
  const recent = attempts.slice(0, 10);
  let wSum = 0;
  let acc = 0;
  recent.forEach((a, i) => {
    const w = 1 / (1 + i * 0.25);
    wSum += w;
    acc += w * (a.correct ? 1 : 0);
  });
  const accuracy = acc / wSum;
  const days = new Set(attempts.map((a) => todayISO(a.at))).size; // dia no fuso do app, não em UTC
  const retention = avgRetrievability ?? 1;
  const mastery = Math.round(accuracy * Math.min(1, n / 5) * retention * 100) / 100;

  let status: Status;
  if (n < 3) status = "learning";
  else if (accuracy < 0.5) status = "reinforce";
  else if (accuracy < 0.75) status = "developing";
  else if (n >= 5 && accuracy >= 0.85 && days >= 2 && retention >= 0.8) status = "mastered";
  else status = "reviewing";
  return { status, mastery, accuracy };
}

/** Recalcula e persiste o progresso de um assunto. Retorna o status anterior e o novo. */
export async function recomputeProgress(userId: string, nodeId: string) {
  const [attempts, cards, prev] = await Promise.all([
    q<{ correct: boolean; created_at: Date }>(
      `SELECT correct, created_at FROM question_attempts WHERE user_id=$1 AND node_id=$2 ORDER BY created_at DESC LIMIT 30`,
      [userId, nodeId],
    ),
    q<{ fsrs: StoredCard }>(`SELECT fsrs FROM flashcards WHERE user_id=$1 AND node_id=$2`, [userId, nodeId]),
    q<{ status: Status; lessons_seen: number }>(`SELECT status, lessons_seen FROM learning_progress WHERE user_id=$1 AND node_id=$2`, [userId, nodeId]),
  ]);
  const rs = cards.map((c) => retrievability(c.fsrs)).filter((r): r is number => r != null);
  const result = computeMastery({
    attempts: attempts.map((a) => ({ correct: a.correct, at: new Date(a.created_at) })),
    lessonsSeen: prev[0]?.lessons_seen ?? 0,
    avgRetrievability: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
  });
  await q(
    `INSERT INTO learning_progress(user_id, node_id, status, mastery, last_studied_at, updated_at) VALUES ($1,$2,$3,$4,now(),now())
     ON CONFLICT (user_id, node_id) DO UPDATE SET status=$3, mastery=$4, last_studied_at=now(), updated_at=now()`,
    [userId, nodeId, result.status, result.mastery],
  );
  return { before: prev[0]?.status ?? "not_started", after: result.status, accuracy: result.accuracy };
}

export const STATUS_RANK: Record<Status, number> = { not_started: 0, reinforce: 1, learning: 2, developing: 3, reviewing: 4, mastered: 5 };
