import { makeQuestions, teach, type LessonContent, type QuestionOutT, type TeachingContext } from "../ai/agents";
import { aiEnabled } from "../ai/provider";
import { one, q } from "../db";
import { UserError } from "../errors";
import { awardXp, checkAchievements, markActiveToday, XP } from "./gamification";
import { recomputeProgress, STATUS_RANK } from "./mastery";
import { newCard } from "./srs";
import { cleanForQuestions } from "../legal";
import { exercisesFor, makeExercises, type ExerciseKind } from "./exercises";

export type NodeInfo = { id: string; project_id: string; title: string; kind: string; source_page: number | null; source_excerpt: string | null; subject_id: string; subject_title: string };

export async function getNode(userId: string, nodeId: string) {
  return one<NodeInfo>(
    `SELECT n.id, n.project_id, n.title, n.kind, n.source_page, n.source_excerpt,
            coalesce(s.id, n.id) subject_id, coalesce(s.title, n.title) subject_title
     FROM syllabus_nodes n
     LEFT JOIN syllabus_nodes p ON p.id = n.parent_id
     LEFT JOIN syllabus_nodes s ON s.id = CASE WHEN n.kind='subject' THEN NULL WHEN n.kind='topic' THEN n.parent_id ELSE p.parent_id END
     WHERE n.id=$1 AND n.user_id=$2`,
    [nodeId, userId],
  );
}

export async function buildContext(userId: string, node: NodeInfo): Promise<TeachingContext> {
  const [subs, mats, prog, errors, settings, banca] = await Promise.all([
    q<{ title: string }>(`SELECT title FROM syllabus_nodes WHERE parent_id=$1 AND removed_in_version_id IS NULL ORDER BY position`, [node.id]),
    q<{ title: string; url: string; body: string | null; snippet: string }>(
      `SELECT title, url, body, snippet FROM materials WHERE node_id=$1 AND user_id=$2 AND match_level IN ('exact','partial')
       ORDER BY kind LIKE 'Legisla%' DESC, match_level='exact' DESC, kind='Livro didático aberto' DESC, match_score DESC LIMIT 3`, // lei seca, depois livro didático
      [node.id, userId],
    ),
    one<{ status: string; self_rating: number | null }>(`SELECT status, self_rating FROM learning_progress WHERE user_id=$1 AND node_id=$2`, [userId, node.id]),
    q<{ concept: string; acc: number }>(
      `SELECT qu.concept, avg(CASE WHEN a.correct THEN 1 ELSE 0 END)::float acc FROM question_attempts a JOIN questions qu ON qu.id=a.question_id
       WHERE a.user_id=$1 AND a.node_id=$2 GROUP BY qu.concept`,
      [userId, node.id],
    ),
    one<{ level: string }>(`SELECT level FROM user_settings WHERE user_id=$1`, [userId]),
    one<{ banca: string | null }>(`SELECT analysis->'exam'->>'organizer' banca FROM edital_versions WHERE project_id=$1 AND status='confirmed'`, [node.project_id]),
  ]);
  const accRow = await one<{ acc: number | null }>(
    `SELECT avg(CASE WHEN correct THEN 1 ELSE 0 END)::float acc FROM (SELECT correct FROM question_attempts WHERE user_id=$1 AND node_id=$2 ORDER BY created_at DESC LIMIT 10) x`,
    [userId, node.id],
  );
  return {
    path: node.kind === "subject" ? node.title : `${node.subject_title} › ${node.title}`,
    excerpt: node.source_excerpt,
    page: node.source_page,
    subtopics: subs.map((s) => s.title),
    sources: mats.map((m) => ({ title: m.title, url: m.url, text: (m.body ?? m.snippet).slice(0, 30_000) })),
    learner: {
      level: settings?.level ?? "iniciante",
      status: prog?.status ?? "not_started",
      accuracy: accRow?.acc ?? null,
      recentErrors: errors.filter((e) => e.acc < 0.6 && e.concept).map((e) => e.concept).slice(0, 6),
      selfRating: prog?.self_rating ?? null,
    },
    banca: banca?.banca ?? null,
  };
}

