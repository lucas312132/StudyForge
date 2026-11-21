import { SHOW_EXTRAS } from "@/lib/features";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { NodeSelect } from "@/components/node-select";
import { QuestionRunner, type RunnerQuestion } from "@/components/question-runner";
import { Badge, Button, Card, Empty, Field, inputCls, LinkButton, ORIGIN_LABEL, PageHeader } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { addUserQuestion, deleteQuestion, practiceMore, toggleFavorite } from "@/lib/actions/study";
import { q } from "@/lib/db";
import { nodeOptions, requireProject } from "@/lib/project";

export const metadata = { title: "Questões" };

type F = { node?: string; diff?: string; origin?: string; banca?: string; status?: string; mode?: string };
type Row = RunnerQuestion & { node_id: string; title: string; favorite: boolean; tries: number; last_correct: boolean | null };

const STATUS_FILTER: Record<string, string> = {
  new: "Nunca respondidas",
  wrong: "Errei a última vez",
  fav: "Favoritas",
  notmastered: "De assuntos não dominados",
};

export default async function QuestionsPage({ searchParams }: { searchParams: Promise<F> }) {
  const { user, project } = await requireProject();
  const f = await searchParams;
  const nodeId = f.node && /^[0-9a-f-]{36}$/.test(f.node) ? f.node : null;
  const diff = Number(f.diff) >= 1 && Number(f.diff) <= 5 ? Number(f.diff) : null;
  const origin = f.origin && f.origin in ORIGIN_LABEL ? f.origin : null;
  const banca = f.banca?.trim().slice(0, 60) || null;
  const status = f.status && f.status in STATUS_FILTER ? f.status : null;
  const practice = f.mode === "practice";

  const [nodes, rows, bancas] = await Promise.all([
    nodeOptions(user.id, project.id),
    q<Row>(
      `SELECT qu.id, qu.node_id, qu.kind, qu.stem, qu.options, qu.origin, qu.difficulty, qu.source_ref, qu.banca, qu.year, qu.favorite, n.title,
         CASE WHEN qu.kind='open' THEN qu.answer END answer,
         (SELECT count(*)::int FROM question_attempts a WHERE a.question_id=qu.id) tries,
         (SELECT a.correct FROM question_attempts a WHERE a.question_id=qu.id ORDER BY a.created_at DESC LIMIT 1) last_correct
       FROM questions qu JOIN syllabus_nodes n ON n.id=qu.node_id
       LEFT JOIN learning_progress lp ON lp.node_id=qu.node_id AND lp.user_id=qu.user_id
       WHERE qu.user_id=$1 AND qu.project_id=$2 AND n.removed_in_version_id IS NULL
         AND ($3::uuid IS NULL OR qu.node_id=$3 OR n.parent_id=$3)
         AND ($4::int IS NULL OR qu.difficulty=$4)
         AND ($5::text IS NULL OR qu.origin=$5)
         AND ($6::text IS NULL OR qu.banca ILIKE '%' || $6 || '%')
       ORDER BY ${practice ? "random()" : "qu.created_at DESC"} LIMIT 400`,
      [user.id, project.id, nodeId, diff, origin, banca],
    ),
    q<{ banca: string }>(`SELECT DISTINCT banca FROM questions WHERE user_id=$1 AND project_id=$2 AND banca IS NOT NULL ORDER BY 1`, [user.id, project.id]),
  ]);
  const mastered = new Set((await q<{ node_id: string }>(`SELECT node_id FROM learning_progress WHERE user_id=$1 AND status = 'mastered'`, [user.id])).map((r) => r.node_id));
  const list = rows.filter(
    (r) =>
      !status ||
      (status === "new" && r.tries === 0) ||
      (status === "wrong" && r.last_correct === false) ||
      (status === "fav" && r.favorite) ||
      (status === "notmastered" && !mastered.has(r.node_id)),
  );
  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v) as [string, string][]);
    return `/app/questions?${p}`;
  };
  // Prática: primeiro as nunca respondidas e as erradas (recuperação ativa nos pontos fracos).
  const practiceSet = practice ? [...list].sort((a, b) => Number(a.last_correct !== false && a.tries > 0) - Number(b.last_correct !== false && b.tries > 0)).slice(0, 15) : [];
  const selected = nodes.find((n) => n.id === nodeId);

  return (
    <div className="space-y-5 animate-in">
      <PageHeader
        title="Banco de questões"
        subtitle="Toda questão mostra sua origem: oficial (com fonte verificável), adaptada, gerada pela IA, gerada automaticamente ou criada por você."
        actions={
          <div className="flex flex-wrap gap-2">
            {SHOW_EXTRAS && (
              <LinkButton href="/app/questions/import" variant="secondary">
                Importar prova anterior
              </LinkButton>
            )}
            {list.length > 0 && !practice && <LinkButton href={qs({ mode: "practice" })}>Resolver estas ({Math.min(15, list.length)})</LinkButton>}
          </div>
        }
      />

      <Card>
        <form className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="sm:col-span-2">
            <Field label="Disciplina / assunto">
              <NodeSelect options={nodes} name="node" defaultValue={nodeId ?? ""} empty="Todas" />
            </Field>
          </div>
          <Field label="Dificuldade">
            <select name="diff" defaultValue={diff ?? ""} className={inputCls}>
              <option value="">Todas</option>
              {[1, 2, 3, 4, 5].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Origem">
            <select name="origin" defaultValue={origin ?? ""} className={inputCls}>
              <option value="">Todas</option>
              {Object.entries(ORIGIN_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Banca">
            <input name="banca" defaultValue={banca ?? ""} list="bancas" className={inputCls} placeholder="Qualquer" />
            <datalist id="bancas">
              {bancas.map((b) => (
                <option key={b.banca} value={b.banca} />
              ))}
            </datalist>
          </Field>
          <Field label="Situação">
            <select name="status" defaultValue={status ?? ""} className={inputCls}>
              <option value="">Todas</option>
              {Object.entries(STATUS_FILTER).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex items-end gap-2 sm:col-span-3 lg:col-span-6">
            <Button variant="secondary">Filtrar</Button>
            <Link href="/app/questions" className="text-sm text-muted hover:text-fg">
              Limpar
            </Link>
            <span className="ml-auto text-sm text-muted">{list.length} questões</span>
          </div>
        </form>
      </Card>

      {selected && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <span className="font-medium">{selected.kind === "topic" ? `${selected.subject} › ${selected.title}` : selected.title}</span>
            <span className="text-muted"> — precisa de mais questões deste assunto?</span>
          </div>
          <ActionForm action={practiceMore} submit="Gerar 5 questões" variant="secondary" className="flex items-center gap-3 space-y-0">
            <input type="hidden" name="nodeId" value={selected.id} />
          </ActionForm>
        </Card>
      )}

      {practice ? (
        practiceSet.length ? (
          <div className="mx-auto max-w-3xl space-y-3">
            <QuestionRunner key={practiceSet.map((x) => x.id).join()} questions={practiceSet} title="Prática" />
            <Link href={qs({ mode: "" })} className="text-sm text-muted hover:text-fg">
              ← Voltar à lista
            </Link>
          </div>
        ) : (
          <Empty title="Nenhuma questão com esses filtros">
            {selected ? "Gere questões acima ou estude a aula deste assunto primeiro." : "Escolha um assunto para gerar questões, ou remova filtros."}
          </Empty>
        )
      ) : !list.length ? (
        <Empty title="Nenhuma questão com esses filtros">As questões nascem das aulas, da geração por assunto e das que você cadastra.</Empty>
      ) : (
        <Card className="p-0">
          <ul className="divide-y">
            {list.slice(0, 100).map((r) => (
              <li key={r.id} className="flex items-start gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                    <Badge tone={ORIGIN_LABEL[r.origin].tone} title={ORIGIN_LABEL[r.origin].title}>
                      {ORIGIN_LABEL[r.origin].label}
                    </Badge>
                    <span>{r.title}</span>
                    <span>· dificuldade {r.difficulty}</span>
                    {r.banca && <span>· {r.banca}</span>}
                    {r.year && <span>· {r.year}</span>}
                    {r.tries > 0 && <Badge tone={r.last_correct ? "good" : "bad"}>{r.last_correct ? "Acertou" : "Errou"} por último</Badge>}
                  </div>
                  <p className="line-clamp-2 text-sm">{r.stem}</p>
                </div>
                <form action={toggleFavorite}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="text-lg leading-none" aria-label={r.favorite ? "Remover dos favoritos" : "Favoritar"} title={r.favorite ? "Remover dos favoritos" : "Favoritar"}>
                    {r.favorite ? "★" : "☆"}
                  </button>
                </form>
                <form action={deleteQuestion}>
                  <input type="hidden" name="id" value={r.id} />
                  <ConfirmButton message="Excluir esta questão? As suas respostas a ela também saem do histórico." className="h-7 px-2 text-xs">
                    Excluir
                  </ConfirmButton>
                </form>
              </li>
            ))}
          </ul>
          {list.length > 100 && <p className="p-4 text-xs text-muted">Mostrando 100 de {list.length}. Use os filtros para refinar.</p>}
        </Card>
      )}

      <Card>
        <details>
          <summary className="cursor-pointer font-medium">Cadastrar questão</summary>
          <p className="mt-2 text-sm text-muted">
            Questões de provas oficiais ou adaptadas exigem a fonte (prova, ano, link). Elas só são marcadas como oficiais com essa referência.
          </p>
          <ActionForm action={addUserQuestion} submit="Cadastrar" className="mt-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <Field label="Assunto do edital">
                  <NodeSelect options={nodes} topicsOnly required empty="Escolha…" />
                </Field>
              </div>
              <Field label="Tipo">
                <select name="kind" className={inputCls}>
                  <option value="mcq">Múltipla escolha</option>
                  <option value="tf">Certo ou errado</option>
                  <option value="open">Discursiva</option>
                </select>
              </Field>
              <Field label="Origem">
                <select name="origin" className={inputCls}>
                  <option value="user">Criada por mim</option>
                  <option value="real">Prova oficial</option>
                  <option value="adapted">Adaptada de prova</option>
                </select>
              </Field>
              <Field label="Dificuldade (1–5)">
                <input type="number" name="difficulty" min={1} max={5} defaultValue={3} className={inputCls} />
              </Field>
              <div className="sm:col-span-3">
                <Field label="Enunciado">
                  <textarea name="stem" required minLength={10} maxLength={4000} className={`${inputCls} h-24 py-2`} />
                </Field>
              </div>
              <div className="sm:col-span-3">
                <Field label="Alternativas (múltipla escolha: uma por linha)">
                  <textarea name="options" maxLength={4000} className={`${inputCls} h-24 py-2`} />
                </Field>
              </div>
              <Field label="Gabarito" hint="Letra (A, B…), C/E, ou a resposta-modelo">
                <input name="answer" required className={inputCls} />
              </Field>
              <Field label="Banca">
                <input name="banca" maxLength={100} className={inputCls} />
              </Field>
              <Field label="Ano">
                <input name="year" type="number" min={1950} max={2100} className={inputCls} />
              </Field>
              <div className="sm:col-span-3">
                <Field label="Fonte (obrigatória para oficial/adaptada)">
                  <input name="source_ref" maxLength={400} className={inputCls} placeholder="Ex.: Prova TRE-XX 2024, Técnico, questão 12 — link" />
                </Field>
              </div>
              <div className="sm:col-span-3">
                <Field label="Explicação / comentário">
                  <textarea name="explanation" required maxLength={4000} className={`${inputCls} h-20 py-2`} />
                </Field>
              </div>
            </div>
          </ActionForm>
        </details>
      </Card>
    </div>
  );
}
