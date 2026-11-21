import Link from "next/link";
import { after } from "next/server";
import { AutoRefresh } from "@/components/auto-refresh";
import { ActionForm } from "@/components/action-form";
import { MATCH, MaterialList, type MaterialRow } from "@/components/materials";
import { NodeSelect } from "@/components/node-select";
import { Library, SlidersHorizontal } from "lucide-react";
import { Button, Card, DashboardCard, Empty, Field, inputCls, Notice, PageHeader, Progress } from "@/components/ui";
import { researchMaterials } from "@/lib/actions/study";
import { q } from "@/lib/db";
import { nodeOptions, requireProject } from "@/lib/project";
import { researchProgress, researchProject } from "@/lib/research";

export const metadata = { title: "Biblioteca" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ node?: string; level?: string; fonte?: string }> }) {
  const { user, project } = await requireProject();
  const f = await searchParams;
  const nodeId = f.node && /^[0-9a-f-]{36}$/.test(f.node) ? f.node : null;
  const level = f.level && f.level in MATCH ? f.level : null;
  const fonte = f.fonte?.slice(0, 80) || null;
  const [nodes, items, progress, sources] = await Promise.all([
    nodeOptions(user.id, project.id),
    q<MaterialRow & { node_id: string; subject: string }>(
      `SELECT m.*, n.title node_title, coalesce(p.title, n.title) subject FROM materials m JOIN syllabus_nodes n ON n.id=m.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
       WHERE m.user_id=$1 AND m.project_id=$2 AND n.removed_in_version_id IS NULL
         AND ($3::uuid IS NULL OR m.node_id=$3 OR n.parent_id=$3) AND ($4::text IS NULL OR m.match_level=$4)
         AND ($5::text IS NULL OR split_part(m.source_name, ' · ', 1)=$5)
       ORDER BY coalesce(p.position, n.position), n.position, m.kind LIKE 'Legisla%' DESC, m.match_level='exact' DESC, m.match_score DESC LIMIT 300`,
      [user.id, project.id, nodeId, level, fonte],
    ),
    researchProgress(project.id),
    // Fonte "OpenAlex · Revista X" conta como OpenAlex.
    q<{ source: string; n: number }>(
      `SELECT split_part(source_name, ' · ', 1) source, count(*)::int n FROM materials WHERE user_id=$1 AND project_id=$2 GROUP BY 1 ORDER BY 2 DESC`,
      [user.id, project.id],
    ),
  ]);
  const pending = progress.total - progress.done;
  // Retoma se o servidor reiniciou no meio (ou depois da pausa, se faltou internet).
  const starting = pending > 0 && !progress.running && !progress.coolingDown;
  if (starting) after(() => researchProject(user.id, project.id));
  const searching = progress.running || starting;
  const groups = Object.entries(Object.groupBy(items, (m) => (m.subject !== m.node_title ? `${m.subject} › ${m.node_title}` : m.subject)));
  const selected = nodes.find((n) => n.id === nodeId);

  return (
    <>
      <PageHeader title="Biblioteca" subtitle="Materiais de fontes abertas e oficiais, ligados aos itens do edital, com grau de correspondência e confiabilidade." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="space-y-4 xl:sticky xl:top-[92px] xl:self-start">
          <Card className="rounded-3xl p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-medium">
              <SlidersHorizontal className="size-4 text-muted" aria-hidden /> Filtros
            </h2>
            <form className="space-y-3">
              <Field label="Disciplina / assunto">
                <NodeSelect options={nodes} name="node" defaultValue={nodeId ?? ""} empty="Todos" />
              </Field>
              <Field label="Correspondência">
                <select name="level" defaultValue={level ?? ""} className={inputCls}>
                  <option value="">Todas</option>
                  {Object.entries(MATCH)
                    .filter(([k]) => k !== "unrelated")
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Fonte">
                <select name="fonte" defaultValue={fonte ?? ""} className={inputCls}>
                  <option value="">Todas</option>
                  {sources.map((x) => (
                    <option key={x.source} value={x.source}>
                      {x.source} ({x.n})
                    </option>
                  ))}
                </select>
              </Field>
              <div className="flex items-center gap-3 pt-1">
                <Button variant="secondary" className="flex-1">
                  Filtrar
                </Button>
                <Link href="/app/library" className="text-sm text-muted hover:text-fg">
                  Limpar
                </Link>
              </div>
            </form>
            {selected?.kind === "topic" && (
              <div className="mt-4 border-t pt-4">
                <ActionForm action={researchMaterials} submit={`Pesquisar de novo "${selected.title}"`} variant="secondary">
                  <input type="hidden" name="nodeId" value={selected.id} />
                </ActionForm>
              </div>
            )}
          </Card>
          {progress.total > 0 && (
            <DashboardCard title="Pesquisa automática" className="p-5">
              <div className="mb-1.5 flex justify-between text-xs text-muted">
                <span>
                  {progress.done} de {progress.total} assuntos
                </span>
                <span>{searching ? "em andamento" : pending ? "pausada" : "concluída"}</span>
              </div>
              <Progress value={progress.done / progress.total} tone={pending ? "blue" : "good"} />
              {sources.length > 0 && (
                <ul className="mt-4 space-y-1.5 text-sm">
                  {sources.map((x) => (
                    <li key={x.source} className="flex justify-between gap-2">
                      <span className="truncate text-muted">{x.source}</span>
                      <span className="tabular-nums">{x.n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </DashboardCard>
          )}
          <details className="rounded-3xl bg-surface-2 p-5 text-xs leading-5 text-muted">
            <summary className="cursor-pointer text-sm font-medium text-fg">De onde vêm os materiais</summary>
            <p className="mt-2">
              A legislação vem do texto oficial atualizado publicado pela Câmara dos Deputados (LegIn); textos de lei são de domínio público (Lei 9.610/98, art. 8º, IV). Explicações e cursos vêm de Wikipédia, Wikilivros e
              Wikiversidade (licença aberta CC BY-SA), e artigos acadêmicos de acesso aberto vêm do catálogo OpenAlex{process.env.BRAVE_SEARCH_API_KEY ? "; páginas da web, do Brave Search" : ""}. Tudo por APIs públicas: nada é
              copiado de sites pagos ou protegidos, e de artigos e sites guardamos só o link e um trecho do resumo. Materiais sem relação com o item do edital são descartados.
            </p>
          </details>
        </aside>

        <div className="min-w-0 space-y-6">
          {pending > 0 &&
            (searching ? (
              <Notice tone="neutral">
                <AutoRefresh ms={5000} />
                Pesquisando materiais automaticamente para todo o conteúdo programático: {progress.done} de {progress.total} assuntos prontos. Pode sair desta página, a pesquisa continua.
              </Notice>
            ) : (
              <Notice tone="warn">
                {pending} {pending === 1 ? "assunto ainda não foi pesquisado" : "assuntos ainda não foram pesquisados"} (as fontes não responderam). Uma nova tentativa começa sozinha em alguns minutos quando você voltar a esta página.
              </Notice>
            ))}
          {!groups.length ? (
            <Empty title="Nenhum material ainda" icon={<Library className="size-5" />}>
              A pesquisa começa sozinha quando você confirma o edital do{" "}
              <Link href={`/app/projects/${project.id}`} className="underline">
                projeto
              </Link>
              .
            </Empty>
          ) : (
            groups.map(([g, list]) => (
              <section key={g} className="space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h2 className="font-medium">
                    <Link href={`/app/learn/${list![0].node_id}`} className="hover:text-accent-2">
                      {g}
                    </Link>
                  </h2>
                  <span className="text-xs text-muted">
                    {Object.entries(Object.groupBy(list!, (m) => m.source_name.split(" · ")[0]))
                      .map(([src, ms]) => `${src} ${ms!.length}`)
                      .join(" · ")}
                  </span>
                </div>
                <MaterialList items={list!} />
              </section>
            ))
          )}
        </div>
      </div>
    </>
  );
}
