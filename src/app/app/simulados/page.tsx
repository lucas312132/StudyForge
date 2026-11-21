import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { LineSeries } from "@/components/charts";
import { NodeSelect } from "@/components/node-select";
import { Badge, Card, cx, Empty, Field, inputCls, PageHeader } from "@/components/ui";
import { createExamSimuladoAction, createSimuladoAction } from "@/lib/actions/study";
import { aiEnabled } from "@/lib/ai/provider";
import { q } from "@/lib/db";
import { MODE_LABEL, pastExams } from "@/lib/learning/simulado";
import { nodeOptions, requireProject } from "@/lib/project";

export const metadata = { title: "Simulados" };

export default async function SimuladosPage() {
  const { user, project } = await requireProject();
  const [nodes, sims, pool, exams] = await Promise.all([
    nodeOptions(user.id, project.id),
    q<{ id: string; title: string; mode: string; n: number; score: number | null; started: string; finished: boolean }>(
      `SELECT id, title, mode, cardinality(question_ids) n, score, to_char(started_at,'DD/MM/YYYY HH24:MI') started, finished_at IS NOT NULL finished
       FROM simulados WHERE user_id=$1 AND project_id=$2 ORDER BY started_at DESC LIMIT 50`,
      [user.id, project.id],
    ),
    q<{ n: number }>(`SELECT count(*)::int n FROM questions WHERE user_id=$1 AND project_id=$2`, [user.id, project.id]),
    pastExams(user.id, project.id),
  ]);
  const done = sims.filter((s) => s.finished).reverse();

  return (
    <div className="space-y-5 animate-in">
      <PageHeader title="Simulados" subtitle="Treine em condição de prova. O resultado mostra desempenho por disciplina e assunto e atualiza seu plano." />

      <Card>
        <h2 className="mb-1 font-medium">Novo simulado</h2>
        <p className="mb-4 text-sm text-muted">
          {pool[0]?.n ?? 0} questões no seu banco.{" "}
          {aiEnabled("QuestionAgent") ? "Se faltarem questões, a IA cria questões originais (identificadas como geradas por IA)." : "O simulado usa as questões do seu banco: as geradas da lei seca e das fontes, as das aulas e as que você cadastra."}
        </p>
        <ActionForm action={createSimuladoAction} submit="Começar simulado">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Field label="Modo">
              <select name="mode" className={inputCls} defaultValue="full">
                {Object.entries(MODE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Questões">
              <input type="number" name="n" min={3} max={120} defaultValue={20} className={inputCls} />
            </Field>
            <Field label="Tempo (min)">
              <input type="number" name="minutes" min={5} max={300} defaultValue={40} className={inputCls} />
            </Field>
            <Field label="Disciplina/assunto" hint="Só nos modos por disciplina/assunto">
              <NodeSelect options={nodes} empty="—" />
            </Field>
          </div>
        </ActionForm>
      </Card>

      <Card>
        <h2 className="mb-1 font-medium">Refazer prova anterior</h2>
        {exams.length ? (
          <>
            <p className="mb-3 text-sm text-muted">As questões que você importou, na ordem original da prova e com tempo de prova. É o treino mais parecido com o dia do concurso.</p>
            <ul className="divide-y rounded-lg border">
              {exams.map((e) => (
                <li key={e.exam} className="p-3">
                  <ActionForm action={createExamSimuladoAction} submit="Fazer esta prova" variant="secondary" className="flex flex-wrap items-end gap-3 space-y-0">
                    <input type="hidden" name="exam" value={e.exam} />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{e.exam}</div>
                      <div className="text-xs text-muted">{e.n} questões importadas</div>
                    </div>
                    <Field label="Tempo (min)">
                      <input type="number" name="minutes" min={5} max={300} defaultValue={e.minutes} className={cx(inputCls, "w-24")} />
                    </Field>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-muted">
            Importe uma prova anterior com gabarito oficial e ela aparece aqui para você refazer em condição de prova.{" "}
            <Link href="/app/questions/import" className="underline">
              Importar prova
            </Link>
          </p>
        )}
      </Card>

      {done.length >= 2 && (
        <Card>
          <h2 className="mb-3 font-medium">Evolução das notas</h2>
          <LineSeries data={done.map((s, i) => ({ n: `#${i + 1}`, score: s.score }))} x="n" y="score" unit="%" domain={[0, 100]} />
        </Card>
      )}

      {!sims.length ? (
        <Empty title="Nenhum simulado ainda">Comece com um diagnóstico para o plano conhecer seu nível em cada disciplina.</Empty>
      ) : (
        <Card className="p-0">
          <ul className="divide-y">
            {sims.map((s) => (
              <li key={s.id}>
                <Link href={`/app/simulados/${s.id}`} className="flex items-center gap-3 p-4 hover:bg-surface-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{s.title}</div>
                    <div className="text-xs text-muted">
                      {MODE_LABEL[s.mode as keyof typeof MODE_LABEL]} · {s.n} questões · {s.started}
                    </div>
                  </div>
                  {s.finished ? <span className="text-lg font-semibold">{s.score}%</span> : <Badge tone="warn">Em andamento</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
