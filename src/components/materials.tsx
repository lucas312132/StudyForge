import { BookOpen, ExternalLink, Globe, GraduationCap, Scale } from "lucide-react";
import { Badge, Card, cx } from "./ui";

export type MaterialRow = {
  id: string;
  title: string;
  kind: string;
  source_name: string;
  url: string;
  snippet: string;
  body: string | null;
  license: string | null;
  match_level: "exact" | "partial" | "complementary" | "unrelated";
  match_score: number;
  match_reason: string;
  reliability: string;
  verified_at: Date;
  node_title?: string;
};

export const MATCH: Record<string, { label: string; tone: "good" | "accent" | "neutral" | "bad" }> = {
  exact: { label: "Correspondência exata", tone: "good" },
  partial: { label: "Correspondência parcial", tone: "accent" },
  complementary: { label: "Complementar", tone: "neutral" },
  unrelated: { label: "Não relacionado", tone: "bad" },
};

/** Ícone e cor pelo tipo de material (legislação, verbete/curso, artigo, página). */
function kindIcon(kind: string) {
  if (kind.startsWith("Legisla")) return { icon: Scale, c: "bg-warn/12 text-warn" };
  if (/artigo|acad/i.test(kind)) return { icon: GraduationCap, c: "bg-blue/12 text-blue" };
  if (/web|página|site/i.test(kind)) return { icon: Globe, c: "bg-good/12 text-good" };
  return { icon: BookOpen, c: "bg-accent/15 text-accent-2" };
}

export function MaterialList({ items }: { items: MaterialRow[] }) {
  if (!items.length) return <Card className="text-sm text-muted">Nenhum material encontrado ainda.</Card>;
  return (
    <div className="space-y-2">
      {items.map((m) => {
        const k = kindIcon(m.kind);
        return (
          <article key={m.id} className="flex gap-4 rounded-2xl border bg-surface p-4 transition hover:border-accent/40">
            <span className={cx("flex size-10 shrink-0 items-center justify-center rounded-xl", k.c)} aria-hidden>
              <k.icon className="size-[18px]" strokeWidth={1.8} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <a href={m.url} target="_blank" rel="noopener noreferrer" className="group inline-flex items-start gap-1.5 font-medium hover:text-accent-2">
                  {m.title}
                  <ExternalLink className="mt-1 size-3.5 shrink-0 text-muted group-hover:text-accent-2" aria-hidden />
                </a>
                <Badge tone={MATCH[m.match_level].tone} title={m.match_reason}>
                  {MATCH[m.match_level].label}
                </Badge>
              </div>
              {m.snippet && <p className="mt-1 line-clamp-2 text-sm text-muted">{m.snippet}</p>}
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] text-muted">
                {[m.kind, `Fonte: ${m.source_name}`, m.node_title && `Assunto: ${m.node_title}`, `Confiabilidade: ${m.reliability}`, m.license && `Licença: ${m.license}`, `Verificado em ${new Date(m.verified_at).toLocaleDateString("pt-BR")}`]
                  .filter(Boolean)
                  .map((t) => (
                    <span key={t as string} className="rounded-full bg-surface-2 px-2 py-0.5">
                      {t}
                    </span>
                  ))}
              </div>
              {m.match_level === "complementary" && <p className="mt-2 text-xs text-muted">Conteúdo complementar: não faz parte do plano principal. {m.match_reason}</p>}
              {m.kind.startsWith("Legislação") && (
                <>
                  <p className="mt-2 text-xs text-muted">{m.match_reason}</p>
                  {m.body && (
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer text-accent-2">Ler a lei seca aqui</summary>
                      <div className="mt-2 max-h-[32rem] overflow-y-auto rounded-2xl bg-surface-2 p-4 leading-relaxed whitespace-pre-line">{m.body}</div>
                    </details>
                  )}
                </>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
