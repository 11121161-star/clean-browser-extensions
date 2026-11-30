const btnFull = document.getElementById("btnFull");
const btnVis = document.getElementById("btnVis");
const hideFixedEl = document.getElementById("hideFixed");
const barWrap = document.getElementById("barWrap");
const bar = document.getElementById("bar");
const statusEl = document.getElementById("status");

const MAX_TOTAL_CSS = 60000; // 全頁最高 CSS px
const MAX_TILE_PX = 12000;   // 單張輸出圖最高像素（避開 Canvas 尺寸上限，超出會自動分段）
const MIN_GAP_MS = 620;      // captureVisibleTab 每秒最多 2 次，留少少餘裕
const MAX_FRAMES = 150;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCaptureAt = 0;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("圖片解碼失敗"));
    img.src = src;
  });
}

// 受 Chrome / WebKit 速率限制保護嘅截圖（超速會丟 quota error，所以節流 + 重試）
async function captureThrottled(windowId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = lastCaptureAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      const url = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
      lastCaptureAt = Date.now();
      return url;
    } catch (e) {
      lastCaptureAt = Date.now();
      if (!/QUOTA|PER_SECOND|rate|too many/i.test(String((e && e.message) || e))) throw e;
      await sleep(800 * (attempt + 1));
    }
  }
  throw new Error("截圖頻率受限，請稍後再試");
}

async function saveAndOpen(tiles, title) {
  await GFP_STORE.save({
    title: (title || "FullPage").replace(/[\\/:*?"<>|]/g, "_").slice(0, 80),
    time: new Date().toLocaleString("zh-HK", { hour12: false }),
    tiles
  });
  await chrome.tabs.create({ url: chrome.runtime.getURL("viewer.html") });
}

const exec = (tabId, func, args = []) =>
  chrome.scripting.executeScript({ target: { tabId }, func, args }).then((r) => r && r[0] && r[0].result);

btnVis.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  try {
    statusEl.textContent = "正在截取可見畫面...";
    const dataUrl = await captureThrottled(tab.windowId);
    const blob = await (await fetch(dataUrl)).blob();
    await saveAndOpen([blob], tab.title);
    window.close();
  } catch (_) {
    statusEl.textContent = "❌ 無法截取此頁面（系統頁面受保護）";
  }
});

