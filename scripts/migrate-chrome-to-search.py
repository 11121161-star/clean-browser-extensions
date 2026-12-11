#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
migrate-chrome-to-search.py — Chrome → Search.app（macOS WebKit）無損搬家

搬咩：
  1. 書籤      → 產生標準 Netscape bookmarks .html，俾 Search 原生匯入（File ▸ Bring Things Over）
  2. 搜尋引擎  → 合併入 Search 嘅 search-sites.json（{searchTerms} 自動轉 %s）
  3. 開住嘅分頁 → 由 Chrome SNSS session 檔抽出，獨立成一個書籤資料夾
  4. 備份      → 同一份內容寫一份 Markdown 入 Obsidian local notes

點解唔直接寫入 Search 嘅書籤？
  Search 嘅書籤放喺 icloud.json 嘅 values.bookmarks（base64 JSON），而且有 iCloud 同步。
  直接改會有同步衝突同損毀風險。Search 本身有原生 Netscape .html 匯入（而且係合併，唔會
  覆蓋），所以產生 .html 再由你一撳匯入，係最穩陣兼無損嘅做法。

Chrome 新版書籤已加密（EncryptedBookmarks2）。本腳本只讀**明文**來源：
  AccountBookmarks（帳戶同步書籤）同 Bookmarks / Bookmarks.bak，並每個 profile 揀最新嗰份。
  腳本唔會掂 Keychain，亦唔會解密任何嘢。

跑法：
  python3 scripts/migrate-chrome-to-search.py              # 試行：淨係產生 .html + .md，唔改 Search
  python3 scripts/migrate-chrome-to-search.py --apply      # 連搜尋引擎一齊合併入 Search
  python3 scripts/migrate-chrome-to-search.py --no-tabs    # 唔抽開住嘅分頁
