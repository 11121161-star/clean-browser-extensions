#!/usr/bin/env bash
# 打包 dist/*.zip（檔名不含版本號，令 releases/latest/download/<檔名> 永遠指向最新版）
# 先做紅線檢查 + node --check，任何一項失敗即中止。
set -euo pipefail
cd "$(dirname "$0")/.."

echo "🔎 語法檢查 (node --check)..."
js_count=0
while IFS= read -r -d '' f; do
  node --check "$f"
  js_count=$((js_count + 1))
done < <(find extensions -name '*.js' -type f -print0)
echo "   ✓ $js_count 個 .js 檔語法正確"

echo "🛡️  紅線檢查（0 常駐 RAM / 低權限 / MV3）..."
python3 - <<'PY'
import glob, json, os, sys

BANNED = {"cookies", "debugger", "webRequest", "webRequestBlocking", "tabCapture",
          "declarativeNetRequestWithHostAccess"}
WIDE_HOSTS = {"<all_urls>", "*://*/*", "http://*/*", "https://*/*", "*://*"}

bad = []
for p in sorted(glob.glob("extensions/*/manifest.json")):
    name = p.split("/")[1]
    m = json.load(open(p, encoding="utf-8"))
    perms = set(m.get("permissions", []))
    hosts = list(m.get("host_permissions", []))
    opt_hosts = sorted(m.get("optional_host_permissions", []))
    dnr = m.get("declarative_net_request") or {}

    def fail(why): bad.append((name, why))

    # ── 共通鐵律 ───────────────────────────────────────────────────────────
    if m.get("manifest_version") != 3: fail("manifest_version 必須係 3")
    if m.get("content_scripts"):       fail("禁止常駐 content_scripts")
    if m.get("background"):            fail("禁止常駐 background / service worker")
    if perms & BANNED:                 fail("禁止權限：" + ", ".join(sorted(perms & BANNED)))

    # host_permissions 唔准開全網；逐個網域寫明（loopback 一律放行）
    # optional_host_permissions（按需授權）一樣唔准開全網
    for h in hosts:
        if h in WIDE_HOSTS:
            fail("host_permissions 唔准用 %s（要逐個網域寫明）" % h)
    for h in opt_hosts:
        if h in WIDE_HOSTS:
            fail("optional_host_permissions 唔准用 %s（要逐個網域寫明）" % h)

    # ── 按插件型態分流：三種合法模式 ───────────────────────────────────────
    is_dnr = "declarativeNetRequest" in perms
    is_inject = {"activeTab", "scripting"} <= perms
    is_tabs = "tabs" in perms
    extra = ""

    if is_dnr:
        # 純靜態 DNR：唔准有注入權限，唔准有 host_permissions
        stray = perms - {"declarativeNetRequest", "storage"}
        if stray:
            fail("純 DNR 插件唔應該攞額外權限：" + ", ".join(sorted(stray)))
        if hosts:
            fail("純靜態 DNR 唔需要任何 host_permissions")
        res = dnr.get("rule_resources") or []
        if not res:
            fail("宣告咗 declarativeNetRequest 但冇 rule_resources")
        total = 0
        for r in res:
            rp = os.path.join("extensions", name, r["path"])
            if not os.path.isfile(rp):
                fail("搵唔到規則檔 " + r["path"])
                continue
            rules = json.load(open(rp, encoding="utf-8"))
            ids = [x["id"] for x in rules]
            if len(ids) != len(set(ids)):
                fail("%s 入面 rule id 重複" % r["path"])
            for x in rules:
                cond = x.get("condition", {})
                if "main_frame" in (cond.get("resourceTypes") or []):
                    fail("%s 攔咗 main_frame，會令你開唔到該網站" % r["path"])
                if x.get("action", {}).get("type") not in ("block", "allow", "allowAllRequests"):
                    fail("%s 用咗要 host access 嘅 action：%s" % (r["path"], x["action"].get("type")))
            total += len(rules)
        extra = "  DNR %d 條規則" % total
    elif not (is_inject or is_tabs):
        fail("要麼 activeTab+scripting（按需注入），要麼 tabs，要麼 declarativeNetRequest（純靜態）")

    if opt_hosts:
        extra += "  +opt:" + ",".join(opt_hosts)
    print("  ✓ %-34s v%-7s %s%s" % (name, m["version"], sorted(perms), extra))

if bad:
    print()
    for n, why in bad:
        print("  ✗ %-34s %s" % (n, why))
    sys.exit(1)
print("  🟢 全部通過紅線檢查")
PY

echo "📦 打包..."
rm -rf dist && mkdir dist
( cd extensions
  for d in */; do
    n="${d%/}"
    zip -qrX "../dist/${n}.zip" "$n" -x "*.DS_Store"
  done
  zip -qrX ../dist/Clean_Extensions_All.zip ./*/ -x "*.DS_Store"
)
( cd dist && shasum -a 256 ./*.zip | sed 's# \./# #' > SHA256SUMS.txt )
echo "📦 完成："
ls -lh dist | awk 'NR>1 {print "  " $5 "\t" $9}'
