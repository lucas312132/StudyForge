import { q } from "../db";
import { loadRules, toCertoErrado } from "./approval";
import { exercisesFor, makeExercises, rng } from "./exercises";
import { loadUnits } from "./planner";
import { getNode, insertQuestions } from "./teaching";

/**
 * Sessão de estudo contínua: regra curta → questões do assunto da vez → revisões vencidas → erros recentes.
 * Tudo intercalado, sem precisar navegar entre telas. Cada resposta usa os mesmos registros do resto do app
 * (tentativas, FSRS, domínio), então a sessão alimenta o plano e o desempenho.
 */
export type SessionQuestion = { id: string; kind: "mcq" | "tf"; stem: string; options: string[]; origin: string; source_ref: string | null };
export type SessionItem =
  | { type: "rule"; topic: string; subject: string; title: string; text: string; nodeId: string }
  | { type: "question"; topic: string; subject: string; reason: string; question: SessionQuestion }
  | { type: "card"; topic: string; subject: string; id: string; front: string; back: string };

const PRIORITY: Record<string, number> = { reinforce: 0, learning: 1, developing: 2, not_started: 3, reviewing: 4, mastered: 5 };

async function unanswered(userId: string, nodeId: string, limit: number, cebraspe: boolean) {
  return q<SessionQuestion>(
    `SELECT id, kind, stem, options, origin, source_ref FROM questions qu
     WHERE user_id=$1 AND node_id=$2 AND kind IN ('mcq','tf') AND NOT EXISTS (SELECT 1 FROM question_attempts a WHERE a.question_id=qu.id)
     ORDER BY (origin='real') DESC, (kind='tf' AND $4) DESC, created_at DESC LIMIT $3`,
    [userId, nodeId, limit, cebraspe],
  );
}

/** Questões para um assunto: as ainda não respondidas; se faltarem e houver gerador, cria novas na hora. */
async function questionsFor(userId: string, nodeId: string, n: number, cebraspe: boolean) {
  let qs = await unanswered(userId, nodeId, n, cebraspe);
  if (qs.length < n) {
    const node = await getNode(userId, nodeId);
    const kinds = node ? exercisesFor(node.title, node.subject_title) : [];
    if (node && kinds.length) {
      const made = makeExercises(kinds, n - qs.length);
      // Banca Cebraspe: treina no formato da prova (julgar item como Certo/Errado).
      const r = rng(Date.now());
      await insertQuestions(userId, node, cebraspe ? made.map((x) => toCertoErrado(x, r)) : made, "auto", null);
      qs = await unanswered(userId, nodeId, n, cebraspe);
    }
  }
  return qs;
}

/**
 * `size`: nº de itens (as cotas de cada tipo escalam junto). `final` (reta final, perto da prova): não abre assunto
 * novo e dá mais espaço a erros, revisões e questões de provas anteriores.
 */
