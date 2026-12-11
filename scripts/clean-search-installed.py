#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
clean-search-installed.py — 審計並清理 Search.app（macOS WebKit）嘅 installed.json

做啲乜：
  1. 備份 installed.json（timestamped，只保留最近 10 份）
  2. 隔離（quarantine，可還原）已被 1–9 號純淨插件取代、又索取 <all_urls> / cookies
     嘅重複商店插件；核心工具（1Password / Claude / MetaMask …）一律保留
  3. 修正我哋自家插件嘅 source 路徑，指向最新未封裝安裝目錄
  4. 列出剩餘插件嘅權限風險表

用法：
  python3 scripts/clean-search-installed.py            # 試行（dry-run，唔改任何檔）
  python3 scripts/clean-search-installed.py --apply    # 真正執行
  python3 scripts/clean-search-installed.py --restore <quarantine 目錄>   # 還原

環境變數：
  SEARCH_EXT_DIR   覆蓋 Search 擴充功能目錄
  CLEAN_SRC_DIR    覆蓋未封裝來源目錄（預設 ~/Downloads/Clean_Extensions）
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from datetime import datetime

SEARCH_DIR = os.path.expanduser(
    os.environ.get("SEARCH_EXT_DIR", "~/Library/Application Support/Search/Extensions")
)
SRC_DIR = os.path.expanduser(os.environ.get("CLEAN_SRC_DIR", "~/Downloads/Clean_Extensions"))
INSTALLED = os.path.join(SEARCH_DIR, "installed.json")

# ── 我哋自家 1–9 號純淨插件：固定 ID ↔ 未封裝資料夾名 ──────────────────────────
OURS = {
    "agyswissknifemedia00000000000001": "1_SwissKnife_Media",
    "agycleanclipper00000000000000002": "2_Clean_Clipper",
    "agycleanwebtweaks000000000000003": "3_Clean_Web_Tweaks",
    "agycleanreadercapture00000000004": "4_Clean_Reader_Capture",
    "agygofullpageproclean00000000005": "5_GoFullPage_Pro_Clean",
    "agygeminitoobsidianpro0000000006": "6_Gemini_to_Obsidian_Pro_Clean",
    "agycleanadshielddnr0000000000007": "7_Clean_AdShield_DNR",
    "agyhermessearchbridge00000000008": "8_Hermes_Search_Bridge",
    "agycleantabdiet000000000000009": "9_Clean_Tab_Diet",
}

# ── 要隔離嘅重複商店插件：已被純淨版取代，而且索取 <all_urls> 或 cookies ──────
RETIRE = {
    "kagjkiiecagemklhmhkabbalfpbianbe": "AI Exporter v4.6.x → 已被 6 號 AI Exporter Pro Clean 取代（佢要 cookies + site:*://*/*）",
    "hkgfoiooedgoejojocmhlaklaeopbecg": "Google Picture-in-Picture → 已被 1 號 SwissKnife Media 嘅 PIP 取代（佢要 site:<all_urls>）",
    "gpdjojdkbbmdfjfahjcgigfpmkopogic": "儲存到 Pinterest → 非核心工具（佢要 cookies + site:<all_urls>）",
}

# ── 核心工具白名單：就算權限高都唔會動 ─────────────────────────────────────────
KEEP = {
    "aeblfdkhhhdcdjpifhhbdiojplfjncoa": "1Password – 密碼管理器",
    "fcoeoabgfenejglbffodgkkbkcdhcgfn": "Claude",
    "nkbihfbeogaeaoehlefnkodbefgpgknn": "MetaMask（錢包，你自己裝）",
    "ponfpcnoihfmfllpaingbgckeeldkhle": "Enhancer for YouTube（只限 youtube 網域，無 all_urls）",
}

RISKY_PERMS = {"cookies", "debugger", "webRequest", "webRequestBlocking", "tabCapture"}


def die(msg: str) -> "None":
    print("❌ " + msg, file=sys.stderr)
    raise SystemExit(1)


def load_installed() -> list:
    if not os.path.isfile(INSTALLED):
        die("搵唔到 %s" % INSTALLED)
    with open(INSTALLED, encoding="utf-8") as f:
        raw = f.read().strip()
    try:
        data = json.loads(raw) if raw else []
    except ValueError as exc:
        die("installed.json 格式損毀，未改動任何檔：%s" % exc)
    if not isinstance(data, list):
        die("installed.json 唔係陣列格式")
    return data


def write_atomic(obj: list) -> None:
    tmp = INSTALLED + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    os.replace(tmp, INSTALLED)


def backup() -> str:
    stamp = datetime.now().strftime("%Y%m%d%H%M%S")
    bak = "%s.bak.%s" % (INSTALLED, stamp)
    shutil.copy2(INSTALLED, bak)
    baks = sorted(
        (p for p in os.listdir(SEARCH_DIR) if p.startswith("installed.json.bak.")),
        reverse=True,
    )
    for old in baks[10:]:
        os.remove(os.path.join(SEARCH_DIR, old))
    return bak


