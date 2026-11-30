const stage = document.getElementById("stage");
const meta = document.getElementById("meta");
const btnCopy = document.getElementById("btnCopy");
let capture = null;
let urls = [];

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

document.addEventListener("DOMContentLoaded", async () => {
  try {
    capture = await GFP_STORE.load();
  } catch (_) { capture = null; }
  if (!capture || !capture.tiles || !capture.tiles.length) {
    meta.textContent = "未搵到截圖資料，請返回頁面重新截圖";
    return;
  }
  const n = capture.tiles.length;
  meta.textContent = `📸 ${capture.title} (${capture.time})${n > 1 ? ` · 圖片過長，已分 ${n} 段` : ""}`;
  capture.tiles.forEach((blob, i) => {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    const img = document.createElement("img");
    img.src = url;
    img.alt = `Full Page Screenshot ${i + 1}/${n}`;
    img.addEventListener("click", () => stage.classList.toggle("actual"));
    stage.appendChild(img);
  });
  if (n > 1) btnCopy.title = "圖片已分段，請用下載 PNG";
});

document.getElementById("btnZoom").addEventListener("click", () => stage.classList.toggle("actual"));

document.getElementById("btnPng").addEventListener("click", async () => {
  if (!capture) return;
  const n = capture.tiles.length;
  const stamp = Date.now();
  for (let i = 0; i < n; i++) {
    download(capture.tiles[i], n === 1 ? `${capture.title}_${stamp}.png` : `${capture.title}_${stamp}_part${i + 1}of${n}.png`);
    if (i < n - 1) await new Promise((r) => setTimeout(r, 350));
  }
});

document.getElementById("btnPdf").addEventListener("click", () => window.print());

btnCopy.addEventListener("click", async () => {
  if (!capture) return;
  if (capture.tiles.length > 1) {
    btnCopy.textContent = "⚠️ 圖片已分段，請下載 PNG";
    setTimeout(() => { btnCopy.textContent = "📋 複製圖片"; }, 2400);
    return;
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": capture.tiles[0] })]);
    btnCopy.textContent = "✅ 已複製圖片！";
  } catch (_) {
    btnCopy.textContent = "⚠️ 唔支援，請下載 PNG";
  }
  setTimeout(() => { btnCopy.textContent = "📋 複製圖片"; }, 2400);
});

window.addEventListener("pagehide", () => urls.forEach((u) => URL.revokeObjectURL(u)));
