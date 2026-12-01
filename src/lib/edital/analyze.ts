import fs from "node:fs/promises";
import { AIError, aiEnabled, generateObject, UNTRUSTED_RULE } from "../ai/provider";
import { one, q, tx } from "../db";
import { UserError } from "../errors";
import { containsExcerpt, coverage, normalize } from "../text";
import { extractText, type FileKind } from "./extract";
import { fillWeights, isoDate, parseHeuristic } from "./heuristic";
import { z } from "zod/v4";
import { AnalysisSchema, type Analysis, type Draft, type DraftNode } from "./types";

/** Texto com marcadores de página; PDF digitalizado (sem texto) vai como anexo. */
function docInput(pages: string[], pdf: Buffer | null) {
  const text = pages.map((p, i) => `[[página ${i + 1}]]\n${p}`).join("\n");
  const hasText = text.replace(/\s|\[\[página \d+\]\]/g, "").length > 200;
  return {
    attachments: !hasText && pdf ? [{ kind: "pdf" as const, mediaType: "application/pdf", base64: pdf.toString("base64") }] : [],
    doc: hasText ? `<documento>\n${text}\n</documento>` : "O edital está no PDF anexo (documento digitalizado).",
  };
}

/** EditalAnalyzer + SyllabusMapper: lê o documento inteiro e devolve a estrutura hierárquica. Com `role`, só o conteúdo desse cargo. */
async function analyzeWithAI(userId: string, pages: string[], pdf: Buffer | null, role: string | null = null): Promise<Analysis> {
  const { attachments, doc } = docInput(pages, pdf);
  const only = role
    ? `\n\nCargo escolhido pelo candidato: "${role}". Extraia SOMENTE as disciplinas que valem para esse cargo: as comuns a todos os cargos (ou ao grupo dele) e as específicas dele. Ignore o conteúdo dos outros cargos.`
    : "";
  return generateObject({
    agent: "EditalAnalyzer",
    userId,
    schema: AnalysisSchema,
    maxTokens: 32000,
    attachments,
    system: `Você é o EditalAnalyzer, especialista em editais de concursos e exames.
${UNTRUSTED_RULE}
Tarefa: extrair do documento, de forma literal e completa, a estrutura do conteúdo programático.
Regras:
- Use SOMENTE a seção de conteúdo programático (ou "objetos de avaliação"/"conhecimentos básicos e específicos"). Cronograma, retificações ("onde se lê/leia-se"), requisitos, vagas e demais regras do edital NÃO são disciplinas nem assuntos.
- Se o documento não tiver essa seção (ex.: edital de retificação ou aviso), devolva "subjects" vazio e explique em "warnings".
- Liste TODAS as disciplinas, assuntos e subassuntos exatamente como aparecem. Não resuma, não agrupe, não acrescente.
- Cada assunto é um item separado. Conteúdo em texto corrido ("Ortografia. Acentuação gráfica. Crase.") ou em lista com ";" ou "-" vira um assunto por trecho. Nunca junte vários assuntos num item só.
- Um título em CAIXA ALTA seguido de itens numerados a partir de 1 ("5. NOÇÕES DE DIREITO PENAL. 1. Infração penal…") é uma NOVA disciplina, mesmo que apareça logo depois de outra.
- Itens numerados "1.1", "1.2"… são subassuntos do item "1".
- "title": sem a numeração do edital, sem ":" ou "." no fim e sem travessão no início ("1. LÍNGUA PORTUGUESA:" vira "LÍNGUA PORTUGUESA"). O "excerpt" continua literal.
- Nunca inclua tópicos ausentes do documento. Se algo estiver ilegível ou ambíguo, registre em "warnings".
- "excerpt": copie um trecho literal curto (até 160 caracteres) do documento onde o item aparece.
- "page": número da página indicado pelo marcador [[página N]] (ou da página do PDF). null se não souber.
- Peso e quantidade de questões apenas se o documento informar; caso contrário null.`,
    prompt: doc + only,
  });
}

const RolesSchema = z.object({
  roles: z.array(z.string()).describe("Cargos/especialidades com conteúdo programático próprio, com o nome exatamente como no edital"),
});

