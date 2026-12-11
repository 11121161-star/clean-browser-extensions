<p align="center">
  <img src="Resources/AppIcon.png" width="128" height="128" alt="Clean Browser Extensions Icon">
</p>
<h1 align="center">Clean Browser Extensions — 0 常駐 RAM 純淨擴充功能套件</h1>
<p align="center">
  <strong>專為 Search 瀏覽器（WebKit）與 Chrome 設計 · 9 隻合計 ~210 KB · 取代 60+ MB 臃腫商業插件</strong><br>
  <strong>實測：同樣 12 條分頁，Search 比 Chrome 慳 84.9% RAM、少 79.7% 進程</strong><br>
  🌐 <a href="https://11121161-star.github.io/clean-browser-extensions/">GitHub Pages 互動介紹頁</a> ·
  📦 <a href="https://github.com/11121161-star/clean-browser-extensions/releases/latest">最新 Release 下載</a>
</p>

---

## 💡 點解要重寫呢套擴充功能？（核心理念）

傳統 Chrome 插件會透過 `<all_urls>` 同常駐 `content_scripts` 喺**每一個分頁**複製背景分身（開 20 個 Tab × 15 隻插件 = 300 個隱形分身），仲經常暗中夾帶廣告彈窗、Analytics 追蹤或者高危權限（`cookies` / `debugger` / `webRequest`）。

呢套 **9 隻 Clean-Room 純淨版插件** 全部經由 REA 靜態審計後由零重寫，堅持 3 大原則：
1. **0 常駐分頁 RAM**：全採用 `activeTab` + `scripting` 按需執行（或者完全無 JS 嘅靜態 `declarativeNetRequest`），平時唔撳掣佔用 **0 MB**。
2. **Search 瀏覽器（WebKit）+ Chrome 雙平台相容**：繞過 WebKit 唔支援嘅 `tabCapture`，以原生 Web Audio API 實現 800% 音量。
3. **零追蹤、零廣告、零收費牆**：完全本地運作，絕唔偷睇登入憑證或外發瀏覽紀錄。

> **WebKit 相容性實證**：由 `/Applications/Search.app` 二進位抽出嘅 `WKWebExtensionPermission*` 符號確認，
> Search 支援 `declarativeNetRequest`、`scripting`、`tabs`、`webNavigation`、`cookies`、`webRequest`、
> `contextMenus`、`nativeMessaging`、`clipboardWrite`；**唔支援** `captureVisibleTab` 同 `side_panel` / `sidebar_action`。
> 7–9 號嘅設計全部按呢個事實落，唔靠估。

---

## 🧩 9 隻純淨插件廣東話（`zh-HK`）詳細介紹

### 1. 🔊 SwissKnife Media（影音全能工具箱）
- **資料夾**：`extensions/1_SwissKnife_Media`（約 20 KB）
- **取代舊插件**：`Volume Master`、`Equalizer for Chrome Browser`、`Picture-in-Picture`、`DetailedTime`、`Enhancer for YouTube™`（核心功能）、`YouTube 字幕`
- **功能亮點**：
  - **網頁直連 800% 音量增益**：直接透過 `AudioContext` + `GainNode` 放大音訊，免費解鎖原版課金先有嘅 800%，而且喺 Search（WebKit）一樣用到。
  - **3 段 EQ 音場**：一鍵切換原音、🎙️ 人聲增強（`1500Hz +12dB`）、🎸 低音增強（`350Hz +6dB`）。
  - **跨 Mac 全螢幕子母畫面（PIP）與倍速**：支援 `1x / 1.5x / 2x / 3x` 倍速同系統級浮動影片視窗。
  - **YouTube 本地工具**：直接讀取頁面 `ytInitialPlayerResponse` 顯示精確至秒嘅發佈時間（零外部伺服器）及一鍵複製字幕。

