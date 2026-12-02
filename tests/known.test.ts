import test from "node:test";
import assert from "node:assert/strict";

// Minimal in-memory localStorage for the word-book module.
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

const v = await import("../web/src/vocab.js");

test("a remembered card leaves the deck but is kept in the remembered book", () => {
  store.clear();
  v.addFromFeedback("狐假虎威", [{ word: "pretend", zh: "假裝", example: "He pretends to be strong." }], null);
  const [card] = v.listCards();
  v.markKnown(card.id, 1000);
  assert.equal(v.cardCount(), 0);
  assert.equal(v.knownCount(), 1);
  assert.equal((v.listKnown()[0] as { word: string }).word, "pretend");
  assert.equal(v.listKnown()[0].knownAt, 1000);
});

test("a remembered word suggested again is not added back to the deck", () => {
  store.clear();
  v.addFromFeedback("a", [{ word: "pretend", zh: "假裝", example: "He pretends to be strong." }], null);
  v.markKnown(v.listCards()[0].id);
  const added = v.addFromFeedback("b", [{ word: "Pretend", zh: "假裝", example: "She pretends not to care." }], null);
  assert.equal(added, 0);
  assert.equal(v.cardCount(), 0);
  assert.equal((v.listKnown()[0] as { example: string }).example, "She pretends not to care.");
});

test("relearn moves a card back to the deck; forget deletes it", () => {
  store.clear();
  v.addFromFeedback("a", [
    { word: "pretend", zh: "假裝", example: "He pretends to be strong." },
    { word: "wait", zh: "等待", example: "He waits for luck." },
  ], null);
  for (const c of v.listCards()) v.markKnown(c.id);
  const [first, second] = v.listKnown();
  v.relearnCard(first.id);
  assert.equal(v.cardCount(), 1);
  assert.equal(v.listCards()[0].id, first.id);
  assert.equal(v.listCards()[0].knownAt, undefined);
  v.forgetKnown(second.id);
  assert.equal(v.knownCount(), 0);
});

test("export lists remembered cards in their own section", () => {
  const txt = v.exportText([], new Date(2026, 11, 2), [
    { id: "a", type: "word", word: "pretend", zh: "假裝", example: "He pretends.", source: "", createdAt: 0, misses: 0, knownAt: 1 },
  ]);
  assert.match(txt, /【已記住】1 張\npretend  假裝\n  He pretends\./);
});
