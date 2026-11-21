import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Field, inputCls } from "@/components/ui";
import { signupAction } from "@/lib/actions/auth";

export const metadata = { title: "Criar conta" };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-lg font-semibold">Criar conta</h1>
      <p className="mb-5 text-sm text-muted">Comece enviando o edital da sua prova.</p>
      <ActionForm action={signupAction} submit="Criar conta" className="[&>button]:w-full">
        <Field label="Nome">
          <input name="name" required autoComplete="name" className={inputCls} />
        </Field>
        <Field label="E-mail">
          <input name="email" type="email" required autoComplete="email" className={inputCls} />
        </Field>
        <Field label="Senha" hint="Mínimo de 8 caracteres.">
          <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputCls} />
        </Field>
        <label className="flex items-start gap-2 text-sm text-muted">
          <input type="checkbox" name="consent" required className="mt-1" />
          <span>
            Li e aceito a{" "}
            <Link href="/privacy" className="text-accent-2 underline" target="_blank">
              política de privacidade
            </Link>{" "}
            (LGPD).
          </span>
        </label>
      </ActionForm>
      <p className="mt-5 text-center text-sm text-muted">
        Já tem conta?{" "}
        <Link href="/login" className="text-accent-2">
          Entrar
        </Link>
      </p>
    </>
  );
}
