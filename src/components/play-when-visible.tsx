"use client";

import { useEffect, useRef } from "react";

/** Segura as animações de dentro (classe vt-wait) até o bloco aparecer na tela. Sem JS, elas tocam normalmente. */
export function PlayWhenVisible({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver(
      ([e]) => {
        el.classList.toggle("vt-wait", !e.isIntersecting);
        if (e.isIntersecting) io.disconnect();
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref}>{children}</div>;
}
