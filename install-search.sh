#!/usr/bin/env bash
# Clean Browser Extensions — Search 瀏覽器（macOS / WebKit）1 鍵安裝腳本
#
#   curl -fsSL https://raw.githubusercontent.com/11121161-star/clean-browser-extensions/main/install-search.sh | bash
#
# 選項（用 bash -s -- 傳入）：
#   --version vX.Y.Z   安裝指定 Release（預設 latest）
#   --local            由本 repo 嘅 extensions/ 直接裝（開發用，唔上網）
#   --no-restart       安裝後唔重啟 Search
#   --uninstall        移除呢 9 隻插件並更新 installed.json
#   --help             顯示說明
#
# 做啲乜：下載全部 9 隻插件 → （如有）核對 SHA256 → 備份 installed.json →
#         複製到 ~/Library/Application Support/Search/Extensions/ → 更新 installed.json → 重啟 Search
set -euo pipefail

# 整個腳本包喺 main()：確保 bash 讀晒先執行，避免 curl | bash 中途斷線只跑咗一半
main() {
  local REPO="11121161-star/clean-browser-extensions"
  local VERSION="latest"
  local RESTART=1
  local UNINSTALL=0
  local LOCAL=0
  local SEARCH_DIR="${SEARCH_EXT_DIR:-$HOME/Library/Application Support/Search/Extensions}"

  while [ $# -gt 0 ]; do
    case "$1" in
      --version) VERSION="${2:-}"; [ -n "$VERSION" ] || { echo "❌ --version 需要版本號，例如 v1.1.0"; return 1; }; shift 2 ;;
      --local) LOCAL=1; shift ;;
      --no-restart) RESTART=0; shift ;;
      --uninstall) UNINSTALL=1; shift ;;
      -h|--help) sed -n '2,14p' "${BASH_SOURCE[0]:-$0}" 2>/dev/null | sed 's/^# \{0,1\}//' || true; return 0 ;;
      *) echo "❌ 未知選項：$1（用 --help 睇說明）"; return 1 ;;
    esac
  done

  if [ "$(uname -s)" != "Darwin" ]; then
    echo "❌ 呢個腳本只支援 macOS（Search 瀏覽器）。Chrome 請喺 chrome://extensions 載入未封裝項目。"
    return 1
  fi
  for bin in curl unzip python3; do
    command -v "$bin" >/dev/null 2>&1 || { echo "❌ 缺少 $bin。python3 可用 xcode-select --install 安裝。"; return 1; }
  done
  python3 -c "import json" >/dev/null 2>&1 || { echo "❌ python3 未能正常執行，請先跑：xcode-select --install"; return 1; }

  local BASE
  if [ "$VERSION" = "latest" ]; then
    BASE="https://github.com/${REPO}/releases/latest/download"
  else
    BASE="https://github.com/${REPO}/releases/download/${VERSION}"
  fi

  local TMP_DIR
  TMP_DIR="$(mktemp -d)"
  trap "rm -rf '$TMP_DIR'" EXIT

  mkdir -p "$SEARCH_DIR"
  local INSTALLED_JSON="$SEARCH_DIR/installed.json"

  if [ "$UNINSTALL" -eq 0 ] && [ "$LOCAL" -eq 1 ]; then
    local REPO_EXT
    REPO_EXT="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)/extensions"
    [ -d "$REPO_EXT" ] || { echo "❌ --local 要喺 repo 入面跑，搵唔到 $REPO_EXT"; return 1; }
    echo "📂 本機模式：由 $REPO_EXT 直接安裝（唔上網）"
    mkdir -p "$TMP_DIR/unpacked"
    cp -R "$REPO_EXT/." "$TMP_DIR/unpacked/"
  elif [ "$UNINSTALL" -eq 0 ]; then
    echo "📦 正在下載全部 9 隻 0 常駐 RAM 純淨插件（${VERSION}）..."
    curl -fL --retry 3 --connect-timeout 15 -sS "$BASE/Clean_Extensions_All.zip" -o "$TMP_DIR/all.zip" </dev/null \
      || { echo "❌ 下載失敗，請檢查網絡或版本號：$BASE/Clean_Extensions_All.zip"; return 1; }

    # 校驗碼：Release 有附 SHA256SUMS.txt 就必須核對通過
    if curl -fsL --retry 2 --connect-timeout 15 "$BASE/SHA256SUMS.txt" -o "$TMP_DIR/SHA256SUMS.txt" </dev/null 2>/dev/null; then
      local expected actual
      expected="$(awk '$2 == "Clean_Extensions_All.zip" || $2 == "*Clean_Extensions_All.zip" {print $1}' "$TMP_DIR/SHA256SUMS.txt")"
      actual="$(shasum -a 256 "$TMP_DIR/all.zip" | awk '{print $1}')"
      if [ -n "$expected" ] && [ "$expected" != "$actual" ]; then
        echo "❌ SHA256 校驗唔符，已中止安裝（檔案可能損毀或被更改）。"
        return 1
      fi
      [ -n "$expected" ] && echo "🔐 SHA256 校驗通過"
    fi

    mkdir -p "$TMP_DIR/unpacked"
    unzip -q "$TMP_DIR/all.zip" -d "$TMP_DIR/unpacked" </dev/null
  fi

  if [ -f "$INSTALLED_JSON" ]; then
    local BAK="$INSTALLED_JSON.bak.$(date +%Y%m%d%H%M%S)"
    cp "$INSTALLED_JSON" "$BAK"
    echo "🗂️  已備份 installed.json → $(basename "$BAK")"
    # 只保留最近 5 份備份
    # shellcheck disable=SC2012
    ls -1t "$INSTALLED_JSON".bak.* 2>/dev/null | tail -n +6 | while IFS= read -r old; do rm -f "$old"; done
  fi

  echo "🛠️  正在更新 Search 瀏覽器擴充功能目錄..."
  python3 - "$TMP_DIR/unpacked" "$SEARCH_DIR" "$INSTALLED_JSON" "$UNINSTALL" <<'PYEOF'
