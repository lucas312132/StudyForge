"use client";

import { useState, useTransition } from "react";
import { Badge, Button, Card as Box, cx, Progress } from "@/components/ui";
import { reviewCard } from "@/lib/actions/study";

export type Card = { id: string; front: string; back: string; origin: string; title: string; subject: string };

const RATE = [
  { k: "again", label: "Errei", hint: "volta hoje", c: "border-bad/40 text-bad hover:bg-bad/10" },
  { k: "hard", label: "Difícil", hint: "intervalo curto", c: "border-warn/40 text-warn hover:bg-warn/10" },
  { k: "good", label: "Bom", hint: "intervalo normal", c: "border-accent bg-accent text-accent-fg hover:bg-accent/90" },
  { k: "easy", label: "Fácil", hint: "intervalo longo", c: "border-good/40 text-good hover:bg-good/10" },
] as const;
const ORIGIN: Record<string, string> = { error: "Do seu erro", ai: "Da aula (IA)", auto: "Da aula (fonte)", user: "Criado por você" };

const fmtDays = (d: number) => (d < 1 ? "hoje mais tarde" : d < 1.5 ? "amanhã" : `em ${Math.round(d)} dias`);

export function ReviewRunner({ cards: initial }: { cards: Card[] }) {
  const [cards] = useState(initial); // lista congelada: a revalidação não reordena a sessão
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const c = cards[i];

  if (!c)
    return (
      <Box className="rounded-3xl p-8 text-center">
        <div className="text-lg font-semibold">Sessão concluída: {cards.length} cartões revisados</div>
        <p className="mt-1 text-sm text-muted">Cada cartão foi reagendado conforme a sua lembrança.</p>
        {last && (
          <p className="mt-1 text-xs text-muted" role="status">
            {last}
          </p>
        )}
      </Box>
    );

  const rate = (k: (typeof RATE)[number]["k"]) =>
    start(async () => {
      const r = await reviewCard(c.id, k);
      setLast(r ? `Próxima revisão deste cartão: ${fmtDays(r.nextDueDays)}.` : null);
      setShown(false);
      setI(i + 1);
    });

  return (
    <Box className="space-y-5 rounded-3xl p-6 sm:p-8">
      <Progress value={i / cards.length} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {i + 1} de {cards.length} · {c.subject !== c.title ? `${c.subject} › ${c.title}` : c.title}
        </span>
        <Badge tone={c.origin === "error" ? "bad" : "neutral"}>{ORIGIN[c.origin]}</Badge>
      </div>
      <p key={c.id} className="anim-slide min-h-24 text-xl leading-relaxed whitespace-pre-line">{c.front}</p>
      {shown ? (
        <>
          <div className="anim-flip rounded-2xl bg-surface-2 p-5 leading-relaxed whitespace-pre-line">{c.back}</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {RATE.map((r) => (
              <button key={r.k} disabled={pending} onClick={() => rate(r.k)} className={cx("flex flex-col items-center rounded-2xl border py-2.5 text-sm font-medium transition active:scale-[0.97] disabled:opacity-50", r.c)}>
                <span>{r.label}</span>
                <span className="text-[11px] font-normal opacity-70">{r.hint}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <Button onClick={() => setShown(true)} autoFocus className="h-11 w-full sm:w-auto sm:px-8">
          Mostrar resposta
        </Button>
      )}
      {last && <p className="text-xs text-muted" role="status">{last}</p>}
    </Box>
  );
}
