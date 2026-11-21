import Link from "next/link";
import type { ComponentProps, CSSProperties, ReactNode } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const btn = {
  primary: "bg-accent text-accent-fg hover:bg-accent/90 shadow-[0_6px_18px_-8px] shadow-accent/60",
  secondary: "bg-surface-2 text-fg hover:bg-border/50 border",
  outline: "border border-accent/70 text-accent-2 hover:bg-accent/10",
  ghost: "text-muted hover:text-fg hover:bg-surface-2",
  danger: "text-bad hover:bg-bad/10 border border-bad/30",
};
const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-full px-4 h-10 text-sm font-medium transition duration-150 active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: keyof typeof btn }) {
  return <button className={cx(btnBase, btn[variant], className)} {...p} />;
}

export function LinkButton({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: keyof typeof btn }) {
  return <Link className={cx(btnBase, btn[variant], className)} {...p} />;
}

/** Card padrão das páginas (raio 20). */
export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cx("rounded-[20px] border bg-surface p-5", className)} {...p} />;
}

/** Card grande do painel (raio 24) com título e ação opcional no canto. */
export function DashboardCard({ title, action, className, children }: { title?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cx("flex flex-col rounded-3xl border bg-surface p-6", className)}>
      {(title || action) && (
        <div className="mb-5 flex items-center justify-between gap-3">
          {title && <h2 className="text-lg font-medium tracking-tight">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Área interna de um card (fundo mais escuro, raio 16). */
export function Inset({ className, ...p }: ComponentProps<"div">) {
  return <div className={cx("rounded-2xl bg-surface-2 p-4", className)} {...p} />;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const tones = {
  neutral: "bg-surface-2 text-muted border border-border/60",
  accent: "bg-accent/15 text-accent-2",
  good: "bg-good/12 text-good",
  blue: "bg-blue/12 text-blue",
  warn: "bg-warn/12 text-warn",
  bad: "bg-bad/12 text-bad",
};
export type Tone = keyof typeof tones;
export function Badge({ tone = "neutral", children, title, className }: { tone?: Tone; children: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone], className)}>
      {children}
    </span>
  );
}

export function Progress({ value, className, tone = "accent" }: { value: number; className?: string; tone?: "accent" | "good" | "blue" | "warn" }) {
  const v = Math.max(0, Math.min(1, value));
  const fill = { accent: "bg-accent", good: "bg-good", blue: "bg-blue", warn: "bg-warn" }[tone];
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-border/50", className)} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx("progress-fill h-full rounded-full", fill)} style={{ "--v": v } as CSSProperties} />
    </div>
  );
}

/** Indicador circular. `value` null = sem dados (mostra "—", sem inventar número). */
export function ProgressRing({ value, label, tone = "accent", size = 112 }: { value: number | null; label: string; tone?: "accent" | "good" | "warn" | "blue"; size?: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = value == null ? 0 : Math.max(0, Math.min(1, value));
  const color = { accent: "var(--accent-2)", good: "var(--good)", warn: "var(--warn)", blue: "var(--blue)" }[tone];
  return (
    <figure className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r={r} fill="none" strokeWidth="11" style={{ stroke: `color-mix(in oklab, ${color} 16%, transparent)` }} />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            strokeWidth="11"
            strokeLinecap="round"
            className="ring-fill"
            style={{ stroke: color, strokeDasharray: c, "--off": c * (1 - v), "--c": c } as CSSProperties}
            opacity={value == null || v === 0 ? 0 : 1}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-xl font-semibold tabular-nums">{value == null ? "—" : `${Math.round(v * 100)}%`}</span>
      </div>
      <figcaption className="text-center text-xs text-muted">{label}</figcaption>
    </figure>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </Card>
  );
}

export const inputBase = "h-10 rounded-xl border bg-surface-2 px-3.5 text-sm placeholder:text-muted/80 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/30";
export const inputCls = `${inputBase} w-full`;

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

/** Estado vazio: diz o que falta e como gerar o dado, nunca números de enfeite. */
export function Empty({ title, children, action, icon, className }: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <Card className={cx("flex flex-col items-center px-6 py-12 text-center", className)}>
      {icon && <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent/15 text-accent-2">{icon}</div>}
      <div className="font-medium">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </Card>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: "neutral" | "warn" | "bad" | "good"; children: ReactNode }) {
  const c = { neutral: "border-border bg-surface-2", warn: "border-warn/30 bg-warn/8", bad: "border-bad/30 bg-bad/8", good: "border-good/30 bg-good/8" }[tone];
  return <div className={cx("rounded-xl border px-3.5 py-2.5 text-sm", c)}>{children}</div>;
}

/** Fundos/cores que se alternam em ícones de lista (disciplinas etc.). */
export const TINTS = ["bg-accent/15 text-accent-2", "bg-good/12 text-good", "bg-blue/12 text-blue", "bg-warn/12 text-warn"];

/** Situação de cada envio de edital. */
export const EDITAL_STATUS: Record<string, { label: string; tone: Tone }> = {
  uploaded: { label: "Na fila", tone: "blue" },
  processing: { label: "Analisando", tone: "blue" },
  choose_role: { label: "Escolha o cargo", tone: "warn" },
  review: { label: "Aguardando revisão", tone: "warn" },
  confirmed: { label: "Edital confirmado", tone: "good" },
  error: { label: "Erro na análise", tone: "bad" },
  superseded: { label: "Substituído", tone: "neutral" },
};

export const STATUS_TONE: Record<string, keyof typeof tones> = {
  not_started: "neutral",
  learning: "accent",
  reviewing: "accent",
  developing: "warn",
  mastered: "good",
  reinforce: "bad",
};

export const ORIGIN_LABEL: Record<string, { label: string; tone: keyof typeof tones; title: string }> = {
  real: { label: "Prova oficial", tone: "good", title: "Questão de prova real com fonte verificável" },
  adapted: { label: "Adaptada", tone: "warn", title: "Adaptada de questão real (fonte indicada)" },
  ai: { label: "Original · IA", tone: "accent", title: "Questão original gerada por IA — não é de prova oficial" },
  auto: { label: "Original · gerada automaticamente", tone: "neutral", title: "Gerada pela plataforma (lacuna de um trecho da fonte citada ou exercício com valores sorteados) — não é de prova oficial" },
  user: { label: "Criada por você", tone: "neutral", title: "Questão cadastrada pelo usuário" },
};

/** Fonte de uma questão: texto (prova, ano, item) e, se houver, o link — só http(s) vira link clicável. */
export function SourceRef({ value }: { value: string }) {
  const url = value.match(/https?:\/\/\S+/)?.[0];
  const text = url ? value.replace(url, "").replace(/\s*—\s*$/, "").trim() : value;
  return (
    <>
      {text}
      {url && (
        <>
          {text && " · "}
          <a href={url} target="_blank" rel="noopener noreferrer" className="underline [overflow-wrap:anywhere]">
            {text ? "link" : url}
          </a>
        </>
      )}
    </>
  );
}
