import type { QuestionOutT } from "../ai/agents";
import { q } from "../db";
import type { Rng } from "./exercises";

/**
 * Raio-X da aprovação: compara o desempenho real do aluno com a regra do edital (nota de corte, mínimo,
 * nº de itens por disciplina) e mostra onde estão os pontos mais baratos de ganhar.
 * Tudo calculado das tentativas registradas; sem dado suficiente, diz "sem dados" em vez de chutar.
 */
export type Rules = { banca: string | null; cebraspe: boolean; totalItems: number | null; minPct: number | null; minPoints: number | null; minPctPerSubject: number | null };

const MIN_ATTEMPTS = 5; // abaixo disso a taxa de acerto não diz nada
export const TARGET = 0.8;

export function parseRules(organizer: string | null, text: string): Rules {
  const t = text.replace(/\s+/g, " ");
  const items = t.match(/(\d{2,3})\s*(?:itens|quest[õo]es)/i);
  // Frases sobre "cada/qualquer disciplina" são o mínimo por disciplina; as demais, o mínimo da prova.
  const sentences = t.split(/(?<=[.;])\s+/);
  const perSubj = /(cada|qualquer)[^.;]{0,40}(disciplina|bloco|m[óo]dulo|mat[ée]ria)/i;
  const pctRe = /(?:inferior a|m[íi]nim[oa],? de|m[íi]nimo,?)\s*(\d{1,2}(?:,\d+)?)\s*%/i;
  const pct = sentences.filter((x) => !perSubj.test(x)).map((x) => x.match(pctRe)).find(Boolean);
  const pctSubj = sentences.filter((x) => perSubj.test(x)).map((x) => x.match(pctRe)).find(Boolean);
  const pts = t.match(/(?:nota|pontua[çc][ãa]o)\s*m[íi]nima\s*(?:de\s*)?(\d{1,3}(?:,\d+)?)\s*pontos/i);
  const n = (s?: string) => (s ? Number(s.replace(",", ".")) : null);
  return {
    banca: organizer,
    cebraspe: /cebraspe|cespe/i.test(`${organizer ?? ""} ${t}`),
    totalItems: n(items?.[1]),
    minPct: pct ? n(pct[1])! / 100 : null,
    minPoints: n(pts?.[1]),
    minPctPerSubject: pctSubj ? n(pctSubj[1])! / 100 : null,
  };
}

/** Pontos esperados por item. No Cebraspe uma errada anula uma certa; abaixo de 50% de acerto, deixar em branco rende mais. */
export const perItem = (acc: number, cebraspe: boolean) => (cebraspe ? Math.max(2 * acc - 1, 0) : acc);

export type SubjectIn = { id: string; title: string; items: number | null; n: number; correct: number };
export type SubjectOut = SubjectIn & { itemsUsed: number; estimatedItems: boolean; acc: number | null; points: number | null; gain: number | null; belowMin: boolean };

export function project(rules: Rules, subjects: SubjectIn[]) {
  const known = subjects.filter((s) => s.items);
  const knownSum = known.reduce((a, s) => a + s.items!, 0);
  // Sem nº de itens por disciplina: divide o restante do total igualmente (marcado como estimado).
  const rest = subjects.length - known.length;
  const share = rest && rules.totalItems && rules.totalItems > knownSum ? (rules.totalItems - knownSum) / rest : rest && !known.length ? 1 : 0;
  const rows: SubjectOut[] = subjects.map((s) => {
    const itemsUsed = s.items ?? share;
    const acc = s.n >= MIN_ATTEMPTS ? s.correct / s.n : null;
    const points = acc === null ? null : itemsUsed * perItem(acc, rules.cebraspe);
    const gain = acc === null ? null : itemsUsed * Math.max(perItem(TARGET, rules.cebraspe) - perItem(acc, rules.cebraspe), 0);
    // Abaixo do mínimo por disciplina = eliminado, mesmo com nota total boa.
    const belowMin = acc !== null && rules.minPctPerSubject !== null && perItem(acc, rules.cebraspe) < rules.minPctPerSubject;
    return { ...s, itemsUsed, estimatedItems: s.items == null, acc, points, gain, belowMin };
  });
  const measured = rows.filter((r) => r.points !== null);
  const total = rows.reduce((a, r) => a + r.itemsUsed, 0);
  const measuredItems = measured.reduce((a, r) => a + r.itemsUsed, 0);
  const projected = measuredItems ? measured.reduce((a, r) => a + r.points!, 0) / measuredItems : null;
  const fromPoints = rules.minPoints && (rules.totalItems || total) ? rules.minPoints / (rules.totalItems || total) : null;
  const cut = Math.max(rules.minPct ?? 0, fromPoints && fromPoints <= 1 ? fromPoints : 0) || null;
  return {
    rows: rows.sort((a, b) => Number(b.belowMin) - Number(a.belowMin) || (b.gain ?? -1) - (a.gain ?? -1) || b.itemsUsed - a.itemsUsed),
    projected, // fração da nota máxima, só nas disciplinas medidas
    coverage: total ? measuredItems / total : 0,
    cut,
    unmeasured: rows.filter((r) => r.acc === null),
  };
}