### 2. 📝 Clean Clipper & AI Exporter（輕量剪藏與匯出）
- **資料夾**：`extensions/2_Clean_Clipper`（約 20 KB）
- **取代舊插件**：`Save To Obsidian`、`Obsidian / Notion 輕量剪藏`、舊版對話匯出工具
- **功能亮點**：
  - 自動識別網頁 Highlight 選取文字或 AI 對話，極速轉為附帶 YAML Frontmatter 嘅乾淨 Markdown。
  - 支援一鍵直入 `obsidian://new`、下載 `.md` 或複製剪貼簿，完全無 PostHog / Amplitude 遙測。

### 3. ⚡ Clean Web Tweaks（網頁自訂、游標與時光機）
- **資料夾**：`extensions/3_Clean_Web_Tweaks`（約 20 KB）
- **取代舊插件**：`Shortkeys`、`Custom Cursor`、`Stylus`、`Wayback Machine`
- **功能亮點**：
  - **免高危權限快捷操作**：一鍵跳去頁頂 / 頁底、解除網站右鍵與複製封鎖、強制切換網頁深色模式（無需 `debugger`）。
  - **純本地 SVG 游標與網站專屬 CSS**：內置 Data-URI 游標（零外部連線），按網域名稱儲存專屬 CSS 樣式。
  - **Wayback Machine 時光機**：一鍵查閱或即時備份當前網頁至 `web.archive.org`（無需 `cookies` / `webRequest`）。

### 4. 📸 Clean Reader & Capture（閱讀翻譯、論文 PDF 與抓片）
- **資料夾**：`extensions/4_Clean_Reader_Capture`（約 20 KB）
- **取代舊插件**：`滑鼠工具提示翻譯器 (14.8 MB)`、`Unpaywall`、`Video & Audio Downloader`、`Video Downloader Professional`
- **功能亮點**：
  - **輕量劃詞翻譯**：選取網頁文字後按需翻譯（繁體中文 / English / 日本語），唔再載入十幾 MB 巨無霸腳本。
  - **Unpaywall 免費論文 PDF**：自動偵測頁面 DOI 查詢合法開放取用 PDF。
  - **頁面媒體偵測與快速截圖**：免 `webRequest` 拖慢網速，按需掃描直連 `<video>` / `<audio>` 連結。

### 5. 🖼️ GoFullPage Pro Clean（全頁長截圖專精版）
- **資料夾**：`extensions/5_GoFullPage_Pro_Clean`（約 24 KB）
- **取代舊插件**：`GoFullPage`、`GoFullPage BETA`
- **功能亮點**：
  - **自動隱藏重疊頂欄**：第 2 頁起自動收起 `position: fixed / sticky` 浮動選單，拼出乾淨無重影長圖。
  - **支援內嵌滾動容器**：連 Gemini、Notion 等內部捲動頁面都可以完整擷取。
  - **獨立高清預覽分頁**：截完自動開預覽頁，一鍵 **下載 PNG 原圖**、**另存無邊距 PDF** 或 **複製圖片到剪貼簿**。

### 6. 💎 AI Exporter Pro Clean v2.3（全平台 AI 對話匯出專精版）
- **資料夾**：`extensions/6_Gemini_to_Obsidian_Pro_Clean`（約 40 KB）
- **取代舊插件**：`AI Exporter (12.26 MB)`、`匯出 Gemini 對話到 Obsidian (2.67 MB)`、`Perplexity 匯出器 (2.03 MB)`
- **功能亮點**：
  - **全平台支援 + 自由勾選段落**：支援 **Gemini、Google AI Studio、ChatGPT、Claude、Perplexity、DeepSeek、Grok、NotebookLM、Qwen、Kimi、Poe**，可逐段剔選要匯出嘅問答。
  - **高保真遞歸 Markdown 引擎**：完整保留程式碼區塊語言、表格、標題、清單同 KaTeX 數學公式，零登入憑證攔截。
  - **5 種一鍵匯出格式**：**Obsidian (`obsidian://new`)**、**靚排版白底 PDF（自動換行與分頁）**、**`.md`**、**`.json`**、**複製剪貼簿**。

