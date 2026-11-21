import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Card, Notice, PageHeader } from "@/components/ui";
import { uploadEdital } from "@/lib/actions/projects";
import { aiEnabled } from "@/lib/ai/provider";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { EDITAL_AI_PER_MONTH, editalAiUsedThisMonth } from "@/lib/edital/analyze";
import { ownedProject } from "@/lib/project";

export const metadata = { title: "Importar edital" };

export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const project = await ownedProject(user.id, id);
  if (!project) notFound();
  const confirmed = await one(`SELECT 1 FROM edital_versions WHERE project_id=$1 AND status='confirmed'`, [id]);
  const ai = aiEnabled("EditalAnalyzer");
  const aiLeft = ai ? Math.max(0, EDITAL_AI_PER_MONTH - (await editalAiUsedThisMonth(user.id))) : 0;
  return (
    <>
      <PageHeader
        title={confirmed ? "Enviar edital retificado" : "Importar edital"}
        subtitle={confirmed ? "As alterações serão comparadas com a versão atual. Seu histórico de estudo é preservado." : `Projeto: ${project.name}`}
      />
      <Card className="max-w-xl">
        <ActionForm action={uploadEdital} submit="Enviar e analisar">
          <input type="hidden" name="projectId" value={id} />
          <label className="block rounded-lg border border-dashed p-6 text-center text-sm">
            <span className="mb-2 block font-medium">Arquivo do edital</span>
            <input type="file" name="file" required accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" className="mx-auto block text-sm" />
            <span className="mt-2 block text-xs text-muted">{aiLeft ? "PDF (inclusive digitalizado), DOCX, TXT ou imagem (PNG/JPG)." : "PDF com texto selecionável, DOCX, TXT ou imagem (PNG/JPG)."} Até {process.env.MAX_UPLOAD_MB || 20} MB.</span>
          </label>
          {ai && (
            <p className="text-sm text-muted">
              Leituras por IA restantes este mês: {aiLeft} de {EDITAL_AI_PER_MONTH}.{!aiLeft && " Este edital será lido automaticamente, sem IA, e você confere tudo antes de confirmar."}
            </p>
          )}
          {!aiLeft && (
            <Notice>
              A estrutura é extraída automaticamente (funciona melhor com editais no formato &quot;DISCIPLINA: 1 Assunto. 2 Assunto…&quot;) e você confere tudo antes de confirmar. Se o PDF for uma digitalização sem texto, envie imagens das páginas: elas passam por OCR.
            </Notice>
          )}
        </ActionForm>
      </Card>
    </>
  );
}
