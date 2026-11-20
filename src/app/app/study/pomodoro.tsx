"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button, Card, cx, inputCls } from "@/components/ui";
import { logSession } from "@/lib/actions/study";
import type { NodeOption } from "@/lib/project";

type Phase = "idle" | "focus" | "break";

/** Pomodoro: blocos de foco com pausas. Cada bloco de foco concluído é registrado como sessão de estudo. */
export function Pomodoro({
  focus,
  pause,
  nodes,
  defaultNode,
}: {
  focus: number;
  pause: number;
  nodes: NodeOption[];
  defaultNode: string;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [endsAt, setEndsAt] = useState(0);
  const [pausedLeft, setPausedLeft] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [nodeId, setNodeId] = useState(defaultNode);
  const [blocks, setBlocks] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [, start] = useTransition();
  const startedAt = useRef(0);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const left = pausedLeft ?? Math.max(0, endsAt - now);

  useEffect(() => {
    if (phase === "idle" || pausedLeft != null) return;
    const t = setTimeout(
      () => {
        if (phase === "focus") {
          const minutes =
            Math.round((Date.now() - startedAt.current) / 60000) || focus;
          start(() =>
            logSession(Math.min(minutes, focus), "pomodoro", nodeId || null),
          );
          setBlocks((b) => b + 1);
          setMsg(
            `Bloco de ${focus} min registrado. Hora da pausa: levante, beba água, olhe para longe da tela.`,
          );
          setPhase("break");
          setEndsAt(Date.now() + pause * 60_000);
        } else {
          setMsg(
            "Pausa encerrada. Antes de continuar, tente lembrar em 1 minuto o que estudou no último bloco.",
          );
          setPhase("idle");
        }
      },
      Math.max(0, endsAt - Date.now()),
    );
    return () => clearTimeout(t);
  }, [phase, endsAt, pausedLeft, focus, pause, nodeId]);

  const begin = () => {
    startedAt.current = Date.now();
    setPhase("focus");
    setEndsAt(Date.now() + focus * 60_000);
    setPausedLeft(null);
    setMsg(null);
  };
  const s = Math.ceil(left / 1000);
  const total = (phase === "break" ? pause : focus) * 60;

  return (
    <Card className="space-y-4 text-center">
      <div className="text-sm text-muted">
        {phase === "focus"
          ? "Foco"
          : phase === "break"
            ? "Pausa"
            : "Pronto para começar"}
      </div>
      <div
        className={cx(
          "font-mono text-6xl font-semibold tabular-nums",
          phase === "break" && "text-good",
        )}
        role="timer"
        aria-live="off"
      >
        {String(Math.floor((phase === "idle" ? focus * 60 : s) / 60)).padStart(
          2,
          "0",
        )}
        :{String((phase === "idle" ? 0 : s) % 60).padStart(2, "0")}
      </div>
      {phase !== "idle" && (
        <div className="mx-auto h-1.5 max-w-xs overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full bg-accent transition-all"
            style={{ width: `${100 - (s / total) * 100}%` }}
          />
        </div>
      )}
      <label className="mx-auto block max-w-sm text-left text-sm">
        <span className="mb-1 block text-muted">Estudando</span>
        <select
          value={nodeId}
          onChange={(e) => setNodeId(e.target.value)}
          className={inputCls}
          disabled={phase === "focus"}
        >
          <option value="">Geral</option>
          {nodes
            .filter((n) => n.kind === "topic")
            .map((n) => (
              <option key={n.id} value={n.id}>
                {n.subject} › {n.title}
              </option>
            ))}
        </select>
      </label>
      <div className="flex justify-center gap-2">
        {phase === "idle" ? (
          <Button onClick={begin}>Iniciar foco de {focus} min</Button>
        ) : (
          <>
            {pausedLeft == null ? (
              <Button variant="secondary" onClick={() => setPausedLeft(left)}>
                Pausar
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setEndsAt(Date.now() + pausedLeft);
                  setPausedLeft(null);
                }}
              >
                Continuar
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                setPhase("idle");
                setPausedLeft(null);
                setMsg(
                  phase === "focus"
                    ? "Bloco interrompido: não foi registrado."
                    : null,
                );
              }}
            >
              {phase === "focus" ? "Interromper" : "Pular pausa"}
            </Button>
          </>
        )}
      </div>
      {msg && (
        <p className="text-sm text-muted" role="status">
          {msg}
        </p>
      )}
      {blocks > 0 && (
        <p className="text-xs text-muted">
          {blocks} bloco(s) de foco nesta sessão.
        </p>
      )}
    </Card>
  );
}
