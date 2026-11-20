"use client";

import { useState, useTransition } from "react";
import { Button, Card, cx } from "@/components/ui";
import { explainBack, selfRate, tutorChat } from "@/lib/actions/study";

export function ExplainBack({ nodeId, prompt, summary, ai }: { nodeId: string; prompt: string; summary: string; ai: boolean }) {
  const [text, setText] = useState("");
  const [res, setRes] = useState<Awaited<ReturnType<typeof explainBack>> | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Card className="space-y-3">
      <h2 className="font-medium">Explique com suas palavras</h2>
      <p className="text-sm text-muted">{prompt}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-28 w-full rounded-lg border bg-surface p-3 text-sm" placeholder="Sem consultar a aula…" />
      <div className="flex flex-wrap gap-2">
        {ai ? (
          <Button disabled={pending || text.trim().length < 20} onClick={() => start(async () => setRes(await explainBack(nodeId, prompt, text)))}>
            {pending ? "Avaliando…" : "Avaliar minha explicação"}
          </Button>
        ) : (
          <Button variant="secondary" disabled={text.trim().length < 20} onClick={() => setShowSummary(true)}>
            Comparar com o resumo
          </Button>
        )}
      </div>
      {showSummary && <p className="rounded-lg bg-surface-2 p-3 text-sm">Resumo da aula: {summary}</p>}
      {res?.error && <p className="text-sm text-bad">{res.error}</p>}
      {res?.feedback && (
        <div className="rounded-lg bg-surface-2 p-3 text-sm">
          <div className="font-medium">Nota {res.score}/100</div>
          <p className="mt-1">{res.feedback}</p>
          {!!res.gaps?.length && <ul className="mt-2 list-disc pl-5 text-muted">{res.gaps.map((g) => <li key={g}>{g}</li>)}</ul>}
        </div>
      )}
    </Card>
  );
}

const SCALE = ["Não entendi", "Pouco", "Razoável", "Bem", "Domino"];

export function SelfRating({ nodeId, initial, accuracy }: { nodeId: string; initial: number | null; accuracy: number | null }) {
  const [v, setV] = useState(initial);
  const gap = v != null && accuracy != null ? v / 5 - accuracy : null;
  return (
    <Card className="space-y-3">
      <h2 className="font-medium">Quanto você acha que domina este assunto?</h2>
      <div className="flex flex-wrap gap-2">
        {SCALE.map((s, i) => (
          <button
            key={s}
            onClick={() => {
              setV(i + 1);
              void selfRate(nodeId, i + 1);
            }}
            className={cx("rounded-lg border px-3 py-1.5 text-sm", v === i + 1 && "border-accent bg-accent-soft")}
          >
            {s}
          </button>
        ))}
      </div>
      {gap != null && (
        <p className={cx("text-sm", gap > 0.25 ? "text-warn" : "text-muted")}>
          Seu acerto real neste assunto é {Math.round(accuracy! * 100)}%.{" "}
          {gap > 0.25 ? "Sua percepção está acima do desempenho: cuidado com a falsa sensação de aprendizado." : gap < -0.25 ? "Você sabe mais do que imagina." : "Percepção alinhada ao desempenho."}
        </p>
      )}
      {accuracy == null && v != null && <p className="text-sm text-muted">Resolva as questões para compararmos sua percepção com o desempenho real.</p>}
    </Card>
  );
}

export function TeacherChat({ nodeId, initial }: { nodeId: string; initial: { role: "user" | "assistant"; content: string }[] }) {
  const [msgs, setMsgs] = useState(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      const m = text.trim();
      if (!m) return;
      setMsgs((x) => [...x, { role: "user", content: m }]);
      setText("");
      const r = await tutorChat(nodeId, m);
      if (r.error) setError(r.error);
      else setMsgs((x) => [...x, { role: "assistant", content: r.reply! }]);
    });
  return (
    <Card className="space-y-3">
      <h2 className="font-medium">Pergunte ao professor</h2>
      <div className="max-h-96 space-y-2 overflow-y-auto">
        {msgs.map((m, i) => (
          <div key={i} className={cx("rounded-lg p-3 text-sm whitespace-pre-line", m.role === "user" ? "ml-8 bg-accent-soft" : "mr-8 bg-surface-2")}>
            {m.content}
          </div>
        ))}
        {!msgs.length && <p className="text-sm text-muted">Tire dúvidas sobre este assunto. O professor conhece seu histórico de erros.</p>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex gap-2"
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} className="h-9 flex-1 rounded-lg border bg-surface px-3 text-sm" placeholder="Ex.: qual a diferença entre…" />
        <Button disabled={pending}>{pending ? "…" : "Enviar"}</Button>
      </form>
      {error && <p className="text-sm text-bad">{error}</p>}
    </Card>
  );
}
