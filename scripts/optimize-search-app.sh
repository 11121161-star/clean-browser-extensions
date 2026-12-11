#!/usr/bin/env bash
# optimize-search-app.sh — 調校 Search.app（macOS WebKit）做「零常駐 RAM 主力瀏覽器」
#
#   ./scripts/optimize-search-app.sh            # 試行：淨係顯示會改咩
#   ./scripts/optimize-search-app.sh --apply    # 正式套用（會重啟 Search）
#   ./scripts/optimize-search-app.sh --revert   # 還原：刪走本腳本設過嘅 key，回復 App 預設
#   ./scripts/optimize-search-app.sh --apply --no-restart
#
# 誠實說明：
#   • 所有 key 都係由 /Applications/Search.app 二進位實證抽出嚟嘅真 key，冇一個靠估。
#     `tabs.sleep.pace` 嘅合法值 sooner / normal / later 喺二進位入面同 AllCases、
#     RawValue 連住出現，確認係 Swift enum 嘅 raw value。
#   • Search 用 WKWebView，佢**冇**對外開放 WebKit 快取大小嘅 defaults key。
#     坊間流傳嗰啲 WebKit* defaults 係舊 WebView 年代嘅嘢，寫咗都唔會生效，
#     所以本腳本一個都唔寫。真正慳 RAM 嘅係下面原生嘅分頁休眠。
set -euo pipefail

DOMAIN="com.officecommun.search"
APPLY=0
REVERT=0
RESTART=1

while [ $# -gt 0 ]; do
  case "$1" in
    --apply) APPLY=1; shift ;;
    --revert) REVERT=1; APPLY=1; shift ;;
    --no-restart) RESTART=0; shift ;;
    -h|--help) sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "❌ 未知選項：$1"; exit 1 ;;
  esac
done

[ "$(uname -s)" = "Darwin" ] || { echo "❌ 只支援 macOS"; exit 1; }
[ -d /Applications/Search.app ] || { echo "❌ 搵唔到 /Applications/Search.app"; exit 1; }

# key|型別|值|點解
SETTINGS=(
  "tabs.sleep|bool|true|開啟原生分頁休眠：唔用嘅分頁交還記憶體（最大單項慳 RAM 來源）"
  "tabs.sleep.pace|string|sooner|休眠節奏調到最快一檔：離開 10 分鐘就瞓（預設 normal 係 30 分鐘）"
  "tabs.sleep.selfSaving|bool|true|連 Google Docs／Sheets 呢類自動儲存嘅頁都一齊瞓"
  "tabs.lazy|bool|true|背景開新分頁時直接以休眠狀態開，唔預先食記憶體"
  "tabs.sleep.dim|bool|true|已休眠嘅分頁變暗，一眼睇到邊啲瞓咗（唔影響效能，純粹睇得明）"
  "tabs.sleep.dimWaitingPins|bool|true|未開過嘅 pin 都一樣變暗，免得以為佢哋載緊嘢"
  "tabs.memory|bool|true|滑鼠停喺分頁上顯示佢食緊幾多記憶體——日後自己核數用"
  "motion.light|bool|true|Mac 慳電或者發熱時減少動畫，閒置分頁亦會提早瞓"
  "keys.backspaceBack|bool|true|Backspace 返上一頁（Chrome 肌肉記憶）"
  "keys.tabLinks|bool|true|Tab 鍵可以逐個跳連結（Chrome 行為）"
)

echo "🔧 Search.app 優化  （$([ "$REVERT" = 1 ] && echo 還原模式 || ([ "$APPLY" = 1 ] && echo 正式套用 || echo 試行))）"
echo "────────────────────────────────────────────────────────────────"

current() { defaults read "$DOMAIN" "$1" 2>/dev/null || echo "(預設)"; }

