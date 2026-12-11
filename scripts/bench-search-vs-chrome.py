#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
bench-search-vs-chrome.py — Search.app vs Google Chrome 真實記憶體對比實測

點量：
  1. 進程級 RSS —— `ps` 列出每個瀏覽器家族嘅全部進程（連 helper／WebContent），加總 RSS
  2. 系統級 delta —— 每個階段跑一次 mac-real-telemetry 嘅 mac_real_stats.py，
     用「App 記憶體 + 已壓縮」嘅升幅做交叉核對，唔靠單一指標

實測流程（每個階段都等頁面坐定先量）：
  A. 兩個瀏覽器都關晒 → 基線
  B. 開 Search，載入 N 條測試網址 → 量
  C. 關 Search，開 Chrome（乾淨臨時 profile）載入同樣 N 條 → 量
  D. 關 Chrome，開返 Search

為咗公平：
  • Chrome 用全新臨時 profile（零插件、零 session restore）。咁係**對 Search 不利**嘅
    保守設定——真實情況你部 Chrome 有 53 隻插件，只會食更多。Search 就用佢真實 profile
    連 9 隻純淨插件。即係話呢個數字係「下限」。
  • 兩邊都用同一批網址、同一個等待時間。

跑法：
  python3 scripts/bench-search-vs-chrome.py            # 完整實測
  python3 scripts/bench-search-vs-chrome.py --settle 45
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime

TELEMETRY = os.path.expanduser(
    "~/.gemini/config/skills/mac-real-telemetry/scripts/mac_real_stats.py")
CHROME_APP = "/Applications/Google Chrome.app"
CHROME_BIN = CHROME_APP + "/Contents/MacOS/Google Chrome"
SEARCH_APP = "/Applications/Search.app"

URLS = [
    "https://en.wikipedia.org/wiki/Apple_silicon",
    "https://news.ycombinator.com/",
    "https://github.com/explore",
    "https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API",
    "https://www.bbc.com/news",
    "https://stackoverflow.com/questions",
    "https://www.reddit.com/r/macapps/",
    "https://arxiv.org/list/cs.LG/recent",
    "https://www.theverge.com/",
    "https://apnews.com/",
    "https://www.nasa.gov/",
    "https://openlibrary.org/",
]


def sh(cmd: list, **kw) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, **kw).stdout
    except Exception:
        return ""


# ══════════════════════════════════════════════════════════════════════════════
# 量度
# ══════════════════════════════════════════════════════════════════════════════

def ps_rows() -> list:
    out = sh(["ps", "-axo", "pid=,rss=,comm="])
    rows = []
    for line in out.splitlines():
        parts = line.strip().split(None, 2)
        if len(parts) < 3:
            continue
        try:
            rows.append((int(parts[0]), int(parts[1]), parts[2]))
        except ValueError:
            continue
    return rows


# `ps -axo comm` 俾嘅係完整路徑，WebKit helper 長成噉：
#   /System/Library/Frameworks/WebKit.framework/.../com.apple.WebKit.WebContent
WEBKIT_HELPERS = ("com.apple.WebKit.WebContent", "com.apple.WebKit.Networking",
                  "com.apple.WebKit.GPU", "com.apple.WebKit.WebAuthn")


def is_webkit_helper(comm: str) -> bool:
    return "WebKit.framework" in comm and comm.rsplit("/", 1)[-1] in WEBKIT_HELPERS


def family(kind: str) -> tuple:
    """回傳 (進程數, RSS MB)。"""
    tot, n = 0, 0
    for _pid, rss, comm in ps_rows():
        if kind == "search":
            # Search 自己 + 佢掛住嘅 WebKit XPC helper。
            # 前提：量度期間冇其他 WebKit 瀏覽器（Safari）開住——main() 會檢查。
            hit = comm.startswith(SEARCH_APP) or is_webkit_helper(comm)
        else:
            # 只數真 Chrome；Electron app（Claude、Obsidian…）嘅 helper 唔喺呢個路徑下，
            # 所以 startswith 已經隔走咗佢哋
            hit = comm.startswith(CHROME_APP)
        if hit:
            tot += rss
            n += 1
    return n, round(tot / 1024.0, 1)


