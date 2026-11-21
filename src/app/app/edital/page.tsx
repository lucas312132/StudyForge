import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getActiveProject } from "@/lib/project";

/** Atalho do menu: abre o edital verticalizado do projeto ativo (ou a lista, se ainda não há projeto). */
export default async function EditalShortcut() {
  const user = await requireUser();
  const p = await getActiveProject(user.id);
  redirect(p ? `/app/projects/${p.id}` : "/app/projects");
}
