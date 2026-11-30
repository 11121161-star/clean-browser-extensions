let tab = null;
const transOut = document.getElementById("transOut");
const extraOut = document.getElementById("extraOut");
const langSel = document.getElementById("langSel");
const toastEl = document.getElementById("toast");

function toast(msg) {
  toastEl.textContent = msg;
  setTimeout(() => { if (toastEl.textContent === msg) toastEl.textContent = ""; }, 2800);
}

function downloadDataUrl(dataUrl, filename) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// 1. Visible Screenshot
document.getElementById("btnSnapVis").addEventListener("click", async () => {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    downloadDataUrl(dataUrl, `screenshot_${Date.now()}.png`);
    toast("🖼️ 已下載當前畫面截圖！");
  } catch (_) { toast("無法截取此頁面"); }
});

// 2. Full-Page Scrolling Screenshot (Pure local canvas stitching)
document.getElementById("btnSnapFull").addEventListener("click", async () => {
  if (!tab) return;
  try {
    toast("📜 正在滾動拼圖中，請勿郁動頁面...");
    const [{ result: metrics }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({
        totalH: Math.min(document.documentElement.scrollHeight, 16000),
        viewH: window.innerHeight,
        viewW: window.innerWidth,
        dpr: window.devicePixelRatio || 1,
        origY: window.scrollY
      })
    });

    const slices = [];
    for (let y = 0; y < metrics.totalH; y += metrics.viewH) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [y],
        func: (pos) => window.scrollTo(0, pos)
      });
      await new Promise((r) => setTimeout(r, 420));
      const [{ result: actualY }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => window.scrollY
      });
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      slices.push({ y: actualY, dataUrl });
      if (actualY + metrics.viewH >= metrics.totalH) break;
    }

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [metrics.origY],
      func: (orig) => window.scrollTo(0, orig)
    });

    const firstImg = await loadImage(slices[0].dataUrl);
    const scale = firstImg.width / metrics.viewW;
    const canvas = document.createElement("canvas");
    canvas.width = firstImg.width;
    canvas.height = Math.round(metrics.totalH * scale);
    const ctx = canvas.getContext("2d");

    for (const s of slices) {
      const img = await loadImage(s.dataUrl);
      ctx.drawImage(img, 0, Math.round(s.y * scale));
    }
    downloadDataUrl(canvas.toDataURL("image/png"), `fullpage_${Date.now()}.png`);
    toast(`✅ 完成全頁長截圖（共拼接 ${slices.length} 張）！`);
  } catch (_) {
    toast("全頁截圖失敗（此頁可能受系統保護）");
  }
});

// 3. Lightweight Selection Translator
document.getElementById("btnTrans").addEventListener("click", async () => {
  if (!tab) return;
  try {
    const [{ result: sel }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection()?.toString()?.trim() || ""
    });
    if (!sel) {
      toast("請先喺網頁 Highlight 選取要翻譯嘅文字");
      return;
    }
    toast("🌐 翻譯中...");
    const tl = langSel.value;
    const resp = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${tl}&dt=t&q=${encodeURIComponent(sel.slice(0, 2000))}`);
    const data = await resp.json();
    const translated = (data[0] || []).map((x) => x[0]).join("");
    transOut.style.display = "block";
    transOut.textContent = translated;
    toast("✅ 翻譯完成！");
  } catch (_) { toast("翻譯連線失敗"); }
});

// 4. Unpaywall Legal Free PDF Finder
document.getElementById("btnUnpaywall").addEventListener("click", async () => {
  if (!tab) return;
  try {
    const [{ result: doi }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const meta = document.querySelector('meta[name="citation_doi"], meta[name="dc.identifier"], meta[name="DOI"]');
        if (meta?.content) return meta.content.replace(/^doi:/i, "").trim();
        const m = document.body.innerText.match(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+\b/i);
        return m ? m[0] : null;
      }
    });
    if (!doi) {
      toast("此頁面未偵測到學術論文 DOI 編號");
      return;
    }
    toast(`🔍 搜尋 DOI: ${doi}...`);
    const r = await fetch(`https://api.oadoi.org/v2/${encodeURIComponent(doi)}?email=unpaywall@impactstory.org`);
    const j = await r.json();
    const pdfUrl = j?.best_oa_location?.url_for_pdf || j?.best_oa_location?.url;
    extraOut.style.display = "block";
    if (pdfUrl) {
      extraOut.innerHTML = `<a class="media-link" href="${pdfUrl}" target="_blank">📄 開啟免費 OA 論文：${pdfUrl}</a>`;
      toast("🎉 搵到免費合法 PDF！");
    } else {
      extraOut.textContent = `DOI: ${doi} — Unpaywall 暫時未收錄免費公開版本。`;
      toast("未有免費公開版");
    }
  } catch (_) { toast("查詢 Unpaywall 失敗"); }
});

// 5. Video & Media URL Grabber (Zero webRequest overhead)
document.getElementById("btnVideo").addEventListener("click", async () => {
  if (!tab) return;
  try {
    const [{ result: urls }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const set = new Set();
        document.querySelectorAll("video, audio, source").forEach((el) => {
          const s = el.currentSrc || el.src;
          if (s && !s.startsWith("blob:")) set.add(s);
        });
        return Array.from(set);
      }
    });
    extraOut.style.display = "block";
    if (!urls.length) {
      extraOut.textContent = "未搵到直連影片連結（若為串流 blob 影片，建議用 JDownloader）。";
      toast("未搵到直連影片");
      return;
    }
    extraOut.innerHTML = urls.map((u, i) => `<a class="media-link" href="${u}" target="_blank">🎬 媒體 ${i + 1}: ${u}</a>`).join("");
    toast(`🎬 搵到 ${urls.length} 條媒體連結！`);
  } catch (_) { toast("偵測失敗"); }
});

document.addEventListener("DOMContentLoaded", async () => {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
});
