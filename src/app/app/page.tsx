import { ArrowRight, BookOpenCheck, CalendarDays, Check, Flame, ListTree, Moon, Play, Repeat, Sun, Sunset, Target } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ActivityChart } from "@/components/activity-chart";
import { LineSeries } from "@/components/charts";
import { Heatmap } from "@/components/heatmap";
import { Badge, cx, DashboardCard, Empty, Inset, LinkButton, Progress, ProgressRing, TINTS as DOTS } from "@/components/ui";
import { VerticalizeDemo } from "@/components/verticalize-demo";
import { requireUser } from "@/lib/auth";
import { activitySeries, minutesBySubject, planAdherence, projectInfo, reviewsOnTime, scheduleFor } from "@/lib/dashboard";
import { one, q } from "@/lib/db";
import { SHOW_EXTRAS } from "@/lib/features";
import { activityByDay, overview, weeklyAccuracy } from "@/lib/learning/analytics";
import { approvalReport } from "@/lib/learning/approval";
import { levelFor, streak } from "@/lib/learning/gamification";
import { hrefFor, KIND_LABEL, nextActivity } from "@/lib/learning/recommend";
import { getActiveProject } from "@/lib/project";
import { addDays, daysBetween, fmtMin, todayISO } from "@/lib/text";

export const metadata = { title: "Painel" };

const TZ = "America/Sao_Paulo";
const hour = () => Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: TZ }));
const greeting = (h: number) => (h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite");
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { ...o, timeZone: TZ });
const pct = (v: number) => `${Math.round(v * 100)}%`;
const STATUS: Record<string, { label: string; tone: "neutral" | "good" | "warn" | "bad" }> = {
  pending: { label: "A fazer", tone: "neutral" },
  done: { label: "Feito", tone: "good" },
  skipped: { label: "Pulado", tone: "warn" },
  missed: { label: "Não feito", tone: "bad" },
};
/** Título de um item do plano: revisões e simulados não têm assunto, então dizem o que são. */
const itemTitle = (kind: string, title: string | null) => title ?? (kind === "review" ? "Revisões espaçadas do dia" : (KIND_LABEL[kind] ?? "Atividade"));
/** Links pequenos ganham 44px de altura no toque; no desktop voltam ao tamanho do texto. */
const tap = "inline-flex min-h-11 items-center sm:min-h-0";

/** Saudação com a data: o topo do painel, em todos os estados. */
function Greeting({ name, sub }: { name: string; sub?: ReactNode }) {
  const h = hour();
  const Icon = h < 12 ? Sun : h < 18 ? Sunset : Moon;
  return (
    <div className="mb-6 flex min-w-0 items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border bg-surface text-muted">
        <Icon className="size-5" strokeWidth={1.8} aria-hidden />
      </span>
      <div className="min-w-0">
        <h1 className="truncate text-xl leading-tight font-semibold tracking-tight">
          {greeting(h)}, {name}
        </h1>
        <p className="truncate text-sm text-muted">
          <span className="first-letter:uppercase inline-block">{fmt(todayISO(), { weekday: "long", day: "numeric", month: "long" })}</span>
          {sub && <> · {sub}</>}
        </p>
      </div>
    </div>
  );
}

