import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Field, inputCls } from "@/components/ui";
import { loginAction } from "@/lib/actions/auth";

export const metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-5 text-lg font-semibold">Entrar</h1>
      <ActionForm action={loginAction} submit="Entrar" className="[&>button]:w-full">
        <Field label="E-mail">
          <input name="email" type="email" required autoComplete="email" className={inputCls} />
        </Field>
        <Field label="Senha">
          <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
        </Field>
      </ActionForm>
      <div className="mt-5 flex justify-between text-sm">
        <Link href="/forgot" className="text-muted hover:text-fg">
          Esqueci a senha
        </Link>
        <Link href="/signup" className="text-accent-2">
          Criar conta
        </Link>
      </div>
    </>
  );
}
