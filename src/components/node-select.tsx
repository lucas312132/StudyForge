import type { NodeOption } from "@/lib/project";
import { inputCls } from "./ui";

/** Select de disciplina/assunto do edital. `topicsOnly` esconde as disciplinas. */
export function NodeSelect({ options, name = "nodeId", defaultValue = "", empty = "—", topicsOnly, required }: { options: NodeOption[]; name?: string; defaultValue?: string; empty?: string; topicsOnly?: boolean; required?: boolean }) {
  return (
    <select name={name} defaultValue={defaultValue} className={inputCls} required={required}>
      <option value="">{empty}</option>
      {options
        .filter((o) => !topicsOnly || o.kind === "topic" || !options.some((t) => t.kind === "topic" && t.subject === o.title))
        .map((o) => (
          <option key={o.id} value={o.id}>
            {o.kind === "subject" ? o.title : `  ${o.subject} › ${o.title}`}
          </option>
        ))}
    </select>
  );
}
