"use client";

import { useActionState, type ReactNode } from "react";
import { Button, cx } from "./ui";

export type ActionState = { error?: string; ok?: string } | null;
type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

/** Formulário ligado a uma Server Action, com estado de envio e mensagens de erro/sucesso acessíveis. */
export function ActionForm({ action, children, submit, className, variant }: { action: Action; children?: ReactNode; submit: string; className?: string; variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className={cx("space-y-4", className)}>
      {children}
      {state?.error && (
        <p role="alert" className="text-sm text-bad">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-sm text-good">
          {state.ok}
        </p>
      )}
      <Button type="submit" disabled={pending} variant={variant}>
        {pending ? "Aguarde…" : submit}
      </Button>
    </form>
  );
}
