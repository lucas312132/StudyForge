const STOP = new Set(
  "a o as os e de da do das dos em no na nos nas um uma uns umas para por com sem sob sobre entre ao aos à às que se seu sua seus suas ou como mais menos sua ser são é foi lei art arts nº n° inclusive demais geral gerais conceito conceitos noções nocoes aspectos".split(
    " ",
  ),
);

export function normalize(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokens(s: string) {
  return normalize(s)
    .split(" ")
    .filter((t) => t.length > 2 && !STOP.has(t));
}

const stem = (t: string) => t.replace(/(oes|aes|ais|eis|es|s)$/, "");

/** Mesma palavra com flexão diferente: plural removido e ≥80% de prefixo comum ("interpretação"≈"interpretar", mas não "administrativo"≈"administração"). */
function sameWord(a: string, b: string) {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  let i = 0;
  while (i < min && a[i] === b[i]) i++;
  return i >= Math.max(3, Math.ceil(min * 0.8));
}

/** Fração dos termos de `needle` presentes em `hay` (0..1), tolerante a flexões. */
export function coverage(needle: string, hay: string) {
  const n = [...new Set(tokens(needle).map(stem))];
  if (!n.length) return 0;
  const h = [...new Set(tokens(hay).map(stem))];
  return n.filter((t) => h.some((x) => sameWord(t, x))).length / n.length;
}

/** O trecho aparece (normalizado) dentro do texto? Usado para validar citações do edital. */
export function containsExcerpt(text: string, excerpt: string) {
  const e = normalize(excerpt);
  return e.length > 0 && normalize(text).includes(e);
}

export const todayISO = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};

export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return todayISO(d);
};

export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + "T12:00:00").getTime() - new Date(a + "T12:00:00").getTime()) / 86400000);

/** 95 → "1h 35"; 40 → "40 min". */
export const fmtMin = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`);

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
