import type { CSSProperties } from "react";
import { cx } from "./ui";

// Trecho literal do conteúdo programático de um edital (Língua Portuguesa, p. 28).
const TOPICS = [
  "Ortografia e acentuação.",
  "Emprego do sinal indicativo de crase.",
  "Compreensão e interpretação de textos de gêneros variados.",
  "Pontuação.",
  "Concordância nominal e concordância verbal.",
  "Regência nominal e regência verbal.",
];

/** O que o produto faz, mostrado: cada assunto é marcado no texto corrido e vira uma linha do edital verticalizado. */
export function VerticalizeDemo({ className, inset }: { className?: string; inset?: boolean }) {
  const i = (n: number) => ({ "--i": n }) as CSSProperties;
  const panel = cx("p-5", inset ? "rounded-2xl bg-surface-2" : "rounded-[20px] border bg-surface");
  return (
    <section className={className} aria-label="Exemplo de edital verticalizado">
      <div className="grid gap-3 text-left md:grid-cols-[1fr_1fr]">
        <div className={panel}>
          <div className="mb-3 text-xs font-medium text-muted">PDF do edital</div>
          <p className="text-[11px] font-medium tracking-wide text-muted uppercase">Anexo II · Conteúdo programático</p>
          <p className="mt-2 text-sm leading-7">
            <span className="font-semibold">LÍNGUA PORTUGUESA:</span>{" "}
            {TOPICS.map((t, n) => (
              <span key={t}>
                <span className="vt-mark px-0.5" style={i(n)}>
                  {t}
                </span>{" "}
              </span>
            ))}
            <span className="text-muted">Vozes do verbo. Correlação de tempos e modos verbais. Coordenação e subordinação…</span>
          </p>
        </div>
        <div className={panel}>
          <div className="mb-3 text-xs font-medium text-muted">Edital verticalizado</div>
          <div className="flex items-baseline justify-between gap-3 border-b pb-2">
            <span className="font-medium">Língua Portuguesa</span>
            <span className="vt-count text-xs text-muted tabular-nums" style={{ "--n": TOPICS.length } as CSSProperties}>
              {TOPICS.length} assuntos
            </span>
          </div>
          <ul className="mt-1">
            {TOPICS.map((t, n) => (
              <li key={t} className="vt-row flex items-center gap-3 border-b border-border/60 py-2 text-sm last:border-0" style={i(n)}>
                <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-[4px] border-[1.5px] border-muted/50" />
                <span className="min-w-0 flex-1">{t.replace(/\.$/, "")}</span>
                <span className="shrink-0 text-xs text-muted tabular-nums">p. 28</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
