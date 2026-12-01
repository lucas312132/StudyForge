import { aiEnabled } from "../ai/provider";
import { one, q } from "../db";
import { UserError } from "../errors";
import { loadRules } from "./approval";
import { awardXp, checkAchievements, markActiveToday, XP } from "./gamification";
import { loadUnits } from "./planner";
import { completePlanItems, generatePractice, recordAttempt } from "./teaching";

export type Mode = "diagnostic" | "subject" | "topic" | "full" | "review" | "adaptive";
export const MODE_LABEL: Record<Mode, string> = {
  diagnostic: "Diagnóstico",
  subject: "Por disciplina",
  topic: "Por assunto",
  full: "Completo (proporcional ao edital)",
  review: "Revisão de erros",
  adaptive: "Adaptativo (pontos fracos)",
};

type PoolQ = { id: string; kind: string; node_id: string; subject_id: string; difficulty: number; answered: number; wrong: number };

/** Distribui n vagas proporcionalmente aos pesos (método do maior resto). */
export function allocate(n: number, weights: Record<string, number>, caps: Record<string, number>) {
  const keys = Object.keys(weights).filter((k) => caps[k] > 0);
  const total = keys.reduce((a, k) => a + weights[k], 0) || 1;
  const out: Record<string, number> = {};
  let left = n;
  const rema: [string, number][] = [];
  for (const k of keys) {
    const exact = (n * weights[k]) / total;
    out[k] = Math.min(caps[k], Math.floor(exact));
    left -= out[k];
    rema.push([k, exact - Math.floor(exact)]);
  }
  rema.sort((a, b) => b[1] - a[1]);
  // Sobras (restos e vagas de disciplinas sem questões suficientes) vão para quem ainda tem questões.
  while (left > 0) {
    const open = rema.filter(([k]) => out[k] < caps[k]);
    if (!open.length) break;
    for (const [k] of open) {
      if (left === 0) break;
      out[k]++;
      left--;
    }
  }
  return out;
}

const shuffle = <T,>(a: T[]) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

async function pool(userId: string, projectId: string) {
  return q<PoolQ>(
    `SELECT qu.id, qu.kind, qu.node_id, coalesce(CASE WHEN n.kind='subject' THEN n.id END, CASE WHEN n.kind='topic' THEN n.parent_id END, p.parent_id) subject_id, qu.difficulty,
       (SELECT count(*)::int FROM question_attempts a WHERE a.question_id=qu.id) answered,
       (SELECT count(*)::int FROM question_attempts a WHERE a.question_id=qu.id AND NOT a.correct) wrong
     FROM questions qu JOIN syllabus_nodes n ON n.id=qu.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
     WHERE qu.user_id=$1 AND qu.project_id=$2 AND n.removed_in_version_id IS NULL AND qu.kind <> 'open'`,
    [userId, projectId],
  );
}

