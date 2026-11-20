"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cx } from "./ui";

const ITEMS = [
  { href: "/app", label: "Painel" },
  { href: "/app/session", label: "Sessão de estudo" },
  { href: "/app/aprovacao", label: "Raio-X da aprovação" },
  { href: "/app/projects", label: "Projetos e edital" },
  { href: "/app/plan", label: "Planejamento" },
  { href: "/app/study", label: "Sala de estudos" },
  { href: "/app/library", label: "Biblioteca" },
  { href: "/app/questions", label: "Questões" },
  { href: "/app/simulados", label: "Simulados" },
  { href: "/app/reviews", label: "Revisões" },
  { href: "/app/erros", label: "Caderno de erros" },
  { href: "/app/flashcards", label: "Flashcards" },
  { href: "/app/reports", label: "Desempenho" },
  { href: "/app/settings", label: "Configurações" },
];

export function NavLinks() {
  const path = usePathname();
  const active = (h: string) => (h === "/app" ? path === "/app" : path.startsWith(h));
  return (
    <nav className="space-y-0.5" aria-label="Navegação principal">
      {ITEMS.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={active(i.href) ? "page" : undefined}
          className={cx("block rounded-md px-2.5 py-1.5 text-sm transition", active(i.href) ? "bg-surface-2 font-medium text-fg" : "text-muted hover:bg-surface-2 hover:text-fg")}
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
