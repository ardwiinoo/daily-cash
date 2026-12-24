// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generatePhrase, isValidPhrase, loadWordlist, normalizePhrase, phraseToEntropy, pickCheckPositions } from "@/lib/crypto/phrase";

const TEST_PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

describe("Recovery phrase generation", () => {
  it("Entropy size and word count: 12 words decoding to 16 bytes", async () => {
    const list = await loadWordlist();
    const phrase = generatePhrase(list);
    expect(phrase.split(" ")).toHaveLength(12);
    expect(phraseToEntropy(phrase, list)).toHaveLength(16);
  });

  it("generates different phrases", async () => {
    const list = await loadWordlist();
    expect(generatePhrase(list)).not.toBe(generatePhrase(list));
  });

  it("Checksum rejects a typo: a swapped word fails before any network call", async () => {
    const list = await loadWordlist();
    expect(isValidPhrase(TEST_PHRASE, list)).toBe(true);
    // 'about' -> 'abandon' keeps all words in the list but breaks the checksum.
    const typo = TEST_PHRASE.replace(/about$/, "abandon");
    expect(isValidPhrase(typo, list)).toBe(false);
    expect(() => phraseToEntropy(typo, list)).toThrow();
  });

  it("rejects wrong lengths and unknown words, accepts messy spacing and case", async () => {
    const list = await loadWordlist();
    expect(isValidPhrase("abandon abandon", list)).toBe(false);
    expect(isValidPhrase(TEST_PHRASE.replace("about", "zzzzz"), list)).toBe(false);
    expect(isValidPhrase(`  ${TEST_PHRASE.toUpperCase()}  `, list)).toBe(true);
    expect(normalizePhrase("  A   B ")).toBe("a b");
  });

  it("picks 3 distinct sorted positions out of 12", () => {
    for (let i = 0; i < 50; i++) {
      const p = pickCheckPositions();
      expect(new Set(p).size).toBe(3);
      expect([...p].sort((a, b) => a - b)).toEqual(p);
      expect(p.every((n) => n >= 0 && n < 12)).toBe(true);
    }
  });
});
