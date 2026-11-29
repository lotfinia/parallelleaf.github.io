// Run with: node --test _tests/
// This folder starts with an underscore so GitHub Pages doesn't publish it.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

require("../site/public/fair-roll/eff-large.js");
require("../site/public/fair-roll/generator.js");

const G = globalThis.PLGenerator;
const WORDS = globalThis.PLWords;
const DEFAULT_SYMBOLS = G.allowedSymbols("except", G.DEFAULT_EXCLUDED);

const PASSPHRASE_DEFAULTS = {
  words: 6,
  separator: "hyphen",
  capitalize: true,
  addDigit: true,
  addSymbol: false,
  symbols: DEFAULT_SYMBOLS,
};

const PASSWORD_DEFAULTS = {
  length: 20,
  lower: true,
  upper: true,
  digits: true,
  symbols: true,
  symbolSet: DEFAULT_SYMBOLS,
  avoidLookalikes: false,
};

const close = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not close to ${expected}`);

/* A fake random source that returns the given values in order. */
function sequence(values) {
  let i = 0;
  const source = () => {
    if (i >= values.length) throw new Error("fake random source ran out");
    return values[i++];
  };
  source.used = () => i;
  return source;
}

test("wordlist has 7,776 unique words in dice order", () => {
  assert.equal(WORDS.length, 7776);
  assert.equal(new Set(WORDS).size, 7776);
  assert.equal(WORDS[0], "abacus");
  assert.equal(WORDS[7775], "zoom");
  assert.equal(G.rollFor(0), "11111");
  assert.equal(G.rollFor(1), "11112");
  assert.equal(G.rollFor(6), "11121");
  assert.equal(G.rollFor(7775), "66666");
  assert.ok(WORDS.every((w) => /^[a-z]+(-[a-z]+)?$/.test(w)));
  assert.deepEqual(WORDS.filter((w) => w.includes("-")), ["drop-down", "felt-tip", "t-shirt", "yo-yo"]);
});

test("randomBelow rejects the incomplete block at the top of the range", () => {
  // 2^32 mod 3 is 1, so only 0xFFFFFFFF is rejected.
  let src = sequence([0xffffffff, 5]);
  assert.equal(G.createGenerator(src).randomBelow(3), 2);
  assert.equal(src.used(), 2);

  // 2^32 mod 6 is 4, so the top four values are rejected and the largest accepted one maps to 5.
  src = sequence([0xfffffffc, 0xfffffffd, 0xffffffff, 0xfffffffb]);
  assert.equal(G.createGenerator(src).randomBelow(6), 5);
  assert.equal(src.used(), 4);

  src = sequence([0xfffffffb]);
  assert.equal(G.createGenerator(src).randomBelow(2 ** 32), 0xfffffffb);
  assert.equal(G.createGenerator(sequence([123])).randomBelow(1), 0);
});

test("randomBelow refuses impossible ranges", () => {
  for (const n of [0, -1, 1.5, 2 ** 32 + 1, NaN]) {
    assert.throws(() => G.randomBelow(n), RangeError);
  }
});

test("randomBelow is evenly spread (chi-square)", () => {
  const n = 7776;
  const perBucket = 100;
  const counts = new Uint32Array(n);
  for (let i = 0; i < n * perBucket; i++) counts[G.randomBelow(n)]++;
  let chi = 0;
  for (const c of counts) chi += (c - perBucket) ** 2 / perBucket;
  // n - 1 degrees of freedom: mean 7775, standard deviation about 125. Allow six of them.
  const df = n - 1;
  assert.ok(Math.abs(chi - df) < 6 * Math.sqrt(2 * df), `chi-square ${chi.toFixed(1)}`);
});

test("generation never touches Math.random", () => {
  const original = Math.random;
  Math.random = () => {
    throw new Error("Math.random was called");
  };
  try {
    G.passphrase({ ...PASSPHRASE_DEFAULTS, separator: "mixed", addSymbol: true }, WORDS);
    G.password(PASSWORD_DEFAULTS);
  } finally {
    Math.random = original;
  }
});

test("passphrase bits", () => {
  const perWord = Math.log2(7776);
  const plain = { ...PASSPHRASE_DEFAULTS, addDigit: false };
  close(G.passphrase(plain, WORDS).bits, 6 * perWord);
  close(G.passphrase(PASSPHRASE_DEFAULTS, WORDS).bits, 6 * perWord + Math.log2(60));
  close(G.passphrase({ ...plain, separator: "digit" }, WORDS).bits, 6 * perWord + 5 * Math.log2(10));
  close(
    G.passphrase({ ...plain, separator: "symbol", symbols: "!#" }, WORDS).bits,
    6 * Math.log2(7772) + 5 * Math.log2(2)
  );
  close(
    G.passphrase({ ...plain, addSymbol: true, symbols: "-!" }, WORDS).bits,
    6 * perWord + Math.log2(2 * 6)
  );
  // Capitalizing every word adds nothing.
  close(G.passphrase({ ...plain, capitalize: false }, WORDS).bits, 6 * perWord);
});

test("default passphrase: capitalized words, hyphens, one digit", () => {
  for (let i = 0; i < 500; i++) {
    const p = G.passphrase(PASSPHRASE_DEFAULTS, WORDS);
    const expected = p.words.map(({ word }) => word[0].toUpperCase() + word.slice(1)).join("-");
    assert.equal(p.value.replace(/[0-9]/g, ""), expected);
    assert.equal(p.value.match(/[0-9]/g).length, 1);
    assert.equal(p.words.length, 6);
    p.words.forEach(({ word, roll }) => assert.equal(WORDS[parseInt(roll.replace(/./g, (d) => d - 1), 6)], word));
    assert.equal(p.rating, "Strong");
    assert.ok(p.meetsNist);
    assert.deepEqual(p.contents, { upper: true, lower: true, digit: true, symbol: true });
  }
});

test("passphrase never uses a symbol that isn't allowed", () => {
  const symbols = G.allowedSymbols("only", "!@#$");
  for (const separator of ["hyphen", "period", "underscore", "symbol", "mixed"]) {
    for (let i = 0; i < 300; i++) {
      const p = G.passphrase({ ...PASSPHRASE_DEFAULTS, separator, addSymbol: true, symbols }, WORDS);
      for (const c of p.value) {
        if (G.SYMBOLS.includes(c)) assert.ok(symbols.includes(c), `${c} in ${p.value}`);
      }
      assert.ok(!p.words.some(({ word }) => word.includes("-")));
    }
  }
});

test("separator fallbacks", () => {
  assert.equal(G.effectiveSeparator("hyphen", DEFAULT_SYMBOLS), "hyphen");
  assert.equal(G.effectiveSeparator("hyphen", "._"), "period");
  assert.equal(G.effectiveSeparator("period", "_"), "underscore");
  assert.equal(G.effectiveSeparator("hyphen", "!#$@"), "space");
  assert.equal(G.effectiveSeparator("space", ""), "space");
  assert.equal(G.effectiveSeparator("none", ""), "none");
  assert.equal(G.effectiveSeparator("symbol", ""), "digit");
  assert.equal(G.effectiveSeparator("mixed", ""), "digit");
  assert.equal(G.effectiveSeparator("symbol", "!"), "symbol");
  assert.equal(G.effectiveSeparator("nonsense", ""), "hyphen");
});

test("symbol parsing keeps ASCII symbols only, once each, in code-point order", () => {
  assert.equal(G.SYMBOLS.length, 32);
  assert.equal(G.parseSymbols("Allowed: !, @, # and $"), "!#$,:@");
  assert.equal(G.parseSymbols("abc 123 é — “”"), "");
  assert.equal(G.parseSymbols("!!!"), "!");
  assert.equal(G.allowedSymbols("only", "$!"), "!$");
  assert.equal(G.allowedSymbols("except", ""), G.SYMBOLS);
  assert.equal(DEFAULT_SYMBOLS.length, 26);
  for (const c of "\"'`\\<>") assert.ok(!DEFAULT_SYMBOLS.includes(c));
});