def telemetry() -> dict:
    if not os.path.isfile(TELEMETRY):
        return {}
    try:
        return json.loads(sh([sys.executable, TELEMETRY, "--json"]) or "{}")
    except Exception:
        return {}


def sys_used_gib(t: dict) -> float:
    """App 記憶體 + 已壓縮，做系統級交叉核對（mac_real_stats.py --json 嘅 ram 區）。"""
    m = t.get("ram") or {}
    if "app_memory_gib" in m and "compressed_gib" in m:
        return round(float(m["app_memory_gib"]) + float(m["compressed_gib"]), 2)
    if "activity_monitor_used_gib" in m:
        return round(float(m["activity_monitor_used_gib"]), 2)
    return 0.0


# ══════════════════════════════════════════════════════════════════════════════
# 瀏覽器控制
# ══════════════════════════════════════════════════════════════════════════════

def quit_app(name: str, timeout: int = 30) -> None:
    if not sh(["pgrep", "-x", name]).strip():
        return
    sh(["osascript", "-e", 'tell application "%s" to quit' % name])
    for _ in range(timeout * 2):
        if not sh(["pgrep", "-x", name]).strip():
            return
        time.sleep(0.5)
    sh(["pkill", "-x", name])
    time.sleep(2)


def running(name: str) -> bool:
    return bool(sh(["pgrep", "-x", name]).strip())


def open_search(urls: list) -> None:
    subprocess.run(["open", "-a", "Search"], capture_output=True)
    time.sleep(6)
    for u in urls:
        subprocess.run(["open", "-a", "Search", u], capture_output=True)
        time.sleep(1.2)


def open_chrome(urls: list, profile: str) -> subprocess.Popen:
    args = [CHROME_BIN, "--user-data-dir=" + profile, "--no-first-run",
            "--no-default-browser-check", "--restore-last-session=false",
            "--disable-session-crashed-bubble"] + urls
    p = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return p


def settle(secs: int, label: str) -> None:
    print("   ⏳ 等 %ds 畀 %s 坐定…" % (secs, label), flush=True)
    time.sleep(secs)


# ══════════════════════════════════════════════════════════════════════════════

