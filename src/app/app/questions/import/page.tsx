import { PageHeader } from "@/components/ui";
import { loadRules } from "@/lib/learning/approval";
import { requireProject } from "@/lib/project";
import { PastExamImporter } from "./importer";

export const metadata = { title: "Importar prova anterior" };

export default async function ImportPastExamPage() {
  const { project } = await requireProject();
  const rules = await loadRules(project.id);
  return (
    <div className="mx-auto max-w-4xl space-y-5 animate-in">
      <PageHeader
        title="Importar prova anterior"
        subtitle="Envie uma prova que você baixou (o site da banca costuma publicar provas e gabaritos) e o gabarito oficial. As questões ficam só na sua conta, marcadas como “Prova oficial” com a fonte que você informar."
      />
      <PastExamImporter banca={rules.banca} />
    </div>
  );
}
