import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Field, inputCls } from "@/components/ui";
import { forgotAction } from "@/lib/actions/auth";

export const metadata = { title: "Recuperar senha" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-lg font-semibold">Recuperar senha</h1>
      <p className="mb-5 text-sm text-muted">Enviaremos um link de redefinição para o seu e-mail.</p>
      <ActionForm action={forgotAction} submit="Enviar link" className="[&>button]:w-full">
        <Field label="E-mail">
          <input name="email" type="email" required className={inputCls} />
        </Field>
      </ActionForm>
      <p className="mt-4 text-xs text-muted">Modo desenvolvimento: sem provedor de e-mail configurado, o link aparece no log do servidor.</p>
      <Link href="/login" className="mt-4 block text-center text-sm text-accent-2">
        Voltar ao login
      </Link>
    </>
  );
}
