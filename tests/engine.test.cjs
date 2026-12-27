"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Engine = require("../js/engine.js");
const { SNIPPETS, LANGUAGE_META } = require("../js/snippets.js");

const { createSession, normalizeCode, symbolInfo, STATUS, SYMBOL_GROUPS } = Engine;

function press(session, key) {
  return session.handleKey(key === "\n" ? "Enter" : key);
}

test("normalizeCode cleans line endings, whitespace, controls and common indentation", () => {
  const messy = [
    "\uFEFF",
    "\tif (ok) {",
    "\t\treturn 1;  ",
    "\t}",
    "",
    "",
  ].join("\r\n");
  assert.equal(normalizeCode(messy), "if (ok) {\n  return 1;\n}");
  assert.equal(normalizeCode("  one\r  two\r\n"), "one\ntwo");
  assert.equal(normalizeCode("a\u00A0b\tc"), "a b  c");
  assert.equal(normalizeCode("x\u0000y\u0007z\u007F"), "xyz");
  assert.equal(normalizeCode(" \t\n   \n\u00A0"), "");
  assert.equal(normalizeCode(""), "");
  assert.equal(normalizeCode(null), "");
  assert.equal(normalizeCode(42), "");
});

test("symbolInfo describes every symbol group and ignores letters", () => {
  assert.deepEqual(
    SYMBOL_GROUPS.map((group) => group.id),
    ["brackets", "quotes", "operators", "punctuation", "whitespace"]
  );
  assert.deepEqual(symbolInfo(" "), {
    char: " ",
    display: "␣",
    group: "whitespace",
    groupLabel: "空白",
  });
  assert.equal(symbolInfo("\n").display, "↵");
  assert.equal(symbolInfo("=").group, "operators");
  assert.equal(symbolInfo("\\").group, "punctuation");
  assert.equal(symbolInfo("`").group, "quotes");
  assert.equal(symbolInfo("a"), null);
  assert.equal(symbolInfo("中"), null);
});

test("session skips leading indentation and non-ASCII characters automatically", () => {
  const source = "  if (x) {\n    y = '中';\n  }";
  const session = createSession(source, { now: () => 500 });
  assert.equal(session.code, "if (x) {\n  y = '中';\n}");
  const autoIndexes = session.chars
    .map((item, index) => (item.auto ? index : -1))
    .filter((index) => index >= 0);
  assert.deepEqual(
    autoIndexes.map((index) => session.chars[index].ch),
    [" ", " ", "中"]
  );
  for (const index of autoIndexes) assert.equal(session.status[index], STATUS.AUTO);
  assert.equal(session.totalTypeable, session.chars.length - 3);
  assert.equal(session.cursor, 0);
  assert.equal(session.getExpected().ch, "i");
  assert.equal(session.startedAt, null);
});

test("autoIndent: false makes leading spaces typeable, but never skips inline spaces", () => {
  const source = "a b\n  c";
  const generous = createSession(source, { autoIndent: true });
  const strict = createSession(source, { autoIndent: false });
  assert.equal(strict.autoIndent, false);
  assert.equal(strict.totalTypeable - generous.totalTypeable, 2);
  assert.equal(strict.getExpected().ch, "a");
  assert.equal(press(strict, "a").type, "hit");
  assert.equal(press(strict, " ").type, "hit");
});

test("only fully empty or non-ASCII input produces a zero-typeable session", () => {
  for (const source of [" \t\n  ", "\u4E2D\u6587", "\u4E2D\u6587\u3002\uFF01"]) {
    const session = createSession(source);
    assert.equal(session.totalTypeable, 0);
    assert.equal(session.getExpected(), null);
    assert.equal(session.getStats().progress, 0);
    assert.equal(session.handleKey("a").type, "ignored");
  }
  // ASCII punctuation, even without any letters, is still valid practice code.
  assert.equal(createSession("!!!").totalTypeable, 3);
});

