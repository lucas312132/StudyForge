"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axis = { stroke: "var(--muted)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }, labelStyle: { color: "var(--muted)" } };

export function LineSeries({ data, x, y, unit = "", domain }: { data: Record<string, unknown>[]; x: string; y: string; unit?: string; domain?: [number, number] }) {
  if (!data.length) return <EmptyChart />;
  return (
    <ResponsiveContainer width="100%" height={180}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey={x} {...axis} />
        <YAxis {...axis} domain={domain} unit={unit} />
        <Tooltip {...tip} formatter={(v) => [`${v}${unit}`, ""]} />
        <Line type="monotone" dataKey={y} stroke="var(--accent)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function Bars({ data, x, y, unit = "" }: { data: Record<string, unknown>[]; x: string; y: string; unit?: string }) {
  if (!data.length) return <EmptyChart />;
  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey={x} {...axis} />
        <YAxis {...axis} unit={unit} allowDecimals={false} />
        <Tooltip {...tip} cursor={{ fill: "var(--surface-2)" }} formatter={(v) => [`${v}${unit}`, ""]} />
        <Bar dataKey={y} fill="var(--accent)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function EmptyChart() {
  return <div className="flex h-[180px] items-center justify-center text-sm text-muted">Sem dados suficientes ainda.</div>;
}