### 7. 🛡️ Clean AdShield DNR（廣告與追蹤攔截・0 行 JS）
- **資料夾**：`extensions/7_Clean_AdShield_DNR`（約 30 KB）
- **取代舊插件**：`AdBlock (6.2 MB, webRequest)`、`Adblock for Youtube™ (1.27 MB, 連線 adblock360.com)`、`AdGuard`
- **功能亮點**：
  - **完全唔用 JS**：攔截全部交俾 WebKit 原生 `declarativeNetRequest` 引擎做，插件本身**一行常駐腳本都冇**。
  - **0 host 權限**：純靜態 `block` 規則唔需要 host access，所以佢攞嘅權限得 `declarativeNetRequest` 一個，連「存取網站資料」都唔使。
  - **21 條規則覆蓋 145 個網域**：用 `requestDomains` 一條規則包一籃網域，載入成本接近 0。分 4 組可獨立開關：`ads`、`trackers`、`youtube`、`aggressive`（預設關）。
  - **只攔第三方**：所有網域規則都帶 `domainType: thirdParty` 同埋唔攔 `main_frame`，所以你照樣開得到嗰啲網站，只係唔准佢哋以第三方身份塞落其他網頁。
  - **刻意唔攔** `sentry.io` / `newrelic.com`（開發用錯誤追蹤，攔咗反而阻住你自己 debug）。
  - 規則由 `scripts/gen-adshield-rules.py` 生成，係自己整理嘅網域事實，冇抄任何 filter list 作品。

> **老實講**：YouTube 而家好多 mid-roll 係**伺服器端縫落正片串流**，同正片共用同一條 `googlevideo` 網址，
> 純靜態規則分辨唔到。呢隻插件清掉嘅係橫幅／疊加廣告、廣告請求同遙測端點；要跳過縫入式廣告，
> 仍然要靠 1 號 SwissKnife 或 Enhancer for YouTube。

### 8. 🌉 Hermes Search Bridge（本機 AI Agent・按需注入）
- **資料夾**：`extensions/8_Hermes_Search_Bridge`（約 34 KB）
- **取代舊插件**：原版 `Hermes Agent` Chrome 插件（`debugger` CDP + `<all_urls>` + 常駐 service worker + 每頁注入 `overlay.js`）
- **相對原版剷走咗**：`debugger`（CDP）、`host_permissions: <all_urls>`、background service worker、常駐 content script。
- **功能亮點**：
  - **網絡只准去 127.0.0.1**：`host_permissions` 得 `127.0.0.1:8765`（Hermes Bridge）同 `:8645`（Hermes Proxy），任何對外連線都去唔到。
  - **全部邏輯住喺 popup**：關咗 popup 即刻連頁面一齊釋放 → 真·0 常駐 RAM。
  - **純文字 Agent 迴圈**：按需 `scripting.executeScript` 一次，抽出頁面標題、內文同可互動元素索引表，送俾本機模型決定 `click` / `type` / `scroll` / `done`。
  - **橋接健康檢查**：popup 右上角 pill 即時顯示 bridge 通唔通。
  - 因為 Search（WebKit）**冇** `captureVisibleTab`，所以呢個版本唔做視覺截圖，純 DOM 文字。

### 9. 🥗 Clean Tab Diet（分頁休眠・去重・Session → Obsidian）
- **資料夾**：`extensions/9_Clean_Tab_Diet`（約 32 KB）
- **取代舊插件**：`The Great Suspender` 類分頁休眠插件、各種 duplicate-tab 清理插件
- **功能亮點**：
  - **一鍵休眠非當前分頁**：runtime feature-detect `tabs.discard`；WebKit 冇嘅話自動改用 **park 頁**把 renderer 回收，撳一下即還原（park 頁本身零 extension API、零權限）。
  - **重複分頁清理**：比對時自動剝走 `utm_*` / `fbclid` / `gclid` 等追蹤參數同 hash，所以同一版唔會因為參數唔同而當成兩版；保留 active 嗰個，關閉前要確認。
  - **Session 快照 → Obsidian Markdown**：帶 YAML frontmatter，可直送 **Obsidian Local REST API**（`127.0.0.1:27124`）、下載 `.md` 或複製。
  - **權限只有 `tabs` + `storage`**：冇 `activeTab`、冇 `scripting`、冇全網站存取。

