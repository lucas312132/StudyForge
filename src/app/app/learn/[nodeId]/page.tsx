import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { MaterialList, type MaterialRow } from "@/components/materials";
import { QuestionRunner, type RunnerQuestion } from "@/components/question-runner";
import { Badge, Card, Notice, STATUS_TONE } from "@/components/ui";
import { researchMaterials, startLesson } from "@/lib/actions/study";
import type { LessonContent } from "@/lib/ai/agents";
import { aiEnabled } from "@/lib/ai/provider";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { STATUS_LABEL, type Status } from "@/lib/learning/mastery";
import { exercisesFor } from "@/lib/learning/exercises";
import { getNode } from "@/lib/learning/teaching";
import { ExplainBack, SelfRating, TeacherChat } from "./interactive";

export const metadata = { title: "Estudar assunto" };

export default async function LearnPage({ params }: { params: Promise<{ nodeId: string }> }) {
  const { nodeId } = await params;
  const user = await requireUser();
  const node = await getNode(user.id, nodeId);
  if (!node) notFound();
  const ai = aiEnabled("TeacherAgent");
  const [lesson, lessonsCount, materials, prog, acc, chat, subtopics] = await Promise.all([
    one<{ id: string; content: LessonContent; sources: { title: string; url: string }[]; mode: string; variant: number; created: string }>(
      `SELECT id, content, sources, mode, variant, to_char(created_at,'DD/MM/YYYY') created FROM lessons WHERE user_id=$1 AND node_id=$2 ORDER BY created_at DESC LIMIT 1`,
      [user.id, nodeId],
    ),
    one<{ n: number }>(`SELECT count(*)::int n FROM lessons WHERE user_id=$1 AND node_id=$2`, [user.id, nodeId]),
    q<MaterialRow>(`SELECT * FROM materials WHERE user_id=$1 AND node_id=$2 ORDER BY kind LIKE 'Legisla%' DESC, match_level='exact' DESC, match_score DESC`, [user.id, nodeId]),
    one<{ status: Status; self_rating: number | null }>(`SELECT status, self_rating FROM learning_progress WHERE user_id=$1 AND node_id=$2`, [user.id, nodeId]),
    one<{ acc: number | null }>(`SELECT avg(CASE WHEN correct THEN 1 ELSE 0 END)::float acc FROM question_attempts WHERE user_id=$1 AND node_id=$2`, [user.id, nodeId]),
    q<{ role: "user" | "assistant"; content: string }>(`SELECT role, content FROM teacher_messages WHERE user_id=$1 AND node_id=$2 ORDER BY created_at LIMIT 50`, [user.id, nodeId]),
    q<{ title: string }>(`SELECT title FROM syllabus_nodes WHERE parent_id=$1 AND removed_in_version_id IS NULL ORDER BY position`, [nodeId]),
  ]);
  // Questões de fixação ainda não respondidas deste assunto (geradas pelas aulas).
  const questions = await q<RunnerQuestion>(
    `SELECT id, kind, stem, options, origin, difficulty, source_ref, banca, year FROM questions qu
     WHERE user_id=$1 AND node_id=$2 AND NOT EXISTS (SELECT 1 FROM question_attempts a WHERE a.question_id=qu.id) ORDER BY created_at DESC, difficulty LIMIT 6`,
    [user.id, nodeId],
  );
  const status = prog?.status ?? "not_started";
  const c = lesson?.content;
  const hasTextSource = materials.some((m) => m.body && (m.match_level === "exact" || m.match_level === "partial"));
  const hasExercises = exercisesFor(node.title, node.subject_title).length > 0;

  return (
    <div className="mx-auto max-w-3xl space-y-5 animate-in">
      <div>
        <div className="text-sm text-muted">
          <Link href={`/app/projects/${node.project_id}`} className="hover:text-fg">
            {node.subject_title}
          </Link>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{node.title}</h1>
          <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
        </div>
        {node.source_excerpt && (
          <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-sm text-muted">
            Consta no edital{node.source_page ? ` (p. ${node.source_page})` : ""}: “{node.source_excerpt}”
          </p>
        )}
        {subtopics.length > 0 && <p className="mt-2 text-sm text-muted">Subassuntos: {subtopics.map((s) => s.title).join(" · ")}</p>}
      </div>

      {!c && (
        <Card className="space-y-4">
          <div>
            <h2 className="font-medium">Aula deste assunto</h2>
            <p className="mt-1 text-sm text-muted">
              {ai
                ? "O professor prepara a aula a partir do edital, das fontes verificadas da biblioteca e do seu histórico."
                : hasExercises
                  ? "Este assunto tem método, exemplos resolvidos e exercícios com números novos a cada rodada. Pesquise materiais para incluir também a teoria de fontes abertas."
                  : "A aula é montada com textos de fontes oficiais e abertas (lei seca, livros didáticos abertos, enciclopédia), sempre com a fonte citada."}
            </p>
          </div>
          {!ai && !hasTextSource && !hasExercises && <Notice tone="warn">Ainda não há material com texto aberto para este assunto. Pesquise materiais primeiro: buscamos legislação oficial, livros didáticos abertos e enciclopédia.</Notice>}
          <div className="flex flex-wrap gap-3">
            {(ai || hasTextSource || hasExercises) && <ActionForm action={startLesson} submit="Gerar aula">{<input type="hidden" name="nodeId" value={nodeId} />}</ActionForm>}
            <ActionForm action={researchMaterials} submit="Pesquisar materiais" variant="secondary">
              <input type="hidden" name="nodeId" value={nodeId} />
            </ActionForm>
          </div>
        </Card>
      )}

      {c && lesson && (
        <>
          <Card className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>
                Aula {lessonsCount?.n ?? 1} · {lesson.created}
              </span>
              <Badge tone={lesson.mode === "ai" ? "accent" : "neutral"}>{lesson.mode === "ai" ? "Gerada por IA a partir do edital e das fontes" : c.sourcesUsed.length ? "Texto da fonte citada" : "Método e exercícios da plataforma"}</Badge>
            </div>
            <Section n={1} title="Objetivo de aprendizagem">
              <p>{c.objective}</p>
            </Section>
            {c.prerequisites.length > 0 && (
              <Section n={2} title="Pré-requisitos">
                <ul className="list-disc pl-5">{c.prerequisites.map((p) => <li key={p}>{p}</li>)}</ul>
              </Section>
            )}
            <Section n={3} title="Explicação">
              <div className="prose-lesson space-y-4">
                {c.theory.map((t, i) => (
                  <div key={i}>
                    <h4 className="font-medium">{t.heading}</h4>
                    <p className="whitespace-pre-line">{t.text}</p>
                  </div>
                ))}
              </div>
            </Section>
            {(c.examples.length > 0 || c.analogy) && (
              <Section n={4} title="Exemplos práticos">
                <ul className="list-disc space-y-1 pl-5">{c.examples.map((e) => <li key={e} className="whitespace-pre-line">{e}</li>)}</ul>
                {c.analogy && <p className="mt-2 rounded-lg bg-surface-2 p-3">Analogia: {c.analogy}</p>}
              </Section>
            )}
            <Section n={5} title="Pontos mais importantes">
              <ul className="list-disc space-y-1 pl-5">{c.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul>
            </Section>
            {c.pitfalls.length > 0 && (
              <Section n={6} title="Erros e pegadinhas comuns">
                <ul className="list-disc space-y-1 pl-5">{c.pitfalls.map((k) => <li key={k}>{k}</li>)}</ul>
              </Section>
            )}
            <Section n={7} title="Resumo">
              <p>{c.summary}</p>
            </Section>
            <div className="border-t pt-4 text-xs text-muted">
              <div className="mb-1 font-medium text-fg">Fontes</div>
              {lesson.sources.length ? (
                <ul className="space-y-1">
                  {lesson.sources.map((s) => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
                        {s.title}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : lesson.mode === "ai" ? (
                <p>Nenhuma fonte externa verificada foi usada. Conteúdo baseado no conhecimento geral do modelo — confira no material oficial.</p>
              ) : (
                <p>Sem fonte externa: método e exercícios escritos e calculados pela plataforma.</p>
              )}
              {c.limitations && <p className="mt-2">{c.limitations}</p>}
            </div>
          </Card>

          {questions.length > 0 && (
            <div>
              <h2 className="mb-2 font-medium">8–9. Questões de fixação e correção comentada</h2>
              <QuestionRunner key={lesson?.id} questions={questions} title="Fixação" />
            </div>
          )}

          <ExplainBack nodeId={nodeId} prompt={c.selfExplainPrompt} summary={c.summary} ai={aiEnabled("TeacherAgent.feynman")} />
          <div>
            <h2 className="mb-2 font-medium">10. Avaliação de domínio</h2>
            <SelfRating nodeId={nodeId} initial={prog?.self_rating ?? null} accuracy={acc?.acc ?? null} />
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <div className="font-medium">Não ficou claro?</div>
              <div className="text-muted">{ai ? "O professor explica de outra forma (exemplo concreto, passo a passo ou comparação)." : "Gera outra aula com a próxima fonte disponível."}</div>
            </div>
            <ActionForm action={startLesson} submit="Explicar de outro jeito" variant="secondary">
              <input type="hidden" name="nodeId" value={nodeId} />
            </ActionForm>
          </Card>
          {aiEnabled("TeacherAgent.chat") && <TeacherChat nodeId={nodeId} initial={chat} />}
          <Link href={`/app/questions?node=${nodeId}&mode=practice`} className="block text-sm text-accent-2">
            Praticar mais questões deste assunto →
          </Link>
        </>
      )}

      <div>
        <h2 className="mb-2 font-medium">Materiais relacionados</h2>
        <MaterialList items={materials} />
        {c && (
          <ActionForm action={researchMaterials} submit="Pesquisar mais materiais" variant="ghost" className="mt-2">
            <input type="hidden" name="nodeId" value={nodeId} />
          </ActionForm>
        )}
      </div>
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="text-sm leading-relaxed">
      <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">
        {n}. {title}
      </h3>
      {children}
    </section>
  );
}
