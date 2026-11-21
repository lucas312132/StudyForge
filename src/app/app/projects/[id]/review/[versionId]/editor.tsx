"use client";

import { useState, useTransition } from "react";
import { Badge, Button, Card, cx, inputBase, inputCls, Notice } from "@/components/ui";
import { confirmEdital } from "@/lib/actions/projects";
import { FLAG_LABEL, type Draft, type DraftNode } from "@/lib/edital/types";

type Path = number[];

function update(nodes: DraftNode[], path: Path, fn: (n: DraftNode) => DraftNode | null): DraftNode[] {
  const [i, ...rest] = path;
  return nodes.flatMap((n, idx) => {
    if (idx !== i) return [n];
    if (!rest.length) {
      const r = fn(n);
      return r ? [r] : [];
    }
    return [{ ...n, children: update(n.children, rest, fn) }];
  });
}

const blank = (): DraftNode => ({ title: "", page: null, excerpt: null, flags: ["added_by_user"], children: [] });

export function DraftEditor({ versionId, initial, diff, method }: { versionId: string; initial: Draft; diff: { added: string[]; removed: string[]; kept: number } | null; method: string }) {
  const [d, setD] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const setNodes = (path: Path, fn: (n: DraftNode) => DraftNode | null) => setD((x) => ({ ...x, subjects: update(x.subjects, path, fn) }));
  const count = d.subjects.reduce((a, s) => a + 1 + s.children.reduce((b, t) => b + 1 + t.children.length, 0), 0);
  const flagged = JSON.stringify(d.subjects).match(/not_in_text/g)?.length ?? 0;

  const submit = () =>
    start(async () => {
      const clean = (n: DraftNode): DraftNode | null => (n.title.trim() ? { ...n, title: n.title.trim(), children: n.children.map(clean).filter(Boolean) as DraftNode[] } : null);
      const r = await confirmEdital(versionId, { ...d, subjects: d.subjects.map(clean).filter(Boolean) as DraftNode[] });
      if (r?.error) setError(r.error);
    });

  return (
    <div className="space-y-5">
      <Notice tone={method === "ai" ? "neutral" : "warn"}>
        {method === "ai" ? "Estrutura extraída pela IA e conferida contra o texto do documento." : "Estrutura extraída automaticamente por regras."} Revise, corrija e confirme. Itens marcados em amarelo não foram localizados literalmente
        no texto — confira no edital antes de manter. {count} itens · {flagged} sinalizados.
      </Notice>

      {diff && (
        <Card>
          <h2 className="mb-2 font-medium">Alterações em relação à versão anterior</h2>
          <p className="mb-3 text-sm text-muted">
            {diff.kept} itens mantidos (histórico preservado) · {diff.added.length} incluídos · {diff.removed.length} removidos
          </p>
          <div className="grid gap-3 text-sm md:grid-cols-2">
            <ul className="space-y-1">{diff.added.map((a) => <li key={a} className="text-good">+ {a}</li>)}</ul>
            <ul className="space-y-1">{diff.removed.map((a) => <li key={a} className="text-bad">− {a}</li>)}</ul>
          </div>
        </Card>
      )}

      <Card className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(["name", "organizer", "institution", "role"] as const).map((k) => (
          <label key={k} className="text-sm">
            <span className="mb-1 block text-xs text-muted">{{ name: "Prova / concurso", organizer: "Banca", institution: "Instituição", role: "Cargo" }[k]}</span>
            <input className={inputCls} value={d.exam[k] ?? ""} onChange={(e) => setD({ ...d, exam: { ...d.exam, [k]: e.target.value || null } })} placeholder="Não identificado" />
          </label>
        ))}
        <label className="text-sm">
          <span className="mb-1 block text-xs text-muted">Data da prova</span>
          <input type="date" className={inputCls} value={d.exam.examDate ?? ""} onChange={(e) => setD({ ...d, exam: { ...d.exam, examDate: e.target.value || null } })} />
        </label>
      </Card>

      {d.warnings.length > 0 && (
        <Card>
          <h2 className="mb-2 font-medium">Pontos de atenção</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-warn">{d.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </Card>
      )}

      <div className="space-y-3">
        <h2 className="font-medium">Conteúdo programático</h2>
        {d.subjects.map((s, si) => (
          <Card key={si} className="space-y-3">
            <NodeRow node={s} level={0} onChange={(fn) => setNodes([si], fn)} />
            <div className="space-y-2 border-l pl-4">
              {s.children.map((t, ti) => (
                <div key={ti} className="space-y-2">
                  <NodeRow node={t} level={1} onChange={(fn) => setNodes([si, ti], fn)} />
                  <div className="space-y-2 border-l pl-4">
                    {t.children.map((st, sti) => (
                      <NodeRow key={sti} node={st} level={2} onChange={(fn) => setNodes([si, ti, sti], fn)} />
                    ))}
                    <button className="text-xs text-muted hover:text-accent-2" onClick={() => setNodes([si, ti], (n) => ({ ...n, children: [...n.children, blank()] }))}>
                      + subassunto
                    </button>
                  </div>
                </div>
              ))}
              <button className="text-xs text-muted hover:text-accent-2" onClick={() => setNodes([si], (n) => ({ ...n, children: [...n.children, blank()] }))}>
                + assunto
              </button>
            </div>
          </Card>
        ))}
        <Button variant="secondary" onClick={() => setD({ ...d, subjects: [...d.subjects, { ...blank(), weight: null, questionCount: null }] })}>
          + Adicionar disciplina
        </Button>
      </div>

      {(d.criteria.length > 0 || d.stages.length > 0 || d.legislation.length > 0 || d.references.length > 0) && (
        <Card className="grid gap-4 text-sm md:grid-cols-2">
          <Info title="Critérios de aprovação e eliminação" items={d.criteria} />
          <Info title="Etapas e datas" items={d.stages.map((s) => `${s.name}${s.date ? ` — ${s.date}` : ""}`)} />
          <Info title="Legislação citada" items={d.legislation} />
          <Info title="Bibliografia" items={d.references} />
        </Card>
      )}

      <div className="sticky bottom-4 flex items-center gap-3 rounded-xl border bg-surface p-3 shadow-lg">
        <Button onClick={submit} disabled={pending}>
          {pending ? "Salvando…" : "Confirmar estrutura e gerar plano"}
        </Button>
        {error && (
          <span role="alert" className="text-sm text-bad">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}

function NodeRow({ node, level, onChange }: { node: DraftNode; level: number; onChange: (fn: (n: DraftNode) => DraftNode | null) => void }) {
  const warn = node.flags.includes("not_in_text");
  return (
    <div className={cx("space-y-1 rounded-lg", warn && "bg-warn/5 p-2")}>
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label={["Disciplina", "Assunto", "Subassunto"][level]}
          className={cx(inputBase, "min-w-0 flex-1", level === 0 && "font-medium")}
          value={node.title}
          placeholder={["Nome da disciplina", "Assunto", "Subassunto"][level]}
          onChange={(e) => onChange((n) => ({ ...n, title: e.target.value }))}
        />
        {level === 0 && (
          <>
            <input
              aria-label="Peso"
              type="number"
              step="0.1"
              min={0}
              className={cx(inputBase, "w-20")}
              placeholder="Peso"
              value={node.weight ?? ""}
              onChange={(e) => onChange((n) => ({ ...n, weight: e.target.value === "" ? null : Number(e.target.value), flags: n.flags.filter((f) => f !== "no_weight") }))}
            />
            <input
              aria-label="Número de questões"
              type="number"
              min={0}
              className={cx(inputBase, "w-24")}
              placeholder="Questões"
              value={node.questionCount ?? ""}
              onChange={(e) => onChange((n) => ({ ...n, questionCount: e.target.value === "" ? null : Number(e.target.value), flags: n.flags.filter((f) => f !== "no_weight") }))}
            />
          </>
        )}
        <button aria-label="Remover" className="px-2 text-sm text-muted hover:text-bad" onClick={() => onChange(() => null)}>
          ✕
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        {node.page != null && <span>p. {node.page}</span>}
        {node.excerpt && (
          <span className="max-w-xl truncate" title={node.excerpt}>
            “{node.excerpt}”
          </span>
        )}
        {node.flags
          .filter((f) => FLAG_LABEL[f] && f !== "heuristic")
          .map((f) => (
            <Badge key={f} tone={f === "not_in_text" ? "warn" : "neutral"}>
              {FLAG_LABEL[f]}
            </Badge>
          ))}
      </div>
    </div>
  );
}

function Info({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="mb-1 font-medium">{title}</h3>
      <ul className="list-disc space-y-1 pl-5 text-muted">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}