> Search 本身亦有原生分頁休眠（見下面 `optimize-search-app.sh`）。原生嗰個係自動、OS 層面嘅，
> 9 號補嘅係**手動即時清理、去重同 session 匯出**——兩者一齊用最好。

---

## 📊 瘦身前後對比總表

| 項目 | 改造前（原本 Chrome 插件） | 改造後（本套件 9 隻純淨版） |
|---|---|---|
| **總體積** | 60+ MB | **~210 KB 源碼（zip 約 90 KB）** |
| **常駐分頁 RAM** | 15 個 `<all_urls>` 每頁複製分身 | **0 MB 常駐 RAM（`activeTab` 按需 / 靜態 DNR）** |
| **高危權限** | `cookies`, `debugger`, `webRequest`, `tabCapture` | **全部移除** |
| **廣告攔截** | 6.2 MB JS + `webRequest` + 外連 `adblock360.com` | **21 條靜態 DNR 規則，0 行 JS、0 host 權限** |
| **商業追蹤 / 收費牆** | Amplitude, PostHog, `saveai.net`, `petasittek.com` | **零追蹤、零廣告、永久免費** |

---

## 🧪 真實 RAM 實測（M5 MacBook Air 32 GiB / macOS 26.5.2）

量度方法：`ps` 加總每個瀏覽器家族**全部**進程（連 helper／WebContent）嘅 RSS，
再用 `mac_real_stats.py` 嘅「App 記憶體 + 已壓縮」做系統級交叉核對。
腳本：`scripts/bench-search-vs-chrome.py`，原始數據：`docs/ram-benchmark-*.json`。

| 同樣 12 條分頁 | 進程數 | RSS 合計 | 系統 App 記憶體 delta |
|---|---:|---:|---:|
| **Search.app（WebKit，9 隻純淨插件）** | **12** | **976.9 MB** | **+0.95 GiB** |
| Google Chrome（乾淨 profile、零插件） | 59 | 6,490.0 MB | +2.82 GiB |
| **慳咗** | **−79.7%** | **−84.9%** | **−66.3%** |

扣走量度前已存在、唔屬於 Search 嘅 6 個系統 WebKit helper（189.8 MB）之後，Search 實際係 **787.1 MB → 慳 87.9%**。

> **點解呢組數字係下限**：Chrome 嗰邊用全新臨時 profile（**零插件、零 session restore**），
> 係對 Search 不利嘅保守設定。你真實嗰部 Chrome 有 53 隻插件——量度前嘅實況快照係
> **Chrome 50 個進程 / 5.38 GiB vs Search 12 個進程 / 1.56 GiB**（分頁數唔同，只作參考）。

---

## 🚀 安裝方法（Chrome / Search 瀏覽器）

