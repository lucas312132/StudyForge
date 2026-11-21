import { ChevronDown, FileText, History, Settings2, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Badge, Card, cx, EDITAL_STATUS, Empty, Field, Inset, inputCls, LinkButton, PageHeader, Progress, STATUS_TONE, TINTS as DOTS } from "@/components/ui";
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
  const unitsOf = (s: Row) => {
    const topics = active.filter((r) => r.parent_id === s.id);
    return topics.length ? topics : [s];
  };
  const allUnits = subjects.flatMap(unitsOf);
  const startedN = allUnits.filter((u) => (u.status ?? "not_started") !== "not_started").length;
  const masteredN = allUnits.filter((u) => u.status === "mastered").length;
  const avgAll = allUnits.length ? allUnits.reduce((a, u) => a + (u.mastery ?? 0), 0) / allUnits.length : 0;
  const pending = versions.find((v) => v.status === "review" || v.status === "choose_role");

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

      {pending && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-warn/40 bg-warn/8 px-5 py-4">
          <span className="text-sm">{pending.status === "choose_role" ? "O edital tem mais de um cargo: escolha o seu para terminar a análise." : "Há uma análise de edital aguardando sua revisão."}</span>
          <LinkButton href={`/app/projects/${id}/review/${pending.id}`}>{pending.status === "choose_role" ? "Escolher cargo" : "Revisar"}</LinkButton>
        </div>
      )}

      {subjects.length > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { l: "Disciplinas", v: subjects.length, c: "text-accent-2" },
            { l: "Assuntos", v: allUnits.length, c: "text-blue" },
            { l: "Iniciados", v: startedN, sub: `${Math.round((startedN / allUnits.length) * 100)}% do edital`, c: "text-good" },
            { l: "Domínio médio", v: `${Math.round(avgAll * 100)}%`, sub: `${masteredN} dominados`, c: "text-warn" },
          ].map((x) => (
            <div key={x.l} className="rounded-[20px] border bg-surface p-4">
              <div className="text-xs text-muted">{x.l}</div>
              <div className={cx("mt-1 text-2xl font-semibold tracking-tight tabular-nums", x.c)}>{x.v}</div>
              {x.sub && <div className="text-[11px] text-muted">{x.sub}</div>}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-3">
          {subjects.length === 0 && (
            <Empty title="Nenhuma disciplina confirmada ainda" icon={<FileText className="size-5" />} action={<LinkButton href={`/app/projects/${id}/import`}>Importar edital</LinkButton>}>
              Envie o PDF do edital e confirme a estrutura extraída. As disciplinas e os assuntos aparecem aqui, com a página de origem.
            </Empty>
          )}
          {subjects.map((s, i) => {
            const units = unitsOf(s);
            const avg = units.reduce((a, u) => a + (u.mastery ?? 0), 0) / units.length;
            const started = units.filter((u) => (u.status ?? "not_started") !== "not_started").length;
            return (
              <details key={s.id} open className="group rounded-3xl border bg-surface">
                <summary className="flex list-none items-center gap-4 p-5 [&::-webkit-details-marker]:hidden">
                  <span className={cx("flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold", DOTS[i % DOTS.length])} aria-hidden>
                    {s.title.trim()[0]?.toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-medium">{s.title}</h2>
                    <div className="text-xs text-muted">
                      {[`${units.length} ${units.length === 1 ? "assunto" : "assuntos"}`, s.weight && `peso ${Number(s.weight)}`, s.question_count && `${s.question_count} questões`, s.source_page && `edital p. ${s.source_page}`].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <div className="hidden w-36 sm:block">
                    <div className="mb-1 flex justify-between text-[11px] text-muted">
                      <span>
                        {started}/{units.length} iniciados
                      </span>
                      <span className="tabular-nums">{Math.round(avg * 100)}%</span>
                    </div>
                    <Progress value={avg} />
                  </div>
                  <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <ul className="mx-3 mb-3 space-y-1 rounded-2xl bg-surface-2 p-2">
                  {units.map((t) => {
                    const st = t.status ?? "not_started";
                    const subs = t.kind === "topic" ? active.filter((r) => r.parent_id === t.id) : [];
                    return (
                      <li key={t.id} className="rounded-xl px-3 py-2.5 transition hover:bg-surface">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          <Link href={`/app/learn/${t.id}`} className="min-w-0 flex-1 text-sm hover:text-accent-2" title={t.source_excerpt ?? undefined}>
                            {t.title}
                          </Link>
                          <div className="flex items-center gap-2">
                            {t.source_page && <span className="text-[11px] text-muted tabular-nums">p. {t.source_page}</span>}
                            {t.materials > 0 && (
                              <Link href={`/app/library?node=${t.id}`} className="hover:opacity-80">
                                <Badge tone="blue">{t.materials} materiais</Badge>
                              </Link>
                            )}
                            <Badge tone={STATUS_TONE[st]}>{STATUS_LABEL[st]}</Badge>
                          </div>
                        </div>
                        {subs.length > 0 && (
                          <ul className="mt-1.5 flex flex-wrap gap-1.5">
                            {subs.map((sub) => (
                              <li key={sub.id} className="rounded-full border border-border/60 px-2 py-0.5 text-[11px] text-muted">
                                {sub.title}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            );
          })}
          {removed.length > 0 && (
            <Card className="rounded-3xl">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-medium">
                <History className="size-4 text-muted" aria-hidden /> Removidos por retificação (histórico preservado)
              </h2>
              <ul className="space-y-1 text-sm text-muted line-through">
                {removed.map((r) => (
                  <li key={r.id}>{r.title}</li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <aside className="space-y-4">
          <Card className="rounded-3xl p-6">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-medium">
              <FileText className="size-4 text-muted" aria-hidden /> Versões do edital
            </h2>
            <ul className="space-y-2">
              {versions.map((v) => {
                const st = EDITAL_STATUS[v.status];
                return (
                  <li key={v.id}>
                    <Link href={`/app/projects/${id}/review/${v.id}`} className="block rounded-2xl bg-surface-2 p-3 transition hover:bg-border/40">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">
                          v{v.version} · {v.filename}
                        </span>
                        <Badge tone={st?.tone ?? "neutral"}>{st?.label ?? v.status}</Badge>
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted">{v.created}</div>
                    </Link>
                  </li>
                );
              })}
              {!versions.length && <li className="text-sm text-muted">Nenhum envio.</li>}
            </ul>
          </Card>
          <Card className="rounded-3xl p-6">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-medium">
              <Settings2 className="size-4 text-muted" aria-hidden /> Dados do projeto
            </h2>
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
          <Inset className="rounded-3xl border border-bad/25 p-5">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-bad">
              <Trash2 className="size-4" aria-hidden /> Zona de risco
            </h2>
            <p className="mb-3 text-xs text-muted">Apaga o projeto, todas as versões do edital e o histórico de estudo dele.</p>
            <form action={deleteProject}>
              <input type="hidden" name="id" value={id} />
              <ConfirmButton className="w-full" message="Excluir este projeto, o edital e todo o histórico de estudo? Esta ação não pode ser desfeita.">
                Excluir projeto e todo o histórico
              </ConfirmButton>
            </form>
          </Inset>
        </aside>
      </div>
    </>
  );
}

