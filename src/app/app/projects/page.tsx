import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { FolderKanban, Target } from "lucide-react";
import { Badge, Button, Card, cx, Empty, Field, Inset, inputCls, LinkButton, PageHeader, Progress, EDITAL_STATUS } from "@/components/ui";
import { createProject, setActiveProject } from "@/lib/actions/projects";
import { getActiveProject } from "@/lib/project";
import { daysBetween, todayISO } from "@/lib/text";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const metadata = { title: "Projetos de estudo" };

export default async function Projects() {
  const user = await requireUser();
  const projects = await q<{
    id: string;
    name: string;
    exam_date: string | null;
    subjects: number;
    topics: number;
    started: number;
    status: string | null;
    organizer: string | null;
    role: string | null;
  }>(
    `SELECT p.id, p.name, to_char(p.exam_date,'YYYY-MM-DD') exam_date,
       (SELECT count(*)::int FROM syllabus_nodes n WHERE n.project_id=p.id AND n.removed_in_version_id IS NULL AND n.kind='subject') subjects,
       (SELECT count(*)::int FROM syllabus_nodes n WHERE n.project_id=p.id AND n.removed_in_version_id IS NULL AND n.kind='topic') topics,
       (SELECT count(*)::int FROM learning_progress lp JOIN syllabus_nodes n ON n.id=lp.node_id
         WHERE lp.user_id=p.user_id AND n.project_id=p.id AND n.removed_in_version_id IS NULL AND n.kind='topic' AND lp.status<>'not_started') started,
       v.status, v.analysis->'exam'->>'organizer' organizer, v.analysis->'exam'->>'role' role
     FROM study_projects p
     LEFT JOIN LATERAL (SELECT status, analysis FROM edital_versions v WHERE v.project_id=p.id ORDER BY version DESC LIMIT 1) v ON true
     WHERE p.user_id=$1 ORDER BY p.created_at DESC`,
    [user.id],
  );
  const active = (await getActiveProject(user.id))?.id;
  const today = todayISO();
  return (
    <>
      <PageHeader title="Projetos de estudo" subtitle="Um por concurso. Envie o PDF e o StudyForge monta o edital verticalizado; você confere antes de virar plano." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          {projects.length === 0 ? (
            <Empty title="Nenhum projeto ainda" icon={<FolderKanban className="size-5" />}>
              Crie o primeiro no formulário ao lado: dê um nome à prova e, em seguida, envie o edital em PDF.
            </Empty>
          ) : (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {projects.map((p) => {
                const toExam = p.exam_date ? daysBetween(today, p.exam_date) : null;
                const st = p.status ? EDITAL_STATUS[p.status] : null;
                return (
                  <li key={p.id} className={cx("flex flex-col rounded-3xl border bg-surface p-5 transition hover:border-accent/50", p.id === active && "border-accent/60")}>
                    <div className="flex items-start gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent-2">
                        <Target className="size-5" strokeWidth={1.8} aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link href={`/app/projects/${p.id}`} className="font-medium text-balance hover:text-accent-2">
                          {p.name}
                        </Link>
                        {(p.organizer || p.role) && <div className="mt-0.5 truncate text-xs text-muted">{[p.organizer, p.role].filter(Boolean).join(" · ")}</div>}
                      </div>
                      {p.id === active && <Badge tone="accent">Ativo</Badge>}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {st ? <Badge tone={st.tone}>{st.label}</Badge> : <Badge>Sem edital</Badge>}
                      <Badge tone="neutral">
                        {p.exam_date ? `Prova em ${p.exam_date.split("-").reverse().join("/")}${toExam != null && toExam >= 0 ? ` · ${toExam} dias` : ""}` : "Sem data da prova"}
                      </Badge>
                    </div>
                    <Inset className="mt-4 p-3">
                      <div className="flex justify-between text-xs text-muted">
                        <span>
                          {p.subjects} disciplinas · {p.topics} assuntos
                        </span>
                        <span className="tabular-nums">{p.topics ? `${p.started} iniciados` : "—"}</span>
                      </div>
                      <Progress value={p.topics ? p.started / p.topics : 0} tone="good" className="mt-2" />
                    </Inset>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <LinkButton href={`/app/projects/${p.id}`} variant="secondary" className="h-9 flex-1">
                        {p.topics ? "Abrir edital" : "Ver projeto"}
                      </LinkButton>
                      {p.id !== active && (
                        <form action={setActiveProject} className="flex-1">
                          <input type="hidden" name="projectId" value={p.id} />
                          <Button variant="outline" className="h-9 w-full">
                            Tornar ativo
                          </Button>
                        </form>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <Card className="h-fit rounded-3xl p-6">
          <h2 className="mb-1 font-medium">Novo projeto</h2>
          <p className="mb-4 text-xs text-muted">Depois de criar, você envia o edital em PDF.</p>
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