test("typing, misses, completion and WPM/accuracy math are deterministic", () => {
  let clock = 10000;
  const session = createSession("a+b", { now: () => clock });
  assert.deepEqual(session.getStats(), {
    started: false,
    finished: false,
    elapsedMs: 0,
    wpm: 0,
    accuracy: 1,
    progress: 0,
    typedChars: 0,
    totalTypeable: 3,
    keystrokes: 0,
    correctKeystrokes: 0,
    misses: 0,
    backspaces: 0,
    cursor: 0,
  });

  assert.deepEqual(session.handleKey("a"), { type: "hit", index: 0, cursor: 1 });
  let stats = session.getStats();
  assert.equal(stats.started, true);
  assert.equal(stats.elapsedMs, 0);
  assert.equal(stats.wpm, 12);
  assert.equal(stats.accuracy, 1);

  clock += 12000;
  assert.deepEqual(session.handleKey("+"), { type: "hit", index: 1, cursor: 2 });
  stats = session.getStats();
  assert.equal(stats.wpm, 2);
  assert.equal(stats.progress, 2 / 3);

  assert.deepEqual(session.handleKey("x"), {
    type: "miss",
    index: 2,
    expected: "b",
    received: "x",
  });
  stats = session.getStats();
  assert.equal(stats.cursor, 2);
  assert.equal(stats.typedChars, 2);
  assert.equal(stats.keystrokes, 3);
  assert.equal(stats.correctKeystrokes, 2);
  assert.equal(stats.misses, 1);
  assert.equal(stats.accuracy, 2 / 3);

  clock += 3000;
  assert.deepEqual(session.handleKey("b"), { type: "complete", index: 2, cursor: 3 });
  stats = session.getStats(clock + 99999);
  assert.equal(stats.finished, true);
  assert.equal(stats.elapsedMs, 15000);
  assert.equal(stats.typedChars, 3);
  assert.equal(stats.keystrokes, 4);
  assert.equal(stats.correctKeystrokes, 3);
  assert.equal(stats.misses, 1);
  assert.equal(stats.accuracy, 0.75);
  assert.equal(stats.progress, 1);
  assert.equal(stats.wpm, 2.4);
  assert.equal(session.finishedAt, clock);
  assert.equal(session.getExpected(), null);
  assert.deepEqual(session.handleKey("a"), { type: "ignored" });
  assert.deepEqual(session.handleKey("Backspace"), { type: "ignored" });
  assert.deepEqual(session.handleKey("Enter"), { type: "ignored" });
});

test("the first second is weighted at full value for live WPM", () => {
  let clock = 0;
  const one = createSession("a", { now: () => clock });
  one.handleKey("a");
  assert.equal(one.getStats().elapsedMs, 0);
  assert.equal(one.getStats().wpm, 12);

  const two = createSession("ab", { now: () => clock });
  clock = 5000;
  two.handleKey("a");
  clock = 5250;
  assert.equal(two.getStats().elapsedMs, 250);
  assert.equal(two.getStats().wpm, 12);
  clock = 68000;
  assert.equal(two.getStats().elapsedMs, 63000);
  assert.ok(Math.abs(two.getStats().wpm - (1 / 5) / (63 / 60)) < 1e-12);
});

test("Backspace rewinds one typed character and retyped keys count again", () => {
  let clock = 0;
  const session = createSession("a+b", { now: () => clock });
  assert.deepEqual(session.handleKey("Backspace"), { type: "ignored" });
  session.handleKey("a");
  session.handleKey("+");
  assert.equal(session.typedChars, 2);
  assert.deepEqual(session.handleKey("Backspace"), { type: "backspace", index: 1, cursor: 1 });
  assert.equal(session.cursor, 1);
  assert.equal(session.typedChars, 1);
  assert.equal(session.getExpected().ch, "+");
  assert.equal(session.status[1], STATUS.PENDING);

  assert.equal(session.handleKey("x").type, "miss");
  assert.equal(session.handleKey("+").type, "hit");
  assert.equal(session.handleKey("b").type, "complete");
  const stats = session.getStats();
  assert.equal(stats.typedChars, 3);
  assert.equal(stats.keystrokes, 5);
  assert.equal(stats.correctKeystrokes, 4);
  assert.equal(stats.misses, 1);
  assert.equal(stats.backspaces, 1);
  assert.equal(stats.accuracy, 0.8);
  const plus = session.getSymbolStats().find((row) => row.char === "+");
  assert.equal(plus.hits, 2);
  assert.equal(plus.misses, 1);
  assert.equal(plus.attempts, 3);
  assert.equal(plus.accuracy, 2 / 3);
  assert.equal(plus.errorRate, 1 / 3);
});