import json, os, shutil, sys

src_root, dst_root, installed_path, uninstall = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] == "1"

# 固定 ID：重裝／更新時會原位覆蓋，唔會重複登記
EXTS = [
    ("1_SwissKnife_Media",             "agyswissknifemedia00000000000001"),
    ("2_Clean_Clipper",                "agycleanclipper00000000000000002"),
    ("3_Clean_Web_Tweaks",             "agycleanwebtweaks000000000000003"),
    ("4_Clean_Reader_Capture",         "agycleanreadercapture00000000004"),
    ("5_GoFullPage_Pro_Clean",         "agygofullpageproclean00000000005"),
    ("6_Gemini_to_Obsidian_Pro_Clean", "agygeminitoobsidianpro0000000006"),
    ("7_Clean_AdShield_DNR",           "agycleanadshielddnr0000000000007"),
    ("8_Hermes_Search_Bridge",         "agyhermessearchbridge00000000008"),
    ("9_Clean_Tab_Diet",               "agycleantabdiet000000000000009"),
]
OUR_IDS = {eid for _, eid in EXTS}

installed = []
if os.path.exists(installed_path):
    try:
        with open(installed_path, "r", encoding="utf-8") as f:
            raw = f.read().strip()
        installed = json.loads(raw) if raw else []
    except ValueError:
        sys.exit("❌ installed.json 格式損毀，為免覆蓋你嘅資料已中止（備份喺同一資料夾 .bak.*）。")
if not isinstance(installed, list):
    sys.exit("❌ installed.json 唔係陣列格式，已中止。")

def write_atomic(obj):
    tmp = installed_path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    os.replace(tmp, installed_path)

if uninstall:
    kept = [x for x in installed if x.get("id") not in OUR_IDS]
    for _, eid in EXTS:
        shutil.rmtree(os.path.join(dst_root, eid), ignore_errors=True)
    write_atomic(kept)
    print("🗑️  已移除 %d 隻插件" % (len(installed) - len(kept)))
    sys.exit(0)

