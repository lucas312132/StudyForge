/** Remonta a cada troca de página do app: o conteúdo novo entra com um movimento curto. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
