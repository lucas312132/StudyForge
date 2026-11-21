/** Mostrado na hora ao trocar de página dentro do app, enquanto o servidor consulta o banco. */
export default function Loading() {
  // bg-border: no tema claro, surface-2 quase some contra o fundo.
  return (
    <div className="space-y-5" aria-busy="true">
      <span className="sr-only" role="status">
        Carregando…
      </span>
      <div className="h-7 w-56 animate-pulse rounded-lg bg-border/70" />
      <div className="h-4 w-80 max-w-full animate-pulse rounded bg-border/70" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((k) => (
          <div key={k} className="h-24 animate-pulse rounded-xl border bg-surface" />
        ))}
      </div>
      <div className="h-48 animate-pulse rounded-xl border bg-surface" />
    </div>
  );
}
