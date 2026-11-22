"use server";

import fs from "node:fs/promises";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod/v4";
import type { ActionState } from "@/components/action-form";
import { gradeExplanation, tutorReply } from "../ai/agents";
import { aiEnabled } from "../ai/provider";
import { endSession, requireUser } from "../auth";
import { one, q } from "../db";
import { userMessage } from "../errors";
import { errorSession } from "../learning/errors";
import { awardXp, checkAchievements, markActiveToday, XP } from "../learning/gamification";
import { recomputeProgress } from "../learning/mastery";
import { regeneratePlan } from "../learning/planner";
import { loadRules } from "@/lib/learning/approval";
import { buildSession } from "../learning/session";
import { createExamSimulado, createSimulado, finishSimulado, type Mode } from "../learning/simulado";
import { review, RATINGS } from "../learning/srs";
import { addFlashcards, buildContext, completePlanItems, createLesson, generatePractice, getNode, recordAttempt } from "../learning/teaching";
import { getActiveProject } from "../project";
import { daysBetween, todayISO } from "../text";
import { rateLimit } from "../ratelimit";
import { researchNode } from "../research";

const errMsg = (e: unknown) => userMessage(e);

// ---------- Configurações / onboarding ----------
const SettingsInput = z.object({
  daily_minutes: z.coerce.number().int().min(15).max(960),
  study_days: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Escolha ao menos um dia da semana"),
  level: z.enum(["iniciante", "intermediario", "avancado"]),
  goal: z.string().max(300).default(""),
  difficulties: z.string().max(500).default(""),
  focus_minutes: z.coerce.number().int().min(5).max(120),
  break_minutes: z.coerce.number().int().min(1).max(60),
  weekly_goal_minutes: z.coerce.number().int().min(30).max(6000),
  target_score: z.coerce.number().int().min(1).max(100),
});

export async function saveSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const p = SettingsInput.safeParse({ ...Object.fromEntries(fd), study_days: fd.getAll("study_days") });
  if (!p.success) return { error: p.error.issues[0].message };
  const s = p.data;
  await q(
    `UPDATE user_settings SET daily_minutes=$2, study_days=$3, level=$4, goal=$5, difficulties=$6, focus_minutes=$7, break_minutes=$8, weekly_goal_minutes=$9, target_score=$10, onboarded=true WHERE user_id=$1`,
    [user.id, s.daily_minutes, s.study_days, s.level, s.goal, s.difficulties, s.focus_minutes, s.break_minutes, s.weekly_goal_minutes, s.target_score],
  );
  await q(`UPDATE study_projects SET plan_generated_on=NULL WHERE user_id=$1`, [user.id]); // disponibilidade mudou → replanejar
  if (fd.get("onboarding")) redirect((await getActiveProject(user.id)) ? "/app" : "/app/projects");
  revalidatePath("/app", "layout");
  return { ok: "Preferências salvas. O planejamento foi recalculado." };
}

// ---------- Professor / aulas ----------
export async function startLesson(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const nodeId = String(fd.get("nodeId"));
  if (!(await rateLimit(`lesson:${user.id}`, 20, 60 * 60_000))) return { error: "Muitas aulas geradas na última hora. Aguarde um pouco." };
  try {
    await createLesson(user.id, nodeId);
  } catch (e) {
    return { error: errMsg(e) };
  }
  revalidatePath(`/app/learn/${nodeId}`);
  return { ok: "Aula pronta." };
}

export async function researchMaterials(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const node = await getNode(user.id, String(fd.get("nodeId")));
  if (!node) return { error: "Assunto não encontrado." };
  if (!(await rateLimit(`research:${user.id}`, 30, 60 * 60_000))) return { error: "Limite de pesquisas por hora atingido." };
  const r = await researchNode(user.id, { id: node.id, projectId: node.project_id, title: node.title, subjectTitle: node.subject_title, excerpt: node.source_excerpt });
  revalidatePath("/app/library");
  revalidatePath(`/app/learn/${node.id}`);
  if (!r.saved && r.errors.length) return { error: `Falha na pesquisa: ${r.errors.join("; ")}` };
  return {
    ok: r.saved
      ? `${r.saved} materiais classificados${r.legal ? ` (${r.legal} de legislação oficial)` : ""}${r.discarded ? `; ${r.discarded} descartados por não corresponderem ao edital` : ""}.`
      : `Nenhum material confiável correspondente ao edital foi encontrado${r.discarded ? ` (${r.discarded} resultados descartados)` : ""}.`,
  };
}

