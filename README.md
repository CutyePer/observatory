# codetype

**别练 lorem ipsum，练你每天真正写的代码。**

[![HTML](https://img.shields.io/badge/HTML-single--page-c7f464?style=flat-square&labelColor=0d1512)](#)
[![Dependencies](https://img.shields.io/badge/dependencies-0-c7f464?style=flat-square&labelColor=0d1512)](#)
[![License](https://img.shields.io/badge/license-MIT-c7f464?style=flat-square&labelColor=0d1512)](LICENSE)

![codetype 首页](docs/preview/landing.png)

**codetype 是一个用真实代码练打字的网页小工具。** 它不让你背单词，也不只测手速：随手挑一段 JS、TS 或 Python，敲完以后，它会告诉你哪几个符号最让你手忙脚乱。

不用安装、不用登录、不用连后端。打开网页就能练，代码和数据都只留在你的浏览器里。

## 它有什么不同

- **练的是代码，不是词表。** 六段内置片段来自真实开发里常见的写法：`debounce`、LRU 缓存、类型安全的 `Signal`、查询字符串解析、词频统计、`retry` 装饰器。每个片段都标了难度。
- **逐字反馈，错了不蒙混过关。** 敲错时不会前进，而且这一次失误会被记住。当前该敲哪个字符、哪一行、哪些已经敲过，一眼都能看到。
- **不只给 WPM，还给「手感」。** 每个符号的命中、失误和失误率都会被记录。练完生成一张按「括号 / 引号 / 运算符 / 标点 / 空白」分组的符号热力图，并点出本次的手滑王。
- **练你自己的代码。** 粘贴一段代码，或者选本地文件、拖文件进来，就能用自己的片段开练。支持自动识别 JS / TS / Python，也可以手动指定语言。
- **成绩可以带走。** 每次练习的最佳成绩只存在本地；终点页可以导出 1200 × 630 的 PNG 成绩卡，分享到社交平台或者放进自己的 README。

## 快速开始

运行时是纯静态文件，没有构建步骤，也不需要 `npm install`。

```bash
git clone https://github.com/<your-name>/codetype.git
cd codetype

# 任选一种方式起一个本地静态服务
python -m http.server 8080
# 然后打开 http://localhost:8080
```

也可以直接用浏览器打开 `index.html`。

> 仓库地址里的 `<your-name>` 需要替换成你自己的 GitHub 用户名。这个项目目前还没有发布到任何线上地址。

## 怎么练

1. 在首页挑一段内置代码，或者点「导入代码」使用自己的片段。
2. 开始输入。计时从第一次有效按键开始。
3. 完成后查看 WPM、准确率、用时、失误分布和符号热力图，再决定是「再练一次」还是「换一段代码」。

### 键位规则

| 按键 | 行为 |
| --- | --- |
| 普通字符（字母、数字、空格、英文标点） | 必须和原文完全一致，区分大小写；敲错停在原地并记为一次失误 |
| `Enter` | 敲出换行 |
| `Backspace` | 退回上一个手敲字符；即使中间隔着自动跳过的缩进也可以退回去 |
| `Tab` | 忽略，不计数 |
| `Esc` | 退出当前练习；在终点页返回首页 |

为了不让练习卡在「按空格」这件事上：

- 每行开头的缩进会自动跳过；`autoIndent: false` 时则可以逐键手敲。
- 非 ASCII 字符（中文注释、中文引号等）自动跳过；但夹在英文代码里的普通空格需要自己敲。
- 只有空白或完全没有可敲 ASCII 字符的内容无法开始练习，并会给出提示。

## 成绩单

![练后总结与符号热力图](docs/preview/summary.png)

### 指标定义

| 指标 | 定义 |
| --- | --- |
| WPM | `已敲出的有效字符数 ÷ 5 ÷ 用时（分钟）`。为了体现「一坐下就能敲」的手感，实时 WPM 的分母最少按 1 秒计。删除重敲不会虚增有效字符数 |
| 准确率 | `正确击键次数 ÷ 总击键次数`。重敲后的正确击键也计入分子；退格本身不算一次击键 |
| 用时 | 从第一次有效击键到完成最后一个字符；未开始时显示 `0:00` |
| 失误 | 敲错的总次数，包括标点、空格和换行键 |
| 符号统计 | 按实际敲到的符号累计命中、失误与失误率；只敲错过的符号也会出现在结果里 |

### 内置片段

| 片段 | 语言 | 难度 | 主要练什么 |
| --- | --- | --- | --- |
| `debounce` · 防抖函数 | JavaScript | 热身 | 闭包、剩余参数、定时器 |
| `LRUCache` · 手写缓存淘汰 | JavaScript | 进阶 | `Map`、链式调用、括号 |
| `Signal<T>` · 类型安全的事件信号 | TypeScript | 热身 | 泛型、`Set`、取消订阅 |
| `parseQuery` · 解析查询字符串 | TypeScript | 进阶 | 元组解构、类型收窄、`URLSearchParams` |
| `top_words` · 统计高频词 | Python | 热身 | 普通函数、`Counter`、冒号与括号 |
| `retry` · 带重试的装饰器 | Python | 进阶 | 装饰器、可变参数、异常处理 |

## 界面预览

| 练习中：逐字反馈 | 导出：成绩卡 PNG |
| --- | --- |
| ![练习界面](docs/preview/typing.png) | ![导出的 PNG 成绩卡](docs/preview/scorecard.png) |

导入窗口支持粘贴、选择本地文件以及拖拽。自动识别只影响初始选项，随时可以手动切换语言；切换回「自动识别」会重新根据内容判断。读取失败、文件超过 256 KB、没有可敲字符都会在窗口内给出原因，不会悄悄开始一段空练习。

## 隐私

codetype 是 local-first 的小工具：

- 代码、按键记录、计时全部留在当前页面内存里。
- 没有统计脚本、没有远程字体、没有第三方 CDN、没有网络请求。
- 导入的本地文件只由浏览器读取，不会上传。
- 唯一持久化的数据是个人最佳记录（WPM、准确率、片段文件名等），保存在 `localStorage` 的 `codetype:v1` 键下。清除该站点的浏览器数据即可重置。

## 测试

引擎不依赖 DOM，可以直接在 Node.js（18 及以上）里跑单元测试：

```bash
node tests/engine.test.cjs
# 或者
npm test
```

当前共 14 项自动化测试，覆盖规范化、自动跳过、逐键判定、退格与换行、WPM / 准确率计算、符号统计分组，以及「六段内置片段都能逐键敲完」的完整性检查。

核心流程已在 Chromium 中做过检查：桌面端与 390 px 窄屏的键盘练习、导入、重试、成绩持久化和成绩卡导出，以及落地页在 320–1440 px 宽度下的响应式布局。项目尚未使用 Firefox、Safari 或真实移动设备做自动化测试；移动端更建议作为查看与成绩分享使用，键盘练习仍推荐桌面浏览器。

## 项目结构

```text
codetype/
├─ index.html               # 落地页、练习页、总结页和导入弹窗
├─ styles.css               # 深色编辑器风格与响应式布局
├─ favicon.svg
├─ js/
│  ├─ engine.js             # 纯逻辑：规范化、逐键判定、计时、统计、热力图统计
│  ├─ snippets.js           # 六段内置代码
│  └─ app.js                # 界面状态、键盘事件、导入、本地纪录、Canvas 成绩卡
├─ tests/
│  └─ engine.test.cjs       # Node 内置测试运行器的单元测试
├─ docs/preview/            # README 用的产品截图
├─ package.json
├─ LICENSE
└─ README.md
```

`engine.js` 以浏览器全局 `CodeTypeEngine` 暴露，同时在 CommonJS 环境下导出 `{ STATUS, SYMBOL_GROUPS, normalizeCode, symbolInfo, createSession }`。不引入框架或构建工具，是为了让它能长期作为一个打开即用的单页小工具存在。

### 想加一段内置代码？

在 `js/snippets.js` 的 `CodeTypeSnippets` 里添加一项，保持这些字段：

`id`、`language`（`javascript` / `typescript` / `python`）、`languageLabel`、`file`、`level`、`title`、`blurb`、`code`。

不需要修改引擎或页面，卡片会自动出现。加完后重新跑一遍测试：最后一项测试会把你的新片段也逐键敲完，确认它能正常完成。

## 已知边界与接下来可以做的事

- 这是一个纯前端 MVP：没有账号、云同步、排行榜或多人房间。
- 导入目前支持**粘贴文本、选择本地文本文件、拖拽文件**。还不支持直接粘贴 GitHub 仓库地址拉取代码。
- 自动识别语言是轻量启发式判断，不是编译器；识别不准时请手动选择。纯文本模式用来练任意 ASCII 内容。
- 只检测按键、不执行、不分析语法。请不要把「codetype 能敲」理解成「代码能运行」。
- 后续方向：用户自定义片段库、更多语言与真实项目片段、针对薄弱符号的专项练习、可选的可分享成绩卡模板。

欢迎开 Issue 提片段建议、符号统计的新想法或者你遇到的浏览器兼容问题，也欢迎直接提交 PR。

## License

[MIT](LICENSE) © 2026 codetype contributors