index = {x.get("id"): i for i, x in enumerate(installed)}
done = []
for folder, eid in EXTS:
    src = os.path.join(src_root, folder)
    mpath = os.path.join(src, "manifest.json")
    if not os.path.isfile(mpath):
        sys.exit("❌ 壓縮檔缺少 %s/manifest.json，已中止。" % folder)
    with open(mpath, "r", encoding="utf-8") as f:
        mf = json.load(f)

    # 紅線自檢：發現常駐腳本或高危權限即拒絕安裝
    banned = {"cookies", "debugger", "webRequest", "webRequestBlocking", "tabCapture"}
    perms = list(mf.get("permissions", []))
    if mf.get("content_scripts") or mf.get("background") or banned.intersection(perms):
        sys.exit("❌ %s 違反 0 常駐 RAM / 低權限原則，已中止。" % folder)

    sites = ["site:" + h for h in mf.get("host_permissions", [])]
    # 只有「按需注入型」（activeTab + scripting）先需要 site:<all_urls>，
    # 咁 Search 先准佢喺你撳掣嗰陣對任何頁面注入一次。
    # 純靜態 DNR（7 號）同純 tabs（9 號）唔需要，亦唔應該攞——攞咗就係白白擴大攻擊面。
    if {"activeTab", "scripting"} <= set(perms) and "site:<all_urls>" not in sites:
        sites.append("site:<all_urls>")

    # 同步一份乾淨未封裝來源資料夾（供 Search 內「Reload from its folder」按鈕隨時重載）
    unpacked_root = os.path.expanduser("~/Downloads/Clean_Extensions")
    os.makedirs(unpacked_root, exist_ok=True)
    unpacked_src = os.path.join(unpacked_root, folder)
    shutil.rmtree(unpacked_src, ignore_errors=True)
    shutil.copytree(src, unpacked_src)

    entry = {
        "enabled": True,
        "permissions": perms + sites,
        "id": eid,
        "fromStore": False,
        "source": unpacked_src,
        "name": mf.get("name", folder),
        "version": mf.get("version", "0"),
    }
    # 保留使用者原本嘅啟用／停用狀態
    if eid in index:
        entry["enabled"] = installed[index[eid]].get("enabled", True)

    dst = os.path.join(dst_root, eid)
    staging = dst + ".new"
    shutil.rmtree(staging, ignore_errors=True)
    shutil.copytree(src, staging)
    shutil.rmtree(dst, ignore_errors=True)
    os.replace(staging, dst)

    if eid in index:
        installed[index[eid]] = entry
    else:
        installed.append(entry)
        index[eid] = len(installed) - 1
    done.append((entry["name"], entry["version"]))

write_atomic(installed)
for name, ver in done:
    print("   ✓ v%-6s %s" % (ver, name))
PYEOF

  if [ "$RESTART" -eq 1 ]; then
    echo "🔄 正在重啟 Search 瀏覽器以套用變更..."
    if pgrep -x "Search" >/dev/null 2>&1; then
      osascript -e 'tell application "Search" to quit' </dev/null >/dev/null 2>&1 || true
      local i=0
      while pgrep -x "Search" >/dev/null 2>&1 && [ "$i" -lt 20 ]; do sleep 0.5; i=$((i + 1)); done
    fi
    open -a Search </dev/null >/dev/null 2>&1 || echo "⚠️  未能自動開啟 Search，請手動打開。"
  else
    echo "ℹ️  已跳過重啟，請自行重啟 Search 瀏覽器令變更生效。"
  fi

  if [ "$UNINSTALL" -eq 1 ]; then
    echo "✅ 完成！已移除 9 隻純淨插件。"
  else
    echo "✅ 完成！9 隻 0 常駐 RAM 純淨插件已裝入 Search 瀏覽器。"
  fi
}

main "$@"
