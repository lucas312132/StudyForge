"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { RunnerQuestion } from "@/components/question-runner";
import { Badge, Button, Card, cx, ORIGIN_LABEL } from "@/components/ui";
import { finishSimuladoAction } from "@/lib/actions/study";

type A = { chosen: string; timeMs: number };
const LETTERS = "ABCDE";
const clock = () => Date.now(); // lido só em handlers de evento
const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export function Taker({ simId, questions, deadline, startedAt }: { simId: string; questions: RunnerQuestion[]; deadline: number; startedAt: number }) {
  const key = `sf-sim-${simId}`;
  const [answers, setAnswers] = useState<Record<string, A>>({});
  const [i, setI] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const shownAt = useRef(0);
  const sent = useRef(false);
  const router = useRouter();
  const q = questions[i];

  useEffect(() => {
    // Respostas sobrevivem a recarregar a página (ficam só no seu navegador até a entrega).
    const saved = localStorage.getItem(key);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe após a hidratação
    if (saved) setAnswers(JSON.parse(saved));
    setLoaded(true);
  }, [key]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    shownAt.current = Date.now();
  }, [i]);

  const finish = useCallback(() => {
    if (sent.current) return;
    sent.current = true;
    start(async () => {
      try {
        const list = Object.entries(answers).map(([questionId, a]) => ({ questionId, ...a }));
        await finishSimuladoAction(simId, list, Math.round((Date.now() - startedAt) / 60000));
        localStorage.removeItem(key);
        router.refresh();
      } catch {
        sent.current = false;
        setError("Não foi possível entregar. Suas respostas continuam salvas neste navegador; tente de novo.");
      }
    });
  }, [answers, key, router, simId, startedAt]);

  const left = deadline - now;
  useEffect(() => {
    if (loaded && left <= 0) finish(); // tempo esgotado: entrega automaticamente
  }, [loaded, left, finish]);

  const choose = (v: string) => {
    const prev = answers[q.id];
    const next = { ...answers, [q.id]: { chosen: v, timeMs: (prev?.timeMs ?? 0) + (clock() - shownAt.current) } };
    shownAt.current = clock();
    setAnswers(next);
    localStorage.setItem(key, JSON.stringify(next));
  };

  const clear = () => {
    const next = { ...answers };
    delete next[q.id];
    setAnswers(next);
    localStorage.setItem(key, JSON.stringify(next));
  };

  const answered = Object.keys(answers).length;
  const opts = q.kind === "tf" ? ["Certo", "Errado"] : q.options;
  const valueOf = (idx: number) => (q.kind === "tf" ? (idx === 0 ? "C" : "E") : String(idx));
  const origin = ORIGIN_LABEL[q.origin];

  return (
    <div className="space-y-4">
      <Card className="sticky top-2 z-10 flex flex-wrap items-center gap-3">
        <span className={cx("font-mono text-lg font-semibold", left < 5 * 60_000 && "text-warn")} aria-live="off">
          {mmss(left)}
        </span>
        <span className="text-sm text-muted">
          {answered}/{questions.length} respondidas
        </span>
        <Button
          className="ml-auto"
          disabled={pending}
          onClick={() => (answered < questions.length ? confirm(`${questions.length - answered} questão(ões) em branco. Entregar mesmo assim?`) : true) && finish()}
        >
          {pending ? "Corrigindo…" : "Entregar"}
        </Button>
        {error && (
          <p role="alert" className="w-full text-sm text-bad">
            {error}
          </p>
        )}
      </Card>

      <nav className="flex flex-wrap gap-1.5" aria-label="Questões">
        {questions.map((x, k) => (
          <button
            key={x.id}
            onClick={() => setI(k)}
            aria-current={k === i ? "step" : undefined}
            className={cx("h-8 w-8 rounded-md border text-xs", k === i && "border-accent", answers[x.id] && "bg-accent-soft")}
          >
            {k + 1}
          </button>
        ))}
      </nav>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>
            Questão {i + 1} de {questions.length}
          </span>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={origin.tone} title={origin.title}>
              {origin.label}
            </Badge>
            {q.banca && <Badge>{q.banca}</Badge>}
            {q.year && <Badge>{q.year}</Badge>}
          </div>
        </div>
        <p className="whitespace-pre-line leading-relaxed">{q.stem}</p>
        {q.kind === "open" ? (
          <div className="space-y-2 text-sm">
            <textarea className="min-h-28 w-full rounded-lg border bg-surface p-3" placeholder="Escreva sua resposta…" />
            <details>
              <summary className="cursor-pointer text-accent-2">Comparar com a resposta-modelo e autoavaliar</summary>
              <p className="mt-2 whitespace-pre-line rounded-lg bg-surface-2 p-3">{q.answer}</p>
              <div className="mt-2 flex gap-2">
                {["C", "E"].map((v) => (
                  <Button key={v} variant={answers[q.id]?.chosen === v ? "primary" : "secondary"} onClick={() => choose(v)}>
                    {v === "C" ? "Acertei" : "Errei"}
                  </Button>
                ))}
              </div>
            </details>
          </div>
        ) : (
          <div className="space-y-2" role="radiogroup" aria-label="Alternativas">
            {opts.map((o, idx) => {
              const v = valueOf(idx);
              const sel = answers[q.id]?.chosen === v;
              return (
                <button
                  key={idx}
                  role="radio"
                  aria-checked={sel}
                  onClick={() => choose(v)}
                  className={cx("flex w-full items-start gap-3 rounded-lg border p-3 text-left text-sm transition hover:border-accent/50", sel && "border-accent bg-accent-soft")}
                >
                  {q.kind === "mcq" && <span className="font-mono text-muted">{LETTERS[idx]}</span>}
                  <span className="flex-1">{o}</span>
                </button>
              );
            })}
            {q.kind === "tf" && answers[q.id] && (
              <button type="button" onClick={clear} className="text-xs text-muted underline">
                Desmarcar (deixar em branco)
              </button>
            )}
          </div>
        )}
        <div className="flex justify-between">
          <Button variant="secondary" disabled={i === 0} onClick={() => setI(i - 1)}>
            Anterior
          </Button>
          <Button variant="secondary" disabled={i + 1 >= questions.length} onClick={() => setI(i + 1)}>
            Próxima
          </Button>
        </div>
      </Card>
    </div>
  );
}
