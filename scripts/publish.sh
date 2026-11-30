#!/usr/bin/env bash
# 一鍵發佈：打包 → push main（GitHub Pages 自動更新）→ 建立／更新 GitHub Release 並上傳資產
# 用法： ./scripts/publish.sh [tag]    （預設 v1.1.0；需要已登入 git 同 gh：gh auth login）
set -euo pipefail
cd "$(dirname "$0")/.."
TAG="${1:-v1.1.0}"

./scripts/build.sh
git push origin main

command -v gh >/dev/null 2>&1 || { echo "❌ 未安裝 gh：brew install gh && gh auth login"; exit 1; }
NOTES="$(mktemp)"
cat > "$NOTES" <<'NOTE'
## 更新重點
- 🌐 全新 GitHub Pages 網站（功能篩選、RAM 對比動畫、互動預覽、直鏈下載）
- ⚡ install-search.sh：SHA256 校驗、備份 installed.json、`--version` / `--no-restart` / `--uninstall`
- 🤖 AI Exporter 2.1：修正 x.com 誤判、程式碼語言偵測、Gemini 重複段落、更多平台相容
- 📸 GoFullPage / Reader 長截圖：IndexedDB 暫存、截圖限速、超長頁分段、失敗必還原頁面
- 🔊 SwissKnife：跨域媒體防靜音、限幅器、YouTube 換片後資料更新

資產使用固定檔名，`releases/latest/download/<檔名>` 永遠指向最新版。校驗：`shasum -a 256 -c SHA256SUMS.txt`
NOTE
if gh release view "$TAG" >/dev/null 2>&1; then
  gh release upload "$TAG" dist/* --clobber
else
  gh release create "$TAG" dist/* --title "Clean Browser Extensions $TAG" --notes-file "$NOTES" --latest
fi
rm -f "$NOTES"
echo "✅ 已發佈 ${TAG}：$(gh release view "$TAG" --json url -q .url)"
