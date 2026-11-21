import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { NodeSelect } from "@/components/node-select";
import { Badge, Card, Empty, Field, inputCls, LinkButton, PageHeader } from "@/components/ui";
import { addFlashcard, deleteFlashcard } from "@/lib/actions/study";
import { q } from "@/lib/db";
import { nodeOptions, requireProject } from "@/lib/project";

export const metadata = { title: "Flashcards" };

const ORIGIN: Record<string, string> = { error: "Do seu erro", ai: "Aula (IA)", auto: "Aula (fonte)", user: "Seu" };

export default async function FlashcardsPage({ searchParams }: { searchParams: Promise<{ node?: string }> }) {
  const { user, project } = await requireProject();
  const { node } = await searchParams;
  const nodeId = node && /^[0-9a-f-]{36}$/.test(node) ? node : null;
  const [nodes, cards] = await Promise.all([
    nodeOptions(user.id, project.id),
    q<{ id: string; front: string; back: string; origin: string; title: string; due: string; reps: number }>(
      `SELECT f.id, f.front, f.back, f.origin, n.title, to_char(f.due,'DD/MM/YYYY') due, coalesce((f.fsrs->>'reps')::int,0) reps
       FROM flashcards f JOIN syllabus_nodes n ON n.id=f.node_id
       WHERE f.user_id=$1 AND f.project_id=$2 AND ($3::uuid IS NULL OR f.node_id=$3 OR n.parent_id=$3) ORDER BY f.created_at DESC LIMIT 300`,
      [user.id, project.id, nodeId],
    ),
  ]);

  return (
    <div className="space-y-5 animate-in">
      <PageHeader title="Flashcards" subtitle="Cartões curtos para lembrança ativa. As revisões são agendadas automaticamente." actions={<LinkButton href="/app/reviews">Revisar agora</LinkButton>} />

      <Card>
        <h2 className="mb-3 font-medium">Novo cartão</h2>
        <ActionForm action={addFlashcard} submit="Criar cartão">
          <Field label="Assunto do edital">
            <NodeSelect options={nodes} topicsOnly required empty="Escolha…" />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Frente (pergunta)">
              <textarea name="front" required maxLength={1000} className={`${inputCls} h-24 py-2`} />
            </Field>
            <Field label="Verso (resposta)">
              <textarea name="back" required maxLength={2000} className={`${inputCls} h-24 py-2`} />
            </Field>
          </div>
        </ActionForm>
      </Card>

      <form className="flex items-end gap-2">
        <Field label="Filtrar por disciplina/assunto">
          <NodeSelect options={nodes} name="node" defaultValue={nodeId ?? ""} empty="Todos" />
        </Field>
        <button className="h-9 rounded-lg border px-3 text-sm">Filtrar</button>
      </form>

      {!cards.length ? (
        <Empty title="Nenhum cartão ainda">Gere uma aula ou responda questões: os erros viram cartões automaticamente.</Empty>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {cards.map((c) => (
            <Card key={c.id} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <Badge tone={c.origin === "error" ? "bad" : "neutral"}>{ORIGIN[c.origin]}</Badge>
                <span className="truncate">{c.title}</span>
                <span className="ml-auto">
                  Próxima: {c.due} · {c.reps} rev.
                </span>
              </div>
              <p className="text-sm font-medium">{c.front}</p>
              <details className="text-sm">
                <summary className="cursor-pointer text-muted">Ver verso</summary>
                <p className="mt-1 whitespace-pre-line">{c.back}</p>
              </details>
              <form action={deleteFlashcard} className="text-right">
                <input type="hidden" name="id" value={c.id} />
                <ConfirmButton message="Excluir este cartão e seu histórico de revisões?" className="text-xs text-bad">
                  Excluir
                </ConfirmButton>
              </form>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