### 方法 A：Chrome / Brave / Edge（3 步搞掂）
1. 去 [Releases](https://github.com/11121161-star/clean-browser-extensions/releases/latest) 下載並解壓 `.zip`。
2. 喺瀏覽器網址列輸入 `chrome://extensions`，開啟右上角 **「開發人員模式（Developer mode）」**。
3. 撳左上角 **「載入未封裝項目（Load unpacked）」**，揀選你要用嘅插件資料夾即可。

### 方法 B：Search 瀏覽器（macOS WebKit — 1 行指令極速安裝）
喺 macOS Terminal 直接貼上呢一行指令，自動下載全部 9 隻插件、備份並更新 `installed.json` 同重啟 Search：
```bash
curl -fsSL https://raw.githubusercontent.com/11121161-star/clean-browser-extensions/main/install-search.sh | bash
```

安裝腳本選項（`bash -s -- <選項>`）：`--version vX.Y.Z` 指定版本、`--local` 由本 repo 直接裝（開發用、唔上網）、`--no-restart` 唔重啟 Search、`--uninstall` 移除 9 隻插件。腳本會先備份 `installed.json`、核對 Release 內嘅 `SHA256SUMS.txt`，並拒絕安裝帶有常駐腳本或高危權限嘅插件。

安裝時只有**按需注入型**（`activeTab` + `scripting`）先會攞 `site:<all_urls>`；7 號（純 DNR）同 9 號（純 `tabs`）唔會攞，唔會白白擴大攻擊面。

---

## 🧰 Search.app 整機工具（`scripts/`）

| 腳本 | 做咩 |
|---|---|
| `clean-search-installed.py` | 審計 `installed.json`：隔離（可還原）被純淨版取代又索取 `<all_urls>` / `cookies` 嘅重複商店插件，修正 `source` 路徑，列出剩餘插件風險表。預設試行，加 `--apply` 先執行，`--restore <dir>` 還原。 |
| `optimize-search-app.sh` | 開啟 Search **原生分頁休眠**（`tabs.sleep` + `pace=sooner` 10 分鐘 + `tabs.lazy` + `selfSaving`）同 Chrome 式鍵盤習慣。全部 key 由 App 二進位實證抽出。`--apply` 執行、`--revert` 還原、寫完自動回讀核對。 |
| `migrate-chrome-to-search.py` | Chrome → Search 搬家：書籤（4 個 profile）、自訂搜尋引擎、開住嘅分頁（解析 SNSS session 檔），輸出標準 Netscape `.html` 俾 Search 原生匯入，另存一份 Markdown 入 Obsidian。 |
| `bench-search-vs-chrome.py` | 真實 RAM 對比實測，輸出 `docs/ram-benchmark-*.json`。 |
| `gen-adshield-rules.py` | 重新生成 7 號嘅 DNR 規則。 |
| `gen-icons-7to9.sh` | 重新生成 7–9 號嘅 icon（需要 `brew install librsvg`）。 |

> **點解搬家唔直接寫入 Search 嘅書籤？** Search 嘅書籤放喺 `icloud.json` 嘅 `values.bookmarks`
> （base64 JSON）而且行 iCloud 同步，直接改會有同步衝突同損毀風險。Search 本身有原生
> Netscape `.html` 匯入（而且係**合併**唔係覆蓋），所以產生 `.html` 再由你一撳匯入最穩陣。
>
> **另外**：新版 Chrome 書籤已加密（`EncryptedBookmarks2`）。本腳本只讀 `AccountBookmarks` /
> `Bookmarks` / `Bookmarks.bak` 呢啲**明文**來源，每個 profile 揀最新嗰份，**唔會掂 Keychain、唔會解密任何嘢**。

---

## 🛠️ 開發與發佈

```bash
./scripts/build.sh        # node --check + 紅線檢查 + 打包 dist/*.zip（檔名不含版本號）+ SHA256SUMS.txt
./install-search.sh --local --no-restart   # 由本 repo 直接裝落 Search，唔經網絡
```

Release 資產使用固定檔名（如 `1_SwissKnife_Media.zip`、`Clean_Extensions_All.zip`、`SHA256SUMS.txt`），所以 `releases/latest/download/<檔名>` 永遠指向最新版，網站同安裝腳本都用呢條直鏈。

**紅線（`scripts/build.sh` 每次自動檢查）**

共通：Manifest V3、禁止 `content_scripts`、禁止 background / service worker、禁止 `cookies` / `debugger` / `webRequest` / `webRequestBlocking` / `tabCapture` / `declarativeNetRequestWithHostAccess`、`host_permissions` 唔准用 `<all_urls>` 或 `*://*/*`（要逐個網域寫明）。

之後按型態分流，三種合法模式：
- **按需注入型** — `activeTab` + `scripting`
- **分頁管理型** — `tabs`
- **純靜態 DNR 型** — 淨係 `declarativeNetRequest`（+ 可選 `storage`），唔准有任何 `host_permissions`；
  規則檔會逐條驗證：rule id 唔可以重複、唔准攔 `main_frame`、`action` 只准 `block` / `allow` / `allowAllRequests`。
