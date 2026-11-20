import { Badge, Card, Empty, LinkButton, ORIGIN_LABEL, PageHeader, SourceRef } from "@/components/ui";
import { pendingErrors } from "@/lib/learning/errors";
import { requireProject } from "@/lib/project";
import { PrintButton } from "./print-button";

export const metadata = { title: "Caderno de erros" };


const show = (kind: string, options: string[], v: string) =>
  v === "-" ? "Em branco" : kind === "tf" ? (v === "C" ? "Certo" : "Errado") : `${"ABCDE"[Number(v)] ?? "?"}) ${options[Number(v)] ?? ""}`;

export default async function ErrorsPage() {
  const { user, project } = await requireProject();
  const rows = await pendingErrors(user.id, project.id);
  const bySubject = Object.entries(Object.groupBy(rows, (r) => r.subject)).sort((a, b) => b[1]!.length - a[1]!.length);

  return (
    <div className="mx-auto max-w-3xl space-y-5 animate-in">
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
        <Empty title="Nenhum erro pendente">Os erros das sessões, questões e simulados aparecem aqui até você acertar a questão de novo.</Empty>
      ) : (
        bySubject.map(([subject, items]) => (
          <Card key={subject} className="break-inside-avoid-page">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-medium">
                {subject} <span className="text-sm font-normal text-muted">· {items!.length}</span>
              </h2>
              <LinkButton href={`/app/session?modo=erros&materia=${items![0].subject_id}`} variant="secondary" className="h-8 px-3 text-xs print:hidden">
                Refazer {items!.length === 1 ? "este erro" : "estes erros"}
              </LinkButton>
            </div>
            <ol className="space-y-4">
              {items!.map((r) => (
                <li key={r.id} className="break-inside-avoid border-t pt-3 text-sm first:border-0 first:pt-0">
                  <div className="mb-1 flex flex-wrap gap-1.5 text-xs text-muted">
                    <span>{r.topic}</span>
                    <span>· errou em {r.wrong_at}</span>
                    {r.origin === "real" && <Badge tone="good">{ORIGIN_LABEL.real.label}</Badge>}
                  </div>
                  <p className="whitespace-pre-line">{r.stem}</p>
                  <p className="mt-2 text-bad">Sua resposta: {show(r.kind, r.options, r.chosen)}</p>
                  <p className="text-good">Certa: {show(r.kind, r.options, r.answer)}</p>
                  <p className="mt-1 whitespace-pre-line text-muted">{r.explanation.split("\nMétodo")[0].replace(/\n+Resposta: .*$/, "")}</p>
                  {r.source_ref && (
                    <p className="mt-1 text-xs text-muted">
                      Fonte: <SourceRef value={r.source_ref} />
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </Card>
        ))
      )}
    </div>
  );
}