test("Enter completes a line, indentation is skipped, and Backspace crosses it", () => {
  let clock = 0;
  const session = createSession("f() {\n  return 1;\n}", { now: () => clock });
  for (const ch of "f() {") {
    clock += 50;
    assert.equal(session.handleKey(ch).type, "hit");
  }
  assert.equal(session.getExpected().ch, "\n");
  assert.deepEqual(session.handleKey("\n"), { type: "ignored" });
  const newlineIndex = session.cursor;
  const enter = session.handleKey("Enter");
  assert.equal(enter.type, "hit");
  assert.equal(enter.index, newlineIndex);
  assert.equal(session.getExpected().ch, "r");
  assert.equal(session.chars[session.cursor].line, 1);
  assert.equal(session.chars[session.cursor].col, 2);
  assert.equal(session.status[newlineIndex + 1], STATUS.AUTO);
  assert.equal(session.status[newlineIndex + 2], STATUS.AUTO);
  assert.equal(session.typedChars, 6);

  clock += 50;
  assert.deepEqual(session.handleKey("Backspace"), {
    type: "backspace",
    index: newlineIndex,
    cursor: newlineIndex,
  });
  assert.equal(session.getExpected().ch, "\n");
  assert.equal(session.typedChars, 5);
  assert.equal(session.handleKey("Enter").type, "hit");
  assert.equal(session.getExpected().ch, "r");
  assert.equal(session.typedChars, 6);
});

test("non-ASCII glyphs are transparent mid-line", () => {
  const session = createSession('x = "中";');
  for (const ch of 'x = "') assert.equal(session.handleKey(ch).type, "hit");
  assert.equal(session.getExpected().ch, '"');
  assert.equal(session.chars[session.cursor - 1].ch, "中");
  assert.equal(session.handleKey('"').type, "hit");
  assert.equal(session.getExpected().ch, ";");
  assert.equal(session.handleKey(";").type, "complete");
  assert.equal(session.getStats().typedChars, session.totalTypeable);
});

test("unsupported keys are ignored without starting the timer or counting", () => {
  let nowCalls = 0;
  const session = createSession("a", { now: () => { nowCalls += 1; return 0; } });
  for (const key of ["Tab", "Shift", "Alt", "", null, undefined, "ab", "\n"]) {
    assert.deepEqual(session.handleKey(key), { type: "ignored" });
  }
  assert.equal(nowCalls, 0);
  const stats = session.getStats();
  assert.equal(stats.started, false);
  assert.equal(stats.keystrokes, 0);
  assert.equal(stats.misses, 0);
  assert.equal(session.getExpected().ch, "a");

  const emoji = createSession("a", { now: () => 0 });
  assert.deepEqual(emoji.handleKey("\u{1F600}"), {
    type: "miss",
    index: 0,
    expected: "a",
    received: "\u{1F600}",
  });
});

test("symbol report is grouped in display order with independent error rates", () => {
  let clock = 0;
  const source = 'a = (b[i] + {x: "中"});\nreturn `v`;';
  const session = createSession(source, { now: () => clock });
  const wobbly = new Set(["=", "(", "\n", " ", ";"]);
  let expectedMisses = 0;
  let guard = 0;
  while (session.finishedAt === null && guard < 200) {
    const expected = session.getExpected();
    assert.ok(expected, "session should still expect a character");
    if (wobbly.has(expected.ch)) {
      const miss = session.handleKey("#");
      assert.equal(miss.type, "miss");
      assert.equal(miss.expected, expected.ch);
      expectedMisses += 1;
    }
    clock += 40;
    const result = press(session, expected.ch);
    assert.ok(result.type === "hit" || result.type === "complete");
    guard += 1;
  }
  const stats = session.getStats();
  assert.equal(stats.finished, true);
  assert.equal(stats.typedChars, session.totalTypeable);
  assert.equal(stats.misses, expectedMisses);
  assert.ok(expectedMisses > wobbly.size, "spaces occur more than once");
  assert.equal(stats.accuracy, guard / (guard + expectedMisses));

  const rows = session.getSymbolStats();
  const expectedOrder = ["(", ")", "[", "]", "{", "}", '"', "`", "+", "=", ";", ":", " ", "\n"];
  assert.deepEqual(rows.map((row) => row.char), expectedOrder);
  assert.equal(rows.some((row) => row.char === "中" || row.char === "a"), false);
  assert.equal(rows.find((row) => row.char === " ").display, "␣");
  assert.equal(rows.find((row) => row.char === "\n").display, "↵");
  const equals = rows.find((row) => row.char === "=");
  assert.deepEqual(
    { hits: equals.hits, misses: equals.misses, attempts: equals.attempts },
    { hits: 1, misses: 1, attempts: 2 }
  );
  assert.equal(equals.accuracy, 0.5);
  assert.equal(equals.errorRate, 0.5);
  const paren = rows.find((row) => row.char === "(");
  assert.equal(paren.group, "brackets");
  assert.equal(paren.groupLabel, "括号");
  assert.equal(paren.hits, 1);
  assert.equal(paren.misses, 1);
  const plus = rows.find((row) => row.char === "+");
  assert.equal(plus.hits, 1);
  assert.equal(plus.misses, 0);
  assert.equal(plus.accuracy, 1);
  assert.equal(plus.errorRate, 0);
  const spaces = [...session.code].filter((ch) => ch === " ").length;
  const spaceRow = rows.find((row) => row.char === " ");
  assert.equal(spaceRow.hits, spaces);
  assert.equal(spaceRow.misses, spaces);
  assert.equal(spaceRow.accuracy, 0.5);
});

