/*
 * codetype engine — pure typing / metrics logic, no DOM dependencies.
 * Works as a classic browser script (window.CodeTypeEngine) and as a CommonJS module.
 */
(function initCodeTypeEngine(root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CodeTypeEngine = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function buildEngine() {
  "use strict";

  const STATUS = Object.freeze({ PENDING: 0, CORRECT: 1, AUTO: 2 });

  const SYMBOL_GROUPS = Object.freeze([
    { id: "brackets", label: "括号", chars: ["(", ")", "[", "]", "{", "}", "<", ">"] },
    { id: "quotes", label: "引号", chars: ['"', "'", "`"] },
    { id: "operators", label: "运算符", chars: ["+", "-", "*", "/", "%", "=", "!", "&", "|", "^", "~", "?"] },
    { id: "punctuation", label: "标点", chars: [".", ",", ";", ":", "_", "@", "#", "$", "\\"] },
    { id: "whitespace", label: "空白", chars: [" ", "\n"] },
  ]);

  const DISPLAY = Object.freeze({ " ": "␣", "\n": "↵", "\\": "\\" });
  const SYMBOL_INFO = new Map();
  for (const group of SYMBOL_GROUPS) {
    for (const ch of group.chars) {
      SYMBOL_INFO.set(ch, {
        char: ch,
        display: Object.prototype.hasOwnProperty.call(DISPLAY, ch) ? DISPLAY[ch] : ch,
        group: group.id,
        groupLabel: group.label,
      });
    }
  }

  /**
   * Normalize pasted / imported source into a clean exercise text:
   * - unify line endings, expand tabs, strip a BOM and invisible control chars
   * - remove trailing whitespace and leading/trailing blank lines
   * - dedent the common leading indentation
   */
  function normalizeCode(raw) {
    if (typeof raw !== "string") return "";
    let text = raw
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n")
      .replace(/\u00a0/g, " ")
      .replace(/\t/g, "  ")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");

    let lines = text.split("\n").map(function trimEnd(line) {
      return line.replace(/[ ]+$/g, "");
    });

    while (lines.length && lines[0].trim() === "") lines.shift();
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    if (!lines.length) return "";

    let minIndent = Infinity;
    for (const line of lines) {
      if (!line.trim()) continue;
      const indent = line.match(/^ */)[0].length;
      if (indent < minIndent) minIndent = indent;
    }
    if (!Number.isFinite(minIndent)) minIndent = 0;
    lines = lines.map(function dedent(line) {
      return line.slice(minIndent);
    });
    return lines.join("\n");
  }

  function symbolInfo(ch) {
    return SYMBOL_INFO.get(ch) || null;
  }

  function isPrintableAscii(ch) {
    if (ch === " ") return true;
    if (ch.length !== 1) return false; // non-BMP code point
    const cp = ch.charCodeAt(0);
    return cp >= 33 && cp <= 126;
  }

  function bump(map, key) {
    map.set(key, (map.get(key) || 0) + 1);
  }

  /**
   * Create a typing session for a piece of source code.
   * options.autoIndent (default true): leading spaces are skipped automatically.
   * options.now: injectable clock for deterministic tests.
   */
  function createSession(rawCode, options) {
    const opts = options || {};
    const code = normalizeCode(rawCode);
    const autoIndent = opts.autoIndent !== false;
    const nowFn = typeof opts.now === "function" ? opts.now : function defaultNow() { return Date.now(); };

    const chars = [];
    let line = 0;
    let col = 0;

    const sourceLines = code.split("\n");
    for (const lineText of sourceLines) {
      let inLeadingWhitespace = true;
      for (const ch of lineText) {
        const isSpace = ch === " ";
        let auto = !isPrintableAscii(ch);
        if (autoIndent && inLeadingWhitespace && isSpace) auto = true;
        if (!isSpace) inLeadingWhitespace = false;
        chars.push({ ch, auto, line, col });
        col += 1;
      }
      if (line < sourceLines.length - 1) {
        chars.push({ ch: "\n", auto: false, line, col });
        line += 1;
        col = 0;
      }
    }

    const status = new Uint8Array(chars.length);
    let totalTypeable = 0;
    for (let i = 0; i < chars.length; i += 1) {
      if (chars[i].auto) {
        status[i] = STATUS.AUTO;
      } else {
        totalTypeable += 1;
      }
    }

    let cursor = 0;
    let typedChars = 0;
    let keystrokes = 0;
    let correctKeystrokes = 0;
    let backspaces = 0;
    let startedAt = null;
    let finishedAt = null;
    const hits = new Map();
    const misses = new Map();

    function skipAuto() {
      while (cursor < chars.length && status[cursor] === STATUS.AUTO) {
        cursor += 1;
      }
    }

    skipAuto();

    function handleBackspace() {
      if (finishedAt !== null) return { type: "ignored" };
      let index = cursor - 1;
      while (index >= 0 && status[index] === STATUS.AUTO) index -= 1;
      if (index < 0) return { type: "ignored" };

      status[index] = STATUS.PENDING;
      cursor = index;
      typedChars -= 1;
      backspaces += 1;
      return { type: "backspace", index, cursor };
    }

    /**
     * Feed one key. key is "Enter", "Backspace", or a single character
     * (for example "a", "{", " "). Returns an event describing what happened.
     */
    function handleKey(key) {
      if (finishedAt !== null) return { type: "ignored" };
      if (key === "Backspace") return handleBackspace();

      let typed;
      if (key === "Enter") {
        typed = "\n";
      } else if (typeof key === "string" && Array.from(key).length === 1 && key !== "\n") {
        typed = key;
      } else {
        return { type: "ignored" };
      }

      if (cursor >= chars.length) return { type: "ignored" };
      if (startedAt === null) startedAt = nowFn();

      const expected = chars[cursor].ch;
      const index = cursor;
      keystrokes += 1;

      if (typed === expected) {
        correctKeystrokes += 1;
        if (SYMBOL_INFO.has(expected)) bump(hits, expected);
        status[cursor] = STATUS.CORRECT;
        typedChars += 1;
        cursor += 1;
        skipAuto();

        if (cursor >= chars.length) {
          finishedAt = nowFn();
          return { type: "complete", index, cursor };
        }
        return { type: "hit", index, cursor };
      }

      if (SYMBOL_INFO.has(expected)) bump(misses, expected);
      return { type: "miss", index, expected, received: typed };
    }

    function getStats(now) {
      const clock = typeof now === "number" ? now : nowFn();
      let elapsedMs = 0;
      if (startedAt !== null) {
        const end = finishedAt !== null ? finishedAt : clock;
        elapsedMs = Math.max(0, end - startedAt);
      }
      // Start the clock on the first keystroke, but give that first second
      // full weight so a single character never reports an absurd live WPM.
      const minutes = Math.max(elapsedMs, 1000) / 60000;
      const wpm = minutes > 0 ? (typedChars / 5) / minutes : 0;
      return {
        started: startedAt !== null,
        finished: finishedAt !== null,
        elapsedMs,
        wpm,
        accuracy: keystrokes > 0 ? correctKeystrokes / keystrokes : 1,
        progress: totalTypeable > 0 ? typedChars / totalTypeable : 0,
        typedChars,
        totalTypeable,
        keystrokes,
        correctKeystrokes,
        misses: keystrokes - correctKeystrokes,
        backspaces,
        cursor,
      };
    }

    /** Per-symbol keystroke report, grouped for the heatmap. */
    function getSymbolStats() {
      const keys = new Set();
      for (const ch of hits.keys()) keys.add(ch);
      for (const ch of misses.keys()) keys.add(ch);

      const order = new Map();
      let position = 0;
      for (const group of SYMBOL_GROUPS) {
        for (const ch of group.chars) {
          order.set(ch, position);
          position += 1;
        }
      }

      return Array.from(keys)
        .map(function toRow(ch) {
          const info = SYMBOL_INFO.get(ch);
          const hit = hits.get(ch) || 0;
          const miss = misses.get(ch) || 0;
          const attempts = hit + miss;
          return {
            char: ch,
            display: info.display,
            group: info.group,
            groupLabel: info.groupLabel,
            hits: hit,
            misses: miss,
            attempts,
            accuracy: attempts > 0 ? hit / attempts : 1,
            errorRate: attempts > 0 ? miss / attempts : 0,
          };
        })
        .sort(function byGroupThenOrder(a, b) {
          return order.get(a.char) - order.get(b.char);
        });
    }

    return {
      code,
      chars,
      status,
      autoIndent,
      totalTypeable,
      handleKey,
      getStats,
      getSymbolStats,
      getExpected: function getExpected() {
        return cursor < chars.length ? chars[cursor] : null;
      },
      get cursor() {
        return cursor;
      },
      get typedChars() {
        return typedChars;
      },
      get keystrokes() {
        return keystrokes;
      },
      get correctKeystrokes() {
        return correctKeystrokes;
      },
      get startedAt() {
        return startedAt;
      },
      get finishedAt() {
        return finishedAt;
      },
    };
  }

  return {
    STATUS,
    SYMBOL_GROUPS,
    normalizeCode,
    symbolInfo,
    createSession,
  };
});
