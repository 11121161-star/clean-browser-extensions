let tab = null;
const volSlider = document.getElementById("volSlider");
const volText = document.getElementById("volText");
const volBtns = document.querySelectorAll(".preset-vol");
const eqBtns = document.querySelectorAll(".preset-eq");
const spdBtns = document.querySelectorAll(".btn-spd");
const ytBox = document.getElementById("ytBox");
const toastEl = document.getElementById("toast");

function toast(msg) {
  toastEl.textContent = msg;
  setTimeout(() => { if (toastEl.textContent === msg) toastEl.textContent = ""; }, 2600);
}

function renderVol(v) {
  const n = Math.max(0, Math.min(800, Math.round(Number(v) || 0)));
  volSlider.value = n;
  volText.textContent = `${n}%`;
  volText.classList.toggle("boosted", n > 100);
  volBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.vol) === n));
}

// 喺當前分頁（可選：所有 iframe）按需執行，執行完即釋放
async function execAll(func, args = [], world = "ISOLATED", allFrames = true) {
  if (!tab) return [];
  const res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames }, func, args, world });
  return (res || []).map((r) => r.result).filter((r) => r !== null && r !== undefined);
}
async function exec(func, args = [], world = "ISOLATED") {
  const r = await execAll(func, args, world, false);
  return r[0];
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    ta.remove();
    return ok;
  }
}

// 純 DOM Web Audio（Search 瀏覽器 WebKit / Chrome 都得，唔使 tabCapture）
async function applyAudio(vol, eq) {
  if (vol !== null) renderVol(vol);
  if (eq !== null) eqBtns.forEach((b) => b.classList.toggle("active", b.dataset.eq === eq));
  try {
    const results = await execAll((targetVol, targetEq) => {
      const PRESETS = {
        default: { type: "allpass", freq: 1000, q: 1, gain: 0 },
        voice: { type: "peaking", freq: 1500, q: 1, gain: 12 },
        bass: { type: "lowshelf", freq: 350, q: 1, gain: 6 }
      };
      const mediaList = Array.from(document.querySelectorAll("video, audio"));
      if (!mediaList.length) return null;
      const st = (window.__skAudio = window.__skAudio || { vol: 100, eq: "default", ctx: null, nodes: new WeakMap() });
      if (targetVol !== null) st.vol = targetVol;
      if (targetEq !== null) st.eq = targetEq;
      const p = PRESETS[st.eq] || PRESETS.default;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!st.ctx) st.ctx = new AudioCtx(); // 全頁共用 1 個 AudioContext（瀏覽器有數量上限）
      if (st.ctx.state === "suspended") st.ctx.resume().catch(() => {});

      let hooked = 0;
      let skipped = 0;
      for (const m of mediaList) {
        let entry = st.nodes.get(m);
        if (!entry) {
          // 跨域而又冇 CORS 嘅媒體，接入 Web Audio 會變靜音 → 唔接，只用原生音量
          let blocked = false;
          try {
            const u = new URL(m.currentSrc || m.src || location.href, location.href);
            blocked = u.protocol !== "blob:" && u.protocol !== "data:" && u.origin !== location.origin && !m.crossOrigin;
          } catch (_) { blocked = false; }
          if (blocked) { m.volume = Math.max(0, Math.min(1, st.vol / 100)); skipped++; continue; }
          try {
            const src = st.ctx.createMediaElementSource(m);
            const gain = st.ctx.createGain();
            const filter = st.ctx.createBiquadFilter();
            const limiter = st.ctx.createDynamicsCompressor(); // 高增益時防爆音削波
            limiter.threshold.value = -6;
            limiter.knee.value = 6;
            limiter.attack.value = 0.003;
            limiter.release.value = 0.12;
            src.connect(gain);
            gain.connect(filter);
            filter.connect(limiter);
            limiter.connect(st.ctx.destination);
            entry = { gain, filter, limiter };
            st.nodes.set(m, entry);
          } catch (_) { skipped++; continue; } // 網站已自行接管此媒體
        }
        entry.gain.gain.value = st.vol / 100;
        entry.filter.type = p.type;
        entry.filter.frequency.value = p.freq;
        entry.filter.Q.value = p.q;
        entry.filter.gain.value = p.gain;
        entry.limiter.ratio.value = st.vol > 100 ? 20 : 1; // ≤100% 時唔壓縮
        hooked++;
      }
      return { hooked, skipped, vol: st.vol, eq: st.eq };
    }, [vol, eq]);
    if (!results.length) return toast("此頁面未搵到影片或音訊");
    const hooked = results.reduce((a, r) => a + r.hooked, 0);
    const skipped = results.reduce((a, r) => a + r.skipped, 0);
    const cur = results[0];
    if (!hooked && skipped) return toast("此媒體來自跨域來源，瀏覽器限制無法放大（已套用原生音量）");
    toast(`音量 ${cur.vol}% | EQ: ${cur.eq} (${hooked} 個媒體${skipped ? `，${skipped} 個受限` : ""})`);
  } catch (_) {
    toast("此頁面受瀏覽器限制，請喺一般網頁使用");
  }
}