"""
from __future__ import annotations

import argparse
import html
import json
import os
import shutil
import sqlite3
import struct
import sys
import tempfile
from datetime import datetime

CHROME = os.path.expanduser("~/Library/Application Support/Google/Chrome")
SEARCH_SUPPORT = os.path.expanduser("~/Library/Application Support/Search")
SEARCH_SITES = os.path.join(SEARCH_SUPPORT, "search-sites.json")
OUT_ROOT = os.path.expanduser("~/Downloads")
NOTES_PARENT = os.path.expanduser("~/Documents/文件 - 李景棠的MacBook Air")

STAMP = datetime.now().strftime("%Y%m%d-%H%M%S")
PRETTY = datetime.now().strftime("%Y-%m-%d %H:%M")


# ══════════════════════════════════════════════════════════════════════════════
# 工具
# ══════════════════════════════════════════════════════════════════════════════

def profiles() -> list:
    """按 Chrome 慣例列出 profile 目錄名。"""
    out = []
    for name in sorted(os.listdir(CHROME)) if os.path.isdir(CHROME) else []:
        p = os.path.join(CHROME, name)
        if not os.path.isdir(p):
            continue
        if name == "Default" or name.startswith("Profile "):
            out.append(name)
    return out


def profile_label(name: str) -> str:
    """攞 Chrome 自己顯示嘅 profile 名（Preferences → profile.name）。"""
    pref = os.path.join(CHROME, name, "Preferences")
    try:
        with open(pref, encoding="utf-8") as f:
            d = json.load(f)
        label = (d.get("profile") or {}).get("name")
        if label:
            return "%s（%s）" % (label, name)
    except Exception:
        pass
    return name


def resolve_notes_dir() -> str:
    """
    `local notes` 有兩個同名目錄（一個用普通空格、一個用 NBSP U+00A0）。
    揀最近改過嗰個，唔 hardcode 任何一種寫法。
    """
    if not os.path.isdir(NOTES_PARENT):
        return ""
    cands = []
    for name in os.listdir(NOTES_PARENT):
        p = os.path.join(NOTES_PARENT, name)
        if os.path.isdir(p) and name.replace(" ", " ").strip().lower() == "local notes":
            cands.append((os.path.getmtime(p), len(os.listdir(p)), p))
    if not cands:
        return ""
    cands.sort(reverse=True)
    return cands[0][2]


# ══════════════════════════════════════════════════════════════════════════════
# 1. 書籤
# ══════════════════════════════════════════════════════════════════════════════

BOOKMARK_SOURCES = ["AccountBookmarks", "Bookmarks", "Bookmarks.bak"]


def newest_bookmark_file(prof: str):
    best = None
    for fn in BOOKMARK_SOURCES:
        p = os.path.join(CHROME, prof, fn)
        if not os.path.isfile(p):
            continue
        try:
            with open(p, encoding="utf-8") as f:
                json.load(f)
        except Exception:
            continue  # 加密咗或者壞咗，跳過
        mt = os.path.getmtime(p)
        if best is None or mt > best[0]:
            best = (mt, p, fn)
    return best


def read_bookmarks(prof: str):
    """回傳 (tree, 來源檔名, 來源日期, 書籤數)。"""
    best = newest_bookmark_file(prof)
    if not best:
        return None, None, None, 0
    mt, path, fn = best
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    roots = data.get("roots", {})

    def conv(node):
        if node.get("type") == "url":
            u = node.get("url") or ""
            # Search 嘅匯入器明言 chrome-native:// / chrome-extension:// 之類唔會入到，
            # 喺度就隔走，等匯入報告乾淨啲
            if not u.startswith(("http://", "https://", "ftp://", "file://")):
                return None
            return {"kind": "url", "name": node.get("name") or u,
                    "url": u, "added": node.get("date_added")}
        if node.get("type") == "folder" or "children" in node:
            kids = [conv(c) for c in node.get("children", [])]
            kids = [k for k in kids if k]
            return {"kind": "folder", "name": node.get("name") or "", "children": kids}
        return None

    order = [("bookmark_bar", "書籤列"), ("other", "其他書籤"), ("synced", "行動裝置書籤")]
    tree = []
    for key, label in order:
        r = roots.get(key)
        if isinstance(r, dict):
            node = conv(r)
            if node and node["children"]:
                node["name"] = label
                tree.append(node)

    def count(ns):
        return sum(1 if n["kind"] == "url" else count(n["children"]) for n in ns)

    return tree, fn, datetime.fromtimestamp(mt).strftime("%Y-%m-%d"), count(tree)


# ══════════════════════════════════════════════════════════════════════════════
# 2. 搜尋引擎
# ══════════════════════════════════════════════════════════════════════════════

def read_engines(prof: str) -> list:
    wd = os.path.join(CHROME, prof, "Web Data")
    if not os.path.isfile(wd):
        return []
    tmp = os.path.join(tempfile.gettempdir(), "cbe_webdata_%s.db" % os.getpid())
    try:
        shutil.copy2(wd, tmp)  # Chrome 可能開住，複製一份先讀
        con = sqlite3.connect(tmp)
        rows = con.execute("SELECT short_name, keyword, url FROM keywords").fetchall()
        con.close()
    except Exception:
        return []
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)

    out = []
    for name, keyword, url in rows:
        if not url or not name:
            continue
        if url.startswith("chrome://") or "{google:" in url:
            continue  # Chrome 內部頁同 Google 專用模板搬唔過去
        if "{searchTerms}" not in url:
            continue
        template = url.replace("{searchTerms}", "%s")
        template = template.replace("{inputEncoding}", "UTF-8").replace("{startPage?}", "")
        try:
            host = template.split("//", 1)[1].split("/", 1)[0]
        except Exception:
            continue
        alias = (keyword or "").lstrip("@").strip()
        out.append({
            "name": name,
            "template": template,
            "aliases": [alias] if alias and alias != host else [],
            "host": host,
        })
    return out


def merge_engines(found: list, apply: bool) -> tuple:
    existing = []
    if os.path.isfile(SEARCH_SITES):
        try:
            with open(SEARCH_SITES, encoding="utf-8") as f:
                existing = json.load(f) or []
        except Exception:
            existing = []
    have = {e.get("template") for e in existing}
    seen_host = {e.get("host") for e in existing}
    added = []
    for e in found:
        if e["template"] in have or e["host"] in seen_host:
            continue
        have.add(e["template"])
        seen_host.add(e["host"])
        added.append(e)
    if apply and added:
        bak = SEARCH_SITES + ".bak." + STAMP
        if os.path.isfile(SEARCH_SITES):
            shutil.copy2(SEARCH_SITES, bak)
        tmp = SEARCH_SITES + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(existing + added, f, ensure_ascii=False, indent=2)
        os.replace(tmp, SEARCH_SITES)
    return existing, added


# ══════════════════════════════════════════════════════════════════════════════
# 3. 開住嘅分頁（Chrome SNSS session 檔）
# ══════════════════════════════════════════════════════════════════════════════

def snss_records(path: str):
    """逐條讀 SNSS 記錄。格式：'SNSS' + int32 版本，之後 (uint16 長度 + 內容)。"""
    with open(path, "rb") as f:
        blob = f.read()
    if blob[:4] != b"SNSS":
        return
    pos = 8
    n = len(blob)
    while pos + 2 <= n:
        (size,) = struct.unpack_from("<H", blob, pos)
        pos += 2
        if size == 0 or pos + size > n:
            return
        yield blob[pos], blob[pos + 1:pos + size]
        pos += size


def pickle_string(buf: bytes, off: int):
    """Chrome Pickle 字串：uint32 長度 + bytes，補齊到 4 bytes 對齊。"""
    if off + 4 > len(buf):
        return None, off
    (ln,) = struct.unpack_from("<I", buf, off)
    off += 4
    if ln > 8192 or off + ln > len(buf):
        return None, off
    s = buf[off:off + ln]
    off += ln + ((4 - ln % 4) % 4)
    try:
        return s.decode("utf-8"), off
    except UnicodeDecodeError:
        return None, off


def read_open_tabs(prof: str) -> list:
    """
    由最新嘅 Session_* 抽出分頁網址。SNSS 係 Chrome 內部格式，冇正式規格保證，
    所以呢度係 best-effort：抽到就抽，抽唔到唔會報錯中止。
    """
    sdir = os.path.join(CHROME, prof, "Sessions")
    if not os.path.isdir(sdir):
        return []
    files = [os.path.join(sdir, f) for f in os.listdir(sdir) if f.startswith("Session_")]
    if not files:
        return []
    newest = max(files, key=os.path.getmtime)

    urls, seen = [], set()
    for _cmd, body in snss_records(newest):
        off = 0
        if len(body) >= 4:  # 跳過 pickle payload size
            off = 4
        off += 8  # tab id + navigation index
        s, _ = pickle_string(body, off)
        if s and s.startswith(("http://", "https://")) and s not in seen:
            seen.add(s)
            urls.append(s)
    return urls


# ══════════════════════════════════════════════════════════════════════════════
# 輸出
# ══════════════════════════════════════════════════════════════════════════════

def esc(s) -> str:
    return html.escape(str(s or ""), quote=True)


def html_nodes(nodes: list, depth: int) -> list:
    pad = "    " * depth
    out = ["%s<DL><p>" % pad]
    for n in nodes:
        if n["kind"] == "folder":
            out.append('%s    <DT><H3>%s</H3>' % (pad, esc(n["name"])))
            out += html_nodes(n["children"], depth + 1)
        else:
            out.append('%s    <DT><A HREF="%s">%s</A>' % (pad, esc(n["url"]), esc(n["name"])))
    out.append("%s</DL><p>" % pad)
    return out


def write_bookmarks_html(path: str, sections: list) -> None:
    lines = [
        "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
        "<!-- 由 migrate-chrome-to-search.py 產生 %s -->" % PRETTY,
        '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
        "<TITLE>Bookmarks</TITLE>",
        "<H1>Bookmarks</H1>",
    ]
    lines += html_nodes(sections, 0)
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def md_nodes(nodes: list, depth: int, out: list) -> None:
    pad = "  " * depth
    for n in nodes:
        if n["kind"] == "folder":
            out.append("%s- **%s/**" % (pad, n["name"]))
            md_nodes(n["children"], depth + 1, out)
        else:
            title = str(n["name"] or "").replace("[", "\\[").replace("]", "\\]")
            out.append("%s- [%s](%s)" % (pad, title, n["url"]))


# ══════════════════════════════════════════════════════════════════════════════

def main() -> None:
    ap = argparse.ArgumentParser(add_help=True)
    ap.add_argument("--apply", action="store_true",
                    help="真正將搜尋引擎合併入 Search 嘅 search-sites.json")
    ap.add_argument("--no-tabs", action="store_true", help="唔抽 Chrome 開住嘅分頁")
    args = ap.parse_args()

    if not os.path.isdir(CHROME):
        print("❌ 搵唔到 Chrome 資料夾：%s" % CHROME)
        raise SystemExit(1)

    outdir = os.path.join(OUT_ROOT, "Search-Migration-%s" % STAMP)
    os.makedirs(outdir, exist_ok=True)

    sections, md = [], []
    all_engines, total_bm, total_tabs = [], 0, 0

    md.append("---")
    md.append("created: %s" % datetime.now().isoformat())
    md.append("source: migrate-chrome-to-search.py")
    md.append("tags: [browser, migration, chrome, search-app]")
    md.append("---")
    md.append("")
    md.append("# Chrome → Search 搬家備份 %s" % PRETTY)
    md.append("")

    print("🔍 掃描 Chrome profile…\n")
    for prof in profiles():
        label = profile_label(prof)
        tree, src, src_date, n = read_bookmarks(prof)
        engines = read_engines(prof)
        tabs = [] if args.no_tabs else read_open_tabs(prof)

        if not tree and not engines and not tabs:
            continue

        print("  📁 %s" % label)
        print("     書籤 %4d 個  ← %s（%s）" % (n, src or "無明文來源", src_date or "—"))
        print("     搜尋引擎 %d 個，開住嘅分頁 %d 個" % (len(engines), len(tabs)))

        total_bm += n
        total_tabs += len(tabs)
        all_engines += engines

        kids = list(tree or [])
        if tabs:
            kids.append({
                "kind": "folder",
                "name": "Chrome 開住嘅分頁 %s" % PRETTY,
                "children": [{"kind": "url", "name": u, "url": u} for u in tabs],
            })
        sections.append({"kind": "folder", "name": label, "children": kids})

        md.append("## %s" % label)
        md.append("")
        md.append("> 書籤來源：`%s`（%s），共 %d 個。" % (src or "—", src_date or "—", n))
        md.append("")
        md_nodes(kids, 0, md)
        md.append("")

    if not sections:
        print("\n⚠️  冇搵到任何可讀嘅 Chrome 資料。")
        print("    新版 Chrome 書籤加咗密（EncryptedBookmarks2）；")
        print("    如果 AccountBookmarks / Bookmarks.bak 都唔喺度，就要喺 Chrome 入面")
        print("    用「書籤管理員 ▸ 匯出書籤」手動出一份 .html。")
        raise SystemExit(1)

    # 書籤 .html
    bm_path = os.path.join(outdir, "Chrome Bookmarks for Search.html")
    write_bookmarks_html(bm_path, sections)

    # 搜尋引擎
    existing, added = merge_engines(all_engines, args.apply)
    eng_path = os.path.join(outdir, "search-sites-merged.json")
    with open(eng_path, "w", encoding="utf-8") as f:
        json.dump(existing + added, f, ensure_ascii=False, indent=2)

    md.append("## 搜尋引擎")
    md.append("")
    if added:
        for e in added:
            md.append("- `%s` → `%s`" % (e["name"], e["template"]))
    else:
        md.append("- （冇新增，Search 入面已經有晒）")
    md.append("")

    # Obsidian 備份
    notes = resolve_notes_dir()
    md_name = "[瀏覽器] Chrome → Search 搬家備份 %s.md" % datetime.now().strftime("%Y-%m-%d")
    md_path = os.path.join(outdir, md_name)
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md) + "\n")
    if notes:
        shutil.copy2(md_path, os.path.join(notes, md_name))

    print("\n" + "─" * 64)
    print("✅ 搬家檔案已產生：%s" % outdir)
    print("   • 書籤 .html      %d 個書籤 + %d 個開住嘅分頁" % (total_bm, total_tabs))
    print("   • 搜尋引擎        搵到 %d 個，當中 %d 個 Search 未有" % (len(all_engines), len(added)))
    print("   • Markdown 備份   %s" % (notes if notes else "（搵唔到 local notes 目錄，只留喺上面資料夾）"))
    if args.apply:
        print("\n🛠️  已將 %d 個搜尋引擎寫入 %s（舊檔已備份）" % (len(added), SEARCH_SITES))
        print("    重啟 Search 生效。")
    elif added:
        print("\nℹ️  搜尋引擎未寫入。加 --apply 正式合併。")
    print("\n📥 匯入書籤：開 Search ▸ File ▸ Bring Things Over ▸ 揀")
    print("   %s" % bm_path)
    print("   （Search 嘅匯入係「合併」，唔會覆蓋你現有書籤。）")


if __name__ == "__main__":
    main()
