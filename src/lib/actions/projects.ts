"use server";

import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod/v4";
import type { ActionState } from "@/components/action-form";
import { requireUser, sha256 } from "../auth";
import { one, q } from "../db";
import { confirmVersion, processVersion } from "../edital/analyze";
import { MIME, sniff } from "../edital/extract";
import { userMessage } from "../errors";
import { DraftNodeSchema, TITLE_MAX, type Draft } from "../edital/types";
import { regeneratePlan } from "../learning/planner";
import { ownedProject } from "../project";
import { rateLimit } from "../ratelimit";
import { researchProject } from "../research";

export async function setActiveProject(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("projectId"));
  if (await ownedProject(user.id, id)) await q(`UPDATE user_settings SET active_project_id=$2 WHERE user_id=$1`, [user.id, id]);
  revalidatePath("/app", "layout");
  redirect("/app");
}

const ProjectInput = z.object({
  name: z.string().trim().min(2, "Dê um nome ao projeto").max(120),
  exam_date: z.union([z.literal(""), z.iso.date()]).transform((d) => d || null),
});

export async function createProject(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const p = ProjectInput.safeParse({ name: fd.get("name"), exam_date: fd.get("exam_date") ?? "" });
  if (!p.success) return { error: p.error.issues[0].message };
  const r = await one<{ id: string }>(`INSERT INTO study_projects(user_id, name, exam_date) VALUES ($1,$2,$3) RETURNING id`, [user.id, p.data.name, p.data.exam_date]);
  await q(`UPDATE user_settings SET active_project_id=$2 WHERE user_id=$1`, [user.id, r!.id]);
  revalidatePath("/app", "layout"); // a barra lateral (lista e projeto ativo) é montada de novo
  redirect(`/app/projects/${r!.id}/import`);
}

export async function updateProject(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = String(fd.get("id"));
  const p = ProjectInput.safeParse({ name: fd.get("name"), exam_date: fd.get("exam_date") ?? "" });
  if (!p.success) return { error: p.error.issues[0].message };
  await q(`UPDATE study_projects SET name=$3, exam_date=$4, plan_generated_on=NULL WHERE id=$1 AND user_id=$2`, [id, user.id, p.data.name, p.data.exam_date]);
  revalidatePath("/app", "layout");
  return { ok: "Projeto atualizado. O plano será recalculado." };
}

export async function deleteProject(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id"));
  const files = await q<{ storage_path: string }>(`SELECT storage_path FROM edital_versions WHERE project_id=$1 AND user_id=$2`, [id, user.id]);
  await q(`DELETE FROM study_projects WHERE id=$1 AND user_id=$2`, [id, user.id]);
  // Os arquivos enviados saem junto com o projeto (LGPD e espaço em disco).
  for (const f of files) await fs.rm(f.storage_path, { force: true });
  revalidatePath("/app", "layout");
  redirect("/app/projects");
}

/** Recebe o edital, valida tipo (magic bytes) e tamanho, grava e dispara o processamento em segundo plano. */
export async function uploadEdital(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const projectId = String(fd.get("projectId"));
  if (!(await ownedProject(user.id, projectId))) return { error: "Projeto não encontrado." };
  if (!(await rateLimit(`upload:${user.id}`, 10, 60 * 60_000))) return { error: "Limite de envios por hora atingido." };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Selecione um arquivo." };
  const maxMb = Number(process.env.MAX_UPLOAD_MB || 20);
  if (file.size > maxMb * 1024 * 1024) return { error: `Arquivo maior que ${maxMb} MB.` };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buf, file.name);
  if (!kind) return { error: "Formato não suportado. Envie PDF, DOCX, TXT, PNG ou JPG." };

  const dir = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR || "./data/uploads", user.id);
  await fs.mkdir(dir, { recursive: true });
  const storage = path.join(/*turbopackIgnore: true*/ dir, `${randomUUID()}.${kind}`); // nome gerado: nunca usamos o nome enviado no caminho
  await fs.writeFile(storage, buf);
  const v = await one<{ id: string }>(
    `INSERT INTO edital_versions(project_id, user_id, version, filename, mime, size_bytes, storage_path, sha256)
     VALUES ($1,$2,(SELECT coalesce(max(version),0)+1 FROM edital_versions WHERE project_id=$1),$3,$4,$5,$6,$7) RETURNING id`,
    [projectId, user.id, file.name.slice(0, 200), MIME[kind], file.size, storage, sha256(buf)],
  );
  after(() => processVersion(v!.id));
  redirect(`/app/projects/${projectId}/review/${v!.id}`);
}

export async function reprocessVersion(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("versionId"));
  const v = await one<{ project_id: string }>(`SELECT project_id FROM edital_versions WHERE id=$1 AND user_id=$2 AND status IN ('error','review')`, [id, user.id]);
  if (!v) return;
  await q(`UPDATE edital_versions SET status='uploaded', processing_started_at=now() WHERE id=$1`, [id]);
  after(() => processVersion(id));
  redirect(`/app/projects/${v.project_id}/review/${id}`);
}

