/*
 * codetype app — UI wiring, local progress, heatmap, and shareable scorecard.
 * No frameworks, no network calls, no dependencies.
 */
(function initCodeTypeApp() {
  "use strict";

  const Engine = window.CodeTypeEngine;
  const SNIPPETS = window.CodeTypeSnippets;
  const LANGUAGE_META = window.CodeTypeLanguageMeta || {};

  if (!Engine || !Array.isArray(SNIPPETS)) {
    console.error("codetype: engine or snippets failed to load.");
    return;
  }

  const STORAGE_KEY = "codetype:v1";
  const MAX_IMPORT_CHARS = 20000;
  const MAX_IMPORT_FILE_BYTES = 256 * 1024;
  const DEFAULT_TITLE = document.title;
  const EXT_BY_LANGUAGE = { javascript: "js", typescript: "ts", python: "py", plaintext: "txt" };
  const CARD_WIDTH = 1200;
  const CARD_HEIGHT = 630;
  const CARD_MONO = '"Cascadia Code", Consolas, "Microsoft YaHei", monospace';
  const CARD_SANS = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif';
  const SNIPPET_BY_ID = new Map();
  for (const snippet of SNIPPETS) SNIPPET_BY_ID.set(snippet.id, snippet);

  function byId(id) {
    const node = document.getElementById(id);
    if (!node) throw new Error("codetype: missing #" + id);
    return node;
  }

  const els = {
    brandButton: byId("brand-button"),
    landingNav: byId("landing-nav"),
    navImport: byId("nav-import"),
    sessionExit: byId("session-exit"),
    sessionExitLabel: byId("session-exit-label"),
    screenLanding: byId("screen-landing"),
    screenTyping: byId("screen-typing"),
    screenSummary: byId("screen-summary"),
    library: byId("library"),
    heroStart: byId("hero-start"),
    heroImport: byId("hero-import"),
    heroRecord: byId("hero-record"),
    filterRow: byId("filter-row"),
    snippetGrid: byId("snippet-grid"),
    sessionTitle: byId("session-title"),
    sessionLang: byId("session-lang"),
    statWpm: byId("stat-wpm"),
    statAccuracy: byId("stat-accuracy"),
    statAccuracyHint: byId("stat-accuracy-hint"),
    statTime: byId("stat-time"),
    statMisses: byId("stat-misses"),
    statMissesHint: byId("stat-misses-hint"),
    editorTitle: byId("editor-title"),
    editorProgressText: byId("editor-progress-text"),
    progressBar: byId("progress-bar"),
    editorScroll: byId("editor-scroll"),
    codeView: byId("code-view"),
    typingTip: byId("typing-tip"),
    typingLive: byId("typing-live"),
    recordBadge: byId("record-badge"),
    summaryHeadline: byId("summary-headline"),
    summarySnippet: byId("summary-snippet"),
    summaryVerdict: byId("summary-verdict"),
    resultWpm: byId("result-wpm"),
    resultWpmNote: byId("result-wpm-note"),
    resultAccuracy: byId("result-accuracy"),
    resultAttempts: byId("result-attempts"),
    resultTime: byId("result-time"),
    resultTimeNote: byId("result-time-note"),
    resultChars: byId("result-chars"),
    resultCharsNote: byId("result-chars-note"),
    symbolHeatmap: byId("symbol-heatmap"),
    weakSpot: byId("weak-spot"),
    btnRetry: byId("btn-retry"),
    btnLibrary: byId("btn-library"),
    btnSaveCard: byId("btn-save-card"),
    importModal: byId("import-modal"),
    importClose: byId("import-close"),
    importLanguage: byId("import-language"),
    importFile: byId("import-file"),
    importFileName: byId("import-file-name"),
    importDropzone: byId("import-dropzone"),
    importTextarea: byId("import-textarea"),
    importCount: byId("import-count"),
    importError: byId("import-error"),
    importStart: byId("import-start"),
    importCancel: byId("import-cancel"),
    toast: byId("toast"),
  };

  const state = {
    view: "landing",
    filter: "all",
    exercise: null,
    session: null,
    charEls: [],
    lineEls: [],
    currentEl: null,
    activeLineEl: null,
    timerId: null,
    missEl: null,
    missTimer: null,
    lastQuarter: 0,
    lastResult: null,
    toastTimer: null,
    modalOpen: false,
    modalReturnFocus: null,
    importFile: null,
    importReadToken: 0,
    importAuto: true,
  };

  /* ───────────── Small helpers ───────────── */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function formatTime(ms) {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes + ":" + String(seconds).padStart(2, "0");
  }

  function formatPercent(ratio) {
    const pct = Math.max(0, Math.min(1, Number(ratio) || 0)) * 100;
    if (pct >= 99.95) return "100%";
    return (Math.floor(pct * 10) / 10).toFixed(1) + "%";
  }

  function formatStoredPercent(value) {
    if (!Number.isFinite(value)) return "0%";
    if (value >= 99.95) return "100%";
    return (Math.floor(value * 10) / 10).toFixed(1) + "%";
  }

  function truncateText(text, maxLength) {
    const value = String(text || "");
    if (value.length <= maxLength) return value;
    return value.slice(0, Math.max(0, maxLength - 1)) + "…";
  }

  function toneForRow(row) {
    if (row.misses === 0) return "cool";
    if (row.errorRate <= 0.2) return "warm";
    return "hot";
  }

  function describeExpected(ch) {
    if (ch === "\n") return "Enter（换行）";
    if (ch === " ") return "空格";
    return "“" + ch + "”";
  }

  /* ───────────── Local progress ───────────── */

  function loadStore() {
    const empty = { records: {} };
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.records || typeof parsed.records !== "object") {
        return empty;
      }
      const records = {};
      for (const snippet of SNIPPETS) {
        const saved = parsed.records[snippet.id];
        if (!saved || typeof saved !== "object") continue;
        if (!Number.isFinite(saved.wpm) || saved.wpm < 0) continue;
        records[snippet.id] = {
          wpm: Math.round(saved.wpm),
          accuracy: Number.isFinite(saved.accuracy) ? saved.accuracy : 0,
          date: Number.isFinite(saved.date) ? saved.date : 0,
        };
      }
      return { records };
    } catch (error) {
      return empty;
    }
  }

  function saveRecord(snippetId, record) {
    try {
      const store = loadStore();
      store.records[snippetId] = record;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
      return true;
    } catch (error) {
      return false;
    }
  }

  function getBestRecord() {
    const store = loadStore();
    let best = null;
    for (const snippet of SNIPPETS) {
      const record = store.records[snippet.id];
      if (!record) continue;
      if (
        !best ||
        record.wpm > best.record.wpm ||
        (record.wpm === best.record.wpm && record.accuracy > best.record.accuracy)
      ) {
        best = { snippet, record };
      }
    }
    return best;
  }

  function updateHeroRecord() {
    const best = getBestRecord();
    if (!best) {
      els.heroRecord.hidden = true;
      els.heroRecord.textContent = "";
      return;
    }
    els.heroRecord.textContent =
      "个人最佳 · " +
      best.record.wpm +
      " WPM · 准确率 " +
      formatStoredPercent(best.record.accuracy) +
      " · " +
      best.snippet.file;
    els.heroRecord.hidden = false;
  }

  /* ───────────── Toast ───────────── */

  function showToast(message, isError) {
    if (state.toastTimer !== null) {
      window.clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    els.toast.textContent = message;
    els.toast.className = "toast" + (isError ? " is-error" : "");
    els.toast.hidden = false;
    state.toastTimer = window.setTimeout(function hideToast() {
      els.toast.hidden = true;
      state.toastTimer = null;
    }, 2600);
  }

  /* ───────────── View switching ───────────── */

  function showView(view) {
    state.view = view;
    els.screenLanding.hidden = view !== "landing";
    els.screenTyping.hidden = view !== "typing";
    els.screenSummary.hidden = view !== "summary";
    els.landingNav.hidden = view !== "landing";
    els.sessionExit.hidden = view === "landing";
    els.sessionExitLabel.textContent = view === "summary" ? "返回首页" : "退出练习";
  }

  function clearTimer() {
    if (state.timerId !== null) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function releaseSessionDom() {
    clearTimer();
    if (state.missTimer !== null) {
      window.clearTimeout(state.missTimer);
      state.missTimer = null;
    }
    state.missEl = null;
    state.session = null;
    state.charEls = [];
    state.lineEls = [];
    state.currentEl = null;
    state.activeLineEl = null;
    state.lastQuarter = 0;
  }

  function goLanding(options) {
    const opts = options || {};
    releaseSessionDom();
    state.exercise = null;
    state.lastResult = null;
    state.lastQuarter = 0;
    els.codeView.textContent = "";
    showView("landing");
    document.title = DEFAULT_TITLE;
    updateHeroRecord();
    window.scrollTo(0, 0);
    if (opts.scrollLibrary) focusLibrary();
  }

  /* ───────────── Landing / library ───────────── */

  function renderLibrary() {
    const visible = SNIPPETS.filter(function matchesFilter(snippet) {
      return state.filter === "all" || snippet.language === state.filter;
    });
    els.snippetGrid.textContent = "";
    const fragment = document.createDocumentFragment();

    visible.forEach(function buildCard(snippet, index) {
      const meta = LANGUAGE_META[snippet.language] || { color: "#c7f464" };
      const card = el("button", "snippet-card");
      card.type = "button";
      card.dataset.snippetId = snippet.id;
      card.style.setProperty("--lang-color", meta.color);
      card.style.setProperty("--index", String(index));
      card.setAttribute(
        "aria-label",
        "开始练习：" + snippet.title + "，" + snippet.languageLabel + "，" + snippet.level
      );

      const top = el("div", "snippet-top");
      const lang = el("span", "lang-chip");
      lang.dataset.lang = snippet.language;
      lang.append(el("i"), document.createTextNode(snippet.languageLabel));
      const level = el("span", "level-tag", snippet.level);
      level.dataset.level = snippet.level;
      top.append(lang, level);

      const title = el("h3", "snippet-title", snippet.title);
      const blurb = el("p", "snippet-blurb", snippet.blurb);
      const foot = el("div", "snippet-foot");
      const normalized = Engine.normalizeCode(snippet.code);
      const lines = normalized ? normalized.split("\n").length : 0;
      const metaText = el("span", "snippet-meta", snippet.file + " · " + lines + " 行");
      const go = el("span", "card-go", "→");
      go.setAttribute("aria-hidden", "true");
      foot.append(metaText, go);
      card.append(top, title, blurb, foot);
      fragment.appendChild(card);
    });

    const importCard = el("button", "snippet-card snippet-card--import");
    importCard.type = "button";
    importCard.dataset.action = "open-import";
    importCard.style.setProperty("--index", String(visible.length));
    importCard.setAttribute("aria-label", "导入自己的代码");
    const plus = el("span", "import-plus", "+");
    plus.setAttribute("aria-hidden", "true");
    const importTitle = el("h3", "", "用自己的代码练");
    const importBlurb = el("p", "", "粘贴一段代码，或拖入本地文件。只留在当前浏览器里。");
    const formats = el("span", "import-formats", "JS · TS · PY · TXT · 任意文本");
    importCard.append(plus, importTitle, importBlurb, formats);
    fragment.appendChild(importCard);

    els.snippetGrid.appendChild(fragment);
  }

  function onFilterClick(event) {
    const button = event.target instanceof Element ? event.target.closest(".filter-btn") : null;
    if (!button || !els.filterRow.contains(button)) return;
    const filter = button.dataset.filter || "all";
    if (state.filter === filter) return;
    state.filter = filter;
    for (const btn of els.filterRow.querySelectorAll(".filter-btn")) {
      const active = btn.dataset.filter === filter;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    renderLibrary();
  }

  function onSnippetGridClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const card = target.closest("[data-snippet-id]");
    if (card) {
      const snippet = SNIPPET_BY_ID.get(card.dataset.snippetId);
      if (snippet) startExercise(snippet);
      return;
    }
    if (target.closest("[data-action='open-import']")) openImportModal();
  }

  function focusLibrary() {
    els.library.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
    window.setTimeout(
      function focusFirstCard() {
        if (state.view !== "landing") return;
        const first = els.snippetGrid.querySelector(".snippet-card");
        if (first) first.focus({ preventScroll: true });
      },
      prefersReducedMotion() ? 0 : 380
    );
  }

  /* ───────────── Typing ───────────── */

  function renderTypingView(session, exercise) {
    els.sessionTitle.textContent = exercise.title;
    els.sessionLang.dataset.lang = exercise.language;
    const langLabel = els.sessionLang.querySelector("span");
    if (langLabel) langLabel.textContent = exercise.languageLabel;
    els.editorTitle.textContent = exercise.file;
    els.codeView.textContent = "";
    state.charEls = [];
    state.lineEls = [];
    state.currentEl = null;
    state.activeLineEl = null;

    const fragment = document.createDocumentFragment();
    let lineCode = null;
    let currentLine = -1;
    for (let index = 0; index < session.chars.length; index += 1) {
      const item = session.chars[index];
      if (item.line !== currentLine) {
        currentLine = item.line;
        const lineEl = el("div", "code-line");
        const lineNo = el("span", "line-no", String(item.line + 1).padStart(2, "0"));
        lineNo.setAttribute("aria-hidden", "true");
        lineCode = el("span", "line-code");
        lineEl.append(lineNo, lineCode);
        fragment.appendChild(lineEl);
        state.lineEls.push(lineEl);
      }
      const span = el("span", "char");
      if (item.auto) span.classList.add("is-auto");
      if (item.ch === "\n") {
        span.classList.add("is-newline");
        span.textContent = "↵";
      } else {
        span.textContent = item.ch;
      }
      lineCode.appendChild(span);
      state.charEls.push(span);
    }
    els.codeView.appendChild(fragment);
    els.codeView.setAttribute(
      "aria-label",
      "待练习代码：" + exercise.title + "，共 " + session.totalTypeable + " 个字符"
    );

    els.progressBar.style.width = "0%";
    els.editorProgressText.textContent = "0 / " + session.totalTypeable + " 字符";
    els.editorScroll.scrollTop = 0;
    els.editorScroll.scrollLeft = 0;
    syncCursor(true);
  }

  function startExercise(exercise) {
    releaseSessionDom();
    let session;
    try {
      session = Engine.createSession(exercise.code, { autoIndent: true });
    } catch (error) {
      console.error("codetype: failed to create session", error);
      showToast("这段代码没能载入，换一段试试。", true);
      return;
    }
    if (session.totalTypeable === 0) {
      showToast("这段代码里没有可以敲击的字符。", true);
      return;
    }

    state.exercise = exercise;
    state.session = session;
    state.lastResult = null;
    state.lastQuarter = 0;
    document.title = exercise.title + " · codetype";
    showView("typing");
    renderTypingView(session, exercise);
    updateLiveStats();
    updateTip();
    els.typingLive.textContent = "";
    window.scrollTo(0, 0);
    els.editorScroll.focus({ preventScroll: true });
    state.timerId = window.setInterval(tick, 100);
  }

  function tick() {
    if (state.session && state.view === "typing") updateLiveStats();
  }

  function updateLiveStats() {
    const session = state.session;
    if (!session) return;
    const stats = session.getStats();
    els.statWpm.textContent = String(Math.round(stats.wpm));
    els.statAccuracy.textContent = formatPercent(stats.accuracy);
    els.statAccuracyHint.textContent =
      stats.keystrokes > 0
        ? "敲对 " + stats.correctKeystrokes + " 次 / 总击键 " + stats.keystrokes + " 次"
        : "敲对次数 ÷ 总击键";
    els.statTime.textContent = formatTime(stats.elapsedMs);
    els.statMisses.textContent = String(stats.misses);

    if (stats.misses > 0) {
      let symbolMisses = 0;
      for (const row of session.getSymbolStats()) symbolMisses += row.misses;
      els.statMissesHint.textContent =
        symbolMisses > 0 ? "含 " + symbolMisses + " 次符号失误" : "还算稳，继续保持";
    } else {
      els.statMissesHint.textContent = "别急，先求准";
    }

    const progress = Math.max(0, Math.min(100, stats.progress * 100));
    els.progressBar.style.width = progress.toFixed(2) + "%";
    els.editorProgressText.textContent =
      stats.typedChars + " / " + stats.totalTypeable + " 字符";

    if (state.view === "typing" && stats.started && !stats.finished) {
      const quarter = Math.min(3, Math.floor(stats.progress * 4));
      if (quarter > state.lastQuarter) {
        state.lastQuarter = quarter;
        if (quarter > 0) els.typingLive.textContent = "已完成 " + quarter * 25 + "%";
      }
    }
  }

  function updateTip(customMessage) {
    if (typeof customMessage === "string") {
      els.typingTip.textContent = customMessage;
      return;
    }
    const session = state.session;
    if (!session) {
      els.typingTip.textContent = "敲下第一个字符开始计时";
      return;
    }
    if (session.finishedAt !== null) {
      els.typingTip.textContent = "完成！正在整理成绩单…";
      return;
    }
    if (session.startedAt === null) {
      els.typingTip.textContent = "敲下第一个字符开始计时";
      return;
    }
    const expected = session.getExpected();
    if (!expected) {
      els.typingTip.textContent = "保持节奏 · 先敲准，再提速";
      return;
    }
    const info = Engine.symbolInfo(expected.ch);
    if (expected.ch === "\n") {
      els.typingTip.textContent = "这一行结束，按 Enter 换行";
    } else if (expected.ch === " ") {
      els.typingTip.textContent = "这里是普通空格，按空格键";
    } else if (info) {
      els.typingTip.textContent = "下一个是符号 " + info.display + " · 先敲准，再提速";
    } else {
      els.typingTip.textContent = "保持节奏 · 先敲准，再提速";
    }
  }

  function updateCharStatus(index) {
    const span = state.charEls[index];
    const session = state.session;
    if (!span || !session) return;
    const status = session.status[index];
    span.classList.toggle("is-done", status === Engine.STATUS.CORRECT);
    span.classList.toggle("is-auto", status === Engine.STATUS.AUTO);
  }

  function clearMissMark() {
    if (state.missTimer !== null) {
      window.clearTimeout(state.missTimer);
      state.missTimer = null;
    }
    if (state.missEl) {
      state.missEl.classList.remove("is-miss");
      state.missEl = null;
    }
  }

  function markMiss(index) {
    const span = state.charEls[index];
    if (!span) return;
    clearMissMark();
    void span.offsetWidth;
    span.classList.add("is-miss");
    state.missEl = span;
    state.missTimer = window.setTimeout(function clearAfterShake() {
      if (state.missEl === span) {
        span.classList.remove("is-miss");
        state.missEl = null;
      }
      state.missTimer = null;
    }, 220);
  }

  function keepCursorVisible(lineEl) {
    const scroller = els.editorScroll;
    const top = lineEl.offsetTop;
    const lineHeight = lineEl.offsetHeight || 30;
    const viewTop = scroller.scrollTop;
    const viewBottom = viewTop + scroller.clientHeight;
    const padding = 34;
    if (top - padding < viewTop) {
      scroller.scrollTop = Math.max(0, top - padding);
    } else if (top + lineHeight + padding > viewBottom) {
      scroller.scrollTop = top + lineHeight + padding - scroller.clientHeight;
    }
  }

  function keepCurrentCharInViewHorizontally(span) {
    const scroller = els.editorScroll;
    if (!scroller.clientWidth) return;
    const rect = span.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    if (rect.right > box.right - 28) {
      scroller.scrollLeft += rect.right - box.right + 76;
    } else if (rect.left < box.left + 32) {
      scroller.scrollLeft = Math.max(0, scroller.scrollLeft - (box.left + 32 - rect.left));
    }
  }

  function syncCursor(initial) {
    if (state.currentEl) state.currentEl.classList.remove("is-current");
    if (state.activeLineEl) state.activeLineEl.classList.remove("is-active");
    state.currentEl = null;
    state.activeLineEl = null;
    const session = state.session;
    if (!session) return;
    const cursor = session.cursor;
    if (cursor >= session.chars.length) return;
    const span = state.charEls[cursor];
    const item = session.chars[cursor];
    const lineEl = state.lineEls[item.line];
    if (!span || !lineEl) return;
    span.classList.add("is-current");
    lineEl.classList.add("is-active");
    state.currentEl = span;
    state.activeLineEl = lineEl;
    keepCursorVisible(lineEl);
    if (!initial) keepCurrentCharInViewHorizontally(span);
  }

  function wpmNoteFor(wpm) {
    if (wpm >= 100) return "键盘在替你说话，快得很有说服力。";
    if (wpm >= 80) return "很快。准确率也没掉队。";
    if (wpm >= 60) return "节奏不错，离顺手只差一点。";
    if (wpm >= 40) return "稳稳的，速度会自己长出来。";
    return "先敲对，再敲快。手感是一遍遍练出来的。";
  }

  function verdictFor(stats) {
    const accuracy = stats.accuracy;
    if (accuracy >= 0.995) {
      if (stats.wpm >= 90) return "又快又稳，键盘都要冒烟了。";
      if (stats.wpm >= 65) return "几乎零失误，节奏也很顺。";
      return "一个错都没放过，手很稳。";
    }
    if (accuracy >= 0.95) {
      return stats.misses <= 2 ? "只手滑了两次，整体很稳。" : "手感在线，再稳一点就更好。";
    }
    if (accuracy >= 0.85) return "节奏有了，接下来把常错的符号多敲几遍。";
    return "慢一点没关系，先和这些符号混个脸熟。";
  }

  function headlineFor(result) {
    if (result.firstRecord) return "第一份纪录，收下了。";
    if (result.newRecord) return "比上次更快了。";
    if (result.exercise.custom) return "这一遍，敲完了。";
    if (result.stats.accuracy >= 0.99) return "这一遍，稳得很。";
    return "这一遍，敲完了。";
  }

  function finishSession() {
    clearTimer();
    const session = state.session;
    const exercise = state.exercise;
    if (!session || !exercise) return;
    const stats = session.getStats();
    const rows = session.getSymbolStats();
    const roundedWpm = Math.round(stats.wpm);

    let previousRecord = null;
    let isNewRecord = false;
    let firstRecord = false;
    let improvement = 0;
    if (!exercise.custom && stats.keystrokes > 0) {
      const store = loadStore();
      previousRecord = Object.prototype.hasOwnProperty.call(store.records, exercise.id)
        ? store.records[exercise.id]
        : null;
      if (!previousRecord || roundedWpm > previousRecord.wpm) {
        isNewRecord = true;
        firstRecord = !previousRecord;
        improvement = previousRecord ? roundedWpm - previousRecord.wpm : 0;
        saveRecord(exercise.id, {
          wpm: roundedWpm,
          accuracy: stats.accuracy * 100,
          date: Date.now(),
        });
      }
    }

    const result = {
      exercise,
      stats,
      rows,
      previousRecord,
      isNewRecord,
      firstRecord,
      improvement,
    };
    state.lastResult = result;
    updateTip();
    document.title = "成绩单 · " + exercise.title + " · codetype";
    paintSummary(result);
    showView("summary");
    window.scrollTo(0, 0);
    els.screenSummary.focus({ preventScroll: true });
  }

  function onGlobalKeyDown(event) {
    if (state.modalOpen) return;
    if (event.key === "Escape") {
      if (state.view === "typing" || state.view === "summary") {
        event.preventDefault();
        goLanding({ scrollLibrary: true });
      }
      return;
    }
    if (state.view !== "typing" || !state.session) return;
    if (event.defaultPrevented) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.isComposing || event.key === "Process" || event.key === "Dead" || event.key === "Unidentified") {
      return;
    }
    const session = state.session;
    if (session.finishedAt !== null) return;
    const key = event.key;
    if (key === "Tab") {
      event.preventDefault();
      updateTip("Tab 不用敲：行首缩进已经帮你跳过了。");
      return;
    }
    if (key !== "Backspace" && key !== "Enter" && Array.from(key).length !== 1) return;

    event.preventDefault();
    const outcome = session.handleKey(key);
    if (!outcome || outcome.type === "ignored") return;

    if (outcome.type === "hit") {
      clearMissMark();
      updateCharStatus(outcome.index);
      syncCursor(false);
      updateTip();
      updateLiveStats();
      return;
    }
    if (outcome.type === "complete") {
      clearMissMark();
      updateCharStatus(outcome.index);
      finishSession();
      return;
    }
    if (outcome.type === "miss") {
      markMiss(outcome.index);
      updateTip("手滑了，现在要敲的是 " + describeExpected(outcome.expected) + "，再试一次。");
      updateLiveStats();
      return;
    }
    if (outcome.type === "backspace") {
      clearMissMark();
      updateCharStatus(outcome.index);
      syncCursor(false);
      updateTip();
      updateLiveStats();
    }
  }

  /* ───────────── Summary / heatmap ───────────── */

  function paintSummary(result) {
    const stats = result.stats;
    const exercise = result.exercise;
    const rows = result.rows;

    els.summaryHeadline.textContent = headlineFor(result);
    els.recordBadge.hidden = !result.isNewRecord;
    if (result.isNewRecord) {
      els.recordBadge.textContent = result.firstRecord
        ? "◆ 第一个纪录"
        : "◆ 新纪录 · +" + result.improvement + " WPM";
    }
    els.summarySnippet.textContent = exercise.file;
    els.summaryVerdict.textContent = verdictFor(stats);
    els.resultWpm.textContent = String(Math.round(stats.wpm));
    els.resultWpmNote.textContent = wpmNoteFor(stats.wpm);
    els.resultAccuracy.textContent = formatPercent(stats.accuracy);
    els.resultAttempts.textContent =
      "敲对 " + stats.correctKeystrokes + " 次 / 共 " + stats.keystrokes + " 次击键";
    els.resultTime.textContent = formatTime(stats.elapsedMs);
    els.resultTimeNote.textContent =
      stats.elapsedMs < 100
        ? "电光火石之间"
        : stats.elapsedMs < 60000
          ? (stats.elapsedMs / 1000).toFixed(1) + " 秒专注"
          : "约 " + (stats.elapsedMs / 60000).toFixed(1) + " 分钟专注";
    els.resultChars.textContent = String(stats.typedChars);
    let symbolHits = 0;
    for (const row of rows) symbolHits += row.hits;
    els.resultCharsNote.textContent =
      (symbolHits > 0 ? "含 " + symbolHits + " 次符号击键" : "都是字母与数字") +
      " · " +
      stats.backspaces +
      " 次退格";
    renderHeatmap(rows, stats);
  }

  function renderHeatmap(rows, stats) {
    els.symbolHeatmap.textContent = "";
    if (!rows.length) {
      els.symbolHeatmap.appendChild(
        el("p", "heat-empty", "这次练习没有统计到符号——下次试试带括号和运算符的代码。")
      );
    } else {
      for (const group of Engine.SYMBOL_GROUPS) {
        const groupRows = rows.filter(function inGroup(row) {
          return row.group === group.id;
        });
        if (!groupRows.length) continue;
        const groupEl = el("div", "heat-group");
        groupEl.appendChild(el("span", "heat-group-label", group.label));
        const chips = el("div", "heat-chips");
        for (const row of groupRows) {
          const tone = toneForRow(row);
          const chip = el("span", "symbol-chip is-" + tone);
          chip.tabIndex = 0;
          chip.setAttribute("role", "img");
          const tip =
            row.display +
            " · 命中 " +
            row.hits +
            " 次 / 失误 " +
            row.misses +
            " 次 / 失误率 " +
            Math.round(row.errorRate * 100) +
            "%";
          chip.setAttribute("aria-label", tip);
          chip.dataset.tip = tip;
          chip.append(document.createTextNode(row.display));
          if (row.misses > 0) chip.appendChild(el("span", "chip-count", "×" + row.misses));
          chips.appendChild(chip);
        }
        groupEl.appendChild(chips);
        els.symbolHeatmap.appendChild(groupEl);
      }
    }
    renderWeakSpot(rows, stats);
  }

  function renderWeakSpot(rows, stats) {
    els.weakSpot.textContent = "";
    els.weakSpot.className = "weak-spot";
    const weak = rows
      .filter(function missed(row) {
        return row.misses > 0;
      })
      .sort(function byPain(a, b) {
        return b.misses - a.misses || b.errorRate - a.errorRate || b.attempts - a.attempts || b.hits - a.hits;
      });
    const title = el("span", "weak-title");

    if (!weak.length) {
      els.weakSpot.classList.add("is-clean");
      if (stats.misses > 0) {
        title.textContent = "符号零失误";
        els.weakSpot.append(
          title,
          el(
            "span",
            "weak-advice",
            "符号全都敲对了，不过其他字符手滑了 " + stats.misses + " 次，再稳一点。"
          )
        );
      } else {
        title.textContent = "零失误";
        els.weakSpot.append(title, el("span", "weak-advice", "所有字符都一次敲对，手很稳。"));
      }
      return;
    }

    title.textContent = "本次手滑王";
    els.weakSpot.appendChild(title);
    const top = weak.slice(0, 4);
    for (const row of top) {
      const tag = el("span", "weak-tag");
      tag.append(document.createTextNode(row.display), el("small", "", "失误 " + row.misses + " 次"));
      els.weakSpot.appendChild(tag);
    }
    const advice =
      weak.length > top.length
        ? "还有 " + (weak.length - top.length) + " 个符号也手滑过，下次遇到它们先停半拍。"
        : "下次遇到它们，先停半拍再落指。";
    els.weakSpot.appendChild(el("span", "weak-advice", advice));
  }

  /* ───────────── Scorecard PNG (Canvas 2D) ───────────── */

  function roundedRectPath(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function drawScorecard(result) {
    const canvas = document.createElement("canvas");
    canvas.width = CARD_WIDTH;
    canvas.height = CARD_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("codetype: Canvas 2D is unavailable.");
    const width = CARD_WIDTH;
    const height = CARD_HEIGHT;
    const exercise = result.exercise;
    const stats = result.stats;
    const rows = result.rows;
    const accent = "#c7f464";
    const paper = "#f0f5e9";
    const soft = "#c5d0c4";
    const muted = "#8b9d91";
    const faint = "#7e9385";

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    // Canvas, grid, ambient glow.
    ctx.fillStyle = "#09110d";
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.strokeStyle = "rgba(226, 242, 226, 0.045)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
    ctx.restore();

    const glow = ctx.createRadialGradient(950, 40, 0, 950, 40, 540);
    glow.addColorStop(0, "rgba(199, 244, 100, 0.16)");
    glow.addColorStop(0.48, "rgba(120, 190, 86, 0.05)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const sideGlow = ctx.createRadialGradient(120, 520, 0, 120, 520, 420);
    sideGlow.addColorStop(0, "rgba(75, 160, 130, 0.075)");
    sideGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = sideGlow;
    ctx.fillRect(0, 0, width, height);

    // Header brand.
    let brandX = 72;
    ctx.font = '700 32px ' + CARD_MONO;
    ctx.fillStyle = accent;
    ctx.fillText("{", brandX, 75);
    brandX += ctx.measureText("{").width;
    ctx.fillStyle = paper;
    ctx.fillText("codetype", brandX, 75);
    brandX += ctx.measureText("codetype").width;
    ctx.fillStyle = accent;
    ctx.fillText("}", brandX, 75);
    brandX += ctx.measureText("}").width;
    ctx.fillStyle = accent;
    ctx.fillRect(brandX + 10, 51, 10, 25);

    ctx.textAlign = "right";
    ctx.font = '500 18px ' + CARD_SANS;
    ctx.fillStyle = muted;
    ctx.fillText("代码打字成绩卡", width - 72, 73);
    ctx.textAlign = "left";

    ctx.fillStyle = "rgba(226, 242, 226, 0.12)";
    ctx.fillRect(72, 104, width - 144, 1);

    // Hero WPM number.
    ctx.font = '600 17px ' + CARD_MONO;
    ctx.fillStyle = muted;
    ctx.fillText("WPM / 速度", 72, 156);

    const wpmText = String(Math.round(stats.wpm));
    const wpmFontSize = wpmText.length >= 4 ? 164 : 196;
    ctx.font = '800 ' + wpmFontSize + 'px ' + CARD_MONO;
    const wpmWidth = ctx.measureText(wpmText).width;
    const wpmFill = ctx.createLinearGradient(0, 176, 0, 338);
    wpmFill.addColorStop(0, "#ddff8c");
    wpmFill.addColorStop(1, "#b6ec55");
    ctx.fillStyle = wpmFill;
    ctx.fillText(wpmText, 66, 322);
    ctx.font = '700 30px ' + CARD_MONO;
    ctx.fillStyle = accent;
    ctx.fillText("WPM", 66 + wpmWidth + 22, 319);

    ctx.font = '500 24px ' + CARD_SANS;
    ctx.fillStyle = soft;
    ctx.fillText(wpmNoteFor(stats.wpm), 72, 389);
    ctx.font = '500 16px ' + CARD_SANS;
    ctx.fillStyle = faint;
    ctx.fillText("练习片段 · " + truncateText(exercise.file || exercise.title, 30), 72, 425);

    // Secondary metrics.
    ctx.fillStyle = "rgba(226, 242, 226, 0.1)";
    ctx.fillRect(228, 452, 1, 68);
    ctx.fillRect(394, 452, 1, 68);
    const metrics = [
      { x: 72, label: "准确率", value: formatPercent(stats.accuracy) },
      { x: 252, label: "用时", value: formatTime(stats.elapsedMs) },
      { x: 418, label: "敲下字符", value: String(stats.typedChars) },
    ];
    for (const metric of metrics) {
      ctx.font = '500 16px ' + CARD_SANS;
      ctx.fillStyle = muted;
      ctx.fillText(metric.label, metric.x, 464);
      ctx.font = '700 40px ' + CARD_MONO;
      ctx.fillStyle = paper;
      ctx.fillText(metric.value, metric.x, 514);
    }

    // Symbol heat panel.
    const panelX = 728;
    const panelY = 142;
    const panelW = 408;
    const panelH = 378;
    const panelFill = ctx.createLinearGradient(panelX, panelY, panelX + panelW, panelY + panelH);
    panelFill.addColorStop(0, "#15271e");
    panelFill.addColorStop(1, "#0f1b15");
    roundedRectPath(ctx, panelX, panelY, panelW, panelH, 28);
    ctx.fillStyle = panelFill;
    ctx.fill();
    ctx.strokeStyle = "rgba(199, 244, 100, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '700 25px ' + CARD_SANS;
    ctx.fillStyle = paper;
    ctx.fillText("符号手感", 760, 192);
    ctx.textAlign = "right";
    ctx.font = '500 15px ' + CARD_SANS;
    ctx.fillStyle = muted;
    ctx.fillText("本次练习", 1104, 191);
    ctx.textAlign = "left";
    ctx.font = '500 15px ' + CARD_SANS;
    ctx.fillStyle = faint;
    ctx.fillText("暖色代表失误更多，值得单独加练", 760, 225);

    const palette = {
      cool: { fill: "rgba(199, 244, 100, 0.085)", stroke: "rgba(199, 244, 100, 0.25)", text: "#d7f2a6" },
      warm: { fill: "rgba(255, 197, 110, 0.13)", stroke: "rgba(255, 197, 110, 0.36)", text: "#ffd38d" },
      hot: { fill: "rgba(255, 125, 107, 0.17)", stroke: "rgba(255, 125, 107, 0.48)", text: "#ffb3a7" },
    };
    if (!rows.length) {
      ctx.font = '500 18px ' + CARD_SANS;
      ctx.fillStyle = muted;
      ctx.fillText("这次没有敲到符号。", 760, 292);
    } else {
      const sorted = rows.slice().sort(function highlightPain(a, b) {
        return b.misses - a.misses || b.errorRate - a.errorRate || b.attempts - a.attempts || b.hits - a.hits;
      });
      const shown = sorted.slice(0, 10);
      const chipH = 42;
      const chipGap = 9;
      let chipX = 760;
      let chipY = 251;
      ctx.font = '700 21px ' + CARD_MONO;
      for (const row of shown) {
        const label = row.display + (row.misses > 0 ? " ×" + row.misses : "");
        const textWidth = ctx.measureText(label).width;
        const chipW = Math.max(46, Math.ceil(textWidth + 26));
        if (chipX + chipW > 1106 && chipX > 760) {
          chipX = 760;
          chipY += chipH + chipGap;
        }
        if (chipY + chipH > 496) break;
        const tone = palette[toneForRow(row)];
        roundedRectPath(ctx, chipX, chipY, chipW, chipH, 10);
        ctx.fillStyle = tone.fill;
        ctx.fill();
        ctx.strokeStyle = tone.stroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = tone.text;
        ctx.font = '700 21px ' + CARD_MONO;
        ctx.fillText(label, chipX + 13, chipY + 28);
        chipX += chipW + chipGap;
      }
    }

    // Footer.
    ctx.fillStyle = "rgba(226, 242, 226, 0.1)";
    ctx.fillRect(72, 554, width - 144, 1);
    ctx.font = '600 19px ' + CARD_SANS;
    ctx.fillStyle = accent;
    ctx.fillText("先敲准，再敲快。", 72, 594);
    ctx.textAlign = "right";
    ctx.font = '500 16px ' + CARD_SANS;
    ctx.fillStyle = faint;
    ctx.fillText("codetype · 用真实代码练打字", width - 72, 593);
    ctx.textAlign = "left";
    return canvas;
  }

  function downloadScorecard() {
    if (!state.lastResult) return;
    let canvas;
    try {
      canvas = drawScorecard(state.lastResult);
    } catch (error) {
      console.error("codetype: scorecard render failed", error);
      showToast("成绩卡生成失败，请重试。", true);
      return;
    }
    const safeId = (state.lastResult.exercise.id || "score").replace(/[^a-z0-9_-]/gi, "").slice(0, 30);
    const filename = "codetype-" + safeId + "-" + Math.round(state.lastResult.stats.wpm) + "wpm.png";

    function triggerDownload(href, shouldRevoke) {
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = filename;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      if (shouldRevoke) window.setTimeout(function revoke() { URL.revokeObjectURL(href); }, 1500);
      showToast("成绩卡已生成，开始下载 PNG");
    }

    try {
      if (typeof canvas.toBlob === "function") {
        canvas.toBlob(function onBlob(blob) {
          if (!blob) {
            showToast("成绩卡生成失败，请重试。", true);
            return;
          }
          triggerDownload(URL.createObjectURL(blob), true);
        }, "image/png");
      } else {
        triggerDownload(canvas.toDataURL("image/png"), false);
      }
    } catch (error) {
      console.error("codetype: scorecard export failed", error);
      showToast("成绩卡生成失败，请重试。", true);
    }
  }

  /* ───────────── Import modal ───────────── */

  function detectLanguage(filename, text) {
    const lower = String(filename || "").toLowerCase();
    const dot = lower.lastIndexOf(".");
    const ext = dot >= 0 ? lower.slice(dot + 1) : "";
    const byExtension = {
      js: "javascript",
      jsx: "javascript",
      mjs: "javascript",
      cjs: "javascript",
      ts: "typescript",
      tsx: "typescript",
      py: "python",
      pyw: "python",
    };
    if (Object.prototype.hasOwnProperty.call(byExtension, ext)) return byExtension[ext];
    const source = String(text || "");
    if (!source.trim()) return "plaintext";
    if (
      /^\s*(?:def\s+[A-Za-z_]\w*\s*\(|from\s+[A-Za-z_][\w.]*\s+import\s+|import\s+[A-Za-z_][\w.]*\s*$|class\s+[A-Za-z_]\w*(?:\([^)]*\))?\s*:)/m.test(source) ||
      /\b(?:elif|except|finally|None|True|False)\b/.test(source) ||
      /^\s*(?:if|elif|else|for|while|try|except|with)\b[^{}\n]*:\s*$/m.test(source)
    ) {
      return "python";
    }
    if (
      /\b(?:interface|type|enum|namespace)\s+[A-Za-z_]\w*|\b(?:public|private|readonly)\s+\w+|:\s*(?:string|number|boolean|void|unknown|any|never)\b|\b(?:implements|keyof|infer)\b/.test(source)
    ) {
      return "typescript";
    }
    if (/\b(?:function|const|let|var|class)\b|=>|console\.\w+|===|!==/.test(source)) return "javascript";
    return "plaintext";
  }

  function updateImportState() {
    const text = els.importTextarea.value;
    const lineCount = text.length === 0 ? 0 : text.split(/\r\n|\r|\n/).length;
    els.importCount.textContent = lineCount + " 行 · " + text.length + " 字符";
    if (state.importAuto) {
      els.importLanguage.value = text.trim()
        ? detectLanguage(state.importFile && state.importFile.name, text)
        : "auto";
    }

    let error = "";
    let normalized = "";
    if (text.trim().length > 0) {
      if (text.length > MAX_IMPORT_CHARS) {
        error =
          "内容有 " +
          text.length.toLocaleString("en-US") +
          " 个字符，超过 " +
          MAX_IMPORT_CHARS.toLocaleString("en-US") +
          " 字符上限。建议先截取 5–40 行再练。";
      } else {
        normalized = Engine.normalizeCode(text);
        const probe = Engine.createSession(text, { autoIndent: true });
        if (probe.totalTypeable === 0) {
          error = "这段内容里没有可敲击的 ASCII 字符。试试包含字母、数字或英文符号的代码。";
        }
      }
    }
    if (error) {
      els.importError.textContent = error;
      els.importError.hidden = false;
    } else {
      els.importError.textContent = "";
      els.importError.hidden = true;
    }
    els.importStart.disabled = Boolean(error) || normalized.length === 0;
  }

  function resetImportForm() {
    state.importReadToken += 1;
    state.importFile = null;
    state.importAuto = true;
    els.importTextarea.value = "";
    els.importLanguage.value = "auto";
    els.importFile.value = "";
    els.importFileName.textContent = "";
    els.importFileName.removeAttribute("title");
    els.importDropzone.classList.remove("is-dragging");
    updateImportState();
  }

  function openImportModal() {
    state.modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    state.modalOpen = true;
    resetImportForm();
    els.importModal.hidden = false;
    document.body.style.overflow = "hidden";
    window.requestAnimationFrame(function focusImport() {
      if (state.modalOpen) els.importTextarea.focus();
    });
  }

  function closeImportModal(options) {
    const opts = options || {};
    if (!state.modalOpen) return;
    state.importReadToken += 1;
    state.modalOpen = false;
    state.importFile = null;
    els.importModal.hidden = true;
    els.importDropzone.classList.remove("is-dragging");
    document.body.style.overflow = "";
    if (opts.reset !== false) resetImportForm();
    const returnFocus = state.modalReturnFocus;
    state.modalReturnFocus = null;
    if (
      opts.restoreFocus !== false &&
      returnFocus &&
      document.contains(returnFocus) &&
      typeof returnFocus.focus === "function"
    ) {
      returnFocus.focus({ preventScroll: true });
    }
  }

  function showImportFileError(message) {
    els.importError.textContent = message;
    els.importError.hidden = false;
    els.importStart.disabled = true;
  }

  function readImportFile(file) {
    if (!file) return;
    state.importReadToken += 1;
    const token = state.importReadToken;
    els.importFile.value = "";
    els.importDropzone.classList.remove("is-dragging");
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      state.importFile = null;
      els.importFileName.textContent = "";
      els.importFileName.removeAttribute("title");
      els.importTextarea.value = "";
      state.importAuto = true;
      els.importLanguage.value = "auto";
      updateImportState();
      showImportFileError(
        "文件太大（" +
          Math.max(1, Math.round(file.size / 1024)) +
          " KB）。请选择小于 256 KB 的代码片段，或只粘贴其中几行。"
      );
      return;
    }
    state.importFile = file;
    els.importFileName.textContent = file.name;
    els.importFileName.title = file.name;
    const reader = new FileReader();
    reader.onerror = function onReadError() {
      if (token !== state.importReadToken) return;
      state.importFile = null;
      els.importFileName.textContent = "";
      els.importFileName.removeAttribute("title");
      updateImportState();
      showImportFileError("文件读取失败，请确认它是文本文件后再试。");
    };
    reader.onload = function onReadDone() {
      if (token !== state.importReadToken) return;
      const text = typeof reader.result === "string" ? reader.result : "";
      els.importTextarea.value = text;
      state.importAuto = true;
      els.importLanguage.value = detectLanguage(file.name, text);
      updateImportState();
      els.importTextarea.focus();
    };
    reader.readAsText(file);
  }

  function startImportExercise() {
    if (els.importStart.disabled) return;
    const raw = els.importTextarea.value;
    let language = els.importLanguage.value;
    if (language === "auto") language = detectLanguage(state.importFile && state.importFile.name, raw);
    if (!LANGUAGE_META[language]) language = "plaintext";
    const meta = LANGUAGE_META[language];
    const hasNamedFile = Boolean(state.importFile && state.importFile.name);
    const file = hasNamedFile
      ? state.importFile.name
      : "pasted-code." + (EXT_BY_LANGUAGE[language] || "txt");
    const exercise = {
      id: "custom-import",
      custom: true,
      language,
      languageLabel: language === "plaintext" ? "纯文本" : meta.label,
      file,
      level: "自带",
      title: "我的代码片段",
      blurb: "",
      code: raw,
    };
    closeImportModal({ restoreFocus: false, reset: true });
    startExercise(exercise);
  }

  function onModalKeyDown(event) {
    if (!state.modalOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeImportModal();
      return;
    }
    if (event.key !== "Tab") return;
    const modal = els.importModal.querySelector(".modal");
    if (!modal) return;
    const focusable = Array.from(
      modal.querySelectorAll(
        'button:not([disabled]):not([hidden]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), [tabindex]:not([tabindex="-1"]):not([disabled]), a[href]'
      )
    ).filter(function visible(node) {
      return node.getClientRects().length > 0;
    });
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function bindEvents() {
    els.brandButton.addEventListener("click", function goHome() {
      goLanding();
    });
    els.heroStart.addEventListener("click", focusLibrary);
    els.heroImport.addEventListener("click", openImportModal);
    els.navImport.addEventListener("click", openImportModal);
    els.sessionExit.addEventListener("click", function exitSession() {
      if (state.view === "typing" || state.view === "summary") goLanding({ scrollLibrary: true });
    });
    els.filterRow.addEventListener("click", onFilterClick);
    els.snippetGrid.addEventListener("click", onSnippetGridClick);
    els.btnRetry.addEventListener("click", function retry() {
      if (state.exercise) startExercise(state.exercise);
    });
    els.btnLibrary.addEventListener("click", function chooseAnother() {
      goLanding({ scrollLibrary: true });
    });
    els.btnSaveCard.addEventListener("click", downloadScorecard);
    document.addEventListener("keydown", onModalKeyDown, true);
    document.addEventListener("keydown", onGlobalKeyDown, false);

    els.importClose.addEventListener("click", function close() { closeImportModal(); });
    els.importCancel.addEventListener("click", function cancel() { closeImportModal(); });
    els.importStart.addEventListener("click", startImportExercise);
    els.importModal.addEventListener("click", function backdropClick(event) {
      if (event.target === els.importModal) closeImportModal();
    });
    els.importTextarea.addEventListener("input", updateImportState);
    els.importLanguage.addEventListener("change", function languageChanged() {
      if (els.importLanguage.value === "auto") {
        state.importAuto = true;
        els.importLanguage.value = detectLanguage(state.importFile && state.importFile.name, els.importTextarea.value);
      } else {
        state.importAuto = false;
      }
    });
    els.importFile.addEventListener("change", function fileChosen() {
      const file = els.importFile.files && els.importFile.files[0];
      if (file) readImportFile(file);
    });

    ["dragenter", "dragover"].forEach(function dragIn(type) {
      els.importDropzone.addEventListener(type, function dragging(event) {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        els.importDropzone.classList.add("is-dragging");
      });
    });
    els.importDropzone.addEventListener("dragleave", function dragOut(event) {
      if (!event.relatedTarget || !els.importDropzone.contains(event.relatedTarget)) {
        els.importDropzone.classList.remove("is-dragging");
      }
    });
    els.importDropzone.addEventListener("drop", function dropFile(event) {
      event.preventDefault();
      els.importDropzone.classList.remove("is-dragging");
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) readImportFile(file);
    });
    els.importModal.addEventListener("dragover", function backdropDrag(event) {
      if (event.target !== els.importDropzone && !els.importDropzone.contains(event.target)) event.preventDefault();
    });
    els.importModal.addEventListener("drop", function backdropDrop(event) {
      if (event.target !== els.importDropzone && !els.importDropzone.contains(event.target)) event.preventDefault();
    });
  }

  /* ───────────── Boot + tiny debug surface ───────────── */

  renderLibrary();
  updateHeroRecord();
  showView("landing");
  bindEvents();

  window.CodeTypeApp = Object.freeze({
    version: "0.1.0",
    getSession: function getSession() { return state.session; },
    getResult: function getResult() { return state.lastResult; },
    renderScorecard: function renderScorecard(result) {
      const target = result && result.stats ? result : state.lastResult;
      return target ? drawScorecard(target) : null;
    },
    detectLanguage: detectLanguage,
  });
})();
