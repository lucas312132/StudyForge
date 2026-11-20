import { addDays, todayISO } from "@/lib/text";

/** Calendário de atividade (últimas 12 semanas). Intensidade = minutos/atividades no dia. */
export function Heatmap({ days }: { days: { d: string; v: number }[] }) {
  const map = new Map(days.map((x) => [x.d, x.v]));
  const max = Math.max(1, ...days.map((x) => x.v));
  const end = todayISO();
  const cells: { d: string; v: number }[] = [];
  for (let iso = addDays(end, -83 - new Date(end + "T12:00:00").getDay()); iso <= end; iso = addDays(iso, 1)) cells.push({ d: iso, v: map.get(iso) ?? 0 });
  return (
    <div className="grid grid-flow-col grid-rows-7 gap-[3px]" role="img" aria-label="Calendário de atividade das últimas 12 semanas">
      {cells.map((c) => (
        <div
          key={c.d}
          title={`${c.d.split("-").reverse().join("/")}: ${c.v ? `${c.v} min/atividades` : "sem estudo"}`}
          className="h-3 w-3 rounded-[3px] bg-surface-2"
          style={c.v ? { background: `color-mix(in srgb, var(--accent) ${25 + (c.v / max) * 75}%, transparent)` } : undefined}
        />
      ))}
    </div>
  );
}