/** Cargos com conteúdo programático próprio. Lista vazia ou com um só: o edital é lido inteiro. */
async function listRoles(userId: string, pages: string[], pdf: Buffer | null): Promise<string[]> {
  const { attachments, doc } = docInput(pages, pdf);
  const r = await generateObject({
    agent: "EditalRoles",
    userId,
    schema: RolesSchema,
    maxTokens: 4000,
    attachments,
    system: `Você lê editais de concursos.
${UNTRUSTED_RULE}
Tarefa: listar os cargos (ou áreas/especialidades) que têm conhecimentos específicos DIFERENTES no conteúdo programático.
- Use o nome exatamente como aparece no edital, com código e área/especialidade quando houver (ex.: "Cargo 2: Técnico Judiciário – Área Administrativa").
- Um item por cargo/especialidade que o candidato escolhe na inscrição. Não liste disciplinas.
- Se o edital tem um cargo só, ou se todos os cargos têm exatamente o mesmo conteúdo, devolva lista vazia.`,
    prompt: doc,
  });
  return [...new Set(r.roles.map((s) => s.trim()).filter(Boolean))].slice(0, 200);
}

// "1. LÍNGUA PORTUGUESA:" → "LÍNGUA PORTUGUESA" (modelos menores copiam a numeração do edital).
const cleanTitle = (t: string) => t.trim().replace(/^[-–•]\s*/, "").replace(/^\d{1,2}(?:\.\d{1,2})*[.)]?\s+(?=\S)/, "").replace(/\s*[:.;]$/, "");

const toNode = (n: { title: string; page: number | null; excerpt: string | null }, children: DraftNode[] = []): DraftNode => ({
  title: cleanTitle(n.title),
  page: n.page,
  excerpt: n.excerpt,
  flags: [],
  children,
});

export function analysisToDraft(a: Analysis): Draft {
  return {
    ...a,
    exam: { ...a.exam, examDate: isoDate(a.exam.examDate) }, // a IA pode devolver "14/06/2026": o campo de data só aceita ISO
    subjects: a.subjects.map((s) => ({
      ...toNode(s, s.topics.map((t) => toNode(t, t.subtopics.map((st) => toNode(st))))),
      weight: s.weight,
      questionCount: s.questionCount,
    })),
  };
}

/**
 * A IA às vezes devolve a disciplina sem assuntos ou com tudo num item só. Se o leitor por regras achou a mesma
 * disciplina com mais assuntos (trechos literais do texto), usa os dele.
 */
export function fillMissingTopics(ai: Draft, rules: Draft): Draft {
  // Título repetido (a mesma disciplina em vários cargos): não dá para saber qual é a do cargo escolhido, então não copia.
  const seen = Object.groupBy(rules.subjects, (s) => normalize(s.title));
  const byTitle = new Map(Object.entries(seen).flatMap(([k, v]) => (v!.length === 1 ? [[k, v![0]] as const] : [])));
  return {
    ...ai,
    subjects: ai.subjects.map((s) => {
      const r = byTitle.get(normalize(s.title));
      return s.children.length <= 1 && r && r.children.length > s.children.length ? { ...s, children: r.children } : s;
    }),
  };
}

/** Confere cada item contra o texto extraído: o que não for localizado é sinalizado para revisão humana. */
export function validateAgainstText(d: Draft, fullText: string, paged = true): Draft {
  const check = (n: DraftNode, depth: number): DraftNode => {
    const flags = new Set(n.flags);
    const found = (n.excerpt && containsExcerpt(fullText, n.excerpt)) || coverage(n.title, fullText) >= 0.8;
    if (!found) flags.add("not_in_text");
    if (paged && n.page == null) flags.add("no_page");
    if (depth === 0 && n.weight == null && n.questionCount == null) flags.add("no_weight");
    return { ...n, flags: [...flags], children: n.children.map((c) => check(c, depth + 1)) };
  };
  return { ...d, subjects: d.subjects.map((s) => check(s, 0)) };
}

