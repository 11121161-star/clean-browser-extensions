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

async function exec(func, args = [], world = "ISOLATED") {
  if (!tab) return null;
  const res = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args, world });
  return res?.[0]?.result;
}

// Pure DOM Web Audio API (works in Search.app WebKit & Chrome without tabCapture!)
async function applyAudio(vol, eq) {
  if (vol !== null) renderVol(vol);
  if (eq !== null) eqBtns.forEach((b) => b.classList.toggle("active", b.dataset.eq === eq));
  try {
    const msg = await exec((targetVol, targetEq) => {
      const PRESETS = {
        default: { type: "highpass", freq: 0, q: 1, gain: 0 },
        voice: { type: "peaking", freq: 1500, q: 1, gain: 12 },
        bass: { type: "lowshelf", freq: 350, q: 1, gain: 6 }
      };
      const mediaList = Array.from(document.querySelectorAll("video, audio"));
      if (!mediaList.length) return "此頁面未搵到影片或音訊";
      window.__skAudio = window.__skAudio || { vol: 100, eq: "default", nodes: new WeakMap() };
      if (targetVol !== null) window.__skAudio.vol = targetVol;
      if (targetEq !== null) window.__skAudio.eq = targetEq;
      const st = window.__skAudio;
      const p = PRESETS[st.eq] || PRESETS.default;

      let hooked = 0;
      for (const m of mediaList) {
        let entry = st.nodes.get(m);
        if (!entry) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          const ctx = new AudioCtx();
          const src = ctx.createMediaElementSource(m);
          const gain = ctx.createGain();
          const filter = ctx.createBiquadFilter();
          src.connect(gain);
          gain.connect(filter);
          filter.connect(ctx.destination);
          entry = { ctx, gain, filter };
          st.nodes.set(m, entry);
        }
        if (entry.ctx.state === "suspended") entry.ctx.resume();
        entry.gain.gain.value = st.vol / 100;
        entry.filter.type = p.type;
        entry.filter.frequency.value = p.freq;
        entry.filter.Q.value = p.q;
        entry.filter.gain.value = p.gain;
        hooked++;
      }
      return `音量 ${st.vol}% | EQ: ${st.eq} (${hooked} 個媒體)`;
    }, [vol, eq]);
    if (msg) toast(msg);
  } catch (_) {
    toast("此頁面受瀏覽器限制，請喺一般網頁使用");
  }
}

document.getElementById("btnPip").addEventListener("click", async () => {
  try {
    const msg = await exec(async () => {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return "已退出子母畫面";
      }
      const videos = Array.from(document.querySelectorAll("video"));
      const v = videos.find((x) => !x.paused && x.readyState >= 2) || videos[0];
      if (!v) return "未搵到影片";
      v.removeAttribute("disablePictureInPicture");
      await v.requestPictureInPicture();
      return "已開啟子母畫面 (PIP)";
    });
    if (msg) toast(msg);
  } catch (_) { toast("無法在此頁切換 PIP"); }
});

spdBtns.forEach((btn) => {
  btn.addEventListener("click", async () => {
    const rate = Number(btn.dataset.spd);
    try {
      const msg = await exec((r) => {
        const list = document.querySelectorAll("video, audio");
        list.forEach((m) => { m.playbackRate = r; });
        return list.length ? `已設為 ${r}x 倍速` : "未搵到影片";
      }, [rate]);
      spdBtns.forEach((b) => b.classList.toggle("active", b === btn));
      if (msg) toast(msg);
    } catch (_) { toast("無法設定倍速"); }
  });
});

async function fetchYtTime() {
  try {
    const res = await exec(() => {
      const mf = window.ytInitialPlayerResponse?.microformat?.playerMicroformatRenderer;
      const raw = mf?.uploadDate || mf?.publishDate;
      if (!raw) return null;
      return new Date(raw).toLocaleString("zh-HK", {
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
      });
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
    const text = await exec(async () => {
      const tracks = window.ytInitialPlayerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (!tracks || !tracks.length) return null;
      const track = tracks.find((t) => /zh|yue|en/i.test(t.languageCode)) || tracks[0];
      const r = await fetch(track.baseUrl + "&fmt=json3");
      const j = await r.json();
      const lines = (j.events || [])
        .map((e) => (e.segs || []).map((s) => s.utf8).join("").trim())
        .filter((s) => s && s !== "\n");
      return lines.join("\n");
    }, [], "MAIN");
    if (text) {
      await navigator.clipboard.writeText(text);
      toast(`✅ 已複製字幕 (${text.length} 字) 到剪貼簿！`);
    } else {
      toast("此 YouTube 影片未提供字幕軌");
    }
  } catch (_) { toast("抓取字幕失敗"); }
});

volSlider.addEventListener("input", (e) => applyAudio(Number(e.target.value), null));
volBtns.forEach((b) => b.addEventListener("click", () => applyAudio(Number(b.dataset.vol), null)));
eqBtns.forEach((b) => b.addEventListener("click", () => applyAudio(null, b.dataset.eq)));

window.addEventListener("keydown", (e) => {
  if (e.key >= "0" && e.key <= "8") { e.preventDefault(); applyAudio(Number(e.key) * 100, null); }
  else if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); applyAudio(Number(volSlider.value) + 10, null); }
  else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); applyAudio(Number(volSlider.value) - 10, null); }
});

document.addEventListener("DOMContentLoaded", async () => {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
  if (!tab) return;
  try {
    const st = await exec(() => window.__skAudio ? { vol: window.__skAudio.vol, eq: window.__skAudio.eq } : null);
    if (st) {
      renderVol(st.vol);
      eqBtns.forEach((b) => b.classList.toggle("active", b.dataset.eq === st.eq));
    }
  } catch (_) {}
  if (tab.url && tab.url.includes("youtube.com/watch")) fetchYtTime();
});
