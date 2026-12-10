## 更新重點

### 🤖 AI Exporter Pro Clean 2.1.0 → 2.3.0

喺真實 Gemini 對話頁實測後修正兩個抽取漏洞、並加入一條唔受長度限制嘅 Obsidian 寫入路徑。

**2.2.0 — 抽取修正**

- 濾走 `base-feedback-form`（「這張圖表有幫助嗎？是／否」）同 `follow-up`（建議追問）—— 之前會被當成正文寫入筆記。一併補上 `sensitive-memories-banner`、`thinking-overlay`、兩個 disclaimer、`gem-popover`、`mat-menu`、`gem-icon(-button)`。
- Gemini Canvas／互動圖表係 `<mini-app>` 內嘅 cross-origin iframe，而 `iframe` 本身喺排除清單，所以**整段會靜默丟失**，匯出後完全睇唔出少咗嘢。改為留 `[!info]` callout 佔位。
- 實測（單 turn，含一個對比表同一個 Canvas 圖表）：介面雜訊 3 段剷清、0 漏出、正文 9 個關鍵段落全部保留 0 誤殺。

**2.3.0 — Obsidian Local REST API 直寫（可選）**

- 中文經 percent-encoding 會脹約 **7.4 倍**：實測一個 Gemini turn（3,603 字）= 26,736 URI 字元，已經用咗 `obsidian://` 60k 上限嘅 45%，**即只夠 2 段**，之後就靜默退去下載 `.md`。
- 新增：popup 直接 PUT 去 Obsidian Local REST API —— 無長度上限。popup 本身係 extension page，所以冇 Private Network Access 問題。
- Fallback 鏈：① REST API（填咗 key）→ ② `obsidian://` URI → ③ 下載 `.md`。
- 用法：Obsidian 裝 **Local REST API** 插件並開啟「Non-encrypted (HTTP) Server」，將 API key 貼入 popup 新欄位（port 留空 = 27123）。首次會彈一次權限請求。
- **0 常駐 RAM 不變**：用 `optional_host_permissions` 按需索取 `127.0.0.1`，popup 一關即釋放。`permissions` 清單維持 `activeTab / scripting / storage / tabs`。

### 🛡️ 建置

- `scripts/build.sh` 紅線報告加印 `optional_host_permissions`，令日後權限改動一眼可見。紅線檢查 6/6 過。

---

資產使用固定檔名，`releases/latest/download/<檔名>` 永遠指向最新版。校驗：`shasum -a 256 -c SHA256SUMS.txt`
