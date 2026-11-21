import { NotebookPen } from "lucide-react";
import { Badge, cx, DashboardCard, Empty, LinkButton, ORIGIN_LABEL, PageHeader, SourceRef, TINTS } from "@/components/ui";
import { pendingErrors } from "@/lib/learning/errors";
import { requireProject } from "@/lib/project";
import { PrintButton } from "./print-button";

export const metadata = { title: "Caderno de erros" };
const DOT = ["bg-accent-2", "bg-good", "bg-blue", "bg-warn"];


const show = (kind: string, options: string[], v: string) =>
  v === "-" ? "Em branco" : kind === "tf" ? (v === "C" ? "Certo" : "Errado") : `${"ABCDE"[Number(v)] ?? "?"}) ${options[Number(v)] ?? ""}`;

export default async function ErrorsPage() {
  const { user, project } = await requireProject();
  const rows = await pendingErrors(user.id, project.id);
  const bySubject = Object.entries(Object.groupBy(rows, (r) => r.subject)).sort((a, b) => b[1]!.length - a[1]!.length);

  return (
    <>
      <PageHeader
        title="Caderno de erros"
        subtitle="Tudo o que você errou e ainda não acertou depois, por disciplina, com a resposta certa. Leia antes da prova; ao acertar a questão de novo, ela sai daqui."
        actions={
          rows.length > 0 && (
            <div className="flex gap-2 print:hidden">
              <PrintButton />
              <LinkButton href="/app/session?modo=erros">Refazer só os erros</LinkButton>
            </div>
          )
        }
      />
      {!rows.length ? (
        <Empty title="Nenhum erro pendente" icon={<NotebookPen className="size-5" />}>
          Os erros das sessões, questões e simulados aparecem aqui até você acertar a questão de novo.
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-4">
            {bySubject.map(([subject, items], si) => (
              <section key={subject} id={`m-${items![0].subject_id}`} className="scroll-mt-24 break-inside-avoid-page rounded-3xl border bg-surface p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="flex items-center gap-3 font-medium">
                    <span className={cx("flex size-9 items-center justify-center rounded-xl text-sm font-semibold", TINTS[si % TINTS.length])} aria-hidden>
                      {subject.trim()[0]?.toUpperCase()}
                    </span>
                    {subject}
                    <Badge tone="bad">{items!.length}</Badge>
                  </h2>
                  <LinkButton href={`/app/session?modo=erros&materia=${items![0].subject_id}`} variant="outline" className="h-8 px-3 text-xs print:hidden">
                    Refazer {items!.length === 1 ? "este erro" : "estes erros"}
                  </LinkButton>
                </div>
                <ol className="space-y-3">
                  {items!.map((r) => (
                    <li key={r.id} className="break-inside-avoid rounded-2xl bg-surface-2 p-4 text-sm">
                      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        <span>{r.topic}</span>
                        <span>· errou em {r.wrong_at}</span>
                        {r.origin === "real" && <Badge tone="good">{ORIGIN_LABEL.real.label}</Badge>}
                      </div>
                      <p className="leading-relaxed whitespace-pre-line">{r.stem}</p>
                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <p className="rounded-xl border border-bad/30 bg-bad/8 px-3 py-2">
                          <span className="block text-[11px] text-bad">Sua resposta</span>
                          {show(r.kind, r.options, r.chosen)}
                        </p>
                        <p className="rounded-xl border border-good/30 bg-good/8 px-3 py-2">
                          <span className="block text-[11px] text-good">Resposta certa</span>
                          {show(r.kind, r.options, r.answer)}
                        </p>
                      </div>
                      <p className="mt-3 text-muted whitespace-pre-line">{r.explanation.split("\nMétodo")[0].replace(/\n+Resposta: .*$/, "")}</p>
                      {r.source_ref && (
                        <p className="mt-2 text-xs text-muted">
                          Fonte: <SourceRef value={r.source_ref} />
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
          <aside className="print:hidden xl:sticky xl:top-[92px] xl:self-start">
            <DashboardCard title="Por disciplina" action={<span className="text-xs text-muted">{rows.length} erros</span>}>
              <ul className="space-y-1">
                {bySubject.map(([subject, items], si) => (
                  <li key={subject}>
                    <a href={`#m-${items![0].subject_id}`} className="flex items-center gap-3 rounded-xl px-2 py-2 text-sm hover:bg-surface-2">
                      <span className={cx("size-2 shrink-0 rounded-full", DOT[si % DOT.length])} aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{subject}</span>
                      <span className="text-muted tabular-nums">{items!.length}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </DashboardCard>
          </aside>
        </div>
      )}
    </>
  );
}
