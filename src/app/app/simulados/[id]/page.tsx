import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import type { RunnerQuestion } from "@/components/question-runner";
import { Badge, Card, LinkButton, Notice, ORIGIN_LABEL, PageHeader, Progress, Stat, SourceRef } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { Taker } from "./taker";

export const metadata = { title: "Simulado" };

type Results = {
  net?: { right: number; wrong: number; blank: number } | null;
  total: number;
  correct: number;
  score: number;
  bySubject: { name: string; total: number; correct: number }[];
  byTopic: { name: string; total: number; correct: number }[];
  avgTimeSec: number;
  previousScore: number | null;
  recommendations: string[];
  probability: { p: number; mean: number; sd: number; n: number } | null;
  target: number;
};

const pct = (c: number, t: number) => Math.round((c / Math.max(1, t)) * 100);

export default async function SimuladoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = await requireUser();
  const sim = await one<{ id: string; title: string; time_limit_min: number; question_ids: string[]; started_ms: number; finished_at: Date | null; results: Results | null }>(
    `SELECT id, title, time_limit_min, question_ids, (extract(epoch from started_at)*1000)::float8 started_ms, finished_at, results FROM simulados WHERE id=$1 AND user_id=$2`,
    [id, user.id],
  );
  if (!sim) notFound();

  if (!sim.finished_at) {
    const qs = await q<RunnerQuestion>(
      `SELECT id, kind, stem, options, origin, difficulty, source_ref, banca, year, CASE WHEN kind='open' THEN answer END answer FROM questions WHERE id = ANY($1) AND user_id=$2`,
      [sim.question_ids, user.id],
    );
    const order = new Map(sim.question_ids.map((x, i) => [x, i]));
    qs.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <PageHeader title={sim.title} subtitle="Sem correção durante a prova. Você vê o gabarito comentado ao entregar." />
        <Taker simId={sim.id} questions={qs} deadline={sim.started_ms + sim.time_limit_min * 60_000} startedAt={sim.started_ms} />
      </div>
    );
  }

  if (!sim.results)
    return (
      <Card className="flex items-center gap-3">
        <AutoRefresh />
        <div className="text-sm text-muted">Corrigindo o simulado…</div>
      </Card>
    );
  const r = sim.results;
  const review = await q<{ id: string; stem: string; kind: string; options: string[]; answer: string; explanation: string; origin: string; source_ref: string | null; chosen: string; correct: boolean | null; title: string }>(
    // Parte das questões do simulado (não das tentativas): itens deixados em branco no Cebraspe também aparecem no gabarito.
    `SELECT qu.id, qu.stem, qu.kind, qu.options, qu.answer, qu.explanation, qu.origin, qu.source_ref, coalesce(a.chosen,'-') chosen, a.correct, n.title
     FROM questions qu JOIN syllabus_nodes n ON n.id=qu.node_id
     LEFT JOIN question_attempts a ON a.question_id=qu.id AND a.simulado_id=$1
     WHERE qu.id = ANY($3::uuid[]) AND qu.user_id=$2 ORDER BY array_position($3::uuid[], qu.id)`,
    [sim.id, user.id, sim.question_ids],
  );
  const show = (kind: string, options: string[], v: string) => (v === "-" ? "Em branco" : kind === "mcq" ? `${"ABCDE"[Number(v)]}) ${options[Number(v)] ?? ""}` : kind === "tf" ? (v === "C" ? "Certo" : "Errado") : v === "C" ? "Acertou (autoavaliação)" : "Errou (autoavaliação)");
  const delta = r.previousScore != null ? Math.round((r.score - r.previousScore) * 10) / 10 : null;

  return (
    <div className="mx-auto max-w-4xl space-y-5 animate-in">
      <PageHeader title={sim.title} subtitle="Resultado" actions={<LinkButton href="/app/simulados" variant="secondary">Voltar</LinkButton>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label={r.net ? "Nota líquida (Cebraspe)" : "Nota"}
          value={`${r.score}%`}
          hint={r.net ? `${r.net.right} certas − ${r.net.wrong} erradas · ${r.net.blank} em branco` : `${r.correct} de ${r.total}`}
        />
        <Stat label="Meta" value={`${r.target}%`} hint={r.score >= r.target ? "Atingida" : `Faltam ${Math.round((r.target - r.score) * 10) / 10} pontos`} />
        <Stat label="Comparação" value={delta == null ? "—" : `${delta > 0 ? "+" : ""}${delta}`} hint={delta == null ? "Primeiro simulado" : "pontos vs. anterior"} />
        <Stat label="Tempo médio" value={`${r.avgTimeSec}s`} hint="por questão" />
      </div>

      <Card>
        <h2 className="mb-2 font-medium">Probabilidade estimada de atingir a meta</h2>
        {r.probability ? (
          <>
            <div className="text-2xl font-semibold">{Math.round(r.probability.p * 100)}%</div>
            <p className="mt-2 text-sm text-muted">
              Estimativa estatística simples: média de {r.probability.mean.toFixed(1)}% e desvio de {r.probability.sd.toFixed(1)} pontos nos seus últimos {r.probability.n} simulados, supondo distribuição normal.
              Não é uma previsão da sua aprovação: não considera concorrência, nota de corte real, questões da banca nem mudanças no seu estudo, e simulados com questões geradas podem ter dificuldade diferente da prova.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">São necessários pelo menos 3 simulados concluídos para uma estimativa minimamente honesta.</p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-medium">Por disciplina</h2>
          <ul className="space-y-3">
            {r.bySubject.map((s) => (
              <li key={s.name}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{s.name}</span>
                  <span className="text-muted">
                    {s.correct}/{s.total} · {pct(s.correct, s.total)}%
                  </span>
                </div>
                <Progress value={s.correct / Math.max(1, s.total)} />
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="mb-3 font-medium">Por assunto (pontos fracos primeiro)</h2>
          <ul className="space-y-1.5 text-sm">
            {r.byTopic.map((t) => (
              <li key={t.name} className="flex justify-between gap-3">
                <span>{t.name}</span>
                <Badge tone={t.correct / t.total >= 0.7 ? "good" : t.correct / t.total >= 0.5 ? "warn" : "bad"}>
                  {t.correct}/{t.total}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {r.recommendations.length > 0 && (
        <Notice tone="warn">
          <div className="font-medium">Recomendações</div>
          <ul className="mt-1 list-disc pl-5">
            {r.recommendations.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className="mt-2">Seu plano foi recalculado com este resultado. As questões erradas viraram flashcards.</p>
        </Notice>
      )}

      <Card>
        <h2 className="mb-3 font-medium">Gabarito comentado</h2>
        <ol className="space-y-4">
          {review.map((x, i) => (
            <li key={x.id} className="border-b pb-4 last:border-0">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>Questão {i + 1}</span>
                <Badge tone={x.correct == null ? "neutral" : x.correct ? "good" : "bad"}>{x.correct == null ? "Em branco" : x.correct ? "Acertou" : "Errou"}</Badge>
                <Badge tone={ORIGIN_LABEL[x.origin].tone}>{ORIGIN_LABEL[x.origin].label}</Badge>
                <span>{x.title}</span>
              </div>
              <p className="whitespace-pre-line text-sm">{x.stem}</p>
              <p className="mt-2 text-sm">
                <span className="text-muted">Sua resposta:</span> {show(x.kind, x.options, x.chosen)}
              </p>
              {x.kind !== "open" && (
                <p className="text-sm">
                  <span className="text-muted">Gabarito:</span> {show(x.kind, x.options, x.answer)}
                </p>
              )}
              <p className="mt-1 whitespace-pre-line text-sm text-muted">{x.explanation}</p>
              {x.source_ref && (
                <p className="mt-1 text-xs text-muted">
                  Fonte: <SourceRef value={x.source_ref} />
                </p>
              )}
            </li>
          ))}
        </ol>
      </Card>
      <Link href="/app/questions?status=wrong&mode=practice" className="text-sm text-accent-2 hover:underline">
        Refazer as questões que errei →
      </Link>
    </div>
  );
}
