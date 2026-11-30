#!/usr/bin/env bash
set -euo pipefail

# Clean Browser Extensions — 1-Click Installer for macOS Search Browser (WebKit)
# Usage: curl -sSL https://raw.githubusercontent.com/11121161-star/clean-browser-extensions/main/install-search.sh | bash

REPO="11121161-star/clean-browser-extensions"
TAG="v1.0.0"
ZIP_URL="https://github.com/${REPO}/releases/download/${TAG}/Clean_Extensions_All_6_${TAG}.zip"
SEARCH_DIR="$HOME/Library/Application Support/Search/Extensions"
TMP_DIR="$(mktemp -d)"

cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

echo "📦 正在從 GitHub 下載全部 6 隻 0 常駐 RAM 純淨插件..."
curl -fsSL "$ZIP_URL" -o "$TMP_DIR/all.zip"
unzip -q "$TMP_DIR/all.zip" -d "$TMP_DIR/unpacked"

mkdir -p "$SEARCH_DIR"
INSTALLED_JSON="$SEARCH_DIR/installed.json"
if [ -f "$INSTALLED_JSON" ]; then
  cp "$INSTALLED_JSON" "$INSTALLED_JSON.bak.$(date +%Y%m%d%H%M%S)"
else
  echo "[]" > "$INSTALLED_JSON"
fi

echo "🛠️ 正在寫入 Search 瀏覽器擴充功能目錄..."
python3 - "$TMP_DIR/unpacked" "$SEARCH_DIR" "$INSTALLED_JSON" <<'PYEOF'
import json, os, shutil, sys

src_root, dst_root, installed_path = sys.argv[1], sys.argv[2], sys.argv[3]
with open(installed_path, "r", encoding="utf-8") as f:
    installed = json.load(f)

exts = [
    ("1_SwissKnife_Media", "agyswissknifemedia00000000000001", "1. SwissKnife Media (800%音量・EQ・PIP・YT秒數字幕)", "1.0.0", ["activeTab", "scripting", "tabs", "site:<all_urls>"]),
    ("2_Clean_Clipper", "agycleanclipper00000000000000002", "2. Clean Clipper & AI Exporter (Obsidian / Markdown)", "1.0.0", ["activeTab", "scripting", "storage", "site:<all_urls>"]),
    ("3_Clean_Web_Tweaks", "agycleanwebtweaks000000000000003", "3. Clean Web Tweaks (CSS・游標・解鎖複製・時光機)", "1.0.0", ["activeTab", "scripting", "storage", "site:<all_urls>"]),
    ("4_Clean_Reader_Capture", "agycleanreadercapture00000000004", "4. Clean Reader & Capture (長截圖・翻譯・免費論文・抓片)", "1.0.0", ["activeTab", "scripting", "tabs", "site:https://translate.googleapis.com/*", "site:https://api.oadoi.org/*", "site:<all_urls>"]),
    ("5_GoFullPage_Pro_Clean", "agygofullpageproclean00000000005", "5. GoFullPage Pro Clean (全頁長截圖・自動隱藏頂欄・PNG/PDF)", "1.0.0", ["activeTab", "scripting", "tabs", "storage", "site:<all_urls>"]),
    ("6_Gemini_to_Obsidian_Pro_Clean", "agygeminitoobsidianpro0000000006", "6. AI Exporter Pro Clean (全平台 AI → PDF・MD・JSON・Obsidian)", "2.0.0", ["activeTab", "scripting", "storage", "tabs", "site:<all_urls>"]),
]

existing = {x["id"]: i for i, x in enumerate(installed)}
for folder, eid, name, ver, perms in exts:
    src = os.path.join(src_root, folder)
    if not os.path.isdir(src):
        continue
    dst = os.path.join(dst_root, eid)
    if os.path.exists(dst):
        shutil.rmtree(dst)
    shutil.copytree(src, dst)
    entry = {"enabled": True, "permissions": perms, "id": eid, "fromStore": False, "name": name, "version": ver}
    if eid in existing:
        installed[existing[eid]] = entry
    else:
        installed.append(entry)

with open(installed_path, "w", encoding="utf-8") as f:
    json.dump(installed, f, ensure_ascii=False, indent=2)
PYEOF

echo "🔄 正在重啟 Search 瀏覽器以套用新插件..."
osascript -e 'tell application "Search" to quit' 2>/dev/null || true
sleep 2
open -a Search 2>/dev/null || true
echo "✅ 完成！6 隻 0 常駐 RAM 純淨插件已全部裝入 Search 瀏覽器。"
