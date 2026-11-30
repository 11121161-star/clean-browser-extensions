const btnFull = document.getElementById("btnFull");
const btnVis = document.getElementById("btnVis");
const hideFixedEl = document.getElementById("hideFixed");
const barWrap = document.getElementById("barWrap");
const bar = document.getElementById("bar");
const statusEl = document.getElementById("status");

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function openViewer(dataUrl, title) {
  await chrome.storage.local.set({
    lastCapture: {
      dataUrl,
      title: (title || "FullPage").replace(/[\\/:*?"<>|]/g, "_").slice(0, 80),
      time: new Date().toLocaleString("zh-HK", { hour12: false })
    }
  });
  await chrome.tabs.create({ url: chrome.runtime.getURL("viewer.html") });
}

btnVis.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  try {
    statusEl.textContent = "正在截取可見畫面...";
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    await openViewer(dataUrl, tab.title);
    window.close();
  } catch (_) {
    statusEl.textContent = "❌ 無法截取此系統頁面";
  }
});

btnFull.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  btnFull.disabled = true;
  barWrap.style.display = "block";
  bar.style.width = "5%";
  statusEl.textContent = "分析頁面滾動高度...";

  try {
    const hideFixed = hideFixedEl.checked;
    // Detect best scroll target (window vs inner scrollable container like Gemini/Notion)
    const [{ result: info }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const winScrollable = document.documentElement.scrollHeight > window.innerHeight + 40;
        let scroller = null;
        if (!winScrollable) {
          let bestArea = 0;
          for (const el of document.querySelectorAll("*")) {
            const st = getComputedStyle(el);
            if ((st.overflowY === "auto" || st.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 80) {
              const rect = el.getBoundingClientRect();
              const area = rect.width * rect.height;
              if (area > bestArea && rect.width > window.innerWidth * 0.4) {
                bestArea = area;
                scroller = el;
              }
            }
          }
        }
        window.__gfpScroller = scroller;
        window.__gfpOrigOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = "hidden";
        window.__gfpHiddenFixed = [];

        const totalH = scroller ? scroller.scrollHeight : document.documentElement.scrollHeight;
        const viewH = scroller ? scroller.clientHeight : window.innerHeight;
        const origY = scroller ? scroller.scrollTop : window.scrollY;
        const rect = scroller ? scroller.getBoundingClientRect() : { top: 0, height: window.innerHeight };

        return {
          isInner: Boolean(scroller),
          totalH: Math.min(totalH, 24000),
          viewH,
          viewW: window.innerWidth,
          origY,
          rectTop: rect.top,
          rectHeight: rect.height
        };
      }
    });

    const slices = [];
    const step = Math.max(120, info.viewH - 20);
    let y = 0;
    let idx = 0;

    while (y < info.totalH && idx < 45) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [y, idx > 0 && hideFixed],
        func: (pos, shouldHideFixed) => {
          if (shouldHideFixed && !window.__gfpDidHide) {
            window.__gfpDidHide = true;
            for (const el of document.querySelectorAll("*")) {
              const st = getComputedStyle(el);
              if (st.position === "fixed" || st.position === "sticky") {
                window.__gfpHiddenFixed.push([el, el.style.visibility]);
                el.style.visibility = "hidden";
              }
            }
          }
          if (window.__gfpScroller) window.__gfpScroller.scrollTop = pos;
          else window.scrollTo(0, pos);
        }
      });

      await new Promise((r) => setTimeout(r, 420));

      const [{ result: actualY }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => (window.__gfpScroller ? window.__gfpScroller.scrollTop : window.scrollY)
      });

      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      slices.push({ y: actualY, dataUrl });

      const pct = Math.min(92, Math.round(((actualY + info.viewH) / info.totalH) * 90));
      bar.style.width = `${pct}%`;
      statusEl.textContent = `擷取中... 第 ${slices.length} 幀 (${pct}%)`;

      if (actualY + info.viewH >= info.totalH - 2) break;
      if (slices.length > 1 && actualY === slices[slices.length - 2].y) break;
      y = actualY + step;
      idx++;
    }

    // Restore page state cleanly
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [info.origY],
      func: (origY) => {
        if (window.__gfpScroller) window.__gfpScroller.scrollTop = origY;
        else window.scrollTo(0, origY);
        document.documentElement.style.overflow = window.__gfpOrigOverflow || "";
        for (const [el, prev] of (window.__gfpHiddenFixed || [])) {
          el.style.visibility = prev;
        }
        window.__gfpDidHide = false;
        window.__gfpHiddenFixed = [];
      }
    });

    statusEl.textContent = "正在拼接高清全頁圖片...";
    bar.style.width = "96%";

    const firstImg = await loadImage(slices[0].dataUrl);
    const scale = firstImg.width / info.viewW;
    const canvas = document.createElement("canvas");
    canvas.width = firstImg.width;
    canvas.height = Math.round(info.totalH * scale);
    const ctx = canvas.getContext("2d");

    for (let i = 0; i < slices.length; i++) {
      const img = await loadImage(slices[i].dataUrl);
      if (info.isInner && i > 0) {
        const sy = Math.round(info.rectTop * scale);
        const sh = Math.round(info.rectHeight * scale);
        ctx.drawImage(img, 0, sy, img.width, sh, 0, Math.round((slices[i].y + info.rectTop) * scale), img.width, sh);
      } else {
        ctx.drawImage(img, 0, Math.round(slices[i].y * scale));
      }
    }

    bar.style.width = "100%";
    await openViewer(canvas.toDataURL("image/png"), tab.title);
    window.close();
  } catch (e) {
    statusEl.textContent = "❌ 截圖失敗（系統受保護頁面）";
    btnFull.disabled = false;
  }
});