export const pathKeys = (d: { subjects: DraftNode[] }) => {
  const out = new Map<string, string>();
  const walk = (n: DraftNode, prefix: string[]) => {
    const p = [...prefix, n.title];
    out.set(p.map(normalize).join("/"), p.join(" › "));
    n.children.forEach((c) => walk(c, p));
  };
  d.subjects.forEach((s) => walk(s, []));
  return out;
};

export function diffDrafts(prev: { subjects: DraftNode[] }, next: { subjects: DraftNode[] }) {
  const a = pathKeys(prev);
  const b = pathKeys(next);
  return {
    added: [...b].filter(([k]) => !a.has(k)).map(([, v]) => v),
    removed: [...a].filter(([k]) => !b.has(k)).map(([, v]) => v),
    kept: [...b].filter(([k]) => a.has(k)).length,
  };
}

/** Árvore confirmada atual (ativa) de um projeto, no formato de rascunho. */
export async function currentTree(projectId: string): Promise<DraftNode[]> {
  const rows = await q<{ id: string; parent_id: string | null; title: string; source_page: number | null; source_excerpt: string | null; weight: string | null; question_count: number | null; flags: string[] }>(
    `SELECT id, parent_id, title, source_page, source_excerpt, weight, question_count, flags FROM syllabus_nodes
     WHERE project_id=$1 AND removed_in_version_id IS NULL ORDER BY position`,
    [projectId],
  );
  const build = (parent: string | null): DraftNode[] =>
    rows
      .filter((r) => r.parent_id === parent)
      .map((r) => ({
        title: r.title,
        page: r.source_page,
        excerpt: r.source_excerpt,
        flags: r.flags,
        weight: r.weight == null ? null : Number(r.weight),
        questionCount: r.question_count,
        children: build(r.id),
      }));
  return build(null);
}

// Plano de venda: cada usuário tem até 2 leituras de edital por IA por mês; depois, leitura automática sem IA.
export const EDITAL_AI_PER_MONTH = Number(process.env.EDITAL_AI_PER_MONTH || 2); // mais alto só em teste
/** Com `versionId`: conta também os editais enviados antes deste que ainda estão na fila (vários envios de uma vez não furam o limite). */
export async function editalAiUsedThisMonth(userId: string, versionId: string | null = null) {
  const r = await one<{ n: number }>(
    `SELECT ((SELECT count(*) FROM ai_usage WHERE user_id=$1 AND agent='EditalAnalyzer' AND created_at >= date_trunc('month', now()))
          + (SELECT count(*) FROM edital_versions e, edital_versions me WHERE me.id=$2 AND e.user_id=$1 AND e.id<>me.id
               AND e.status IN ('uploaded','processing') AND e.created_at < me.created_at AND e.created_at > now() - interval '1 hour'))::int n`,
    [userId, versionId],
  );
  return r?.n ?? 0;
}