def risk_of(entry: dict) -> list:
    perms = entry.get("permissions") or []
    flags = sorted(set(perms) & RISKY_PERMS)
    if "site:<all_urls>" in perms or "site:*://*/*" in perms:
        flags.append("全網站存取")
    return flags


def restore(qdir: str) -> None:
    qdir = os.path.abspath(os.path.expanduser(qdir))
    meta_path = os.path.join(qdir, "_quarantine.json")
    if not os.path.isfile(meta_path):
        die("%s 內搵唔到 _quarantine.json" % qdir)
    with open(meta_path, encoding="utf-8") as f:
        meta = json.load(f)
    installed = load_installed()
    have = {x.get("id") for x in installed}
    backup()
    for item in meta["entries"]:
        eid = item["id"]
        src = os.path.join(qdir, eid)
        if os.path.isdir(src):
            dst = os.path.join(SEARCH_DIR, eid)
            shutil.rmtree(dst, ignore_errors=True)
            shutil.move(src, dst)
        if eid not in have:
            installed.append(item["entry"])
    write_atomic(installed)
    print("✅ 已還原 %d 隻插件，記得重啟 Search。" % len(meta["entries"]))


def main() -> None:
    ap = argparse.ArgumentParser(add_help=True)
    ap.add_argument("--apply", action="store_true", help="真正執行（預設只試行）")
    ap.add_argument("--restore", metavar="QDIR", help="由 quarantine 目錄還原")
    args = ap.parse_args()

    if args.restore:
        restore(args.restore)
        return

    installed = load_installed()
    apply = args.apply
    print("📋 現時 installed.json 共 %d 隻插件\n" % len(installed))

    retire_entries, keep_entries = [], []
    for entry in installed:
        (retire_entries if entry.get("id") in RETIRE else keep_entries).append(entry)

    print("🗑️  準備隔離 %d 隻重複／高危商店插件：" % len(retire_entries))
    for e in retire_entries:
        print("   • %s" % e.get("name", e.get("id")))
        print("     理由：%s" % RETIRE[e["id"]])
    if not retire_entries:
        print("   （無，已經乾淨）")

    fixed = []
    for entry in keep_entries:
        eid = entry.get("id")
        if eid not in OURS:
            continue
        want = os.path.join(SRC_DIR, OURS[eid])
        if not os.path.isdir(want):
            print("\n⚠️  %s 嘅來源目錄唔存在，跳過：%s" % (OURS[eid], want))
            continue
        if entry.get("source") != want:
            fixed.append((entry.get("name", eid), entry.get("source"), want))
            if apply:
                entry["source"] = want
        entry.setdefault("fromStore", False)

    print("\n🔧 source 路徑修正 %d 項：" % len(fixed))
    for name, old, new in fixed:
        print("   • %s\n     %s → %s" % (name, old or "(無)", new))
    if not fixed:
        print("   （全部已指向最新目錄）")

    print("\n🛡️  保留後嘅權限風險表：")
    for e in sorted(keep_entries, key=lambda x: x.get("name", "")):
        flags = risk_of(e)
        tag = "⚠️  " + "、".join(flags) if flags else "✅ 低風險"
        note = KEEP.get(e.get("id"), "")
        print("   %-46s %s%s" % ((e.get("name", "")[:44]), tag, ("  ← " + note) if note else ""))

    if not apply:
        print("\nℹ️  以上係試行結果，未改動任何檔。加 --apply 正式執行。")
        return

    if not retire_entries and not fixed:
        print("\n✅ 冇嘢要改。")
        return

    bak = backup()
    print("\n🗂️  已備份 → %s" % os.path.basename(bak))

    if retire_entries:
        stamp = datetime.now().strftime("%Y%m%d%H%M%S")
        qdir = os.path.join(SEARCH_DIR, "_quarantine_%s" % stamp)
        os.makedirs(qdir, exist_ok=True)
        meta = {"created": stamp, "entries": []}
        for e in retire_entries:
            eid = e["id"]
            src = os.path.join(SEARCH_DIR, eid)
            if os.path.isdir(src):
                shutil.move(src, os.path.join(qdir, eid))
            meta["entries"].append({"id": eid, "entry": e, "reason": RETIRE[eid]})
        with open(os.path.join(qdir, "_quarantine.json"), "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)
        print("📦 已隔離（可還原）→ %s" % qdir)
        print("   還原指令：python3 scripts/clean-search-installed.py --restore '%s'" % qdir)

    write_atomic(keep_entries)
    print("✅ installed.json 已更新，剩 %d 隻插件。重啟 Search 生效。" % len(keep_entries))


if __name__ == "__main__":
    main()
