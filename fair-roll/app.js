/* Page code for Fair Roll, the passphrase generator: reads the controls, keeps the settings in the URL
   fragment and shows the result. The generating itself is in generator.js.
   Generated values are never put in the URL, storage, the title, or the console. */
(function () {
  "use strict";

  const G = globalThis.PLGenerator;
  const WORDS = globalThis.PLWords;
  const $ = (id) => document.getElementById(id);

  const DEFAULTS = Object.freeze({
    mode: "passphrase",
    words: 6,
    sep: "hyphen",
    caps: true,
    num: true,
    sym: false,
    len: 20,
    upper: true,
    lower: true,
    digits: true,
    symbols: true,
    similar: false,
    symmode: "except",
    symtext: G ? G.DEFAULT_EXCLUDED : "",
  });
  const LIMITS = { words: [3, 12], len: [8, 128] };
  const CHOICES = {
    mode: ["passphrase", "password"],
    sep: ["hyphen", "space", "period", "underscore", "none", "digit", "symbol", "mixed"],
    symmode: ["except", "only"],
  };
  const CHECKBOXES = ["caps", "num", "sym", "upper", "lower", "digits", "symbols", "similar"];

  const SYMBOL_NAMES = {
    "!": "exclamation mark", '"': "double quote", "#": "number sign", "$": "dollar sign", "%": "percent sign",
    "&": "ampersand", "'": "apostrophe", "(": "left parenthesis", ")": "right parenthesis",
    "*": "asterisk", "+": "plus sign", ",": "comma", "-": "hyphen", ".": "period", "/": "slash",
    ":": "colon", ";": "semicolon", "<": "less-than sign", "=": "equals sign", ">": "greater-than sign",
    "?": "question mark", "@": "at sign", "[": "left square bracket", "\\": "backslash",
    "]": "right square bracket", "^": "caret", "_": "underscore", "`": "backtick",
    "{": "left curly brace", "|": "vertical bar", "}": "right curly brace", "~": "tilde",
  };
  const SEPARATOR_PLURALS = { hyphen: "hyphens", period: "periods", underscore: "underscores", space: "spaces" };
  const CONTENT_NAMES = { upper: "uppercase", lower: "lowercase", digit: "numbers", symbol: "symbols" };

  const form = $("options");
  const separatorSelect = $("separator");
  const separatorLabels = {};
  for (const option of separatorSelect.options) separatorLabels[option.value] = option.textContent;

  let settings = { ...DEFAULTS };
  let current = null;
  let copyTimer = 0;
  let chipFocusIndex = -1;

  const clamp = (n, [min, max]) => Math.min(max, Math.max(min, n));
  const capitalize = (s) => s[0].toUpperCase() + s.slice(1);

  /* "a and b", or "a, b, and c" with a serial comma. */
  function joinList(items, word) {
    if (items.length < 2) return items.join("");
    if (items.length === 2) return `${items[0]} ${word} ${items[1]}`;
    return `${items.slice(0, -1).join(", ")}, ${word} ${items[items.length - 1]}`;
  }

  /* Settings <-> URL fragment. Only settings that differ from the defaults are written. */

  function readFragment() {
    const params = new URLSearchParams(location.hash.slice(1));
    const next = { ...DEFAULTS };
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      if (!params.has(key)) continue;
      const raw = params.get(key);
      if (typeof fallback === "boolean") {
        if (raw === "1" || raw === "0") next[key] = raw === "1";
      } else if (typeof fallback === "number") {
        const n = parseInt(raw, 10);
        if (Number.isFinite(n)) next[key] = clamp(n, LIMITS[key]);
      } else if (CHOICES[key]) {
        if (CHOICES[key].includes(raw)) next[key] = raw;
      } else {
        next[key] = raw.slice(0, 200);
      }
    }
    return next;
  }

  function writeFragment() {
    const params = new URLSearchParams();
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      const value = settings[key];
      if (value === fallback) continue;
      params.set(key, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
    }
    const query = params.toString();
    try {
      history.replaceState(null, "", location.pathname + location.search + (query ? `#${query}` : ""));
    } catch {
      // Some browsers refuse to change the address of a page opened from disk. The settings still work.
    }
  }

  /* Settings <-> controls */

  function applyToControls() {
    document.querySelector(`input[name="mode"][value="${settings.mode}"]`).checked = true;
    document.querySelector(`input[name="symmode"][value="${settings.symmode}"]`).checked = true;
    $("words").value = settings.words;
    $("len").value = settings.len;
    separatorSelect.value = settings.sep;
    for (const id of CHECKBOXES) $(id).checked = settings[id];
    $("symtext").value = settings.symtext;
  }

  /* Reads the controls. While someone is typing in a number box, an out-of-range value is used
     clamped but left as typed, so typing "12" isn't interrupted at "1". */
  function readControls() {
    const next = { ...settings };
    next.mode = document.querySelector('input[name="mode"]:checked').value;
    next.symmode = document.querySelector('input[name="symmode"]:checked').value;
    for (const key of ["words", "len"]) {
      const n = parseInt($(key).value, 10);
      if (Number.isFinite(n)) next[key] = clamp(n, LIMITS[key]);
    }
    next.sep = separatorSelect.value;
    for (const id of CHECKBOXES) next[id] = $(id).checked;
    next.symtext = $("symtext").value.slice(0, 200);
    return next;
  }

  /* Option states that depend on which symbols are allowed */

  function updateSymbolControls(symbols) {
    const count = symbols.length;
    $("chips-label").textContent =
      count === 0 ? "No symbols allowed." :
      `${count} symbol${count === 1 ? "" : "s"} allowed. Select one to stop using it.`;

    const list = $("chips");
    list.replaceChildren(...[...symbols].map((c) => {
      const item = document.createElement("li");
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.dataset.symbol = c;
      chip.textContent = c;
      chip.setAttribute("aria-label", `Stop using ${SYMBOL_NAMES[c]}`);
      item.append(chip);
      return item;
    }));
    if (chipFocusIndex >= 0) {
      const chips = list.querySelectorAll(".chip");
      (chips[Math.min(chipFocusIndex, chips.length - 1)] || $("symtext")).focus();
      chipFocusIndex = -1;
    }

    for (const option of separatorSelect.options) {
      const char = G.FIXED_SEPARATORS[option.value];
      const needsSymbol = char ? char !== " " && !symbols.includes(char) : (option.value === "symbol" || option.value === "mixed") && count === 0;
      option.disabled = needsSymbol;
      option.textContent = separatorLabels[option.value] + (needsSymbol ? " (not allowed)" : "");
    }

    const used = G.effectiveSeparator(settings.sep, symbols);
    showNote("separator-note", used === settings.sep ? "" :
      settings.sep in SEPARATOR_PLURALS
        ? `${capitalize(SEPARATOR_PLURALS[settings.sep])} aren’t allowed, so words are separated by ${SEPARATOR_PLURALS[used]}.`
        : "No symbols are allowed, so the separators are random digits.");

    $("sym").disabled = count === 0;
    showNote("sym-note", settings.sym && count === 0 ? "No symbols are allowed, so none is added." : "");

    const passwordSymbols = settings.similar ? [...symbols].filter((c) => !G.LOOKALIKES.includes(c)) : [...symbols];
    $("symbols").disabled = passwordSymbols.length === 0;
    showNote("password-note", settings.symbols && passwordSymbols.length === 0 ? "No symbols are allowed, so the password has none." : "");
  }

  function showNote(id, text) {
    $(id).textContent = text;
    $(id).hidden = !text;
  }

  function updateMode() {
    const passphrase = settings.mode === "passphrase";
    $("passphrase-options").hidden = !passphrase;
    $("password-options").hidden = passphrase;
    $("dice").hidden = !passphrase;
    $("secret").classList.toggle("is-password", !passphrase);
    $("regenerate").textContent = passphrase ? "New passphrase" : "New password";
  }

  /* Generating and showing the result */

  function generate(announce) {
    const symbols = G.allowedSymbols(settings.symmode, settings.symtext);
    updateSymbolControls(symbols);
    try {
      current = settings.mode === "passphrase"
        ? G.passphrase({
            words: settings.words,
            separator: settings.sep,
            capitalize: settings.caps,
            addDigit: settings.num,
            addSymbol: settings.sym,
            symbols,
          }, WORDS)
        : G.password({
            length: settings.len,
            upper: settings.upper,
            lower: settings.lower,
            digits: settings.digits,
            symbols: settings.symbols,
            symbolSet: symbols,
            avoidLookalikes: settings.similar,
          });
    } catch (error) {
      current = null;
      showResult(error.message);
      return;
    }
    showResult(current ? "" : "Choose at least one kind of character.");
    if (announce) announceResult();
  }

  function showResult(problem) {
    $("error").textContent = problem;
    $("error").hidden = !problem;
    $("summary").hidden = !current;
    $("copy").disabled = !current;
    resetCopyButton();
    if (!current) {
      $("secret").replaceChildren();
      return;
    }

    paintSecret(current.value);
    const rating = $("rating");
    rating.textContent = current.rating;
    rating.dataset.rating = current.rating.toLowerCase();
    $("bits").textContent = `${Math.floor(current.bits)} bits`;
    $("length").textContent = `${current.length} characters`;
    $("time-fast").textContent = `${capitalize(current.fast)} to guess`;
    $("time-slow").textContent = `${capitalize(current.slow)} to guess`;
    $("length-check").textContent = current.meetsNist
      ? `${current.length} characters, at least the ${G.NIST_MIN_LENGTH} that NIST requires.`
      : `${current.length} characters, fewer than the ${G.NIST_MIN_LENGTH} NIST requires for a password used on its own.`;

    const kinds = Object.keys(CONTENT_NAMES);
    const present = kinds.filter((k) => current.contents[k]).map((k) => CONTENT_NAMES[k]);
    const missing = kinds.filter((k) => !current.contents[k]).map((k) => CONTENT_NAMES[k]);
    $("contains").textContent =
      capitalize(joinList(present, "and")) + (missing.length ? `. No ${joinList(missing, "or")}.` : ".");

    if (current.words) {
      $("dice-list").replaceChildren(...current.words.map(({ word, roll }) => {
        const item = document.createElement("li");
        const rollSpan = document.createElement("span");
        rollSpan.className = "roll";
        rollSpan.textContent = roll;
        item.append(rollSpan, word);
        return item;
      }));
    }
  }

  /* Digits and symbols get their own colors; spaces get a faint underline so they can be counted.
     Built with text nodes only, and the Copy button copies the stored value, not the page text. */
  function paintSecret(value) {
    const kindOf = (c) => (/[0-9]/.test(c) ? "digit" : G.SYMBOLS.includes(c) ? "symbol" : c === " " ? "space" : "");
    const parts = [];
    let run = "";
    let runKind = null;
    const flush = () => {
      if (!run) return;
      if (runKind) {
        const span = document.createElement("span");
        span.className = runKind;
        span.textContent = run;
        parts.push(span);
      } else {
        parts.push(document.createTextNode(run));
      }
      run = "";
    };
    for (const c of value) {
      const kind = kindOf(c);
      if (kind !== runKind) flush();
      runKind = kind;
      run += c;
    }
    flush();
    $("secret").replaceChildren(...parts);
  }

  function say(message) {
    const status = $("status");
    status.textContent = "";
    setTimeout(() => { status.textContent = message; }, 50);
  }

  function announceResult() {
    if (!current) {
      say($("error").textContent);
      return;
    }
    const kind = settings.mode === "passphrase" ? "passphrase" : "password";
    say(`New ${kind}. ${current.rating}, ${Math.floor(current.bits)} bits, ${current.length} characters.`);
  }

  /* Copying */

  function resetCopyButton() {
    clearTimeout(copyTimer);
    $("copy").textContent = "Copy";
  }

  async function copy() {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.value);
      $("copy").textContent = "Copied";
      clearTimeout(copyTimer);
      copyTimer = setTimeout(resetCopyButton, 2000);
      say("Copied to the clipboard.");
    } catch {
      // No clipboard access (an old browser, or a page opened from disk): select the text instead.
      const range = document.createRange();
      range.selectNodeContents($("secret"));
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      say("Selected. Press Command-C or Control-C to copy.");
    }
  }

  /* Events */

  function onControlsChanged(announce) {
    const previousMode = settings.mode;
    settings = readControls();
    if (settings.mode !== previousMode) updateMode();
    writeFragment();
    generate(announce);
  }

  // input fires on every keystroke and click: regenerate quietly.
  form.addEventListener("input", () => onControlsChanged(false));
  // change fires once an edit is finished: tidy any out-of-range number and announce the result.
  form.addEventListener("change", (event) => {
    if (event.target.type === "number") event.target.value = settings[event.target.name];
    announceResult();
  });
  form.addEventListener("submit", (event) => event.preventDefault());

  for (const radio of document.querySelectorAll('input[name="mode"]')) {
    radio.addEventListener("change", () => onControlsChanged(true));
  }

  form.addEventListener("click", (event) => {
    const step = event.target.closest("[data-step]");
    if (step) {
      const input = $(step.dataset.target);
      const key = input.name;
      input.value = clamp(settings[key] + Number(step.dataset.step), LIMITS[key]);
      onControlsChanged(true);
      return;
    }

    const chip = event.target.closest(".chip");
    if (chip) {
      const c = chip.dataset.symbol;
      const text = $("symtext");
      // Stop using this symbol: take it out of an "only" list, or add it to an "except" list.
      text.value = settings.symmode === "only" ? text.value.split(c).join("") : text.value + c;
      chipFocusIndex = [...$("chips").querySelectorAll(".chip")].indexOf(chip);
      onControlsChanged(false);
      say(`${capitalize(SYMBOL_NAMES[c])} removed.`);
      return;
    }

    if (event.target.closest("#symbols-reset")) {
      $("symtext").value = DEFAULTS.symtext;
      document.querySelector('input[name="symmode"][value="except"]').checked = true;
      onControlsChanged(false);
      say("Symbols reset.");
    }
  });

  $("regenerate").addEventListener("click", () => generate(true));
  $("copy").addEventListener("click", copy);

  window.addEventListener("hashchange", () => {
    settings = readFragment();
    applyToControls();
    updateMode();
    generate(false);
  });

  /* Start */

  $("generator").hidden = false;
  if (!G || !WORDS) {
    showResult("The generator didn’t load. Try reloading the page.");
    return;
  }
  settings = readFragment();
  applyToControls();
  updateMode();
  generate(false);
})();