/** Modo sem IA: aula montada exclusivamente a partir do texto aberto de fontes verificáveis, com citação. */
export function lessonFromSources(c: TeachingContext, variant: number): LessonContent | null {
  const src = c.sources.filter((s) => s.text.length > 300);
  if (!src.length) return null;
  const s = src[variant % src.length];
  if (isLawText(s.text)) return lessonFromLaw(c, s);
  const paras = s.text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 80 && !/^=+/.test(p))
    .slice(0, 8);
  const firstSentence = (p: string) => p.split(/(?<=[.!?])\s+/)[0];
  return {
    objective: `Compreender "${c.path}" conforme o edital${c.page ? ` (p. ${c.page})` : ""}.`,
    prerequisites: [],
    theory: paras.map((p, i) => ({ heading: i === 0 ? "Visão geral" : `Parte ${i + 1}`, text: p })),
    examples: [],
    analogy: null,
    keyPoints: paras.slice(0, 5).map(firstSentence),
    pitfalls: [],
    summary: firstSentence(paras[0] ?? s.text),
    questions: autoQuestions(s.text, s.title),
    flashcards: autoQuestions(s.text, s.title, 4).map((qq) => ({ front: qq.stem.replace(/^Complete[^:]*: /, ""), back: qq.options[Number(qq.answer)] })),
    selfExplainPrompt: `Explique com suas palavras, sem consultar o texto, o que é "${c.path.split(" › ").at(-1)}" e por que é importante.`,
    sourcesUsed: [s.url],
    limitations: "Aula montada apenas com trechos da fonte citada, sem texto gerado. Confira a fonte original para o contexto completo.",
  };
}

/** Matemática/RLM sem fonte de texto: a aula é o método e exemplos resolvidos com números sorteados. */
function lessonFromExercises(c: TeachingContext, kinds: ExerciseKind[]): LessonContent {
  return {
    objective: `Resolver exercícios de "${c.path}"${c.page ? ` (edital, p. ${c.page})` : ""}.`,
    prerequisites: [],
    theory: kinds.map((k) => ({ heading: k.title, text: k.method })),
    examples: [],
    analogy: null,
    keyPoints: kinds.map((k) => `${k.title}: ${k.method.split(/(?<=\.)\s/)[0]}`),
    pitfalls: [],
    summary: "Leia o método, acompanhe os exemplos resolvidos e pratique: cada rodada traz exercícios novos.",
    questions: [],
    flashcards: kinds.map((k) => ({ front: `Como resolver: ${k.title}?`, back: k.method })),
    selfExplainPrompt: `Sem olhar, explique com suas palavras as regras principais de ${kinds[0].title.toLowerCase()}.`,
    sourcesUsed: [],
    limitations: "Método e exercícios escritos pela plataforma (nas contas, com valores sorteados e gabarito calculado). Não são questões de provas anteriores.",
  };
}

const isLawText = (t: string) => /^Art\.\s*\d/.test(t);

/** Lei seca: a aula é o próprio texto oficial, artigo por artigo; questões e cartões saem do texto vigente. */
function lessonFromLaw(c: TeachingContext, s: TeachingContext["sources"][number]): LessonContent {
  const articles = s.text.split(/\n(?=Art\.\s*\d)/).filter((a) => a.trim().length > 20);
  const shown = articles.slice(0, 10);
  const head = (a: string) => a.match(/^Art\.\s*\d+[º°o]?(?:-[A-Z])?/)?.[0].replace(/\s+/g, " ") ?? "Artigo";
  const caput = (a: string) => a.split("\n")[0].replace(/^Art\.\s*\d+[º°o]?(?:-[A-Z])?\s*[.\-–]?\s*/, "");
  const clean = cleanForQuestions(s.text);
  const qs = autoQuestions(clean, s.title, 6);
  return {
    objective: `Ler e memorizar a letra da lei de "${c.path}"${c.page ? ` (edital, p. ${c.page})` : ""}: ${s.title}.`,
    prerequisites: [],
    theory: shown.map((a) => ({ heading: head(a), text: a })),
    examples: [],
    analogy: null,
    keyPoints: shown.slice(0, 6).map((a) => `${head(a)}: ${caput(a).split(/(?<=[.;:])\s/)[0]}`),
    pitfalls: ["Nas provas, as bancas trocam palavras da lei (\"poderá\" × \"deverá\", prazos, \"salvo\", \"exceto\"). Leia cada artigo com atenção a esses termos."],
    summary: articles.length > shown.length ? `Mostramos ${shown.length} de ${articles.length} artigos. Continue a leitura no texto oficial.` : `${articles.length} artigo(s) do texto oficial vigente.`,
    questions: qs,
    flashcards: qs.slice(0, 4).map((qq) => ({ front: qq.stem.replace(/^Complete[^:]*: /, ""), back: qq.options[Number(qq.answer)] })),
    selfExplainPrompt: `Sem olhar o texto, escreva o que diz ${head(shown[0] ?? "")} e em que situação ele se aplica.`,
    sourcesUsed: [s.url],
    limitations: "Texto oficial atualizado (Câmara dos Deputados — LegIn). Anotações entre parênteses indicam alterações; dispositivos revogados aparecem marcados.",
  };
}

