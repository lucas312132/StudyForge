import { Empty, LinkButton, PageHeader, Stat } from "@/components/ui";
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

  return (
    <div className="mx-auto max-w-2xl space-y-5 animate-in">
      <PageHeader
        title="Revisões espaçadas"
        subtitle="Tente lembrar a resposta antes de virar o cartão. O algoritmo FSRS agenda a próxima revisão para pouco antes de você esquecer."
      />
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Para hoje" value={stats?.due ?? 0} />
        <Stat label="Feitas hoje" value={stats?.done_today ?? 0} />
        <Stat label="Nas próximas 24 h" value={stats?.tomorrow ?? 0} hint={`${stats?.total ?? 0} cartões no total`} />
      </div>
      {cards.length ? (
        <ReviewRunner cards={cards} />
      ) : (
        <Empty title="Nenhuma revisão pendente" action={<LinkButton href="/app">Voltar ao painel</LinkButton>}>
          Cartões nascem das aulas, das questões que você erra e dos que você cria. Eles voltam aqui no momento certo.
        </Empty>
      )}
    </div>
  );
}
