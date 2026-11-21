"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState, useTransition } from "react";
import { Badge, Button, cx, LinkButton, ORIGIN_LABEL, SourceRef } from "@/components/ui";
import { answerQuestion, logSession, reviewCard, sessionXp, startSession } from "@/lib/actions/study";
import type { SessionItem } from "@/lib/learning/session";

type Result = Awaited<ReturnType<typeof answerQuestion>>;
const LETTERS = "ABCDE";
const RATE = [
  { k: "again", label: "Errei" },
  { k: "hard", label: "Difícil" },
  { k: "good", label: "Bom" },
  { k: "easy", label: "Fácil" },
] as const;
const COLORS = ["var(--good)", "var(--accent)", "var(--warn)", "#e879f9", "#38bdf8"];
// Posições fixas (calculadas uma vez): o efeito não depende de aleatoriedade na renderização.
const PIECES = Array.from({ length: 22 }, (_, i) => {
  const a = (i / 22) * Math.PI * 2;
  const d = 70 + (i % 5) * 22;
  return { dx: `${Math.cos(a) * d}px`, dy: `${Math.sin(a) * d - 30}px`, rot: `${(i * 67) % 360}deg`, color: COLORS[i % COLORS.length] };
});
const now = () => Date.now();

function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2">
      {PIECES.map((p, i) => (
        <span key={i} className="confetti" style={{ background: p.color, "--dx": p.dx, "--dy": p.dy, "--rot": p.rot } as CSSProperties} />
      ))}
    </div>
  );
}

