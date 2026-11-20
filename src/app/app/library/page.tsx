import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { MATCH, MaterialList, type MaterialRow } from "@/components/materials";
import { NodeSelect } from "@/components/node-select";
import { Button, Card, Field, inputCls, Notice, PageHeader } from "@/components/ui";
import { researchMaterials } from "@/lib/actions/study";
import { q } from "@/lib/db";
import { nodeOptions, requireProject } from "@/lib/project";

export const metadata = { title: "Biblioteca" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ node?: string; level?: string }> }) {
  const { user, project } = await requireProject();
  const f = await searchParams;
  const nodeId = f.node && /^[0-9a-f-]{36}$/.test(f.node) ? f.node : null;
  const level = f.level && f.level in MATCH ? f.level : null;
  const [nodes, items] = await Promise.all([
    nodeOptions(user.id, project.id),
    q<MaterialRow & { node_id: string; subject: string }>(
      `SELECT m.*, n.title node_title, coalesce(p.title, n.title) subject FROM materials m JOIN syllabus_nodes n ON n.id=m.node_id LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
       WHERE m.user_id=$1 AND m.project_id=$2 AND n.removed_in_version_id IS NULL
         AND ($3::uuid IS NULL OR m.node_id=$3 OR n.parent_id=$3) AND ($4::text IS NULL OR m.match_level=$4)
       ORDER BY coalesce(p.position, n.position), n.position, m.kind LIKE 'Legisla%' DESC, m.match_level='exact' DESC, m.match_score DESC LIMIT 300`,
      [user.id, project.id, nodeId, level],
    ),
  ]);
  const groups = Object.entries(Object.groupBy(items, (m) => (m.subject !== m.node_title ? `${m.subject} › ${m.node_title}` : m.subject)));
  const selected = nodes.find((n) => n.id === nodeId);

  return (
    <div className="space-y-5 animate-in">
      <PageHeader title="Biblioteca" subtitle="Materiais de fontes abertas e oficiais, ligados aos itens do edital, com grau de correspondência e confiabilidade." />
      <Notice>
        A legislação vem do texto oficial atualizado publicado pela Câmara dos Deputados (LegIn); textos de lei são de domínio público (Lei 9.610/98, art. 8º, IV). Os demais materiais vêm de APIs públicas (Wikipédia{process.env.BRAVE_SEARCH_API_KEY ? " e Brave Search" : ""}): nada é copiado de sites pagos ou protegidos, de terceiros guardamos só o link e o resumo.
        Materiais sem relação com o item do edital são descartados.
      </Notice>

      <Card>
        <form className="grid gap-3 sm:grid-cols-[1fr_220px_auto] sm:items-end">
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
          <Button variant="secondary">Filtrar</Button>
        </form>
        {selected?.kind === "topic" && (
          <div className="mt-4 border-t pt-4">
            <ActionForm action={researchMaterials} submit={`Pesquisar materiais para "${selected.title}"`} variant="secondary">
              <input type="hidden" name="nodeId" value={selected.id} />
            </ActionForm>
          </div>
        )}
      </Card>

      {!groups.length ? (
        <Card className="text-sm text-muted">
          Nenhum material ainda. Escolha um assunto acima e pesquise, ou abra o assunto no <Link href={`/app/projects/${project.id}`} className="underline">projeto</Link>.
        </Card>
      ) : (
        groups.map(([g, list]) => (
          <section key={g} className="space-y-2">
            <h2 className="text-sm font-medium">
              <Link href={`/app/learn/${list![0].node_id}`} className="hover:underline">
                {g}
              </Link>
            </h2>
            <MaterialList items={list!} />
          </section>
        ))
      )}
    </div>
  );
}