export async function createSimulado(userId: string, projectId: string, o: { mode: Mode; n: number; minutes: number; nodeId?: string | null }) {
  const units = await loadUnits(userId, projectId);
  const filterPool = (all: PoolQ[]) => {
    switch (o.mode) {
      case "subject":
        return all.filter((x) => x.subject_id === o.nodeId);
      case "topic":
        return all.filter((x) => x.node_id === o.nodeId);
      case "review":
        return all.filter((x) => x.wrong > 0);
      case "adaptive": {
        const weak = new Set(units.filter((u) => ["reinforce", "developing", "learning"].includes(u.status)).map((u) => u.id));
        return all.filter((x) => weak.has(x.node_id));
      }
      default:
        return all;
    }
  };
  let candidates = filterPool(await pool(userId, projectId));

  // Falta de questões: a IA cria originais para os assuntos necessários (identificadas como "gerada por IA").
  if (candidates.length < o.n && aiEnabled("QuestionAgent") && o.mode !== "review") {
    const targets = o.mode === "topic" && o.nodeId ? [o.nodeId] : units.filter((u) => o.mode !== "subject" || u.subjectId === o.nodeId).map((u) => u.id);
    const need = o.n - candidates.length;
    const per = Math.max(2, Math.ceil(need / Math.max(1, Math.min(targets.length, 6))));
    for (const t of targets.slice(0, 6)) await generatePractice(userId, t, per);
    candidates = filterPool(await pool(userId, projectId));
  }
  // Banca Cebraspe: com itens Certo/Errado suficientes, o simulado usa só esse formato (como na prova).
  if ((await loadRules(projectId)).cebraspe) {
    const tf = candidates.filter((x) => x.kind === "tf");
    if (tf.length >= o.n) candidates = tf;
  }
  if (!candidates.length) throw new UserError("Não há questões suficientes para este simulado. Estude alguns assuntos (as aulas geram questões) ou configure a IA.");

  let chosen: PoolQ[];
  if (o.mode === "full" || o.mode === "diagnostic") {
    const bySubj = Object.groupBy(candidates, (x) => x.subject_id);
    const weights: Record<string, number> = {};
    const caps: Record<string, number> = {};
    for (const [sid, qs] of Object.entries(bySubj)) {
      weights[sid] = o.mode === "diagnostic" ? 1 : (units.find((u) => u.subjectId === sid)?.weight ?? 1);
      caps[sid] = qs!.length;
    }
    const alloc = allocate(o.n, weights, caps);
    // Prefere questões ainda não respondidas (diagnóstico) e variedade de assuntos.
    chosen = Object.entries(alloc).flatMap(([sid, k]) => shuffle(bySubj[sid]!).sort((a, b) => a.answered - b.answered).slice(0, k));
  } else {
    chosen = shuffle(candidates).slice(0, o.n);
  }
  const title = `${MODE_LABEL[o.mode]} — ${new Date().toLocaleDateString("pt-BR")}`;
  const r = await one<{ id: string }>(
    `INSERT INTO simulados(user_id, project_id, mode, title, time_limit_min, question_ids) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [userId, projectId, o.mode, title, o.minutes, shuffle(chosen).map((x) => x.id)],
  );
  return r!.id;
}

/** Φ(x) via aproximação de Abramowitz-Stegun. */
export function normalCdf(x: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

/** Probabilidade de atingir a meta a partir de ≥3 simulados (normal com média/desvio observados). */
export function passProbability(scores: number[], target: number) {
  if (scores.length < 3) return null;
  const recent = scores.slice(-5);
  const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
  const sd = Math.max(5, Math.sqrt(recent.reduce((a, b) => a + (b - mean) ** 2, 0) / (recent.length - 1)));
  return { p: 1 - normalCdf((target - mean) / sd), mean, sd, n: recent.length };
}

export async function finishSimulado(userId: string, simId: string, answers: { questionId: string; chosen: string; timeMs: number }[]) {
  // Marca como entregue numa instrução só: duas entregas ao mesmo tempo (duas abas, reenvio) não gravam as respostas em dobro.
  const sim = await one<{ id: string; project_id: string; question_ids: string[] }>(
    `UPDATE simulados SET finished_at=now() WHERE id=$1 AND user_id=$2 AND finished_at IS NULL RETURNING id, project_id, question_ids`,
    [simId, userId],
  );
  if (!sim) {
    if (await one(`SELECT 1 FROM simulados WHERE id=$1 AND user_id=$2`, [simId, userId])) return; // já entregue
    throw new UserError("Simulado não encontrado");
  }
  try {
    await gradeSimulado(userId, sim, answers);
  } catch (e) {
    // Falha no meio da correção: desfaz a entrega para o aluno poder reenviar (as respostas continuam no navegador).
    await q(`DELETE FROM question_attempts WHERE simulado_id=$1`, [simId]);
    await q(`UPDATE simulados SET finished_at=NULL WHERE id=$1 AND results IS NULL`, [simId]);
    throw e;
  }
}

async function gradeSimulado(userId: string, sim: { id: string; project_id: string; question_ids: string[] }, answers: { questionId: string; chosen: string; timeMs: number }[]) {
  const simId = sim.id;
  const allowed = new Set(sim.question_ids);
  const given = new Map(answers.filter((a) => allowed.has(a.questionId) && a.chosen).map((a) => [a.questionId, a]));
  const { cebraspe } = await loadRules(sim.project_id);
  const kinds = new Map((await q<{ id: string; kind: string }>(`SELECT id, kind FROM questions WHERE id = ANY($1::uuid[])`, [sim.question_ids])).map((x) => [x.id, x.kind]));
  let blank = 0;
  for (const qid of sim.question_ids) {
    if (!kinds.has(qid)) continue; // questão excluída pelo aluno depois de montar o simulado
    const a = given.get(qid);
    // Cebraspe: item em branco vale 0 e não é erro — não vira tentativa errada nem derruba o acerto do Raio-X.
    if (!a && cebraspe && kinds.get(qid) === "tf") {
      blank++;
      continue;
    }
    await recordAttempt(userId, { questionId: qid, chosen: a?.chosen || "-", timeMs: a?.timeMs ?? null, simuladoId: simId });
  }
  const rows = await q<{ question_id: string; correct: boolean; time_ms: number | null; node_title: string; subject_title: string; node_id: string }>(
    `SELECT a.question_id, a.correct, a.time_ms, n.title node_title, n.id node_id,
       coalesce(CASE WHEN n.kind='subject' THEN n.title END, (SELECT s.title FROM syllabus_nodes s WHERE s.id = CASE WHEN n.kind='topic' THEN n.parent_id ELSE (SELECT parent_id FROM syllabus_nodes WHERE id=n.parent_id) END)) subject_title
     FROM question_attempts a JOIN syllabus_nodes n ON n.id=a.node_id WHERE a.simulado_id=$1`,
    [simId],
  );
  const agg = (key: "subject_title" | "node_title") =>
    Object.entries(Object.groupBy(rows, (r) => r[key])).map(([name, rs]) => ({ name, total: rs!.length, correct: rs!.filter((r) => r.correct).length }));
  const correct = rows.filter((r) => r.correct).length;
  const tfRows = rows.filter((r) => kinds.get(r.question_id) === "tf");
  const net = cebraspe && tfRows.length + blank > 0 ? { right: tfRows.filter((r) => r.correct).length, wrong: tfRows.filter((r) => !r.correct).length, blank } : null;
  const totalItems = rows.length + blank;
  // Cebraspe: cada item Certo/Errado errado desconta um ponto; demais bancas: % de acertos.
  const score = totalItems ? Math.round(((correct - (net?.wrong ?? 0)) / totalItems) * 1000) / 10 : 0;
  const prev = await q<{ score: number }>(`SELECT score FROM simulados WHERE user_id=$1 AND project_id=$2 AND score IS NOT NULL ORDER BY finished_at`, [userId, sim.project_id]);
  const target = (await one<{ target_score: number }>(`SELECT target_score FROM user_settings WHERE user_id=$1`, [userId]))?.target_score ?? 70;
  const byTopic = agg("node_title").sort((a, b) => a.correct / a.total - b.correct / b.total);
  const results = {
    net,
    total: totalItems,
    correct,
    score,
    bySubject: agg("subject_title"),
    byTopic,
    avgTimeSec: Math.round(rows.reduce((a, r) => a + (r.time_ms ?? 0), 0) / Math.max(1, rows.length) / 1000),
    wrong: rows.filter((r) => !r.correct).map((r) => r.question_id),
    previousScore: prev.at(-1)?.score ?? null,
    recommendations: byTopic
      .filter((t) => t.correct / t.total < 0.6)
      .slice(0, 4)
      .map((t) => `Reforce "${t.name}" (${t.correct}/${t.total}): refaça a aula com outra abordagem e resolva questões do assunto.`),
    probability: passProbability([...prev.map((p) => p.score), score], target),
    target,
  };
  await q(`UPDATE simulados SET finished_at=now(), score=$2, results=$3 WHERE id=$1`, [simId, score, JSON.stringify(results)]);
  await awardXp(userId, XP.simuladoDone, "Simulado concluído");
  await completePlanItems(userId, sim.project_id, "simulado", null);
  await q(`UPDATE study_projects SET plan_generated_on=NULL WHERE id=$1`, [sim.project_id]); // replaneja com o novo desempenho
  await markActiveToday(userId);
  await checkAchievements(userId);
}

/** Provas anteriores importadas, agrupadas pela fonte ("Banca · Prova · Ano"), com tempo sugerido. */
export async function pastExams(userId: string, projectId: string) {
  return q<{ exam: string; n: number; minutes: number }>(
    `SELECT split_part(source_ref, ' · item ', 1) exam, count(*)::int n,
       least(300, greatest(5, ceil(sum(CASE WHEN kind='tf' THEN 1.5 ELSE 3 END))))::int minutes
     FROM questions WHERE user_id=$1 AND project_id=$2 AND origin='real' AND source_ref LIKE '% · item %'
     GROUP BY 1 HAVING count(*) >= 3 ORDER BY 1`,
    [userId, projectId],
  );
}

/** Refaz uma prova importada como simulado: mesmas questões, na ordem original da prova. */
export async function createExamSimulado(userId: string, projectId: string, exam: string, minutes: number) {
  const ids = await q<{ id: string }>(
    `SELECT id FROM questions WHERE user_id=$1 AND project_id=$2 AND origin='real' AND split_part(source_ref, ' · item ', 1) = $3
     ORDER BY substring(source_ref from ' · item ([0-9]+)')::int`,
    [userId, projectId, exam],
  );
  if (ids.length < 3) throw new UserError("Prova não encontrada ou com menos de 3 questões importadas.");
  const r = await one<{ id: string }>(
    `INSERT INTO simulados(user_id, project_id, mode, title, time_limit_min, question_ids) VALUES ($1,$2,'full',$3,$4,$5) RETURNING id`,
    [userId, projectId, `Prova anterior: ${exam}`.slice(0, 300), minutes, ids.map((x) => x.id)],
  );
  return r!.id;
}
