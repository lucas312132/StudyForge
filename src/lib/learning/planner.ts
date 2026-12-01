import { one, q, tx } from "../db";
import { addDays, daysBetween, todayISO } from "../text";
import type { Status } from "./mastery";

export type Unit = {
  id: string;
  subjectId: string;
  subjectTitle: string;
  title: string;
  weight: number; // peso relativo da disciplina (0..1)
  status: Status;
  mastery: number;
  accuracy: number | null;
};

export type PlanInput = {
  today: string;
  examDate: string | null;
  dailyMinutes: number;
  studyDays: number[];
  focusMinutes: number;
  units: Unit[];
  dueReviews: number;
  horizonDays?: number;
};

export type PlanItem = { day: string; nodeId: string | null; kind: "learn" | "practice" | "review" | "simulado"; minutes: number; reason: string; position: number };

const BOOST: Record<Status, number> = { reinforce: 1.6, learning: 1.25, developing: 1.15, not_started: 1, reviewing: 0.55, mastered: 0.2 };

/**
 * PlannerAgent (determinístico): distribui a carga diária respeitando a disponibilidade declarada.
 * - Nunca agenda mais minutos do que o dia comporta → não acumula tarefas impossíveis.
 * - Revisões FSRS vêm primeiro; depois blocos intercalados (disciplinas alternadas).
 * - Prioridade = peso da disciplina × necessidade (1 − domínio) × situação do assunto.
 * - Perto da prova: foco em peso alto e pontos fracos; nos últimos 3 dias, nada de conteúdo novo.
 */
export function buildPlan(p: PlanInput): PlanItem[] {
  const horizon = p.horizonDays ?? 14;
  const items: PlanItem[] = [];
  const block = Math.max(15, Math.min(p.focusMinutes, p.dailyMinutes));
  const score = new Map<string, number>();
  const state = new Map<string, Status>();
  for (const u of p.units) {
    score.set(u.id, (0.35 + u.weight) * (1.05 - u.mastery) * BOOST[u.status]);
    state.set(u.id, u.status);
  }
  const studied = p.units.filter((u) => u.status !== "not_started").length;

  let studyDayIndex = 0;
  for (let d = 0; d < horizon; d++) {
    const day = addDays(p.today, d);
    const dow = new Date(day + "T12:00:00").getDay();
    if (!p.studyDays.includes(dow)) continue;
    const toExam = p.examDate ? daysBetween(day, p.examDate) : null;
    if (toExam != null && toExam < 0) break;
    let budget = p.dailyMinutes;
    let pos = 0;
    const push = (it: Omit<PlanItem, "day" | "position">) => {
      items.push({ ...it, day, position: pos++ });
      budget -= it.minutes;
    };

    // 1) Revisões espaçadas: no 1º dia, as vencidas; depois, reserva fixa para as que vencerão.
    const reviewMin = d === 0 ? Math.min(Math.ceil(p.dueReviews * 0.75), Math.round(p.dailyMinutes * 0.3)) : p.dueReviews || studied ? Math.round(p.dailyMinutes * 0.15) : 0;
    if (reviewMin >= 5) push({ nodeId: null, kind: "review", minutes: reviewMin, reason: d === 0 ? `${p.dueReviews} revisões vencidas: revisar agora evita o esquecimento.` : "Reserva para revisões espaçadas que vencem neste dia." });

    // 2) Simulado semanal quando já há base estudada.
    if (studyDayIndex > 0 && studyDayIndex % 6 === 0 && studied >= 3 && budget >= 40) {
      push({ nodeId: null, kind: "simulado", minutes: Math.min(60, Math.round(budget * 0.6)), reason: "Simulado semanal: mede evolução e calibra as prioridades." });
    }

    // 3) Blocos intercalados.
    let lastSubject: string | null = null;
    while (budget >= Math.min(block, 15)) {
      const minutes = Math.min(block, budget);
      const nearEnd = toExam != null && toExam <= 3;
      const candidates = p.units
        .filter((u) => !(nearEnd && state.get(u.id) === "not_started"))
        .map((u) => {
          let s = score.get(u.id)!;
          if (toExam != null && toExam <= 21) s *= 0.5 + u.weight; // reta final: relevância pesa mais
          if (u.subjectId === lastSubject) s *= 0.3; // intercalação
          return { u, s };
        })
        .sort((a, b) => b.s - a.s);
      const pick = candidates[0];
      if (!pick || pick.s <= 0.01) break;
      const u = pick.u;
      const st = state.get(u.id)!;
      const kind = st === "not_started" ? "learn" : "practice";
      push({ nodeId: u.id, kind, minutes, reason: reasonFor(u, st, lastSubject !== null && lastSubject !== u.subjectId, toExam) });
      // Após agendar, o assunto cede espaço a outros (evita estudar um só assunto por muito tempo).
      score.set(u.id, score.get(u.id)! * (kind === "learn" ? 0.45 : 0.35));
      if (kind === "learn") state.set(u.id, "learning");
      lastSubject = u.subjectId;
    }
    studyDayIndex++;
  }
  return items;
}

