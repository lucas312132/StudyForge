"use client";

import { Button } from "./ui";

/** Botão de envio que pede confirmação antes de ações irreversíveis. */
export function ConfirmButton({ message, children, className }: { message: string; children: React.ReactNode; className?: string }) {
  return (
    <Button variant="danger" className={className} onClick={(e) => !confirm(message) && e.preventDefault()}>
      {children}
    </Button>
  );
}
