import Link from "next/link";
import type { ComponentProps, CSSProperties, ReactNode } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const btn = {
  primary: "bg-accent text-accent-fg hover:opacity-90",
  secondary: "bg-surface-2 text-fg hover:bg-border/60 border",
  ghost: "text-muted hover:text-fg hover:bg-surface-2",
  danger: "text-bad hover:bg-bad/10 border border-bad/30",
};
const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-lg px-3.5 h-9 text-sm font-medium transition duration-150 active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: keyof typeof btn }) {
  return <button className={cx(btnBase, btn[variant], className)} {...p} />;
}

export function LinkButton({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: keyof typeof btn }) {
  return <Link className={cx(btnBase, btn[variant], className)} {...p} />;
}

export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cx("rounded-xl border bg-surface p-5", className)} {...p} />;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const tones = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent-soft text-accent",
  good: "bg-good/10 text-good",
  warn: "bg-warn/10 text-warn",
  bad: "bg-bad/10 text-bad",
};
export function Badge({ tone = "neutral", children, title }: { tone?: keyof typeof tones; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap", tones[tone])}>
      {children}
    </span>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-surface-2", className)} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="progress-fill h-full rounded-full bg-accent" style={{ "--v": v } as CSSProperties} />
    </div>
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

export const inputBase = "h-9 rounded-lg border bg-surface px-3 text-sm focus:border-accent";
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

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center py-12 text-center">
      <div className="font-medium">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </Card>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: "neutral" | "warn" | "bad" | "good"; children: ReactNode }) {
  const c = { neutral: "border-border bg-surface-2", warn: "border-warn/30 bg-warn/5", bad: "border-bad/30 bg-bad/5", good: "border-good/30 bg-good/5" }[tone];
  return <div className={cx("rounded-lg border px-3 py-2 text-sm", c)}>{children}</div>;
}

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