function reasonFor(u: Unit, st: Status, interleaved: boolean, toExam: number | null) {
  const parts: string[] = [];
  if (st === "not_started") parts.push("assunto do edital ainda não estudado");
  else if (st === "reinforce") parts.push(`desempenho baixo${u.accuracy != null ? ` (${Math.round(u.accuracy * 100)}%)` : ""} — reforço`);
  else if (st === "learning") parts.push("consolidar com exercícios após a aula");
  else if (st === "developing") parts.push(`em desenvolvimento${u.accuracy != null ? ` (${Math.round(u.accuracy * 100)}% de acerto)` : ""}`);
  else parts.push("manutenção do que já foi aprendido");
  if (u.weight >= 0.75) parts.push("disciplina de peso alto");
  if (interleaved) parts.push("intercalado com outra disciplina");
  if (toExam != null && toExam <= 21) parts.push(`faltam ${toExam} dias para a prova`);
  const s = parts.join(" · ");
  return s.charAt(0).toUpperCase() + s.slice(1) + ".";
}

/** Unidades de estudo do projeto = assuntos (ou disciplinas sem assuntos), com peso normalizado e progresso. */
export async function loadUnits(userId: string, projectId: string): Promise<Unit[]> {
  const rows = await q<{
    id: string;
    parent_id: string | null;
    kind: string;
    title: string;
    weight: string | null;
    question_count: number | null;
    status: Status | null;
    mastery: number | null;
    acc: number | null;
  }>(
    `SELECT n.id, n.parent_id, n.kind, n.title, n.weight, n.question_count, lp.status, lp.mastery,
       (SELECT avg(CASE WHEN a.correct THEN 1 ELSE 0 END)::float FROM (SELECT correct FROM question_attempts qa WHERE qa.node_id=n.id AND qa.user_id=$1 ORDER BY created_at DESC LIMIT 10) a) acc
     FROM syllabus_nodes n LEFT JOIN learning_progress lp ON lp.node_id=n.id AND lp.user_id=$1
     WHERE n.project_id=$2 AND n.user_id=$1 AND n.removed_in_version_id IS NULL AND n.kind IN ('subject','topic')
     ORDER BY n.position`,
    [userId, projectId],
  );
  const subjects = rows.filter((r) => r.kind === "subject");
  const rel = (s: (typeof rows)[number]) => Number(s.question_count ?? 0) * Number(s.weight ?? 1) || Number(s.weight ?? 0) || 1;
  const max = Math.max(1, ...subjects.map(rel));
  const units: Unit[] = [];
  for (const s of subjects) {
    const topics = rows.filter((r) => r.parent_id === s.id);
    const weight = rel(s) / max;
    for (const t of topics.length ? topics : [s])
      units.push({ id: t.id, subjectId: s.id, subjectTitle: s.title, title: t.title, weight, status: t.status ?? "not_started", mastery: t.mastery ?? 0, accuracy: t.acc });
  }
  return units;
}

