import { Badge, Card } from "./ui";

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

export function MaterialList({ items }: { items: MaterialRow[] }) {
  if (!items.length) return <Card className="text-sm text-muted">Nenhum material encontrado ainda.</Card>;
  return (
    <div className="space-y-2">
      {items.map((m) => (
        <Card key={m.id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <a href={m.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-accent">
              {m.title}
            </a>
            <Badge tone={MATCH[m.match_level].tone} title={m.match_reason}>
              {MATCH[m.match_level].label}
            </Badge>
          </div>
          {m.snippet && <p className="mt-1 line-clamp-2 text-sm text-muted">{m.snippet}</p>}
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
            <span>{m.kind}</span>
            <span>Fonte: {m.source_name}</span>
            {m.node_title && <span>Assunto: {m.node_title}</span>}
            <span>Confiabilidade: {m.reliability}</span>
            {m.license && <span>Licença: {m.license}</span>}
            <span>Verificado em {new Date(m.verified_at).toLocaleDateString("pt-BR")}</span>
          </div>
          {m.match_level === "complementary" && <p className="mt-1 text-xs text-muted">Conteúdo complementar: não faz parte do plano principal. {m.match_reason}</p>}
          {m.kind.startsWith("Legislação") && (
            <>
              <p className="mt-1 text-xs text-muted">{m.match_reason}</p>
              {m.body && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-accent">Ler a lei seca aqui</summary>
                  <div className="mt-2 max-h-[32rem] overflow-y-auto whitespace-pre-line rounded-lg bg-surface-2 p-3 leading-relaxed">{m.body}</div>
                </details>
              )}
            </>
          )}
        </Card>
      ))}
    </div>
  );
}