export async function buildSession(userId: string, projectId: string, size = 10, subjectId?: string, final = false): Promise<SessionItem[]> {
  const rules = await loadRules(projectId);
  const k = (n: number) => Math.max(1, Math.round((n * size) / 10));
  const all = (await loadUnits(userId, projectId)).filter((u) => !subjectId || u.subjectId === subjectId).sort((a, b) => (PRIORITY[a.status] ?? 9) - (PRIORITY[b.status] ?? 9) || b.weight - a.weight);
  const started = all.filter((u) => u.status !== "not_started");
  const units = final && started.length ? started : all;

  // Assunto principal e um secundário (intercalação), entre os que têm questões ou gerador.
  const focus: { unit: (typeof units)[number]; qs: SessionQuestion[] }[] = [];
  for (const u of units) {
    if (focus.length >= 2) break;
    const qs = await questionsFor(userId, u.id, focus.length ? k(2) : Math.max(2, k(final ? 3 : 4)), rules.cebraspe);
    if (qs.length) focus.push({ unit: u, qs });
  }

  const focusIds = focus.flatMap((f) => f.qs.map((x) => x.id));
  const [cards, errors, past] = await Promise.all([
    q<{ id: string; front: string; back: string; topic: string; subject: string }>(
      `SELECT f.id, f.front, f.back, n.title topic, coalesce(p.title, n.title) subject FROM flashcards f
       JOIN syllabus_nodes n ON n.id=f.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
       WHERE f.user_id=$1 AND f.project_id=$2 AND f.due <= now() ORDER BY f.due LIMIT $3`,
      [userId, projectId, k(final ? 4 : 3)],
    ),
    // Errou e ainda não acertou depois: volta para nova tentativa.
    q<SessionQuestion & { topic: string; subject: string }>(
      `SELECT DISTINCT ON (qu.id) qu.id, qu.kind, qu.stem, qu.options, qu.origin, qu.source_ref, n.title topic, coalesce(p.title, n.title) subject
       FROM question_attempts a JOIN questions qu ON qu.id=a.question_id JOIN syllabus_nodes n ON n.id=qu.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
       WHERE a.user_id=$1 AND qu.project_id=$2 AND qu.kind IN ('mcq','tf') AND a.correct=false AND a.simulado_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM question_attempts b WHERE b.question_id=qu.id AND b.correct AND b.created_at > a.created_at)
       ORDER BY qu.id, a.created_at DESC LIMIT $3`,
      [userId, projectId, k(final ? 4 : 2)],
    ),
    // Questões de provas anteriores importadas pelo aluno: as mais próximas da prova real ganham vaga fixa.
    q<SessionQuestion & { topic: string; subject: string }>(
      `SELECT qu.id, qu.kind, qu.stem, qu.options, qu.origin, qu.source_ref, n.title topic, coalesce(p.title, n.title) subject
       FROM questions qu JOIN syllabus_nodes n ON n.id=qu.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
       WHERE qu.user_id=$1 AND qu.project_id=$2 AND qu.origin='real' AND qu.kind IN ('mcq','tf') AND n.removed_in_version_id IS NULL
         AND ($4::uuid IS NULL OR n.id=$4 OR n.parent_id=$4 OR p.parent_id=$4)
         AND NOT (qu.id = ANY($3::uuid[]))
         AND NOT EXISTS (SELECT 1 FROM question_attempts a WHERE a.question_id=qu.id)
       ORDER BY random() LIMIT $5`,
      [userId, projectId, focusIds, subjectId ?? null, k(final ? 3 : 2)],
    ),
  ]);

  const out: SessionItem[] = [];
  const asQ = (u: (typeof units)[number], question: SessionQuestion, reason: string): SessionItem => ({ type: "question", topic: u.title, subject: u.subjectTitle, reason, question });
  const main = focus[0];
  if (main) {
    const node = await getNode(userId, main.unit.id);
    const kind = node ? exercisesFor(node.title, node.subject_title)[0] : undefined;
    if (kind) out.push({ type: "rule", topic: main.unit.title, subject: main.unit.subjectTitle, title: kind.title, text: kind.method, nodeId: main.unit.id });
    const why = main.unit.status === "reinforce" ? "Ponto fraco: reforço" : main.unit.status === "not_started" ? "Assunto novo do edital" : "Assunto em andamento";
    out.push(...main.qs.slice(0, k(2)).map((x) => asQ(main.unit, x, why)));
  }
  const firstCards = k(2);
  out.push(...cards.slice(0, firstCards).map((c): SessionItem => ({ type: "card", ...c })));
  if (focus[1]) out.push(...focus[1].qs.map((x) => asQ(focus[1].unit, x, "Intercalação: outro assunto")));
  out.push(...past.map((e): SessionItem => ({ type: "question", topic: e.topic, subject: e.subject, reason: "Questão de prova anterior", question: e })));
  out.push(...errors.map((e): SessionItem => ({ type: "question", topic: e.topic, subject: e.subject, reason: "Você errou esta antes", question: e })));
  if (main) out.push(...main.qs.slice(k(2)).map((x) => asQ(main.unit, x, "Fixação")));
  out.push(...cards.slice(firstCards).map((c): SessionItem => ({ type: "card", ...c })));
  return out.slice(0, size);
}
