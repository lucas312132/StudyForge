import Link from "next/link";
import { after } from "next/server";
import { AutoRefresh } from "@/components/auto-refresh";
import { ActionForm } from "@/components/action-form";
import { MATCH, MaterialList, type MaterialRow } from "@/components/materials";
import { NodeSelect } from "@/components/node-select";
import { Button, Card, Field, inputCls, Notice, PageHeader } from "@/components/ui";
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
    <div className="space-y-5 animate-in">
      <PageHeader title="Biblioteca" subtitle="Materiais de fontes abertas e oficiais, ligados aos itens do edital, com grau de correspondência e confiabilidade." />
      <Notice>
        A legislação vem do texto oficial atualizado publicado pela Câmara dos Deputados (LegIn); textos de lei são de domínio público (Lei 9.610/98, art. 8º, IV). Explicações e cursos vêm de
        Wikipédia, Wikilivros e Wikiversidade (licença aberta CC BY-SA), e artigos acadêmicos de acesso aberto vêm do catálogo OpenAlex{process.env.BRAVE_SEARCH_API_KEY ? "; páginas da web, do Brave Search" : ""}.
        Tudo por APIs públicas: nada é copiado de sites pagos ou protegidos, e de artigos e sites guardamos só o link e um trecho do resumo. Materiais sem relação com o item do edital são descartados.
      </Notice>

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

      <Card>
        <form className="grid gap-3 sm:grid-cols-[1fr_180px_180px_auto] sm:items-end">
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
          <Button variant="secondary">Filtrar</Button>
        </form>
        {selected?.kind === "topic" && (
          <div className="mt-4 border-t pt-4">
            <ActionForm action={researchMaterials} submit={`Pesquisar de novo "${selected.title}"`} variant="secondary">
              <input type="hidden" name="nodeId" value={selected.id} />
            </ActionForm>
          </div>
        )}
      </Card>

      {!groups.length ? (
        <Card className="text-sm text-muted">
          Nenhum material ainda. A pesquisa começa sozinha quando você confirma o edital do <Link href={`/app/projects/${project.id}`} className="underline">projeto</Link>.
        </Card>
      ) : (
        groups.map(([g, list]) => (
          <section key={g} className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="text-sm font-medium">
                <Link href={`/app/learn/${list![0].node_id}`} className="hover:underline">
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
  );
}
