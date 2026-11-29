/* Fair Roll, the passphrase and password generator: the logic only, no page code.
   A classic script rather than a module, so Node tests can require() it.
   In the browser it defines globalThis.PLGenerator. */
(function (root) {
  "use strict";

  const LOWER = "abcdefghijklmnopqrstuvwxyz";
  const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const DIGITS = "0123456789";
  // The 32 printable ASCII symbols, in code-point order.
  const SYMBOLS = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
  // Characters that are easy to confuse with each other in many fonts.
  const LOOKALIKES = "Il1O0|";
  // Left out unless the person allows them: quotes, backtick, backslash, and angle brackets,
  // the symbols sites most often reject or mangle.
  const DEFAULT_EXCLUDED = "\"'`\\<>";

  // Guess rates for the time-to-guess estimates, in guesses per second.
  // Fast: a few GPUs against a fast, unsalted hash such as MD5 or NTLM.
  // Slow: a GPU rig against a deliberately slow hash such as bcrypt or Argon2.
  const RATES = { fast: 1e12, slow: 1e5 };

  const MINUTE = 60;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  const YEAR = 365.25 * DAY;

  // NIST SP 800-63B-4: passwords used on their own must be at least 15 characters.
  const NIST_MIN_LENGTH = 15;

  // Fixed separators, by setting name. Space and "none" are always allowed; the others are
  // symbols, so they have to be in the allowed set.
  const FIXED_SEPARATORS = { hyphen: "-", period: ".", underscore: "_", space: " ", none: "" };
  // Tried in this order when the chosen fixed separator isn't allowed.
  const SEPARATOR_FALLBACKS = ["hyphen", "period", "underscore", "space"];

  function cryptoUint32() {
    const c = root.crypto;
    if (!c || typeof c.getRandomValues !== "function") {
      throw new Error("This browser has no secure random number generator.");
    }
    return c.getRandomValues(new Uint32Array(1))[0];
  }

  /* Keeps the printable ASCII symbols found in text, once each, in code-point order.
     Everything else (letters, digits, spaces, other characters) is ignored. */
  function parseSymbols(text) {
    let found = "";
    for (const c of SYMBOLS) if (text.includes(c)) found += c;
    return found;
  }

  /* The symbols generation may use. mode "only": just the symbols listed in text.
     mode "except": every printable ASCII symbol except those listed. */
  function allowedSymbols(mode, text) {
    const listed = parseSymbols(text);
    if (mode === "only") return listed;
    let allowed = "";
    for (const c of SYMBOLS) if (!listed.includes(c)) allowed += c;
    return allowed;
  }

  /* The separator setting that will actually be used. A fixed symbol separator that isn't
     allowed falls back to the next allowed one (space at worst); a random separator that needs
     symbols falls back to random digits when no symbols are allowed. */
  function effectiveSeparator(choice, symbols) {
    if (choice in FIXED_SEPARATORS) {
      const char = FIXED_SEPARATORS[choice];
      if (char === "" || char === " " || symbols.includes(char)) return choice;
      return SEPARATOR_FALLBACKS.find((name) => {
        const c = FIXED_SEPARATORS[name];
        return c === " " || symbols.includes(c);
      });
    }
    if ((choice === "symbol" || choice === "mixed") && symbols.length === 0) return "digit";
    if (choice === "digit" || choice === "symbol" || choice === "mixed") return choice;
    return "hyphen";
  }

  /* Bits of a password of length `length` drawn uniformly from the union of character classes
     with the given sizes, regenerated until every class appears. Rejection keeps the result
     uniform over the strings that qualify, so the bits are log2 of how many there are:
     total strings times the chance a random one contains every class (inclusion-exclusion). */
  function passwordBits(sizes, length) {
    const total = sizes.reduce((a, b) => a + b, 0);
    let chance = 0;
    for (let mask = 0; mask < 1 << sizes.length; mask++) {
      let missing = 0;
      let count = 0;
      sizes.forEach((size, i) => {
        if (mask & (1 << i)) { missing += size; count++; }
      });
      chance += (count % 2 ? -1 : 1) * ((total - missing) / total) ** length;
    }
    return length * Math.log2(total) + Math.log2(chance);
  }

  /* Average time to guess: on average an attacker searches half of all possibilities. */
  function averageSeconds(bits, rate) {
    return 2 ** (bits - 1) / rate;
  }

  function plural(n, unit) {
    return `${n.toLocaleString("en-US")} ${unit}${n === 1 ? "" : "s"}`;
  }

  function twoFigures(n) {
    return Number(n.toPrecision(2));
  }

  function describeDuration(seconds) {
    if (seconds < 1) return "less than a second";
    if (seconds < MINUTE) return plural(Math.round(seconds), "second");
    if (seconds < HOUR) return plural(Math.round(seconds / MINUTE), "minute");
    if (seconds < DAY) return plural(Math.round(seconds / HOUR), "hour");
    if (seconds < YEAR) return plural(Math.round(seconds / DAY), "day");
    const years = seconds / YEAR;
    if (years < 1000) return plural(Math.round(years), "year");
    if (years < 1e6) return `about ${twoFigures(years).toLocaleString("en-US")} years`;
    if (years < 1e9) return `about ${twoFigures(years / 1e6)} million years`;
    if (years < 1e12) return `about ${twoFigures(years / 1e9)} billion years`;
    return "more than a trillion years";
  }

  /* Rated against the fast-hash attacker: a stolen, poorly protected password database. */
  function rate(bits) {
    const seconds = averageSeconds(bits, RATES.fast);
    if (seconds < DAY) return "Weak";
    if (seconds < YEAR) return "Fair";
    if (seconds < 1000 * YEAR) return "Good";
    return "Strong";
  }

  /* Which kinds of character a value contains. A space doesn't count as a symbol. */
  function contents(value) {
    return {
      upper: /[A-Z]/.test(value),
      lower: /[a-z]/.test(value),
      digit: /[0-9]/.test(value),
      symbol: [...value].some((c) => SYMBOLS.includes(c)),
    };
  }

  /* The five dice faces for a word's position in a 7,776-word list: 0 is 11111, 7775 is 66666. */
  function rollFor(index) {
    let roll = "";
    for (let i = 0; i < 5; i++) {
      roll = String((index % 6) + 1) + roll;
      index = Math.floor(index / 6);
    }
    return roll;
  }

  function describe(value, bits) {
    return {
      value,
      bits,
      length: [...value].length,
      rating: rate(bits),
      contents: contents(value),
      fast: describeDuration(averageSeconds(bits, RATES.fast)),
      slow: describeDuration(averageSeconds(bits, RATES.slow)),
      meetsNist: [...value].length >= NIST_MIN_LENGTH,
    };
  }

  function createGenerator(nextUint32) {
    /* A uniformly random integer from 0 to n - 1. Draws that fall in the incomplete block at
       the top of the 32-bit range are thrown away, so no value is more likely than another. */
    function randomBelow(n) {
      if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) {
        throw new RangeError(`randomBelow needs a whole number from 1 to 2^32, got ${n}`);
      }
      const limit = 2 ** 32 - (2 ** 32 % n);
      for (;;) {
        const x = nextUint32();
        if (x < limit) return x % n;
      }
    }

    function pick(chars) {
      return chars[randomBelow(chars.length)];
    }

    /* options: words (count), separator (setting name), capitalize, addDigit, addSymbol,
       symbols (the allowed symbol set). list: the wordlist. */
    function passphrase(options, list) {
      const count = options.words;
      const symbols = options.symbols;
      // A few words contain a hyphen (t-shirt, yo-yo). If hyphens aren't allowed, those words are
      // rolled again, so each word comes uniformly from the rest of the list.
      const hyphenOk = symbols.includes("-");
      const usable = hyphenOk ? list.length : list.filter((w) => !w.includes("-")).length;
      const chosen = [];
      while (chosen.length < count) {
        const index = randomBelow(list.length);
        if (hyphenOk || !list[index].includes("-")) {
          chosen.push({ word: list[index], roll: rollFor(index) });
        }
      }

      const tokens = chosen.map(({ word }) =>
        options.capitalize ? word[0].toUpperCase() + word.slice(1) : word
      );
      let bits = count * Math.log2(usable);

      // An extra digit or symbol goes at the end of a randomly chosen word.
      if (options.addDigit) {
        tokens[randomBelow(count)] += pick(DIGITS);
        bits += Math.log2(10 * count);
      }
      const canAddSymbol = options.addSymbol && symbols.length > 0;
      if (canAddSymbol) {
        tokens[randomBelow(count)] += pick(symbols);
        bits += Math.log2(symbols.length * count);
      }

      const separator = effectiveSeparator(options.separator, symbols);
      const pool = { digit: DIGITS, symbol: symbols, mixed: DIGITS + symbols }[separator];
      let value = tokens[0];
      for (let i = 1; i < count; i++) {
        value += (pool ? pick(pool) : FIXED_SEPARATORS[separator]) + tokens[i];
      }
      if (pool) bits += (count - 1) * Math.log2(pool.length);

      return Object.assign(describe(value, bits), {
        words: chosen,
        separator,
        addedSymbol: canAddSymbol,
      });
    }

    /* options: length, lower, upper, digits, symbols (booleans), symbolSet (allowed symbols),
       avoidLookalikes. Every chosen kind of character appears at least once. */
    function password(options) {
      const strip = (chars) =>
        options.avoidLookalikes ? [...chars].filter((c) => !LOOKALIKES.includes(c)).join("") : chars;
      const classes = [];
      if (options.lower) classes.push(strip(LOWER));
      if (options.upper) classes.push(strip(UPPER));
      if (options.digits) classes.push(strip(DIGITS));
      if (options.symbols) classes.push(strip(options.symbolSet));
      const used = classes.filter((chars) => chars.length > 0);
      if (used.length === 0) return null;

      const alphabet = used.join("");
      const length = options.length;
      for (let attempt = 0; attempt < 100000; attempt++) {
        let value = "";
        for (let i = 0; i < length; i++) value += pick(alphabet);
        if (used.every((chars) => [...chars].some((c) => value.includes(c)))) {
          return describe(value, passwordBits(used.map((chars) => chars.length), length));
        }
      }
      throw new Error("Couldn't make a password that contains every kind of character.");
    }

    return { randomBelow, passphrase, password };
  }

  const api = Object.assign(createGenerator(cryptoUint32), {
    createGenerator,
    parseSymbols,
    allowedSymbols,
    effectiveSeparator,
    passwordBits,
    averageSeconds,
    describeDuration,
    rate,
    contents,
    rollFor,
    LOWER,
    UPPER,
    DIGITS,
    SYMBOLS,
    LOOKALIKES,
    DEFAULT_EXCLUDED,
    FIXED_SEPARATORS,
    RATES,
    NIST_MIN_LENGTH,
  });

  root.PLGenerator = Object.freeze(api);
})(globalThis);
