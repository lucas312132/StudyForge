"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { requireUser } from "../auth";
import { one, q } from "../db";
import { extractText, sniff } from "../edital/extract";
import { userMessage } from "../errors";
import { loadRules } from "../learning/approval";
import { combine, type ImportItem, parseGabarito, parseProva } from "../learning/past-exams";
import { getActiveProject, nodeOptions, type NodeOption } from "../project";
import { rateLimit } from "../ratelimit";

export type PreviewState = { error?: string; items?: ImportItem[]; nodes?: NodeOption[]; ok?: string; token?: string } | null;

const MAX_ITEMS = 300;

/** Texto do campo colado ou do arquivo enviado (PDF/DOCX/TXT/imagem, tipo verificado pelo conteúdo). */
async function readInput(fd: FormData, field: string): Promise<string | { error: string }> {
  const pasted = String(fd.get(`${field}Text`) ?? "").trim();
  if (pasted) return pasted.slice(0, 600_000);
  const file = fd.get(`${field}File`);
  if (!(file instanceof File) || file.size === 0) return { error: field === "prova" ? "Envie a prova (arquivo ou texto)." : "Envie o gabarito oficial (arquivo ou texto)." };
  const maxMb = Number(process.env.MAX_UPLOAD_MB || 20);
  if (file.size > maxMb * 1024 * 1024) return { error: `Arquivo maior que ${maxMb} MB.` };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buf, file.name);
  if (!kind) return { error: "Formato não suportado. Envie PDF, DOCX, TXT, PNG ou JPG." };
  let ex;
  try {
    ex = await extractText(buf, kind);
  } catch (e) {
    return { error: userMessage(e, "Não foi possível ler este arquivo. Confira se ele abre normalmente.") };
  }
  if (ex.scanned) return { error: "Este PDF é digitalizado (imagem), sem texto. Envie as páginas como foto (PNG/JPG) para leitura por OCR, ou cole o texto." };
  return ex.pages.join("\n");
}

/** 1º passo: lê e separa os itens para revisão. Nada é salvo aqui. */
export async function previewPastExam(_: PreviewState, fd: FormData): Promise<PreviewState> {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  if (!project) return { error: "Escolha um projeto primeiro." };
  if (!(await rateLimit(`past-exam:${user.id}`, 20, 60 * 60_000))) return { error: "Limite de importações por hora atingido." };
  const [prova, gab] = [await readInput(fd, "prova"), await readInput(fd, "gabarito")];
  if (typeof prova !== "string") return prova;
  if (typeof gab !== "string") return gab;
  const [rules, nodes] = await Promise.all([loadRules(project.id), nodeOptions(user.id, project.id)]);
  const parsed = parseProva(prova);
  if (!parsed.length) return { error: "Não encontrei itens numerados (1, 2, 3… ou QUESTÃO 1…) na prova." };
  const answers = parseGabarito(gab, rules.cebraspe || /\b(certo|errado)\b/i.test(gab));
  if (!answers.size) return { error: "Não encontrei respostas no gabarito. Formatos aceitos: \"1 C 2 E\", \"01-A\" ou tabela com números e respostas." };
  const leaves = nodes.filter((n) => n.kind !== "subject" || !nodes.some((t) => t.kind !== "subject" && t.subject === n.title));
  return { items: combine(parsed.slice(0, MAX_ITEMS), answers, leaves), nodes: leaves, token: crypto.randomUUID() };
}

const Save = z.object({
  banca: z.string().trim().min(2, "Informe a banca.").max(100),
  exam: z.string().trim().min(3, "Informe a prova (órgão e cargo).").max(200),
  year: z.coerce.number().int().min(1950, "Ano inválido.").max(2100, "Ano inválido."),
  link: z.union([z.literal(""), z.url({ protocol: /^https?$/, error: "Link inválido (use http/https)." })]).default(""),
  items: z
    .array(
      z.object({
        number: z.number().int().min(1).max(999),
        kind: z.enum(["mcq", "tf"]),
        stem: z.string().trim().min(5).max(8000),
        options: z.array(z.string().trim().min(1).max(2000)).max(5),
        answer: z.string(),
        nodeId: z.uuid(),
      }),
    )
    .min(1, "Selecione ao menos um item com assunto e gabarito.")
    .max(MAX_ITEMS),
});

/** 2º passo: grava os itens revisados como questões de prova oficial, com a fonte informada. */
export async function savePastExam(_: PreviewState, fd: FormData): Promise<PreviewState> {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  if (!project) return { error: "Escolha um projeto primeiro." };
  let items: unknown;
  try {
    items = JSON.parse(String(fd.get("items") ?? "[]"));
  } catch {
    return { error: "Dados da revisão inválidos." };
  }
  const p = Save.safeParse({ ...Object.fromEntries(fd), items });
  if (!p.success) return { error: p.error.issues[0].message };
  const x = p.data;
  const owned = new Set((await q<{ id: string }>(`SELECT id FROM syllabus_nodes WHERE user_id=$1 AND project_id=$2 AND removed_in_version_id IS NULL`, [user.id, project.id])).map((r) => r.id));
  let saved = 0;
  let dup = 0;
  for (const it of x.items) {
    const valid = it.kind === "tf" ? ["C", "E"].includes(it.answer) : /^[0-4]$/.test(it.answer) && Number(it.answer) < it.options.length && it.options.length >= 2;
    if (!valid || !owned.has(it.nodeId)) continue;
    // Mesma questão já importada (reimportar a prova não duplica).
    if (await one(`SELECT 1 FROM questions WHERE user_id=$1 AND project_id=$2 AND origin='real' AND stem=$3`, [user.id, project.id, it.stem])) {
      dup++;
      continue;
    }
    const official = it.kind === "tf" ? (it.answer === "C" ? "Certo" : "Errado") : `${"ABCDE"[Number(it.answer)]}) ${it.options[Number(it.answer)]}`;
    await q(
      `INSERT INTO questions(user_id, project_id, node_id, kind, stem, options, answer, explanation, option_explanations, concept, difficulty, origin, source_ref, banca, year)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'[]','',3,'real',$9,$10,$11)`,
      [
        user.id,
        project.id,
        it.nodeId,
        it.kind,
        it.stem,
        JSON.stringify(it.options),
        it.answer,
        `Gabarito oficial: ${official}.\nQuestão de prova anterior importada por você; a plataforma não acrescenta comentário a ela.`,
        `${x.banca} · ${x.exam} · ${x.year} · item ${it.number}${x.link ? ` — ${x.link}` : ""}`,
        x.banca,
        x.year,
      ],
    );
    saved++;
  }
  revalidatePath("/app", "layout");
  return { ok: `${saved} questão(ões) de prova importada(s)${dup ? `; ${dup} já existia(m)` : ""}.` };
}
