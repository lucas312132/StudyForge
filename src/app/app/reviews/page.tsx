import { Repeat } from "lucide-react";
import { DashboardCard, Empty, Inset, LinkButton, PageHeader, ProgressRing } from "@/components/ui";
import { one, q } from "@/lib/db";
import { requireProject } from "@/lib/project";
import { ReviewRunner, type Card } from "./runner";

export const metadata = { title: "Revisões" };

export default async function ReviewsPage() {
  const { user, project } = await requireProject();
  const [cards, stats] = await Promise.all([
    q<Card>(
      `SELECT f.id, f.front, f.back, f.origin, n.title, coalesce(p.title, n.title) subject FROM flashcards f
       JOIN syllabus_nodes n ON n.id=f.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
       WHERE f.user_id=$1 AND f.project_id=$2 AND f.due <= now() AND n.removed_in_version_id IS NULL
       ORDER BY f.origin='error' DESC, f.due LIMIT 60`,
      [user.id, project.id],
    ),
    one<{ due: number; total: number; tomorrow: number; done_today: number }>(
      `SELECT count(*) FILTER (WHERE due <= now())::int due, count(*)::int total,
         count(*) FILTER (WHERE due > now() AND due <= now() + interval '1 day')::int tomorrow,
         (SELECT count(*)::int FROM flashcard_reviews r WHERE r.user_id=$1 AND r.reviewed_at::date = CURRENT_DATE) done_today
       FROM flashcards WHERE user_id=$1 AND project_id=$2`,
      [user.id, project.id],
    ),
  ]);

  const due = stats?.due ?? 0;
  const doneToday = stats?.done_today ?? 0;
  return (
    <>
      <PageHeader title="Revisões espaçadas" subtitle="Tente lembrar a resposta antes de virar o cartão. O algoritmo FSRS agenda a próxima revisão para pouco antes de você esquecer." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {cards.length ? (
            <ReviewRunner cards={cards} />
          ) : (
            <Empty title="Nenhuma revisão pendente" icon={<Repeat className="size-5" />} action={<LinkButton href="/app">Voltar ao painel</LinkButton>}>
              Cartões nascem das aulas, das questões que você erra e dos que você cria. Eles voltam aqui no momento certo.
            </Empty>
          )}
        </div>
        <aside className="space-y-4">
          <DashboardCard title="Hoje">
            <div className="flex justify-center">
              <ProgressRing value={due + doneToday ? doneToday / (due + doneToday) : null} label={due + doneToday ? `${doneToday} de ${due + doneToday} revisados` : "Nada para revisar hoje"} tone="warn" />
            </div>
            <div className="mt-5 grid grid-cols-3 gap-2 text-center">
              {[
                { l: "Para hoje", v: due },
                { l: "Feitas", v: doneToday },
                { l: "Próx. 24 h", v: stats?.tomorrow ?? 0 },
              ].map((x) => (
                <Inset key={x.l} className="p-3">
                  <div className="text-lg font-semibold tabular-nums">{x.v}</div>
                  <div className="text-[11px] text-muted">{x.l}</div>
                </Inset>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">{stats?.total ?? 0} cartões no total neste projeto.</p>
          </DashboardCard>
          <Inset className="rounded-3xl p-5 text-xs leading-5 text-muted">
            <div className="mb-1 text-sm font-medium text-fg">Como avaliar</div>
            <b className="text-bad">Errei</b> traz o cartão de volta hoje. <b className="text-warn">Difícil</b> e <b className="text-fg">Bom</b> encurtam ou mantêm o intervalo. <b className="text-good">Fácil</b> espaça mais. Seja honesto: o agendamento depende disso.
          </Inset>
        </aside>
      </div>
    </>
  );
}