export function SessionRunner({ subjectId, size = 10, errorsOnly = false }: { subjectId?: string; size?: number; errorsOnly?: boolean }) {
  const [items, setItems] = useState<SessionItem[] | null>(null);
  const [startedAt, setStartedAt] = useState("");
  const [i, setI] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [combo, setCombo] = useState(0);
  const ZERO = { right: 0, total: 0, cards: 0, best: 0, tfRight: 0, tfWrong: 0, blank: 0 };
  const [stats, setStats] = useState(ZERO);
  const [cebraspe, setCebraspe] = useState(false);
  const [final, setFinal] = useState(false);
  const [xp, setXp] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shownAt = useRef(0);
  const feedback = useRef<HTMLDivElement>(null);
  const begin = useRef(0);

  const load = () =>
    start(async () => {
      try {
        const s = await startSession(subjectId, size, errorsOnly);
        setItems(s.items);
        setCebraspe(s.cebraspe);
        setFinal(s.final);
        setStartedAt(s.startedAt);
        setI(0);
        setStats(ZERO);
        setCombo(0);
        setXp(null);
        begin.current = now();
      } catch {
        setError("Não foi possível montar a sessão. Tente novamente.");
      }
    });

  // eslint-disable-next-line react-hooks/exhaustive-deps -- carrega a sessão uma vez ao abrir a tela
  useEffect(() => load(), []);
  useEffect(() => {
    shownAt.current = now();
  }, [i]);

  // Celular: a correção aparece abaixo das alternativas; rola até ela para o "Continuar" ficar à vista.
  useEffect(() => {
    if (result) feedback.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [result]);

  const item = items?.[i];
  const finished = items !== null && items.length > 0 && !item;

  // Ao terminar: registra o tempo de estudo e busca o XP real ganho no período.
  useEffect(() => {
    if (!finished || xp !== null) return;
    const minutes = Math.max(1, Math.round((now() - begin.current) / 60000));
    void logSession(minutes, "session", null).then(() => sessionXp(startedAt).then(setXp));
  }, [finished, xp, startedAt]);

  const next = () => {
    setResult(null);
    setChosen(null);
    setRevealed(false);
    setI((x) => x + 1);
  };

  const answer = (value: string) => {
    if (!item || item.type !== "question" || result || pending) return;
    setChosen(value);
    start(async () => {
      const r = await answerQuestion({ questionId: item.question.id, chosen: value, confidence: null, timeMs: now() - shownAt.current });
      setResult(r);
      const c = r.correct ? combo + 1 : 0;
      setCombo(c);
      const tf = item.question.kind === "tf";
      setStats((s) => ({
        ...s,
        right: s.right + (r.correct ? 1 : 0),
        total: s.total + 1,
        best: Math.max(s.best, c),
        tfRight: s.tfRight + (tf && r.correct ? 1 : 0),
        tfWrong: s.tfWrong + (tf && !r.correct ? 1 : 0),
      }));
    });
  };

  // Cebraspe: deixar em branco vale 0 (errar custa 1 ponto). Não registra tentativa.
  const skip = () => {
    if (!item || item.type !== "question" || item.question.kind !== "tf" || result || pending) return;
    setStats((s) => ({ ...s, blank: s.blank + 1 }));
    next();
  };

  const rate = (k: (typeof RATE)[number]["k"]) => {
    if (!item || item.type !== "card" || pending) return;
    start(async () => {
      await reviewCard(item.id, k);
      setStats((s) => ({ ...s, cards: s.cards + 1 }));
      next();
    });
  };

  // Teclado: 1–5 ou A–E respondem, Enter avança, Espaço mostra a resposta do cartão.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyRef.current = (e: KeyboardEvent) => {
      if (!item || (e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      const k = e.key.toLowerCase();
      // Espaço é atalho aqui, não rolagem da página (mas continua acionando botões focados).
      if (k === " " && (e.target as HTMLElement)?.tagName !== "BUTTON") e.preventDefault();
      if (item.type === "rule" && k === "enter") return next();
      if (item.type === "question") {
        if (result && k === "enter") return next();
        const idx = "12345".indexOf(k) >= 0 ? "12345".indexOf(k) : "abcde".indexOf(k);
        if (!result && idx >= 0) {
          if (item.question.kind === "tf") {
            if (idx < 2) answer(idx === 0 ? "C" : "E");
            else if (idx === 2) skip();
          }
          else if (idx < item.question.options.length) answer(String(idx));
        }
      }
      if (item.type === "card") {
        if (!revealed && (k === " " || k === "enter")) {
          e.preventDefault();
          return setRevealed(true);
        }
        if (revealed && "1234".includes(k) && k.length === 1) rate(RATE[Number(k) - 1].k);
      }
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  if (error) return <p className="text-sm text-bad">{error}</p>;
  if (items === null)
    return (
      <div className="mx-auto max-w-2xl space-y-3 pt-10 text-center">
        <div className="mx-auto h-2 w-48 animate-pulse rounded-full bg-surface-2" />
        <p className="text-sm text-muted">Montando sua sessão: assunto da vez, revisões vencidas e erros para refazer…</p>
      </div>
    );
  if (!items.length && errorsOnly)
    return (
      <div className="mx-auto max-w-xl rounded-3xl border bg-surface p-8 text-center">
        <h2 className="text-lg font-semibold">Nenhum erro pendente</h2>
        <p className="mt-2 text-sm text-muted">Você já acertou de novo tudo o que tinha errado. Siga com a sessão normal.</p>
        <LinkButton href="/app/session" className="mt-4">
          Sessão normal
        </LinkButton>
      </div>
    );
  if (!items.length)
    return (
      <div className="mx-auto max-w-xl rounded-3xl border bg-surface p-8 text-center">
        <h2 className="text-lg font-semibold">Nada para a sessão agora</h2>
        <p className="mt-2 text-sm text-muted">Nenhum assunto tem questões ou exercícios disponíveis e não há revisões vencidas. Abra um assunto, pesquise materiais e gere a aula.</p>
        <LinkButton href="/app/projects" className="mt-4">
          Ver assuntos do edital
        </LinkButton>
      </div>
    );

  const pct = Math.round((Math.min(i, items.length) / items.length) * 100);

  if (finished) {
    const acc = stats.total ? Math.round((stats.right / stats.total) * 100) : null;
    return (
      <div className="anim-slide mx-auto max-w-xl space-y-5 rounded-3xl border bg-surface p-8 text-center">
        <h2 className="text-xl font-semibold">Sessão concluída</h2>
        <p className="text-4xl font-bold tabular-nums">
          {acc === null ? `${stats.cards} revisões` : `${acc}%`}
          {acc !== null && <span className="ml-2 text-base font-normal text-muted">de acerto</span>}
        </p>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <div className="rounded-2xl bg-surface-2 p-4">
            <div className="text-lg font-semibold">
              {stats.right}/{stats.total}
            </div>
            <div className="text-muted">acertos</div>
          </div>
          <div className="rounded-2xl bg-surface-2 p-4">
            <div className="text-lg font-semibold">{stats.best}</div>
            <div className="text-muted">maior sequência</div>
          </div>
          <div className="rounded-2xl bg-surface-2 p-4">
            <div className="text-lg font-semibold">{xp === null ? "…" : `+${xp}`}</div>
            <div className="text-muted">XP ganho</div>
          </div>
        </div>
        {stats.tfRight + stats.tfWrong + stats.blank > 0 && (
          <div className="rounded-2xl border border-accent/40 bg-accent/5 p-4 text-sm">
            <div className="font-semibold">
              Nota líquida no Certo/Errado: {stats.tfRight - stats.tfWrong} {stats.tfRight - stats.tfWrong === 1 || stats.tfRight - stats.tfWrong === -1 ? "ponto" : "pontos"}
            </div>
            <div className="text-muted">
              {stats.tfRight} certas − {stats.tfWrong} erradas · {stats.blank} em branco. Na prova Cebraspe uma errada anula uma certa: só marque quando souber.
            </div>
          </div>
        )}
        <p className="text-sm text-muted">Os erros viraram cartões de revisão e o domínio de cada assunto foi atualizado.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={load} disabled={pending}>
            {pending ? "Montando…" : "Mais uma sessão"}
          </Button>
          <LinkButton href="/app" variant="secondary">
            Voltar ao painel
          </LinkButton>
        </div>
        <p className="text-xs text-muted">
          Tamanho:{" "}
          {[5, 10, 20].map((n) => (
            <a key={n} href={`/app/session?tamanho=${n}${subjectId ? `&materia=${subjectId}` : ""}${errorsOnly ? "&modo=erros" : ""}`} className={cx("mx-1 underline", n === size && "font-semibold text-fg")}>
              {n === 5 ? "rápida (5)" : n === 10 ? "normal (10)" : "longa (20)"}
            </a>
          ))}
        </p>
      </div>
    );
  }

  if (!item) return null;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-xs tabular-nums text-muted">
          {i + 1}/{items.length}
        </span>
        {final && i === 0 && <Badge tone="warn">Reta final: revisão, erros e provas anteriores</Badge>}
        {combo >= 2 && (
          <span key={combo} className="anim-pop rounded-full bg-good/15 px-2.5 py-0.5 text-xs font-semibold text-good">
            {combo} seguidas
          </span>
        )}
      </div>

      <div key={i} className="anim-slide relative rounded-3xl border bg-surface p-6 shadow-sm sm:p-8">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="font-medium text-fg">{item.subject}</span>
          {item.topic !== item.subject && <span>› {item.topic}</span>}
          {item.type === "question" && <Badge tone="accent">{item.reason}</Badge>}
          {item.type === "question" && item.question.origin === "real" && <Badge tone="good">Prova oficial</Badge>}
          {item.type === "card" && <Badge tone="warn">Revisão espaçada</Badge>}
          {item.type === "rule" && <Badge tone="good">Regra rápida</Badge>}
        </div>

        {item.type === "rule" && (
          <>
            <h2 className="text-xl font-semibold">{item.title}</h2>
            <p className="mt-3 leading-relaxed">{item.text}</p>
            <div className="mt-6 flex items-center justify-between">
              <Link href={`/app/learn/${item.nodeId}`} className="text-sm text-muted underline">
                Ver aula completa
              </Link>
              <Button onClick={next} autoFocus>
                Entendi, vamos praticar →
              </Button>
            </div>
          </>
        )}

        {item.type === "question" && (
          <>
            <p className="whitespace-pre-line text-lg leading-relaxed">{item.question.stem}</p>
            <div className="mt-5 grid gap-2">
              {(item.question.kind === "tf" ? ["Certo", "Errado"] : item.question.options).map((o, idx) => {
                const value = item.question.kind === "tf" ? (idx === 0 ? "C" : "E") : String(idx);
                const isAnswer = result && value === result.answer;
                const isWrongPick = result && !result.correct && chosen === value;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!!result || pending}
                    onClick={() => answer(value)}
                    className={cx(
                      "flex items-start gap-3 rounded-2xl border bg-surface-2/60 px-4 py-3.5 text-left transition hover:-translate-y-0.5 hover:border-accent disabled:hover:translate-y-0",
                      isAnswer && "anim-glow border-good bg-good/10",
                      isWrongPick && "anim-shake border-bad bg-bad/10",
                      result && !isAnswer && !isWrongPick && "opacity-60",
                      pending && chosen === value && "border-accent",
                    )}
                  >
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-xs font-semibold">{LETTERS[idx]}</span>
                    <span>{o}</span>
                  </button>
                );
              })}
            </div>
            {result && (
              <div ref={feedback} role="status" aria-live="polite" className="anim-flip mt-5 scroll-mb-4 space-y-3">
                {result.correct && <Confetti />}
                <div className={cx("text-lg font-semibold", result.correct ? "text-good" : "text-bad")}>{result.correct ? "Acertou!" : "Não foi dessa vez"}</div>
                <p className="whitespace-pre-line text-sm leading-relaxed text-muted">{result.explanation.split("\nMétodo")[0] /* a regra completa já apareceu no cartão de regra */}</p>
                {!result.correct && <p className="text-xs text-muted">Esta questão virou um cartão de revisão e volta numa próxima sessão.</p>}
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted">
                    <span title={ORIGIN_LABEL[item.question.origin]?.title}>{ORIGIN_LABEL[item.question.origin]?.label}</span>
                    {item.question.source_ref && (
                      <>
                        {" · "}
                        <SourceRef value={item.question.source_ref} />
                      </>
                    )}
                  </span>
                  <Button onClick={next} autoFocus>
                    Continuar →
                  </Button>
                </div>
              </div>
            )}
            {!result && item.question.kind === "tf" && (
              <button type="button" onClick={skip} disabled={pending} className="mt-2 w-full rounded-xl border border-dashed px-4 py-2 text-sm text-muted transition hover:border-accent">
                Deixar em branco<span className="pointer-coarse:hidden"> (tecla 3)</span>
                {cebraspe && " · vale 0, errar custa 1 ponto"}
              </button>
            )}
            {!result && <p className="mt-4 text-xs text-muted pointer-coarse:hidden">Dica: use as teclas 1–5 (ou A–E) para responder e Enter para continuar.</p>}
          </>
        )}

        {item.type === "card" && (
          <>
            <p className="whitespace-pre-line text-lg leading-relaxed">{item.front}</p>
            {!revealed ? (
              <Button className="mt-6" onClick={() => setRevealed(true)} autoFocus>
                Mostrar resposta<span className="pointer-coarse:hidden"> (Espaço)</span>
              </Button>
            ) : (
              <div className="anim-flip mt-5 space-y-4">
                <p className="whitespace-pre-line rounded-xl bg-surface-2 p-4 text-sm leading-relaxed">{item.back}</p>
                <div className="grid grid-cols-4 gap-2">
                  {RATE.map((r, idx) => (
                    <Button key={r.k} variant={r.k === "again" ? "secondary" : r.k === "good" ? "primary" : "secondary"} onClick={() => rate(r.k)} disabled={pending}>
                      {idx + 1}. {r.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
