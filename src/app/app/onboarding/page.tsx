import { ActionForm } from "@/components/action-form";
import { SettingsFields, type SettingsRow } from "@/components/settings-fields";
import { Card, PageHeader } from "@/components/ui";
import { saveSettings } from "@/lib/actions/study";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";

export const metadata = { title: "Bem-vindo" };

export default async function Onboarding() {
  const user = await requireUser();
  const s = (await one<SettingsRow>(`SELECT * FROM user_settings WHERE user_id=$1`, [user.id]))!;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={`Olá, ${user.name.split(" ")[0]}`} subtitle="Conte como é a sua rotina. Usamos isso para montar um plano possível — você pode mudar depois." />
      <Card>
        <ActionForm action={saveSettings} submit="Continuar">
          <input type="hidden" name="onboarding" value="1" />
          <SettingsFields s={s} />
        </ActionForm>
      </Card>
    </div>
  );
}
