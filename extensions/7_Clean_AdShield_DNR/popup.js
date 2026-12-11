// 7. Clean AdShield DNR — popup 控制台
// 全部邏輯只喺 popup 開住嗰刻執行；關咗 popup 即刻連頁面一齊釋放 → 0 常駐 RAM。
// 攔截本身由 WebKit 原生 declarativeNetRequest 引擎做，完全唔經 JS。

const api = typeof browser !== "undefined" ? browser : chrome;

const RULESETS = [
  {
    id: "ads",
    name: "廣告投放網域",
    desc: "doubleclick、googlesyndication、criteo、taboola、outbrain 等 70 個廣告交易所／投放網域（只攔第三方）。",
  },
  {
    id: "trackers",
    name: "追蹤與畫面錄影",
    desc: "GA、Amplitude、PostHog、Hotjar、FullStory、LogRocket、Clarity、AppsFlyer 等 71 個遙測網域。刻意唔攔 Sentry／New Relic，免影響你自己開發 debug。",
  },
  {
    id: "youtube",
    name: "YouTube 廣告端點",
    desc: "pagead、api/stats/ads、ptracking、get_midroll_info、log_event 等 12 條廣告與遙測路徑。",
  },
  {
    id: "aggressive",
    name: "進階（預設關）",
    desc: "額外攔 GTM、Facebook pixel、IMA SDK、ad_status.js。威力大但會整爛部分網站登入，而且 YouTube 可能彈「偵測到廣告攔截器」。",
  },
];

const $ = (id) => document.getElementById(id);
const toast = (msg, isErr) => {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast" + (isErr ? " err" : "");
  if (!isErr) setTimeout(() => (t.textContent = ""), 2000);
};

const dnr = api.declarativeNetRequest;

async function getEnabled() {
  if (!dnr || !dnr.getEnabledRulesets) throw new Error("本瀏覽器未提供 declarativeNetRequest API");
  return await dnr.getEnabledRulesets();
}

function render(enabled) {
  const wrap = $("rulesets");
  wrap.innerHTML = "";
  RULESETS.forEach((rs) => {
    const on = enabled.includes(rs.id);
    const row = document.createElement("div");
    row.className = "sw";
    row.innerHTML =
      '<div class="sw-main"><div class="sw-name"></div><div class="sw-desc"></div></div>' +
      '<button class="toggle' + (on ? " on" : "") + '" type="button"></button>';
    row.querySelector(".sw-name").textContent = rs.name;
    row.querySelector(".sw-desc").textContent = rs.desc;
    row.querySelector(".toggle").addEventListener("click", () => toggle(rs.id, !on));
    wrap.appendChild(row);
  });
  $("stEnabled").textContent = enabled.length + " / " + RULESETS.length;
}

async function countRules(enabled) {
  // 由插件自己打包嘅 rules/*.json 直接數，唔需要任何額外權限
  let total = 0;
  for (const id of enabled) {
    try {
      const res = await fetch(api.runtime.getURL("rules/" + id + ".json"));
      const arr = await res.json();
      total += Array.isArray(arr) ? arr.length : 0;
    } catch (_) {
      /* 讀唔到就唔計，唔好因為數字而令整個 popup 壞掉 */
    }
  }
  return total;
}

async function toggle(id, turnOn) {
  document.querySelectorAll(".toggle").forEach((b) => (b.disabled = true));
  try {
    await dnr.updateEnabledRulesets(
      turnOn ? { enableRulesetIds: [id] } : { disableRulesetIds: [id] }
    );
    toast((turnOn ? "✅ 已開啟 " : "⏸️ 已關閉 ") + id);
    await refresh();
  } catch (err) {
    toast("失敗：" + (err && err.message ? err.message : String(err)), true);
    document.querySelectorAll(".toggle").forEach((b) => (b.disabled = false));
  }
}

async function refresh() {
  try {
    const enabled = await getEnabled();
    render(enabled);
    $("stRules").textContent = (await countRules(enabled)) + " 條";
  } catch (err) {
    $("rulesets").innerHTML =
      '<div class="sw-desc err">⚠️ ' +
      (err && err.message ? err.message : String(err)) +
      "</div>";
    $("stEnabled").textContent = "不可用";
    $("stRules").textContent = "—";
  }
}

refresh();
