import { FileText, ListTree, Search } from "lucide-react";
import Link from "next/link";
import { Badge, Card, Empty, inputCls, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { getActiveProject } from "@/lib/project";
import { normalize } from "@/lib/text";

export const metadata = { title: "Pesquisar" };

/** Busca do cabeçalho: disciplinas, assuntos e materiais do projeto ativo, sem diferenciar acentos. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser();
  const project = await getActiveProject(user.id);
  const term = ((await searchParams).q ?? "").trim().slice(0, 100);
  const needle = normalize(term);
  const [nodes, materials] =
    project && needle
      ? await Promise.all([
          q<{ id: string; title: string; kind: string; parent: string | null }>(
            `SELECT n.id, n.title, n.kind, p.title parent FROM syllabus_nodes n LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
             WHERE n.project_id=$1 AND n.user_id=$2 AND n.removed_in_version_id IS NULL ORDER BY n.position`,
            [project.id, user.id],
          ),
          q<{ id: string; title: string; source_name: string; node_id: string; node: string }>(
            `SELECT m.id, m.title, m.source_name, m.node_id, n.title node FROM materials m JOIN syllabus_nodes n ON n.id=m.node_id
             WHERE m.project_id=$1 AND m.user_id=$2 AND n.removed_in_version_id IS NULL LIMIT 3000`,
            [project.id, user.id],
          ),
        ])
      : [[], []];
  const hit = (s: string) => normalize(s).includes(needle);
  const foundNodes = nodes.filter((n) => hit(n.title)).slice(0, 40);
  const foundMaterials = materials.filter((m) => hit(m.title) || hit(m.node)).slice(0, 40);

  return (
    <>
      <PageHeader title="Pesquisar" subtitle={project ? `No projeto ${project.name}` : "Crie um projeto para pesquisar no seu edital."} />
      <form className="mb-6 max-w-xl" role="search">
        <label className="relative block">
          <span className="sr-only">Pesquisar</span>
          <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted" strokeWidth={1.8} aria-hidden />
          <input name="q" type="search" defaultValue={term} autoFocus placeholder="Disciplina, assunto ou material" className={`${inputCls} h-11 rounded-full pl-11`} />
        </label>
      </form>
      {!needle ? null : !foundNodes.length && !foundMaterials.length ? (
        <Empty title={`Nada encontrado para "${term}"`} icon={<Search className="size-5" />}>
          A busca olha os nomes das disciplinas e assuntos do edital verticalizado e os materiais da biblioteca do projeto ativo.
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-6">
            <h2 className="mb-3 flex items-center gap-2 font-medium">
              <ListTree className="size-[18px] text-accent-2" strokeWidth={1.8} /> No edital <span className="text-sm font-normal text-muted">{foundNodes.length}</span>
            </h2>
            <ul className="divide-y divide-border/60">
              {foundNodes.map((n) => (
                <li key={n.id}>
                  <Link href={`/app/learn/${n.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-accent-2">
                    <span className="min-w-0">
                      <span className="block truncate">{n.title}</span>
                      {n.parent && <span className="block truncate text-xs text-muted">{n.parent}</span>}
                    </span>
                    <Badge tone={n.kind === "subject" ? "accent" : "neutral"}>{n.kind === "subject" ? "Disciplina" : n.kind === "topic" ? "Assunto" : "Subassunto"}</Badge>
                  </Link>
                </li>
              ))}
              {!foundNodes.length && <li className="py-2.5 text-sm text-muted">Nenhum item do edital.</li>}
            </ul>
          </Card>
          <Card className="p-6">
            <h2 className="mb-3 flex items-center gap-2 font-medium">
              <FileText className="size-[18px] text-blue" strokeWidth={1.8} /> Na biblioteca <span className="text-sm font-normal text-muted">{foundMaterials.length}</span>
            </h2>
            <ul className="divide-y divide-border/60">
              {foundMaterials.map((m) => (
                <li key={m.id}>
                  <Link href={`/app/library?node=${m.node_id}`} className="block py-2.5 text-sm hover:text-accent-2">
                    <span className="block truncate">{m.title}</span>
                    <span className="block truncate text-xs text-muted">
                      {m.source_name} · {m.node}
                    </span>
                  </Link>
                </li>
              ))}
              {!foundMaterials.length && <li className="py-2.5 text-sm text-muted">Nenhum material.</li>}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}