/** Pipeline completo de uma versão: extração → (OCR) → análise → validação → diff. Erros ficam registrados para reprocessamento. */
export async function processVersion(versionId: string) {
  const v = await one<{ id: string; user_id: string; project_id: string; storage_path: string; mime: string; filename: string; roles: string[] | null; role: string | null }>(
    `UPDATE edital_versions SET status='processing', error=NULL, processing_started_at=now() WHERE id=$1 RETURNING id, user_id, project_id, storage_path, mime, filename, roles, role`,
    [versionId],
  );
  if (!v) return;
  try {
    const buf = await fs.readFile(v.storage_path);
    const kind = (Object.entries({ pdf: "application/pdf", txt: "text/plain", png: "image/png", jpeg: "image/jpeg" }).find(([, m]) => m === v.mime)?.[0] ?? "docx") as FileKind;
    const ex = await extractText(buf, kind);
    const fullText = ex.pages.join("\n");

    let draft: Draft | null = null;
    let method: "ai" | "heuristic" = "ai";
    const aiOn = aiEnabled("EditalAnalyzer");
    const aiLeft = aiOn && (await editalAiUsedThisMonth(v.user_id, v.id)) < EDITAL_AI_PER_MONTH;
    let aiFailed: string | null = null;
    if (aiLeft) {
      try {
        const pdf = kind === "pdf" ? buf : null;
        // Edital com vários cargos: o usuário escolhe o dele antes, e só o conteúdo desse cargo é lido.
        // Ler todos de uma vez passa do tamanho de resposta da IA e mistura conteúdos que ele não vai estudar.
        if (v.roles == null) {
          const roles = await listRoles(v.user_id, ex.pages, pdf);
          if (roles.length > 1) {
            await q(`UPDATE edital_versions SET status='choose_role', roles=$2, pages=$3 WHERE id=$1`, [v.id, JSON.stringify(roles), JSON.stringify(ex.pages)]);
            return;
          }
          await q(`UPDATE edital_versions SET roles=$2 WHERE id=$1`, [v.id, JSON.stringify(roles)]);
        }
        draft = fillMissingTopics(analysisToDraft(await analyzeWithAI(v.user_id, ex.pages, pdf, v.role)), parseHeuristic(ex.pages));
        if (v.role) draft.exam.role = v.role;
      } catch (e) {
        // IA fora do ar ou limite do provedor: o edital ainda é lido pelas regras.
        if (!(e instanceof AIError)) throw e;
        aiFailed = e.message;
      }
    }
    if (!draft) {
      if (ex.scanned)
        throw new UserError(
          aiFailed
            ? `PDF digitalizado (sem camada de texto) só é lido pela IA, e a IA falhou: ${aiFailed}`
            : aiOn
              ? `PDF digitalizado (sem camada de texto) só é lido pela IA, e as ${EDITAL_AI_PER_MONTH} leituras por IA deste mês já foram usadas. Envie o edital em PDF com texto ou imagens das páginas (OCR).`
              : "PDF digitalizado (sem camada de texto). Configure a IA (ANTHROPIC_API_KEY ou GEMINI_API_KEY) ou envie imagens das páginas (OCR).",
        );
      draft = parseHeuristic(ex.pages);
      method = "heuristic";
      if (aiFailed) draft.warnings.push(`A leitura por IA falhou (${aiFailed}), então este edital foi lido automaticamente, sem IA. Confira a estrutura com atenção.`);
      else if (aiOn) draft.warnings.push(`Você já usou as ${EDITAL_AI_PER_MONTH} leituras por IA deste mês, então este edital foi lido automaticamente, sem IA. Confira a estrutura com atenção.`);
    }
    draft = fillWeights(draft, fullText); // peso e nº de questões da tabela de provas, quando o documento tem
    // Sem conteúdo programático não há o que estudar: erro claro em vez de uma revisão vazia ou inventada.
    if (!draft.subjects.length)
      throw new UserError(draft.warnings.find((w) => /conte[úu]do program[áa]tico/i.test(w)) ?? "Nenhuma disciplina do conteúdo programático foi encontrada no documento.");
    // Sem texto extraído (PDF digitalizado lido pela IA) não há como validar literalmente.
    if (fullText.replace(/\s/g, "").length > 200) draft = validateAgainstText(draft, fullText, ex.pages.length > 1);
    else draft.warnings.push("Documento digitalizado: os trechos citados não puderam ser conferidos automaticamente com o texto.");
    if (ex.ocrUsed) {
      draft.warnings.push("Texto obtido por OCR: confira nomes e números com o documento original.");
      const mark = (n: DraftNode) => (n.flags.push("ocr"), n.children.forEach(mark));
      draft.subjects.forEach(mark);
    }

    const prev = await currentTree(v.project_id);
    const diff = prev.length ? diffDrafts({ subjects: prev }, draft) : null;
    await q(`UPDATE edital_versions SET status='review', pages=$2, ocr_used=$3, method=$4, analysis=$5, diff=$6 WHERE id=$1`, [
      v.id,
      JSON.stringify(ex.pages),
      ex.ocrUsed,
      method,
      JSON.stringify(draft),
      diff && JSON.stringify(diff),
    ]);
  } catch (e) {
    console.error("[edital] falha no processamento", versionId, e);
    const msg = e instanceof UserError ? e.message : "Não foi possível ler este arquivo. Confira se ele abre normalmente e tente de novo.";
    await q(`UPDATE edital_versions SET status='error', error=$2 WHERE id=$1`, [v.id, msg.slice(0, 500)]);
  }
}

