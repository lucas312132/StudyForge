import Link from "next/link";
import { approvalReport } from "@/lib/learning/approval";
import { redirect } from "next/navigation";
import { LineSeries } from "@/components/charts";
import { Heatmap } from "@/components/heatmap";
import { Badge, Card, Empty, LinkButton, Progress, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { activityByDay, calibration, overview, weeklyAccuracy } from "@/lib/learning/analytics";
import { levelFor, streak } from "@/lib/learning/gamification";
import { nextActivity } from "@/lib/learning/recommend";
import { getActiveProject } from "@/lib/project";
import { daysBetween, todayISO } from "@/lib/text";

export const metadata = { title: "Painel" };

const greeting = () => {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ min?: string }> }) {
  const user = await requireUser();
  const settings = await one<{ onboarded: boolean; weekly_goal_minutes: number }>(`SELECT onboarded, weekly_goal_minutes FROM user_settings WHERE user_id=$1`, [user.id]);
  if (!settings?.onboarded) redirect("/app/onboarding");
  const project = await getActiveProject(user.id);
  const first = user.name.split(" ")[0];

  if (!project)
    return (
      <>
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">{`${greeting()}, ${first}`}</h1>
        <Empty title="Crie seu primeiro projeto de estudos" action={<LinkButton href="/app/projects">Criar projeto</LinkButton>}>
          Um projeto representa uma prova. Depois de criá-lo, envie o edital: ele será a base de todo o plano.
        </Empty>
      </>
    );

  const hasNodes = await one(`SELECT 1 FROM syllabus_nodes WHERE project_id=$1 AND removed_in_version_id IS NULL LIMIT 1`, [project.id]);
  if (!hasNodes)
    return (
      <>
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">{`${greeting()}, ${first}`}</h1>
        <Empty title="Envie o edital para começar" action={<LinkButton href={`/app/projects/${project.id}/import`}>Importar edital</LinkButton>}>
          O StudyForge extrai disciplinas, assuntos e pesos do edital. Você revisa e confirma, e o plano é montado a partir disso.
        </Empty>
      </>
    );

  const { min } = await searchParams;
  const available = min ? Math.max(10, Math.min(480, Number(min) || 0)) : undefined;
  const [rec, ov, weeks, days, s, xp, cal, missed, ach, ax] = await Promise.all([
    nextActivity(user.id, project.id, available),
    overview(user.id, project.id),
    weeklyAccuracy(user.id, project.id),
    activityByDay(user.id),
    streak(user.id),
    one<{ xp: number }>(`SELECT coalesce(sum(amount),0)::int xp FROM xp_events WHERE user_id=$1`, [user.id]),
    calibration(user.id, project.id),
    one<{ n: number }>(`SELECT count(*)::int n FROM plan_items WHERE user_id=$1 AND project_id=$2 AND status='missed' AND day > CURRENT_DATE - 7`, [user.id, project.id]),
    q<{ code: string }>(`SELECT code FROM achievements WHERE user_id=$1`, [user.id]),
    approvalReport(user.id, project.id),
  ]);
  const lvl = levelFor(xp?.xp ?? 0);
  const toExam = project.exam_date ? daysBetween(todayISO(), project.exam_date) : null;
  const weak = ov.units.filter((u) => u.status === "reinforce").slice(0, 3);
  const attention = [
    toExam != null && toExam >= 0 && toExam <= 30 && `Faltam ${toExam} dias para a prova: o plano está priorizando disciplinas de maior peso e seus pontos fracos.`,
    ov.dueReviews > 0 && `${ov.dueReviews} revisões vencidas. Revisar no prazo é o que mantém a memória de longo prazo.`,
    ...weak.map((u) => `"${u.title}" precisa de reforço${u.accuracy != null ? ` (${Math.round(u.accuracy * 100)}% de acerto)` : ""}.`),
    cal.overconfident && "Você tem errado questões que marcou como \"tenho certeza\". Desacelere e confira os conceitos-chave.",
    (missed?.n ?? 0) > 0 && `${missed!.n} atividades não feitas nos últimos 7 dias foram redistribuídas no plano.`,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-6 animate-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{`${greeting()}, ${first}`}</h1>
          <p className="mt-1 text-sm text-muted">
            {project.name}
            {toExam != null && toExam >= 0 && ` · ${toExam} dias para a prova`}
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span title="Dias seguidos com estudo real">{s} dias seguidos</span>
          <Badge tone="accent">Nível {lvl.level}</Badge>
        </div>
      </div>

      <Link
        href="/app/session"
        className="group relative block overflow-hidden rounded-2xl bg-accent p-6 text-accent-fg shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg"
      >
        <div className="text-xs font-medium uppercase tracking-wide opacity-80">Sessão de estudo · ~10 min</div>
        <div className="mt-1 text-2xl font-semibold">Começar agora</div>
        <p className="mt-1 max-w-xl text-sm opacity-90">
          Regra rápida, questões do assunto da vez{ov.dueReviews > 0 ? `, ${ov.dueReviews} revisões vencidas` : ""} e os erros para refazer — num fluxo só, com correção na hora.
        </p>
        <span className="absolute right-6 top-1/2 -translate-y-1/2 text-4xl transition group-hover:translate-x-1" aria-hidden>
          →
        </span>
      </Link>

      <Link href="/app/aprovacao" className="block rounded-2xl border bg-surface p-5 transition hover:border-accent">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-muted">Raio-X da aprovação</div>
            <div className="mt-1 text-lg font-semibold">
              {ax.projected == null
                ? "Responda questões para ver sua nota projetada"
                : `Nota projetada ${Math.round(ax.projected * 100)}%${ax.cut != null ? ` · corte ${Math.round(ax.cut * 100)}%` : ""}`}
            </div>
            <p className="mt-1 text-sm text-muted">
              {ax.rows[0]?.gain ? `Mais pontos por hora agora: ${ax.rows[0].title}.` : "Veja por disciplina onde estão os pontos mais baratos."}
            </p>
          </div>
          {ax.projected != null && ax.cut != null && (
            <Badge tone={ax.projected >= ax.cut ? "good" : "bad"}>{ax.projected >= ax.cut ? "Acima do corte" : "Abaixo do corte"}</Badge>
          )}
        </div>
      </Link>

      <Card className="border-accent/40 bg-accent-soft/40">
        <div className="text-xs font-medium uppercase tracking-wide text-accent">O que preciso estudar agora?</div>
        {rec ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-lg font-semibold">{rec.title}</div>
              <div className="mt-1 text-sm text-muted">
                {rec.reason} · ~{rec.minutes} min
              </div>
            </div>
            <LinkButton href={rec.href} className="h-11 px-6 text-base">
              Continuar estudando
            </LinkButton>
          </div>
        ) : (
          <div className="mt-2 text-sm text-muted">Tudo em dia. Bom trabalho!</div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted">
          Tenho pouco tempo:
          {[15, 30, 60].map((m) => (
            <Link key={m} href={`/app?min=${m}`} className={`rounded-md border px-2 py-0.5 hover:text-fg ${available === m ? "border-accent text-fg" : ""}`}>
              {m} min
            </Link>
          ))}
          {available && (
            <Link href="/app" className="hover:text-fg">
              limpar
            </Link>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Estudado hoje" value={`${ov.todayMin} min`} />
        <Stat label="Nesta semana" value={`${ov.weekMin} min`} hint={<Progress value={ov.weekMin / settings.weekly_goal_minutes} className="mt-2" />} />
        <Stat label="Questões resolvidas" value={ov.questions} hint={ov.accuracy != null ? `${Math.round(ov.accuracy * 100)}% de acerto` : "—"} />
        <Stat label="Revisões pendentes" value={ov.dueReviews} hint={<Link href="/app/reviews" className="text-accent">Revisar</Link>} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">Progresso por disciplina</h2>
            <span className="text-sm text-muted">Geral {Math.round(ov.overall * 100)}% · {ov.mastered} dominados</span>
          </div>
          <ul className="space-y-3">
            {ov.bySubject.map((s) => (
              <li key={s.id}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="truncate">{s.title}</span>
                  <span className="text-muted tabular-nums">
                    {s.started}/{s.total} iniciados · {Math.round(s.mastery * 100)}%
                  </span>
                </div>
                <Progress value={s.mastery} />
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">Domínio é medido por acertos espaçados no tempo e retenção estimada — não por leituras.</p>
        </Card>
        <Card>
          <h2 className="mb-3 font-medium">Pontos de atenção</h2>
          {attention.length ? <ul className="space-y-2 text-sm">{attention.map((a, i) => <li key={i} className="border-l-2 border-warn/60 pl-2">{a}</li>)}</ul> : <p className="text-sm text-muted">Nada crítico no momento.</p>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-2 font-medium">Evolução de acertos (semanal)</h2>
          <LineSeries data={weeks} x="wk" y="acc" unit="%" domain={[0, 100]} />
        </Card>
        <Card>
          <h2 className="mb-3 font-medium">Consistência</h2>
          <Heatmap days={days} />
          <div className="mt-4 text-xs text-muted">
            {xp?.xp ?? 0} XP · faltam {lvl.toNext} para o nível {lvl.level + 1}
          </div>
          <Progress value={lvl.progress} className="mt-1" />
          <div className="mt-3 text-xs text-muted">{ach.length} conquistas</div>
        </Card>
      </div>
    </div>
  );
}
