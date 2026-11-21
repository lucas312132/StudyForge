import { initials } from "@/lib/text";
import { ArrowRight, Moon, Search, Settings, Sparkles, Sun } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { NotificationButton, roundBtn, UserMenu } from "@/components/header-controls";
import { Logo } from "@/components/logo";
import { MobileNav, Sidebar } from "@/components/nav";
import { cx } from "@/components/ui";
import { logoutAction, toggleTheme } from "@/lib/actions/auth";
import { setActiveProject } from "@/lib/actions/projects";
import { aiEnabled } from "@/lib/ai/provider";
import { requireUser } from "@/lib/auth";
import { getNotifications } from "@/lib/notifications";
import { getActiveProject, listProjects } from "@/lib/project";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [projects, active, jar] = await Promise.all([listProjects(user.id), getActiveProject(user.id), cookies()]);
  const notifications = await getNotifications(user.id, active);
  const ai = aiEnabled();
  const dark = jar.get("sf_theme")?.value !== "light";

  // Renderizado no menu lateral e na gaveta do celular: cada um com o próprio id.
  const top = (id: string) =>
    projects.length > 0 && (
    <form action={setActiveProject} className="rounded-2xl bg-surface-2 p-2.5">
      <label className="mb-1.5 block px-1 text-[11px] font-medium tracking-[0.08em] text-muted/80 uppercase" htmlFor={id}>
        Projeto ativo
      </label>
      <div className="flex gap-1.5">
        {/* key: defaultValue só vale na criação; trocar de projeto recria o campo com o valor novo */}
        <select key={active?.id} id={id} name="projectId" defaultValue={active?.id} className="h-9 min-w-0 flex-1 rounded-xl border bg-surface px-2.5 text-sm">
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button aria-label="Trocar para o projeto escolhido" className="flex size-9 shrink-0 items-center justify-center rounded-xl border bg-surface text-muted hover:text-fg">
          <ArrowRight className="size-4" strokeWidth={1.8} />
        </button>
      </div>
    </form>
  );

  const footer = (
    <>
      {ai && (
        <div className="flex items-center gap-3 rounded-2xl bg-good/10 px-3 py-2.5 text-good" title="Leitura de editais por IA ligada no servidor">
          <Sparkles className="size-[18px] shrink-0" strokeWidth={1.8} aria-hidden />
          <div className="min-w-0 group-data-[collapsed=true]/sb:hidden">
            <div className="text-sm font-medium">IA ativa</div>
            <div className="truncate text-[11px] text-good/80">Leitura de editais</div>
          </div>
        </div>
      )}
      <div className="flex items-center gap-3 px-1">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/20 text-xs font-semibold text-accent-2">{initials(user.name)}</span>
        <div className="min-w-0 group-data-[collapsed=true]/sb:hidden">
          <div className="truncate text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-muted">{user.email}</div>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen print:block">
      <a href="#conteudo" className="sr-only z-50 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-fg focus:not-sr-only focus:fixed focus:top-4 focus:left-4">
        Pular para o conteúdo
      </a>
      <header className="sticky top-0 z-40 flex h-[76px] items-center gap-3 bg-bg/85 px-4 backdrop-blur-md sm:px-6 print:hidden">
        <div className="flex items-center gap-3 lg:w-[232px]">
          <MobileNav top={top("proj-m")} footer={footer} />
          <Link href="/app" aria-label="Painel">
            <Logo />
          </Link>
        </div>
        <form action="/app/search" role="search" className="mx-auto hidden w-full max-w-xl md:block">
          <label className="relative block">
            <span className="sr-only">Pesquisar</span>
            <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted" strokeWidth={1.8} aria-hidden />
            <input
              name="q"
              type="search"
              placeholder="Pesquisar disciplinas, assuntos e materiais"
              className="h-11 w-full rounded-full border bg-surface pr-4 pl-11 text-sm placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </label>
        </form>
        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <Link href="/app/search" aria-label="Pesquisar" className={cx(roundBtn, "md:hidden")}>
            <Search className="size-[18px]" strokeWidth={1.8} />
          </Link>
          <form action={toggleTheme} className="hidden items-center gap-1 rounded-full border bg-surface p-1 sm:flex" aria-label="Tema">
            {[
              { on: !dark, icon: Sun, label: "Tema claro" },
              { on: dark, icon: Moon, label: "Tema escuro" },
            ].map(({ on, icon: Icon, label }) => (
              <button
                key={label}
                type={on ? "button" : "submit"}
                aria-pressed={on}
                aria-label={label}
                title={label}
                className={cx("flex size-9 items-center justify-center rounded-full transition", on ? "bg-accent text-accent-fg" : "text-muted hover:text-fg")}
              >
                <Icon className="size-[18px]" strokeWidth={1.8} />
              </button>
            ))}
          </form>
          <NotificationButton items={notifications} />
          <Link href="/app/settings" aria-label="Configurações" className={cx(roundBtn, "hidden sm:flex")}>
            <Settings className="size-[18px]" strokeWidth={1.8} />
          </Link>
          <UserMenu name={user.name} email={user.email} logout={logoutAction} theme={{ dark, toggle: toggleTheme }} />
        </div>
      </header>
      <div className="flex gap-6 px-4 pb-6 sm:px-6">
        <Sidebar collapsed={jar.get("sf_sidebar")?.value === "collapsed"} top={top("proj")} footer={footer} />
        <main id="conteudo" tabIndex={-1} className="min-w-0 flex-1 pt-2 outline-none">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