btnFull.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  btnFull.disabled = true;
  btnVis.disabled = true;
  barWrap.style.display = "block";
  bar.style.width = "3%";
  statusEl.textContent = "分析頁面滾動高度...";

  let prepared = false;
  let origY = 0;
  try {
    // 1) 頁面內準備（偵測 window / 內嵌捲動容器、關閉 smooth scroll、鎖定 overflow）
    const info = await exec(tab.id, () => {
      const root = document.documentElement;
      const g = { saved: [], hidden: [], scroller: null, didHide: false, topBar: 0 };
      window.__gfp = g;

      const winScrollable = root.scrollHeight > window.innerHeight + 40;
      let scroller = null;
      if (!winScrollable) {
        let best = 0;
        for (const el of document.querySelectorAll("*")) {
          if (el.scrollHeight <= el.clientHeight + 80) continue;
          const st = getComputedStyle(el);
          if (st.overflowY !== "auto" && st.overflowY !== "scroll") continue;
          const r = el.getBoundingClientRect();
          const area = r.width * r.height;
          if (area > best && r.width > window.innerWidth * 0.4) { best = area; scroller = el; }
        }
      }
      g.scroller = scroller;

      const noSmooth = (el) => {
        g.saved.push([el, el.style.getPropertyValue("scroll-behavior"), el.style.getPropertyPriority("scroll-behavior")]);
        el.style.setProperty("scroll-behavior", "auto", "important");
      };
      noSmooth(root);
      if (document.body) noSmooth(document.body);
      if (scroller) noSmooth(scroller);
      g.ovf = [root.style.getPropertyValue("overflow"), root.style.getPropertyPriority("overflow")];
      root.style.setProperty("overflow", "hidden", "important");

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const r = scroller ? scroller.getBoundingClientRect() : { left: 0, top: 0, right: vw, bottom: vh };
      const left = Math.max(0, r.left);
      const top = Math.max(0, r.top);
      const right = Math.min(vw, r.right);
      const bottom = Math.min(vh, r.bottom);
      g.area = { left, top, width: right - left, height: bottom - top };
      g.pos = () => (scroller ? scroller.scrollTop : window.scrollY);
      g.total = () => (scroller ? scroller.scrollHeight : root.scrollHeight);

      return { isInner: Boolean(scroller), vw, area: g.area, totalH: g.total(), origY: g.pos() };
    });
    prepared = true;
    origY = info.origY;

    const hideFixed = hideFixedEl.checked;
    const viewH = info.area.height;
    const step = Math.max(150, Math.floor(viewH - 24)); // 重疊 24px 避免縫
    let totalH = Math.min(info.totalH, MAX_TOTAL_CSS);
    const truncated = info.totalH > MAX_TOTAL_CSS;

    const scrollTo = (pos) => exec(tab.id, async (p) => {
      const g = window.__gfp;
      if (g.scroller) g.scroller.scrollTop = p; else window.scrollTo(0, p);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const t0 = Date.now();
      const pending = () => Array.from(document.images).some((im) => {
        if (im.complete) return false;
        const b = im.getBoundingClientRect();
        return b.width > 1 && b.bottom > 0 && b.top < window.innerHeight;
      });
      while (pending() && Date.now() - t0 < 1200) await new Promise((r) => setTimeout(r, 80));
      return { y: g.pos(), total: g.total() };
    }, [pos]);

    // 2) 逐幀擷取
    const slices = [];
    let headerSlice = null;
    let y = 0;
    let prevActual = -1;
    while (slices.length < MAX_FRAMES) {
      const s = await scrollTo(y);
      await sleep(120);
      const actualY = s.y;
      totalH = Math.min(Math.max(totalH, Math.min(s.total, MAX_TOTAL_CSS)), MAX_TOTAL_CSS);

      let dataUrl = await captureThrottled(tab.windowId);

      // 第 1 幀：保留頂欄做 header strip，再隱藏 Fixed/Sticky 後重影底圖
      if (slices.length === 0 && hideFixed) {
        const hid = await exec(tab.id, () => {
          const g = window.__gfp;
          if (g.didHide) return { topBar: g.topBar, n: g.hidden.length };
          let topBarH = 0;
          for (const el of document.querySelectorAll("*")) {
            const st = getComputedStyle(el);
            if (st.position !== "fixed" && st.position !== "sticky") continue;
            if (st.visibility === "hidden" || st.display === "none") continue;
            const b = el.getBoundingClientRect();
            if (b.width < 2 || b.height < 2) continue;
            if (b.top <= g.area.top + 2 && b.bottom > g.area.top && b.height < g.area.height * 0.4 && b.width > g.area.width * 0.5) {
              topBarH = Math.max(topBarH, b.bottom - g.area.top);
            }
            g.hidden.push([el, el.style.getPropertyValue("visibility"), el.style.getPropertyPriority("visibility")]);
            el.style.setProperty("visibility", "hidden", "important");
          }
          g.didHide = true;
          g.topBar = Math.ceil(topBarH);
          return { topBar: g.topBar, n: g.hidden.length };
        });
        if (hid.n > 0) {
          if (hid.topBar > 0) headerSlice = { top: actualY, limit: hid.topBar, dataUrl };
          await sleep(160);
          dataUrl = await captureThrottled(tab.windowId); // 隱藏 Fixed 後重截，底部浮動列亦唔會殘留
        }
      }

      slices.push({ top: actualY, dataUrl });

      const pct = Math.min(88, Math.round(((actualY + viewH) / Math.max(totalH, 1)) * 85) + 3);
      bar.style.width = `${pct}%`;
      statusEl.textContent = `擷取中... 第 ${slices.length} 幀 (${pct}%)，請勿撳頁面`;

      if (actualY + viewH >= totalH - 2) break;          // 到底
      if (actualY <= prevActual) break;                   // 捲唔郁（已到底或被鎖死）
      prevActual = actualY;
      y = actualY + step;
    }

    // 3) 即時還原頁面（拼接前先放人，唔好等 Canvas）
    await exec(tab.id, (oy) => {
      const g = window.__gfp;
      if (!g) return;
      for (const [el, v, p] of g.hidden) {
        if (v) el.style.setProperty("visibility", v, p); else el.style.removeProperty("visibility");
      }
      if (g.ovf[0]) document.documentElement.style.setProperty("overflow", g.ovf[0], g.ovf[1]);
      else document.documentElement.style.removeProperty("overflow");
      if (g.scroller) g.scroller.scrollTop = oy; else window.scrollTo(0, oy);
      for (const [el, v, p] of g.saved) {
        if (v) el.style.setProperty("scroll-behavior", v, p); else el.style.removeProperty("scroll-behavior");
      }
      delete window.__gfp;
    }, [origY]);
    prepared = false;

    // 4) 分段拼接（每段 ≤ MAX_TILE_PX，避開 Canvas 上限；逐段輸出 Blob 立即釋放記憶體）
    statusEl.textContent = "正在拼接高清全頁圖片...";
    bar.style.width = "92%";
    const first = await loadImage(slices[0].dataUrl);
    const scale = first.width / info.vw;
    const widthPx = info.isInner ? Math.round(info.area.width * scale) : first.width;
    const sx = info.isInner ? Math.round(info.area.left * scale) : 0;
    const syBase = info.isInner ? Math.round(info.area.top * scale) : 0;
    const lastSlice = slices[slices.length - 1];
    const finalH = Math.min(Math.max(totalH, lastSlice.top + viewH), MAX_TOTAL_CSS);
    const tileCss = Math.max(400, Math.floor(MAX_TILE_PX / scale));
    const nTiles = Math.max(1, Math.ceil(finalH / tileCss));
    const tiles = [];

    for (let t = 0; t < nTiles; t++) {
      const tileTop = t * tileCss;
      const tileBottom = Math.min(finalH, tileTop + tileCss);
      const canvas = document.createElement("canvas");
      canvas.width = widthPx;
      canvas.height = Math.max(1, Math.round((tileBottom - tileTop) * scale));
      const ctx = canvas.getContext("2d");
      const cache = new Map();
      const paint = async (sl, limit) => {
        const a = Math.max(sl.top, tileTop);
        const b = Math.min(sl.top + (limit || viewH), tileBottom);
        if (b <= a) return;
        let img = cache.get(sl.dataUrl);
        if (!img) { img = await loadImage(sl.dataUrl); cache.set(sl.dataUrl, img); }
        const srcY = syBase + Math.round((a - sl.top) * scale);
        const srcH = Math.min(Math.round((b - a) * scale), img.height - srcY);
        if (srcH <= 0) return;
        ctx.drawImage(img, sx, srcY, widthPx, srcH, 0, Math.round((a - tileTop) * scale), widthPx, srcH);
      };
      for (const sl of slices) await paint(sl);
      if (headerSlice) await paint(headerSlice, headerSlice.limit);
      const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error("Canvas 輸出失敗");
      tiles.push(blob);
      bar.style.width = `${92 + Math.round(((t + 1) / nTiles) * 7)}%`;
    }

    statusEl.textContent = truncated ? `頁面過長，已截取首 ${MAX_TOTAL_CSS}px` : "完成，開啟預覽...";
    await saveAndOpen(tiles, tab.title);
    bar.style.width = "100%";
    window.close();
  } catch (e) {
    statusEl.textContent = `❌ 截圖失敗：${(e && e.message) || "此頁面受保護"}`;
    btnFull.disabled = false;
    btnVis.disabled = false;
  } finally {
    // 任何失敗都要還原頁面（overflow / 隱藏嘅 Fixed 元素 / 捲動位置）
    if (prepared) {
      try {
        await exec(tab.id, (oy) => {
          const g = window.__gfp;
          if (!g) return;
          for (const [el, v, p] of g.hidden) {
            if (v) el.style.setProperty("visibility", v, p); else el.style.removeProperty("visibility");
          }
          if (g.ovf[0]) document.documentElement.style.setProperty("overflow", g.ovf[0], g.ovf[1]);
          else document.documentElement.style.removeProperty("overflow");
          if (g.scroller) g.scroller.scrollTop = oy; else window.scrollTo(0, oy);
          for (const [el, v, p] of g.saved) {
            if (v) el.style.setProperty("scroll-behavior", v, p); else el.style.removeProperty("scroll-behavior");
          }
          delete window.__gfp;
        }, [origY]);
      } catch (_) { /* 頁面已關閉或導航 */ }
    }
  }
});