test("passwordBits matches brute-force counts", () => {
  const cases = [
    [[2, 1], 3],
    [[1, 1, 1], 4],
    [[2, 2], 3],
    [[3, 1, 2], 4],
    [[5], 3],
  ];
  for (const [sizes, length] of cases) {
    const alphabet = sizes.flatMap((size, cls) => Array(size).fill(cls));
    let qualifying = 0;
    const total = alphabet.length ** length;
    for (let n = 0; n < total; n++) {
      const seen = new Set();
      let rest = n;
      for (let i = 0; i < length; i++) {
        seen.add(alphabet[rest % alphabet.length]);
        rest = Math.floor(rest / alphabet.length);
      }
      if (seen.size === sizes.length) qualifying++;
    }
    close(G.passwordBits(sizes, length), Math.log2(qualifying), 1e-9);
  }
});

test("default password: 20 characters, every kind, allowed symbols only", () => {
  for (let i = 0; i < 500; i++) {
    const p = G.password(PASSWORD_DEFAULTS);
    assert.equal(p.value.length, 20);
    assert.deepEqual(p.contents, { upper: true, lower: true, digit: true, symbol: true });
    for (const c of p.value) {
      if (G.SYMBOLS.includes(c)) assert.ok(DEFAULT_SYMBOLS.includes(c));
    }
    assert.equal(p.rating, "Strong");
  }
  const bits = G.password(PASSWORD_DEFAULTS).bits;
  assert.ok(bits > 129 && bits < 129.5, `bits ${bits}`);
});