export async function practiceMore(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!(await rateLimit(`practice:${user.id}`, 30, 60 * 60_000))) return { error: "Limite de geração de questões por hora atingido." };
  try {
    const ids = await generatePractice(user.id, String(fd.get("nodeId")), 5);
    revalidatePath("/app/questions");
    return { ok: `${ids.length} novas questões criadas.` };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

export async function selfRate(nodeId: string, rating: number) {
  const user = await requireUser();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !(await getNode(user.id, nodeId))) return;
  await q(
    `INSERT INTO learning_progress(user_id, node_id, self_rating) VALUES ($1,$2,$3) ON CONFLICT (user_id,node_id) DO UPDATE SET self_rating=$3`,
    [user.id, nodeId, rating],
  );
}

export async function tutorChat(nodeId: string, message: string): Promise<{ reply?: string; error?: string }> {
  const user = await requireUser();
  if (!aiEnabled("TeacherAgent.chat")) return { error: "O chat com o professor requer IA configurada." };
  if (!message.trim() || message.length > 2000) return { error: "Mensagem vazia ou longa demais." };
  if (!(await rateLimit(`chat:${user.id}`, 60, 60 * 60_000))) return { error: "Muitas mensagens. Aguarde um pouco." };
  const node = await getNode(user.id, nodeId);
  if (!node) return { error: "Assunto não encontrado." };
  const history = await q<{ role: "user" | "assistant"; content: string }>(
    `SELECT role, content FROM (SELECT role, content, created_at FROM teacher_messages WHERE user_id=$1 AND node_id=$2 ORDER BY created_at DESC LIMIT 12) x ORDER BY created_at`,
    [user.id, nodeId],
  );
  try {
    const r = await tutorReply(user.id, await buildContext(user.id, node), [...history, { role: "user", content: message }]);
    await q(`INSERT INTO teacher_messages(user_id, node_id, role, content) VALUES ($1,$2,'user',$3), ($1,$2,'assistant',$4)`, [user.id, nodeId, message, r.reply]);
    return { reply: r.reply };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

export async function explainBack(nodeId: string, prompt: string, answer: string): Promise<{ score?: number; feedback?: string; gaps?: string[]; error?: string }> {
  const user = await requireUser();
  if (!aiEnabled("TeacherAgent.feynman")) return { error: "A correção automática da explicação requer IA. Compare com o resumo da aula e faça sua autoavaliação." };
  if (answer.trim().length < 20) return { error: "Escreva uma explicação um pouco mais completa." };
  if (answer.length > 5000) return { error: "Explicação longa demais (limite de 5000 caracteres)." };
  const node = await getNode(user.id, nodeId);
  if (!node) return { error: "Assunto não encontrado." };
  try {
    return await gradeExplanation(user.id, await buildContext(user.id, node), prompt.slice(0, 1000), answer);
  } catch (e) {
    return { error: errMsg(e) };
  }
}

// ---------- Questões ----------
export async function answerQuestion(input: { questionId: string; chosen: string; confidence: number | null; timeMs: number }) {
  const user = await requireUser();
  const r = await recordAttempt(user.id, { questionId: input.questionId, chosen: input.chosen, confidence: input.confidence, timeMs: Math.min(input.timeMs, 3_600_000) });
  revalidatePath("/app", "layout");
  return r;
}

/** Exclui uma questão do próprio aluno (ex.: item importado errado). Tentativas dela saem junto; o domínio é recalculado. */
export async function deleteQuestion(fd: FormData) {
  const user = await requireUser();
  const r = await one<{ node_id: string }>(`DELETE FROM questions WHERE id=$1 AND user_id=$2 RETURNING node_id`, [String(fd.get("id")), user.id]);
  if (r) await recomputeProgress(user.id, r.node_id);
  revalidatePath("/app", "layout");
}

export async function toggleFavorite(fd: FormData) {
  const user = await requireUser();
  await q(`UPDATE questions SET favorite = NOT favorite WHERE id=$1 AND user_id=$2`, [String(fd.get("id")), user.id]);
  revalidatePath("/app/questions");
}

const UserQuestion = z.object({
  nodeId: z.uuid(),
  stem: z.string().trim().min(10).max(4000),
  kind: z.enum(["mcq", "tf", "open"]),
  options: z.string().max(4000).default(""),
  answer: z.string().trim().min(1).max(4000),
  explanation: z.string().trim().min(1).max(4000),
  origin: z.enum(["user", "real", "adapted"]),
  source_ref: z.string().trim().max(400).default(""),
  banca: z.string().trim().max(100).default(""),
  year: z.union([z.literal(""), z.coerce.number().int().min(1950).max(2100)]).default(""),
  difficulty: z.coerce.number().int().min(1).max(5),
});

export async function addUserQuestion(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const p = UserQuestion.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const x = p.data;
  const node = await getNode(user.id, x.nodeId);
  if (!node) return { error: "Assunto não encontrado." };
  if (x.origin !== "user" && !x.source_ref) return { error: "Questões reais ou adaptadas exigem a fonte (prova, ano, link)." };
  const options = x.kind === "mcq" ? x.options.split("\n").map((s) => s.trim()).filter(Boolean) : [];
  let answer = x.answer.toUpperCase();
  if (x.kind === "mcq") {
    const idx = "ABCDE".indexOf(answer);
    if (options.length < 2 || idx < 0 || idx >= options.length) return { error: "Informe ao menos 2 alternativas (uma por linha) e o gabarito como letra (A, B, C…)." };
    answer = String(idx);
  } else if (x.kind === "tf" && !["C", "E"].includes(answer)) return { error: "Gabarito de certo/errado deve ser C ou E." };
  else if (x.kind === "open") answer = x.answer;
  await q(
    `INSERT INTO questions(user_id, project_id, node_id, kind, stem, options, answer, explanation, origin, source_ref, banca, year, difficulty)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [user.id, node.project_id, node.id, x.kind, x.stem, JSON.stringify(options), answer, x.explanation, x.origin, x.source_ref || null, x.banca || null, x.year || null, x.difficulty],
  );
  revalidatePath("/app/questions");
  return { ok: "Questão cadastrada." };
}

// ---------- Revisões (FSRS) ----------
export async function reviewCard(cardId: string, rating: keyof typeof RATINGS) {
  const user = await requireUser();
  const c = await one<{ id: string; fsrs: Record<string, unknown>; node_id: string; project_id: string }>(`SELECT id, fsrs, node_id, project_id FROM flashcards WHERE id=$1 AND user_id=$2`, [cardId, user.id]);
  if (!c || !(rating in RATINGS)) return;
  const r = review(c.fsrs, RATINGS[rating]);
  await q(`UPDATE flashcards SET fsrs=$2, due=$3 WHERE id=$1`, [c.id, JSON.stringify(r.card), r.due]);
  await q(`INSERT INTO flashcard_reviews(user_id, flashcard_id, rating, state_before, retrievability, scheduled_days) VALUES ($1,$2,$3,$4,$5,$6)`, [
    user.id,
    c.id,
    RATINGS[rating],
    r.stateBefore,
    r.retrievability,
    r.scheduledDays,
  ]);
  await awardXp(user.id, r.stateBefore === 3 && RATINGS[rating] >= 3 ? XP.recovered : XP.reviewDone, r.stateBefore === 3 ? "Recuperou conteúdo esquecido" : "Revisão concluída");
  await recomputeProgress(user.id, c.node_id);
  const left = await one<{ n: number }>(`SELECT count(*)::int n FROM flashcards WHERE user_id=$1 AND project_id=$2 AND due <= now()`, [user.id, c.project_id]);
  if (!left?.n) await completePlanItems(user.id, c.project_id, "review", null);
  await markActiveToday(user.id);
  await checkAchievements(user.id);
  return { nextDueDays: Math.round(r.scheduledDays * 10) / 10 };
}

export async function addFlashcard(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const node = await getNode(user.id, String(fd.get("nodeId")));
  const front = String(fd.get("front") ?? "").trim();
  const back = String(fd.get("back") ?? "").trim();
  if (!node) return { error: "Escolha um assunto do edital." };
  if (!front || !back) return { error: "Preencha frente e verso." };
  if (front.length > 2000 || back.length > 2000) return { error: "Frente e verso têm limite de 2000 caracteres cada." };
  await addFlashcards(user.id, node, [{ front, back }], "user");
  revalidatePath("/app/flashcards");
  return { ok: "Cartão criado." };
}

export async function deleteFlashcard(fd: FormData) {
  const user = await requireUser();
  await q(`DELETE FROM flashcards WHERE id=$1 AND user_id=$2`, [String(fd.get("id")), user.id]);
  revalidatePath("/app/flashcards");
}

// ---------- Sessão de estudo contínua ----------
export async function startSession(subjectId?: string, size = 10, errorsOnly = false) {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  const startedAt = new Date().toISOString();
  if (!project) return { items: [], startedAt, cebraspe: false, final: false };
  const focus = z.uuid().safeParse(subjectId).success ? subjectId : undefined;
  const n = [5, 10, 20].includes(size) ? size : 10;
  // Reta final: prova marcada para daqui a no máximo 14 dias.
  const left = project.exam_date ? daysBetween(todayISO(), project.exam_date) : null;
  const final = left !== null && left >= 0 && left <= 14;
  const [items, rules] = await Promise.all([
    errorsOnly ? errorSession(user.id, project.id, n, focus) : buildSession(user.id, project.id, n, focus, final),
    loadRules(project.id),
  ]);
  return { items, startedAt, cebraspe: rules.cebraspe, final };
}

/** XP real ganho desde o início da sessão (consistência, revisões, melhora de status) — nada é inventado na tela. */
export async function sessionXp(startedAt: string) {
  const user = await requireUser();
  const since = new Date(startedAt);
  if (Number.isNaN(since.getTime())) return 0;
  const r = await one<{ xp: number }>(`SELECT coalesce(sum(amount),0)::int xp FROM xp_events WHERE user_id=$1 AND created_at >= $2`, [user.id, since]);
  return r?.xp ?? 0;
}

// ---------- Sessões e plano ----------
export async function logSession(minutes: number, kind: string, nodeId: string | null) {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) return;
  const validNode = nodeId ? await getNode(user.id, nodeId) : null;
  await q(`INSERT INTO study_sessions(user_id, project_id, node_id, kind, minutes) VALUES ($1,$2,$3,$4,$5)`, [user.id, project?.id ?? null, validNode?.id ?? null, kind.slice(0, 30), Math.round(minutes)]);
  await markActiveToday(user.id);
  await checkAchievements(user.id);
  revalidatePath("/app", "layout");
}

export async function setPlanItemStatus(fd: FormData) {
  const user = await requireUser();
  const status = String(fd.get("status"));
  if (!["done", "skipped", "pending"].includes(status)) return;
  await q(`UPDATE plan_items SET status=$3 WHERE id=$1 AND user_id=$2`, [String(fd.get("id")), user.id, status]);
  revalidatePath("/app", "layout");
}

export async function movePlanItem(fd: FormData) {
  const user = await requireUser();
  const day = z.iso.date().safeParse(fd.get("day"));
  if (!day.success) return;
  await q(`UPDATE plan_items SET day=$3, manual=true WHERE id=$1 AND user_id=$2`, [String(fd.get("id")), user.id, day.data]);
  revalidatePath("/app/plan");
}

export async function deletePlanItem(fd: FormData) {
  const user = await requireUser();
  await q(`DELETE FROM plan_items WHERE id=$1 AND user_id=$2`, [String(fd.get("id")), user.id]);
  revalidatePath("/app/plan");
}

export async function addPlanItem(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  const p = z
    .object({ day: z.iso.date(), kind: z.enum(["learn", "practice", "review", "simulado"]), minutes: z.coerce.number().int().min(5).max(480), nodeId: z.union([z.literal(""), z.uuid()]) })
    .safeParse(Object.fromEntries(fd));
  if (!project || !p.success) return { error: "Dados inválidos." };
  const node = p.data.nodeId ? await getNode(user.id, p.data.nodeId) : null;
  if ((p.data.kind === "learn" || p.data.kind === "practice") && !node) return { error: "Escolha o assunto." };
  await q(`INSERT INTO plan_items(user_id, project_id, day, node_id, kind, minutes, reason, manual, position) VALUES ($1,$2,$3,$4,$5,$6,'Adicionado manualmente por você.',true,0)`, [
    user.id,
    project.id,
    p.data.day,
    node?.id ?? null,
    p.data.kind,
    p.data.minutes,
  ]);
  revalidatePath("/app/plan");
  return { ok: "Atividade adicionada." };
}

export async function regeneratePlanAction() {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  if (project) await regeneratePlan(user.id, project.id);
  revalidatePath("/app", "layout");
}

// ---------- Simulados ----------
export async function createExamSimuladoAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  if (!project) return { error: "Crie um projeto primeiro." };
  const p = z.object({ exam: z.string().min(3).max(300), minutes: z.coerce.number().int().min(5).max(300) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Dados inválidos." };
  let id: string;
  try {
    id = await createExamSimulado(user.id, project.id, p.data.exam, p.data.minutes);
  } catch (e) {
    return { error: errMsg(e) };
  }
  redirect(`/app/simulados/${id}`);
}

export async function createSimuladoAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  if (!project) return { error: "Crie um projeto primeiro." };
  const p = z
    .object({
      mode: z.enum(["diagnostic", "subject", "topic", "full", "review", "adaptive"]),
      n: z.coerce.number().int().min(3).max(120),
      minutes: z.coerce.number().int().min(5).max(300),
      nodeId: z.union([z.literal(""), z.uuid()]).default(""),
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Dados inválidos." };
  if ((p.data.mode === "subject" || p.data.mode === "topic") && !p.data.nodeId) return { error: "Escolha a disciplina/assunto." };
  if (p.data.nodeId && !(await getNode(user.id, p.data.nodeId))) return { error: "Assunto inválido." };
  let id: string;
  try {
    id = await createSimulado(user.id, project.id, { mode: p.data.mode as Mode, n: p.data.n, minutes: p.data.minutes, nodeId: p.data.nodeId || null });
  } catch (e) {
    return { error: errMsg(e) };
  }
  redirect(`/app/simulados/${id}`);
}

export async function finishSimuladoAction(simId: string, answers: { questionId: string; chosen: string; timeMs: number }[], minutes: number) {
  const user = await requireUser();
  await finishSimulado(user.id, simId, answers.slice(0, 200));
  if (minutes >= 1) await logSession(Math.min(minutes, 600), "simulado", null);
  revalidatePath("/app", "layout");
}

// ---------- LGPD ----------
export async function exportMyData() {
  const user = await requireUser();
  const tables = ["user_settings", "study_projects", "edital_versions", "syllabus_nodes", "learning_progress", "materials", "lessons", "questions", "question_attempts", "flashcards", "flashcard_reviews", "study_sessions", "plan_items", "simulados", "xp_events", "achievements", "teacher_messages", "ai_usage"];
  const out: Record<string, unknown> = { user: await one(`SELECT id, email, name, created_at FROM users WHERE id=$1`, [user.id]) };
  for (const t of tables) out[t] = await q(`SELECT * FROM ${t} WHERE user_id=$1`, [user.id]);
  return JSON.stringify(out, null, 2);
}

export async function deleteAccount(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (String(fd.get("confirm")) !== user.email) return { error: "Digite seu e-mail exatamente para confirmar." };
  const files = await q<{ storage_path: string }>(`SELECT storage_path FROM edital_versions WHERE user_id=$1`, [user.id]);
  await endSession();
  await q(`DELETE FROM users WHERE id=$1`, [user.id]); // ON DELETE CASCADE remove todos os dados
  for (const f of files) await fs.rm(f.storage_path, { force: true });
  redirect("/");
}
