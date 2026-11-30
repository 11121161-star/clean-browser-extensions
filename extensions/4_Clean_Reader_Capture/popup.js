let tab = null;
const transOut = document.getElementById("transOut");
const extraOut = document.getElementById("extraOut");
const langSel = document.getElementById("langSel");
const toastEl = document.getElementById("toast");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_TOTAL_CSS = 40000;
const MAX_TILE_PX = 12000;
const MIN_GAP_MS = 620; // captureVisibleTab 每秒最多 2 次
let lastCaptureAt = 0;

function toast(msg) {
  toastEl.textContent = msg;
  setTimeout(() => { if (toastEl.textContent === msg) toastEl.textContent = ""; }, 2800);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("圖片解碼失敗"));
    img.src = src;
  });
}

const exec = (func, args = [], allFrames = false) =>
  chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames }, func, args });

async function captureThrottled() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = lastCaptureAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      const url = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      lastCaptureAt = Date.now();
      return url;
    } catch (e) {
      lastCaptureAt = Date.now();
      if (!/QUOTA|PER_SECOND|rate|too many/i.test(String((e && e.message) || e))) throw e;
      await sleep(800 * (attempt + 1));
    }
  }
  throw new Error("截圖頻率受限");
}

// 只允許 http(s) 連結，並用 DOM API 建立（唔用 innerHTML，避免頁面內容注入）
function addLink(container, label, href) {
  if (!/^https?:\/\//i.test(href)) return;
  const a = document.createElement("a");
  a.className = "media-link";
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.textContent = `${label}${href}`;
  container.appendChild(a);
}

// 1. 可見畫面截圖
document.getElementById("btnSnapVis").addEventListener("click", async () => {
  try {
    const dataUrl = await captureThrottled();
    downloadBlob(await (await fetch(dataUrl)).blob(), `screenshot_${Date.now()}.png`);
    toast("🖼️ 已下載當前畫面截圖！");
  } catch (_) { toast("無法截取此頁面"); }
});

// 2. 全頁滾動長截圖（純本地 Canvas 拼接；超長頁面自動分段，避開 Canvas 尺寸上限）
document.getElementById("btnSnapFull").addEventListener("click", async () => {
  if (!tab) return;
  let prepared = false;
  let origY = 0;
  const restore = async () => {
    try {
      await exec((oy) => {
        const g = window.__rcap;
        if (!g) return;
        for (const [el, v, p] of g.hidden) {
          if (v) el.style.setProperty("visibility", v, p); else el.style.removeProperty("visibility");
        }
        const root = document.documentElement;
        if (g.sb[0]) root.style.setProperty("scroll-behavior", g.sb[0], g.sb[1]); else root.style.removeProperty("scroll-behavior");
        window.scrollTo(0, oy);
        delete window.__rcap;
      }, [origY]);
    } catch (_) { /* 頁面已關閉 */ }
  };
  try {
    toast("📜 正在滾動拼圖中，請勿郁動頁面...");
    const [{ result: m }] = await exec(() => {
      const root = document.documentElement;
      window.__rcap = {
        hidden: [],
        didHide: false,
        sb: [root.style.getPropertyValue("scroll-behavior"), root.style.getPropertyPriority("scroll-behavior")]
      };
      root.style.setProperty("scroll-behavior", "auto", "important");
      return {
        totalH: root.scrollHeight,
        viewH: window.innerHeight,
        viewW: window.innerWidth,
        origY: window.scrollY
      };
    });
    prepared = true;
    origY = m.origY;
    let totalH = Math.min(m.totalH, MAX_TOTAL_CSS);
    const step = Math.max(150, m.viewH - 24);

    const slices = [];
    let y = 0;
    let prev = -1;
    while (slices.length < 120) {
      const [{ result: pos }] = await exec(async (p, hide) => {
        const g = window.__rcap;
        if (hide && !g.didHide) {
          g.didHide = true;
          for (const el of document.querySelectorAll("*")) {
            const st = getComputedStyle(el);
            if (st.position === "fixed" || st.position === "sticky") {
              g.hidden.push([el, el.style.getPropertyValue("visibility"), el.style.getPropertyPriority("visibility")]);
              el.style.setProperty("visibility", "hidden", "important");
            }
          }
        }
        window.scrollTo(0, p);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const t0 = Date.now();
        const pending = () => Array.from(document.images).some((im) => {
          if (im.complete) return false;
          const b = im.getBoundingClientRect();
          return b.width > 1 && b.bottom > 0 && b.top < window.innerHeight;
        });
        while (pending() && Date.now() - t0 < 1200) await new Promise((r) => setTimeout(r, 80));
        return { y: window.scrollY, total: document.documentElement.scrollHeight };
      }, [y, slices.length > 0]);
      await sleep(120);
      totalH = Math.min(Math.max(totalH, Math.min(pos.total, MAX_TOTAL_CSS)), MAX_TOTAL_CSS);
      slices.push({ top: pos.y, dataUrl: await captureThrottled() });
      toast(`📜 擷取中... 第 ${slices.length} 幀`);
      if (pos.y + m.viewH >= totalH - 2 || pos.y <= prev) break;
      prev = pos.y;
      y = pos.y + step;
    }
    await restore();
    prepared = false;

    const first = await loadImage(slices[0].dataUrl);
    const scale = first.width / m.viewW;
    const finalH = Math.min(Math.max(totalH, slices[slices.length - 1].top + m.viewH), MAX_TOTAL_CSS);
    const tileCss = Math.max(400, Math.floor(MAX_TILE_PX / scale));
    const nTiles = Math.max(1, Math.ceil(finalH / tileCss));
    const stamp = Date.now();

    for (let t = 0; t < nTiles; t++) {
      const tileTop = t * tileCss;
      const tileBottom = Math.min(finalH, tileTop + tileCss);
      const canvas = document.createElement("canvas");
      canvas.width = first.width;
      canvas.height = Math.max(1, Math.round((tileBottom - tileTop) * scale));
      const ctx = canvas.getContext("2d");
      for (const s of slices) {
        const a = Math.max(s.top, tileTop);
        const b = Math.min(s.top + m.viewH, tileBottom);
        if (b <= a) continue;
        const img = await loadImage(s.dataUrl);
        const srcY = Math.round((a - s.top) * scale);
        const srcH = Math.min(Math.round((b - a) * scale), img.height - srcY);
        if (srcH > 0) ctx.drawImage(img, 0, srcY, img.width, srcH, 0, Math.round((a - tileTop) * scale), img.width, srcH);
      }
      const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error("Canvas 輸出失敗");
      downloadBlob(blob, nTiles === 1 ? `fullpage_${stamp}.png` : `fullpage_${stamp}_part${t + 1}of${nTiles}.png`);
      if (t < nTiles - 1) await sleep(350);
    }
    toast(nTiles === 1 ? `✅ 完成全頁長截圖（拼接 ${slices.length} 張）！` : `✅ 頁面好長，已分 ${nTiles} 張 PNG 下載！`);
  } catch (e) {
    toast(`全頁截圖失敗：${(e && e.message) || "此頁可能受系統保護"}`);
  } finally {
    if (prepared) await restore();
  }
});

// 3. 輕量劃詞翻譯（涵蓋 iframe 內選取）
document.getElementById("btnTrans").addEventListener("click", async () => {
  if (!tab) return;
  try {
    const res = await exec(() => (window.getSelection() ? window.getSelection().toString().trim() : ""), [], true);
    const sel = (res || []).map((r) => r.result).find((s) => s) || "";
    if (!sel) {
      toast("請先喺網頁 Highlight 選取要翻譯嘅文字");
      return;
    }
    toast("🌐 翻譯中...");
    const tl = langSel.value;
    const resp = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(sel.slice(0, 2000))}`);
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    const data = await resp.json();
    const translated = (Array.isArray(data[0]) ? data[0] : []).map((x) => (x && x[0]) || "").join("");
    transOut.style.display = "block";
    transOut.textContent = translated || "（無翻譯結果）";
    toast(sel.length > 2000 ? "✅ 翻譯完成（只翻譯咗頭 2000 字）" : "✅ 翻譯完成！");
  } catch (_) { toast("翻譯連線失敗"); }
});

// 4. Unpaywall 合法免費 PDF
document.getElementById("btnUnpaywall").addEventListener("click", async () => {
  if (!tab) return;
  try {
    const [{ result: doi }] = await exec(() => {
      const meta = document.querySelector('meta[name="citation_doi"], meta[name="dc.identifier"], meta[name="DC.identifier"], meta[name="DOI"], meta[name="prism.doi"]');
      const clean = (s) => String(s).replace(/^(doi:|https?:\/\/(dx\.)?doi\.org\/)/i, "").trim().replace(/[.,;)\]]+$/, "");
      if (meta && meta.content && /10\.\d{4,9}\//.test(meta.content)) return clean(meta.content.match(/10\.\d{4,9}\/\S+/)[0]);
      const link = document.querySelector('a[href*="doi.org/10."]');
      if (link) return clean(link.href.replace(/^.*doi\.org\//i, ""));
      const m = (document.body ? document.body.innerText : "").match(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+\b/i);
      return m ? clean(m[0]) : null;
    });
    if (!doi) {
      toast("此頁面未偵測到學術論文 DOI 編號");
      return;
    }
    toast(`🔍 搜尋 DOI: ${doi}...`);
    const r = await fetch(`https://api.oadoi.org/v2/${encodeURIComponent(doi)}?email=unpaywall@impactstory.org`);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    const pdfUrl = (j && j.best_oa_location && (j.best_oa_location.url_for_pdf || j.best_oa_location.url)) || "";
    extraOut.style.display = "block";
    extraOut.textContent = "";
    if (/^https?:\/\//i.test(pdfUrl)) {
      addLink(extraOut, "📄 開啟免費 OA 論文：", pdfUrl);
      toast("🎉 搵到免費合法 PDF！");
    } else {
      extraOut.textContent = `DOI: ${doi} — Unpaywall 暫時未收錄免費公開版本。`;
      toast("未有免費公開版");
    }
  } catch (_) { toast("查詢 Unpaywall 失敗"); }
});