document.getElementById("btnPip").addEventListener("click", async () => {
  try {
    const results = await execAll(async () => {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return "已退出子母畫面";
      }
      const videos = Array.from(document.querySelectorAll("video")).filter((v) => v.readyState >= 1);
      const v = videos.find((x) => !x.paused) || videos.sort((a, b) => b.videoWidth * b.videoHeight - a.videoWidth * a.videoHeight)[0];
      if (!v) return null;
      v.removeAttribute("disablePictureInPicture");
      v.disablePictureInPicture = false;
      await v.requestPictureInPicture();
      return "已開啟子母畫面 (PIP)";
    });
    toast(results[0] || "未搵到影片");
  } catch (_) { toast("無法在此頁切換 PIP（瀏覽器限制或需要先播放）"); }
});

spdBtns.forEach((btn) => {
  btn.addEventListener("click", async () => {
    const rate = Number(btn.dataset.spd);
    try {
      const results = await execAll((r) => {
        const list = document.querySelectorAll("video, audio");
        list.forEach((m) => { m.playbackRate = r; });
        return list.length;
      }, [rate]);
      const n = results.reduce((a, b) => a + b, 0);
      if (n) spdBtns.forEach((b) => b.classList.toggle("active", b === btn));
      toast(n ? `已設為 ${rate}x 倍速` : "未搵到影片");
    } catch (_) { toast("無法設定倍速"); }
  });
});

// YouTube 係 SPA：換片後 window.ytInitialPlayerResponse 會過期，要用 movie_player 攞最新資料
// （注入函數要自包含，而且 YouTube 有 Trusted Types，唔可以用 new Function，所以每個函數內聯一份）

async function fetchYtTime() {
  try {
    const res = await exec(() => {
      const p0 = document.getElementById("movie_player");
      const pr = (p0 && typeof p0.getPlayerResponse === "function" && p0.getPlayerResponse()) || window.ytInitialPlayerResponse || null;
      const mf = pr && pr.microformat && pr.microformat.playerMicroformatRenderer;
      const raw = mf && (mf.uploadDate || mf.publishDate);
      if (!raw) return null;
      const d = new Date(raw);
      if (isNaN(d)) return null;
      return d.toLocaleString("zh-HK", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    }, [], "MAIN");
    if (res) {
      ytBox.style.display = "block";
      ytBox.textContent = `⏱️ 精確發佈時間：${res}`;
      toast("已讀取本地 YouTube 發佈秒數");
    } else {
      toast("請先打開 YouTube 影片頁");
    }
  } catch (_) { toast("無法讀取 YouTube 資料"); }
}

document.getElementById("btnYtTime").addEventListener("click", fetchYtTime);

document.getElementById("btnYtSub").addEventListener("click", async () => {
  try {
    const out = await exec(async () => {
      const p0 = document.getElementById("movie_player");
      const pr = (p0 && typeof p0.getPlayerResponse === "function" && p0.getPlayerResponse()) || window.ytInitialPlayerResponse || null;
      const tracks = pr && pr.captions && pr.captions.playerCaptionsTracklistRenderer && pr.captions.playerCaptionsTracklistRenderer.captionTracks;
      if (!tracks || !tracks.length) return { none: true };
      const track = tracks.find((t) => /^(zh|yue)/i.test(t.languageCode)) || tracks.find((t) => /^en/i.test(t.languageCode)) || tracks[0];
      const u = new URL(track.baseUrl, location.href);
      u.searchParams.set("fmt", "json3");
      const r = await fetch(u.toString(), { credentials: "include" });
      const body = await r.text();
      if (!body) return { blocked: true };
      let j;
      try { j = JSON.parse(body); } catch (_) { return { blocked: true }; }
      const lines = (j.events || [])
        .map((e) => (e.segs || []).map((s) => s.utf8).join("").replace(/\n/g, " ").trim())
        .filter(Boolean);
      return { text: lines.join("\n"), lang: track.languageCode };
    }, [], "MAIN");
    if (!out) return toast("請先打開 YouTube 影片頁");
    if (out.none) return toast("此 YouTube 影片未提供字幕軌");
    if (out.blocked || !out.text) return toast("YouTube 暫時限制直取字幕，請用影片下方「顯示轉錄稿」");
    const ok = await copyText(out.text);
    toast(ok ? `✅ 已複製字幕 (${out.lang}・${out.text.length} 字)！` : "複製失敗，請再撳一次");
  } catch (_) { toast("抓取字幕失敗"); }
});

volSlider.addEventListener("input", (e) => applyAudio(Number(e.target.value), null));
volBtns.forEach((b) => b.addEventListener("click", () => applyAudio(Number(b.dataset.vol), null)));
eqBtns.forEach((b) => b.addEventListener("click", () => applyAudio(null, b.dataset.eq)));

window.addEventListener("keydown", (e) => {
  if (e.target === volSlider && e.key.startsWith("Arrow")) return; // slider 自己處理方向鍵，避免雙重步進
  if (e.key >= "0" && e.key <= "8") { e.preventDefault(); applyAudio(Number(e.key) * 100, null); }
  else if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); applyAudio(Number(volSlider.value) + 10, null); }
  else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); applyAudio(Number(volSlider.value) - 10, null); }
});

document.addEventListener("DOMContentLoaded", async () => {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
  if (!tab) return;
  try {
    const st = await exec(() => (window.__skAudio ? { vol: window.__skAudio.vol, eq: window.__skAudio.eq } : null));
    if (st) {
      renderVol(st.vol);
      eqBtns.forEach((b) => b.classList.toggle("active", b.dataset.eq === st.eq));
    }
  } catch (_) { /* 系統頁面 */ }
  if (tab.url && /youtube\.com\/watch/.test(tab.url)) fetchYtTime();
});
