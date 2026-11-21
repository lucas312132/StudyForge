"use client";

import { initials } from "@/lib/text";
import { Bell, LogOut, Moon, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Notification } from "@/lib/notifications";
import { cx } from "./ui";

export const roundBtn = "flex size-11 items-center justify-center rounded-full border bg-surface text-muted transition hover:text-fg active:scale-95";

/** Abre/fecha um painel ancorado; fecha com clique fora, Esc e troca de página. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => (document.removeEventListener("mousedown", onDown), document.removeEventListener("keydown", onKey));
  }, [open]);
  return { open, setOpen, ref };
}

const panel = "pop-in absolute right-0 top-[calc(100%+10px)] z-50 w-[min(360px,calc(100vw-2rem))] rounded-2xl border bg-surface p-2 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)]";
const dot = { accent: "bg-accent-2", good: "bg-good", warn: "bg-warn", bad: "bg-bad" };

export function NotificationButton({ items }: { items: Notification[] }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Notificações${items.length ? ` (${items.length})` : ""}`} className={roundBtn}>
        <Bell className="size-[18px]" strokeWidth={1.8} />
        {items.length > 0 && <span className="absolute top-2.5 right-3 size-2 rounded-full bg-bad ring-2 ring-surface" />}
      </button>
      {open && (
        <div className={panel} role="dialog" aria-label="Notificações">
          <div className="px-3 pt-2 pb-1 text-sm font-medium">Notificações</div>
          {items.length ? (
            <ul>
              {items.map((n) => (
                <li key={n.id}>
                  <Link href={n.href} className="flex gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors hover:bg-surface-2">
                    <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", dot[n.tone])} />
                    <span className="text-pretty">{n.text}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 pt-1 pb-3 text-sm text-muted">Nada pedindo atenção agora.</p>
          )}
        </div>
      )}
    </div>
  );
}


export function UserMenu({ name, email, logout, theme }: { name: string; email: string; logout: (fd: FormData) => void; theme: { dark: boolean; toggle: () => void } }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Conta" className="flex size-11 items-center justify-center rounded-full bg-gradient-to-br from-accent to-accent-2 text-sm font-semibold text-accent-fg ring-2 ring-border transition active:scale-95">
        {initials(name)}
      </button>
      {open && (
        <div className={cx(panel, "w-64")} role="dialog" aria-label="Conta">
          <div className="px-3 py-2">
            <div className="truncate text-sm font-medium">{name}</div>
            <div className="truncate text-xs text-muted">{email}</div>
          </div>
          <Link href="/app/settings" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-surface-2">
            <Settings className="size-4 text-muted" strokeWidth={1.8} /> Configurações
          </Link>
          <form action={theme.toggle}>
            <button className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-surface-2">
              {theme.dark ? <Sun className="size-4 text-muted" strokeWidth={1.8} /> : <Moon className="size-4 text-muted" strokeWidth={1.8} />}
              {theme.dark ? "Usar tema claro" : "Usar tema escuro"}
            </button>
          </form>
          <form action={logout}>
            <button className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-bad hover:bg-bad/10">
              <LogOut className="size-4" strokeWidth={1.8} /> Sair
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