/** Regenera o plano a partir de hoje: pendências passadas viram "perdidas" e o conteúdo volta ao pool de prioridades. */
export async function regeneratePlan(userId: string, projectId: string) {
  const today = todayISO();
  const [settings, project, due, units] = await Promise.all([
    one<{ daily_minutes: number; study_days: number[]; focus_minutes: number }>(`SELECT daily_minutes, study_days, focus_minutes FROM user_settings WHERE user_id=$1`, [userId]),
    one<{ exam_date: string | null }>(`SELECT to_char(exam_date,'YYYY-MM-DD') exam_date FROM study_projects WHERE id=$1 AND user_id=$2`, [projectId, userId]),
    one<{ n: number }>(`SELECT count(*)::int n FROM flashcards WHERE user_id=$1 AND project_id=$2 AND due <= now()`, [userId, projectId]),
    loadUnits(userId, projectId),
  ]);
  if (!project) throw new Error("Projeto não encontrado");
  const s = settings ?? { daily_minutes: 120, study_days: [1, 2, 3, 4, 5], focus_minutes: 25 };
  const manual = await q<{ day: string; minutes: number }>(
    `SELECT to_char(day,'YYYY-MM-DD') AS day, minutes FROM plan_items WHERE user_id=$1 AND project_id=$2 AND manual AND status='pending' AND day >= $3`,
    [userId, projectId, today],
  );
  const items = buildPlan({ today, examDate: project.exam_date, dailyMinutes: s.daily_minutes, studyDays: s.study_days, focusMinutes: s.focus_minutes, units, dueReviews: due?.n ?? 0 });
  // Itens manuais têm prioridade: o automático só ocupa o que sobra do dia.
  const manualByDay = new Map<string, number>();
  manual.forEach((m) => manualByDay.set(m.day, (manualByDay.get(m.day) ?? 0) + m.minutes));
  const used = new Map<string, number>();
  const finalItems = items.filter((it) => {
    const u = (used.get(it.day) ?? 0) + it.minutes;
    if (u + (manualByDay.get(it.day) ?? 0) > s.daily_minutes) return false;
    used.set(it.day, u);
    return true;
  });
  await tx(async (t) => {
    // Trava o projeto: duas regenerações ao mesmo tempo (painel + plano) não gravam o dia em dobro.
    await t.query(`SELECT 1 FROM study_projects WHERE id=$1 FOR UPDATE`, [projectId]);
    await t.query(`UPDATE plan_items SET status='missed' WHERE user_id=$1 AND project_id=$2 AND status='pending' AND day < $3`, [userId, projectId, today]);
    await t.query(`DELETE FROM plan_items WHERE user_id=$1 AND project_id=$2 AND status='pending' AND NOT manual AND day >= $3`, [userId, projectId, today]);
    for (const it of finalItems)
      await t.query(`INSERT INTO plan_items(user_id, project_id, day, node_id, kind, minutes, reason, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [
        userId,
        projectId,
        it.day,
        it.nodeId,
        it.kind,
        it.minutes,
        it.reason,
        it.position + 10,
      ]);
    await t.query(`UPDATE study_projects SET plan_generated_on=$2 WHERE id=$1`, [projectId, today]);
  });
  return finalItems.length;
}

/** Mantém o plano vivo: regenera uma vez por dia (ou quando invalidado por retificação/simulado). */
export async function ensureFreshPlan(userId: string, projectId: string) {
  const p = await one<{ fresh: boolean; has_nodes: boolean }>(
    `SELECT plan_generated_on = CURRENT_DATE AS fresh, EXISTS(SELECT 1 FROM syllabus_nodes WHERE project_id=$1 AND removed_in_version_id IS NULL) has_nodes
     FROM study_projects WHERE id=$1 AND user_id=$2`,
    [projectId, userId],
  );
  if (p && !p.fresh && p.has_nodes) await regeneratePlan(userId, projectId);
}
