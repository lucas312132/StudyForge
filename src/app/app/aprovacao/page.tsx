import { Badge, Card, cx, LinkButton, Notice, PageHeader, Progress, Stat } from "@/components/ui";
import { LineSeries } from "@/components/charts";
import { approvalHistory, approvalReport, realVsPlatform, TARGET } from "@/lib/learning/approval";
import { daysBetween, todayISO } from "@/lib/text";
import { requireProject } from "@/lib/project";

export const metadata = { title: "Raio-X da aprovação" };

const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)}%`);
const num = (x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

export default async function ApprovalPage() {
  const { user, project } = await requireProject();
  const r = await approvalReport(user.id, project.id);
  const history = await approvalHistory(user.id, project.id, r.rules);
  const rvp = realVsPlatform(r.byOrigin);
  const toExam = project.exam_date ? daysBetween(todayISO(), project.exam_date) : null;
  const gap = r.projected != null && r.cut != null ? r.projected - r.cut : null;
  const top = r.rows.filter((x) => x.gain && x.gain > 0.05).slice(0, 3);

  return (
    <div className="space-y-5 animate-in">
      <PageHeader
        title="Raio-X da aprovação"
        subtitle="Sua nota projetada contra a regra do edital, e onde estudar para ganhar mais pontos. Calculado das suas respostas dos últimos 60 dias."
        actions={<LinkButton href="/app/erros" variant="secondary">Caderno de erros</LinkButton>}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Nota projetada" value={pct(r.projected)} hint={r.coverage < 1 ? `com base em ${pct(r.coverage)} da prova` : "todas as disciplinas medidas"} />
        <Stat label="Nota de corte do edital" value={pct(r.cut)} hint={r.cut == null ? "o edital não informou ou não foi lido" : r.rules.minPctPerSubject != null ? `e ${pct(r.rules.minPctPerSubject)} em cada disciplina` : "mínimo para não ser eliminado"} />
        <Stat
          label="Situação"
          value={gap == null ? "—" : gap >= 0 ? <span className="text-good">Acima do corte</span> : <span className="text-bad">Abaixo do corte</span>}
          hint={gap == null ? "responda mais questões" : `${gap >= 0 ? "+" : ""}${Math.round(gap * 100)} pontos percentuais`}
        />
        <Stat label="Prova" value={toExam == null ? "—" : toExam >= 0 ? `${toExam} dias` : "já passou"} hint={r.rules.banca ?? "banca não identificada"} />
      </div>

      {history.length >= 2 && (
        <Card>
          <h2 className="font-medium">Evolução da nota projetada</h2>
          <p className="mb-2 text-sm text-muted">Por semana{r.cut != null ? ` · nota de corte: ${pct(r.cut)}` : ""}.</p>
          <LineSeries data={history} x="wk" y="nota" unit="%" domain={[0, 100]} />
        </Card>
      )}

      {rvp ? (
        <Notice tone={rvp.harder ? "warn" : "good"}>
          Em questões de provas anteriores você acerta {pct(rvp.real)} ({rvp.realN} respostas); nas da plataforma, {pct(rvp.other)} ({rvp.otherN}).{" "}
          {rvp.harder
            ? "A prova real está mais difícil para você que o treino: dê mais peso às provas anteriores e refaça-as em Simulados."
            : "Seu desempenho nas provas reais acompanha o treino: a projeção acima é um bom termômetro."}
        </Notice>
      ) : (
        r.byOrigin && r.byOrigin.real_n === 0 && (
          <Notice>
            A projeção usa questões da plataforma. Para medir com questões de verdade,{" "}
            <a href="/app/questions/import" className="underline">
              importe uma prova anterior
            </a>{" "}
            com o gabarito oficial.
          </Notice>
        )
      )}

      {r.rules.cebraspe && (
        <Notice tone="warn">
          Banca Cebraspe: cada item errado anula um certo. A projeção já desconta isso e considera deixar em branco onde seu acerto está abaixo de 50%. As sessões de estudo
          deste projeto treinam no formato Certo/Errado.
        </Notice>
      )}

      {r.rows.some((x) => x.belowMin) && (
        <Notice tone="bad">
          Risco de eliminação: o edital exige pelo menos {pct(r.rules.minPctPerSubject)} em cada disciplina e você está abaixo em{" "}
          {r.rows
            .filter((x) => x.belowMin)
            .map((x) => x.title)
            .join(", ")}
          . Isso elimina mesmo com nota total boa: trate essas primeiro.
        </Notice>
      )}

      {top.length > 0 && (
        <Card className="border-accent/50">
          <h2 className="font-medium">Onde estão seus pontos mais baratos</h2>
          <p className="mb-3 text-sm text-muted">Disciplinas em que subir o acerto para {pct(TARGET)} rende mais pontos na prova, pelo peso que têm no edital.</p>
          <ol className="space-y-2">
            {top.map((x, i) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-surface-2 p-3">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-accent text-sm font-bold text-white">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{x.title}</div>
                  <div className="text-xs text-muted">
                    Acerto {pct(x.acc)} → {pct(TARGET)} ≈ +{num(x.gain!)} {r.rules.cebraspe ? "pontos líquidos" : "questões certas"}
                  </div>
                </div>
                <LinkButton href={`/app/session?materia=${x.id}`}>Treinar agora</LinkButton>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 font-medium">Por disciplina</h2>
        <div className="divide-y">
          {r.rows.map((x) => (
            <div key={x.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {x.title}
                  {x.belowMin && <Badge tone="bad">Abaixo do mínimo da disciplina</Badge>}
                </div>
                <div className="text-xs text-muted">
                  {x.itemsUsed ? `${num(x.itemsUsed)} ${x.estimatedItems ? "itens (estimado: edital sem divisão)" : "itens na prova"}` : "nº de itens desconhecido"} · {x.n}{" "}
                  respostas
                </div>
              </div>
              <div className="w-40">
                {x.acc == null ? (
                  <Badge tone="warn">Sem dados (mín. 5 respostas)</Badge>
                ) : (
                  <>
                    <div className={cx("text-right text-sm font-semibold", r.cut != null && x.acc < r.cut ? "text-bad" : "text-good")}>{pct(x.acc)}</div>
                    <Progress value={x.acc} />
                  </>
                )}
              </div>
              <LinkButton href={`/app/session?materia=${x.id}`} variant="secondary">
                {x.acc == null ? "Medir" : "Treinar"}
              </LinkButton>
            </div>
          ))}
        </div>
      </Card>

      {r.unmeasured.length > 0 && (
        <Notice>
          {r.unmeasured.length} disciplina(s) ainda sem respostas suficientes. Use &quot;Medir&quot; para fazer uma sessão rápida delas e a projeção passa a contar com essas
          matérias.
        </Notice>
      )}

      <p className="text-xs text-muted">
        Como é calculado: acerto por disciplina nas questões que você respondeu aqui (questões da plataforma, não de provas anteriores) × nº de itens da disciplina no edital.
        É uma estimativa do seu nível hoje, não uma previsão garantida da nota.
      </p>
    </div>
  );
}