test("password options", () => {
  const noLookalikes = { ...PASSWORD_DEFAULTS, length: 128, avoidLookalikes: true, symbolSet: G.SYMBOLS };
  for (let i = 0; i < 50; i++) {
    const p = G.password(noLookalikes);
    for (const c of G.LOOKALIKES) assert.ok(!p.value.includes(c));
  }
  const digitsOnly = G.password({ ...PASSWORD_DEFAULTS, lower: false, upper: false, symbols: false, length: 8 });
  assert.match(digitsOnly.value, /^[0-9]{8}$/);
  close(digitsOnly.bits, 8 * Math.log2(10));
  assert.equal(digitsOnly.meetsNist, false);
  assert.equal(G.password({ ...PASSWORD_DEFAULTS, lower: false, upper: false, digits: false, symbolSet: "" }), null);
  // Symbols requested but none allowed: the password just has no symbols.
  const p = G.password({ ...PASSWORD_DEFAULTS, symbolSet: "" });
  assert.equal(p.contents.symbol, false);
});

test("durations read naturally", () => {
  const YEAR = 365.25 * 24 * 3600;
  assert.equal(G.describeDuration(0.5), "less than a second");
  assert.equal(G.describeDuration(1), "1 second");
  assert.equal(G.describeDuration(90), "2 minutes");
  assert.equal(G.describeDuration(3 * 3600), "3 hours");
  assert.equal(G.describeDuration(10 * 86400), "10 days");
  assert.equal(G.describeDuration(3 * YEAR), "3 years");
  assert.equal(G.describeDuration(3270 * YEAR), "about 3,300 years");
  assert.equal(G.describeDuration(204000 * YEAR), "about 200,000 years");
  assert.equal(G.describeDuration(4.2e6 * YEAR), "about 4.2 million years");
  assert.equal(G.describeDuration(13.8e9 * YEAR), "about 14 billion years");
  assert.equal(G.describeDuration(1e13 * YEAR), "more than a trillion years");
});

test("ratings", () => {
  assert.equal(G.rate(6 * Math.log2(7776)), "Strong"); // EFF's recommended six words
  assert.equal(G.rate(5 * Math.log2(7776) + Math.log2(50)), "Good");
  assert.equal(G.rate(60), "Fair");
  assert.equal(G.rate(4 * Math.log2(7776)), "Weak");
});

test("contents", () => {
  assert.deepEqual(G.contents("Abc-1"), { upper: true, lower: true, digit: true, symbol: true });
  assert.deepEqual(G.contents("abc def"), { upper: false, lower: true, digit: false, symbol: false });
});
