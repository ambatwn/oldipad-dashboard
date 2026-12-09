# 舊款 iPad（iOS 9.3.5 / iOS 12.5.7 Safari）專案開發規則

此專案的所有網頁與程式碼皆須相容於 **iPad 2（iOS 9.3.5 Safari）** 與 **iPad mini 3（iOS 12.5.7 Safari）**。
**任何未經明確要求不得違反以下限制，否則舊版 iPad 會直接白畫面。**

---

## 1. 技術堆疊限制

- **必須使用**：純 HTML + 純 CSS + 傳統 ES5 JavaScript。
- **優先結構**：優先產出無須打包建置的單一純 HTML 檔（或純靜態檔案），可直接透過區網 HTTP 伺服器開啟。
- **嚴禁使用**：React、Vue、Svelte、Tailwind CSS、jQuery、Webpack、Vite 等任何現代前端框架或建置工具。
- **改寫原則**：若將現代框架專案（如 React / Vue）帶入此專案，請「保留原有版面設計與功能，直接重寫為相容 iOS 9 / iOS 12 Safari 的單一純 HTML 檔」，不要嘗試修補或編譯現代框架。

---

## 2. JavaScript 規範（僅限 ES5）

- **變數宣告**：一律使用 `var`，嚴禁 `const`、`let`。
- **函式宣告**：一律使用 `function (...) { ... }`，嚴禁箭頭函式 `=>` 與預設參數。
- **字串處理**：使用單引號/雙引號與 `+` 串接，嚴禁樣板字串 `` `...` ``。
- **非同步請求**：使用 `XMLHttpRequest` 與回呼函式，嚴禁 `fetch`、`Promise`、`async` / `await`。
- **物件與陣列**：
  - 嚴禁解構賦值（`var { a } = obj`）、展開運算子（`...`）、`class` 語法、`for...of`。
  - 嚴禁使用 iOS 9 不支援的方法：`Array.prototype.includes`（改用 `indexOf(...) !== -1`）、`Object.entries`、`Object.values`、`Object.assign`、`String.prototype.startsWith` / `endsWith`（改用 `indexOf`）、`URLSearchParams`。
- **容錯處理**：`JSON.parse`、`localStorage` 存取與 `XMLHttpRequest` 必須加上 `try / catch` 或 `onerror` / `ontimeout`，避免在舊版 Safari 或隱私瀏覽模式下中斷執行。

---

## 3. CSS 規範（iOS 9.3.5 Safari 相容）

- **排版方式**：使用 Flexbox，且必須同時加上 `-webkit-` 前綴與標準屬性：
  ```css
  display: -webkit-flex;
  display: flex;
  -webkit-flex-direction: row;
  flex-direction: row;
  -webkit-justify-content: space-between;
  justify-content: space-between;
  -webkit-align-items: center;
  align-items: center;
  ```
- **嚴禁使用**：
  - CSS Grid（`display: grid`、`grid-template-columns` 等）。
  - CSS 變數（`var(--...)`）。
  - Flexbox `gap`、`row-gap`、`column-gap`（iOS 9 / 12 不支援，請改用子元素 `margin` 或 `padding`）。
  - `aspect-ratio`、`backdrop-filter`（iOS 9 不支援）。
- **版面解析度**：iPad 2 與 iPad mini 3 邏輯解析度皆為 `1024 x 768`（橫向）與 `768 x 1024`（直向），請確保兩種方向皆能正常顯示且無水平溢出。

---

## 4. 開發後驗證

每次修改或新增 `.html` / `.js` / `.css` 後，請執行相容性檢查腳本確認無誤：
```bash
node check_es5.js
```
