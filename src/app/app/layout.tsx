import Link from "next/link";
import { Logo } from "@/components/logo";
import { MobileNav, NavLinks } from "@/components/nav";
import { Badge } from "@/components/ui";
import { logoutAction, toggleTheme } from "@/lib/actions/auth";
import { setActiveProject } from "@/lib/actions/projects";
import { aiEnabled } from "@/lib/ai/provider";
import { requireUser } from "@/lib/auth";
import { getActiveProject, listProjects } from "@/lib/project";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [projects, active] = await Promise.all([listProjects(user.id), getActiveProject(user.id)]);
  const ai = aiEnabled();

  const sidebar = (
    <div className="flex h-full flex-col gap-5">
      {projects.length > 0 && (
        <form action={setActiveProject}>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted" htmlFor="proj">
            Projeto
          </label>
          <div className="flex gap-1">
            {/* key: defaultValue só vale na criação; trocar de projeto recria o campo com o valor novo */}
            <select key={active?.id} id="proj" name="projectId" defaultValue={active?.id} className="h-8 min-w-0 flex-1 rounded-md border bg-surface px-2 text-sm">
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button className="rounded-md border px-2 text-xs text-muted hover:text-fg">Ir</button>
          </div>
        </form>
      )}
      <NavLinks />
      <div className="mt-auto space-y-3 text-xs text-muted">
        {ai && (
          <div title="Recursos de IA habilitados no servidor">
            <Badge tone="good">IA ativa</Badge>
          </div>
        )}
        <div className="truncate">{user.email}</div>
        <div className="flex gap-3">
          <form action={toggleTheme}>
            <button className="hover:text-fg">Alternar tema</button>
          </form>
          <form action={logoutAction}>
            <button className="hover:text-fg">Sair</button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr] print:block">
      <aside className="sticky top-0 hidden h-screen overflow-y-auto border-r bg-surface px-3 py-4 lg:block print:hidden">
        <Link href="/app" className="mb-6 block px-1">
          <Logo small />
        </Link>
        {sidebar}
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-surface px-4 lg:hidden print:hidden">
        <Link href="/app">
          <Logo small />
        </Link>
        <MobileNav>{sidebar}</MobileNav>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-8">{children}</main>
    </div>
  );
}
