"use client";

import { Button } from "./ui";

/** Botão de envio que pede confirmação antes de ações irreversíveis. `plain`: só o className passado (botão de ícone). */
export function ConfirmButton({ message, children, className, plain }: { message: string; children: React.ReactNode; className?: string; plain?: boolean }) {
  const ask = (e: React.MouseEvent) => !confirm(message) && e.preventDefault();
  return plain ? (
    <button className={className} onClick={ask}>
      {children}
    </button>
  ) : (
    <Button variant="danger" className={className} onClick={ask}>
      {children}
    </Button>
  );
}
