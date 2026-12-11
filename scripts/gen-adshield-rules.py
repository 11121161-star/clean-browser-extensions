#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen-adshield-rules.py — 生成 7_Clean_AdShield_DNR 嘅靜態 declarativeNetRequest 規則。

設計要點：
  • 用 `requestDomains`（一條規則 = 一籃網域，含所有子網域），所以 4 個 ruleset
    加埋只係幾十條規則 → WebKit 載入時間同記憶體開銷接近 0，而且完全無 JS。
  • 一律唔攔 `main_frame`：你照樣可以直接開嗰啲網站，只係唔准佢哋以第三方
    身份塞落其他網頁。
  • 清單係自己整理嘅網域事實，冇抄任何 filter list 作品。

跑法：python3 scripts/gen-adshield-rules.py
"""
from __future__ import annotations

import json
import os

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                       "extensions", "7_Clean_AdShield_DNR", "rules")

# 唔攔 main_frame：直接瀏覽該網站唔受影響
SUB = ["sub_frame", "script", "xmlhttprequest", "image", "font", "media",
       "stylesheet", "object", "ping", "csp_report", "other"]

# ── 1. 廣告投放網域 ────────────────────────────────────────────────────────────
AD_DOMAINS = [
    "doubleclick.net", "googlesyndication.com", "googleadservices.com",
    "adnxs.com", "adnxs-simple.com", "adsrvr.org", "pubmatic.com",
    "rubiconproject.com", "openx.net", "casalemedia.com", "criteo.com",
    "criteo.net", "taboola.com", "outbrain.com", "smartadserver.com",
    "33across.com", "sharethrough.com", "teads.tv", "bidswitch.net",
    "districtm.io", "lijit.com", "gumgum.com", "sovrn.com", "media.net",
    "zedo.com", "revcontent.com", "mgid.com", "propellerads.com",
    "popads.net", "adcash.com", "exoclick.com", "trafficjunky.com",
    "adform.net", "improvedigital.com", "triplelift.com", "yieldmo.com",
    "indexww.com", "contextweb.com", "bidr.io", "stickyadstv.com",
    "spotxchange.com", "springserve.com", "unrulymedia.com", "adroll.com",
    "adsafeprotected.com", "moatads.com", "doubleverify.com",
    "amazon-adsystem.com", "advertising.com", "yieldlab.net",
    "adscale.de", "ad-delivery.net", "adkernel.com", "adtelligent.com",
    "onetag-sys.com", "pbstck.com", "confiant-integrations.net",
    "servenobid.com", "smaato.net", "mopub.com", "inmobi.com",
    "vungle.com", "applovin.com", "unityads.unity3d.com", "chartboost.com",
    "ironsrc.com", "supersonicads.com", "tapjoy.com", "startapp.com",
]

# ── 2. 追蹤 / 遙測 / 畫面錄影網域 ─────────────────────────────────────────────
# 刻意唔包 sentry.io 同 newrelic.com：嗰啲係開發者錯誤追蹤，攔咗反而害到自己
TRACK_DOMAINS = [
    "google-analytics.com", "analytics.google.com", "ssl.google-analytics.com",
    "amplitude.com", "api.amplitude.com", "api2.amplitude.com",
    "posthog.com", "i.posthog.com", "hotjar.com", "hotjar.io",
    "segment.com", "segment.io", "cdn.segment.com", "mixpanel.com",
    "fullstory.com", "logrocket.com", "logrocket.io", "lr-ingest.io",
    "smartlook.com", "clarity.ms", "mouseflow.com", "inspectlet.com",
    "crazyegg.com", "quantserve.com", "quantcount.com",
    "scorecardresearch.com", "chartbeat.com", "chartbeat.net",
    "branch.io", "appsflyer.com", "adjust.com", "adjust.io",
    "kochava.com", "singular.net", "app.link",
    "mc.yandex.ru", "metrika.yandex.ru", "hm.baidu.com", "cnzz.com",
    "umeng.com", "umengcloud.com", "talkingdata.com",
    "krxd.net", "exelator.com", "adsymptotic.com", "demdex.net",
    "everesttech.net", "omtrdc.net", "rlcdn.com", "tapad.com",
    "bluekai.com", "mathtag.com", "agkn.com", "eyeota.net",
    "crwdcntrl.net", "sitescout.com", "simpli.fi", "ipredictive.com",
    "bugsnag-notify.com", "heapanalytics.com", "statcounter.com",
    "matomo.cloud", "plausible.io", "mparticle.com", "tealiumiq.com",
    "optimizely.com", "vwo.com", "visualwebsiteoptimizer.com",
    "braze.com", "iterable.com", "customer.io", "intercomcdn.com",
]

# ── 3. YouTube 廣告與遙測端點 ─────────────────────────────────────────────────
# 老實講：YouTube 而家好多 mid-roll 係伺服器端縫落影片串流（同正片同一條
# googlevideo URL），純靜態 DNR 無法分辨，所以呢個 ruleset 清掉嘅係橫幅／
# 疊加廣告、廣告請求同遙測。要跳過縫入式廣告仍然要靠 1 號 SwissKnife 或
# Enhancer for YouTube 嘅跳過功能。
YT_FILTERS = [
    "||youtube.com/api/stats/ads",
    "||youtube.com/pagead/",
    "||youtube.com/ptracking",
    "||youtube.com/get_midroll_info",
    "||youtube.com/youtubei/v1/log_event",
    "||s.youtube.com/api/stats/",
    "||youtube.com/api/stats/qoe",
    "||youtube.com/generate_204",
    "||googleads.g.doubleclick.net/pagead/",
    "||googleadservices.com/pagead/",
    "||youtube.com/youtubei/v1/att/",
    "||youtube.com/csi_204",
]

# ── 4. 進階（預設關閉）：威力大但容易搞爛網站 ────────────────────────────────
AGGRESSIVE_DOMAINS = [
    "googletagmanager.com",     # 好多網站用佢載合法功能，攔咗會壞
    "googletagservices.com",
    "connect.facebook.net",     # 社交登入會壞
    "facebook.com",             # 只攔第三方 pixel（下面排除 main_frame）
]
AGGRESSIVE_FILTERS = [
    # 攔咗佢 YouTube 會彈「偵測到廣告攔截器」，所以放喺進階
    "||static.doubleclick.net/instream/ad_status.js",
    "||imasdk.googleapis.com/js/sdkloader/ima3.js",
]


def dom_rule(rid: int, domains: list, types: list = None) -> dict:
    # domainType: thirdParty —— 只攔「第三方身份塞落其他網頁」嘅請求。
    # 冇咗佢，像 facebook.com 噉嘅網域會連自己網站嘅圖片同腳本都一齊攔，整爛個站。
    return {
        "id": rid,
        "priority": 1,
        "action": {"type": "block"},
        "condition": {
            "requestDomains": domains,
            "domainType": "thirdParty",
            "resourceTypes": types or SUB,
        },
    }


def url_rule(rid: int, url_filter: str, types: list = None) -> dict:
    return {
        "id": rid,
        "priority": 1,
        "action": {"type": "block"},
        "condition": {"urlFilter": url_filter, "resourceTypes": types or SUB},
    }


def chunk(seq: list, n: int) -> list:
    return [seq[i:i + n] for i in range(0, len(seq), n)]


def build() -> dict:
    out = {}

    # 每條規則最多包 25 個網域，方便日後逐條停用／除錯
    rules = [dom_rule(i + 1, part) for i, part in enumerate(chunk(AD_DOMAINS, 25))]
    out["ads"] = rules

    rules = [dom_rule(i + 1, part) for i, part in enumerate(chunk(TRACK_DOMAINS, 25))]
    out["trackers"] = rules

    out["youtube"] = [url_rule(i + 1, f) for i, f in enumerate(YT_FILTERS)]

    rules = [dom_rule(i + 1, part) for i, part in enumerate(chunk(AGGRESSIVE_DOMAINS, 25))]
    base = len(rules)
    rules += [url_rule(base + i + 1, f) for i, f in enumerate(AGGRESSIVE_FILTERS)]
    out["aggressive"] = rules

    return out


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    built = build()
    total_rules = 0
    total_domains = len(AD_DOMAINS) + len(TRACK_DOMAINS) + len(AGGRESSIVE_DOMAINS)
    for name, rules in built.items():
        path = os.path.join(OUT_DIR, "%s.json" % name)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(rules, f, ensure_ascii=False, indent=2)
        total_rules += len(rules)
        print("  ✓ rules/%-14s %2d 條規則  %6d bytes" % (name + ".json", len(rules), os.path.getsize(path)))
    print("📊 合計 %d 條靜態規則，覆蓋 %d 個網域 + %d 條 URL 規則，0 行 JS。"
          % (total_rules, total_domains, len(YT_FILTERS) + len(AGGRESSIVE_FILTERS)))


if __name__ == "__main__":
    main()