/**
 * Confirma a estrutura revisada. Em retificações, itens com o mesmo caminho mantêm o id
 * (preservando histórico de estudo); itens ausentes são marcados como removidos, nunca apagados.
 */
export async function confirmVersion(userId: string, versionId: string, draft: Draft) {
  await tx(async (t) => {
    const v = (await t.query<{ project_id: string }>(`SELECT project_id FROM edital_versions WHERE id=$1 AND user_id=$2 AND status='review'`, [versionId, userId])).rows[0];
    if (!v) throw new UserError("Versão não encontrada ou já confirmada.");
    const existing = (
      await t.query<{ id: string; parent_id: string | null; title: string }>(
        `SELECT id, parent_id, title FROM syllabus_nodes WHERE project_id=$1 AND removed_in_version_id IS NULL`,
        [v.project_id],
      )
    ).rows;
    const byId = new Map(existing.map((r) => [r.id, r]));
    const keyOf = (id: string): string => {
      const r = byId.get(id)!;
      return (r.parent_id ? keyOf(r.parent_id) + "/" : "") + normalize(r.title);
    };
    const byKey = new Map(existing.map((r) => [keyOf(r.id), r.id]));
    const kept = new Set<string>();
    const kinds = ["subject", "topic", "subtopic"] as const;

    const save = async (n: DraftNode, parentId: string | null, parentKey: string, depth: number, pos: number) => {
      const key = (parentKey ? parentKey + "/" : "") + normalize(n.title);
      const existingId = byKey.get(key);
      let id: string;
      const vals = [n.title, n.weight ?? null, n.questionCount ?? null, pos, n.page, n.excerpt, n.flags];
      if (existingId) {
        id = existingId;
        await t.query(
          `UPDATE syllabus_nodes SET title=$2, weight=$3, question_count=$4, position=$5, source_page=$6, source_excerpt=$7, flags=$8 WHERE id=$1`,
          [id, ...vals],
        );
      } else {
        id = (
          await t.query<{ id: string }>(
            `INSERT INTO syllabus_nodes(project_id, user_id, parent_id, kind, title, weight, question_count, position, source_page, source_excerpt, flags, origin_version_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
            [v.project_id, userId, parentId, kinds[Math.min(depth, 2)], ...vals, versionId],
          )
        ).rows[0].id;
      }
      kept.add(id);
      for (const [i, c] of n.children.entries()) await save(c, id, key, depth + 1, i);
    };
    for (const [i, s] of draft.subjects.entries()) await save(s, null, "", 0, i);

    const removed = existing.filter((r) => !kept.has(r.id)).map((r) => r.id);
    if (removed.length) await t.query(`UPDATE syllabus_nodes SET removed_in_version_id=$1 WHERE id = ANY($2::uuid[])`, [versionId, removed]);
    await t.query(`UPDATE edital_versions SET status='superseded' WHERE project_id=$1 AND status='confirmed'`, [v.project_id]);
    await t.query(`UPDATE edital_versions SET status='confirmed', confirmed_at=now(), analysis=$2 WHERE id=$1`, [versionId, JSON.stringify(draft)]);
    // Retificação: itens pendentes de assuntos removidos saem do plano; o plano é regenerado.
    await t.query(`DELETE FROM plan_items WHERE project_id=$1 AND status='pending' AND NOT manual`, [v.project_id]);
    // A data da prova confirmada na revisão passa a valer para o projeto (o plano e a reta final dependem dela).
    // Data já passada (edital antigo) não sobrescreve: zeraria o plano.
    await t.query(
      `UPDATE study_projects SET plan_generated_on=NULL, exam_date = CASE WHEN $2::date >= CURRENT_DATE THEN $2::date ELSE exam_date END WHERE id=$1`,
      [v.project_id, draft.exam.examDate ?? null],
    );
  });
}