/** Questão de múltipla escolha → item Certo/Errado (estilo Cebraspe): metade das vezes com a alternativa certa. */
export function toCertoErrado(x: QuestionOutT, r: Rng): QuestionOutT {
  if (x.kind !== "mcq" || !x.options.length) return x;
  const right = Number(x.answer);
  const wrong = x.options.map((_, i) => i).filter((i) => i !== right);
  const idx = r() < 0.5 || !wrong.length ? right : wrong[Math.floor(r() * wrong.length)];
  const ok = idx === right;
  return {
    ...x,
    kind: "tf",
    stem: `${x.stem}\n\nResposta proposta: ${x.options[idx]}\n\nJulgue: a resposta proposta está certa ou errada?`,
    options: [],
    answer: ok ? "C" : "E",
    explanation: ok ? x.explanation : `O item está errado: a resposta é "${x.options[right]}".\n${x.explanation}`,
    optionExplanations: [],
  };
}

export async function loadRules(projectId: string): Promise<Rules> {
  const [v] = await q<{ organizer: string | null; criteria: string[] | null; pages: string[] | null }>(
    `SELECT analysis->'exam'->>'organizer' organizer, analysis->'criteria' criteria, pages FROM edital_versions
     WHERE project_id=$1 AND status='confirmed' ORDER BY version DESC LIMIT 1`,
    [projectId],
  );
  return parseRules(v?.organizer ?? null, [...(v?.criteria ?? []), ...(v?.pages ?? [])].join(" "));
}

export async function approvalReport(userId: string, projectId: string) {
  const [rules, subjects] = await Promise.all([
    loadRules(projectId),
    q<SubjectIn>(
      `WITH att AS (
         SELECT CASE WHEN n.kind='subject' THEN n.id WHEN p.kind='subject' THEN p.id ELSE g.id END sid, a.correct
         FROM question_attempts a JOIN syllabus_nodes n ON n.id=a.node_id
         LEFT JOIN syllabus_nodes p ON p.id=n.parent_id LEFT JOIN syllabus_nodes g ON g.id=p.parent_id
         WHERE a.user_id=$1 AND n.project_id=$2 AND a.created_at > now() - interval '60 days')
       SELECT s.id, s.title, s.question_count items, count(att.sid)::int n, count(*) FILTER (WHERE att.correct)::int correct
       FROM syllabus_nodes s LEFT JOIN att ON att.sid=s.id
       WHERE s.user_id=$1 AND s.project_id=$2 AND s.kind='subject' AND s.removed_in_version_id IS NULL
       GROUP BY s.id, s.title, s.question_count, s.position ORDER BY s.position`,
      [userId, projectId],
    ),
  ]);
  const [byOrigin] = await q<{ real_n: number; real_ok: number; other_n: number; other_ok: number }>(
    `SELECT count(*) FILTER (WHERE qu.origin='real')::int real_n, count(*) FILTER (WHERE qu.origin='real' AND a.correct)::int real_ok,
            count(*) FILTER (WHERE qu.origin<>'real')::int other_n, count(*) FILTER (WHERE qu.origin<>'real' AND a.correct)::int other_ok
     FROM question_attempts a JOIN questions qu ON qu.id=a.question_id
     WHERE a.user_id=$1 AND qu.project_id=$2 AND a.created_at > now() - interval '60 days'`,
    [userId, projectId],
  );
  return { rules, ...project(rules, subjects), byOrigin };
}

/** Compara o acerto em questões de provas reais com o das questões da plataforma (só com amostra mínima). */
export function realVsPlatform(b: { real_n: number; real_ok: number; other_n: number; other_ok: number } | undefined) {
  if (!b || b.real_n < MIN_ATTEMPTS * 2 || b.other_n < MIN_ATTEMPTS * 2) return null;
  const real = b.real_ok / b.real_n;
  const other = b.other_ok / b.other_n;
  return { real, other, realN: b.real_n, otherN: b.other_n, harder: other - real >= 0.1 };
}

/** Nota projetada ao fim de cada uma das últimas 8 semanas (mesma regra: janela de 60 dias até aquela data). */
export async function approvalHistory(userId: string, projectId: string, rules: Rules) {
  const rows = await q<SubjectIn & { wk: string; wend: string }>(
    `WITH weeks AS (SELECT generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') + interval '7 days' wend),
     att AS (
       SELECT CASE WHEN n.kind='subject' THEN n.id WHEN p.kind='subject' THEN p.id ELSE g.id END sid, a.correct, a.created_at
       FROM question_attempts a JOIN syllabus_nodes n ON n.id=a.node_id
       LEFT JOIN syllabus_nodes p ON p.id=n.parent_id LEFT JOIN syllabus_nodes g ON g.id=p.parent_id
       WHERE a.user_id=$1 AND n.project_id=$2)
     SELECT to_char(w.wend - interval '1 day','DD/MM') wk, w.wend::text wend, s.id, s.title, s.question_count items,
       count(att.sid)::int n, count(*) FILTER (WHERE att.correct)::int correct
     FROM weeks w CROSS JOIN syllabus_nodes s
     LEFT JOIN att ON att.sid=s.id AND att.created_at < w.wend AND att.created_at >= w.wend - interval '60 days'
     WHERE s.user_id=$1 AND s.project_id=$2 AND s.kind='subject' AND s.removed_in_version_id IS NULL
     GROUP BY w.wend, s.id, s.title, s.question_count ORDER BY w.wend`,
    [userId, projectId],
  );
  return Object.values(Object.groupBy(rows, (r) => r.wend))
    .map((ss) => ({ wk: ss![0].wk, projected: project(rules, ss!).projected }))
    .filter((x): x is { wk: string; projected: number } => x.projected !== null)
    .map((x) => ({ wk: x.wk, nota: Math.round(x.projected * 100) }));
}
