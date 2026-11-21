import Link from "next/link";
import { Bars, LineSeries } from "@/components/charts";
import { Badge, Card, Notice, PageHeader, Progress, Stat, STATUS_TONE } from "@/components/ui";
import { one, q } from "@/lib/db";
import { calibration, errorPatterns, minutesByDay, overview, retentionEstimate, weeklyAccuracy } from "@/lib/learning/analytics";
import { ACHIEVEMENTS, levelFor, streak } from "@/lib/learning/gamification";
import { STATUS_LABEL } from "@/lib/learning/mastery";
import { requireProject } from "@/lib/project";

export const metadata = { title: "Desempenho" };

const CONF = ["", "Chutei", "Acho que sei", "Tenho certeza"];
const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)}%`);

export default async function ReportsPage() {
  const { user, project } = await requireProject();
  const [ov, weeks, minutes, cal, errs, ret, sims, xp, ach, st] = await Promise.all([
    overview(user.id, project.id),
    weeklyAccuracy(user.id, project.id),
    minutesByDay(user.id),
    calibration(user.id, project.id),
    errorPatterns(user.id, project.id),
    retentionEstimate(user.id, project.id),
    q<{ n: string; score: number }>(`SELECT to_char(finished_at,'DD/MM') n, score FROM simulados WHERE user_id=$1 AND project_id=$2 AND finished_at IS NOT NULL ORDER BY finished_at`, [user.id, project.id]),
    one<{ xp: number }>(`SELECT coalesce(sum(amount),0)::int xp FROM xp_events WHERE user_id=$1`, [user.id]),
    q<{ code: string; at: string }>(`SELECT code, to_char(unlocked_at,'DD/MM/YYYY') at FROM achievements WHERE user_id=$1 ORDER BY unlocked_at`, [user.id]),
    streak(user.id),
  ]);
  const lv = levelFor(xp?.xp ?? 0);

  return (
    <div className="space-y-5 animate-in">
      <PageHeader title="Desempenho" subtitle="Indicadores calculados do seu histórico real: questões, revisões, sessões e simulados." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Domínio geral" value={pct(ov.overall)} hint={`${ov.mastered} de ${ov.units.length} assuntos dominados`} />
        <Stat label="Acerto geral" value={pct(ov.accuracy)} hint={`${ov.questions} questões`} />
        <Stat label="Estudo na semana" value={`${ov.weekMin} min`} />
        <Stat label="Retenção estimada" value={pct(ret.avg)} hint={`${ret.reviewed} de ${ret.cards} cartões já revisados`} />
        <Stat label="Sequência" value={`${st} dia(s)`} hint={`Nível ${lv.level} · ${xp?.xp ?? 0} XP`} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-medium">Acerto por semana</h2>
          {weeks.length ? <LineSeries data={weeks} x="wk" y="acc" unit="%" domain={[0, 100]} /> : <p className="text-sm text-muted">Responda questões para ver a evolução.</p>}
        </Card>
        <Card>
          <h2 className="mb-3 font-medium">Minutos de estudo (14 dias)</h2>
          <Bars data={minutes} x="d" y="min" unit=" min" />
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 font-medium">Domínio por assunto</h2>
        <div className="space-y-4">
          {ov.bySubject.map((s) => (
            <div key={s.id}>
              <div className="mb-1 flex justify-between text-sm">
                <span className="font-medium">{s.title}</span>
                <span className="text-muted">
                  {pct(s.mastery)} · {s.started}/{s.total} iniciados
                </span>
              </div>
              <Progress value={s.mastery} />
              <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
                {ov.units
                  .filter((u) => u.subjectId === s.id)
                  .map((u) => (
                    <li key={u.id} className="flex items-center justify-between gap-2">
                      <Link href={`/app/learn/${u.id}`} className="truncate hover:underline">
                        {u.title}
                      </Link>
                      <span className="flex items-center gap-1.5">
                        <span className="text-muted">{u.accuracy == null ? "" : pct(u.accuracy)}</span>
                        <Badge tone={STATUS_TONE[u.status]}>{STATUS_LABEL[u.status]}</Badge>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-1 font-medium">Confiança × acerto (metacognição)</h2>
          <p className="mb-3 text-xs text-muted">Quanto você acerta quando diz que sabe. O ideal é a confiança acompanhar o acerto.</p>
          {cal.rows.length ? (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="pb-1 font-normal">Confiança declarada</th>
                  <th className="pb-1 font-normal">Respostas</th>
                  <th className="pb-1 font-normal">Acerto real</th>
                </tr>
              </thead>
              <tbody>
                {cal.rows.map((r) => (
                  <tr key={r.confidence} className="border-t">
                    <td className="py-1.5">{CONF[r.confidence]}</td>
                    <td>{r.n}</td>
                    <td>{pct(r.acc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted">Marque sua confiança ao responder questões.</p>
          )}
          {cal.overconfident && (
            <div className="mt-3">
              <Notice tone="warn">Quando você diz &quot;tenho certeza&quot;, acerta menos de 70%. Antes de marcar certeza, tente justificar a resposta.</Notice>
            </div>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-medium">Padrões de erro (30 dias)</h2>
          {!errs.concepts.length && !errs.falseConfidence.length && <p className="text-sm text-muted">Nenhum padrão recorrente encontrado ainda.</p>}
          {errs.concepts.length > 0 && (
            <ul className="space-y-1.5 text-sm">
              {errs.concepts.map((c) => (
                <li key={c.concept + c.node_id} className="flex justify-between gap-2">
                  <Link href={`/app/learn/${c.node_id}`} className="hover:underline">
                    {c.concept} <span className="text-muted">({c.topic})</span>
                  </Link>
                  <span className="text-bad">
                    {c.wrong}/{c.total} erros
                  </span>
                </li>
              ))}
            </ul>
          )}
          {errs.falseConfidence.length > 0 && (
            <div className="mt-3">
              <Notice tone="warn">
                Você avaliou que domina, mas acerta menos de 60%: {errs.falseConfidence.map((f) => f.title).join(", ")}.
              </Notice>
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-medium">Simulados</h2>
          {sims.length >= 2 ? <LineSeries data={sims} x="n" y="score" unit="%" domain={[0, 100]} /> : <p className="text-sm text-muted">{sims.length ? `Nota: ${sims[0].score}%. Faça outro para ver a evolução.` : "Nenhum simulado concluído."}</p>}
        </Card>
        <Card>
          <h2 className="mb-1 font-medium">Conquistas</h2>
          <p className="mb-3 text-xs text-muted">Recompensam consistência e melhora real, não cliques.</p>
          <div className="mb-3">
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>Nível {lv.level}</span>
              <span>{lv.toNext} XP para o próximo</span>
            </div>
            <Progress value={lv.progress} />
          </div>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {Object.entries(ACHIEVEMENTS).map(([code, a]) => {
              const got = ach.find((x) => x.code === code);
              return (
                <li key={code} className={got ? "rounded-lg border border-good/40 p-2" : "rounded-lg border p-2 opacity-50"}>
                  <div className="text-sm font-medium">{a.title}</div>
                  <div className="text-xs text-muted">{got ? `Conquistada em ${got.at}` : a.desc}</div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}
