const img = document.getElementById("previewImg");
const meta = document.getElementById("meta");
let capture = null;

document.addEventListener("DOMContentLoaded", async () => {
  const { lastCapture } = await chrome.storage.local.get("lastCapture");
  if (!lastCapture) {
    meta.textContent = "未搵到截圖資料";
    return;
  }
  capture = lastCapture;
  img.src = capture.dataUrl;
  meta.textContent = `📸 ${capture.title} (${capture.time})`;
});

const toggleZoom = () => img.classList.toggle("actual");
document.getElementById("btnZoom").addEventListener("click", toggleZoom);
img.addEventListener("click", toggleZoom);

document.getElementById("btnPng").addEventListener("click", () => {
  if (!capture) return;
  const a = document.createElement("a");
  a.href = capture.dataUrl;
  a.download = `${capture.title}_${Date.now()}.png`;
  a.click();
});

document.getElementById("btnPdf").addEventListener("click", () => {
  window.print();
});

document.getElementById("btnCopy").addEventListener("click", async () => {
  if (!capture) return;
  try {
    const res = await fetch(capture.dataUrl);
    const blob = await res.blob();
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    const btn = document.getElementById("btnCopy");
    btn.textContent = "✅ 已複製圖片！";
    setTimeout(() => { btn.textContent = "📋 複製圖片"; }, 2000);
  } catch (_) {
    alert("此瀏覽器不支援直接寫入圖片剪貼簿，請撳下載 PNG。");
  }
});