/** Primeiro acesso / projeto sem edital: explica o produto e leva ao próximo passo real, sem números. */
function FirstSteps({ name, title, text, href, cta }: { name: string; title: string; text: string; href: string; cta: string }) {
  const steps = [
    { icon: ListTree, t: "Edital verticalizado", d: "O PDF vira disciplinas, assuntos e pesos. Você confere tudo antes de confirmar." },
    { icon: CalendarDays, t: "Plano diário", d: "Aulas, questões e revisões distribuídas até a data da prova, refeitas quando você atrasa." },
    { icon: Repeat, t: "Revisão no tempo certo", d: "Erros e cartões voltam no intervalo que a memória precisa, sem você controlar planilha." },
  ];
  return (
    <>
      <Greeting name={name} />
      <section className="grid grid-cols-1 gap-6 rounded-3xl border bg-surface p-6 sm:p-8 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:items-center">
        <div>
          <h2 className="text-[28px] leading-tight font-semibold tracking-tight text-balance">{title}</h2>
          <p className="mt-3 max-w-lg text-sm leading-6 text-muted">{text}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <LinkButton href={href} className="h-11 px-5">
              {cta} <ArrowRight className="size-4" aria-hidden />
            </LinkButton>
            <LinkButton href="#como-funciona" variant="secondary" className="h-11 px-5">
              Ver como funciona
            </LinkButton>
          </div>
        </div>
        <VerticalizeDemo inset />
      </section>
      <div id="como-funciona" className="mt-6 grid scroll-mt-24 grid-cols-1 gap-4 md:grid-cols-3">
        {steps.map((s, i) => (
          <DashboardCard key={s.t} className="p-5">
            <span className={cx("mb-4 flex size-10 items-center justify-center rounded-xl", DOTS[i])}>
              <s.icon className="size-5" strokeWidth={1.8} aria-hidden />
            </span>
            <h3 className="font-medium">{s.t}</h3>
            <p className="mt-1 text-sm text-muted">{s.d}</p>
          </DashboardCard>
        ))}
      </div>
    </>
  );
}

/** Abas de período/dia feitas com links: funcionam sem JavaScript e ficam no histórico. */
function Segmented({ items }: { items: { href: string; label: ReactNode; active: boolean; title?: string }[] }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-full bg-surface-2 p-1">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          scroll={false}
          title={it.title}
          aria-current={it.active ? "true" : undefined}
          className={cx(
            "flex min-h-11 shrink-0 items-center rounded-full px-3 text-xs font-medium transition sm:min-h-0 sm:py-1",
            it.active ? "bg-accent text-accent-fg" : "text-muted hover:text-fg",
          )}
        >
          {it.label}
        </Link>
      ))}
    </div>
  );
}

type Params = { min?: string; periodo?: string; dia?: string };

