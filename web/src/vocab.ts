/**
 * Personal word book kept in localStorage. Cards are added silently from the feedback of a
 * question; reviewing is a swipe deck where a card leaves the deck once the player recalls it
 * quickly. Recalled cards are not thrown away: they move to a separate "remembered" book that can
 * be browsed one by one and sent back to the deck.
 */

export interface WordCard {
  id: string;
  type: "word";
  word: string;
  zh: string;
  example: string;
  source: string;
  createdAt: number;
  /** How many times it was reviewed and kept (not yet recalled fast enough). */
  misses: number;
}

export interface GrammarCard {
  id: string;
  type: "grammar";
  title: string;
  wrong: string;
  fixed: string;
  source: string;
  createdAt: number;
  misses: number;
}

export type Card = (WordCard | GrammarCard) & {
  /** When the card was recalled and moved to the remembered book (remembered cards only). */
  knownAt?: number;
};

const KEY = "idiom.vocab";
const KNOWN_KEY = "idiom.known";

function load(key: string): Card[] {
  try {
    const raw = localStorage.getItem(key);
    const list = raw ? (JSON.parse(raw) as Card[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function save(key: string, cards: Card[]) {
  try { localStorage.setItem(key, JSON.stringify(cards)); } catch { /* storage unavailable */ }
}

const read = () => load(KEY);
const write = (cards: Card[]) => save(KEY, cards);
const readKnown = () => load(KNOWN_KEY);
const writeKnown = (cards: Card[]) => save(KNOWN_KEY, cards);

export function listCards(): Card[] {
  return read();
}

export function cardCount(): number {
  return read().length;
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface NewWord { word: string; zh: string; example: string }
export interface NewGrammar { title: string; wrong: string; fixed: string }

/** A usable example actually contains the word, so the front of the card can blank it out. */
export function exampleUsable(example: string, word: string): boolean {
  const ex = example.trim();
  return ex.length > 0 && blankWord(ex, word) !== ex;
}

/**
 * Add cards from one question's feedback. Existing words are updated (newer example), not duplicated.
 * Words whose example does not contain the word are skipped: the model occasionally writes an
 * example without the target word, and such a card has nothing to blank out.
 */
export function addFromFeedback(source: string, words: NewWord[], grammar: NewGrammar | null): number {
  const cards = read();
  const known = readKnown();
  let added = 0;
  for (const w of words) {
    const word = w.word.trim();
    if (!word) continue;
    const usable = exampleUsable(w.example ?? "", word);
    const same = (c: Card): c is WordCard & Card => c.type === "word" && c.word.toLowerCase() === word.toLowerCase();
    // A word already remembered stays in the remembered book (its example is refreshed there).
    const existing = cards.find(same) ?? known.find(same);
    if (existing) {
      if (usable) existing.example = w.example.trim();
      if (w.zh) existing.zh = w.zh;
      continue;
    }
    if (!usable) continue;
    cards.push({ id: newId(), type: "word", word, zh: w.zh, example: w.example.trim(), source, createdAt: Date.now(), misses: 0 });
    added++;
  }
  if (grammar && grammar.title.trim() && grammar.wrong.trim() && grammar.fixed.trim()) {
    const dup = [...cards, ...known].some((c) => c.type === "grammar" && c.wrong.trim().toLowerCase() === grammar.wrong.trim().toLowerCase());
    if (!dup) {
      cards.push({ id: newId(), type: "grammar", title: grammar.title, wrong: grammar.wrong, fixed: grammar.fixed, source, createdAt: Date.now(), misses: 0 });
      added++;
    }
  }
  write(cards);
  writeKnown(known);
  return added;
}

export function removeCard(id: string) {
  write(read().filter((c) => c.id !== id));
}

/** Cards the player recalled in review, most recently remembered first. */
export function listKnown(): Card[] {
  return readKnown().sort((a, b) => (b.knownAt ?? 0) - (a.knownAt ?? 0));
}

export function knownCount(): number {
  return readKnown().length;
}

/** Recalled in time: take the card out of the review deck and keep it in the remembered book. */
export function markKnown(id: string, now = Date.now()) {
  const cards = read();
  const card = cards.find((c) => c.id === id);
  if (!card) return;
  write(cards.filter((c) => c.id !== id));
  writeKnown([...readKnown().filter((c) => c.id !== id), { ...card, knownAt: now, misses: 0 }]);
}

/** Send a remembered card back to the review deck (at the front, as if newly added). */
export function relearnCard(id: string, now = Date.now()) {
  const known = readKnown();
  const card = known.find((c) => c.id === id);
  if (!card) return;
  writeKnown(known.filter((c) => c.id !== id));
  const { knownAt: _gone, ...rest } = card;
  write([...read().filter((c) => c.id !== id), { ...rest, createdAt: now, misses: 0 }]);
}

/** Delete a remembered card for good. */
export function forgetKnown(id: string) {
  writeKnown(readKnown().filter((c) => c.id !== id));
}

/** Keep a card after a miss or a slow recall: bump its counter and move it to the back of the deck. */
export function keepCard(id: string) {
  const cards = read();
  const i = cards.findIndex((c) => c.id === id);
  if (i < 0) return;
  const [c] = cards.splice(i, 1);
  c.misses += 1;
  cards.push(c);
  write(cards);
}

/** Blank the target word (any inflection) out of its example: "waits" -> "＿＿＿". */
export function blankWord(example: string, word: string): string {
  const base = word.trim().split(/\s+/)[0]?.replace(/[^A-Za-z']/g, "") ?? "";
  if (!base) return example;
  const stem = base.replace(/(ing|ed|es|s)$/i, "").slice(0, Math.max(3, base.length - 3));
  const re = new RegExp(`\\b${escapeRe(stem)}[a-z']*`, "gi");
  const out = example.replace(re, "＿＿＿");
  return out === example ? example.replace(new RegExp(`\\b${escapeRe(base)}\\b`, "gi"), "＿＿＿") : out;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Plain-text dump of the word book, for export to a .txt file (local download or share sheet). */
export function exportText(cards: Card[], now: Date = new Date(), known: Card[] = []): string {
  const words = cards.filter((c): c is WordCard => c.type === "word");
  const grammar = cards.filter((c): c is GrammarCard => c.type === "grammar");
  const lines: string[] = [`繞著說 詞本  ${dateStamp(now)}`, `單字 ${words.length} 個，文法 ${grammar.length} 則`, ""];
  if (words.length) {
    lines.push("【單字】");
    for (const w of words) {
      lines.push(`${w.word}  ${w.zh}${w.source ? `  （${w.source}）` : ""}`);
      if (w.example) lines.push(`  ${w.example}`);
    }
    lines.push("");
  }
  if (grammar.length) {
    lines.push("【文法】");
    for (const g of grammar) {
      lines.push(`${g.title}${g.source ? `  （${g.source}）` : ""}`);
      lines.push(`  ✗ ${g.wrong}`);
      lines.push(`  ✓ ${g.fixed}`);
    }
    lines.push("");
  }
  if (known.length) {
    lines.push(`【已記住】${known.length} 張`);
    for (const c of known) {
      if (c.type === "word") lines.push(`${c.word}  ${c.zh}`, ...(c.example ? [`  ${c.example}`] : []));
      else lines.push(c.title, `  ✗ ${c.wrong}`, `  ✓ ${c.fixed}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function dateStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
