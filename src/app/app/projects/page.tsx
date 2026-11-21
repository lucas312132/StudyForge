import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, inputCls, PageHeader } from "@/components/ui";
import { createProject } from "@/lib/actions/projects";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const metadata = { title: "Meus editais" };

export default async function Projects() {
  const user = await requireUser();
  const projects = await q<{ id: string; name: string; exam_date: string | null; topics: number; status: string | null }>(
    `SELECT p.id, p.name, to_char(p.exam_date,'DD/MM/YYYY') exam_date,
       (SELECT count(*)::int FROM syllabus_nodes n WHERE n.project_id=p.id AND n.removed_in_version_id IS NULL) topics,
       (SELECT status FROM edital_versions v WHERE v.project_id=p.id ORDER BY version DESC LIMIT 1) status
     FROM study_projects p WHERE p.user_id=$1 ORDER BY p.created_at DESC`,
    [user.id],
  );
  return (
    <>
      <PageHeader title="Meus editais" subtitle="Um por concurso. Envie o PDF e o StudyForge monta o edital verticalizado; você confere antes de virar plano." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          {projects.length === 0 && <Card className="text-sm text-muted">Nenhum projeto ainda. Crie o primeiro ao lado.</Card>}
          {projects.map((p) => (
            <Link key={p.id} href={`/app/projects/${p.id}`} className="block">
              <Card className="flex items-center justify-between transition hover:border-accent/50">
                <div>
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-muted">
                    {p.exam_date ? `Prova em ${p.exam_date}` : "Data da prova não definida"} · {p.topics} itens do edital
                  </div>
                </div>
                {p.status ? <Badge tone={p.status === "confirmed" ? "good" : p.status === "error" ? "bad" : "accent"}>{STATUS[p.status] ?? p.status}</Badge> : <Badge>Sem edital</Badge>}
              </Card>
            </Link>
          ))}
        </div>
        <Card>
          <h2 className="mb-4 font-medium">Novo projeto</h2>
          <ActionForm action={createProject} submit="Criar e enviar edital">
            <Field label="Nome">
              <input name="name" required placeholder="Ex.: TRF 2026 — Técnico" className={inputCls} />
            </Field>
            <Field label="Data da prova" hint="Opcional. Pode ser definida depois.">
              <input name="exam_date" type="date" className={inputCls} />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

const STATUS: Record<string, string> = { uploaded: "Na fila", processing: "Analisando", choose_role: "Escolha o cargo", review: "Aguardando revisão", confirmed: "Edital confirmado", error: "Erro na análise", superseded: "Substituído" };
