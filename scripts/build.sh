#!/usr/bin/env bash
# 打包 dist/*.zip（檔名不含版本號，令 releases/latest/download/<檔名> 永遠指向最新版）
# 先做紅線檢查 + node --check，任何一項失敗即中止。
set -euo pipefail
cd "$(dirname "$0")/.."

echo "🔎 語法檢查 (node --check)..."
for f in extensions/*/*.js; do node --check "$f"; done

echo "🛡️  紅線檢查（0 常駐 RAM / 低權限 / MV3）..."
python3 - <<'PY'
import glob, json, sys
banned = {"cookies", "debugger", "webRequest", "webRequestBlocking", "tabCapture"}
bad = []
for p in sorted(glob.glob("extensions/*/manifest.json")):
    m = json.load(open(p, encoding="utf-8"))
    perms = set(m.get("permissions", []))
    if m.get("manifest_version") != 3: bad.append((p, "manifest_version 必須係 3"))
    if m.get("content_scripts"): bad.append((p, "禁止常駐 content_scripts"))
    if m.get("background"): bad.append((p, "禁止常駐 background / service worker"))
    if perms & banned: bad.append((p, "禁止權限：" + ", ".join(sorted(perms & banned))))
    for need in ("activeTab", "scripting"):
        if need not in perms: bad.append((p, "缺少 " + need))
    opt = sorted(m.get("optional_host_permissions", []))
    print("  ✓ %-52s v%s  %s%s" % (p.split("/")[1], m["version"], sorted(perms),
          ("  +opt:" + ",".join(opt)) if opt else ""))
if bad:
    for p, why in bad: print("  ✗", p, why)
    sys.exit(1)
PY

rm -rf dist && mkdir dist
( cd extensions
  for d in */; do
    n="${d%/}"
    zip -qrX "../dist/${n}.zip" "$n" -x "*.DS_Store"
  done
  zip -qrX ../dist/Clean_Extensions_All_6.zip ./*/ -x "*.DS_Store"
)
( cd dist && shasum -a 256 ./*.zip | sed 's# \./# #' > SHA256SUMS.txt )
echo "📦 完成："
ls -lh dist | awk 'NR>1 {print "  " $5 "\t" $9}'
