import { ActionForm } from "@/components/action-form";
import { Field, inputCls } from "@/components/ui";
import { resetAction } from "@/lib/actions/auth";

export const metadata = { title: "Nova senha" };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <h1 className="mb-5 text-lg font-semibold">Definir nova senha</h1>
      <ActionForm action={resetAction} submit="Salvar senha" className="[&>button]:w-full">
        <input type="hidden" name="token" value={token} />
        <Field label="Nova senha" hint="Mínimo de 8 caracteres.">
          <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputCls} />
        </Field>
      </ActionForm>
    </>
  );
}
