"use client";

import { type FormEvent, startTransition, useActionState, useState } from "react";
import { Badge, Button, Card, cx, Field, inputCls, LinkButton, Notice } from "@/components/ui";
import { previewPastExam, savePastExam } from "@/lib/actions/past-exams";
import { fullStem, type ImportItem } from "@/lib/learning/past-exams";
import type { NodeOption } from "@/lib/project";

const LETTERS = "ABCDE";

/** Envia sem o reset automático do React: com erro, o aluno não perde o texto colado nem os dados da prova. */
const keep = (dispatch: (fd: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => dispatch(fd));
};

export function PastExamImporter({ banca }: { banca: string | null }) {
  const [preview, previewAction, reading] = useActionState(previewPastExam, null);
  return (
    <div className="space-y-5">
      <Card>
        <form onSubmit={keep(previewAction)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Prova (PDF, DOCX, TXT ou foto)" hint="Ou cole o texto abaixo.">
              <input type="file" name="provaFile" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" className={inputCls} />
              <textarea name="provaText" rows={4} className={cx(inputCls, "mt-2 h-auto py-2")} placeholder={"1 Enunciado do item…\n2 …\nou QUESTÃO 1 … (A) … (B) …"} />
            </Field>
            <Field label="Gabarito oficial (definitivo)" hint="Arquivo ou texto: “1 C 2 E…”, “01-A 02-B…” ou tabela.">
              <input type="file" name="gabaritoFile" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" className={inputCls} />
              <textarea name="gabaritoText" rows={4} className={cx(inputCls, "mt-2 h-auto py-2")} placeholder="1 C 2 E 3 X…" />
            </Field>
          </div>
          {preview?.error && (
            <p role="alert" className="text-sm text-bad">
              {preview.error}
            </p>
          )}
          <Button type="submit" disabled={reading}>
            {reading ? "Lendo a prova…" : "Ler prova e gabarito"}
          </Button>
        </form>
      </Card>
      {preview?.items && preview.nodes && <Review key={preview.token} items={preview.items} nodes={preview.nodes} banca={banca} />}
    </div>
  );
}

type Row = ImportItem & { include: boolean };

function Review({ items, nodes, banca }: { items: ImportItem[]; nodes: NodeOption[]; banca: string | null }) {
  const [rows, setRows] = useState<Row[]>(() => items.map((it) => ({ ...it, include: !!it.answer && !!it.nodeId })));
  const [saved, saveAction, saving] = useActionState(savePastExam, null);
  const set = (i: number, patch: Partial<Row>) =>
    setRows((rs) =>
      rs.map((r, k) => {
        if (k !== i) return r;
        const n = { ...r, ...patch };
        return { ...n, include: !!n.answer && !!n.nodeId && (patch.include ?? (r.include || !r.answer || !r.nodeId)) };
      }),
    );
  const chosen = rows.filter((r) => r.include);
  const problems = rows.filter((r) => r.problem).length;
  const payload = JSON.stringify(chosen.map((r) => ({ number: r.number, kind: r.kind, stem: fullStem(r), options: r.options, answer: r.answer, nodeId: r.nodeId })));

  if (saved?.ok)
    return (
      <Card className="space-y-3 text-center">
        <p className="text-lg font-semibold text-good">{saved.ok}</p>
        <p className="text-sm text-muted">Elas já entram na sessão de estudo, nos simulados e no Raio-X, marcadas como “Prova oficial”.</p>
        <div className="flex justify-center gap-3">
          <LinkButton href="/app/session">Treinar agora</LinkButton>
          <LinkButton href="/app/questions?origin=real" variant="secondary">
            Ver questões importadas
          </LinkButton>
        </div>
      </Card>
    );

  return (
    <form onSubmit={keep(saveAction)} className="space-y-4">
      <Card className="space-y-4">
        <div>
          <h2 className="font-medium">Revisão: {rows.length} itens encontrados</h2>
          <p className="text-sm text-muted">
            Confira enunciado, gabarito e assunto. Só são salvos os itens marcados.{problems > 0 && ` ${problems} item(ns) precisam de atenção (em amarelo).`}
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Field label="Banca">
            <input name="banca" required defaultValue={banca ?? ""} maxLength={100} className={inputCls} />
          </Field>
          <Field label="Prova (órgão e cargo)">
            <input name="exam" required maxLength={200} className={inputCls} placeholder="TRE-XX — Técnico Judiciário" />
          </Field>
          <Field label="Ano">
            <input name="year" type="number" required min={1950} max={2100} className={inputCls} />
          </Field>
          <Field label="Link da prova (opcional)">
            <input name="link" type="url" maxLength={400} className={inputCls} placeholder="https://…" />
          </Field>
        </div>
        <Notice>
          Itens que dependem de um texto ou imagem anterior (&quot;Com base no texto…&quot;) vêm sem esse material: confira o enunciado e desmarque os que ficarem
          incompletos.
        </Notice>
      </Card>

      <ol className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.number} className={cx("rounded-xl border bg-surface p-4", r.problem && "border-warn/60", !r.include && "opacity-70")}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <input type="checkbox" checked={r.include} disabled={!r.answer || !r.nodeId} onChange={(e) => set(i, { include: e.target.checked })} aria-label={`Importar item ${r.number}`} />
              <span className="font-semibold">Item {r.number}</span>
              <Badge>{r.kind === "tf" ? "Certo/Errado" : `${r.options.length} alternativas`}</Badge>
              {r.problem && <Badge tone="warn">{r.problem}</Badge>}
            </div>
            {r.context && (
              <details className="mt-2 rounded-lg bg-surface-2 p-2 text-xs text-muted">
                <summary className="cursor-pointer">Texto-base anexado ao item</summary>
                <p className="mt-1 whitespace-pre-line">{r.context}</p>
              </details>
            )}
            <p className="mt-2 line-clamp-4 whitespace-pre-line text-sm">{r.stem}</p>
            {r.kind === "mcq" && (
              <ol className="mt-2 space-y-0.5 text-xs text-muted">
                {r.options.map((o, k) => (
                  <li key={k} className={cx(String(k) === r.answer && "font-semibold text-good")}>
                    {LETTERS[k]}) {o}
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr]">
              <select value={r.answer ?? ""} onChange={(e) => set(i, { answer: e.target.value || null })} className={inputCls} aria-label={`Gabarito do item ${r.number}`}>
                <option value="">Gabarito…</option>
                {r.kind === "tf" ? (
                  <>
                    <option value="C">Certo</option>
                    <option value="E">Errado</option>
                  </>
                ) : (
                  r.options.map((_, k) => (
                    <option key={k} value={String(k)}>
                      {LETTERS[k]}
                    </option>
                  ))
                )}
              </select>
              <select value={r.nodeId ?? ""} onChange={(e) => set(i, { nodeId: e.target.value || null })} className={inputCls} aria-label={`Assunto do item ${r.number}`}>
                <option value="">Assunto do edital…</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.kind === "subject" ? n.title : `${n.subject} › ${n.title}`}
                  </option>
                ))}
              </select>
            </div>
          </li>
        ))}
      </ol>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-xl border bg-surface p-3 shadow-sm">
        <input type="hidden" name="items" value={payload} />
        <span className="text-sm">{chosen.length} item(ns) marcados</span>
        {saved?.error && (
          <span role="alert" className="text-sm text-bad">
            {saved.error}
          </span>
        )}
        <Button type="submit" disabled={saving || !chosen.length} className="ml-auto">
          {saving ? "Salvando…" : `Importar ${chosen.length} questão(ões)`}
        </Button>
      </div>
    </form>
  );
}