for row in "${SETTINGS[@]}"; do
  IFS='|' read -r key type val why <<<"$row"
  printf "  %-28s %-10s → %-8s  %s\n" "$key" "$(current "$key")" \
    "$([ "$REVERT" = 1 ] && echo "(預設)" || echo "$val")" "$why"
done

if [ "$APPLY" -eq 0 ]; then
  echo "────────────────────────────────────────────────────────────────"
  echo "ℹ️  試行完畢，未改任何嘢。加 --apply 正式套用。"
  exit 0
fi

# Search 開住嘅話，佢退出時會回寫自己嘅 preferences，蓋過我哋啱啱寫落去嘅值，
# 所以一定要先 quit 乾淨先寫。
WAS_RUNNING=0
if pgrep -x "Search" >/dev/null 2>&1; then
  WAS_RUNNING=1
  echo
  echo "⏹  先關閉 Search（佢退出時會回寫設定，唔關會蓋過我哋寫嘅值）…"
  osascript -e 'tell application "Search" to quit' >/dev/null 2>&1 || true
  i=0
  while pgrep -x "Search" >/dev/null 2>&1 && [ "$i" -lt 30 ]; do sleep 0.5; i=$((i + 1)); done
  if pgrep -x "Search" >/dev/null 2>&1; then
    echo "❌ Search 關唔到，為免寫咗又被蓋過，已中止。請手動 Quit Search 再跑一次。"
    exit 1
  fi
  echo "   ✓ 已關閉"
fi

echo
if [ "$REVERT" -eq 1 ]; then
  for row in "${SETTINGS[@]}"; do
    IFS='|' read -r key _ _ _ <<<"$row"
    defaults delete "$DOMAIN" "$key" 2>/dev/null && echo "  ↩︎ 已刪 $key" || true
  done
  echo "✅ 已還原為 App 預設。"
else
  for row in "${SETTINGS[@]}"; do
    IFS='|' read -r key type val _ <<<"$row"
    case "$type" in
      bool)   defaults write "$DOMAIN" "$key" -bool "$val" ;;
      string) defaults write "$DOMAIN" "$key" -string "$val" ;;
      int)    defaults write "$DOMAIN" "$key" -int "$val" ;;
    esac
  done
  echo "🔎 寫入後回讀核對："
  fail=0
  for row in "${SETTINGS[@]}"; do
    IFS='|' read -r key type val _ <<<"$row"
    got="$(defaults read "$DOMAIN" "$key" 2>/dev/null || echo "")"
    want="$val"
    [ "$type" = "bool" ] && want="$([ "$val" = "true" ] && echo 1 || echo 0)"
    if [ "$got" = "$want" ]; then
      printf "  ✓ %-28s = %s\n" "$key" "$got"
    else
      printf "  ✗ %-28s 寫咗 %s 但讀返 %s\n" "$key" "$want" "${got:-(空)}"
      fail=1
    fi
  done
  [ "$fail" -eq 0 ] && echo "✅ 全部設定已寫入並核對通過。" || {
    echo "⚠️  有設定核對唔到，可能 cfprefsd 未同步。試吓：killall cfprefsd 再跑一次。"; }
fi

if [ "$RESTART" -eq 1 ] && [ "$WAS_RUNNING" -eq 1 ]; then
  echo
  echo "▶️  重開 Search…"
  open -a Search >/dev/null 2>&1 || echo "⚠️  開唔到，請手動開 Search。"
elif [ "$WAS_RUNNING" -eq 1 ]; then
  echo
  echo "ℹ️  已跳過重啟，請自行開返 Search。"
fi

echo
echo "📌 跟手自己做（腳本唔會幫你撳，因為涉及你嘅帳戶／檔案）："
echo "   1. 書籤搬家：Search ▸ File ▸ Bring Things Over，揀 migrate-chrome-to-search.py 出嘅 .html"
echo "   2. 插件快捷鍵：Search ▸ Settings ▸ Shortcuts，為 7／8／9 號插件各自綁一個掣"
