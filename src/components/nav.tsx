"use client";

import {
  BookOpen,
  CalendarDays,
  ChartLine,
  ClipboardCheck,
  FolderKanban,
  Gauge,
  Layers,
  LayoutDashboard,
  Library,
  ListTree,
  Menu,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  CircleQuestionMark,
  RotateCcw,
  Settings,
  Timer,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SHOW_EXTRAS } from "@/lib/features";
import { cx } from "./ui";

type Item = { href: string; label: string; icon: LucideIcon; extra?: boolean };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Workspace",
    items: [
      { href: "/app", label: "Painel", icon: LayoutDashboard },
      { href: "/app/projects", label: "Projetos de estudo", icon: FolderKanban },
      { href: "/app/plan", label: "Planejamento", icon: CalendarDays },
      { href: "/app/aprovacao", label: "Raio-X da aprovação", icon: Gauge, extra: true },
    ],
  },
  {
    title: "Aprendizado",
    items: [
      { href: "/app/session", label: "Sessão de estudo", icon: Timer },
      { href: "/app/edital", label: "Edital verticalizado", icon: ListTree },
      { href: "/app/study", label: "Sala de estudos", icon: BookOpen, extra: true },
      { href: "/app/library", label: "Biblioteca", icon: Library },
      { href: "/app/questions", label: "Questões", icon: CircleQuestionMark },
      { href: "/app/simulados", label: "Simulados", icon: ClipboardCheck, extra: true },
      { href: "/app/reviews", label: "Revisões", icon: RotateCcw },
      { href: "/app/flashcards", label: "Flashcards", icon: Layers, extra: true },
      { href: "/app/erros", label: "Caderno de erros", icon: NotebookPen },
    ],
  },
  {
    title: "Sistema",
    items: [
      { href: "/app/reports", label: "Desempenho", icon: ChartLine, extra: true },
      { href: "/app/settings", label: "Configurações", icon: Settings },
    ],
  },
].map((g) => ({ ...g, items: g.items.filter((i) => SHOW_EXTRAS || !i.extra) }));

/** A lista de projetos é "Projetos"; a página de um projeto (e o atalho /app/edital) é o edital verticalizado dele. */
function isActive(href: string, path: string) {
  if (href === "/app") return path === "/app";
  if (href === "/app/projects") return path === "/app/projects" || /^\/app\/projects\/[^/]+\/(import|review)/.test(path);
  if (href === "/app/edital") return path === "/app/edital" || /^\/app\/projects\/[^/]+$/.test(path);
  return path.startsWith(href);
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // Realce roxo medido no item ativo; até medir (ou com o menu escondido), o próprio item pinta o fundo.
  const [mark, setMark] = useState<{ top: number; height: number; moved: boolean } | null>(null);
  const measure = () => {
    const a = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    setMark((m) => (a?.offsetHeight ? { top: a.offsetTop, height: a.offsetHeight, moved: m != null } : null));
  };
  useLayoutEffect(measure, [path]);
  useEffect(() => {
    const ro = new ResizeObserver(measure);
    if (nav.current) ro.observe(nav.current);
    return () => ro.disconnect();
  }, []);
  return (
    <nav ref={nav} className="relative space-y-5" aria-label="Navegação principal">
      {mark && (
        <span
          aria-hidden
          className={cx("absolute inset-x-0 top-0 rounded-xl bg-accent shadow-[0_8px_20px_-10px] shadow-accent", mark.moved && "nav-indicator")}
          style={{ transform: `translateY(${mark.top}px)`, height: mark.height }}
        />
      )}
      {GROUPS.map((g) => (
        <div key={g.title}>
          <div className="mb-1.5 px-3 text-[11px] font-medium tracking-[0.08em] text-muted/80 uppercase group-data-[collapsed=true]/sb:invisible">{g.title}</div>
          <div className="space-y-0.5">
            {g.items.map((i) => {
              const on = isActive(i.href, path);
              return (
                <Link
                  key={i.href}
                  href={i.href}
                  onClick={onNavigate}
                  title={i.label}
                  aria-current={on ? "page" : undefined}
                  className={cx(
                    "relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors",
                    on ? cx("font-medium text-accent-fg", !mark && "bg-accent") : "text-muted hover:bg-surface hover:text-fg",
                  )}
                >
                  <i.icon className="size-[18px] shrink-0" strokeWidth={1.8} aria-hidden />
                  <span className="truncate group-data-[collapsed=true]/sb:sr-only">{i.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

/** Menu lateral do desktop. Recolhido fica só com ícones; a escolha vale nas próximas visitas (cookie). */
export function Sidebar({ collapsed: initial, top, footer }: { collapsed: boolean; top: React.ReactNode; footer: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(initial);
  const toggle = () => {
    setCollapsed((c) => {
      document.cookie = `sf_sidebar=${c ? "open" : "collapsed"}; path=/; max-age=31536000; samesite=lax`;
      return !c;
    });
  };
  return (
    <aside
      data-collapsed={collapsed}
      className={cx(
        "group/sb sticky top-[84px] hidden h-[calc(100dvh-100px)] shrink-0 flex-col overflow-y-auto rounded-3xl border bg-sidebar p-3 transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:flex print:hidden",
        collapsed ? "w-[76px]" : "w-[232px]",
      )}
    >
      <div className="group-data-[collapsed=true]/sb:hidden">{top}</div>
      <div className="mt-4 flex-1">
        <NavLinks />
      </div>
      <div className="mt-6 space-y-3">{footer}</div>
      <button
        onClick={toggle}
        className="mt-3 flex h-9 items-center gap-3 rounded-xl px-3 text-xs text-muted transition-colors hover:bg-surface hover:text-fg"
        aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
        title={collapsed ? "Expandir menu" : "Recolher menu"}
      >
        {collapsed ? <PanelLeftOpen className="size-[18px] shrink-0" strokeWidth={1.8} /> : <PanelLeftClose className="size-[18px] shrink-0" strokeWidth={1.8} />}
        <span className="group-data-[collapsed=true]/sb:sr-only">Recolher menu</span>
      </button>
    </aside>
  );
}

/** Menu do celular e tablet: gaveta que entra pela esquerda. */
export function MobileNav({ top, footer }: { top: React.ReactNode; footer: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className="lg:hidden">
      <button onClick={() => setOpen(true)} aria-expanded={open} aria-label="Abrir menu" className="flex size-10 items-center justify-center rounded-full border bg-surface text-muted hover:text-fg">
        <Menu className="size-5" strokeWidth={1.8} />
      </button>
      <div className={cx("fixed inset-0 z-50 transition-[visibility] duration-300", open ? "visible" : "invisible")} aria-hidden={!open}>
        <div className={cx("absolute inset-0 bg-black/60 transition-opacity duration-300", open ? "opacity-100" : "opacity-0")} onClick={() => setOpen(false)} />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className={cx(
            "group/sb absolute inset-y-0 left-0 flex w-[min(300px,86vw)] flex-col overflow-y-auto border-r bg-sidebar p-4 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
            open ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <button onClick={() => setOpen(false)} aria-label="Fechar menu" className="mb-3 ml-auto flex size-9 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-fg">
            <X className="size-5" strokeWidth={1.8} />
          </button>
          {top}
          <div className="mt-4 flex-1">{open && <NavLinks onNavigate={() => setOpen(false)} />}</div>
          <div className="mt-6 space-y-3">{footer}</div>
        </div>
      </div>
    </div>
  );
}
