"use client";

import { useState, useTransition } from "react";
import { Badge, Button, Card as Box } from "@/components/ui";
import { reviewCard } from "@/lib/actions/study";

export type Card = { id: string; front: string; back: string; origin: string; title: string; subject: string };

const RATE = [
  { k: "again", label: "Errei", hint: "volta hoje" },
  { k: "hard", label: "Difícil", hint: "intervalo curto" },
  { k: "good", label: "Bom", hint: "intervalo normal" },
  { k: "easy", label: "Fácil", hint: "intervalo longo" },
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
      <Box className="text-center">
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
    <Box className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {i + 1} de {cards.length} · {c.subject !== c.title ? `${c.subject} › ${c.title}` : c.title}
        </span>
        <Badge tone={c.origin === "error" ? "bad" : "neutral"}>{ORIGIN[c.origin]}</Badge>
      </div>
      <p className="whitespace-pre-line text-lg leading-relaxed">{c.front}</p>
      {shown ? (
        <>
          <div className="whitespace-pre-line rounded-lg bg-surface-2 p-3 leading-relaxed">{c.back}</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {RATE.map((r) => (
              <Button key={r.k} variant={r.k === "good" ? "primary" : "secondary"} disabled={pending} onClick={() => rate(r.k)} className="h-auto flex-col py-2">
                <span>{r.label}</span>
                <span className="text-[11px] font-normal opacity-70">{r.hint}</span>
              </Button>
            ))}
          </div>
        </>
      ) : (
        <Button onClick={() => setShown(true)} autoFocus>
          Mostrar resposta
        </Button>
      )}
      {last && <p className="text-xs text-muted" role="status">{last}</p>}
    </Box>
  );
}
