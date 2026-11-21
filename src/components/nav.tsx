"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { SHOW_EXTRAS } from "@/lib/features";
import { cx } from "./ui";

const ITEMS = [
  { href: "/app", label: "Painel" },
  { href: "/app/session", label: "Sessão de estudo" },
  { href: "/app/aprovacao", label: "Raio-X da aprovação", extra: true },
  { href: "/app/projects", label: "Edital verticalizado" },
  { href: "/app/plan", label: "Planejamento" },
  { href: "/app/study", label: "Sala de estudos", extra: true },
  { href: "/app/library", label: "Biblioteca" },
  { href: "/app/questions", label: "Questões" },
  { href: "/app/simulados", label: "Simulados", extra: true },
  { href: "/app/reviews", label: "Revisões" },
  { href: "/app/erros", label: "Caderno de erros" },
  { href: "/app/flashcards", label: "Flashcards", extra: true },
  { href: "/app/reports", label: "Desempenho", extra: true },
  { href: "/app/settings", label: "Configurações" },
].filter((i) => SHOW_EXTRAS || !("extra" in i));

export function NavLinks() {
  const path = usePathname();
  const active = (h: string) => (h === "/app" ? path === "/app" : path.startsWith(h));
  const nav = useRef<HTMLElement>(null);
  // Posição do realce, medida no item ativo; até medir, o próprio item pinta o fundo.
  const [mark, setMark] = useState<{ top: number; height: number; moved: boolean } | null>(null);
  useLayoutEffect(() => {
    const a = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    // Menu escondido (offsetHeight 0, ex.: barra lateral no celular): o item ativo pinta o próprio fundo.
    setMark((m) => (a?.offsetHeight ? { top: a.offsetTop, height: a.offsetHeight, moved: m != null } : null));
  }, [path]);
  return (
    <nav ref={nav} className="relative space-y-0.5" aria-label="Navegação principal">
      {mark && (
        <span
          aria-hidden
          className={cx("absolute inset-x-0 top-0 rounded-md bg-surface-2", mark.moved && "nav-indicator")}
          style={{ transform: `translateY(${mark.top}px)`, height: mark.height }}
        />
      )}
      {ITEMS.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={active(i.href) ? "page" : undefined}
          className={cx(
            "relative block rounded-md px-2.5 py-1.5 text-sm transition-colors",
            active(i.href) ? cx("font-medium text-fg", !mark && "bg-surface-2") : "text-muted hover:bg-surface-2/60 hover:text-fg",
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

export function MobileNav({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  return (
    <div className="lg:hidden">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="rounded-md border px-2.5 py-1 text-sm">
        Menu
      </button>
      {open && (
        <div key={path} className="fixed inset-x-0 top-14 z-40 border-b bg-surface p-3 shadow-lg" onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}
