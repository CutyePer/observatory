/*
 * Built-in practice snippets. Every snippet is original code written for codetype.
 * Keep snippets plain ASCII and avoid backticks / ${ inside the template literals.
 */
(function initCodeTypeSnippets(root) {
  "use strict";

  const SNIPPETS = [
    {
      id: "js-debounce",
      language: "javascript",
      languageLabel: "JavaScript",
      file: "debounce.js",
      level: "热身",
      title: "debounce · 防抖函数",
      blurb: "闭包、剩余参数与定时器的经典组合，前端面试和业务里都绕不开。",
      code: `
function debounce(fn, wait = 200) {
  let timer = null;

  return function (...args) {
    if (timer !== null) {
      clearTimeout(timer);
    }

    timer = setTimeout(() => {
      fn.apply(this, args);
      timer = null;
    }, wait);
  };
}`,
    },
    {
      id: "js-lru",
      language: "javascript",
      languageLabel: "JavaScript",
      file: "lru-cache.js",
      level: "进阶",
      title: "LRUCache · 手写缓存淘汰",
      blurb: "用 Map 的插入顺序实现最近最少使用缓存，顺便练熟链式调用里的括号。",
      code: `
class LRUCache {
  constructor(limit = 3) {
    this.limit = limit;
    this.items = new Map();
  }

  get(key) {
    if (!this.items.has(key)) return null;
    const value = this.items.get(key);
    this.items.delete(key);
    this.items.set(key, value);
    return value;
  }

  set(key, value) {
    if (this.items.has(key)) {
      this.items.delete(key);
    } else if (this.items.size >= this.limit) {
      const oldest = this.items.keys().next().value;
      this.items.delete(oldest);
    }
    this.items.set(key, value);
  }
}`,
    },
    {
      id: "ts-signal",
      language: "typescript",
      languageLabel: "TypeScript",
      file: "signal.ts",
      level: "热身",
      title: "Signal<T> · 类型安全的事件信号",
      blurb: "泛型、Set 与返回取消订阅函数的闭包，全是日常 TS 的高频写法。",
      code: `
type Listener<T> = (value: T) => void;

class Signal<T> {
  private listeners: Set<Listener<T>> = new Set();

  subscribe(listener: Listener<T>): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(value: T): void {
    for (const listener of this.listeners) {
      listener(value);
    }
  }
}`,
    },
    {
      id: "ts-parse-query",
      language: "typescript",
      languageLabel: "TypeScript",
      file: "parse-query.ts",
      level: "进阶",
      title: "parseQuery · 解析查询字符串",
      blurb: "元组解构、类型收窄与重复参数处理，一段真实业务里的小工具。",
      code: `
type Query = Record<string, string | string[]>;

function parseQuery(input: string): Query {
  const result: Query = {};
  const clean = input.startsWith("?") ? input.slice(1) : input;

  for (const pair of clean.split("&")) {
    if (!pair) continue;
    const [rawKey, rawValue = ""] = pair.split("=");
    const key = decodeURIComponent(rawKey);
    const value = decodeURIComponent(rawValue.split("+").join(" "));
    const current = result[key];

    if (current === undefined) {
      result[key] = value;
    } else if (Array.isArray(current)) {
      current.push(value);
    } else {
      result[key] = [current, value];
    }
  }

  return result;
}`,
    },
    {
      id: "py-top-words",
      language: "python",
      languageLabel: "Python",
      file: "top_words.py",
      level: "热身",
      title: "top_words · 统计高频词",
      blurb: "手写分词、Counter 计数，顺便把 Python 的冒号与代码块节奏敲顺。",
      code: `
from collections import Counter

def top_words(text, limit=5):
    words = []
    current = ""
    for char in text.lower():
        if char.isalnum():
            current += char
        elif current:
            words.append(current)
            current = ""
    if current:
        words.append(current)
    counts = Counter(words)
    return counts.most_common(limit)`,
    },
    {
      id: "py-retry",
      language: "python",
      languageLabel: "Python",
      file: "retry.py",
      level: "进阶",
      title: "retry · 带重试的装饰器",
      blurb: "装饰器、可变参数和异常处理，一段代码练齐 Python 的符号肌肉。",
      code: `
import time
from functools import wraps

def retry(times=3, delay=0.1):
    def decorate(func):
        @wraps(func)
        def wrapper(*args, **kwargs):
            for attempt in range(times):
                try:
                    return func(*args, **kwargs)
                except Exception:
                    if attempt == times - 1:
                        raise
                    time.sleep(delay)
        return wrapper
    return decorate`,
    },
  ];

  const LANGUAGE_META = {
    javascript: { label: "JavaScript", short: "JS", color: "#f4d35e", file: "javascript" },
    typescript: { label: "TypeScript", short: "TS", color: "#6ea8ff", file: "typescript" },
    python: { label: "Python", short: "PY", color: "#63d7b0", file: "python" },
    plaintext: { label: "Plain text", short: "TXT", color: "#b8c4bc", file: "text" },
  };

  if (root) {
    root.CodeTypeSnippets = SNIPPETS;
    root.CodeTypeLanguageMeta = LANGUAGE_META;
  }
  if (typeof module === "object" && module.exports) {
    module.exports = { SNIPPETS, LANGUAGE_META };
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
