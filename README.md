<p align="center">
  <img src="Resources/AppIcon.png" width="128" height="128" alt="Clean Browser Extensions Icon">
</p>
<h1 align="center">Clean Browser Extensions — 0 常駐 RAM 純淨擴充功能套件</h1>
<p align="center">
  <strong>專為 Search 瀏覽器（WebKit）與 Chrome 設計 · 6 隻合計僅 ~116 KB · 取代 55+ MB 臃腫商業插件</strong><br>
  🌐 <a href="https://11121161-star.github.io/clean-browser-extensions/">GitHub Pages 互動介紹頁</a> ·
  📦 <a href="https://github.com/11121161-star/clean-browser-extensions/releases/latest">最新 Release 下載</a>
</p>

---

## 💡 點解要重寫呢套擴充功能？（核心理念）

傳統 Chrome 插件會透過 `<all_urls>` 同常駐 `content_scripts` 喺**每一個分頁**複製背景分身（開 20 個 Tab × 15 隻插件 = 300 個隱形分身），仲經常暗中夾帶廣告彈窗、Analytics 追蹤或者高危權限（`cookies` / `debugger` / `webRequest`）。

呢套 **6 隻 Clean-Room 純淨版插件** 全部經由 REA 靜態審計後由零重寫，堅持 3 大原則：
1. **0 常駐分頁 RAM**：全採用 `activeTab` + `scripting` 按需執行，平時唔撳掣佔用 **0 MB**。
2. **Search 瀏覽器（WebKit）+ Chrome 雙平台相容**：繞過 WebKit 唔支援嘅 `tabCapture`，以原生 Web Audio API 實現 800% 音量。
3. **零追蹤、零廣告、零收費牆**：完全本地運作，絕唔偷睇登入憑證或外發瀏覽紀錄。

---

## 🧩 6 隻純淨插件廣東話（`zh-HK`）詳細介紹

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

### 6. 💎 AI Exporter Pro Clean v2.1（全平台 AI 對話匯出專精版）
- **資料夾**：`extensions/6_Gemini_to_Obsidian_Pro_Clean`（約 36 KB）
- **取代舊插件**：`AI Exporter (12.26 MB)`、`匯出 Gemini 對話到 Obsidian (2.67 MB)`、`Perplexity 匯出器 (2.03 MB)`
- **功能亮點**：
  - **全平台支援 + 自由勾選段落**：支援 **Gemini、Google AI Studio、ChatGPT、Claude、Perplexity、DeepSeek、Grok、NotebookLM、Qwen、Kimi、Poe**，可逐段剔選要匯出嘅問答。
  - **高保真遞歸 Markdown 引擎**：完整保留程式碼區塊語言、表格、標題、清單同 KaTeX 數學公式，零登入憑證攔截。
  - **5 種一鍵匯出格式**：**Obsidian (`obsidian://new`)**、**靚排版白底 PDF（自動換行與分頁）**、**`.md`**、**`.json`**、**複製剪貼簿**。

---

## 📊 瘦身前後對比總表

| 項目 | 改造前（原本 Chrome 插件） | 改造後（本套件 6 隻純淨版） |
|---|---|---|
| **總體積** | 55+ MB | **~116 KB 源碼（zip 約 51 KB）** |
| **常駐分頁 RAM** | 15 個 `<all_urls>` 每頁複製分身 | **0 MB 常駐 RAM（純 `activeTab`）** |
| **高危權限** | `cookies`, `debugger`, `webRequest`, `tabCapture` | **全部移除** |
| **商業追蹤 / 收費牆** | Amplitude, PostHog, `saveai.net`, `petasittek.com` | **零追蹤、零廣告、永久免費** |

---

## 🚀 安裝方法（Chrome / Search 瀏覽器）

### 方法 A：Chrome / Brave / Edge（3 步搞掂）
1. 去 [Releases](https://github.com/11121161-star/clean-browser-extensions/releases/latest) 下載並解壓 `.zip`。
2. 喺瀏覽器網址列輸入 `chrome://extensions`，開啟右上角 **「開發人員模式（Developer mode）」**。
3. 撳左上角 **「載入未封裝項目（Load unpacked）」**，揀選你要用嘅插件資料夾即可。

### 方法 B：Search 瀏覽器（macOS WebKit — 1 行指令極速安裝）
喺 macOS Terminal 直接貼上呢一行指令，3 秒自動下載全部 6 隻插件、備份並更新 `installed.json` 同重啟 Search：
```bash
curl -fsSL https://raw.githubusercontent.com/11121161-star/clean-browser-extensions/main/install-search.sh | bash
```

安裝腳本選項（`bash -s -- <選項>`）：`--version vX.Y.Z` 指定版本、`--no-restart` 唔重啟 Search、`--uninstall` 移除 6 隻插件。腳本會先備份 `installed.json`、核對 Release 內嘅 `SHA256SUMS.txt`，並拒絕安裝帶有常駐腳本或高危權限嘅插件。

---

## 🛠️ 開發與發佈

```bash
./scripts/build.sh        # node --check + 紅線檢查 + 打包 dist/*.zip（檔名不含版本號）+ SHA256SUMS.txt
```

Release 資產使用固定檔名（如 `1_SwissKnife_Media.zip`、`Clean_Extensions_All_6.zip`、`SHA256SUMS.txt`），所以 `releases/latest/download/<檔名>` 永遠指向最新版，網站同安裝腳本都用呢條直鏈。

**紅線（`scripts/build.sh` 每次自動檢查）**：Manifest V3、只用 `activeTab` + `scripting`（按需加 `tabs` / `storage`）、禁止 `content_scripts` / background、禁止 `cookies` / `debugger` / `webRequest` / `tabCapture`。