// 5. 頁面影片 / 音訊連結偵測（涵蓋 iframe，零 webRequest）
document.getElementById("btnVideo").addEventListener("click", async () => {
  if (!tab) return;
  try {
    const res = await exec(() => {
      const set = new Set();
      document.querySelectorAll("video, audio, source").forEach((el) => {
        const s = el.currentSrc || el.src;
        if (s && /^https?:/i.test(s)) set.add(s);
      });
      document.querySelectorAll('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:audio"]').forEach((m) => {
        if (m.content && /^https?:/i.test(m.content)) set.add(m.content);
      });
      return Array.from(set);
    }, [], true);
    const urls = Array.from(new Set((res || []).flatMap((r) => r.result || [])));
    extraOut.style.display = "block";
    extraOut.textContent = "";
    if (!urls.length) {
      extraOut.textContent = "未搵到直連影片連結（若為串流 blob 影片，建議用 JDownloader）。";
      toast("未搵到直連影片");
      return;
    }
    urls.forEach((u, i) => addLink(extraOut, `🎬 媒體 ${i + 1}: `, u));
    toast(`🎬 搵到 ${urls.length} 條媒體連結！`);
  } catch (_) { toast("偵測失敗"); }
});

document.addEventListener("DOMContentLoaded", async () => {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
});
