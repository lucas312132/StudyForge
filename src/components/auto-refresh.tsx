"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Atualiza a página periodicamente enquanto um processamento em segundo plano está em andamento. */
export function AutoRefresh({ ms = 2000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), ms);
    return () => clearInterval(t);
  }, [router, ms]);
  return null;
}
