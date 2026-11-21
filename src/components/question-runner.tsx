"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { answerQuestion } from "@/lib/actions/study";
import { Badge, Button, Card, cx, ORIGIN_LABEL, SourceRef } from "./ui";

export type RunnerQuestion = {
  id: string;
  kind: "mcq" | "tf" | "open";
  stem: string;
  options: string[];
  origin: string;
  difficulty: number;
  source_ref: string | null;
  banca: string | null;
  year: number | null;
  answer?: string; // só enviado para questões abertas (resposta-modelo exibida após tentativa)
};

type Result = Awaited<ReturnType<typeof answerQuestion>>;
const LETTERS = "ABCDE";
const CONF = ["Chutei", "Acho que sei", "Tenho certeza"];

/** Resolve questões uma a uma com feedback imediato e registro de confiança (metacognição). */
export function QuestionRunner({ questions: initial, title = "Questões" }: { questions: RunnerQuestion[]; title?: string }) {
  // Congela a lista: a revalidação após cada resposta reordena as questões no servidor.
  const [questions] = useState(initial);
  const [i, setI] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const [pending, start] = useTransition();
  const startedAt = useRef(0);
  const q = questions[i];

  useEffect(() => {
    startedAt.current = Date.now();
  }, [i]);

  if (!questions.length) return null;
  if (!q)
    return (
      <Card className="text-center">
        <div className="text-lg font-semibold">
          {score.right}/{score.total} corretas
        </div>
        <p className="mt-1 text-sm text-muted">As que você errou viraram flashcards e voltarão nas revisões espaçadas.</p>
      </Card>
    );

  const submit = (value: string) =>
    start(async () => {
      const r = await answerQuestion({ questionId: q.id, chosen: value, confidence, timeMs: Date.now() - startedAt.current });
      setResult(r);
      setScore((s) => ({ right: s.right + (r.correct ? 1 : 0), total: s.total + 1 }));
    });

  const next = () => {
    setI(i + 1);
    setChosen(null);
    setConfidence(null);
    setResult(null);
  };

  const origin = ORIGIN_LABEL[q.origin];
  const correctIdx = result && q.kind === "mcq" ? Number(result.answer) : null;
  const opts = q.kind === "tf" ? ["Certo", "Errado"] : q.options;
  const valueOf = (idx: number) => (q.kind === "tf" ? (idx === 0 ? "C" : "E") : String(idx));

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {title} · {i + 1} de {questions.length}
        </span>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={origin.tone} title={origin.title}>
            {origin.label}
          </Badge>
          {q.banca && <Badge>{q.banca}</Badge>}
          {q.year && <Badge>{q.year}</Badge>}
          <Badge>Dificuldade {q.difficulty}/5</Badge>
        </div>
      </div>
      <p className="whitespace-pre-line leading-relaxed">{q.stem}</p>
      {q.source_ref && (
        <p className="text-xs text-muted">
          Fonte:{" "}
          <SourceRef value={q.source_ref} />
        </p>
      )}

      {q.kind === "open" ? (
        <div className="space-y-3">
          <textarea className="min-h-28 w-full rounded-lg border bg-surface p-3 text-sm" placeholder="Escreva sua resposta sem consultar o material…" disabled={!!result} />
          {!result && (
            <details className="text-sm">
              <summary className="cursor-pointer text-accent-2">Ver resposta-modelo e autoavaliar</summary>
              <p className="mt-2 whitespace-pre-line rounded-lg bg-surface-2 p-3">{q.answer}</p>
              <div className="mt-2 flex gap-2">
                <Button variant="secondary" disabled={pending} onClick={() => submit("C")}>
                  Acertei
                </Button>
                <Button variant="secondary" disabled={pending} onClick={() => submit("E")}>
                  Errei
                </Button>
              </div>
            </details>
          )}
        </div>
      ) : (
        <div className="space-y-2" role="radiogroup" aria-label="Alternativas">
          {opts.map((o, idx) => {
            const v = valueOf(idx);
            const isCorrect = result && (q.kind === "mcq" ? idx === correctIdx : v === result.answer);
            const isWrongPick = result && chosen === v && !isCorrect;
            return (
              <button
                key={idx}
                role="radio"
                aria-checked={chosen === v}
                disabled={!!result}
                onClick={() => setChosen(v)}
                className={cx(
                  "flex w-full items-start gap-3 rounded-lg border p-3 text-left text-sm transition",
                  !result && chosen === v && "border-accent bg-accent-soft",
                  !result && "hover:border-accent/50",
                  isCorrect && "border-good bg-good/10",
                  isWrongPick && "border-bad bg-bad/10",
                )}
              >
                {q.kind === "mcq" && <span className="font-mono text-muted">{LETTERS[idx]}</span>}
                <span className="flex-1">
                  {o}
                  {result && q.kind === "mcq" && result.optionExplanations?.[idx] && <span className="mt-1 block text-xs text-muted">{result.optionExplanations[idx]}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {!result && q.kind !== "open" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            Confiança:
            {CONF.map((c, k) => (
              <button key={c} onClick={() => setConfidence(k + 1)} className={cx("rounded-md border px-2 py-1", confidence === k + 1 && "border-accent text-fg")}>
                {c}
              </button>
            ))}
          </div>
          <Button disabled={chosen == null || pending} onClick={() => chosen && submit(chosen)}>
            {pending ? "Corrigindo…" : "Responder"}
          </Button>
        </div>
      )}

      {result && (
        <div className="space-y-3 animate-in">
          <div className={cx("rounded-lg p-3 text-sm", result.correct ? "bg-good/10" : "bg-bad/10")}>
            <div className={cx("font-medium", result.correct ? "text-good" : "text-bad")}>{result.correct ? "Correto" : "Incorreto"}</div>
            <p className="mt-1 whitespace-pre-line">{result.explanation}</p>
            {result.concept && <p className="mt-2 text-xs text-muted">Conceito: {result.concept}</p>}
            {!result.correct && <p className="mt-2 text-xs text-muted">Registrado. Esta questão virou um flashcard para revisão espaçada.</p>}
            {confidence === 3 && !result.correct && <p className="mt-2 text-xs text-warn">Você marcou &quot;tenho certeza&quot; e errou — sinal de falsa sensação de domínio. Vale revisar o conceito.</p>}
          </div>
          <Button onClick={next}>{i + 1 < questions.length ? "Próxima" : "Ver resultado"}</Button>
        </div>
      )}
    </Card>
  );
}