/** Edital com vários cargos: grava o cargo escolhido (só um dos lidos do próprio edital) e lê o conteúdo dele. */
export async function chooseRole(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("versionId"));
  const role = String(fd.get("role") ?? "");
  const v = await one<{ project_id: string; roles: string[] | null }>(
    `SELECT project_id, roles FROM edital_versions WHERE id=$1 AND user_id=$2 AND status IN ('choose_role','review','error')`,
    [id, user.id],
  );
  if (!v || !v.roles?.includes(role)) return;
  await q(`UPDATE edital_versions SET status='uploaded', role=$2, processing_started_at=now() WHERE id=$1`, [id, role]);
  after(() => processVersion(id));
  redirect(`/app/projects/${v.project_id}/review/${id}`);
}

/** Volta para a escolha de cargo (escolheu errado). */
export async function changeRole(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("versionId"));
  const v = await one<{ project_id: string }>(
    `UPDATE edital_versions SET status='choose_role' WHERE id=$1 AND user_id=$2 AND status IN ('review','error') AND jsonb_array_length(coalesce(roles,'[]')) > 1 RETURNING project_id`,
    [id, user.id],
  );
  if (v) redirect(`/app/projects/${v.project_id}/review/${id}`);
}

const short = z.string().max(300).nullable();
const list = z.array(z.string().max(2000)).max(200);
// Cada item vira um INSERT na confirmação: sem teto, um rascunho de 25 MB trava o banco.
const MAX_NODES = 3000;
const MAX_DEPTH = 4;
function treeSize(nodes: Draft["subjects"], depth = 1): { count: number; depth: number } {
  let count = 0;
  let deepest = nodes.length ? depth : depth - 1;
  for (const n of nodes) {
    const sub = treeSize(n.children, depth + 1);
    count += 1 + sub.count;
    deepest = Math.max(deepest, sub.depth);
  }
  return { count, depth: deepest };
}

const DraftInput = z
  .object({
    exam: z.object({
      name: short,
      organizer: short,
      institution: short,
      role: short,
      examDate: z.iso.date("Data da prova inválida.").nullish(),
    }),
    subjects: z.array(DraftNodeSchema).min(1, "Mantenha ao menos uma disciplina.").max(100),
    criteria: list,
    stages: z.array(z.object({ name: z.string().max(300), date: z.string().max(40).nullable() })).max(50),
    references: list,
    legislation: list,
    warnings: list,
  })
  .refine((d) => {
    const t = treeSize(d.subjects);
    return t.count <= MAX_NODES && t.depth <= MAX_DEPTH;
  }, `A estrutura passa do limite (${MAX_NODES} itens, ${MAX_DEPTH} níveis). Remova itens repetidos ou junte assuntos.`);

/** Erro de validação do rascunho dito em português e apontando o item, para o usuário achar e corrigir no editor. */
function draftError(draft: Draft, issue: { message: string; path: PropertyKey[] }) {
  if (issue.path.at(-1) !== "title" || issue.path[0] !== "subjects") return issue.message;
  let node: unknown = draft;
  for (const k of issue.path.slice(0, -1)) node = (node as Record<PropertyKey, unknown>)?.[k];
  const title = String((node as { title?: unknown })?.title ?? "").trim();
  if (!title) return "Há um item sem nome. Preencha ou remova antes de confirmar.";
  return `O item "${title.slice(0, 80)}…" tem ${title.length} caracteres (limite ${TITLE_MAX}). Divida-o em assuntos menores antes de confirmar.`;
}

/** Validação humana: o usuário confirma (ou corrige) a estrutura antes de ela virar plano. */
export async function confirmEdital(versionId: string, draft: Draft): Promise<ActionState> {
  const user = await requireUser();
  const p = DraftInput.safeParse(draft);
  if (!p.success) return { error: draftError(draft, p.error.issues[0]) };
  let projectId: string;
  try {
    await confirmVersion(user.id, versionId, p.data as Draft);
    projectId = (await one<{ project_id: string }>(`SELECT project_id FROM edital_versions WHERE id=$1`, [versionId]))!.project_id;
  } catch (e) {
    return { error: userMessage(e) };
  }
  try {
    await regeneratePlan(user.id, projectId);
  } catch (e) {
    console.error("[plan] falha ao gerar plano; será regenerado ao abrir o painel", e); // plan_generated_on ficou NULL
  }
  after(() => researchProject(user.id, projectId, true)); // busca materiais de todo o conteúdo programático sem o usuário pedir
  revalidatePath("/app", "layout");
  redirect(`/app/projects/${projectId}`);
}
