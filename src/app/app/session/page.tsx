import { requireProject } from "@/lib/project";
import { SessionRunner } from "./runner";

export const metadata = { title: "Sessão de estudo" };

export default async function SessionPage({ searchParams }: { searchParams: Promise<{ materia?: string; tamanho?: string; modo?: string }> }) {
  await requireProject();
  const { materia, tamanho, modo } = await searchParams;
  return (
    <div className="space-y-6 py-2">
      <SessionRunner subjectId={materia} size={Number(tamanho) || 10} errorsOnly={modo === "erros"} />
    </div>
  );
}