/**
 * Gera questões de lacuna a partir de frases da fonte (regra determinística, marcada como origem "auto").
 * O termo omitido é uma palavra-chave da frase; as alternativas erradas vêm de outras frases do mesmo texto.
 */
export function autoQuestions(text: string, sourceTitle: string, max = 4): QuestionOutT[] {
  const sentences = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .filter((x) => x.length >= 50 && x.length <= 260 && !/[=()[\]]{2}/.test(x));
  const words = (s: string) => (s.match(/[\p{L}][\p{L}-]{6,}/gu) ?? []).filter((w) => !/^(também|através|durante|segundo|entretanto|portanto|sobretudo|somente)$/i.test(w));
  const keyOf = (s: string) => [...words(s)].sort((a, b) => b.length - a.length)[0];
  // Uma palavra por raiz (6 letras), para que alternativas não sejam variações umas das outras.
  const pool = [...new Map(sentences.flatMap(words).map((w) => [w.toLowerCase().slice(0, 6), w.toLowerCase()] as const)).values()];
  const out: QuestionOutT[] = [];
  for (const s of sentences) {
    if (out.length >= max) break;
    const key = keyOf(s);
    if (!key) continue;
    const inSentence = new Set(words(s).map((w) => w.toLowerCase()));
    // Distratores plausíveis: palavras de outras frases, com tamanho parecido com o termo correto.
    const distractors = pool
      .filter((w) => !inSentence.has(w) && w.slice(0, 6) !== key.toLowerCase().slice(0, 6)) // sem variações do próprio termo
      .sort((a, b) => Math.abs(a.length - key.length) - Math.abs(b.length - key.length))
      .slice(out.length, out.length + 3);
    if (distractors.length < 3) continue;
    // Mesma caixa do termo correto (maiúscula inicial não pode denunciar o gabarito).
    const cased = /^\p{Lu}/u.test(key) ? distractors.map((w) => w.charAt(0).toUpperCase() + w.slice(1)) : distractors;
    const options = [key, ...cased];
    // Embaralha de forma determinística para o gabarito não ser sempre "A".
    const rot = out.length % options.length;
    const shuffled = [...options.slice(rot), ...options.slice(0, rot)];
    out.push({
      kind: "mcq",
      stem: `Complete a lacuna conforme a fonte: ${s.replace(key, "_____")}`,
      options: shuffled,
      answer: String(shuffled.indexOf(key)),
      explanation: `Trecho original (${sourceTitle}): "${s}"`,
      optionExplanations: shuffled.map((o) => (o === key ? "Termo presente no trecho original." : "Termo de outro trecho da fonte; não completa esta frase.")),
      concept: key,
      difficulty: 1,
    });
  }
  return out;
}

