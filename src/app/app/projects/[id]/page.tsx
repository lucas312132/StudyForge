import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Badge, Card, Field, inputCls, LinkButton, PageHeader, Progress, STATUS_TONE } from "@/components/ui";
import { deleteProject, updateProject } from "@/lib/actions/projects";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import type { Draft } from "@/lib/edital/types";
import { STATUS_LABEL, type Status } from "@/lib/learning/mastery";
import { ownedProject } from "@/lib/project";

export const metadata = { title: "Edital verticalizado" };

type Row = { id: string; parent_id: string | null; kind: string; title: string; weight: string | null; question_count: number | null; source_page: number | null; source_excerpt: string | null; status: Status | null; mastery: number | null; removed: boolean; materials: number };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const project = await ownedProject(user.id, id);
  if (!project) notFound();
  const [rows, versions, confirmed] = await Promise.all([
    q<Row>(
      `SELECT n.id, n.parent_id, n.kind, n.title, n.weight, n.question_count, n.source_page, n.source_excerpt, lp.status, lp.mastery,
         n.removed_in_version_id IS NOT NULL removed, (SELECT count(*)::int FROM materials m WHERE m.node_id=n.id) materials
       FROM syllabus_nodes n LEFT JOIN learning_progress lp ON lp.node_id=n.id AND lp.user_id=$2
       WHERE n.project_id=$1 AND n.user_id=$2 ORDER BY n.position`,
      [id, user.id],
    ),
    q<{ id: string; version: number; filename: string; status: string; created: string }>(
      `SELECT id, version, filename, status, to_char(created_at,'DD/MM/YYYY HH24:MI') created FROM edital_versions WHERE project_id=$1 ORDER BY version DESC`,
      [id],
    ),
    one<{ analysis: Draft }>(`SELECT analysis FROM edital_versions WHERE project_id=$1 AND status='confirmed'`, [id]),
  ]);
  const active = rows.filter((r) => !r.removed);
  const removed = rows.filter((r) => r.removed && r.kind !== "subtopic");
  const subjects = active.filter((r) => r.kind === "subject");
  const exam = confirmed?.analysis.exam;

  return (
    <>
      <PageHeader
        title={project.name}
        subtitle={[exam?.name, exam?.organizer && `Banca: ${exam.organizer}`, exam?.role && `Cargo: ${exam.role}`].filter(Boolean).join(" · ") || "Edital verticalizado"}
        actions={
          <>
            <LinkButton href={`/app/projects/${id}/import`} variant="secondary">
              {versions.some((v) => v.status === "confirmed") ? "Enviar retificação" : "Importar edital"}
            </LinkButton>
            {subjects.length > 0 && <LinkButton href="/app/plan">Ver planejamento</LinkButton>}
          </>
        }
      />

      {versions.some((v) => v.status === "review") && (
        <Card className="mb-4 flex items-center justify-between">
          <span className="text-sm">Há uma análise de edital aguardando sua revisão.</span>
          <LinkButton href={`/app/projects/${id}/review/${versions.find((v) => v.status === "review")!.id}`}>Revisar</LinkButton>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          {subjects.length === 0 && <Card className="text-sm text-muted">Nenhuma disciplina confirmada ainda. Importe o edital e confirme a estrutura extraída.</Card>}
          {subjects.map((s) => {
            const topics = active.filter((r) => r.parent_id === s.id);
            const units = topics.length ? topics : [s];
            const avg = units.reduce((a, u) => a + (u.mastery ?? 0), 0) / units.length;
            return (
              <Card key={s.id}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-medium">{s.title}</h2>
                    <div className="text-xs text-muted">
                      {[s.weight && `Peso ${Number(s.weight)}`, s.question_count && `${s.question_count} questões`, s.source_page && `edital p. ${s.source_page}`].filter(Boolean).join(" · ") || "Peso não informado"}
                    </div>
                  </div>
                  <div className="w-40">
                    <div className="mb-1 text-right text-xs text-muted">Domínio {Math.round(avg * 100)}%</div>
                    <Progress value={avg} />
                  </div>
                </div>
                <ul className="divide-y">
                  {units.map((t) => (
                    <li key={t.id} className="py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link href={`/app/learn/${t.id}`} className="min-w-0 flex-1 text-sm hover:text-accent" title={t.source_excerpt ?? undefined}>
                          {t.title}
                        </Link>
                        <div className="flex items-center gap-2">
                          {t.source_page && <span className="text-[11px] text-muted">p. {t.source_page}</span>}
                          {t.materials > 0 && <Badge>{t.materials} materiais</Badge>}
                          <Badge tone={STATUS_TONE[t.status ?? "not_started"]}>{STATUS_LABEL[t.status ?? "not_started"]}</Badge>
                        </div>
                      </div>
                      {active
                        .filter((r) => r.parent_id === t.id && t.kind === "topic")
                        .map((st) => (
                          <div key={st.id} className="mt-1 pl-4 text-xs text-muted">
                            · {st.title}
                          </div>
                        ))}
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
          {removed.length > 0 && (
            <Card>
              <h2 className="mb-2 text-sm font-medium">Removidos por retificação (histórico preservado)</h2>
              <ul className="space-y-1 text-sm text-muted line-through">{removed.map((r) => <li key={r.id}>{r.title}</li>)}</ul>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 text-sm font-medium">Versões do edital</h2>
            <ul className="space-y-2 text-sm">
              {versions.map((v) => (
                <li key={v.id}>
                  <Link href={`/app/projects/${id}/review/${v.id}`} className="flex justify-between gap-2 hover:text-accent">
                    <span className="truncate">
                      v{v.version} · {v.filename}
                    </span>
                    <Badge tone={v.status === "confirmed" ? "good" : v.status === "error" ? "bad" : "neutral"}>{v.status}</Badge>
                  </Link>
                  <div className="text-xs text-muted">{v.created}</div>
                </li>
              ))}
              {!versions.length && <li className="text-muted">Nenhum envio.</li>}
            </ul>
          </Card>
          <Card>
            <h2 className="mb-3 text-sm font-medium">Dados do projeto</h2>
            <ActionForm action={updateProject} submit="Salvar" variant="secondary">
              <input type="hidden" name="id" value={id} />
              <Field label="Nome">
                <input name="name" defaultValue={project.name} className={inputCls} />
              </Field>
              <Field label="Data da prova">
                <input name="exam_date" type="date" defaultValue={project.exam_date ?? ""} className={inputCls} />
              </Field>
            </ActionForm>
          </Card>
          <form action={deleteProject}>
            <input type="hidden" name="id" value={id} />
            <ConfirmButton className="w-full" message="Excluir este projeto, o edital e todo o histórico de estudo? Esta ação não pode ser desfeita.">
              Excluir projeto e todo o histórico
            </ConfirmButton>
          </form>
        </div>
      </div>
    </>
  );
}
