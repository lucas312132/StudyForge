import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { Button, Card, inputCls, LinkButton, Notice, PageHeader } from "@/components/ui";
import { changeRole, chooseRole, reprocessVersion } from "@/lib/actions/projects";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import type { Draft } from "@/lib/edital/types";
import { DraftEditor } from "./editor";

export const metadata = { title: "Análise do edital" };

export default async function ReviewPage({ params }: { params: Promise<{ id: string; versionId: string }> }) {
  const { id, versionId } = await params;
  const user = await requireUser();
  // Reinício do servidor (deploy, queda) no meio da leitura deixa a versão parada: depois de 15 min, vira erro e libera o "tentar de novo".
  await one(
    `UPDATE edital_versions SET status='error', error='a leitura foi interrompida porque o servidor reiniciou. Clique em Tentar novamente.'
     WHERE id=$1 AND user_id=$2 AND status IN ('uploaded','processing') AND processing_started_at < now() - interval '15 minutes'`,
    [versionId, user.id],
  );
  const v = await one<{ id: string; version: number; filename: string; status: string; error: string | null; method: string | null; analysis: Draft | null; diff: { added: string[]; removed: string[]; kept: number } | null; ocr_used: boolean; roles: string[] | null; role: string | null }>(
    `SELECT id, version, filename, status, error, method, analysis, diff, ocr_used, roles, role FROM edital_versions WHERE id=$1 AND project_id=$2 AND user_id=$3`,
    [versionId, id, user.id],
  );
  if (!v) notFound();

  return (
    <>
      <PageHeader title="Análise do edital" subtitle={`${v.filename} · versão ${v.version}`} />
      {(v.status === "uploaded" || v.status === "processing") && (
        <Card className="flex items-center gap-3">
          <AutoRefresh />
          {/* Página do edital sendo escaneada */}
          <svg width="28" height="36" viewBox="0 0 28 36" aria-hidden className="shrink-0 overflow-visible">
            <rect x="0.75" y="0.75" width="26.5" height="34.5" rx="3" className="fill-surface-2 stroke-border" strokeWidth="1.5" />
            {[7, 12, 17, 22, 27].map((y, i) => (
              <rect key={y} x="5" y={y} width={i % 2 ? 12 : 18} height="2" rx="1" className="fill-muted/40" />
            ))}
            <rect x="-2" y="2" width="32" height="2" rx="1" className="scan-bar fill-accent" />
          </svg>
          <div>
            <div className="font-medium">Lendo e organizando o edital…</div>
            <div className="text-sm text-muted">Extração de texto, OCR quando necessário e identificação de disciplinas, assuntos, pesos e critérios. Isso pode levar alguns minutos.</div>
          </div>
        </Card>
      )}
      {v.status === "error" && (
        <Card className="space-y-3">
          <Notice tone="bad">Não foi possível analisar o documento: {v.error}</Notice>
          <div className="flex gap-2">
            <form action={reprocessVersion}>
              <input type="hidden" name="versionId" value={v.id} />
              <Button>Tentar novamente</Button>
            </form>
            <LinkButton href={`/app/projects/${id}/import`} variant="secondary">
              Enviar outro arquivo
            </LinkButton>
          </div>
        </Card>
      )}
      {v.status === "choose_role" && v.roles && (
        <Card className="space-y-4">
          <div>
            <h2 className="font-medium">Para qual cargo você vai estudar?</h2>
            <p className="text-sm text-muted">Este edital tem {v.roles.length} cargos com conteúdos diferentes. O edital verticalizado mostra só as disciplinas do seu.</p>
          </div>
          <form action={chooseRole} className="space-y-3">
            <input type="hidden" name="versionId" value={v.id} />
            <select name="role" required defaultValue={v.role ?? ""} className={inputCls} aria-label="Cargo">
              <option value="" disabled>
                Escolha o cargo
              </option>
              {v.roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <Button>Montar o edital deste cargo</Button>
          </form>
        </Card>
      )}
      {(v.status === "review" || v.status === "error") && v.role && (v.roles?.length ?? 0) > 1 && (
        <form action={changeRole} className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
          <input type="hidden" name="versionId" value={v.id} />
          <span>
            Cargo: <span className="text-fg">{v.role}</span>
          </span>
          <Button variant="ghost" className="h-7 px-2 text-xs">
            Trocar cargo{v.method === "ai" && " (usa 1 leitura por IA)"}
          </Button>
        </form>
      )}
      {v.status === "review" && v.analysis && <DraftEditor versionId={v.id} initial={v.analysis} diff={v.diff} method={v.method ?? "heuristic"} />}
      {(v.status === "confirmed" || v.status === "superseded") && (
        <Card className="space-y-3">
          <Notice tone="good">Esta versão já foi {v.status === "confirmed" ? "confirmada" : "substituída por uma retificação"}.</Notice>
          <LinkButton href={`/app/projects/${id}`}>Ver grade de disciplinas</LinkButton>
        </Card>
      )}
    </>
  );
}