export default async function Dashboard({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const settings = await one<{ onboarded: boolean; weekly_goal_minutes: number }>(`SELECT onboarded, weekly_goal_minutes FROM user_settings WHERE user_id=$1`, [user.id]);
  if (!settings?.onboarded) redirect("/app/onboarding");
  const project = await getActiveProject(user.id);
  const first = user.name.split(" ")[0];

  if (!project)
    return (
      <FirstSteps
        name={first}
        title="Comece pelo edital do seu concurso"
        text="Crie um projeto para a prova que você vai fazer e envie o PDF do edital. O StudyForge organiza o conteúdo programático e monta o seu plano a partir dele. Os números do painel aparecem conforme você estuda."
        href="/app/projects"
        cta="Criar projeto"
      />
    );

  const hasNodes = await one(`SELECT 1 FROM syllabus_nodes WHERE project_id=$1 AND removed_in_version_id IS NULL LIMIT 1`, [project.id]);
  if (!hasNodes)
    return (
      <FirstSteps
        name={first}
        title={`Envie o edital de ${project.name}`}
        text="Com o PDF do edital, o StudyForge monta o edital verticalizado com disciplinas, assuntos e pesos. Você revisa e confirma, e o plano de estudos é montado a partir disso."
        href={`/app/projects/${project.id}/import`}
        cta="Importar edital"
      />
    );

  const sp = await searchParams;
  const available = sp.min ? Math.max(10, Math.min(480, Number(sp.min) || 0)) : undefined;
  const period = sp.periodo === "28" ? 28 : 7;
  const today = todayISO();
  // Hoje fica no card do topo; o cronograma mostra os próximos dias.
  const days = Array.from({ length: 6 }, (_, i) => addDays(today, i + 1));
  const day = sp.dia && days.includes(sp.dia) ? sp.dia : days[0];
  const link = (p: Partial<Params>) => {
    const u = new URLSearchParams(Object.entries({ ...sp, ...p }).filter((e): e is [string, string] => !!e[1]));
    return `/app${u.size ? `?${u}` : ""}`;
  };

  // nextActivity primeiro: ele refaz o plano atrasado, e as consultas do plano precisam do resultado.
  const rec = await nextActivity(user.id, project.id, available);
  const [ov, act, bySub, reviews, todayItems, schedule, adherence, info, weeks, heat, s, xp, ach, ax] = await Promise.all([
    overview(user.id, project.id),
    activitySeries(user.id, project.id, period),
    minutesBySubject(user.id, project.id, period),
    reviewsOnTime(user.id, project.id),
    scheduleFor(user.id, project.id, today),
    scheduleFor(user.id, project.id, day),
    planAdherence(user.id, project.id),
    projectInfo(project.id),
    weeklyAccuracy(user.id, project.id),
    activityByDay(user.id),
    streak(user.id),
    one<{ xp: number }>(`SELECT coalesce(sum(amount),0)::int xp FROM xp_events WHERE user_id=$1`, [user.id]),
    q<{ code: string }>(`SELECT code FROM achievements WHERE user_id=$1`, [user.id]),
    SHOW_EXTRAS ? approvalReport(user.id, project.id) : null,
  ]);
  const lvl = levelFor(xp?.xp ?? 0);
  const toExam = project.exam_date ? daysBetween(today, project.exam_date) : null;
  const units = ov.units;
  const started = units.filter((u) => u.status !== "not_started").length;
  const counts = {
    progress: units.filter((u) => u.status !== "not_started" && u.status !== "mastered").length,
    mastered: ov.mastered,
    idle: units.length - started,
  };
  const change = act.totalPrev ? (act.total - act.totalPrev) / act.totalPrev : null;
  const prevName = period === 7 ? "Semana passada" : "28 dias anteriores";
  const curName = period === 7 ? "Esta semana" : "Últimos 28 dias";
  // Com menos de 3 dias estudados a curva é quase toda zero: mostra só o número.
  const studiedDays = act.current.filter((v) => v > 0).length;
  const showChart = studiedDays >= 3;
  const mixed = act.total - bySub.reduce((a, b) => a + b.minutes, 0);
  const due = reviews?.due ?? 0;
  const todayLeft = todayItems.filter((it) => it.status === "pending");
  const exam = info.exam;
  const examLine = [exam?.organizer, exam?.institution, exam?.role].filter(Boolean).join(" · ");

  return (
    <div>
      <Greeting
        name={first}
        sub={<span className="text-fg">{project.name}</span>}
      />

      {/* Hoje: um só lugar com a contagem para a prova, o próximo passo e o plano do dia. */}
      <section aria-labelledby="hoje" className="mb-6 grid grid-cols-1 gap-6 rounded-3xl border bg-surface p-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
        <h2 id="hoje" className="sr-only">
          Hoje
        </h2>
        <div className="flex flex-col">
          {toExam != null && toExam >= 0 ? (
            <>
              <div className="text-[56px] leading-none font-semibold tracking-tight tabular-nums">{toExam}</div>
              <div className="mt-2 text-sm">{toExam === 1 ? "dia para a prova" : "dias para a prova"}</div>
              <div className="text-xs text-muted">{fmt(project.exam_date!, { day: "2-digit", month: "long", year: "numeric" })}</div>
            </>
          ) : toExam != null ? (
            <>
              <div className="text-lg font-medium">Prova já realizada</div>
              <div className="text-xs text-muted">{fmt(project.exam_date!, { day: "2-digit", month: "long", year: "numeric" })}</div>
            </>
          ) : (
            <>
              <div className="text-lg font-medium">Sem data de prova</div>
              <p className="mt-1 text-xs text-muted">Com a data, o plano distribui o edital até o dia da prova.</p>
              <Link href={`/app/projects/${project.id}`} className={cx(tap, "mt-1 gap-1 text-sm font-medium text-accent-2 hover:underline")}>
                Definir data da prova <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </>
          )}
          <div className="mt-auto pt-5">
            <div className="flex justify-between text-xs text-muted">
              <span>Plano em dia</span>
              <span className="tabular-nums">{adherence == null ? "—" : pct(adherence)}</span>
            </div>
            {adherence == null ? <div className="mt-1 text-xs text-muted">Nada programado até agora</div> : <Progress value={adherence} tone="good" className="mt-1.5" />}
          </div>
        </div>

        <div className="flex flex-col lg:border-l lg:pl-6">
          <div className="text-sm text-muted">Próximo passo</div>
          {rec ? (
            <>
              <div className="mt-1 text-lg leading-snug font-medium text-balance">{rec.title}</div>
              <p className="mt-1 text-sm text-muted">{rec.reason}</p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <LinkButton href={rec.href} className="h-11 px-5">
                  <Play className="size-4 fill-current" aria-hidden /> Começar
                </LinkButton>
                <Badge>~{rec.minutes} min</Badge>
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-lg font-medium">Tudo em dia por hoje</div>
              <p className="mt-1 text-sm text-muted">Se quiser continuar, uma sessão mista sorteia questões de todo o edital.</p>
              <div className="mt-5">
                <LinkButton href="/app/session" className="h-11 px-5">
                  <Play className="size-4 fill-current" aria-hidden /> Sessão mista
                </LinkButton>
              </div>
            </>
          )}
          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-5 text-xs text-muted">
            Tenho pouco tempo:
            {[15, 30, 60].map((m) => (
              <Link
                key={m}
                href={available === m ? link({ min: undefined }) : link({ min: String(m) })}
                scroll={false}
                aria-current={available === m ? "true" : undefined}
                className={cx("flex min-h-11 items-center rounded-full border px-3 hover:text-fg sm:min-h-0 sm:py-0.5", available === m && "border-accent bg-accent/10 text-fg")}
              >
                {m} min
              </Link>
            ))}
          </div>
        </div>

        <div className="lg:border-l lg:pl-6">
          <div className="mb-2 flex items-center justify-between gap-2 text-sm">
            <span className="text-muted">Plano de hoje</span>
            {todayItems.length > 0 && (
              <span className="text-xs text-muted tabular-nums">
                {todayItems.length - todayLeft.length} de {todayItems.length} feitas
              </span>
            )}
          </div>
          {todayItems.length ? (
            <ul className="divide-y divide-border/60">
              {todayItems.map((it) => {
                const done = it.status === "done";
                return (
                  <li key={it.id}>
                    <Link href={hrefFor(it.kind, it.node_id)} className="flex min-h-11 items-center gap-3 py-2 text-sm hover:text-accent-2">
                      <span className={cx("flex size-5 shrink-0 items-center justify-center rounded-full border", done && "border-good bg-good text-bg")}>
                        {done && <Check className="size-3" strokeWidth={3} aria-hidden />}
                        <span className="sr-only">{(STATUS[it.status] ?? STATUS.pending).label}:</span>
                      </span>
                      <span className={cx("min-w-0 flex-1 truncate", done && "text-muted line-through")}>
                        <span className="text-muted">{KIND_LABEL[it.kind] ?? it.kind}:</span> {itemTitle(it.kind, it.title)}
                      </span>
                      <span className="shrink-0 text-xs text-muted tabular-nums">~{it.minutes} min</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : due > 0 ? (
            <p className="text-sm">
              Nada no plano hoje, mas há{" "}
              <Link href="/app/reviews" className="font-medium text-accent-2 hover:underline">
                {due} {due === 1 ? "revisão vencida" : "revisões vencidas"}
              </Link>
              .
            </p>
          ) : (
            <p className="text-sm text-muted">Nada programado para hoje. Ajuste a disponibilidade em Planejamento.</p>
          )}
          {todayItems.length > 0 && due > 0 && !todayItems.some((it) => it.kind === "review") && (
            <Link href="/app/reviews" className={cx(tap, "mt-2 text-xs text-accent-2 hover:underline")}>
              + {due} {due === 1 ? "revisão vencida" : "revisões vencidas"}
            </Link>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {/* Atividade: horas reais por dia, período atual × anterior. */}
        <DashboardCard
          title="Atividade"
          className={cx("lg:col-span-2 xl:col-span-1", showChart && "xl:row-span-2")}
          action={
            <Segmented
              items={[
                { href: link({ periodo: undefined }), label: "7 dias", active: period === 7 },
                { href: link({ periodo: "28" }), label: "28 dias", active: period === 28 },
              ]}
            />
          }
        >
          {act.total === 0 && act.totalPrev === 0 ? (
            <Empty className="border-0 bg-surface-2 py-8" icon={<BookOpenCheck className="size-5" />} title="Nenhum estudo registrado no período">
              O tempo de cada aula, sessão e bloco de questões aparece aqui.
            </Empty>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-end gap-x-3 gap-y-1">
                <span className="text-[32px] leading-none font-semibold tracking-tight tabular-nums">{fmtMin(act.total)}</span>
                <span className="text-sm text-muted">
                  em {studiedDays} {studiedDays === 1 ? "dia" : "dias"}
                </span>
                {change != null && (
                  <Badge tone={change >= 0 ? "good" : "warn"} title={`${prevName}: ${fmtMin(act.totalPrev)}`}>
                    {change >= 0 ? "+" : ""}
                    {Math.round(change * 100)}% vs. {period === 7 ? "semana passada" : "período anterior"}
                  </Badge>
                )}
              </div>
              {showChart ? (
                <ActivityChart current={act.current} previous={act.previous} labels={act.labels} currentLabel={curName} previousLabel={prevName} />
              ) : (
                <p className="text-xs text-muted">O gráfico por dia aparece a partir de 3 dias com estudo no período.</p>
              )}
            </>
          )}
          <div className="mt-6 grid grid-cols-2 gap-2">
            <Inset className="p-3">
              <div className="text-[11px] text-muted">Hoje</div>
              <div className="mt-0.5 text-sm font-medium tabular-nums">{fmtMin(ov.todayMin)}</div>
            </Inset>
            <Inset className="p-3">
              <div className="flex justify-between text-[11px] text-muted">
                <span>Meta da semana</span>
                <span className="tabular-nums">{settings.weekly_goal_minutes ? pct(Math.min(1, ov.weekMin / settings.weekly_goal_minutes)) : "—"}</span>
              </div>
              <div className="mt-0.5 text-sm font-medium tabular-nums">
                {fmtMin(ov.weekMin)} <span className="text-xs font-normal text-muted">de {fmtMin(settings.weekly_goal_minutes)}</span>
              </div>
              {settings.weekly_goal_minutes > 0 && <Progress value={ov.weekMin / settings.weekly_goal_minutes} className="mt-1.5" />}
            </Inset>
          </div>
          {act.total > 0 && (
            <Inset className="mt-2">
              <h3 className="mb-3 text-sm font-medium">Por disciplina</h3>
              <ul className="space-y-3">
                {bySub.map((b, i) => (
                  <li key={b.id} className="flex items-center gap-3">
                    <span className={cx("flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold", DOTS[i % DOTS.length])} aria-hidden>
                      {b.title.trim()[0]?.toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">{b.title}</div>
                      <div className="text-xs text-muted">
                        {b.topics} {b.topics === 1 ? "assunto" : "assuntos"}
                      </div>
                    </div>
                    <span className="text-sm font-medium tabular-nums">{fmtMin(b.minutes)}</span>
                  </li>
                ))}
                {mixed > 0 && (
                  <li className="flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface text-muted" aria-hidden>
                      <Repeat className="size-4" strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">Sessões mistas</div>
                      <div className="text-xs text-muted">revisões e várias disciplinas</div>
                    </div>
                    <span className="text-sm font-medium tabular-nums">{fmtMin(mixed)}</span>
                  </li>
                )}
              </ul>
            </Inset>
          )}
        </DashboardCard>

        {/* Progresso: domínio medido, nunca estimado por leitura. */}
        <DashboardCard title="Progresso" action={<span className="text-xs text-muted">{units.length} assuntos no edital</span>}>
          <div className="mb-5">
            <div className="text-[32px] leading-none font-semibold tracking-tight tabular-nums">{pct(ov.overall)}</div>
            <p className="mt-2 text-xs text-muted">Domínio geral, medido por acertos espaçados no tempo e retenção estimada.</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <ProgressRing value={units.length ? started / units.length : null} label="Conteúdos iniciados" tone="accent" size={92} />
            <ProgressRing value={ov.accuracy} label={ov.questions ? `Acertos em ${ov.questions} questões` : "Questões corretas"} tone="good" size={92} />
            <ProgressRing value={reviews?.value ?? null} label={reviews ? "Revisões em dia" : "Revisões (sem cartões)"} tone="blue" size={92} />
          </div>
          <Inset className="mt-auto grid grid-cols-3 divide-x divide-border/60 p-0 pt-0">
            {[
              { n: counts.progress, l: "Em andamento", c: "bg-accent-2" },
              { n: counts.mastered, l: "Dominados", c: "bg-good" },
              { n: counts.idle, l: "Não iniciados", c: "bg-muted" },
            ].map((x) => (
              <div key={x.l} className="px-3 py-3 text-center">
                <div className="text-lg font-semibold tabular-nums">{x.n}</div>
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
                  <span className={cx("size-1.5 rounded-full", x.c)} aria-hidden /> {x.l}
                </div>
              </div>
            ))}
          </Inset>
        </DashboardCard>

        {/* Projeto ativo: só o que o edital confirmado traz. */}
        <DashboardCard
          title="Projeto ativo"
          action={
            <Link href={`/app/projects/${project.id}`} className={cx(tap, "text-xs text-muted hover:text-fg")}>
              Ver edital
            </Link>
          }
        >
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent-2">
              <Target className="size-5" strokeWidth={1.8} aria-hidden />
            </span>
            <div className="min-w-0">
              <div className="font-medium text-balance">{project.name}</div>
              {examLine && <div className="mt-0.5 text-xs text-muted">{examLine}</div>}
              <div className="mt-0.5 text-xs text-muted">
                {info.subjects.length} disciplinas · {info.topics} assuntos
              </div>
            </div>
          </div>
          {info.subjects.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {info.subjects.slice(0, 6).map((sb) => (
                <Badge key={sb.id} className="max-w-full truncate">
                  {sb.title}
                </Badge>
              ))}
              {info.subjects.length > 6 && <Badge>+{info.subjects.length - 6}</Badge>}
            </div>
          )}
        </DashboardCard>

        {/* Cronograma: os próximos dias do plano (hoje está no card do topo). */}
        <DashboardCard
          title="Próximos dias"
          className={cx("lg:col-span-2", !showChart && "xl:col-span-3")}
          action={
            <Link href="/app/plan" className={cx(tap, "text-xs text-muted hover:text-fg")}>
              Ver planejamento
            </Link>
          }
        >
          <div className="mb-4">
            <Segmented
              items={days.map((d, i) => ({
                href: link({ dia: i ? d : undefined }),
                label: i === 0 ? "Amanhã" : fmt(d, { weekday: "short", day: "numeric" }).replace(".", ""),
                active: d === day,
                title: fmt(d, { weekday: "long", day: "numeric", month: "long" }),
              }))}
            />
          </div>
          {schedule.length ? (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {schedule.map((it) => {
                const st = STATUS[it.status] ?? STATUS.pending;
                return (
                  <li key={it.id}>
                    <Link href={hrefFor(it.kind, it.node_id)} className="group flex h-full flex-col rounded-2xl bg-surface-2 p-4 transition hover:bg-border/40">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <Badge>{KIND_LABEL[it.kind] ?? it.kind}</Badge>
                        {it.status !== "pending" && <Badge tone={st.tone}>{st.label}</Badge>}
                      </div>
                      <div className={cx("line-clamp-2 text-sm font-medium", it.status === "done" && "text-muted line-through")}>{itemTitle(it.kind, it.title)}</div>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs text-muted">
                        <span className="truncate">{it.subject && it.subject !== it.title ? it.subject : ""}</span>
                        <span className="shrink-0 tabular-nums">~{it.minutes} min</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Inset className="flex flex-col items-center py-8 text-center">
              <CalendarDays className="mb-2 size-5 text-muted" strokeWidth={1.8} aria-hidden />
              <p className="text-sm font-medium">Nada programado para este dia</p>
              <p className="mt-1 max-w-sm text-xs text-muted">O plano distribui aulas, questões e revisões até a prova. Ajuste a disponibilidade em Planejamento.</p>
            </Inset>
          )}
        </DashboardCard>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashboardCard title="Evolução de acertos" action={<span className="text-xs text-muted">por semana</span>}>
          {weeks.length >= 3 ? (
            <LineSeries data={weeks} x="wk" y="acc" unit="%" domain={[0, 100]} />
          ) : (
            <div className="flex flex-1 flex-col justify-center">
              {ov.questions > 0 ? (
                <p className="text-sm">
                  <span className="text-[32px] leading-none font-semibold tracking-tight tabular-nums">{ov.accuracy == null ? "—" : pct(ov.accuracy)}</span>{" "}
                  <span className="text-muted">
                    de acerto em {ov.questions} {ov.questions === 1 ? "questão" : "questões"}
                  </span>
                </p>
              ) : (
                <p className="text-sm font-medium">Nenhuma questão respondida ainda</p>
              )}
              <p className="mt-2 text-xs text-muted">A curva semana a semana aparece a partir de 3 semanas com questões respondidas.</p>
            </div>
          )}
        </DashboardCard>
        <DashboardCard title="Consistência" action={<span className="text-xs text-muted">12 semanas</span>}>
          <div className="overflow-x-auto pb-1">
            <Heatmap days={heat} />
          </div>
          <div className="mt-5 grid grid-cols-1 gap-1.5 text-xs text-muted">
            <span className="flex items-center gap-1.5" title="Dias seguidos com estudo registrado">
              <Flame className="size-3.5" strokeWidth={1.8} aria-hidden /> {s} {s === 1 ? "dia seguido" : "dias seguidos"} de estudo
            </span>
            <span className="flex justify-between gap-2">
              <span>
                Nível {lvl.level} · {xp?.xp ?? 0} XP
              </span>
              <span className="tabular-nums">
                faltam {lvl.toNext} XP para o nível {lvl.level + 1}
              </span>
            </span>
          </div>
          <Progress value={lvl.progress} className="mt-1.5" />
          <div className="mt-3 text-xs text-muted">
            {ach.length} {ach.length === 1 ? "conquista" : "conquistas"}
          </div>
        </DashboardCard>
      </div>

      {SHOW_EXTRAS && ax && (
        <Link href="/app/aprovacao" className="mt-6 block rounded-3xl border bg-surface p-6 transition hover:border-accent/60">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm text-muted">Raio-X da aprovação</h2>
              <div className="mt-0.5 text-lg font-semibold">
                {ax.projected == null ? "Responda questões para ver sua nota projetada" : `Nota projetada ${pct(ax.projected)}${ax.cut != null ? ` · corte ${pct(ax.cut)}` : ""}`}
              </div>
            </div>
            {ax.projected != null && ax.cut != null && <Badge tone={ax.projected >= ax.cut ? "good" : "bad"}>{ax.projected >= ax.cut ? "Acima do corte" : "Abaixo do corte"}</Badge>}
          </div>
        </Link>
      )}
    </div>
  );
}
