## 更新重點

### 🆕 新增 3 隻插件（7–9）：套件由 6 隻變 9 隻

- **7. Clean AdShield DNR** — 純靜態 `declarativeNetRequest` 廣告／追蹤攔截。**0 行常駐 JS、0 host 權限**，
  21 條規則覆蓋 145 個網域，分 `ads` / `trackers` / `youtube` / `aggressive` 四組可獨立開關。
  所有網域規則帶 `domainType: thirdParty` 且唔攔 `main_frame`，唔會整爛第一方網站。
  取代 AdBlock（6.2 MB + `webRequest`）同 Adblock for Youtube（外連 `adblock360.com`）。
  老實講：YouTube 伺服器端縫入式 mid-roll 純靜態規則分辨唔到，呢隻清嘅係橫幅／疊加廣告、
  廣告請求同遙測端點。
- **8. Hermes Search Bridge** — Hermes / 任何 OpenAI 相容本機模型直駁 Search。相對原版剷走
  `debugger`（CDP）、`<all_urls>`、background service worker、每頁注入嘅 `overlay.js`；
  網絡只准去 `127.0.0.1:8765 / :8645`。因為 WebKit 無 `captureVisibleTab`，改為純 DOM 文字 agent。
- **9. Clean Tab Diet** — 分頁休眠（runtime feature-detect `tabs.discard`，WebKit 缺少時自動改用
  零權限 park 頁回收 renderer）、重複分頁清理（比對前剝走 `utm_*` / `fbclid` 等追蹤參數）、
  Session 快照 → Obsidian Markdown。權限只有 `tabs` + `storage`。

### 🧪 真實 RAM 實測（M5 MacBook Air 32 GiB / macOS 26.5.2）

同樣 12 條分頁：

| | 進程數 | RSS 合計 | 系統 App 記憶體 delta |
|---|---:|---:|---:|
| **Search.app（9 隻純淨插件）** | **12** | **976.9 MB** | **+0.95 GiB** |
| Google Chrome（乾淨 profile、零插件） | 59 | 6,490.0 MB | +2.82 GiB |
| **慳咗** | **−79.7%** | **−84.9%** | **−66.3%** |

Chrome 用全新臨時 profile（零插件、零 session restore）量度，係**對 Search 不利**嘅保守設定，
所以呢組數字係下限。原始數據：`docs/ram-benchmark-*.json`；腳本：`scripts/bench-search-vs-chrome.py`。

### 🧰 新增 Search.app 整機工具鏈

- `clean-search-installed.py` — 審計 `installed.json`，隔離（可還原）被純淨版取代又索取
  `<all_urls>` / `cookies` 嘅重複商店插件，並列出剩餘插件權限風險表
- `optimize-search-app.sh` — 開啟 Search **原生**分頁休眠（`tabs.sleep`、`pace=sooner` 10 分鐘、
  `tabs.lazy`、`selfSaving`）。所有 key 同 `SleepPace` 嘅 raw value（`sooner`/`normal`/`later`）
  都係由 App 二進位實證抽出，唔係靠估；寫完自動回讀核對，`--revert` 可完全還原
- `migrate-chrome-to-search.py` — Chrome 書籤 / 自訂搜尋引擎 / 開住嘅分頁（解析 SNSS session 檔）
  → 標準 Netscape `.html` 俾 Search 原生**合併**匯入 + Obsidian Markdown 備份。
  唔直接寫入行緊 iCloud 同步嘅 `icloud.json`；只讀明文書籤來源，**唔會掂 Keychain、唔會解密任何嘢**
- `bench-search-vs-chrome.py`、`gen-adshield-rules.py`、`gen-icons-7to9.sh`

### ⚠️ 破壞性變更

- 全套 zip 由 `Clean_Extensions_All_6.zip` **改名做 `Clean_Extensions_All.zip`**
- `install-search.sh` 新增 `--local`（由本 repo 直接裝、唔上網）；
  只有 `activeTab` + `scripting` 型插件先會攞 `site:<all_urls>`，7 號同 9 號唔會
- `build.sh` 紅線檢查改為**型態感知**（按需注入型 / 分頁管理型 / 純靜態 DNR 型），
  新增 `host_permissions` 與 `optional_host_permissions` 唔准開全網，並逐條驗證 DNR 規則檔
  （rule id 唯一、唔准攔 `main_frame`、`action` 限 `block` / `allow` / `allowAllRequests`）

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
