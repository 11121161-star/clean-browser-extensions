#!/usr/bin/env bash
# 生成 7–9 號插件嘅 128x128 icon.png（同 1–6 號同一視覺家族：深 slate 底 + sky 重點色）
# 需要 rsvg-convert（brew install librsvg）
set -euo pipefail
cd "$(dirname "$0")/.."

command -v rsvg-convert >/dev/null 2>&1 || {
  echo "❌ 缺少 rsvg-convert，請先：brew install librsvg"; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

emit() { # $1=檔名 $2=重點色 $3=內容 SVG
  cat > "$TMP/$1.svg" <<SVG
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="#0f172a"/>
  <rect x="3" y="3" width="122" height="122" rx="26" fill="none" stroke="#334155" stroke-width="2"/>
  <g stroke="$2" fill="none" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
$3
  </g>
</svg>
SVG
  rsvg-convert -w 128 -h 128 "$TMP/$1.svg" -o "extensions/$1/icon.png"
  echo "  ✓ extensions/$1/icon.png"
}

# 7 號：盾牌 + 勾
emit 7_Clean_AdShield_DNR "#0ea5e9" '
    <path d="M64 24 L98 36 V66 C98 86 83 98 64 106 C45 98 30 86 30 66 V36 Z"/>
    <path d="M48 64 L60 76 L82 52" stroke-width="8"/>'

# 8 號：節點橋樑（本機 bridge）
emit 8_Hermes_Search_Bridge "#a78bfa" '
    <circle cx="34" cy="64" r="13"/>
    <circle cx="94" cy="64" r="13"/>
    <path d="M47 64 H81"/>
    <path d="M64 40 V52 M64 76 V88" stroke-width="6"/>
    <circle cx="64" cy="30" r="7" stroke-width="6"/>
    <circle cx="64" cy="98" r="7" stroke-width="6"/>'

# 9 號：三條分頁，最底一條瘦身（tab diet）
emit 9_Clean_Tab_Diet "#34d399" '
    <rect x="26" y="30" width="76" height="20" rx="7"/>
    <rect x="26" y="58" width="76" height="20" rx="7"/>
    <rect x="26" y="86" width="34" height="20" rx="7" stroke-dasharray="6 7"/>
    <path d="M74 96 H102" stroke-width="6"/>'

echo "📦 完成，全部 128x128。"
