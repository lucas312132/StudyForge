import { X } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { one } from "@/lib/db";
import { requireProject } from "@/lib/project";
import { SessionRunner } from "./runner";

export const metadata = { title: "Sessão de estudo" };

export default async function SessionPage({ searchParams }: { searchParams: Promise<{ materia?: string; tamanho?: string; modo?: string }> }) {
  const { user, project } = await requireProject();
  const { materia, tamanho, modo } = await searchParams;
  const subject = materia && /^[0-9a-f-]{36}$/.test(materia) ? await one<{ title: string }>(`SELECT title FROM syllabus_nodes WHERE id=$1 AND user_id=$2`, [materia, user.id]) : null;
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight">Sessão de estudo</h1>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <span className="truncate">{project.name}</span>
            {modo === "erros" && <Badge tone="bad">Só os erros</Badge>}
            {subject && <Badge tone="accent">{subject.title}</Badge>}
          </div>
        </div>
        <Link href="/app" className="flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm text-muted transition hover:text-fg" title="Sair da sessão (o que você já respondeu fica salvo)">
          <X className="size-4" aria-hidden /> Sair
        </Link>
      </div>
      <SessionRunner subjectId={materia} size={Number(tamanho) || 10} errorsOnly={modo === "erros"} />
    </div>
  );
}
