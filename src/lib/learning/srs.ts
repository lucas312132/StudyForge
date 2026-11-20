import { createEmptyCard, fsrs, Rating, type Card, type Grade } from "ts-fsrs";

/**
 * Repetição espaçada com FSRS (Free Spaced Repetition Scheduler), o algoritmo usado pelo Anki moderno.
 * Modela estabilidade e dificuldade da memória por cartão e agenda a revisão para quando a
 * probabilidade de lembrar cair para a retenção desejada (90%).
 */
const f = fsrs({ request_retention: 0.9, enable_fuzz: true });

export type StoredCard = Record<string, unknown>;
export const RATINGS = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const;

export function newCard(now = new Date()): StoredCard {
  return JSON.parse(JSON.stringify(createEmptyCard(now)));
}

export function retrievability(card: StoredCard, now = new Date()): number | null {
  const c = card as unknown as Card;
  if (!c.last_review) return null;
  const r = f.retrievability(c, now) as unknown;
  return typeof r === "number" ? r : Number.parseFloat(String(r)) / (String(r).includes("%") ? 100 : 1);
}

export function review(card: StoredCard, rating: Grade, now = new Date()) {
  const before = card as unknown as Card;
  const r = retrievability(card, now);
  const { card: next } = f.next(before, now, rating);
  return {
    card: JSON.parse(JSON.stringify(next)) as StoredCard,
    due: new Date(next.due),
    stateBefore: Number(before.state ?? 0),
    retrievability: r,
    scheduledDays: (new Date(next.due).getTime() - now.getTime()) / 86400000,
  };
}
