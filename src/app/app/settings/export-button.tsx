"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui";
import { exportMyData } from "@/lib/actions/study";

/** Portabilidade (LGPD): baixa todos os seus dados em JSON. */
export function ExportButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="secondary"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const json = await exportMyData();
          const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
          const a = Object.assign(document.createElement("a"), { href: url, download: `studyforge-dados-${new Date().toISOString().slice(0, 10)}.json` });
          a.click();
          URL.revokeObjectURL(url);
        })
      }
    >
      {pending ? "Preparando…" : "Baixar meus dados (JSON)"}
    </Button>
  );
}
