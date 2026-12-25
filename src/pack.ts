export interface Card { q: string; a: string }
export interface Pack { id: string; title: string; subject: string; notes: string; cards: Card[]; updatedAt: number }

export const newPack = (): Pack => ({ id: crypto.randomUUID(), title: '', subject: '', notes: '', cards: [], updatedAt: Date.now() });
export const isBlank = (p: Pack) => ![p.title, p.subject, p.notes, ...p.cards.flatMap((c) => [c.q, c.a])].some((s) => s.trim());
export const titleOf = (p: Pack) => p.title.trim() || 'Untitled notes';
/** Cards with both sides filled in. Half-written ones stay on the author's phone. */
export const readyCards = (p: Pack) => p.cards.filter((c) => c.q.trim() && c.a.trim());

/** The compact form sent between phones. */
export function encodePack(p: Pack): string {
  return JSON.stringify({ passnotes: 1, i: p.id, t: titleOf(p), s: p.subject.trim(), n: p.notes, c: readyCards(p).map((c) => [c.q, c.a]), u: p.updatedAt });
}

/** Received data comes from someone else's phone, so every field is checked. */
export function decodePack(text: string): Pack {
  const wrong = new Error('That was not a study pack. Ask your classmate to open a pack and tap Pass to a classmate.');
  let v: Record<string, unknown>;
  try { v = JSON.parse(text); } catch { throw wrong; }
  if (!v || typeof v !== 'object' || v.passnotes !== 1) throw wrong;
  const str = (x: unknown, max: number) => { if (typeof x !== 'string' || x.length > max) throw wrong; return x; };
  if (!Array.isArray(v.c) || v.c.length > 1000) throw wrong;
  return {
    id: str(v.i, 64), title: str(v.t, 200), subject: str(v.s, 100), notes: str(v.n, 200_000),
    cards: v.c.map((c) => { if (!Array.isArray(c)) throw wrong; return { q: str(c[0], 5000), a: str(c[1], 5000) }; }),
    updatedAt: typeof v.u === 'number' && Number.isFinite(v.u) ? v.u : Date.now(),
  };
}

export function sameContent(a: Pack, b: Pack) {
  const key = (p: Pack) => encodePack({ ...p, id: '', updatedAt: 0 });
  return key(a) === key(b);
}

/** Cards you miss go to the back of the pile until you get each one right. */
export class StudySession {
  private queue: Card[];
  private missed = new Set<Card>();
  readonly total: number;
  constructor(cards: Card[]) { this.queue = [...cards]; this.total = cards.length; }
  get current(): Card | undefined { return this.queue[0]; }
  get left() { return this.queue.length; }
  get firstTry() { return this.total - this.missed.size; }
  get toReview() { return [...this.missed]; }
  answer(knew: boolean) {
    const card = this.queue.shift();
    if (card && !knew) { this.missed.add(card); this.queue.push(card); }
  }
}
