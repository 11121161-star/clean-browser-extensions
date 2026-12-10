#!/usr/bin/env bash
# 一鍵發佈：打包 → push main（GitHub Pages 自動更新）→ 建立／更新 GitHub Release 並上傳資產
# 用法： ./scripts/publish.sh <tag>    （tag 必填；notes 讀 RELEASE_NOTES.md；需要 gh auth login）
set -euo pipefail
cd "$(dirname "$0")/.."
TAG="${1:-}"
if [[ -z "$TAG" ]]; then
  echo "❌ 請明確指定 tag，例如： ./scripts/publish.sh v1.2.0"
  echo "   （舊版預設 v1.1.0，唔帶參數會將新 build 蓋上舊 release 並用舊 notes）"
  exit 1
fi

./scripts/build.sh
git push origin main

command -v gh >/dev/null 2>&1 || { echo "❌ 未安裝 gh：brew install gh && gh auth login"; exit 1; }
NOTES="$(mktemp)"
if [[ -f RELEASE_NOTES.md ]]; then
  cp RELEASE_NOTES.md "$NOTES"
else
  printf '## %s\n\n資產使用固定檔名，`releases/latest/download/<檔名>` 永遠指向最新版。校驗：`shasum -a 256 -c SHA256SUMS.txt`\n' "$TAG" > "$NOTES"
fi
if gh release view "$TAG" >/dev/null 2>&1; then
  gh release upload "$TAG" dist/* --clobber
else
  gh release create "$TAG" dist/* --title "Clean Browser Extensions $TAG" --notes-file "$NOTES" --target "$(git rev-parse HEAD)" --latest
fi
rm -f "$NOTES"
echo "✅ 已發佈 ${TAG}：$(gh release view "$TAG" --json url -q .url)"