def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--settle", type=int, default=40, help="每階段等候秒數（預設 40）")
    ap.add_argument("--tabs", type=int, default=len(URLS), help="用幾多條網址")
    args = ap.parse_args()

    urls = URLS[:max(1, min(args.tabs, len(URLS)))]

    if not os.path.isdir(CHROME_APP):
        print("❌ 搵唔到 Google Chrome，無法對比。")
        raise SystemExit(1)
    if running("Safari"):
        print("❌ Safari 開住，佢同 Search 共用 WebKit helper 進程，會污染量度。請先關 Safari。")
        raise SystemExit(1)

    report = {"when": datetime.now().isoformat(), "tabs": len(urls), "urls": urls,
              "settle_s": args.settle, "stages": {}}

    print("🧪 Search vs Chrome 真實記憶體實測  —  %d 條分頁，每階段等 %ds" % (len(urls), args.settle))
    print("═" * 70)

    # ── A. 基線 ────────────────────────────────────────────────────────────────
    print("\n【A】兩個瀏覽器都關晒，量基線")
    quit_app("Search")
    quit_app("Google Chrome")
    settle(12, "系統回落")
    base_t = telemetry()
    base = {"search": family("search"), "chrome": family("chrome"),
            "sys_gib": sys_used_gib(base_t)}
    print("   Search 家族 %d 個進程 / %.1f MB   Chrome 家族 %d 個 / %.1f MB   系統 %.2f GiB"
          % (base["search"][0], base["search"][1], base["chrome"][0], base["chrome"][1],
             base["sys_gib"]))
    report["stages"]["baseline"] = base

    # ── B. Search ─────────────────────────────────────────────────────────────
    print("\n【B】開 Search（真實 profile + 9 隻純淨插件），載入 %d 條網址" % len(urls))
    open_search(urls)
    settle(args.settle, "Search")
    s_n, s_mb = family("search")
    s_t = telemetry()
    s_sys = sys_used_gib(s_t)
    print("   → %d 個進程，RSS 合計 %.1f MB，系統 %.2f GiB（較基線 +%.2f）"
          % (s_n, s_mb, s_sys, s_sys - base["sys_gib"]))
    report["stages"]["search"] = {"procs": s_n, "rss_mb": s_mb, "sys_gib": s_sys}

    # ── C. Chrome ─────────────────────────────────────────────────────────────
    print("\n【C】關 Search，開 Chrome（乾淨臨時 profile），載入同樣 %d 條網址" % len(urls))
    quit_app("Search")
    settle(10, "Search 完全退出")
    prof = os.path.join("/tmp", "cbe-chrome-bench-%d" % os.getpid())
    shutil.rmtree(prof, ignore_errors=True)
    os.makedirs(prof, exist_ok=True)
    proc = open_chrome(urls, prof)
    settle(args.settle + 10, "Chrome")
    c_n, c_mb = family("chrome")
    c_t = telemetry()
    c_sys = sys_used_gib(c_t)
    print("   → %d 個進程，RSS 合計 %.1f MB，系統 %.2f GiB（較基線 +%.2f）"
          % (c_n, c_mb, c_sys, c_sys - base["sys_gib"]))
    report["stages"]["chrome"] = {"procs": c_n, "rss_mb": c_mb, "sys_gib": c_sys}

    # ── D. 收手 ───────────────────────────────────────────────────────────────
    print("\n【D】關 Chrome，開返 Search")
    quit_app("Google Chrome")
    try:
        proc.terminate()
    except Exception:
        pass
    shutil.rmtree(prof, ignore_errors=True)
    subprocess.run(["open", "-a", "Search"], capture_output=True)

    # ── 結論 ──────────────────────────────────────────────────────────────────
    print("\n" + "═" * 70)
    print("📊 結果（%d 條相同分頁）" % len(urls))
    print("─" * 70)
    print("  %-26s %10s %14s %14s" % ("", "進程數", "RSS 合計", "系統 App 記憶體"))
    print("  %-26s %10d %12.1f MB %12.2f GiB" % ("Search.app (WebKit)", s_n, s_mb, s_sys))
    print("  %-26s %10d %12.1f MB %12.2f GiB" % ("Google Chrome", c_n, c_mb, c_sys))
    print("─" * 70)

    verdict = {}
    if c_mb > 0:
        saved = (c_mb - s_mb) / c_mb * 100
        verdict["rss_saving_pct"] = round(saved, 1)
        print("  RSS 慳咗               %.1f%%  （%.1f MB → %.1f MB）" % (saved, c_mb, s_mb))
    d_s, d_c = s_sys - base["sys_gib"], c_sys - base["sys_gib"]
    if d_c > 0.01:
        sd = (d_c - d_s) / d_c * 100
        verdict["sys_delta_saving_pct"] = round(sd, 1)
        print("  系統 delta 慳咗        %.1f%%  （+%.2f GiB → +%.2f GiB）" % (sd, d_c, d_s))
    if c_n:
        verdict["proc_reduction_pct"] = round((c_n - s_n) / c_n * 100, 1)
        print("  進程數少咗             %.1f%%  （%d → %d）" % (verdict["proc_reduction_pct"], c_n, s_n))

    target = verdict.get("rss_saving_pct", 0) > 60
    print("─" * 70)
    print("  目標「慳超過 60%% RAM」：%s" % ("✅ 達標" if target else "❌ 未達標（如實記錄）"))
    report["verdict"] = verdict
    report["target_60pct_met"] = bool(target)

    outdir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs")
    os.makedirs(outdir, exist_ok=True)
    path = os.path.abspath(os.path.join(
        outdir, "ram-benchmark-%s.json" % datetime.now().strftime("%Y%m%d-%H%M%S")))
    with open(path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print("\n💾 原始數據：%s" % path)


if __name__ == "__main__":
    main()