export async function insertQuestions(userId: string, node: NodeInfo, qs: QuestionOutT[], origin: "ai" | "auto", sourceRef: string | null) {
  const ids: string[] = [];
  for (const x of qs) {
    const valid = x.kind === "tf" ? ["C", "E"].includes(x.answer) : Number.isInteger(Number(x.answer)) && Number(x.answer) >= 0 && Number(x.answer) < x.options.length;
    if (!valid) continue; // descarta saídas com gabarito inconsistente
    const r = await one<{ id: string }>(
      `INSERT INTO questions(user_id, project_id, node_id, kind, stem, options, answer, explanation, option_explanations, concept, difficulty, origin, source_ref)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [userId, node.project_id, node.id, x.kind, x.stem, JSON.stringify(x.options), x.answer, x.explanation, JSON.stringify(x.optionExplanations), x.concept, x.difficulty, origin, sourceRef],
    );
    ids.push(r!.id);
  }
  return ids;
}

export async function addFlashcards(userId: string, node: NodeInfo, cards: { front: string; back: string }[], origin: "ai" | "auto" | "user" | "error") {
  for (const c of cards)
    await q(`INSERT INTO flashcards(user_id, project_id, node_id, front, back, origin, fsrs) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [
      userId,
      node.project_id,
      node.id,
      c.front.slice(0, 1000),
      c.back.slice(0, 2000),
      origin,
      JSON.stringify(newCard()),
    ]);
}

export class NoSourceError extends UserError {}

/** Cria uma aula (IA quando configurada; senão a partir de fontes abertas) e persiste questões e flashcards. */
export async function createLesson(userId: string, nodeId: string) {
  const node = await getNode(userId, nodeId);
  if (!node) throw new Error("Assunto não encontrado");
  const prog = await one<{ teaching_variant: number }>(`SELECT teaching_variant FROM learning_progress WHERE user_id=$1 AND node_id=$2`, [userId, nodeId]);
  const prevCount = await one<{ n: number }>(`SELECT count(*)::int n FROM lessons WHERE user_id=$1 AND node_id=$2`, [userId, nodeId]);
  const variant = Math.max(prog?.teaching_variant ?? 0, prevCount?.n ?? 0);
  const ctx = await buildContext(userId, node);
  const kinds = exercisesFor(node.title, node.subject_title);

  let content: LessonContent;
  let mode: "ai" | "sources";
  if (aiEnabled("TeacherAgent")) {
    content = await teach(userId, ctx, variant);
    const allowed = new Set(ctx.sources.map((s) => s.url));
    content.sourcesUsed = content.sourcesUsed.filter((u) => allowed.has(u)); // nunca aceitar links não fornecidos
    mode = "ai";
  } else {
    const c = lessonFromSources(ctx, variant) ?? (kinds.length ? lessonFromExercises(ctx, kinds) : null);
    if (!c) throw new NoSourceError("Nenhum material com texto aberto foi encontrado para este assunto. Pesquise materiais na Biblioteca.");
    content = c;
    mode = "sources";
  }
  // Exercícios calculados (matemática/RLM) entram em qualquer modo: o gabarito é conta, não opinião.
  // Um só lote: exemplos resolvidos e questões nunca repetem o mesmo item (o exemplo entregaria a resposta).
  const batch = makeExercises(kinds, 6, Date.now() + variant);
  const exercises = batch.slice(0, 4);
  if (exercises.length) {
    content.examples = [...batch.slice(4).map((e) => `${e.stem}\nResolução: ${e.explanation.split("\nMétodo")[0]}`), ...content.examples];
    content.questions = [...exercises, ...content.questions];
    if (mode === "sources" && content.sourcesUsed.length) content.theory = [...kinds.map((k) => ({ heading: `${k.title} — regra`, text: k.method })), ...content.theory];
  }
  const sources = ctx.sources.filter((s) => content.sourcesUsed.includes(s.url)).map((s) => ({ title: s.title, url: s.url }));
  const lesson = await one<{ id: string }>(
    `INSERT INTO lessons(user_id, node_id, variant, mode, content, sources) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [userId, nodeId, variant, mode, JSON.stringify(content), JSON.stringify(sources)],
  );
  // A tela lista as mais recentes primeiro: os exercícios entram por último para aparecer antes das lacunas da fonte.
  const fromSource = await insertQuestions(userId, node, content.questions.slice(exercises.length), mode === "ai" ? "ai" : "auto", mode === "ai" ? null : sources[0]?.url ?? null);
  const qIds = [...(await insertQuestions(userId, node, exercises, "auto", null)), ...fromSource];
  await addFlashcards(userId, node, content.flashcards, mode === "ai" ? "ai" : "auto");
  await q(
    `INSERT INTO learning_progress(user_id, node_id, status, lessons_seen, last_studied_at) VALUES ($1,$2,'learning',1,now())
     ON CONFLICT (user_id,node_id) DO UPDATE SET lessons_seen = learning_progress.lessons_seen + 1, last_studied_at=now(),
       status = CASE WHEN learning_progress.status='not_started' THEN 'learning' ELSE learning_progress.status END`,
    [userId, nodeId],
  );
  await completePlanItems(userId, node.project_id, "learn", nodeId);
  await markActiveToday(userId);
  await checkAchievements(userId);
  return { lessonId: lesson!.id, questionIds: qIds };
}

/** Questões extras para praticar (IA) — sempre identificadas como originais. */
export async function generatePractice(userId: string, nodeId: string, n = 5) {
  const node = await getNode(userId, nodeId);
  if (!node) throw new Error("Assunto não encontrado");
  const kinds = exercisesFor(node.title, node.subject_title);
  if (kinds.length) return insertQuestions(userId, node, makeExercises(kinds, n), "auto", null); // números novos a cada rodada
  const ctx = await buildContext(userId, node);
  if (!aiEnabled("QuestionAgent")) {
    const srcs = ctx.sources.filter((s) => s.text.length > 300);
    if (!srcs.length) throw new NoSourceError("Sem IA e sem material com texto aberto para gerar questões. Pesquise materiais na Biblioteca.");
    const seen = new Set((await q<{ stem: string }>(`SELECT stem FROM questions WHERE user_id=$1 AND node_id=$2`, [userId, nodeId])).map((r) => r.stem));
    const ids: string[] = [];
    for (const s of srcs) {
      if (ids.length >= n) break;
      const fresh = autoQuestions(isLawText(s.text) ? cleanForQuestions(s.text) : s.text, s.title, 30).filter((x) => !seen.has(x.stem)).slice(0, n - ids.length);
      if (fresh.length) ids.push(...(await insertQuestions(userId, node, fresh, "auto", s.url)));
    }
    if (!ids.length) throw new NoSourceError("As fontes abertas deste assunto já foram esgotadas para questões automáticas. Pesquise mais materiais.");
    return ids;
  }
  const level = ctx.learner.accuracy == null ? 2 : ctx.learner.accuracy > 0.8 ? 4 : ctx.learner.accuracy > 0.6 ? 3 : 2;
  const { questions } = await makeQuestions(userId, ctx, n, level);
  return insertQuestions(userId, node, questions, "ai", null);
}

export async function completePlanItems(userId: string, projectId: string, kind: string, nodeId: string | null) {
  await q(
    `UPDATE plan_items SET status='done' WHERE id IN (
       SELECT id FROM plan_items WHERE user_id=$1 AND project_id=$2 AND kind=$3 AND status='pending' AND day <= CURRENT_DATE
       AND ($4::uuid IS NULL OR node_id=$4) ORDER BY day LIMIT 1)`,
    [userId, projectId, kind, nodeId],
  );
}

export function isCorrect(kind: string, answer: string, chosen: string) {
  return kind === "open" ? chosen === "C" : answer.trim().toUpperCase() === chosen.trim().toUpperCase();
}

/**
 * Registra uma resposta: feedback imediato, erro vira flashcard (recuperação ativa), domínio é recalculado
 * e XP só é concedido por melhora real de situação do assunto.
 */
export async function recordAttempt(
  userId: string,
  input: { questionId: string; chosen: string; confidence?: number | null; timeMs?: number | null; simuladoId?: string | null },
) {
  const qu = await one<{ id: string; node_id: string; project_id: string; kind: string; answer: string; stem: string; options: string[]; explanation: string; option_explanations: string[]; concept: string }>(
    `SELECT id, node_id, project_id, kind, answer, stem, options, explanation, option_explanations, concept FROM questions WHERE id=$1 AND user_id=$2`,
    [input.questionId, userId],
  );
  if (!qu) throw new Error("Questão não encontrada");
  const correct = isCorrect(qu.kind, qu.answer, input.chosen);
  await q(`INSERT INTO question_attempts(user_id, question_id, node_id, simulado_id, chosen, correct, confidence, time_ms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [
    userId,
    qu.id,
    qu.node_id,
    input.simuladoId ?? null,
    input.chosen,
    correct,
    input.confidence ?? null,
    input.timeMs ?? null,
  ]);
  if (!correct) {
    const exists = await one(`SELECT 1 FROM flashcards WHERE user_id=$1 AND origin='error' AND front=$2`, [userId, qu.stem.slice(0, 1000)]);
    const right = qu.kind === "mcq" ? qu.options[Number(qu.answer)] : qu.kind === "tf" ? (qu.answer === "C" ? "Certo" : "Errado") : qu.answer;
    if (!exists) {
      const node = await getNode(userId, qu.node_id);
      if (node) await addFlashcards(userId, node, [{ front: qu.stem, back: `${right}\n\n${qu.explanation}` }], "error");
    }
  }
  const prog = await recomputeProgress(userId, qu.node_id);
  if (STATUS_RANK[prog.after] > STATUS_RANK[prog.before] && prog.before !== "not_started") {
    await awardXp(userId, prog.after === "mastered" ? XP.topicMastered : XP.topicImproved, `Evolução: ${prog.after}`);
  }
  // Muitos erros seguidos: muda a estratégia de ensino na próxima aula.
  if (prog.after === "reinforce") await q(`UPDATE learning_progress SET teaching_variant = teaching_variant + 1 WHERE user_id=$1 AND node_id=$2 AND status='reinforce' AND teaching_variant < lessons_seen`, [userId, qu.node_id]);
  if (!input.simuladoId) {
    const today = await one<{ n: number }>(`SELECT count(*)::int n FROM question_attempts WHERE user_id=$1 AND node_id=$2 AND created_at::date=CURRENT_DATE`, [userId, qu.node_id]);
    if ((today?.n ?? 0) >= 5) await completePlanItems(userId, qu.project_id, "practice", qu.node_id);
    await markActiveToday(userId);
    await checkAchievements(userId);
  }
  return { correct, answer: qu.answer, explanation: qu.explanation, optionExplanations: qu.option_explanations, concept: qu.concept, status: prog.after };
}