test("all six built-in snippets are well-formed and completable keystroke by keystroke", () => {
  assert.equal(SNIPPETS.length, 6);
  assert.equal(new Set(SNIPPETS.map((snippet) => snippet.id)).size, SNIPPETS.length);
  assert.deepEqual(Object.keys(LANGUAGE_META).sort(), ["javascript", "plaintext", "python", "typescript"]);
  const usedLanguages = new Set();
  for (const snippet of SNIPPETS) {
    for (const field of ["id", "language", "languageLabel", "file", "level", "title", "blurb", "code"]) {
      assert.equal(typeof snippet[field], "string", snippet.id + " missing " + field);
      assert.ok(snippet[field].length > 0, snippet.id + " has empty " + field);
    }
    assert.ok(LANGUAGE_META[snippet.language], "known language for " + snippet.id);
    assert.equal(LANGUAGE_META[snippet.language].label, snippet.languageLabel);
    usedLanguages.add(snippet.language);
    if (snippet.language === "javascript") {
      assert.doesNotThrow(() => new Function(snippet.code), "valid JS syntax in " + snippet.id);
    }

    let clock = 1000;
    const session = createSession(snippet.code, { now: () => clock });
    assert.ok(session.totalTypeable > 80, snippet.id + " should be a substantial exercise");
    assert.ok(session.totalTypeable < 600, snippet.id + " should stay approachable");
    assert.ok(!session.code.includes("\t"), snippet.id + " should have tabs normalized");
    assert.ok(!/ +$/m.test(session.code), snippet.id + " should have no trailing spaces");
    for (const item of session.chars) {
      if (!item.auto) assert.ok(/^[\x20-\x7E\n]$/.test(item.ch), snippet.id + " has non-typeable pending char");
    }
    let guard = 0;
    while (session.finishedAt === null && guard < 1000) {
      const expected = session.getExpected();
      assert.ok(expected, snippet.id + " stalled before completion");
      clock += 45;
      const outcome = press(session, expected.ch);
      assert.ok(outcome.type === "hit" || outcome.type === "complete", snippet.id + " rejected expected key");
      guard += 1;
    }
    const stats = session.getStats();
    assert.equal(stats.finished, true, snippet.id + " did not finish");
    assert.equal(stats.typedChars, session.totalTypeable);
    assert.equal(stats.keystrokes, session.totalTypeable);
    assert.equal(stats.misses, 0);
    assert.equal(stats.accuracy, 1);
    assert.equal(stats.progress, 1);
    assert.ok(stats.wpm > 0 && Number.isFinite(stats.wpm));
    assert.ok(session.getSymbolStats().length > 0, snippet.id + " should exercise symbols");
  }
  assert.deepEqual([...usedLanguages].sort(), ["javascript", "python", "typescript"]);
});

test("symbols appearing only in misses still get a row with zero hits", () => {
  const session = createSession("(", { now: () => 0 });
  assert.equal(session.handleKey("9").type, "miss");
  assert.equal(session.totalTypeable, 1);
  assert.equal(session.getStats().started, true);
  assert.equal(session.getStats().misses, 1);
  const rows = session.getSymbolStats();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].char, "(");
  assert.equal(rows[0].hits, 0);
  assert.equal(rows[0].misses, 1);
  assert.equal(rows[0].accuracy, 0);
  assert.equal(rows[0].errorRate, 1);
  assert.equal(session.handleKey("(").type, "complete");
});
